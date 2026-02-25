/** @odoo-module */
import { Component, xml, useState, onWillStart } from "@odoo/owl";

export class ProductDetail extends Component {
    static template = xml`
        <div class="product-detail p-4 bg-slate-50">
            <button class="mb-5 text-slate-400 flex items-center gap-2 hover:text-indigo-600 transition-all group font-black uppercase text-[8px] tracking-widest" t-on-click="props.onBack">
                <span class="group-hover:-translate-x-1 transition-transform text-base">←</span> Volver
            </button>
            
            <div class="bg-white p-5 rounded-3xl shadow-premium relative overflow-hidden border border-white">
                <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <!-- Image & Info -->
                    <div class="space-y-5">
                        <div class="h-48 bg-slate-50 rounded-2xl overflow-hidden shadow-inner flex items-center justify-center relative p-6">
                            <img t-att-src="props.product.image_url" class="w-32 h-32 object-contain"/>
                            <div t-if="props.product.qty_available &lt;= 0" class="absolute inset-0 bg-white/40 backdrop-blur-[2px] flex items-center justify-center">
                                <span class="bg-red-500 text-white text-[10px] font-bold uppercase px-3 py-1.5 rounded-md shadow-lg">Sin Existencias</span>
                            </div>
                        </div>
                        
                        <div>
                            <h2 class="text-lg font-black text-slate-800 mb-0.5 leading-tight" t-esc="props.product.name"/>
                            <div class="flex items-center gap-2">
                                <span class="text-slate-400 font-mono text-[9px] uppercase tracking-wider" t-esc="props.product.default_code"/>
                                <span class="w-0.5 h-0.5 bg-slate-200 rounded-full"></span>
                                <span class="text-[8px] uppercase tracking-widest text-indigo-500 font-black" t-esc="props.product.uom"/>
                            </div>
                        </div>

                        <button t-att-disabled="props.product.qty_available &lt;= 0"
                                t-attf-class="w-full p-3.5 rounded-xl font-black text-sm transition-all flex justify-center items-center gap-2 shadow-md #{props.product.qty_available > 0 ? 'bg-indigo-600 text-white hover:bg-indigo-700 shadow-indigo-100' : 'bg-slate-100 text-slate-400 cursor-not-allowed shadow-none'}"
                                t-on-click="() => props.onAddToCart(props.product, state.prices)">
                            <span t-if="props.product.qty_available > 0">🛒 Añadir al Carrito</span>
                            <span t-else="">Agotado</span>
                        </button>
                    </div>
                    
                    <!-- Details -->
                    <div class="space-y-6">
                        <div>
                            <h3 class="font-black uppercase text-[8px] tracking-[0.2em] text-indigo-600 mb-3 ml-1">Precios</h3>
                            <div class="space-y-2">
                                <div class="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                    <label class="block text-[10px] uppercase text-slate-400 font-bold tracking-widest mb-1">Precio Unitario</label>
                                    <p class="text-2xl font-extrabold text-indigo-600 tracking-tight" t-esc="props.formatCurrency(props.product.lst_price)"/>
                                </div>
                                <t t-foreach="state.prices" t-as="pl" t-key="pl.id">
                                    <div class="bg-slate-50 p-3 rounded-xl border border-slate-100">
                                        <div class="flex justify-between items-center mb-0.5">
                                            <span class="font-bold text-slate-500 text-[11px]" t-esc="pl.name"/>
                                            <span class="text-indigo-600 font-extrabold text-sm tracking-tight" t-esc="props.formatCurrency(pl.price)"/>
                                        </div>
                                        <div t-if="pl.rules.length" class="mt-1.5 pt-1.5 border-t border-slate-200/40 space-y-1">
                                            <t t-foreach="pl.rules" t-as="rule" t-key="rule.min_qty">
                                                <div class="flex justify-between text-[9px] items-center">
                                                    <span class="text-slate-400 font-bold italic">+<t t-esc="rule.min_qty"/> und.</span>
                                                    <span class="text-indigo-600 font-black" t-esc="props.formatCurrency(rule.price)"/>
                                                </div>
                                            </t>
                                        </div>
                                    </div>
                                </t>
                            </div>
                        </div>

                        <div>
                            <h3 class="font-black uppercase text-[8px] tracking-[0.2em] text-emerald-600 mb-3 ml-1">Stock Regional</h3>
                            <div class="bg-slate-50 rounded-xl border border-slate-100 divide-y divide-slate-100 overflow-hidden">
                                <t t-foreach="state.stock" t-as="row" t-key="row.company_name">
                                    <div class="flex justify-between items-center p-3">
                                        <span class="text-slate-500 font-bold text-[10px]" t-esc="row.company_name"/>
                                        <span t-attf-class="min-w-[30px] text-center py-1 px-2 rounded-lg font-black text-[9px] border shadow-sm #{row.qty > 0 ? 'bg-emerald-50 text-emerald-600 border-emerald-100' : 'bg-red-50 text-red-500 border-red-100'}" 
                                              t-esc="row.qty"/>
                                    </div>
                                </t>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({
            prices: [],
            stock: [],
            loading: true
        });

        onWillStart(async () => {
            await this.loadExtendedInfo();
        });
    }

    async loadExtendedInfo() {
        if (!this.props.product) return;
        try {
            // Cargar precios
            const priceData = await this.jsonRpc('/ubs_portal/prices', {
                company_id: this.props.companyId,
                product_ids: [this.props.product.id],
                partner_id: this.props.partnerId || null
            });
            if (priceData && priceData.success) {
                this.state.prices = priceData.prices[this.props.product.id]?.lists || [];
            }

            // Cargar stock multi-empresa
            const stockData = await this.jsonRpc('/ubs_portal/stock_multi', {
                product_id: this.props.product.id
            });
            if (stockData && stockData.success) {
                this.state.stock = stockData.stock || [];
            }
        } catch (e) {
            console.error("Error loading extended info", e);
        } finally {
            this.state.loading = false;
        }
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
}
