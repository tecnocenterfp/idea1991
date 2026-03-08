/**
 * UBS Mega PWA - Core App
 * Motor Vanilla JS + Estado
 */

const Store = {
    token: localStorage.getItem('ubs_pwa_token') || null,
    vendedor: JSON.parse(localStorage.getItem('ubs_pwa_vendedor')) || null,
    company: JSON.parse(localStorage.getItem('ubs_pwa_company')) || null,
    cart: JSON.parse(localStorage.getItem('ubs_pwa_cart')) || [],
    currentView: 'login', // login, dashboard, catalog, customers, cart, customerForm, productDetail
    selectedCustomer: null,
    selectedProduct: null,
    deferredPrompt: null,

    initPWA() {
        window.addEventListener('beforeinstallprompt', (e) => {
            // Prevenir Chrome <= 67 muestre el mini-infobar automáticamente
            e.preventDefault();
            // Guardar el evento para poder dispararlo luego
            this.deferredPrompt = e;
            // Si estamos en dashboard actualizamos para mostrar el botón
            if (this.currentView === 'dashboard') {
                Router.render();
            }
        });
    },

    // Función centralizada para conversión (Parity Logic)
    convertAmount(amount, currency = 'base', ptype = 'imported', isNacional = false) {
        if (!this.company) return amount;

        // EXTREME SAFETY: Ensure settings and currencies objects exist
        if (!this.company.settings) this.company.settings = { force_nacional_1to1: true };
        if (!this.company.secondary_currency) this.company.secondary_currency = { rate: 1.0 };
        if (!this.company.third_currency) this.company.third_currency = { rate: 1.0, nacional_rate: 1.0 };

        const config = this.company.settings;
        let val = amount;

        const isActuallyNacional = isNacional || ptype === 'national' || ptype === 'nacional';

        if (currency === 'sec') {
            // Regla 1:1 - Forzada si es Nacional o si la opción está activa
            if (isActuallyNacional && config.force_nacional_1to1) {
                val = amount;
            } else {
                val = amount * (this.company.secondary_currency.rate || 1.0);
            }
        } else if (currency === 'third') {
            // FÓRMULA VEF: Siempre derivar de la moneda secundaria ($) para mantener consistencia con el factor
            // VEF = $ * BCV
            const secValue = this.convertAmount(amount, 'sec', ptype, isNacional);
            if (isActuallyNacional) {
                const bcvRate = this.company.third_currency.nacional_rate || this.company.third_currency.rate || 1.0;
                val = secValue * bcvRate;
            } else {
                val = secValue * (this.company.third_currency.rate || 1.0);
            }
        }
        return val;
    },

    // Función para procesar y formatear monedas
    formatMoney(amount, currency = 'base', ptype = 'imported', isNacional = false) {
        if (!this.company) return amount.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });

        let sym = this.company.currency_symbol || '$';
        if (currency === 'sec' && this.company.secondary_currency) {
            sym = this.company.secondary_currency.symbol;
        } else if (currency === 'third' && this.company.third_currency) {
            sym = this.company.third_currency.symbol;
        }

        const val = this.convertAmount(amount, currency, ptype, isNacional);
        return `${sym} ${val.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    },

    // Etiquetas dinámicas de moneda desde config POS
    getLabel(currency = 'base') {
        const labels = this.company?.labels || {};
        if (currency === 'base') return labels.base || 'Moneda Base';
        if (currency === 'sec') return labels.sec || 'Ref. Secundaria';
        if (currency === 'third') return labels.third || 'Ref. Tercera';
        return '';
    },

    hasSec() { return !!(this.company && this.company.secondary_currency); },
    hasThird() { return !!(this.company && this.company.third_currency); },

    saveSession(data) {
        this.token = true;
        this.vendedor = data.vendedor;
        this.company = data.company;
        localStorage.setItem('ubs_pwa_token', 'active');
        localStorage.setItem('ubs_pwa_vendedor', JSON.stringify(data.vendedor));
        localStorage.setItem('ubs_pwa_company', JSON.stringify(data.company));
    },

    logout() {
        localStorage.clear();
        this.token = null;
        this.vendedor = null;
        this.company = null;
        this.cart = [];
        this.selectedCustomer = null;
        Router.navigate('login');
    },

    addToCart(product, qty, price, ptype = 'national', isNacional = false) {
        // Busca si ya existe
        const existing = this.cart.find(i => i.product_id === product.id);
        if (existing) {
            existing.qty += qty;
        } else {
            this.cart.push({
                product_id: product.id,
                name: product.name,
                qty: qty,
                price_unit: price,
                ubs_pricing_type: ptype,
                is_nacional: isNacional
            });
        }
        this.saveCart();
    },

    saveCart() {
        localStorage.setItem('ubs_pwa_cart', JSON.stringify(this.cart));
        // Disparar update visual nav
        const badge = document.getElementById('cartBadge');
        if (badge) badge.innerText = this.cart.length;
    }
};

const API = {
    async call(endpoint, params = {}) {
        if (!navigator.onLine && endpoint === 'catalog' && !params.partner_id) {
            console.log("Offline mode: Skipping API call for base catalog");
            return { success: true, offline: true };
        }
        try {
            const resp = await fetch(`/mega_pwa/api/${endpoint}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ params })
            });
            const data = await resp.json();
            if (data.result && data.result.error) throw new Error(data.result.error);
            return data.result;
        } catch (err) {
            console.error("API Error:", err);
            return { success: false, error: err.message, offline: !navigator.onLine };
        }
    }
};

/**
 * Gestor de Base de Datos IndexedDB (Offline Storage)
 */
const DBManager = {
    dbName: 'UBS_MegaPWA_DB',
    version: 1,
    db: null,

    async init() {
        return new Promise((resolve, reject) => {
            const request = indexedDB.open(this.dbName, this.version);
            request.onupgradeneeded = (e) => {
                const db = e.target.result;
                if (!db.objectStoreNames.contains('products')) {
                    const store = db.createObjectStore('products', { keyPath: 'id' });
                    store.createIndex('name', 'name', { unique: false });
                    store.createIndex('barcode', 'barcode', { unique: false });
                    store.createIndex('write_date', 'write_date', { unique: false });
                }
            };
            request.onsuccess = (e) => {
                this.db = e.target.result;
                resolve(this.db);
            };
            request.onerror = (e) => reject(e.target.error);
        });
    },

    async saveProducts(products) {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction('products', 'readwrite');
            const store = tx.objectStore('products');
            products.forEach(p => store.put(p));
            tx.oncomplete = () => resolve();
            tx.onerror = (e) => reject(e.target.error);
        });
    },

    async getAllProducts() {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction('products', 'readonly');
            const store = tx.objectStore('products');
            const request = store.getAll();
            request.onsuccess = () => resolve(request.result);
            request.onerror = (e) => reject(e.target.error);
        });
    },

    /**
     * Limpia el store de productos SIN destruir la base de datos.
     * Usar antes de un sync forzado para que productos nuevos (no solo actualizados)
     * sean descargados desde el servidor.
     */
    async clearProducts() {
        if (!this.db) await this.init();
        return new Promise((resolve, reject) => {
            const tx = this.db.transaction('products', 'readwrite');
            const store = tx.objectStore('products');
            const req = store.clear();
            req.onsuccess = () => resolve();
            req.onerror = (e) => reject(e.target.error);
        });
    }
};

