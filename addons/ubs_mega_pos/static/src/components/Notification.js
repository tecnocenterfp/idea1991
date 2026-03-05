/** @odoo-module */
import { Component, useState, onMounted, onWillUnmount } from "@odoo/owl";
import { posStore } from "../app/pos_store.js";
import { formatCurrency } from "../app/utils/currency.js";

/** Notificaciones toast flotantes */
export class Notification extends Component {
    static template = "ubs_mega_pos.Notification";
    static props = {};
    setup() { this.store = useState(posStore); }
}

/** Numpad táctil universal */
export class NumpadFloat extends Component {
    static template = "ubs_mega_pos.NumpadFloat";
    static props = {
        value: { type: String, optional: true },
        onValue: { type: Function },
        allowNegative: { type: Boolean, optional: true },
        decimals: { type: Number, optional: true },
    };
    setup() { this.val = this.props.value || '0'; }

    press(key) {
        let v = this.val;
        if (key === 'C') { v = '0'; }
        else if (key === '⌫') { v = v.length > 1 ? v.slice(0, -1) : '0'; }
        else if (key === '.' && v.includes('.')) { return; }
        else if (key === '-' && this.props.allowNegative) {
            v = v.startsWith('-') ? v.slice(1) : '-' + v;
        } else {
            v = (v === '0' && key !== '.') ? key : v + key;
        }
        this.val = v;
        this.props.onValue(v);
    }

    get keys() {
        const base = ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', '⌫'];
        return base;
    }
}

/** Modal genérico de contraseña */
export class PasswordModal extends Component {
    static template = "ubs_mega_pos.PasswordModal";
    static props = {
        expected: { type: String },
        title: { type: String, optional: true },
        onClose: { type: Function },
        onSuccess: { type: Function },
    };
    setup() {
        this.state = useState({ input: '', error: '' });
        this.onKeydown = this.onKeydown.bind(this);
        onMounted(() => {
            console.log("PasswordModal mounted, adding keydown listener");
            window.addEventListener('keydown', this.onKeydown);
        });
        onWillUnmount(() => {
            console.log("PasswordModal unmounting, removing keydown listener");
            window.removeEventListener('keydown', this.onKeydown);
        });
    }
    onKeydown(e) {
        console.log("Key pressed in PasswordModal:", e.key);
        if (e.key === 'Escape') {
            if (this.props.onClose) this.props.onClose();
        } else if (e.key === 'Enter') {
            this.confirm();
        } else if (e.key === 'Backspace') {
            this.onKey('⌫');
        } else if (/^[0-9]$/.test(e.key)) {
            this.onKey(e.key);
        }
    }

    onKey(k) {
        if (k === '⌫') { this.state.input = this.state.input.slice(0, -1); return; }
        if (k === 'C') { this.state.input = ''; return; }
        this.state.input += k;
    }
    confirm() {
        if (this.state.input === this.props.expected) {
            this.props.onSuccess();
        } else {
            this.state.error = 'Contraseña incorrecta';
            setTimeout(() => { this.state.error = ''; this.state.input = ''; }, 1500);
        }
    }
    get dots() { return '●'.repeat(this.state.input.length); }
}

/** Modal genérico de confirmación */
export class ConfirmModal extends Component {
    static template = "ubs_mega_pos.ConfirmModal";
    static props = {
        title: { type: String },
        message: { type: String },
        onConfirm: { type: Function },
        onCancel: { type: Function },
        confirmText: { type: String, optional: true },
        cancelText: { type: String, optional: true },
        danger: { type: Boolean, optional: true },
    };
}
