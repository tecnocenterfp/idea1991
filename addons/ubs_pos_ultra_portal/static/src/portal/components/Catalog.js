/** @odoo-module */
import { Component, xml, useState } from "@odoo/owl";

export class Catalog extends Component {
    static template = xml`
        <div class="catalog-container p-4 sm:p-6 lg:p-8 bg-slate-50/50 min-h-full">
            <!-- Search & Filters Bar -->
            <div class="mb-8 max-w-4xl mx-auto flex flex-col sm:flex-row gap-4">
                <div class="flex-1 relative group">
                    <input type="text" 
                           placeholder="Buscar por nombre o código..." 
                           class="w-full bg-white border-2 border-slate-100 p-4 rounded-2xl text-slate-800 focus:border-indigo-500/50 focus:ring-8 focus:ring-indigo-500/5 transition-all outline-none pl-12 shadow-sm text-sm font-medium"
                           t-on-input="onSearch"/>
                    <span class="absolute left-5 top-1/2 -translate-y-1/2 grayscale group-focus-within:grayscale-0 transition-all text-xl">🔍</span>
                </div>
                
                <!-- Category Summary (Optional/Compact) -->
                <div class="flex items-center gap-2 overflow-x-auto pb-1 no-scrollbar">
                    <span class="px-4 py-2 bg-indigo-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest shadow-lg shadow-indigo-100 whitespace-nowrap">Todo</span>
                    <span class="px-4 py-2 bg-white text-slate-400 rounded-xl text-[10px] font-black uppercase tracking-widest border border-slate-100 whitespace-nowrap hover:bg-slate-50 transition-colors cursor-pointer">Favoritos</span>
                </div>
            </div>
            
            <div t-if="!filteredProducts.length" class="text-center py-24 bg-white/40 rounded-[40px] border-2 border-dashed border-slate-200/60 max-w-4xl mx-auto animate-pulse-subtle">
                <span class="text-6xl block mb-6 grayscale opacity-10">🛍️</span>
                <p class="text-slate-400 font-black text-xs uppercase tracking-[0.3em]">No hay coincidencias</p>
                <button t-on-click="() => state.searchTerm = ''" class="mt-4 text-indigo-500 font-bold text-sm underline opacity-60">Limpiar búsqueda</button>
            </div>

            <div class="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-4 sm:gap-6">
                <t t-foreach="filteredProducts" t-as="product" t-key="product.id">
                    <div class="bg-white p-3 sm:p-4 rounded-[2rem] shadow-[0_8px_30px_rgb(0,0,0,0.02)] hover:shadow-[0_20px_40px_rgba(79,70,229,0.08)] hover:-translate-y-1.5 transition-all duration-500 cursor-pointer group relative border border-slate-100/50 flex flex-col"
                         t-on-click="() => props.onProductSelect(product)">
                        
                        <!-- Image Container -->
                        <div class="aspect-square bg-slate-50/50 rounded-3xl mb-4 overflow-hidden relative flex items-center justify-center border border-slate-50 group-hover:bg-slate-50 transition-colors">
                            <img t-att-src="product.image_url" 
                                 class="w-full h-full object-contain p-4 group-hover:scale-110 transition-transform duration-700 ease-out" 
                                 loading="lazy"
                                 onerror="this.src='/web/static/img/placeholder.png'; this.style.opacity='0.4';"/>
                            
                            <div class="absolute inset-0 bg-indigo-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            
                            <!-- Stock Badge Overlay -->
                            <div t-if="product.qty_available &lt;= 0" class="absolute inset-0 bg-white/40 backdrop-blur-[1px] flex items-center justify-center p-2">
                                <span class="bg-rose-500/90 text-white text-[8px] font-black uppercase px-2.5 py-1 rounded-lg shadow-xl tracking-tighter">SIN STOCK</span>
                            </div>
                            <div t-elif="product.qty_available &lt; 5" class="absolute top-2 right-2">
                                <span class="bg-amber-100/80 backdrop-blur-md text-amber-700 text-[8px] font-black px-2 py-1 rounded-lg border border-amber-200">¡ÚLTIMAS!</span>
                            </div>
                        </div>

                        <!-- Product Info -->
                        <div class="flex flex-col flex-1 px-1">
                            <div class="flex justify-between items-start mb-1.5 gap-2">
                                <h3 class="font-black text-slate-800 leading-tight tracking-tight text-xs sm:text-sm group-hover:text-indigo-600 transition-colors line-clamp-2 uppercase min-h-[2.4em]" t-esc="product.name"/>
                            </div>
                            
                            <div class="flex items-center justify-between mb-4">
                                <span class="text-[9px] font-black text-slate-300 uppercase tracking-widest truncate max-w-[70%]" t-esc="product.default_code"/>
                                <span class="bg-slate-50 text-slate-400 text-[8px] font-black uppercase px-1.5 py-0.5 rounded border border-slate-100" t-esc="product.uom"/>
                            </div>
                            
                            <!-- Price & Stock Section -->
                            <div class="mt-auto pt-3 border-t border-slate-50 flex items-center justify-between">
                                <div class="flex flex-col">
                                    <span class="text-base sm:text-lg font-black text-indigo-600 tracking-tighter" t-esc="props.formatCurrency(product.lst_price)"/>
                                </div>
                                <div t-attf-class="flex flex-col items-end px-2 py-1 rounded-xl border transition-colors #{product.qty_available > 0 ? 'bg-emerald-50/50 border-emerald-100 text-emerald-600' : 'bg-rose-50/50 border-rose-100 text-rose-500'}">
                                    <span class="text-[9px] font-black leading-none" t-esc="product.qty_available"/>
                                    <span class="text-[7px] font-black uppercase opacity-60 mt-0.5 tracking-tighter">DISP.</span>
                                </div>
                            </div>
                        </div>

                        <!-- Quick Add Indicator (Mobile Only) -->
                        <div class="lg:hidden absolute bottom-2 right-2 w-8 h-8 bg-indigo-600 rounded-full flex items-center justify-center text-white shadow-lg shadow-indigo-200 opacity-0 transform translate-y-2 group-hover:opacity-100 group-hover:translate-y-0 transition-all">
                            <span class="text-xl">+</span>
                        </div>
                    </div>
                </t>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({ searchTerm: '' });
    }

    get filteredProducts() {
        if (!this.props.products) return [];
        const q = (this.state.searchTerm || '').toLowerCase().trim();
        if (!q) return this.props.products;

        return this.props.products.filter(p => {
            const name = (p.name || '').toLowerCase();
            const code = (p.default_code || '').toLowerCase();
            return name.includes(q) || code.includes(q);
        });
    }

    onSearch(ev) {
        this.state.searchTerm = ev.target.value || '';
    }
}
