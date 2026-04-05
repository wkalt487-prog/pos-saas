(function () {
let onlineOfflineListenersBound = false;
let storageListenersBound = false;

function ensureSyncGlobals() {
    if (!Array.isArray(window.syncQueue)) {
        window.syncQueue = [];
    }

    if (typeof window.isSyncing !== 'boolean') {
        window.isSyncing = false;
    }

    if (typeof window.syncRetryDelay !== 'number' || window.syncRetryDelay < 0) {
        window.syncRetryDelay = 5000;
    }

    if (typeof window.syncInterval === 'undefined') {
        window.syncInterval = null;
    }
}

function getSyncQueueStore() {
    if (window.DataStoreService && typeof window.DataStoreService.getSyncQueue === 'function') {
        return window.DataStoreService.getSyncQueue();
    }

    if (typeof window.getStoredJson === 'function') {
        return window.getStoredJson('syncQueue', []);
    }

    return [];
}

function setSyncQueueStore(queue) {
    if (window.DataStoreService && typeof window.DataStoreService.setSyncQueue === 'function') {
        return window.DataStoreService.setSyncQueue(queue);
    }

    if (typeof window.setStoredJson === 'function') {
        return window.setStoredJson('syncQueue', queue);
    }

    return Promise.resolve();
}

function getPendingProductsStore() {
    if (window.DataStoreService && typeof window.DataStoreService.getPendingProducts === 'function') {
        return window.DataStoreService.getPendingProducts();
    }

    if (typeof window.getStoredJson === 'function') {
        return window.getStoredJson('pending_products', []);
    }

    return [];
}

function setPendingProductsStore(products) {
    if (window.DataStoreService && typeof window.DataStoreService.setPendingProducts === 'function') {
        return window.DataStoreService.setPendingProducts(products);
    }

    if (typeof window.setStoredJson === 'function') {
        return window.setStoredJson('pending_products', products);
    }

    return Promise.resolve();
}

function resolveTaskIdentity(task) {
    const data = task && task.data ? task.data : {};

    switch (task && task.type) {
        case 'sale':
            return data.id || '';
        case 'product_update':
        case 'customer_update':
            return data.id || '';
        case 'settings_update':
            return (data.branchId || window.SEC_getCurrentBranch() || '') + ':settings';
        default:
            return '';
    }
}

function findDuplicateTask(task) {
    const identity = resolveTaskIdentity(task);
    if (!identity) return null;

    return window.syncQueue.find(function (existingTask) {
        return existingTask.type === task.type && resolveTaskIdentity(existingTask) === identity;
    }) || null;
}

function mergeQueuedTask(existingTask, nextTask) {
    if (!existingTask || !nextTask) return existingTask;

    if (nextTask.data && typeof nextTask.data === 'object') {
        existingTask.data = {
            ...(existingTask.data || {}),
            ...nextTask.data
        };
    }

    if (nextTask.priority) {
        existingTask.priority = nextTask.priority;
    }

    existingTask.branchId = nextTask.branchId || existingTask.branchId || null;
    existingTask.subscriberId = nextTask.subscriberId || existingTask.subscriberId || null;
    existingTask.status = 'pending';
    existingTask.error = null;
    existingTask.updatedAt = new Date().toISOString();
    existingTask.failCount = 0;
    return existingTask;
}

function normalizePendingProduct(productData) {
    return {
        id: productData.id,
        name: productData.name,
        barcode: productData.barcode,
        price: productData.price,
        cost: productData.cost,
        stock: productData.stock,
        minStock: productData.minStock,
        category: productData.category,
        taxable: productData.taxable,
        imageData: productData.imageData || null,
        imageThumb: productData.imageThumb || productData.imageData || null,
        branchId: productData.branchId || window.SEC_getCurrentBranch(),
        timestamp: Date.now()
    };
}

function queuePendingProduct(productData) {
    const pendingProducts = getPendingProductsStore();
    const normalized = normalizePendingProduct(productData);
    const existingIndex = pendingProducts.findIndex(function (item) {
        return item.id === normalized.id;
    });

    if (existingIndex !== -1) {
        pendingProducts[existingIndex] = normalized;
    } else {
        pendingProducts.push(normalized);
    }

    setPendingProductsStore(pendingProducts);
}

async function executeQueueTask(task) {
    switch (task.type) {
        case 'sale':
            return window.syncSaleToCloud(task);
        case 'product_update':
            return window.syncProductToCloud(task.data);
        case 'customer_update':
            return window.syncCustomerToCloud(task.data);
        case 'settings_update':
            if (typeof window.syncSettingsToCloud === 'function') {
                return window.syncSettingsToCloud(task);
            }
            return { success: false, error: 'syncSettingsToCloud is not available' };
        default:
            return { success: false, error: 'Unknown task type: ' + task.type };
    }
}

window.initializeSyncSystem = function initializeSyncSystem() {
    ensureSyncGlobals();

    if (window.__SYNC_SYSTEM_INITIALIZED__) {
        return;
    }

    window.__SYNC_SYSTEM_INITIALIZED__ = true;
    window.loadSyncQueue();
    window.startSyncInterval();
    window.setupOnlineOfflineListeners();
    window.setupStorageListener();
    window.cleanupStuckTasks();

    if (typeof window.refreshQueueView === 'function') {
        window.refreshQueueView();
    }

    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }
};

window.loadSyncQueue = function loadSyncQueue() {
    ensureSyncGlobals();

    try {
        const savedQueue = getSyncQueueStore();
        window.syncQueue = Array.isArray(savedQueue) ? savedQueue : [];
        console.log('Loaded sync queue:', window.syncQueue.length);
    } catch (error) {
        window.syncQueue = [];
        console.error('Error loading sync queue:', error);
    }

    return window.syncQueue;
};

window.saveSyncQueue = function saveSyncQueue() {
    ensureSyncGlobals();

    try {
        return setSyncQueueStore(window.syncQueue);
    } catch (error) {
        console.error('Error saving sync queue:', error);
        return Promise.resolve();
    }
};

window.addToSyncQueue = function addToSyncQueue(task) {
    ensureSyncGlobals();

    if (!task || !task.type) {
        return null;
    }

    const nextTask = {
        ...task,
        data: task.data && typeof task.data === 'object' ? { ...task.data } : task.data
    };

    if (nextTask.type === 'sale' && !nextTask.branchId) {
        nextTask.branchId = window.SEC_getCurrentBranch();
    }

    if (nextTask.type === 'product_update' && nextTask.data) {
        nextTask.data.branchId = nextTask.data.branchId || window.SEC_getCurrentBranch();

        if (nextTask.data.imageData && typeof window.getDataUrlSizeInMB === 'function') {
            const sizeInMB = window.getDataUrlSizeInMB(nextTask.data.imageData);
            if (sizeInMB > 0.45) {
                nextTask.data.imageData = null;
                nextTask.data.imageTooLarge = true;
            }
        }

        if (nextTask.data.imageThumb && typeof window.getDataUrlSizeInMB === 'function') {
            const thumbSizeInMB = window.getDataUrlSizeInMB(nextTask.data.imageThumb);
            if (thumbSizeInMB > 0.12) {
                nextTask.data.imageThumb = null;
            }
        }

        if (!navigator.onLine) {
            queuePendingProduct(nextTask.data);
        }
    }

    if (nextTask.type === 'settings_update' && nextTask.data) {
        nextTask.data.branchId = nextTask.data.branchId || window.SEC_getCurrentBranch();
    }

    const duplicateTask = findDuplicateTask(nextTask);
    if (duplicateTask) {
        mergeQueuedTask(duplicateTask, nextTask);
        window.saveSyncQueue();

        if (typeof window.refreshQueueView === 'function') {
            window.refreshQueueView();
        }

        return duplicateTask.queueId || null;
    }

    nextTask.queueId = 'task_' + Date.now() + '_' + Math.random().toString(36).slice(2, 11);
    nextTask.createdAt = new Date().toISOString();
    nextTask.updatedAt = nextTask.createdAt;
    nextTask.status = 'pending';
    nextTask.failCount = 0;

    window.syncQueue.push(nextTask);
    window.saveSyncQueue();

    if (typeof window.refreshQueueView === 'function') {
        window.refreshQueueView();
    }

    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }

    if (navigator.onLine && !window.isSyncing) {
        setTimeout(window.processSyncQueue, 1000);
    }

    return nextTask.queueId;
};

