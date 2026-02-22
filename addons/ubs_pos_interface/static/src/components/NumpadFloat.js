/** @odoo-module */
import { Component, useEffect, useExternalListener } from "@odoo/owl";

/**
 * NumpadFloat — Floating touch-optimized numpad for tablets.
 * Fully controlled component: uses props.value and calls props.onInput.
 */
export class NumpadFloat extends Component {
    static template = "ubs_pos_v5.NumpadFloat";
    static props = {
        value: { type: String, default: '' },
        onInput: { type: Function },
        allowDecimal: { type: Boolean, default: true },
    };

    setup() {
        // Use manual capture-phase listener to beat Odoo's core keyboard service
        const boundKeyDown = this._onKeyDown.bind(this);
        window.addEventListener("keydown", boundKeyDown, { capture: true });

        useEffect(() => {
            return () => window.removeEventListener("keydown", boundKeyDown, { capture: true });
        }, () => []);
    }

    _onKeyDown(ev) {
        if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA') return;
        if (ev.ctrlKey || ev.altKey || ev.metaKey) return;

        const key = ev.key;
        const code = ev.code;

        // Handle numbers
        if (key >= "0" && key <= "9") {
            this.onKey(key);
            ev.preventDefault();
            ev.stopPropagation();
        }
        // Handle decimal separators (Extremely robust detection)
        else if (key === "." || key === "," || code === "NumpadDecimal" || code === "Period" || code === "Comma" || key === "Decimal") {
            this.onKey(".");
            ev.preventDefault();
            ev.stopPropagation();
        }
        // Handle backspace
        else if (key === "Backspace" || code === "Backspace") {
            this.onKey("<");
            ev.preventDefault();
            ev.stopPropagation();
        }
        // Handle clear/escape
        else if (key.toLowerCase() === "c" || key === "Escape" || code === "Escape") {
            this.onKey("C");
            ev.preventDefault();
            ev.stopPropagation();
        }
        // 🔴 EXPLICITLY BLOCK MINUS KEY
        else if (key === "-" || code === "Minus" || code === "NumpadSubtract") {
            ev.preventDefault();
            ev.stopPropagation();
        }
    }

    get displayValue() {
        return this.props.value || '0';
    }

    onKey = (key) => {
        let buf = String(this.props.value || '');

        if (key === '<') {
            buf = buf.length > 0 ? buf.slice(0, -1) : '';
        } else if (key === 'C') {
            buf = '';
        } else if (key === '.' || key === ',') {
            // Only add dot if not already present
            if (!buf.includes('.')) {
                buf = buf ? buf + '.' : '0.';
            }
        } else {
            // 🔴 Block any attempt to inject minus sign via code
            if (key === '-') return;

            // Append numbers, handle leading zero
            if (buf === '0') {
                buf = key;
            } else {
                buf += key;
            }
        }

        if (typeof this.props.onInput === 'function') {
            this.props.onInput(buf);
        }
    }
}
