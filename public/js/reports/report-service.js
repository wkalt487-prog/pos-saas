(function () {
let reportsUiInitialized = false;

function getSalesData() {
    if (typeof window.getSalesList === 'function') {
        return window.getSalesList();
    }

    if (Array.isArray(window.CURRENT_BRANCH_DATA?.sales)) {
        return window.CURRENT_BRANCH_DATA.sales;
    }

    return Array.isArray(window.sales) ? window.sales : [];
}

function getCustomersData() {
    return Array.isArray(window.customers) ? window.customers : [];
}

function getUsersData() {
    return Array.isArray(window.users) ? window.users : [];
}

function escapeText(value) {
    if (typeof window.escapeHtml === 'function') {
        return window.escapeHtml(value);
    }

    return String(value || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function stat(title, value) {
    return `
    <div class="stat">
        <div class="title">${title}</div>
        <div class="value">${value}</div>
    </div>`;
}

function safeText(id) {
    const el = document.getElementById(id);
    if (!el) return '0';
    return (el.textContent || '').replace(/[^\d.]/g, '') || '0';
}

function getSelectedBranchValue(selectId, currentBranchId, syncToCurrentBranch) {
    const select = document.getElementById(selectId);
    if (!select) return 'ALL';

    if (syncToCurrentBranch && currentBranchId) {
        return currentBranchId;
    }

    return select.value || 'ALL';
}

window.calculateInvoiceProfit = function calculateInvoiceProfit(invoice) {
    let profit = 0;
    if (invoice.items && Array.isArray(invoice.items)) {
        for (const item of invoice.items) {
            const cost = item.cost || 0;
            const price = item.price || 0;
            profit += (price - cost) * item.quantity;
        }
    }
    return profit;
};

window.calculateInvoiceSubtotal = function calculateInvoiceSubtotal(invoice) {
    let subtotal = 0;
    if (invoice.items && Array.isArray(invoice.items)) {
        for (const item of invoice.items) {
            subtotal += (item.price || 0) * item.quantity;
        }
    }
    return subtotal;
};

window.calculateInvoiceNetSales = function calculateInvoiceNetSales(invoice) {
    const subtotal = window.calculateInvoiceSubtotal(invoice);
    const discount = invoice.totals?.discount || 0;
    return subtotal - discount;
};

window.renderReports = async function renderReports() {
    const tbody = document.getElementById('report-table-body');
    if (!tbody) return;

    const fromVal = document.getElementById('report-from')?.value;
    const toVal = document.getElementById('report-to')?.value;
    const branchVal = document.getElementById('report-branch-filter')?.value || 'ALL';
    const cashierVal = document.getElementById('report-cashier-filter')?.value || '';
    const paymentVal = document.getElementById('report-payment-filter')?.value || '';
    const typeVal = document.getElementById('report-type-filter')?.value || '';

    if (!fromVal && !toVal) {
        tbody.innerHTML = `<tr><td colspan="10" class="empty-state-premium">
            <div class="empty-state-premium-icon">📅</div>
            <h4 data-translate="selectDateRangeHint">يرجى اختيار التاريخ</h4>
            <p>حدد تاريخ البداية أو النهاية لعرض التقرير</p>
        </td></tr>`;
        return;
    }

    const fromDate = fromVal ? new Date(fromVal + 'T00:00:00') : null;
    const toDate = toVal ? new Date(toVal + 'T23:59:59') : null;
    const salesData = getSalesData();

    const filtered = [];
    let totalSales = 0;
    let totalNetSales = 0;
    let totalProfit = 0;
    let totalVat = 0;
    let totalReturns = 0;
    let invoiceCount = 0;

    for (const inv of salesData) {
        if (!inv.date) continue;
        const invDate = new Date(inv.date);
        if (fromDate && invDate < fromDate) continue;
        if (toDate && invDate > toDate) continue;

        const invBranch = inv.branchId || null;
        if (branchVal !== 'ALL' && invBranch !== branchVal) continue;

        const username = inv.user || '';
        if (cashierVal && username !== cashierVal) continue;

        const pm = inv.paymentMethod || 'cash';
        if (paymentVal && pm !== paymentVal) continue;

        const invType = inv.type || 'sale';
        if (typeVal && invType !== typeVal) continue;

        filtered.push(inv);

        const subtotal = window.calculateInvoiceSubtotal(inv);
        const netSales = window.calculateInvoiceNetSales(inv);
        const grandTotal = inv.totals?.grandTotal || subtotal;
        const vatAmount = inv.totals?.vatAmount || 0;
        const profit = window.calculateInvoiceProfit(inv);
        const sign = invType === 'return' ? -1 : 1;

        totalSales += sign * subtotal;
        totalNetSales += sign * netSales;
        totalProfit += sign * profit;
        totalVat += sign * vatAmount;

        if (invType === 'return') {
            totalReturns += grandTotal;
        }

        invoiceCount++;
    }

    document.getElementById('report-total-sales').textContent = totalSales.toFixed(2);
    document.getElementById('report-total-profit').textContent = totalProfit.toFixed(2);
    document.getElementById('report-total-vat').textContent = totalVat.toFixed(2);
    document.getElementById('report-total-returns').textContent = totalReturns.toFixed(2);
    document.getElementById('report-invoice-count').textContent = invoiceCount;

    const avgInvoice = invoiceCount > 0 ? totalNetSales / invoiceCount : 0;
    const avgEl = document.getElementById('report-avg-invoice');
    if (avgEl) avgEl.textContent = avgInvoice.toFixed(2);

    if (!filtered.length) {
        tbody.innerHTML = `<tr><td colspan="10" class="empty-state-premium">
            <div class="empty-state-premium-icon">📭</div>
            <h4 data-translate="noInvoicesInPeriod">لا توجد فواتير</h4>
            <p>لا توجد فواتير في الفترة المحددة</p>
        </td></tr>`;
        return;
    }

    const customers = getCustomersData();
    tbody.innerHTML = '';

    for (const inv of filtered) {
        const tr = document.createElement('tr');
        const invDate = new Date(inv.date);
        const subtotal = window.calculateInvoiceSubtotal(inv);
        const netSales = window.calculateInvoiceNetSales(inv);
        const vatAmount = inv.totals?.vatAmount || 0;
        const profit = window.calculateInvoiceProfit(inv);
        const invType = inv.type || 'sale';
        const pm = inv.paymentMethod || 'cash';
        const sign = invType === 'return' ? -1 : 1;

        let customerName = 'عميل نقدي';
        if (inv.customerId && inv.customerId !== 'cash') {
            const found = customers.find(function (customer) {
                return customer.id === inv.customerId;
            });
            if (found) customerName = found.name;
        } else if (inv.customerName) {
            customerName = inv.customerName;
        }

        const typeText = invType === 'return'
            ? '<span class="badge-premium badge-return">🔄 مرتجع</span>'
            : '<span class="badge-premium badge-sale">✅ بيع</span>';

        let paymentText = '';
        if (pm === 'cash') paymentText = '<span class="badge-premium badge-cash">💵 نقدًا</span>';
        else if (pm === 'card') paymentText = '<span class="badge-premium badge-card">💳 بطاقة</span>';
        else paymentText = '<span class="badge-premium badge-mixed">🔄 مختلط</span>';

        const profitClass = (sign * profit) >= 0 ? 'profit-positive' : 'profit-negative';
        const branchName = typeof window.getBranchName === 'function'
            ? (window.getBranchName(inv.branchId) || inv.branchId || '-')
            : (inv.branchId || '-');

        tr.innerHTML = `
            <td style="font-weight:600;">${inv.invoiceNumber || inv.id.slice(-8)}</td>
            <td>${invDate.toLocaleDateString('ar-SA')}</td>
            <td>${escapeText(customerName)}</td>
            <td>${typeText}</td>
            <td style="color: ${sign > 0 ? '#16a34a' : '#ef4444'}; font-weight:500;">${(sign * netSales).toFixed(2)} ر.س</td>
            <td class="${profitClass}">${(sign * profit).toFixed(2)} ر.س</td>
            <td>${(sign * vatAmount).toFixed(2)} ر.س</td>
            <td>${paymentText}</td>
            <td>${inv.user || '-'}</td>
            <td>${escapeText(branchName)}</td>
        `;

        tbody.appendChild(tr);
    }
};

window.populateBranchesInReports = async function populateBranchesInReports(options) {
    const opts = options || {};
    const branchSelects = ['report-branch-filter', 'closing-branch-filter'];
    const branches = typeof window.ENT_loadUserBranches === 'function'
        ? await window.ENT_loadUserBranches()
        : [];

    const currentBranchId = opts.currentBranchId || (typeof window.SEC_getCurrentBranch === 'function' ? window.SEC_getCurrentBranch() : null);
    const syncToCurrentBranch = !!opts.syncToCurrentBranch;

    for (const selectId of branchSelects) {
        const select = document.getElementById(selectId);
        if (!select) continue;

        const selectedValue = getSelectedBranchValue(selectId, currentBranchId, syncToCurrentBranch);
        select.innerHTML = '<option value="ALL">🌐 كل الفروع</option>';

        for (const branch of branches) {
            const option = document.createElement('option');
            option.value = branch.id;
            option.textContent = `🏢 ${branch.name || branch.id}`;
            select.appendChild(option);
        }

        if (selectedValue && selectedValue !== 'ALL') {
            if (branches.some(function (branch) { return branch.id === selectedValue; })) {
                select.value = selectedValue;
            } else {
                select.value = 'ALL';
            }
        } else {
            select.value = 'ALL';
        }
    }
};

window.populateCashiersInReports = function populateCashiersInReports() {
    window.refreshCashierFiltersFromSales();
};

window.exportReportToCSV = function exportReportToCSV() {
    const fromVal = document.getElementById('report-from')?.value;
    const toVal = document.getElementById('report-to')?.value;
    const branchVal = document.getElementById('report-branch-filter')?.value || 'ALL';

    const salesData = getSalesData();
    const customers = getCustomersData();
    const fromDate = fromVal ? new Date(fromVal + 'T00:00:00') : null;
    const toDate = toVal ? new Date(toVal + 'T23:59:59') : null;

    const rows = [['رقم الفاتورة', 'التاريخ', 'العميل', 'النوع', 'الإجمالي', 'الربح', 'الضريبة', 'طريقة الدفع', 'البائع', 'الفرع']];

    for (const inv of salesData) {
        if (!inv.date) continue;
        const invDate = new Date(inv.date);
        if (fromDate && invDate < fromDate) continue;
        if (toDate && invDate > toDate) continue;

        const invBranch = inv.branchId || null;
        if (branchVal !== 'ALL' && invBranch !== branchVal) continue;

        const grandTotal = inv.totals?.grandTotal || inv.total || 0;
        const profit = window.calculateInvoiceProfit(inv);
        const vatAmount = inv.totals?.vatAmount || 0;
        const invType = inv.type || 'sale';
        const sign = invType === 'return' ? -1 : 1;

        let customerName = 'عميل نقدي';
        if (inv.customerId && inv.customerId !== 'cash') {
            const found = customers.find(function (customer) {
                return customer.id === inv.customerId;
            });
            if (found) customerName = found.name;
        }

        rows.push([
            inv.invoiceNumber || inv.id.slice(-8),
            invDate.toLocaleDateString('ar-SA'),
            customerName,
            invType === 'return' ? 'مرتجع' : 'بيع',
            (sign * grandTotal).toFixed(2),
            (sign * profit).toFixed(2),
            (sign * vatAmount).toFixed(2),
            inv.paymentMethod || 'cash',
            inv.user || '-',
            (typeof window.getBranchName === 'function' ? window.getBranchName(inv.branchId) : null) || inv.branchId || '-'
        ]);
    }

    const csvContent = rows.map(function (row) {
        return row.map(function (cell) { return `"${cell}"`; }).join(',');
    }).join('\n');
    const blob = new Blob(["\uFEFF" + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `sales_report_${fromVal || 'all'}_to_${toVal || 'all'}.csv`;
    link.click();
    URL.revokeObjectURL(url);
};

window.refreshCashierFiltersFromSales = function refreshCashierFiltersFromSales() {
    const cashierFilterSelect = document.getElementById('closing-cashier-filter');
    const reportCashierFilterSelect = document.getElementById('report-cashier-filter');

    if (!cashierFilterSelect && !reportCashierFilterSelect) return;

    const isArabic = (typeof window.currentLang !== 'undefined' && window.currentLang === 'ar');
    const allLabel = isArabic ? 'الكل' : 'All';

    function buildOptions(selectEl) {
        if (!selectEl) return;

        const previousValue = selectEl.value || '';
        selectEl.innerHTML = '';

        const defaultOpt = document.createElement('option');
        defaultOpt.value = '';
        defaultOpt.textContent = allLabel;
        selectEl.appendChild(defaultOpt);

        const seen = {};
        const salesData = getSalesData();

        for (let i = 0; i < salesData.length; i++) {
            const inv = salesData[i] || {};
            const uname = inv.user || '';
            if (!uname || seen[uname]) continue;
            seen[uname] = true;

            const opt = document.createElement('option');
            opt.value = uname;
            opt.textContent = uname;
            selectEl.appendChild(opt);
        }

        const users = getUsersData();
        for (let j = 0; j < users.length; j++) {
            const user = users[j];
            if (!user || !user.username) continue;
            const key = user.username;
            if (seen[key]) continue;
            seen[key] = true;

            const opt = document.createElement('option');
            opt.value = key;
            opt.textContent = user.name || key;
            selectEl.appendChild(opt);
        }

        if (previousValue) {
            selectEl.value = previousValue;
            if (selectEl.value !== previousValue) {
                selectEl.value = '';
            }
        }
    }

    buildOptions(cashierFilterSelect);
    buildOptions(reportCashierFilterSelect);
};

window.renderClosingReport = async function renderClosingReport() {
    const fromVal = document.getElementById('closing-from')?.value;
    const toVal = document.getElementById('closing-to')?.value;
    const branchVal = document.getElementById('closing-branch-filter')?.value || 'ALL';
    const cashierVal = document.getElementById('closing-cashier-filter')?.value || '';

    if (!fromVal || !toVal) {
        alert('الرجاء اختيار تاريخ البداية والنهاية');
        return;
    }

    const fromDate = new Date(fromVal + 'T00:00:00');
    const toDate = new Date(toVal + 'T23:59:59');
    const salesData = getSalesData();

    let totalSales = 0;
    let totalNetSales = 0;
    let totalProfit = 0;
    let totalReturns = 0;
    let totalVat = 0;
    let cashTotal = 0;
    let cardTotal = 0;
    let otherTotal = 0;
    let invoiceCount = 0;
    const perCashier = {};

    for (const inv of salesData) {
        if (!inv.date) continue;
        const invDate = new Date(inv.date);
        if (invDate < fromDate || invDate > toDate) continue;

        const invBranch = inv.branchId || null;
        if (branchVal !== 'ALL' && invBranch !== branchVal) continue;

        const username = inv.user || '';
        if (cashierVal && username !== cashierVal) continue;

        const invType = inv.type || 'sale';
        const pm = inv.paymentMethod || 'cash';
        const subtotal = window.calculateInvoiceSubtotal(inv);
        const netSales = window.calculateInvoiceNetSales(inv);
        const grandTotal = inv.totals?.grandTotal || subtotal;
        const vatAmount = inv.totals?.vatAmount || 0;
        const profit = window.calculateInvoiceProfit(inv);
        const sign = invType === 'return' ? -1 : 1;

        if (invType === 'return') {
            totalReturns += grandTotal;
        } else {
            totalSales += subtotal;
        }

        totalNetSales += sign * netSales;
        totalProfit += sign * profit;
        totalVat += sign * vatAmount;
        invoiceCount++;

        const amount = sign * netSales;
        if (pm === 'cash') cashTotal += amount;
        else if (pm === 'card') cardTotal += amount;
        else otherTotal += amount;

        const key = username || 'غير محدد';
        if (!perCashier[key]) {
            perCashier[key] = {
                name: key,
                sales: 0,
                returns: 0,
                netSales: 0,
                profit: 0,
                cash: 0,
                card: 0,
                other: 0,
                vat: 0,
                invoices: 0
            };
        }

        const pc = perCashier[key];
        if (invType === 'return') pc.returns += grandTotal;
        else pc.sales += subtotal;
        pc.netSales += sign * netSales;
        pc.profit += sign * profit;
        pc.vat += sign * vatAmount;
        pc.invoices++;
        if (pm === 'cash') pc.cash += amount;
        else if (pm === 'card') pc.card += amount;
        else pc.other += amount;
    }

    const netSalesFinal = totalSales - totalReturns;

    document.getElementById('closing-total-sales').textContent = totalSales.toFixed(2);
    document.getElementById('closing-total-profit').textContent = totalProfit.toFixed(2);
    document.getElementById('closing-total-returns').textContent = totalReturns.toFixed(2);
    document.getElementById('closing-net-sales').textContent = netSalesFinal.toFixed(2);
    document.getElementById('closing-invoices').textContent = invoiceCount;
    document.getElementById('closing-cash').textContent = cashTotal.toFixed(2);
    document.getElementById('closing-card').textContent = cardTotal.toFixed(2);
    document.getElementById('closing-other').textContent = otherTotal.toFixed(2);
    document.getElementById('closing-total-vat').textContent = totalVat.toFixed(2);

    const tbody = document.getElementById('closing-per-cashier-body');
    if (!tbody) return;

    const cashiers = Object.values(perCashier);
    if (!cashiers.length) {
        tbody.innerHTML = '<tr><td colspan="9" class="empty-state-premium">لا توجد بيانات</td></tr>';
        return;
    }

    tbody.innerHTML = '';
    for (const pc of cashiers) {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${escapeText(pc.name)}</strong></td>
            <td>${pc.sales.toFixed(2)} ر.س</td>
            <td style="color:#ef4444;">${pc.returns.toFixed(2)} ر.س</td>
            <td style="color:#16a34a; font-weight:600;">${pc.netSales.toFixed(2)} ر.س</td>
            <td class="${pc.profit >= 0 ? 'profit-positive' : 'profit-negative'}">${pc.profit.toFixed(2)} ر.س</td>
            <td>${pc.cash.toFixed(2)} ر.س</td>
            <td>${pc.card.toFixed(2)} ر.س</td>
            <td>${pc.vat.toFixed(2)} ر.س</td>
            <td>${pc.invoices}</td>
        `;
        tbody.appendChild(tr);
    }
};

window.printClosingReport = function printClosingReport() {
    try {
        const isArabic = (typeof window.currentLang !== 'undefined' ? window.currentLang : 'ar') === 'ar';
        const lang = isArabic ? 'ar' : 'en';
        const dir = isArabic ? 'rtl' : 'ltr';

        const fromVal = document.getElementById('closing-from')?.value || '';
        const toVal = document.getElementById('closing-to')?.value || '';

        if (!fromVal || !toVal) {
            alert(isArabic ? 'حدد التاريخ أولاً' : 'Select date first');
            return;
        }

        const totalSales = safeText('closing-total-sales');
        const totalReturns = safeText('closing-total-returns');
        const netSales = safeText('closing-net-sales');
        const totalProfit = safeText('closing-total-profit');
        const cashAmount = safeText('closing-cash');
        const cardAmount = safeText('closing-card');
        const vatAmount = safeText('closing-total-vat');
        const invoicesCnt = safeText('closing-invoices');

        const storeName = (window.settings?.storeName) || 'My Store';
        const storeLogo = (window.settings?.storeLogo) || '';
        const branchLabel = (typeof window.getBranchName === 'function'
            ? window.getBranchName(typeof window.SEC_getCurrentBranch === 'function' ? window.SEC_getCurrentBranch() : null)
            : null) || 'Main';

        const popup = window.open('', '_blank', 'width=1000,height=800');
        if (!popup) {
            alert(isArabic ? 'يرجى السماح بالنوافذ المنبثقة' : 'Please allow popups');
            return;
        }

        const html = `
        <html lang="${lang}" dir="${dir}">
        <head>
        <meta charset="UTF-8">
        <title>Closing Report</title>

        <style>
        body{font-family:tahoma;background:#f4f6f9;padding:20px}
        .card{background:#fff;padding:20px;border-radius:16px;box-shadow:0 10px 25px rgba(0,0,0,0.1)}
        .header{display:flex;justify-content:space-between;align-items:center;margin-bottom:20px}
        .logo{width:60px;height:60px;border-radius:12px;background:#eee;display:flex;align-items:center;justify-content:center;font-weight:bold}
        .grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}
        .stat{background:#f8fafc;padding:12px;border-radius:10px;text-align:center}
        .title{font-size:13px;color:#666}
        .value{font-size:20px;font-weight:bold}
        .footer{margin-top:30px;display:flex;justify-content:space-between}
        </style>

        </head>
        <body>
        <div class="card">
            <div class="header">
                <div>
                    <h2>${storeName}</h2>
                    <div>${branchLabel}</div>
                </div>
                <div class="logo">
                    ${storeLogo ? `<img src="${storeLogo}" style="width:100%;height:100%">` : 'POS'}
                </div>
            </div>

            <div style="margin-bottom:15px">
                📅 ${fromVal} → ${toVal}
            </div>

            <div class="grid">
                ${stat('المبيعات', totalSales)}
                ${stat('المرتجعات', totalReturns)}
                ${stat('الصافي', netSales)}
                ${stat('الربح', totalProfit)}
                ${stat('نقدي', cashAmount)}
                ${stat('بطاقة', cardAmount)}
                ${stat('الضريبة', vatAmount)}
                ${stat('الفواتير', invoicesCnt)}
            </div>

            <div class="footer">
                <div>توقيع الفرع: __________</div>
                <div>${new Date().toLocaleString()}</div>
            </div>
        </div>

        <script>
            setTimeout(()=>window.print(),500);
        <\/script>
        </body>
        </html>`;

        popup.document.write(html);
        popup.document.close();
    } catch (error) {
        console.error(error);
        alert('خطأ في الطباعة');
    }
};

window.initReportsSection = async function initReportsSection() {
    if (reportsUiInitialized) {
        return;
    }

    const runReportBtn = document.getElementById('run-report-btn');
    const exportReportBtn = document.getElementById('export-report-btn');
    const runClosingBtn = document.getElementById('run-closing-report-btn');
    const printClosingBtn = document.getElementById('print-closing-report-btn');

    if (!runReportBtn || !exportReportBtn || !runClosingBtn || !printClosingBtn) {
        return;
    }

    reportsUiInitialized = true;

    const today = new Date().toISOString().slice(0, 10);
    const firstDay = new Date();
    firstDay.setDate(1);

    const fromInput = document.getElementById('report-from');
    const toInput = document.getElementById('report-to');
    const closingFrom = document.getElementById('closing-from');
    const closingTo = document.getElementById('closing-to');

    if (fromInput && !fromInput.value) fromInput.value = firstDay.toISOString().slice(0, 10);
    if (toInput && !toInput.value) toInput.value = today;
    if (closingFrom && !closingFrom.value) closingFrom.value = firstDay.toISOString().slice(0, 10);
    if (closingTo && !closingTo.value) closingTo.value = today;

    await window.populateBranchesInReports();
    window.populateCashiersInReports();

    runReportBtn.addEventListener('click', window.renderReports);
    exportReportBtn.addEventListener('click', window.exportReportToCSV);
    runClosingBtn.addEventListener('click', window.renderClosingReport);
    printClosingBtn.addEventListener('click', window.printClosingReport);
};

window.syncReportsWithCurrentBranch = async function syncReportsWithCurrentBranch(options) {
    const opts = options || {};
    await window.populateBranchesInReports({
        currentBranchId: opts.currentBranchId || (typeof window.SEC_getCurrentBranch === 'function' ? window.SEC_getCurrentBranch() : null),
        syncToCurrentBranch: true,
        forceRefresh: true
    });

    window.refreshCashierFiltersFromSales();

    const reportsSection = document.getElementById('reports-section');
    if (!reportsSection || !reportsSection.classList.contains('active')) {
        return;
    }

    const reportFrom = document.getElementById('report-from')?.value;
    const reportTo = document.getElementById('report-to')?.value;
    const closingFrom = document.getElementById('closing-from')?.value;
    const closingTo = document.getElementById('closing-to')?.value;

    if (reportFrom || reportTo) {
        await window.renderReports();
    }

    if (closingFrom && closingTo) {
        await window.renderClosingReport();
    }
};

if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', window.initReportsSection);
} else {
    window.initReportsSection();
}
})();
