/** @odoo-module */
import { Component, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { formatCurrency } from "../app/utils/currency";
import { rpcRaw } from "../app/utils/rpc";

export class ReportModal extends Component {
    static template = "ubs_pos_v5.ReportModal";
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            loading: true,
            summary: null,
        });

        onWillStart(async () => {
            const data = await rpcRaw('ubs_get_session_summary', {
                session_id: this.store.session.id
            });
            this.state.summary = data;
            this.state.loading = false;
        });
    }

    format(amount, symbol) {
        return formatCurrency(amount, symbol || this.store.baseSym);
    }
}
