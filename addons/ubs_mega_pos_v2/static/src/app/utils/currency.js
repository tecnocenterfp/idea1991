// ubs_mega_pos_v2/static/src/app/utils/currency.js
// Sin @odoo-module — script global directo
(function () {
    'use strict';

    window.MegaPos = window.MegaPos || {};

    function formatCurrency(amount, symbol) {
        const num = Number(amount) || 0;
        return `${symbol || ''} ${num.toLocaleString('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
    }

    function toSecondary(amount, rate) {
        return (Number(amount) || 0) * (Number(rate) || 1);
    }

    window.MegaPos.formatCurrency = formatCurrency;
    window.MegaPos.toSecondary = toSecondary;
})();
