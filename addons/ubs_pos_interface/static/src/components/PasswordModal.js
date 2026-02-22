/** @odoo-module */
import { Component, useState, useExternalListener } from "@odoo/owl";
import { posStore } from "../app/pos_store";

export class PasswordModal extends Component {
    static template = "ubs_pos_v5.PasswordModal";

    setup() {
        this.store = posStore;
        this.state = useState({
            value: "",
        });

        useExternalListener(window, "keydown", this._onKeyDown, { capture: true });
    }

    _onKeyDown = (ev) => {
        if (!this.store.ui.passwordModal.isOpen) return;

        const key = ev.key;
        let handled = false;

        if (key >= "0" && key <= "9") {
            this.onKey(key);
            handled = true;
        } else if (key === "Backspace") {
            this.onKey("backspace");
            handled = true;
        } else if (key === "Enter") {
            this.onConfirm();
            handled = true;
        } else if (key === "Escape") {
            this.onCancel();
            handled = true;
        } else if (key.toLowerCase() === "c") {
            this.onKey("clear");
            handled = true;
        }

        if (handled) {
            ev.preventDefault();
            ev.stopPropagation();
        }
    }

    onKey(key) {
        this.store.ui.passwordModal.error = null;
        if (key === "clear") {
            this.state.value = "";
        } else if (key === "backspace") {
            this.state.value = this.state.value.slice(0, -1);
        } else if (this.state.value.length < 6) {
            this.state.value += key;
        }
    }

    onConfirm() {
        if (this.store.ui.passwordModal.onConfirm) {
            this.store.ui.passwordModal.onConfirm(this.state.value);
        }
    }

    onCancel() {
        this.store.ui.passwordModal.isOpen = false;
        this.store.ui.passwordModal.error = null;
    }
}