window.removeFromSyncQueue = function removeFromSyncQueue(queueId) {
    ensureSyncGlobals();

    const initialLength = window.syncQueue.length;
    window.syncQueue = window.syncQueue.filter(function (task) {
        return task.queueId !== queueId;
    });

    if (window.syncQueue.length !== initialLength) {
        window.saveSyncQueue();

        if (typeof window.refreshQueueView === 'function') {
            window.refreshQueueView();
        }

        if (typeof window.updateSyncStatusUI === 'function') {
            window.updateSyncStatusUI();
        }
    }
};

window.updateQueueTaskStatus = function updateQueueTaskStatus(queueId, status, error) {
    ensureSyncGlobals();

    const task = window.syncQueue.find(function (queuedTask) {
        return queuedTask.queueId === queueId;
    });

    if (!task) return;

    task.status = status;
    task.updatedAt = new Date().toISOString();
    task.error = error || null;
    window.saveSyncQueue();

    if (typeof window.refreshQueueView === 'function') {
        window.refreshQueueView();
    }

    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }
};

window.delay = function delay(ms) {
    return new Promise(function (resolve) {
        setTimeout(resolve, ms);
    });
};

window.processSyncQueue = async function processSyncQueue() {
    ensureSyncGlobals();

    if (window.isSyncing || !window.syncQueue.length || !navigator.onLine) {
        return;
    }

    window.isSyncing = true;
    let successCount = 0;
    let failCount = 0;

    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }

    try {
        const queueSnapshot = window.syncQueue.slice();

        for (const queuedTask of queueSnapshot) {
            const liveTask = window.syncQueue.find(function (task) {
                return task.queueId === queuedTask.queueId;
            });

            if (!liveTask) continue;
            if (liveTask.status === 'completed') continue;
            if (liveTask.failCount && liveTask.failCount >= 3) continue;

            window.updateQueueTaskStatus(liveTask.queueId, 'processing');

            try {
                const result = await executeQueueTask(liveTask);

                if (result && result.success) {
                    window.updateQueueTaskStatus(liveTask.queueId, 'completed');
                    window.removeFromSyncQueue(liveTask.queueId);
                    successCount++;

                    if (liveTask.type === 'sale' && typeof window.loadSales === 'function') {
                        await window.loadSales();
                    }

                    if (liveTask.type === 'product_update' && typeof window.loadBranchProducts === 'function') {
                        await window.loadBranchProducts();
                    }
                } else {
                    liveTask.failCount = (liveTask.failCount || 0) + 1;
                    window.updateQueueTaskStatus(liveTask.queueId, 'failed', result && result.error ? result.error : 'Unknown error');
                    failCount++;
                }
            } catch (error) {
                liveTask.failCount = (liveTask.failCount || 0) + 1;
                window.updateQueueTaskStatus(liveTask.queueId, 'failed', error && error.message ? error.message : 'Unexpected error');
                failCount++;
            }

            await window.delay(500);
        }
    } finally {
        window.isSyncing = false;

        if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
        if (typeof window.renderProductsTable === 'function') window.renderProductsTable();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();
        if (typeof window.renderCart === 'function') window.renderCart();
        if (typeof window.refreshQueueView === 'function') window.refreshQueueView();
        if (typeof window.updateSyncStatusUI === 'function') window.updateSyncStatusUI();
    }

    if (successCount || failCount) {
        window.showSyncCompletionNotification(successCount, failCount);
    }

    if (failCount > 0) {
        setTimeout(window.processSyncQueue, window.syncRetryDelay);
    }
};

