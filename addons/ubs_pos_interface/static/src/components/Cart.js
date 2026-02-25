/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { formatCurrency } from "../app/utils/currency";
import { DiscountModal } from "./DiscountModal";
import { DiscountCodeModal } from "./DiscountCodeModal";
import { CustomerCouponsModal } from "./CustomerCouponsModal";
import { PortalOrderModal } from "./PortalOrderModal";

/**
 * Cart — Right column order summary with independent scroll.
 */
export class Cart extends Component {
    static template = "ubs_pos_v5.Cart";
    static components = { DiscountModal, DiscountCodeModal, CustomerCouponsModal, PortalOrderModal };
    static props = {};

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            showDiscountModal: false,
            showCouponModal: false,
            showCustomerCoupons: false,
            showPortalOrderModal: false,
        });
        console.log('[Cart] Setup. Store instance:', this.store._startDate);
    }

    formatBase(amount) {
        return formatCurrency(amount, this.store.baseSym);
    }

    formatSec(amount) {
        return formatCurrency(amount, this.store.secSym);
    }

    onRemoveLine = (lineId) => {
        this.store.removeLine(lineId);
    }

    onQtyChange = (lineId, ev) => {
        const qty = parseFloat(ev.target.value) || 0;
        this.store.updateLineQty(lineId, qty);
    }

    onOpenPayment = () => {
        if (!this.canPay) {
            this.store.showNotification('No se permiten ventas con total negativo', 'error');
            return;
        }
        this.store.ui.paymentPanelOpen = true;
    }

    get canPay() {
        return this.store.canValidateOrder;
    }

    onOpenCustomer = () => {
        this.store.ui.customerScreenOpen = true;
    }

    onOpenWelcome = () => {
        this.store.cart.isInitialized = false;
    }

    onOpenDiscount = () => {
        this.state.showDiscountModal = true;
    }

    onOpenCoupon = () => {
        this.state.showCouponModal = true;
    }

    onOpenCustomerCoupons = () => {
        this.state.showCustomerCoupons = true;
    }

    onPortalPriceCheck = () => {
        this.store.showNotification('Función de consulta rápida vinculada al catálogo del portal.', 'info', 'Consulta de Precios');
    }

    onImportPortalOrder = () => {
        this.state.showPortalOrderModal = true;
    }

    onSelectPortalOrder = (portalOrder) => {
        this.state.showPortalOrderModal = false;
        this.store.importPortalOrder(portalOrder);
    }

    onLineClick = (line) => {
        this.store.ui.numpadTarget = 'discount';
        this.store.ui.numpadValue = line.discount.toString();
        this.store.ui.selectedLineId = line.id;
        this.store.ui.paymentPanelOpen = false; // Just in case
    }

    getLineTotalBase(line) {
        return line.unitPrice * line.qty * (1 - line.discount / 100);
    }
}

