/** @odoo-module */
import { Component, xml, useState } from "@odoo/owl";

export class Catalog extends Component {
    static template = xml`
        <div class="catalog-container p-4 bg-slate-50">
            <div class="mb-6 relative group">
                <input type="text" 
                       placeholder="Buscar productos..." 
                       class="w-full bg-white border border-slate-200/60 p-4 rounded-2xl text-slate-800 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/5 transition-all outline-none pl-12 shadow-sm text-sm"
                       t-on-input="onSearch"/>
                <span class="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors text-lg">🔍</span>
            </div>
            
            <div t-if="!filteredProducts.length" class="text-center py-12 bg-white/50 rounded-3xl border-2 border-dashed border-slate-200">
                <span class="text-4xl block mb-4 grayscale opacity-20">📦</span>
                <p class="text-slate-400 font-bold text-sm tracking-tight">No se encontraron productos</p>
            </div>

            <div class="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                <t t-foreach="filteredProducts" t-as="product" t-key="product.id">
                    <div class="bg-white p-4 rounded-3xl shadow-sm hover:shadow-indigo-500/10 hover:-translate-y-0.5 transition-all cursor-pointer group relative border border-slate-100"
                         t-on-click="() => props.onProductSelect(product)">
                        
                        <div class="h-32 bg-slate-50 rounded-xl mb-3 overflow-hidden relative flex items-center justify-center">
                            <img t-att-src="product.image_url" class="w-24 h-24 object-contain" loading="lazy"/>
                            <div class="absolute inset-0 bg-indigo-500/5 opacity-0 group-hover:opacity-100 transition-opacity"></div>
                            <div t-if="product.qty_available &lt;= 0" class="absolute inset-0 bg-white/60 backdrop-blur-[2px] flex items-center justify-center">
                                <span class="bg-red-500 text-white text-[9px] font-bold uppercase px-2 py-0.5 rounded shadow-lg">Agotado</span>
                            </div>
                        </div>

                        <div class="px-0.5">
                            <div class="flex justify-between items-start mb-1 gap-2">
                                <h3 class="font-bold text-slate-800 leading-snug tracking-tight text-sm group-hover:text-indigo-600 transition-colors line-clamp-2" t-esc="product.name"/>
                                <span class="bg-slate-100 text-slate-500 text-[10px] font-bold uppercase px-2 py-0.5 rounded-md flex-shrink-0" t-esc="product.uom"/>
                            </div>
                            <p class="text-slate-400 text-[10px] font-mono mb-4 uppercase tracking-widest" t-esc="product.default_code"/>
                            
                            <div class="flex items-end justify-between pt-1 border-t border-slate-50">
                                <div>
                                    <span class="block text-[10px] uppercase font-bold text-slate-300 tracking-wider mb-0.5">Precio</span>
                                    <span class="text-base font-extrabold text-indigo-600 tracking-tight" t-esc="props.formatCurrency(product.lst_price)"/>
                                </div>
                                <div t-attf-class="text-right px-2 py-1 rounded-xl border #{product.qty_available > 0 ? 'bg-indigo-50 border-indigo-100 text-indigo-600' : 'bg-red-50 border-red-100 text-red-500'}">
                                    <span class="block text-[9px] uppercase font-bold opacity-60">Stock</span>
                                    <span class="text-sm font-extrabold" t-esc="product.qty_available"/>
                                </div>
                            </div>
                        </div>
                    </div>
                </t>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({ searchTerm: '' });
        console.log("[Catalog] Setup with products count:", this.props.products?.length || 0);
    }

    get filteredProducts() {
        if (!this.props.products) return [];
        const q = (this.state.searchTerm || '').toLowerCase();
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
