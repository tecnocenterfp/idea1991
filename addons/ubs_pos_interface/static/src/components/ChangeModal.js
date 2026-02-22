/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";

/**
 * ChangeModal — Full-screen modal that appears when the customer has paid more
 * than the order total, showing the exact change (vuelto) to return.
 */
export class ChangeModal extends Component {
    static template = "ubs_pos_v5.ChangeModal";
    static props = {};

    setup() {
        this.store = useState(posStore);
    }

    get change() {
        return this.store.ui.changeModal.change || 0;
    }

    get changeSec() {
        if (this.store.hasSecondary && this.store.secRate > 0) {
            return this.change * this.store.secRate;
        }
        return null;
    }

    get paymentMethods() {
        // Return only methods that are applicable for giving change (usually all)
        return this.store.paymentMethods || [];
    }

    get selectedMethod() {
        return this.paymentMethods.find(m => m.id === this.store.ui.changeModal.selectedMethodId);
    }

    get isReferenceRequired() {
        return this.selectedMethod?.ubs_require_reference || false;
    }

    get canConfirm() {
        if (!this.store.ui.changeModal.selectedMethodId) return false;
        if (this.isReferenceRequired && !this.store.ui.changeModal.reference) return false;
        return true;
    }

    onSelectMethod = (methodId) => {
        this.store.ui.changeModal.selectedMethodId = methodId;
    }

    onReferenceChange = (ev) => {
        this.store.ui.changeModal.reference = ev.target.value;
    }

    fmtBase(amount) {
        const sym = this.store.baseSym || '$';
        return `${sym} ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
    }

    fmtSec(amount) {
        const sym = this.store.secSym || 'Bs';
        return `${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} ${sym}`;
    }

    onContinue = async () => {
        if (!this.canConfirm) return;

        const onConfirm = this.store.ui.changeModal.onConfirm;

        // Reset state before closing
        this.store.ui.changeModal.isOpen = false;
        // Keep change value until the order is actually sent if needed, 
        // but since we are calling validateAndSubmit now, we should be fine.

        if (onConfirm) {
            await onConfirm();
        }

        // Final cleanup
        this.store.ui.changeModal.change = 0;
        this.store.ui.changeModal.selectedMethodId = null;
        this.store.ui.changeModal.reference = '';
        this.store.ui.changeModal.onConfirm = null;
    }
}
