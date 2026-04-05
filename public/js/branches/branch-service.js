(function () {
window.SEC_getCurrentBranch = function SEC_getCurrentBranch() {
    const user = window.currentUser;
    const savedBranch = localStorage.getItem('selectedBranch');

    if (!user) {
        return savedBranch || 'main';
    }

    let branch = user.selectedBranch || savedBranch || 'main';

    if (!branch && savedBranch && window.ENT_userCanAccessBranch(savedBranch)) {
        branch = savedBranch;
        user.selectedBranch = branch;
        console.log("📌 Restored branch from localStorage:", branch);
    }

    if (!window.ENT_userCanAccessBranch(branch)) {
        console.warn("⚠️ Branch invalid, resetting...");
        const branches = Object.keys(user.branchRoles || {});

        if (user.globalRole === "owner" || user.globalRole === "general_manager") {
            (async function () {
                const sid = window.COM_getSubscriberId();
                if (sid && db) {
                    const snap = await db.collection("subscribers")
                        .doc(sid)
                        .collection("branches")
                        .limit(1)
                        .get();

                    if (!snap.empty) {
                        const firstBranch = snap.docs[0].id;
                        user.selectedBranch = firstBranch;
                        localStorage.setItem('selectedBranch', firstBranch);
                        console.log("✅ Auto fixed branch for admin:", firstBranch);
                    }
                }
            })();
        } else if (branches.length > 0) {
            const firstBranch = branches[0];
            user.selectedBranch = firstBranch;
            localStorage.setItem('selectedBranch', firstBranch);
            console.log("✅ Auto fixed branch for user:", firstBranch);
            return firstBranch;
        }

        return null;
    }

    return branch;
};

window.SEC_setDefaultBranch = async function SEC_setDefaultBranch(user) {
    const sid = window.COM_getSubscriberId();

    if (user.globalRole === "owner" || user.globalRole === "general_manager") {
        const snap = await db.collection("subscribers")
            .doc(sid)
            .collection("branches")
            .get();

        if (snap.empty) {
            throw "🚨 لا يوجد فروع في النظام";
        }

        const first = snap.docs[0].id;
        window.currentUser.selectedBranch = first;
        console.log("✅ Default branch set (owner):", first);
        return;
    }

    const branches = Object.keys(user.branchRoles || {});
    if (branches.length === 0) {
        throw "🚨 المستخدم لا يملك أي فروع";
    }

    window.currentUser.selectedBranch = branches[0];
};

window.ENT_loadUserBranches = async function ENT_loadUserBranches() {
    const sid = window.COM_getSubscriberId();
    if (!sid || !db) return [];

    try {
        const snap = await db.collection("subscribers")
            .doc(sid)
            .collection("branches")
            .get();

        const list = [];

        snap.forEach(doc => {
            if (window.ENT_isOwner()) {
                list.push({ id: doc.id, ...doc.data() });
                return;
            }

            if (window.ENT_userCanAccessBranch(doc.id)) {
                list.push({ id: doc.id, ...doc.data() });
            }
        });

        if (list.length === 0 && window.ENT_isOwner()) {
            console.log("🏢 No branches found, creating default branch...");
            const defaultBranchId = 'main';
            await db.collection("subscribers")
                .doc(sid)
                .collection("branches")
                .doc(defaultBranchId)
                .set({
                    name: 'الفرع الرئيسي',
                    code: 'MAIN',
                    status: 'active',
                    createdAt: new Date().toISOString()
                });

            list.push({
                id: defaultBranchId,
                name: 'الفرع الرئيسي',
                code: 'MAIN',
                status: 'active'
            });
        }

        return list;
    } catch (e) {
        console.error("❌ Error loading branches:", e);
        return [];
    }
};

window.SEC_getBranchRef = function SEC_getBranchRef() {
    const sid = window.COM_getSubscriberId();
    const branchId = window.SEC_getCurrentBranch();

    if (!branchId) {
        console.warn("⚠️ No branch selected yet");
        return null;
    }

    return db.collection("subscribers")
        .doc(sid)
        .collection("branches")
        .doc(branchId);
};

window.ENT_changeBranch = function ENT_changeBranch(branchId) {
    if (!branchId) {
        console.warn("⚠️ No branch ID provided");
        return;
    }

    if (!window.ENT_userCanAccessBranch(branchId)) {
        alert(currentLang === 'ar' ? 'غير مصرح لك بالوصول لهذا الفرع' : 'You don\'t have access to this branch');
        return;
    }

    if (window.currentUser) {
        window.currentUser.selectedBranch = branchId;
    }
    localStorage.setItem('selectedBranch', branchId);

    console.log("🔄 Changing branch to:", branchId);
    showLoadingOverlay();
    window.resetAppState();

    (async function () {
        try {
            await loadBranchProducts();
            await loadSales();
            await loadSettings();

            if (typeof buildCategoryTabs === 'function') buildCategoryTabs();
            if (typeof buildCategoryOptions === 'function') buildCategoryOptions();
            if (typeof renderProductsGrid === 'function') renderProductsGrid();
            if (typeof renderProductsTable === 'function') renderProductsTable();
            if (typeof renderCart === 'function') renderCart();
            if (typeof renderDashboard === 'function') renderDashboard();
            if (typeof loadSettingsForm === 'function') loadSettingsForm();
            if (typeof renderCustomersTable === 'function') renderCustomersTable();
            if (typeof syncReportsWithCurrentBranch === 'function') {
                await syncReportsWithCurrentBranch({ currentBranchId: branchId });
            }

            console.log("✅ Branch changed successfully to:", branchId);
            const branchName = window.getBranchName(branchId);
            showNotification(
                currentLang === 'ar'
                    ? `✅ تم التبديل إلى فرع: ${branchName}`
                    : `✅ Switched to branch: ${branchName}`,
                'success'
            );
        } catch (error) {
            console.error("❌ Error changing branch:", error);
        } finally {
            hideLoadingOverlay();
        }
    })();
};

window.getBranchName = function getBranchName(branchId) {
    const reportMap = window.REPORT_BRANCH_NAME_MAP || {};
    if (branchId && reportMap[branchId]) {
        return reportMap[branchId];
    }

    const select = document.getElementById("branch-selector");
    if (select) {
        const option = select.querySelector(`option[value="${branchId}"]`);
        if (option) return option.textContent;
    }
    return branchId;
};

window.resetAppState = function resetAppState() {
    window.cart = [];

    if (window.CURRENT_BRANCH_DATA) {
        window.CURRENT_BRANCH_DATA.products = [];
        window.CURRENT_BRANCH_DATA.sales = [];
    } else {
        window.CURRENT_BRANCH_DATA = {
            products: [],
            sales: []
        };
    }

    const cartContainer = document.getElementById('cart-items');
    if (cartContainer) {
        cartContainer.innerHTML = '<div class="hint" style="text-align:center; padding:20px;">' +
            (currentLang === 'ar' ? 'السلة فارغة' : 'Cart is empty') + '</div>';
    }

    const totalsSubtotal = document.getElementById('totals-subtotal');
    const totalsDiscount = document.getElementById('totals-discount');
    const totalsVat = document.getElementById('totals-vat');
    const totalsGrand = document.getElementById('totals-grand');

    if (totalsSubtotal) totalsSubtotal.textContent = '0.00 ريال';
    if (totalsDiscount) totalsDiscount.textContent = '0.00 ريال';
    if (totalsVat) totalsVat.textContent = '0.00 ريال';
    if (totalsGrand) totalsGrand.textContent = '0.00 ريال';

    console.log("♻️ App state reset");
};

window.isAppReady = function isAppReady() {
    return window.currentUser && window.currentUser.selectedBranch;
};

window.ENT_fillBranchSelector = async function ENT_fillBranchSelector() {
    let select = document.getElementById("branch-selector");

    if (!select) {
        console.warn("⏳ branch-selector not found, retrying...");
        setTimeout(window.ENT_fillBranchSelector, 300);
        return;
    }

    const sid = window.COM_getSubscriberId();
    if (!sid || !db) {
        console.warn("⚠️ No subscriber or db, using cached branches");
        const localBranches = typeof getStoredJson === 'function' ? getStoredJson('branches', []) : [];
        select.innerHTML = '<option disabled>اختر الفرع</option>';
        localBranches.forEach(b => {
            const opt = document.createElement("option");
            opt.value = b.id;
            opt.textContent = b.name || b.id;
            select.appendChild(opt);
        });

        let currentBranch = window.SEC_getCurrentBranch();
        if (currentBranch && localBranches.some(b => b.id === currentBranch)) {
            select.value = currentBranch;
        } else if (localBranches.length > 0) {
            select.value = localBranches[0].id;
        }
        return;
    }

    try {
        const snap = await db.collection("subscribers")
            .doc(sid)
            .collection("branches")
            .get();

        const branches = [];
        snap.forEach(doc => {
            if (window.ENT_userCanAccessBranch(doc.id)) {
                branches.push({ id: doc.id, ...doc.data() });
            }
        });

        try {
            if (typeof setStoredJson === 'function') {
                setStoredJson('branches', branches);
            }
            window.branches = branches;
        } catch (cacheError) {
            console.warn('Could not cache branches locally:', cacheError);
        }

        if (branches.length === 0) {
            console.warn("⚠️ No branches found!");
            select.innerHTML = `<option disabled>لا توجد فروع</option>`;
            return;
        }

        select.innerHTML = '<option disabled>اختر الفرع</option>';

        branches.forEach(b => {
            const opt = document.createElement("option");
            opt.value = b.id;
            opt.textContent = b.name || b.id;
            select.appendChild(opt);
        });

        let currentBranch = window.currentUser?.selectedBranch;
        if (!currentBranch) {
            currentBranch = localStorage.getItem('selectedBranch');
        }

        if (!currentBranch && branches.length > 0) {
            currentBranch = branches[0].id;
            if (window.currentUser) {
                window.currentUser.selectedBranch = currentBranch;
            }
            localStorage.setItem('selectedBranch', currentBranch);
        }

        if (currentBranch && branches.some(b => b.id === currentBranch)) {
            select.value = currentBranch;
            console.log("✅ Branch selector set to:", currentBranch);
        } else if (branches.length > 0) {
            select.value = branches[0].id;
            console.log("✅ Branch selector set to first branch:", branches[0].id);
        }

        console.log("✅ Branch selector filled with", branches.length, "branches");
    } catch (error) {
        console.error("❌ Error loading branches:", error);
    }
};

window.ENT_bindBranchSelector = function ENT_bindBranchSelector() {
    let select = document.getElementById("branch-selector");

    if (!select) {
        console.warn("⚠️ branch-selector not found for binding");
        setTimeout(window.ENT_bindBranchSelector, 300);
        return;
    }

    const newSelect = select.cloneNode(true);
    select.parentNode.replaceChild(newSelect, select);
    select = newSelect;

    select.addEventListener("change", function (e) {
        const newBranchId = e.target.value;
        if (!newBranchId) return;

        console.log("🔄 Branch changed to:", newBranchId);
        window.ENT_changeBranch(newBranchId);
    });

    console.log("✅ Branch selector event bound");
};
})();
