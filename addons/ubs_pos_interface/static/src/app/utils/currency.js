/** @odoo-module */

/**
 * currency.js — Offline-first dual currency calculation utilities.
 * All math is done client-side for instant response at the POS terminal.
 */

/**
 * Convert a base-currency amount to the secondary currency.
 * @param {number} amount - Amount in base currency
 * @param {number} rate   - Units of secondary per 1 base (e.g. 36 for 1 USD = 36 Bs)
 * @returns {number}
 */
export function toSecondary(amount, rate) {
    return amount * rate;
}

/**
 * Convert a secondary-currency amount to base currency.
 * @param {number} amountSec - Amount in secondary currency
 * @param {number} rate      - Secondary per base rate
 * @returns {number}
 */
export function toBase(amountSec, rate) {
    if (!rate || rate === 0) return 0;
    return amountSec / rate;
}

/**
 * Format a number to N decimal places.
 * @param {number} value
 * @param {number} decimals
 * @returns {string}
 */
export function formatAmount(value, decimals = 2) {
    return Number(value || 0).toFixed(decimals);
}

/**
 * Format a currency amount with symbol.
 * @param {number} amount
 * @param {string} symbol
 * @param {number} decimals
 * @returns {string}
 */
export function formatCurrency(amount, symbol, decimals = 2) {
    return `${symbol} ${formatAmount(amount, decimals)}`;
}

/**
 * Build the dual-price string shown on product cards.
 * Example: "Bs. 150.00 / $ 3.50"
 * @param {number} price       - Base price
 * @param {number} rate        - Secondary rate
 * @param {string} baseSym     - Base currency symbol
 * @param {string} secSym      - Secondary currency symbol
 * @returns {{ base: string, secondary: string }}
 */
export function dualPrice(price, rate, baseSym, secSym) {
    return {
        base: formatCurrency(price, baseSym),
        secondary: rate > 0 ? formatCurrency(toSecondary(price, rate), secSym) : null,
    };
}
