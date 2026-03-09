// ubs_mega_pos/static/src/components/ProductGrid.js
// Sin @odoo-module — script global.
(function () {
    'use strict';
    const { Component, useState, useEffect } = owl;
    const store = () => window.MegaPos.posStore;
    const fc = (a, s) => window.MegaPos.formatCurrency(a, s);

    // ─── CustomerScreen stub (se define en CustomerScreen.js) ──────────────
    // Los modales del carrito (DiscountCodeModal, CustomerCouponsModal, etc.)
    // se registran en window.MegaPos por CustomerScreen.js que se carga antes.

    // ─── ProductGrid ─────────────────────────────────────────────────────────
    class ProductGrid extends Component {
        static template = 'ubs_mega_pos.ProductGrid';
        static props = {};
        setup() {
            this.store = useState(store());
        }

        onProductClick(product) {
            if (product.type === 'service') { this.store.addToCart(product, 1); }
            else { this.store.ui.productConfigModal = product; }
        }

        openStockConsultation(product) {
            this.store.ui.stockSearchInit = product.barcode || product.name;
            this.store.ui.stockModalOpen = true;
        }

        getProductPrice(product) {
            let price = product.lst_price || 0;
            const pricelist = this.store.activePricelist;

            if (pricelist && this.store.pricelistItems && this.store.pricelistItems.length > 0) {
                // Filtrar reglas que competen a la lista activa
                const rules = this.store.pricelistItems.filter(p => {
                    if (p.pricelist_id[0] !== pricelist.id) return false;

                    // Si la regla dice variante (0_product_variant), exige match del ID de variante
                    if (p.applied_on === '0_product_variant') {
                        return p.product_id && p.product_id[0] === product.id;
                    }
                    // Si dice template (1_product), exige match del ID de plantilla
                    if (p.applied_on === '1_product') {
                        return p.product_tmpl_id && p.product_tmpl_id[0] === (product.product_tmpl_id?.[0] || product.product_tmpl_id);
                    }
                    // Si dice categoría (2_product_category), debe coincidir con pos_categ_ids
                    if (p.applied_on === '2_product_category') {
                        return p.categ_id && product.pos_categ_ids && product.pos_categ_ids.includes(p.categ_id[0]);
                    }
                    // Si dice global (3_global), siempre aplica
                    if (p.applied_on === '3_global') {
                        return true;
                    }
                    return false;
                });

                if (rules.length > 0) {
                    // Orden de precedencia estricto (ya Odoo envía "applied_on", y menores indices son más específicos: variante > producto > categoría > global)
                    rules.sort((a, b) => {
                        const w = { '0_product_variant': 0, '1_product': 1, '2_product_category': 2, '3_global': 3 };
                        return (w[a.applied_on] ?? 99) - (w[b.applied_on] ?? 99);
                    });

                    const rule = rules[0];
                    if (rule.compute_price === 'fixed') {
                        price = rule.fixed_price;
                    } else if (rule.compute_price === 'percentage') {
                        price = price * (1 - (rule.percent_price / 100));
                    } else if (rule.compute_price === 'formula') {
                        // Descuento / recargo básico
                        price = price * (1 - ((rule.price_discount || 0) / 100));
                        if (rule.price_surcharge) price += rule.price_surcharge;
                    }
                }
            }
            return price;
        }

        isNacionalPrice(product) {
            const pricelist = this.store.activePricelist;
            const plIsNacional = pricelist && (pricelist.name || '').toLowerCase().includes('nacional');
            // Un producto se muestra 1:1 SOLO si la lista activa es Nacional Y el producto tiene regla explícita
            return Boolean(plIsNacional && product.is_nacional_price);
        }

        getSecPrice(product) {
            const basePrice = this.getProductPrice(product);
            if (this.isNacionalPrice(product)) {
                return basePrice; // 1:1 ratio for Nacional base/sec currencies
            }
            return basePrice * this.store.secRate;
        }

        getThirdPrice(product) {
            const basePrice = this.getProductPrice(product);
            const tr = this.isNacionalPrice(product) && this.store.config.nacional_third_rate ? this.store.config.nacional_third_rate : this.store.thirdRate;
            return basePrice * tr;
        }

        getImageUrl(product) {
            if (!product.id) return '/web/static/img/placeholder.png';
            return `/web/image/product.product/${product.id}/image_128`;
        }
    }

    // ─── Cart ─────────────────────────────────────────────────────────────────
    class Cart extends Component {
        static template = 'ubs_mega_pos.Cart';
        static props = {};
        static components = {};  // llenado en setup dinámicamente

        setup() {
            this.store = useState(store());
            this.state = useState({ showCouponModal: false, showCustomerCoupons: false, showPortalModal: false, showCustomerDrawer: false });
            // Inyectar sub-componentes desde globals
            Cart.components = {
                DiscountCodeModal: window.MegaPos.DiscountCodeModal,
                PointsRedeemModal: window.MegaPos.PointsRedeemModal,
                CustomerCouponsModal: window.MegaPos.CustomerCouponsModal,
                PortalOrderModal: window.MegaPos.PortalOrderModal,
                CustomerScreen: window.MegaPos.CustomerScreen,
            };
        }
        formatBase(a) { return fc(a, this.store.baseSym); }
        formatSec(a) { return fc(a, this.store.secSym); }
        formatThird(a) { return fc(a, this.store.thirdSym); }
        formatCurrency(a, s) { return fc(a, s); }
        getLineTotalBase(line) { return line.unitPrice * line.qty * (1 - line.discount / 100); }
        getLineTotalSec(line) { return this.getLineTotalBase(line) * (line.isNacional ? 1 : this.store.secRate); }
        getLineTotalThird(line) { return this.getLineTotalBase(line) * (line.isNacional && this.store.config.nacional_third_rate ? this.store.config.nacional_third_rate : this.store.thirdRate); }

        onLineClick(line) { this.store.ui.selectedLineId = line.id; this.store.ui.lineEditModal = line; }
        onRemoveLine(lineId) {
            const cfg = this.store.config;
            if (cfg.ubs_protect_deletion && cfg.ubs_delete_password) {
                this.store.askPassword(cfg.ubs_delete_password, () => this.store.removeLine(lineId));
            } else { this.store.removeLine(lineId); }
        }
        onPay() {
            if (!this.store.canValidateOrder) { this.store.showNotification('El carrito está vacío', 'warning'); return; }
            this.store.ui.paymentPanelOpen = true;
        }
        onCurrencyToggle(type) { this.store.setCurrency(type); }
        onPricelistChange(ev) { this.store.setPricelist(parseInt(ev.target.value)); }
        hideCustomerDropdown() {
            window.setTimeout(() => {
                this.store.ui.customerDropdownOpen = false;
            }, 200);
        }
    }

    // ─── ProductConfigModal ───────────────────────────────────────────────────
    class ProductConfigModal extends Component {
        static template = 'ubs_mega_pos.ProductConfigModal';
        static props = ['product', 'onClose'];
        setup() {
            this.store = useState(store());
            this.state = useState({
                qty: 1,
                loading: true,
                info: null,
                error: null,
                relatedPanel: null,
                priceCurrency: 'base',
                pricelistId: this.store.activePricelist ? this.store.activePricelist.id : (this.store.activeOrder ? this.store.activeOrder.pricelistId : null)
            });

            const fetchInfo = async () => {
                this.state.loading = true;
                try {
                    const q = parseFloat(this.state.qty);
                    const res = await window.MegaPos.rpc('pos.session', 'ubs_get_product_info', [this.store._sessionId], {
                        product_id: this.props.product.id,
                        pricelist_id: this.state.pricelistId || this.store.activePricelistId || null,
                        qty: isNaN(q) ? 1.0 : q
                    });
                    console.log("[PriceDebug] RPC Response v5:", JSON.stringify(res));
                    if (res) {
                        res.optional_products = res.optional_products || [];
                        res.accessories = res.accessories || [];
                        res.alternates = res.alternates || [];
                        res.options = res.options || [];

                        // Rule: Visual Exclusivity Rule - Prioritize National
                        if (res.prices && res.prices.length > 0) {
                            const nacPrices = res.prices.filter(p => p.is_nacional);
                            if (nacPrices.length > 0) {
                                res.prices = nacPrices; // Show ONLY National if available
                            }
                        }
                        // Emergency Fix: Isolate display stock to local branch only
                        if (res.stock && res.stock.length > 0) {
                            res.stock = res.stock.filter(s => s.is_current);
                        }
                        this.state.info = res;
                    }
                } catch (e) {
                    console.error("[PriceDebug] RPC Error:", e);
                    this.state.error = 'Error consultando info: ' + e.message;
                } finally {
                    this.state.loading = false;
                }
            };

            owl.onWillStart(fetchInfo);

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

        get isActuallyNacional() {
            const pl = this.store.pricelists.find(p => p.id === this.state.pricelistId) || this.store.activePricelist;
            const plIsNac = pl && (pl.name || '').toLowerCase().includes('nacional');
            // Surgical Fix: Decouple from product.is_nacional_price. If PriceList is Nacional, it's 1:1.
            return Boolean(plIsNac);
        }

        get priceSummary() {
            // PRIORITY 1: Dynamic local rule calculation for instant reactivity
            if (this.state.info && this.state.info.prices) {
                const qty = parseFloat(this.state.qty) || 1.0;
                const plId = this.state.pricelistId || this.store.activePricelistId;
                const plData = this.state.info.prices.find(p => p.pricelist_id === plId);

                if (plData && plData.rules && plData.rules.length > 0) {
                    // Find the best rule: highest min_quantity <= current qty (DESCENDING SEARCH)
                    const sortedRules = [...plData.rules].sort((a, b) => b.min_quantity - a.min_quantity);
                    const bestRule = sortedRules.find(r => r.min_quantity <= qty);

                    if (bestRule) {
                        const unitPrice = bestRule.price;
                        const isNac = this.isActuallyNacional === true;

                        // If it's Imported, Odoo rule is already USD absolute. 
                        // If it's Nacional, Odoo rule is already REF (which is 1:1 with USD).
                        // Note: store.toSec/toThird handle conversions based on isNac.
                        return {
                            base: { price: unitPrice },
                            sec: { price: this.store.toSec(unitPrice, isNac) },
                            third: { price: this.store.toThird(unitPrice, isNac) }
                        };
                    }
                }
            }

            // PRIORITY 2: Use the backend's pre-calculated summary (fallback/initial)
            if (this.state.info && this.state.info.prices_summary) {
                return this.state.info.prices_summary;
            }

            // PRIORITY 3: Instant local fallback while RPC is in flight
            const qty = parseFloat(this.state.qty) || 1.0;
            const { price: unitPrice } = this.store._calcPrice(this.props.product, qty, this.state.pricelistId);
            const isNac = this.isActuallyNacional === true;
            return {
                base: { price: unitPrice },
                sec: { price: this.store.toSec(unitPrice, isNac) },
                third: { price: this.store.toThird(unitPrice, isNac) }
            };
        }

        onQtyChange(ev) {
            const val = ev.target.value;
            this.state.qty = val;
            // Force immediate reactivity assessment for the UI
            console.log("[PriceDebug] User changed quantity to:", val);
        }

        setPriceCurrency(currency) {
            this.state.priceCurrency = currency;
        }

        confirm() {
            const q = parseFloat(this.state.qty);
            if (isNaN(q) || q <= 0) {
                this.store.showNotification('Cantidad inválida', 'error');
                return;
            }

            // Surgical Stock Shielding (Local Branch Only)
            const isService = this.props.product.type === 'service';
            const localStock = (this.state.info && this.state.info.local_qty !== undefined)
                ? this.state.info.local_qty
                : (this.props.product.qty_available || 0);

            if (!isService && q > localStock) {
                this.store.showNotification(`Stock insuficiente en sucursal (Máx: ${localStock})`, 'error');
                return;
            }

            // Si tenemos el precio calculado por el servidor (o derivado de reglas locales), lo forzamos
            const summary = this.priceSummary;
            let priceOverride = null;
            if (summary && summary.base) {
                priceOverride = summary.base.price;
                console.log("[PriceDebug] Adding to cart with calculated rule price:", priceOverride);
            }

            this.store.addToCart(this.props.product, q, priceOverride);
            this.props.onClose();
        }

        /** Agrega un accesorio al carrito con qty=1 sin cerrar el modal */
        addAccessory(acc) {
            const accProduct = this.store.products.find(p => p.id === acc.id);
            if (accProduct) {
                this.store.addToCart(accProduct, 1);
                this.store.showNotification(`Accesorio "${acc.name}" agregado ✔`, 'success');
            } else {
                this.store.showNotification(`Producto no disponible en el POS`, 'warning');
            }
        }

        /** Cambia el producto principal por el alterno y cierra el modal */
        switchProduct(alt) {
            const altProduct = this.store.products.find(p => p.id === alt.id);
            if (altProduct) {
                this.state.relatedPanel = null;
                this.store.ui.productConfigModal = altProduct;
            } else {
                this.store.showNotification(`Alterno no disponible en el POS`, 'warning');
                this.props.onClose();
            }
        }

        /** Abre el sheet con la lista de productos relacionados del tipo dado */
        openRelated(type) {
            this.state.relatedPanel = type;
        }

        /** Selecciona una lista de precios y cantidad desde el listado */
        selectTier(pl, rule) {
            this.state.qty = String(rule.min_quantity || 1);
            this.state.pricelistId = pl.id;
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

    window.MegaPos.ProductGrid = ProductGrid;
    window.MegaPos.Cart = Cart;
    window.MegaPos.ProductConfigModal = ProductConfigModal;
})();
