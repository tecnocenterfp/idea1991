/** @odoo-module */
import { Component, useState } from "@odoo/owl";
import { posStore } from "../app/pos_store";

export class Notification extends Component {
    static template = "ubs_pos_v5.Notification";
    setup() {
        this.store = useState(posStore);
    }
}
