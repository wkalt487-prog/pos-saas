(function () {
function normalizeProducts(list) {
    if (!Array.isArray(list)) return [];

    list.forEach(function (product) {
        if (product && product.taxable === undefined) {
            product.taxable = true;
        }
    });

    return list;
}

function setCurrentProducts(productsList) {
    const normalized = normalizeProducts(Array.isArray(productsList) ? productsList : []);

    if (!window.CURRENT_BRANCH_DATA) {
        window.CURRENT_BRANCH_DATA = { products: [], sales: [] };
    }

    window.CURRENT_BRANCH_DATA.products = normalized;
    window.products = normalized;
    return normalized;
}

window.COM_saveProduct = async function COM_saveProduct(product) {
    const sid = window.COM_getSubscriberId();
    const branchId = window.SEC_getCurrentBranch();

    if (!sid || !branchId) {
        alert(window.currentLang === 'ar' ? 'خطأ في الفرع' : 'Branch error');
        return;
    }

    const branchRef = db.collection("subscribers")
        .doc(sid)
        .collection("branches")
        .doc(branchId)
        .collection("products");

    if (!product.id) {
        product.id = "p_" + Date.now();
    }

    product.branchId = branchId;
    product.updatedAt = new Date().toISOString();

    await branchRef.doc(product.id).set(product, { merge: true });

    await db.collection("subscribers")
        .doc(sid)
        .collection("products")
        .doc(product.id)
        .delete()
        .catch(function () {});

    console.log("Product saved in branch scope only:", product.id);
};

window.loadBranchProducts = async function loadBranchProducts() {
    try {
        const branchId = window.SEC_getCurrentBranch();
        if (!branchId) {
            console.warn("No branch selected while loading products.");
            return setCurrentProducts([]);
        }

        const cachedProducts = window.DataStoreService
            ? normalizeProducts(window.DataStoreService.getBranchProducts(branchId))
            : [];

        if (cachedProducts.length > 0) {
            console.log("Loaded products from offline cache for branch:", branchId, cachedProducts.length);
            return setCurrentProducts(cachedProducts);
        }

        if (window.storageMode === 'cloud' && window.db && window.currentSubscriberId && navigator.onLine) {
            const branchRef = window.SEC_getBranchRef();
            if (branchRef) {
                const snap = await branchRef.collection("products")
                    .orderBy("updatedAt", "desc")
                    .limit(50)
                    .get();

                const fetchedProducts = [];
                snap.forEach(function (doc) {
                    const data = doc.data();
                    data.id = doc.id;
                    fetchedProducts.push(data);
                });

                if (fetchedProducts.length > 0) {
                    setCurrentProducts(fetchedProducts);

                    if (window.DataStoreService) {
                        window.DataStoreService.setBranchProducts(branchId, fetchedProducts);
                    }

                    if (typeof window.updateProductCountIndicator === 'function') {
                        window.updateProductCountIndicator();
                    }

                    console.log("Loaded products from Firebase for branch:", branchId, fetchedProducts.length);
                    return fetchedProducts;
                }
            }
        }

        console.log("No cached or cloud products found for branch:", branchId);
        return setCurrentProducts([]);
    } catch (error) {
        console.error("Error loading branch products:", error);
        return setCurrentProducts([]);
    }
};

window.saveProducts = function saveProducts() {
    const currentBranch = window.SEC_getCurrentBranch();
    if (!currentBranch) {
        console.warn("No branch selected, cannot save products.");
        return;
    }

    const productsList = normalizeProducts((window.CURRENT_BRANCH_DATA && window.CURRENT_BRANCH_DATA.products) || []);
    setCurrentProducts(productsList);

    if (window.DataStoreService) {
        window.DataStoreService.setBranchProducts(currentBranch, productsList);
    } else {
        const branchProductsKey = "products_" + currentBranch;
        if (typeof window.setStoredJson === 'function') {
            window.setStoredJson(branchProductsKey, {
                data: productsList,
                time: Date.now()
            });
        }
    }

    console.log("Products saved for branch:", currentBranch, productsList.length);

    if (typeof window.renderDashboard === 'function') {
        setTimeout(function () {
            window.renderDashboard();
        }, 50);
    }
};

window.getProductsList = function getProductsList() {
    if (window.CURRENT_BRANCH_DATA && Array.isArray(window.CURRENT_BRANCH_DATA.products)) {
        return normalizeProducts(window.CURRENT_BRANCH_DATA.products);
    }

    const currentBranch = window.SEC_getCurrentBranch();
    if (currentBranch && window.DataStoreService) {
        const cachedProducts = normalizeProducts(window.DataStoreService.getBranchProducts(currentBranch));
        if (cachedProducts.length > 0) {
            setCurrentProducts(cachedProducts);
            return cachedProducts;
        }
    }

    return [];
};

window.getDataUrlSizeInBytes = function getDataUrlSizeInBytes(dataUrl) {
    if (!dataUrl || typeof dataUrl !== 'string') return 0;

    const base64 = dataUrl.indexOf(',') !== -1 ? dataUrl.split(',')[1] : dataUrl;
    const paddingMatch = base64.match(/=*$/);
    const padding = paddingMatch ? paddingMatch[0].length : 0;

    return Math.max(0, Math.ceil((base64.length * 3) / 4) - padding);
};

window.getDataUrlSizeInMB = function getDataUrlSizeInMB(dataUrl) {
    return window.getDataUrlSizeInBytes(dataUrl) / (1024 * 1024);
};

window.getPreferredProductImageMimeType = function getPreferredProductImageMimeType() {
    const canvas = document.createElement('canvas');

    try {
        const probe = canvas.toDataURL('image/webp', 0.8);
        if (probe.indexOf('data:image/webp') === 0) {
            return 'image/webp';
        }
    } catch (error) {}

    return 'image/jpeg';
};

window.isDataUrlImage = function isDataUrlImage(value) {
    return typeof value === 'string' && value.indexOf('data:image/') === 0;
};

window.getDataUrlMimeType = function getDataUrlMimeType(dataUrl) {
    if (!window.isDataUrlImage(dataUrl)) return 'image/jpeg';

    const match = dataUrl.match(/^data:([^;]+);/i);
    return match ? match[1] : 'image/jpeg';
};

window.getImageExtensionFromMimeType = function getImageExtensionFromMimeType(mimeType) {
    if (!mimeType) return 'jpg';
    if (mimeType.indexOf('png') !== -1) return 'png';
    if (mimeType.indexOf('webp') !== -1) return 'webp';
    return 'jpg';
};

function makeStorageSafeSegment(value) {
    return (value || '')
        .toString()
        .trim()
        .replace(/[^a-zA-Z0-9_-]+/g, '_')
        .replace(/^_+|_+$/g, '') || 'default';
}

function getProductStorageFolder(subscriberId, branchId, productId) {
    return [
        'subscribers',
        makeStorageSafeSegment(subscriberId),
        'branches',
        makeStorageSafeSegment(branchId),
        'products',
        makeStorageSafeSegment(productId)
    ].join('/');
}

window.extractStoragePath = function extractStoragePath(pathOrUrl) {
    if (!pathOrUrl || typeof pathOrUrl !== 'string') return '';

    if (pathOrUrl.indexOf('gs://') === 0) {
        const gsMatch = pathOrUrl.match(/^gs:\/\/[^/]+\/(.+)$/);
        return gsMatch ? gsMatch[1] : '';
    }

    if (pathOrUrl.indexOf('https://') === 0) {
        const httpsMatch = pathOrUrl.match(/\/o\/([^?]+)/);
        return httpsMatch ? decodeURIComponent(httpsMatch[1]) : '';
    }

    return pathOrUrl;
};

async function deleteStorageFile(pathOrUrl) {
    const storagePath = window.extractStoragePath(pathOrUrl);
    if (!window.storage || !storagePath) return;

    try {
        await window.storage.ref().child(storagePath).delete();
    } catch (error) {
        const code = error && error.code ? error.code : '';
        if (code !== 'storage/object-not-found') {
            console.warn("Failed to delete storage file:", storagePath, error);
        }
    }
}

async function uploadProductImageVariantToStorage(refPath, dataUrl) {
    const mimeType = window.getDataUrlMimeType(dataUrl);
    const ref = window.storage.ref().child(refPath);

    await ref.putString(dataUrl, 'data_url', {
        contentType: mimeType,
        cacheControl: 'public,max-age=31536000'
    });

    const downloadURL = await ref.getDownloadURL();

    return {
        url: downloadURL,
        path: ref.fullPath
    };
}

window.syncProductImagesToStorage = async function syncProductImagesToStorage(product, existingData) {
    const subscriberId = window.COM_getSubscriberId();
    const branchId = (product && product.branchId) || window.SEC_getCurrentBranch();

    if (!subscriberId || !branchId || !product || !product.id) {
        return {
            imageUrl: product && product.imageUrl ? product.imageUrl : existingData && existingData.imageUrl ? existingData.imageUrl : null,
            imageThumbUrl: product && product.imageThumbUrl ? product.imageThumbUrl : existingData && existingData.imageThumbUrl ? existingData.imageThumbUrl : null,
            imageStoragePath: product && product.imageStoragePath ? product.imageStoragePath : existingData && existingData.imageStoragePath ? existingData.imageStoragePath : null,
            imageThumbStoragePath: product && product.imageThumbStoragePath ? product.imageThumbStoragePath : existingData && existingData.imageThumbStoragePath ? existingData.imageThumbStoragePath : null
        };
    }

    if (!window.storage) {
        return {
            imageUrl: product.imageUrl || (existingData && existingData.imageUrl) || null,
            imageThumbUrl: product.imageThumbUrl || (existingData && existingData.imageThumbUrl) || null,
            imageStoragePath: product.imageStoragePath || (existingData && existingData.imageStoragePath) || null,
            imageThumbStoragePath: product.imageThumbStoragePath || (existingData && existingData.imageThumbStoragePath) || null
        };
    }

    const hasFreshMainImage = window.isDataUrlImage(product.imageData);
    const hasFreshThumbImage = window.isDataUrlImage(product.imageThumb) &&
        (!product.imageThumbUrl || hasFreshMainImage || !product.imageUrl);

    if (!hasFreshMainImage && !hasFreshThumbImage) {
        return {
            imageUrl: product.imageUrl || (existingData && existingData.imageUrl) || null,
            imageThumbUrl: product.imageThumbUrl || (existingData && existingData.imageThumbUrl) || null,
            imageStoragePath: product.imageStoragePath || (existingData && existingData.imageStoragePath) || null,
            imageThumbStoragePath: product.imageThumbStoragePath || (existingData && existingData.imageThumbStoragePath) || null
        };
    }

    const versionTag = Date.now();
    const folder = getProductStorageFolder(subscriberId, branchId, product.id);
    const oldMainPath = product.imageStoragePath || (existingData && existingData.imageStoragePath) ||
        window.extractStoragePath(product.imageUrl || (existingData && existingData.imageUrl) || '');
    const oldThumbPath = product.imageThumbStoragePath || (existingData && existingData.imageThumbStoragePath) ||
        window.extractStoragePath(product.imageThumbUrl || (existingData && existingData.imageThumbUrl) || '');

    let mainUpload = null;
    let thumbUpload = null;

    if (hasFreshMainImage) {
        const mainExtension = window.getImageExtensionFromMimeType(window.getDataUrlMimeType(product.imageData));
        mainUpload = await uploadProductImageVariantToStorage(
            folder + "/main_" + versionTag + "." + mainExtension,
            product.imageData
        );
    }

    if (hasFreshThumbImage) {
        const thumbExtension = window.getImageExtensionFromMimeType(window.getDataUrlMimeType(product.imageThumb));
        thumbUpload = await uploadProductImageVariantToStorage(
            folder + "/thumb_" + versionTag + "." + thumbExtension,
            product.imageThumb
        );
    }

    const imageUrl = (mainUpload && mainUpload.url) || product.imageUrl || (existingData && existingData.imageUrl) ||
        (thumbUpload && thumbUpload.url) || null;
    const imageThumbUrl = (thumbUpload && thumbUpload.url) || product.imageThumbUrl || (existingData && existingData.imageThumbUrl) ||
        (mainUpload && mainUpload.url) || imageUrl || null;
    const imageStoragePath = (mainUpload && mainUpload.path) || product.imageStoragePath || (existingData && existingData.imageStoragePath) ||
        (thumbUpload && thumbUpload.path) || null;
    const imageThumbStoragePath = (thumbUpload && thumbUpload.path) || product.imageThumbStoragePath ||
        (existingData && existingData.imageThumbStoragePath) || (mainUpload && mainUpload.path) || imageStoragePath || null;

    if (mainUpload && mainUpload.path && oldMainPath && oldMainPath !== mainUpload.path) {
        await deleteStorageFile(oldMainPath);
    }

    if (thumbUpload && thumbUpload.path && oldThumbPath && oldThumbPath !== thumbUpload.path && oldThumbPath !== oldMainPath) {
        await deleteStorageFile(oldThumbPath);
    }

    return {
        imageUrl: imageUrl,
        imageThumbUrl: imageThumbUrl,
        imageStoragePath: imageStoragePath,
        imageThumbStoragePath: imageThumbStoragePath
    };
};

window.deleteProductImagesFromStorage = async function deleteProductImagesFromStorage(product) {
    if (!window.storage || !product) return;

    const mainPath = product.imageStoragePath || window.extractStoragePath(product.imageUrl || '');
    const thumbPath = product.imageThumbStoragePath || window.extractStoragePath(product.imageThumbUrl || '');

    await deleteStorageFile(mainPath);

    if (thumbPath && thumbPath !== mainPath) {
        await deleteStorageFile(thumbPath);
    }
};
})();
