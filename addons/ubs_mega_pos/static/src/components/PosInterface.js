// ubs_mega_pos/static/src/components/PosInterface.js
// Sin @odoo-module — script global.
(function () {
    'use strict';
    const { Component, useState, onMounted, onWillUnmount } = owl;
    const store = () => window.MegaPos.posStore;

    // ─── Notification ────────────────────────────────────────────────────────
    class Notification extends Component {
        static template = 'ubs_mega_pos.Notification';
        static props = {};
        setup() { this.store = useState(store()); }
    }

    class PasswordModal extends Component {
        static template = 'ubs_mega_pos.PasswordModal';
        static props = { expected: { type: [String, Number] }, title: { type: String }, onClose: { type: Function }, onSuccess: { type: Function } };
        setup() {
            this.state = useState({ input: '', error: null });
            this.onKeydown = this.onKeydown.bind(this);
            this.passwordInput = owl.useRef('passwordInput');
            onMounted(() => {
                if (document.activeElement) document.activeElement.blur();
                setTimeout(() => { if (this.passwordInput.el) this.passwordInput.el.focus(); }, 50);
                window.addEventListener('keydown', this.onKeydown);
            });
            onWillUnmount(() => {
                window.removeEventListener('keydown', this.onKeydown);
            });
        }
        get dots() { return '•'.repeat(this.state.input.length); }
        onKeydown(e) {
            if (e.key === 'Escape') {
                e.preventDefault(); e.stopPropagation();
                if (this.props.onClose) this.props.onClose();
            } else if (e.key === 'Enter') {
                e.preventDefault(); e.stopPropagation();
                this.confirm();
            } else if (e.key === 'Backspace') {
                e.preventDefault(); e.stopPropagation();
                this.onKey('⌫');
            } else if (/^[0-9]$/.test(e.key)) {
                this.onKey(e.key);
            }
        }
        onKey(k) {
            if (k === '⌫') { this.state.input = this.state.input.slice(0, -1); }
            else if (this.state.input.length < 12) { this.state.input += k; }
            this.state.error = null;
        }
        confirm() {
            if (this.state.input === String(this.props.expected)) {
                this.props.onSuccess();
                if (this.props.onClose) {
                    setTimeout(() => { this.props.onClose(); }, 10);
                }
            }
            else { this.state.error = 'Contraseña incorrecta'; this.state.input = ''; }
        }
    }

    // ─── ConfirmModal ────────────────────────────────────────────────────────
    class ConfirmModal extends Component {
        static template = 'ubs_mega_pos.ConfirmModal';
        static props = { title: { type: String }, message: { type: String }, onConfirm: { type: Function }, onCancel: { type: Function }, confirmText: { type: String, optional: true }, cancelText: { type: String, optional: true }, danger: { type: Boolean, optional: true } };
    }

    // ─── RecentOrdersModal ───────────────────────────────────────────────────
    class RecentOrdersModal extends Component {
        static template = 'ubs_mega_pos.RecentOrdersModal';
        static props = { onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({ orders: [], loading: true });
            onMounted(async () => {
                this.state.orders = await this.store.getRecentOrders();
                this.state.loading = false;
            });
        }
        formatTotal(amount) { return window.MegaPos.formatCurrency(amount, this.store.baseSym); }
    }

    // ─── NumpadFloat ─────────────────────────────────────────────────────────
    class NumpadFloat extends Component {
        static template = "ubs_mega_pos.NumpadFloat";
        static props = { value: { type: String, optional: true }, onValue: { type: Function }, allowNegative: { type: Boolean, optional: true }, decimals: { type: Number, optional: true } };
        setup() { this.val = this.props.value || '0'; }
        press(key) {
            let v = this.val;
            if (key === 'C') { v = '0'; }
            else if (key === '⌫') { v = v.length > 1 ? v.slice(0, -1) : '0'; }
            else if (key === '.' && v.includes('.')) { return; }
            else { v = (v === '0' && key !== '.') ? key : v + key; }
            this.val = v;
            this.props.onValue(v);
        }
        get keys() { return ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '⌫']; }
    }

    // ─── PosInterface (Root) ─────────────────────────────────────────────────
    class PosInterface extends Component {
        static template = 'ubs_mega_pos.PosInterface';
        static props = {};

        setup() {
            this.store = useState(store());
            onMounted(() => { this._startClock(); document.addEventListener('keydown', this._onKey); });
            onWillUnmount(() => { clearInterval(this._clock); document.removeEventListener('keydown', this._onKey); });
        }
        _startClock() {
            const upd = () => { const el = document.getElementById('mp-clock'); if (el) el.textContent = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit' }); };
            upd(); this._clock = setInterval(upd, 60000);
        }
        _onKey = (e) => {
            if (e.key === 'Escape') {
                this.store.ui.paymentPanelOpen = false;
                this.store.ui.lineEditModal = null;
                this.store.ui.productConfigModal = null;
                this.store.ui.qrModalOpen = false;
            }
        };
        get showCashOpening() { return this.store.session.state === 'opening_control'; }
        get sessionName() { return this.store.session?.name || this.store.config?.name || 'UBS MEGA POS'; }
        get operatorName() { return window.odoo?.__session_info__?.name || 'Cajero'; }

        openQrModal() { this.store.ui.qrModalOpen = true; }
        openCloseSession() { this.store.ui.closeSessionOpen = true; }
        openStockConsult() { this.store.ui.stockModalOpen = true; }
        openRefundModal() {
            const pwd = this.store.config.ubs_refund_password;
            if (document.activeElement) document.activeElement.blur();
            if (pwd) {
                this.store.askPassword(pwd, () => {
                    this.store.ui.refundModalOpen = true;
                });
            } else {
                this.store.ui.refundModalOpen = true;
            }
        }
        openRecentOrders() { this.store.ui.recentOrdersModalOpen = true; }
        addNewOrder() { this.store.addOrder(); }
        toggleDarkMode() { this.store.toggleDarkMode(); }

        executeAction(action) {
            console.log(`[UBS MEGA POS] Trigger Action: ${action}`);
            this.store.ui.actionMenuOpen = false;
            if (action === 'stock') this.openStockConsult();
            else if (action === 'refund') this.openRefundModal();
            else if (action === 'close') this.openCloseSession();
            else if (action === 'recent_orders') this.openRecentOrders();
            else console.warn(`[UBS MEGA POS] Action not handled: ${action}`);
        }
    }

    // Registramos los componentes locales
    window.MegaPos.Notification = Notification;
    window.MegaPos.PasswordModal = PasswordModal;
    window.MegaPos.ConfirmModal = ConfirmModal;
    window.MegaPos.RecentOrdersModal = RecentOrdersModal;
    window.MegaPos.NumpadFloat = NumpadFloat;
    window.MegaPos.PosInterface = PosInterface;

    PosInterface.components = {
        Notification, PasswordModal, ConfirmModal, NumpadFloat,
        ProductGrid: window.MegaPos.ProductGrid,
        Cart: window.MegaPos.Cart,
        PaymentPanel: window.MegaPos.PaymentPanel,
        CustomerScreen: window.MegaPos.CustomerScreen,
        CashOpeningPopup: window.MegaPos.CashOpeningPopup,
        CloseSessionPopup: window.MegaPos.CloseSessionPopup,
        QrInstallModal: window.MegaPos.QrInstallModal,
        StockConsultationModal: window.MegaPos.StockConsultationModal,
        RefundOrderModal: window.MegaPos.RefundOrderModal,
        LineEditModal: window.MegaPos.LineEditModal,
        ProductConfigModal: window.MegaPos.ProductConfigModal,
        DiscountCodeModal: window.MegaPos.DiscountCodeModal,
        CustomerCouponsModal: window.MegaPos.CustomerCouponsModal,
        PortalOrderModal: window.MegaPos.PortalOrderModal,
        RecentOrdersModal: window.MegaPos.RecentOrdersModal
    };
})();
