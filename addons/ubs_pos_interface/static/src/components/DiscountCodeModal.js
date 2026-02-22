/** @odoo-module */
import { Component, useState, useRef } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { formatCurrency } from "../app/utils/currency";

export class DiscountCodeModal extends Component {
    static template = "ubs_pos_v5.DiscountCodeModal";
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.inputRef = useRef("codeInput");
        this.state = useState({
            code: "",
            loading: false,
            errorMsg: "",
        });
    }

    onInput = (ev) => {
        this.state.code = ev.target.value.toUpperCase();
        this.state.errorMsg = "";
    }

    onConfirm = async () => {
        const code = this.state.code.trim();
        if (!code) {
            this.state.errorMsg = "Por favor ingrese un código válido.";
            return;
        }

        this.state.loading = true;
        this.state.errorMsg = "";

        try {
            const partnerId = this.store.cart.partner ? this.store.cart.partner.id : null;

            // We use standard fetch for raw endpoints or the built-in rpc
            const response = await fetch('/ubs/pos/v1/validate_coupon', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ params: { code: code, current_partner_id: partnerId } })
            });

            const rawData = await response.json();
            const result = rawData.result;

            if (result.error) {
                this.state.errorMsg = result.error;
                this.state.loading = false;
                return;
            }

            if (result.success) {
                this.applyCoupon(result.data);
                this.props.onClose();
            }
        } catch (error) {
            console.error("Error validating coupon:", error);
            this.state.errorMsg = "Error de comunicación con el servidor.";
        } finally {
            this.state.loading = false;
        }
    }

    applyCoupon(couponData) {
        const discountProductId = this.store.config.ubs_discount_product_id;
        if (!discountProductId) {
            this.store.showNotification("No hay producto de cupones configurado.", "error");
            return;
        }

        const product = this.store.products.find(p => p.id === discountProductId);
        if (!product) {
            this.store.showNotification("Producto de cupones no disponible en terminal.", "error");
            return;
        }

        const currentTotal = this.store.cartTotal;
        if (currentTotal <= 0) {
            this.store.showNotification("El carrito no tiene saldo.", "error");
            return;
        }

        let discountAmount = 0.0;

        if (couponData.discount_percentage > 0) {
            discountAmount = currentTotal * (couponData.discount_percentage / 100);
        } else if (couponData.discount_fixed > 0) {
            discountAmount = couponData.discount_fixed;
        }

        if (discountAmount > currentTotal) {
            discountAmount = currentTotal; // Cap to total cart
        }

        // Add to cart as a negative product
        this.store.addToCart(product, 1);
        const newLine = this.store.cart.lines[this.store.cart.lines.length - 1];
        newLine.unitPrice = -discountAmount;
        newLine.hasCustomPrice = true;
        newLine.note = `Cupón: ${couponData.name}`; // Optionally display coupon code on ticket

        this.store.showNotification(`Cupón ${couponData.name} aplicado con éxito.`, "success");
    }
}
