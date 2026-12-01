/**
 * Rate library – unit rates the user has entered or imported, kept on the device and reused in
 * every project. An item is found by its description and unit; when the exact wording is not in
 * the library, the closest item with the same unit and the same sizes (numbers) is offered.
 *
 *   RateLib.find(desc, unit)  → { rate, how: 'library' | 'similar', from, score } | null
 *   RateLib.set(desc, unit, rate, source)
 *   RateLib.fromSheets(sheets) → rows read from a priced BOQ workbook (XlsxReader output)
 */
(function (global) {
    'use strict';
    const KEY = 'fc.rates.v1';
    let mem = null, idx = null;
    const storage = () => { try { return global.localStorage || null; } catch (e) { return null; } };

    const unitNorm = u => {
        const s = String(u || '').toLowerCase().replace(/\s+/g, '').replace(/\.$/, '');
        if (/^(m2|m²|sqm|sq\.?m|m\^2)$/.test(s)) return 'm2';
        if (/^(m3|m³|cum|cu\.?m|m\^3)$/.test(s)) return 'm3';
        if (/^(m|ml|lm|m\.l|mtr|meter|metre|rm)$/.test(s)) return 'm';
        if (/^(no|nos|no\.s|pcs?|pc|nr|each|ea|set|sets|unit|units)$/.test(s)) return 'no';
        if (/^(kg|kgs|kilogram)$/.test(s)) return 'kg';
        if (/^(ls|l\.s|lumpsum|sum|lot)$/.test(s)) return 'ls';
        if (/^(ton|tons|t|tonne)$/.test(s)) return 't';
        return s;
    };
    const norm = d => String(d || '').toLowerCase().replace(/%%c|ø|⌀/g, ' dia ').replace(/m²/g, 'm2').replace(/m³/g, 'm3').replace(/\[[^\]]*\]\s*$/, '').replace(/[^a-z0-9.]+/g, ' ').replace(/(\D)\.(?=\D|$)/g, '$1 ').replace(/\s+/g, ' ').trim();
    const keyOf = (desc, unit) => norm(desc) + '|' + unitNorm(unit);
    const STOP = new Set(['the', 'and', 'of', 'in', 'to', 'with', 'for', 'on', 'as', 'by', 'or', 'a', 'an', 'all', 'per', 'incl', 'including', 'complete', 'supply', 'fix', 'install', 'type', 'approved', 'equivalent', 'necessary', 'accessories', 'mm', 'cm', 'm', 'x', 'pcs', 'pc', 'no', 'dia', 'thick']);
    function tokens(desc) {
        const w = new Set(), n = new Set();
        for (const t of norm(desc).split(' ')) {
            if (!t) continue;
            if (/^\d+(\.\d+)?$/.test(t)) n.add(String(+t));
            else for (const p of t.split(/(\d+(?:\.\d+)?)/)) { if (!p) continue; if (/^\d/.test(p)) n.add(String(+p)); else { const q = p.length > 4 ? p.replace(/(es|s)$/, '') : p; if (q.length > 1 && !STOP.has(q) && !STOP.has(p)) w.add(q); } }
        }
        return { w, n };
    }

    function load() {
        if (mem) return mem;
        mem = { items: {} };
        const s = storage();
        if (s) { try { const v = JSON.parse(s.getItem(KEY) || 'null'); if (v && v.items && typeof v.items === 'object') mem = v; } catch (e) { /* start empty */ } }
        return mem;
    }
    function save() { idx = null; const s = storage(); if (s) { try { s.setItem(KEY, JSON.stringify(mem)); } catch (e) { /* storage full – kept in memory */ } } }
    function index() {
        if (idx) return idx;
        idx = Object.entries(load().items).map(([k, it]) => ({ k, it, u: unitNorm(it.unit), tk: tokens(it.desc) }));
        return idx;
    }

    function get(desc, unit) { const it = load().items[keyOf(desc, unit)]; return it || null; }
    /** Exact item, else the most similar one with the same unit and the same numbers (sizes). */
    function find(desc, unit) {
        const it = get(desc, unit);
        if (it) return { rate: it.rate, how: 'library', from: it.desc, score: 1, date: it.date, source: it.source };
        const u = unitNorm(unit), tk = tokens(desc);
        if (tk.w.size < 2) return null;
        let best = null;
        for (const c of index()) {
            if (c.u !== u) continue;
            // sizes written in the item must be in the library item too (Ø20 never takes the Ø25 rate)
            let same = true; for (const x of tk.n) if (!c.tk.n.has(x)) { same = false; break; }
            if (!same || (tk.n.size === 0 && c.tk.n.size > 3)) continue;
            let inter = 0; for (const x of tk.w) if (c.tk.w.has(x)) inter++;
            const jac = inter / (tk.w.size + c.tk.w.size - inter), cover = inter / Math.min(tk.w.size, c.tk.w.size);
            const sc = 0.5 * jac + 0.5 * cover;
            if (inter >= 2 && jac >= 0.3 && sc >= 0.55 && (!best || sc > best.score)) best = { rate: c.it.rate, how: 'similar', from: c.it.desc, score: sc, date: c.it.date, source: c.it.source };
        }
        return best;
    }
    function set(desc, unit, rate, source) {
        const r = +rate; if (!isFinite(r) || r < 0) throw new Error('Enter a valid rate');
        load().items[keyOf(desc, unit)] = { desc: String(desc).replace(/\s+/g, ' ').trim(), unit: String(unit || ''), rate: Math.round(r * 100) / 100, date: new Date().toISOString().slice(0, 10), source: source || 'entered' };
        save();
    }
    function remove(desc, unit) { delete load().items[keyOf(desc, unit)]; save(); }
    function clear() { mem = { items: {} }; save(); }
    function list() { return Object.values(load().items).sort((a, b) => a.desc.localeCompare(b.desc)); }
    function count() { return Object.keys(load().items).length; }

    /** rows: [{desc, unit, rate}] → { added, updated, skipped } */
    function importRows(rows, source, overwrite) {
        const items = load().items; let added = 0, updated = 0, skipped = 0;
        for (const r of rows || []) {
            const rate = +r.rate, desc = String(r.desc || '').replace(/\s+/g, ' ').trim();
            if (!desc || desc.length < 4 || !r.unit || !isFinite(rate) || rate <= 0) { skipped++; continue; }
            const k = keyOf(desc, r.unit);
            if (items[k] && overwrite === false) { skipped++; continue; }
            if (items[k]) updated++; else added++;
            items[k] = { desc, unit: String(r.unit), rate: Math.round(rate * 100) / 100, date: r.date || new Date().toISOString().slice(0, 10), source: r.source || source || 'imported' };
        }
        save();
        return { added, updated, skipped };
    }

    /**
     * Read priced items from a BOQ workbook. A header row names the description, unit and rate columns
     * (Description / Unit / Rate or Unit price); short sub-items (a) b) "Ditto …") are joined to the item above.
     */
    function fromSheets(sheets) {
        const out = [];
        for (const sh of sheets || []) {
            let cd = -1, cu = -1, cr = -1, cq = -1, parent = '';
            for (const row of sh.rows) {
                const cells = row.map(c => typeof c === 'string' ? c.trim() : c);
                const hd = cells.findIndex(c => typeof c === 'string' && /^(item\s*)?desc|description|^work\s*item|^particulars/i.test(c));
                const hu = cells.findIndex(c => typeof c === 'string' && /^unit$|^units?\.?$|^uom$/i.test(c));
                const hr = cells.findIndex(c => typeof c === 'string' && /^(unit\s*)?(rate|price)|^u\.?\s*rate|^unit\s*cost/i.test(c));
                if (hd >= 0 && hu >= 0 && hr >= 0) { cd = hd; cu = hu; cr = hr; cq = cells.findIndex(c => typeof c === 'string' && /^q(ty|uantity|\.?ty)/i.test(c)); parent = ''; continue; }
                if (cd < 0) continue;
                const d = cells[cd], u = cells[cu], r = cells[cr];
                if (typeof d !== 'string' || d.length < 2) continue;
                const priced = typeof u === 'string' && u && typeof r === 'number' && r > 0;
                const isSub = /^\(?[a-z ivx]{1,4}[).]\s|^ditto|^as\s+(above|item)|^do\b|^-\s/i.test(d) || d.length < 22;
                if (!priced) { if (!isSub && d.length > 12 && (cq < 0 || cells[cq] === undefined)) parent = d.replace(/[:\s]+$/, ''); continue; }
                const desc = isSub && parent ? parent + ': ' + d : d;
                if (!isSub) parent = d.replace(/[:\s]+$/, '');
                out.push({ desc, unit: u, rate: r, sheet: sh.name });
            }
        }
        return out;
    }

    function toJSON() { return JSON.stringify({ format: 'FastCAD-rate-library', version: 1, exported: new Date().toISOString(), items: list() }); }
    function fromJSON(text) {
        const b = JSON.parse(text);
        if (b && b.format === 'FastCAD-rate-library' && Array.isArray(b.items)) return b.items;
        if (b && b.format === 'FastCAD-rates' && b.rates) return Object.entries(b.rates).map(([k, r]) => { const p = k.split('|'); return { desc: p[p.length - 2], unit: p[p.length - 1], rate: (+r.material || 0) * (1 + (+r.waste || 0) / 100) + (+r.labour || 0) + (+r.equipment || 0), date: r.date, source: r.source }; });
        throw new Error('Not a rate library file');
    }
    function toWorkbook() {
        const XW = global.XlsxWriter || (typeof require !== 'undefined' ? require('./xlsx-writer.js') : null);
        const wb = new XW(), sh = wb.sheet('Rate library', [80, 10, 14, 14, 30]);
        sh.row(['Description', 'Unit', 'Rate', 'Date', 'Source'], 'head');
        for (const it of list()) sh.row([it.desc, it.unit, it.rate, it.date || '', it.source || '']);
        return wb.build();
    }
    /** Tests / Node: use this object instead of localStorage. */
    function useMemory(items) { mem = { items: items || {} }; idx = null; }

    const RateLib = { unitNorm, norm, keyOf, get, find, set, remove, clear, list, count, importRows, fromSheets, toJSON, fromJSON, toWorkbook, useMemory };
    global.RateLib = RateLib;
    if (typeof module !== 'undefined' && module.exports) module.exports = RateLib;
})(typeof window !== 'undefined' ? window : globalThis);
