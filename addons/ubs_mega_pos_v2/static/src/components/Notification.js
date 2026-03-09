/** @odoo-module */
import { Component, useState, onMounted, onWillUnmount } from "@odoo/owl";
import { posStore } from "../app/pos_store.js";
import { formatCurrency } from "../app/utils/currency.js";

/** Notificaciones toast flotantes */
export class UbsPosV2Notification extends Component {
    static template = "ubs_mega_pos_v2.UbsPosV2Notification";
    static props = {};
    setup() { this.store = useState(posStore); }
}

/** Numpad táctil universal */
export class NumpadFloat extends Component {
    static template = "ubs_mega_pos_v2.NumpadFloat";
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
    static template = "ubs_mega_pos_v2.PasswordModal";
    static props = {
        expected: { type: String },
        title: { type: String, optional: true },
        onClose: { type: Function },
        onSuccess: { type: Function },
    };
    setup() {
        this.passwordInput = owl.useRef("passwordInput");
        this.state = useState({ input: '', error: '' });
        this.onKeydown = this.onKeydown.bind(this);
        onMounted(() => {
            if (this.passwordInput && this.passwordInput.el) {
                this.passwordInput.el.focus();
            }
            window.addEventListener('keydown', this.onKeydown);
        });
        onWillUnmount(() => {
            window.removeEventListener('keydown', this.onKeydown);
        });
    }

    // Solo manejamos teclas de control globales (Enter y Esc)
    // El texto normal ya es manejado nativamente por el <input>
    onKeydown(e) {
        if (e.key === 'Escape') {
            if (this.props.onClose) this.props.onClose();
        } else if (e.key === 'Enter') {
            this.confirm();
        }
    }

    // Funciones para el Numpad en pantalla (dispositivos táctiles)
    onKey(k) {
        if (k === '⌫') { this.state.input = this.state.input.slice(0, -1); return; }
        if (k === 'C') { this.state.input = ''; return; }
        this.state.input += k;
        if (this.passwordInput && this.passwordInput.el) {
            this.passwordInput.el.focus(); // Retener foco
        }
    }

    confirm() {
        if (this.state.input === this.props.expected) {
            this.props.onSuccess();
        } else {
            this.state.error = 'Contraseña incorrecta';
            this.state.input = ''; // Limpiar campo
            if (this.passwordInput && this.passwordInput.el) {
                this.passwordInput.el.focus();
            }
            setTimeout(() => { this.state.error = ''; }, 1500);
        }
    }
}

/** Modal genérico de confirmación */
export class ConfirmModal extends Component {
    static template = "ubs_mega_pos_v2.ConfirmModal";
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
