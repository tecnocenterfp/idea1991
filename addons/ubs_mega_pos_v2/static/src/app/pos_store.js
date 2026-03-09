// ubs_mega_pos_v2/static/src/app/pos_store.js
// Sin @odoo-module — script global. Requiere: rpc.js, currency.js cargados antes.
(function () {
    'use strict';
    const { reactive } = owl;
    const { rpc, megaRpc } = window.MegaPos;
    const { formatCurrency, toSecondary } = window.MegaPos;

    function createOrder(id) {
        return {
            id, lines: [], partnerId: null, partnerName: 'Consumidor Final', partnerPoints: 0,
            pricelistId: null, currentCurrency: 'base', payments: [],
            loyaltyPointsSpent: 0, toInvoice: false, isCreditSale: false,
            portalOrderId: null,
        };
    }
    function makeLineId() { return Date.now() + Math.random(); }

    async function syncSession(sessionId) {
        return await megaRpc('/mega_pos_v2/sync', { session_id: sessionId });
    }
    async function validateOrder(sessionId, orderData) {
        return await megaRpc('/mega_pos_v2/validate_order', { session_id: sessionId, order: orderData });
    }
    async function sessionRpc(sessionId, method, params = {}) {
        return await megaRpc('/mega_pos_v2/rpc', { session_id: sessionId, method, params });
    }

    const posStore = reactive({
        _ready: false, _configId: null, _sessionId: null,
        session: {}, config: {}, products: [], partners: [],
        pricelists: [], pricelistItems: [], paymentMethods: [], taxes: [],
        cashControl: { state: 'unknown', cashControlEnabled: false, defaultOpeningCash: 0 },
        orders: [createOrder(1)], selectedOrderIndex: 0, _nextOrderId: 2,
        ui: {
            version: 'v1.0.0.2',
            loading: true, loadingMessage: 'Iniciando UBS MEGA POS...', error: null,
            notification: null, searchQuery: '', selectedCategoryId: null,
            paymentPanelOpen: false, cashOpeningOpen: false,
            closeSessionOpen: false, selectedLineId: null,
            mobileTab: 'catalog', customerSearchQuery: '', customerDropdownOpen: false,
            lineEditModal: null, productConfigModal: null, qrModalOpen: false,
            actionMenuOpen: false, stockModalOpen: false, refundModalOpen: false, stockSearchInit: '',
            _pwModalOpen: false, _pwExpected: null, _pwOnSuccess: null, _pwOnFail: null,
            isOffline: false, pendingOrdersCount: 0,
            syncing: false,
        },
        formatCurrency(amount, symbol) {
            return window.MegaPos.formatCurrency(amount, symbol);
        },
        get activeOrder() { return this.orders[this.selectedOrderIndex] || this.orders[0]; },
        get activePricelistId() { return this.activeOrder?.pricelistId; },
        get activePricelist() {
            const id = this.activePricelistId;
            return this.pricelists.find(p => p.id === id) || this.pricelists[0];
        },
        get baseSym() { return this.config.ubs_ptype_base_label || this.config.currency_symbol || 'Bs.'; },
        get secSym() { return this.config.ubs_ptype_sec_label || this.config.secondary_currency_symbol || '$'; },
        get secRate() { return this.config.secondary_rate || 1.0; },
        get thirdSym() { return this.config.ubs_ptype_third_label || this.config.third_currency_symbol || '€'; },
        get thirdRate() { return this.config.third_rate || 1.0; },
        get hasSecondary() { return Boolean(this.config.secondary_currency_id); },
        get hasThird() { return Boolean(this.config.third_currency_id); },

        // Helper para obtener el precio en VEF (Tercera moneda) usando lógica Nacional si aplica
        get_unit_price_vef(price, isNacional) {
            // STRICT check: only use nacional_third_rate when isNacional is explicitly true
            const useNac = (isNacional === true) && this.config.nacional_third_rate;
            const tr = useNac ? this.config.nacional_third_rate : this.thirdRate;
            return price * tr;
        },
        // Helper genérico para conversión a tercera moneda
        toThird(amount, isNacional) {
            // STRICT check: if isNacional is undefined/false, ALWAYS use the imported thirdRate
            const useNac = (isNacional === true) && this.config.nacional_third_rate;
            const tr = useNac ? this.config.nacional_third_rate : this.thirdRate;
            return amount * tr;
        },
        // Helper para conversión a moneda secundaria ($)
        // Nacional = 1:1 parity. Imported = secRate (factor dinámico)
        toSec(amount, isNacional) {
            // STRICT check: if isNacional is not exactly true, apply the import rate
            const sr = (isNacional === true) ? 1.0 : this.secRate;
            return amount * sr;
        },
        get cartLines() { return this.activeOrder?.lines || []; },
        get cartSubtotal() {
            return this.cartLines.reduce((acc, l) => acc + (l.unitPrice || 0) * (l.qty || 0) * (1 - (l.discount || 0) / 100), 0);
        },
        get amountTax() {
            let total = 0;
            const included = this.config.iface_tax_included === 'total';
            for (const line of this.cartLines) {
                for (const tId of (line.taxIds || [])) {
                    const tax = this.taxes.find(t => t.id === tId);
                    if (!tax || tax.amount_type !== 'percent') continue;
                    const base = (line.unitPrice || 0) * (line.qty || 0) * (1 - (line.discount || 0) / 100);
                    total += included ? (base - base / (1 + tax.amount / 100)) : (base * tax.amount / 100);
                }
            }
            return total;
        },
        get cartTotal() {
            return this.config.iface_tax_included === 'total' ? this.cartSubtotal : this.cartSubtotal + this.amountTax;
        },
        get cartTotalSec() {
            let total = 0;
            const included = this.config.iface_tax_included === 'total';
            for (const line of this.cartLines) {
                const q = line.qty || 0;
                const d = 1 - (line.discount || 0) / 100;

                // ZERO-MATH: Use pre-calculated literal if available
                let lineSec;
                if (line.priceSecondary !== undefined && line.priceSecondary !== null) {
                    lineSec = line.priceSecondary * q * d;
                } else {
                    const sr = line.isNacional ? 1 : this.secRate;
                    lineSec = (line.unitPrice || 0) * q * d * sr;
                }

                if (included) {
                    total += lineSec;
                } else {
                    // Manual Tax Calculation on Literal Secondary
                    let lineTaxSec = 0;
                    for (const tId of (line.taxIds || [])) {
                        const tax = this.taxes.find(t => t.id === tId);
                        if (!tax || tax.amount_type !== 'percent') continue;
                        lineTaxSec += lineSec * (tax.amount / 100);
                    }
                    total += lineSec + lineTaxSec;
                }
            }
            return total;
        },
        get cartTotalThird() {
            let total = 0;
            const included = this.config.iface_tax_included === 'total';
            for (const line of this.cartLines) {
                const q = line.qty || 0;
                const d = 1 - (line.discount || 0) / 100;

                let lineThird;
                if (line.priceThird !== undefined && line.priceThird !== null) {
                    lineThird = line.priceThird * q * d;
                } else {
                    const tr = line.isNacional && this.config.nacional_third_rate ? this.config.nacional_third_rate : this.thirdRate;
                    lineThird = (line.unitPrice || 0) * q * d * tr;
                }

                if (included) {
                    total += lineThird;
                } else {
                    let lineTaxThird = 0;
                    for (const tId of (line.taxIds || [])) {
                        const tax = this.taxes.find(t => t.id === tId);
                        if (!tax || tax.amount_type !== 'percent') continue;
                        lineTaxThird += lineThird * (tax.amount / 100);
                    }
                    total += lineThird + lineTaxThird;
                }
            }
            return total;
        },
        get amountPaid() {
            const impliedSecRate = this.cartTotal > 0 ? this.cartTotalSec / this.cartTotal : (this.secRate || 1);
            const impliedThirdRate = this.cartTotal > 0 ? this.cartTotalThird / this.cartTotal : (this.thirdRate || 1);
            return (this.activeOrder?.payments || []).reduce((s, p) => {
                if (p.isSecondary) return s + p.amount / impliedSecRate;
                if (p.isThird) return s + p.amount / impliedThirdRate;
                return s + p.amount;
            }, 0);
        },
        get remainingDue() {
            if (this.cartTotal < 0) return Math.min(0, this.cartTotal - this.amountPaid);
            return Math.max(0, this.cartTotal - this.amountPaid);
        },
        get remainingDueSec() {
            const impliedSecRate = this.cartTotal > 0 ? this.cartTotalSec / this.cartTotal : (this.secRate || 1);
            return toSecondary(this.remainingDue, impliedSecRate);
        },
        get remainingDueThird() {
            const impliedThirdRate = this.cartTotal > 0 ? this.cartTotalThird / this.cartTotal : (this.thirdRate || 1);
            return toSecondary(this.remainingDue, impliedThirdRate);
        },
        get change() {
            if (this.cartTotal < 0) return 0;
            return Math.max(0, this.amountPaid - this.cartTotal);
        },
        get amountPaidSec() {
            const impliedSecRate = this.cartTotal > 0 ? this.cartTotalSec / this.cartTotal : (this.secRate || 1);
            return toSecondary(this.amountPaid, impliedSecRate);
        },
        get amountPaidThird() {
            const impliedThirdRate = this.cartTotal > 0 ? this.cartTotalThird / this.cartTotal : (this.thirdRate || 1);
            return toSecondary(this.amountPaid, impliedThirdRate);
        },
        get changeSec() {
            const impliedSecRate = this.cartTotal > 0 ? this.cartTotalSec / this.cartTotal : (this.secRate || 1);
            return toSecondary(this.change, impliedSecRate);
        },
        get changeThird() {
            const impliedThirdRate = this.cartTotal > 0 ? this.cartTotalThird / this.cartTotal : (this.thirdRate || 1);
            return toSecondary(this.change, impliedThirdRate);
        },
        get canValidateOrder() { return this.cartLines.length > 0; },
        get filteredProducts() {
            const q = (this.ui.searchQuery || '').toLowerCase().trim();
            const catId = this.ui.selectedCategoryId;
            return this.products.filter(p => {
                if (catId && !(p.pos_categ_ids || []).includes(catId)) return false;
                if (q && !(p.name || '').toLowerCase().includes(q) && !(p.barcode || '').toLowerCase().includes(q)) return false;
                return true;
            });
        },
        get filteredCustomers() {
            const q = (this.ui.customerSearchQuery || '').toLowerCase().trim();
            if (!q) return this.partners.slice(0, 30);
            return this.partners.filter(p =>
                (p.name || '').toLowerCase().includes(q) ||
                (p.universal_id_number || '').toLowerCase().includes(q) ||
                (p.email || '').toLowerCase().includes(q) ||
                (p.phone || '').toLowerCase().includes(q)
            ).slice(0, 100);
        },

        async init(configId, sessionId) {
            this._configId = configId;
            this._sessionId = sessionId;
            this.ui.loading = true; this.ui.error = null;
            try {
                const res = await syncSession(sessionId);
                if (res.error) { this.ui.error = res.error; this.ui.loading = false; return; }
                const d = res.data;

                // Guardar en caché para offline
                localStorage.setItem(`ubs_pos_cache_${configId}`, JSON.stringify(d));
                this._applySessionData(d);

                this.ui.loading = false; this._ready = true;
                this.ui.isOffline = false;
                console.log('[UBS MEGA POS] Init completo. Productos:', this.products.length);

                // Intentar sincronizar pedidos pendientes si existen
                this.syncOfflineOrders();
            } catch (e) {
                console.error('[UBS MEGA POS] Error init:', e);
                if (e.isNetworkError) {
                    const cached = localStorage.getItem(`ubs_pos_cache_${configId}`);
                    if (cached) {
                        console.warn('[UBS MEGA POS] Iniciando en modo OFFLINE con datos de caché.');
                        this._applySessionData(JSON.parse(cached));
                        this.ui.isOffline = true;
                        this.ui.loading = false; this._ready = true;
                        this.showUbsPosV2Notification('Modo Offline Activado', 'warning', '⚠️ Sin Conexión');
                        return;
                    }
                }
                this.ui.error = e.message || 'Error de comunicación';
                this.ui.loading = false;
            }
        },

        /**
         * 🔄 Sincronización en caliente del catálogo y tasas.
         * Actualiza productos, config y listas de precios sin cerrar la sesión.
         */
        async syncSessionData() {
            if (this.ui.syncing) return;
            this.ui.syncing = true;
            try {
                const res = await megaRpc('/mega_pos_v2/rpc', {
                    session_id: this._sessionId,
                    method: 'ubs_get_session_data',
                    params: {}
                });
                const d = (res && (res.result || res)) || {};
                if (res && !res.error && (d.products || d.config)) {
                    if (Array.isArray(d.products)) this.products = d.products;
                    if (d.config) Object.assign(this.config, d.config);
                    if (Array.isArray(d.pricelists)) this.pricelists = d.pricelists;
                    if (Array.isArray(d.pricelist_items)) this.pricelistItems = d.pricelist_items;
                    localStorage.setItem(`ubs_pos_cache_${this._configId}`, JSON.stringify(d));
                    this.showUbsPosV2Notification('✅ Catálogo actualizado', 'success');
                    console.log('[UBS MEGA POS] Sync en caliente OK. Productos:', this.products.length);
                } else {
                    this.showUbsPosV2Notification('⚠️ No se pudo sincronizar', 'warning');
                }
            } catch (e) {
                this.showUbsPosV2Notification('❌ Error al sincronizar', 'error');
                console.error('[UBS_POS] syncSessionData error:', e);
            } finally {
                this.ui.syncing = false;
            }
        },

        _applySessionData(d) {
            this.session = d.session; this.config = d.config;
            this.products = d.products || []; this.paymentMethods = d.payment_methods || [];
            this.partners = d.partners || []; this.pricelists = d.pricelists || [];
            this.pricelistItems = d.pricelist_items || []; this.taxes = d.taxes || [];
            this.cashControl = d.cash_data || {};
            const defaultPl = this.pricelists[0];
            for (const o of this.orders) { if (!o.pricelistId && defaultPl) o.pricelistId = defaultPl.id; }
            if (localStorage.getItem('mp_theme') === 'dark') document.documentElement.classList.add('dark');

            // Actualizar conteo de pendientes
            const pending = JSON.parse(localStorage.getItem('ubs_pos_pending_orders') || '[]');
            this.ui.pendingOrdersCount = pending.length;
        },

        addOrder() {
            const o = createOrder(this._nextOrderId++);
            if (this.pricelists[0]) o.pricelistId = this.pricelists[0].id;
            this.orders.push(o); this.selectedOrderIndex = this.orders.length - 1;
        },
        removeOrder(idx) {
            if (this.orders.length === 1) { this.orders[0] = createOrder(this._nextOrderId++); this.selectedOrderIndex = 0; return; }
            this.orders.splice(idx, 1);
            if (this.selectedOrderIndex >= this.orders.length) this.selectedOrderIndex = this.orders.length - 1;
        },
        selectOrder(idx) { this.selectedOrderIndex = idx; this.ui.paymentPanelOpen = false; },

        addToUbsPosV2Cart(product, qty = 1, priceOverride = null, priceSecondary = null, priceThird = null) {
            const isService = product.type === 'service';
            const restrict = this.config.ubs_restrict_out_of_stock;
            const available = product.qty_available || 0;

            // Buscar línea existente (sin descuento manual y sin precio manual)
            const existing = this.activeOrder.lines.find(l => l.productId === product.id && l.discount === 0 && !l.priceManuallySet);
            const currentQty = existing ? existing.qty : 0;
            const newTotalQty = currentQty + qty;

            if (qty <= 0) {
                this.showUbsPosV2Notification('La cantidad debe ser mayor a cero', 'warning');
                return;
            }

            if (restrict && !isService && newTotalQty > available) {
                this.showUbsPosV2Notification(`Solo quedan ${available} und. de "${product.name}"`, 'warning');
                return;
            }

            if (existing && priceOverride === null) {
                existing.qty = newTotalQty;
                const calc = this._calcPrice(product, existing.qty, this.activeOrder.pricelistId);
                existing.unitPrice = calc.price;
                existing.hasSpecificRule = calc.isSpecific;
            } else {
                const calc = priceOverride !== null
                    ? { price: priceOverride, isSpecific: true }
                    : this._calcPrice(product, qty, this.activeOrder.pricelistId);
                const pl = this.activePricelist;
                const plIsNacional = pl && (pl.name || '').toLowerCase().includes('nacional');
                const isNacional = Boolean(plIsNacional && product.is_nacional_price);

                this.activeOrder.lines.push({
                    id: makeLineId(),
                    productId: product.id,
                    name: product.name,
                    unitPrice: calc.price,
                    priceSecondary: priceSecondary,
                    priceThird: priceThird,
                    qty,
                    discount: 0,
                    taxIds: product.taxes_id || [],
                    note: '',
                    priceManuallySet: priceOverride !== null,
                    isNacional: isNacional,
                    hasSpecificRule: calc.isSpecific
                });
            }
            this.ui.selectedLineId = this.activeOrder.lines.at(-1).id;
        },
        _calcPrice(product, qty, plId) {
            let ret = { price: product.lst_price, isSpecific: false, priceSecondary: product.price_usd, priceThird: product.price_bs };

            // 1. First, process V3 Literals if they exist (Scale Priorities)
            if (product.price_tiers && product.price_tiers.length > 0) {
                const tiers = [...product.price_tiers].sort((a, b) => b.qty - a.qty);
                const best = tiers.find(t => t.qty <= parseFloat(qty));
                if (best) {
                    ret.priceSecondary = best.price_usd;
                    ret.priceThird = best.price_bs;
                }
            }

            // 2. Original Odoo Pricelist logic for unitPrice
            if (!plId || !this.pricelistItems || !this.pricelistItems.length) return ret;

            const pl = this.pricelists.find(p => p.id === plId);
            const isImported = (pl?.name || '').toLowerCase().includes('importado');

            const items = this.pricelistItems.filter(i => (i.pricelist_id[0] || i.pricelist_id) === plId);
            const sortedItems = [...items].sort((a, b) => {
                if (a.applied_on !== b.applied_on) return a.applied_on.localeCompare(b.applied_on);
                return (b.min_quantity || 0) - (a.min_quantity || 0);
            });

            for (const item of sortedItems) {
                if ((item.min_quantity || 0) > qty) continue;
                let match = false;
                const getVal = (v) => Array.isArray(v) ? v[0] : v;
                const pId = getVal(product.id);
                const pTmplId = getVal(product.product_tmpl_id);
                const iTmplId = getVal(item.product_tmpl_id);
                const iProdId = getVal(item.product_id);
                const iCatId = getVal(item.categ_id);

                if (item.applied_on === '0_product_variant' && iProdId === pId) match = true;
                else if (item.applied_on === '1_product' && iTmplId === pTmplId) match = true;
                else if (item.applied_on === '2_product_category' && (product.pos_categ_ids || []).includes(iCatId)) match = true;
                else if (item.applied_on === '3_global') match = true;

                if (!match) continue;

                let price = product.lst_price;
                if (item.compute_price === 'fixed') price = item.fixed_price || 0;
                else if (item.compute_price === 'percentage') price = product.lst_price * (1 - (item.percent_price || 0) / 100);
                else if (item.compute_price === 'formula') {
                    let basePrice = product.lst_price;
                    if (item.base === 'standard_price') basePrice = product.standard_price || basePrice;
                    price = basePrice * (1 - (item.price_discount || 0) / 100);
                    price += (item.price_surcharge || 0);
                    if (item.price_round) price = Math.round(price / item.price_round) * item.price_round;
                    if (item.price_min_margin) price = Math.max(price, basePrice + item.price_min_margin);
                    if (item.price_max_margin) price = Math.min(price, basePrice + item.price_max_margin);
                }

                if (isImported) price = price / this.secRate;

                ret.price = price;
                ret.isSpecific = item.applied_on !== '3_global';
                return ret;
            }
            return ret;
        },
        removeLine(lineId) {
            this.activeOrder.lines = this.activeOrder.lines.filter(l => l.id !== lineId);
            if (this.ui.selectedLineId === lineId) this.ui.selectedLineId = null;
        },
        updateLineQty(lineId, qty) {
            const l = this.activeOrder.lines.find(l => l.id === lineId);
            if (l) {
                const product = this.products.find(p => p.id === l.productId);
                const isService = product && product.type === 'service';
                const restrict = this.config.ubs_restrict_out_of_stock;
                const available = product ? (product.qty_available || 0) : 0;

                if (qty <= 0) {
                    this.showUbsPosV2Notification('Cantidad inválida. Mínimo 1 unit.', 'warning');
                    return;
                }

                if (restrict && !isService && qty > available) {
                    this.showUbsPosV2Notification(`Stock insuficiente: ${available} disponible`, 'warning');
                    return;
                }

                l.qty = qty;
                // Si el precio no fue puesto manualmente, recalcular según reglas de volumen
                if (!l.priceManuallySet && product) {
                    const calc = this._calcPrice(product, l.qty, this.activeOrder.pricelistId);
                    l.unitPrice = calc.price;
                    l.hasSpecificRule = calc.isSpecific;
                    if (calc.priceSecondary !== undefined) l.priceSecondary = calc.priceSecondary;
                    if (calc.priceThird !== undefined) l.priceThird = calc.priceThird;
                    // Force isNacional update
                    const pl = this.activePricelist;
                    const plIsNac = pl && (pl.name || '').toLowerCase().includes('nacional');
                    l.isNacional = Boolean(plIsNac && product.is_nacional_price);
                }
            }
        },
        updateLinePrice(lineId, p) {
            const l = this.activeOrder.lines.find(l => l.id === lineId);
            if (l) {
                l.unitPrice = p;
                l.priceManuallySet = true; // Marcar como manual para que no se cambie solo al variar cantidad
            }
        },
        updateLineDiscount(lineId, d) {
            const l = this.activeOrder.lines.find(l => l.id === lineId);
            if (l) l.discount = Math.min(100, Math.max(0, parseFloat(d) || 0));
        },
        clearUbsPosV2Cart() {
            this.activeOrder.lines = []; this.activeOrder.payments = [];
            this.activeOrder.partnerId = null; this.activeOrder.partnerName = 'Consumidor Final';
            this.ui.selectedLineId = null; this.ui.paymentPanelOpen = false;
        },
        setPartner(partner) {
            const o = this.activeOrder;
            if (!partner) { o.partnerId = null; o.partnerName = 'Consumidor Final'; o.partnerPoints = 0; }
            else { o.partnerId = partner.id; o.partnerName = partner.name; o.partnerPoints = Math.round(partner.ubs_loyalty_points || 0); }
            this.ui.customerDropdownOpen = false; this.ui.customerSearchQuery = '';
        },
        async createPartner(vals) {
            try {
                const r = await MegaPos.rpc('pos.session', 'ubs_create_partner', [this._sessionId], { vals });
                const partner = r.data || r;
                this.partners.push(partner); this.setPartner(partner);
                this.showUbsPosV2Notification(`Cliente "${partner.name}" creado.`, 'success');
                return partner;
            } catch (e) { this.showUbsPosV2Notification(e.message, 'error'); throw e; }
        },
        setCurrency(type) {
            this.activeOrder.currentCurrency = type;
        },
        setPricelist(plId) {
            this.activeOrder.pricelistId = plId;
            // Recalcular todos los precios que no son manuales
            this.activeOrder.lines.forEach(l => {
                if (!l.priceManuallySet) {
                    const product = this.products.find(p => p.id === l.productId);
                    if (product) {
                        l.unitPrice = this._calcPrice(product, l.qty, plId);
                    }
                }
            });
        },
        addPayment(method, amount, reference = '') {
            // Detectar si el método es de moneda secundaria o tercera
            const isSecCurr = this.hasSecondary && method.currency_id === this.config.secondary_currency_id;
            const isThirdCurr = this.hasThird && method.currency_id === this.config.third_currency_id;
            const sym = isSecCurr ? this.secSym : isThirdCurr ? this.thirdSym : this.baseSym;
            this.activeOrder.payments.push({
                id: makeLineId(),
                methodId: method.id,
                methodName: method.name,
                amount: parseFloat(amount) || 0,
                currency: sym,
                isSecondary: isSecCurr,
                isThird: isThirdCurr,
                reference,
            });
        },
        removePayment(pId) { this.activeOrder.payments = this.activeOrder.payments.filter(p => p.id !== pId); },
        async validateAndSubmit() {
            if (!this.canValidateOrder) { this.showUbsPosV2Notification('El carrito está vacío.', 'error'); return null; }
            const o = this.activeOrder;
            // Convertir cada pago a moneda base para el backend
            const toBase = (p) => {
                if (p.isSecondary && this.secRate) return p.amount / this.secRate;
                if (p.isThird && this.thirdRate) return p.amount / this.thirdRate;
                return p.amount;
            };
            const uuid = `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
            const orderData = {
                uuid: uuid,
                id: uuid,
                session_id: this._sessionId,
                access_token: uuid,
                partner_id: o.partnerId || false,
                pricelist_id: o.pricelistId || false,
                amount_total: this.cartTotal,
                amount_paid: this.amountPaid,
                amount_tax: this.amountTax,
                amount_return: this.change,
                to_invoice: true, // Forzado para generar siempre factura y cuenta por cobrar
                is_refund: o.lines.some(l => l.qty < 0),
                ubs_loyalty_points_earned: 0,
                ubs_loyalty_points_spent: o.loyaltyPointsSpent || 0,
                lines: o.lines.map(l => {
                    const subtotal = l.qty * l.unitPrice * (1 - (l.discount || 0) / 100);
                    return [0, 0, {
                        product_id: l.productId,
                        qty: l.qty,
                        price_unit: l.unitPrice,
                        discount: l.discount,
                        tax_ids: [[6, 0, l.taxIds || []]],
                        price_subtotal: subtotal,
                        price_subtotal_incl: subtotal, // Odoo calculará el tax final si es necesario
                        refunded_orderline_id: l.refunded_orderline_id || false,
                    }];
                }),
                payment_ids: o.payments.map(p => [0, 0, {
                    payment_method_id: p.methodId,
                    amount: toBase(p),
                    name: new Date().toISOString(),
                }]),
            };
            try {
                const r = await validateOrder(this._sessionId, orderData);
                if (r.error) { this.showUbsPosV2Notification(r.error, 'error'); return null; }
                if (o.portalOrderId) {
                    try {
                        await window.MegaPos.sessionRpc(this._sessionId, 'ubs_delete_portal_order', { order_id: o.portalOrderId });
                        console.log('[UBS MEGA POS] Pedido del portal eliminado:', o.portalOrderId);
                    } catch (e) {
                        console.error('[UBS MEGA POS] Error eliminando pedido del portal:', e);
                    }
                }
                this.showUbsPosV2Notification('¡Venta procesada!', 'success', '✅ Listo');
                const ret = { change: this.change };
                this.clearUbsPosV2Cart(); return ret;
            } catch (e) {
                if (e.isNetworkError) {
                    this._queueOrder(orderData);
                    this.showUbsPosV2Notification('Venta guardada localmente (Offline)', 'warning', '☁️ Pendiente');
                    const ret = { change: this.change };
                    this.clearUbsPosV2Cart(); return ret;
                }
                this.showUbsPosV2Notification(e.message, 'error'); return null;
            }
        },
        async createDraftOrder() {
            const o = this.activeOrder;
            if (!o.partnerId) {
                this.showUbsPosV2Notification('Seleccione un cliente para guardar', 'error');
                return false;
            }
            const lines = o.lines.map(l => ({
                product_id: l.productId,
                qty: l.qty,
                price_unit: l.unitPrice,
                discount: l.discount,
            }));
            try {
                const res = await window.MegaPos.sessionRpc(this._sessionId, 'ubs_create_draft_order', {
                    partner_id: o.partnerId,
                    lines: lines,
                });
                if (res.error) {
                    this.showUbsPosV2Notification(res.error, 'error');
                    return false;
                }
                this.clearUbsPosV2Cart();
                this.showUbsPosV2Notification('¡Orden apartada!', 'success');
                return true;
            } catch (e) {
                this.showUbsPosV2Notification(e.message, 'error');
                return false;
            }
        },

        _queueOrder(orderData) {
            const pending = JSON.parse(localStorage.getItem('ubs_pos_pending_orders') || '[]');
            pending.push(orderData);
            localStorage.setItem('ubs_pos_pending_orders', JSON.stringify(pending));
            this.ui.pendingOrdersCount = pending.length;
        },

        async syncOfflineOrders() {
            if (this._syncing) return;
            this._syncing = true;

            let pending = JSON.parse(localStorage.getItem('ubs_pos_pending_orders') || '[]');
            if (!pending.length) { this._syncing = false; return; }

            console.log(`[UBS MEGA POS] Intentando sincronizar ${pending.length} pedidos...`);
            const successfulIds = [];

            for (const order of pending) {
                try {
                    const r = await validateOrder(this._sessionId, order);
                    if (!r.error) successfulIds.push(order.id);
                } catch (e) {
                    console.warn('[UBS MEGA POS] Fallo al sincronizar pedido individual:', e.message);
                    if (e.isNetworkError) break; // Seguir offline
                }
            }

            if (successfulIds.length > 0) {
                pending = pending.filter(o => !successfulIds.includes(o.id));
                localStorage.setItem('ubs_pos_pending_orders', JSON.stringify(pending));
                this.ui.pendingOrdersCount = pending.length;
                this.showUbsPosV2Notification(`${successfulIds.length} pedidos sincronizados`, 'success', '✨ Sincronizado');
            }

            this._syncing = false;
        },
        async importPortalOrder(po) {
            const o = this.activeOrder;
            const target = o.lines.length ? (this.addOrder(), this.activeOrder) : o;
            target.portalOrderId = po.id;
            for (const l of po.lines || []) { const p = this.products.find(x => x.id === l.product_id); if (p) this.addToUbsPosV2Cart(p, l.qty, l.price_unit); }
            if (po.partner_id) {
                let pr = this.partners.find(x => x.id === po.partner_id);
                if (!pr) {
                    try {
                        const r = await MegaPos.rpc('pos.session', 'ubs_get_partner_info', [this._sessionId], { partner_id: po.partner_id });
                        if (r && !r.error) {
                            pr = r.data || r;
                            this.partners.push(pr);
                            console.log('[importPortalOrder] Socio recuperado del servidor:', pr);
                        }
                    } catch (e) {
                        console.error('[importPortalOrder] Error recuperando socio:', e);
                    }
                }
                if (pr) this.setPartner(pr);
            }
            this.showUbsPosV2Notification(`Pedido "${po.name}" importado`, 'info');
        },
        async openSession(cash, cashSec, cashThird) {
            try {
                const r = await MegaPos.rpc('pos.session', 'ubs_open_session', [this._sessionId], {
                    opening_balance: parseFloat(cash) || 0,
                    opening_balance_sec: parseFloat(cashSec) || 0,
                    opening_balance_third: parseFloat(cashThird) || 0
                });
                if (r.success || r.data?.success) { this.cashControl.state = 'opened'; this.session.state = 'opened'; }
                return r;
            } catch (e) { this.showUbsPosV2Notification(e.message, 'error'); return null; }
        },
        async closeSession(cash, cashSec, cashThird, notes) {
            try {
                const r = await MegaPos.rpc('pos.session', 'ubs_close_session_details', [this._sessionId], {
                    closing_cash: parseFloat(cash) || 0,
                    closing_cash_secondary: parseFloat(cashSec) || 0,
                    closing_cash_third: parseFloat(cashThird) || 0,
                    notes
                });
                const res = r.data || r;
                if (res.success) {
                    if (res.whatsapp_url) {
                        window.open(res.whatsapp_url, '_blank');
                    }
                    this.showUbsPosV2Notification('Sesión cerrada. Redirigiendo...', 'success');
                    setTimeout(() => window.location.href = '/odoo/point-of-sale', 2000);
                } else if (res.error) {
                    this.showUbsPosV2Notification(res.error, 'error');
                }
                return res;
            } catch (e) {
                this.showUbsPosV2Notification(e.message, 'error');
                return { error: e.message };
            }
        },

        redeemPoints(points, productId = null) {
            const partner = this.partners.find(p => p.id === this.activeOrder.partnerId);
            if (!partner) return;

            const mode = this.config.ubs_loyalty_reward_mode || 'global';

            const doRedeem = () => {
                if (mode === 'global') {
                    if (!points || points <= 0 || points > this.activeOrder.partnerPoints) return;
                    const discountValue = points * (this.config.ubs_loyalty_currency_per_point || 0);
                    if (discountValue <= 0) {
                        this.showUbsPosV2Notification('La conversión de puntos da 0 monto base. Revisa la configuración del Backend.', 'warning');
                        return;
                    }

                    const discountProduct = this.products.find(p => p.id === this.config.ubs_discount_product_id);
                    if (!discountProduct) {
                        this.showUbsPosV2Notification('Falta configurar un producto para el descuento global en los Ajustes.', 'error');
                        return;
                    }

                    // Añadir línea negativa en el carrito
                    this.addToUbsPosV2Cart(discountProduct, 1, -discountValue);
                    this.activeOrder.loyaltyPointsSpent += points;
                    this.activeOrder.partnerPoints -= points; // Restar los puntos de la UI actual
                    this.showUbsPosV2Notification(`Canjeados ${points} pts por un descuento de ${this.formatCurrency(-discountValue, this.baseSym)}`, 'success', '💸 Puntos Usados');

                } else if (mode === 'products') {
                    if (!productId) return;
                    const productToRedeem = this.products.find(p => p.id === productId);
                    if (!productToRedeem) {
                        this.showUbsPosV2Notification('Producto no encontrado.', 'error');
                        return;
                    }

                    // Cuántos puntos cuesta? Se calcula dividiendo el precio del producto entre el valor del punto
                    const pointValue = this.config.ubs_loyalty_currency_per_point || 0;
                    if (pointValue <= 0) {
                        this.showUbsPosV2Notification('El valor del punto es 0. Revise la configuración.', 'error');
                        return;
                    }

                    const pointsNeeded = Math.ceil(productToRedeem.lst_price / pointValue);

                    if (pointsNeeded > this.activeOrder.partnerPoints) {
                        this.showUbsPosV2Notification(`Necesitas ${pointsNeeded} puntos para canjear este producto.`, 'warning');
                        return;
                    }

                    // Añadir producto regalado al carrito (precio 0 o equivalente a -precio para balancear, optaremos por darlo a precio 0)
                    this.addToUbsPosV2Cart(productToRedeem, 1, 0);

                    this.activeOrder.loyaltyPointsSpent += pointsNeeded;
                    this.activeOrder.partnerPoints -= pointsNeeded;
                    this.showUbsPosV2Notification(`Producto "${productToRedeem.name}" canjeado por ${pointsNeeded} pts`, 'success', '🎁 Regalo Canjeado');
                }
            };

            if (this.config.ubs_loyalty_password) {
                this.askPassword(this.config.ubs_loyalty_password, doRedeem);
            } else {
                doRedeem();
            }
        },
        askPassword(expected, onSuccess) { this.ui._pwExpected = expected; this.ui._pwOnSuccess = onSuccess; this.ui._pwModalOpen = true; },
        showUbsPosV2Notification(message, type = 'info', title = '') {
            this.ui.notification = { message, type, title, ts: Date.now() };
            setTimeout(() => { this.ui.notification = null; }, type === 'error' ? 5000 : 3500);
        },
        toggleDarkMode() { const d = document.documentElement.classList.toggle('dark'); localStorage.setItem('mp_theme', d ? 'dark' : 'light'); },
        loadRefundOrder(orig, lines) {
            this.addOrder();
            const o = this.activeOrder;
            if (orig.partner_id) { const p = this.partners.find(x => x.id === orig.partner_id); if (p) { o.partnerId = p.id; o.partnerName = p.name; } }
            for (const l of lines) { o.lines.push({ id: makeLineId(), productId: l.product_id, name: l.product_name, unitPrice: l.price_unit, qty: -Math.abs(l.qty_to_refund || l.qty), discount: l.discount || 0, taxIds: l.tax_ids || [], refunded_orderline_id: l.id, note: `DEVOL:${orig.ref || ''}` }); }
        },
        formatCurrency(amount, symbol) {
            return formatCurrency(amount, symbol !== undefined && symbol !== null ? symbol : this.baseSym);
        },
    });

    // Auto-Sincronización cada 30 segundos si hay pendientes o estamos offline
    setInterval(() => {
        if (posStore.ui.pendingOrdersCount > 0 || posStore.ui.isOffline) {
            posStore.syncOfflineOrders();
        }
    }, 30000);

    window.MegaPos.posStore = posStore;
    window.MegaPos.sessionRpc = sessionRpc;
    window.MegaPos.validateOrder = validateOrder;
    window.MegaPos.syncSession = syncSession;
})();