window.cleanupStuckTasks = function cleanupStuckTasks() {
    ensureSyncGlobals();

    const now = new Date();
    let cleaned = 0;

    window.syncQueue = window.syncQueue.filter(function (task) {
        if (task.status === 'processing' && task.updatedAt) {
            const updatedAt = new Date(task.updatedAt);
            const diffMinutes = (now - updatedAt) / (1000 * 60);

            if (diffMinutes > 5) {
                cleaned++;
                return false;
            }
        }

        return true;
    });

    if (cleaned > 0) {
        window.saveSyncQueue();
    }
};

window.showSyncCompletionNotification = function showSyncCompletionNotification(successCount, failCount) {
    if (typeof window.showNotification !== 'function') return;

    let message = '';

    if (window.currentLang === 'ar') {
        message = 'تمت المزامنة: ' + successCount + ' ناجحة';
        if (failCount > 0) {
            message += '، ' + failCount + ' فاشلة';
        }
    } else {
        message = 'Sync completed: ' + successCount + ' successful';
        if (failCount > 0) {
            message += ', ' + failCount + ' failed';
        }
    }

    window.showNotification(message, failCount > 0 ? 'warning' : 'success');
};

window.syncSaleToCloud = async function syncSaleToCloud(task) {
    const invoice = task.data;
    const branchId = task.branchId || invoice.branchId || window.SEC_getCurrentBranch();
    const subscriberId = task.subscriberId || invoice.subscriberId || window.COM_getSubscriberId();

    if (!window.db || !subscriberId) {
        return { success: false, error: 'Cloud database is not available' };
    }

    if (!branchId) {
        return { success: false, error: 'Missing branchId for sale sync' };
    }

    try {
        const branchRef = window.db.collection('subscribers')
            .doc(subscriberId)
            .collection('branches')
            .doc(branchId);

        const existingDoc = await branchRef.collection('sales')
            .doc(invoice.id)
            .get();

        if (existingDoc.exists) {
            return { success: true, data: existingDoc.data(), alreadyExists: true };
        }

        invoice.subscriberId = subscriberId;
        invoice.branchId = branchId;
        invoice.syncedAt = new Date().toISOString();
        invoice.syncMethod = 'offline_queue';
        invoice.synced = true;

        await branchRef.collection('sales')
            .doc(invoice.id)
            .set(invoice);

        const localInvoice = Array.isArray(window.sales)
            ? window.sales.find(function (sale) { return sale.id === invoice.id; })
            : null;

        if (localInvoice) {
            localInvoice.synced = true;
            localInvoice.branchId = branchId;
            if (typeof window.saveSales === 'function') {
                window.saveSales();
            }
        }

        return { success: true, data: invoice };
    } catch (error) {
        console.error('Error syncing invoice:', error);
        return { success: false, error: error && error.message ? error.message : 'Unexpected error' };
    }
};

