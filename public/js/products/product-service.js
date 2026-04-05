(function () {
let currentQuickEditId = null;
let productsUiInitialized = false;
let productsSectionObserverBound = false;

function ensureProductsUiState() {
    if (!window.productsTableFilter) {
        window.productsTableFilter = {
            search: '',
            lowStockOnly: false,
            outStockOnly: false,
            category: 'ALL'
        };
    }

    if (typeof window.currentProductsPage !== 'number' || window.currentProductsPage < 1) {
        window.currentProductsPage = 1;
    }

    if (typeof window.productsPerPage !== 'number' || window.productsPerPage < 1) {
        window.productsPerPage = 10;
    }
}

function getPendingProductsList() {
    if (window.DataStoreService && typeof window.DataStoreService.getPendingProducts === 'function') {
        return window.DataStoreService.getPendingProducts();
    }

    if (typeof window.getStoredJson === 'function') {
        return window.getStoredJson('pending_products', []);
    }

    return [];
}

function clearPendingProducts() {
    if (window.DataStoreService && typeof window.DataStoreService.setPendingProducts === 'function') {
        return window.DataStoreService.setPendingProducts([]);
    }

    if (typeof window.removeStoredKey === 'function') {
        return window.removeStoredKey('pending_products');
    }

    return Promise.resolve();
}

function filterProductsList(productsList) {
    ensureProductsUiState();

    return productsList.filter(function (product) {
        if (window.productsTableFilter.search) {
            const searchLower = window.productsTableFilter.search.toLowerCase();
            const nameMatch = (product.name || '').toLowerCase().includes(searchLower);
            const barcodeMatch = (product.barcode || '').toLowerCase().includes(searchLower);
            if (!nameMatch && !barcodeMatch) return false;
        }

        if (window.productsTableFilter.lowStockOnly) {
            const stock = product.stock || 0;
            const minStock = product.minStock || 5;
            if (stock > minStock || stock === 0) return false;
        }

        if (window.productsTableFilter.outStockOnly) {
            if ((product.stock || 0) > 0) return false;
        }

        if (window.productsTableFilter.category !== 'ALL') {
            const category = (product.category || '').trim();
            if (category !== window.productsTableFilter.category) return false;
        }

        return true;
    });
}

window.syncPendingProducts = async function syncPendingProducts() {
    if (!navigator.onLine || window.storageMode !== 'cloud' || !window.db) return;

    const pendingProducts = getPendingProductsList();
    if (!pendingProducts.length) return;

    const subscriberId = window.COM_getSubscriberId();
    if (!subscriberId) return;

    console.log("Syncing pending products:", pendingProducts.length);

    let totalSynced = 0;
    const syncErrors = [];

    for (const pending of pendingProducts) {
        const branchId = pending.branchId || window.SEC_getCurrentBranch();

        try {
            const branchRef = db.collection("subscribers")
                .doc(subscriberId)
                .collection("branches")
                .doc(branchId);

            const existingDoc = await branchRef.collection("products")
                .doc(pending.id)
                .get();

            let existingData = {};
            if (existingDoc.exists) {
                existingData = existingDoc.data();
            }

            let uploadedImages = {
                imageUrl: pending.imageUrl || existingData.imageUrl || null,
                imageThumbUrl: pending.imageThumbUrl || existingData.imageThumbUrl || null,
                imageStoragePath: pending.imageStoragePath || existingData.imageStoragePath || null,
                imageThumbStoragePath: pending.imageThumbStoragePath || existingData.imageThumbStoragePath || null
            };

            if (typeof window.syncProductImagesToStorage === 'function' && window.storage) {
                uploadedImages = await window.syncProductImagesToStorage({
                    ...existingData,
                    ...pending,
                    branchId: branchId
                }, existingData);
            }

            const fullProductData = {
                id: pending.id,
                name: pending.name || existingData.name || '',
                barcode: pending.barcode || existingData.barcode || '',
                price: pending.price !== undefined ? pending.price : (existingData.price || 0),
                cost: pending.cost !== undefined ? pending.cost : (existingData.cost || 0),
                stock: pending.stock !== undefined ? pending.stock : (existingData.stock || 0),
                minStock: pending.minStock !== undefined ? pending.minStock : (existingData.minStock || 0),
                category: pending.category || existingData.category || '',
                taxable: pending.taxable !== undefined ? pending.taxable : (existingData.taxable !== false),
                imageUrl: uploadedImages.imageUrl,
                imageThumbUrl: uploadedImages.imageThumbUrl,
                imageStoragePath: uploadedImages.imageStoragePath,
                imageThumbStoragePath: uploadedImages.imageThumbStoragePath,
                imageData: window.storage ? null : (pending.imageData || existingData.imageData || null),
                imageThumb: window.storage ? null : (pending.imageThumb || existingData.imageThumb || pending.imageData || existingData.imageData || null),
                branchId: branchId,
                synced: true,
                syncedAt: new Date().toISOString(),
                updatedAt: new Date().toISOString(),
                syncMethod: 'pending_products_sync',
                createdAt: existingData.createdAt || pending.createdAt || new Date().toISOString()
            };

            await branchRef.collection("products")
                .doc(pending.id)
                .set(fullProductData, { merge: true });

            if (window.CURRENT_BRANCH_DATA && Array.isArray(window.CURRENT_BRANCH_DATA.products)) {
                const localIndex = window.CURRENT_BRANCH_DATA.products.findIndex(function (product) {
                    return product.id === pending.id;
                });

                if (localIndex !== -1) {
                    window.CURRENT_BRANCH_DATA.products[localIndex] = {
                        ...window.CURRENT_BRANCH_DATA.products[localIndex],
                        ...fullProductData,
                        imageThumb: pending.imageThumb || window.CURRENT_BRANCH_DATA.products[localIndex].imageThumb || null,
                        synced: true
                    };
                }
            }

            totalSynced++;
        } catch (error) {
            console.error("Error syncing pending product:", pending && pending.id, error);
            syncErrors.push({
                product: pending && pending.name ? pending.name : '',
                error: error && error.message ? error.message : 'unknown'
            });
        }
    }

    if (totalSynced > 0 || syncErrors.length > 0) {
        window.saveProducts();
        window.updateProductCountIndicator();

        if (syncErrors.length === 0) {
            await clearPendingProducts();
        }

        if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
        if (typeof window.renderProductsTable === 'function') window.renderProductsTable();

        if (typeof window.showNotification === 'function') {
            let message = window.currentLang === 'ar'
                ? "تمت مزامنة " + totalSynced + " منتج"
                : "Synced " + totalSynced + " products";

            if (syncErrors.length > 0) {
                message += window.currentLang === 'ar'
                    ? "\nفشل مزامنة " + syncErrors.length + " منتج"
                    : "\nFailed to sync " + syncErrors.length + " products";
            }

            window.showNotification(message, syncErrors.length > 0 ? 'warning' : 'success');
        }
    }
};

window.updateProductCountIndicator = function updateProductCountIndicator() {
    const container = document.getElementById('product-count-indicator');
    if (!container || typeof window.getPlanLimits !== 'function') return;

    const productsList = window.getProductsList();
    const total = productsList.length;
    const limits = window.getPlanLimits();
    const maxLimit = limits.productLimit;
    const isUnlimited = !isFinite(maxLimit);

    const currentCountEl = document.getElementById('current-products-count');
    const maxLimitEl = document.getElementById('max-products-limit');
    const remainingEl = document.getElementById('products-remaining');
    const progressBar = document.getElementById('products-progress-bar');
    const statusBadge = document.getElementById('limit-status-badge');

    if (currentCountEl) currentCountEl.textContent = total;
    if (maxLimitEl) maxLimitEl.textContent = isUnlimited ? '∞' : maxLimit;

    let percentage = 0;
    let remaining = isUnlimited
        ? (window.currentLang === 'ar' ? 'غير محدود' : 'Unlimited')
        : (maxLimit - total) + (window.currentLang === 'ar' ? ' منتج متبقي' : ' products left');

    if (!isUnlimited) {
        percentage = (total / maxLimit) * 100;

        if (maxLimit - total <= 0) {
            remaining = window.currentLang === 'ar' ? 'وصلت للحد الأقصى' : 'Maximum limit reached';
        }
    }

    if (remainingEl) remainingEl.textContent = remaining;

    if (progressBar) {
        progressBar.style.width = Math.min(percentage, 100) + '%';
        if (percentage >= 90) {
            progressBar.classList.add('warning');
        } else {
            progressBar.classList.remove('warning');
        }
    }

    if (statusBadge) {
        if (isUnlimited) {
            statusBadge.className = 'limit-badge good';
            statusBadge.textContent = window.currentLang === 'ar' ? 'خطة غير محدودة' : 'Unlimited plan';
        } else if (total >= maxLimit) {
            statusBadge.className = 'limit-badge full';
            statusBadge.textContent = window.currentLang === 'ar' ? 'وصلت للحد الأقصى' : 'Maximum limit reached';
        } else if (percentage >= 80) {
            statusBadge.className = 'limit-badge warning';
            statusBadge.textContent = window.currentLang === 'ar' ? 'قارب على الانتهاء' : 'Approaching limit';
        } else {
            statusBadge.className = 'limit-badge good';
            statusBadge.textContent = window.currentLang === 'ar' ? 'ضمن الحد المسموح' : 'Within plan limit';
        }
    }
};

window.updateProductsStats = function updateProductsStats() {
    const productsList = window.getProductsList();
    const total = productsList.length;
    const lowStock = productsList.filter(function (product) {
        return (product.stock || 0) <= (product.minStock || 5) && (product.stock || 0) > 0;
    }).length;
    const outStock = productsList.filter(function (product) {
        return (product.stock || 0) === 0;
    }).length;

    const categories = new Set();
    productsList.forEach(function (product) {
        const category = (product.category || '').trim();
        if (category) categories.add(category);
    });

    const totalEl = document.getElementById('stat-total-products');
    const lowStockEl = document.getElementById('stat-low-stock');
    const outStockEl = document.getElementById('stat-out-stock');
    const categoryEl = document.getElementById('stat-categories-count');

    if (totalEl) totalEl.textContent = total;
    if (lowStockEl) lowStockEl.textContent = lowStock;
    if (outStockEl) outStockEl.textContent = outStock;
    if (categoryEl) categoryEl.textContent = categories.size;
};

window.buildCategoryTabsProducts = function buildCategoryTabsProducts() {
    ensureProductsUiState();

    const container = document.getElementById('category-tabs-products');
    if (!container) return;

    const productsList = window.getProductsList();
    const categories = new Set(['ALL']);

    productsList.forEach(function (product) {
        const category = (product.category || '').trim();
        if (category) categories.add(category);
    });

    container.innerHTML = '';

    categories.forEach(function (category) {
        const button = document.createElement('button');
        button.className = 'category-tab';

        if (category === window.productsTableFilter.category) {
            button.classList.add('active');
        }

        button.setAttribute('data-category', category);
        button.textContent = category === 'ALL'
            ? (window.currentLang === 'ar' ? 'الكل' : 'All')
            : category;

        button.onclick = function () {
            window.productsTableFilter.category = category;
            window.productsTableFilter.lowStockOnly = false;
            window.productsTableFilter.outStockOnly = false;
            window.currentProductsPage = 1;
            window.renderProductsTable();
            updateCategoryTabsActive();
        };

        container.appendChild(button);
    });
};

function updateCategoryTabsActive() {
    ensureProductsUiState();

    document.querySelectorAll('#category-tabs-products .category-tab').forEach(function (button) {
        const category = button.getAttribute('data-category');
        if (category === window.productsTableFilter.category) {
            button.classList.add('active');
        } else {
            button.classList.remove('active');
        }
    });
}

window.renderProductsTable = function renderProductsTable() {
    ensureProductsUiState();

    const tbody = document.getElementById('products-table-body');
    if (!tbody) return;

    const filteredProducts = filterProductsList(window.getProductsList());
    const totalPages = Math.ceil(filteredProducts.length / window.productsPerPage) || 1;
    const startIndex = (window.currentProductsPage - 1) * window.productsPerPage;
    const paginatedProducts = filteredProducts.slice(startIndex, startIndex + window.productsPerPage);

    if (paginatedProducts.length === 0) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state">' +
            '<div class="empty-state-icon">📦</div>' +
            '<h4>' + (window.currentLang === 'ar' ? 'لا توجد منتجات' : 'No products found') + '</h4>' +
            '<p>' + (window.currentLang === 'ar' ? 'حاول تغيير خيارات البحث' : 'Try changing search filters') + '</p>' +
            '</td></tr>';
        renderPagination(totalPages);
        window.updateProductsStats();
        return;
    }

    tbody.innerHTML = '';

    paginatedProducts.forEach(function (product) {
        const tr = document.createElement('tr');
        const stock = product.stock || 0;
        const minStock = product.minStock || 5;
        const profit = (product.price || 0) - (product.cost || 0);
        const profitMargin = (product.price || 0) > 0
            ? (profit / (product.price || 1) * 100).toFixed(1)
            : 0;
        const taxable = product.taxable !== false;

        let stockClass = 'high';
        let stockIcon = '🟢';
        if (stock === 0) {
            stockClass = 'low';
            stockIcon = '❌';
        } else if (stock <= minStock) {
            stockClass = 'low';
            stockIcon = '⚠️';
        } else if (stock <= minStock * 2) {
            stockClass = 'medium';
            stockIcon = '🟠';
        }

        const imageSrc = window.getProductCardImageSrc(product);
        let imageHtml = '-';
        if (imageSrc) {
            imageHtml = '<img src="' + imageSrc + '" class="product-thumb" alt="' +
                window.escapeHtml(product.name || 'product') +
                '" loading="lazy" decoding="async" onerror="this.style.display=\'none\'">';
        } else {
            imageHtml = '<div class="product-thumb" style="display:flex;align-items:center;justify-content:center;background:#f1f5f9;">📦</div>';
        }

        tr.innerHTML =
            '<td>' + imageHtml + '</td>' +
            '<td><strong>' + window.escapeHtml(product.name || '-') + '</strong></td>' +
            '<td style="font-family: monospace;">' + (product.barcode || '-') + '</td>' +
            '<td style="color:#16a34a;font-weight:500;">' + ((product.price || 0).toFixed(2)) + ' ريال</td>' +
            '<td style="color:#64748b;">' + ((product.cost || 0).toFixed(2)) + ' ريال</td>' +
            '<td><span class="stock-badge ' + stockClass + '">' + stockIcon + ' ' + stock + '</span></td>' +
            '<td><span class="tax-badge ' + (taxable ? 'taxable' : 'non-taxable') + '">' +
                (taxable
                    ? (window.currentLang === 'ar' ? '✓ خاضع' : '✓ Taxable')
                    : (window.currentLang === 'ar' ? '✗ غير خاضع' : '✗ Exempt')) +
            '</span></td>' +
            '<td style="font-size:12px;color:' + (profit >= 0 ? '#16a34a' : '#ef4444') + '">' +
                profit.toFixed(2) + ' ريال (' + profitMargin + '%)' +
            '</td>' +
            '<td><div class="action-buttons">' +
                '<button class="btn-icon edit" onclick="editProduct(\'' + product.id + '\')" title="' + (window.currentLang === 'ar' ? 'تعديل' : 'Edit') + '">✏️</button>' +
                '<button class="btn-icon delete" onclick="deleteProduct(\'' + product.id + '\')" title="' + (window.currentLang === 'ar' ? 'حذف' : 'Delete') + '">🗑️</button>' +
                '<button class="btn-icon barcode" onclick="printProductBarcode(\'' + (product.barcode || '') + '\')" title="' + (window.currentLang === 'ar' ? 'طباعة باركود' : 'Print barcode') + '">📊</button>' +
                '<button class="btn-icon" onclick="quickEditProduct(\'' + product.id + '\')" title="' + (window.currentLang === 'ar' ? 'تعديل سريع' : 'Quick edit') + '">⚡</button>' +
            '</div></td>';

        tbody.appendChild(tr);
    });

    renderPagination(totalPages);
    window.updateProductsStats();
};

function renderPagination(totalPages) {
    const container = document.getElementById('products-pagination');
    if (!container) return;

    if (totalPages <= 1) {
        container.innerHTML = '';
        return;
    }

    let html = '';
    html += '<button class="page-btn" onclick="changeProductsPage(' + (window.currentProductsPage - 1) + ')" ' +
        (window.currentProductsPage === 1 ? 'disabled' : '') + '>«</button>';

    const startPage = Math.max(1, window.currentProductsPage - 2);
    const endPage = Math.min(totalPages, window.currentProductsPage + 2);

    for (let page = startPage; page <= endPage; page++) {
        html += '<button class="page-btn ' + (page === window.currentProductsPage ? 'active' : '') +
            '" onclick="changeProductsPage(' + page + ')">' + page + '</button>';
    }

    html += '<button class="page-btn" onclick="changeProductsPage(' + (window.currentProductsPage + 1) + ')" ' +
        (window.currentProductsPage === totalPages ? 'disabled' : '') + '>»</button>';

    container.innerHTML = html;
}

window.changeProductsPage = function changeProductsPage(page) {
    const totalPages = Math.ceil(filterProductsList(window.getProductsList()).length / window.productsPerPage) || 1;
    if (page < 1 || page > totalPages) return;
    window.currentProductsPage = page;
    window.renderProductsTable();
};

window.quickEditProduct = function quickEditProduct(productId) {
    const product = window.getProductsList().find(function (item) {
        return item.id === productId;
    });
    if (!product) return;

    currentQuickEditId = productId;
    document.getElementById('quick-edit-name').value = product.name || '';
    document.getElementById('quick-edit-price').value = product.price || 0;
    document.getElementById('quick-edit-stock').value = product.stock || 0;

    const taxCheckbox = document.getElementById('quick-edit-taxable');
    if (taxCheckbox) {
        taxCheckbox.checked = product.taxable !== false;
    }

    const modal = document.getElementById('quick-edit-modal');
    if (modal) {
        modal.classList.add('active');
    }
};

window.applyQuickEdit = function applyQuickEdit() {
    if (!currentQuickEditId) return;

    const newName = document.getElementById('quick-edit-name').value.trim();
    const newPrice = parseFloat(document.getElementById('quick-edit-price').value) || 0;
    const newStock = parseInt(document.getElementById('quick-edit-stock').value, 10) || 0;
    const taxable = document.getElementById('quick-edit-taxable')
        ? document.getElementById('quick-edit-taxable').checked
        : true;

    if (!newName) {
        window.showToast(window.currentLang === 'ar' ? 'يرجى إدخال اسم المنتج' : 'Please enter product name', 'error');
        return;
    }

    const productsList = window.getProductsList();
    const index = productsList.findIndex(function (product) {
        return product.id === currentQuickEditId;
    });

    if (index !== -1) {
        productsList[index].name = newName;
        productsList[index].price = newPrice;
        productsList[index].stock = newStock;
        productsList[index].taxable = taxable;
        productsList[index].synced = false;
        productsList[index].updatedAt = new Date().toISOString();

        window.CURRENT_BRANCH_DATA.products = productsList;
        window.saveProducts();

        if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window.buildCategoryTabs === 'function') window.buildCategoryTabs();
        window.buildCategoryTabsProducts();
        window.renderProductsTable();

        window.showToast(
            window.currentLang === 'ar' ? 'تم تحديث المنتج بنجاح' : 'Product updated successfully',
            'success'
        );
    }

    window.closeQuickEditModal();
};

