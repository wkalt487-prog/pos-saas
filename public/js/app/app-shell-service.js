(function () {
let appShellInitialized = false;
let statusMonitorInitialized = false;
let quickSyncBound = false;
let activeSectionPersistenceBound = false;
let accessibilityTweaksBound = false;
let branchChangePatched = false;
let backupPatched = false;

function getCurrentUserSafe() {
    return window.currentUser || null;
}

function getPlanSafe() {
    if (typeof window.getCurrentPlan === 'function') {
        return window.getCurrentPlan();
    }
    return 'basic';
}

function updateSidebarMetaInfo() {
    const branchChip = document.getElementById('sidebar-branch-chip');
    const syncChip = document.getElementById('sidebar-sync-chip');

    if (branchChip) {
        let branchName = '--';
        try {
            const branchId = typeof window.SEC_getCurrentBranch === 'function'
                ? window.SEC_getCurrentBranch()
                : '';
            if (branchId) {
                branchName = typeof window.getBranchName === 'function'
                    ? (window.getBranchName(branchId) || branchId)
                    : branchId;
            }
        } catch (error) {
            branchName = '--';
        }

        branchChip.textContent = (document.documentElement.dir === 'rtl' ? '🏢 الفرع: ' : '🏢 Branch: ') + branchName;
        branchChip.title = branchName;
    }

    if (!syncChip) {
        return;
    }

    let pending = 0;
    try {
        pending = Array.isArray(window.syncQueue)
            ? window.syncQueue.filter(function (task) {
                return task && task.status !== 'completed';
            }).length
            : 0;
    } catch (error) {
        pending = 0;
    }

    syncChip.classList.remove('online', 'offline', 'syncing');

    if (!navigator.onLine) {
        syncChip.classList.add('offline');
        syncChip.textContent = document.documentElement.dir === 'rtl' ? '🟠 أوفلاين' : '🟠 Offline';
        return;
    }

    if (pending > 0) {
        syncChip.classList.add('syncing');
        syncChip.textContent = (document.documentElement.dir === 'rtl' ? '🔄 انتظار: ' : '🔄 Pending: ') + pending;
        return;
    }

    syncChip.classList.add('online');
    syncChip.textContent = document.documentElement.dir === 'rtl' ? '🟢 متصل' : '🟢 Online';
}

window.updateSidebarMetaInfo = updateSidebarMetaInfo;

window.updateHeaderUserName = function updateHeaderUserName() {
    const activeUser = getCurrentUserSafe();
    if (!activeUser) return;

    const nameEl = document.getElementById('cu-name');
    const rolePill = document.getElementById('cu-role-pill');
    const planPill = document.getElementById('cu-plan-pill');

    if (!nameEl || !rolePill || !planPill) return;

    const displayName = activeUser.name || activeUser.username || activeUser.email || 'مستخدم';
    nameEl.textContent = displayName;

    let role = null;
    if (activeUser.globalRole === 'owner') {
        role = 'owner';
    } else if (activeUser.globalRole === 'general_manager') {
        role = 'general_manager';
    } else if (typeof window.ENT_getCurrentBranchRole === 'function') {
        role = window.ENT_getCurrentBranchRole();
    }

    let roleLabel = 'غير معروف';
    let roleClass = '';

    if (role === 'owner') {
        roleLabel = '👑 مالك';
        roleClass = 'manager';
    } else if (role === 'general_manager') {
        roleLabel = '🛡 مدير عام';
        roleClass = 'manager';
    } else if (role === 'branch_manager') {
        roleLabel = '🏢 مدير فرع';
        roleClass = 'manager';
    } else if (role === 'cashier') {
        roleLabel = '💰 كاشير';
        roleClass = 'cashier';
    } else if (role === 'staff') {
        roleLabel = '👤 موظف';
    }

    rolePill.textContent = roleLabel;
    rolePill.className = 'current-user-role-pill';
    if (roleClass) {
        rolePill.classList.add(roleClass);
    }

    const plan = getPlanSafe();
    let planText = 'Basic (للمتاجر الصغيرة)';
    let planClass = 'basic';

    if (plan === 'standard') {
        planText = 'Standard (للمنشآت المتوسطة)';
        planClass = 'standard';
    } else if (plan === 'pro') {
        planText = 'Pro (للمشاريع الكبيرة / الفروع)';
        planClass = 'pro';
    }

    planPill.textContent = planText;
    planPill.className = 'current-plan-pill';
    planPill.classList.add(planClass);

    updateSidebarMetaInfo();
};

window.updatePlanBanner = function updatePlanBanner() {
    const button = document.getElementById('sidebar-upgrade-btn');
    if (!button) return;

    const plan = getPlanSafe();
    button.classList.remove('hidden');

    if (plan === 'pro') {
        button.classList.add('hidden');
        return;
    }

    button.textContent = 'ترقية';
    button.onclick = function () {
        const whatsappNumber = '966578041421';
        const message = encodeURIComponent(
            'مرحبًا، أود ترقية الاشتراك في نظام الكاشير (الخطة الحالية: ' + plan + ').'
        );
        window.open('https://wa.me/' + whatsappNumber + '?text=' + message, '_blank');
    };
};

window.debugDataLoad = function debugDataLoad() {
    const productsList = typeof window.getProductsList === 'function'
        ? window.getProductsList()
        : (window.products || []);
    const customersList = window.customers || [];
    const salesList = typeof window.getSalesList === 'function'
        ? window.getSalesList()
        : (window.sales || []);

    console.log('=== فحص البيانات المحملة ===');
    console.log('الوضع:', window.storageMode);
    console.log('رقم المشترك:', window.currentSubscriberId);
    console.log('عدد المنتجات:', productsList.length);
    console.log('عدد العملاء:', customersList.length);
    console.log('عدد الفواتير:', salesList.length);

    if (salesList.length > 0) {
        console.log('أحدث فاتورة:', salesList[0]);
        console.log('تاريخ أحدث فاتورة:', salesList[0].date || salesList[0].createdAt);
    }

    const today = (new Date()).toISOString().slice(0, 10);
    let todaySales = 0;
    let todayCount = 0;

    for (let i = 0; i < salesList.length; i++) {
        const sale = salesList[i];
        const saleDate = sale.date || sale.createdAt || '';
        if (!saleDate || saleDate.slice(0, 10) !== today) continue;

        todayCount += 1;
        const sign = sale.type === 'return' ? -1 : 1;
        const total = sale.totals && typeof sale.totals.grandTotal === 'number'
            ? sale.totals.grandTotal
            : (sale.total || 0);
        todaySales += sign * total;
    }

    console.log('مبيعات اليوم (محسوبة):', todaySales.toFixed(2));
    console.log('عدد فواتير اليوم:', todayCount);
    console.log('=== نهاية الفحص ===');
};

window.showApp = function showApp() {
    const loginSection = document.getElementById('login-section');
    const appWrapper = document.getElementById('app-wrapper');

    if (loginSection) loginSection.style.display = 'none';
    if (appWrapper) appWrapper.style.display = 'block';

    if (typeof window.updateHeaderUserName === 'function') {
        window.updateHeaderUserName();
    }

    if (typeof window.applyPlanUI === 'function') {
        window.applyPlanUI();
    }
    if (typeof window.updatePlanBanner === 'function') {
        window.updatePlanBanner();
    }
    if (typeof window.controlUsersManagementSection === 'function') {
        window.controlUsersManagementSection();
    }

    (async function () {
        if (typeof window.ENT_fillBranchSelector === 'function') {
            await window.ENT_fillBranchSelector();
        }
        if (typeof window.ENT_bindBranchSelector === 'function') {
            window.ENT_bindBranchSelector();
        }

        let branchId = typeof window.SEC_getCurrentBranch === 'function'
            ? window.SEC_getCurrentBranch()
            : null;

        if (!branchId) {
            const select = document.getElementById('branch-selector');
            if (select && select.options.length > 0 && select.options[0].value) {
                branchId = select.options[0].value;
                if (window.currentUser) {
                    window.currentUser.selectedBranch = branchId;
                }
                localStorage.setItem('selectedBranch', branchId);
                select.value = branchId;
            }
        }

        if (typeof window.ENT_applyUIPermissions === 'function') {
            window.ENT_applyUIPermissions();
        }
        if (typeof window.ENT_secureSections === 'function') {
            window.ENT_secureSections();
        }

        if (typeof window.loadBranches === 'function') window.loadBranches();
        if (typeof window.renderBranchSwitcher === 'function') window.renderBranchSwitcher();
        if (typeof window.populateReportBranchFilter === 'function') window.populateReportBranchFilter();
        if (typeof window.initBranchesManagement === 'function') window.initBranchesManagement();

        if (typeof window.loadSettings === 'function') await window.loadSettings();
        if (typeof window.loadBranchProducts === 'function') await window.loadBranchProducts();
        if (typeof window.loadSales === 'function') await window.loadSales();

        if ((!window.CURRENT_BRANCH_DATA || !Array.isArray(window.CURRENT_BRANCH_DATA.products) || !window.CURRENT_BRANCH_DATA.products.length)
            && typeof window.getProductsList === 'function') {
            window.CURRENT_BRANCH_DATA.products = window.getProductsList();
        }

        if (typeof window.renderAll === 'function') {
            window.renderAll();
        }

        if (typeof window.refreshCashierFiltersFromSales === 'function') {
            window.refreshCashierFiltersFromSales();
        }

        if (window.storageMode === 'cloud' && typeof window.renderDashboard === 'function') {
            window.renderDashboard();
        }

        if (typeof window.updateSidebarBrand === 'function') {
            window.updateSidebarBrand();
        }

        updateSidebarMetaInfo();
        setTimeout(restoreLastSection, 250);
    })();
};

window.logout = function logout() {
    window.currentUser = null;
    window.currentSubscriberId = null;
    window.currentSubscriberData = null;
    window.storageMode = 'cloud';

    localStorage.removeItem('currentUser');
    localStorage.removeItem('subscriberId');
    localStorage.removeItem('selectedBranch');
    localStorage.setItem('storageMode', 'cloud');

    const appWrapper = document.getElementById('app-wrapper');
    const loginSection = document.getElementById('login-section');
    if (appWrapper) appWrapper.style.display = 'none';
    if (loginSection) loginSection.style.display = 'flex';
};

window.setActiveSection = function setActiveSection(sectionId) {
    const sections = document.getElementsByTagName('section');
    for (let i = 0; i < sections.length; i++) {
        sections[i].classList.remove('active');
        if (sections[i].id === sectionId) {
            sections[i].classList.add('active');
        }
    }

    const navButtons = document.getElementsByClassName('nav-btn');
    for (let i = 0; i < navButtons.length; i++) {
        navButtons[i].classList.remove('active');
        if (navButtons[i].getAttribute('data-section') === sectionId) {
            navButtons[i].classList.add('active');
        }
    }

    if (sectionId === 'users-management-section') {
        setTimeout(function () {
            if (typeof window.loadBranchesIntoCloudUserSelect === 'function') {
                window.loadBranchesIntoCloudUserSelect();
            }
            if (typeof window.loadCloudUsersList === 'function') {
                window.loadCloudUsersList();
            }
        }, 300);
    }

    if (sectionId === 'settings-section') {
        setTimeout(async function () {
            if (typeof window.loadSettings === 'function') {
                await window.loadSettings();
            } else if (typeof window.loadSettingsForm === 'function') {
                window.loadSettingsForm();
            }

            if (typeof window.updateSettingsOverview === 'function') {
                window.updateSettingsOverview();
            }
            if (typeof window.refreshBackupSummaryUI === 'function') {
                window.refreshBackupSummaryUI();
            }
        }, 150);
    }

    if (sectionId !== 'pos-section' && typeof window.closePosCart === 'function') {
        window.closePosCart();
    }

    if (typeof window.updateDynamicTexts === 'function') {
        window.updateDynamicTexts();
    }
};

window.getStoreInitials = function getStoreInitials(name) {
    const clean = String(name || '').trim();
    if (!clean) return '💼';
    const words = clean.split(/\s+/).filter(Boolean).slice(0, 2);
    if (!words.length) return '💼';
    const initials = words.map(function (word) {
        return word.charAt(0);
    }).join('').toUpperCase();
    return initials || '💼';
};

window.updateSidebarBrand = function updateSidebarBrand() {
    const nameEl = document.getElementById('sidebar-store-name');
    const subtitleEl = document.getElementById('sidebar-store-subtitle');
    const logoEl = document.getElementById('sidebar-store-logo');
    const fallbackEl = document.getElementById('sidebar-store-logo-fallback');
    const brandLogo = document.getElementById('sidebar-brand-logo');
    const activeSettings = window.settings || {};
    const storeName = activeSettings.storeName || 'متجري';
    const legalName = activeSettings.storeLegalName || 'نظام كاشير ذكي';

    if (nameEl) {
        nameEl.textContent = storeName;
        nameEl.title = storeName;
    }
    if (subtitleEl) {
        subtitleEl.textContent = legalName;
        subtitleEl.title = legalName;
    }

    if (logoEl && fallbackEl) {
        if (activeSettings.storeLogo) {
            logoEl.src = activeSettings.storeLogo;
            logoEl.style.display = 'block';
            fallbackEl.style.display = 'none';
            if (brandLogo) {
                brandLogo.classList.add('has-image');
                brandLogo.classList.remove('is-fallback');
            }
        } else {
            logoEl.src = '';
            logoEl.style.display = 'none';
            fallbackEl.style.display = 'inline-flex';
            fallbackEl.textContent = window.getStoreInitials(storeName);
            if (brandLogo) {
                brandLogo.classList.remove('has-image');
                brandLogo.classList.add('is-fallback');
            }
        }
    }

    updateSidebarMetaInfo();
};

window.updateSidebarStoreName = function updateSidebarStoreName() {
    if (typeof window.updateSidebarBrand === 'function') {
        window.updateSidebarBrand();
    }
};

window.readFileAsDataURL = function readFileAsDataURL(file) {
    return new Promise(function (resolve, reject) {
        const reader = new FileReader();
        reader.onload = function () { resolve(reader.result); };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
};

window.setupMobileMenu = function setupMobileMenu() {
    const sidebar = document.getElementById('sidebar');
    const menuBtn = document.getElementById('mobile-menu-btn');
    const overlay = document.getElementById('mobile-overlay');
    const desktopBreakpoint = 992;

    if (!sidebar || sidebar.dataset.mobileMenuBound === '1') {
        return;
    }
    sidebar.dataset.mobileMenuBound = '1';

    function isMobileViewport() {
        return window.innerWidth <= desktopBreakpoint;
    }

    function openMobileMenu() {
        sidebar.classList.add('mobile-open');
        if (overlay) overlay.classList.add('active');
    }

    function closeMobileMenu() {
        sidebar.classList.remove('mobile-open');
        if (overlay) overlay.classList.remove('active');
    }

    function toggleDesktopSidebar() {
        sidebar.classList.toggle('desktop-hidden');
        localStorage.setItem('sidebarDesktopHidden', sidebar.classList.contains('desktop-hidden') ? '1' : '0');
    }

    function applySidebarState() {
        if (isMobileViewport()) {
            sidebar.classList.remove('desktop-hidden');
            closeMobileMenu();
            return;
        }

        const desktopHidden = localStorage.getItem('sidebarDesktopHidden') === '1';
        sidebar.classList.toggle('desktop-hidden', desktopHidden);
        closeMobileMenu();
    }

    function handleMenuToggle() {
        if (isMobileViewport()) {
            if (sidebar.classList.contains('mobile-open')) closeMobileMenu();
            else openMobileMenu();
            return;
        }
        toggleDesktopSidebar();
    }

    if (menuBtn) {
        menuBtn.addEventListener('click', handleMenuToggle);
    }
    if (overlay) {
        overlay.addEventListener('click', closeMobileMenu);
    }

    document.querySelectorAll('.nav-btn').forEach(function (button) {
        button.addEventListener('click', function () {
            if (isMobileViewport()) {
                closeMobileMenu();
            }
        });
    });

    window.addEventListener('resize', applySidebarState);
    applySidebarState();
};

function bindLoginForm() {
    const form = document.getElementById('login-form');
    if (!form || form.dataset.appShellBound === '1') {
        return;
    }
    form.dataset.appShellBound = '1';

    form.addEventListener('submit', function (event) {
        event.preventDefault();

        const usernameInput = document.getElementById('login-username');
        const passwordInput = document.getElementById('login-password');
        const subscriberIdInput = document.getElementById('subscriber-id');

        const username = usernameInput ? usernameInput.value.trim() : '';
        const password = passwordInput ? passwordInput.value.trim() : '';
        const subscriberId = subscriberIdInput ? subscriberIdInput.value.trim() : '';

        if (!subscriberId) {
            alert(window.currentLang === 'ar' ? 'الرجاء إدخال رقم المشترك' : 'Please enter subscriber ID');
            return;
        }

        window.storageMode = 'cloud';
        window.currentSubscriberId = subscriberId;
        localStorage.setItem('storageMode', 'cloud');

        if (typeof window.loginCloudUser === 'function') {
            window.loginCloudUser(subscriberId, username, password);
        }

        if (typeof window.ENT_fillBranchSelector === 'function') {
            setTimeout(window.ENT_fillBranchSelector, 1000);
        }
    });
}

function bindLogoutButton() {
    const logoutButton = document.getElementById('logout-btn');
    if (!logoutButton || logoutButton.dataset.appShellBound === '1') {
        return;
    }
    logoutButton.dataset.appShellBound = '1';

    logoutButton.addEventListener('click', function () {
        const confirmed = confirm(window.currentLang === 'ar' ? 'هل تريد تسجيل الخروج؟' : 'Do you want to logout?');
        if (confirmed && typeof window.logout === 'function') {
            window.logout();
        }
    });
}

function bindNavigationButtons() {
    const navButtons = document.getElementsByClassName('nav-btn');
    for (let i = 0; i < navButtons.length; i++) {
        const button = navButtons[i];
        if (button.dataset.appSectionBound === '1') {
            continue;
        }
        button.dataset.appSectionBound = '1';
        button.addEventListener('click', function () {
            const sectionId = this.getAttribute('data-section');
            if (typeof window.setActiveSection === 'function') {
                window.setActiveSection(sectionId);
            }
            if (sectionId === 'reports-section' && typeof window.renderReports === 'function') {
                window.renderReports();
            }
            if (sectionId === 'sync-monitor-section' && typeof window.refreshQueueView === 'function') {
                window.refreshQueueView();
            }
        });
    }
}

function bindLanguageButtons() {
    document.querySelectorAll('.lang-btn').forEach(function (button) {
        if (button.dataset.langBound === '1') {
            return;
        }
        button.dataset.langBound = '1';
        button.addEventListener('click', function () {
            if (typeof window.switchLanguage === 'function') {
                window.switchLanguage(this.getAttribute('data-lang'));
            }
        });
    });
}

function bindPosControls() {
    const searchInput = document.getElementById('product-search-input');
    if (searchInput && searchInput.dataset.appShellBound !== '1') {
        searchInput.dataset.appShellBound = '1';
        const debouncedSearch = typeof window.debounce === 'function'
            ? window.debounce(window.renderProductsGrid, 300)
            : window.renderProductsGrid;
        searchInput.addEventListener('input', debouncedSearch);
    }

    const discountInput = document.getElementById('discount-input');
    if (discountInput && discountInput.dataset.appShellBound !== '1') {
        discountInput.dataset.appShellBound = '1';
        discountInput.addEventListener('input', window.renderCart);
    }

    const clearCartButton = document.getElementById('clear-cart-btn');
    if (clearCartButton && clearCartButton.dataset.appShellBound !== '1') {
        clearCartButton.dataset.appShellBound = '1';
        clearCartButton.addEventListener('click', function () {
            const confirmed = confirm(window.currentLang === 'ar' ? 'تفريغ السلة؟' : 'Clear cart?');
            if (confirmed && typeof window.clearCart === 'function') {
                window.clearCart();
            }
            if (typeof window.closePosCart === 'function') {
                window.closePosCart();
            }
        });
    }

    const completeSaleButton = document.getElementById('complete-sale-btn');
    if (completeSaleButton && completeSaleButton.dataset.appShellBound !== '1') {
        completeSaleButton.dataset.appShellBound = '1';
        completeSaleButton.addEventListener('click', window.completeSale);
    }

    const mobileCartBar = document.getElementById('mobile-cart-bar');
    if (mobileCartBar && mobileCartBar.dataset.appShellBound !== '1') {
        mobileCartBar.dataset.appShellBound = '1';
        mobileCartBar.addEventListener('click', function () {
            if (typeof window.openPosCart === 'function') {
                window.openPosCart();
            }
        });
    }

    const cartCloseButton = document.getElementById('cart-close-btn');
    if (cartCloseButton && cartCloseButton.dataset.appShellBound !== '1') {
        cartCloseButton.dataset.appShellBound = '1';
        cartCloseButton.addEventListener('click', function () {
            if (typeof window.closePosCart === 'function') {
                window.closePosCart();
            }
        });
    }

    const returnModeButton = document.getElementById('return-mode-btn');
    if (returnModeButton && returnModeButton.dataset.appShellBound !== '1') {
        returnModeButton.dataset.appShellBound = '1';
        returnModeButton.addEventListener('click', function () {
            window.isReturnMode = !window.isReturnMode;
            if (window.isReturnMode) {
                this.classList.add('active');
                this.textContent = '🔁 ' + (window.currentLang === 'ar' ? 'وضع المرتجع (مفعل)' : 'Return Mode (Active)');
            } else {
                this.classList.remove('active');
                this.textContent = '🔁 ' + (window.currentLang === 'ar' ? 'وضع المرتجع' : 'Return Mode');
            }
        });
    }

    const barcodeInput = document.getElementById('barcode-input');
    if (barcodeInput && barcodeInput.dataset.appShellBound !== '1') {
        barcodeInput.dataset.appShellBound = '1';
        barcodeInput.addEventListener('keydown', function (event) {
            if (event.key !== 'Enter' && event.keyCode !== 13) {
                return;
            }

            const code = this.value.trim();
            if (!code) return;

            const product = typeof window.findProductByBarcode === 'function'
                ? window.findProductByBarcode(code)
                : null;

            if (!product) {
                alert(window.currentLang === 'ar'
                    ? 'لم يتم العثور على منتج بهذا الباركود.'
                    : 'No product found with this barcode.');
                return;
            }

            if (typeof window.addProductToCart === 'function') {
                window.addProductToCart(product);
            }
            this.value = '';
        });
    }

    const printLastInvoiceButton = document.getElementById('print-last-invoice-btn');
    if (printLastInvoiceButton && printLastInvoiceButton.dataset.appShellBound !== '1') {
        printLastInvoiceButton.dataset.appShellBound = '1';
        printLastInvoiceButton.addEventListener('click', function () {
            if (!window.lastInvoice) {
                alert(window.currentLang === 'ar' ? 'لا توجد فاتورة للطباعة.' : 'No invoice to print.');
                return;
            }
            if (typeof window.prepareReceiptAndPrint === 'function') {
                window.prepareReceiptAndPrint(window.lastInvoice);
            }
        });
    }

    if (typeof window.setupPaymentHandlers === 'function') {
        window.setupPaymentHandlers();
    }
    if (typeof window.setupMobileMenu === 'function') {
        window.setupMobileMenu();
    }

    const productForm = document.getElementById('product-form');
    if (productForm && productForm.dataset.appShellBound !== '1') {
        productForm.dataset.appShellBound = '1';
        productForm.addEventListener('submit', window.handleProductFormSubmit);
    }

    const productFormReset = document.getElementById('product-form-reset');
    if (productFormReset && productFormReset.dataset.appShellBound !== '1') {
        productFormReset.dataset.appShellBound = '1';
        productFormReset.addEventListener('click', window.resetProductForm);
    }

    const customerForm = document.getElementById('customer-form');
    if (customerForm && customerForm.dataset.appShellBound !== '1') {
        customerForm.dataset.appShellBound = '1';
        customerForm.addEventListener('submit', window.handleCustomerFormSubmit);
    }

    const customerFormReset = document.getElementById('customer-form-reset');
    if (customerFormReset && customerFormReset.dataset.appShellBound !== '1') {
        customerFormReset.dataset.appShellBound = '1';
        customerFormReset.addEventListener('click', window.resetCustomerForm);
    }

    if (typeof window.initReportsSection === 'function') {
        window.initReportsSection();
    }

    const posScanButton = document.getElementById('scan-pos-barcode-btn');
    if (posScanButton && posScanButton.dataset.appShellBound !== '1') {
        posScanButton.dataset.appShellBound = '1';
        posScanButton.addEventListener('click', function () {
            if (typeof window.openScanner === 'function') {
                window.openScanner('pos');
            }
        });
    }

    const productScanButton = document.getElementById('scan-product-barcode-btn');
    if (productScanButton && productScanButton.dataset.appShellBound !== '1') {
        productScanButton.dataset.appShellBound = '1';
        productScanButton.addEventListener('click', function () {
            if (typeof window.openScanner === 'function') {
                window.openScanner('product');
            }
        });
    }

    const closeScanModalButton = document.getElementById('close-scan-modal-btn');
    if (closeScanModalButton && closeScanModalButton.dataset.appShellBound !== '1') {
        closeScanModalButton.dataset.appShellBound = '1';
        closeScanModalButton.addEventListener('click', window.closeScanner);
    }

    const lowStockButton = document.getElementById('filter-low-stock-btn');
    if (lowStockButton && lowStockButton.dataset.appShellBound !== '1') {
        lowStockButton.dataset.appShellBound = '1';
        lowStockButton.addEventListener('click', function () {
            window.lowStockFilterEnabled = !window.lowStockFilterEnabled;

            if (window.lowStockFilterEnabled) {
                this.classList.remove('btn-outline');
                this.classList.add('btn');
                this.textContent = window.currentLang === 'ar' ? '📉 عرض كل المنتجات' : '📉 Show all products';
            } else {
                this.classList.add('btn-outline');
                this.classList.remove('btn');
            }

            if (typeof window.updateLowStockFilterButton === 'function') {
                window.updateLowStockFilterButton();
            }
            if (typeof window.renderProductsGrid === 'function') {
                window.renderProductsGrid();
            }
        });

        if (typeof window.updateLowStockFilterButton === 'function') {
            window.updateLowStockFilterButton();
        }
    }
}

function bindQuickPriceControls() {
    const applyButton = document.getElementById('apply-quick-price');
    if (applyButton && applyButton.dataset.appShellBound !== '1') {
        applyButton.dataset.appShellBound = '1';
        applyButton.addEventListener('click', window.applyQuickPrice);
    }

    const resetButton = document.getElementById('reset-quick-price');
    if (resetButton && resetButton.dataset.appShellBound !== '1') {
        resetButton.dataset.appShellBound = '1';
        resetButton.addEventListener('click', window.resetQuickPrice);
    }

    const closeButton = document.getElementById('close-quick-price-modal');
    if (closeButton && closeButton.dataset.appShellBound !== '1') {
        closeButton.dataset.appShellBound = '1';
        closeButton.addEventListener('click', window.closeQuickPriceModal);
    }

    const priceInput = document.getElementById('quick-price-input');
    if (priceInput && priceInput.dataset.appShellBound !== '1') {
        priceInput.dataset.appShellBound = '1';
        priceInput.addEventListener('keydown', function (event) {
            if (event.key === 'Enter' && typeof window.applyQuickPrice === 'function') {
                window.applyQuickPrice();
            }
        });
    }
}

function bindManualSyncControl() {
    const button = document.getElementById('manual-sync-btn');
    if (!button || button.dataset.appShellBound === '1') {
        return;
    }
    button.dataset.appShellBound = '1';

    button.addEventListener('click', function () {
        if (!navigator.onLine) {
            alert(window.currentLang === 'ar' ? 'لا يوجد اتصال بالإنترنت.' : 'No internet connection.');
            return;
        }

        if (!Array.isArray(window.syncQueue) || window.syncQueue.length === 0) {
            alert(window.currentLang === 'ar'
                ? 'لا توجد بيانات تحتاج للمزامنة.'
                : 'No data needs sync.');
            return;
        }

        if (typeof window.processSyncQueue === 'function') {
            window.processSyncQueue();
        }
    });
}

function bindDocumentShortcuts() {
    if (document.body && document.body.dataset.appShellShortcutsBound === '1') {
        return;
    }
    if (document.body) {
        document.body.dataset.appShellShortcutsBound = '1';
    }

    document.addEventListener('keydown', function (event) {
        if (event.key === 'Escape' && typeof window.closeQuickPriceModal === 'function') {
            window.closeQuickPriceModal();
        }
    });
}

function bindStoreLogoControls() {
    const logoInput = document.getElementById('store-logo-input');
    if (logoInput && logoInput.dataset.appShellBound !== '1') {
        logoInput.dataset.appShellBound = '1';
        logoInput.addEventListener('change', async function (event) {
            const file = event.target.files && event.target.files[0];
            const preview = document.getElementById('store-logo-preview');

            if (!file) return;
            if (!file.type.startsWith('image/')) {
                alert('⚠️ الرجاء اختيار صورة فقط');
                event.target.value = '';
                return;
            }

            try {
                const dataUrl = await window.readFileAsDataURL(file);
                window.settings = { ...(window.settings || {}), storeLogo: dataUrl };
                if (preview) {
                    preview.src = dataUrl;
                    preview.style.display = 'inline-block';
                }
                window.updateSidebarBrand();
            } catch (error) {
                console.error('Error reading logo file:', error);
                alert('❌ تعذر قراءة ملف الشعار');
            }
        });
    }

    const removeButton = document.getElementById('remove-store-logo-btn');
    if (removeButton && removeButton.dataset.appShellBound !== '1') {
        removeButton.dataset.appShellBound = '1';
        removeButton.addEventListener('click', function () {
            window.settings = { ...(window.settings || {}), storeLogo: '' };
            const input = document.getElementById('store-logo-input');
            const preview = document.getElementById('store-logo-preview');
            if (input) input.value = '';
            if (preview) {
                preview.src = '';
                preview.style.display = 'none';
            }
            window.updateSidebarBrand();
        });
    }
}

function bindQuickSyncButton() {
    if (quickSyncBound) return;
    quickSyncBound = true;

    const button = document.getElementById('sidebar-quick-sync-btn');
    if (!button) return;

    button.addEventListener('click', async function () {
        button.disabled = true;
        const originalText = button.textContent;
        button.textContent = document.documentElement.dir === 'rtl' ? '⟳ جاري المزامنة...' : '⟳ Syncing...';

        try {
            if (typeof window.syncPendingProducts === 'function') {
                await window.syncPendingProducts();
            }
            if (typeof window.processSyncQueue === 'function') {
                await window.processSyncQueue();
            } else if (typeof window.syncQueue === 'function') {
                await window.syncQueue();
            }
            if (typeof window.showNotification === 'function') {
                window.showNotification(
                    document.documentElement.dir === 'rtl' ? '✅ تمت محاولة المزامنة الآن' : '✅ Sync started successfully',
                    'success'
                );
            }
        } catch (error) {
            console.error('Quick sync failed:', error);
            if (typeof window.showNotification === 'function') {
                window.showNotification(
                    document.documentElement.dir === 'rtl' ? '⚠️ تعذر تنفيذ المزامنة الآن' : '⚠️ Sync failed',
                    'warning'
                );
            }
        } finally {
            button.disabled = false;
            button.textContent = originalText;
            updateSidebarMetaInfo();
        }
    });
}

function persistActiveSection() {
    if (activeSectionPersistenceBound) return;
    activeSectionPersistenceBound = true;

    document.querySelectorAll('.sidebar [data-section]').forEach(function (button) {
        if (button.dataset.persistBound === '1') return;
        button.dataset.persistBound = '1';
        button.addEventListener('click', function () {
            const sectionId = button.getAttribute('data-section');
            if (sectionId) {
                localStorage.setItem('lastActiveSection', sectionId);
            }
            setTimeout(updateSidebarMetaInfo, 100);
        });
    });
}

function restoreLastSection() {
    const saved = localStorage.getItem('lastActiveSection');
    const loginSection = document.getElementById('login-section');

    if (!saved || (loginSection && loginSection.style.display !== 'none')) {
        return;
    }

    const targetButton = document.querySelector('.sidebar [data-section="' + saved + '"]');
    const targetSection = document.getElementById(saved);

    if (!targetButton || !targetSection) {
        return;
    }

    setTimeout(function () {
        if (typeof window.setActiveSection === 'function') {
            window.setActiveSection(saved);
        } else {
            targetButton.click();
        }
    }, 250);
}

function addAccessibilityTweaks() {
    if (accessibilityTweaksBound) return;
    accessibilityTweaksBound = true;

    const sidebarLogo = document.getElementById('sidebar-store-logo');
    if (sidebarLogo) {
        sidebarLogo.loading = 'lazy';
    }

    document.querySelectorAll('button:not([type])').forEach(function (button) {
        button.setAttribute('type', 'button');
    });

    document.addEventListener('keydown', function (event) {
        const searchInput = document.getElementById('product-search-input');
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && searchInput) {
            event.preventDefault();
            searchInput.focus();
            if (typeof searchInput.select === 'function') {
                searchInput.select();
            }
        }
    });
}

function patchBranchChangeHook() {
    if (branchChangePatched || typeof window.ENT_changeBranch !== 'function') {
        return;
    }
    branchChangePatched = true;

    const original = window.ENT_changeBranch;
    window.ENT_changeBranch = function patchedENTChangeBranch() {
        const result = original.apply(this, arguments);
        setTimeout(updateSidebarMetaInfo, 450);
        return result;
    };
}

function patchBackupHook() {
    if (backupPatched || typeof window.doBackup !== 'function') {
        return;
    }
    backupPatched = true;

    const original = window.doBackup;
    window.doBackup = function patchedDoBackup() {
        try {
            const branchId = typeof window.SEC_getCurrentBranch === 'function'
                ? window.SEC_getCurrentBranch()
                : '';
            const branchName = (typeof window.getBranchName === 'function'
                ? window.getBranchName(branchId)
                : branchId || 'branch')
                .replace(/[\\/:*?"<>|]/g, '-');
            const storeName = (((window.settings || {}).storeName) || 'store').replace(/[\\/:*?"<>|]/g, '-');
            const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
            window.__preferredBackupFileName = storeName + '__' + branchName + '__' + stamp + '.json';
        } catch (error) {
            console.warn('Could not prepare preferred backup file name:', error);
        }

        return original.apply(this, arguments);
    };
}

function startSidebarStatusMonitor() {
    if (statusMonitorInitialized) return;
    statusMonitorInitialized = true;

    window.addEventListener('online', updateSidebarMetaInfo);
    window.addEventListener('offline', updateSidebarMetaInfo);
    setInterval(updateSidebarMetaInfo, 2500);
}

async function restoreStoredSession() {
    let storedUser = null;

    try {
        storedUser = JSON.parse(localStorage.getItem('currentUser') || 'null');
    } catch (error) {
        storedUser = null;
    }

    if (!storedUser || !storedUser.subscriberId) {
        localStorage.removeItem('currentUser');
        const loginSection = document.getElementById('login-section');
        if (loginSection) {
            loginSection.style.display = 'flex';
        }
        return;
    }

    window.currentUser = storedUser;
    window.storageMode = 'cloud';
    window.currentSubscriberId = storedUser.subscriberId;
    localStorage.setItem('storageMode', 'cloud');

    if (window.db && navigator.onLine && typeof window.loadCloudDataForSubscriber === 'function') {
        try {
            await window.loadCloudDataForSubscriber(window.currentSubscriberId);
        } catch (error) {
            console.error(error);
            if (typeof window.showNotification === 'function') {
                window.showNotification(
                    window.currentLang === 'ar'
                        ? 'تعذر تحديث البيانات من السحابة، سيتم استخدام آخر بيانات مخزنة على هذا الجهاز.'
                        : 'Cloud refresh failed. Using the last cached data on this device.',
                    'warning'
                );
            }
        }
    }

    if (typeof window.showApp === 'function') {
        window.showApp();
    }
}

async function initAppShell() {
    if (appShellInitialized) {
        return;
    }
    appShellInitialized = true;

    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }
    if (typeof window.switchLanguage === 'function') {
        window.switchLanguage(window.currentLang);
    }

    window.storageMode = 'cloud';
    localStorage.setItem('storageMode', 'cloud');

    bindLoginForm();
    bindLogoutButton();
    bindNavigationButtons();
    bindLanguageButtons();
    bindPosControls();
    bindQuickPriceControls();
    bindManualSyncControl();
    bindDocumentShortcuts();
    bindStoreLogoControls();
    bindQuickSyncButton();
    persistActiveSection();
    addAccessibilityTweaks();
    startSidebarStatusMonitor();
    patchBranchChangeHook();
    patchBackupHook();

    setTimeout(function () {
        if (typeof window.updateSidebarBrand === 'function') {
            window.updateSidebarBrand();
        }
        if (typeof window.updateHeaderUserName === 'function') {
            window.updateHeaderUserName();
        }
        updateSidebarMetaInfo();
    }, 350);

    await restoreStoredSession();
}

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initAppShell, { once: true });
} else {
    initAppShell();
}
})();
