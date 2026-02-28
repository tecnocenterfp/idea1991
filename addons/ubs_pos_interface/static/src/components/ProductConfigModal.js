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

        return this.store.pricelists
            .filter(pl => {
                let plCurrencyId = null;
                if (Array.isArray(pl.currency_id)) {
                    plCurrencyId = Number(pl.currency_id[0]);
                } else if (pl.currency_id) {
                    plCurrencyId = Number(pl.currency_id);
                }
                return plCurrencyId === targetCurrencyId;
            })
            .map(pl => {
                // Find all rules matching this product in this pricelist
                const matchingItems = this.store.pricelistItems.filter(item => {
                    if (item.pricelist_id[0] !== pl.id) return false;

                    const matchesProduct = !item.product_id || item.product_id[0] === this.props.product.id;
                    const prodTmplId = Array.isArray(this.props.product.product_tmpl_id) ? this.props.product.product_tmpl_id[0] : this.props.product.product_tmpl_id;
                    const matchesTemplate = !item.product_tmpl_id || (prodTmplId && item.product_tmpl_id[0] === prodTmplId);

                    const prodCategs = Array.isArray(this.props.product.pos_categ_ids) ? this.props.product.pos_categ_ids : (this.props.product.pos_categ_id ? [Array.isArray(this.props.product.pos_categ_id) ? this.props.product.pos_categ_id[0] : this.props.product.pos_categ_id] : []);
                    const matchesCateg = !item.categ_id || prodCategs.includes(item.categ_id[0]);

                    return matchesProduct && matchesTemplate && matchesCateg;
                });

                console.log(`[ProductConfigModal] Pricelist: ${pl.name} (${pl.id}). Matching rules:`, matchingItems.length);

                // Group by min_quantity and take Best (highest score) rule for each quantity level
                const ruleGroups = {};
                matchingItems.forEach(item => {
                    const qty = item.min_quantity || 0;
                    const score = this._getRuleScore(item);
                    if (!ruleGroups[qty] || score > this._getRuleScore(ruleGroups[qty])) {
                        ruleGroups[qty] = item;
                    }
                });

                // Convert to sorted tiers
                let tiers = Object.values(ruleGroups)
                    .sort((a, b) => a.min_quantity - b.min_quantity)
                    .map(item => {
                        const price = this.store._calculateProductPrice(this.props.product, item.min_quantity || 1, pl.id);
                        console.log(`  Tier Qty: ${item.min_quantity} -> Price: ${price}`);
                        return {
                            min_qty: item.min_quantity || 0,
                            price: price
                        };
                    });

                // Default tier if no rules found
                if (tiers.length === 0) {
                    console.log(`  No rules found. Using default price: ${this.props.product.lst_price}`);
                    tiers = [{ min_qty: 0, price: this.props.product.lst_price }];
                }

                return {
                    ...pl,
                    tiers: tiers
                };
            });
    }

    _getRuleScore(item) {
        let score = 0;
        if (item.product_id) score += 1000;
        if (item.product_tmpl_id) score += 500;
        if (item.categ_id) score += 100;
        return score;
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
