(function () {
function setCurrentSales(salesList) {
    const normalized = Array.isArray(salesList) ? salesList : [];

    if (!window.CURRENT_BRANCH_DATA) {
        window.CURRENT_BRANCH_DATA = { products: [], sales: [] };
    }

    window.CURRENT_BRANCH_DATA.sales = normalized;
    window.sales = normalized;
    return normalized;
}

window.loadSales = async function loadSales() {
    const branchId = window.SEC_getCurrentBranch();
    if (!branchId) {
        console.warn("No branch selected, cannot load sales.");
        return setCurrentSales([]);
    }

    if (window.CURRENT_BRANCH_DATA && Array.isArray(window.CURRENT_BRANCH_DATA.sales) && window.CURRENT_BRANCH_DATA.sales.length > 0) {
        window.sales = window.CURRENT_BRANCH_DATA.sales;
        return window.CURRENT_BRANCH_DATA.sales;
    }

    const cachedSales = window.DataStoreService
        ? window.DataStoreService.getBranchSales(branchId)
        : (typeof window.readCachedArray === 'function' ? window.readCachedArray('sales_' + branchId) : []);

    if (Array.isArray(cachedSales) && cachedSales.length > 0) {
        return setCurrentSales(cachedSales);
    }

    if (window.storageMode === 'cloud' && window.db && window.currentSubscriberId && navigator.onLine) {
        try {
            const branchRef = db.collection("subscribers")
                .doc(window.currentSubscriberId)
                .collection("branches")
                .doc(branchId);

            const snap = await branchRef.collection("sales")
                .orderBy("createdAt", "desc")
                .limit(50)
                .get();

            const loadedSales = [];
            snap.forEach(function (doc) {
                const saleData = doc.data();
                saleData.id = doc.id;
                loadedSales.push(saleData);
            });

            if (window.DataStoreService) {
                window.DataStoreService.setBranchSales(branchId, loadedSales);
            }

            return setCurrentSales(loadedSales);
        } catch (error) {
            console.error("Error loading sales from Firebase:", error);
        }
    }

    return setCurrentSales([]);
};

window.saveSales = function saveSales() {
    const branchId = window.SEC_getCurrentBranch();
    if (!branchId) {
        console.warn("No branch selected, cannot save sales.");
        return;
    }

    const salesList = setCurrentSales((window.CURRENT_BRANCH_DATA && window.CURRENT_BRANCH_DATA.sales) || []);

    if (window.DataStoreService) {
        window.DataStoreService.setBranchSales(branchId, salesList);
    } else if (typeof window.setStoredJson === 'function') {
        window.setStoredJson('sales_' + branchId, {
            data: salesList,
            time: Date.now()
        });
    }

    if (typeof window.renderDashboard === 'function') {
        setTimeout(function () {
            window.renderDashboard();
        }, 50);
    }
};

window.getSalesList = function getSalesList() {
    const currentBranch = window.SEC_getCurrentBranch();

    if (window.CURRENT_BRANCH_DATA && Array.isArray(window.CURRENT_BRANCH_DATA.sales) && window.CURRENT_BRANCH_DATA.sales.length > 0) {
        return window.CURRENT_BRANCH_DATA.sales;
    }

    if (!currentBranch) {
        return [];
    }

    const cachedSales = window.DataStoreService
        ? window.DataStoreService.getBranchSales(currentBranch)
        : (typeof window.readCachedArray === 'function' ? window.readCachedArray('sales_' + currentBranch) : []);

    if (Array.isArray(cachedSales) && cachedSales.length > 0) {
        return setCurrentSales(cachedSales);
    }

    return [];
};

window.queueSaleForSync = function queueSaleForSync(invoice) {
    const task = {
        type: 'sale',
        data: invoice,
        priority: 'high'
    };

    return window.addToSyncQueue(task);
};
})();
