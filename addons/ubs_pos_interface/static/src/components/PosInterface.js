/** @odoo-module */
import { Component, useState } from "@odoo/owl";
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
