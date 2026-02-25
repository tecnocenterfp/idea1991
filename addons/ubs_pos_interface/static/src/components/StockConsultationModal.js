/** @odoo-module */
import { Component, useState, onMounted, useRef } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { ubsRpc } from "../app/utils/rpc";

export class StockConsultationModal extends Component {
    static template = "ubs_pos_v5.StockConsultationModal";

    setup() {
        this.store = useState(posStore);
        this.searchInput = useRef("searchInput");

        this.state = useState({
            searchQuery: "",
            selectedProduct: null,
            loadingStock: false,
            stockData: [],
            stockError: null,
        });

        onMounted(() => {
            if (this.searchInput.el) {
                this.searchInput.el.focus();
            }
        });
    }

    get filteredProducts() {
        if (!this.state.searchQuery) return [];
        const q = this.state.searchQuery.toLowerCase().trim();

        return this.store.products.filter(p => {
            const nameMatches = (p.name || '').toLowerCase().includes(q);
            const codeMatches = (p.default_code || '').toLowerCase().includes(q);
            const barcodeMatches = (p.barcode || '').toString().includes(q);

            return nameMatches || codeMatches || barcodeMatches;
        });
    }

    get computedPrices() {
        if (!this.state.selectedProduct) return [];

        return this.store.pricelists.map(pl => {
            const isSec = pl.currency_id && pl.currency_id[0] === this.store.config.secondary_currency_id;
            const price = this.store._calculateProductPrice(this.state.selectedProduct, 1, pl.id);
            return {
                id: pl.id,
                name: pl.name,
                price: price,
                currencyType: isSec ? 'secondary' : 'base'
            };
        });
    }

    onSearchInput = (ev) => {
        this.state.searchQuery = ev.target.value;
    }

    clearSearch = () => {
        this.state.searchQuery = "";
        this.state.selectedProduct = null;
        if (this.searchInput.el) {
            this.searchInput.el.focus();
        }
    }

    selectProduct = async (product) => {
        this.state.selectedProduct = product;
        this.state.loadingStock = true;
        this.state.stockError = null;
        this.state.stockData = [];

        try {
            const res = await ubsRpc('/ubs/pos/v1/stock_availability', { product_id: product.id });
            if (res && Array.isArray(res)) {
                this.state.stockData = res;
            } else if (res && res.error) {
                this.state.stockError = res.error;
            } else {
                this.state.stockError = 'No se pudo obtener el stock';
            }
        } catch (e) {
            console.error('[StockConsultationModal] Error fetching stock:', e);
            this.state.stockError = 'Error de conexión al obtener el stock';
        } finally {
            this.state.loadingStock = false;
        }
    }

    formatCurrency(amount, targetType) {
        return this.store.formatCurrency(amount, targetType);
    }

    close() {
        this.store.ui.stockModalOpen = false;
    }
}