/**
 * Sincronizador de Datos (Delta Sync)
 */
const SyncManager = {
    isSyncing: false,
    lastSyncKey: 'ubs_pwa_last_sync_v4',

    async syncCatalog(force = false) {
        if (this.isSyncing || !navigator.onLine || !Store.company) return;
        this.isSyncing = true;
        this.updateUI('Sincronizando...');

        try {
            // En sync forzado: limpiar IndexedDB primero para que productos NUEVOS aparezcan
            if (force) {
                try {
                    await DBManager.clearProducts();
                    localStorage.removeItem(this.lastSyncKey);
                    console.log('[PWA Sync] IndexedDB limpiado para sync completo.');
                } catch (e) {
                    console.warn('[PWA Sync] No se pudo limpiar IndexedDB:', e);
                }
            }

            const lastSync = force ? null : localStorage.getItem(this.lastSyncKey);
            const res = await API.call('catalog', {
                company_id: Store.company.id,
                last_sync_date: lastSync
            });

            if (res && res.success) {
                // EXTREME SAFETY: Ensure company object exists
                if (!Store.company) Store.company = {};

                if (res.settings) {
                    Store.company.settings = res.settings;
                } else if (!Store.company.settings) {
                    Store.company.settings = {}; // Fallback empty
                }

                if (res.secondary_currency) {
                    Store.company.secondary_currency = res.secondary_currency;
                }
                if (res.third_currency) {
                    Store.company.third_currency = res.third_currency;
                }

                if (Store.company.settings || Store.company.secondary_currency || Store.company.third_currency) {
                    localStorage.setItem('ubs_pwa_company', JSON.stringify(Store.company));
                }

                const catalog = res.catalog || [];
                if (catalog.length > 0) {
                    await DBManager.saveProducts(catalog);
                    // Actualizar fecha de última sincronización
                    const newest = catalog.reduce((max, p) => p.write_date > max ? p.write_date : max, lastSync || '2000-01-01 00:00:00');
                    localStorage.setItem(this.lastSyncKey, newest);
                }
                this.updateUI('Catálogo Actualizado', 'text-green-500');
            } else {
                this.updateUI('Error de Sincronización', 'text-red-500');
            }
        } catch (err) {
            console.error("Sync Error:", err);
            this.updateUI('Offline', 'text-orange-500');
        } finally {
            this.isSyncing = false;
        }
    },

    updateUI(text, colorClass = 'text-gray-400') {
        const el = document.getElementById('syncStatus');
        if (el) {
            el.innerText = text;
            el.className = `text-[10px] font-bold uppercase tracking-wider ${colorClass}`;
        }
    }
};

const Router = {
    navigate(viewName) {
        Store.currentView = viewName;
        this.render();
        window.scrollTo(0, 0);
    },

    render() {
        const appDiv = document.getElementById('app');
        appDiv.innerHTML = '';

        if (!Store.token && Store.currentView !== 'login') {
            Store.currentView = 'login';
        }

        switch (Store.currentView) {
            case 'login':
                appDiv.innerHTML = Views.Login();
                setTimeout(() => document.getElementById('pinInput')?.focus(), 100);
                break;
            case 'dashboard':
                appDiv.innerHTML = Views.Dashboard();
                break;
            case 'catalog':
                appDiv.innerHTML = '<div id="catalog-container"></div>';
                Controllers.Catalog.init();
                break;
            case 'customers':
                appDiv.innerHTML = '<div id="customers-container"></div>';
                Controllers.Customers.init();
                break;
            case 'customerForm':
                appDiv.innerHTML = Views.Customers.Form();
                break;
            case 'productDetail':
                appDiv.innerHTML = Views.Catalog.Detail(Store.selectedProduct);
                break;
            case 'cart':
                appDiv.innerHTML = '<div id="cart-container"></div>';
                Controllers.Cart.init();
                break;
            case 'settings':
                appDiv.innerHTML = Views.Settings();
                break;
        }

        // Inyectar Bottom Nav en todas las vistas excepto login
        if (Store.currentView !== 'login') {
            appDiv.insertAdjacentHTML('beforeend', Views.BottomNav());
        }
    }
};

