/** @odoo-module */
import { Component, xml, useState } from "@odoo/owl";

export class Cart extends Component {
    static template = xml`
        <div class="cart-container p-4 bg-slate-50 min-h-screen">
            <h2 class="text-xl font-extrabold text-slate-800 mb-6 tracking-tight">Mi Carrito</h2>
            
            <div t-if="!props.items.length" class="text-center py-12 bg-white rounded-3xl shadow-premium border border-white">
                <span class="text-5xl block mb-4 grayscale opacity-20">🛒</span>
                <p class="text-slate-400 font-bold text-sm">Tu carrito está vacío</p>
                <button class="mt-6 text-indigo-600 bg-indigo-50 px-6 py-3 rounded-xl hover:bg-indigo-100 transition-all font-black uppercase text-[10px] tracking-widest shadow-sm"
                        t-on-click="props.onBackToCatalog">
                    Explorar Catálogo
                </button>
            </div>
            
            <div t-else="" class="flex flex-col gap-4">
                
                <div t-if="props.partnerName" class="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl flex justify-between items-center group cursor-pointer hover:bg-indigo-100/50 transition-colors" t-on-click="props.onChangeCustomer">
                    <div class="flex items-center gap-3">
                        <div class="w-10 h-10 bg-white rounded-xl flex items-center justify-center shadow-sm text-indigo-500 text-lg">
                            <span>👤</span>
                        </div>
                        <div>
                            <span class="block text-[9px] font-bold text-indigo-400 uppercase tracking-widest mb-0.5">Cliente Seleccionado</span>
                            <span class="block font-extrabold text-sm text-indigo-900" t-esc="props.partnerName"/>
                        </div>
                    </div>
                    <span class="text-indigo-400 font-bold text-[10px] uppercase tracking-wider group-hover:text-indigo-600">Cambiar</span>
                </div>

                <t t-foreach="props.items" t-as="item" t-key="item.id">
                    <div class="bg-white p-3.5 rounded-2xl shadow-premium flex justify-between items-center group transition-all border border-white">
                        <div class="flex items-center gap-3.5 flex-grow">
                            <div class="w-10 h-10 bg-slate-50 rounded-lg overflow-hidden flex-shrink-0 flex items-center justify-center">
                                <img t-att-src="'/ubs_portal/image/' + item.id" class="w-8 h-8 object-contain"/>
                            </div>
                            <div class="flex-grow">
                                <p class="font-bold text-slate-800 text-sm leading-tight line-clamp-1" t-esc="item.name"/>
                                <div class="flex items-center gap-2 mt-0.5">
                                    <span class="text-[10px] text-slate-400 font-bold uppercase tracking-wider" t-esc="props.formatCurrency(item.price)"/>
                                    <span t-if="item.pricelistName" 
                                          class="text-[8px] bg-indigo-50 text-indigo-500 px-1.5 py-0.5 rounded font-black uppercase tracking-tighter" 
                                          t-esc="item.pricelistName"/>
                                </div>
                            </div>
                        </div>
                        
                        <div class="flex items-center gap-4">
                            <div class="flex items-center bg-slate-50 rounded-lg overflow-hidden border border-slate-100 shadow-inner">
                                <button class="p-2 px-3 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all font-bold text-sm" t-on-click="() => props.updateQty(item.id, -1)">-</button>
                                <span class="px-1 font-extrabold text-indigo-600 w-6 text-center text-sm" t-esc="item.qty"/>
                                <button class="p-2 px-3 text-slate-400 hover:text-indigo-600 hover:bg-indigo-50 transition-all font-bold text-sm" t-on-click="() => props.updateQty(item.id, 1)">+</button>
                            </div>
                            <div class="text-right min-w-[80px]">
                                <span class="font-extrabold text-slate-800 text-base tracking-tight" 
                                      t-esc="props.formatCurrency(item.price * item.qty)"/>
                            </div>
                        </div>
                    </div>
                </t>
                
                <div class="mt-8 bg-white p-6 rounded-3xl shadow-premium border border-slate-100 relative overflow-hidden">
                    <div class="flex justify-between items-center mb-6 relative z-10">
                        <div>
                            <span class="text-slate-400 font-bold uppercase text-[10px] tracking-widest mb-0.5 block">Total</span>
                            <span class="text-slate-400 text-xs font-medium italic">Neto a pagar</span>
                        </div>
                        <span class="text-2xl font-extrabold text-indigo-600 tracking-tight" t-esc="props.formatCurrency(totalAmount)"/>
                    </div>
                    
                    <div class="mb-6 relative z-10" t-if="props.company.secondary_currency">
                        <label class="block text-[9px] uppercase text-slate-400 font-black tracking-widest mb-3 text-center">Selecciona Moneda de Pago</label>
                        <div class="flex gap-3">
                            <button t-attf-class="flex-1 py-3 rounded-2xl font-black text-sm border-2 transition-all #{state.paymentCurrency === 'base' ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-md transform -translate-y-0.5' : 'border-slate-100 bg-white text-slate-400 hover:bg-slate-50'}"
                                    t-on-click="() => state.paymentCurrency = 'base'">
                                <span t-esc="props.company.currency_symbol"/>
                            </button>
                            <button t-attf-class="flex-1 py-3 rounded-2xl font-black text-sm border-2 transition-all #{state.paymentCurrency === 'sec' ? 'border-indigo-600 bg-indigo-50 text-indigo-700 shadow-md transform -translate-y-0.5' : 'border-slate-100 bg-white text-slate-400 hover:bg-slate-50'}"
                                    t-on-click="() => state.paymentCurrency = 'sec'">
                                <span t-esc="props.company.secondary_currency.symbol"/>
                            </button>
                        </div>
                    </div>

                    <button class="w-full bg-indigo-600 hover:bg-indigo-700 py-3.5 px-4 rounded-xl font-extrabold text-base text-white transition-all shadow-xl shadow-indigo-100 active:scale-95 relative z-10 flex items-center justify-center gap-3"
                            t-on-click="() => props.onCheckout(state.paymentCurrency)">
                        <span>Confirmar Pedido</span>
                        <span class="text-xl">🚀</span>
                    </button>
                </div>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({ paymentCurrency: 'base' });
    }

    get totalAmount() {
        return this.props.items.reduce((sum, item) => sum + (item.price * item.qty), 0);
    }
}
