// ubs_mega_pos/static/src/components/CustomerScreen.js
// Sin @odoo-module — script global.
(function () {
    'use strict';
    const { Component, useState } = owl;
    const store = () => window.MegaPos.posStore;
    const mp = () => window.MegaPos;

    class CustomerScreen extends Component {
        static template = 'ubs_mega_pos.CustomerScreen';
        static props = { onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({
                query: '',
                showCreateForm: false,
                newPartner: { name: '', phone: '', email: '', universal_id_type: 'V', universal_id_number: '' },
                loading: false,
                error: '',
                selectedPartnerForDebt: null // Nuevo estado para el modal de desglose
            });
            this.formatBase = (val) => window.MegaPos.formatCurrency(val, this.store.baseSym);
        }
        get results() {
            const q = this.state.query.toLowerCase();
            if (!q) return this.store.partners.slice(0, 15);
            return this.store.partners.filter(p => (p.name || '').toLowerCase().includes(q) || (p.email || '').toLowerCase().includes(q) || (p.universal_id_number || '').toLowerCase().includes(q)).slice(0, 25);
        }
        select(partner) { this.store.setPartner(partner); this.props.onClose(); }
        clearPartner() { this.store.setPartner(null); this.props.onClose(); }

        // Abrir modal de detalles
        showDebtDetails(partner) {
            this.state.selectedPartnerForDebt = partner;
        }

        async createPartner() {
            this.state.error = '';
            if (!this.state.newPartner.name.trim()) { this.state.error = 'El nombre es obligatorio.'; return; }
            this.state.loading = true;
            try { await this.store.createPartner({ ...this.state.newPartner }); this.state.showCreateForm = false; }
            catch (e) { this.state.error = e.message; }
            finally { this.state.loading = false; }
        }
    }

    // Nuevo componente para el desglose de deuda
    class CustomerDebtModal extends Component {
        static template = "ubs_mega_pos.CustomerDebtModal";
        static props = { partner: { type: Object }, onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({
                loading: true,
                breakdown: [],
                error: null
            });
            owl.onWillStart(() => {
                if (this.props.partner && this.props.partner.id) {
                    return this._loadBreakdown();
                }
            });
        }

        async _loadBreakdown() {
            try {
                const res = await mp().rpc('res.partner', 'ubs_get_debt_breakdown', [], { partner_id: this.props.partner.id });
                this.state.breakdown = res || [];
                this.state.loading = false;
            } catch (e) {
                console.error('Debt load error:', e);
                this.state.error = "Error al conectar con Odoo. Por favor, asegúrate de haber actualizado el módulo.";
                this.state.loading = false;
            }
        }
        formatBase(val) {
            return mp().formatCurrency(val, this.store.baseSym);
        }
    }

    CustomerScreen.components = {
        CustomerDebtModal
    };

    class LineEditModal extends Component {
        static template = 'ubs_mega_pos.LineEditModal';
        static props = { line: { type: Object }, onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({ tab: 'qty', qty: String(this.props.line.qty), price: String(this.props.line.unitPrice), discount: String(this.props.line.discount || 0) });
        }
        get currentVal() { return this.state.tab === 'qty' ? this.state.qty : this.state.tab === 'price' ? this.state.price : this.state.discount; }
        onNumpad(v) {
            if (this.state.tab === 'qty') { this.state.qty = v; this.store.updateLineQty(this.props.line.id, parseFloat(v) || 0); }
            else if (this.state.tab === 'price') { this.state.price = v; this.store.updateLinePrice(this.props.line.id, v); }
            else { this.state.discount = v; this.store.updateLineDiscount(this.props.line.id, v); }
        }
        setTab(t) {
            if (t === 'qty') { this.state.tab = t; return; }

            const cfg = this.store.config;
            const expected = t === 'price' ? cfg.ubs_price_password : cfg.ubs_discount_password;

            if (expected) {
                this.store.askPassword(expected, () => {
                    this.state.tab = t;
                });
            } else {
                this.state.tab = t;
            }
        }
    }

    class StockConsultationModal extends Component {
        static template = 'ubs_mega_pos.StockConsultationModal';
        static props = { onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({
                query: this.store.ui.searchQuery || '',
                products: [],
                selectedProduct: null,
                loading: false,
                hideZeroStock: false
            });

            owl.onMounted(() => {
                if (this.state.query) {
                    this.search();
                }
            });
        }
        search() {
            const q = this.state.query.trim().toLowerCase();
            this.state.selectedProduct = null;
            if (!q) { this.state.products = []; return; }

            const matches = this.store.products.filter(p =>
                (p.name || '').toLowerCase().includes(q) ||
                (p.barcode || '').toLowerCase().includes(q) ||
                (p.default_code || '').toLowerCase().includes(q)
            );

            this.state.products = matches.slice(0, 50); // Muestra hasta 50 resultados
        }
        async selectProduct(product) {
            this.state.loading = true;
            this.state.selectedProduct = null;
            try {
                const r = await mp().rpc('pos.session', 'ubs_get_stock_availability', [this.store._sessionId], { product_id: product.id });
                this.state.selectedProduct = r;
            } finally {
                this.state.loading = false;
            }
        }
        get filteredLocations() {
            if (!this.state.selectedProduct || !this.state.selectedProduct.locations) return [];
            let locs = this.state.selectedProduct.locations;
            if (this.state.hideZeroStock) {
                locs = locs.filter(l => l.qty > 0);
            }
            return locs;
        }
        formatCurrency(value) {
            return this.store.formatCurrency(value);
        }
    }

    class DiscountCodeModal extends Component {
        static template = 'ubs_mega_pos.DiscountCodeModal';
        static props = { onClose: { type: Function } };
        setup() { this.store = useState(store()); this.state = useState({ code: '', loading: false, error: '' }); }
        async validate() {
            if (!this.state.code) return;
            this.state.loading = true; this.state.error = '';
            try {
                const r = await mp().rpc('pos.session', 'ubs_validate_coupon', [this.store._sessionId], {
                    code: this.state.code,
                    current_partner_id: this.store.activeOrder.partnerId || false
                });
                const coupon = r;
                if (coupon.discount_percentage > 0) { for (const l of this.store.activeOrder.lines) this.store.updateLineDiscount(l.id, Math.min(100, l.discount + coupon.discount_percentage)); this.store.showNotification(`Cupón: -${coupon.discount_percentage}%`, 'success'); }
                this.props.onClose();
            } catch (e) { this.state.error = e.message; }
            finally { this.state.loading = false; }
        }
    }

    class PointsRedeemModal extends Component {
        static template = 'ubs_mega_pos.PointsRedeemModal';
        static props = { onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            // Preparar productos de recompensa
            const rewardProducts = [];
            const rIds = this.store.config.ubs_discount_product_ids || [];
            if (this.store.config.ubs_loyalty_reward_mode === 'products') {
                for (const pId of rIds) {
                    const p = this.store.products.find(x => x.id === pId);
                    if (p) rewardProducts.push(p);
                }
            }
            this.state = useState({
                points: '',
                error: '',
                rewardProducts,
                selectedProductId: rewardProducts.length ? rewardProducts[0].id : null
            });
        }
        confirm() {
            this.state.error = '';
            const mode = this.store.config.ubs_loyalty_reward_mode || 'global';

            if (mode === 'global') {
                const pts = parseInt(this.state.points);
                if (!pts || pts <= 0) { this.state.error = 'Ingrese una cantidad válida.'; return; }
                if (pts > this.store.activeOrder.partnerPoints) { this.state.error = 'Puntos insuficientes.'; return; }
                this.store.redeemPoints(pts, null);
            } else {
                if (!this.state.selectedProductId) { this.state.error = 'Seleccione un producto.'; return; }
                this.store.redeemPoints(null, this.state.selectedProductId);
            }

            // Si no hay error en el store (validado internamente), cerramos
            // Si el store lanza notificación el UI lo capta
            this.props.onClose();
        }
    }

    class CustomerCouponsModal extends Component {
        static template = 'ubs_mega_pos.CustomerCouponsModal';
        static props = { onClose: { type: Function } };
        setup() { this.store = useState(store()); this.state = useState({ coupons: [], points: 0, loading: true }); this._load(); }
        async _load() {
            try {
                const r = await mp().rpc('pos.session', 'ubs_get_customer_coupons', [this.store._sessionId], {
                    partner_id: this.store.activeOrder.partnerId
                });
                this.state.coupons = r?.coupons || [];
                this.state.points = r?.points || 0;
            }
            finally { this.state.loading = false; }
        }
    }

    class PortalOrderModal extends Component {
        static template = 'ubs_mega_pos.PortalOrderModal';
        static props = { onSelect: { type: Function }, onClose: { type: Function }, onInitiateDelete: { type: Function, optional: true } };
        setup() {
            this.store = useState(store());
            this.state = useState({
                orders: [],
                loading: true
            });
            this._load();
        }
        async _load() {
            try {
                const r = await mp().rpc('pos.session', 'ubs_get_portal_orders', [this.store._sessionId]);
                this.state.orders = r?.orders || r || [];
            }
            finally {
                this.state.loading = false;
            }
        }
        select(order) { this.props.onSelect(order); }
        onInitiateDelete(orderId) {
            if (this.props.onInitiateDelete) {
                this.props.onInitiateDelete(orderId);
            }
        }
    }

    class PortalOrderDeletionCaptchaModal extends Component {
        static template = 'ubs_mega_pos.PortalOrderDeletionCaptchaModal';
        static props = { orderId: { type: Number }, onClose: { type: Function }, onSuccess: { type: Function } };
        setup() {
            this.store = useState(store());
            const num1 = Math.floor(Math.random() * 10) + 1;
            const num2 = Math.floor(Math.random() * 10) + 1;
            this.state = useState({
                captchaQ: `${num1} + ${num2}`,
                captchaA: num1 + num2,
                captchaInput: '',
                loading: false
            });
        }
        async confirmDelete() {
            if (parseInt(this.state.captchaInput) !== this.state.captchaA) {
                this.store.showNotification('Respuesta incorrecta. Inténtelo de nuevo.', 'error');
                this.state.captchaInput = '';
                return;
            }

            try {
                this.state.loading = true;
                await mp().sessionRpc(this.store._sessionId, 'ubs_delete_portal_order', { order_id: this.props.orderId });
                this.store.showNotification('Pedido eliminado', 'success');
                this.props.onSuccess();
                this.props.onClose();
            } catch (e) {
                this.store.showNotification(e.message, 'error');
            } finally {
                this.state.loading = false;
            }
        }
    }

    class RefundOrderModal extends Component {
        static template = 'ubs_mega_pos.RefundOrderModal';
        static props = { onClose: { type: Function } };
        setup() {
            this.store = useState(store());
            this.state = useState({ query: '', orders: [], loading: false, selectedOrder: null, linesToRefund: [] });
            this.search = this.search.bind(this);
            this.selectOrder = this.selectOrder.bind(this);
        }
        async search() {
            this.state.loading = true;
            try {
                const r = await mp().rpc('pos.session', 'ubs_get_orders_for_refund', [this.store._sessionId], {
                    query: this.state.query
                });
                this.state.orders = r || [];
            }
            finally { this.state.loading = false; }
        }
        async selectOrder(order) {
            this.state.loading = true;
            try {
                const r = await mp().rpc('pos.session', 'ubs_get_order_details', [this.store._sessionId], { order_id: order.id });
                if (r) {
                    const data = r.data || r;
                    this.state.selectedOrder = data;
                    this.state.linesToRefund = (data.lines || []).map(l => ({ ...l, qty_to_refund: l.qty }));
                }
            } finally { this.state.loading = false; }
        }
        applyRefund() {
            const lines = this.state.linesToRefund.filter(l => (l.qty_to_refund || 0) > 0);
            if (!lines.length) return;
            this.store.loadRefundOrder(this.state.selectedOrder, lines);
            this.store.showNotification('Devolución cargada en el carrito', 'info');
            this.props.onClose();
        }
    }

    window.MegaPos.CustomerScreen = CustomerScreen;
    window.MegaPos.LineEditModal = LineEditModal;
    window.MegaPos.StockConsultationModal = StockConsultationModal;
    window.MegaPos.DiscountCodeModal = DiscountCodeModal;
    window.MegaPos.PointsRedeemModal = PointsRedeemModal;
    window.MegaPos.CustomerCouponsModal = CustomerCouponsModal;
    window.MegaPos.PortalOrderModal = PortalOrderModal;
    window.MegaPos.PortalOrderDeletionCaptchaModal = PortalOrderDeletionCaptchaModal;
    window.MegaPos.RefundOrderModal = RefundOrderModal;
})();
