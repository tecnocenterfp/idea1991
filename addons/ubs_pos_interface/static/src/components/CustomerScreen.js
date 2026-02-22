/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";

export class CustomerScreen extends Component {
    static template = "ubs_pos_v5.CustomerScreen";
    static props = {
        onSelect: { type: Function },
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            searchQuery: "",
            mode: 'list', // 'list' | 'create'
            newPartner: { name: '', phone: '', email: '', idType: 'cedula', idNumber: '' },
            saving: false,
        });
    }

    onNewCustomer() {
        this.state.mode = 'create';
    }

    async archivePartner(ev, partner) {
        ev.stopPropagation(); // Prevent selection
        if (!confirm(`¿Está seguro de eliminar a ${partner.name}?`)) return;

        try {
            await this.store.archivePartner(partner.id);
            this.store.showNotification('Cliente eliminado/archivado', 'success');
        } catch (e) {
            this.store.showNotification(e.message || 'Error al eliminar cliente', 'error');
        }
    }

    async saveNewCustomer() {
        if (!this.state.newPartner.name) {
            this.store.showNotification('Nombre es requerido', 'error');
            return;
        }
        this.state.saving = true;
        try {
            const partnerId = await this.store.createPartner(this.state.newPartner);
            const partner = this.store.partners.find(p => p.id === partnerId);

            // Advance/Auto-select
            if (partner && this.props.onSelect) {
                this.props.onSelect(partner);
            }
            this.store.showNotification('¡Cliente creado con éxito!', 'success');
            this.props.onClose();
        } catch (e) {
            this.store.showNotification(e.message || 'Error al crear cliente', 'error');
        } finally {
            this.state.saving = false;
        }
    }

    get filteredPartners() {
        const query = this.state.searchQuery.toLowerCase().trim();
        if (!query) return this.store.partners.slice(0, 50); // Limit initial view

        return this.store.partners.filter(p => {
            return (p.name && p.name.toLowerCase().includes(query)) ||
                (p.email && p.email.toLowerCase().includes(query)) ||
                (p.phone && p.phone.includes(query)) ||
                (p.barcode && p.barcode.includes(query)) ||
                (p.universal_id_number && p.universal_id_number.includes(query));
        }).slice(0, 50);
    }

    selectPartner(partner) {
        this.props.onSelect(partner);
        this.props.onClose();
    }
}
