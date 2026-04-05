(function () {
function getOfflineBranchData(branchId) {
    const result = {
        products: [],
        sales: [],
        settings: {},
        users: []
    };

    if (!branchId) {
        return result;
    }

    if (typeof window.readCachedArray === 'function') {
        result.products = window.readCachedArray(`products_${branchId}`);
        result.sales = window.readCachedArray(`sales_${branchId}`);
        result.users = window.readCachedArray('users');
    }

    if (typeof window.readCachedObject === 'function') {
        result.settings = window.readCachedObject(`settings_${branchId}`);
    }

    return result;
}

function applyOfflineBranchData(branchId) {
    const offlineData = getOfflineBranchData(branchId);

    if (offlineData.products.length > 0) {
        window.products = offlineData.products;
        window.CURRENT_BRANCH_DATA.products = offlineData.products;
        console.log(`📦 Loaded ${offlineData.products.length} products from offline cache`);
    }

    if (offlineData.sales.length > 0) {
        window.sales = offlineData.sales;
        window.CURRENT_BRANCH_DATA.sales = offlineData.sales;
        console.log(`📊 Loaded ${offlineData.sales.length} sales from offline cache`);
    }

    if (offlineData.settings && Object.keys(offlineData.settings).length > 0) {
        window.settings = offlineData.settings;
        console.log('⚙️ Loaded settings from offline cache');
    }

    if (offlineData.users.length > 0) {
        window.users = offlineData.users;
    }
}

window.loadCloudDataForSubscriber = function loadCloudDataForSubscriber(subscriberId) {
    if (!window.db) {
        return Promise.resolve();
    }

    const MAX_SALES = 200;
    const branchId = typeof window.SEC_getCurrentBranch === 'function'
        ? window.SEC_getCurrentBranch()
        : null;

    console.log('☁️ Loading cloud data for subscriber:', subscriberId, 'branch:', branchId);

    if (!branchId) {
        console.warn('⚠️ No branch selected yet, waiting...');
        return new Promise(function (resolve) {
            setTimeout(function () {
                resolve(window.loadCloudDataForSubscriber(subscriberId));
            }, 500);
        });
    }

    return Promise.all([
        window.db.collection('subscribers').doc(subscriberId).get(),
        window.db.collection('subscribers').doc(subscriberId).collection('branches').doc(branchId).collection('products').get(),
        window.db.collection('subscribers').doc(subscriberId).collection('customers').get(),
        window.db.collection('subscribers').doc(subscriberId).collection('branches').doc(branchId).collection('sales').orderBy('createdAt', 'desc').limit(MAX_SALES).get(),
        window.db.collection('subscribers').doc(subscriberId).collection('branches').doc(branchId).get(),
        window.db.collection('subscribers').doc(subscriberId).collection('meta').doc('settings').get(),
        window.db.collection('subscribers').doc(subscriberId).collection('companyUsers').get()
    ]).then(function (results) {
        const subscriberDoc = results[0];
        const productsSnap = results[1];
        const customersSnap = results[2];
        const salesSnap = results[3];
        const branchDoc = results[4];
        const settingsDoc = results[5];
        const usersSnap = results[6];

        if (subscriberDoc.exists) {
            const subData = subscriberDoc.data();
            window.currentSubscriberData = subData;

            const now = new Date();

            if (subData.status && subData.status !== 'active') {
                alert(
                    window.currentLang === 'ar'
                        ? '⚠️ الاشتراك غير مفعّل، الرجاء التواصل مع الدعم.'
                        : '⚠️ Subscription is not active, please contact support.'
                );
                throw new Error('Subscription not active');
            }

            if (subData.expireAt && subData.expireAt.toDate && subData.expireAt.toDate() < now) {
                alert(
                    window.currentLang === 'ar'
                        ? '⚠️ انتهت مدة الاشتراك، الرجاء تجديد الاشتراك.'
                        : '⚠️ Subscription has expired, please renew.'
                );
                throw new Error('Subscription expired');
            }

            if (subData.expireAt && subData.expireAt.toDate) {
                const diffMs = subData.expireAt.toDate() - now;
                const diffDays = diffMs / (1000 * 60 * 60 * 24);
                if (diffDays >= 0 && diffDays <= 5) {
                    const message = window.currentLang === 'ar'
                        ? ('⚠️ تنبيه: سينتهي اشتراكك خلال ' + Math.ceil(diffDays) + ' يوم.')
                        : ('⚠️ Warning: your subscription will expire in ' + Math.ceil(diffDays) + ' day(s).');
                    setTimeout(function () {
                        alert(message);
                    }, 1000);
                }
            }

            console.log('✅ Subscriber loaded:', subData.storeName || subData.name || subData.id);
        } else {
            alert(window.currentLang === 'ar' ? '❌ رقم المشترك غير صحيح.' : '❌ Invalid subscriber ID.');
            throw new Error('Subscriber doc not found');
        }

        const branchProducts = [];
        productsSnap.forEach(function (doc) {
            const data = doc.data() || {};
            data.id = doc.id;
            data.branchId = branchId;
            if (data.taxable === undefined) {
                data.taxable = true;
            }
            branchProducts.push(data);
        });
        window.products = branchProducts;

        if (!window.CURRENT_BRANCH_DATA) {
            window.CURRENT_BRANCH_DATA = { products: [], sales: [] };
        }
        window.CURRENT_BRANCH_DATA.products = branchProducts;
        console.log(`📦 Loaded ${branchProducts.length} products from branch: ${branchId}`);

        window.customers = customersSnap.docs.map(function (doc) {
            const data = doc.data() || {};
            data.id = doc.id;
            return data;
        });

        if (typeof window.ensureCashCustomerExists === 'function') {
            window.ensureCashCustomerExists();
        }
        console.log(`👥 Loaded ${window.customers.length} customers`);

        window.users = usersSnap.docs.map(function (doc) {
            const data = doc.data() || {};
            return {
                id: doc.id,
                username: data.username || '',
                name: data.name || data.username || '',
                globalRole: data.globalRole || 'staff',
                branchRoles: data.branchRoles || {}
            };
        });

        const branchSales = [];
        salesSnap.forEach(function (doc) {
            const data = doc.data() || {};
            data.id = doc.id;
            data.branchId = branchId;
            branchSales.push(data);
        });
        window.sales = branchSales;
        window.CURRENT_BRANCH_DATA.sales = branchSales;
        console.log(`📊 Loaded ${branchSales.length} sales from branch: ${branchId}`);

        if (branchDoc.exists && branchDoc.data().settings) {
            window.settings = branchDoc.data().settings;
            console.log(`⚙️ Settings loaded from branch: ${branchId}`);
        } else if (settingsDoc.exists) {
            window.settings = settingsDoc.data();
            console.log('⚙️ Settings loaded from meta (fallback)');

            const branchRef = window.db.collection('subscribers')
                .doc(subscriberId)
                .collection('branches')
                .doc(branchId);

            branchRef.set({ settings: window.settings }, { merge: true })
                .then(function () {
                    console.log('✅ Settings saved to branch');
                })
                .catch(function (error) {
                    console.error('❌ Error saving settings to branch:', error);
                });
        }

        if (!window.settings || Object.keys(window.settings).length === 0) {
            window.settings = {
                storeName: window.currentLang === 'ar' ? 'متجري' : 'My Store',
                storeLegalName: '',
                vatNumber: '',
                phone: '',
                address: '',
                vatRate: 15,
                receiptFooter: window.currentLang === 'ar' ? 'شكرًا لتسوقكم معنا' : 'Thank you for shopping with us',
                autoPrintReceipt: false,
                createdAt: new Date().toISOString()
            };
            console.log('📋 Using default settings');
        }

        if (typeof window.saveProducts === 'function') window.saveProducts();
        if (typeof window.saveCustomers === 'function') window.saveCustomers();
        if (typeof window.saveSettings === 'function') window.saveSettings();
        if (typeof window.saveUsers === 'function') window.saveUsers();

        if (typeof window.loadSettingsForm === 'function') {
            window.loadSettingsForm();
        }

        if (typeof window.buildCategoryTabs === 'function') window.buildCategoryTabs();
        if (typeof window.buildCategoryOptions === 'function') window.buildCategoryOptions();
        if (typeof window.renderProductsGrid === 'function') window.renderProductsGrid();
        if (typeof window.renderProductsTable === 'function') window.renderProductsTable();
        if (typeof window.renderDashboard === 'function') window.renderDashboard();

        if (typeof window.debugDataLoad === 'function') {
            window.debugDataLoad();
        }

        console.log(
            '✅ Cloud data loaded successfully:\n' +
            `   📦 Products: ${window.products.length}\n` +
            `   👥 Customers: ${window.customers.length}\n` +
            `   📊 Sales: ${window.sales.length}\n` +
            `   🏢 Branch: ${branchId}\n` +
            `   ⚙️ Settings: ${window.settings.storeName || 'Not set'}`
        );

        if (navigator.onLine && window.syncQueue && window.syncQueue.length > 0 && typeof window.processSyncQueue === 'function') {
            console.log(`🔄 Found ${window.syncQueue.length} pending tasks, starting sync...`);
            setTimeout(function () {
                window.processSyncQueue();
            }, 2000);
        }

        if (navigator.onLine && typeof window.syncPendingProducts === 'function') {
            setTimeout(function () {
                window.syncPendingProducts();
            }, 3000);
        }

        return {
            products: window.products,
            customers: window.customers,
            sales: window.sales,
            settings: window.settings,
            branchId: branchId
        };
    }).catch(function (error) {
        console.error('❌ Error loading cloud data:', error);
        applyOfflineBranchData(typeof window.SEC_getCurrentBranch === 'function' ? window.SEC_getCurrentBranch() : branchId);

        const message = window.currentLang === 'ar'
            ? '❌ حدث خطأ في تحميل البيانات من السحابة. سيتم العمل بوضع غير متصل.'
            : '❌ Error loading data from cloud. Working in offline mode.';
        alert(message);

        throw error;
    });
};

window.testFirebaseConnection = async function testFirebaseConnection() {
    const activeDb = window.db || null;

    if (!window.currentSubscriberId) {
        return { connected: false, skipped: true, error: 'لا يوجد مشترك مسجل حالياً' };
    }

    if (!window.firebase || !firebase.apps || !firebase.apps.length || !activeDb) {
        return { connected: false, skipped: true, error: 'Firebase غير مهيأ بعد' };
    }

    try {
        await activeDb.collection('subscribers')
            .doc(window.currentSubscriberId)
            .collection('test')
            .doc('connection_test')
            .get();

        return { connected: true, timestamp: new Date().toISOString() };
    } catch (error) {
        console.error('❌ فشل اختبار اتصال Firebase:', error);
        return { connected: false, error: error.message };
    }
};

if (!window.__FIREBASE_CONNECTION_MONITOR_STARTED__) {
    window.__FIREBASE_CONNECTION_MONITOR_STARTED__ = true;

    setInterval(async function () {
        if (window.storageMode === 'cloud' && navigator.onLine && window.currentSubscriberId) {
            const testResult = await window.testFirebaseConnection();
            if (testResult.skipped) {
                return;
            }
            if (!testResult.connected) {
                console.warn('⚠️ مشكلة في اتصال Firebase:', testResult.error);
                if (typeof window.showNotification === 'function') {
                    window.showNotification(
                        window.currentLang === 'ar' ? 'مشكلة في اتصال السحابة' : 'Cloud connection issue',
                        'error'
                    );
                }
            }
        }
    }, 60000);
}
})();
