import { App, whenReady } from "@odoo/owl";
import { getTemplate } from "@web/core/templates";
import { PosInterface } from "../components/PosInterface";
import { posStore } from "./pos_store";

/**
 * main.js — Bootstrap entry point for the UBS POS Interface SPA.
 *
 * Reads config_id and session_id from the root element's data attributes
 * (injected by the QWeb template / controller).
 */
whenReady(async () => {
    const root = document.getElementById('ubs_pos_root');
    if (!root) {
        console.error('[UBS POS] Mount point #ubs_pos_root not found.');
        return;
    }

    const configId = parseInt(root.dataset.configId, 10);
    const sessionId = parseInt(root.dataset.sessionId, 10);

    if (!configId || !sessionId) {
        root.innerHTML = '<div style="padding:2rem;text-align:center;color:red;">Error: config_id o session_id no disponible.</div>';
        return;
    }

    // Show loading state while syncing
    root.innerHTML = `
        <div class="flex flex-col items-center justify-center h-screen bg-gray-50 dark:bg-gray-950 gap-4">
            <div class="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
            <p class="text-gray-500 font-medium">Cargando sesión POS...</p>
        </div>`;

    // Load all data from the backend
    await posStore.init(configId, sessionId);

    if (posStore.error) {
        root.innerHTML = `
            <div class="flex flex-col items-center justify-center h-screen bg-gray-50 gap-6 p-8">
                <span class="text-5xl">⚠️</span>
                <h1 class="text-xl font-bold text-red-600">Error al iniciar POS</h1>
                <p class="text-gray-500 text-center max-w-md">${posStore.error}</p>
                <button onclick="location.reload()" class="bg-indigo-600 text-white px-6 py-3 rounded-xl font-semibold hover:bg-indigo-700 transition">
                    Reintentar
                </button>
            </div>`;
        return;
    }

    // Start the clock
    setInterval(() => {
        const el = document.getElementById('ubs-clock');
        if (el) el.textContent = new Date().toLocaleTimeString('es-VE', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    }, 1000);

    // Mount Owl SPA
    root.innerHTML = '';
    const app = new App(PosInterface, {
        getTemplate,
        env: { debug: false },
    });
    await app.mount(root);

    // Registrar Service Worker para PWA
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/pos/service-worker.js').then((registration) => {
            console.log('[UBS POS] Service Worker registrado con éxito. Scope:', registration.scope);
            const urlsToCache = [];
            const worker = registration.installing || registration.waiting || registration.active;
            if (worker) {
                worker.postMessage({ urlsToCache });
            }
        }).catch((error) => {
            console.error('[UBS POS] Fallo al registrar el Service Worker:', error);
        });
    }
});
