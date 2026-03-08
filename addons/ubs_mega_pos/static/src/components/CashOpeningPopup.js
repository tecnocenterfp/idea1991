// ubs_mega_pos/static/src/components/CashOpeningPopup.js
(function () {
    'use strict';
    const { Component, useState } = owl;
    const store = () => window.MegaPos.posStore;
    const mp = () => window.MegaPos;

    class CashOpeningPopup extends Component {
        static template = "ubs_mega_pos.CashOpeningPopup";
        static props = ["onClose"];
        setup() {
            this.store = useState(store());
            this.state = useState({
                openingCash: String(this.store.cashControl.defaultOpeningCash || 0),
                openingCashSec: '0',
                openingCashThird: '0',
                loading: false,
            });
        }
        async confirm() {
            this.state.loading = true;
            await this.store.openSession(this.state.openingCash, this.state.openingCashSec, this.state.openingCashThird);
            this.state.loading = false;
            this.props.onClose();
        }
    }


    class CloseSessionPopup extends Component {
        static template = "ubs_mega_pos.CloseSessionPopup";
        static props = ["onClose"];
        setup() {
            this.store = useState(store());
            this.state = useState({
                closingCash: '0',
                closingCashSec: '0',
                closingCashThird: '0',
                notes: '',
                loading: false,
                closingData: null,
            });
            this.formatBase = (val) => window.MegaPos.formatCurrency(val, this.store.config.currency_symbol);
            this.formatSec = (val) => window.MegaPos.formatCurrency(val, this.store.config.secondary_currency_symbol);
            this.formatThird = (val) => window.MegaPos.formatCurrency(val, this.store.config.third_currency_symbol);

            this.formatMask = (val) => {
                const n = parseFloat(val || 0);
                return n.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
            };

            this.onCashInput = (ev, field) => {
                let val = ev.target.value.replace(/\D/g, "");
                if (!val) val = "0";
                const floatVal = parseFloat(val) / 100;
                this.state[field] = String(floatVal);
            };

            this.sendWhatsAppReport = () => {
                if (!this.state.closingData || !this.state.closingData.whatsapp_number) return;

                const d = this.state.closingData;
                const date = new Date().toLocaleString();
                const diff = (parseFloat(this.state.closingCash) - d.expected_cash_base).toFixed(2);
                const diffSec = (parseFloat(this.state.closingCashSec) - d.expected_cash_sec).toFixed(2);
                const diffThird = (parseFloat(this.state.closingCashThird) - (d.expected_cash_third || 0)).toFixed(2);

                let msg = `🚀 *UBS MEGA POS - REPORTE DE CIERRE*\n\n`;
                msg += `📅 *Fecha:* ${date}\n`;
                msg += `👤 *Cajero:* ${this.store.operatorName || 'N/A'}\n`;
                msg += `🏪 *Sesión:* ${this.store.sessionName || d.name}\n\n`;

                msg += `💵 *VENTAS ADMITIDAS:*\n`;
                d.payments.forEach(p => {
                    msg += `• ${p.method_name}: *${this.store.formatCurrency(p.amount, p.currency_symbol)}*\n`;
                });

                msg += `\n🏦 *FONDO INICIAL:*\n`;
                msg += `• ${this.store.baseSym}: ${this.formatBase(d.opening_balance)}\n`;
                if (this.store.config.secondary_currency_id) {
                    msg += `• ${this.store.secSym}: ${this.formatSec(d.opening_balance_sec || 0)}\n`;
                }
                if (this.store.config.third_currency_id) {
                    msg += `• ${this.store.thirdSym}: ${this.formatThird(d.opening_balance_third || 0)}\n`;
                }

                msg += `\n⚖️ *EFECTIVO EN CAJA (${this.store.baseSym}):*\n`;
                msg += `• Real: *${this.formatBase(this.state.closingCash)}*\n`;
                msg += `• Esperado: ${this.formatBase(d.expected_cash_base)}\n`;
                msg += `• Diferencia: *${diff} ${this.store.baseSym}*\n`;

                if (this.store.config.secondary_currency_id) {
                    msg += `\n💵 *DIVISA EN CAJA (${this.store.secSym}):*\n`;
                    msg += `• Real: *${this.formatSec(this.state.closingCashSec)}*\n`;
                    msg += `• Esperado: ${this.formatSec(d.expected_cash_sec)}\n`;
                    msg += `• Diferencia: *${diffSec} ${this.store.secSym}*\n`;
                }

                if (this.store.config.third_currency_id) {
                    msg += `\n💶 *REFERENCIA EN CAJA (${this.store.thirdSym}):*\n`;
                    msg += `• Real: *${this.formatThird(this.state.closingCashThird)}*\n`;
                    msg += `• Esperado: ${this.formatThird(d.expected_cash_third || 0)}\n`;
                    msg += `• Diferencia: *${diffThird} ${this.store.thirdSym}*\n`;
                }

                if (this.state.notes) {
                    msg += `\n📝 *Notas:* ${this.state.notes}\n`;
                }

                const url = `https://wa.me/${d.whatsapp_number.replace(/\+/g, "")}?text=${encodeURIComponent(msg)}`;
                window.open(url, '_blank');
            };

            this.confirm = this.confirm.bind(this);
            this._loadClosingData();
        }
        async _loadClosingData() {
            try {
                const data = await MegaPos.rpc('pos.session', 'ubs_get_closing_data', [this.store._sessionId]);
                if (data) {
                    this.state.closingData = data;
                    this.state.closingCash = String(data.expected_cash || 0);
                }
            } catch (e) {
                console.error('CloseSessionPopup load error:', e);
            }
        }
        async confirm() {
            this.state.loading = true;
            const res = await this.store.closeSession(this.state.closingCash, this.state.closingCashSec, this.state.closingCashThird, this.state.notes);
            this.state.loading = false;

            if (res && res.success) {
                this.props.onClose();
            } else if (res && res.error) {
                // If there's an error, don't close the modal. Let the notification show.
                console.error("MEGA POS: Error closing session:", res.error);
            }
        }
    }

    class ChangeModal extends Component {
        static template = "ubs_mega_pos.ChangeModal";
        static props = ["change", "changeSec", "onClose"];
        setup() { this.store = useState(store()); }
    }


    // Exportar todos los modales al namespace global
    window.MegaPos.CashOpeningPopup = CashOpeningPopup;
    window.MegaPos.CloseSessionPopup = CloseSessionPopup;
    window.MegaPos.ChangeModal = ChangeModal;
})();
