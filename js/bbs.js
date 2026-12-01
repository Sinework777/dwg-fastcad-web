/**
 * Bbs – bar bending schedule from the take-off rows (BS 8666 style, Ethiopian site practice).
 *
 *  • one bar mark per bar type: shape code, legs A, B, C… (outside dimensions, mm), number of
 *    members × bars per member, cut length, total length and net weight;
 *  • shapes come from the bar drawn in the detail (row.geom, read by Takeoff), from the user's
 *    edit (row.bbs) or from detailing rules (links from the member section, U-bars for footing
 *    mesh, straight bars);
 *  • cut length: the designer's labelled length, or computed from the shape
 *    (sum of legs − bend deductions 45° 1d · 90° 2d · 135° 3d · 180° 4d; links 2(A+B)+20d);
 *  • construction order (footings → foundation columns → grade beams → columns → beams → slabs →
 *    stairs), member subtotals, optional combining of identical bars;
 *  • checks: short bend legs, bars over 12 m (lap splices), shapes from rules, label ≠ shape length;
 *  • cutting plan: best-fit packing into 12 m stock bars with the cutting patterns for the site;
 *  • the same sketch on screen (SVG) and in the printable PDF form.
 */
(function (global) {
    'use strict';
    const STOCK = 12;          // m, stock bar length in Ethiopia
    const SHAPES = {
        '00': 'Straight', '11': 'L-bar (one 90° bend)', '12': 'Hooked bar (180°)', '21': 'U-bar (two 90° bends)',
        '26': 'Cranked bar', '51': 'Closed link / stirrup', '77': 'Circular hoop', '99': 'Special shape (as drawn)'
    };
    const LEGS = { '00': 1, '11': 2, '12': 2, '21': 3, '26': 3, '51': 2, '77': 1, '99': 5 };
    const kgm = d => (global.Takeoff && global.Takeoff.kgPerM) ? global.Takeoff.kgPerM(d) : d * d / 162;
    const r5 = v => Math.round(v * 1000 / 5) * 5;            // m → mm, nearest 5 mm
    const ORDER = ['Footings', 'Foundation columns', 'Grade beams', 'Columns', 'Beams', 'Slabs', 'Stairs & other details'];

    // ── geometry helpers ─────────────────────────────────────────────────
    function legsOf(geom) {
        const legs = [];
        for (let i = 1; i < geom.length; i++) {
            const a = geom[i - 1], b = geom[i];
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            if (len > 1e-6) legs.push({ len, ang: Math.atan2(b.y - a.y, b.x - a.x) });
        }
        return legs;
    }
    const turnOf = (a, b) => { let t = (b.ang - a.ang) * 180 / Math.PI; while (t > 180) t -= 360; while (t < -180) t += 360; return t; };
    /** Geometry for a shape code and its legs (m) – rules and user edits. */
    function geomFor(code, legs) {
        const [A = 1, B = 0.3, C = 0.3] = legs;
        switch (code) {
            case '11': return [{ x: 0, y: B }, { x: 0, y: 0 }, { x: A, y: 0 }].map(p => p);   // A horizontal, B up
            case '12': return [{ x: 0, y: 0 }, { x: A, y: 0 }, { x: A, y: Math.max(B, 0.05) }, { x: A - Math.max(B, 0.05) * 0.8, y: Math.max(B, 0.05) }];
            case '21': return [{ x: 0, y: A }, { x: 0, y: 0 }, { x: B, y: 0 }, { x: B, y: C }];
            case '26': { const k = C * 0.7071; return [{ x: 0, y: 0 }, { x: A, y: 0 }, { x: A + k, y: k }, { x: A + k + B, y: k }]; }
            case '51': return [{ x: 0, y: 0 }, { x: A, y: 0 }, { x: A, y: B }, { x: 0, y: B }, { x: 0, y: 0 }];
            case '77': return null;
            default: return [{ x: 0, y: 0 }, { x: A, y: 0 }];
        }
    }
    function bendsOf(geom) {
        const legs = legsOf(geom), out = [];
        for (let i = 1; i < legs.length; i++) out.push(Math.abs(turnOf(legs[i - 1], legs[i])));
        return out;
    }
    const deductOf = (ang, d) => (ang < 10 ? 0 : ang <= 50 ? 1 : ang <= 110 ? 2 : ang <= 150 ? 3 : 4) * d / 1000;

    // ── shape from the drawn bar ─────────────────────────────────────────
    function classify(geom) {
        const legs = legsOf(geom);
        if (!legs.length) return null;
        const closed = geom.length > 3 && Math.hypot(geom[0].x - geom[geom.length - 1].x, geom[0].y - geom[geom.length - 1].y) < 1e-3;
        const turns = []; for (let i = 1; i < legs.length; i++) turns.push(turnOf(legs[i - 1], legs[i]));
        const is90 = t => Math.abs(Math.abs(t) - 90) <= 20;
        let code = '99';
        if (closed && legs.length >= 4) code = '51';
        else if (legs.length === 1) code = '00';
        else if (legs.length === 2) code = is90(turns[0]) ? '11' : Math.abs(turns[0]) > 150 ? '12' : '26';
        else if (legs.length === 3) {
            if (is90(turns[0]) && is90(turns[1]) && Math.sign(turns[0]) === Math.sign(turns[1])) code = '21';
            else if (Math.abs(turns[0]) < 70 && Math.abs(turns[1]) < 70 && Math.sign(turns[0]) !== Math.sign(turns[1])) code = '26';
        }
        const L = legs.map(l => l.len);
        return { code, legs: code === '51' ? [L[0], L[1]] : L, geom, from: 'drawing' };
    }

    // ── shape from detailing rules ───────────────────────────────────────
    function ruleShape(r, opts) {
        const c = (opts && opts.cover) || 0.025, g = r.geo || {}, L = r.len || 0;
        if (r.kind === 'stirrup') {
            if (g.circ && g.b) { const D = g.b - 2 * c; return { code: '77', legs: [D], geom: null, from: 'rule' }; }
            let A = g.b ? g.b - 2 * c : null, B = g.h ? g.h - 2 * c : null;
            if (!A || !B) { const s = Math.max(0.1, (L - 0.02 * r.d) / 4); A = B = s; }
            return { code: '51', legs: [A, B], geom: geomFor('51', [A, B]), from: 'rule' };
        }
        if ((r.kind === 'mesh' || (r.type === 'footing' && r.kind !== 'stirrup')) && g.side && L) {
            const sides = [g.side, g.side2 || g.side];
            const run = sides.reduce((best, s) => Math.abs(L - s) < Math.abs(L - best) ? s : best, sides[0]) - 2 * 0.05;
            const leg = (L - run) / 2;
            if (leg > 0.08 && run > 0.3) return { code: '21', legs: [leg, run, leg], geom: geomFor('21', [leg, run, leg]), from: 'rule' };
        }
        return { code: '00', legs: [L], geom: geomFor('00', [L]), from: 'rule' };
    }

    /** Cut length worked out from the shape (m). */
    function shapeCut(code, legs, geom, d) {
        const dm = d / 1000;
        if (code === '51') return 2 * (legs[0] + legs[1]) + 20 * dm;            // BS 8666 shape 51, hooks included
        if (code === '77') return Math.PI * legs[0] + 20 * dm;                  // hoop + overlap
        const sum = legs.reduce((s, v) => s + v, 0);
        const ded = geom ? bendsOf(geom).reduce((s, a) => s + deductOf(a, d), 0) : 0;
        return sum - ded;
    }

    // ── bar marks / grouping ─────────────────────────────────────────────
    function prefixOf(member) {
        const m = /^([A-Z]{1,4})-?(\d+'?)\s*·/.exec(member);
        if (m) return m[1] + m[2];
        const t = member.replace(/\(.*?\)/g, ' ').toUpperCase();
        if (/STAIR/.test(t)) return 'ST';
        if (/^SLAB/.test(t)) return 'SL';
        if (/NOT LINKED|OTHER/.test(t)) return 'X';
        const words = t.split(/[^A-Z0-9]+/).filter(w => w && !/^(ON|AXIS|AT|AND|THE|OF|LEVEL|TYPICAL|PCS)$/.test(w));
        const cut = words.findIndex(w => /BEAM|COLUMN|FOOTING|SLAB|WALL/.test(w));
        const use = (cut >= 0 ? words.slice(0, cut + 1) : words.slice(0, 3)).map(w => /^\d/.test(w) ? w.replace(/(ST|ND|RD|TH)$/, '') : w[0]);
        return use.join('').slice(0, 5) || 'B';
    }
    function groupOf(r) {
        if (r.type === 'footing') return 0;
        if (/foundation column/i.test(r.member)) return 1;
        if (r.type === 'column') return r.zone === 'sub' ? 1 : 3;
        if (r.type === 'beam') return r.zone === 'sub' ? 2 : 4;
        if (r.type === 'slab') return 5;
        return 6;
    }

    // ── build ────────────────────────────────────────────────────────────
    /** res = Takeoff result; o = { cutMode: 'label' | 'shape', combine: bool }. */
    function build(res, o) {
        o = o || {};
        const opts = res.opts || {};
        let items = [];
        res.rows.forEach((r, idx) => {
            if (!r.d || !r.len || !(r.n > 0) || !(r.members > 0)) return;
            let sh = null;
            if (r.bbs && r.bbs.code) sh = { code: r.bbs.code, legs: r.bbs.legs.slice(), geom: geomFor(r.bbs.code, r.bbs.legs), from: 'edited' };
            if (!sh && r.kind !== 'stirrup' && r.geom && r.geom.length >= 2) sh = classify(r.geom);
            if (!sh) sh = ruleShape(r, opts);
            const cutLabel = r.len;
            const cutShape = shapeCut(sh.code, sh.legs, sh.geom, r.d);
            const cut = (o.cutMode === 'shape' || sh.from === 'edited' && r.bbs.cutFromShape) && cutShape > 0.1 ? cutShape : cutLabel;
            const total = Math.round(r.n * r.members);
            const lap = 0.04 * r.d;
            const splices = cut > STOCK ? Math.ceil((cut - lap) / (STOCK - lap)) - 1 : 0;
            // checks
            const checks = [];
            const minLeg = Math.max(4 * r.d / 1000, 0.05);
            if (sh.code !== '00' && sh.code !== '77' && sh.legs.some(v => v < minLeg)) checks.push('short leg < 4Ø');
            if (splices) checks.push(splices + ' lap splice(s) – longer than ' + STOCK + ' m');
            if (sh.from === 'rule' && r.kind !== 'stirrup' && sh.code !== '00') checks.push('shape from rules');
            if (sh.from === 'rule' && r.kind !== 'stirrup' && sh.code === '00' && r.type !== 'slab' && r.kind === 'main') checks.push('no drawn bar – straight assumed');
            if (cutShape > 0.1 && Math.abs(cutShape - cutLabel) / cutLabel > 0.05) checks.push('label ' + r5(cutLabel) + ' ≠ shape ' + r5(cutShape) + ' mm');
            items.push({
                idx, rows: [idx], group: groupOf(r), mark: '', prefix: prefixOf(r.member), labelMark: r.mark && r.mark !== 'stirrup' ? r.mark : '',
                zone: r.zone, member: r.member, d: r.d, code: sh.code, shape: SHAPES[sh.code], legs: sh.legs.map(r5), geom: sh.geom, from: sh.from,
                nMembers: r.members, nPer: r.n, total, cut, cutMm: r5(cut), cutLabelMm: r5(cutLabel), cutShapeMm: r5(cutShape),
                totalLen: total * cut, kgm: kgm(r.d), kg: total * cut * kgm(r.d), splices, checks,
                label: r.src && r.src[0] ? r.src[0].t : '', src: r.src && r.src[0],
                note: sh.from === 'drawing' ? 'shape as drawn' : sh.from === 'edited' ? 'shape edited' : 'shape from detailing rules'
            });
        });
        // construction order: element group, member (natural order), then as read
        const nat = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' });
        items.sort((a, b) => a.group - b.group || nat(a.member, b.member) || a.idx - b.idx);
        if (o.combine) {
            const by = new Map(), out = [];
            for (const it of items) {
                const k = it.group + '|' + it.d + '|' + it.code + '|' + it.legs.join(',') + '|' + it.cutMm;
                const m = by.get(k);
                if (m) { m.total += it.total; m.totalLen += it.totalLen; m.kg += it.kg; m.rows.push(it.idx); if (!m.membersList.includes(it.member)) m.membersList.push(it.member); m.checks = [...new Set(m.checks.concat(it.checks))]; }
                else { const c = Object.assign({}, it, { membersList: [it.member] }); by.set(k, c); out.push(c); }
            }
            for (const c of out) if (c.rows.length > 1) { c.member = ORDER[c.group] + ' – ' + c.membersList.length + ' member' + (c.membersList.length > 1 ? 's' : ''); c.nMembers = '–'; c.nPer = '–'; c.combined = true; }
            items = out;
        }
        // marks in construction order
        const counters = {};
        for (const it of items) {
            const pre = it.combined ? ['F', 'FC', 'GB', 'C', 'B', 'S', 'X'][it.group] : it.prefix;
            counters[pre] = (counters[pre] || 0) + 1;
            it.mark = pre + '-' + String(counters[pre]).padStart(2, '0');
        }
        // per diameter + cutting plan
        const by = {};
        for (const it of items) { const b = by[it.d] = by[it.d] || { d: it.d, count: 0, length: 0, kg: 0 }; b.count += it.total; b.length += it.totalLen; b.kg += it.kg; }
        const cutting = cuttingPlan(items);
        const byDia = Object.values(by).sort((a, b) => a.d - b.d).map(b => Object.assign(b, cutting[b.d] || {}));
        const totals = { count: items.reduce((s, i) => s + i.total, 0), kg: items.reduce((s, i) => s + i.kg, 0), stockKg: byDia.reduce((s, b) => s + (b.stockKg || 0), 0), checks: items.filter(i => i.checks.length).length };
        // sections in construction order with subtotals
        const sections = [];
        for (const it of items) {
            let s = sections[sections.length - 1];
            if (!s || s.group !== it.group) { s = { group: it.group, title: ORDER[it.group], members: [] }; sections.push(s); }
            let m = s.members[s.members.length - 1];
            if (!m || m.member !== it.member) { m = { member: it.member, items: [], kg: 0 }; s.members.push(m); }
            m.items.push(it); m.kg += it.kg;
        }
        sections.forEach(s => { s.kg = s.members.reduce((a, m) => a + m.kg, 0); });
        return { items, sections, byDia, totals, stock: STOCK, opts: o };
    }

    /** Best-fit packing of every cut piece into 12 m stock bars; keeps the cutting patterns. */
    function cuttingPlan(items) {
        const per = {};
        for (const it of items) {
            const lap = 0.04 * it.d;
            const pieces = per[it.d] = per[it.d] || [];
            let L = it.cut; const q = it.total;
            if (L > STOCK) {
                const k = it.splices + 1;                        // pieces per bar
                pieces.push([STOCK, q * (k - 1)]);
                L = Math.min(STOCK, Math.max(0.3, L + (k - 1) * lap - (k - 1) * STOCK));   // last piece carries the laps
            }
            pieces.push([L, q]);
        }
        const out = {};
        for (const d in per) {
            const list = per[d].filter(p => p[0] > 0 && p[1] > 0).map(p => [Math.round(p[0] * 1000), p[1]]).sort((a, b) => b[0] - a[0]);
            const S = STOCK * 1000;
            const bins = [];            // open bars sorted by remaining length: {rem, pieces:[mm…], mult}
            const ins = b => { let lo = 0, hi = bins.length; while (lo < hi) { const m = (lo + hi) >> 1; if (bins[m].rem < b.rem) lo = m + 1; else hi = m; } bins.splice(lo, 0, b); };
            let net = 0, pieces = 0;
            for (const [L, q] of list) {
                net += L * q; pieces += q;
                let left = q;
                // best fit into existing offcuts
                while (left > 0) {
                    let lo = 0, hi = bins.length; while (lo < hi) { const m = (lo + hi) >> 1; if (bins[m].rem < L) lo = m + 1; else hi = m; }
                    if (lo >= bins.length) break;
                    const b = bins[lo];
                    if (b.mult > 1) {
                        const take = Math.min(left, b.mult);
                        b.mult -= take; if (!b.mult) bins.splice(lo, 1);
                        ins({ rem: b.rem - L, pieces: b.pieces.concat([L]), mult: take });
                        left -= take;
                    } else { bins.splice(lo, 1); b.rem -= L; b.pieces.push(L); ins(b); left--; }
                }
                if (left > 0) {
                    const per12 = Math.floor(S / L);
                    if (per12 < 1) continue;
                    const full = Math.floor(left / per12), rest = left - full * per12;
                    if (full) ins({ rem: S - per12 * L, pieces: Array(per12).fill(L), mult: full });
                    if (rest) ins({ rem: S - rest * L, pieces: Array(rest).fill(L), mult: 1 });
                }
            }
            const pats = new Map();
            let bars = 0, reusable = 0;
            for (const b of bins) {
                bars += b.mult; if (b.rem >= 1000) reusable += b.mult;
                const k = b.pieces.slice().sort((x, y) => y - x).join('+');
                const p = pats.get(k); if (p) p.n += b.mult; else pats.set(k, { pieces: b.pieces.slice().sort((x, y) => y - x), off: b.rem, n: b.mult });
            }
            const patterns = [...pats.values()].sort((a, b) => b.n - a.n).map(p => {
                const cnt = new Map(); p.pieces.forEach(v => cnt.set(v, (cnt.get(v) || 0) + 1));
                return { n: p.n, off: p.off, text: [...cnt.entries()].map(([v, c]) => c + ' × ' + v).join(' + ') };
            });
            const stockLen = bars * STOCK, netM = net / 1000;
            out[d] = { pieces, net: netM, bars12: bars, stockLen, stockKg: stockLen * kgm(+d), wastePct: stockLen ? (stockLen - netM) / stockLen * 100 : 0, reusable, patterns };
        }
        return out;
    }

    // ── sketch: polylines in a w × h box with leg letters ────────────────
    function sketch(it, w, h, pad) {
        pad = pad === undefined ? 4 : pad;
        if (it.code === '77') { const r = Math.min(w, h) / 2 - pad; return { circles: [{ x: w / 2, y: h / 2, r }], lines: [], tags: [{ x: w / 2, y: h / 2, t: 'A' }] }; }
        const g = it.geom || [{ x: 0, y: 0 }, { x: 1, y: 0 }];
        const legs = legsOf(g);
        if (!legs.length) return { lines: [], tags: [], circles: [] };
        const maxL = Math.max(...legs.map(l => l.len));
        // lay the longest leg horizontal (bars drawn in column elevations are vertical)
        const rot = legs.find(l => l.len === maxL).ang;
        for (const l of legs) l.ang -= rot;
        // short legs (hooks, bends) are shown at least 14 % of the longest so they stay visible
        const pts = [{ x: 0, y: 0 }];
        for (const l of legs) { const s = Math.max(l.len, maxL * 0.14); const p = pts[pts.length - 1]; pts.push({ x: p.x + Math.cos(l.ang) * s, y: p.y + Math.sin(l.ang) * s }); }
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
        const bw = Math.max(maxX - minX, 1e-9), bh = Math.max(maxY - minY, 1e-9);
        const k = Math.min((w - 2 * pad) / bw, (h - 2 * pad) / bh);
        const ox = (w - bw * k) / 2, oy = (h - bh * k) / 2;
        const P = pts.map(p => ({ x: ox + (p.x - minX) * k, y: h - (oy + (p.y - minY) * k) }));   // y down
        const tags = [];
        const letters = 'ABCDEFGH';
        const n = it.code === '51' ? 2 : Math.min(legs.length, 8);
        for (let i = 0; i < n; i++) { const a = P[i], b = P[i + 1]; tags.push({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, t: letters[i] }); }
        const lines = [P];
        if (it.code === '51') { const c = P[0], s = Math.min(w, h) * 0.18; lines.push([c, { x: c.x + s * 0.7, y: c.y - s * 0.7 }]); }
        return { lines, tags, circles: [] };
    }

    function svg(it, w, h) {
        const s = sketch(it, w, h, 5);
        const pl = s.lines.map(L => `<polyline points="${L.map(p => p.x.toFixed(1) + ',' + p.y.toFixed(1)).join(' ')}" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round"/>`).join('');
        const ci = (s.circles || []).map(c => `<circle cx="${c.x}" cy="${c.y}" r="${c.r}" fill="none" stroke="currentColor" stroke-width="2"/>`).join('');
        const tg = s.tags.map(t => `<text x="${t.x.toFixed(1)}" y="${(t.y - 3).toFixed(1)}" font-size="9" text-anchor="middle" fill="#F5A524">${t.t}</text>`).join('');
        return `<svg viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" class="bbs-sk">${ci}${pl}${tg}</svg>`;
    }

    // ── printable PDF form (A4 landscape) ────────────────────────────────
    function pdf(b, info) {
        const PW = global.PdfWriter;
        if (!PW || !PW.buildPages) throw new Error('PDF writer not available');
        const mm = 72 / 25.4, W = 297 * mm, H = 210 * mm, M = 10 * mm;
        const cols = [['Mark', 18], ['Ø', 9], ['Shape', 32], ['Code', 10], ['A', 13], ['B', 13], ['C', 13], ['D', 13], ['E', 13], ['Mem.', 11], ['/mem', 11], ['Total', 13], ['Cut (mm)', 17], ['Length (m)', 18], ['Weight (kg)', 19], ['Remarks', 56]];
        const rowH = 9 * mm, lineH = 6 * mm, headH = 7 * mm, top = 26 * mm, bottom = H - M - 6 * mm;
        // flatten into printable lines: section title, member title, items, member subtotal
        const lines = [];
        for (const s of b.sections) {
            lines.push({ t: 'sec', text: s.title.toUpperCase() + '  –  ' + s.kg.toFixed(1) + ' kg', h: lineH });
            for (const m of s.members) {
                lines.push({ t: 'mem', text: m.member, h: lineH });
                for (const it of m.items) lines.push({ t: 'item', it, h: rowH });
                lines.push({ t: 'sub', text: 'Subtotal ' + m.member, kg: m.kg, h: lineH });
            }
        }
        const pagesL = []; let cur = [], y = top + headH;
        for (const l of lines) { if (y + l.h > bottom) { pagesL.push(cur); cur = []; y = top + headH; } cur.push(l); y += l.h; }
        if (cur.length) pagesL.push(cur);
        const patPages = [];
        { let pc = [], yy = 0; const cap = (bottom - top - 10 * mm); for (const r of b.byDia) { const need = (2 + Math.min(r.patterns ? r.patterns.length : 0, 30)) * 5 * mm; if (yy + need > cap && pc.length) { patPages.push(pc); pc = []; yy = 0; } pc.push(r); yy += need; } if (pc.length) patPages.push(pc); }
        const nPages = pagesL.length + 1 + patPages.length;
        const head = (ctx, n, title) => {
            ctx.fillStyle = '#000000'; ctx.font = '14px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            ctx.fillText(title || 'BAR BENDING SCHEDULE', M, M + 5 * mm);
            ctx.font = '8px sans-serif';
            ctx.fillText('Project: ' + (info.project || '') + (info.owner ? '   Owner: ' + info.owner : '') + '   Scope: ' + (info.scope || ''), M, M + 10 * mm);
            ctx.fillText((info.company || 'Ethio Builders S.C') + ' · ' + new Date().toLocaleDateString() + ' · Stock ' + b.stock + ' m · cut length ' + (b.opts.cutMode === 'shape' ? 'from shape (bend deductions)' : 'as labelled') + ' · dimensions in mm', M, M + 14 * mm);
            ctx.textAlign = 'right'; ctx.fillText('Sheet ' + n + ' of ' + nPages, W - M, M + 5 * mm); ctx.textAlign = 'left';
        };
        const cellText = (ctx, t, x, y, w, h, align, bold, size) => {
            ctx.font = (bold ? 'bold ' : '') + (size || 7) + 'px sans-serif'; ctx.fillStyle = '#000000'; ctx.textBaseline = 'middle'; ctx.textAlign = align || 'center';
            let s = String(t); while (ctx.measureText(s).width > w - 3 && s.length > 3) s = s.slice(0, -2);
            ctx.fillText(s, align === 'left' ? x + 1.5 : align === 'right' ? x + w - 1.5 : x + w / 2, y + h / 2);
        };
        const tableW = cols.reduce((s, c) => s + c[1], 0) * mm;
        const drawSketch = (c, it, x, yy, w, hh) => {
            const s = sketch(it, w / mm * 4, hh / mm * 4, 3);
            c.save(); c.translate(x, yy); c.scale(mm / 4, mm / 4); c.strokeStyle = '#000000'; c.lineWidth = 1.2;
            for (const L of s.lines) { c.beginPath(); L.forEach((p, i) => i ? c.lineTo(p.x, p.y) : c.moveTo(p.x, p.y)); c.stroke(); }
            for (const ci of s.circles || []) { c.beginPath(); c.arc(ci.x, ci.y, ci.r, 0, Math.PI * 2); c.stroke(); }
            c.fillStyle = '#B45309'; c.font = '7px sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
            for (const t of s.tags) c.fillText(t.t, t.x, t.y - 4);
            c.restore();
        };
        pagesL.forEach((pl, pi) => {
            pagesL[pi] = { W, H, draw: (ctx) => {
                head(ctx, pi + 1);
                let x = M;
                ctx.fillStyle = '#E5E7EB'; ctx.fillRect(M, top, tableW, headH);
                for (const [t, w] of cols) { ctx.strokeStyle = '#888888'; ctx.lineWidth = 0.4; ctx.strokeRect(x, top, w * mm, headH); cellText(ctx, t, x, top, w * mm, headH, 'center', true); x += w * mm; }
                let yy = top + headH;
                for (const l of pl) {
                    if (l.t === 'sec') { ctx.fillStyle = '#D1FAE5'; ctx.fillRect(M, yy, tableW, l.h); ctx.strokeStyle = '#888888'; ctx.strokeRect(M, yy, tableW, l.h); cellText(ctx, l.text, M, yy, tableW, l.h, 'left', true, 8); }
                    else if (l.t === 'mem') { ctx.strokeStyle = '#888888'; ctx.strokeRect(M, yy, tableW, l.h); cellText(ctx, l.text, M, yy, tableW, l.h, 'left', true); }
                    else if (l.t === 'sub') { ctx.fillStyle = '#F3F4F6'; ctx.fillRect(M, yy, tableW, l.h); ctx.strokeStyle = '#888888'; ctx.strokeRect(M, yy, tableW, l.h); cellText(ctx, l.text, M, yy, tableW - 75 * mm, l.h, 'right', false); cellText(ctx, l.kg.toFixed(1), M + tableW - 75 * mm, yy, 19 * mm, l.h, 'center', true); }
                    else {
                        const it = l.it, L = it.legs;
                        const cells = [it.mark, it.d, null, it.code + (it.from === 'rule' ? '*' : ''), L[0], L[1], L[2], L[3], L[4], it.nMembers, it.nPer, it.total, it.cutMm, it.totalLen.toFixed(2), it.kg.toFixed(1), (it.labelMark ? '[' + it.labelMark + '] ' : '') + (it.checks.join('; ') || '')];
                        let xx = M;
                        cols.forEach(([, w], i) => {
                            const ww = w * mm; ctx.strokeStyle = '#888888'; ctx.lineWidth = 0.4; ctx.strokeRect(xx, yy, ww, l.h);
                            if (i === 2) drawSketch(ctx, it, xx, yy, ww, l.h);
                            else if (cells[i] !== undefined && cells[i] !== null && cells[i] !== '') cellText(ctx, cells[i], xx, yy, ww, l.h, i === 15 ? 'left' : 'center', i === 0, i === 15 ? 6 : 7);
                            xx += ww;
                        });
                    }
                    yy += l.h;
                }
            } };
        });
        const pages = pagesL.slice();
        // summary + signatures
        pages.push({ W, H, draw: (ctx) => {
            head(ctx, pagesL.length + 1, 'BAR BENDING SCHEDULE – SUMMARY');
            ctx.font = 'bold 10px sans-serif'; ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText('Per diameter and 12 m stock bars', M, top + 4 * mm);
            const sc = [['Ø (mm)', 20], ['No. of bars', 26], ['Total length (m)', 32], ['kg/m', 18], ['Net weight (kg)', 30], ['12 m bars', 26], ['Stock weight (kg)', 32], ['Offcut %', 20], ['Offcuts ≥ 1 m', 26]];
            let yy = top + 7 * mm;
            const row = (cells, bold, fill) => { let x = M; sc.forEach(([, w], i) => { const ww = w * mm; if (fill) { ctx.fillStyle = fill; ctx.fillRect(x, yy, ww, 7 * mm); } ctx.strokeStyle = '#888888'; ctx.lineWidth = 0.4; ctx.strokeRect(x, yy, ww, 7 * mm); cellText(ctx, cells[i], x, yy, ww, 7 * mm, 'center', bold, 8); x += ww; }); yy += 7 * mm; };
            row(sc.map(c => c[0]), true, '#E5E7EB');
            for (const r of b.byDia) row(['Ø' + r.d, r.count, r.length.toFixed(1), (+kgm(r.d)).toFixed(3), r.kg.toFixed(1), r.bars12 || 0, (r.stockKg || 0).toFixed(1), (r.wastePct || 0).toFixed(1), r.reusable || 0]);
            row(['Total', b.totals.count, '', '', b.totals.kg.toFixed(1), b.byDia.reduce((s, r) => s + (r.bars12 || 0), 0), b.totals.stockKg.toFixed(1), b.totals.stockKg ? ((b.totals.stockKg - b.totals.kg) / b.totals.stockKg * 100).toFixed(1) : '', ''], true, '#F3F4F6');
            yy += 6 * mm;
            ctx.font = 'bold 9px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#000000';
            ctx.fillText('Per element', M, yy); yy += 3 * mm;
            const ec = [['Element', 60], ['Net weight (kg)', 32]];
            const erow = (cells, bold) => { let x = M; ec.forEach(([, w], i) => { const ww = w * mm; ctx.strokeStyle = '#888888'; ctx.strokeRect(x, yy, ww, 6 * mm); cellText(ctx, cells[i], x, yy, ww, 6 * mm, i ? 'center' : 'left', bold, 8); x += ww; }); yy += 6 * mm; };
            for (const s of b.sections) erow([s.title, s.kg.toFixed(1)]);
            ctx.font = '7px sans-serif'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            const notes = ['Shape codes (BS 8666 style): ' + Object.keys(SHAPES).map(k => k + ' ' + SHAPES[k]).join(' · ') + '.  * = shape from detailing rules – check before cutting.',
                'Leg dimensions A, B, C… are outside dimensions in mm. Bend deductions: 45° 1d, 90° 2d, 135° 3d, 180° 4d; links 2(A+B)+20d. Net weights are without waste.',
                'Bars longer than 12 m are spliced with 40Ø laps (included in the cutting plan). Cutting patterns are on the following sheet(s).'];
            notes.forEach((t, i) => ctx.fillText(t, M, yy + 6 * mm + i * 4.5 * mm));
            // signature block
            const sy = H - M - 28 * mm, sw = (W - 2 * M) / 3;
            ['Prepared by', 'Checked by', 'Approved by'].forEach((t, i) => {
                const x = M + i * sw; ctx.strokeStyle = '#888888'; ctx.lineWidth = 0.5; ctx.strokeRect(x, sy, sw - 4 * mm, 24 * mm);
                ctx.font = 'bold 8px sans-serif'; ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                ctx.fillText(t, x + 3 * mm, sy + 5 * mm); ctx.font = '7px sans-serif'; ctx.fillText('Name:', x + 3 * mm, sy + 11 * mm); ctx.fillText('Signature:', x + 3 * mm, sy + 16.5 * mm); ctx.fillText('Date:', x + 3 * mm, sy + 22 * mm);
            });
        } });
        // cutting patterns
        patPages.forEach((pp, k) => pages.push({ W, H, draw: (ctx) => {
            head(ctx, pagesL.length + 2 + k, 'CUTTING PLAN – 12 m STOCK BARS');
            let yy = top;
            for (const r of pp) {
                ctx.font = 'bold 9px sans-serif'; ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
                ctx.fillText('Ø' + r.d + ' – ' + (r.bars12 || 0) + ' bars of 12 m, ' + r.count + ' pieces, offcut ' + (r.wastePct || 0).toFixed(1) + ' %', M, yy + 4 * mm); yy += 6 * mm;
                const pats = (r.patterns || []).slice(0, 30);
                for (const p of pats) {
                    ctx.font = '7px sans-serif'; ctx.fillStyle = '#000000'; ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic'; ctx.fillText(p.n + ' ×', M + 2 * mm, yy + 3.5 * mm); ctx.fillText(p.text + '   (offcut ' + p.off + ')', M + 16 * mm, yy + 3.5 * mm);
                    // bar diagram
                    const bx = M + 150 * mm, bw = 110 * mm, k2 = bw / 12000; let x = bx;
                    const cntP = []; p.text.split(' + ').forEach(s => { const [c, v] = s.split(' × ').map(Number); for (let i = 0; i < c; i++) cntP.push(v); });
                    for (const v of cntP) { ctx.strokeStyle = '#000000'; ctx.lineWidth = 0.4; ctx.fillStyle = '#DBEAFE'; ctx.fillRect(x, yy + 0.8 * mm, v * k2, 3.4 * mm); ctx.strokeRect(x, yy + 0.8 * mm, v * k2, 3.4 * mm); x += v * k2; }
                    if (p.off > 0) { ctx.fillStyle = '#FEE2E2'; ctx.fillRect(x, yy + 0.8 * mm, p.off * k2, 3.4 * mm); ctx.strokeRect(x, yy + 0.8 * mm, p.off * k2, 3.4 * mm); }
                    yy += 5 * mm;
                }
                if ((r.patterns || []).length > 30) { ctx.font = '7px sans-serif'; ctx.fillStyle = '#000000'; ctx.fillText('… ' + (r.patterns.length - 30) + ' more patterns in the Excel file', M + 2 * mm, yy + 3.5 * mm); yy += 5 * mm; }
                yy += 3 * mm;
            }
        } }));
        return PW.buildPages(pages, 'Bar bending schedule - ' + (info.project || ''));
    }

    // ── BBS table in the drawing: one block with attributes per row ─────────
    // Block names carry the links:  BBS_T_<id>_<sheet> static frame · BBS_R_<id>_<mk>_<row> bar row ·
    // BBS_S_<id>_<mk> member subtotal · BBS_D_<id>_<Ø> diameter summary · BBS_G_<id> grand total.
    const TCOLS = [['MARK', 'Mark', 18], ['DIA', 'Ø', 9], ['SHAPE', 'Shape', 32], ['CODE', 'Code', 10], ['A', 'A', 13], ['B', 'B', 13], ['C', 'C', 13], ['D', 'D', 13], ['E', 'E', 13], ['NMEM', 'Mem.', 11], ['NPER', '/mem', 11], ['TOTAL', 'Total', 13], ['CUT', 'Cut (mm)', 17], ['LENGTH', 'Length (m)', 18], ['KG', 'Weight (kg)', 19], ['REMARK', 'Remarks', 56]];
    const TXT_H = 2.2, ROW_H = 9, LINE_H = 6;
    const colX = (() => { const o = {}; let x = 0; for (const [k, , w] of TCOLS) { o[k] = [x, w]; x += w; } o._W = x; return o; })();

    /** Size of the table (paper mm) for the preview while placing it. */
    function tableSize(b, rowsPerSheet) {
        const lines = 2 + b.sections.reduce((s, sec) => s + 1 + sec.members.reduce((a, m) => a + 2 + m.items.length, 0), 0) + b.byDia.length + 3;
        const sheets = Math.max(1, Math.ceil(lines / (rowsPerSheet || 40)));
        return { w: sheets * (colX._W + 20) - 20, h: 20 + Math.min(lines, rowsPerSheet || 40) * ROW_H, sheets };
    }

    /**
     * Put the schedule into the drawing at (x, y) = top-left corner.
     * o = { x, y, space, scale (drawing units per paper mm), rowsPerSheet, info, layer }.
     * Returns { id, box, count }.
     */
    function insertTable(drawing, b, o) {
        const Core = global.CadCore;
        const s = o.scale || 1, per = o.rowsPerSheet || 40, layer = o.layer || 'BBS';
        const id = Date.now().toString(36);
        if (!drawing.layers[layer]) drawing.layers[layer] = { name: layer, color: '#FFFFFF', visible: true };
        const newId = t => (Core && Core.newId ? Core.newId(t) : t + '_' + Math.random().toString(36).slice(2));
        const added = [];
        const base = (type, props) => Object.assign({ id: newId(type), type, layer: '0', color: null, linetype: null }, props);
        const line = (ents, x1, y1, x2, y2) => ents.push(base('LINE', { x1: x1 * s, y1: y1 * s, x2: x2 * s, y2: y2 * s }));
        const text = (ents, t, x, y, h, ha, extra) => ents.push(base('TEXT', Object.assign({ text: String(t), x: x * s, y: y * s, height: (h || TXT_H) * s, halign: ha === undefined ? 1 : ha, valign: 2, rotation: 0 }, extra || {})));
        const block = (name, ents) => { drawing.blocks[name] = { name, baseX: 0, baseY: 0, entities: ents }; };
        const insert = (name, x, y, attrs) => {
            const blk = drawing.blocks[name];
            const ins = { id: newId('INSERT'), type: 'INSERT', name, x: x * s, y: y * s, sx: 1, sy: 1, rotation: 0, layer, color: null, linetype: null, attribs: [] };
            if (o.space && o.space !== 'model') ins.space = o.space;
            for (const ad of blk.entities.filter(e => e.isAttdef)) {
                const a = Object.assign({}, ad); delete a.isAttdef; delete a.defaultText; a.id = newId('TEXT');
                a.x = ad.x + ins.x; a.y = ad.y + ins.y; a.text = attrs && attrs[ad.tag] !== undefined ? String(attrs[ad.tag]) : (ad.defaultText || '');
                a.layer = layer; if (ins.space) a.space = ins.space;
                ins.attribs.push(a);
            }
            drawing.entities.push(ins); added.push(ins);
            return ins;
        };
        const attdef = (ents, tag, x, y, w, ha) => ents.push(base('TEXT', { isAttdef: true, tag, text: tag, defaultText: '', x: (ha === 0 ? x + 1.2 : x + w / 2) * s, y: y * s, height: TXT_H * s, halign: ha === undefined ? 1 : ha, valign: 2, rotation: 0 }));
        const rowFrame = (ents, h) => { line(ents, 0, 0, colX._W, 0); line(ents, 0, -h, colX._W, -h); for (const [k] of TCOLS) line(ents, colX[k][0], 0, colX[k][0], -h); line(ents, colX._W, 0, colX._W, -h); };

        // printable lines in construction order + summary
        const lines = [];
        const memberKeys = new Map(); let mk = 0;
        for (const sec of b.sections) {
            lines.push({ t: 'sec', text: sec.title.toUpperCase() });
            for (const m of sec.members) {
                const key = 'm' + (++mk); memberKeys.set(m, key);
                lines.push({ t: 'mem', text: m.member });
                for (const it of m.items) lines.push({ t: 'item', it, key });
                lines.push({ t: 'sub', key, text: 'Subtotal ' + m.member, kg: m.kg });
            }
        }
        lines.push({ t: 'dhead' });
        for (const r of b.byDia) lines.push({ t: 'dia', r });
        lines.push({ t: 'grand' });

        let sheet = -1, row = 0, ox = 0, cursorY = 0;
        const newSheet = () => {
            sheet++; row = 0; ox = (o.x / s) + sheet * (colX._W + 20);
            const ents = [];
            text(ents, 'BAR BENDING SCHEDULE' + (sheet ? ' (continued)' : ''), 0, -3, 4.5, 0);
            text(ents, (o.info && o.info.project ? 'Project: ' + o.info.project + '   ' : '') + 'Scope: ' + ((o.info && o.info.scope) || '') + '   Cut length ' + (b.opts && b.opts.cutMode === 'shape' ? 'from shape' : 'as labelled') + '   Sheet ' + (sheet + 1), 0, -9, 2.5, 0);
            const hy = -13;
            line(ents, 0, hy, colX._W, hy); line(ents, 0, hy - 7, colX._W, hy - 7);
            for (const [k, lab] of TCOLS) { line(ents, colX[k][0], hy, colX[k][0], hy - 7); text(ents, lab, colX[k][0] + colX[k][1] / 2, hy - 3.5, 2.4); }
            line(ents, colX._W, hy, colX._W, hy - 7);
            const name = 'BBS_T_' + id + '_' + sheet;
            block(name, ents);
            insert(name, ox, o.y / s);
            cursorY = o.y / s + hy - 7;
        };
        newSheet();
        for (const l of lines) {
            const h = l.t === 'item' ? ROW_H : LINE_H;
            if (row >= per) newSheet();
            row++;
            const ents = [];
            if (l.t === 'sec' || l.t === 'mem' || l.t === 'dhead') {
                line(ents, 0, 0, colX._W, 0); line(ents, 0, -h, colX._W, -h); line(ents, 0, 0, 0, -h); line(ents, colX._W, 0, colX._W, -h);
                if (l.t === 'dhead') {
                    const cells = [['MARK', 'Ø'], ['NMEM', 'Bars'], ['CUT', ''], ['LENGTH', 'Length (m)'], ['KG', 'Net kg'], ['REMARK', '12 m bars · offcut %']];
                    for (const [k, t] of cells) text(ents, t, colX[k][0] + colX[k][1] / 2, -h / 2, 2.4);
                    text(ents, 'SUMMARY PER DIAMETER', colX.DIA[0] + 1, -h / 2, 2.6, 0);
                } else text(ents, l.text, 1.2, -h / 2, l.t === 'sec' ? 2.8 : 2.4, 0);
                const name = 'BBS_T_' + id + '_' + sheet + '_' + row;
                block(name, ents); insert(name, ox, cursorY);
            } else if (l.t === 'item') {
                const it = l.it;
                rowFrame(ents, h);
                for (const [k, , w] of TCOLS) if (k !== 'SHAPE') attdef(ents, k, colX[k][0], -h / 2, w, k === 'REMARK' ? 0 : 1);
                shapeEntities(it, s, h).forEach(e => ents.push(e));
                const name = 'BBS_R_' + id + '_' + l.key + '_' + (it.combined ? 'c' + it.idx : it.idx);
                block(name, ents);
                const L = it.legs;
                insert(name, ox, cursorY, { MARK: it.mark, DIA: it.d, CODE: it.code, A: L[0] || '', B: L[1] || '', C: L[2] || '', D: L[3] || '', E: L[4] || '', NMEM: it.combined ? '' : it.nMembers, NPER: it.combined ? '' : it.nPer, TOTAL: it.total, CUT: it.cutMm, LENGTH: it.totalLen.toFixed(2), KG: it.kg.toFixed(1), REMARK: (it.labelMark ? '[' + it.labelMark + '] ' : '') + it.checks.join('; ') });
            } else if (l.t === 'sub') {
                line(ents, 0, -h, colX._W, -h); line(ents, 0, 0, 0, -h); line(ents, colX._W, 0, colX._W, -h); line(ents, colX.KG[0], 0, colX.KG[0], -h); line(ents, colX.REMARK[0], 0, colX.REMARK[0], -h);
                text(ents, l.text, colX.KG[0] - 1.5, -h / 2, 2.2, 2);
                attdef(ents, 'KG', colX.KG[0], -h / 2, colX.KG[1], 1);
                const name = 'BBS_S_' + id + '_' + l.key;
                block(name, ents); insert(name, ox, cursorY, { KG: l.kg.toFixed(1) });
            } else if (l.t === 'dia') {
                const r = l.r;
                line(ents, 0, -h, colX._W, -h); for (const k of ['MARK', 'NMEM', 'CUT', 'LENGTH', 'KG', 'REMARK']) line(ents, colX[k][0], 0, colX[k][0], -h); line(ents, colX._W, 0, colX._W, -h);
                text(ents, 'Ø' + r.d, colX.MARK[0] + colX.MARK[1] / 2, -h / 2, 2.4);
                attdef(ents, 'BARS', colX.NMEM[0], -h / 2, colX.NMEM[1] + colX.NPER[1] + colX.TOTAL[1], 1);
                attdef(ents, 'LENGTH', colX.LENGTH[0], -h / 2, colX.LENGTH[1], 1);
                attdef(ents, 'KG', colX.KG[0], -h / 2, colX.KG[1], 1);
                attdef(ents, 'STOCK', colX.REMARK[0], -h / 2, colX.REMARK[1], 0);
                const name = 'BBS_D_' + id + '_' + r.d;
                block(name, ents); insert(name, ox, cursorY, { BARS: r.count, LENGTH: r.length.toFixed(1), KG: r.kg.toFixed(1), STOCK: (r.bars12 || 0) + ' bars · ' + (r.wastePct || 0).toFixed(1) + ' %' });
            } else if (l.t === 'grand') {
                line(ents, 0, -h, colX._W, -h); line(ents, 0, 0, 0, -h); line(ents, colX._W, 0, colX._W, -h); line(ents, colX.KG[0], 0, colX.KG[0], -h); line(ents, colX.REMARK[0], 0, colX.REMARK[0], -h);
                text(ents, 'TOTAL NET WEIGHT', colX.KG[0] - 1.5, -h / 2, 2.6, 2);
                attdef(ents, 'KG', colX.KG[0], -h / 2, colX.KG[1], 1);
                attdef(ents, 'BARS', colX.REMARK[0], -h / 2, colX.REMARK[1], 0);
                const name = 'BBS_G_' + id;
                block(name, ents); insert(name, ox, cursorY, { KG: b.totals.kg.toFixed(1), BARS: b.totals.count + ' bars to cut' });
            }
            cursorY -= h;
        }
        const minY = Math.min(...added.map(e => e.y)) - ROW_H * s;
        const box = { minX: o.x, maxX: o.x + ((sheet + 1) * (colX._W + 20) - 20) * s, minY, maxY: o.y };
        return { id, box, count: added.length };
    }

    /** Shape sketch inside the row block (block coordinates, row top-left at 0,0). */
    function shapeEntities(it, s, h) {
        const [x0, w] = colX.SHAPE;
        const sk = sketch(it, w * 4, h * 4, 3);
        const out = [];
        const P = p => ({ x: (x0 + p.x / 4) * s, y: (-p.y / 4) * s });
        for (const L of sk.lines) out.push({ id: 'bbsk_' + Math.random().toString(36).slice(2), type: 'LWPOLYLINE', layer: '0', color: null, linetype: null, points: L.map(P), isClosed: false, bbsShape: true });
        for (const c of sk.circles || []) { const q = P(c); out.push({ id: 'bbsk_' + Math.random().toString(36).slice(2), type: 'CIRCLE', layer: '0', color: null, cx: q.x, cy: q.y, r: c.r / 4 * s, bbsShape: true }); }
        for (const t of sk.tags) { const q = P({ x: t.x, y: t.y - 4 }); out.push({ id: 'bbsk_' + Math.random().toString(36).slice(2), type: 'TEXT', layer: '0', color: 2, text: t.t, x: q.x, y: q.y, height: 1.6 * s, halign: 1, valign: 2, rotation: 0, bbsShape: true }); }
        return out;
    }

    /**
     * A BBS row's attributes were edited in the drawing: recalculate the row (total, cut from shape
     * when empty, length, weight), redraw its shape, then the member subtotal, the Ø summary and the
     * grand total of that table. Returns { id, idx, row values } or null when it is not a BBS row.
     */
    function onEdit(drawing, ins) {
        const m = /^BBS_R_([0-9a-z]+)_(m\d+)_(c?\d+)$/.exec(ins && ins.name || '');
        if (!m) return null;
        const [, id, key, idxS] = m;
        const A = {}; (ins.attribs || []).forEach(a => { A[a.tag] = a; });
        const num = t => { const v = parseFloat(String(t === undefined ? '' : t).replace(',', '.')); return isFinite(v) ? v : null; };
        const get = t => A[t] ? A[t].text : '';
        const set = (t, v) => { if (A[t]) { A[t].text = String(v); delete A[t]._wrap; } };
        const d = num(get('DIA')) || 0;
        const code = String(get('CODE')).trim() || '00';
        const legs = ['A', 'B', 'C', 'D', 'E'].slice(0, LEGS[code] || 5).map(t => num(get(t))).filter(v => v !== null && v > 0).map(v => v / 1000);
        const nmem = num(get('NMEM')), nper = num(get('NPER'));
        let cut = num(get('CUT'));
        if (!cut || cut <= 0) cut = Math.round(shapeCut(code, legs.length ? legs : [1], geomFor(code, legs), d) * 1000 / 5) * 5;
        const total = nmem !== null && nper !== null ? Math.round(nmem * nper) : (num(get('TOTAL')) || 0);
        const length = total * cut / 1000, kg = length * kgm(d);
        set('DIA', d); set('CODE', code); set('CUT', Math.round(cut)); set('TOTAL', total); set('LENGTH', length.toFixed(2)); set('KG', kg.toFixed(1));
        // redraw the sketch for standard shapes (99 = special drawn shape is kept)
        const blk = drawing.blocks[ins.name];
        if (blk && code !== '99' && legs.length) {
            // table scale from the text height (attribute definitions may be missing after a DXF round trip)
            const ad = blk.entities.find(e => e.isAttdef) || (ins.attribs || []).find(q => q.height > 0);
            const s = ad ? ad.height / TXT_H : 1;
            const [x0, w] = colX.SHAPE;
            const inCell = e => { const xs = e.points ? e.points.map(p => p.x) : e.type === 'CIRCLE' ? [e.cx] : e.type === 'TEXT' && !e.isAttdef ? [e.x] : null; return xs && xs.every(x => x > (x0 + 0.3) * s && x < (x0 + w - 0.3) * s); };
            blk.entities = blk.entities.filter(e => !(e.bbsShape || inCell(e))).concat(shapeEntities({ code, legs: legs.map(v => Math.round(v * 1000)), geom: geomFor(code, legs) }, s, ROW_H));
        }
        // subtotals / summaries of this table
        const rows = drawing.entities.filter(e => e.type === 'INSERT' && e.name.startsWith('BBS_R_' + id + '_'));
        const attr = (e, t) => { const a = (e.attribs || []).find(q => q.tag === t); return a ? a.text : ''; };
        const sumKey = {}, dia = {}; let gKg = 0, gBars = 0;
        for (const e of rows) {
            const mm = /^BBS_R_[0-9a-z]+_(m\d+)_/.exec(e.name);
            const k = parseFloat(attr(e, 'KG')) || 0, n = parseFloat(attr(e, 'TOTAL')) || 0, L = parseFloat(attr(e, 'LENGTH')) || 0, dd = parseFloat(attr(e, 'DIA')) || 0;
            if (mm) sumKey[mm[1]] = (sumKey[mm[1]] || 0) + k;
            const q = dia[dd] = dia[dd] || { kg: 0, n: 0, L: 0 }; q.kg += k; q.n += n; q.L += L;
            gKg += k; gBars += n;
        }
        const setA = (e, t, v) => { const a = (e.attribs || []).find(q => q.tag === t); if (a) { a.text = String(v); delete a._wrap; } };
        for (const e of drawing.entities) {
            if (e.type !== 'INSERT') continue;
            let mm;
            if ((mm = /^BBS_S_([0-9a-z]+)_(m\d+)$/.exec(e.name)) && mm[1] === id) setA(e, 'KG', (sumKey[mm[2]] || 0).toFixed(1));
            else if ((mm = /^BBS_D_([0-9a-z]+)_(\d+)$/.exec(e.name)) && mm[1] === id) { const q = dia[mm[2]] || { kg: 0, n: 0, L: 0 }; setA(e, 'BARS', q.n); setA(e, 'LENGTH', q.L.toFixed(1)); setA(e, 'KG', q.kg.toFixed(1)); }
            else if (e.name === 'BBS_G_' + id) { setA(e, 'KG', gKg.toFixed(1)); setA(e, 'BARS', gBars + ' bars to cut'); }
        }
        return { id, key, idx: idxS[0] === 'c' ? null : +idxS, d, code, legs, nmem, nper, cut: cut / 1000 };
    }

    const Bbs = { SHAPES, LEGS, STOCK, ORDER, build, classify, ruleShape, shapeCut, geomFor, cuttingPlan, sketch, svg, pdf, insertTable, tableSize, onEdit };
    global.Bbs = Bbs;
    if (typeof module !== 'undefined' && module.exports) module.exports = Bbs;
})(typeof window !== 'undefined' ? window : globalThis);
