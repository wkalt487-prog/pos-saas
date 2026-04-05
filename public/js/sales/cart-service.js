(function () {
function ensureCartState() {
    if (!Array.isArray(window.cart)) {
        window.cart = [];
    }

    if (typeof window.isReturnMode !== 'boolean') {
        window.isReturnMode = false;
    }

    if (window.lastInvoice === undefined) {
        window.lastInvoice = null;
    }
}

window.setupPaymentHandlers = function setupPaymentHandlers() {
    const cashInput = document.getElementById('cash-paid-input');
    const discountInput = document.getElementById('discount-input');

    if (cashInput && cashInput.dataset.paymentBound !== '1') {
        cashInput.dataset.paymentBound = '1';
        cashInput.addEventListener('input', window.calculateChange);
    }

    if (discountInput && discountInput.dataset.paymentBound !== '1') {
        discountInput.dataset.paymentBound = '1';
        discountInput.addEventListener('input', function () {
            window.renderCart();
            window.calculateChange();
        });
    }
};

window.findProductByBarcode = function findProductByBarcode(code) {
    const productsList = typeof window.getProductsList === 'function' ? window.getProductsList() : [];
    for (let i = 0; i < productsList.length; i++) {
        if (productsList[i] && productsList[i].barcode === code) {
            return productsList[i];
        }
    }
    return null;
};

window.shouldUseMobileCartMode = function shouldUseMobileCartMode() {
    return window.matchMedia('(max-width: 1024px)').matches;
};

window.openPosCart = function openPosCart() {
    if (!window.shouldUseMobileCartMode()) return;

    document.body.classList.add('cart-open');

    const cartPanel = document.querySelector('#pos-section .pos-cart-panel');
    if (cartPanel) {
        requestAnimationFrame(function () {
            cartPanel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        });
    }
};

window.closePosCart = function closePosCart() {
    document.body.classList.remove('cart-open');
};

window.addProductToCart = function addProductToCart(product, quantity) {
    ensureCartState();

    if (!product || !product.id) {
        console.warn("Invalid product.");
        return;
    }

    quantity = parseFloat(quantity);
    if (isNaN(quantity) || quantity <= 0) {
        quantity = 1;
    }

    const stock = parseFloat(product.stock ?? product.quantity ?? 0);
    const existingItem = window.cart.find(function (item) {
        return item.productId === product.id;
    });
    const currentQtyInCart = existingItem ? existingItem.quantity : 0;

    if (!window.isReturnMode) {
        if (currentQtyInCart >= stock) {
            alert(window.currentLang === 'ar'
                ? 'لا يمكنك إضافة كمية أكثر من المخزون'
                : 'Cannot exceed stock');
            return;
        }

        if (currentQtyInCart + quantity > stock) {
            quantity = stock - currentQtyInCart;
        }

        if (quantity <= 0) return;
    }

    const taxableStatus = product.taxable !== false;

    if (existingItem) {
        existingItem.quantity += quantity;
        existingItem.taxable = taxableStatus;
    } else {
        window.cart.push({
            productId: product.id,
            name: product.name || '',
            barcode: product.barcode || '',
            price: parseFloat(product.price) || 0,
            cost: parseFloat(product.cost) || 0,
            quantity: quantity,
            taxable: taxableStatus
        });
    }

    window.renderCart();
};

window.removeCartItem = function removeCartItem(index) {
    ensureCartState();
    window.cart.splice(index, 1);
    window.renderCart();
};

window.changeCartQuantity = function changeCartQuantity(index, newQty) {
    ensureCartState();

    const item = window.cart[index];
    if (!item) return;

    const product = (window.CURRENT_BRANCH_DATA && Array.isArray(window.CURRENT_BRANCH_DATA.products))
        ? window.CURRENT_BRANCH_DATA.products.find(function (entry) { return entry.id === item.productId; })
        : null;

    if (product && !window.isReturnMode) {
        const stock = parseFloat(product.stock ?? product.quantity ?? 0);
        if (newQty > stock) {
            alert(window.currentLang === 'ar' ? 'لا يمكنك تجاوز المخزون' : 'Cannot exceed stock');
            newQty = stock;
        }
    }

    if (newQty <= 0) {
        window.cart.splice(index, 1);
    } else {
        item.quantity = newQty;
    }

    window.renderCart();
};

window.clearCart = function clearCart() {
    window.cart = [];

    const cashInput = document.getElementById('cash-paid-input');
    const discountInput = document.getElementById('discount-input');
    const changeDisplay = document.getElementById('change-display');

    if (cashInput) cashInput.value = '';
    if (discountInput) discountInput.value = '0';
    if (changeDisplay) changeDisplay.style.display = 'none';

    window.renderCart();
};

window.findProductById = function findProductById(productId) {
    const productsList = typeof window.getProductsList === 'function' ? window.getProductsList() : [];
    return productsList.find(function (product) {
        return product && product.id === productId;
    }) || null;
};

window.calculateTotals = function calculateTotals() {
    ensureCartState();

    let vatRate = parseFloat(window.settings && window.settings.vatRate || 15);
    if (isNaN(vatRate)) vatRate = 0;

    let subTotal = 0;
    let costTotal = 0;
    let taxableSubtotal = 0;

    for (let i = 0; i < window.cart.length; i++) {
        const item = window.cart[i];
        if (!item) continue;

        const itemTotal = item.price * item.quantity;
        subTotal += itemTotal;
        costTotal += (item.cost || 0) * item.quantity;

        const product = window.findProductById(item.productId);
        const isTaxable = product && product.taxable !== false;

        if (isTaxable) {
            taxableSubtotal += itemTotal;
        }
    }

    let discount = parseFloat(document.getElementById('discount-input')?.value || '0');
    if (isNaN(discount)) discount = 0;

    const discountRatio = subTotal > 0 ? discount / subTotal : 0;
    let taxableAfterDiscount = taxableSubtotal * (1 - discountRatio);
    if (taxableAfterDiscount < 0) taxableAfterDiscount = 0;

    const vatAmount = taxableAfterDiscount * (vatRate / 100.0);
    const grandTotal = subTotal - discount + vatAmount;
    const profit = taxableAfterDiscount - costTotal;

    return {
        subTotal: subTotal,
        discount: discount,
        vatRate: vatRate,
        vatAmount: vatAmount,
        grandTotal: grandTotal,
        profit: profit,
        taxableSubtotal: taxableSubtotal,
        taxableAfterDiscount: taxableAfterDiscount
    };
};

window.completeSale = async function completeSale() {
    ensureCartState();

    const maxDiscount = typeof window.ENT_getMaxDiscount === 'function' ? window.ENT_getMaxDiscount() : 0;
    const discountValue = parseFloat(document.getElementById('discount-input')?.value || 0);
    const subtotalText = document.getElementById('totals-subtotal')?.innerText || '0';
    const subtotal = parseFloat(subtotalText.replace(/[^\d.]/g, '') || 0);
    const maxAllowed = subtotal * (maxDiscount / 100);

    if (discountValue > maxAllowed) {
        alert((window.currentLang === 'ar' ? 'تجاوزت الحد المسموح للخصم' : 'Discount exceeds allowed limit') + ' (' + maxDiscount + '%)');
        return;
    }

    if (window.cart.length === 0) {
        alert(window.currentLang === 'ar' ? 'السلة فارغة' : 'Cart is empty');
        return;
    }

    if (typeof window.ensureFatooraReady === 'function' && !window.ensureFatooraReady()) {
        return;
    }

    const paymentMethod = document.getElementById('payment-method')?.value || 'cash';
    const cashPaid = parseFloat(document.getElementById('cash-paid-input')?.value) || 0;
    const grandTotal = parseFloat(document.getElementById('totals-grand')?.textContent) || 0;

    if (paymentMethod === 'cash' && cashPaid < grandTotal) {
        alert(window.currentLang === 'ar' ? 'المبلغ المدفوع أقل من الإجمالي' : 'Paid amount is lower than total');
        return;
    }

    const totals = window.calculateTotals();
    const customerId = document.getElementById('customer-select')?.value || 'cash';
    const type = window.isReturnMode ? 'return' : 'sale';
    const branchId = window.SEC_getCurrentBranch();

    if (!branchId) {
        alert(window.currentLang === 'ar' ? 'لا يوجد فرع محدد' : 'No branch selected');
        return;
    }

    const list = (window.CURRENT_BRANCH_DATA && window.CURRENT_BRANCH_DATA.products) ? window.CURRENT_BRANCH_DATA.products : [];
    const productsToUpdate = [];

    for (let i = 0; i < window.cart.length; i++) {
        const item = window.cart[i];
        if (!item || !item.productId) continue;

        const product = list.find(function (entry) {
            return entry && entry.id === item.productId;
        });

        if (product) {
            const delta = window.isReturnMode ? item.quantity : -item.quantity;
            product.stock = Math.max(0, (product.stock || 0) + delta);
            product.synced = false;

            productsToUpdate.push({
                id: product.id,
                stock: product.stock,
                name: product.name,
                branchId: branchId,
                price: product.price,
                cost: product.cost,
                taxable: product.taxable
            });
        }
    }

    window.saveProducts();

    if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
    if (typeof window.renderProductsTable === 'function') window.renderProductsTable();
    if (typeof window.renderDashboard === 'function') window.renderDashboard();

    const now = new Date().toISOString();
    const invoice = {
        id: 'inv_' + Date.now(),
        invoiceNumber: window.generateInvoiceNumber(),
        date: now,
        customerId: customerId,
        items: JSON.parse(JSON.stringify(window.cart)),
        totals: totals,
        type: type,
        paymentMethod: paymentMethod,
        cashPaid: cashPaid,
        change: paymentMethod === 'cash' ? (cashPaid - totals.grandTotal) : 0,
        user: window.currentUser ? window.currentUser.username : null,
        branchId: branchId,
        subscriberId: window.currentSubscriberId,
        synced: false,
        pendingSync: !navigator.onLine,
        createdAt: now,
        taxableSubtotal: totals.taxableSubtotal,
        taxableAfterDiscount: totals.taxableAfterDiscount,
        vatRate: totals.vatRate
    };

    if (!window.CURRENT_BRANCH_DATA.sales) {
        window.CURRENT_BRANCH_DATA.sales = [];
    }
    window.CURRENT_BRANCH_DATA.sales.unshift(invoice);
    window.saveSales();

    if (window.storageMode === 'cloud' && window.currentSubscriberId) {
        for (const product of productsToUpdate) {
            window.addToSyncQueue({
                type: 'product_update',
                data: {
                    id: product.id,
                    stock: product.stock,
                    name: product.name,
                    branchId: product.branchId,
                    price: product.price,
                    cost: product.cost,
                    taxable: product.taxable
                },
                priority: 'high'
            });
        }

        if (typeof window.COM_saveInvoice === 'function') {
            await window.COM_saveInvoice(invoice);
        } else {
            window.addToSyncQueue({
                type: 'sale',
                data: invoice,
                branchId: branchId,
                subscriberId: window.currentSubscriberId,
                priority: 'high'
            });
        }
    }

    window.lastInvoice = invoice;
    const printBtn = document.getElementById('print-last-invoice-btn');
    if (printBtn) printBtn.disabled = false;

    window.clearCart();
    window.closePosCart();

    window.isReturnMode = false;
    const returnBtn = document.getElementById('return-mode-btn');
    if (returnBtn) {
        returnBtn.classList.remove('active');
        returnBtn.textContent = '🔄 ' + (window.currentLang === 'ar' ? 'وضع المرتجع' : 'Return Mode');
    }

    if (typeof window.renderDashboard === 'function') {
        window.renderDashboard();
    }

    if (typeof window.showToast === 'function') {
        window.showToast(
            window.currentLang === 'ar'
                ? ('تم إتمام البيع بنجاح | ' + totals.grandTotal.toFixed(2) + ' ريال')
                : ('Sale completed | ' + totals.grandTotal.toFixed(2) + ' SAR'),
            'success'
        );
    }

    if (window.settings && window.settings.autoPrintReceipt === true && typeof window.prepareReceiptAndPrint === 'function') {
        setTimeout(function () {
            window.prepareReceiptAndPrint(invoice);
        }, 220);
    }

    if (navigator.onLine && typeof window.processSyncQueue === 'function') {
        setTimeout(function () {
            window.processSyncQueue();
        }, 1000);
    }
};

window.renderCart = function renderCart() {
    ensureCartState();

    const container = document.getElementById('cart-items');
    if (!container) return;

    container.innerHTML = '';

    if (window.cart.length === 0) {
        container.innerHTML = '<div class="hint" style="text-align:center; padding:20px;">' +
            (window.currentLang === 'ar' ? 'السلة فارغة' : 'Cart is empty') + '</div>';
    } else {
        for (let i = 0; i < window.cart.length; i++) {
            const item = window.cart[i];
            if (!item) continue;

            const lineTotal = item.price * item.quantity;
            const currency = window.currentLang === 'ar' ? 'ريال' : 'SAR';
            const product = window.findProductById(item.productId);
            const isTaxable = product && product.taxable !== false;
            const taxIcon = isTaxable ? '💰' : '✓';
            const taxText = isTaxable
                ? (window.currentLang === 'ar' ? 'خاضع للضريبة' : 'Taxable')
                : (window.currentLang === 'ar' ? 'غير خاضع للضريبة' : 'Non-taxable');
            const taxColor = isTaxable ? '#16a34a' : '#f59e0b';

            const itemDiv = document.createElement('div');
            itemDiv.className = 'cart-item';
            itemDiv.style.borderBottom = '1px solid #eef2f6';
            itemDiv.style.padding = '12px 0';
            itemDiv.innerHTML =
                '<div class="cart-item-info" style="flex:1;">' +
                    '<div class="cart-item-name" style="display:flex; align-items:center; gap:8px; flex-wrap:wrap; margin-bottom:6px;">' +
                        '<strong style="font-size:14px;">' + window.escapeHtml(item.name) + '</strong>' +
                        '<span style="font-size:11px; color:' + taxColor + '; background:' + (isTaxable ? '#dcfce7' : '#fef3c7') + '; padding:2px 8px; border-radius:12px;">' +
                            taxIcon + ' ' + taxText +
                        '</span>' +
                        '<button class="price-edit-btn" onclick="openQuickPriceEditor(' + i + ')" title="' + (window.currentLang === 'ar' ? 'تعديل السعر' : 'Edit Price') + '" style="background:transparent; border:none; cursor:pointer; font-size:14px;">✏️</button>' +
                    '</div>' +
                    '<div class="cart-item-price" style="font-size:12px; color:#64748b;">' +
                        item.price.toFixed(2) + ' × ' + item.quantity + ' = ' + lineTotal.toFixed(2) + ' ' + currency +
                    '</div>' +
                '</div>' +
                '<div class="cart-item-actions" style="display:flex; align-items:center; gap:8px;">' +
                    '<div class="quantity-controls" style="display:flex; align-items:center; gap:6px; background:#f8fafc; border-radius:8px; padding:4px;">' +
                        '<button class="quantity-btn" onclick="changeCartQuantity(' + i + ', ' + (item.quantity - 1) + ')" style="width:28px; height:28px; border:none; background:white; border-radius:6px; cursor:pointer;">-</button>' +
                        '<span style="min-width:30px; text-align:center; font-size:13px;">' + item.quantity + '</span>' +
                        '<button class="quantity-btn" onclick="changeCartQuantity(' + i + ', ' + (item.quantity + 1) + ')" style="width:28px; height:28px; border:none; background:white; border-radius:6px; cursor:pointer;">+</button>' +
                    '</div>' +
                    '<button class="btn btn-danger btn-xs" onclick="removeCartItem(' + i + ')" style="background:#ef4444; color:white; border:none; padding:6px 10px; border-radius:6px; cursor:pointer;">×</button>' +
                '</div>';

            container.appendChild(itemDiv);
        }
    }

    const totals = window.calculateTotals();
    const currency = window.currentLang === 'ar' ? 'ريال' : 'SAR';

    const subtotalEl = document.getElementById('totals-subtotal');
    const discountEl = document.getElementById('totals-discount');
    const vatEl = document.getElementById('totals-vat');
    const grandEl = document.getElementById('totals-grand');
    const topCountEl = document.getElementById('pos-cart-items-count');
    const topTotalEl = document.getElementById('pos-cart-top-total');
    const mobileCartTotalEl = document.getElementById('mobile-cart-total');
    const mobileCartCountEl = document.getElementById('mobile-cart-count');

    if (subtotalEl) subtotalEl.textContent = totals.subTotal.toFixed(2) + ' ' + currency;
    if (discountEl) discountEl.textContent = totals.discount.toFixed(2) + ' ' + currency;
    if (vatEl) vatEl.textContent = totals.vatAmount.toFixed(2) + ' ' + currency;
    if (grandEl) grandEl.textContent = totals.grandTotal.toFixed(2) + ' ' + currency;
    if (mobileCartTotalEl) mobileCartTotalEl.textContent = totals.grandTotal.toFixed(2);

    const itemCount = window.cart.reduce(function (sum, item) {
        return sum + (item.quantity || 0);
    }, 0);

    if (mobileCartCountEl) mobileCartCountEl.textContent = itemCount;
    if (topCountEl) topCountEl.textContent = itemCount;
    if (topTotalEl) topTotalEl.textContent = totals.grandTotal.toFixed(2) + ' ' + currency;

    const mobileActionsEl = document.querySelector('#pos-section .mobile-actions');
    if (mobileActionsEl) {
        const hasItems = itemCount > 0;
        mobileActionsEl.classList.toggle('cart-bar-hidden', !hasItems);
        if (!hasItems) {
            window.closePosCart();
        }
    }

    if (typeof window.calculateChange === 'function') {
        window.calculateChange();
    }
};
})();
