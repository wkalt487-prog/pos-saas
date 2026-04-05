const nativeLocalStorage = window.localStorage;

function readStoredText(key) {
    if (typeof getStoredText === 'function') {
        return getStoredText(key);
    }
    return nativeLocalStorage.getItem(key);
}

function readStoredJson(key, fallbackValue) {
    if (typeof getStoredJson === 'function') {
        return getStoredJson(key, fallbackValue);
    }
    const raw = nativeLocalStorage.getItem(key);
    if (raw == null) return fallbackValue;
    try {
        return JSON.parse(raw);
    } catch (error) {
        return fallbackValue;
    }
}

function writeStoredText(key, value) {
    if (typeof setStoredText === 'function') {
        setStoredText(key, value);
        return;
    }
    if (value == null) {
        nativeLocalStorage.removeItem(key);
        return;
    }
    nativeLocalStorage.setItem(key, value);
}

function writeStoredJson(key, value) {
    if (typeof setStoredJson === 'function') {
        setStoredJson(key, value);
        return;
    }
    nativeLocalStorage.setItem(key, JSON.stringify(value));
}

function removeStoredValue(key) {
    if (typeof removeStoredKey === 'function') {
        removeStoredKey(key);
        return;
    }
    nativeLocalStorage.removeItem(key);
}

function getAllStoredKeys() {
    if (typeof getStoredKeys === 'function') {
        return getStoredKeys();
    }
    const keys = [];
    for (let i = 0; i < nativeLocalStorage.length; i++) {
        const key = nativeLocalStorage.key(i);
        if (key) keys.push(key);
    }
    return keys;
}

/* Settings + Backup Module
   Extracted from public/index.html to keep settings logic centralized and easier to maintain. */

function getSettingsSectionI18n() {
    return currentLang === 'ar' ? {
        cloudModeOnline: 'سحابي متصل',
        cloudModeOffline: 'سحابي مع كاش أوفلاين',
        cloudModeUnknown: 'سحابي',
        autoPrintOn: 'مفعلة',
        autoPrintOff: 'معطلة',
        noBackupYet: 'لا توجد نسخة',
        fullBackupLabel: 'نسخة كاملة',
        branchBackupLabel: 'نسخة فرع',
        invalidBackup: 'ملف النسخة الاحتياطية غير صالح.',
        restoreDone: 'تمت الاستعادة بنجاح. سيتم إعادة تحميل الصفحة.',
        backupDone: 'تم إنشاء النسخة الاحتياطية بنجاح.',
        confirmRestorePrefix: 'سيتم استبدال البيانات الحالية من النسخة المحددة.',
        branchLabel: 'الفرع',
        createdAtLabel: 'تاريخ النسخة',
        scopeLabel: 'النطاق',
        keyCountLabel: 'عدد المفاتيح',
        notAvailable: '--'
    } : {
        cloudModeOnline: 'Cloud Connected',
        cloudModeOffline: 'Cloud with Offline Cache',
        cloudModeUnknown: 'Cloud',
        autoPrintOn: 'Enabled',
        autoPrintOff: 'Disabled',
        noBackupYet: 'No backup yet',
        fullBackupLabel: 'Full backup',
        branchBackupLabel: 'Branch backup',
        invalidBackup: 'Backup file is invalid.',
        restoreDone: 'Restore completed successfully. The page will reload.',
        backupDone: 'Backup created successfully.',
        confirmRestorePrefix: 'Current data will be replaced from the selected backup.',
        branchLabel: 'Branch',
        createdAtLabel: 'Backup date',
        scopeLabel: 'Scope',
        keyCountLabel: 'Keys',
        notAvailable: '--'
    };
}

function parseStoredValue(rawValue) {
    if (rawValue == null) return null;
    try {
        return JSON.parse(rawValue);
    } catch (e) {
        return rawValue;
    }
}

function serializeStoredValue(value) {
    return typeof value === 'string' ? value : JSON.stringify(value);
}