window.closeQuickEditModal = function closeQuickEditModal() {
    const modal = document.getElementById('quick-edit-modal');
    if (modal) {
        modal.classList.remove('active');
    }
    currentQuickEditId = null;
};

window.showToast = function showToast(message, type) {
    const existingToast = document.querySelector('.toast-notification');
    if (existingToast) existingToast.remove();

    const toast = document.createElement('div');
    toast.className = 'toast-notification';
    toast.style.background = type === 'error'
        ? '#ef4444'
        : type === 'success'
            ? '#22c55e'
            : '#3b82f6';
    toast.textContent = message;
    document.body.appendChild(toast);

    setTimeout(function () {
        toast.remove();
    }, 3000);
};

window.getProductCardImageSrc = function getProductCardImageSrc(product) {
    if (!product) return '';
    return product.imageThumb || product.imageData || product.imageThumbUrl || product.imageUrl || '';
};

window.getProductPreviewImageSrc = function getProductPreviewImageSrc(product) {
    if (!product) return '';
    return product.imageData || product.imageThumb || product.imageUrl || product.imageThumbUrl || '';
};

window.renderProductImagePreview = function renderProductImagePreview(imageSrc) {
    const previewContainer = document.getElementById('image-preview');
    if (!previewContainer) return;

    previewContainer.innerHTML = imageSrc
        ? '<img src="' + imageSrc + '" alt="product image preview" loading="lazy" decoding="async">'
        : '';
};

