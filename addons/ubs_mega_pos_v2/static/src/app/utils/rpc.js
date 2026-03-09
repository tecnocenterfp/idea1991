// ubs_mega_pos_v2/static/src/app/utils/rpc.js
// Sin @odoo-module — script global directo
(function () {
    'use strict';

    window.MegaPos = window.MegaPos || {};

    /**
     * Llamada RPC estándar de Odoo (jsonrpc 2.0)
     */
    async function rpc(model, method, args = [], kwargs = {}) {
        const csrf = window.odoo?.csrf_token || '';
        const res = await fetch('/web/dataset/call_kw', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-CSRFToken': csrf,
            },
            body: JSON.stringify({
                jsonrpc: '2.0',
                method: 'call',
                id: Date.now(),
                params: {
                    model,
                    method,
                    args,
                    kwargs: { context: window.odoo?.session_info?.user_context || {}, ...kwargs },
                },
            }),
        });
        const data = await res.json();
        if (data.error) throw new Error(data.error.data?.message || data.error.message || 'RPC Error');
        return data.result;
    }

    /**
     * Llamada a rutas propias del MEGA POS (POST JSON)
     */
    async function megaRpc(route, payload = {}) {
        const csrf = window.odoo?.csrf_token || '';
        try {
            const res = await fetch(route, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'X-CSRFToken': csrf,
                },
                body: JSON.stringify({
                    jsonrpc: '2.0',
                    id: Date.now(),
                    params: payload,
                }),
            });
            if (!res.ok) throw new Error(`HTTP ${res.status} en ${route}`);
            const data = await res.json();
            if (data.error) {
                const errData = data.error?.data || {};
                const msg = errData.message || errData.exception_type
                    || data.error.message
                    || JSON.stringify(data.error);
                console.error('[MegaPos RPC Error]', route, data.error);
                throw new Error(msg);
            }
            return data.result;
        } catch (e) {
            if (e.name === 'TypeError' && e.message === 'Failed to fetch') {
                const netErr = new Error('No hay conexión con el servidor');
                netErr.isNetworkError = true;
                throw netErr;
            }
            throw e;
        }
    }

    async function sessionRpc(sessionId, method, params = {}) {
        const res = await megaRpc('/mega_pos_v2/rpc', { session_id: sessionId, method, params });
        if (res && res.error) throw new Error(res.error);
        return res?.data !== undefined ? res.data : res;
    }

    window.MegaPos.rpc = rpc;
    window.MegaPos.megaRpc = megaRpc;
    window.MegaPos.sessionRpc = sessionRpc;
})();
