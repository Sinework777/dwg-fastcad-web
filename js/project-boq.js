/**
 * Project BOQ – the one-click layer over FullBoq (the combined AR + ST + SN + EL bill):
 *
 *   classify()   what a drawing is (AR / ST / SN / EL) from its titles, layers and labels – not only its file name
 *   assign()     the best drawing for every trade, by really running the take-off on the likely ones
 *   floors()     one list of floors for all trades; says where a trade misses a floor or shows it twice
 *   annotate()   every BOQ line gets a stable key, a confidence (ok / check / low + why) and its evidence
 *   evidence()   the points on the drawing a line was counted / measured from (to light them up)
 *   price()      rates from the rate library (exact or closest item); amounts, section and grand totals
 *   snapshot() / diff()   a saved bill and the change BOQ between two of them (added / removed / changed)
 *   toWorkbook() cover, grand summary, main summary, priced bill, take-off sheets, floors, checks, changes
 */
(function (global) {
    'use strict';
    const req = n => (typeof require !== 'undefined' ? require('./' + n) : null);
    const F = () => global.FullBoq || req('full-boq.js');
    const M = () => global.MepTakeoff || req('mep-takeoff.js');
    const RL = () => global.RateLib || req('rate-lib.js');
    const round2 = v => Math.round((+v || 0) * 100) / 100;
    const TR = ['st', 'ar', 'sn', 'el'];

    // ── 1. what is this drawing? ───────────────────────────────────────────
    const TXT = {
        el: [/ELECTRIC|LIGHTING|SOCKET|POWER\s+(LAYOUT|PLAN|INST)|\b[SM]\.?D\.?B\b|DISTRIBUTION\s+BOARD|SINGLE\s+LINE|EARTHING|LIGHT\s+POINT/i, /\bSWITCH|\bLAMP\b|\bMCB\b|CONDUIT|FLUORESCENT|\bTV\b|TELEPHONE/i],
        sn: [/SANITARY|WATER\s+SUPP|WASTE\s*WATER|DRAINAGE|SEWER|PLUMBING|SEPTIC|RISER\s+DIAGRAM|SOIL\s+PIPE/i, /MANHOLE|FLOOR\s+DRAIN|\bPPR\b|\bPVC\b|\bVENT\b|GATE\s+VALVE|WATER\s+HEATER|\b(WC|HB|FD)\b/i],
        st: [/FOUNDATION|FOOTING|REINFORCEMENT|\bBEAM\b.*(DETAIL|SECTION|LAYOUT)|COLUMN\s+(DETAIL|LAYOUT|SCHEDULE)|SLAB\s+(REINF|DETAIL|LAYOUT)|BAR\s+(BENDING|SCHEDULE)|STRUCTURAL/i, /\d\s*[Øø]\s*\d{1,2}\b|[Øø]\s*\d{1,2}\s*(c\/c|@)|STIRRUP|\bC-?25\b|GRADE\s+BEAM|TIE\s+BEAM|LAP\s+LENGTH/i],
        ar: [/FLOOR\s+PLAN|ELEVATION|\bSECTION\s+[A-Z0-9]-?[A-Z0-9]?\b|FURNITURE|ROOF\s+PLAN|SITE\s+PLAN|DOOR\s+(AND|&)\s+WINDOW/i, /BED\s*ROOM|KITCHEN|LIVING|DINING|TOILET|BATH|CORRIDOR|LOBBY|OFFICE|SHOP|STORE|BALCONY|TERRACE/i]
    };
    const LAY = {
        el: /^e[-_ ]|^el[-_ ]|elec|light|lumin|socket|switch|wiring|cable|conduit/i,
        sn: /^sn[-_ ]?|sanit|plumb|water|sewer|drain|pipe|fixture|manhol/i,
        st: /rebar|reinf|stirr|^bar|[-_ ]bar|footing|found|beam|column|^st[-_ ]|struct|conc/i,
        ar: /wall|door|window|furn|stair|hatch|room|partition/i
    };
    /** { scores: {st,ar,sn,el}, best, sure (0–1), why } */
    function classify(d, name) {
        const S = global.DrawingStd || null;
        const sc = { st: 0, ar: 0, sn: 0, el: 0 }, why = { st: [], ar: [], sn: [], el: [] };
        const H = F().NAME_HINT;
        for (const tr of TR) if (H[tr].test(String(name || '').replace(/\.(dwg|dxf)$/i, ''))) { sc[tr] += 40; why[tr].push('file name'); }
        const seen = new Set(); let nT = 0;
        const hit = { st: [0, 0], ar: [0, 0], sn: [0, 0], el: [0, 0] };
        const scan = e => {
            if (e.type !== 'TEXT' && e.type !== 'MTEXT' && e.type !== 'ATTRIB' && e.type !== 'DIMENSION') return;
            let t = String(e.text || '').replace(/%%c/gi, 'Ø'); if (t.length < 2 || t.length > 200) return;
            if (S) t = S.words(S.bar(t));        // other languages and bar notations
            if (seen.has(t)) return; seen.add(t); nT++;
            for (const tr of TR) { if (TXT[tr][0].test(t)) hit[tr][0]++; else if (TXT[tr][1].test(t)) hit[tr][1]++; }
        };
        for (const e of d.entities || []) scan(e);
        for (const b of Object.values(d.blocks || {})) for (const e of b.entities || []) scan(e);
        for (const tr of TR) {
            const s = Math.min(30, hit[tr][0] * 5) + Math.min(20, hit[tr][1] * (tr === 'ar' ? 0.5 : 1.5));
            if (s) { sc[tr] += s; why[tr].push(hit[tr][0] + ' title(s), ' + hit[tr][1] + ' label(s)'); }
        }
        const layers = Object.keys(d.layers || {});
        for (const tr of TR) { const n = layers.filter(l => LAY[tr].test(l)).length; if (n) { sc[tr] += Math.min(tr === 'ar' ? 6 : 15, n * (tr === 'ar' ? 1 : 3)); why[tr].push(n + ' layer(s)'); } }
        // international conventions: sheet number (A-101, S-201 …), standard layer prefixes, and the disciplines
        // this app has no take-off for (mechanical, fire protection, civil)
        let oth = null, dz = null;
        if (S) {
            dz = S.discipline(d, name);
            for (const tr of TR) if (dz.scores[tr]) { sc[tr] += dz.scores[tr]; for (const w of dz.why[tr]) if (!why[tr].includes(w)) why[tr].push(w); }
            const top = Math.max(sc.st, sc.ar, sc.sn, sc.el);
            for (const k of ['me', 'fp', 'cv']) if (dz.scores[k] >= 30 && dz.scores[k] > 1.3 * top && (!oth || dz.scores[k] > dz.scores[oth])) oth = k;
        }
        if (oth) return { scores: sc, raw: Object.assign({}, sc), best: null, sure: 0, why: dz.why[oth].join(', '), texts: nT, other: oth, otherName: S.DNAME[oth] };
        const raw = Object.assign({}, sc);
        // every drawing carries the architectural background: AR only wins when no service / structure shows
        const other = Math.max(sc.st, sc.sn, sc.el);
        if (other >= 25 && !why.ar.includes('file name')) sc.ar = Math.min(sc.ar, other * 0.6);
        let best = null; for (const tr of TR) if (!best || sc[tr] > sc[best]) best = tr;
        const tot = TR.reduce((s, tr) => s + sc[tr], 0);
        if (!tot) return { scores: sc, raw, best: null, sure: 0, why: 'nothing recognisable (' + nT + ' texts)', texts: nT };
        return { scores: sc, raw, best, sure: sc[best] / tot, why: why[best].join(', '), texts: nT };
    }

    // ── 2. the drawing for every trade ─────────────────────────────────────
    function score(tr, r) {
        if (!r) return 0;
        if (tr === 'ar') return r.plans.reduce((s, p) => s + p.rooms.length, 0);
        if (tr === 'st') return (r.rows || []).length + (r.conc || []).length;
        return Object.values(r.tot || {}).reduce((s, v) => s + v, 0);
    }
    /** Likely drawings for one trade, best first. */
    function candidates(tr, drawings, choice) {
        const want = choice && choice[tr];
        if (want === 'none') return [];
        if (want && want !== 'auto') return drawings.filter(x => x.id === want);
        for (const x of drawings) if (!x.cls) x.cls = classify(x.drawing, x.name);
        let list = drawings.filter(x => x.cls.scores[tr] > 0 && (x.cls.best === tr || x.cls.scores[tr] >= 0.5 * x.cls.scores[x.cls.best]));
        list.sort((a, b) => (b.cls.best === tr) - (a.cls.best === tr) || b.cls.scores[tr] - a.cls.scores[tr]);
        if (!list.length && drawings.length === 1) list = drawings.slice();
        return list.slice(0, 3);
    }
    function assignOne(tr, drawings, choice, ctx) {
        let best = null; const list = candidates(tr, drawings, choice), chosen = choice && choice[tr] && choice[tr] !== 'auto';
        for (const x of list) {
            const r = F().runTrade(tr, x.drawing, ctx);
            // a drawing of another trade also carries walls and room names: weigh the result by how much the drawing is of this trade
            const top = x.cls ? Math.max(1, ...TR.map(t => x.cls.raw[t])) : 1, w = chosen || !x.cls ? 1 : 0.4 + 0.6 * x.cls.raw[tr] / top;
            const s = score(tr, r) * w;
            if (r && (!best || s > best.s)) best = { id: x.id, name: x.name, res: r, s, drawing: x.drawing, how: chosen ? 'chosen by you' : (x.cls && x.cls.best === tr ? 'recognised from ' + x.cls.why : 'gave the best result') };
            if (best && best.s > 20 && x.cls && x.cls.best === tr) break;   // a clear match – no need to try the rest
        }
        if (!best && list.length && ctx && ctx.errors && (chosen || (list[0].cls && list[0].cls.best === tr))) ctx.errors.push(F().TRADES[tr] + ': “' + list[0].name + '” looks like the ' + F().TRADES[tr].toLowerCase() + ' drawing, but no plans or quantities could be read from it – open it and run its own take-off to see why');
        return best;
    }
    function assign(drawings, choice, ctx) { const out = {}; for (const tr of TR) out[tr] = assignOne(tr, drawings, choice, ctx || {}); return out; }

    // ── 3. one list of floors ──────────────────────────────────────────────
    const FLOOR_NAME = v => v === -1 ? 'Basement' : v === 0 ? 'Ground floor' : v === 0.5 ? 'Mezzanine' : v === 99 ? 'Terrace / roof' : v + (v === 1 ? 'st' : v === 2 ? 'nd' : v === 3 ? 'rd' : 'th') + ' floor';
    /**
     * Floors named in the plan titles of every trade, as one register:
     * { rows: [{ ord, name, ar: [titles], sn: [...], el: [...] }], loose: [{tr, title, floors}], total: {ar, sn, el}, issues: [] }
     */
    function floors(src) {
        const reg = new Map(), loose = [], issues = [], total = {}, MS = M().floorSet;
        const TN = F().TRADES;
        for (const tr of ['ar', 'sn', 'el']) {
            const s = src[tr]; if (!s || !s.res) continue;
            const seen = new Map(); let n = 0;
            for (const p of s.res.plans || []) {
                if (p.on === false || p.kind === 'site' || p.kind === 'other') continue;
                const set = tr === 'ar' ? MS(p.title).set : (p.floorSet && p.floorSet.length === p.floors ? p.floorSet : null);
                if (!set || !set.length) { loose.push({ tr, title: p.title, floors: p.floors || 1 }); if (tr === 'ar') n += p.floors || 1; continue; }
                for (const f of set) {
                    if (!reg.has(f)) reg.set(f, { ord: f, name: FLOOR_NAME(f), ar: [], sn: [], el: [] });
                    reg.get(f)[tr].push(p.title);
                    const kk = (p.block || '') + '#' + f;
                    if (tr === 'ar') { if (seen.has(kk) && !/FURNITURE|CEILING|ROOF/i.test(p.title + seen.get(kk))) issues.push({ lv: 'check', t: FLOOR_NAME(f) + ' is shown on two architectural plans (“' + seen.get(kk) + '” and “' + p.title + '”) – if both are the same floor, leave one out in the Architectural take-off so its areas are not counted twice' }); seen.set(kk, p.title); }
                }
                if (tr === 'ar') n += p.floors || set.length;
            }
            total[tr] = tr === 'ar' ? n : (s.res.floors || []).reduce((a, f) => a + f.n, 0);
        }
        const rows = [...reg.values()].sort((a, b) => a.ord - b.ord);
        // a floor one trade shows and another does not
        for (const tr of ['sn', 'el']) {
            if (!src[tr] || !src[tr].res || !src.ar || !src.ar.res) continue;
            const mine = rows.filter(r => r[tr].length).length; if (!mine) continue;   // titles of this trade carry no floor names
            for (const r of rows) if (r.ar.length && !r[tr].length && r.ord !== 99 && !loose.some(l => l.tr === tr)) issues.push({ lv: 'check', t: r.name + ': on the architectural plans but no ' + TN[tr].toLowerCase() + ' plan names it – its ' + TN[tr].toLowerCase() + ' quantities may be missing' });
        }
        if (total.ar) for (const tr of ['sn', 'el']) if (total[tr] && Math.abs(total[tr] - total.ar) >= 1) issues.push({ lv: 'check', t: TN[tr] + ' plans cover ' + total[tr] + ' floor(s), the architectural plans ' + total.ar + ' – check the typical-floor counts' });
        return { rows, loose, total, issues };
    }

    // ── 4. keys, confidence and evidence ───────────────────────────────────
    const WEAK = /^shape|^layer |^on layer|large mark|fixture-sized|same shape/i;
    /** Description used for rates and keys: sub-items a) b) c) carry the lead text of their parent item. */
    function rateDesc(boq) {
        let lead = '';
        for (const r of boq) {
            if (r.head) { lead = ''; continue; }
            if (r.sub) continue;
            const d = String(r.desc || '');
            const m = /^(.*?):\s*a\)\s/.exec(d);
            if (r.no) lead = m ? m[1] : (/:\s*$/.test(d) && !r.unit ? d.replace(/:\s*$/, '') : '');
            r.rdesc = !r.no && lead && /^[a-z]\)\s/i.test(d) ? lead + ': ' + d : d;
        }
    }
    function confidence(full, r) {
        if (r.userQty) return { lv: 'ok', why: 'quantity entered by you' };
        if (r.qty === null || r.qty === undefined) return { lv: 'low', why: r.note || 'not measured on the drawings – enter the quantity' };
        let note = r.note || '';
        if (r.from === 'st' && /^enter (ground floor|slab) area/i.test(note)) note = 'area taken from the architectural plans';
        if ((r.from === 'el' || r.from === 'sn') && r.cats && full.src[r.from] && full.src[r.from].res) {
            const res = full.src[r.from].res; let tot = 0, weak = 0; const hows = new Set();
            for (const sy of res.symbols || []) {
                const c = M().catOf(res, sy); if (!r.cats.includes(c) || !sy.n) continue;
                const how = (res.userMap && res.userMap[sy.key]) ? 'your choice' : sy.how;
                tot += sy.n; if (WEAK.test(how)) weak += sy.n; hows.add(how.replace(/[:“].*$/, '').trim());
            }
            if (!tot) return r.qty > 0 ? { lv: 'check', why: note || 'worked out from other items, not counted as symbols' } : { lv: 'check', why: 'none found on the drawing' };
            if (weak / tot > 0.5) return { lv: 'low', why: 'symbols recognised by shape / layer only – confirm what they are' };
            if (weak) return { lv: 'check', why: 'some symbols recognised by shape / layer only' };
            return { lv: 'ok', why: 'counted symbols (' + [...hows].slice(0, 2).join(', ') + ')' };
        }
        if (/assum|not drawn|not found|enter|check|about |rough|unknown|required|estimat/i.test(note)) return { lv: 'check', why: note };
        if (r.from === 'site' || r.from === 'mech' || r.from === 'roof') return { lv: 'check', why: note || 'worked out from the plans – check' };
        if (r.qty === 0) return { lv: 'check', why: 'nothing measured for this item' };
        return { lv: 'ok', why: note || 'measured on the drawing' };
    }
    /** Adds key, rdesc, conf to every measured line. Keys stay the same when the bill is built again. */
    function annotate(full) {
        rateDesc(full.boq);
        const used = new Map();
        for (const r of full.boq) {
            if (r.head || r.sub || !r.unit) continue;
            let k = (r.code || '') + '|' + RL().keyOf(r.rdesc, r.unit);
            const n = (used.get(k) || 0) + 1; used.set(k, n); if (n > 1) k += '#' + n;
            r.key = k; r.conf = confidence(full, r);
        }
        return full;
    }

    const ST_KIND = [[/footing pads?|isolated footings|lean concrete.*footing/i, 'footing'], [/foundation columns?/i, 'foundation column'], [/grade beams?/i, 'grade beam'], [/elevation columns?/i, 'column'], [/beams?\b/i, 'beam']];
    /** Where a line comes from: { tr, id, name, frame, pts: [{x,y}], box, label, how } or null. */
    function evidence(full, r) {
        const tr = r.from, s = full.src[tr];
        if (!s || !s.res) return null;
        const res = s.res, base = { tr, id: s.id, name: s.name, frame: 'model', pts: [], box: null, label: (r.no ? r.no + ' ' : '') + String(r.desc).slice(0, 40) };
        const boxOf = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y); } return { minX: x0, minY: y0, maxX: x1, maxY: y1 }; };
        const k = (res.units && res.units.k) || 0.01;
        if (tr === 'el' || tr === 'sn') {
            if (r.cats) for (const sy of res.symbols || []) { if (!r.cats.includes(M().catOf(res, sy))) continue; for (const i of sy.inst) if (i.plan && i.plan.on && !i.legendInst) base.pts.push({ x: i.x, y: i.y, plan: i.plan.title }); }
            if (!base.pts.length && r.cats) for (const p of res.plans) if (p.on) for (const t of p.tags || []) if (r.cats.includes(t.cat)) base.pts.push({ x: t.x, y: t.y, plan: p.title });
            if (base.pts.length) {
                // show the plan with most of them
                const by = {}; for (const p of base.pts) (by[p.plan] = by[p.plan] || []).push(p);
                const top = Object.values(by).sort((a, b) => b.length - a.length)[0];
                const b = boxOf(top), pad = 3 / k; base.box = { minX: b.minX - pad, minY: b.minY - pad, maxX: b.maxX + pad, maxY: b.maxY + pad };
                base.how = base.pts.length + ' symbol(s) on ' + Object.keys(by).length + ' plan(s)';
                return base;
            }
            const p = (res.plans || []).find(x => x.on && (!/pipe/i.test(r.desc) || x.pipes)) || null;
            if (p && p.box) { base.box = p.box; base.how = 'measured on “' + p.title + '”' + (res.plans.filter(x => x.on).length > 1 ? ' and the other plans' : ''); return base; }
            return null;
        }
        if (tr === 'ar') {
            if (r.src && isFinite(r.src.x)) { const rr = 4 / k; base.pts.push({ x: r.src.x, y: r.src.y }); base.frame = r.src.frame || 'model'; base.box = { minX: r.src.x - rr, minY: r.src.y - rr * 0.7, maxX: r.src.x + rr, maxY: r.src.y + rr * 0.7 }; base.how = 'first of the counted / measured places'; return base; }
            const p = (res.plans || []).find(x => x.on !== false && x.box);
            if (p) { base.box = p.box; base.how = 'measured over all the floor plans – this is “' + p.title + '”'; return base; }
            return null;
        }
        if (tr === 'st') {
            let srcs = [];
            const md = /Ø\s*(\d+)\s*mm deformed/i.exec(r.desc);
            if (md) { const zone = (r.code || '')[0] === 'A' ? 'sub' : 'super'; srcs = (res.rows || []).filter(x => x.d === +md[1] && x.zone === zone).map(x => (x.src || [])[0]).filter(Boolean); }
            else { const kd = ST_KIND.find(([rx]) => rx.test(r.desc)); if (kd) srcs = (res.conc || []).filter(c => c.kind === kd[1]).map(c => c.src).filter(Boolean); }
            srcs = srcs.filter(x => x && isFinite(x.x));
            if (!srcs.length) return null;
            const frame = srcs[0].frame || 'model', same = srcs.filter(x => (x.frame || 'model') === frame);
            base.frame = frame; base.pts = same.map(x => ({ x: x.x, y: x.y }));
            const h = Math.max(srcs[0].h || 2.5, 1) * 25, b = boxOf(base.pts.slice(0, 1));
            base.box = { minX: b.minX - h, minY: b.minY - h * 0.6, maxX: b.maxX + h, maxY: b.maxY + h * 0.6 };
            base.how = srcs.length + ' label(s) read' + (same.length < srcs.length ? ', ' + same.length + ' on this sheet' : '');
            return base;
        }
        return null;
    }

    /** Unknown service symbols still on the plans (to teach once). */
    function unknownSymbols(full) {
        const out = [];
        for (const tr of ['sn', 'el']) {
            const s = full.src[tr]; if (!s || !s.res) continue;
            for (const sy of s.res.symbols || []) {
                if (M().catOf(s.res, sy) !== 'UNK') continue;
                const inst = sy.inst.filter(i => i.plan && i.plan.on && !i.legendInst); if (!inst.length) continue;
                out.push({ tr, key: sy.key, sig: sy.sig, layer: sy.layer, n: inst.length, at: { x: inst[0].x, y: inst[0].y }, pts: inst.map(i => ({ x: i.x, y: i.y })), id: s.id });
            }
        }
        return out.sort((a, b) => b.n - a.n);
    }

    // ── 5. user state, rates and totals ────────────────────────────────────
    /** state: { over: {key: qty}, checked: {key: true}, rates: {key: rate} } – re-applied after every build. */
    function applyState(full, state) {
        state = state || {};
        for (const r of full.boq) {
            if (!r.key) continue;
            if (r.calc === undefined) r.calc = r.qty;
            const o = (state.over || {})[r.key];
            if (o !== undefined && o !== null && isFinite(o)) { r.qty = round2(o); r.userQty = true; } else { r.qty = r.calc; delete r.userQty; }
            r.checked = !!(state.checked || {})[r.key];
            r.conf = confidence(full, r);
        }
        return full;
    }
    function price(full, state) {
        const lib = RL(), own = (state && state.rates) || {};
        let priced = 0, n = 0, direct = 0, similar = 0;
        const sec = {};
        for (const r of full.boq) {
            if (!r.key) continue;
            n++;
            if (own[r.key] !== undefined && own[r.key] !== null) { r.rate = +own[r.key]; r.rateHow = 'this project'; r.rateFrom = ''; }
            else { const f = lib.find(r.rdesc, r.unit); if (f) { r.rate = f.rate; r.rateHow = f.how; r.rateFrom = f.how === 'similar' ? f.from : ''; if (f.how === 'similar') similar++; } else { r.rate = null; r.rateHow = ''; r.rateFrom = ''; } }
            r.amount = r.rate !== null && r.qty !== null && r.qty !== undefined ? round2(r.qty * r.rate) : null;
            if (r.rate !== null) priced++;
            if (r.amount) { direct += r.amount; sec[r.code] = (sec[r.code] || 0) + r.amount; }
        }
        const vatPct = state && state.vat !== undefined ? +state.vat : 15, contPct = state && state.cont ? +state.cont : 0;
        const cont = direct * contPct / 100, vat = (direct + cont) * vatPct / 100;
        full.totals = { n, priced, similar, direct: round2(direct), contPct, cont: round2(cont), vatPct, vat: round2(vat), total: round2(direct + cont + vat), sec };
        return full.totals;
    }
    function reviewList(full) {
        const rank = { low: 0, check: 1, ok: 2 };
        return full.boq.filter(r => r.key && r.conf.lv !== 'ok').sort((a, b) => (a.checked - b.checked) || rank[a.conf.lv] - rank[b.conf.lv]);
    }

    // ── 6. snapshots and the change BOQ ────────────────────────────────────
    function snapshot(full, name) {
        return {
            id: Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name: name || 'Build', at: new Date().toISOString(),
            drawings: TR.map(tr => full.src[tr] ? F().TRADES[tr] + ': ' + full.src[tr].name : null).filter(Boolean),
            rows: full.boq.filter(r => r.key).map(r => ({ key: r.key, code: r.code, no: r.no, desc: r.rdesc || r.desc, unit: r.unit, qty: r.qty === undefined ? null : r.qty, rate: r.rate === undefined ? null : r.rate }))
        };
    }
    const sameSnap = (a, b) => a && b && a.rows.length === b.rows.length && a.rows.every((r, i) => r.key === b.rows[i].key && r.qty === b.rows[i].qty);
    /** before / after: snapshots. Rates of `after` (else `before`) value the change. */
    function diff(before, after) {
        const A = new Map(before.rows.map(r => [r.key, r])), B = new Map(after.rows.map(r => [r.key, r]));
        const rows = [];
        for (const r of after.rows) {
            const o = A.get(r.key), rate = r.rate !== null ? r.rate : (o ? o.rate : null);
            if (!o) { rows.push({ state: 'Added', code: r.code, no: r.no, desc: r.desc, unit: r.unit, before: null, after: r.qty, dq: r.qty, rate, cost: rate !== null && r.qty !== null ? round2(r.qty * rate) : null }); continue; }
            if ((o.qty === null) !== (r.qty === null) || Math.abs((o.qty || 0) - (r.qty || 0)) > 0.005) { const dq = round2((r.qty || 0) - (o.qty || 0)); rows.push({ state: 'Changed', code: r.code, no: r.no, desc: r.desc, unit: r.unit, before: o.qty, after: r.qty, dq, rate, cost: rate !== null ? round2(dq * rate) : null }); }
        }
        for (const o of before.rows) if (!B.has(o.key)) rows.push({ state: 'Removed', code: o.code, no: o.no, desc: o.desc, unit: o.unit, before: o.qty, after: null, dq: o.qty === null ? null : -o.qty, rate: o.rate, cost: o.rate !== null && o.qty !== null ? round2(-o.qty * o.rate) : null });
        const order = F().SECTIONS.flatMap(z => z[2].map(s => s[0]));
        rows.sort((a, b) => order.indexOf(a.code) - order.indexOf(b.code));
        const cost = rows.reduce((s, r) => s + (r.cost || 0), 0);
        return { before: before.name, after: after.name, rows, cost: round2(cost), unpriced: rows.filter(r => r.cost === null).length, counts: { Added: rows.filter(r => r.state === 'Added').length, Removed: rows.filter(r => r.state === 'Removed').length, Changed: rows.filter(r => r.state === 'Changed').length } };
    }
    const secName = code => { for (const z of F().SECTIONS) for (const s of z[2]) if (s[0] === code) return z[0] + '.' + code.slice(1) + ' ' + s[1]; return code || ''; };

    // ── 7. Excel ───────────────────────────────────────────────────────────
    function toWorkbook(full, info, extra) {
        const XW = global.XlsxWriter || req('xlsx-writer.js');
        const wb = new XW(), FB = F(), TN = FB.TRADES;
        info = info || {}; extra = extra || {};
        const title = info.project || 'Building', T = full.totals || { vatPct: 15, contPct: 0 };
        // cover
        const cv = wb.sheet('COVER', [26, 70]);
        cv.row([]); cv.row([info.company || ''], 'title'); cv.row([]);
        cv.row(['BILL OF QUANTITIES'], 'title'); cv.row([title], 'title'); cv.row([]);
        cv.row(['Client / owner', info.client || '']); cv.row(['Location', info.location || '']); cv.row(['Prepared by', info.company || '']);
        cv.row(['Date', new Date().toISOString().slice(0, 10)]); cv.row(['Building', (full.areas.floors || '?') + ' floor(s), ground floor ' + (full.areas.groundArea ? full.areas.groundArea + ' m²' : 'area not read')]);
        cv.row([]); cv.row(['Drawings measured'], 'head');
        for (const tr of TR) cv.row([TN[tr], full.src[tr] ? full.src[tr].name : '— not available —']);
        cv.row([]); cv.row(['Contents'], 'head');
        for (const l of ['GRAND SUM – grand summary with VAT', 'SUM MAIN – amount of every section', 'BILL OF QUANTITY – items, quantities, rates and amounts', 'TAKE-OFF sheets – where the quantities come from', 'FLOORS – floors found on the plans of every trade', 'CHECKS – assumptions and items to confirm before use']) cv.row(['', l]);
        cv.row([]); cv.row(['Quantities are measured from the drawings by DWG FastCAD. Lines marked “check” or “low” on the CHECKS sheet rest on an assumption or an unconfirmed symbol and must be confirmed before the bill is used for a contract.'], 'note');

        const gs = wb.sheet('GRAND SUM', [8, 60, 22]);
        const sm = wb.sheet('SUM MAIN', [10, 50, 22]);
        const sh = wb.sheet('BILL OF QUANTITY', [10, 80, 8, 12, 12, 16]);
        sh.row(['BILL OF QUANTITIES – ' + title], 'title'); sh.row([]);
        sh.row(['Item no', 'Description of Work', 'Unit', 'Qty', 'Rate', 'Amount'], 'head');
        const secTotal = {}; let first = null, code = null;
        const close = () => { if (code && first !== null) { const last = sh.rows.length; secTotal[code] = sh.row(['', 'Total Carried to Summary', '', '', '', { f: 'SUM(F' + first + ':F' + last + ')' }], 'total'); } first = null; };
        for (const r of full.boq) {
            if (r.head) { close(); code = r.zone ? null : r.code; sh.row(['', r.head], 'total'); if (!r.zone) first = sh.rows.length + 1; continue; }
            if (r.sub) { sh.row(['', r.desc]); continue; }
            const n = sh.rows.length + 1;
            sh.row([r.no, r.desc, r.unit, r.qty === null || r.qty === undefined ? '' : r.qty, r.rate === null || r.rate === undefined ? '' : r.rate, r.unit ? { f: 'IF(OR(D' + n + '="",E' + n + '=""),"",D' + n + '*E' + n + ')' } : '']);
        }
        close();
        sm.row(['Item No.', 'Description', 'Amount (Birr)'], 'head');
        const zoneRows = {};
        for (const [zone, zname] of FB.SECTIONS) {
            const secs = full.sections.filter(s => s.zone === zone); if (!secs.length) continue;
            sm.row([]); sm.row(['', zname], 'total');
            const f0 = sm.rows.length + 1;
            for (const s of secs) sm.row([s.code.slice(1), s.name, secTotal[s.code] ? { f: "'BILL OF QUANTITY'!F" + secTotal[s.code] } : 0]);
            zoneRows[zone] = sm.row(['', 'Sub total (' + zone + ')', { f: 'SUM(C' + f0 + ':C' + sm.rows.length + ')' }], 'total');
        }
        const zs = Object.keys(zoneRows);
        sm.row([]);
        const tot = sm.row(['', 'Total (' + zs.join('+') + ')', { f: zs.map(z => 'C' + zoneRows[z]).join('+') || '0' }], 'total');
        gs.row(['GRAND SUMMARY'], 'title'); gs.row([]);
        gs.row(['No', 'DESCRIPTION', 'AMOUNT (ETB)'], 'head');
        gs.row(['A.', title, { f: "'SUM MAIN'!C" + tot }]);
        let base = 'C4';
        if (T.contPct) { const c = gs.row(['', 'Contingency ' + T.contPct + ' %', { f: 'C4*' + T.contPct / 100 }]); const s2 = gs.row(['', 'Sub total', { f: 'C4+C' + c }], 'total'); base = 'C' + s2; }
        gs.row([]);
        const g1 = gs.row(['', 'Total before VAT', { f: base }], 'total');
        gs.row(['', 'VAT ' + T.vatPct + ' %', { f: 'C' + g1 + '*' + T.vatPct / 100 }]);
        gs.row(['', 'GRAND TOTAL', { f: 'C' + g1 + '*' + (1 + T.vatPct / 100) }], 'total');

        // take-off sheets (measurement notes)
        const ar = full.src.ar && full.src.ar.res;
        if (ar) {
            const rs = wb.sheet('TAKE-OFF AR', [28, 30, 8, 10, 10, 26, 34]);
            rs.row(['Architectural take-off – rooms measured on the plans (' + full.src.ar.name + ')'], 'title');
            rs.row(['Floor plan', 'Room', '× floors', 'Area m²', 'Perim. m', 'Floor finish', 'Note'], 'head');
            for (const p of ar.plans) if (p.on !== false) for (const r of p.rooms) rs.row([p.title, r.name, p.floors, round2(r.area), round2(r.per), r.material || '', r.flag || r.how || '']);
            if ((ar.types || []).length) { rs.row([]); rs.row(['Type', 'Door / window', 'Width mm', 'Height mm', 'No'], 'head'); for (const g of ar.types) rs.row([g.code, g.cat, Math.round(g.w * 1000), Math.round(g.h * 1000), g.count]); }
        }
        for (const tr of ['sn', 'el']) {
            const res = full.src[tr] && full.src[tr].res; if (!res) continue;
            const cats = tr === 'el' ? M().EL_CATS : M().SN_CATS, fl = res.floors || [];
            const used = Object.keys(res.tot || {});
            const ts = wb.sheet('TAKE-OFF ' + tr.toUpperCase(), [36].concat(fl.map(() => 12)).concat([10]));
            ts.row([TN[tr] + ' take-off – symbols counted per floor (' + full.src[tr].name + ')'], 'title');
            ts.row(['Item'].concat(fl.map(f => f.label + (f.n > 1 ? ' ×' + f.n : ''))).concat(['Total']), 'head');
            for (const c of used) ts.row([cats[c] || c].concat(fl.map(f => f.counts[c] || 0)).concat([res.tot[c]]));
            ts.row([]); ts.row(['Symbol (block)', 'Taken as', 'No', 'Identified by'], 'head');
            for (const sy of res.symbols || []) { const c = M().catOf(res, sy); if (!sy.n || c === 'IGNORE' || c === 'CIRC') continue; ts.row([sy.key, cats[c] || c, sy.n, (res.userMap && res.userMap[sy.key]) ? 'your choice' : sy.how]); }
            if (tr === 'sn' && res.q && res.q.pipes) { ts.row([]); ts.row(['Pipe system', 'Ø mm', 'Length m (incl. drops, risers, waste)'], 'head'); for (const [kk, L] of Object.entries(res.q.pipes)) { const [sys, d] = kk.split('|'); ts.row([M().SYS_NAME[sys] || sys, d === '?' ? 'not sized' : +d, round2(L)]); } }
        }
        const st = full.src.st && full.src.st.res;
        if (st) {
            const ss = wb.sheet('TAKE-OFF ST', [34, 8, 8, 10, 10, 12, 40]);
            ss.row(['Structural take-off – bars and concrete read from the labels (' + full.src.st.name + ')'], 'title');
            ss.row(['Member', 'Ø mm', 'No', '× members', 'Length m', 'Total m', 'Note'], 'head');
            for (const r of st.rows || []) ss.row([r.member + (r.mark ? ' · ' + r.mark : ''), r.d, r.n, r.members, round2(r.len), round2((r.n || 0) * (r.members || 0) * (r.len || 0)), r.note || '']);
            ss.row([]); ss.row(['Concrete member', 'Kind', 'No', 'Size m', 'Volume m³'], 'head');
            for (const c of st.conc || []) ss.row([c.name, c.kind, c.n, (c.dims || []).map(v => round2(v)).join(' × '), round2(c.vol)]);
        }
        // floors
        const fr = full.floorReg;
        if (fr) {
            const fs = wb.sheet('FLOORS', [18, 44, 44, 44]);
            fs.row(['Floor', 'Architectural plans', 'Sanitary plans', 'Electrical plans'], 'head');
            for (const r of fr.rows) fs.row([r.name, r.ar.join('; '), r.sn.join('; '), r.el.join('; ')]);
            for (const l of fr.loose) fs.row(['(no floor in title)', l.tr === 'ar' ? l.title + ' ×' + l.floors : '', l.tr === 'sn' ? l.title + ' ×' + l.floors : '', l.tr === 'el' ? l.title + ' ×' + l.floors : '']);
            fs.row([]); for (const i of fr.issues) fs.row(['Check', i.t]);
        }
        // checks
        const ck = wb.sheet('CHECKS', [10, 10, 70, 60]);
        ck.row(['Item', 'Level', 'Description', 'Why'], 'head');
        for (const r of reviewList(full)) ck.row([r.no || '', r.checked ? 'checked' : r.conf.lv, r.desc, r.conf.why]);
        ck.row([]); ck.row(['', '', 'General'], 'head');
        for (const i of full.issues) ck.row(['', '', i]);
        for (const tr of TR) { const s = full.src[tr]; if (s && s.res && s.res.issues) for (const i of s.res.issues.slice(0, 15)) ck.row(['', TN[tr], typeof i === 'string' ? i : (i.t || i.text || '')]); }
        if (T.similar) ck.row(['', '', T.similar + ' rate(s) were taken from a similar library item – confirm them on the BILL sheet']);
        // changes
        if (extra.diff) changeSheet(wb, extra.diff);
        return wb.build();
    }
    function changeSheet(wb, d) {
        const cs = wb.sheet('CHANGES', [10, 28, 70, 8, 12, 12, 12, 12, 16]);
        cs.row(['CHANGE BOQ – ' + d.before + '  →  ' + d.after], 'title'); cs.row([]);
        cs.row(['Change', 'Section', 'Description', 'Unit', 'Before', 'After', 'Difference', 'Rate', 'Amount'], 'head');
        const f0 = cs.rows.length + 1;
        for (const r of d.rows) { const n = cs.rows.length + 1; cs.row([r.state, secName(r.code), r.desc, r.unit, r.before === null ? '' : r.before, r.after === null ? '' : r.after, r.dq === null ? '' : r.dq, r.rate === null ? '' : r.rate, { f: 'IF(OR(G' + n + '="",H' + n + '=""),"",G' + n + '*H' + n + ')' }]); }
        cs.row(['', '', 'Net change (additions less omissions)', '', '', '', '', '', d.rows.length ? { f: 'SUM(I' + f0 + ':I' + cs.rows.length + ')' } : 0], 'total');
    }
    function diffWorkbook(d) { const XW = global.XlsxWriter || req('xlsx-writer.js'); const wb = new XW(); changeSheet(wb, d); return wb.build(); }

    const ProjectBoq = { TR, classify, candidates, assign, assignOne, floors, FLOOR_NAME, annotate, confidence, evidence, unknownSymbols, applyState, price, reviewList, snapshot, sameSnap, diff, secName, toWorkbook, diffWorkbook };
    global.ProjectBoq = ProjectBoq;
    if (typeof module !== 'undefined' && module.exports) module.exports = ProjectBoq;
})(typeof window !== 'undefined' ? window : globalThis);
