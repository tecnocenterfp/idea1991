/** @odoo-module */
import { Component, xml, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";

export class PortalOrderModal extends Component {
    static template = "ubs_pos_v5.PortalOrderModal";
    setup() {
        this.store = posStore;
        this.selectOrder = this.selectOrder.bind(this);
        this.state = useState({
            orders: [],
            loading: true
        });
        onWillStart(async () => {
            await this.loadOrders();
        });
    }
    async loadOrders() {
        try {
            const res = await this.store.rpc('ubs_get_portal_orders');
            if (res && res.success) {
                this.state.orders = res.orders;
            }
        } catch (e) {
            console.error("Error cargando pedidos del portal", e);
        } finally {
            this.state.loading = false;
        }
    }

    deleteOrder(orderId) {
        this.store.askConfirmation(
            "Eliminar Pedido",
            "¿Está seguro de eliminar este pedido del portal?",
            async () => {
                try {
                    this.state.loading = true;
                    const res = await this.store.rpc('ubs_delete_portal_order', { params: { order_id: orderId } });
                    if (res && res.success) {
                        this.store.showNotification('Pedido eliminado correctamente.', 'success');
                        await this.loadOrders();
                    } else {
                        this.store.showNotification(res.error || 'No se pudo eliminar el pedido.', 'error');
                        this.state.loading = false;
                    }
                } catch (e) {
                    console.error("Error eliminando pedido", e);
                    this.store.showNotification('Error de conexión al eliminar el pedido.', 'error');
                    this.state.loading = false;
                }
            }
        );
    }
    formatBase(val) {
        return this.store.formatCurrency(val, 'base');
    }
    selectOrder(order) {
        this.props.onSelect(order);
    }
}
