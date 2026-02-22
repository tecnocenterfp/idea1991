/** @odoo-module */
import { Component, useState, useRef } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { NumpadFloat } from "./NumpadFloat";

export class DiscountModal extends Component {
    static template = "ubs_pos_v5.DiscountModal";
    static components = { NumpadFloat };
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            buffer: "",
        });
    }

    onInput = (val) => {
        this.state.buffer = val;
    }

    onConfirm = () => {
        const pct = parseFloat(this.state.buffer);
        if (isNaN(pct) || pct <= 0 || pct > 100) {
            this.store.showNotification("Porcentaje de descuento inválido", "error");
            return;
        }

        const discountProductId = this.store.config.ubs_discount_product_id;
        if (!discountProductId) {
            this.store.showNotification("No hay producto de descuento configurado", "error");
            return;
        }

        const product = this.store.products.find(p => p.id === discountProductId);
        if (!product) {
            this.store.showNotification("El producto de descuento no está disponible en el POS", "error");
            return;
        }

        const currentTotal = this.store.cartTotal;
        if (currentTotal <= 0) {
            this.store.showNotification("El carrito no tiene saldo para descontar", "error");
            return;
        }

        this.store.askPassword(this.store.config.ubs_discount_password, () => {
            const discountAmount = currentTotal * (pct / 100);

            // Remove previous global discount line if any
            this.store.cart.lines = this.store.cart.lines.filter(l => l.product.id !== discountProductId);

            // Add discount line (negative price)
            this.store.addToCart(product, 1);

            // The newly added line is the last one
            const newLine = this.store.cart.lines[this.store.cart.lines.length - 1];
            newLine.unitPrice = -discountAmount;
            newLine.hasCustomPrice = true;

            this.props.onClose();
        });
    }
}
