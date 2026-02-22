/** @odoo-module */
import { Component, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { formatCurrency } from "../app/utils/currency";

export class CustomerCouponsModal extends Component {
    static template = "ubs_pos_v5.CustomerCouponsModal";
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            coupons: [],
            loading: true,
            errorMsg: "",
        });

        onWillStart(async () => {
            await this.loadCoupons();
        });
    }

    async loadCoupons() {
        try {
            const partnerId = this.store.cart.partner ? this.store.cart.partner.id : null;
            const response = await fetch('/ubs/pos/v1/customer_coupons', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ params: { partner_id: partnerId } })
            });

            const rawData = await response.json();
            const result = rawData.result;

            if (result.error) {
                this.state.errorMsg = result.error;
            } else if (result.success) {
                this.state.coupons = result.data;
                if (result.current_points !== undefined && this.store.cart.partner) {
                    this.store.cart.partner.ubs_loyalty_points = result.current_points;
                }
            }
        } catch (error) {
            console.error("Error loading coupons:", error);
            this.state.errorMsg = "Error de comunicación con el servidor.";
        } finally {
            this.state.loading = false;
        }
    }

    formatDiscount(coupon) {
        if (coupon.discount_percentage > 0) {
            return `${coupon.discount_percentage}%`;
        }
        return formatCurrency(coupon.discount_fixed, this.store.baseSym);
    }

    onApplyCoupon(couponData) {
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
            discountAmount = currentTotal;
        }

        // Apply discount line
        this.store.addToCart(product, 1);
        const newLine = this.store.cart.lines[this.store.cart.lines.length - 1];
        newLine.unitPrice = -discountAmount;
        newLine.hasCustomPrice = true;
        newLine.note = `Cupón: ${couponData.name}`;

        this.store.showNotification(`Cupón aplicado con éxito.`, "success");
        this.props.onClose();
    }
}
