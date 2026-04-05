(function () {
function getCurrentSubscriberId() {
    if (typeof window.COM_getSubscriberId === 'function') {
        return window.COM_getSubscriberId();
    }

    return window.currentSubscriberId || null;
}

function normalizeUserRecord(doc) {
    const data = doc.data() || {};
    return {
        id: doc.id,
        username: data.username || '',
        name: data.name || data.username || '',
        password: data.password || '',
        globalRole: data.globalRole || 'staff',
        branchRoles: data.branchRoles || {},
        permissions: data.permissions || {},
        createdAt: data.createdAt || null
    };
}

window.saveUsers = function saveUsers() {
    const usersList = Array.isArray(window.users) ? window.users : [];

    if (window.DataStoreService && typeof window.DataStoreService.setUsers === 'function') {
        return window.DataStoreService.setUsers(usersList);
    }

    if (typeof window.setStoredJson === 'function') {
        return window.setStoredJson('users', usersList);
    }

    return Promise.resolve();
};

window.COM_addUser = async function COM_addUser(user) {
    if (typeof window.ENT_hasPermission === 'function' && !window.ENT_hasPermission('canManageUsers')) {
        alert('غير مصرح');
        return null;
    }

    if (user.globalRole === 'owner' && typeof window.ENT_isOwner === 'function' && !window.ENT_isOwner()) {
        throw new Error('❌ غير مصرح تعيين owner');
    }

    const allowedGlobalRoles = ['owner', 'general_manager', 'staff'];
    const allowedBranchRoles = ['branch_manager', 'cashier'];

    if (!allowedGlobalRoles.includes(user.globalRole)) {
        user.globalRole = 'staff';
    }

    Object.keys(user.branchRoles || {}).forEach(function (branchId) {
        if (!allowedBranchRoles.includes(user.branchRoles[branchId])) {
            user.branchRoles[branchId] = 'cashier';
        }
    });

    const sid = getCurrentSubscriberId();
    if (!window.db || !sid) {
        throw new Error('Cloud connection unavailable');
    }

    if (!user.id) {
        user.id = 'u_' + Date.now();
    }

    user.createdAt = new Date().toISOString();

    await window.db.collection('subscribers')
        .doc(sid)
        .collection('companyUsers')
        .doc(user.id)
        .set(user, { merge: true });

    return user;
};

window.fetchCloudUsersData = async function fetchCloudUsersData() {
    const sid = getCurrentSubscriberId();
    if (!window.db || !sid) {
        throw new Error('Cloud connection unavailable');
    }

    const [branchesSnapshot, usersSnapshot] = await Promise.all([
        window.db.collection('subscribers')
            .doc(sid)
            .collection('branches')
            .get(),
        window.db.collection('subscribers')
            .doc(sid)
            .collection('companyUsers')
            .get()
    ]);

    const branchesMap = {};
    branchesSnapshot.forEach(function (branchDoc) {
        const branchData = branchDoc.data() || {};
        branchesMap[branchDoc.id] = branchData.name || branchDoc.id;
    });

    const usersList = usersSnapshot.docs.map(normalizeUserRecord);
    window.users = usersList;
    await window.saveUsers();

    return {
        branchesMap: branchesMap,
        usersList: usersList
    };
};

window.deleteCloudUserRecord = async function deleteCloudUserRecord(userId) {
    const sid = getCurrentSubscriberId();
    if (!window.db || !sid) {
        throw new Error('Cloud connection unavailable');
    }

    await window.db.collection('subscribers')
        .doc(sid)
        .collection('companyUsers')
        .doc(userId)
        .delete();
};

window.authenticateCloudUserRecord = async function authenticateCloudUserRecord(subscriberId, username, password) {
    if (!window.db) {
        throw new Error('Cloud service unavailable');
    }

    const snapshot = await window.db.collection('subscribers')
        .doc(subscriberId)
        .collection('companyUsers')
        .where('username', '==', username)
        .where('password', '==', password)
        .get();

    if (snapshot.empty) {
        return null;
    }

    const doc = snapshot.docs[0];
    const data = doc.data() || {};

    return {
        id: doc.id,
        username: data.username || '',
        name: data.name || data.username || '',
        password: data.password || '',
        globalRole: data.globalRole || 'staff',
        branchRoles: data.branchRoles || {},
        permissions: data.permissions || {},
        subscriberId: subscriberId
    };
};
})();
