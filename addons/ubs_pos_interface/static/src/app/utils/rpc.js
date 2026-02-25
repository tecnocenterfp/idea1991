/** @odoo-module */

/**
 * rpc.js — Lightweight JSON-RPC client for Odoo 19.
 * Compatible with Odoo's CSRF and session cookie system.
 */

const RPC_URL = '/web/dataset/call_kw';

/**
 * Core JSON-RPC call to Odoo backend.
 * @param {string} model
 * @param {string} method
 * @param {Array}  args
 * @param {Object} kwargs
 * @returns {Promise<any>}
 */
export async function rpcCall(model, method, args = [], kwargs = {}) {
    const payload = {
        jsonrpc: '2.0',
        method: 'call',
        id: Math.floor(Math.random() * 1e9),
        params: {
            model,
            method,
            args,
            kwargs,
        },
    };
    const resp = await fetch(RPC_URL, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify(payload),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();
    if (json.error) throw new Error(json.error.data?.message || json.error.message || 'RPC error');
    return json.result;
}

/**
 * Custom function to translate raw Odoo backend errors into Spanish
 * @param {string} msg 
 * @returns {string}
 */
function translateError(msg) {
    if (typeof msg !== 'string') return msg;

    // Bank Account Trust Verification (Odoo 17/18+)
    if (msg.includes('The company bank account linked to this invoice is not trusted')) {
        return 'La cuenta bancaria de la empresa vinculada a esta factura no es de confianza. Por favor, verifíquela en la configuración bancaria o desvincúlela antes de confirmar.';
    }

    // Fallback unhandled errors
    return msg;
}

/**
 * Custom UBS endpoint (uses our controller routes).
 * @param {string} route  - e.g. '/pos/ui_interface/sync'
 * @param {Object} params
 * @returns {Promise<any>}
 */
export async function ubsRpc(route, params = {}) {
    const resp = await fetch(route, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
        },
        credentials: 'include',
        body: JSON.stringify({ jsonrpc: '2.0', method: 'call', params }),
    });
    if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
    const json = await resp.json();

    // 1. Handle standard Odoo/JSON-RPC errors (top-level)
    if (json.error) {
        const rawMsg = json.error.data?.message || json.error.message || 'RPC Error';
        throw new Error(translateError(rawMsg));
    }

    // 2. Handle custom UBS controller errors (nested in result)
    if (json.result?.error) {
        throw new Error(translateError(json.result.error));
    }

    return json.result?.data ?? json.result;
}

/**
 * Sync all session data from the backend.
 * @param {number} sessionId
 * @returns {Promise<Object>}
 */
export async function syncSession(sessionId) {
    return ubsRpc('/pos/ui_interface/sync', { session_id: sessionId });
}

/**
 * Submit an order to Odoo for native pos.order creation.
 * @param {number} sessionId
 * @param {Object} orderData - Must follow create_from_ui format
 * @returns {Promise<Object>}
 */
export async function validateOrder(sessionId, orderData) {
    return ubsRpc('/pos/ui_interface/validate_order', {
        session_id: sessionId,
        order_data: orderData,
    });
}

/**
 * Generic RPC call to custom UBS session methods.
 */
export async function rpcRaw(method, params = {}) {
    // If session_id is in params, use it, otherwise let caller handle mismatch or add it if known
    // But here we just pass params as is to the controller, the controller expects 'session_id' in the route params
    // Wait, the controller signature is `pos_interface_rpc(self, session_id, method, params=None)`
    // So we MUST pass session_id in the body.
    return ubsRpc('/pos/ui_interface/rpc', {
        session_id: params.session_id,
        method: method,
        params: params,
    });
}
