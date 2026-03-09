// ubs_mega_pos_v2/static/src/app/main.js
(function () {
    'use strict';
    const { App, whenReady } = owl;

    async function loadOwlTemplates() {
        const v = Date.now();
        const files = [
            `/ubs_mega_pos_v2/static/src/xml/UbsPosV2Interface.xml?v=${v}`,
            `/ubs_mega_pos_v2/static/src/xml/UbsPosV2Cart.xml?v=${v}`,
            `/ubs_mega_pos_v2/static/src/xml/Components.xml?v=${v}`
        ];
        try {
            const results = await Promise.all(files.map(async f => {
                const r = await fetch(f);
                if (!r.ok) throw new Error(`HTTP ${r.status} al cargar ${f}`);
                const text = await r.text();
                // Si la respuesta es una página HTML de Odoo (por un 404 interceptado o sin acceso)
                if (text.trim().toLowerCase().startsWith('<!doctype html>')) {
                    throw new Error(`Odoo interceptó la petición de ${f} (posible 404 o sin acceso)`);
                }
                return text;
            }));
            let combined = '<templates xml:space="preserve">';
            results.forEach(xml => {
                const content = xml.replace(/<\?xml.*\?>/g, '')
                    .replace(/<templates.*?>/g, '')
                    .replace(/<\/templates>/g, '');
                combined += content;
            });
            combined += '</templates>';
            return combined;
        } catch (e) {
            console.error('[UBS MEGA POS] Error crítico cargando templates:', e);
            alert(`Falla crítica cargando la UI: ${e.message}\nAsegúrate de haber refrescado el módulo en Odoo.`);
            return '<templates></templates>';
        }
    }

    async function start() {
        console.log('[UBS MEGA POS] Iniciando aplicación...');
        const templates = await loadOwlTemplates();

        const store = window.MegaPos.posStore;

        // Forma más segura de obtener los IDs en Odoo sin problemas de escape de comillas
        const rootEl = document.getElementById('mega_pos_root');
        let configId = null;
        let sessionId = null;

        if (rootEl) {
            configId = parseInt(rootEl.dataset.configId, 10);
            sessionId = parseInt(rootEl.dataset.sessionId, 10);
        } else {
            // Fallback por si acaso
            configId = window.odoo?.mega_pos_config_id;
            sessionId = window.odoo?.mega_pos_session_id;
        }

        console.log(`[UBS MEGA POS] Datos de inicio -> Config: ${configId}, Session: ${sessionId}`);

        if (configId && sessionId && !isNaN(configId) && !isNaN(sessionId)) {
            await store.init(configId, sessionId);
        } else {
            console.warn('[UBS MEGA POS] No se hallaron IDs válidos para inicializar la sesión. La UI podría quedar en blanco.');
        }

        const componentNames = [
            'UbsPosV2Notification', 'PasswordModal', 'ConfirmModal',
            'UbsPosV2ProductGrid', 'UbsPosV2Cart', 'UbsPosV2PaymentPanel',
            'UbsPosV2CashOpeningPopup', 'UbsPosV2CloseSessionPopup',
            'ChangeModal', 'UbsPosV2QrInstallModal',
            'UbsPosV2CustomerScreen', 'LineEditModal', 'StockConsultationModal',
            'DiscountCodeModal', 'CustomerCouponsModal', 'PortalOrderModal',
            'UbsPosV2ProductConfigModal'
        ];

        const components = {};
        componentNames.forEach(name => {
            if (window.MegaPos[name]) {
                components[name] = window.MegaPos[name];
            } else {
                console.warn(`[UBS MEGA POS] Componente no encontrado en window.MegaPos: ${name}`);
            }
        });

        const app = new App(window.MegaPos.UbsPosV2Interface, {
            templates,
            components,
            dev: window.odoo?.debug || false,
            env: { store }
        });

        // Montamos sobre el elemento si existe
        await app.mount(rootEl || document.body);
        console.log('[UBS MEGA POS] Aplicación montada ✅');
    }

    whenReady(start);
})();
