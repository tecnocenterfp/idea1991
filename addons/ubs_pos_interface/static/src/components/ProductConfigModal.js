/** @odoo-module */
import { Component, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { formatCurrency } from "../app/utils/currency";
import { NumpadFloat } from "./NumpadFloat";

export class ProductConfigModal extends Component {
    static template = "ubs_pos_v5.ProductConfigModal";
    static components = { NumpadFloat };
    static props = {
        product: { type: Object },
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            qty: "1",
            selectedPricelistId: this.store.cart.pricelistId,
            loadingStock: false,
            stockData: null,
        });
    }

    onInputQty = (val) => {
        this.state.qty = val;
    }

    get applicablePricelists() {
        const selectedType = this.store.ui.currentPaymentType || 'base';
        let targetCurrencyId;

        if (selectedType === 'secondary') {
            const secCtx = this.store.config.secondary_currency_id;
            targetCurrencyId = Number(Array.isArray(secCtx) ? secCtx[0] : secCtx);
        } else {
            const baseCtx = this.store.config.currency_id;
            targetCurrencyId = Number(Array.isArray(baseCtx) ? baseCtx[0] : baseCtx);
        }

        console.log('[ProductConfigModal] Filtering for type:', selectedType, 'currencyId:', targetCurrencyId);
        console.log('[ProductConfigModal] All available pricelists:', this.store.pricelists.map(p => ({
            id: p.id,
            name: p.name,
            currency: p.currency_id
        })));

        const filtered = this.store.pricelists
            .filter(pl => {
                // Robustly get currency ID from [id, name] or just id
                let plCurrencyId = null;
                if (Array.isArray(pl.currency_id)) {
                    plCurrencyId = Number(pl.currency_id[0]);
                } else if (pl.currency_id) {
                    plCurrencyId = Number(pl.currency_id);
                }

                const matches = plCurrencyId === targetCurrencyId;
                return matches;
            })
            .map(pl => {
                const price = this.store._calculateProductPrice(this.props.product, parseFloat(this.state.qty) || 0, pl.id);
                return {
                    ...pl,
                    calculatedPrice: price
                };
            });

        console.log('[ProductConfigModal] Found pricelists:', filtered.length);
        return filtered;
    }

    format(amount) {
        return formatCurrency(amount, this.store.baseSym);
    }

    onConfirm() {
        const qty = parseFloat(this.state.qty) || 1;
        this.store.addToCart(this.props.product, qty, this.state.selectedPricelistId);
        this.props.onClose();
    }

    async onCheckStock() {
        if (this.state.stockData) {
            this.state.stockData = null; // Toggle off
            return;
        }

        this.state.loadingStock = true;
        try {
            const response = await fetch('/ubs/pos/v1/stock_availability', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ params: { product_id: this.props.product.id } })
            });
            const data = await response.json();
            if (data.result && data.result.success) {
                this.state.stockData = data.result.data;
            } else {
                this.store.showNotification(data.result?.error || "Error al consultar stock", "error");
            }
        } catch (error) {
            console.error("Stock fetch error:", error);
            this.store.showNotification("Error de conexión al consultar stock", "error");
        } finally {
            this.state.loadingStock = false;
        }
    }
}
