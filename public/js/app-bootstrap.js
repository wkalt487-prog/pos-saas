(function () {
if (window.__APP_BOOTSTRAP_STARTED__) {
    console.warn('App bootstrap already started, skipping duplicate initialization.');
    return;
}
window.__APP_BOOTSTRAP_STARTED__ = true;

const nativeLocalStorage = window.localStorage;
const APP_DB_NAME = 'cashier-data-store';
const APP_STORE_NAME = 'app_kv';
const HEAVY_KEYS = new Set([
    'products',
    'customers',
    'sales',
    'settings',
    'users',
    'branches',
    'queue',
    'syncQueue',
    'pending_products'
]);
const HEAVY_PREFIXES = ['products_', 'sales_', 'settings_'];

let domReadyAlreadyFired = document.readyState !== 'loading';
if (!domReadyAlreadyFired) {
    document.addEventListener('DOMContentLoaded', function markDomReady() {
        domReadyAlreadyFired = true;
    }, { once: true });
}

const storageState = {
    db: null,
    cache: new Map(),
    initialized: false,
    writeQueue: Promise.resolve()
};

function dispatchStorageEvent(detail) {
    try {
        window.dispatchEvent(new CustomEvent('app-storage', { detail }));
    } catch (error) {
        console.error('Failed to dispatch app-storage event:', error);
    }
}

function isHeavyKey(key) {
    const normalizedKey = String(key || '');
    return HEAVY_KEYS.has(normalizedKey) || HEAVY_PREFIXES.some(prefix => normalizedKey.startsWith(prefix));
}

function openDatabase() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error('IndexedDB is not supported in this browser'));
            return;
        }

        const request = window.indexedDB.open(APP_DB_NAME, 1);

        request.onupgradeneeded = function (event) {
            const db = event.target.result;
            if (!db.objectStoreNames.contains(APP_STORE_NAME)) {
                db.createObjectStore(APP_STORE_NAME);
            }
        };

        request.onsuccess = function (event) {
            resolve(event.target.result);
        };

        request.onerror = function () {
            reject(request.error || new Error('Could not open IndexedDB'));
        };
    });
}

function readAllEntries(db) {
    return new Promise((resolve, reject) => {
        const entries = [];
        const transaction = db.transaction(APP_STORE_NAME, 'readonly');
        const store = transaction.objectStore(APP_STORE_NAME);
        const request = store.openCursor();

        request.onsuccess = function (event) {
            const cursor = event.target.result;
            if (!cursor) {
                resolve(entries);
                return;
            }
            entries.push([String(cursor.key), cursor.value == null ? null : String(cursor.value)]);
            cursor.continue();
        };

        request.onerror = function () {
            reject(request.error || new Error('Could not read IndexedDB entries'));
        };
    });
}

function queueWrite(operation) {
    storageState.writeQueue = storageState.writeQueue
        .then(operation)
        .catch(error => {
            console.error('IndexedDB write failed:', error);
        });

    return storageState.writeQueue;
}

function persistValue(key, value) {
    if (!storageState.db) {
        return Promise.resolve();
    }

    return queueWrite(() => new Promise((resolve, reject) => {
        const transaction = storageState.db.transaction(APP_STORE_NAME, 'readwrite');
        const store = transaction.objectStore(APP_STORE_NAME);
        store.put(value, key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error('Could not persist value'));
    }));
}

function deleteValue(key) {
    if (!storageState.db) {
        return Promise.resolve();
    }

    return queueWrite(() => new Promise((resolve, reject) => {
        const transaction = storageState.db.transaction(APP_STORE_NAME, 'readwrite');
        const store = transaction.objectStore(APP_STORE_NAME);
        store.delete(key);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error('Could not delete value'));
    }));
}

async function initializeAppDataStore() {
    const db = await openDatabase();
    storageState.db = db;

    const cachedEntries = await readAllEntries(db);
    storageState.cache = new Map(cachedEntries);

    const migratedKeys = [];
    for (let i = 0; i < nativeLocalStorage.length; i++) {
        const key = nativeLocalStorage.key(i);
        if (!key || !isHeavyKey(key)) continue;

        if (!storageState.cache.has(key)) {
            const value = nativeLocalStorage.getItem(key);
            storageState.cache.set(key, value);
            migratedKeys.push([key, value]);
        }
    }

    if (migratedKeys.length > 0) {
        await Promise.all(migratedKeys.map(([key, value]) => persistValue(key, value)));
        migratedKeys.forEach(([key]) => nativeLocalStorage.removeItem(key));
        console.log('Migrated legacy heavy localStorage data to IndexedDB:', migratedKeys.length, 'keys');
    }

    storageState.initialized = true;
}

function getItemSync(key) {
    const normalizedKey = String(key || '');
    if (!isHeavyKey(normalizedKey)) {
        return nativeLocalStorage.getItem(normalizedKey);
    }
    return storageState.cache.has(normalizedKey) ? storageState.cache.get(normalizedKey) : null;
}

