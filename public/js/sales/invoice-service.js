(function () {
function readInvoiceCounters() {
    if (typeof window.getStoredJson === 'function') {
        return window.getStoredJson('invoiceCounters', {});
    }

    try {
        return JSON.parse(localStorage.getItem('invoiceCounters') || '{}');
    } catch (error) {
        return {};
    }
}

function writeInvoiceCounters(counters) {
    if (typeof window.setStoredJson === 'function') {
        window.setStoredJson('invoiceCounters', counters || {});
        return;
    }

    localStorage.setItem('invoiceCounters', JSON.stringify(counters || {}));
}

window.generateInvoiceNumber = function generateInvoiceNumber() {
    const branchId = window.SEC_getCurrentBranch();
    let branchName = window.getBranchName(branchId) || 'MAIN';
    branchName = branchName.replace(/\s+/g, '');

    const branchCode = branchName.substring(0, 3).toUpperCase();
    const today = new Date();
    const datePart = today.toISOString().slice(2, 10).replace(/-/g, '');
    const key = branchId + '_' + datePart;
    const counters = readInvoiceCounters();

    if (!counters[key]) {
        counters[key] = 1;
    } else {
        counters[key] += 1;
    }

    writeInvoiceCounters(counters);
    const seq = String(counters[key]).padStart(3, '0');
    return branchCode + '-' + datePart + '-' + seq;
};

window.COM_saveInvoice = async function COM_saveInvoice(invoice) {
    try {
        const branchId = window.SEC_getCurrentBranch();
        const subscriberId = window.COM_getSubscriberId();

        if (!branchId || !subscriberId) {
            throw new Error('Branch or subscriber ID missing');
        }

        if (!window.ENT_hasPermission("canMakeSale")) {
            alert(window.currentLang === 'ar' ? 'غير مصرح' : 'Not authorized');
            return;
        }

        invoice.branchName = window.getBranchName(branchId) || (window.currentLang === 'ar' ? 'الفرع الرئيسي' : 'Main Branch');

        if (!invoice.id) {
            invoice.id = 'inv_' + Date.now();
        }

        invoice.invoiceNumber = window.generateInvoiceNumber();
        invoice.subscriberId = subscriberId;
        invoice.branchId = branchId;
        invoice.createdAt = new Date().toISOString();

        const branchRef = db.collection("subscribers")
            .doc(subscriberId)
            .collection("branches")
            .doc(branchId);

        if (navigator.onLine) {
            await branchRef.collection("sales")
                .doc(invoice.id)
                .set(invoice, { merge: true });

            console.log("Invoice saved to cloud in branch:", branchId);
            return;
        }

        const queue = typeof window.getStoredJson === 'function'
            ? window.getStoredJson('queue', [])
            : [];

        queue.push({
            type: 'invoice',
            data: invoice,
            branchId: branchId,
            subscriberId: subscriberId,
            createdAt: new Date().toISOString()
        });

        if (typeof window.setStoredJson === 'function') {
            window.setStoredJson('queue', queue);
        }

        if (typeof window.addToSyncQueue === 'function') {
            window.addToSyncQueue({
                type: 'sale',
                data: invoice,
                branchId: branchId,
                subscriberId: subscriberId,
                priority: 'high'
            });
        }

        console.log("Invoice queued for sync in branch:", branchId);
    } catch (error) {
        console.error("Error in COM_saveInvoice:", error);
        throw error;
    }
};
})();