const Views = {
    Navbar(title, showBack = true, backRoute = 'dashboard') {
        const cartLen = Store.cart.length;
        return `
            <div class="fixed top-0 left-0 right-0 glass z-50 px-4 flex justify-between items-center shadow-sm" style="padding-top: env(safe-area-inset-top); min-height: calc(64px + env(safe-area-inset-top));">
                <div class="flex items-center gap-3 min-w-0 py-3">
                    ${showBack ? `<button onclick="Router.navigate('${backRoute}')" class="text-gray-600 p-2"><i class="fa-solid fa-arrow-left text-xl"></i></button>` : ''}
                    <div class="truncate">
                        <h1 class="text-xl font-bold bg-clip-text text-transparent bg-gradient-to-r from-brand-600 to-brand-500 truncate">${title}</h1>
                        <div id="syncStatus" class="text-[10px] font-bold text-gray-400 uppercase tracking-wider leading-none mt-0.5">Estado: Listo</div>
                    </div>
                </div>
                <div class="flex items-center gap-4 shrink-0 py-3">
                    <button onclick="Store.logout()" class="text-gray-600 p-2"><i class="fa-solid fa-right-from-bracket text-xl"></i></button>
                </div>
            </div>
            <div style="height: calc(70px + env(safe-area-inset-top)); width: 100%;"></div>
        `;
    },

    Login() {
        return `
            <div class="flex flex-col items-center justify-center min-h-[100dvh] w-full bg-gradient-to-br from-gray-100 to-gray-200 px-6 slide-in" style="padding-top: env(safe-area-inset-top); padding-bottom: env(safe-area-inset-bottom);">
                <div class="bg-white p-8 rounded-3xl shadow-premium w-full max-w-sm text-center">
                    <div class="w-20 h-20 bg-brand-100 rounded-full flex items-center justify-center mx-auto mb-6">
                        <i class="fa-solid fa-user-tie text-brand-600 text-3xl"></i>
                    </div>
                    <h2 class="text-2xl font-black text-gray-800 mb-2">UBS PWA</h2>
                    <p class="text-gray-500 text-sm mb-8">Ingresa tu PIN de Vendedor</p>
                    
                    <input type="password" id="pinInput" placeholder="••••••" class="w-full text-center text-4xl tracking-widest font-bold bg-gray-50 border-2 border-gray-200 rounded-xl py-4 focus:outline-none focus:border-brand-500 transition-colors mb-6" maxlength="6" inputmode="numeric">
                    
                    <button onclick="Controllers.Login.submit(event)" class="w-full bg-brand-600 hover:bg-brand-500 text-white font-bold py-4 rounded-xl shadow-lg shadow-brand-500/30 transition-all active:scale-95">
                        <i class="fa-solid fa-arrow-right-to-bracket me-2"></i> INICIAR SESIÓN
                    </button>
                </div>
            </div>
        `;
    },

    Dashboard() {
        return `
            ${this.Navbar('Preventa', false)}
            <div class="p-4 slide-in">
                ${Store.deferredPrompt ? `
                <button onclick="Controllers.UI.installApp()" class="w-full bg-gradient-to-r from-gray-900 to-gray-800 text-white p-4 rounded-2xl shadow-xl flex items-center justify-between mb-5 transition-transform active:scale-95 group">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 bg-white/20 rounded-xl flex items-center justify-center shrink-0">
                            <i class="fa-solid fa-download text-white text-lg group-hover:animate-bounce"></i>
                        </div>
                        <div class="text-left">
                            <h3 class="font-black text-sm text-white leading-tight">Instalar App</h3>
                            <p class="text-[10px] text-gray-300 font-medium">Añadir a pantalla de inicio</p>
                        </div>
                    </div>
                    <i class="fa-solid fa-chevron-right text-gray-400"></i>
                </button>` : ''}

                <div class="bg-gradient-to-r from-brand-600 to-brand-500 rounded-2xl p-6 text-white shadow-lg mb-6">
                    <p class="text-brand-100 text-sm font-medium mb-1">Bienvenido,</p>
                    <h2 class="text-2xl font-bold truncate">${Store.vendedor.name}</h2>
                    <p class="mt-2 text-sm opacity-90"><i class="fa-solid fa-building me-1"></i> ${Store.company.name}</p>
                </div>

                <div class="grid grid-cols-2 gap-4">
                    <button onclick="Router.navigate('catalog')" class="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center gap-3 transition active:scale-95">
                        <div class="w-14 h-14 bg-blue-50 text-blue-500 rounded-full flex items-center justify-center text-2xl"><i class="fa-solid fa-tags"></i></div>
                        <span class="font-bold text-gray-700">Catálogo</span>
                    </button>
                    <button onclick="Router.navigate('customers')" class="bg-white p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center gap-3 transition active:scale-95">
                        <div class="w-14 h-14 bg-purple-50 text-purple-500 rounded-full flex items-center justify-center text-2xl"><i class="fa-solid fa-users"></i></div>
                        <span class="font-bold text-gray-700">Clientes</span>
                    </button>
                    <button onclick="Router.navigate('cart')" class="bg-white col-span-2 p-6 rounded-2xl shadow-sm border border-gray-100 flex flex-col items-center justify-center gap-3 transition active:scale-95">
                        <div class="w-14 h-14 bg-green-50 text-green-500 rounded-full flex items-center justify-center text-2xl"><i class="fa-solid fa-cart-arrow-down"></i></div>
                        <span class="font-bold text-gray-700">Cesta Actual ${Store.cart.length > 0 ? `(${Store.cart.length})` : ''}</span>
                    </button>
                </div>
                
                ${Store.selectedCustomer ? `
                <div class="mt-6 bg-amber-50 border border-amber-200 p-5 rounded-2xl flex items-center justify-between shadow-sm">
                    <div class="flex-1">
                        <p class="text-[10px] text-amber-600 font-black uppercase tracking-widest mb-1">CLIENTE SELECCIONADO</p>
                        <p class="font-black text-gray-900 text-lg leading-tight truncate">${Store.selectedCustomer.name}</p>
                        ${Store.selectedCustomer.deuda > 0 ? `<p class="text-xs font-bold text-red-600 mt-1 flex items-center gap-1"><i class="fa-solid fa-warning"></i> Deuda: ${Store.formatMoney(Store.selectedCustomer.deuda)}</p>` : '<p class="text-xs font-bold text-green-600 mt-1"><i class="fa-solid fa-check-circle"></i> Sin Deuda</p>'}
                    </div>
                    <button onclick="Store.selectedCustomer = null; Router.render();" class="text-amber-700 bg-amber-100 hover:bg-amber-200 w-10 h-10 rounded-full flex items-center justify-center transition active:scale-90"><i class="fa-solid fa-times"></i></button>
                </div>
                ` : ''}
            </div>
        `;
    },

    Modal(title, message, icon = 'fa-circle-check', color = 'brand-600') {
        return `
            <div id="modalOverlay" class="fixed inset-0 bg-black/50 backdrop-blur-sm z-[100] flex items-center justify-center px-6">
                <div class="bg-white w-full max-w-sm rounded-3xl overflow-hidden shadow-2xl slide-in">
                    <div class="p-8 text-center">
                        <div class="w-20 h-20 bg-gray-50 rounded-full flex items-center justify-center mx-auto mb-6">
                            <i class="fa-solid ${icon} text-${color} text-4xl"></i>
                        </div>
                        <h3 class="text-2xl font-black text-gray-800 mb-2">${title}</h3>
                        <p class="text-gray-500">${message}</p>
                    </div>
                    <div class="p-4 bg-gray-50 border-t border-gray-100">
                        <button onclick="Controllers.UI.hideModal()" class="w-full bg-gray-900 text-white font-bold py-4 rounded-xl active:scale-95 transition-transform">
                            ACEPTAR
                        </button>
                    </div>
                </div>
            </div>
        `;
    }
};

Views.BottomNav = function () {
    const v = Store.currentView;
    const cartLen = Store.cart.length;
    const tabs = [
        { id: 'dashboard', icon: 'fa-home', label: 'Inicio' },
        { id: 'catalog', icon: 'fa-tags', label: 'Catálogo' },
        { id: 'customers', icon: 'fa-users', label: 'Clientes' },
        { id: 'cart', icon: 'fa-cart-shopping', label: 'Cesta' },
        { id: 'settings', icon: 'fa-cog', label: 'Ajustes' },
    ];
    let html = `<div class="fixed bottom-0 left-0 right-0 z-[60] bg-white border-t border-gray-200 shadow-[0_-4px_20px_rgba(0,0,0,0.08)]" style="padding-bottom: env(safe-area-inset-bottom); min-height: calc(64px + env(safe-area-inset-bottom));">`;
    html += `<div class="flex justify-around items-center h-16 max-w-md mx-auto">`;
    tabs.forEach(tab => {
        const isActive = (tab.id === v) || (tab.id === 'catalog' && v === 'productDetail') || (tab.id === 'customers' && v === 'customerForm');
        const color = isActive ? 'text-brand-600' : 'text-gray-400';
        const dot = isActive ? '<div class="w-1 h-1 rounded-full bg-brand-500 mx-auto mt-0.5"></div>' : '';
        const badge = (tab.id === 'cart' && cartLen > 0) ? `<span class="absolute -top-1 -right-2 bg-red-500 text-white text-[9px] font-bold w-4 h-4 rounded-full flex items-center justify-center">${cartLen}</span>` : '';
        html += `
            <button onclick="Router.navigate('${tab.id}')" class="flex flex-col items-center justify-center w-16 h-full transition-all active:scale-90 ${color}">
                <div class="relative">
                    <i class="fa-solid ${tab.icon} text-lg"></i>
                    ${badge}
                </div>
                <span class="text-[10px] font-bold mt-0.5 ${isActive ? 'text-brand-600' : 'text-gray-400'}">${tab.label}</span>
                ${dot}
            </button>`;
    });
    html += `</div></div>`;
    return html;
};

