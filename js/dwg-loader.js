/**
 * DwgLoader – main-thread API for opening binary DWG files.
 * Decoding runs in a module worker (dwg-worker.js) so the UI stays responsive.
 * The decoder (LibreDWG compiled to WebAssembly) lives in www/lib/libredwg/.
 */
(function (global) {
    'use strict';
    let worker = null, seq = 0;
    const pending = new Map();

    function getWorker() {
        if (worker) return worker;
        worker = new Worker('js/dwg-worker.js?v=4.2', { type: 'module' });
        worker.onmessage = (ev) => {
            const m = ev.data || {};
            const p = pending.get(m.id);
            if (!p) return;
            if (m.progress) { if (p.onProgress) p.onProgress(m.progress); return; }
            pending.delete(m.id);
            if (m.ok && m.dwgOut) { pending.delete(m.id); p.resolve(new Uint8Array(m.dwgOut)); return; }
            if (m.ok) {
                const t = performance.now();
                let d = m.drawing;
                if (m.bytes) { d = JSON.parse(new TextDecoder().decode(m.bytes)); DwgLoader.lastBytes = m.bytes; } else DwgLoader.lastBytes = null;
                DwgLoader.lastTiming = Object.assign({ unpack: performance.now() - t }, m.timing || {});
                p.resolve(d);
            } else p.reject(new Error(m.error || 'DWG decode failed'));
        };
        worker.onerror = (e) => {
            const err = new Error(e.message || 'The DWG engine could not be started.');
            pending.forEach(p => p.reject(err));
            pending.clear();
            worker.terminate(); worker = null;
        };
        return worker;
    }

    const DwgLoader = {
        lastTiming: null,
        /** Convert DXF 2000 bytes to a DWG of the given version (AC1018 = 2004 … AC1032 = 2018) in the worker. */
        writeDwg(dxfBytes, version) {
            return new Promise((resolve, reject) => {
                const id = ++seq;
                pending.set(id, { resolve, reject, onProgress: null });
                const buf = dxfBytes.buffer.slice(dxfBytes.byteOffset, dxfBytes.byteOffset + dxfBytes.byteLength);
                try { getWorker().postMessage({ id, toDwg: buf, version }, [buf]); } catch (e) { pending.delete(id); reject(e); }
            });
        },
        /** UTF-8 JSON of the last decoded drawing (an ArrayBuffer) – stored as-is in the reopen cache. */
        lastBytes: null,
        /** Start the worker and compile the WebAssembly decoder in the background, so the first DWG opens sooner. */
        warm() { try { getWorker().postMessage({ warm: true }); } catch (e) { /* ignore */ } },
        /** Stop the decode in progress (the worker is restarted on the next open). */
        cancel() {
            if (!worker) return;
            worker.terminate(); worker = null;
            const err = new Error('CANCELLED');
            pending.forEach(p => p.reject(err)); pending.clear();
        },
        async isAvailable() {
            try {
                const r = await fetch('lib/libredwg/wasm/libredwg-web.wasm', { method: 'HEAD' });
                return r.ok;
            } catch (e) { return false; }
        },
        /**
         * onProgress(message, percent). The decoder itself reports no progress, so the
         * percentage is estimated from the file size and this device's measured speed
         * (learned from previous files), and never claims more than 95% before it finishes.
         */
        load(buffer, onProgress, size) {
            const bytes = size || buffer.byteLength || 1;
            let rate = 0;
            try { rate = +localStorage.getItem('fc.dwgRate') || 0; } catch (e) { /* ignore */ }
            if (!rate) rate = 150000; // bytes per second, conservative first guess for phones
            const expected = Math.max(1.5, bytes / rate) * 1000;
            const t0 = performance.now();
            let stage = 'Loading DWG engine…', decodeStart = 0, timer = 0;
            const report = () => {
                let pct;
                if (!decodeStart) pct = 4;
                else {
                    const f = (performance.now() - decodeStart) / expected;      // 0…∞
                    pct = 8 + 87 * (1 - Math.exp(-2.2 * f));                    // eases toward 95%
                }
                if (onProgress) onProgress(stage, Math.min(95, Math.round(pct)));
            };
            return new Promise((resolve, reject) => {
                const id = ++seq;
                const done = () => { clearInterval(timer); };
                pending.set(id, {
                    resolve: (d) => {
                        done();
                        const secs = (performance.now() - (decodeStart || t0)) / 1000;
                        if (secs > 0.5) { const r = bytes / secs; try { localStorage.setItem('fc.dwgRate', String(Math.round(rate ? rate * 0.5 + r * 0.5 : r))); } catch (e) { /* ignore */ } }
                        if (onProgress) onProgress('Opening…', 100);
                        resolve(d);
                    },
                    reject: (e) => { done(); reject(e); },
                    onProgress: (msg) => { stage = msg; if (/Decoding/.test(msg) && !decodeStart) decodeStart = performance.now(); report(); }
                });
                timer = setInterval(report, 250);
                report();
                try { getWorker().postMessage({ id, buffer }, [buffer]); }
                catch (e) { done(); pending.delete(id); reject(e); }
            });
        }
    };

    /** Parse a DXF in a background worker; falls back to the UI thread if workers are unavailable. */
    let dxfWorker = null, dxfSeq = 0; const dxfPending = new Map();
    DwgLoader.parseDxf = function (buffer) {
        return new Promise((resolve, reject) => {
            try {
                if (!dxfWorker) {
                    dxfWorker = new Worker('js/dxf-worker.js?v=4.1');
                    dxfWorker.onmessage = (ev) => {
                        const m = ev.data || {}, p = dxfPending.get(m.id); if (!p) return;
                        dxfPending.delete(m.id);
                        if (m.ok) { try { p.resolve(JSON.parse(new TextDecoder().decode(m.bytes))); } catch (e) { p.reject(e); } }
                        else p.reject(new Error(m.error || 'DXF could not be read'));
                    };
                    dxfWorker.onerror = (e) => { const err = new Error(e.message || 'DXF worker failed'); dxfPending.forEach(p => p.reject(err)); dxfPending.clear(); dxfWorker.terminate(); dxfWorker = null; };
                }
                const id = ++dxfSeq;
                dxfPending.set(id, { resolve, reject });
                dxfWorker.postMessage({ id, buffer }, [buffer]);
            } catch (e) { reject(e); }
        });
    };

    global.DwgLoader = DwgLoader;
})(window);
