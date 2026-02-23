/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { dualPrice } from "../app/utils/currency";

/**
 * ProductGrid — Left column of the POS layout.
 * Displays products in a responsive grid with dual currency pricing.
 */
export class ProductGrid extends Component {
    static template = "ubs_pos_v5.ProductGrid";
    static props = {};

    setup() {
        this.store = useState(posStore);
        console.log('[ProductGrid] Setup. Store instance:', this.store._startDate);
    }

    get products() {
        return this.store.filteredProducts;
    }

    getProductImage(product) {
        // Strip non-numeric chars from write_date to use as a cache buster
        const unique = product.write_date ? String(product.write_date).replace(/[^0-9]/g, '') : '';
        return `/web/image?model=product.product&field=image_128&id=${product.id}&unique=${unique}`;
    }

    getDualPrice(product) {
        const currentPrice = this.store._calculateProductPrice(product, 1);
        return dualPrice(
            currentPrice,
            this.store.secRate,
            this.store.baseSym,
            this.store.secSym,
        );
    }

    onProductClick = (product) => {
        console.log('[ProductGrid] Clicked product:', product);
        this.store.ui.selectedProduct = product;
    }

    onSearch = (ev) => {
        this.store.ui.searchText = ev.target.value;
    }
}
