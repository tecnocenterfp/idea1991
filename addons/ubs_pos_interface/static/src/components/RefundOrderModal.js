/** @odoo-module */
import { Component, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { rpcRaw } from "../app/utils/rpc";
import { formatCurrency } from "../app/utils/currency";

export class RefundOrderModal extends Component {
    static template = "ubs_pos_v5.RefundOrderModal";
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            searchQuery: '',
            orders: [],
            selectedOrder: null,
            linesToRefund: {}, // { line_id: qty }
            loading: false,
            error: null,
        });

        // Bind methods to this instance
        this.onSearch = this.onSearch.bind(this);
        this.selectOrder = this.selectOrder.bind(this);
        this.onUpdateQty = this.onUpdateQty.bind(this);
        this.onConfirm = this.onConfirm.bind(this);

        onWillStart(async () => {
            // Pre-load recent orders
            await this.onSearch();
        });
    }

    async onSearch() {
        this.state.loading = true;
        this.state.error = null;
        try {
            const results = await rpcRaw('ubs_get_orders_for_refund', {
                session_id: this.store.session.id,
                query: this.state.searchQuery,
            });
            this.state.orders = results || [];
            this.state.selectedOrder = null;
            this.state.linesToRefund = {};
        } catch (e) {
            this.state.error = "Error al buscar pedidos";
        } finally {
            this.state.loading = false;
        }
    }

    async selectOrder(order) {
        this.state.loading = true;
        try {
            const data = await rpcRaw('ubs_get_order_details', {
                session_id: this.store.session.id,
                order_id: order.id,
            });
            if (data.error) {
                this.state.error = data.error;
            } else {
                this.state.selectedOrder = data;
                // Default: refund everything (or nothing, let's start with nothing/0)
                this.state.linesToRefund = {};
                for (const line of data.lines) {
                    this.state.linesToRefund[line.id] = 0;
                }
            }
        } catch (e) {
            this.state.error = "Error al cargar detalles del pedido";
        } finally {
            this.state.loading = false;
        }
    }

    onUpdateQty(lineId, maxQty, delta) {
        const current = this.state.linesToRefund[lineId] || 0;
        let next = current + delta;
        if (next < 0) next = 0;
        if (next > maxQty) next = maxQty;
        this.state.linesToRefund[lineId] = next;
    }

    onConfirm() {
        const selectedLines = this.state.selectedOrder.lines
            .filter(l => this.state.linesToRefund[l.id] > 0)
            .map(l => ({
                ...l,
                qty: this.state.linesToRefund[l.id]
            }));

        if (!selectedLines.length) {
            this.state.error = "Seleccione al menos un producto para devolver";
            return;
        }

        // Mandatory security check for refunds
        this.store.ui.passwordModal = {
            isOpen: true,
            error: null,
            onConfirm: (pwd) => {
                if (pwd === this.store.config.ubs_delete_password) {
                    this.store.loadRefundOrder(this.state.selectedOrder, selectedLines);
                    this.props.onClose();
                    this.store.showNotification("Orden de devolución cargada", "success");
                    this.store.ui.passwordModal.isOpen = false;
                } else {
                    this.store.ui.passwordModal.error = 'Clave incorrecta';
                }
            }
        };
    }

    format(amount) {
        return formatCurrency(amount, this.store.baseSym);
    }
}
