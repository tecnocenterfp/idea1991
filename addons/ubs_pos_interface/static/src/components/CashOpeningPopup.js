/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { NumpadFloat } from "./NumpadFloat";

/**
 * CashOpeningPopup — Modal shown when session is in 'opening_control'.
 * Fully uses NumpadFloat for input. Redundant listeners removed.
 */
export class CashOpeningPopup extends Component {
    static template = "ubs_pos_v5.CashOpeningPopup";
    static components = { NumpadFloat };
    static props = {};

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            selectedUserId: this.store.cashControl.currentUserId || this.store.cashControl.users[0]?.id,
            // Keep openingCash as a string for perfect decimal handling in NumpadFloat
            openingCash: String(this.store.cashControl.defaultOpeningCash || '0'),
            openingCashSec: '0',
            pin: '',
            focusField: 'cash', // 'cash' | 'cashSec' | 'pin'
            notes: '',
        });
    }

    get isPinRequired() {
        return parseInt(this.state.selectedUserId) !== parseInt(this.store.cashControl.currentUserId);
    }

    onUserChange(ev) {
        this.state.selectedUserId = ev.target.value;
        if (this.isPinRequired) {
            this.state.focusField = 'pin';
            this.state.pin = '';
        } else {
            this.state.focusField = 'cash';
        }
    }

    onSetFocus(field) {
        this.state.focusField = field;
    }

    onInputOpeningCash = (val) => {
        if (this.state.focusField === 'pin') {
            this.state.pin = val;
        } else if (this.state.focusField === 'cashSec') {
            this.state.openingCashSec = val;
        } else {
            this.state.openingCash = val;
        }
    }

    get users() {
        return this.store.cashControl.users || [];
    }

    onNumpadInput(val) {
        this.state.openingCash = String(val);
    }

    async confirmOpen() {
        if (!this.state.selectedUserId) {
            this.store.showNotification("Por favor, seleccione un usuario.", "error");
            return;
        }

        // 🔐 Security PIN Check
        if (this.isPinRequired) {
            if (!this.state.pin) {
                this.store.showNotification("Ingrese el PIN de seguridad.", "error");
                return;
            }
            const pinValid = await this.store.verifyPin(this.state.selectedUserId, this.state.pin);
            if (!pinValid?.success) {
                this.store.showNotification(pinValid?.error || "PIN inválido", "error");
                this.state.pin = '';
                return;
            }
        }

        try {
            const amount = parseFloat(this.state.openingCash) || 0;
            const amountSec = parseFloat(this.state.openingCashSec) || 0;
            const result = await this.store.openSession(amount, amountSec);

            if (result && result.success) {
                this.store.showNotification("Caja abierta exitosamente", "success");
            } else {
                this.store.showNotification("Error abriendo sesión: " + (result?.error || 'Unknown'), "error");
            }
        } catch (e) {
            this.store.showNotification("Error crítico: " + e.message, "error");
        }
    }
}
