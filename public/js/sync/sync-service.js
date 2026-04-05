(function () {
let syncStatusIntervalId = null;
let queueMonitorIntervalId = null;

function getSyncQueue() {
    return Array.isArray(window.syncQueue) ? window.syncQueue : [];
}

function getUnsyncedInvoices() {
    const salesList = typeof window.getSalesList === 'function'
        ? window.getSalesList()
        : (Array.isArray(window.sales) ? window.sales : []);

    return salesList.filter(function (invoice) {
        return !invoice.synced && window.storageMode === 'cloud';
    });
}

window.getTaskTypeText = function getTaskTypeText(type) {
    const texts = {
        sale: window.currentLang === 'ar' ? 'بيع' : 'Sale',
        product_update: window.currentLang === 'ar' ? 'تحديث منتج' : 'Product Update',
        customer_update: window.currentLang === 'ar' ? 'تحديث عميل' : 'Customer Update',
        settings_update: window.currentLang === 'ar' ? 'تحديث إعدادات' : 'Settings Update'
    };

    return texts[type] || type;
};

window.getTaskStatusText = function getTaskStatusText(status) {
    const texts = {
        pending: window.currentLang === 'ar' ? 'قيد الانتظار' : 'Pending',
        processing: window.currentLang === 'ar' ? 'جارٍ المعالجة' : 'Processing',
        completed: window.currentLang === 'ar' ? 'مكتمل' : 'Completed',
        failed: window.currentLang === 'ar' ? 'فاشل' : 'Failed',
        skipped: window.currentLang === 'ar' ? 'تم التخطي' : 'Skipped'
    };

    return texts[status] || status;
};

window.refreshQueueView = function refreshQueueView() {
    const monitor = document.getElementById('sync-monitor-section');
    if (!monitor || !monitor.classList.contains('active')) {
        return;
    }

    const syncQueue = getSyncQueue();
    const pendingTasks = syncQueue.filter(function (task) {
        return task.status === 'pending';
    });
    const unsyncedInvoices = getUnsyncedInvoices();

    const pendingTasksCount = document.getElementById('pending-tasks-count');
    const unsyncedInvoicesCount = document.getElementById('unsynced-invoices-count');
    const queueList = document.getElementById('queue-list');

    if (pendingTasksCount) pendingTasksCount.textContent = pendingTasks.length;
    if (unsyncedInvoicesCount) unsyncedInvoicesCount.textContent = unsyncedInvoices.length;
    if (!queueList) return;

    if (syncQueue.length === 0) {
        queueList.innerHTML = '<div class="hint" style="text-align:center; padding:20px;">' +
            (window.currentLang === 'ar' ? 'لا توجد مهام في الطابور' : 'No tasks in queue') +
            '</div>';
        return;
    }

    let html = '<table class="table-sm">';
    html += '<thead><tr>';
    html += '<th>' + (window.currentLang === 'ar' ? 'المعرف' : 'ID') + '</th>';
    html += '<th>' + (window.currentLang === 'ar' ? 'النوع' : 'Type') + '</th>';
    html += '<th>' + (window.currentLang === 'ar' ? 'الحالة' : 'Status') + '</th>';
    html += '<th>' + (window.currentLang === 'ar' ? 'الوقت' : 'Time') + '</th>';
    html += '<th>' + (window.currentLang === 'ar' ? 'الإجراءات' : 'Actions') + '</th>';
    html += '</tr></thead><tbody>';

    syncQueue.forEach(function (task) {
        const createdAt = task.createdAt ? new Date(task.createdAt) : new Date();
        const time = createdAt.toLocaleTimeString(window.currentLang === 'ar' ? 'ar-SA' : 'en-US');

        html += '<tr class="queue-item ' + (task.status || 'pending') + '">';
        html += '<td>' + String(task.queueId || '').slice(0, 8) + '...</td>';
        html += '<td>' + window.getTaskTypeText(task.type) + '</td>';
        html += '<td>' + window.getTaskStatusText(task.status || 'pending') + '</td>';
        html += '<td>' + time + '</td>';
        html += '<td>';

        if (task.status === 'failed') {
            html += '<button class="btn btn-xs" onclick="retryTask(\'' + task.queueId + '\')">' +
                (window.currentLang === 'ar' ? 'إعادة' : 'Retry') +
                '</button> ';
        }

        html += '<button class="btn btn-xs btn-danger" onclick="removeTask(\'' + task.queueId + '\')">' +
            (window.currentLang === 'ar' ? 'حذف' : 'Delete') +
            '</button>';
        html += '</td>';
        html += '</tr>';
    });

    html += '</tbody></table>';
    queueList.innerHTML = html;
};

window.retryTask = function retryTask(queueId) {
    const task = getSyncQueue().find(function (queuedTask) {
        return queuedTask.queueId === queueId;
    });

    if (!task) return;

    task.status = 'pending';
    task.error = null;
    task.failCount = 0;

    if (typeof window.saveSyncQueue === 'function') {
        window.saveSyncQueue();
    }

    window.refreshQueueView();

    if (navigator.onLine && typeof window.processSyncQueue === 'function') {
        window.processSyncQueue();
    }
};

window.removeTask = function removeTask(queueId) {
    const confirmed = window.confirm(
        window.currentLang === 'ar' ? 'هل تريد حذف هذه المهمة؟' : 'Delete this task?'
    );

    if (!confirmed) return;

    if (typeof window.removeFromSyncQueue === 'function') {
        window.removeFromSyncQueue(queueId);
    }

    window.refreshQueueView();
};

window.clearFailedTasks = function clearFailedTasks() {
    const syncQueue = getSyncQueue();
    const failedTasks = syncQueue.filter(function (task) {
        return task.status === 'failed';
    });

    if (!failedTasks.length) {
        window.alert(window.currentLang === 'ar' ? 'لا توجد مهام فاشلة' : 'No failed tasks');
        return;
    }

    const confirmed = window.confirm(
        window.currentLang === 'ar'
            ? 'سيتم حذف ' + failedTasks.length + ' مهمة فاشلة. هل تريد المتابعة؟'
            : 'Delete ' + failedTasks.length + ' failed tasks?'
    );

    if (!confirmed) return;

    window.syncQueue = syncQueue.filter(function (task) {
        return task.status !== 'failed';
    });

    if (typeof window.saveSyncQueue === 'function') {
        window.saveSyncQueue();
    }

    window.refreshQueueView();
    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }
};

window.clearAllQueue = function clearAllQueue() {
    const syncQueue = getSyncQueue();
    if (!syncQueue.length) {
        window.alert(window.currentLang === 'ar' ? 'الطابور فارغ' : 'Queue is empty');
        return;
    }

    const confirmed = window.confirm(
        window.currentLang === 'ar'
            ? 'سيتم حذف جميع المهام (' + syncQueue.length + '). هل أنت متأكد؟'
            : 'Clear all ' + syncQueue.length + ' tasks?'
    );

    if (!confirmed) return;

    window.syncQueue = [];

    if (typeof window.saveSyncQueue === 'function') {
        window.saveSyncQueue();
    }

    window.refreshQueueView();
    if (typeof window.updateSyncStatusUI === 'function') {
        window.updateSyncStatusUI();
    }
};

window.resyncAllOfflineInvoices = function resyncAllOfflineInvoices() {
    if (!navigator.onLine) {
        window.alert(window.currentLang === 'ar' ? 'لا يوجد اتصال بالإنترنت.' : 'No internet connection.');
        return;
    }

    const unsyncedInvoices = getUnsyncedInvoices();

    if (!unsyncedInvoices.length) {
        window.alert(window.currentLang === 'ar' ? 'لا توجد فواتير تحتاج للمزامنة.' : 'No invoices need sync.');
        return;
    }

    const confirmed = window.confirm(
        window.currentLang === 'ar'
            ? 'سيتم مزامنة ' + unsyncedInvoices.length + ' فاتورة. هل تريد المتابعة؟'
            : 'Will sync ' + unsyncedInvoices.length + ' invoices. Continue?'
    );

    if (!confirmed) return;

    unsyncedInvoices.forEach(function (invoice) {
        if (typeof window.queueSaleForSync === 'function') {
            window.queueSaleForSync(invoice);
        }
    });

    if (typeof window.processSyncQueue === 'function') {
        window.processSyncQueue();
    }
};

window.updateSyncStatusUI = function updateSyncStatusUI() {
    let statusElement = document.getElementById('sync-status');
    const syncQueue = getSyncQueue();

    if (!statusElement) {
        const headerRight = document.querySelector('.header-right');
        if (headerRight) {
            statusElement = document.createElement('div');
            statusElement.id = 'sync-status';
            statusElement.style.fontSize = '12px';
            statusElement.style.padding = '4px 8px';
            statusElement.style.borderRadius = '12px';
            statusElement.style.marginLeft = '8px';
            headerRight.insertBefore(statusElement, headerRight.firstChild);
        }
    }

    if (!statusElement) return;

    if (!navigator.onLine) {
        statusElement.innerHTML = '<span class="status-dot offline"></span><span class="status-text" style="color:#92400e;display:inline;">' +
            (window.currentLang === 'ar' ? 'أوفلاين' : 'Offline') +
            '</span>';
        statusElement.title = window.currentLang === 'ar' ? 'غير متصل بالإنترنت' : 'Offline';
        return;
    }

    if (syncQueue.length > 0) {
        statusElement.innerHTML = '<span class="status-dot syncing"></span><span class="status-text" style="color:#1d4ed8;display:inline;">' +
            (window.currentLang === 'ar' ? 'جاري المزامنة ' : 'Syncing ') +
            syncQueue.length +
            '</span>';
        statusElement.title = window.currentLang === 'ar'
            ? 'جاري مزامنة ' + syncQueue.length + ' عملية'
            : 'Syncing ' + syncQueue.length + ' items';
        return;
    }

    statusElement.innerHTML = '<span class="status-dot online"></span><span class="status-text" style="display:inline;">' +
        (window.currentLang === 'ar' ? 'متصل' : 'Connected') +
        '</span>';
    statusElement.title = window.currentLang === 'ar' ? 'متصل بالسحابة' : 'Connected to cloud';
};

function initSyncUiIntervals() {
    if (window.__SYNC_UI_INTERVALS_INITIALIZED__) {
        return;
    }

    window.__SYNC_UI_INTERVALS_INITIALIZED__ = true;

    syncStatusIntervalId = window.setInterval(function () {
        if (typeof window.updateSyncStatusUI === 'function') {
            window.updateSyncStatusUI();
        }
    }, 2000);

    queueMonitorIntervalId = window.setInterval(function () {
        const monitor = document.getElementById('sync-monitor-section');
        if (monitor && monitor.classList.contains('active') && typeof window.refreshQueueView === 'function') {
            window.refreshQueueView();
        }
    }, 5000);
}

window.__SYNC_STATUS_INTERVAL_ID__ = syncStatusIntervalId;
window.__SYNC_MONITOR_INTERVAL_ID__ = queueMonitorIntervalId;

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initSyncUiIntervals, { once: true });
} else {
    initSyncUiIntervals();
}
})();
