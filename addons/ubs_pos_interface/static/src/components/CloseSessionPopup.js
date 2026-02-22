/** @odoo-module */
import { Component, useState, onWillStart } from "@odoo/owl";
import { posStore } from "../app/pos_store";

/**
 * CloseSessionPopup — Full-screen closing screen.
 * Shows two simple inputs for counting VEF and USD.
 * On confirm: sends both closing cash totals to backend.
 */

export class CloseSessionPopup extends Component {
    static template = "ubs_pos_v5.CloseSessionPopup";
    static props = {
        onClose: { type: Function },
    };

    setup() {
        this.store = useState(posStore);

        this.state = useState({
            inputVEF: 0,
            inputUSD: 0,
            notes: '',
            loading: true,
            confirming: false,
            closingData: null,
        });

        // Bind methods to this instance
        this.onInputVEF = this.onInputVEF.bind(this);
        this.onInputUSD = this.onInputUSD.bind(this);
        this.onCancel = this.onCancel.bind(this);
        this.onConfirmClose = this.onConfirmClose.bind(this);

        onWillStart(async () => {
            try {
                this.state.closingData = await this.store.getClosingData();
            } catch (e) {
                console.error('[CloseSessionPopup] Error loading closing data:', e);
            } finally {
                this.state.loading = false;
            }
        });
    }

    // ── Input helpers ───────────────────────────────────────────
    onInputVEF(ev) {
        this.state.inputVEF = Math.max(0, parseFloat(ev.target.value) || 0);
    }

    onInputUSD(ev) {
        this.state.inputUSD = Math.max(0, parseFloat(ev.target.value) || 0);
    }

    // ── Totals ───────────────────────────────────────────────────────────────
    get totalVEF() {
        return this.state.inputVEF || 0;
    }

    get totalUSD() {
        return this.state.inputUSD || 0;
    }

    get expectedVEF() {
        // Look for secondary-currency payment method expected
        if (!this.state.closingData) return 0;
        const secSym = this.store.secSym || 'Bs';
        const p = this.state.closingData.payments.find(
            p => p.currency_symbol === secSym || p.method_name.toLowerCase().includes('bs')
        );
        return p ? p.amount : 0;
    }

    get expectedUSD() {
        if (!this.state.closingData) return 0;
        return this.state.closingData.expected_cash || 0;
    }

    get diffVEF() {
        return this.totalVEF - this.expectedVEF;
    }

    get diffUSD() {
        return this.totalUSD - this.expectedUSD;
    }

    // ── Formatting ───────────────────────────────────────────────────────────
    fmtVEF(amount) {
        const sym = this.store.secSym || 'Bs.F';
        return `${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)} ${sym}`;
    }

    fmtUSD(amount) {
        const sym = this.store.baseSym || '$';
        return `${sym} ${new Intl.NumberFormat('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount)}`;
    }

    diffClass(diff) {
        if (Math.abs(diff) < 0.01) return 'text-emerald-600 dark:text-emerald-400';
        return diff < 0 ? 'text-red-500' : 'text-amber-500';
    }

    get diffClassVEF() { return this.diffClass(this.diffVEF); }
    get diffClassUSD() { return this.diffClass(this.diffUSD); }

    get ordersCount() {
        return this.state.closingData?.orders_count || 0;
    }

    get paymentsByMethod() {
        return this.state.closingData?.payments || [];
    }

    // ── Actions ──────────────────────────────────────────────────────────────
    onCancel() {
        this.props.onClose();
    }

    async onConfirmClose() {
        if (this.state.confirming) return;
        this.state.confirming = true;
        try {
            const result = await this.store.closeSession(
                this.totalUSD,   // primary closing cash
                this.state.notes,
                this.totalVEF    // secondary closing cash
            );
            if (result.error) {
                // If the error says it's already closed, it's basically a success for the user's intent.
                if (result.error.toLowerCase().includes('cerrada') || result.error.toLowerCase().includes('closed')) {
                    this.store.showNotification('La sesión ya estaba cerrada. Redireccionando...', 'success');
                    setTimeout(() => { window.location.href = '/odoo/point-of-sale'; }, 1500);
                } else {
                    this.store.showNotification(`Error: ${result.error}`, 'error');
                    this.state.confirming = false;
                }
            } else {
                this.store.showNotification('Caja cerrada exitosamente', 'success');
                setTimeout(() => { window.location.href = '/odoo/point-of-sale'; }, 1500);
            }
        } catch (e) {
            const msg = e.message || String(e);
            if (msg.toLowerCase().includes('cerrada') || msg.toLowerCase().includes('closed')) {
                this.store.showNotification('La sesión ya está cerrada. Redireccionando...', 'success');
                setTimeout(() => { window.location.href = '/odoo/point-of-sale'; }, 1500);
            } else {
                this.store.showNotification(`Error: ${msg}`, 'error');
                this.state.confirming = false;
            }
        }
    }
}