function formatBytes(bytes) {
    const size = Number(bytes || 0);
    if (!size) return '0 KB';
    if (size < 1024) return size + ' B';
    if (size < (1024 * 1024)) return (size / 1024).toFixed(1) + ' KB';
    return (size / (1024 * 1024)).toFixed(2) + ' MB';
}

function sanitizeBackupFileSegment(value) {
    return String(value || '')
        .trim()
        .replace(/[\\/:*?"<>|]+/g, '-')
        .replace(/\s+/g, '-')
        .replace(/-+/g, '-')
        .replace(/^-|-$/g, '') || 'backup';
}

function getBackupMeta() {
    return parseStoredValue(readStoredText(LAST_BACKUP_META_KEY)) || null;
}

function saveBackupMeta(meta) {
    writeStoredJson(LAST_BACKUP_META_KEY, meta);
}

function getManagedBackupKeys(scope, branchId) {
    const keys = new Set(KEYS_TO_BACKUP.filter(key => key !== 'storageMode' && key !== 'subscriberId'));

    if (scope === 'full') {
        const storedKeys = getAllStoredKeys();
        for (let i = 0; i < storedKeys.length; i++) {
            const key = storedKeys[i];
            if (BACKUP_DYNAMIC_PREFIXES.some(prefix => key && key.startsWith(prefix))) {
                keys.add(key);
            }
        }
    } else if (branchId) {
        BACKUP_DYNAMIC_PREFIXES.forEach(prefix => keys.add(prefix + branchId));
    }

    return Array.from(keys);
}

function getBackupValueForKey(key, scope, branchId) {
    if (!key) return null;

    if (scope === 'branch') {
        if (key === 'products' && Array.isArray(CURRENT_BRANCH_DATA?.products)) {
            return CURRENT_BRANCH_DATA.products;
        }
        if (key === 'sales' && Array.isArray(CURRENT_BRANCH_DATA?.sales)) {
            return CURRENT_BRANCH_DATA.sales;
        }
        if (key === 'settings' && settings) {
            return settings;
        }
    }

    const rawValue = readStoredText(key);
    let parsedValue = parseStoredValue(rawValue);

    if (scope === 'branch' && key === 'queue' && Array.isArray(parsedValue)) {
        return parsedValue.filter(item => {
            const itemBranchId = item?.branchId || item?.data?.branchId || null;
            return !itemBranchId || itemBranchId === branchId;
        });
    }

    if (scope === 'branch' && key === 'syncQueue' && Array.isArray(parsedValue)) {
        return parsedValue.filter(item => {
            const itemBranchId = item?.branchId || item?.data?.branchId || null;
            return !itemBranchId || itemBranchId === branchId;
        });
    }

    if (scope === 'branch' && key === 'pending_products' && Array.isArray(parsedValue)) {
        return parsedValue.filter(item => {
            const itemBranchId = item?.branchId || branchId;
            return itemBranchId === branchId;
        });
    }

    return parsedValue;
}

function buildBackupStats(storageData) {
    const keys = Object.keys(storageData || {});
    return {
        keyCount: keys.length,
        products: Array.isArray(storageData.products) ? storageData.products.length : 0,
        sales: Array.isArray(storageData.sales) ? storageData.sales.length : 0,
        customers: Array.isArray(storageData.customers) ? storageData.customers.length : 0,
        users: Array.isArray(storageData.users) ? storageData.users.length : 0,
        branches: Array.isArray(storageData.branches) ? storageData.branches.length : 0,
        syncTasks: Array.isArray(storageData.syncQueue) ? storageData.syncQueue.length : 0,
        branchCacheKeys: keys.filter(key => BACKUP_DYNAMIC_PREFIXES.some(prefix => key.startsWith(prefix))).length
    };
}

function buildBackupPayload(scope) {
    const backupScope = scope === 'branch' ? 'branch' : 'full';
    const branchId = SEC_getCurrentBranch() || nativeLocalStorage.getItem('selectedBranch') || 'main';
    const branchName = getBranchName(branchId) || branchId;
    const storageData = {};
    const keys = getManagedBackupKeys(backupScope, branchId);

    keys.forEach(key => {
        const value = getBackupValueForKey(key, backupScope, branchId);
        if (value !== null && value !== undefined) {
            storageData[key] = value;
        }
    });

    return {
        backupType: 'pos_backup',
        backupVersion: 2,
        createdAt: new Date().toISOString(),
        scope: backupScope,
        branchId: branchId,
        branchName: branchName,
        meta: {
            storeName: (settings && settings.storeName) || '',
            storageMode: storageMode || 'cloud',
            subscriberId: currentSubscriberId || null,
            lang: currentLang || 'ar'
        },
        stats: buildBackupStats(storageData),
        storage: storageData
    };
}

function buildBackupFileName(payload) {
    const scopeLabel = payload.scope === 'branch' ? 'branch' : 'full';
    const storeName = sanitizeBackupFileSegment(payload.meta?.storeName || 'store');
    const branchName = sanitizeBackupFileSegment(payload.branchName || payload.branchId || 'main');
    const stamp = String(payload.createdAt || new Date().toISOString())
        .slice(0, 19)
        .replace(/[T:]/g, '-');

    if (window.__preferredBackupFileName) {
        const preferred = window.__preferredBackupFileName.replace(/\.json$/i, '');
        return preferred + '__' + scopeLabel + '.json';
    }

    return `${storeName}__${branchName}__${scopeLabel}__${stamp}.json`;
}

function updateSettingsOverview() {
    const texts = getSettingsSectionI18n();
    const currentBranchNameEl = document.getElementById('settings-current-branch-name');
    const storageModeEl = document.getElementById('settings-storage-mode-label');
    const vatRateEl = document.getElementById('settings-vat-rate-label');
    const autoPrintEl = document.getElementById('settings-auto-print-label');
    const branchId = SEC_getCurrentBranch() || nativeLocalStorage.getItem('selectedBranch') || 'main';

    if (currentBranchNameEl) currentBranchNameEl.textContent = getBranchName(branchId) || branchId || texts.notAvailable;
    if (storageModeEl) {
        if (!currentSubscriberId) {
            storageModeEl.textContent = texts.cloudModeUnknown;
        } else if (navigator.onLine) {
            storageModeEl.textContent = texts.cloudModeOnline;
        } else {
            storageModeEl.textContent = texts.cloudModeOffline;
        }
    }
    if (vatRateEl) vatRateEl.textContent = ((settings && settings.vatRate != null) ? settings.vatRate : 15) + '%';
    if (autoPrintEl) autoPrintEl.textContent = (settings && settings.autoPrintReceipt === true) ? texts.autoPrintOn : texts.autoPrintOff;
}

function refreshBackupSummaryUI() {
    const texts = getSettingsSectionI18n();
    const meta = getBackupMeta();
    const metaCreatedEl = document.getElementById('backup-last-created');
    const metaScopeEl = document.getElementById('backup-last-scope');
    const metaSizeEl = document.getElementById('backup-last-size');
    const metaKeysEl = document.getElementById('backup-last-keys');
    const productsEl = document.getElementById('backup-current-products');
    const salesEl = document.getElementById('backup-current-sales');
    const branchesEl = document.getElementById('backup-current-branches');
    const syncEl = document.getElementById('backup-current-sync');

    if (metaCreatedEl) {
        metaCreatedEl.textContent = meta?.createdAt
            ? new Date(meta.createdAt).toLocaleString(currentLang === 'ar' ? 'ar-SA' : 'en-US')
            : texts.noBackupYet;
    }
    if (metaScopeEl) {
        metaScopeEl.textContent = meta
            ? (meta.scope === 'branch'
                ? `${texts.branchBackupLabel}${meta.branchName ? ` - ${meta.branchName}` : ''}`
                : texts.fullBackupLabel)
            : texts.notAvailable;
    }
    if (metaSizeEl) metaSizeEl.textContent = meta ? formatBytes(meta.sizeBytes || 0) : texts.notAvailable;
    if (metaKeysEl) metaKeysEl.textContent = meta?.keyCount != null ? String(meta.keyCount) : '0';

    const localBranches = parseStoredValue(readStoredText('branches')) || [];
    const branchMapCount = Object.keys(window.REPORT_BRANCH_NAME_MAP || {}).length;
    const branchSelectCount = Math.max((document.getElementById('branch-selector')?.options?.length || 1) - 1, 0);
    const storedSyncQueue = Array.isArray(window.syncQueue)
        ? window.syncQueue
        : (parseStoredValue(readStoredText('syncQueue')) || []);
    const currentProducts = typeof getProductsList === 'function'
        ? getProductsList()
        : (Array.isArray(CURRENT_BRANCH_DATA?.products) ? CURRENT_BRANCH_DATA.products : []);
    const currentSales = typeof getSalesList === 'function'
        ? getSalesList()
        : (Array.isArray(CURRENT_BRANCH_DATA?.sales) ? CURRENT_BRANCH_DATA.sales : []);
    const branchesCount = Math.max(
        Array.isArray(localBranches) ? localBranches.length : 0,
        branchMapCount,
        branchSelectCount
    );

    if (productsEl) productsEl.textContent = String(currentProducts.length || 0);
    if (salesEl) salesEl.textContent = String(currentSales.length || 0);
    if (branchesEl) branchesEl.textContent = String(branchesCount || 0);
    if (syncEl) syncEl.textContent = String(Array.isArray(storedSyncQueue) ? storedSyncQueue.length : 0);
}

function getRestorableBackupPayload(rawData) {
    if (rawData && rawData.backupType === 'pos_backup' && rawData.storage && typeof rawData.storage === 'object') {
        return rawData;
    }

    const legacyStorage = {};
    let foundLegacyData = false;

    Object.keys(rawData || {}).forEach(key => {
        if (KEYS_TO_BACKUP.includes(key) || BACKUP_DYNAMIC_PREFIXES.some(prefix => key.startsWith(prefix))) {
            legacyStorage[key] = rawData[key];
            foundLegacyData = true;
        }
    });

    if (foundLegacyData) {
        const branchId = SEC_getCurrentBranch() || nativeLocalStorage.getItem('selectedBranch') || 'main';
        return {
            backupType: 'pos_backup',
            backupVersion: 1,
            createdAt: new Date().toISOString(),
            scope: 'full',
            branchId: branchId,
            branchName: getBranchName(branchId) || branchId,
            meta: {
                storeName: (settings && settings.storeName) || '',
                storageMode: storageMode || 'cloud',
                subscriberId: currentSubscriberId || null,
                lang: currentLang || 'ar'
            },
            stats: buildBackupStats(legacyStorage),
            storage: legacyStorage
        };
    }

    throw new Error('invalid_backup');
}

function mergeBranchScopedArray(existingValue, restoredValue, branchId) {
    const existingArray = Array.isArray(existingValue) ? existingValue : [];
    const restoredArray = Array.isArray(restoredValue) ? restoredValue : [];

    const keep = existingArray.filter(item => {
        const itemBranchId = item?.branchId || item?.data?.branchId || null;
        return itemBranchId && itemBranchId !== branchId;
    });

    return keep.concat(restoredArray);
}

function restoreBackupStorage(payload) {
    const branchId = payload.branchId || SEC_getCurrentBranch() || nativeLocalStorage.getItem('selectedBranch') || 'main';
    const storageEntries = payload.storage || {};
    const restoreKeys = Object.keys(storageEntries);

    if (payload.scope === 'full') {
        const keysToClear = getManagedBackupKeys('full', branchId);
        keysToClear.forEach(key => {
            if (key !== LAST_BACKUP_META_KEY) {
                removeStoredValue(key);
            }
        });
    } else {
        restoreKeys.forEach(key => {
            if (!['queue', 'syncQueue', 'pending_products'].includes(key)) {
                removeStoredValue(key);
            }
        });
    }

    restoreKeys.forEach(key => {
        const value = storageEntries[key];

        if (payload.scope === 'branch' && ['queue', 'syncQueue', 'pending_products'].includes(key)) {
            const existingValue = parseStoredValue(readStoredText(key));
            const mergedValue = mergeBranchScopedArray(existingValue, value, branchId);
            writeStoredJson(key, mergedValue);
            return;
        }

        writeStoredText(key, serializeStoredValue(value));
    });
}

function doBackup(scope) {
    const payload = buildBackupPayload(scope);
    const json = JSON.stringify(payload, null, 2);
    const blob = new Blob([json], { type: 'application/json' });
    const fileName = buildBackupFileName(payload);
    const meta = {
        createdAt: payload.createdAt,
        scope: payload.scope,
        branchId: payload.branchId,
        branchName: payload.branchName,
        fileName: fileName,
        sizeBytes: blob.size,
        keyCount: Object.keys(payload.storage || {}).length,
        stats: payload.stats
    };

    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);

    saveBackupMeta(meta);
    refreshBackupSummaryUI();
    window.__preferredBackupFileName = '';

    if (typeof showNotification === 'function') {
        showNotification(getSettingsSectionI18n().backupDone, 'success');
    }

    return meta;
}

function loadSettingsForm() {
    const storeNameInput = document.getElementById('store-name');
    const storeLegalNameInput = document.getElementById('store-legal-name');
    const storeVatNumberInput = document.getElementById('store-vat-number');
    const storePhoneInput = document.getElementById('store-phone');
    const storeAddressInput = document.getElementById('store-address');
    const vatRateInput = document.getElementById('vat-rate');
    const receiptFooterInput = document.getElementById('receipt-footer');
    const autoPrintReceiptInput = document.getElementById('auto-print-receipt');
    const storeLogoPreview = document.getElementById('store-logo-preview');

    if (storeNameInput) storeNameInput.value = settings.storeName || '';
    if (storeLegalNameInput) storeLegalNameInput.value = settings.storeLegalName || '';
    if (storeVatNumberInput) storeVatNumberInput.value = settings.vatNumber || '';
    if (storePhoneInput) storePhoneInput.value = settings.phone || '';
    if (storeAddressInput) storeAddressInput.value = settings.address || '';
    if (vatRateInput) vatRateInput.value = (settings.vatRate != null) ? settings.vatRate : 15;
    if (receiptFooterInput) receiptFooterInput.value = settings.receiptFooter || '';
    if (autoPrintReceiptInput) autoPrintReceiptInput.checked = settings.autoPrintReceipt === true;

    if (storeLogoPreview) {
        if (settings.storeLogo) {
            storeLogoPreview.src = settings.storeLogo;
            storeLogoPreview.style.display = 'inline-block';
        } else {
            storeLogoPreview.src = '';
            storeLogoPreview.style.display = 'none';
        }
    }

    if (typeof updateSidebarBrand === 'function') {
        updateSidebarBrand();
    }

    if (typeof updateSettingsOverview === 'function') {
        updateSettingsOverview();
    }

    if (typeof refreshBackupSummaryUI === 'function') {
        refreshBackupSummaryUI();
    }

    console.log("📋 Settings loaded:", settings.storeName || "No store name");
}

    function handleSettingsFormSubmit(e) {
    e.preventDefault();

    const storeName = document.getElementById('store-name').value.trim();
    const storeLegalName = document.getElementById('store-legal-name').value.trim();
    const vatNumber = document.getElementById('store-vat-number').value.trim();
    const phone = document.getElementById('store-phone').value.trim();
    const address = document.getElementById('store-address').value.trim();
    let vatRate = parseFloat(document.getElementById('vat-rate').value || '0');
    const receiptFooter = document.getElementById('receipt-footer').value.trim();
    const autoPrintReceipt = !!document.getElementById('auto-print-receipt')?.checked;

    if (isNaN(vatRate)) vatRate = 0;
    if (vatRate < 0) vatRate = 0;
    if (vatRate > 100) vatRate = 100;

    if (vatNumber && !/^\d{15}$/.test(vatNumber)) {
        const isArabic = (currentLang === 'ar');
        alert(isArabic ? '⚠️ الرقم الضريبي غير صحيح. يجب أن يتكون من 15 رقمًا.' : '⚠️ Invalid VAT number. It must be 15 digits.');
        return;
    }

    settings = {
        ...settings,
        storeName: storeName,
        storeLegalName: storeLegalName,
        storeLogo: settings.storeLogo || '',
        vatNumber: vatNumber,
        phone: phone,
        address: address,
        vatRate: vatRate,
        receiptFooter: receiptFooter,
        autoPrintReceipt: autoPrintReceipt,
        updatedAt: new Date().toISOString(),
        updatedBy: currentUser ? currentUser.username : 'system'
    };

    saveSettings();

    if (storageMode === 'cloud' && currentSubscriberId && db) {
        const branchId = SEC_getCurrentBranch();
        if (branchId) {
            const branchRef = db.collection("subscribers").doc(currentSubscriberId).collection("branches").doc(branchId);
            branchRef.set({ settings: settings, updatedAt: new Date().toISOString() }, { merge: true })
                .then(() => console.log("✅ Settings saved to Firebase for branch:", branchId))
                .catch(err => {
                    console.error("❌ Error saving settings to Firebase:", err);
                    if (typeof addToSyncQueue === 'function') {
                        addToSyncQueue({ type: 'settings_update', data: { settings: settings, branchId: branchId }, priority: 'low' });
                    }
                });
        }
    }

    if (typeof updateSidebarBrand === 'function') updateSidebarBrand();
    if (typeof updateSettingsOverview === 'function') updateSettingsOverview();
    if (typeof refreshBackupSummaryUI === 'function') refreshBackupSummaryUI();
    if (typeof renderCart === 'function') renderCart();

    const isArabic = (currentLang === 'ar');
    if (typeof showNotification === 'function') {
        showNotification(
            isArabic ? '✅ تم حفظ الإعدادات بنجاح.' : '✅ Settings saved successfully.',
            'success'
        );
    } else {
    alert(isArabic ? '✅ تم حفظ الإعدادات بنجاح.' : '✅ Settings saved successfully.');
    console.log("✅ Settings saved:", { storeName, vatRate, updatedAt: settings.updatedAt });
    }
}
    function saveSettings() {
    writeStoredJson('settings', settings);

    const currentBranch = SEC_getCurrentBranch();
    if (currentBranch) {
        writeStoredJson(`settings_${currentBranch}`, settings);
    }

    console.log("💾 Settings saved to offline cache");

    if (typeof updateSidebarBrand === 'function') {
        updateSidebarBrand();
    }

    if (typeof updateSettingsOverview === 'function') {
        updateSettingsOverview();
    }

    if (typeof refreshBackupSummaryUI === 'function') {
        refreshBackupSummaryUI();
    }

    if (storageMode === 'cloud' && currentSubscriberId && db && !navigator.onLine) {
        const branchId = SEC_getCurrentBranch();
        if (branchId && typeof addToSyncQueue === 'function') {
            addToSyncQueue({
                type: 'settings_update',
                data: { settings: settings, branchId: branchId, timestamp: Date.now() },
                priority: 'low'
            });
        }
    }
}

   async function loadSettings() {
    const currentBranch = SEC_getCurrentBranch();
    
    // 🔥 أولاً: محاولة تحميل من localStorage الخاص بالفرع
    const branchSettingsKey = `settings_${currentBranch}`;
    const localBranchSettings = readStoredText(branchSettingsKey);
    
    if (localBranchSettings) {
        try {
            const parsed = JSON.parse(localBranchSettings);
            if (parsed && Object.keys(parsed).length > 0) {
                settings = parsed;
                console.log(`📦 Settings loaded from branch localStorage: ${currentBranch}`);
                loadSettingsForm();
                return settings;
            }
        } catch (e) {
            console.warn("Error parsing branch settings:", e);
        }
    }
    
    // 🔥 ثانياً: محاولة تحميل من localStorage العام
    const generalSettings = readStoredText('settings');
    if (generalSettings) {
        try {
            const parsed = JSON.parse(generalSettings);
            if (parsed && Object.keys(parsed).length > 0) {
                settings = parsed;
                console.log(`📦 Settings loaded from general localStorage`);
                loadSettingsForm();
                
                // حفظ نسخة للفرع الحالي
                writeStoredJson(branchSettingsKey, settings);
                return settings;
            }
        } catch (e) {
            console.warn("Error parsing general settings:", e);
        }
    }
    
    // 🔥 ثالثاً: تحميل من Firebase إذا كان متصلاً
    if (storageMode === 'cloud' && db && currentSubscriberId && currentBranch && navigator.onLine) {
        try {
            const branchRef = db.collection("subscribers")
                .doc(currentSubscriberId)
                .collection("branches")
                .doc(currentBranch);
            
            const doc = await branchRef.get();
            if (doc.exists && doc.data().settings) {
                settings = doc.data().settings;
                console.log(`☁️ Settings loaded from Firebase for branch: ${currentBranch}`);
                
                // حفظ محلياً
                writeStoredJson('settings', settings);
                writeStoredJson(branchSettingsKey, settings);
                loadSettingsForm();
                return settings;
            }
        } catch (err) {
            console.error("❌ Error loading settings from Firebase:", err);
        }
    }
    
    // 🔥 رابعاً: إعدادات افتراضية
    if (!settings || Object.keys(settings).length === 0) {
        settings = {
            storeName: currentLang === 'ar' ? 'متجري' : 'My Store',
            storeLegalName: '',
            storeLogo: '',
            vatNumber: '',
            phone: '',
            address: '',
            vatRate: 15,
            receiptFooter: currentLang === 'ar' ? 'شكرًا لتسوقكم معنا' : 'Thank you for shopping with us',
            autoPrintReceipt: false,
            createdAt: new Date().toISOString()
        };
        saveSettings();
        console.log("📋 Default settings created");
        loadSettingsForm();
    }
    
    return settings;
}

async function syncSettingsToCloud(task) {
    if (!db || !currentSubscriberId) {
        return { success: false, error: 'لا يوجد اتصال بالسحابة' };
    }
    
    const branchId = task.data.branchId || SEC_getCurrentBranch();
    
    if (!branchId) {
        return { success: false, error: 'لا يوجد معرف للفرع' };
    }
    
    try {
        const branchRef = db.collection("subscribers")
            .doc(currentSubscriberId)
            .collection("branches")
            .doc(branchId);
        
        const settingsData = {
            settings: task.data.settings,
            updatedAt: new Date().toISOString(),
            syncedAt: new Date().toISOString()
        };
        
        await branchRef.set(settingsData, { merge: true });
        
        console.log(`✅ Settings synced to branch: ${branchId}`);
        
        return { success: true, data: settingsData };
        
    } catch (error) {
        console.error("❌ Error syncing settings:", error);
        return { success: false, error: error.message };
    }
}
async function executeSyncTask(task) {
    try {
        switch (task.type) {
            case 'sale':
                return await syncSaleToCloud(task);
            case 'product_update':
                return await syncProductToCloud(task.data);
            case 'customer_update':
                return await syncCustomerToCloud(task.data);
            case 'settings_update':
                return await syncSettingsToCloud(task);
            default:
                console.warn('⚠️ Unknown task type:', task.type);
                return { success: false, error: 'نوع المهمة غير معروف: ' + task.type };
        }
    } catch (error) {
        console.error('❌ Error executing task:', error);
        return { success: false, error: error.message };
    }
}
    function doRestore(file) {
        if (!file) return;
        var reader = new FileReader();
        reader.onload = function (e) {
            try {
                var rawData = JSON.parse(e.target.result);
                var payload = getRestorableBackupPayload(rawData);
                var texts = getSettingsSectionI18n();
                var confirmLines = [
                    texts.confirmRestorePrefix,
                    `${texts.scopeLabel}: ${payload.scope === 'branch' ? texts.branchBackupLabel : texts.fullBackupLabel}`,
                    `${texts.branchLabel}: ${payload.branchName || payload.branchId || '--'}`,
                    `${texts.keyCountLabel}: ${payload.stats?.keyCount || Object.keys(payload.storage || {}).length || 0}`
                ];

                if (payload.createdAt) {
                    confirmLines.push(
                        `${texts.createdAtLabel}: ${new Date(payload.createdAt).toLocaleString(currentLang === 'ar' ? 'ar-SA' : 'en-US')}`
                    );
                }

                if (!confirm(confirmLines.join('\n'))) return;

                restoreBackupStorage(payload);
                saveBackupMeta({
                    createdAt: payload.createdAt || new Date().toISOString(),
                    scope: payload.scope || 'full',
                    branchId: payload.branchId || null,
                    branchName: payload.branchName || payload.branchId || null,
                    fileName: file.name || '',
                    sizeBytes: file.size || 0,
                    keyCount: Object.keys(payload.storage || {}).length,
                    stats: payload.stats || buildBackupStats(payload.storage || {})
                });

                if (typeof showNotification === 'function') {
                    showNotification(texts.restoreDone, 'success');
                } else {
                    alert(texts.restoreDone);
                }

                setTimeout(function () {
                    location.reload();
                }, 500);
                return;
                if (!confirm(currentLang === 'ar' ? 'سيتم استبدال البيانات الحالية بالنسخة الاحتياطية، هل أنت متأكد؟' : 'Current data will be replaced with backup, are you sure?')) return;
                for (var i = 0; i < KEYS_TO_BACKUP.length; i++) {
                    var k = KEYS_TO_BACKUP[i];
                    if (data.hasOwnProperty(k)) {
                        writeStoredJson(k, data[k]);
                    }
                }
                alert(currentLang === 'ar' ? 'تمت الاستعادة بنجاح. سيتم إعادة تحميل الصفحة.' : 'Restore successful. Page will reload.');
                location.reload();
            } catch (err) {
                console.error('❌ Restore failed:', err);
                if (typeof showNotification === 'function') {
                    showNotification(getSettingsSectionI18n().invalidBackup, 'error');
                    return;
                }
                alert(currentLang === 'ar' ? 'ملف النسخة الاحتياطية غير صالح.' : 'Backup file is invalid.');
            }
        };
        reader.readAsText(file, 'utf-8');
    }

function initSettingsModuleUi() {
    if (window.__SETTINGS_MODULE_UI_BOUND__) {
        return;
    }

    const settingsForm = document.getElementById('settings-form');
    const reloadSettingsBtn = document.getElementById('reload-settings-btn');
    const backupBtn = document.getElementById('backup-btn');
    const backupBranchBtn = document.getElementById('backup-branch-btn');
    const restoreBtn = document.getElementById('restore-btn');
    const restoreInput = document.getElementById('restore-input');

    if (!settingsForm || !backupBtn || !restoreBtn || !restoreInput) {
        return;
    }

    window.__SETTINGS_MODULE_UI_BOUND__ = true;

    settingsForm.addEventListener('submit', handleSettingsFormSubmit);

    if (reloadSettingsBtn) {
        reloadSettingsBtn.addEventListener('click', async function () {
            if (typeof loadSettings === 'function') {
                await loadSettings();
            } else if (typeof loadSettingsForm === 'function') {
                loadSettingsForm();
            }
        });
    }

    backupBtn.addEventListener('click', function () {
        doBackup('full');
    });

    if (backupBranchBtn) {
        backupBranchBtn.addEventListener('click', function () {
            doBackup('branch');
        });
    }

    restoreBtn.addEventListener('click', function () {
        restoreInput.click();
    });

    restoreInput.addEventListener('change', function () {
        const file = this.files[0];
        if (file) doRestore(file);
        this.value = '';
    });
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSettingsModuleUi);
} else {
    initSettingsModuleUi();
}
