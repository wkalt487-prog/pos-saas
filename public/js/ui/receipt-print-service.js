(function () {
function escapeHtmlSafe(text) {
    if (typeof window.escapeHtml === 'function') {
        return window.escapeHtml(text);
    }

    return String(text || '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getSettings() {
    return window.settings || {};
}

function getUsersList() {
    return Array.isArray(window.users) ? window.users : [];
}

function getCustomersList() {
    return Array.isArray(window.customers) ? window.customers : [];
}

function getCashierName(invoice) {
    if (!invoice) return '';

    if (invoice.user) {
        const usersList = getUsersList();
        for (let index = 0; index < usersList.length; index++) {
            const user = usersList[index];
            if (user && user.username === invoice.user) {
                return user.name || user.username || invoice.user;
            }
        }
        return invoice.user;
    }

    if (window.currentUser) {
        return window.currentUser.name || window.currentUser.username || '';
    }

    return '';
}

function getCustomerName(invoice, isArabic) {
    if (!invoice) {
        return isArabic ? 'عميل نقدي' : 'Cash Customer';
    }

    if (invoice.customerName) {
        return invoice.customerName;
    }

    if (!invoice.customerId || invoice.customerId === 'cash') {
        return isArabic ? 'عميل نقدي' : 'Cash Customer';
    }

    const customersList = getCustomersList();
    for (let index = 0; index < customersList.length; index++) {
        const customer = customersList[index];
        if (customer && customer.id === invoice.customerId) {
            return customer.name || customer.id;
        }
    }

    return isArabic ? 'عميل' : 'Customer';
}

function getPaymentMethodLabel(method, isArabic) {
    if (method === 'cash') return isArabic ? 'نقدًا' : 'Cash';
    if (method === 'card') return isArabic ? 'بطاقة' : 'Card';
    if (method === 'mixed') return isArabic ? 'مختلط' : 'Mixed';
    return method || '-';
}

window.tlvEncode = function tlvEncode(tag, value) {
    const encoder = new TextEncoder();
    const valueBytes = encoder.encode(String(value || ''));
    const result = new Uint8Array(2 + valueBytes.length);
    result[0] = tag;
    result[1] = valueBytes.length;
    result.set(valueBytes, 2);
    return result;
};

window.formatInvoiceTimestamp = function formatInvoiceTimestamp(dateIso) {
    try {
        const source = dateIso || new Date().toISOString();
        if (source.length >= 19) {
            return source.substring(0, 19) + 'Z';
        }
        return source;
    } catch (error) {
        const now = new Date().toISOString();
        return now.substring(0, 19) + 'Z';
    }
};

window.generateZatcaBase64 = function generateZatcaBase64(sellerName, vatNumber, timestamp, totalWithVat, vatTotal) {
    const safeSellerName = sellerName || '';
    const safeVatNumber = vatNumber || '';
    const safeTimestamp = timestamp || window.formatInvoiceTimestamp(new Date().toISOString());
    const safeTotalWithVat = Number(totalWithVat || 0);
    const safeVatTotal = Number(vatTotal || 0);

    const fields = [
        window.tlvEncode(1, String(safeSellerName)),
        window.tlvEncode(2, String(safeVatNumber)),
        window.tlvEncode(3, String(safeTimestamp)),
        window.tlvEncode(4, safeTotalWithVat.toFixed(2)),
        window.tlvEncode(5, safeVatTotal.toFixed(2))
    ];

    let totalLength = 0;
    for (let index = 0; index < fields.length; index++) {
        totalLength += fields[index].length;
    }

    const tlvBytes = new Uint8Array(totalLength);
    let offset = 0;
    for (let index = 0; index < fields.length; index++) {
        tlvBytes.set(fields[index], offset);
        offset += fields[index].length;
    }

    let binary = '';
    for (let index = 0; index < tlvBytes.length; index++) {
        binary += String.fromCharCode(tlvBytes[index]);
    }

    return btoa(binary);
};

window.ensureFatooraReady = function ensureFatooraReady() {
    const settings = getSettings();
    const isArabic = window.currentLang === 'ar';

    if (!settings.storeLegalName) {
        alert(
            isArabic
                ? 'الاسم القانوني للمنشأة مطلوب حسب متطلبات الفوترة الإلكترونية.'
                : 'Legal store name is required for e-invoicing.'
        );
        return false;
    }

    if (!settings.vatNumber || !/^\d{15}$/.test(settings.vatNumber)) {
        alert(
            isArabic
                ? 'الرقم الضريبي غير صحيح. يجب أن يكون 15 رقمًا.'
                : 'Invalid VAT number. It must be exactly 15 digits.'
        );
        return false;
    }

    return true;
};

window.prepareReceiptAndPrint = function prepareReceiptAndPrint(invoice) {
    if (!window.ensureFatooraReady()) {
        return;
    }

    const container = document.getElementById('receipt-content');
    if (!container || !invoice) return;

    const settings = getSettings();
    const totals = invoice.totals || {};
    const isArabic = window.currentLang === 'ar';
    const locale = isArabic ? 'ar-SA' : 'en-US';
    const currency = isArabic ? 'ر.س' : 'SAR';
    let vatRate = parseFloat(invoice.vatRate || settings.vatRate || 15);
    const sellerName = settings.storeLegalName || settings.storeName || '';
    const storeName = settings.storeName || sellerName || '';
    const vatNumber = settings.vatNumber || '';
    const address = settings.address || '';
    const phone = settings.phone || '';
    const timestamp = window.formatInvoiceTimestamp(invoice.date || new Date().toISOString());
    const totalWithVat = typeof totals.grandTotal === 'number' ? totals.grandTotal : 0;
    const vatTotal = typeof totals.vatAmount === 'number' ? totals.vatAmount : 0;
    const subTotal = typeof totals.subTotal === 'number' ? totals.subTotal : 0;
    const discount = typeof totals.discount === 'number' ? totals.discount : 0;
    const items = Array.isArray(invoice.items) ? invoice.items : [];

    if (isNaN(vatRate)) vatRate = 0;

    container.className = 'receipt ' + (isArabic ? 'receipt-rtl' : 'receipt-ltr');

    function buildInfoRow(label, value) {
        if (value === null || value === undefined || value === '') return '';
        return '<div class="receipt-row"><span>' + escapeHtmlSafe(label) + '</span><strong>' + escapeHtmlSafe(value) + '</strong></div>';
    }

    function buildMoneyRow(label, value, extraClass) {
        const rowClass = extraClass ? 'receipt-row receipt-total-row ' + extraClass : 'receipt-row receipt-total-row';
        return '<div class="' + rowClass + '"><span>' + escapeHtmlSafe(label) + '</span><strong>' + Number(value || 0).toFixed(2) + ' ' + currency + '</strong></div>';
    }

    let displayDateTime;
    try {
        const dateObj = invoice.date ? new Date(invoice.date) : new Date();
        const datePart = dateObj.toLocaleDateString(locale, { year: 'numeric', month: '2-digit', day: '2-digit' });
        const timePart = dateObj.toLocaleTimeString(locale, { hour12: false });
        displayDateTime = datePart + ' ' + timePart;
    } catch (error) {
        displayDateTime = timestamp.replace('T', ' ').slice(0, 16);
    }

    const cashierName = getCashierName(invoice);
    const customerName = getCustomerName(invoice, isArabic);
    const branchName = invoice.branchName || (typeof window.getBranchName === 'function' ? window.getBranchName(invoice.branchId) : '') || '';
    const paymentMethodLabel = getPaymentMethodLabel(invoice.paymentMethod, isArabic);
    const typeLabel = invoice.type === 'return'
        ? (isArabic ? 'فاتورة مرتجع' : 'Return Invoice')
        : (isArabic ? 'فاتورة ضريبية مبسطة' : 'Simplified Tax Invoice');

    const texts = {
        invoiceNo: isArabic ? 'رقم الفاتورة' : 'Invoice No',
        date: isArabic ? 'التاريخ' : 'Date',
        branch: isArabic ? 'الفرع' : 'Branch',
        seller: isArabic ? 'البائع' : 'Seller',
        customer: isArabic ? 'العميل' : 'Customer',
        phone: isArabic ? 'الهاتف' : 'Phone',
        vatNumber: isArabic ? 'الرقم الضريبي' : 'VAT Number',
        items: isArabic ? 'الأصناف' : 'Items',
        itemCount: isArabic ? 'عدد القطع' : 'Items Count',
        qty: isArabic ? 'الكمية' : 'Qty',
        price: isArabic ? 'السعر' : 'Price',
        subtotal: isArabic ? 'الإجمالي الفرعي' : 'Subtotal',
        discount: isArabic ? 'الخصم' : 'Discount',
        vatRate: isArabic ? 'نسبة الضريبة' : 'VAT Rate',
        vatAmount: isArabic ? 'ضريبة القيمة المضافة' : 'VAT Amount',
        total: isArabic ? 'الإجمالي النهائي' : 'Grand Total',
        payment: isArabic ? 'طريقة الدفع' : 'Payment Method',
        amountPaid: isArabic ? 'المبلغ المدفوع' : 'Amount Paid',
        change: isArabic ? 'الباقي' : 'Change'
    };

    let itemsHtml = '';
    let itemCount = 0;
    for (let index = 0; index < items.length; index++) {
        const item = items[index] || {};
        const qty = Number(item.quantity || 0);
        const price = Number(item.price || 0);
        const lineTotal = qty * price;
        itemCount += qty;

        itemsHtml +=
            '<div class="receipt-item">' +
                '<div class="receipt-item-head">' +
                    '<span class="receipt-item-name">' + escapeHtmlSafe(item.name || (isArabic ? 'منتج' : 'Item')) + '</span>' +
                    '<strong class="receipt-item-total">' + lineTotal.toFixed(2) + ' ' + currency + '</strong>' +
                '</div>' +
                '<div class="receipt-item-meta">' +
                    '<span>' + escapeHtmlSafe(texts.qty) + ': ' + qty + '</span>' +
                    '<span>' + escapeHtmlSafe(texts.price) + ': ' + price.toFixed(2) + ' ' + currency + '</span>' +
                '</div>' +
            '</div>';
    }

    if (!itemsHtml) {
        itemsHtml = '<div class="receipt-empty">' + (isArabic ? 'لا توجد عناصر في الفاتورة' : 'No invoice items') + '</div>';
    }

    const legalNameHtml = sellerName && sellerName !== storeName
        ? '<div class="receipt-legal-name">' + escapeHtmlSafe(sellerName) + '</div>'
        : '';

    let paymentExtraHtml = '';
    if (invoice.cashPaid) {
        paymentExtraHtml += buildMoneyRow(texts.amountPaid, invoice.cashPaid, '');
    }
    if (invoice.change) {
        paymentExtraHtml += buildMoneyRow(texts.change, invoice.change, '');
    }

    container.innerHTML =
        '<div class="receipt-header">' +
            '<div class="receipt-store-name">' + escapeHtmlSafe(storeName) + '</div>' +
            legalNameHtml +
            (address ? '<div class="receipt-header-line">' + escapeHtmlSafe(address) + '</div>' : '') +
            (phone ? '<div class="receipt-header-line">' + escapeHtmlSafe(texts.phone) + ': ' + escapeHtmlSafe(phone) + '</div>' : '') +
            (vatNumber ? '<div class="receipt-header-line">' + escapeHtmlSafe(texts.vatNumber) + ': ' + escapeHtmlSafe(vatNumber) + '</div>' : '') +
        '</div>' +
        '<div class="receipt-badge">' + escapeHtmlSafe(typeLabel) + '</div>' +
        '<div class="receipt-meta">' +
            buildInfoRow(texts.invoiceNo, invoice.invoiceNumber || invoice.id || '-') +
            buildInfoRow(texts.date, displayDateTime) +
            buildInfoRow(texts.branch, branchName || '-') +
            buildInfoRow(texts.seller, cashierName || '-') +
            buildInfoRow(texts.customer, customerName || '-') +
            buildInfoRow(texts.itemCount, itemCount) +
        '</div>' +
        '<div class="receipt-divider"></div>' +
        '<div class="receipt-section-title">' + escapeHtmlSafe(texts.items) + '</div>' +
        '<div class="receipt-items">' + itemsHtml + '</div>' +
        '<div class="receipt-divider"></div>' +
        '<div class="receipt-totals">' +
            buildMoneyRow(texts.subtotal, subTotal, '') +
            buildMoneyRow(texts.discount, discount, '') +
            buildInfoRow(texts.vatRate, vatRate + '%') +
            buildMoneyRow(texts.vatAmount, vatTotal, '') +
            buildMoneyRow(texts.total, totalWithVat, 'grand') +
        '</div>' +
        '<div class="receipt-divider"></div>' +
        '<div class="receipt-payment">' +
            buildInfoRow(texts.payment, paymentMethodLabel) +
            paymentExtraHtml +
        '</div>' +
        '<div class="receipt-divider"></div>' +
        '<div class="receipt-qr">' +
            '<canvas id="zatca-qr" width="140" height="140"></canvas>' +
        '</div>' +
        '<div class="receipt-footer">' + escapeHtmlSafe(settings.receiptFooter || '') + '</div>' +
        '<div class="receipt-cut-space"></div>';

    try {
        const base64 = window.generateZatcaBase64(
            sellerName,
            vatNumber,
            timestamp,
            totalWithVat,
            vatTotal
        );
        const qrCanvas = document.getElementById('zatca-qr');
        if (qrCanvas) {
            new QRious({
                element: qrCanvas,
                size: 140,
                value: base64
            });
        }
    } catch (error) {
        console.error('Error generating ZATCA QR:', error);
    }

    const printLater = window.requestAnimationFrame || function (callback) {
        return setTimeout(callback, 16);
    };

    printLater(function () {
        setTimeout(function () {
            window.print();
        }, 160);
    });
};

window.prepareReceiptAndPrintLegacy = function prepareReceiptAndPrintLegacy(invoice) {
    return window.prepareReceiptAndPrint(invoice);
};
})();
