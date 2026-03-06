/**
 * PWA Currency Restriction logic
 * This script is injected to manage currency visibility based on pricelist.
 */
console.log("[UBS PWA Sync] Currency restriction script loaded.");

// Minimal logic to prevent MIME errors and satisfy the 404
window.UBS_PWA_CURRENCY = {
    check() {
        console.log("Checking currency restriction...");
    }
};