window.clearProductImageState = function clearProductImageState() {
    window.productImageData = null;
    window.productImageThumbData = null;
};

window.editProduct = function editProduct(id) {
    const product = window.getProductsList().find(function (item) {
        return item.id === id;
    });
    if (!product) return;

    document.getElementById('product-id').value = product.id;
    document.getElementById('product-name').value = product.name || '';
    document.getElementById('product-barcode').value = product.barcode || '';
    document.getElementById('product-price').value = product.price || 0;
    document.getElementById('product-cost').value = product.cost || 0;
    document.getElementById('product-stock').value = product.stock || 0;
    document.getElementById('product-min-stock').value = product.minStock || 0;
    document.getElementById('product-category').value = product.category || '';

    const taxCheckbox = document.getElementById('product-taxable');
    if (taxCheckbox) {
        taxCheckbox.checked = product.taxable !== false;
        window.updateTaxStatusText();
    }

    document.getElementById('product-form-title').innerHTML = window.currentLang === 'ar' ? 'تعديل منتج' : 'Edit Product';
    document.getElementById('form-icon').innerHTML = '✏️';

    window.renderProductImagePreview(window.getProductPreviewImageSrc(product));
    window.productImageData = product.imageData || null;
    window.productImageThumbData = product.imageThumb || product.imageData || null;

    const formCard = document.querySelector('.form-card');
    if (formCard) {
        formCard.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
};

window.deleteProduct = async function deleteProduct(id) {
    const productsList = window.getProductsList();
    const product = productsList.find(function (item) {
        return item.id === id;
    });
    if (!product) return;

    const confirmMsg = window.currentLang === 'ar'
        ? 'هل أنت متأكد من حذف المنتج "' + product.name + '"؟'
        : 'Are you sure you want to delete "' + product.name + '"?';

    if (!window.confirm(confirmMsg)) return;

    window.CURRENT_BRANCH_DATA.products = productsList.filter(function (item) {
        return item.id !== id;
    });
    window.saveProducts();

    if (window.storageMode === 'cloud' && window.db && window.currentSubscriberId && navigator.onLine) {
        const branchRef = window.SEC_getBranchRef();
        if (branchRef) {
            await window.deleteProductImagesFromStorage(product);
            await branchRef.collection("products").doc(id).delete()
                .then(function () {
                    console.log("Product deleted from Firebase:", id);
                })
                .catch(function (error) {
                    console.error("Error deleting product:", error);
                });
        }
    }

    if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
    if (typeof window.renderDashboard === 'function') window.renderDashboard();
    if (typeof window.buildCategoryTabs === 'function') window.buildCategoryTabs();
    if (typeof window.buildCategoryOptions === 'function') window.buildCategoryOptions();

    window.buildCategoryTabsProducts();
    window.renderProductsTable();
    window.updateProductCountIndicator();

    const currentEditId = document.getElementById('product-id').value;
    if (currentEditId === id) {
        window.resetProductForm();
    }

    window.showToast(
        window.currentLang === 'ar' ? 'تم حذف المنتج بنجاح' : 'Product deleted successfully',
        'success'
    );
};

window.resetProductForm = function resetProductForm() {
    document.getElementById('product-id').value = '';
    document.getElementById('product-name').value = '';
    document.getElementById('product-barcode').value = '';
    document.getElementById('product-price').value = '';
    document.getElementById('product-cost').value = '';
    document.getElementById('product-stock').value = '';
    document.getElementById('product-min-stock').value = '5';
    document.getElementById('product-category').value = '';

    const taxCheckbox = document.getElementById('product-taxable');
    if (taxCheckbox) {
        taxCheckbox.checked = true;
        window.updateTaxStatusText();
    }

    document.getElementById('product-form-title').innerHTML = window.currentLang === 'ar' ? 'إضافة منتج جديد' : 'Add New Product';
    document.getElementById('form-icon').innerHTML = '➕';

    const imgInput = document.getElementById('product-image-file');
    if (imgInput) imgInput.value = '';
    window.clearProductImageState();
    window.renderProductImagePreview('');
};

function setupImageUpload() {
    const uploadArea = document.getElementById('image-upload-area');
    const fileInput = document.getElementById('product-image-file');

    if (!uploadArea || !fileInput) return;
    if (fileInput.dataset.imageUploadBound === '1') return;

    fileInput.dataset.imageUploadBound = '1';
    fileInput.dataset.optimizedProductUpload = '1';

    uploadArea.addEventListener('click', function () {
        fileInput.click();
    });

    fileInput.addEventListener('change', function (event) {
        const file = event.target.files[0];
        if (!file) {
            window.clearProductImageState();
            window.renderProductImagePreview('');
            return;
        }

        if (!file.type || file.type.indexOf('image/') !== 0) {
            window.showToast(
                window.currentLang === 'ar' ? 'الملف المختار ليس صورة صالحة.' : 'The selected file is not a valid image.',
                'error'
            );
            fileInput.value = '';
            window.clearProductImageState();
            window.renderProductImagePreview('');
            return;
        }

        const fileSizeMB = file.size / (1024 * 1024);
        if (fileSizeMB > 6) {
            window.showToast(
                window.currentLang === 'ar'
                    ? 'حجم الصورة كبير جدًا. اختر صورة أقل من 6MB.'
                    : 'Image too large. Choose an image under 6MB.',
                'error'
            );
            fileInput.value = '';
            window.clearProductImageState();
            return;
        }

        const previewContainer = document.getElementById('image-preview');
        if (previewContainer) {
            previewContainer.innerHTML = '<div class="hint" style="text-align:center; padding:12px;">' +
                (window.currentLang === 'ar' ? 'جاري تحسين الصورة...' : 'Optimizing image...') +
                '</div>';
        }

        const reader = new FileReader();
        reader.onload = function (ev) {
            window.optimizeProductImage(ev.target.result, function (imagePayload) {
                window.productImageData = imagePayload.imageData || null;
                window.productImageThumbData = imagePayload.imageThumb || imagePayload.imageData || null;
                window.renderProductImagePreview(window.productImageThumbData || window.productImageData || '');
                window.showToast(
                    window.currentLang === 'ar' ? 'تم تحسين الصورة للعرض السريع' : 'Image optimized for faster display',
                    'success'
                );
            });
        };
        reader.readAsDataURL(file);
    });
}

function setupTableFilters() {
    ensureProductsUiState();

    const searchInput = document.getElementById('products-table-search');
    const lowStockBtn = document.getElementById('filter-low-stock-table');
    const outStockBtn = document.getElementById('filter-out-stock-table');
    const clearBtn = document.getElementById('clear-filters-table');

    if (searchInput && searchInput.dataset.productsFilterBound !== '1') {
        searchInput.dataset.productsFilterBound = '1';
        searchInput.addEventListener('input', function (event) {
            window.productsTableFilter.search = event.target.value;
            window.productsTableFilter.lowStockOnly = false;
            window.productsTableFilter.outStockOnly = false;
            window.currentProductsPage = 1;
            window.renderProductsTable();

            if (lowStockBtn) lowStockBtn.classList.remove('active');
            if (outStockBtn) outStockBtn.classList.remove('active');
        });
    }

    if (lowStockBtn && lowStockBtn.dataset.productsFilterBound !== '1') {
        lowStockBtn.dataset.productsFilterBound = '1';
        lowStockBtn.addEventListener('click', function () {
            window.productsTableFilter.lowStockOnly = !window.productsTableFilter.lowStockOnly;
            if (window.productsTableFilter.lowStockOnly) {
                window.productsTableFilter.outStockOnly = false;
                lowStockBtn.classList.add('active');
                if (outStockBtn) outStockBtn.classList.remove('active');
            } else {
                lowStockBtn.classList.remove('active');
            }

            window.productsTableFilter.search = '';
            if (searchInput) searchInput.value = '';
            window.currentProductsPage = 1;
            window.renderProductsTable();
        });
    }

    if (outStockBtn && outStockBtn.dataset.productsFilterBound !== '1') {
        outStockBtn.dataset.productsFilterBound = '1';
        outStockBtn.addEventListener('click', function () {
            window.productsTableFilter.outStockOnly = !window.productsTableFilter.outStockOnly;
            if (window.productsTableFilter.outStockOnly) {
                window.productsTableFilter.lowStockOnly = false;
                outStockBtn.classList.add('active');
                if (lowStockBtn) lowStockBtn.classList.remove('active');
            } else {
                outStockBtn.classList.remove('active');
            }

            window.productsTableFilter.search = '';
            if (searchInput) searchInput.value = '';
            window.currentProductsPage = 1;
            window.renderProductsTable();
        });
    }

    if (clearBtn && clearBtn.dataset.productsFilterBound !== '1') {
        clearBtn.dataset.productsFilterBound = '1';
        clearBtn.addEventListener('click', function () {
            window.productsTableFilter = {
                search: '',
                lowStockOnly: false,
                outStockOnly: false,
                category: 'ALL'
            };

            if (searchInput) searchInput.value = '';
            if (lowStockBtn) lowStockBtn.classList.remove('active');
            if (outStockBtn) outStockBtn.classList.remove('active');

            window.currentProductsPage = 1;
            window.renderProductsTable();
            updateCategoryTabsActive();
        });
    }
}

function initEnhancedProducts() {
    if (productsUiInitialized) return;
    productsUiInitialized = true;

    ensureProductsUiState();
    setupImageUpload();
    setupTableFilters();
    window.buildCategoryTabsProducts();

    const taxToggle = document.getElementById('product-taxable');
    if (taxToggle && taxToggle.dataset.taxToggleBound !== '1') {
        taxToggle.dataset.taxToggleBound = '1';
        taxToggle.addEventListener('change', window.updateTaxStatusText);
    }

    window.renderProductsTable();
}

function bindProductsSectionObserver() {
    if (productsSectionObserverBound) return;

    const productsSection = document.getElementById('products-section');
    if (!productsSection) return;

    productsSectionObserverBound = true;

    const observer = new MutationObserver(function () {
        if (productsSection.classList.contains('active')) {
            window.renderProductsTable();
            window.buildCategoryTabsProducts();
            window.updateProductsStats();
        }
    });

    observer.observe(productsSection, {
        attributes: true,
        attributeFilter: ['class']
    });
}

window.updateTaxStatusText = function updateTaxStatusText() {
    const checkbox = document.getElementById('product-taxable');
    const statusText = document.getElementById('tax-status-text');
    if (!checkbox || !statusText) return;

    if (checkbox.checked) {
        statusText.innerHTML = window.currentLang === 'ar' ? '✓ خاضع للضريبة (15%)' : '✓ Taxable (15%)';
        statusText.className = 'taxable-text';
    } else {
        statusText.innerHTML = window.currentLang === 'ar' ? '✗ غير خاضع للضريبة' : '✗ Tax Exempt';
        statusText.className = 'non-taxable-text';
    }
};

window.handleProductFormSubmit = function handleProductFormSubmit(event) {
    event.preventDefault();

    const id = document.getElementById('product-id').value;
    const name = document.getElementById('product-name').value.trim();
    const barcode = document.getElementById('product-barcode').value.trim();
    const price = parseFloat(document.getElementById('product-price').value || '0');
    const cost = parseFloat(document.getElementById('product-cost').value || '0');
    const stock = parseInt(document.getElementById('product-stock').value || '0', 10);
    const minStock = parseInt(document.getElementById('product-min-stock').value || '0', 10);
    const categoryInput = document.getElementById('product-category');
    const category = categoryInput ? categoryInput.value.trim() : '';
    const taxable = document.getElementById('product-taxable')
        ? document.getElementById('product-taxable').checked
        : true;

    if (!name || !barcode || isNaN(price) || isNaN(cost) || isNaN(stock)) {
        alert(window.currentLang === 'ar'
            ? 'يرجى تعبئة جميع الحقول بشكل صحيح.'
            : 'Please fill all fields correctly.');
        return;
    }

    const productsList = window.getProductsList();
    for (let i = 0; i < productsList.length; i++) {
        if (productsList[i].barcode === barcode && productsList[i].id !== id) {
            alert(window.currentLang === 'ar'
                ? 'الباركود مستخدم في منتج آخر.'
                : 'Barcode is already used in another product.');
            return;
        }
    }

    const limits = typeof window.getPlanLimits === 'function' ? window.getPlanLimits() : { productLimit: Infinity };
    if (!id && isFinite(limits.productLimit) && productsList.length >= limits.productLimit) {
        alert(window.currentLang === 'ar'
            ? 'لقد وصلت للحد الأقصى للمنتجات في خطتك الحالية.'
            : 'You have reached the maximum number of products for your current plan.');
        return;
    }

    const processWithImage = function (imagePayload) {
        const branchId = window.SEC_getCurrentBranch();
        const now = new Date().toISOString();
        const imageDataToSave = imagePayload ? (imagePayload.imageData || null) : null;
        const imageThumbToSave = imagePayload ? (imagePayload.imageThumb || imagePayload.imageData || null) : null;

        if (!window.CURRENT_BRANCH_DATA.products) {
            window.CURRENT_BRANCH_DATA.products = [];
        }

        let updatedProduct;

        if (id) {
            const index = window.CURRENT_BRANCH_DATA.products.findIndex(function (product) {
                return product.id === id;
            });

            if (index !== -1) {
                updatedProduct = {
                    ...window.CURRENT_BRANCH_DATA.products[index],
                    id: id,
                    name: name,
                    barcode: barcode,
                    price: price,
                    cost: cost,
                    stock: stock,
                    minStock: minStock,
                    category: category,
                    taxable: taxable,
                    imageData: imageDataToSave,
                    imageThumb: imageThumbToSave,
                    branchId: branchId,
                    synced: false,
                    updatedAt: now
                };
                window.CURRENT_BRANCH_DATA.products[index] = updatedProduct;
            }
        } else {
            updatedProduct = {
                id: 'p_' + Date.now() + '_' + Math.random().toString(36).substr(2, 6),
                name: name,
                barcode: barcode,
                price: price,
                cost: cost,
                stock: stock,
                minStock: minStock,
                category: category,
                taxable: taxable,
                imageData: imageDataToSave,
                imageThumb: imageThumbToSave,
                branchId: branchId,
                synced: false,
                createdAt: now,
                updatedAt: now
            };
            window.CURRENT_BRANCH_DATA.products.push(updatedProduct);
        }

        window.saveProducts();
        window.updateProductCountIndicator();

        if (window.storageMode === 'cloud' && window.currentSubscriberId && window.db) {
            window.addToSyncQueue({
                type: 'product_update',
                data: {
                    id: updatedProduct.id,
                    name: updatedProduct.name,
                    barcode: updatedProduct.barcode,
                    price: updatedProduct.price,
                    cost: updatedProduct.cost,
                    stock: updatedProduct.stock,
                    minStock: updatedProduct.minStock,
                    category: updatedProduct.category,
                    taxable: updatedProduct.taxable,
                    imageData: updatedProduct.imageData,
                    imageThumb: updatedProduct.imageThumb,
                    branchId: branchId,
                    createdAt: updatedProduct.createdAt,
                    updatedAt: now
                },
                priority: 'medium'
            });

            if (navigator.onLine && typeof window.processSyncQueue === 'function') {
                setTimeout(function () {
                    window.processSyncQueue();
                }, 500);
            }
        }

        window.clearProductImageState();
        window.resetProductForm();

        if (typeof window.buildCategoryTabs === 'function') window.buildCategoryTabs();
        if (typeof window.buildCategoryOptions === 'function') window.buildCategoryOptions();
        if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();

        window.buildCategoryTabsProducts();
        window.renderProductsTable();

        window.showToast(
            window.currentLang === 'ar'
                ? (id ? 'تم تحديث المنتج بنجاح' : 'تمت إضافة المنتج بنجاح')
                : (id ? 'Product updated successfully' : 'Product added successfully'),
            'success'
        );
    };

    if (window.productImageData || window.productImageThumbData) {
        processWithImage({
            imageData: window.productImageData || null,
            imageThumb: window.productImageThumbData || window.productImageData || null
        });
        return;
    }

    if (id) {
        const existingProduct = productsList.find(function (product) {
            return product.id === id;
        });
        processWithImage(existingProduct ? {
            imageData: existingProduct.imageData || null,
            imageThumb: existingProduct.imageThumb || existingProduct.imageData || null
        } : null);
        return;
    }

    processWithImage(null);
};

window.compressImageWithOptions = function compressImageWithOptions(dataUrl, options, callback) {
    if (!dataUrl) {
        if (callback) callback(null);
        return;
    }

    const img = new Image();
    img.src = dataUrl;

    img.onload = function () {
        const canvas = document.createElement('canvas');
        const targetType = options && options.mimeType ? options.mimeType : window.getPreferredProductImageMimeType();
        const maxSizeMB = options && options.maxSizeMB ? options.maxSizeMB : 0.5;
        const maxDimension = options && options.maxDimension ? options.maxDimension : 800;
        const minDimension = options && options.minDimension ? options.minDimension : 240;
        const minQuality = options && options.minQuality ? options.minQuality : 0.4;
        let width = img.width;
        let height = img.height;

        if (width > maxDimension || height > maxDimension) {
            if (width > height) {
                height = (height * maxDimension) / width;
                width = maxDimension;
            } else {
                width = (width * maxDimension) / height;
                height = maxDimension;
            }
        }

        function drawFrame(drawWidth, drawHeight) {
            canvas.width = Math.max(1, Math.round(drawWidth));
            canvas.height = Math.max(1, Math.round(drawHeight));

            const ctx = canvas.getContext('2d');
            if (!ctx) return false;

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.fillStyle = '#ffffff';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
            return true;
        }

        if (!drawFrame(width, height)) {
            if (callback) callback(dataUrl);
            return;
        }

        function exportFrame(quality) {
            let exported = canvas.toDataURL(targetType, quality);
            if (targetType === 'image/webp' && exported.indexOf('data:image/webp') !== 0) {
                exported = canvas.toDataURL('image/jpeg', quality);
            }
            return exported;
        }

        let quality = options && options.quality ? options.quality : 0.82;
        let compressedDataUrl = exportFrame(quality);

        while (window.getDataUrlSizeInMB(compressedDataUrl) > maxSizeMB && quality > minQuality) {
            quality = Math.max(minQuality, quality - 0.08);
            compressedDataUrl = exportFrame(quality);
        }

        let resizePass = 0;
        while (window.getDataUrlSizeInMB(compressedDataUrl) > maxSizeMB && resizePass < 3) {
            if (Math.max(width, height) <= minDimension) break;

            width = Math.max(1, Math.round(width * 0.88));
            height = Math.max(1, Math.round(height * 0.88));

            if (!drawFrame(width, height)) break;

            compressedDataUrl = exportFrame(Math.max(quality, minQuality));
            resizePass++;
        }

        if (callback) callback(compressedDataUrl);
    };

    img.onerror = function () {
        console.error("Failed to load image for compression.");
        if (callback) callback(dataUrl);
    };
};

window.optimizeProductImage = function optimizeProductImage(dataUrl, callback) {
    const mimeType = window.getPreferredProductImageMimeType();

    window.compressImageWithOptions(dataUrl, {
        maxSizeMB: 0.28,
        maxDimension: 1280,
        minDimension: 480,
        minQuality: 0.46,
        quality: 0.84,
        mimeType: mimeType
    }, function (mainImage) {
        window.compressImageWithOptions(dataUrl, {
            maxSizeMB: 0.06,
            maxDimension: 320,
            minDimension: 160,
            minQuality: 0.5,
            quality: 0.78,
            mimeType: mimeType
        }, function (thumbImage) {
            if (callback) {
                callback({
                    imageData: mainImage || null,
                    imageThumb: thumbImage || mainImage || null
                });
            }
        });
    });
};

window.compressImage = function compressImage(dataUrl, maxSizeMB, callback) {
    window.compressImageWithOptions(dataUrl, {
        maxSizeMB: maxSizeMB || 0.5,
        maxDimension: 800,
        minDimension: 240,
        minQuality: 0.4,
        quality: 0.8,
        mimeType: window.getPreferredProductImageMimeType()
    }, callback);
};

function bootstrapProductsUi() {
    initEnhancedProducts();
    bindProductsSectionObserver();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', bootstrapProductsUi);
} else {
    setTimeout(bootstrapProductsUi, 0);
}
})();
