/** @odoo-module */
/**
 * db.js — IndexedDB wrapper for UBS Portal Offline Data
 */
const DB_NAME = 'UBS_Portal_DB';
const DB_VERSION = 1;

export const initDB = () => {
    return new Promise((resolve, reject) => {
        const request = indexedDB.open(DB_NAME, DB_VERSION);

        request.onupgradeneeded = (event) => {
            const db = event.target.result;
            if (!db.objectStoreNames.contains('products')) {
                db.createObjectStore('products', { keyPath: 'id' });
            }
            if (!db.objectStoreNames.contains('prices')) {
                db.createObjectStore('prices', { keyPath: 'productId' });
            }
            if (!db.objectStoreNames.contains('orders')) {
                db.createObjectStore('orders', { keyPath: 'id', autoIncrement: true });
            }
        };

        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
    });
};

export const saveProducts = async (products) => {
    const db = await initDB();
    return new Promise((resolve, reject) => {
        const tx = db.transaction('products', 'readwrite');
        const store = tx.objectStore('products');

        products.forEach(p => store.put(p));

        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
    });
};

export const getProducts = async () => {
    const db = await initDB();
    const tx = db.transaction('products', 'readonly');
    const store = tx.objectStore('products');
    return new Promise((resolve) => {
        const request = store.getAll();
        request.onsuccess = () => resolve(request.result);
    });
};
