(function () {
const SECTION_PERMISSIONS = {
    "dashboard-section": "canViewDashboard",
    "pos-section": "canMakeSale",
    "products-section": "canManageProducts",
    "customers-section": "canManageCustomers",
    "reports-section": "canViewReports",
    "settings-section": "canManageSettings",
    "branches-section": "canManageBranches",
    "users-management-section": "canManageUsers"
};

const ROLE_PERMISSIONS = {
    owner: ["*"],
    general_manager: [
        "canManageUsers",
        "canManageProducts",
        "canViewReports",
        "canManageCustomers",
        "canMakeSale",
        "canViewDashboard"
    ],
    cashier: [
        "canMakeSale"
    ],
    branch_manager: [
        "canManageProducts",
        "canViewReports",
        "canManageCustomers",
        "canMakeSale"
    ],
    staff: []
};

window.SECTION_PERMISSIONS = SECTION_PERMISSIONS;
window.ROLE_PERMISSIONS = ROLE_PERMISSIONS;

window.ENT_isOwner = function ENT_isOwner() {
    return window.currentUser?.globalRole === "owner";
};

window.ENT_isGeneralManager = function ENT_isGeneralManager() {
    return window.currentUser?.globalRole === "general_manager";
};

window.ENT_isBranchManager = function ENT_isBranchManager() {
    return window.ENT_getCurrentBranchRole() === "branch_manager";
};

window.ENT_isCashier = function ENT_isCashier() {
    return window.ENT_getCurrentBranchRole() === "cashier";
};

window.ENT_getCurrentBranchRole = function ENT_getCurrentBranchRole() {
    const user = window.currentUser;
    if (!user) return null;

    const branchId = window.SEC_getCurrentBranch();

    if (user.globalRole === "owner") {
        return "owner";
    }

    return user.branchRoles?.[branchId] || null;
};

window.ENT_userCanAccessBranch = function ENT_userCanAccessBranch(branchId) {
    const user = window.currentUser;
    if (!user) return false;

    if (user.globalRole === "owner" || user.globalRole === "general_manager") {
        return true;
    }

    if (user.branchRoles && user.branchRoles[branchId]) {
        return true;
    }

    return false;
};

window.ENT_hasPermission = function ENT_hasPermission(permission) {
    const user = window.currentUser;
    if (!user) return false;

    if (user.globalRole === "owner") return true;

    const branchId = window.SEC_getCurrentBranch();
    const branchRole = user.branchRoles?.[branchId];

    if (!branchRole) return false;

    const permissions = ROLE_PERMISSIONS[branchRole] || [];
    if (permissions.includes("*")) return true;

    return permissions.includes(permission);
};

window.ENT_applyUIPermissions = function ENT_applyUIPermissions() {
    document.querySelectorAll("[data-section]").forEach(btn => {
        const section = btn.getAttribute("data-section");
        const requiredPermission = SECTION_PERMISSIONS[section];

        if (!requiredPermission) return;

        if (!window.ENT_hasPermission(requiredPermission)) {
            btn.style.display = "none";
        } else {
            btn.style.display = "";
        }
    });
};

window.ENT_secureSections = function ENT_secureSections() {
    Object.keys(SECTION_PERMISSIONS).forEach(sectionId => {
        const el = document.getElementById(sectionId);
        const permission = SECTION_PERMISSIONS[sectionId];

        if (el) {
            if (!window.ENT_hasPermission(permission)) {
                el.style.display = "none";
            } else {
                el.style.display = "";
            }
        }
    });
};
})();
