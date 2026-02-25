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
        <div class="min-h-screen bg-[#F8FAFC] text-slate-900 flex flex-col font-sans selection:bg-indigo-100 selection:text-indigo-600">
            
            <!-- Global Header Redesign -->
            <header t-if="state.isLoggedIn" 
                    class="bg-white/80 backdrop-blur-xl p-4 sm:p-5 flex justify-between items-center sticky top-0 z-50 border-b border-indigo-50/50 shadow-[0_2px_15px_-3px_rgba(0,0,0,0.02)]">
                <div class="flex items-center gap-3 sm:gap-4 max-w-7xl mx-auto w-full">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 bg-indigo-600 rounded-[14px] flex items-center justify-center shadow-xl shadow-indigo-500/20 transform rotate-3">
                            <span class="font-black text-white text-lg -rotate-3">U</span>
                        </div>
                        <div class="hidden sm:block">
                            <h1 class="text-xl font-black tracking-tighter text-slate-800 leading-none">UBS <span class="text-indigo-600 italic">ULTRA</span></h1>
                            <p class="text-[9px] font-black text-slate-400 uppercase tracking-[0.2em] mt-1">Order Portal</p>
                        </div>
                    </div>

                    <div class="flex-1 flex justify-center px-4" t-if="state.view === 'catalog'">
                        <!-- Progress / Status Indicator (Optional) -->
                    </div>

                    <div class="flex items-center gap-4">
                        <div t-if="state.isLoading" class="flex gap-1.5">
                            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                            <div class="w-2 h-2 bg-indigo-600 rounded-full animate-bounce"></div>
                        </div>
                        <div t-if="state.vendedor" class="bg-indigo-50/50 px-3 py-1.5 rounded-2xl border border-indigo-100/50 flex flex-col items-end">
                            <span class="text-[10px] font-black text-indigo-700 uppercase tracking-widest" t-esc="state.vendedor.name"/>
                            <span class="text-[8px] font-bold text-slate-400 uppercase truncate max-w-[120px]" t-esc="state.company?.name"/>
                        </div>
                    </div>
                </div>
            </header>
            
            <main class="flex-grow flex flex-col">
                <!-- Max-width container for better PC layout -->
                <div class="flex-1 flex flex-col w-full max-w-[1600px] mx-auto relative">
                    
                    <div t-if="!state.isLoggedIn" class="max-w-lg mx-auto mt-24 px-6 w-full animate-slide-up">
                        <div class="bg-white p-10 rounded-[40px] shadow-[0_30px_60px_-15px_rgba(0,0,0,0.08)] border border-white relative overflow-hidden text-center">
                            <div class="w-20 h-20 bg-indigo-600 rounded-[24px] flex items-center justify-center shadow-2xl shadow-indigo-500/30 mx-auto mb-8 transform hover:rotate-6 transition-transform">
                                <span class="font-black text-white text-4xl">U</span>
                            </div>
                            
                            <h2 class="text-3xl font-black mb-2 text-slate-900 tracking-tighter italic">UBS ULTRA</h2>
                            <p class="text-slate-400 text-[10px] font-black uppercase tracking-[0.4em] mb-10">Ingreso Representantes</p>
                            
                            <div class="relative max-w-xs mx-auto">
                                <input type="password" 
                                       maxlength="6"
                                       placeholder="••••••" 
                                       class="w-full bg-slate-50 border-2 border-slate-100 p-6 text-center text-4xl tracking-[0.6em] rounded-3xl focus:border-indigo-500 focus:ring-[12px] focus:ring-indigo-500/5 transition-all outline-none text-slate-800 placeholder:text-slate-200 font-black shadow-inner"
                                       t-on-keyup="onAuthInput"/>
                                <div t-if="state.isAuthLoading" class="absolute right-4 top-1/2 -translate-y-1/2">
                                    <i class="fa fa-circle-o-notch fa-spin text-indigo-500"/>
                                </div>
                            </div>
                            
                            <div t-if="state.error" class="bg-rose-50 border border-rose-100 text-rose-500 mt-8 p-4 rounded-2xl text-xs font-black uppercase tracking-widest" t-esc="state.error"/>
                            
                            <p class="mt-12 text-slate-300 text-[9px] font-bold uppercase tracking-widest">© 2026 UBS — High Performance POS</p>
                        </div>
                    </div>
                    
                    <div t-else="" class="flex-1 flex flex-col">
                        <!-- Desktop Header Title (Catalog, etc) -->
                        <div t-if="state.view === 'catalog'" class="hidden lg:block px-8 pt-8 -mb-4">
                            <h2 class="text-4xl font-black text-slate-800 tracking-tighter italic uppercase">Panel de <span class="text-indigo-600">Catálogo</span></h2>
                        </div>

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
                </div>
            </main>
            
            <!-- Global Navigation Polish -->
            <footer t-if="state.isLoggedIn" 
                    class="bg-white/90 backdrop-blur-2xl p-4 sm:p-5 border-t border-indigo-50/50 sticky bottom-0 flex justify-center items-center shadow-[0_-10px_40px_-20px_rgba(0,0,0,0.1)] z-50">
                <div class="flex justify-around items-center w-full max-w-lg mx-auto">
                    <button t-on-click="() => state.view = 'catalog'"
                            t-attf-class="flex flex-col items-center gap-1.5 transition-all duration-500 group #{ (state.view === 'catalog' || state.view === 'detail') ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'}">
                        <div t-attf-class="p-2.5 rounded-2xl transition-all duration-500 #{ (state.view === 'catalog' || state.view === 'detail') ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-500/20 -translate-y-2' : 'bg-transparent'}">
                            <span class="text-xl sm:text-2xl">📦</span>
                        </div>
                        <span class="text-[9px] font-black uppercase tracking-widest text-inherit">Catálogo</span>
                    </button>
                    
                    <button t-on-click="() => state.view = 'cart'"
                            t-attf-class="flex flex-col items-center gap-1.5 transition-all duration-500 group #{state.view === 'cart' ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'}">
                        <div class="relative p-2.5 rounded-2xl transition-all duration-500"
                             t-attf-class="#{state.view === 'cart' ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-500/20 -translate-y-2' : 'bg-transparent'}">
                            <span class="text-xl sm:text-2xl">🛒</span>
                            <span t-if="state.cart.length" 
                                  t-attf-class="absolute -top-1 -right-1 text-[8px] font-black rounded-full w-5 h-5 flex items-center justify-center ring-[3px] transition-all duration-500 #{state.view === 'cart' ? 'bg-white text-indigo-600 ring-indigo-600' : 'bg-indigo-600 text-white ring-white'}"
                                  t-esc="state.cart.length"/>
                        </div>
                        <span class="text-[9px] font-black uppercase tracking-widest text-inherit">Carrito</span>
                    </button>
                    
                    <button t-on-click="() => state.view = 'customer'"
                            t-attf-class="flex flex-col items-center gap-1.5 transition-all duration-500 group #{state.view === 'customer' ? 'text-indigo-600' : 'text-slate-400 hover:text-slate-600'}">
                        <div t-attf-class="p-2.5 rounded-2xl transition-all duration-500 #{state.view === 'customer' ? 'bg-indigo-600 text-white shadow-xl shadow-indigo-500/20 -translate-y-2' : 'bg-transparent'}">
                            <span class="text-xl sm:text-2xl">👤</span>
                        </div>
                        <span class="text-[9px] font-black uppercase tracking-widest text-inherit">Clínica</span>
                    </button>
                </div>
            </footer>

            <!-- Reusable Premium Modal -->
            <div t-if="state.modal.show" class="fixed inset-0 z-[100] flex items-center justify-center p-6 bg-slate-900/60 backdrop-blur-md animate-fade-in">
                <div class="bg-white rounded-[40px] shadow-2xl p-10 max-w-sm w-full border border-white transform transition-all text-center animate-slide-up">
                    <div class="relative mb-8">
                        <span t-if="state.modal.type === 'success'" class="text-6xl drop-shadow-2xl">✨</span>
                        <span t-elif="state.modal.type === 'error'" class="text-6xl drop-shadow-2xl">⚠️</span>
                        <span t-else="" class="text-6xl drop-shadow-2xl">ℹ️</span>
                    </div>
                    
                    <h3 class="text-2xl font-black text-slate-800 tracking-tighter mb-3 uppercase italic" 
                        t-esc="state.modal.type === 'success' ? 'Éxito' : (state.modal.type === 'error' ? 'Error' : 'Aviso')"/>
                    <p class="text-slate-500 font-bold text-sm leading-relaxed mb-10 px-2" t-esc="state.modal.message"/>
                    
                    <button class="w-full bg-indigo-600 hover:bg-indigo-700 py-4 px-6 rounded-2xl font-black text-white transition-all shadow-2xl shadow-indigo-500/20 active:scale-95 uppercase tracking-widest text-xs"
                            t-on-click="closeModal">
                        Cerrar Ventana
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
                    this.showModal(data?.error || 'Código incorrecto.', 'error');
                    ev.target.value = '';
                }
            } catch (e) {
                this.showModal('Error de servidor: ' + e.message, 'error');
            } finally {
                this.state.isAuthLoading = false;
            }
        }
    }

    async loadCatalog() {
        this.state.isLoading = true;
        try {
            const cached = await getProducts();
            if (cached && cached.length > 0) {
                this.state.catalog = cached;
            }
        } catch (e) { }

        try {
            const data = await this.jsonRpc('/ubs_portal/catalog', { company_id: this.state.company.id });
            if (data && data.success && data.products) {
                const cleanProducts = JSON.parse(JSON.stringify(data.products));
                this.state.catalog = cleanProducts;
                await saveProducts(cleanProducts);
            }
        } catch (e) {
            console.error("[App] Load failed:", e);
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
        let activePricelistName = "Precio Base";

        if (item.prices && item.prices.length) {
            const pl = item.prices[0];
            finalPrice = pl.price;
            activePricelistName = pl.name;

            if (pl.rules && pl.rules.length) {
                for (const rule of pl.rules) {
                    if (item.qty >= rule.min_qty) {
                        finalPrice = rule.price;
                        // Opcional: Indicar que es un precio por volumen
                        activePricelistName = `${pl.name} (+${rule.min_qty} und.)`;
                    }
                }
            }
        }
        item.price = finalPrice;
        item.pricelistName = activePricelistName;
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
                this.showModal("Pedido: " + data.order_name, "success");
                this.state.cart = [];
                this.state.partnerId = null;
                this.state.partnerName = null;
                this.state.view = 'catalog';
            } else {
                this.showModal("Error: " + (data.error || "?"), "error");
            }
        } catch (e) {
            this.showModal("Fallo al procesar", "error");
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
