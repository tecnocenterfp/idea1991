/** @odoo-module */
import { Component, useState, useExternalListener } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { NumpadFloat } from "./NumpadFloat";

export class CashMovePopup extends Component {
    static template = "ubs_pos_v5.CashMovePopup";
    static components = { NumpadFloat };
    static props = {
        type: { type: String }, // 'in' | 'out'
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            amount: "",
            reason: "",
        });

        useExternalListener(window, "keydown", this._onKeyDown);
    }

    onInputAmount = (val) => {
        this.state.amount = val;
    }

    _onKeyDown = (ev) => {
        if (ev.key === "Enter") {
            // Only confirm if not focusing reason (to allow multi-line or just standard behavior)
            if (ev.target.tagName !== 'TEXTAREA') {
                this.confirm();
            }
        } else if (ev.key === "Escape") {
            this.props.onClose();
        }
    }

    async confirm() {
        const amountVal = parseFloat(this.state.amount) || 0;
        if (amountVal <= 0) {
            this.store.showNotification("Por favor ingrese un monto válido.", "error");
            return;
        }
        if (!this.state.reason) {
            this.store.showNotification("Por favor ingrese el motivo del movimiento.", "error");
            return;
        }

        try {
            const result = await this.store.cashMove(amountVal, this.state.reason, this.props.type);
            if (result.success) {
                this.props.onClose();
                this.store.showNotification("Movimiento registrado con éxito", "success");
            } else {
                this.store.showNotification("Error: " + result.error, "error");
            }
        } catch (e) {
            this.store.showNotification("Error crítico: " + e.message, "error");
        }
    }
}
