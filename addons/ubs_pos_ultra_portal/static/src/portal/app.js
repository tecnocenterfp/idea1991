/** @odoo-module */
import { Component, xml, mount, useState, onWillStart } from "@odoo/owl";
import { Catalog } from "./components/Catalog";
import { Cart } from "./components/Cart";
import { ProductDetail } from "./components/ProductDetail";
import { CustomerForm } from "./components/CustomerForm";
import { getProducts, saveProducts } from "./utils/db";

class App extends Component {
    static components = { Catalog, Cart, ProductDetail, CustomerForm };
    static template = xml`
        <div class="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
            <header class="bg-white/80 backdrop-blur-lg p-4 flex justify-between items-center sticky top-0 z-50 border-b border-slate-200/60 shadow-sm">
                <div class="flex items-center gap-2">
                    <div class="w-9 h-9 bg-indigo-600 rounded-xl flex items-center justify-center shadow-lg shadow-indigo-200">
                        <span class="font-black text-white text-sm">U</span>
                    </div>
                    <h1 class="text-xl font-extrabold tracking-tight text-slate-800">UBS <span class="text-indigo-600">ULTRA</span></h1>
                </div>
                <div class="flex items-center gap-4">
                    <div t-if="state.isLoading" class="flex gap-1.5">
                        <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-pulse"></div>
                        <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-pulse delay-75"></div>
                        <div class="w-1.5 h-1.5 bg-indigo-600 rounded-full animate-pulse delay-150"></div>
                    </div>
                    <div t-if="state.company" class="text-[10px] text-slate-500 text-right leading-tight">
                        <span class="block font-extrabold text-indigo-600 uppercase tracking-widest" t-esc="state.vendedor.name"/>
                        <span class="opacity-60 font-medium" t-esc="state.company.name"/>
                    </div>
                </div>
            </header>
            
            <main class="flex-grow">
                <div t-if="!state.isLoggedIn" class="max-w-md mx-auto mt-16 p-4 w-full">
                    <div class="bg-white p-8 rounded-3xl shadow-premium border border-white relative overflow-hidden">
                        <div class="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-indigo-500 to-transparent opacity-20"></div>
                        <h2 class="text-xl font-extrabold mb-1 text-center text-slate-800 tracking-tight">Bienvenido</h2>
                        <p class="text-slate-400 text-center mb-6 text-[10px] font-bold uppercase tracking-[0.2em]">Código de vendedor</p>
                        <input type="password" 
                               maxlength="6"
                               placeholder="••••••" 
                               class="w-full bg-slate-50 border border-slate-100 p-4 text-center text-4xl tracking-[0.5em] rounded-2xl focus:border-indigo-400 focus:ring-8 focus:ring-indigo-500/5 transition-all outline-none text-slate-800 placeholder:text-slate-200 font-black shadow-inner"
                               t-on-keyup="onAuthInput"/>
                        <div t-if="state.error" class="bg-red-50 border border-red-100 text-red-500 mt-6 p-4 rounded-xl text-center text-xs font-bold" t-esc="state.error"/>
                    </div>
                </div>
                
                <div t-else="">
                    <Catalog t-if="state.view === 'catalog'" 
                             products="state.catalog" 
                             formatCurrency="formatCurrency.bind(this)"
                             onProductSelect="onProductSelect.bind(this)"/>
                             
                    <ProductDetail t-if="state.view === 'detail'"
                                   product="state.selectedProduct"
                                   companyId="state.company.id"
                                   partnerId="state.partnerId"
                                   formatCurrency="formatCurrency.bind(this)"
                                   onBack="() => state.view = 'catalog'"
                                   onAddToCart="addToCart.bind(this)"/>

                    <Cart t-if="state.view === 'cart'"
                          items="state.cart"
                          company="state.company"
                          partnerName="state.partnerName"
                          formatCurrency="formatCurrency.bind(this)"
                          updateQty="updateCartQty.bind(this)"
                          onBackToCatalog="() => state.view = 'catalog'"
                          onChangeCustomer="() => state.view = 'customer'"
                          onCheckout="onCheckout.bind(this)"/>

                    <CustomerForm t-if="state.view === 'customer'"
                                  companyId="state.company.id"
                                  onCustomerCreated="onCustomerCreated.bind(this)"/>
                </div>
            </main>
            
            <footer t-if="state.isLoggedIn" class="bg-white/80 backdrop-blur-xl p-4 border-t border-slate-100 sticky bottom-0 flex justify-around shadow-[0_-10px_30px_-15px_rgba(0,0,0,0.05)]">
                <button t-on-click="() => state.view = 'catalog'"
                        t-attf-class="flex flex-col items-center transition-all duration-300 #{ (state.view === 'catalog' || state.view === 'detail') ? 'text-indigo-600 scale-110' : 'text-slate-400'}">
                    <span class="text-2xl mb-1">📦</span>
                    <span class="text-[10px] font-bold uppercase tracking-widest">Catálogo</span>
                </button>
                <button t-on-click="() => state.view = 'cart'"
                        t-attf-class="flex flex-col items-center transition-all duration-300 #{state.view === 'cart' ? 'text-indigo-600 scale-110' : 'text-slate-400'}">
                    <div class="relative">
                        <span class="text-2xl mb-1">🛒</span>
                        <span t-if="state.cart.length" 
                              class="absolute -top-1.5 -right-2 bg-indigo-600 text-white text-[9px] font-bold rounded-full w-4.5 h-4.5 flex items-center justify-center ring-2 ring-white"
                              t-esc="state.cart.length"/>
                    </div>
                    <span class="text-[10px] font-bold uppercase tracking-widest">Carrito</span>
                </button>
                <button t-on-click="() => state.view = 'customer'"
                        t-attf-class="flex flex-col items-center transition-all duration-300 #{state.view === 'customer' ? 'text-indigo-600 scale-110' : 'text-slate-400'}">
                    <span class="text-2xl mb-1">👤</span>
                    <span class="text-[10px] font-bold uppercase tracking-widest">Clientes</span>
                </button>
            </footer>

            <!-- Modal -->
            <div t-if="state.modal.show" class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm">
                <div class="bg-white rounded-3xl shadow-2xl p-6 max-w-sm w-full border border-white transform transition-all text-center">
                    <span t-if="state.modal.type === 'success'" class="text-5xl block mb-4 drop-shadow-sm">✨</span>
                    <span t-elif="state.modal.type === 'error'" class="text-5xl block mb-4 drop-shadow-sm">⚠️</span>
                    <span t-else="" class="text-5xl block mb-4 drop-shadow-sm">ℹ️</span>
                    
                    <h3 class="text-xl font-extrabold text-slate-800 tracking-tight mb-2" 
                        t-esc="state.modal.type === 'success' ? '¡Excelente!' : (state.modal.type === 'error' ? 'Oops...' : 'Atención')"/>
                    <p class="text-slate-500 font-medium text-sm leading-relaxed mb-8" t-esc="state.modal.message"/>
                    
                    <button class="w-full bg-indigo-600 hover:bg-indigo-700 py-3.5 px-4 rounded-xl font-extrabold text-white transition-all shadow-xl shadow-indigo-100 active:scale-95"
                            t-on-click="closeModal">
                        Aceptar
                    </button>
                </div>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({
            isLoggedIn: false,
            view: 'catalog',
            vendedor: null,
            company: null,
            error: null,
            catalog: [],
            cart: [],
            selectedProduct: null,
            partnerId: null,
            partnerName: null,
            isAuthLoading: false,
            isLoading: false,
            modal: { show: false, message: '', type: 'info' }
        });
    }

    async jsonRpc(url, params = {}) {
        const res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params })
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.data?.message || data.error.message);
        return data.result;
    }

    formatCurrency(amount) {
        if (!this.state.company) return amount;

        const formatter = (amt, symbol) => {
            return new Intl.NumberFormat('es-VE', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2
            }).format(amt) + ' ' + symbol;
        };

        const base = formatter(amount, this.state.company.currency_symbol);
        const sec = this.state.company.secondary_currency;

        if (sec && sec.rate) {
            const secondaryAmount = amount * sec.rate;
            return `${base} (${formatter(secondaryAmount, sec.symbol)})`;
        }

        return base;
    }

    async onAuthInput(ev) {
        if (this.state.isAuthLoading) return;
        const val = ev.target.value;
        if (val.length === 6) {
            this.state.isAuthLoading = true;
            try {
                const data = await this.jsonRpc('/ubs_portal/auth', { code: val });
                if (data && data.success) {
                    this.state.isLoggedIn = true;
                    this.state.vendedor = data.vendedor;
                    this.state.company = data.company;
                    await this.loadCatalog();
                } else {
                    this.showModal(data?.error || 'Código de vendedor incorrecto.', 'error');
                    ev.target.value = '';
                }
            } catch (e) {
                this.showModal('Error de conexión estricta: ' + e.message, 'error');
            } finally {
                this.state.isAuthLoading = false;
            }
        }
    }

    async loadCatalog() {
        console.log("[App] Loading catalog...");
        this.state.isLoading = true;

        // 1. Try local cache first
        try {
            const cached = await getProducts();
            if (cached && cached.length > 0) {
                console.log("[App] Using cached products:", cached.length);
                this.state.catalog = cached;
            }
        } catch (e) {
            console.error("[App] Cache read failed:", e);
        }

        // 2. Fetch from network
        try {
            const data = await this.jsonRpc('/ubs_portal/catalog', { company_id: this.state.company.id });
            if (data && data.success && data.products && data.products.length > 0) {
                console.log("[App] Catalog updated from network:", data.products.length);
                // Clonar datos para evitar DataCloneError al guardar proxy objects
                const cleanProducts = JSON.parse(JSON.stringify(data.products));
                this.state.catalog = cleanProducts;
                await saveProducts(cleanProducts);
            }
        } catch (e) {
            console.error("[App] Network catalog update failed:", e);
        } finally {
            this.state.isLoading = false;
        }
    }

    onProductSelect(product) {
        this.state.selectedProduct = product;
        this.state.view = 'detail';
    }

    recalculatePrice(item) {
        let finalPrice = item.base_price;
        if (item.prices && item.prices.length) {
            // Evaluamos la primera (y única) lista q recibe del backend
            const pl = item.prices[0];
            finalPrice = pl.price; // Precio base de la lista para cant. 1
            if (pl.rules && pl.rules.length) {
                for (const rule of pl.rules) {
                    // Tomamos el precio de la regla de mayor volumen aplicable
                    if (item.qty >= rule.min_qty) {
                        finalPrice = rule.price;
                    }
                }
            }
        }
        item.price = finalPrice;
    }

    addToCart(product, prices = []) {
        if (!product || product.qty_available <= 0) return;
        const existing = this.state.cart.find(i => i.id === product.id);
        if (existing) {
            existing.qty++;
            if (prices && prices.length) existing.prices = prices;
            this.recalculatePrice(existing);
            this.state.cart = [...this.state.cart];
        } else {
            const newItem = {
                id: product.id,
                name: product.name,
                base_price: product.lst_price,
                price: product.lst_price,
                qty: 1,
                prices: prices
            };
            this.recalculatePrice(newItem);
            this.state.cart.push(newItem);
            this.state.cart = [...this.state.cart];
        }
        this.state.view = 'cart';
    }
    updateCartQty(id, delta) {
        const item = this.state.cart.find(i => i.id === id);
        if (item) {
            item.qty += delta;
            if (item.qty <= 0) {
                this.state.cart = this.state.cart.filter(i => i.id !== id);
            } else {
                this.recalculatePrice(item);
                this.state.cart = [...this.state.cart];
            }
        }
    }

    onCustomerCreated(partnerId, partnerName) {
        this.state.partnerId = partnerId;
        this.state.partnerName = partnerName;
        this.state.view = 'cart';
    }

    async onCheckout(paymentCurrency = 'base') {
        if (!this.state.partnerId) {
            this.state.view = 'customer';
            return;
        }

        try {
            const orderData = {
                vendedor_id: this.state.vendedor.id,
                partner_id: this.state.partnerId,
                payment_currency: paymentCurrency,
                lines: this.state.cart.map(i => ({
                    product_id: i.id,
                    qty: i.qty,
                    price_unit: i.price
                }))
            };

            const data = await this.jsonRpc('/ubs_portal/submit_order', { order_data: orderData });
            if (data && data.success) {
                this.showModal("Pedido enviado con éxito: " + data.order_name, "success");
                this.state.cart = [];
                this.state.partnerId = null;
                this.state.partnerName = null;
                this.state.view = 'catalog';
            } else {
                this.showModal("Error al crear el pedido: " + (data.error || "Desconocido"), "error");
            }
        } catch (e) {
            this.showModal("Fallo general al procesar pedido", "error");
        }
    }

    showModal(message, type = 'info') {
        this.state.modal = { show: true, message, type };
    }

    closeModal() {
        this.state.modal.show = false;
    }
}

mount(App, document.getElementById("app"));
