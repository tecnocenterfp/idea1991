/** @odoo-module */
import { reactive } from "@odoo/owl";
import { syncSession, validateOrder, rpcRaw } from "./utils/rpc";
import { toSecondary, toBase } from "./utils/currency";

/**
 * pos_store.js — Central reactive store for the UBS POS Interface SPA.
 *
 * Provides offline-first state management.
 * All currency conversions happen here or in currency.js — never inside components.
 */
export const posStore = reactive({
    // ─── State ──────────────────────────────────────────────────────────────
    ready: false,
    loading: true,
    error: null,
    darkMode: false,

    /** Session and config data from backend */
    session: null,
    config: null,

    /** Arrays loaded on init */
    products: [],
    partners: [],
    pricelists: [],
    pricelistItems: [],
    paymentMethods: [],
    taxes: [],

    /** Multi-order state */
    orders: [], // Array of { id, cart: { lines, payments, partner, pricelistId, name } }
    selectedOrderIndex: 0,
    isSubmitting: false,

    /** Currency shorthand (set during init) */
    baseSym: 'Bs.',
    secSym: '$',
    secRate: 0,
    hasSecondary: false,

    /** UI state */
    ui: {
        searchText: '',
        selectedCategory: null,
        paymentPanelOpen: false,
        customerScreenOpen: false,
        numpadTarget: null,   // 'qty' | 'price' | 'discount' | 'payment'
        numpadValue: '',
        selectedLineId: null, // For discount/qty edits via numpad
        currentPaymentMethod: null,
        reportOpen: false,
        refundModalOpen: false,
        selectedProduct: null, // For quantity/pricelist prompt
        passwordModal: {
            isOpen: false,
            onConfirm: null,
            error: null,
        },
        notification: null, // { type: 'success'|'error'|'info', title: '', message: '' }
        portalModalOpen: false,
        stockModalOpen: false,
        changeModal: {
            isOpen: false,
            change: 0,
            selectedMethodId: null,
            reference: '',
            onConfirm: null,
        },
        confirmModal: {
            isOpen: false,
            title: '',
            message: '',
            onConfirm: null,
        },
        mobileTab: 'catalog', // 'catalog' | 'cart'
        actionMenuOpen: false,
    },

    /** Cash Control state */
    cashControl: {
        state: 'closed', // 'opening_control', 'opened', 'closing_control'
        users: [],
        defaultOpeningCash: 0,
        currentUserId: null,
    },

    _nextLineId: 1,
    _nextPaymentId: 1,
    _nextOrderId: 1,
    _startDate: null,

    get activeOrder() {
        return this.orders[this.selectedOrderIndex];
    },

    get cart() {
        return this.activeOrder ? this.activeOrder.cart : null;
    },

    showNotification(message, type = 'info', title = null) {
        this.ui.notification = { type, message, title };

        // Auto-redirect if session is closed
        if (type === 'error' && (message.toLowerCase().includes('cerrada') || message.toLowerCase().includes('closed'))) {
            setTimeout(() => {
                if (window.location.pathname.includes('/pos/ui_interface/')) {
                    window.location.href = '/odoo/point-of-sale';
                }
            }, 3000);
        }
    },

    askConfirmation(title, message, onConfirm) {
        this.ui.confirmModal = {
            isOpen: true,
            title,
            message,
            onConfirm,
        };
    },


    // ─── Initialization ──────────────────────────────────────────────────────
    addFirstSearchResultToCart() {
        if (this.filteredProducts.length === 1) {
            this.addToCart(this.filteredProducts[0]);
            this.ui.searchText = '';
            return true;
        }
        return false;
    },

    async init(configId, sessionId) {
        this._startDate = Date.now();
        console.log('!!! [posStore] VERSIÓN 2.5 CARGADA - Diagnostic log');
        console.log('[posStore] Config Protection:', this.config?.ubs_protect_deletion);
        console.log('[posStore] Init. Instance:', this._startDate);

        this.loading = true;
        this.error = null;
        try {
            console.log(`[posStore] Initiating GLOBAL sync for sessionId: ${sessionId}`);
            const data = await syncSession(sessionId);
            console.log('[posStore] Sync data received. Companies allowed:', data.session.company_id);
            this.session = data.session;
            this.config = data.config;
            this.products = data.products;
            this.paymentMethods = data.payment_methods;
            this.partners = data.partners || [];
            this.pricelists = data.pricelists || [];
            this.pricelistItems = data.pricelist_items || [];
            this.taxes = data.taxes || [];

            // Process Cash Control Data
            if (data.cash_data) {
                this.cashControl.state = data.cash_data.state;
                this.cashControl.users = data.cash_data.users || [];
                this.cashControl.defaultOpeningCash = data.cash_data.default_opening_cash || 0;
                this.cashControl.currentUserId = data.cash_data.current_user_id; // Current Odoo user
            } else {
                // Fallback if backend not sending cash_data yet
                this.cashControl.state = 'opened';
            }

            // Multi-order Init: Start with one blank order
            this.orders = [];
            this.addOrder();

            // Set currency shortcuts
            this.baseSym = data.config.currency_symbol || 'Bs.';
            this.secSym = data.config.secondary_currency_symbol || '$';
            this.secRate = data.config.secondary_rate || 0;
            this.hasSecondary = !!data.config.secondary_currency_id;
            console.log('[posStore] Config loaded. ubs_credit_password:', this.config.ubs_credit_password);

            // Restore dark mode preference
            const savedTheme = localStorage.getItem('ubs_pos_dark_mode');
            this.darkMode = savedTheme === '1';
            this._applyTheme();

            this.ready = true;
            console.log('[posStore] Ready. Orders initialized.');
        } catch (e) {
            this.error = `Error al cargar sesión: ${e.message}`;
            console.error(this.error);
        } finally {
            this.loading = false;
        }
    },

    setMobileTab(tab) {
        this.ui.mobileTab = tab;
    },

    // ─── Multi-Order Management ──────────────────────────────────────────────
    addOrder() {
        const id = this._nextOrderId++;
        const name = `Ticket ${id}`;

        const newOrder = {
            id,
            cart: {
                name,
                lines: [],
                payments: [],
                partner: null,
                pricelistId: this.config?.pricelist_id || (this.pricelists[0] ? this.pricelists[0].id : null),
                isInitialized: true,
                currentPaymentType: 'base',
            }
        };

        this.orders.push(newOrder);
        this.selectedOrderIndex = this.orders.length - 1;
        console.log('[posStore] New order added:', name);
    },

    loadRefundOrder(originalOrder, linesToRefund) {
        // Create new order for the refund
        this.addOrder();
        const order = this.activeOrder;
        order.cart.name = `Devol. ${originalOrder.ref}`;
        order.cart.partner = this.partners.find(p => p.id === originalOrder.partner_id) || null;
        order.cart.pricelistId = originalOrder.pricelist_id;
        order.cart.refundedOrderId = originalOrder.id;
        order.cart.isInitialized = true;

        for (const line of linesToRefund) {
            const product = this.products.find(p => p.id === line.product_id);
            if (!product) continue;

            // Load as negative quantity
            this.addToCart(product, -line.qty);

            // Adjust price to match original (in case it changed)
            const addedLine = order.cart.lines[order.cart.lines.length - 1];
            if (addedLine) {
                addedLine.unitPrice = line.price_unit;
                addedLine.discount = line.discount;
                // Note: taxes and other logic are handled by addToCart/sync
            }
        }

        console.log('[posStore] Refund loaded for order:', originalOrder.ref);
    },

    selectOrder(index) {
        if (index >= 0 && index < this.orders.length) {
            this.selectedOrderIndex = index;
            // When switching orders, we might need to reset some UI states
            this.ui.selectedLineId = null;
        }
    },

    removeOrder(index) {
        if (this.orders.length <= 1) {
            // Can't remove the last order, just clear it
            this.clearCart();
            return;
        }

        this.orders.splice(index, 1);

        // Adjust selected index
        if (this.selectedOrderIndex >= this.orders.length) {
            this.selectedOrderIndex = this.orders.length - 1;
        }
    },

    // ─── Cash Control Actions ────────────────────────────────────────────────
    async openSession(openingBalance, openingBalanceSec = 0) {
        console.log('[posStore] openSession called with balance:', openingBalance, 'and sec:', openingBalanceSec);
        try {
            const result = await rpcRaw('ubs_open_session', {
                session_id: this.session.id,
                opening_balance: openingBalance,
                opening_balance_sec: openingBalanceSec
            });
            console.log('[posStore] ubs_open_session backend result:', result);
            if (result.success) {
                this.cashControl.state = result.state; // should be 'opened'
                // Refresh session data if needed, or just proceed
                return result;
            } else {
                return { error: result.error || 'Unknown error' };
            }
        } catch (e) {
            console.error('[posStore] openSession error:', e);
            return { error: e.message };
        }
    },

    async cashMove(amount, reason, type) {
        console.log('[posStore] cashMove:', type, amount, reason);
        try {
            const result = await rpcRaw('ubs_cash_move', {
                session_id: this.session.id,
                amount: amount,
                reason: reason,
                move_type: type
            });
            return result;
        } catch (e) {
            console.error('[posStore] cashMove error:', e);
            return { error: e.message };
        }
    },

    // ─── Formatting ─────────────────────────────────────────────────────────
    formatCurrency(amount, currencyType = 'base') {
        const value = parseFloat(amount) || 0;
        const symbol = currencyType === 'base' ? this.baseSym : this.secSym;

        // Basic formatting: 2 decimals + symbol
        // For more complex formatting (thousand separators), we might need Intl.NumberFormat
        const formatted = new Intl.NumberFormat('es-VE', {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2,
        }).format(value);

        return `${formatted} ${symbol}`;
    },

    get partner() {
        return this.cart.partner;
    },

    setPartner(partner) {
        this.cart.partner = partner;
        console.log('[posStore] Set partner:', partner?.name);

        // Auto-switch pricelist if partner has a specific one
        if (partner && partner.property_product_pricelist) {
            this.setPricelist(partner.property_product_pricelist[0]);
        }
    },

    async archivePartner(partnerId) {
        try {
            await rpcRaw('ubs_archive_partner', {
                session_id: this.session.id,
                partner_id: partnerId
            });
            // Update local list
            this.partners = this.partners.filter(p => p.id !== partnerId);
        } catch (e) {
            console.error('[posStore] Error archiving partner:', e);
            throw e;
        }
    },

    async createPartner(partnerData) {
        try {
            const partner = await rpcRaw('ubs_create_partner', {
                session_id: this.session.id, // Implicit in rpcRaw but good to be explicit
                vals: {
                    name: partnerData.name,
                    phone: partnerData.phone,
                    email: partnerData.email,
                    universal_id_type: partnerData.idType,
                    universal_id_number: partnerData.idNumber,
                }
            });
            if (partner) {
                this.partners.unshift(partner); // Add to local list
                this.setPartner(partner);      // Select for current order
                return partner.id;
            }
        } catch (e) {
            console.error('[posStore] Error creating partner:', e);
            throw e;
        }
    },

    setPricelist(id) {
        this.cart.pricelistId = id;
        const pl = this.pricelists.find(p => p.id === id);
        this.cart.pricelistName = pl ? pl.name : "";
        console.log('[posStore] Set pricelist:', id, this.cart.pricelistName);
        this._recomputeCartPrices();
    },

    _recomputeCartPrices() {
        const pl = this.pricelists.find(p => p.id === this.cart.pricelistId);
        const plName = pl ? pl.name : "";
        for (const line of this.cart.lines) {
            line.unitPrice = this._calculateProductPrice(line.product, line.qty);
            line.pricelistName = plName;
        }
    },

    // ─── Cart Operations ─────────────────────────────────────────────────────
    addToCart(product, qty = 1, pricelistId = null) {
        console.log(`[posStore] addToCart on instance ${this._startDate}. Current lines: ${this.cart.lines.length}`);

        const isRefund = !!this.cart.refundedOrderId;

        // 🔴 Negative quantity block (Only allowed for refunds)
        if (qty < 0 && !isRefund) {
            this.showNotification('No se permiten cantidades negativas en ventas normales.', 'error', 'Error de Cantidad');
            console.warn(`[posStore] Blocked negative quantity for ${product.name}.`);
            return;
        }

        // 🟢 Stock restriction
        // In Odoo, 'product' = Storable, 'consu' = Consumable, 'service' = Service
        // We want to restrict both Storable and Consumable if the config is active, but NEVER restrict Services.
        const isStorableOrConsumable = product.type === 'product' || product.type === 'consu';
        const isDiscount = product.id === this.config.ubs_discount_product_id;

        console.log(`[posStore] Stock Check for ${product.name}:
            Config Restrict: ${this.config.ubs_restrict_out_of_stock}
            Is Refund: ${isRefund}
            Is Restrictable Type (type: ${product.type}): ${isStorableOrConsumable}
            Is Discount: ${isDiscount}
            Available Qty: ${product.qty_available}
        `);

        if (this.config.ubs_restrict_out_of_stock && !isRefund && isStorableOrConsumable && !isDiscount) {
            const inCartQty = this.cart.lines
                .filter(l => l.product.id === product.id && !l.hasDiscount)
                .reduce((sum, l) => sum + l.qty, 0);

            const totalQty = inCartQty + qty;
            const available = product.qty_available || 0;

            if (totalQty > available) {
                this.showNotification(
                    `Stock insuficiente para "${product.name}". Disponible: ${available}, En carrito: ${inCartQty}`,
                    'error',
                    'Sin Stock'
                );
                console.warn(`[posStore] Blocked adding ${product.name} due to insufficient stock.`);
                return;
            }
        }

        const plId = pricelistId || this.cart.pricelistId;
        const price = this._calculateProductPrice(product, qty, plId);

        // 🔴 Zero-price restriction
        if (price <= 0.001) {
            this.showNotification(`No se puede agregar "${product.name}" porque su precio es $0.00. Por favor, verifique el precio o la lista de precios.`, 'error', 'Precio no Válido');
            console.warn(`[posStore] Blocked product ${product.name} due to zero price.`);
            return;
        }

        // Check if product already in cart → merge
        const existing = this.cart.lines.find(
            l => l.product.id === product.id && !l.hasDiscount
        );
        if (existing) {
            console.log(' -> Updating existing line', existing.id);
            existing.qty += qty;
            existing.unitPrice = this._calculateProductPrice(product, existing.qty, plId);
            return existing;
        } else {
            const pl = this.pricelists.find(p => p.id === plId);
            const newLine = {
                id: this._nextLineId++,
                product,
                qty,
                unitPrice: price,
                pricelistName: pl ? pl.name : "",
                discount: 0,
                // 🛡️ SECURITY: Filter cross-company taxes
                // Only attach tax IDs that belong to the current company (loaded in this.taxes)
                taxIds: product.taxes_id ? product.taxes_id.filter(tid => this.taxes.some(t => t.id === tid)) : [],
                hasCustomPrice: false,
                hasDiscount: false,
            };
            console.log(' -> Pushing new line', newLine);
            this.cart.lines.push(newLine);
            return newLine;
        }
    },

    updateLineDiscount(lineId, discount) {
        const line = this.cart.lines.find(l => l.id === lineId);
        if (line) {
            line.discount = discount;
            line.hasDiscount = discount > 0;
        }
    },

    _calculateProductPrice(product, qty, pricelistId = null) {
        const plId = pricelistId || this.cart.pricelistId;
        if (!plId) return product.lst_price;

        const pricelistItems = this.pricelistItems.filter(
            item => item.pricelist_id[0] === plId
        );

        // Sort items by priority: product_id > product_tmpl_id > categ_id > global
        // and by min_quantity desc
        const sortedItems = pricelistItems.sort((a, b) => {
            const getScore = (item) => {
                let score = 0;
                if (item.product_id) score += 1000;
                if (item.product_tmpl_id) score += 500;
                if (item.categ_id) score += 100;
                return score;
            };
            return getScore(b) - getScore(a) || (b.min_quantity - a.min_quantity);
        });

        const matchingItem = sortedItems.find(item => {
            const matchesProduct = !item.product_id || item.product_id[0] === product.id;

            // Extract tmpl_id from product robustly
            const prodTmplId = Array.isArray(product.product_tmpl_id) ? product.product_tmpl_id[0] : product.product_tmpl_id;
            const matchesTemplate = !item.product_tmpl_id || (prodTmplId && item.product_tmpl_id[0] === prodTmplId);

            // Ensure pos_categ_ids parsing
            const prodCategs = Array.isArray(product.pos_categ_ids) ? product.pos_categ_ids : (product.pos_categ_id ? [Array.isArray(product.pos_categ_id) ? product.pos_categ_id[0] : product.pos_categ_id] : []);
            const matchesCateg = !item.categ_id || prodCategs.includes(item.categ_id[0]);

            const matchesQty = qty >= item.min_quantity;

            return matchesProduct && matchesTemplate && matchesCateg && matchesQty;
        });

        if (!matchingItem) return product.lst_price;

        if (matchingItem.fixed_price) {
            return matchingItem.fixed_price;
        } else if (matchingItem.percent_price) {
            return product.lst_price * (1 - matchingItem.percent_price / 100);
        } else if (matchingItem.base === 'list_price') {
            // Formula: base * (1 - discount) + surcharge
            let price = product.lst_price;
            price = price * (1 - matchingItem.price_discount / 100);
            price += matchingItem.price_surcharge;
            return price;
        }

        return product.lst_price;
    },

    // ─── Utility ─────────────────────────────────────────────────────────────
    async rpc(method, params = {}) {
        return rpcRaw(method, {
            ...params,
            session_id: this.session?.id,
        });
    },

    askPassword(expectedPassword, callback) {
        if (!expectedPassword) {
            callback();
            return;
        }

        this.ui.passwordModal.isOpen = true;
        this.ui.passwordModal.error = null;
        console.log('[posStore] askPassword showing modal for pwd:', expectedPassword);
        this.ui.passwordModal.onConfirm = (pwd) => {
            if (pwd === expectedPassword) {
                this.ui.passwordModal.isOpen = false;
                callback();
            } else {
                this.ui.passwordModal.error = "Clave incorrecta";
            }
        };
    },

    async verifyPin(userId, pin) {
        try {
            const res = await this.rpc('ubs_verify_pin', {
                user_id: userId,
                pin: pin,
            });
            return res;
        } catch (e) {
            console.error('[posStore] verifyPin error:', e);
            return { success: false, error: e.message };
        }
    },

    removeLine(lineId) {
        const doRemove = () => {
            this.cart.lines = this.cart.lines.filter(l => l.id !== lineId);
            if (this.ui.selectedLineId === lineId) {
                this.ui.selectedLineId = null;
            }
        };

        if (this.config.ubs_protect_deletion) {
            this.askPassword(this.config.ubs_delete_password, doRemove);
        } else {
            doRemove();
        }
    },

    updateLineQty(lineId, qty) {
        const line = this.cart.lines.find(l => l.id === lineId);
        if (!line) return;

        const isRefund = !!this.cart.refundedOrderId;

        // 🔴 Negative quantity block
        if (qty < 0 && !isRefund) {
            this.showNotification('No se permiten cantidades negativas en ventas normales.', 'error', 'Error de Cantidad');
            console.warn(`[posStore] updateLineQty: Blocked negative quantity (${qty}) for line ${lineId}.`);
            return;
        }

        // 🟢 Stock restriction (Bypass for adjustments that DECREASE quantity or non-storable)
        const isStorable = line.product.type === 'product';
        const isDiscount = line.product.id === this.config.ubs_discount_product_id;

        if (this.config.ubs_restrict_out_of_stock && !isRefund && qty > line.qty && isStorable && !isDiscount) {
            const inCartQtyOtherLines = this.cart.lines
                .filter(l => l.id !== lineId && l.product.id === line.product.id && !l.hasDiscount)
                .reduce((sum, l) => sum + l.qty, 0);

            const totalQty = inCartQtyOtherLines + qty;
            const available = line.product.qty_available || 0;

            if (totalQty > available) {
                this.showNotification(
                    `Stock insuficiente para "${line.product.name}". Disponible: ${available}`,
                    'error',
                    'Sin Stock'
                );
                return;
            }
        }

        if (qty === 0) {
            this.removeLine(lineId);
        } else {
            line.qty = qty;
            // Corregir: Recalcular precio automáticamente al cambiar cantidad en el carrito (reglas por volumen)
            const plId = this.cart.pricelistId;
            line.unitPrice = this._calculateProductPrice(line.product, qty, plId);
        }
    },

    updateLinePrice(lineId, price) {
        const line = this.cart.lines.find(l => l.id === lineId);
        if (!line) return;

        if (price < 0) {
            this.showNotification('El precio no puede ser negativo.', 'error', 'Error de Precio');
            return;
        }

        line.unitPrice = price;
    },

    clearCart() {
        if (!this.cart) return;
        this.cart.lines = [];
        this.cart.payments = [];
        this.cart.partner = null;
        this.cart.refundedOrderId = null; // 🔴 Critical fix: Reset refund state
        this.cart.isInitialized = false; // Redirect to Welcome/Customer Selection
    },

    // ─── Payment Operations ───────────────────────────────────────────────────
    addPayment(method, amountBase, amountSec = null, reference = '') {
        this.cart.payments.push({
            id: this._nextPaymentId++,
            method,
            amount: amountBase,
            amountSec: amountSec,
            reference: reference,
        });
    },

    removePayment(paymentId) {
        this.cart.payments = this.cart.payments.filter(p => p.id !== paymentId);
    },

    // ─── Computed Totals ──────────────────────────────────────────────────────
    get cartSubtotal() {
        return this.cart.lines.reduce((sum, l) => {
            let baseTotal = l.unitPrice * l.qty * (1 - (l.discount / 100));
            // Extract taxes if price_include
            let taxTotal = 0;
            if (l.product.taxes_id && l.product.taxes_id.length > 0) {
                for (let taxId of l.product.taxes_id) {
                    const t = this.taxes.find(tx => tx.id === taxId);
                    if (t && t.price_include && t.amount_type === 'percent') {
                        // Value = baseTotal / (1 + amount/100)
                        const rawBase = baseTotal / (1 + (t.amount / 100));
                        taxTotal += baseTotal - rawBase;
                    }
                }
                baseTotal -= taxTotal; // reduce base if included
            }
            return sum + baseTotal;
        }, 0);
    },

    get amountTax() {
        return this.cart.lines.reduce((sum, l) => {
            let baseTotal = l.unitPrice * l.qty * (1 - (l.discount / 100));
            let lineTax = 0;
            if (l.product.taxes_id && l.product.taxes_id.length > 0) {
                for (let taxId of l.product.taxes_id) {
                    const t = this.taxes.find(tx => tx.id === taxId);
                    if (t && t.amount_type === 'percent') {
                        if (t.price_include) {
                            const rawBase = baseTotal / (1 + (t.amount / 100));
                            lineTax += baseTotal - rawBase;
                        } else {
                            lineTax += baseTotal * (t.amount / 100);
                        }
                    } else if (t && t.amount_type === 'fixed') {
                        lineTax += t.amount * l.qty;
                    }
                }
            }
            return sum + lineTax;
        }, 0);
    },

    get canValidateOrder() {
        if (!this.cart.lines.length) return false;
        // Block negative sales if not allowed
        if (this.cartTotal < -0.01 && !this.config.ubs_allow_negative_sale) {
            return false;
        }
        return true;
    },

    get cartTotal() {
        return this.cartSubtotal + this.amountTax;
    },

    get cartSubtotalSec() {
        return this.hasSecondary ? toSecondary(this.cartTotal, this.secRate) : 0;
    },

    get amountPaid() {
        return this.cart.payments.reduce((sum, p) => sum + p.amount, 0);
    },

    get remainingDue() {
        return Math.max(0, this.cartTotal - this.amountPaid);
    },

    get remainingDueSec() {
        return this.hasSecondary ? toSecondary(this.remainingDue, this.secRate) : 0;
    },

    get change() {
        return Math.max(0, this.amountPaid - this.cartTotal);
    },

    // ─── Product Filtering ────────────────────────────────────────────────────
    get filteredProducts() {
        const q = this.ui.searchText.toLowerCase().trim();
        return this.products.filter(p => {
            const matchesSearch = !q
                || p.name.toLowerCase().includes(q)
                || (p.barcode || '').includes(q);
            return matchesSearch;
        });
    },

    // ─── Order Validation ─────────────────────────────────────────────────────
    async validateAndSubmit() {
        if (this.isSubmitting) return { error: 'Ya hay una validación en curso' };
        if (!this.cart.lines.length) return { error: 'Carrito vacío' };

        // 🟢 Negative sale restriction (Shared logic)
        if (!this.canValidateOrder) {
            console.error('[posStore] Validation BLOCKED: Negative total not allowed. Total:', this.cartTotal, 'Config:', this.config.ubs_allow_negative_sale);
            return { error: 'No se permiten ventas con monto total negativo. Ajuste el carrito o contacte al administrador.' };
        }

        const due = this.remainingDue;
        if (due > 0.001) {
            // Check if we can allow credit
            if (!this.cart.partner) {
                return { error: 'Pago incompleto. Seleccione un cliente para vender a crédito.' };
            }

            // Basic credit check
            const availableCredit = (this.cart.partner.credit_limit || 0) - (this.cart.partner.credit || 0);
            if (due > availableCredit && this.cart.partner.credit_limit > 0) {
                return { error: `Crédito insuficiente. Límite disponible: ${this.baseSym} ${availableCredit.toFixed(2)}` };
            }

            // Auto-add credit payment if "Crédito" or "Cuenta de cliente" method exists
            const creditKeywords = ['crédito', 'credito', 'cliente', 'account'];
            const creditMethod = this.paymentMethods.find(m =>
                creditKeywords.some(key => m.name.toLowerCase().includes(key))
            );

            if (creditMethod) {
                this.addPayment(creditMethod, due);
            } else {
                return { error: 'No se encontró un método de pago de tipo "Crédito" o "Cliente" configurado para procesar el saldo.' };
            }
        }

        try {
            this.isSubmitting = true;
            const orderData = this._buildOrderPayload();

            // Save portalOrderId before clearing cart to delete it later
            const portalOrderIdToDelete = this.cart.portalOrderId;

            const result = await validateOrder(this.session.id, orderData);
            if (!result.error) {
                // Auto-delete the portal order if it was successfully invoiced
                if (portalOrderIdToDelete) {
                    this.rpc('ubs_delete_portal_order', { params: { order_id: portalOrderIdToDelete } }).catch(e => {
                        console.error('[posStore] Failed to auto-delete portal order:', portalOrderIdToDelete, e);
                    });
                }

                // Success: Remove the order if we have others, otherwise clear it
                const indexToRemove = this.selectedOrderIndex;
                if (this.orders.length > 1) {
                    this.removeOrder(indexToRemove);
                } else {
                    this.clearCart();
                }
                this.isSubmitting = false;
                return { error: null, order_ids: result.order_ids };
            }
            this.isSubmitting = false;
            return result;
        } catch (err) {
            this.isSubmitting = false;
            console.error('[posStore] Validation failed:', err);
            return { error: err.message || 'Error desconocido al validar pedido' };
        }
    },

    async importPortalOrder(portalOrder) {
        console.log('[posStore] Importing portal order:', portalOrder.name);

        // 1. Clear current cart or add to a new one? 
        // For safety, we clear the current cart if it has items, or just fill it.
        if (this.cart.lines.length > 0) {
            this.addOrder();
        }

        const cart = this.cart;
        cart.name = `Portal ${portalOrder.name}`;
        cart.portalOrderId = portalOrder.id; // Track the original ID for post-validation deletion

        // 2. Load Partner
        const partner = this.partners.find(p => p.name === portalOrder.partner_name);
        if (partner) {
            this.setPartner(partner);
        }

        // 3. Load Lines
        for (const logLine of portalOrder.lines) {
            const product = this.products.find(p => p.id === logLine.product_id);
            if (product) {
                this.addToCart(product, logLine.qty);
                // Si el web nos mandó el precio, forzarlo (por si es precio especial portál)
                this.updateLinePrice(this.cart.lines[this.cart.lines.length - 1].id, logLine.price_unit);
            }
        }

        cart.isInitialized = true;
        this.showNotification(`Pedido ${portalOrder.name} importado con éxito`, 'success');

        // 4. Auto-clean: delete portal order from server so it disappears from the queue
        try {
            this.rpc('ubs_delete_portal_order', { params: { order_id: portalOrder.id } });
        } catch (e) {
            console.error("Error intentando borrar pedido importado del portal", e);
        }
    },

    _buildOrderPayload() {
        const now = new Date();
        const timestamp = now.getTime();
        // Generate a unique pos_reference to avoid deadlocks
        const ref = `Order ${this.session.id}-${timestamp}`;
        // Use 'uuid' instead of 'uid' (Odoo 19+ field)
        const uuid = `ubs-${this.session.id}-${timestamp}`;

        const payments = this.cart.payments.map(p => [0, 0, {
            payment_method_id: p.method.id,
            amount: p.amount,
            payment_date: now.toISOString().slice(0, 19).replace('T', ' '),
            is_change: false,
            ubs_reference: p.reference || '',
        }]);

        // Add change line if exists to balance the order (standard Odoo way)
        if (this.change > 0.001) {
            let changeMethod = this.paymentMethods.find(m => m.id === this.ui.changeModal.selectedMethodId);

            // Fallback for unexpected cases (should be selected in modal before this is called)
            if (!changeMethod) {
                changeMethod = this.paymentMethods.find(m => m.name.toLowerCase().includes('efectivo') || m.name.toLowerCase().includes('cash')) || this.paymentMethods[0];
            }

            payments.push([0, 0, {
                payment_method_id: changeMethod.id,
                amount: -this.change,
                payment_date: now.toISOString().slice(0, 19).replace('T', ' '),
                is_change: true,
                ubs_reference: this.ui.changeModal.reference || '',
            }]);
        }

        return {
            name: ref,
            pos_reference: ref,
            uuid: uuid,
            session_id: this.session.id,
            partner_id: this.cart.partner ? this.cart.partner.id : false,
            user_id: this.cashControl.currentUserId || false,
            currency_id: this.config ? this.config.currency_id : false,
            pricelist_id: this.cart.pricelistId || (this.pricelists.length > 0 ? this.pricelists[0].id : false),
            company_id: this.config ? this.config.company_id : false,
            sequence_number: 1,
            date_order: now.toISOString().slice(0, 19).replace('T', ' '),
            fiscal_position_id: false,
            ubs_loyalty_points_spent: this.cart.pointsSpent || 0.0,
            lines: this.cart.lines.map((line, index) => {
                const rawPrice = line.unitPrice * line.qty * (1 - (line.discount / 100));

                let lineTax = 0;
                let subtotal = rawPrice;

                let taxesArray = line.taxIds || line.product.taxes_id || [];
                if (!Array.isArray(taxesArray)) {
                    taxesArray = [taxesArray];
                }

                if (taxesArray.length > 0) {
                    for (let taxId of taxesArray) {
                        const t = this.taxes.find(tx => tx.id === taxId);
                        if (t && t.amount_type === 'percent') {
                            if (t.price_include) {
                                const base = rawPrice / (1 + (t.amount / 100));
                                lineTax += rawPrice - base;
                                subtotal -= (rawPrice - base);
                            } else {
                                lineTax += rawPrice * (t.amount / 100);
                            }
                        } else if (t && t.amount_type === 'fixed') {
                            lineTax += t.amount * line.qty;
                        }
                    }
                }

                return [0, 0, {
                    product_id: line.product.id,
                    qty: line.qty,
                    price_unit: line.unitPrice,
                    discount: line.discount,
                    tax_ids: [[6, 0, taxesArray]],
                    price_subtotal: subtotal,
                    price_subtotal_incl: subtotal + lineTax,
                    name: `${ref} - Line ${index + 1}`,
                    uuid: `${uuid}-line-${index + 1}`,
                    full_product_name: line.product.name,
                    pack_lot_ids: [],
                }];
            }),
            payment_ids: payments,
            amount_total: this.cartTotal,
            amount_tax: this.amountTax,
            amount_paid: this.cartTotal, // Fully paid because we included change line
            amount_return: 0, // Handled within payment_ids
            to_invoice: true,
            refunded_order_id: this.cart.refundedOrderId || false,
        };
    },

    // ─── Session Closing ──────────────────────────────────────────────────────
    async getClosingData() {
        const result = await rpcRaw('ubs_get_closing_data', {
            session_id: this.session.id,
        });
        return result;
    },

    async closeSession(closingCash, notes) {
        try {
            const result = await rpcRaw('ubs_close_session_details', {
                session_id: this.session.id,
                closing_cash: closingCash,
                notes: notes || '',
            });
            return result;
        } catch (e) {
            console.error('[posStore] closeSession error:', e);
            return { error: e.message };
        }
    },

    // ─── Theme ────────────────────────────────────────────────────────────────
    toggleDarkMode() {
        this.darkMode = !this.darkMode;
        localStorage.setItem('ubs_pos_dark_mode', this.darkMode ? '1' : '0');
        this._applyTheme();
    },

    _applyTheme() {
        if (this.darkMode) {
            document.documentElement.classList.add('dark');
        } else {
            document.documentElement.classList.remove('dark');
        }
    },
});
