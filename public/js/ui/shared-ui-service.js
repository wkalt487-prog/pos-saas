(function () {
let notificationStylesInjected = false;

function ensureNotificationStyles() {
    if (notificationStylesInjected) {
        return;
    }

    const style = document.createElement('style');
    style.textContent = `
        @keyframes sharedToastSlideIn {
            from { transform: translateX(100%); opacity: 0; }
            to { transform: translateX(0); opacity: 1; }
        }
        @keyframes sharedToastSlideOut {
            from { transform: translateX(0); opacity: 1; }
            to { transform: translateX(100%); opacity: 0; }
        }
    `;
    document.head.appendChild(style);
    notificationStylesInjected = true;
}

window.showNotification = function showNotification(message, type) {
    const notificationType = type || 'info';
    ensureNotificationStyles();

    const notification = document.createElement('div');
    notification.style.cssText = [
        'position: fixed',
        'top: 20px',
        'right: 20px',
        'background: ' + (notificationType === 'error' ? '#f44336' : notificationType === 'success' ? '#4caf50' : '#2196f3'),
        'color: white',
        'padding: 12px 20px',
        'border-radius: 8px',
        'box-shadow: 0 4px 12px rgba(0,0,0,0.15)',
        'z-index: 10000',
        'animation: sharedToastSlideIn 0.3s ease',
        'max-width: 300px'
    ].join(';');

    notification.textContent = String(message || '');
    document.body.appendChild(notification);

    setTimeout(function () {
        notification.style.animation = 'sharedToastSlideOut 0.3s ease';
        setTimeout(function () {
            if (notification.parentNode) {
                notification.parentNode.removeChild(notification);
            }
        }, 300);
    }, 5000);
};

window.printProductBarcode = function printProductBarcode(barcode) {
    if (!barcode) {
        alert(window.currentLang === 'ar' ? 'لا يوجد باركود لهذا المنتج.' : 'No barcode for this product.');
        return;
    }

    const popup = window.open('', '_blank', 'width=300,height=200');
    if (!popup) {
        alert(window.currentLang === 'ar' ? 'تعذر فتح نافذة الطباعة.' : 'Could not open print window.');
        return;
    }

    popup.document.write(
        '<html dir="ltr">' +
        '<head><title>Barcode</title>' +
        '<script src="https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js"><\\/script>' +
        '</head>' +
        '<body style="text-align:center; margin-top:20px;">' +
        '<svg id="barcode"></svg>' +
        '<script>' +
        'window.addEventListener("load", function(){' +
        'JsBarcode("#barcode", "' + String(barcode) + '", {format:"CODE128", displayValue:true, fontSize:14, width:2, height:60});' +
        'setTimeout(function(){window.print();}, 500);' +
        '});' +
        '<\\/script>' +
        '</body></html>'
    );
    popup.document.close();
};

function handleScanSuccess(decodedText) {
    if (!decodedText) return;

    const code = decodedText.trim();
    if (window.currentScanTarget === 'pos') {
        const product = typeof window.findProductByBarcode === 'function'
            ? window.findProductByBarcode(code)
            : null;

        if (product) {
            if (typeof window.addProductToCart === 'function') {
                window.addProductToCart(product);
            }
            alert((window.currentLang === 'ar' ? 'تم إضافة المنتج: ' : 'Product added: ') + product.name);
        } else {
            alert((window.currentLang === 'ar'
                ? 'لم يتم العثور على منتج بهذا الباركود: '
                : 'No product found with barcode: ') + code);
        }
    } else if (window.currentScanTarget === 'product') {
        const barcodeInput = document.getElementById('product-barcode');
        if (barcodeInput) {
            barcodeInput.value = code;
        }
    }

    if (typeof window.closeScanner === 'function') {
        window.closeScanner();
    }
}

window.openScanner = function openScanner(target) {
    if (typeof Html5Qrcode === 'undefined') {
        alert(window.currentLang === 'ar'
            ? 'مكتبة المسح بالكاميرا لم تُحمّل، تأكد من الاتصال بالإنترنت.'
            : 'Camera scanner library not loaded, check internet connection.');
        return;
    }

    window.currentScanTarget = target;
    const modal = document.getElementById('scan-modal');
    const regionId = 'qr-reader';
    const region = document.getElementById(regionId);

    if (!modal || !region) {
        return;
    }

    modal.style.display = 'flex';
    modal.classList.add('active');
    region.innerHTML = '';
    window.html5QrCode = new Html5Qrcode(regionId);

    const config = { fps: 10, qrbox: 250 };
    if (typeof Html5QrcodeSupportedFormats !== 'undefined') {
        config.formatsToSupport = [
            Html5QrcodeSupportedFormats.QR_CODE,
            Html5QrcodeSupportedFormats.CODE_128,
            Html5QrcodeSupportedFormats.EAN_13,
            Html5QrcodeSupportedFormats.UPC_A
        ];
    }

    window.html5QrCode.start(
        { facingMode: 'environment' },
        config,
        function (decodedText) {
            handleScanSuccess(decodedText);
        },
        function () {
            // ignore scan noise
        }
    ).catch(function (error) {
        alert((window.currentLang === 'ar' ? 'تعذر فتح الكاميرا: ' : 'Cannot open camera: ') + error);
        if (typeof window.closeScanner === 'function') {
            window.closeScanner();
        }
    });
};

window.closeScanner = function closeScanner() {
    const modal = document.getElementById('scan-modal');
    if (modal) {
        modal.style.display = 'none';
        modal.classList.remove('active');
    }

    if (window.html5QrCode) {
        window.html5QrCode.stop().then(function () {
            window.html5QrCode.clear();
            window.html5QrCode = null;
        }).catch(function () {
            window.html5QrCode = null;
        });
    }
};

window.updateSyncStatusText = function updateSyncStatusText() {
    const textEl = document.getElementById('sync-status-text');
    if (!textEl) return;

    const pendingCount = Array.isArray(window.syncQueue) ? window.syncQueue.length : 0;
    if (pendingCount > 0) {
        textEl.textContent = window.currentLang === 'ar'
            ? '🔄 ' + pendingCount + ' عملية في انتظار المزامنة'
            : '🔄 ' + pendingCount + ' pending sync';
        textEl.style.color = '#ff9800';
        return;
    }

    textEl.textContent = window.currentLang === 'ar'
        ? '✅ تمت مزامنة جميع البيانات'
        : '✅ All data synced';
    textEl.style.color = '#4caf50';
};

if (!window.__SHARED_UI_STATUS_TIMER__) {
    window.__SHARED_UI_STATUS_TIMER__ = true;
    setInterval(function () {
        if (typeof window.updateSyncStatusText === 'function') {
            window.updateSyncStatusText();
        }
    }, 3000);
}
})();
