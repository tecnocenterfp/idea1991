/** @odoo-module */
import { Component, useState, onWillUnmount } from "@odoo/owl";
import { posStore } from "../app/pos_store";
import { ProductGrid } from "./ProductGrid";
import { Cart } from "./Cart";
import { PaymentPanel } from "./PaymentPanel";
import { CustomerScreen } from "./CustomerScreen";
import { LineEditModal } from "./LineEditModal";
import { ReportModal } from "./ReportModal";
import { ProductConfigModal } from "./ProductConfigModal";
import { WelcomeScreen } from "./WelcomeScreen";
import { CashOpeningPopup } from "./CashOpeningPopup";
import { CashMovePopup } from "./CashMovePopup";
import { CloseSessionPopup } from "./CloseSessionPopup";
import { RefundOrderModal } from "./RefundOrderModal";
import { PortalOrderModal } from "./PortalOrderModal";
import { Notification } from "./Notification";
import { PasswordModal } from "./PasswordModal";
import { ChangeModal } from "./ChangeModal";
import { ConfirmModal } from "./ConfirmModal";
import { StockConsultationModal } from "./StockConsultationModal";

/**
 * PosInterface — Root component. Manages the two-column layout.
 * Left (70%): Product catalog (ProductGrid)
 * Right (30%): Order summary (Cart)
 * Overlay: Payment sheet (PaymentPanel), Customer selector, Line editor, Report, Product Config, Welcome
 */
export class PosInterface extends Component {
    static template = "ubs_pos_v5.PosInterface";
    static components = {
        ProductGrid,
        Cart,
        PaymentPanel,
        CustomerScreen,
        LineEditModal,
        Notification,
        WelcomeScreen,
        CashOpeningPopup,
        CashMovePopup,
        CloseSessionPopup,
        PasswordModal,
        ChangeModal,
        ReportModal,
        RefundOrderModal,
        PortalOrderModal,
        ProductConfigModal,
        ConfirmModal,
        StockConsultationModal,
    };
    static props = {};

    setup() {
        this.store = useState(posStore);
        this.state = useState({
            showLineEdit: false,
            showConfig: false,
            cashMoveType: null, // 'in' | 'out' | null
            showCloseSession: false,
        });

        // Keyboard Support: Add global listener with capture to route keys
        const boundKeyDown = this._onKeyDown.bind(this);
        window.addEventListener("keydown", boundKeyDown, { capture: true });
        onWillUnmount(() => {
            window.removeEventListener("keydown", boundKeyDown, { capture: true });
        });
    }

    /**
     * Global Keyboard Router
     * Determines if a key should go to Search, Numpad, or act as a shortcut.
     */
    _onKeyDown(ev) {
        // Ignore if typing in an actual input or textarea (let default behavior happen)
        if (ev.target.tagName === 'INPUT' || ev.target.tagName === 'TEXTAREA') return;

        // Ignore modifying keys (shortcuts like Ctrl+C, etc)
        if (ev.ctrlKey || ev.altKey || ev.metaKey) return;

        // Routing Logic
        // Priority 1: Blocking Modals (Password, Stock, etc)
        if (this.store.ui.passwordModal.isOpen) return;

        const key = ev.key;
        const code = ev.code;

        // Priority 2: Payment Panel (Inputs digits to the numeric pad)
        if (this.store.ui.paymentPanelOpen) {
            // NumpadFloat.js already handles capture for numbers/dots/backspace when mounted
            // So we don't duplicate here.
            return;
        }

        // Priority 3: Global Search Fallback
        // Only trigger if no other significant overlay is open that might need keys
        const isOverlayOpen = this.isCustomerScreenOpen || this.state.showConfig || this.state.showCloseSession;
        if (!isOverlayOpen) {
            if (key.length === 1 && !ev.ctrlKey) { // Alphanumeric
                this.store.ui.searchText += key;
                ev.preventDefault();
                ev.stopPropagation();
            } else if (key === 'Backspace') {
                this.store.ui.searchText = this.store.ui.searchText.slice(0, -1);
                ev.preventDefault();
                ev.stopPropagation();
            } else if (key === 'Enter') {
                if (this.store.addFirstSearchResultToCart()) {
                    ev.preventDefault();
                    ev.stopPropagation();
                }
            } else if (key === 'Escape') {
                this.store.ui.searchText = '';
                ev.preventDefault();
                ev.stopPropagation();
            }
        }
    }

    get isPaymentOpen() {
        return this.store.ui.paymentPanelOpen;
    }

    get isCustomerScreenOpen() {
        return this.store.ui.customerScreenOpen;
    }

    closeCustomerScreen() {
        this.store.ui.customerScreenOpen = false;
    }

    onSelectPartner(partner) {
        this.store.setPartner(partner);
    }

    get selectedLine() {
        if (!this.store.ui.selectedLineId) return null;
        return this.store.cart.lines.find(l => l.id === this.store.ui.selectedLineId);
    }

    closeLineEdit() {
        this.store.ui.selectedLineId = null;
    }

    toggleDarkMode = () => {
        this.store.toggleDarkMode();
    }

    requestCashMove = (type) => {
        this.store.askPassword(this.store.config.ubs_delete_password, () => {
            this.state.cashMoveType = type;
        });
    }

    requestCloseSession = () => {
        this.store.askPassword(this.store.config.ubs_delete_password, () => {
            this.state.showCloseSession = true;
        });
    }

    get themeBtnLabel() {
        return this.store.darkMode ? '☀️' : '🌙';
    }
}
