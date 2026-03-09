// ubs_mega_pos_v2/static/src/components/UbsPosV2QrInstallModal.js
(function () {
    'use strict';
    const { Component, useState, useEffect, useRef } = owl;
    const store = () => window.MegaPos.posStore;

    class UbsPosV2QrInstallModal extends Component {
        static template = "ubs_mega_pos_v2.UbsPosV2QrInstallModal";
        static props = ["onClose"];

        setup() {
            this.store = useState(store());
            this.qrRef = useRef('qrContainer');
            this.state = useState({ copied: false });

            useEffect(() => {
                this._generateQR();
            }, () => []);
        }

        get posUrl() {
            const origin = window.location.origin;
            return `${origin}/mega_pwa/app`;
        }

        _generateQR() {
            const el = this.qrRef.el;
            if (!el || !window.QRCode) return;
            el.innerHTML = '';
            new window.QRCode(el, {
                text: this.posUrl,
                width: 240,
                height: 240,
                colorDark: '#4f46e5',
                colorLight: '#ffffff',
                correctLevel: window.QRCode.CorrectLevel.M,
            });
        }

        async copyUrl() {
            try {
                await navigator.clipboard.writeText(this.posUrl);
                this.state.copied = true;
                setTimeout(() => { this.state.copied = false; }, 2500);
            } catch {
                this.store.showUbsPosV2Notification('No se pudo copiar la URL', 'error');
            }
        }
    }

    window.MegaPos.UbsPosV2QrInstallModal = UbsPosV2QrInstallModal;
})();