function setItem(key, value) {
    const normalizedKey = String(key || '');
    const normalizedValue = value == null ? null : String(value);

    if (!isHeavyKey(normalizedKey)) {
        const oldValue = nativeLocalStorage.getItem(normalizedKey);
        if (normalizedValue == null) {
            nativeLocalStorage.removeItem(normalizedKey);
        } else {
            nativeLocalStorage.setItem(normalizedKey, normalizedValue);
        }
        dispatchStorageEvent({
            type: normalizedValue == null ? 'removeItem' : 'setItem',
            key: normalizedKey,
            oldValue: oldValue,
            newValue: normalizedValue
        });
        return Promise.resolve();
    }

    const oldValue = storageState.cache.has(normalizedKey) ? storageState.cache.get(normalizedKey) : null;
    if (normalizedValue == null) {
        storageState.cache.delete(normalizedKey);
    } else {
        storageState.cache.set(normalizedKey, normalizedValue);
    }

    dispatchStorageEvent({
        type: normalizedValue == null ? 'removeItem' : 'setItem',
        key: normalizedKey,
        oldValue: oldValue,
        newValue: normalizedValue
    });

    return normalizedValue == null
        ? deleteValue(normalizedKey)
        : persistValue(normalizedKey, normalizedValue);
}

function removeItem(key) {
    return setItem(key, null);
}

function getJsonSync(key, fallbackValue) {
    const raw = getItemSync(key);
    if (raw == null) return fallbackValue;
    try {
        return JSON.parse(raw);
    } catch (error) {
        return fallbackValue;
    }
}

function setJson(key, value) {
    return setItem(key, JSON.stringify(value));
}

function keysSync() {
    const keys = new Set();
    for (let i = 0; i < nativeLocalStorage.length; i++) {
        const key = nativeLocalStorage.key(i);
        if (key) keys.add(String(key));
    }
    storageState.cache.forEach(function (_, key) {
        keys.add(String(key));
    });
    return Array.from(keys);
}

window.AppDataStore = {
    init: initializeAppDataStore,
    isHeavyKey: isHeavyKey,
    getItemSync: getItemSync,
    getJsonSync: getJsonSync,
    setItem: setItem,
    setJson: setJson,
    removeItem: removeItem,
    keysSync: keysSync,
    nativeLocalStorage: nativeLocalStorage
};

function injectInlineScript(scriptId) {
    const sourceNode = document.getElementById(scriptId);
    if (!sourceNode) {
        throw new Error('Missing inline script source: ' + scriptId);
    }

    const script = document.createElement('script');
    script.dataset.bootSource = scriptId;
    script.textContent = `${sourceNode.textContent}\n//# sourceURL=${scriptId}.js`;
    document.head.appendChild(script);
}

function loadExternalScript(src) {
    return new Promise((resolve, reject) => {
        const script = document.createElement('script');
        script.src = src;
        script.async = false;
        script.onload = resolve;
        script.onerror = function () {
            reject(new Error('Failed to load script: ' + src));
        };
        document.head.appendChild(script);
    });
}

window.APP_DATA_STORE_READY = (async function bootApplication() {
    try {
        await initializeAppDataStore();
        console.log('AppDataStore initialized successfully.');
    } catch (error) {
        console.error('AppDataStore initialization failed. Heavy data may fallback to stale memory.', error);
    }

    injectInlineScript('app-core-script');
    await loadExternalScript('js/data-store-service.js');
    injectInlineScript('app-prelude-script');
    await loadExternalScript('js/auth/permissions-service.js');
    await loadExternalScript('js/branches/branch-service.js');
    await loadExternalScript('js/cloud/subscriber-data-service.js');
    await loadExternalScript('js/auth/current-user-service.js');
    await loadExternalScript('js/users/user-repository.js');
    await loadExternalScript('js/users/user-service.js');
    await loadExternalScript('js/products/product-repository.js');
    await loadExternalScript('js/products/product-service.js');
    await loadExternalScript('js/sales/sales-repository.js');
    await loadExternalScript('js/sales/invoice-service.js');
    await loadExternalScript('js/sales/cart-service.js');
    await loadExternalScript('js/reports/report-service.js');
    await loadExternalScript('js/settings-backup-module.js');
    await loadExternalScript('js/sync/queue-service.js');
    await loadExternalScript('js/sync/sync-service.js');
    injectInlineScript('app-main-script');
    await loadExternalScript('js/ui/shared-ui-service.js');
    await loadExternalScript('js/ui/receipt-print-service.js');
    await loadExternalScript('js/app/app-shell-service.js');

    if (domReadyAlreadyFired) {
        document.dispatchEvent(new Event('DOMContentLoaded', { bubbles: true, cancelable: true }));
    }
})();
})();
