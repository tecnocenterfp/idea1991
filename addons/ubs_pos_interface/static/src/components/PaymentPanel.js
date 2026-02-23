/** @odoo-module */
import { Component, useState, useEffect } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { toBase, toSecondary, formatCurrency } from "../app/utils/currency";
import { NumpadFloat } from "./NumpadFloat";
import { CurrencyInput } from "./CurrencyInput";

/**
 * PaymentPanel — Bottom panel with payment method buttons, numpad, and validation.
 * Opens as an overlay sheet from the bottom.
 */
export class PaymentPanel extends Component {
    static template = "ubs_pos_v5.PaymentPanel";
    static components = { NumpadFloat, CurrencyInput };
    static props = {};

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            selectedMethod: null,
            inputAmount: '',
            showNumpad: false,
            referenceInput: '',
        });

        useEffect(() => {
            const handleKeydown = (ev) => {
                // Ignore if modifying keys are pressed (Ctrl, Alt)
                if (ev.ctrlKey || ev.altKey || ev.metaKey) return;

                const key = ev.key;
                const code = ev.code;

                // Enter -> Confirm or Validate
                if (key === 'Enter' || code === 'NumpadEnter') {
                    if (this.state.showNumpad && this.state.selectedMethod) {
                        this.onConfirmPayment();
                    } else if (this.canValidate) {
                        this.onValidate();
                    }
                    ev.preventDefault();
                    ev.stopPropagation();
                }
                // Escape -> Close
                else if (key === 'Escape') {
                    if (this.state.showNumpad) {
                        this.state.showNumpad = false;
                        this.state.selectedMethod = null;
                    } else {
                        this.onClose();
                    }
                    ev.preventDefault();
                    ev.stopPropagation();
                }
            };

            window.addEventListener('keydown', handleKeydown, true);
            return () => window.removeEventListener('keydown', handleKeydown, true);
        }, () => [this.state.showNumpad]);
    }

    get paymentMethods() {
        const type = this.store.cart?.currentPaymentType || 'base';
        const all = this.store.paymentMethods;
        // Filter by selected currency type:
        // 'secondary' → only VEF/Bs methods (is_secondary_currency === true)
        // 'base'      → only USD/base methods (is_secondary_currency === false)
        return all.filter(m => type === 'secondary' ? m.is_secondary_currency : !m.is_secondary_currency);
    }

    get remainingBase() {
        return this.store.remainingDue;
    }

    get remainingSecondary() {
        return this.store.remainingDueSec;
    }

    get canValidate() {
        if (!this.store.cart.lines.length) return false;
        if (this.store.remainingDue <= 0.001) {
            // Check for negative total: block if not allowed
            if (this.store.cartTotal < -0.01 && !this.store.config.ubs_allow_negative_sale) return false;
            return true;
        }
        // Allow if partner is selected (will be handled as credit) AND credit is enabled in config
        return !!this.store.cart.partner && this.store.config.ubs_allow_credit;
    }

    isSecondaryMethod(method) {
        return method.is_secondary_currency;
    }

    onSelectMethod = (method) => {
        this.state.selectedMethod = method;
        this.state.inputAmount = '';
        this.state.referenceInput = '';
        this.state.showNumpad = true;
        this.store.ui.currentPaymentMethod = method;
    }

    onSelectCredit = () => {
        if (!this.store.cart.partner) {
            this.store.showNotification('Seleccione un cliente para vender a crédito', 'error');
            return;
        }

        const pwd = this.store.config.ubs_credit_password;
        console.log('[PaymentPanel] onSelectCredit - Password in config:', pwd);
        if (pwd) {
            this.store.askPassword(pwd, () => {
                // Pass true to skip password check in onValidate since we just did it here
                this.onValidate(true);
            });
        } else {
            this.onValidate(true);
        }
    }

    onNumpadInput = (value) => {
        this.state.inputAmount = value;
    }

    get requiresReference() {
        return this.state.selectedMethod?.ubs_require_reference || false;
    }

    get canAddPayment() {
        const raw = parseFloat(this.state.inputAmount) || 0;
        if (raw <= 0) return false;
        if (this.requiresReference && !this.state.referenceInput.trim()) return false;
        return true;
    }

    onConfirmPayment = () => {
        const method = this.state.selectedMethod;
        if (!method) return;

        const raw = parseFloat(this.state.inputAmount) || 0;
        if (raw <= 0) return;
        if (this.requiresReference && !this.state.referenceInput.trim()) {
            this.store.showNotification('Debe ingresar el número de referencia', 'error');
            return;
        }

        let amountBase, amountSec;
        if (this.isSecondaryMethod(method) && this.store.secRate > 0) {
            amountSec = raw;
            amountBase = toBase(raw, this.store.secRate);
        } else {
            amountBase = raw;
            amountSec = null;
        }

        this.store.addPayment(method, amountBase, amountSec, this.state.referenceInput.trim());
        this.state.selectedMethod = null;
        this.state.inputAmount = '';
        this.state.referenceInput = '';
        this.state.showNumpad = false;
    }

    onRemovePayment = (paymentId) => {
        this.store.removePayment(paymentId);
    }

    onValidate = async (skipPassword = false) => {
        // If the argument is an event (PointerEvent, MouseEvent, etc), it's not a boolean flag from us
        const shouldSkip = (typeof skipPassword === 'boolean') ? skipPassword : false;

        console.log('[PaymentPanel] onValidate - arg received:', skipPassword, 'shouldSkip interpreted as:', shouldSkip);

        if (!this.canValidate) return;

        const finalize = async () => {
            console.log('[PaymentPanel] finalizing order...');
            const result = await this.store.validateAndSubmit();
            if (result.error) {
                this.store.showNotification(`Error: ${result.error}`, 'error');
                // If it failed, we might need to let them try again. 
                // The ChangeModal resets its state on onContinue finish.
            } else {
                this.store.ui.paymentPanelOpen = false;
                this.store.showNotification('Orden registrada exitosamente', 'success');
            }
        };

        const change = this.store.change;
        if (change > 0.001) {
            // Setup the modal to call materialize only AFTER the cashier picks a method
            this.store.ui.changeModal.change = change;
            this.store.ui.changeModal.onConfirm = finalize;
            this.store.ui.changeModal.isOpen = true;
        } else if (this.store.remainingDue > 0.001 && !shouldSkip) {
            // Credit sale -> Always ask for credit authorization password if configured
            const pwd = this.store.config.ubs_credit_password;
            console.log('[PaymentPanel] Credit validation triggered. Password configured:', !!pwd);
            if (pwd) {
                this.store.askPassword(pwd, async () => {
                    await finalize();
                });
            } else {
                console.warn('[PaymentPanel] No credit password configured. Proceeding...');
                await finalize();
            }
        } else {
            console.log('[PaymentPanel] Normal validation or shouldSkip is true.');
            await finalize();
        }
    }

    // ─── Puntos de Lealtad (Custom UBS) ──────────────────────────────────

    get pointsBalance() {
        return this.store.cart?.partner?.ubs_loyalty_points || 0;
    }

    get pointsValueBase() {
        const rate = this.store.config?.ubs_loyalty_currency_per_point || 0;
        return this.pointsBalance * rate;
    }

    get canPayWithPoints() {
        if (!this.store.cart?.partner) return false;
        if (this.pointsValueBase <= 0.001) return false;
        if (this.store.remainingDue <= 0.001) return false;

        // Ensure discount product exists
        const productId = this.store.config?.ubs_discount_product_id;
        return !!productId && this.store.products.some(p => p.id === productId);
    }

    onPayWithPoints = () => {
        console.log('[PaymentPanel] onPayWithPoints called. canPayWithPoints:', this.canPayWithPoints);
        if (!this.canPayWithPoints) return;

        const pwd = this.store.config.ubs_loyalty_password || this.store.config.ubs_discount_password;
        console.log('[PaymentPanel] Expected password for loyalty:', pwd);

        // Requirement: Redeeming loyalty points must be password protected
        this.store.askPassword(pwd, () => {
            console.log('[PaymentPanel] Password confirmed. Starting redemption...');
            const rate = this.store.config.ubs_loyalty_currency_per_point;
            console.log('[PaymentPanel] Loyalty rate:', rate);
            if (rate <= 0) {
                console.error('[PaymentPanel] Invalid loyalty rate:', rate);
                return;
            }

            const maxAmountToDiscount = this.pointsValueBase;
            const amountNeeded = this.store.remainingDue;
            console.log('[PaymentPanel] Max discount:', maxAmountToDiscount, 'Amount needed:', amountNeeded);

            const discountAmount = Math.min(maxAmountToDiscount, amountNeeded);
            const pointsToDeduct = discountAmount / rate;
            console.log('[PaymentPanel] Final discount amount:', discountAmount, 'Points to deduct:', pointsToDeduct);

            const discountProductId = this.store.config.ubs_discount_product_id;
            const product = this.store.products.find(p => p.id === discountProductId);
            console.log('[PaymentPanel] Discount product searched (ID:', discountProductId, '). Found:', product?.name);

            if (!product) {
                console.error('[PaymentPanel] Discount product not found in store.products. Available count:', this.store.products.length);
                this.store.showNotification("Producto de descuento no configurado o no disponible en POS", "error");
                return;
            }

            // Add discount line for the points used
            const newLine = this.store.addToCart(product, 1);
            console.log('[PaymentPanel] Line added to cart:', newLine);
            if (newLine) {
                newLine.unitPrice = -discountAmount;
                newLine.hasCustomPrice = true;
                newLine.taxIds = []; // 🛡️ CLEAR TAXES to avoid company crossover errors
                // Label it clearly
                newLine.description = `Canje de ${pointsToDeduct.toFixed(2)} Puntos`;
                console.log('[PaymentPanel] Offset line configured with price:', newLine.unitPrice, 'Taxes cleared.');
            } else {
                console.error('[PaymentPanel] Failed to add / get newLine from addToCart');
            }

            // Mark the cart to know we spent points so pos_store can deduct them later
            this.store.cart.pointsSpent = (this.store.cart.pointsSpent || 0) + pointsToDeduct;
            this.store.cart.partner.ubs_loyalty_points -= pointsToDeduct;

            this.store.showNotification(`Canjeaste ${pointsToDeduct.toFixed(2)} Puntos con éxito`, 'success');
            console.log('[PaymentPanel] Redemption flow finished successfully');
        });
    }


    onClose = () => {
        this.store.ui.paymentPanelOpen = false;
    }

    formatBase(amount) {
        return formatCurrency(amount, this.store.baseSym);
    }

    formatSec(amount) {
        return formatCurrency(amount, this.store.secSym);
    }

    toSecondary(amount, rate) {
        return toSecondary(amount, rate);
    }

    /**
     * Returns the input amount parsed as a float.
     * Needed because OWL templates cannot call global functions like parseFloat.
     */
    get inputAmountFloat() {
        return parseFloat(this.state.inputAmount) || 0;
    }

    /**
     * Returns the base-currency equivalent of the current secondary input amount.
     */
    get inputEquivalentBase() {
        const secRate = this.store.secRate;
        if (!secRate || secRate <= 0) return this.formatBase(0);
        return this.formatBase(this.inputAmountFloat / secRate);
    }
}
