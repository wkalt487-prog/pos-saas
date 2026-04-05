(function () {
let usersUiInitialized = false;

function canManageCompanyUsers() {
    if (typeof window.ENT_hasPermission === 'function') {
        return window.ENT_hasPermission('canManageUsers');
    }

    return window.currentUser?.globalRole === 'owner' || window.currentUser?.globalRole === 'general_manager';
}

function getTranslations() {
    if (window.translations && window.translations[window.currentLang]) {
        return window.translations[window.currentLang];
    }

    return {};
}

function escapeHtmlSafe(text) {
    if (typeof window.escapeHtml === 'function') {
        return window.escapeHtml(text);
    }

    const value = String(text || '');
    return value
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getRoleBackground(role) {
    if (role === 'owner') return '#fef2f2';
    if (role === 'general_manager') return '#fffbeb';
    if (role === 'branch_manager') return '#eff6ff';
    if (role === 'cashier') return '#ecfdf5';
    return '#f3f4f6';
}

function getRoleColor(role) {
    if (role === 'owner') return '#991b1b';
    if (role === 'general_manager') return '#b45309';
    if (role === 'branch_manager') return '#1e40af';
    if (role === 'cashier') return '#065f46';
    return '#374151';
}

function updateBranchesCount() {
    const branchesSpan = document.getElementById('active-branches-count');
    if (!branchesSpan) return;

    const branchSelect = document.getElementById('branch-selector');
    if (!branchSelect) {
        branchesSpan.textContent = '0';
        return;
    }

    const branchCount = branchSelect.querySelectorAll('option:not([disabled])').length;
    branchesSpan.textContent = String(branchCount);
}

function renderBranchesForUser(branchRoles, branchesMap) {
    const roleEntries = Object.entries(branchRoles || {});
    if (!roleEntries.length) {
        return '<span style="color:#9ca3af;">— لا توجد فروع —</span>';
    }

    const branchItems = roleEntries.map(function ([branchId, roleInBranch]) {
        const branchName = branchesMap[branchId] || branchId;

        let roleIcon = '👤';
        let roleText = 'موظف';
        let roleBackground = '#dbeafe';
        let roleColor = '#1e40af';

        if (roleInBranch === 'cashier') {
            roleIcon = '💰';
            roleText = 'كاشير';
            roleBackground = '#dcfce7';
            roleColor = '#166534';
        } else if (roleInBranch === 'branch_manager') {
            roleIcon = '🏢';
            roleText = 'مدير فرع';
        }

        return `
            <div style="
                display: flex;
                align-items: center;
                justify-content: space-between;
                background: #f8fafc;
                padding: 6px 10px;
                margin-bottom: 4px;
                border-radius: 8px;
                border-right: 3px solid #3b82f6;
            ">
                <span style="font-weight: 500; color: #1e293b;">
                    🏪 ${escapeHtmlSafe(branchName)}
                </span>
                <span style="
                    background: ${roleBackground};
                    color: ${roleColor};
                    padding: 2px 8px;
                    border-radius: 20px;
                    font-size: 11px;
                    font-weight: 500;
                ">
                    ${roleIcon} ${roleText}
                </span>
            </div>
        `;
    });

    return `<div style="display: flex; flex-direction: column; gap: 5px;">${branchItems.join('')}</div>`;
}

function getGlobalRoleMeta(role) {
    if (role === 'owner') {
        return { text: 'مالك', className: 'role-owner', icon: '👑' };
    }
    if (role === 'general_manager') {
        return { text: 'مدير عام', className: 'role-manager', icon: '📊' };
    }
    if (role === 'branch_manager') {
        return { text: 'مدير فرع', className: 'role-branch', icon: '🏢' };
    }
    if (role === 'cashier') {
        return { text: 'كاشير', className: 'role-cashier', icon: '💰' };
    }

    return { text: 'موظف', className: 'role-staff', icon: '👤' };
}

async function handleCloudUserFormSubmit(event) {
    event.preventDefault();

    if (!canManageCompanyUsers()) {
        alert('هذه الميزة متاحة فقط للمصرح لهم بإدارة المستخدمين.');
        return;
    }

    const usernameInput = document.getElementById('cloud-user-username');
    const passwordInput = document.getElementById('cloud-user-password');
    const roleInput = document.getElementById('cloud-user-role');
    const form = document.getElementById('cloud-user-form');

    const username = usernameInput ? usernameInput.value.trim() : '';
    const password = passwordInput ? passwordInput.value.trim() : '';
    const selectedRole = roleInput ? roleInput.value : 'staff';

    if (!username || !password) {
        alert('الرجاء إدخال اسم مستخدم وكلمة مرور.');
        return;
    }

    const branchRoles = {};
    document.querySelectorAll('.branch-checkbox:checked').forEach(function (checkbox) {
        const branchId = checkbox.value;
        const roleSelect = document.querySelector(`select[data-branch="${branchId}"]`);
        branchRoles[branchId] = roleSelect ? roleSelect.value : 'cashier';
    });

    if (!Object.keys(branchRoles).length) {
        alert('اختر فرع واحد على الأقل');
        return;
    }

    const globalRole = (selectedRole === 'owner' || selectedRole === 'general_manager')
        ? selectedRole
        : 'staff';

    try {
        await window.COM_addUser({
            username: username,
            password: password,
            globalRole: globalRole,
            branchRoles: branchRoles
        });

        alert('تم إنشاء المستخدم');

        if (form) {
            form.reset();
        }

        window.resetUserForm();
        await window.loadCloudUsersList();
    } catch (error) {
        console.error(error);
        alert('حدث خطأ أثناء إضافة المستخدم.');
    }
}

function bindCloudUserForm() {
    const cloudUserForm = document.getElementById('cloud-user-form');
    if (!cloudUserForm || cloudUserForm.dataset.usersBound === '1') {
        return;
    }

    cloudUserForm.dataset.usersBound = '1';
    cloudUserForm.addEventListener('submit', handleCloudUserFormSubmit);
}

function initUsersManagementUi() {
    if (usersUiInitialized) {
        return;
    }

    usersUiInitialized = true;
    bindCloudUserForm();
}

window.isCloudOwner = function isCloudOwner() {
    return window.currentUser?.globalRole === 'owner';
};

window.loadBranchesIntoCloudUserSelect = async function loadBranchesIntoCloudUserSelect() {
    const sid = typeof window.COM_getSubscriberId === 'function'
        ? window.COM_getSubscriberId()
        : window.currentSubscriberId;

    if (!window.db || !sid) return;

    const container = document.getElementById('branches-role-container');
    if (!container) return;

    const snapshot = await window.db.collection('subscribers')
        .doc(sid)
        .collection('branches')
        .get();

    container.innerHTML = '';
    const t = getTranslations();

    snapshot.forEach(function (doc) {
        if (!window.ENT_isOwner() && !window.ENT_isGeneralManager() && !window.ENT_userCanAccessBranch(doc.id)) {
            return;
        }

        const data = doc.data() || {};
        const branchName = data.name || doc.id;

        const wrapper = document.createElement('div');
        wrapper.className = 'branch-item-custom';
        wrapper.style.marginBottom = '10px';
        wrapper.style.display = 'flex';
        wrapper.style.alignItems = 'center';
        wrapper.style.justifyContent = 'space-between';
        wrapper.style.padding = '10px';
        wrapper.style.background = '#f8fafc';
        wrapper.style.borderRadius = '10px';
        wrapper.style.border = '1px solid #e2e8f0';

        wrapper.innerHTML = `
            <div style="display: flex; align-items: center; gap: 8px;">
                <input type="checkbox" class="branch-checkbox" value="${doc.id}" style="width: 18px; height: 18px;">
                <span style="font-weight: 500;">🏪 ${escapeHtmlSafe(branchName)}</span>
            </div>
            <select class="branch-role-select" data-branch="${doc.id}" style="padding: 6px 12px; border-radius: 20px; border: 1px solid #e2e8f0; background: white; opacity: 0.5;" disabled>
                <option value="cashier">💰 ${t.roleCashier || 'كاشير'}</option>
                <option value="branch_manager">🏢 ${t.roleBranchManager || 'مدير فرع'}</option>
            </select>
        `;

        container.appendChild(wrapper);
    });

    container.querySelectorAll('.branch-checkbox').forEach(function (checkbox) {
        if (checkbox.dataset.branchToggleBound === '1') {
            return;
        }

        checkbox.dataset.branchToggleBound = '1';

        const select = checkbox.closest('.branch-item-custom')?.querySelector('.branch-role-select');
        if (select) {
            select.style.opacity = checkbox.checked ? '1' : '0.5';
            select.disabled = !checkbox.checked;
        }

        checkbox.addEventListener('change', function () {
            const relatedSelect = this.closest('.branch-item-custom')?.querySelector('.branch-role-select');
            if (!relatedSelect) return;

            relatedSelect.style.opacity = this.checked ? '1' : '0.5';
            relatedSelect.disabled = !this.checked;
        });
    });
};

window.refreshCloudUsersUI = function refreshCloudUsersUI() {
    const card = document.getElementById('cloud-users-card');
    if (!card) return;

    if (!canManageCompanyUsers()) {
        card.style.display = 'none';
        return;
    }

    card.style.display = 'block';
    window.loadCloudUsersList();
};

window.updateUsersStats = function updateUsersStats() {
    const tbody = document.getElementById('cloud-users-tbody');
    const totalSpan = document.getElementById('total-users-count');
    if (!tbody || !totalSpan) return;

    const count = tbody.querySelectorAll('tr[data-user-row="1"]').length;
    totalSpan.textContent = String(count);
};

window.updateUsersNavBadge = function updateUsersNavBadge() {
    const badge = document.getElementById('users-count-badge');
    const totalSpan = document.getElementById('total-users-count');
    if (!badge || !totalSpan) return;

    const count = parseInt(totalSpan.textContent || '0', 10) || 0;
    badge.textContent = String(count);
    badge.style.display = count > 0 ? 'inline-block' : 'none';
};

window.togglePasswordVisibility = function togglePasswordVisibility() {
    const passwordInput = document.getElementById('cloud-user-password');
    const toggleBtn = document.querySelector('.toggle-password-btn');
    if (!passwordInput || !toggleBtn) return;

    if (passwordInput.type === 'password') {
        passwordInput.type = 'text';
        toggleBtn.textContent = '🙈';
    } else {
        passwordInput.type = 'password';
        toggleBtn.textContent = '👁️';
    }
};

window.resetUserForm = function resetUserForm() {
    const usernameInput = document.getElementById('cloud-user-username');
    const passwordInput = document.getElementById('cloud-user-password');
    const roleInput = document.getElementById('cloud-user-role');

    if (usernameInput) usernameInput.value = '';
    if (passwordInput) passwordInput.value = '';
    if (roleInput) roleInput.value = 'staff';

    document.querySelectorAll('.branch-checkbox, .branch-checkbox-custom').forEach(function (checkbox) {
        checkbox.checked = false;
    });

    document.querySelectorAll('.branch-role-select, .branch-role-select-custom').forEach(function (select) {
        select.disabled = true;
        select.style.opacity = '0.5';
    });
};

window.controlUsersManagementSection = function controlUsersManagementSection() {
    const usersSection = document.getElementById('users-management-section');
    const usersNavBtn = document.getElementById('users-management-nav');
    if (!usersSection || !usersNavBtn) return;

    if (canManageCompanyUsers()) {
        usersSection.style.display = 'block';
        usersNavBtn.style.display = 'flex';
    } else {
        usersSection.style.display = 'none';
        usersNavBtn.style.display = 'none';
    }
};

window.loadCloudUsersList = async function loadCloudUsersList() {
    const tbody = document.getElementById('cloud-users-tbody');
    if (!tbody) return;

    if (!canManageCompanyUsers()) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">🔒 غير مصرح لك بمشاهدة المستخدمين</td></tr>';
        window.updateUsersStats();
        window.updateUsersNavBadge();
        updateBranchesCount();
        return;
    }

    tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">⏳ جاري تحميل المستخدمين...</td></tr>';

    try {
        const result = await window.fetchCloudUsersData();
        const usersList = Array.isArray(result.usersList) ? result.usersList : [];
        const branchesMap = result.branchesMap || {};

        tbody.innerHTML = '';

        if (!usersList.length) {
            tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; padding:20px;">📭 لا يوجد مستخدمين. قم بإضافة مستخدم جديد.</td></tr>';
            window.updateUsersStats();
            window.updateUsersNavBadge();
            updateBranchesCount();
            return;
        }

        usersList.forEach(function (user) {
            const username = user.username || user.name || 'غير محدد';
            const globalRole = user.globalRole || 'staff';
            const roleMeta = getGlobalRoleMeta(globalRole);

            const tr = document.createElement('tr');
            tr.dataset.userRow = '1';
            tr.style.borderBottom = '1px solid #e5e7eb';
            tr.style.transition = 'background 0.2s';
            tr.onmouseover = function () { this.style.background = '#f9fafb'; };
            tr.onmouseout = function () { this.style.background = ''; };

            tr.innerHTML = `
                <td style="padding: 12px 10px; vertical-align: top;">
                    <strong style="font-size: 14px;">${escapeHtmlSafe(username)}</strong>
                </td>
                <td style="padding: 12px 10px; vertical-align: top;">
                    ${renderBranchesForUser(user.branchRoles || {}, branchesMap)}
                </td>
                <td style="padding: 12px 10px; vertical-align: top;">
                    <span class="role-badge ${roleMeta.className}" style="
                        display: inline-block;
                        padding: 5px 12px;
                        border-radius: 20px;
                        font-size: 12px;
                        font-weight: 500;
                        background: ${getRoleBackground(globalRole)};
                        color: ${getRoleColor(globalRole)};
                    ">
                        ${roleMeta.icon} ${roleMeta.text}
                    </span>
                </td>
                <td style="padding: 12px 10px; vertical-align: top;">
                    <button onclick="deleteCloudUser('${user.id}')" style="
                        background: #ef4444;
                        color: white;
                        border: none;
                        padding: 6px 14px;
                        border-radius: 6px;
                        cursor: pointer;
                        font-size: 12px;
                        transition: all 0.2s;
                    " onmouseover="this.style.background='#dc2626'" onmouseout="this.style.background='#ef4444'">
                        🗑️ حذف
                    </button>
                </td>
            `;

            tbody.appendChild(tr);
        });

        window.updateUsersStats();
        window.updateUsersNavBadge();
        updateBranchesCount();
    } catch (error) {
        console.error('❌ خطأ في تحميل المستخدمين:', error);
        tbody.innerHTML = `<tr><td colspan="4" style="text-align:center; padding:20px; color:red;">❌ خطأ: ${escapeHtmlSafe(error.message || 'Unknown error')}</td></tr>`;
        window.updateUsersStats();
        window.updateUsersNavBadge();
        updateBranchesCount();
    }
};

window.deleteCloudUser = async function deleteCloudUser(userId) {
    if (!canManageCompanyUsers()) {
        alert('غير مصرح لك بحذف المستخدمين');
        return;
    }

    if (!window.confirm('⚠️ هل أنت متأكد من حذف هذا المستخدم؟')) {
        return;
    }

    if (window.currentUser && window.currentUser.id === userId) {
        alert('لا يمكنك حذف حسابك الحالي');
        return;
    }

    try {
        await window.deleteCloudUserRecord(userId);
        alert('✅ تم حذف المستخدم بنجاح');
        await window.loadCloudUsersList();
    } catch (error) {
        console.error('❌ خطأ في الحذف:', error);
        alert('❌ حدث خطأ أثناء الحذف: ' + (error.message || error));
    }
};

window.loginCloudUser = async function loginCloudUser(subscriberId, username, password) {
    if (!window.db) {
        alert('الخدمة السحابية غير متاحة حالياً. يمكنك استخدام الجلسة المخزنة على هذا الجهاز إذا سبق تسجيل الدخول.');
        return;
    }

    try {
        const authenticatedUser = await window.authenticateCloudUserRecord(subscriberId, username, password);
        if (!authenticatedUser) {
            alert(window.currentLang === 'ar' ? 'بيانات الدخول السحابي غير صحيحة' : 'Invalid cloud login');
            return;
        }

        window.currentUser = {
            id: authenticatedUser.id,
            username: authenticatedUser.username,
            globalRole: authenticatedUser.globalRole || 'staff',
            branchRoles: authenticatedUser.branchRoles || {},
            permissions: authenticatedUser.permissions || {},
            subscriberId: subscriberId
        };

        window.storageMode = 'cloud';
        window.currentSubscriberId = subscriberId;
        localStorage.setItem('storageMode', 'cloud');
        localStorage.setItem('subscriberId', subscriberId);
        localStorage.setItem('currentUser', JSON.stringify(window.currentUser));

        const branches = typeof window.ENT_loadUserBranches === 'function'
            ? await window.ENT_loadUserBranches()
            : [];

        if (branches.length > 0) {
            const defaultBranch = branches[0].id;
            window.currentUser.selectedBranch = defaultBranch;
            localStorage.setItem('selectedBranch', defaultBranch);
        }

        try {
            if (typeof window.loadCloudDataForSubscriber === 'function') {
                await window.loadCloudDataForSubscriber(subscriberId);
            }
        } catch (error) {
            console.error(error);
        }

        if (typeof window.showApp === 'function') {
            window.showApp();
        }
    } catch (error) {
        console.error(error);
        alert(window.currentLang === 'ar' ? 'خطأ في الاتصال بالسحابة' : 'Cloud error');
    }
};

document.addEventListener('DOMContentLoaded', initUsersManagementUi);
})();