Views.Customers = {
    List(customers) {
        let html = Views.Navbar('Mis Clientes');
        html += '<div class="p-4 slide-in">';

        html += `
            <div class="mb-4 flex gap-2">
                <input type="text" id="customerSearch" placeholder="Nombre, Cédula o Teléfono..." class="flex-1 rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 shadow-sm" onkeydown="if(event.key==='Enter') Controllers.Customers.search()">
                <button onclick="Controllers.Customers.search(event)" class="bg-brand-600 text-white p-3 rounded-xl shadow-sm"><i class="fa-solid fa-search"></i></button>
            </div>
            <button onclick="Router.navigate('customerForm')" class="w-full flex justify-center items-center bg-brand-50 text-brand-600 border border-brand-200 font-bold py-3 px-4 rounded-xl shadow-sm mb-5 active:bg-brand-100 transition">
                <i class="fa-solid fa-user-plus me-2"></i> Registrar Cliente Nuevo
            </button>
        `;

        if (customers.length === 0) {
            html += '<div class="text-center p-8 text-gray-400"><i class="fa-solid fa-folder-open text-4xl mb-3"></i><p>No se encontraron clientes.</p></div></div>';
            return html;
        }

        html += '<div class="space-y-3" style="padding-bottom: 250px !important;">';
        customers.forEach(c => {
            const hasDeuda = c.deuda > 0;
            html += `
                <div class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex justify-between items-center transition active:bg-gray-50" onclick="Controllers.Customers.select(${c.id}, '${c.name.replace(/'/g, "\\'")}')">
                    <div class="flex-1 truncate pe-3">
                        <h3 class="font-bold text-gray-800 truncate">${c.name}</h3>
                        <p class="text-sm text-gray-500 mt-0.5"><i class="fa fa-id-card me-1 text-gray-400"></i> ${c.vat || 'N/A'}</p>
                    </div>
                    <div class="text-right flex flex-col items-end shrink-0 gap-1.5">
                        <button class="w-8 h-8 bg-gray-50 text-gray-600 rounded-full flex items-center justify-center">
                            <i class="fa-solid fa-chevron-right"></i>
                        </button>
                        ${hasDeuda ? `<span class="bg-red-100 text-red-700 text-xs font-bold px-2 py-0.5 rounded-md border border-red-200 leading-tight">Debe: ${Store.formatMoney(c.deuda)}</span>` : ''}
                    </div>
                </div>
            `;
        });
        html += '</div></div>';
        return html;
    },

    Form() {
        return `
            ${Views.Navbar('Nuevo Cliente', true, 'customers')}
            <div class="p-4 slide-in" style="padding-bottom: 250px !important;">
                <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 space-y-4">
                    <div>
                        <label class="block text-sm font-bold text-gray-700 mb-1">Nombre Completo *</label>
                        <input type="text" id="c_name" class="w-full rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 bg-gray-50">
                    </div>
                    <div>
                        <label class="block text-sm font-bold text-gray-700 mb-1">Cédula / RIF *</label>
                        <input type="text" id="c_vat" class="w-full rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 bg-gray-50">
                    </div>
                    <div>
                        <label class="block text-sm font-bold text-gray-700 mb-1">Teléfono Móvil</label>
                        <input type="tel" id="c_phone" class="w-full rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 bg-gray-50">
                    </div>
                    <div>
                        <label class="block text-sm font-bold text-gray-700 mb-1">Correo Electrónico</label>
                        <input type="email" id="c_email" class="w-full rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 bg-gray-50">
                    </div>
                    <button onclick="Controllers.Customers.submitForm(event)" class="w-full bg-brand-600 hover:bg-brand-500 text-white font-bold py-4 rounded-xl shadow-lg mt-4 shadow-brand-500/30 transition active:scale-95 flex justify-center items-center">
                        <i class="fa-solid fa-save me-2"></i> Guardar Cliente
                    </button>
                </div>
            </div>
        `;
    }
};

