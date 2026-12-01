/* Project domain model. Shared by Android, browser and regression tests. */
(function (g) {
    'use strict';
    const copy = x => JSON.parse(JSON.stringify(x, (k, v) => k.startsWith('_') ? undefined : v));
    const uid = () => globalThis.crypto && crypto.randomUUID ? crypto.randomUUID() : Date.now().toString(36) + Math.random().toString(36).slice(2);
    const num = (v, label, max = 1e15) => { const n = Number(v); if (v === null || v === '' || !Number.isFinite(n) || n < 0 || n > max) throw new Error('Enter a valid ' + label); return n; };
    const hash = x => { let h = 2166136261; for (const c of JSON.stringify(x,(k,v)=>k.startsWith('_')?undefined:v)) { h ^= c.charCodeAt(0); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36); };
    function create(name) {
        if (!String(name).trim()) throw new Error('Enter a project name');
        return { schema: 1, id: uid(), name: String(name).trim(), created: new Date().toISOString(), updated: new Date().toISOString(), drawings: [], issues: [], rates: {}, estimate: { currency: 'ETB', overhead: 0, profit: 0, tax: 0 }, audit: [], sync: { base: 0, dirty: true } };
    }
    function audit(p, action, detail) { p.updated = new Date().toISOString(); p.sync.dirty = true; p.audit.push({ at: p.updated, action, detail }); p.audit = p.audit.slice(-500); }
    function boqItems(res) {
        let zone = '', section = '', parent = '';
        const out = [];
        for (const x of res && res.boq || []) {
            if (x.head) { if (/^[A-Z]\.\s/.test(x.head)) zone = x.head; section = x.head; parent = ''; continue; }
            if (x.no) parent = x.no;
            if (x.unit) out.push(Object.assign({}, x, { key: [zone, section, parent, x.no || '', x.desc, x.unit].join('|') }));
        }
        return out;
    }
    function estimate(res, rates, opts) {
        const pct = k => num(opts[k] || 0, k + ' percentage', 1000) / 100;
        let missing = 0;
        const rows = boqItems(res).map(x => {
            const r = rates[x.key];
            const quantity = x.qty === null || x.qty === undefined ? null : num(x.qty, 'quantity');
            const unitRate = r ? num(r.material || 0, 'material rate') * (1 + num(r.waste || 0, 'waste', 1000) / 100) + num(r.labour || 0, 'labour rate') + num(r.equipment || 0, 'equipment rate') : null;
            if (quantity === null || unitRate === null) missing++;
            return Object.assign({}, x, { quantity, rate: unitRate, amount: quantity === null || unitRate === null ? null : quantity * unitRate, rateDate: r && r.date });
        });
        const direct = rows.reduce((s, x) => s + (x.amount || 0), 0), overhead = direct * pct('overhead'), profit = (direct + overhead) * pct('profit'), tax = (direct + overhead + profit) * pct('tax');
        return { rows, direct, overhead, profit, tax, total: direct + overhead + profit + tax, missing, currency: opts.currency || 'ETB' };
    }
    function reviewEntries(res) {
        const seen = new Set();
        return [].concat((res.rows || []).map((r, i) => ({ type: 'bar', i, row: r, src: (r.src || [])[0], label: r.member + ' · Ø' + r.d, values: [r.d, r.n, r.members, r.len] })),
            (res.conc || []).map((r, i) => ({ type: 'concrete', i, row: r, src: r.src, label: r.name, values: [r.n, r.dims] })),
            (res.boq || []).filter(r => r.manual).map((r,i) => ({ type:'measured',i,row:r,src:r.measurement && r.measurement.src,label:r.desc,values:[r.qty,r.unit,r.measurement] })),
            (res.boq || []).filter(r => r.arch && r.unit).map((r,i) => ({ type:'arch',i,row:r,src:r.src,label:r.desc,values:[r.qty,r.unit] }))).map(e => {
            e.key = hash([e.type, e.label, e.src && [e.src.t, e.src.x, e.src.y, e.src.frame]]);
            e.fingerprint = hash([e.values,res.drawingSignature]);
            e.flags = [];
            if (!e.src) e.flags.push('No drawing source');
            if (e.type === 'bar' && !(e.row.len > 0)) e.flags.push('Missing length');
            if (e.type === 'bar' && (!(e.row.n > 0) || !(e.row.members > 0) || !(e.row.d > 0))) e.flags.push('Missing bar count, member count or diameter');
            if (res.opts && res.opts.units === 'auto') e.flags.push('Label units were inferred automatically; verify units');
            if (res.stale) e.flags.push('Drawing changed since quantities were calculated');
            if (e.type === 'concrete' && (e.row.dims || []).some(v => !(v > 0))) e.flags.push('Missing dimension');
            if ((e.type === 'measured' || e.type === 'arch') && !(e.row.qty > 0)) e.flags.push('Missing measured quantity');
            if (e.type === 'arch') { e.flags = e.flags.filter(x => x !== 'No drawing source'); if (/assumed/i.test(e.row.note || '')) e.flags.push('Height assumed – check the door / window schedule'); }
            if (e.row.note && /assum|estim|unknown|not found|check|VAR/i.test(e.row.note)) e.flags.push(e.row.note);
            if (seen.has(e.key)) e.flags.push('Duplicate source');
            seen.add(e.key);
            const saved = (res.reviews || {})[e.key];
            e.review = saved && saved.fingerprint === e.fingerprint && !res.stale ? saved : { status: 'Needs review', note: saved ? 'Values or drawing changed since last review' : '' };
            return e;
        });
    }
    function setReview(res, entry, status, reviewer, note) {
        if (!['Needs review', 'Checked', 'Approved'].includes(status)) throw new Error('Invalid review status');
        if (res.stale && status !== 'Needs review') throw new Error('Recalculate quantities against the current drawing before checking or approving');
        if (status !== 'Needs review' && !String(reviewer).trim()) throw new Error('Enter the reviewer name');
        if (status === 'Approved' && entry.flags.length && !String(note).trim()) throw new Error('Explain how the flagged assumptions were verified');
        if ((entry.type === 'bar' && (!(entry.row.len > 0) || !(entry.row.n > 0) || !(entry.row.members > 0) || !(entry.row.d > 0))) || (entry.type === 'concrete' && entry.row.dims.some(v => !(v > 0))) || (entry.type === 'measured' && !(entry.row.qty > 0))) {
            if (status !== 'Needs review') throw new Error('Complete missing dimensions before checking or approving');
        }
        res.reviews = res.reviews || {};
        res.reviews[entry.key] = { status, reviewer: String(reviewer).trim(), note, fingerprint: entry.fingerprint, at: new Date().toISOString() };
    }
    function impact(before, after, rates, opts) {
        const a = estimate(before, rates, opts), b = estimate(after, rates, opts);
        const am = new Map(a.rows.map(x => [x.key, x])), bm = new Map(b.rows.map(x => [x.key, x]));
        return { before: a, after: b, delta: b.total - a.total, rows: [...new Set([...am.keys(), ...bm.keys()])].map(k => {
            const x = am.get(k), y = bm.get(k);
            const old = x ? x.quantity : 0, next = y ? y.quantity : 0;
            return { key: k, desc: (y || x).desc, unit: (y || x).unit, before: old, after: next, delta: old === null || next === null ? null : next - old,
                cost: (x && x.amount === null) || (y && y.amount === null) ? null : (y && y.amount || 0) - (x && x.amount || 0), state: !x ? 'Added' : !y ? 'Removed' : 'Changed' };
        }).filter(x => x.before !== x.after || (x.cost !== null && x.cost !== 0) || x.state !== 'Changed') };
    }
    const KNOWN = new Set(['LINE','CIRCLE','ARC','ELLIPSE','LWPOLYLINE','POLYLINE','SPLINE','TEXT','MTEXT','POINT','SOLID','TRACE','3DFACE','HATCH','DIMENSION','LEADER','MLEADER','XLINE','RAY','WIPEOUT','IMAGE','VIEWPORT','INSERT','TABLE','PHOTO']);
    function health(d, target) {
        const out = [], count = {};
        const all = [...(d.entities || []), ...Object.values(d.blocks || {}).flatMap(b => b.entities || [])];
        all.forEach(e => { count[e.type] = (count[e.type] || 0) + 1; });
        if (!(d.header && d.header.insunits)) out.push({ level: 'Review', text: 'Drawing units are unspecified. Confirm units or calibrate before measuring.' });
        Object.keys(count).filter(k => !KNOWN.has(k)).forEach(k => out.push({ level: 'Warning', text: count[k] + ' ' + k + ' objects may not display or export fully.' }));
        const missing = new Set(all.filter(e => e.type === 'INSERT' && !(d.blocks || {})[e.name]).map(e => e.name));
        missing.forEach(n => out.push({ level: 'Warning', text: 'Missing block/reference: ' + n }));
        all.filter(e => e.type === 'IMAGE' && !e.embed).forEach(e => out.push({ level: 'Review', text: 'External image needs an attached file: ' + (e.file || '(unnamed)') }));
        if (all.some(e => e.type === 'PHOTO')) out.push({ level: 'Review', text: 'Photo pins and project issue records require a project backup; use reports to share photos.' });
        if (target === 'R12' && all.some(e => ['HATCH','MTEXT','ELLIPSE','SPLINE'].includes(e.type))) out.push({ level: 'Warning', text: 'R12 approximates or converts hatches, multiline text, ellipses and splines. Prefer DXF 2000.' });
        if (target && all.some(e => e.type === 'IMAGE' && e.embed)) out.push({ level: 'Warning', text: 'Embedded page images are preserved in project backups. CAD export may retain only image frames; export a PDF or project backup to preserve appearance.' });
        if (d.pdf) out.push({ level: 'Review', text: 'PDF import is an interpretation of page graphics. Confirm calibration; fills, clipping and fonts may differ.' });
        return out;
    }
    function backup(p) { return JSON.stringify({ format: 'FastCAD-project', version: 1, exported: new Date().toISOString(), project: copy(p) }); }
    function restore(text) {
        if (text.length > 200 * 1024 * 1024) throw new Error('Backup exceeds 200 MB');
        const b = JSON.parse(text);
        if (b.format !== 'FastCAD-project' || b.version !== 1) throw new Error('Unsupported project backup');
        const p = b.project;
        if (!p || p.schema !== 1 || !/^[\w-]{1,100}$/.test(p.id) || typeof p.name !== 'string' || !Array.isArray(p.drawings) || !Array.isArray(p.issues) || !p.rates || !p.estimate || !p.sync || !Array.isArray(p.audit)) throw new Error('Invalid project backup');
        if (p.drawings.some(d => !d.id || !d.drawing || !Array.isArray(d.drawing.entities) || !d.drawing.layers || !d.drawing.blocks || !Array.isArray(d.revisions))) throw new Error('Invalid drawing in backup');
        if (p.issues.some(i => !i.id || typeof i.title !== 'string' || !Array.isArray(i.comments) || !Array.isArray(i.photos) || i.photos.some(x => typeof x.data !== 'string' || !/^data:image\/(png|jpeg|webp);base64,/.test(x.data)))) throw new Error('Invalid issue or photo in backup');
        if (!/^[A-Z]{3}$/.test(p.estimate.currency)) throw new Error('Invalid currency');
        for (const k of ['overhead','profit','tax']) num(p.estimate[k] || 0,k,1000);
        for (const r of Object.values(p.rates)) for (const k of ['material','labour','equipment','waste']) num(r[k] || 0,k,k === 'waste' ? 1000 : 1e15);
        // Reject prototype-bearing keys before data reaches CAD's object dictionaries.
        if (/"(?:__proto__|constructor|prototype)"\s*:/.test(text)) throw new Error('Unsafe project keys');
        return copy(p);
    }
    const api = { copy, uid, num, hash, create, audit, boqItems, estimate, reviewEntries, setReview, impact, health, backup, restore };
    if (typeof module !== 'undefined') module.exports = api; else g.ProjectCore = api;
})(typeof window === 'undefined' ? globalThis : window);