window.syncProductToCloud = async function syncProductToCloud(product) {
    const subscriberId = window.COM_getSubscriberId();
    const branchId = product.branchId || window.SEC_getCurrentBranch();

    if (!window.db || !subscriberId) {
        return { success: false, error: 'Cloud database is not available' };
    }

    if (!branchId) {
        return { success: false, error: 'Missing branchId for product sync' };
    }

    try {
        const branchRef = window.db.collection('subscribers')
            .doc(subscriberId)
            .collection('branches')
            .doc(branchId);

        const existingDoc = await branchRef.collection('products')
            .doc(product.id)
            .get();

        const existingData = existingDoc.exists ? existingDoc.data() : {};
        let uploadedImages = {
            imageUrl: product.imageUrl || existingData.imageUrl || null,
            imageThumbUrl: product.imageThumbUrl || existingData.imageThumbUrl || null,
            imageStoragePath: product.imageStoragePath || existingData.imageStoragePath || null,
            imageThumbStoragePath: product.imageThumbStoragePath || existingData.imageThumbStoragePath || null
        };

        if (window.storage && typeof window.syncProductImagesToStorage === 'function') {
            uploadedImages = await window.syncProductImagesToStorage({
                ...existingData,
                ...product,
                branchId: branchId
            }, existingData);
        }

        const fullProductData = {
            id: product.id,
            name: product.name || existingData.name || '',
            barcode: product.barcode || existingData.barcode || '',
            price: product.price !== undefined ? product.price : (existingData.price || 0),
            cost: product.cost !== undefined ? product.cost : (existingData.cost || 0),
            stock: product.stock !== undefined ? product.stock : (existingData.stock || 0),
            minStock: product.minStock !== undefined ? product.minStock : (existingData.minStock || 0),
            category: product.category || existingData.category || '',
            taxable: product.taxable !== undefined ? product.taxable : (existingData.taxable !== false),
            imageUrl: uploadedImages.imageUrl,
            imageThumbUrl: uploadedImages.imageThumbUrl,
            imageStoragePath: uploadedImages.imageStoragePath,
            imageThumbStoragePath: uploadedImages.imageThumbStoragePath,
            imageData: window.storage ? null : (product.imageData || existingData.imageData || null),
            imageThumb: window.storage ? null : (product.imageThumb || product.imageData || existingData.imageThumb || existingData.imageData || null),
            branchId: branchId,
            synced: true,
            syncedAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
            syncMethod: 'online_sync',
            createdAt: existingData.createdAt || product.createdAt || new Date().toISOString(),
            imageTooLarge: false
        };

        await branchRef.collection('products')
            .doc(product.id)
            .set(fullProductData, { merge: true });

        return { success: true, data: fullProductData };
    } catch (error) {
        console.error('Error syncing product:', error);
        return { success: false, error: error && error.message ? error.message : 'Unexpected error' };
    }
};

