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
            mode: 'price', // 'qty' | 'discount' | 'price'
            buffer: this.props.line.unitPrice.toString(),
        });
    }

    setMode = (mode) => {
        this.state.mode = mode;
        if (mode === 'discount') this.state.buffer = this.props.line.discount.toString();
        else if (mode === 'qty') this.state.buffer = this.props.line.qty.toString();
        else if (mode === 'price') this.state.buffer = this.props.line.unitPrice.toString();
    }

    onInput = (val) => {
        this.state.buffer = val;
        const num = parseFloat(val) || 0;
        if (this.state.mode === 'qty') {
            this.store.updateLineQty(this.props.line.id, num);
        }
        // Discount and Price are handled in onConfirm to allow password checks
    }

    onConfirm = async () => {
        const num = parseFloat(this.state.buffer) || 0;

        if (this.state.mode === 'discount') {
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
        } else if (this.state.mode === 'price') {
            const currentPrice = this.props.line.unitPrice;
            if (num !== currentPrice) {
                const updateAndLog = async () => {
                    this.store.updateLinePrice(this.props.line.id, num);
                    try {
                        await this.store.env.services.orm.call('ubs.pos.price.log', 'log_price_change', [
                            this.store.config.id,
                            this.store.user.id,
                            this.props.line.product.id,
                            currentPrice,
                            num
                        ]);
                    } catch (e) {
                        console.error('Error logging price change:', e);
                    }
                    this.props.onClose();
                };

                if (this.store.config.ubs_price_password) {
                    this.store.askPassword(this.store.config.ubs_price_password, updateAndLog);
                } else {
                    await updateAndLog();
                }
            } else {
                this.props.onClose();
            }
        } else {
            this.props.onClose();
        }
    }
}
