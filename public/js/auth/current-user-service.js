(function () {
window.ENT_loadCurrentUser = async function ENT_loadCurrentUser(username) {
    const sid = window.COM_getSubscriberId();
    if (!sid || !db) return null;

    const snap = await db.collection("subscribers")
        .doc(sid)
        .collection("companyUsers")
        .where("username", "==", username)
        .get();

    if (snap.empty) return null;

    const user = snap.docs[0].data();
    window.currentUser = user;

    const branches = await window.ENT_loadUserBranches();
    let defaultBranch = null;

    const savedBranch = localStorage.getItem('selectedBranch');
    if (savedBranch && window.ENT_userCanAccessBranch(savedBranch)) {
        defaultBranch = savedBranch;
        console.log("📌 Using saved branch:", savedBranch);
    } else if (user.globalRole === "owner" || user.globalRole === "general_manager") {
        if (branches.length > 0) {
            defaultBranch = branches[0].id;
            console.log("📌 Using first branch for admin:", defaultBranch);
        }
    } else {
        const userBranches = Object.keys(user.branchRoles || {});
        if (userBranches.length > 0) {
            defaultBranch = userBranches[0];
            console.log("📌 Using user's first branch:", defaultBranch);
        }
    }

    if (!defaultBranch && branches.length > 0) {
        defaultBranch = branches[0].id;
        console.log("📌 Using fallback first branch:", defaultBranch);
    }

    if (defaultBranch) {
        window.currentUser.selectedBranch = defaultBranch;
        localStorage.setItem('selectedBranch', defaultBranch);
        console.log("✅ Default branch set to:", defaultBranch);
    } else {
        console.error("❌ No branches available for user!");
    }

    const subDoc = await db.collection("subscribers").doc(sid).get();
    window.currentPlan = subDoc.exists ? (subDoc.data().plan || "basic") : "basic";

    setTimeout(async () => {
        try {
            if (typeof window.ENT_fillBranchSelector === "function") {
                await window.ENT_fillBranchSelector();
            }
            if (typeof window.ENT_bindBranchSelector === "function") {
                window.ENT_bindBranchSelector();
            }
            if (typeof window.ENT_reloadAppData === "function") {
                await window.ENT_reloadAppData();
            }
        } catch (e) {
            console.error("❌ Post-login init error:", e);
        }
    }, 500);

    if (typeof window.ENT_applyPlanVisibility === 'function') {
        window.ENT_applyPlanVisibility();
    }
    if (typeof window.loadBranchesIntoCloudUserSelect === 'function') {
        window.loadBranchesIntoCloudUserSelect();
    }
    if (typeof window.ENT_applyUIPermissions === 'function') {
        window.ENT_applyUIPermissions();
    }
    if (typeof window.ENT_controlSettingsUI === 'function') {
        window.ENT_controlSettingsUI();
    }
    if (typeof window.ENT_secureSections === 'function') {
        window.ENT_secureSections();
    }

    return user;
};

window.ENT_controlSettingsUI = function ENT_controlSettingsUI() {
    const plan = window.currentPlan || "basic";
    const branchesCard = document.getElementById("branches-card");

    if (branchesCard) {
        branchesCard.style.display = (plan === "pro") ? "block" : "none";
    }
};
})();