Views.Catalog = {
    List(catalog) {
        let html = Views.Navbar('Catálogo Productos');
        html += '<div class="px-4 py-2 slide-in">';

        // Sticky Header Buscar
        html += `
            <div class="sticky z-40 bg-gray-100 py-2" style="top: calc(70px + env(safe-area-inset-top));">
                <input type="text" id="productSearch" onkeyup="Controllers.Catalog.filterLocal(event)" placeholder="Buscar producto, referencia..." class="w-full rounded-xl border-gray-200 border p-3 focus:outline-none focus:border-brand-500 shadow-sm text-sm">
            </div>
        `;

        if (!Store.selectedCustomer) {
            html += `<div class="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-lg mb-4 text-sm flex gap-2">
                        <i class="fa-solid fa-info-circle mt-0.5"></i>
                        <p>No has seleccionado un cliente. Se mostrarán los Precios Base generales.</p>
                     </div>`;
        } else {
            html += `<div class="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-lg mb-4 text-sm flex justify-between items-center">
                        <div><p class="font-bold text-xs uppercase opacity-70 mb-0.5">Cliente</p><p class="font-bold leading-tight truncate w-48">${Store.selectedCustomer.name}</p></div>
                        <button onclick="Store.selectedCustomer=null; Router.navigate('catalog')" class="text-xs bg-white px-2 py-1 rounded shadow-sm">Remover</button>
                     </div>`;
        }

        html += '<div class="grid grid-cols-2 gap-3" style="padding-bottom: 300px !important;" id="catalogGrid">';
        catalog.forEach(p => {
            html += `
                <div class="bg-white rounded-2xl shadow-sm border border-gray-100 overflow-hidden flex flex-col product-card transition active:scale-95" data-name="${(p.name + ' ' + (p.default_code || '') + ' ' + (p.barcode || '')).toLowerCase()}" onclick="Controllers.Catalog.viewDetail(${p.id})">
                    <div class="h-32 bg-gray-50 relative p-4 flex items-center justify-center">
                        <img src="${p.image_url}" alt="${p.name}" class="max-h-full max-w-full object-contain mix-blend-multiply" onerror="this.src='/web/static/img/placeholder.png'">
                        ${p.qty_available > 0
                    ? `<span class="absolute top-2 right-2 bg-green-100 text-green-700 text-[10px] font-bold px-2 py-0.5 rounded-full">Stock: ${p.qty_available}</span>`
                    : `<span class="absolute top-2 right-2 bg-red-100 text-red-700 text-[10px] font-bold px-2 py-0.5 rounded-full">Agotado</span>`
                }
                    </div>
                    <div class="p-3 flex-1 flex flex-col justify-between">
                        <div>
                            <p class="text-[10px] text-gray-400 font-mono mb-0.5">${p.default_code || 'S/R'}</p>
                            <h3 class="font-bold text-gray-800 text-xs leading-snug line-clamp-2 mb-1">${p.name}</h3>
                        </div>
                        <div class="mt-2 text-right">
                             <div class="inline-block bg-brand-50 px-2 py-1 rounded-lg">
                                <p class="text-brand-600 font-black text-sm">${Store.formatMoney(p.price, 'base', p.ubs_pricing_type, p.is_nacional)}</p>
                             </div>
                            ${Store.hasSec() ? `<p class="text-[10px] text-gray-500 font-bold mt-1">${Store.formatMoney(p.price, 'sec', p.ubs_pricing_type, p.is_nacional)}</p>` : ''}
                            ${Store.hasThird() ? `<p class="text-[10px] text-gray-400 font-medium">${Store.formatMoney(p.price, 'third', p.ubs_pricing_type, p.is_nacional)}</p>` : ''}
                        </div>
                    </div>
                </div>
            `;
        });
        html += '</div></div>';

        // Float Cart Btn
        if (Store.cart.length > 0) {
            html += `
                <div class="fixed left-0 right-0 px-4 slide-in z-50" style="bottom: calc(4.5rem + env(safe-area-inset-bottom));">
                    <button onclick="Router.navigate('cart')" class="w-full bg-gray-900 text-white font-bold py-4 rounded-xl shadow-2xl flex justify-between items-center px-6">
                        <span>Ver Cesta (${Store.cart.length})</span>
                        <i class="fa-solid fa-arrow-right"></i>
                    </button>
                </div>
            `;
        }

        return html;
    },

    Detail(p) {
        if (!p) return Router.navigate('catalog');
        const config = Store.company?.settings || {};

        let html = Views.Navbar('Detalle del Producto', true, 'catalog');
        html += `<div class="p-4 slide-in space-y-4" style="padding-bottom: 200px !important;">`;

        // Header
        html += `
            <div class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex gap-4 items-center">
                <div class="w-24 h-24 bg-gray-50 rounded-xl flex items-center justify-center p-2 shrink-0">
                    <img src="${p.image_url}" class="max-h-full max-w-full object-contain mix-blend-multiply" onerror="this.src='/web/static/img/placeholder.png'">
                </div>
                <div>
                    <p class="text-xs text-brand-600 font-mono font-bold">${p.default_code || 'SIN REF'}</p>
                    <h2 class="text-gray-800 font-black leading-tight mt-1">${p.name}</h2>
                    <p class="text-xs text-gray-500 mt-1"><i class="fa-solid fa-barcode me-1"></i> ${p.barcode || 'N/A'}</p>
                </div>
            </div>
        `;

        // ── SECCIÓN DE PRECIOS (Triple Moneda) ──
        const isNac = p.is_nacional || p.ubs_pricing_type === 'national';
        const hasRuleStr = (isNac || (p.price_rules && p.price_rules.length > 0)) ?
            `<div class="mt-2 flex items-center gap-1.5 text-[10px] bg-indigo-50 text-indigo-700 px-3 py-1.5 rounded-xl border border-indigo-100 font-black uppercase tracking-wider">
                <i class="fa-solid fa-lock text-[10px]"></i> Precio de Lista Oficial
            </div>` : '';

        html += `
            <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100">
                <h3 class="text-xs font-bold text-gray-800 border-b border-gray-100 pb-2 mb-3 mt-1 uppercase tracking-tight flex justify-between items-center">
                    <span><i class="fa-solid fa-tag text-brand-500 me-2"></i> ${isNac ? 'PRECIO NACIONAL (1:1)' : 'PRECIOS DISPONIBLES'}</span>
                    ${(isNac && config.force_nacional_1to1) ? `<span class="text-[9px] bg-green-100 text-green-700 px-2 py-0.5 rounded-full">1:1 ACTIVO</span>` : ''}
                </h3>
                <div class="flex gap-2 w-full">
                    <div class="flex-1 bg-brand-50 rounded-xl py-3 px-1 text-center flex flex-col justify-center border border-brand-100 min-h-[70px]">
                        <p class="font-black text-base text-brand-700 leading-none">${Store.formatMoney(p.price, 'base', p.ubs_pricing_type, p.is_nacional)}</p>
                        <p class="text-[8px] text-brand-600 font-bold uppercase tracking-tighter mt-1 opacity-80">${Store.getLabel('base')}</p>
                    </div>
                    ${Store.hasSec() ? `
                    <div class="flex-1 bg-blue-50 rounded-xl py-3 px-1 text-center flex flex-col justify-center border border-blue-100 min-h-[70px]">
                        <p class="font-black text-base text-blue-700 leading-none">${Store.formatMoney(p.price, 'sec', p.ubs_pricing_type, p.is_nacional)}</p>
                        <p class="text-[8px] text-blue-600 font-bold uppercase tracking-tighter mt-1 opacity-80">${Store.getLabel('sec')}</p>
                    </div>` : ''}
                    ${Store.hasThird() ? `
                    <div class="flex-1 bg-purple-50 rounded-xl py-3 px-1 text-center flex flex-col justify-center border border-purple-100 min-h-[70px]">
                        <p class="font-black text-base text-purple-700 leading-none">${Store.formatMoney(p.price, 'third', p.ubs_pricing_type, p.is_nacional)}</p>
                        <p class="text-[8px] text-purple-600 font-bold uppercase tracking-tighter mt-1 opacity-80">${Store.getLabel('third')}</p>
                    </div>` : ''}
                </div>
                ${hasRuleStr}
            </div>
        `;

        // ── REGLAS DE LISTA DE PRECIOS (Descuentos por Volumen) ──
        let rules = p.price_rules || [];
        // REGLA DE EXCLUSIVIDAD: Si es nacional, ocultar cualquier regla que no sea explícitamente nacional
        if (isNac) {
            rules = rules.filter(r => r.is_nacional);
        }

        if (rules.length > 0) {
            html += `<div class="mt-4 pt-3 border-t border-gray-100">
                        <p class="text-xs text-gray-500 font-bold mb-2 uppercase tracking-wide"><i class="fa-solid fa-layer-group text-blue-400 me-1.5"></i> CONDICIONES DE LISTA DE PRECIOS</p>
                        <div class="space-y-2">`;
            rules.forEach(rule => {
                html += `<div class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex justify-between items-center transition active:bg-gray-50">
                            <div class="flex-1">
                                <span class="text-sm font-black text-gray-800 flex items-center gap-2">
                                    <i class="fa-solid fa-layer-group text-brand-500"></i>
                                    Desde ${rule.min_qty} uds.
                                </span>
                                <p class="text-[9px] text-gray-400 mt-1 uppercase font-bold tracking-wider">Precio Preferencial</p>
                            </div>
                            <div class="text-right flex flex-col items-end gap-1">
                                <span class="text-brand-600 font-black text-base">${Store.formatMoney(rule.price, 'base', p.ubs_pricing_type, p.is_nacional)}</span>
                                <div class="flex gap-1.5">
                                    ${Store.hasSec() ? `<span class="text-[10px] font-bold text-blue-500">${Store.formatMoney(rule.price, 'sec', p.ubs_pricing_type, p.is_nacional).replace('$', '')} $</span>` : ''}
                                    ${Store.hasThird() ? `<span class="text-[10px] font-bold text-purple-500">${Store.formatMoney(rule.price, 'third', p.ubs_pricing_type, p.is_nacional).replace('Bs.', '')} Bs.</span>` : ''}
                                </div>
                            </div>
                         </div>`;
            });
            html += `</div></div>`;
        }

        // Stock
        html += `
            <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100 mb-2">
                <div onclick="document.getElementById('inventory-list').classList.toggle('hidden'); document.getElementById('inv-chevron').classList.toggle('rotate-180')" class="flex justify-between items-center cursor-pointer select-none">
                    <h3 class="text-sm font-bold text-gray-800 flex items-center">
                        <i class="fa-solid fa-cubes text-blue-500 me-2"></i> INVENTARIO EN APP
                        <i id="inv-chevron" class="fa-solid fa-chevron-down text-gray-400 ms-2 text-xs transition-transform duration-300"></i>
                    </h3>
                    <span class="bg-blue-100 text-blue-700 text-xs font-bold px-2 py-0.5 rounded-full">Total: ${p.qty_available}</span>
                </div>
                ${p.locations && p.locations.length > 0 ? `
                        <div id="inventory-list" class="space-y-2 mt-4 pt-3 border-t border-gray-100 hidden pb-4 transition-all pb-1">
                            ${p.locations.map(loc => `
                                <div class="flex justify-between items-center text-sm py-2 border-b border-gray-50 last:border-0">
                                    <span class="text-gray-600 font-medium"><i class="fa-solid fa-warehouse text-brand-200 w-5"></i> ${loc.location}</span>
                                    <span class="font-black text-gray-900">${loc.qty}</span>
                                </div>
                            `).join('')}
                        </div>
                ` : `<p class="text-sm text-center text-red-500 py-2"><i class="fa-solid fa-triangle-exclamation me-1"></i> Agotado en todas las ubicaciones.</p>`}
            </div>

            ${(Store.company.settings?.show_margin && p.cost > 0) ? `
            <div class="bg-amber-50 p-5 rounded-2xl shadow-sm border border-amber-100 mt-4">
                <div class="flex justify-between items-center mb-1">
                    <h3 class="text-sm font-bold text-amber-800"><i class="fa-solid fa-chart-line me-2"></i> ANÁLISIS DE MARGEN</h3>
                    <span class="text-xs font-bold text-amber-600">Confidencial</span>
                </div>
                <div class="flex justify-between items-center">
                    <span class="text-sm text-amber-700">Margen Estimado:</span>
                    <span class="font-black text-amber-800">${(((p.price - p.cost) / p.price) * 100).toFixed(1)}%</span>
                </div>
            </div>
            ` : ''}
        `;

        // Comprar Floating Bar
        const isOutOfStock = p.qty_available <= 0;
        html += `
            <div class="fixed left-0 right-0 p-4 bg-white/90 glass shadow-[0_-10px_40px_rgba(0,0,0,0.1)] z-[70] rounded-t-3xl" style="bottom: calc(4rem + env(safe-area-inset-bottom));">
                <div class="flex gap-3">
                    <div class="w-1/3 relative">
                        <label class="absolute -top-2 left-3 bg-white px-1 text-[10px] font-bold text-brand-600">Cant.</label>
                        <input type="number" id="buyQty" value="${isOutOfStock ? 0 : 1}" min="1" ${isOutOfStock ? 'disabled' : ''} class="w-full h-14 border-2 border-brand-200 rounded-xl text-center font-black text-xl text-gray-800 focus:outline-none focus:border-brand-500 bg-gray-50 disabled:opacity-50">
                    </div>
                    <button onclick="${isOutOfStock ? '' : `Controllers.Catalog.addToCart(${p.id})`}" 
                            class="flex-1 ${isOutOfStock ? 'bg-gray-400 cursor-not-allowed' : 'bg-brand-600 active:bg-brand-700 shadow-brand-500/30'} text-white font-black rounded-xl shadow-lg transition-transform active:scale-95 flex items-center justify-center gap-2 text-lg"
                            ${isOutOfStock ? 'disabled' : ''}>
                        <i class="fa-solid ${isOutOfStock ? 'fa-circle-xmark' : 'fa-plus-circle'} text-xl"></i> 
                        ${isOutOfStock ? 'SIN STOCK' : 'AGREGAR'}
                    </button>
                </div>
            </div>
        `;

        html += `</div>`;
        return html;
    }
};

