/* Durable transactions: callers are notified only after IndexedDB commits. */
(function (g) {
    'use strict';
    let dbPromise;
    function db() {
        if (!dbPromise) dbPromise = new Promise((resolve, reject) => {
            const r = indexedDB.open('fastcad-projects', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('projects', { keyPath: 'id' });
            r.onsuccess = () => { r.result.onversionchange = () => { r.result.close(); dbPromise = null; }; resolve(r.result); };
            r.onerror = () => { dbPromise = null; reject(r.error); };
        });
        return dbPromise;
    }
    async function run(mode, fn) {
        const d = await db();
        return new Promise((resolve, reject) => {
            const tx = d.transaction('projects', mode), request = fn(tx.objectStore('projects'));
            tx.oncomplete = () => resolve(request.result);
            tx.onabort = tx.onerror = () => reject(tx.error || new Error('Project storage failed. Free some space and export a backup.'));
        });
    }
    g.ProjectStore = { get: id => run('readonly', s => s.get(id)), list: () => run('readonly', s => s.getAll()), put: p => run('readwrite', s => s.put(p)) };
})(window);
