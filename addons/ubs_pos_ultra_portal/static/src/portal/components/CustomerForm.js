/** @odoo-module */
import { Component, xml, useState } from "@odoo/owl";

export class CustomerForm extends Component {
    static template = xml`
        <div class="customer-view p-4 bg-slate-50 min-h-screen">
            <h2 class="text-xl font-extrabold text-slate-800 mb-6 tracking-tight">Clientes</h2>
            
            <div class="mb-6 relative group">
                <input type="text" 
                       t-model="state.searchTerm"
                       t-on-input="searchCustomers"
                       placeholder="Buscar cliente..." 
                       class="w-full bg-white border border-slate-200/60 py-3 px-4 rounded-xl text-slate-800 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/5 transition-all outline-none pl-12 shadow-sm font-semibold text-sm"/>
                <span class="absolute left-5 top-1/2 -translate-y-1/2 text-slate-300 group-focus-within:text-indigo-500 transition-colors text-lg">🔍</span>
            </div>

            <div class="mb-6">
                <button class="w-full bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold py-3 px-4 rounded-xl border border-indigo-200 transition-all shadow-sm flex items-center justify-center gap-2"
                        t-on-click="loadAllCustomers">
                    <span class="text-lg">👥</span> Ver listado de clientes recientes
                </button>
            </div>

            <div t-if="state.customers.length" class="space-y-3 mb-10">
                <p class="text-[10px] uppercase font-bold text-slate-400 tracking-[0.2em] mb-2 ml-2">Encontrados</p>
                <t t-foreach="state.customers" t-as="c" t-key="c.id">
                    <div class="bg-white p-4 rounded-2xl shadow-premium border border-white hover:border-indigo-400 hover:bg-indigo-50/20 transition-all cursor-pointer group flex justify-between items-center"
                         t-on-click="() => props.onCustomerCreated(c.id, c.name)">
                        <div>
                            <p class="font-bold text-slate-800 text-sm group-hover:text-indigo-600 transition-colors" t-esc="c.name"/>
                            <div class="flex gap-2.5 mt-0.5">
                                <span class="text-[10px] text-slate-400 font-bold" t-esc="c.mobile || 'Sin móvil'"/>
                            </div>
                        </div>
                        <span class="text-indigo-200 group-hover:text-indigo-500 transition-colors text-sm">➜</span>
                    </div>
                </t>
            </div>

            <div class="bg-white p-8 rounded-3xl shadow-premium border border-white relative overflow-hidden">
                <div class="absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-indigo-500/10 to-transparent"></div>
                
                <h3 class="text-base font-extrabold text-slate-800 mb-6 tracking-tight flex items-center gap-2">
                    <span class="text-lg">✨</span> Registro Nuevo
                </h3>

                <div class="space-y-4">
                    <div>
                        <label class="block text-[10px] uppercase text-slate-400 font-bold tracking-widest mb-2 ml-1">Nombre Completo</label>
                        <input type="text" t-model="state.name" placeholder="Ej. Juan Pérez" 
                               class="w-full bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-slate-800 placeholder:text-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/5 transition-all outline-none font-bold text-sm"/>
                    </div>
                    <div>
                        <label class="block text-[10px] uppercase text-slate-400 font-bold tracking-widest mb-2 ml-1">Cédula / Móvil</label>
                        <input type="text" t-model="state.mobile" placeholder="Ej: V-12345678" 
                               class="w-full bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-slate-800 placeholder:text-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/5 transition-all outline-none font-bold text-sm"/>
                    </div>
                    <div>
                        <label class="block text-[10px] uppercase text-slate-400 font-bold tracking-widest mb-2 ml-1">Email (Opcional)</label>
                        <input type="email" t-model="state.email" placeholder="email@ejemplo.com"
                               class="w-full bg-slate-50 border border-slate-100 rounded-xl p-3.5 text-slate-800 placeholder:text-slate-300 focus:border-indigo-400 focus:ring-4 focus:ring-indigo-500/5 transition-all outline-none font-bold text-sm"/>
                    </div>
                </div>
                
                <div t-if="state.error" class="bg-red-50 border border-red-100 text-red-500 mt-6 p-3 rounded-xl text-center text-[10px] font-bold shadow-sm" t-esc="state.error"/>
                
                <button class="w-full bg-indigo-600 hover:bg-indigo-700 p-3.5 rounded-xl font-extrabold text-base text-white transition-all shadow-xl shadow-indigo-100 active:scale-95 mt-8"
                        t-on-click="saveCustomer">
                    Registrar y Usar
                </button>
            </div>
        </div>
    `;

    setup() {
        this.state = useState({
            searchTerm: '',
            customers: [],
            name: '',
            mobile: '',
            email: '',
            error: null
        });
    }

    async loadAllCustomers() {
        try {
            this.state.searchTerm = '';
            const data = await this.jsonRpc('/ubs_portal/get_customers', {
                company_id: this.props.companyId,
                search_term: 'all'
            });
            if (data && data.success) {
                this.state.customers = data.customers;
            }
        } catch (e) {
            console.error("Load all error", e);
        }
    }

    async searchCustomers() {
        if (this.state.searchTerm.length < 2) {
            this.state.customers = [];
            return;
        }
        try {
            const data = await this.jsonRpc('/ubs_portal/get_customers', {
                company_id: this.props.companyId,
                search_term: this.state.searchTerm
            });
            if (data && data.success) {
                this.state.customers = data.customers;
            }
        } catch (e) {
            console.error("Search error", e);
        }
    }

    async saveCustomer() {
        if (!this.state.name || !this.state.mobile) {
            this.state.error = "Nombre y Cédula/Móvil son obligatorios";
            return;
        }

        try {
            const data = await this.jsonRpc('/ubs_portal/create_customer', {
                vals: {
                    name: this.state.name,
                    mobile: this.state.mobile,
                    email: this.state.email
                },
                company_id: this.props.companyId
            });
            if (data && data.success) {
                this.props.onCustomerCreated(data.partner_id, this.state.name);
            } else {
                this.state.error = data?.error || "Error al crear cliente";
            }
        } catch (e) {
            this.state.error = "Error: " + e.message;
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
