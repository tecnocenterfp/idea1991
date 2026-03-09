// ubs_mega_pos_v2/static/src/components/UbsPosV2CashOpeningPopup.js
(function () {
    'use strict';
    const { Component, useState } = owl;
    const store = () => window.MegaPos.posStore;
    const mp = () => window.MegaPos;

    class UbsPosV2CashOpeningPopup extends Component {
        static template = "ubs_mega_pos_v2.UbsPosV2CashOpeningPopup";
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


    class UbsPosV2CloseSessionPopup extends Component {
        static template = "ubs_mega_pos_v2.UbsPosV2CloseSessionPopup";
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
                console.error('UbsPosV2CloseSessionPopup load error:', e);
            }
        }
        async confirm() {
            this.state.loading = true;
            const res = await this.store.closeSession(this.state.closingCash, this.state.closingCashSec, this.state.closingCashThird, this.state.notes);
            this.state.loading = false;

            if (res && res.success) {
                // UBS V2: Abrir WhatsApp si está habilitado
                try {
                    const waUrl = await MegaPos.rpc('pos.session', 'ubs_get_whatsapp_url', [this.store._sessionId]);
                    if (waUrl) {
                        window.open(waUrl, '_blank');
                    }
                } catch (waErr) {
                    console.error("Error abriendo WhatsApp:", waErr);
                }
                this.props.onClose();
            } else if (res && res.error) {
                // If there's an error, don't close the modal. Let the notification show.
                console.error("MEGA POS: Error closing session:", res.error);
            }
        }
    }

    class ChangeModal extends Component {
        static template = "ubs_mega_pos_v2.ChangeModal";
        static props = ["change", "changeSec", "onClose"];
        setup() { this.store = useState(store()); }
    }


    // Exportar todos los modales al namespace global
    window.MegaPos.UbsPosV2CashOpeningPopup = UbsPosV2CashOpeningPopup;
    window.MegaPos.UbsPosV2CloseSessionPopup = UbsPosV2CloseSessionPopup;
    window.MegaPos.ChangeModal = ChangeModal;
})();