window.syncCustomerToCloud = async function syncCustomerToCloud(customer) {
    const subscriberId = window.COM_getSubscriberId();

    if (!window.db || !subscriberId) {
        return { success: false, error: 'Cloud database is not available' };
    }

    try {
        if (customer.id === 'cash' || customer.isDefaultCash) {
            return { success: true, data: customer, skipped: true };
        }

        const customerData = {
            ...customer,
            syncedAt: new Date().toISOString(),
            syncMethod: 'offline_queue',
            _updatedAt: new Date().toISOString()
        };

        await window.db.collection('subscribers')
            .doc(subscriberId)
            .collection('customers')
            .doc(customer.id)
            .set(customerData, { merge: true });

        return { success: true, data: customerData };
    } catch (error) {
        console.error('Error syncing customer:', error);
        return { success: false, error: error && error.message ? error.message : 'Unexpected error' };
    }
};

window.syncDataToCloud = async function syncDataToCloud(data, collectionName) {
    const subscriberId = window.COM_getSubscriberId();

    if (!window.db || !subscriberId) {
        return { success: false, error: 'Cloud database is not available' };
    }

    try {
        const payload = {
            ...data,
            syncedAt: new Date().toISOString(),
            syncMethod: 'offline_queue',
            _updatedAt: new Date().toISOString()
        };

        if (collectionName === 'products') {
            if (!payload.branchId) {
                return { success: false, error: 'Missing branchId for product sync' };
            }

            await window.db.collection('subscribers')
                .doc(subscriberId)
                .collection('branches')
                .doc(payload.branchId)
                .collection('products')
                .doc(payload.id)
                .set(payload, { merge: true });
        } else {
            await window.db.collection('subscribers')
                .doc(subscriberId)
                .collection(collectionName)
                .doc(payload.id)
                .set(payload, { merge: true });
        }

        return { success: true, data: payload };
    } catch (error) {
        console.error('Error syncing generic data:', error);
        return { success: false, error: error && error.message ? error.message : 'Unexpected error' };
    }
};

