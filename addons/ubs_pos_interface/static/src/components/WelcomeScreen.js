/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { CustomerScreen } from "./CustomerScreen";

export class WelcomeScreen extends Component {
    static template = "ubs_pos_v5.WelcomeScreen";
    static components = { CustomerScreen };
    static props = {
        onProceed: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            step: 1, // 1: Customer, 2: Payment Type
        });
    }

    selectPartner = (partner) => {
        this.store.setPartner(partner);
        this.state.step = 2;
    }

    selectPaymentType = (type) => {
        // type: 'base' | 'secondary'
        this.store.cart.currentPaymentType = type;

        // Auto-fix pricelist if it doesn't match selected currency
        const targetCurrencyId = type === 'secondary'
            ? this.store.config.secondary_currency_id
            : this.store.config.currency_id;

        const currentPl = this.store.pricelists.find(pl => pl.id === this.store.cart.pricelistId);
        const plCurrency = currentPl?.currency_id ? currentPl.currency_id[0] : null;

        if (plCurrency !== targetCurrencyId) {
            const compatiblePl = this.store.pricelists.find(pl => (pl.currency_id ? pl.currency_id[0] : null) === targetCurrencyId);
            if (compatiblePl) {
                console.log('[WelcomeScreen] Switching to compatible pricelist:', compatiblePl.name);
                this.store.setPricelist(compatiblePl.id);
            }
        }

        this.store.cart.isInitialized = true;
        this.props.onProceed();
    }

    consultarPrecio = () => {
        this.store.ui.stockModalOpen = true;
    }
}
