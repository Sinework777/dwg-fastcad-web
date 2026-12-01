/**
 * Storage guard – keeps a native (Android SharedPreferences) copy of the app's
 * small "fc.*" localStorage keys: recent files, settings, favourites, project
 * pointers, take-off preferences…
 *
 * Why: on at least one device the WebView's localStorage came back as an older
 * copy (recent list from days earlier) with no app code removing anything.
 * Every write is stamped; on startup any key whose WebView copy is missing or
 * older than the native copy is restored, and anything newer is pushed back.
 *
 * Must load before every other script so the app reads restored values.
 * Does nothing in a normal browser (no AndroidBridge).
 */
(function () {
    'use strict';
    const B = window.AndroidBridge;
    if (!B || typeof B.backupAll !== 'function') return;

    const PREFIX = 'fc.';
    const STAMPS = 'fc.__stamps';
    const SKIP = new Set([STAMPS, 'fc.clipboard']);   // clipboard can be large and is throwaway
    const MAX = 256 * 1024;
    const proto = Storage.prototype;
    const rawSet = proto.setItem, rawGet = proto.getItem, rawRemove = proto.removeItem;
    let ls;
    try { ls = window.localStorage; } catch (e) { return; }

    const tracked = k => typeof k === 'string' && k.startsWith(PREFIX) && !SKIP.has(k);
    let stamps = {};
    try { stamps = JSON.parse(rawGet.call(ls, STAMPS) || '{}') || {}; } catch (e) { stamps = {}; }
    const saveStamps = () => { try { rawSet.call(ls, STAMPS, JSON.stringify(stamps)); } catch (e) { /* quota */ } };

    // ── 1. Reconcile on startup ─────────────────────────────────────────
    let restored = 0;
    try {
        const native = JSON.parse(B.backupAll() || '{}');
        let dirty = false;
        for (const k of Object.keys(native)) {
            if (!tracked(k)) continue;
            const n = native[k], local = rawGet.call(ls, k), lt = stamps[k] || 0;
            if (local === null || lt < n.t) {
                if (local !== n.v) { try { rawSet.call(ls, k, n.v); restored++; } catch (e) { continue; } }
                stamps[k] = n.t; dirty = true;
            } else if (lt > n.t && local.length <= MAX) {
                B.backupPut(k, local, lt);              // native copy missed a write
            }
        }
        // First run with the guard (or keys never mirrored): seed the native copy.
        for (let i = 0; i < ls.length; i++) {
            const k = ls.key(i);
            if (!tracked(k) || native[k]) continue;
            const v = rawGet.call(ls, k);
            if (v === null || v.length > MAX) continue;
            const t = stamps[k] || Date.now();
            stamps[k] = t; dirty = true;
            B.backupPut(k, v, t);
        }
        if (dirty) saveStamps();
    } catch (e) { console.warn('storage-guard: reconcile failed', e); }
    window.__storageGuard = { restored };
    if (restored) console.info('storage-guard: restored ' + restored + ' key(s) from the native backup');

    // ── 2. Mirror every later write ─────────────────────────────────────
    proto.setItem = function (k, v) {
        rawSet.call(this, k, v);                     // let quota errors propagate as before
        if (this !== ls || !tracked(k)) return;
        const s = String(v);
        if (s.length > MAX) return;
        const t = Math.max(Date.now(), (stamps[k] || 0) + 1);
        stamps[k] = t; saveStamps();
        try { B.backupPut(k, s, t); } catch (e) { /* bridge gone */ }
    };
    proto.removeItem = function (k) {
        rawRemove.call(this, k);
        if (this !== ls || !tracked(k)) return;
        delete stamps[k]; saveStamps();
        try { B.backupRemove(k); } catch (e) { /* bridge gone */ }
    };
})();
