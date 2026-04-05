(function () {
const nativeLocalStorage = window.localStorage;

function getStore() {
    return window.AppDataStore || null;
}

function parseJson(raw, fallbackValue) {
    if (raw == null) return fallbackValue;
    try {
        return JSON.parse(raw);
    } catch (error) {
        return fallbackValue;
    }
}

function getText(key) {
    const store = getStore();
    if (store && typeof store.getItemSync === 'function') {
        return store.getItemSync(key);
    }
    return nativeLocalStorage.getItem(key);
}

function getJson(key, fallbackValue) {
    const store = getStore();
    if (store && typeof store.getJsonSync === 'function') {
        return store.getJsonSync(key, fallbackValue);
    }
    return parseJson(nativeLocalStorage.getItem(key), fallbackValue);
}

function setText(key, value) {
    const store = getStore();
    if (store && typeof store.setItem === 'function') {
        return store.setItem(key, value);
    }

    if (value == null) {
        nativeLocalStorage.removeItem(key);
        return Promise.resolve();
    }

    nativeLocalStorage.setItem(key, value);
    return Promise.resolve();
}

function setJson(key, value) {
    const store = getStore();
    if (store && typeof store.setJson === 'function') {
        return store.setJson(key, value);
    }

    nativeLocalStorage.setItem(key, JSON.stringify(value));
    return Promise.resolve();
}

function remove(key) {
    const store = getStore();
    if (store && typeof store.removeItem === 'function') {
        return store.removeItem(key);
    }

    nativeLocalStorage.removeItem(key);
    return Promise.resolve();
}

function keys() {
    const store = getStore();
    if (store && typeof store.keysSync === 'function') {
        return store.keysSync();
    }

    const result = [];
    for (let i = 0; i < nativeLocalStorage.length; i++) {
        const key = nativeLocalStorage.key(i);
        if (key) result.push(key);
    }
    return result;
}

function getBranchKey(namespace, branchId) {
    if (!branchId) return null;
    return `${namespace}_${branchId}`;
}

function unwrapCollection(value) {
    if (Array.isArray(value)) return value;
    if (value && Array.isArray(value.data)) return value.data;
    return [];
}

function unwrapObject(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
    if (value.data && typeof value.data === 'object' && !Array.isArray(value.data)) return value.data;
    return value;
}

function setBranchCollection(namespace, branchId, items) {
    const key = getBranchKey(namespace, branchId);
    if (!key) return Promise.resolve();

    return setJson(key, {
        data: Array.isArray(items) ? items : [],
        time: Date.now()
    });
}

function getBranchCollection(namespace, branchId) {
    const key = getBranchKey(namespace, branchId);
    if (!key) return [];
    return unwrapCollection(getJson(key, []));
}

function setBranchObject(namespace, branchId, value) {
    const key = getBranchKey(namespace, branchId);
    if (!key) return Promise.resolve();
    return setJson(key, value || {});
}

function getBranchObject(namespace, branchId) {
    const key = getBranchKey(namespace, branchId);
    if (!key) return {};
    return unwrapObject(getJson(key, {}));
}

window.DataStoreService = {
    getText: getText,
    getJson: getJson,
    setText: setText,
    setJson: setJson,
    remove: remove,
    keys: keys,
    getBranchProducts: function (branchId) {
        return getBranchCollection('products', branchId);
    },
    setBranchProducts: function (branchId, products) {
        return setBranchCollection('products', branchId, products);
    },
    getBranchSales: function (branchId) {
        return getBranchCollection('sales', branchId);
    },
    setBranchSales: function (branchId, sales) {
        return setBranchCollection('sales', branchId, sales);
    },
    getBranchSettings: function (branchId) {
        return getBranchObject('settings', branchId);
    },
    setBranchSettings: function (branchId, settings) {
        return setBranchObject('settings', branchId, settings);
    },
    getBranches: function () {
        return unwrapCollection(getJson('branches', []));
    },
    setBranches: function (branches) {
        return setJson('branches', Array.isArray(branches) ? branches : []);
    },
    getCustomers: function () {
        return unwrapCollection(getJson('customers', []));
    },
    setCustomers: function (customers) {
        return setJson('customers', Array.isArray(customers) ? customers : []);
    },
    getUsers: function () {
        return unwrapCollection(getJson('users', []));
    },
    setUsers: function (users) {
        return setJson('users', Array.isArray(users) ? users : []);
    },
    getQueue: function () {
        return unwrapCollection(getJson('queue', []));
    },
    setQueue: function (queue) {
        return setJson('queue', Array.isArray(queue) ? queue : []);
    },
    getSyncQueue: function () {
        return unwrapCollection(getJson('syncQueue', []));
    },
    setSyncQueue: function (queue) {
        return setJson('syncQueue', Array.isArray(queue) ? queue : []);
    },
    getPendingProducts: function () {
        return unwrapCollection(getJson('pending_products', []));
    },
    setPendingProducts: function (products) {
        return setJson('pending_products', Array.isArray(products) ? products : []);
    }
};
})();