Views.Cart = {
    List(cartItems) {
        let html = Views.Navbar('Cesta de Preventa');
        html += '<div class="p-4 slide-in" style="padding-bottom: 300px !important;">';

        if (cartItems.length === 0) {
            html += `
                <div class="flex flex-col items-center justify-center p-10 text-center text-gray-400 mt-10">
                    <div class="w-24 h-24 bg-gray-100 rounded-full flex items-center justify-center mb-4">
                        <i class="fa-solid fa-basket-shopping text-4xl"></i>
                    </div>
                    <h3 class="font-bold text-gray-700 text-lg mb-1">Cesta Vacía</h3>
                    <p class="text-sm">Agrega productos del catálogo para armar un pedido.</p>
                    <button onclick="Router.navigate('catalog')" class="mt-6 font-bold text-brand-600 px-6 py-3 bg-brand-50 rounded-xl w-full"><i class="fa-solid fa-tags me-2"></i>Ir al Catálogo</button>
                </div></div>
            `;
            return html;
        }

        // List
        let total = 0;
        let totalSec = 0;
        let totalThird = 0;
        html += '<div class="space-y-3 mb-6">';
        cartItems.forEach((item, index) => {
            const subtotal = item.qty * item.price_unit;
            total += subtotal;

            if (Store.hasSec()) {
                totalSec += Store.convertAmount(subtotal, 'sec', item.ubs_pricing_type, item.is_nacional);
            }
            if (Store.hasThird()) {
                totalThird += Store.convertAmount(subtotal, 'third', item.ubs_pricing_type, item.is_nacional);
            }

            html += `
                <div class="bg-white p-4 rounded-2xl shadow-sm border border-gray-100 flex gap-3">
                    <div class="flex-1">
                        <h4 class="font-bold text-gray-800 text-sm leading-snug line-clamp-2">${item.name}</h4>
                        ${(item.is_nacional || item.ubs_pricing_type === 'national') ? `
                        <div class="mt-1 flex items-center gap-1 text-[8px] font-bold text-indigo-500 uppercase tracking-tighter">
                            <i class="fa-solid fa-lock"></i> Precio de Lista Oficial
                        </div>` : ''}
                        <div class="flex justify-between items-center mt-2">
                            <p class="text-brand-600 font-bold">${Store.formatMoney(item.price_unit, 'base', item.ubs_pricing_type, item.is_nacional)} <span class="text-xs text-gray-400 font-normal">x ${item.qty}</span></p>
                            <p class="text-gray-800 font-black">${Store.formatMoney(subtotal, 'base', item.ubs_pricing_type, item.is_nacional)}</p>
                        </div>
                    </div>
                    <button onclick="Controllers.Cart.removeItem(${index})" class="w-10 flex items-center justify-center text-red-400 hover:bg-red-50 hover:text-red-600 rounded-lg transition shrink-0">
                        <i class="fa-regular fa-trash-can text-lg"></i>
                    </button>
                </div>
            `;
        });
        html += '</div>';

        // Resumen
        html += `
            <div class="bg-gray-900 text-white p-5 rounded-2xl shadow-xl">
                <p class="text-sm text-gray-400 font-bold uppercase tracking-wider mb-2">Resumen Total</p>
                <div class="flex justify-between items-end flex-wrap gap-1">
                    <span class="text-3xl font-black">${Store.formatMoney(total, 'base')}</span>
                    <div class="flex flex-col items-end gap-0.5 pb-1">
                        ${Store.hasSec() ? `<span class="text-gray-400 font-medium text-sm">${Store.company.secondary_currency.symbol} ${totalSec.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>` : ''}
                        ${Store.hasThird() ? `<span class="text-gray-500 font-medium text-xs">${Store.company.third_currency.symbol} ${totalThird.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</span>` : ''}
                    </div>
                </div>
            </div>
        `;

        // Checkout Bar
        html += `
            <div class="fixed bottom-16 left-0 right-0 p-4 bg-white/90 glass shadow-[0_-10px_40px_rgba(0,0,0,0.1)] z-50 rounded-t-3xl">
                <button onclick="Controllers.Cart.submit(${total})" class="w-full bg-brand-600 text-white font-black py-4 rounded-xl shadow-lg shadow-brand-500/30 transition-transform active:scale-95 flex items-center justify-center gap-2 text-lg">
                    ENVIAR A CAJA <i class="fa-solid fa-paper-plane ms-1"></i>
                </button>
            </div>
        `;

        html += '</div>';
        return html;
    }
};

Views.Settings = function () {
    const config = Store.company.settings || {};
    let html = Views.Navbar('Configuración APP', true, 'dashboard');
    html += `
        <div class="p-4 slide-in space-y-4" style="padding-bottom: 250px !important;">
            <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100">
                <h3 class="font-bold text-gray-800 mb-4 flex items-center gap-2">
                    <i class="fa-solid fa-sliders text-brand-500"></i> Parámetros de Sincronización
                </h3>
                <div class="space-y-4">
                    <div class="flex justify-between items-center">
                        <label class="text-sm text-gray-600">Forzar Tasa 1:1 (Nacional)</label>
                        <span class="px-2 py-1 rounded-md text-[10px] font-bold ${config.force_nacional_1to1 ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'} uppercase">
                            ${config.force_nacional_1to1 ? 'Activo' : 'Inactivo'}
                        </span>
                    </div>
                    <div class="flex justify-between items-center">
                        <label class="text-sm text-gray-600">Requerir Cliente en Cesta</label>
                        <span class="px-2 py-1 rounded-md text-[10px] font-bold ${config.require_customer ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'} uppercase">
                            ${config.require_customer ? 'Activo' : 'Inactivo'}
                        </span>
                    </div>
                    <div class="flex justify-between items-center">
                        <label class="text-sm text-gray-600">Ver Análisis de Márgenes</label>
                        <span class="px-2 py-1 rounded-md text-[10px] font-bold ${config.show_margin ? 'bg-green-100 text-green-700' : 'bg-red-100 text-red-700'} uppercase">
                            ${config.show_margin ? 'Soportado' : 'No Disponible'}
                        </span>
                    </div>
                </div>
                <button onclick="SyncManager.syncCatalog(true)" class="w-full mt-6 bg-gray-50 text-gray-700 font-bold py-3 rounded-xl border border-gray-200 active:bg-gray-100 transition">
                    <i class="fa-solid fa-refresh me-2"></i> Sincronización Forzada
                </button>
            </div>

            <div class="bg-white p-5 rounded-2xl shadow-sm border border-gray-100">
                <h3 class="font-bold text-gray-800 mb-4 flex items-center gap-2">
                    <i class="fa-solid fa-info-circle text-blue-500"></i> Información del Sistema
                </h3>
                <div class="space-y-2 text-sm">
                    <div class="flex justify-between">
                        <span class="text-gray-500">Vendedor:</span>
                        <span class="font-medium text-gray-800">${Store.vendedor.name}</span>
                    </div>
                    <div class="flex justify-between">
                        <span class="text-gray-500">Compañía:</span>
                        <span class="font-medium text-gray-800">${Store.company.name}</span>
                    </div>
                    <div class="flex justify-between">
                        <span class="text-gray-500">Última Sync:</span>
                        <span class="font-medium text-gray-800">${localStorage.getItem('ubs_pwa_last_sync_v4') || 'Nunca'}</span>
                    </div>
                </div>
            </div>
            
            <div class="mt-4 flex justify-between items-center text-[10px] text-gray-400 font-medium px-2">
                <span>Versión del Sistema</span>
                <span>v6.0.0 (SYNC & INVENTORY)</span>
            </div>
            
            <button onclick="Store.logout()" class="w-full bg-red-50 text-red-600 font-bold py-4 rounded-xl border border-red-100 active:bg-red-100 transition">
                <i class="fa-solid fa-sign-out-alt me-2"></i> Cerrar Sesión
            </button>
        </div>
    `;
    return html;
};

const Controllers = {
    UI: {
        showModal(title, message, icon = 'fa-circle-check', color = 'brand-600') {
            const container = document.createElement('div');
            container.id = "modal-container";
            container.innerHTML = Views.Modal(title, message, icon, color);
            document.body.appendChild(container);
        },
        hideModal() {
            document.getElementById('modal-container')?.remove();
        },
        async installApp() {
            if (Store.deferredPrompt) {
                // Mostrar el popup de instalación nativo
                Store.deferredPrompt.prompt();
                // Esperar la respuesta del usuario
                const { outcome } = await Store.deferredPrompt.userChoice;
                if (outcome === 'accepted') {
                    console.log('User accepted the install prompt');
                } else {
                    console.log('User dismissed the install prompt');
                }
                // Limpiar el guardado pues solo se puede usar una vez
                Store.deferredPrompt = null;
                // Re-renderizar dashboard para ocultar botón
                if (Store.currentView === 'dashboard') Router.render();
            }
        },
        showToast(productName, qty, price) {
            // Eliminar toast anterior si existe
            document.getElementById('ubs-toast')?.remove();

            const toast = document.createElement('div');
            toast.id = 'ubs-toast';
            toast.style.cssText = 'position:fixed;bottom:80px;left:50%;transform:translateX(-50%) translateY(30px);z-index:200;opacity:0;transition:all .35s cubic-bezier(.4,0,.2,1);pointer-events:none;width:calc(100% - 32px);max-width:400px;';
            toast.innerHTML = `
                <div class="bg-gray-900 text-white rounded-2xl shadow-2xl px-5 py-4 flex items-center gap-4">
                    <div class="w-12 h-12 bg-brand-500 rounded-full flex items-center justify-center shrink-0">
                        <i class="fa-solid fa-check text-xl"></i>
                    </div>
                    <div class="flex-1 min-w-0">
                        <p class="font-bold text-sm leading-tight truncate">${productName}</p>
                        <p class="text-gray-400 text-xs mt-0.5">${qty} ud${qty > 1 ? 's' : ''}. × ${Store.formatMoney(price)}</p>
                    </div>
                    <button onclick="Router.navigate('cart')" class="bg-brand-600 text-white text-xs font-bold px-3 py-2 rounded-lg shrink-0 pointer-events-auto active:scale-95 transition">
                        VER <i class="fa-solid fa-arrow-right ms-1"></i>
                    </button>
                </div>
            `;
            document.body.appendChild(toast);

            // Animar entrada
            requestAnimationFrame(() => {
                toast.style.opacity = '1';
                toast.style.transform = 'translateX(-50%) translateY(0)';
            });

            // Auto-dismiss
            setTimeout(() => {
                toast.style.opacity = '0';
                toast.style.transform = 'translateX(-50%) translateY(30px)';
                setTimeout(() => toast.remove(), 400);
            }, 2500);
        }
    },
    Login: {
        async submit(event) {
            const code = document.getElementById('pinInput').value;
            if (code.length < 4) return Controllers.UI.showModal("Atención", "Ingrese un PIN válido", "fa-triangle-exclamation", "orange-500");

            const btn = event ? event.currentTarget : document.querySelector('button');
            const originalContent = btn.innerHTML;
            btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i>';
            btn.disabled = true;

            const res = await API.call('auth', { code });

            btn.innerHTML = originalContent;
            btn.disabled = false;

            if (res && res.success) {
                Store.saveSession(res);
                Router.navigate('dashboard');
            } else {
                Controllers.UI.showModal("Acceso Denegado", res?.error || "PIN Incorrecto", "fa-circle-xmark", "red-500");
            }
        }
    },
    Customers: {
        async init() {
            const res = await API.call('customers', { company_id: Store.company.id, search_term: '' });
            if (res && res.success) {
                document.getElementById('customers-container').innerHTML = Views.Customers.List(res.customers);
            }
        },
        async search(event) {
            const term = document.getElementById('customerSearch').value;
            const res = await API.call('customers', { company_id: Store.company.id, search_term: term });
            if (res && res.success) {
                document.getElementById('app').innerHTML = Views.Customers.List(res.customers);
                const input = document.getElementById('customerSearch');
                if (input) {
                    input.value = term;
                    input.focus();
                }
            }
        },
        select(id, name) {
            Store.selectedCustomer = { id, name };
            Router.navigate('catalog');
        },
        async submitForm(event) {
            const name = document.getElementById('c_name').value;
            const vat = document.getElementById('c_vat').value;
            if (!name || !vat) return Controllers.UI.showModal("Campo Requerido", "Nombre y Cédula/RIF son obligatorios.", "fa-triangle-exclamation", "orange-500");

            const vals = {
                name, vat,
                company_id: Store.company.id,
                phone: document.getElementById('c_phone').value,
                email: document.getElementById('c_email').value
            };

            const btn = event.currentTarget;
            const oldContent = btn.innerHTML;
            btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> Guardando...';
            btn.disabled = true;

            const res = await API.call('customer/create', vals);
            if (res && res.success) {
                this.select(res.partner_id, res.name);
            } else {
                Controllers.UI.showModal("Error", res?.error || "Error al crear cliente.", "fa-circle-xmark", "red-500");
                btn.innerHTML = oldContent;
                btn.disabled = false;
            }
        }
    },
    Catalog: {
        async init() {
            // 1. Cargar desde DB Local primero (Instantáneo)
            let products = await DBManager.getAllProducts();

            // 2. Si no hay nada, o para actualizar en segundo plano
            if (products.length === 0) {
                const container = document.getElementById('catalog-container');
                if (container) container.innerHTML = `
                    <div class="flex flex-col items-center justify-center p-20 text-gray-400">
                        <i class="fa-solid fa-cloud-download fa-bounce text-4xl mb-4"></i>
                        <p>Descargando catálogo inicial...</p>
                    </div>
                `;
                await SyncManager.syncCatalog(true);
                products = await DBManager.getAllProducts();
            } else {
                // Sincronizar delta en background
                SyncManager.syncCatalog();
            }

            Store._lastCatalog = products;
            const container = document.getElementById('catalog-container');
            if (container) container.innerHTML = Views.Catalog.List(products);
        },
        filterLocal(event) {
            const term = event.target.value.toLowerCase();
            const cards = document.querySelectorAll('.product-card');
            cards.forEach(card => {
                if (card.dataset.name.includes(term)) card.style.display = 'flex';
                else card.style.display = 'none';
            });
        },
        viewDetail(id) {
            const prod = Store._lastCatalog.find(p => p.id === id);
            if (prod) {
                Store.selectedProduct = prod;
                Router.navigate('productDetail');
            }
        },
        addToCart(id) {
            if (!Store.selectedProduct) return;
            const prod = Store.selectedProduct;

            if (prod.qty_available <= 0) {
                return Controllers.UI.showModal("Sin Inventario", "No se puede añadir este producto porque no hay existencias.", "fa-triangle-exclamation", "red-500");
            }

            const qty = parseInt(document.getElementById('buyQty').value) || 1;

            let finalPrice = prod.price;
            if (prod.price_rules && prod.price_rules.length > 0) {
                prod.price_rules.forEach(r => {
                    if (qty >= r.min_qty) finalPrice = r.price;
                });
            }

            Store.addToCart(prod, qty, finalPrice, prod.ubs_pricing_type, prod.is_nacional);

            // Toast de confirmación
            Controllers.UI.showToast(prod.name, qty, finalPrice);
        }
    },
    Cart: {
        init() {
            document.getElementById('cart-container').innerHTML = Views.Cart.List(Store.cart);
        },
        removeItem(index) {
            Store.cart.splice(index, 1);
            Store.saveCart();
            this.init();
        },
        async submit() {
            if (Store.company.settings?.require_customer && !Store.selectedCustomer) {
                Controllers.UI.showModal("Atención", "Debes seleccionar un cliente para enviar el pedido.", "fa-user-tag", "orange-500");
                Router.navigate('customers');
                return;
            }

            const btn = event.currentTarget;
            btn.innerHTML = '<i class="fa-solid fa-circle-notch fa-spin"></i> ENVIANDO...';
            btn.disabled = true;

            const orderData = {
                vendedor_id: Store.vendedor.id,
                partner_id: Store.selectedCustomer.id,
                lines: Store.cart
            };

            const res = await API.call('order/submit', orderData);
            if (res && res.success) {
                Controllers.UI.showModal("¡Éxito!", `Pedido ${res.order_name} enviado con éxito a la caja registradora.`, "fa-circle-check", "brand-600");
                Store.cart = [];
                Store.saveCart();
                Store.selectedCustomer = null;
                Router.navigate('dashboard');
            } else {
                Controllers.UI.showModal("Error", res?.error || 'Desconocido', "fa-circle-xmark", "red-500");
                btn.innerHTML = 'ENVIAR A CAJA <i class="fa-solid fa-paper-plane ms-1"></i>';
                btn.disabled = false;
            }
        }
    }
};

// Iniciar PWA Listeners
Store.initPWA();

// Arrancar App
document.addEventListener('DOMContentLoaded', () => {
    if (Store.token) {
        Router.navigate('dashboard');
    } else {
        Router.navigate('login');
    }
});
