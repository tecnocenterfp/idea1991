/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { toBase, toSecondary, formatCurrency } from "../app/utils/currency";
import { posStore } from "../app/pos_store";

/**
 * CurrencyInput — Smart dual-currency input field.
 * When user types an amount in the secondary currency (e.g. USD),
 * it shows the real-time equivalent in the base currency below.
 */
export class CurrencyInput extends Component {
    static template = "ubs_pos_v5.CurrencyInput";
    static props = {
        amount: { type: String, default: '' },
        onInput: { type: Function },
        isSecondary: { type: Boolean, default: false },
    };

    setup() {
        this.store = posStore;
    }

    get inputLabel() {
        return this.props.isSecondary
            ? `Monto en ${this.store.secSym}`
            : `Monto en ${this.store.baseSym}`;
    }

    get equivalentLabel() {
        const value = parseFloat(this.props.amount) || 0;
        if (!this.props.isSecondary || !this.store.secRate) return '';

        const baseAmount = toBase(value, this.store.secRate);
        return `≈ ${formatCurrency(baseAmount, this.store.baseSym)}`;
    }

    get equivalentLabelReverse() {
        const value = parseFloat(this.props.amount) || 0;
        if (this.props.isSecondary || !this.store.secRate) return '';

        const secAmount = toSecondary(value, this.store.secRate);
        return `≈ ${formatCurrency(secAmount, this.store.secSym)}`;
    }

    onAmountChange = (ev) => {
        this.props.onInput(ev.target.value);
    }
}
