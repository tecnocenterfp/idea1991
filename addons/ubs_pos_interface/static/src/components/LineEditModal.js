/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { NumpadFloat } from "./NumpadFloat";

export class LineEditModal extends Component {
    static template = "ubs_pos_v5.LineEditModal";
    static components = { NumpadFloat };
    static props = {
        line: { type: Object },
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            mode: 'discount', // 'qty' | 'discount'
            buffer: this.props.line.discount.toString(),
        });
    }

    setMode = (mode) => {
        this.state.mode = mode;
        this.state.buffer = (mode === 'discount' ? this.props.line.discount : this.props.line.qty).toString();
    }

    onInput = (val) => {
        this.state.buffer = val;
        const num = parseFloat(val) || 0;
        if (this.state.mode === 'qty') {
            this.store.updateLineQty(this.props.line.id, num);
        }
    }

    onConfirm = () => {
        if (this.state.mode === 'discount') {
            const num = parseFloat(this.state.buffer) || 0;
            const currentDiscount = this.props.line.discount || 0;
            if (num > currentDiscount) {
                this.store.askPassword(this.store.config.ubs_discount_password, () => {
                    this.store.updateLineDiscount(this.props.line.id, num);
                    this.props.onClose();
                });
            } else {
                this.store.updateLineDiscount(this.props.line.id, num);
                this.props.onClose();
            }
        } else {
            this.props.onClose();
        }
    }
}
