/** @odoo-module */
import { Component } from "@odoo/owl";
import { posStore } from "../app/pos_store";

export class ConfirmModal extends Component {
    static template = "ubs_pos_v5.ConfirmModal";

    setup() {
        this.store = posStore;
    }

    onConfirm() {
        const callback = this.store.ui.confirmModal.onConfirm;
        this.store.ui.confirmModal.isOpen = false;

        if (typeof callback === 'function') {
            callback();
        }
    }

    onCancel() {
        this.store.ui.confirmModal.isOpen = false;
    }
}