window.updateLocalDataAfterSync = function updateLocalDataAfterSync(cloudInvoice) {
    try {
        if (!Array.isArray(window.sales)) {
            window.sales = [];
        }

        const localIndex = window.sales.findIndex(function (sale) {
            return sale.id === cloudInvoice.id;
        });

        if (localIndex !== -1) {
            window.sales[localIndex] = {
                ...window.sales[localIndex],
                ...cloudInvoice,
                synced: true
            };
        } else {
            window.sales.unshift({
                ...cloudInvoice,
                synced: true
            });
        }

        if (typeof window.saveSales === 'function') {
            window.saveSales();
        }

        if (typeof window.renderDashboard === 'function') {
            window.renderDashboard();
        }
    } catch (error) {
        console.error('Error updating local data after sync:', error);
    }
};

window.startSyncInterval = function startSyncInterval() {
    ensureSyncGlobals();

    if (window.syncInterval) {
        clearInterval(window.syncInterval);
    }

    window.syncInterval = setInterval(function () {
        if (navigator.onLine && window.syncQueue.length > 0 && !window.isSyncing) {
            window.processSyncQueue();
        }
    }, 10000);
};

window.setupOnlineOfflineListeners = function setupOnlineOfflineListeners() {
    if (onlineOfflineListenersBound) {
        return;
    }

    onlineOfflineListenersBound = true;

    window.addEventListener('online', function () {
        if (typeof window.updateSyncStatusUI === 'function') {
            window.updateSyncStatusUI();
        }

        if (window.syncQueue.length > 0 && typeof window.processSyncQueue === 'function') {
            setTimeout(function () {
                window.processSyncQueue();
            }, 1000);
        }

        if (typeof window.syncPendingProducts === 'function') {
            setTimeout(function () {
                window.syncPendingProducts();
            }, 2000);
        }

        if (typeof window.showNotification === 'function') {
            window.showNotification(
                window.currentLang === 'ar'
                    ? 'تم استعادة الاتصال بالإنترنت، جاري المزامنة...'
                    : 'Connection restored, syncing...',
                'info'
            );
        }
    });

    window.addEventListener('offline', function () {
        if (typeof window.updateSyncStatusUI === 'function') {
            window.updateSyncStatusUI();
        }

        if (typeof window.showNotification === 'function') {
            window.showNotification(
                window.currentLang === 'ar'
                    ? 'لا يوجد اتصال بالإنترنت، سيتم حفظ البيانات في كاش الأوفلاين'
                    : 'No internet connection, data will be saved in offline cache',
                'warning'
            );
        }
    });
};

window.setupStorageListener = function setupStorageListener() {
    if (storageListenersBound) {
        return;
    }

    storageListenersBound = true;

    function handleStorageChange(event) {
        const changedKey = event && event.detail ? event.detail.key : event && event.key;
        const branchId = window.SEC_getCurrentBranch();
        if (!branchId) return;

        if (changedKey === 'sales_' + branchId && typeof window.loadSales === 'function') {
            window.loadSales().then(function () {
                if (typeof window.renderDashboard === 'function') {
                    window.renderDashboard();
                }
            });
        }

        if (changedKey === 'products_' + branchId && typeof window.loadBranchProducts === 'function') {
            window.loadBranchProducts().then(function () {
                if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
                if (typeof window.renderProductsTable === 'function') window.renderProductsTable();
                if (typeof window.renderDashboard === 'function') window.renderDashboard();
            });
        }
    }

    window.addEventListener('storage', handleStorageChange);
    window.addEventListener('app-storage', handleStorageChange);
}
})();
