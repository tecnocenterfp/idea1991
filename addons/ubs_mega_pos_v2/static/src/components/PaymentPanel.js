// ubs_mega_pos_v2/static/src/components/UbsPosV2PaymentPanel.js
(function () {
    'use strict';
    const { Component, useState } = owl;
    const store = () => window.MegaPos.posStore;
    const fc = (a, s) => window.MegaPos.formatCurrency(a, s);

    class UbsPosV2PaymentPanel extends Component {
        static template = "ubs_mega_pos_v2.UbsPosV2PaymentPanel";
        static props = {};

        setup() {
            this.store = useState(store());
            this.state = useState({
                step: 'currency', // 'currency' o 'method'
                selectedCurrencyId: null,
                amountInput: '',
                selectedMethodId: null,
                reference: '',
                requireRef: false,
                loading: false,
                showChange: false,
                changeAmount: 0,
                changeAmountSec: 0,
                changeAmountThird: 0,
            });
        }

        get isCashier() { return this.store.session?.pos_role !== 'seller'; }

        get availableCurrencies() {
            const currs = [];
            const seen = new Set();
            for (const pm of this.store.paymentMethods) {
                if (!seen.has(pm.currency_id)) {
                    seen.add(pm.currency_id);
                    currs.push({ id: pm.currency_id, name: pm.currency_name, symbol: pm.currency_symbol });
                }
            }
            return currs;
        }

        get filteredMethods() {
            if (!this.state.selectedCurrencyId) return [];
            return this.store.paymentMethods.filter(m => m.currency_id === this.state.selectedCurrencyId);
        }

        get selectedMethod() {
            return this.store.paymentMethods.find(m => m.id === this.state.selectedMethodId);
        }

        get remainingBase() { return this.store.remainingDue; }
        get remainingSecondary() { return this.store.remainingDueSec; }
        get remainingThird() { return this.store.remainingDueThird; }

        selectCurrency(currency_id) {
            this.state.selectedCurrencyId = currency_id;
            this.state.step = 'method';
            const methods = this.filteredMethods;
            if (methods.length === 1) {
                this.selectMethod(methods[0].id);
            }
        }

        goToCurrencies() {
            this.state.step = 'currency';
            this.state.selectedCurrencyId = null;
            this.state.selectedMethodId = null;
            this.state.amountInput = '';
        }

        selectMethod(methodId) {
            this.state.selectedMethodId = methodId;
            const method = this.store.paymentMethods.find(m => m.id === methodId);
            this.state.requireRef = method?.ubs_require_reference || false;
            this.state.reference = '';

            // Determinar el monto restante basado en la moneda del método
            let remaining = 0;
            if (method.currency_id === this.store.config.currency_id) {
                remaining = this.remainingBase;
            } else if (method.currency_id === this.store.config.secondary_currency_id) {
                remaining = this.remainingSecondary;
            } else if (method.currency_id === this.store.config.third_currency_id) {
                remaining = this.remainingThird;
            } else {
                // Fallback: convertir desde base si es una moneda rara
                remaining = this.remainingBase;
            }
            this.state.amountInput = String(remaining !== 0 ? remaining.toFixed(2) : '0.00');
        }

        addPayment() {
            const method = this.selectedMethod;
            let amountStr = String(this.state.amountInput).replace(',', '.');
            const amount = parseFloat(amountStr) || 0;
            if (!method || amount === 0) {
                this.store.showUbsPosV2Notification('Seleccione un método y monto válido', 'warning');
                return;
            }
            if (this.state.requireRef && !this.state.reference) {
                this.store.showUbsPosV2Notification('Este método requiere número de referencia', 'warning');
                return;
            }
            if (method.ubs_is_credit && !this.store.activeOrder.partnerId) {
                this.store.showUbsPosV2Notification('Debe seleccionar un cliente para ventas a crédito', 'warning');
                return;
            }
            const onValid = () => {
                this.store.addPayment(method, amount, this.state.reference);
                this.state.amountInput = '';
                this.state.reference = '';
            };
            if (method.ubs_is_credit && this.store.config.ubs_credit_password) {
                this.store.askPassword(this.store.config.ubs_credit_password, onValid);
            } else if (method.ubs_is_courtesy && this.store.config.ubs_courtesy_password) {
                this.store.askPassword(this.store.config.ubs_courtesy_password, onValid);
            } else {
                onValid();
            }
        }

        async validate() {
            if (!this.store.activeOrder.partnerId) {
                this.store.showUbsPosV2Notification('Debe seleccionar un cliente para generar la factura', 'warning');
                return;
            }
            if (this.store.cartTotal >= 0 && this.store.remainingDue > 0.005) {
                this.store.showUbsPosV2Notification('El monto pagado es insuficiente', 'warning');
                return;
            }
            if (this.store.cartTotal < 0 && this.store.remainingDue < -0.005) {
                this.store.showUbsPosV2Notification('Debe procesar la devolución completa', 'warning');
                return;
            }

            // Capturar las tasas implícitas del carrito antes de que validateAndSubmit lo vacíe
            const impliedSecRate = this.store.cartTotal > 0 ? this.store.cartTotalSec / this.store.cartTotal : (this.store.secRate || 1);
            const impliedThirdRate = this.store.cartTotal > 0 ? this.store.cartTotalThird / this.store.cartTotal : (this.store.thirdRate || 1);

            const performValidation = async () => {
                this.state.loading = true;
                const result = await this.store.validateAndSubmit();
                this.state.loading = false;
                if (result) {
                    this.state.showChange = result.change > 0;
                    this.state.changeAmount = result.change;
                    this.state.changeAmountSec = result.change * impliedSecRate;
                    this.state.changeAmountThird = result.change * impliedThirdRate;
                    if (!result.change) {
                        this.store.ui.paymentPanelOpen = false;
                    }
                }
            };

            // Verificar si es devolución (cartTotal < 0) y pedir clave si aplica
            if (this.store.cartTotal < 0 && this.store.config.ubs_refund_password) {
                this.store.askPassword(this.store.config.ubs_refund_password, performValidation);
            } else {
                performValidation();
            }
        }

        close() {
            this.state.showChange = false;
            this.store.ui.paymentPanelOpen = false;
        }

        formatBase(a) { return fc(a, this.store.baseSym); }
        formatSec(a) { return fc(a, this.store.secSym); }
        formatThird(a) { return fc(a, this.store.thirdSym); }
        formatCurrency(a, s) { return fc(a, s); }
    }

    window.MegaPos.UbsPosV2PaymentPanel = UbsPosV2PaymentPanel;
})();
