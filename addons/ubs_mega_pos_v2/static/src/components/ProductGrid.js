// ubs_mega_pos_v2/static/src/components/UbsPosV2ProductGrid.js
// Sin @odoo-module — script global.
(function () {
    'use strict';
    const { Component, useState, useEffect } = owl;
    const store = () => window.MegaPos.posStore;
    const fc = (a, s) => window.MegaPos.formatCurrency(a, s);

    // ─── UbsPosV2CustomerScreen stub (se define en UbsPosV2CustomerScreen.js) ──────────────
    // Los modales del carrito (DiscountCodeModal, CustomerCouponsModal, etc.)
    // se registran en window.MegaPos por UbsPosV2CustomerScreen.js que se carga antes.

    // ─── UbsPosV2ProductGrid ─────────────────────────────────────────────────────────
    class UbsPosV2ProductGrid extends Component {
        static template = 'ubs_mega_pos_v2.UbsPosV2ProductGrid';
        static props = {};
        setup() {
            this.store = useState(store());
        }

        onProductClick(product) {
            if (product.type === 'service') { this.store.addToUbsPosV2Cart(product, 1); }
            else { this.store.ui.productConfigModal = product; }
        }

        openStockConsultation(product) {
            this.store.ui.stockSearchInit = product.barcode || product.name;
            this.store.ui.stockModalOpen = true;
        }

        /** Zero-Math: Obtiene el precio REF pre-calculado por el servidor */
        getProductPrice(product) {
            return product.lst_price || 0.0;
        }

        /** Zero-Math: Obtiene el precio USD pre-calculado por el servidor */
        getSecPrice(product) {
            return product.price_usd || 0.0;
        }

        /** Zero-Math: Obtiene el precio BS pre-calculado por el servidor */
        getThirdPrice(product) {
            return product.price_bs || 0.0;
        }

        getImageUrl(product) {
            if (!product.id) return '/web/static/img/placeholder.png';
            return `/web/image/product.product/${product.id}/image_128`;
        }
    }

    // ─── UbsPosV2Cart ─────────────────────────────────────────────────────────────────
    class UbsPosV2Cart extends Component {
        static template = 'ubs_mega_pos_v2.UbsPosV2Cart';
        static props = {};
        static components = {};  // llenado en setup dinámicamente

        setup() {
            this.store = useState(store());
            this.state = useState({ showCouponModal: false, showCustomerCoupons: false, showPortalModal: false, showCustomerDrawer: false });
            // Inyectar sub-componentes desde globals
            UbsPosV2Cart.components = {
                DiscountCodeModal: window.MegaPos.DiscountCodeModal,
                PointsRedeemModal: window.MegaPos.PointsRedeemModal,
                CustomerCouponsModal: window.MegaPos.CustomerCouponsModal,
                PortalOrderModal: window.MegaPos.PortalOrderModal,
                UbsPosV2CustomerScreen: window.MegaPos.UbsPosV2CustomerScreen,
            };
        }
        formatBase(a) { return fc(a, this.store.baseSym); }
        formatSec(a) { return fc(a, this.store.secSym); }
        formatThird(a) { return fc(a, this.store.thirdSym); }
        formatCurrency(a, s) { return fc(a, s); }
        getLineTotalBase(line) { return (line.unitPrice || 0) * (line.qty || 0) * (1 - (line.discount || 0) / 100); }
        getLineTotalSec(line) {
            if (line.priceSecondary !== undefined && line.priceSecondary !== null) {
                return line.priceSecondary * (line.qty || 0) * (1 - (line.discount || 0) / 100);
            }
            return this.getLineTotalBase(line) * (line.isNacional ? 1 : this.store.secRate);
        }
        getLineTotalThird(line) {
            if (line.priceThird !== undefined && line.priceThird !== null) {
                return line.priceThird * (line.qty || 0) * (1 - (line.discount || 0) / 100);
            }
            return this.getLineTotalBase(line) * (line.isNacional && this.store.config.nacional_third_rate ? this.store.config.nacional_third_rate : this.store.thirdRate);
        }

        onLineClick(line) { this.store.ui.selectedLineId = line.id; this.store.ui.lineEditModal = line; }
        onRemoveLine(lineId) {
            const cfg = this.store.config;
            if (cfg.ubs_protect_deletion && cfg.ubs_delete_password) {
                this.store.askPassword(cfg.ubs_delete_password, () => this.store.removeLine(lineId));
            } else { this.store.removeLine(lineId); }
        }
        get isCashier() { return this.store.currentUser?.role === 'cajero'; }
        get isVendedor() { return this.store.currentUser?.role === 'vendedor'; }
        get currentUserName() { return this.store.currentUser?.name || ''; }

        onPay() {
            if (!this.store.canValidateOrder) { this.store.showUbsPosV2Notification('El carrito está vacío', 'warning'); return; }
            this.store.ui.paymentPanelOpen = true;
        }
        async onReserve() {
            if (!this.store.canValidateOrder) { this.store.showUbsPosV2Notification('El carrito está vacío', 'warning'); return; }
            this.state.loading = true;
            try {
                await this.store.createDraftOrder();
            } finally {
                this.state.loading = false;
            }
        }
        onCurrencyToggle(type) { this.store.setCurrency(type); }
        onPricelistChange(ev) { this.store.setPricelist(parseInt(ev.target.value)); }
        hideCustomerDropdown() {
            window.setTimeout(() => {
                this.store.ui.customerDropdownOpen = false;
            }, 200);
        }
    }

    // ─── UbsPosV2ProductConfigModal ───────────────────────────────────────────────────
    class UbsPosV2ProductConfigModal extends Component {
        static template = 'ubs_mega_pos_v2.UbsPosV2ProductConfigModal';
        static props = ['product', 'onClose'];
        setup(props) {
            this.store = useState(store());
            const currentProps = props || this.props;
            this.state = useState({
                qty: 1,
                loading: true,
                info: null,
                error: null,
                relatedPanel: null,
                priceCurrency: 'base',
                pricelistId: this.store.activePricelist ? this.store.activePricelist.id : (this.store.activeOrder ? this.store.activeOrder.pricelistId : null),
                price_ref: (currentProps && currentProps.product) ? (currentProps.product.price_ref || currentProps.product.lst_price || 0.0) : 0.0,
                price_usd: (currentProps && currentProps.product) ? (currentProps.product.price_usd || 0.0) : 0.0,
                price_bs: (currentProps && currentProps.product) ? (currentProps.product.price_bs || 0.0) : 0.0,
                showStock: false,
                price_tiers: [],
                stock_details: [],
                prices_v3: null
            });

            const fetchInfo = async () => {
                this.state.loading = true;
                try {
                    const q = parseFloat(this.state.qty);
                    // Mirroring logic: Send current qty to get exact pre-calculated prices from cache
                    const res = await window.MegaPos.sessionRpc(this.store._sessionId, 'ubs_get_product_info_v2', {
                        product_id: currentProps.product ? currentProps.product.id : null,
                        pricelist_id: this.state.pricelistId || this.store.activePricelistId || null,
                        qty: isNaN(q) ? 1.0 : q
                    });
                    console.log("[PriceDebug] RPC Response v2.2:", JSON.stringify(res));
                    if (res && res.data) {
                        const data = res.data;
                        data.optional_products = data.optional_products || [];
                        data.accessories = data.accessories || [];
                        data.alternates = data.alternates || [];
                        data.options = data.options || [];

                        // Rule: Visual Exclusivity Rule - Prioritize National
                        this.state.prices_v3 = data.prices || null;
                        this.state.stock_details = data.stock_details || [];
                        this.state.price_tiers = data.price_tiers || [];

                        // PRECIOS LITERALES (Zero-Logic V3)
                        if (data.prices) {
                            this.state.price_ref = data.prices.ref || 0.0;
                            this.state.price_usd = data.prices.usd || 0.0;
                            this.state.price_bs = data.prices.bs || 0.0;
                        }

                        this.state.info = data;

                        // Emergency 0.00 Check:
                        if (data.prices && data.prices.ref === 0 && data.prices.usd === 0) {
                            this.state.error = 'ERROR TÉCNICO: Precios en 0.00. Por favor, re-calcule el caché desde la configuración del punto de venta.';
                        }
                    } else if (res && res.error) {
                        this.state.error = res.error;
                    }
                } catch (e) {
                    console.error("[PriceDebug] RPC Error:", e);
                    this.state.error = 'Error consultando info: ' + e.message;
                } finally {
                    this.state.loading = false;
                }
            };
            owl.onWillStart(() => {
                fetchInfo();
            });

            useEffect(
                () => {
                    const timer = setTimeout(() => {
                        fetchInfo();
                    }, 400);
                    return () => clearTimeout(timer);
                },
                () => [this.state.qty, this.state.pricelistId, this.store.activePricelistId]
            );
        }

        /** Mirror Getter: Zero-Math strictly mirrors literal values */
        get priceSummary() {
            let p_ref = this.state.price_ref || 0.0;
            let p_usd = this.state.price_usd || 0.0;
            let p_bs = this.state.price_bs || 0.0;

            // Reactive Price Switch (Zero Logic): If qty matches a tier, use tier prices
            const q = parseFloat(this.state.qty);
            if (this.state.price_tiers && q > 1.0) {
                // Find best tier (largest min_qty <= q)
                const tiers = [...this.state.price_tiers].sort((a, b) => b.qty - a.qty);
                const best = tiers.find(t => t.qty <= q);
                if (best) {
                    p_ref = best.price_ref;
                    p_usd = best.price_usd;
                    p_bs = best.price_bs;
                }
            }

            return {
                base: { price: p_ref },
                sec: { price: p_usd },
                third: { price: p_bs }
            };
        }

        onQtyChange(ev) {
            const val = ev.target.value;
            this.state.qty = val;
            console.log("[PriceDebug] Qty set to:", val);
        }

        setPriceCurrency(currency) {
            this.state.priceCurrency = currency;
        }

        get localStock() {
            if (this.props.product.type === 'service') return 999999;
            // First check unwrapped state
            if (this.state.stock_details && this.state.stock_details.length > 0) {
                const current = this.state.stock_details.find(s => s.is_current);
                if (current) return current.qty;
            }
            return (this.state.info && this.state.info.local_stock !== undefined)
                ? this.state.info.local_stock
                : (this.props.product.qty_available || 0);
        }

        confirm() {
            const q = parseFloat(this.state.qty);
            if (isNaN(q) || q <= 0) {
                this.store.showUbsPosV2Notification('Cantidad inválida', 'error');
                return;
            }

            // Strict Stock Shielding
            if (this.props.product.type !== 'service' && q > this.localStock) {
                this.store.showUbsPosV2Notification('Stock local insuficiente', 'error');
                return;
            }

            // Using the Zero-Math summary
            const summary = this.priceSummary;
            this.store.addToUbsPosV2Cart(this.props.product, q, summary.base.price, summary.sec.price, summary.third.price);
            this.props.onClose();
        }

        addAccessory(acc) {
            const accProduct = this.store.products.find(p => p.id === acc.id);
            if (accProduct) {
                this.store.addToUbsPosV2Cart(accProduct, 1);
                this.store.showUbsPosV2Notification(`Accesorio "${acc.name}" agregado ✔`, 'success');
            } else {
                this.store.showUbsPosV2Notification(`Producto no disponible en el POS`, 'warning');
            }
        }

        switchProduct(alt) {
            const altProduct = this.store.products.find(p => p.id === alt.id);
            if (altProduct) {
                this.state.relatedPanel = null;
                this.store.ui.productConfigModal = altProduct;
            } else {
                this.store.showUbsPosV2Notification(`Alterno no disponible en el POS`, 'warning');
                this.props.onClose();
            }
        }

        openRelated(type) {
            this.state.relatedPanel = type;
        }

        selectTier(tier) {
            this.state.qty = String(tier.qty);
        }

        onStockConsultationClick() {
            this.store.ui.searchQuery = ''; // Limpiar barra
            this.props.onClose(); // Cierra el modal actual
            this.store.ui.stockModalOpen = true; // Abre Modal de Stock

            // Retraso asíncrono para dar tiempo al montaje del DOM
            setTimeout(() => {
                const stockModalInput = document.querySelector('input[placeholder="Buscar producto o código de barras…"]');
                if (stockModalInput) {
                    stockModalInput.value = this.props.product.barcode || this.props.product.name;
                    var event = new Event('input', { bubbles: true });
                    stockModalInput.dispatchEvent(event);
                    event = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true });
                    stockModalInput.dispatchEvent(event);
                }
            }, 100);
        }
    }

    window.MegaPos.UbsPosV2ProductGrid = UbsPosV2ProductGrid;
    window.MegaPos.UbsPosV2Cart = UbsPosV2Cart;
    window.MegaPos.UbsPosV2ProductConfigModal = UbsPosV2ProductConfigModal;
})();
