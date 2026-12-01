/**
 * ArchTakeoff – architectural quantity take-off from floor plans (Ethiopian QS practice).
 *
 *  1. flatten()  – model-space geometry (lines, polylines, arcs, block contents) with a role per
 *                  piece (wall, door, window, structure, stair, furniture …) taken from its layer
 *                  or from the block it belongs to; texts and dimension values.
 *  2. units      – metres per drawing unit, from door widths and dimension values.
 *  3. plans      – "GROUND FLOOR PLAN", "2nd - 4th FLOOR PLAN" … titles; every room label belongs
 *                  to the nearest plan title below it; the title gives the number of floors.
 *  4. walls      – parallel line pairs 8–32 cm apart → centre-line length per thickness,
 *                  external / internal from which side faces a room.
 *  5. openings   – doors from door blocks and swing arcs (double doors joined), windows from
 *                  window-layer clusters and blocks; each door swing is replaced by the jamb line
 *                  so rooms close.
 *  6. rooms      – one planar face graph per plan; every room label takes the smallest closed face
 *                  around it (checked against "A= … m²" labels when the drawing has them).
 *  7. compute()  – floor finish, skirting, plaster, wall tiles, paint, ceilings, external walls,
 *                  block work less openings, glazing, sills → BOQ in the Ethiopian trade order.
 * Pure data → works in the app and in Node tests. Every BOQ row keeps its sources so the review
 * screen can zoom to them; every assumption is editable and recalc() rebuilds the BOQ.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);
    const M = Core.M;
    const STD = () => global.DrawingStd || (typeof window === 'undefined' && typeof require !== 'undefined' && !global.__noStd ? (() => { try { return require('./drawing-std.js'); } catch (e) { return null; } })() : null);

    const DEFAULTS = {
        units: 'auto',          // drawing units: 'auto' | 'mm' | 'cm' | 'm'
        storey: 0,              // floor-to-floor height (m); 0 = from level texts, else 3.0
        slab: 0.15,             // slab (+ floor finish) deducted from the storey for wall / room height
        doorH: 2.1,             // m, door height when the drawing does not give it
        winH: 1.5,              // m, window height
        sill: 0.9,              // m, window sill height (wall tiles below it)
        wetTileH: 1.8,          // m, ceramic wall tile height in toilets / baths / showers
        kitchenTileH: 0.6,      // m, tile band above kitchen counters
        counter: 3.0,           // m, kitchen counter length in an open-plan space (tile band)
        floorDry: 'Ceramic floor tile 60×60 cm',
        floorWet: 'Non-slip ceramic floor tile 30×30 cm',
        floorExt: 'Non-slip ceramic floor tile (balcony / terrace)'
    };

    // ── Layer and block roles ──────────────────────────────────────────
    function layerRole(name) {
        const l = String(name || '').toLowerCase();
        // layers named to a standard (AIA / NCS, BS 1192, ISO 13567) say exactly what they hold
        const S = STD(), si = S && /^[a-z]{1,2}[-_]?[a-z0-9]/.test(l) ? S.layerInfo(name) : null;
        if (si && si.role === 'hatch' && /AIA|1192|13567/.test(si.std)) return 'hatch';   // A-WALL-PATT is the hatch, not the wall
        if (/hatch|hach|hacth|^hat\b|^hat$|poche|pattern|^fill/.test(l)) return 'hatch';
        if (/dim|dimen|dimant/.test(l)) return 'dim';
        if (/text|txt|^tex\b|^tex$|anno|title|label|^tag|notes?\b/.test(l)) return 'text';
        if (/border|boarder|sheet|viewport|view port|defpoint|logo|frame\s*border|title\s*block/.test(l)) return 'note';
        if (/axis|^axe|grid|center|centre|^cen$|center ?line/.test(l)) return 'axis';
        if (/elev|elv\b|^ele\b|^ele[.\s_\d]|facade|fa[cç]ade|\bnear\b|\bfar\b|section|^sec\b/.test(l)) return 'elev';
        if (/door|^dor\b|dor-|^a-door|^d-/.test(l)) return 'door';
        if (/win|glaz|curtain|glass|wndw|mullion/.test(l)) return 'window';
        if (/wall|^wal\b|^wal$|^wl\b|partition|masonry|hcb|block ?work/.test(l)) return 'wall';
        if (/stair|staire|\bstep|hand ?rail|handrail|\brail|balust|ramp/.test(l)) return 'stair';
        if (/furn|^fur\b|fern|fixt|sanit|plumb|kitchen|sofa|\bbed|\bcar|cars|people|plant|tree|green|landsc|vehicle|person|equip|appl|lamp|light|elec|tv\b|chair|table/.test(l)) return 'furn';
        if (/col\b|^col|colum|(^|[-_ .])cols?([-_ .]|$)|kolon|pillar|concrete|^con$|struct|beam|shear|bearing/.test(l)) return 'struct';
        if (/roof/.test(l)) return 'roof';
        return (S && S.layerRole(name)) || 'other';      // names in other languages (Mur, Wand, Puerta, Fenster …)
    }
    const DOOR_NAME = /door|^d[-_ ]?\d|^id-?\d|^dr\d|swing|single ?panel|double ?panel|sliding/i;
    const WIN_NAME = /window|^win|^w[-_ ]?\d|casement|glaz|mullion|louv/i;
    const FURN_NAME = /bed|sofa|chair|table|desk|\bwc\b|^wc|toilet|basin|sink|shower|bath|tub|car\b|^car|tree|plant|people|person|\bman\b|wom|tv|lamp|oven|range|fridge|refrig|kitchen|cabinet|wardrobe|love|dine|din\d|phone|hwb|urinal|bidet|stove|counter|night|bar ?stool|piano|toilet|vanity|cook/i;

    function insertMatrix(ins, blk) {
        let m = M.translate(ins.x || 0, ins.y || 0);
        m = M.mul(m, M.rotate((ins.rotation || 0) * Math.PI / 180));
        m = M.mul(m, M.scale(ins.sx === undefined ? 1 : ins.sx, ins.sy === undefined ? 1 : ins.sy));
        return M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0)));
    }
    const mScale = m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1;

    function blockRole(d, name, layer, memo) {
        const lr = layerRole(layer);
        if (lr === 'door' || lr === 'window') return lr;
        // block names outrank a generic layer: door blocks are often put on FURNITURE
        if (DOOR_NAME.test(name) && !FURN_NAME.test(name)) return 'door';
        if (WIN_NAME.test(name)) return 'window';
        if (FURN_NAME.test(name) || lr === 'furn') return 'furn';
        if (memo[name] !== undefined) return memo[name];
        memo[name] = 'other';
        const blk = d.blocks && d.blocks[name];
        if (!blk) return 'other';
        const cnt = {}; let arcs = 0;
        for (const e of blk.entities || []) {
            if (e.type === 'ARC') arcs++;
            const r = e.type === 'INSERT' ? blockRole(d, e.name, e.layer, memo) : layerRole(e.layer);
            cnt[r] = (cnt[r] || 0) + 1;
        }
        let best = 'other', bn = 0;
        for (const k in cnt) if (k !== 'other' && cnt[k] > bn) { bn = cnt[k]; best = k; }
        if (best === 'other' && arcs && (blk.entities || []).length <= 12) best = 'door';
        memo[name] = best;
        return best;
    }

    // ── 1. Flatten model space ─────────────────────────────────────────
    function flatten(d) {
        const segs = [], arcs = [], texts = [], inserts = [], dims = [], hatches = [], dimGeo = [], memo = {};
        const add = (pts, role, layer, ins, src) => { for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (a.x !== b.x || a.y !== b.y) segs.push({ a, b, role, layer, ins, src }); } };
        const visit = (e, m, depth, inh) => {
            const lay = (!e.layer || e.layer === '0') && inh ? inh.layer : (e.layer || '0');
            const role = inh && (inh.role === 'door' || inh.role === 'window' || inh.role === 'furn') ? inh.role : layerRole(lay);
            const P = (x, y) => M.apply(m, x, y);
            switch (e.type) {
                case 'TEXT': case 'MTEXT': {
                    let t = String(e.text || '').replace(/\\P/g, '\n').replace(/\{\\[^;]*;|\\[A-Za-z][^;]*;|[{}]/g, '').replace(/\s+/g, ' ').trim();
                    if (!t) return;
                    if (STD()) t = STD().words(t, { levels: true });    // titles and room names of other languages
                    const p = P(e.x || 0, e.y || 0);
                    texts.push({ t, x: p.x, y: p.y, h: (e.height || 2.5) * mScale(m), rot: (e.rotation || 0), type: e.type, halign: e.halign, attach: e.attach, layer: lay, src: inh ? inh.src : e, inBlock: depth > 0 });
                    return;
                }
                case 'DIMENSION': {
                    if (depth !== 0 || !(e.measurement > 0)) return;
                    dims.push(e.measurement);
                    if ((e.dimType === 0 || e.dimType === 1) && isFinite(e.x1) && isFinite(e.x2)) {
                        const dx = e.x2 - e.x1, dy = e.y2 - e.y1, r = (e.rotation || 0) * Math.PI / 180;
                        const geo = e.dimType === 1 ? Math.hypot(dx, dy) : Math.abs(dx * Math.cos(r) + dy * Math.sin(r));
                        if (geo > 0) dimGeo.push({ m: e.measurement, geo, x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2 });
                    }
                    return;
                }
                case 'LINE': add([P(e.x1, e.y1), P(e.x2, e.y2)], role, lay, inh ? inh.ins : -1, inh ? inh.src : e); return;
                case 'LWPOLYLINE': case 'POLYLINE': { const pts = Core.polylinePoints(e, 24); add(pts.map(q => P(q.x, q.y)), role, lay, inh ? inh.ins : -1, inh ? inh.src : e); return; }
                case 'ARC': {
                    const pts = Core.arcPoints(e.cx, e.cy, e.r, e.startAngle, e.endAngle, 32).map(q => P(q.x, q.y));
                    add(pts, role, lay, inh ? inh.ins : -1, inh ? inh.src : e);
                    const sw = Core.arcSweep ? Core.arcSweep(e.startAngle, e.endAngle) : ((e.endAngle - e.startAngle + 360) % 360);
                    arcs.push({ c: P(e.cx, e.cy), r: e.r * mScale(m), a: pts[0], b: pts[pts.length - 1], sweep: sw, role, layer: lay, ins: inh ? inh.ins : -1, segFrom: segs.length - pts.length + 1, segTo: segs.length, src: inh ? inh.src : e });
                    return;
                }
                case 'CIRCLE': add(Core.arcPoints(e.cx, e.cy, e.r, 0, 360, 24).map(q => P(q.x, q.y)), role, lay, inh ? inh.ins : -1, inh ? inh.src : e); return;
                case 'ELLIPSE': if (Core.ellipsePoints) add(Core.ellipsePoints(e, 24).map(q => P(q.x, q.y)), role, lay, inh ? inh.ins : -1, inh ? inh.src : e); return;
                case 'SPLINE': if (Core.splinePts) add(Core.splinePts(e).map(q => P(q.x, q.y)), role, lay, inh ? inh.ins : -1, inh ? inh.src : e); return;
                case 'HATCH': { for (const l of e.loops || []) { const pts = Core.polylinePoints({ points: l, isClosed: true }, 16).map(q => P(q.x, q.y)); if (pts.length > 3) hatches.push({ poly: pts, box: bboxOf(pts), pattern: e.pattern || '', solid: !!e.solid, layer: lay }); } return; }
                case 'SOLID': { const p = (e.pts || []).map(q => P(q.x, q.y)); if (p.length > 2) { p.push(p[0]); add(p, role === 'hatch' ? 'struct' : role, lay, inh ? inh.ins : -1, inh ? inh.src : e); } return; }
                case 'INSERT': {
                    const blk = d.blocks && d.blocks[e.name];
                    if (!blk || depth > 3 || /^\*/.test(e.name)) return;
                    const bm = M.mul(m, insertMatrix(e, blk));
                    let r2 = inh && inh.role !== 'other' && inh.role !== 'wall' ? inh.role : blockRole(d, e.name, lay, memo);
                    let ins = inh ? inh.ins : -1;
                    if (depth === 0) { ins = inserts.length; inserts.push({ name: e.name, layer: lay, role: r2, segFrom: segs.length, arcFrom: arcs.length, src: e }); }
                    for (const a of e.attribs || []) if (a.text) texts.push({ t: String(a.text).trim(), x: a.x, y: a.y, h: a.height || 2.5, rot: a.rotation || 0, type: 'TEXT', layer: a.layer || lay, src: e, inBlock: true });
                    for (const c of blk.entities || []) visit(c, bm, depth + 1, { layer: lay, role: r2, ins, src: inh ? inh.src : e });
                    if (depth === 0) { const I = inserts[ins]; I.segTo = segs.length; I.arcTo = arcs.length; }
                    return;
                }
                default: return;
            }
        };
        const I = M.identity();
        for (const e of d.entities || []) if ((e.space || 'model') === 'model') visit(e, I, 0, null);
        return { segs, arcs, texts, inserts, dims, hatches, dimGeo };
    }

    // ── 2. Units ───────────────────────────────────────────────────────
    function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
    function detectUnits(g, pref) {
        if (pref === 'mm') return { k: 0.001, name: 'mm', how: 'chosen' };
        if (pref === 'cm') return { k: 0.01, name: 'cm', how: 'chosen' };
        if (pref === 'm') return { k: 1, name: 'm', how: 'chosen' };
        if (pref === 'in') return { k: 0.0254, name: 'in', how: 'chosen' };
        if (pref === 'ft') return { k: 0.3048, name: 'ft', how: 'chosen' };
        if (g.imp) return g.imp;                 // inch / foot drawing (file units or feet-inch dimensions)
        const leaf = g.arcs.filter(a => a.role === 'door' && a.sweep > 25 && a.sweep < 120).map(a => a.r);
        const dw = median(leaf);
        if (dw) {
            if (dw > 45 && dw < 160) return { k: 0.01, name: 'cm', how: 'door leaves ≈ ' + Math.round(dw) + ' units' };
            if (dw > 450 && dw < 1600) return { k: 0.001, name: 'mm', how: 'door leaves ≈ ' + Math.round(dw) + ' units' };
            if (dw > 0.45 && dw < 1.6) return { k: 1, name: 'm', how: 'door leaves ≈ ' + dw.toFixed(2) + ' units' };
        }
        const dm = median(g.dims.filter(v => v > 0));
        // A drawing whose dimensions are written in another unit than it is drawn in (drawn in metres, dimensioned in cm:
        // DIMLFAC 100). The written value over the measured length gives the factor; the drawing unit is the written unit times it.
        if (dm && g.dimGeo && g.dimGeo.length >= 5) {
            const f = median(g.dimGeo.map(q => q.m / q.geo)), F = [10, 100, 1000, 0.1, 0.01, 0.001].find(v => Math.abs(f / v - 1) < 0.03);
            if (F) {
                const shown = dm < 6 ? 1 : dm < 450 ? 0.01 : 0.001, k = shown * F, nm = Math.abs(k - 1) < 1e-9 ? 'm' : Math.abs(k - 0.01) < 1e-9 ? 'cm' : Math.abs(k - 0.001) < 1e-9 ? 'mm' : null;
                if (nm) return { k: nm === 'm' ? 1 : nm === 'cm' ? 0.01 : 0.001, name: nm, how: 'dimensions written x ' + F + ' of the drawn length', dimF: F };
            }
        }
        // few dimensions to go by (a services drawing with the plans in blocks): the unit the file itself states is the better guide
        if (g.dims.filter(v => v > 0).length < 20 && (g.fileUnits === 4 || g.fileUnits === 5 || g.fileUnits === 6)) { const nm = g.fileUnits === 4 ? 'mm' : g.fileUnits === 5 ? 'cm' : 'm'; return { k: nm === 'mm' ? 0.001 : nm === 'cm' ? 0.01 : 1, name: nm, how: 'file units (too few dimensions to tell)' }; }
        if (dm) {
            if (dm < 6) return { k: 1, name: 'm', how: 'dimension values ≈ ' + dm.toFixed(2) };
            if (dm < 450) return { k: 0.01, name: 'cm', how: 'dimension values ≈ ' + Math.round(dm) };
            return { k: 0.001, name: 'mm', how: 'dimension values ≈ ' + Math.round(dm) };
        }
        return { k: 0.01, name: 'cm', how: 'assumed (usual for Ethiopian drawings)' };
    }

    // ── 3. Plans, titles, floors ───────────────────────────────────────
    const ORD = { ground: 0, basement: -1, first: 1, second: 2, third: 3, fourth: 4, fifth: 5, sixth: 6, seventh: 7, eighth: 8, ninth: 9, tenth: 10, eleventh: 11, twelfth: 12 };
    const VIEW_TITLE = /(PLAN|ELEVATION|SECTION|DETAIL)\b/i;
    function isPlanTitle(t) {
        if (!/PLAN\b/i.test(t) || t.length > 70) return false;
        if (/\b(LEGENDS?|NOTES?|KEY ?NOTES?|SCHEDULES?|SYMBOLS?|ABBREVIATIONS?|TAGS?)\b/i.test(t)) return false;      // FLOOR PLAN LEGEND, FLOOR PLAN GENERAL NOTES
        if (/\b(SITE|LOCATION|KEY|FOUNDATION|FOOTING|COLUMN|BEAM|SLAB|FRAMING|ELECTRICAL|LIGHTING|POWER|PLUMBING|SANITARY|DRAINAGE|SEWER|WATER|REINFORCEMENT|SEPTIC|FURNITURE LAYOUT|CEILING)\b/i.test(t)) return false;
        if (/^\s*ROOF\b|\bROOF (TOP )?PLAN\b/i.test(t) && !/TERRACE/i.test(t)) return false;
        return /FLOOR|FL\.|STOREY|LEVEL|BASEMENT|MEZZ|GROUND|TERRACE|TYPICAL|^\s*PLAN\b|\bPLAN\s*(SC|SCALE|1:)/i.test(t);
    }
    function floorsOf(t) {
        const s = t.toUpperCase().replace(/SCALE.*$|SC\.?\s*1:.*$/, '');
        let m = /\(\s*[X×]\s*(\d+)\s*\)|\b(\d+)\s*(?:FLOORS|STOREYS|TIMES)\b|[X×]\s*(\d+)\b/.exec(s);
        if (m) return { n: +(m[1] || m[2] || m[3]), how: 'from title' };
        const nums = [];
        const re = /\b(\d{1,2})\s*(?:ST|ND|RD|TH)\b|\b(GROUND|BASEMENT|FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH|TWELFTH)\b/g;
        let q; while ((q = re.exec(s))) nums.push({ v: q[1] ? +q[1] : ORD[q[2].toLowerCase()], at: q.index, end: re.lastIndex });
        if (nums.length >= 2) {
            const between = s.slice(nums[0].end, nums[1].at);
            if (/-|–|TO|THRU|THROUGH/.test(between) && nums.length === 2) return { n: Math.max(1, nums[1].v - nums[0].v + 1), how: 'floors ' + nums[0].v + '–' + nums[1].v };
            return { n: new Set(nums.map(x => x.v)).size, how: nums.length + ' floors listed' };
        }
        if (/TYPICAL/.test(s)) return { n: 1, how: 'typical – number of floors not in the title', unsure: true };
        return { n: 1, how: '' };
    }

    // ── geometry helpers ───────────────────────────────────────────────
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function distToSeg(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        let t = L2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    }
    function polyPerimeter(p) { let s = 0; for (let i = 0; i < p.length; i++) s += dist(p[i], p[(i + 1) % p.length]); return s; }
    function distToPoly(p, poly) { let m = Infinity; for (let i = 0; i < poly.length; i++) m = Math.min(m, distToSeg(p, poly[i], poly[(i + 1) % poly.length])); return m; }
    function bboxOf(pts) { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return { minX: x0, minY: y0, maxX: x1, maxY: y1 }; }
    const inBox = (b, x, y) => x >= b.minX && x <= b.maxX && y >= b.minY && y <= b.maxY;

    /** Planar face graph of segments (split at crossings, small gaps closed). Returns bounded faces. */
    function faceGraph(list, gap) {
        const segs = [];
        for (const s of list) {
            const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L = Math.hypot(dx, dy);
            if (!L) continue;
            const ex = gap && s.ext !== false ? gap / L : 0;
            segs.push([{ x: s.a.x - dx * ex, y: s.a.y - dy * ex }, { x: s.b.x + dx * ex, y: s.b.y + dy * ex }]);
        }
        if (!segs.length) return { faces: [], locate: () => null };
        const bb = bboxOf(segs.flat());
        const size = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) || 1;
        const tol = Math.max(size * 1e-7, (gap || 0) * 0.15);
        const n = segs.length, cells = Math.max(8, Math.min(400, Math.ceil(Math.sqrt(n) * 1.5)));
        const cw = (bb.maxX - bb.minX) / cells || 1, ch = (bb.maxY - bb.minY) / cells || 1;
        const grid = new Map();
        segs.forEach((s, i) => {
            const x0 = Math.floor((Math.min(s[0].x, s[1].x) - bb.minX) / cw), x1 = Math.floor((Math.max(s[0].x, s[1].x) - bb.minX) / cw);
            const y0 = Math.floor((Math.min(s[0].y, s[1].y) - bb.minY) / ch), y1 = Math.floor((Math.max(s[0].y, s[1].y) - bb.minY) / ch);
            for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 100003 + y; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
        });
        const params = segs.map(() => [0, 1]);
        const tested = new Set();
        grid.forEach(l => {
            for (let p = 0; p < l.length; p++) for (let q = p + 1; q < l.length; q++) {
                const i = l[p], j = l[q], key = i < j ? i * n + j : j * n + i;
                if (tested.has(key)) continue; tested.add(key);
                const ip = Core.segIntersect(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
                if (ip) { params[i].push(Math.max(0, Math.min(1, ip.t))); params[j].push(Math.max(0, Math.min(1, ip.u))); }
            }
        });
        const nodes = [], nodeMap = new Map(), qk = 1 / (tol * 4);
        const nodeOf = p => {
            const kx = Math.round(p.x * qk), ky = Math.round(p.y * qk);
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const id = nodeMap.get((kx + dx) + ',' + (ky + dy)); if (id !== undefined) return id; }
            const id = nodes.length; nodes.push({ x: p.x, y: p.y, out: [] }); nodeMap.set(kx + ',' + ky, id); return id;
        };
        const edges = [], seen = new Set();
        segs.forEach((s, i) => {
            const ts = [...new Set(params[i].map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
            for (let k = 0; k < ts.length - 1; k++) {
                const P = t => ({ x: s[0].x + (s[1].x - s[0].x) * t, y: s[0].y + (s[1].y - s[0].y) * t });
                const u = nodeOf(P(ts[k])), v = nodeOf(P(ts[k + 1]));
                if (u === v) continue;
                const key = u < v ? u + '_' + v : v + '_' + u;
                if (seen.has(key)) continue; seen.add(key);
                edges.push({ from: u, to: v, twin: edges.length + 1 }, { from: v, to: u, twin: edges.length });
            }
        });
        edges.forEach((e, idx) => { const a = nodes[e.from], b = nodes[e.to]; e.ang = Math.atan2(b.y - a.y, b.x - a.x); a.out.push(idx); });
        nodes.forEach(nd => nd.out.sort((a, b) => edges[a].ang - edges[b].ang));
        const next = ei => { const e = edges[ei], v = nodes[e.to], k = v.out.indexOf(e.twin); return v.out[(k - 1 + v.out.length) % v.out.length]; };
        const used = new Uint8Array(edges.length), faces = [];
        for (let s = 0; s < edges.length; s++) {
            if (used[s]) continue;
            const poly = []; let ei = s, guard = 0;
            do { used[ei] = 1; poly.push(nodes[edges[ei].from]); ei = next(ei); if (++guard > edges.length + 2) break; } while (ei !== s);
            if (poly.length < 3) continue;
            const clean = cleanPoly(poly.map(p => ({ x: p.x, y: p.y })), tol);
            if (clean.length < 3) continue;
            const area = Core.polygonArea(clean);
            if (area > 0) faces.push({ poly: clean, area, box: bboxOf(clean) });
        }
        faces.sort((a, b) => a.area - b.area);
        const locate = (p, maxArea) => {
            for (const f of faces) { if (maxArea && f.area > maxArea) break; if (inBox(f.box, p.x, p.y) && Core.pointInPolygon(p.x, p.y, f.poly)) return f; }
            return null;
        };
        return { faces, locate };
    }
    /** Remove back-and-forth spikes (dangling ends) and collinear points. */
    function cleanPoly(p, tol) {
        let changed = true;
        while (changed && p.length > 3) {
            changed = false;
            for (let i = 0; i < p.length && p.length > 3; i++) {
                const a = p[(i - 1 + p.length) % p.length], b = p[i], c = p[(i + 1) % p.length];
                if (Math.hypot(a.x - c.x, a.y - c.y) <= tol * 4) { p.splice(i, 1); p.splice(i % p.length, 1); changed = true; break; }
                const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
                const L = Math.hypot(c.x - a.x, c.y - a.y) || 1;
                if (Math.abs(cross) / L <= tol * 2) { p.splice(i, 1); changed = true; break; }
            }
        }
        return p;
    }

    // ── room names ─────────────────────────────────────────────────────
    const ROOM_RX = /(bed\s*r|\bbed\b|living|salon|sitting|family|kitchen|kitch|pantry|toilet|\bw\.?\s*c\b|bath|shower|lavat|laundry|wash\s*r|dining|dinning|dinnng|store|storage|corridor|passage|balcony|terrace|veranda|porch|shop|office|lobby|hall\b|foyer|entrance|reception|guest|maid|guard|stair|lift|elevator|dress|drassing|closet|study|library|garage|parking|meeting|conference|class\s*room|classroom|cafe|caf[eé]teria|restaurant|bar\b|gym|prayer|server|utility|service|mechanical|vault|display|show\s*room|studio|nursery|play|waiting|clinic|ward|\blab\b|laborat|room\b|rm\.?\b)/i;
    const MIN_ROOM = { wet: 1.2, kitchen: 2.5, dry: 4, circ: 1.5, ext: 1, stair: 1.5, park: 8 };
    const OPEN_PLAN = /living|salon|sitting|family|dining|dinning|dinnng|lobby|hall\b|corridor|passage|foyer|reception|open\s*(m\.?\s*)?kitchen|circulation|waiting|verand/i;
    const NOT_ROOM = /\bPLAN\b|SCALE|ELEVATION|SECTION|DETAIL|LEVEL\s*[@+±]|@\s*[+±]|TOTAL\s*AREA|\b(ONE|TWO|THREE|FOUR|FIVE)\s*BED\s*R(OO)?M\b.*(TYPE|AREA\s*=)|\bTYPE\s*\d|\bAPARTMENT\b|\bUNIT\b\s*\d|^[\d\s.,+\-±@]+$|FIRE\s*EXIT|STAIR\s*CASE\s*FOR|LEGEND|NOTE|SEPTIC|GATE|SITE|NORTH/i;
    function roomType(t) {
        const s = t.toLowerCase();
        if (/toilet|\bw\.?\s*c\b|bath|shower|lavat|laundry|wash\s*r|ablution|urinal/.test(s)) return 'wet';
        if (/kitchen|kitch|pantry/.test(s)) return 'kitchen';
        if (/balcony|terrace|veranda|porch|deck/.test(s)) return 'ext';
        if (/stair|lift|elevator/.test(s)) return 'stair';
        if (/corridor|passage|lobby|hall\b|foyer|entrance|reception|circulation|waiting/.test(s)) return 'circ';
        if (/garage|parking/.test(s)) return 'park';
        return 'dry';
    }
    function areaOf(t) {
        const m = /(?:\bA\s*=|AREA\s*[=:]?)\s*(\d+(?:[.,]\d+)?)|(\d+(?:[.,]\d+)?)\s*(?:m2|m²|sq\.?\s*m|sqm|m\^2)/i.exec(t);
        return m ? parseFloat((m[1] || m[2]).replace(',', '.')) : null;
    }
    function finishOf(t) {
        const s = t.toLowerCase();
        if (/pvc|plastic|vinyl/.test(s)) return 'PVC floor tile';
        if (/terrazz/.test(s)) return 'Terrazzo tile';
        if (/marble/.test(s)) return 'Marble';
        if (/granite/.test(s)) return 'Granite';
        if (/parquet|wood|timber|laminat/.test(s)) return 'Parquet / wood';
        if (/porcelain/.test(s)) return 'Porcelain tile';
        if (/epoxy/.test(s)) return 'Epoxy floor';
        if (/carpet/.test(s)) return 'Carpet';
        if (/screed|cement\s*(finish|floor)/.test(s)) return 'Cement screed';
        if (/ceramic|cermic|tile/.test(s)) return 'Ceramic floor tile';
        return null;
    }
    const cleanName = t => t.replace(/\(?\s*(?<![a-z])(f\.?\s*f\.?|ff\.?)(?![a-z])\s*\)?/ig, ' ').replace(/(?:\bA\s*=|AREA\s*[=:]?)\s*\d+(?:[.,]\d+)?\s*(m2|m²|sq\.?\s*m\.?|sqm)?/ig, '').replace(/\b(ceramic|cermic|pvc|plastic|terrazzo|marble|granite|parquet|porcelain|epoxy|carpet)\s*(wall\s*)?(tiles?|floor)?\b\.?/ig, '').replace(/[()]/g, ' ').replace(/\s+/g, ' ').trim();

    /** Text centre (insertion point → middle of the text box). */
    function textCentre(t) {
        const w = 0.55 * t.h * Math.min(t.t.length, 30), hh = t.h;
        let dx = w / 2, dy = hh / 2;
        if (t.type === 'MTEXT') { const a = t.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3); dx = w / 2 - col * w / 2; dy = -hh / 2 + row * hh / 2; }
        else if (t.halign === 1 || t.halign === 4) dx = 0; else if (t.halign === 2) dx = -w / 2;
        const r = (t.rot || 0) * Math.PI / 180;
        return { x: t.x + dx * Math.cos(r) - dy * Math.sin(r), y: t.y + dx * Math.sin(r) + dy * Math.cos(r) };
    }

    // ── 4–6. Analyse one plan ──────────────────────────────────────────
    const WALL_ROLES = new Set(['wall']);
    function analysePlan(g, plan, k, opts) {
        const box = plan.box, inb = (p) => inBox(box, p.x, p.y);
        const segs = g.segs.filter(s => inb(s.a) || inb(s.b));
        const wallLen = segs.filter(s => WALL_ROLES.has(s.role)).reduce((t, s) => t + dist(s.a, s.b), 0) * k;
        const useWallLayer = wallLen > 15;
        // One plan of a set drawn on another layer (the walls of a typical floor on an elevation layer): the wall layer holds
        // little here while that layer holds the walls, so it is read as walls in this plan as well.
        const elevLen = segs.filter(s => s.role === 'elev').reduce((t, s) => t + dist(s.a, s.b), 0) * k;
        const mixed = useWallLayer && elevLen > 60 && wallLen < 0.4 * elevLen;
        // Without a wall layer, offices often draw plan walls on "ELE.1"-type or unnamed layers.
        const wallish = s => useWallLayer ? (s.role === 'wall' || (mixed && s.role === 'elev')) : (s.role === 'other' || s.role === 'wall' || s.role === 'struct' || s.role === 'elev');
        const issues = [];
        if (!useWallLayer) issues.push('No wall layer in “' + plan.title + '” – walls found from parallel lines on all layers');
        if (mixed) issues.push('“' + plan.title + '” has its walls on an elevation layer as well as the wall layer: both are read as walls');

        // ── walls: parallel pairs ──
        const minT = 0.075 / k, maxT = 0.32 / k, minLen = 0.25 / k;
        const cand = [];
        for (const s of segs) {
            if (!wallish(s)) continue;
            const dx = s.b.x - s.a.x, dy = s.b.y - s.a.y, L = Math.hypot(dx, dy);
            if (L < minLen) continue;
            let ang = Math.atan2(dy, dx); if (ang < 0) ang += Math.PI; if (ang >= Math.PI) ang -= Math.PI;
            const ux = Math.cos(ang), uy = Math.sin(ang), nx = -uy, ny = ux;
            const t0 = s.a.x * ux + s.a.y * uy, t1 = s.b.x * ux + s.b.y * uy;
            cand.push({ s, ang, ux, uy, nx, ny, rho: s.a.x * nx + s.a.y * ny, lo: Math.min(t0, t1), hi: Math.max(t0, t1) });
        }
        const buckets = new Map(), BW = Math.PI / 360; // 0.5°
        for (const c of cand) { const b = Math.round(c.ang / BW) % 360; let l = buckets.get(b); if (!l) buckets.set(b, l = []); l.push(c); }
        const pieces = [];
        for (const [b, list] of buckets) {
            const pool = list.concat(buckets.get((b + 1) % 360) || []);
            pool.sort((p, q) => p.rho - q.rho);
            for (const c of list) {
                // nearest partner on each side, per overlapping portion
                const partners = [];
                for (const o of pool) {
                    if (o === c) continue;
                    const dr = Math.abs(o.rho - c.rho);
                    if (dr < minT || dr > maxT) continue;
                    const lo = Math.max(c.lo, o.lo), hi = Math.min(c.hi, o.hi);
                    if (hi - lo < minLen) continue;
                    partners.push({ o, dr, lo, hi, side: Math.sign(o.rho - c.rho) });
                }
                partners.sort((p, q) => p.dr - q.dr);
                const covered = { '1': [], '-1': [] };
                for (const p of partners) {
                    // portion of [lo,hi] not yet covered on this side by a nearer partner
                    let parts = [[p.lo, p.hi]];
                    for (const [a, z] of covered[p.side]) parts = parts.flatMap(([x, y]) => (z <= x || a >= y) ? [[x, y]] : [[x, Math.max(x, a)], [Math.min(y, z), y]].filter(([u, v]) => v - u > 1e-9));
                    covered[p.side].push([p.lo, p.hi]);
                    for (const [x, y] of parts) if (y - x >= minLen && (p.side > 0 || p.o.s.role !== c.s.role || true)) {
                        if (p.side < 0) continue; // record each pair once (from the lower line)
                        pieces.push({ ang: c.ang, ux: c.ux, uy: c.uy, nx: c.nx, ny: c.ny, rho: c.rho + p.dr / 2, lo: x, hi: y, t: p.dr, rc: c.s.role === 'struct' && p.o.s.role === 'struct' });
                    }
                }
            }
        }
        // merge collinear pieces of the same thickness
        const walls = [];
        const keyOf = p => Math.round(p.ang / BW) + '|' + Math.round(p.rho * k * 50) + '|' + Math.round(p.t * k * 100 / 2.5) + (p.rc ? '|rc' : '');
        const byKey = new Map();
        for (const p of pieces) { const kk = keyOf(p); let l = byKey.get(kk); if (!l) byKey.set(kk, l = []); l.push(p); }
        for (const l of byKey.values()) {
            l.sort((a, b) => a.lo - b.lo);
            let cur = null;
            for (const p of l) {
                if (cur && p.lo <= cur.hi + 0.02 / k) { cur.hi = Math.max(cur.hi, p.hi); continue; }
                if (cur) walls.push(cur);
                cur = Object.assign({}, p);
            }
            if (cur) walls.push(cur);
        }
        for (const w of walls) {
            w.len = (w.hi - w.lo) * k; w.tm = w.t * k;
            w.mid = { x: w.ux * (w.lo + w.hi) / 2 + w.nx * w.rho, y: w.uy * (w.lo + w.hi) / 2 + w.ny * w.rho };
            w.a = { x: w.ux * w.lo + w.nx * w.rho, y: w.uy * w.lo + w.ny * w.rho };
            w.b = { x: w.ux * w.hi + w.nx * w.rho, y: w.uy * w.hi + w.ny * w.rho };
            w.cls = w.tm < 0.125 ? 10 : w.tm < 0.175 ? 15 : 20;
        }
        // A wall drawn with plaster lines (4 parallel lines) yields an inner and an outer pair on
        // the same wall: keep the thickest piece, cut the overlapping parts of the others.
        const dedup = [];
        walls.sort((a, b) => b.t - a.t || (b.hi - b.lo) - (a.hi - a.lo));
        for (const w of walls) {
            let parts = [[w.lo, w.hi]];
            for (const o of dedup) {
                if (Math.abs(o.ang - w.ang) > Math.PI / 180 && Math.abs(Math.abs(o.ang - w.ang) - Math.PI) > Math.PI / 180) continue;
                if (Math.abs(o.rho - w.rho) > (o.t + w.t) / 2 * 0.95) continue;   // bands do not overlap
                parts = parts.flatMap(([x, y]) => (o.hi <= x || o.lo >= y) ? [[x, y]] : [[x, Math.max(x, o.lo)], [Math.min(y, o.hi), y]].filter(([u, v]) => v - u > 1e-9));
            }
            for (const [x, y] of parts) {
                const n2 = Object.assign({}, w, { lo: x, hi: y });
                n2.len = (y - x) * k;
                n2.mid = { x: w.ux * (x + y) / 2 + w.nx * w.rho, y: w.uy * (x + y) / 2 + w.ny * w.rho };
                n2.a = { x: w.ux * x + w.nx * w.rho, y: w.uy * x + w.ny * w.rho };
                n2.b = { x: w.ux * y + w.nx * w.rho, y: w.uy * y + w.ny * w.rho };
                dedup.push(n2);
            }
        }
        let wallsOk = dedup.filter(w => w.len >= Math.max(0.4, 1.5 * w.tm)), frameCount = 0;
        const sameLine = (a, b) => Math.abs(a.ang - b.ang) < Math.PI / 180 || Math.abs(Math.abs(a.ang - b.ang) - Math.PI) < Math.PI / 180;
        // window frames / glazing drawn inside a wall opening look like a thin wall in the band of the
        // thicker wall either side: they are windows, not walls (the gap logic then finds the window)
        const touch = 0.15 / k;
        const isFrame = w => {
            const host = wallsOk.filter(o => o !== w && o.t >= w.t + 0.025 / k && sameLine(o, w) && Math.abs(o.rho - w.rho) <= (o.t - w.t) / 2 + 0.02 / k);
            const atLo = host.some(o => Math.abs(o.hi - w.lo) <= touch), atHi = host.some(o => Math.abs(o.lo - w.hi) <= touch);
            return (atLo && atHi) || ((atLo || atHi) && w.tm <= 0.135 && w.len <= 4);
        };
        const frames = new Set(wallsOk.filter(isFrame));
        // stair treads: three or more equally spaced parallel lines 22-34 cm apart read as a run of "walls"
        const treads = new Set();
        const tc = wallsOk.filter(w => w.tm >= 0.22 && w.tm <= 0.34 && w.len <= 2.2);
        for (const w of tc) {
            const run = tc.filter(o => sameLine(o, w) && Math.abs(o.len - w.len) <= 0.2 * w.len && Math.min(o.hi, w.hi) - Math.max(o.lo, w.lo) > 0.5 * w.len && Math.abs(o.tm - w.tm) <= 0.03);
            const rh = run.map(o => o.rho).sort((a, b) => a - b);
            let chain = 1;
            for (let i = 1; i < rh.length; i++) { const d2 = Math.abs(rh[i] - rh[i - 1]); if (Math.abs(d2 - w.t) <= w.t * 0.3) chain++; }
            if (chain >= 2) run.forEach(o => treads.add(o));
        }
        wallsOk = wallsOk.filter(w => !frames.has(w) && !treads.has(w));

        // ── openings: gaps between collinear wall pieces (doors, windows, plain openings) ──
        // A gap is bridged (centre line + jamb caps) so rooms close; it must hold something in the
        // wall band (frame, glass, sill, door) unless it is door-sized, so aligned walls across an
        // open room are not joined.
        const gaps = [];
        {
            const groups = [];
            const sorted = wallsOk.slice().sort((a, b) => a.ang - b.ang || a.rho - b.rho);
            for (const w of sorted) {
                let gr = groups.find(G => Math.abs(G.ang - w.ang) < Math.PI / 180 && Math.abs(G.rho - w.rho) * k < 0.035 && G.cls === w.cls);
                if (!gr) groups.push(gr = { ang: w.ang, rho: w.rho, cls: w.cls, list: [] });
                gr.list.push(w);
            }
            const bandSegs = segs.filter(s => s.role !== 'dim' && s.role !== 'text' && s.role !== 'hatch' && s.role !== 'furn' && s.role !== 'axis' && s.role !== 'note');
            for (const G of groups) {
                G.list.sort((a, b) => a.lo - b.lo);
                for (let i = 0; i + 1 < G.list.length; i++) {
                    const A = G.list[i], B = G.list[i + 1];
                    const gap = (B.lo - A.hi) * k;
                    if (gap < 0.3 || gap > 6.5) continue;
                    const t = Math.max(A.t, B.t), rho = (A.rho + B.rho) / 2;
                    const P = (u, v) => ({ x: A.ux * u + A.nx * v, y: A.uy * u + A.ny * v });
                    const lo = A.hi, hi = B.lo;
                    const inBand = q => { const u = q.x * A.ux + q.y * A.uy, v = q.x * A.nx + q.y * A.ny; return u > lo + 0.02 / k && u < hi - 0.02 / k && Math.abs(v - rho) <= t * 0.75; };
                    let marks = 0, win = 0;
                    for (const s of bandSegs) {
                        const mid = { x: (s.a.x + s.b.x) / 2, y: (s.a.y + s.b.y) / 2 };
                        if (!inBand(mid)) continue;
                        if (dist(s.a, s.b) * k < 0.08) continue;
                        marks++; if (s.role === 'window') win++;
                    }
                    if (!marks && gap > 1.25) continue;
                    gaps.push({ w: Math.round(gap * 20) / 20, a: P(lo, rho), b: P(hi, rho), mid: P((lo + hi) / 2, rho), t, ux: A.ux, uy: A.uy, nx: A.nx, ny: A.ny, cls: G.cls, marks, win, capA: [P(lo, rho - t / 2), P(lo, rho + t / 2)], capB: [P(hi, rho - t / 2), P(hi, rho + t / 2)] });
                }
            }
        }

        // ── doors ──
        const doors = [];
        // door swings: 90° is usual, some offices draw the leaf at 30–45°; a short swing arc in a
        // "window" block is also a door (casement windows are not drawn with swings in plan here)
        const doorArcs = g.arcs.filter(a => inb(a.c) && a.r * k > 0.45 && a.r * k < 1.35 && (
            (a.role === 'door' && a.sweep >= 25 && a.sweep <= 120) || (a.role === 'window' && a.sweep >= 25 && a.sweep <= 60) ||
            (a.role === 'window' && a.sweep > 60 && a.sweep <= 120 && a.r * k >= 0.6)));   // a 90° leaf ≥ 60 cm is a door, casement leaves are smaller
        const usedArc = new Set();
        const leafSegs = segs.filter(s => s.role === 'door');
        const closedEnd = (a) => {
            const touches = q => leafSegs.some(s => (dist(s.a, a.c) < a.r * 0.08 && dist(s.b, q) < a.r * 0.08) || (dist(s.b, a.c) < a.r * 0.08 && dist(s.a, q) < a.r * 0.08));
            const ta = touches(a.a), tb = touches(a.b);
            if (ta && !tb) return a.b; if (tb && !ta) return a.a;
            // the closed leaf lies along the wall: the end nearer to a wall line end (jamb)
            const near = q => { let m = Infinity; for (const w of wallsOk) { m = Math.min(m, dist(q, w.a), dist(q, w.b)); } return m; };
            return near(a.a) <= near(a.b) ? a.a : a.b;
        };
        for (let i = 0; i < doorArcs.length; i++) {
            if (usedArc.has(i)) continue;
            const a = doorArcs[i];
            usedArc.add(i);
            let pair = -1;
            for (let j = i + 1; j < doorArcs.length; j++) {
                if (usedArc.has(j)) continue;
                const b = doorArcs[j];
                if (Math.abs(b.r - a.r) > a.r * 0.35) continue;
                const dc = dist(a.c, b.c);
                if (dc > (a.r + b.r) * 0.85 && dc < (a.r + b.r) * 1.15 && (a.ins < 0 || a.ins === b.ins || true)) { pair = j; break; }
            }
            const ca = closedEnd(a);
            if (pair >= 0) {
                usedArc.add(pair);
                const b = doorArcs[pair];
                doors.push({ w: (a.r + b.r) * k, double: true, p1: a.c, p2: b.c, mid: { x: (a.c.x + b.c.x) / 2, y: (a.c.y + b.c.y) / 2 }, arcs: [a, b], src: a.src });
            } else doors.push({ w: a.r * k, double: false, p1: a.c, p2: ca, mid: { x: (a.c.x + ca.x) / 2, y: (a.c.y + ca.y) / 2 }, arcs: [a], src: a.src });
        }
        // sliding / symbol doors without swing arcs: door blocks with no arc
        for (const ins of g.inserts) {
            if (ins.role !== 'door' || ins.arcTo > ins.arcFrom) continue;
            const ss = g.segs.slice(ins.segFrom, ins.segTo); if (!ss.length) continue;
            const bb = bboxOf(ss.flatMap(s => [s.a, s.b]));
            const c = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
            if (!inb(c)) continue;
            const W = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) * k;
            if (W < 0.5 || W > 4) continue;
            const horiz = bb.maxX - bb.minX >= bb.maxY - bb.minY;
            const p1 = horiz ? { x: bb.minX, y: c.y } : { x: c.x, y: bb.minY }, p2 = horiz ? { x: bb.maxX, y: c.y } : { x: c.x, y: bb.maxY };
            doors.push({ w: W, double: false, sliding: true, p1, p2, mid: c, arcs: [], src: ins.src });
        }
        for (const dd of doors) dd.w = Math.round(dd.w * 20) / 20;

        // ── windows ──
        const winSegs = segs.filter(s => s.role === 'window');
        const windows = [];
        // window blocks: one window each
        const winIns = new Set();
        for (const ins of g.inserts) {
            if (ins.role !== 'window') continue;
            const ss = g.segs.slice(ins.segFrom, ins.segTo); if (!ss.length) continue;
            const bb = bboxOf(ss.flatMap(s => [s.a, s.b]));
            const c = { x: (bb.minX + bb.maxX) / 2, y: (bb.minY + bb.maxY) / 2 };
            if (!inb(c)) continue;
            winIns.add(g.inserts.indexOf(ins));
            const L = Math.max(bb.maxX - bb.minX, bb.maxY - bb.minY) * k, S = Math.min(bb.maxX - bb.minX, bb.maxY - bb.minY) * k;
            if (L < 0.3 || L > 8 || S > 0.6) continue;
            const horiz = bb.maxX - bb.minX >= bb.maxY - bb.minY;
            windows.push({ w: Math.round(L * 20) / 20, mid: c, p1: horiz ? { x: bb.minX, y: c.y } : { x: c.x, y: bb.minY }, p2: horiz ? { x: bb.maxX, y: c.y } : { x: c.x, y: bb.maxY }, src: ins.src });
        }
        // loose window lines: cluster
        const loose = winSegs.filter(s => s.ins < 0 || !winIns.has(s.ins));
        if (loose.length) {
            const par = loose.map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
            const pad = 0.04 / k, cell = 0.6 / k, grid = new Map();
            loose.forEach((s, i) => {
                const b = { minX: Math.min(s.a.x, s.b.x) - pad, maxX: Math.max(s.a.x, s.b.x) + pad, minY: Math.min(s.a.y, s.b.y) - pad, maxY: Math.max(s.a.y, s.b.y) + pad };
                s._b = b;
                for (let x = Math.floor(b.minX / cell); x <= Math.floor(b.maxX / cell); x++) for (let y = Math.floor(b.minY / cell); y <= Math.floor(b.maxY / cell); y++) {
                    const kk = x + ',' + y; let l = grid.get(kk); if (!l) grid.set(kk, l = []);
                    for (const j of l) { const o = loose[j]._b; if (o.minX <= b.maxX && o.maxX >= b.minX && o.minY <= b.maxY && o.maxY >= b.minY) par[find(i)] = find(j); }
                    l.push(i);
                }
            });
            const groups = new Map();
            loose.forEach((s, i) => { const r = find(i); let l = groups.get(r); if (!l) groups.set(r, l = []); l.push(s); });
            for (const l of groups.values()) {
                let best = l[0]; for (const s of l) if (dist(s.a, s.b) > dist(best.a, best.b)) best = s;
                const L0 = dist(best.a, best.b); if (!L0) continue;
                const ux = (best.b.x - best.a.x) / L0, uy = (best.b.y - best.a.y) / L0;
                let lo = Infinity, hi = -Infinity, so = Infinity, sh = -Infinity;
                for (const s of l) for (const p of [s.a, s.b]) { const u = p.x * ux + p.y * uy, v = -p.x * uy + p.y * ux; lo = Math.min(lo, u); hi = Math.max(hi, u); so = Math.min(so, v); sh = Math.max(sh, v); }
                const L = (hi - lo) * k, S = (sh - so) * k;
                if (L < 0.35 || L > 9 || S > 0.55 || L < 2 * S) continue;
                const vm = (so + sh) / 2, P = u => ({ x: u * ux - vm * uy, y: u * uy + vm * ux });
                windows.push({ w: Math.round(L * 20) / 20, mid: P((lo + hi) / 2), p1: P(lo), p2: P(hi), src: l[0].src });
            }
        }

        // ── classify wall gaps: door (a door swing / jamb line in it), window, or plain opening ──
        const nearGap = (q, G, slack) => distToSeg(q, G.a, G.b) <= G.t * 0.75 + slack;
        for (const G of gaps) {
            const dd = doors.find(x => nearGap(x.mid, G, 0.15 / k));
            if (dd) { G.kind = 'door'; G.door = dd; continue; }
            const wi = windows.findIndex(x => nearGap(x.mid, G, 0.1 / k));
            if (wi >= 0) { G.kind = 'window'; windows[wi].w = G.w; windows[wi].gap = G; continue; }
            G.kind = G.win ? 'window' : (G.marks >= 2 && G.w >= 0.6) ? 'window' : 'opening';
        }
        // windows found only as wall gaps (frames on unnamed layers)
        for (const G of gaps) if (G.kind === 'window' && !windows.some(x => x.gap === G)) windows.push({ w: G.w, mid: G.mid, p1: G.a, p2: G.b, gap: G, fromGap: true, src: null });

        // ── rooms: face graph ──
        const gap = 0.03 / k;
        const bndA = [];
        for (const s of segs) {
            if (s.role === 'wall' || s.role === 'window' || s.role === 'struct' || ((!useWallLayer || mixed) && wallish(s))) bndA.push({ a: s.a, b: s.b });
        }
        for (const G of gaps) { bndA.push({ a: G.a, b: G.b, ext: false }); bndA.push({ a: G.capA[0], b: G.capA[1] }); bndA.push({ a: G.capB[0], b: G.capB[1] }); }
        for (const dd of doors) bndA.push({ a: dd.p1, b: dd.p2, ext: true });
        for (const dd of doors) if (dd.double) { /* the two leaves meet in the middle: jamb line already spans both */ }
        for (const w of windows) bndA.push({ a: w.p1, b: w.p2 });
        const graphA = faceGraph(bndA, gap);
        let graphB = null;
        const getB = () => {
            if (graphB) return graphB;
            const extra = segs.filter(s => s.role === 'other' && s.ins < 0).map(s => ({ a: s.a, b: s.b }));
            graphB = faceGraph(bndA.concat(extra), gap);
            return graphB;
        };
        const maxRoom = 400 / (k * k), minRoom = 0.6 / (k * k);

        // ── ray rectangle: clear width × length around a label (robust when a face leaks) ──
        // Rays follow the plan's main wall direction; 5 parallel rays per side, median distance.
        let th0 = 0;
        { const hist = {}; for (const w of wallsOk) { const a = Math.round(((w.ang % (Math.PI / 2)) + Math.PI / 2) % (Math.PI / 2) / (Math.PI / 360)); hist[a] = (hist[a] || 0) + w.len; } let bn = 0; for (const a in hist) if (hist[a] > bn) { bn = hist[a]; th0 = +a * Math.PI / 360; } }
        const cu = Math.cos(th0), su = Math.sin(th0);
        const toUV = q => ({ u: q.x * cu + q.y * su, v: -q.x * su + q.y * cu });
        const fromUV = (u, v) => ({ x: u * cu - v * su, y: u * su + v * cu });
        const rayList = bndA.map(s => { const a = toUV(s.a), b = toUV(s.b); return { a, b, minU: Math.min(a.u, b.u), maxU: Math.max(a.u, b.u), minV: Math.min(a.v, b.v), maxV: Math.max(a.v, b.v) }; });
        const maxRay = 30 / k;
        const ray = (u0, v0, du, dv, list) => {
            let best = Infinity;
            for (const s of list || rayList) {
                if (du !== 0) {
                    if (v0 < s.minV || v0 > s.maxV || s.minV === s.maxV) continue;
                    const t = (v0 - s.a.v) / (s.b.v - s.a.v), u = s.a.u + t * (s.b.u - s.a.u), dd = (u - u0) * du;
                    if (dd > 0.02 / k && dd < best) best = dd;
                } else {
                    if (u0 < s.minU || u0 > s.maxU || s.minU === s.maxU) continue;
                    const t = (u0 - s.a.u) / (s.b.u - s.a.u), v = s.a.v + t * (s.b.v - s.a.v), dd = (v - v0) * dv;
                    if (dd > 0.02 / k && dd < best) best = dd;
                }
            }
            return best < maxRay ? best : Infinity;
        };
        const med = a => { const f = a.filter(isFinite).sort((x, y) => x - y); return f.length >= 3 ? f[Math.floor(f.length / 2)] : Infinity; };
        const rayRect = (p, list) => {
            const q = toUV(p), off = [-0.5, -0.25, 0, 0.25, 0.5].map(x => x / k);
            const R = med(off.map(o => ray(q.u, q.v + o, 1, 0, list))), Lf = med(off.map(o => ray(q.u, q.v + o, -1, 0, list)));
            const Up = med(off.map(o => ray(q.u + o, q.v, 0, 1, list))), Dn = med(off.map(o => ray(q.u + o, q.v, 0, -1, list)));
            if (![R, Lf, Up, Dn].every(isFinite)) return null;
            const u0 = q.u - Lf, u1 = q.u + R, v0 = q.v - Dn, v1 = q.v + Up;
            const A = (u1 - u0) * (v1 - v0) * k * k;
            if (A < 0.6 || A > 250) return null;
            return { u0, u1, v0, v1, area: A, per: 2 * (u1 - u0 + v1 - v0) * k, poly: [fromUV(u0, v0), fromUV(u1, v0), fromUV(u1, v1), fromUV(u0, v1)] };
        };

        // balconies and terraces are closed by handrails / parapets, not walls
        let railList = null;
        const getRail = () => railList || (railList = rayList.concat(segs.filter(s => s.role === 'stair' || s.role === 'other' || /parapet|rail|balust/i.test(s.layer)).map(s => { const a = toUV(s.a), b = toUV(s.b); return { a, b, minU: Math.min(a.u, b.u), maxU: Math.max(a.u, b.u), minV: Math.min(a.v, b.v), maxV: Math.max(a.v, b.v) }; })));

        let anyList = null;   // last resort for balconies: the slab edge may be on any layer
        const getAny = () => anyList || (anyList = segs.filter(s => s.role !== 'dim' && s.role !== 'text' && s.role !== 'axis' && s.role !== 'note').map(s => { const a = toUV(s.a), b = toUV(s.b); return { a, b, minU: Math.min(a.u, b.u), maxU: Math.max(a.u, b.u), minV: Math.min(a.v, b.v), maxV: Math.max(a.v, b.v) }; }));

        // room labels in this plan (grouped with area / finish texts below them)
        const labels = plan.texts;
        const rooms = [];
        const faceOwner = new Map();
        for (const L of labels) {
            const c = textCentre(L);
            const typ = roomType(L.t);
            let f = graphA.locate(c, maxRoom) || graphA.locate({ x: L.x, y: L.y }, maxRoom), how = 'closed boundary';
            const rr = rayRect(c) || rayRect({ x: L.x, y: L.y }) || (typ === 'ext' ? (rayRect(c, getRail()) || rayRect(c, getAny())) : null);
            const leaks = ff => !ff || ff.area < minRoom || (rr && ff.area * k * k > rr.area * 1.5 + 1);
            // a closed outline far too small for this kind of room is a counter / fixture, not the room
            if (f && rr && f.area * k * k < (MIN_ROOM[typ] || 2) && rr.area > f.area * k * k * 1.5) f = null;
            if (leaks(f)) {
                const gb = getB(), f2 = gb.locate(c, maxRoom) || gb.locate({ x: L.x, y: L.y }, maxRoom);
                if (f2 && !leaks(f2)) { f = f2; how = 'closed boundary (furniture-free check)'; } else f = null;
            }
            const room = { name: cleanName(L.t) || L.t, raw: L.t, type: typ, finish: L.finish || null, label: L.area || null, at: c, src: { t: L.t, x: L.x, y: L.y, h: L.h, frame: 'model', ent: L.src }, poly: null, area: 0, per: 0, doors: [], windows: [], floors: plan.floors, plan: plan.title, how };
            if (f) {
                if (faceOwner.has(f)) {
                    const o = faceOwner.get(f);
                    // only open-plan spaces share one floor; a bedroom / toilet / store inside is its own room
                    if (OPEN_PLAN.test(o.raw) && OPEN_PLAN.test(L.t) || !rr) {
                        o.name = o.name + ' + ' + room.name; o.raw += ' / ' + L.t;
                        if ((typ === 'wet') !== (o.type === 'wet')) issues.push('“' + o.name + '” – wet and dry rooms share one boundary; check the door or wall between them');
                        continue;
                    }
                    room.poly = rr.poly; room.area = rr.area; room.per = rr.per; room.rect = rr; room.how = 'clear width × length (inside an open space)';
                    (o.carve = o.carve || []).push(room);
                    rooms.push(room);
                    continue;
                }
                faceOwner.set(f, room);
                room.poly = f.poly; room.area = f.area * k * k; room.per = polyPerimeter(f.poly) * k;
            } else if (rr) {
                room.poly = rr.poly; room.area = rr.area; room.per = rr.per; room.rect = rr; room.how = 'clear width × length to the walls';
            } else if (room.label) { room.area = room.label; room.per = 4 * Math.sqrt(room.label) * 1.1; room.how = 'area from the label'; room.flag = 'boundary not found – perimeter estimated from the area'; }
            else { room.how = 'not measured'; room.flag = 'no walls found around the label – enter the area'; }
            if (room.label && room.poly && Math.abs(room.area - room.label) / room.label > 0.2) room.flag = 'drawing says ' + room.label + ' m², measured ' + room.area.toFixed(2) + ' m²';
            rooms.push(room);
        }
        // open-plan spaces measured as rectangles: overlapping rectangles are one space
        for (let i = 0; i < rooms.length; i++) {
            const A = rooms[i]; if (!A.rect) continue;
            for (let j = i + 1; j < rooms.length; j++) {
                const B = rooms[j]; if (!B.rect) continue;
                const iu = Math.min(A.rect.u1, B.rect.u1) - Math.max(A.rect.u0, B.rect.u0), iv = Math.min(A.rect.v1, B.rect.v1) - Math.max(A.rect.v0, B.rect.v0);
                if (iu <= 0 || iv <= 0) continue;
                const inter = iu * iv * k * k;
                if (inter < 0.25 * Math.min(A.area, B.area)) continue;
                A.area = A.area + B.area - inter; A.per = Math.max(A.per, A.per + B.per - 2 * (iu + iv) * k);
                A.name += ' + ' + B.name; A.raw += ' / ' + B.raw;
                A.rect = { u0: Math.min(A.rect.u0, B.rect.u0), u1: Math.max(A.rect.u1, B.rect.u1), v0: Math.min(A.rect.v0, B.rect.v0), v1: Math.max(A.rect.v1, B.rect.v1) };
                rooms.splice(j, 1); j--;
            }
        }

        // rooms carved out of an open space, rectangles clipped by rooms with a closed boundary
        const fracIn = (a, b) => { // share of polygon a lying inside polygon b (grid sampling)
            const bb = bboxOf(a), n = 14; let tot = 0, hit = 0;
            for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) { const q = { x: bb.minX + (i + 0.5) * (bb.maxX - bb.minX) / n, y: bb.minY + (j + 0.5) * (bb.maxY - bb.minY) / n }; if (!Core.pointInPolygon(q.x, q.y, a)) continue; tot++; if (Core.pointInPolygon(q.x, q.y, b)) hit++; }
            return tot ? hit / tot : 0;
        };
        // a rectangle-measured room whose label lies inside another room's outline was swallowed by it
        // (the outline leaked around it): carve it out of that room
        for (const r of rooms) {
            if (!r.rect) continue;
            for (const o of rooms) if (o !== r && o.poly && !o.rect && Core.pointInPolygon(r.at.x, r.at.y, o.poly)) {
                if (OPEN_PLAN.test(o.raw) && OPEN_PLAN.test(r.raw)) { o.name += ' + ' + r.name; o.raw += ' / ' + r.raw; r.mergedInto = o; break; }   // one open space
                o.carve = o.carve || []; if (!o.carve.includes(r)) o.carve.push(r);
            }
        }
        for (let i = rooms.length - 1; i >= 0; i--) if (rooms[i].mergedInto) rooms.splice(i, 1);
        for (const r of rooms) if (r.carve) { for (const c of r.carve) r.area = Math.max(0, r.area - c.area * fracIn(c.poly, r.poly)); r.how += ', ' + r.carve.length + ' room(s) inside carved out'; }
        // a rectangle that spills into a neighbouring room loses that part
        for (const r of rooms) {
            if (!r.rect) continue;
            let lost = 0;
            for (const o of rooms) if (o !== r && o.poly && !o.rect && !(o.carve || []).includes(r)) lost += fracIn(r.poly, o.poly);
            if (lost > 0.02) { const keep = Math.max(0.2, 1 - lost); r.area *= keep; r.per *= Math.sqrt(keep); r.how += ', part inside other rooms removed'; }
        }
        // open-plan spaces: two or more open-plan labels in one space, or one label joining them
        for (const r of rooms) {
            const parts = r.raw.split(/\s*\/\s*/).map(x => cleanName(x) || x);
            const joined = /(living|salon|sitting|family|dining|dinning|kitchen)\s*(&|and|\+|\/)\s*(living|salon|sitting|family|dining|dinning|kitchen)/i.test(r.raw);
            const openParts = parts.filter(x => OPEN_PLAN.test(x) || /kitchen/i.test(x));
            if (openParts.length >= 2 || joined) {
                const closed = parts.filter(x => !(OPEN_PLAN.test(x) || /kitchen/i.test(x)));
                if (closed.length) r.flag = closed.join(', ') + ' found inside this open space (no wall between) – check the wall / door';
                r.openPlan = true;
                r.kitchenIn = /kitchen/i.test(r.raw);
                r.parts = parts;
                r.type = 'dry';
                r.name = 'Open plan: ' + parts.map(x => x.replace(/\b([A-Z])([A-Z]+)/g, (m0, a, b) => a + b.toLowerCase())).join(' + ');
            }
        }

        // enclosed spaces without a name (corridors, halls, landings) still get floor and wall finishes
        {
            const named = rooms.filter(r => r.poly);
            const ext = named.length ? bboxOf(named.flatMap(r => r.poly)) : null;
            if (ext) {
                const owned = new Set(faceOwner.keys());
                for (const f of graphA.faces) {
                    const A = f.area * k * k; if (A < 1.0 || A > 60 || owned.has(f)) continue;
                    const P = polyPerimeter(f.poly) * k; if (2 * A / P < 0.6) continue;       // wall bands, columns, thin gaps
                    let cx = 0, cy = 0; for (const q of f.poly) { cx += q.x; cy += q.y; } cx /= f.poly.length; cy /= f.poly.length;
                    const c = Core.pointInPolygon(cx, cy, f.poly) ? { x: cx, y: cy } : f.poly[0];
                    if (!inBox(ext, c.x, c.y)) continue;
                    if (named.some(r => Core.pointInPolygon(c.x, c.y, r.poly)) || named.some(r => fracIn(f.poly, r.poly) > 0.3)) continue;
                    rooms.push({ name: 'Unlabelled space', raw: 'Unlabelled space', type: 'circ', finish: null, label: null, at: c, src: { t: 'Unlabelled space', x: c.x, y: c.y, h: 0.3 / k, frame: 'model' }, poly: f.poly, area: A, per: P, doors: [], windows: [], floors: plan.floors, plan: plan.title, how: 'closed space without a name', flag: 'no name in the drawing – check what it is (counted as corridor / hall)', unnamed: true });
                }
            }
        }

        // ── openings → rooms, walls ──
        const near = (p, poly, tolM) => poly && distToPoly(p, poly) * k <= tolM;
        for (const r of rooms) {
            if (!r.poly) continue;
            for (const dd of doors) if (near(dd.mid, r.poly, 0.4)) r.doors.push(dd);
            for (const w of windows) if (near(w.mid, r.poly, 0.45)) r.windows.push(w);
        }
        // external / internal walls: test both sides
        // inside the building = inside a measured room or a closed face of normal room size
        const roomPolys = rooms.filter(r => r.poly).map(r => ({ poly: r.poly, box: bboxOf(r.poly) }));
        const inside = p => roomPolys.some(r => inBox(r.box, p.x, p.y) && Core.pointInPolygon(p.x, p.y, r.poly)) || !!graphA.locate(p, 150 / (k * k));
        const bld = roomPolys.length ? bboxOf(roomPolys.flatMap(r => r.poly)) : null;
        const pad = 1 / k;
        for (const w of wallsOk) {
            const off = w.t / 2 + 0.3 / k;
            const s1 = inside({ x: w.mid.x + w.nx * off, y: w.mid.y + w.ny * off }), s2 = inside({ x: w.mid.x - w.nx * off, y: w.mid.y - w.ny * off });
            w.ext = s1 !== s2;
            // both sides unmeasured: an internal wall of an unlabelled space inside the building, or
            // something outside it (fence, parapet, neighbour) – decided by the rooms' extent
            w.free = !s1 && !s2 && !(bld && w.mid.x > bld.minX - pad && w.mid.x < bld.maxX + pad && w.mid.y > bld.minY - pad && w.mid.y < bld.maxY + pad);
        }
        // RC walls (structural BOQ, not HCB): hatched like columns, drawn on concrete layers, or around a lift
        // concrete = the pattern + layer used for the columns (small square hatches), or a concrete-named pattern
        const hIn = g.hatches.filter(h => inBox(box, h.box.minX, h.box.minY));
        const sig = h => (h.solid ? 'SOLID' : String(h.pattern).toUpperCase()) + '|' + h.layer;
        const colSig = new Set(hIn.filter(h => { const a = (h.box.maxX - h.box.minX) * k, b = (h.box.maxY - h.box.minY) * k; return a >= 0.2 && b >= 0.2 && a <= 0.7 && b <= 0.7 && Math.max(a, b) / Math.min(a, b) < 1.6; }).map(sig));
        const thinHatch = hIn.filter(h => Math.min(h.box.maxX - h.box.minX, h.box.maxY - h.box.minY) * k <= 0.45 && Math.max(h.box.maxX - h.box.minX, h.box.maxY - h.box.minY) * k >= 0.6 && (colSig.has(sig(h)) || /CONC/i.test(h.pattern)));
        const lifts = rooms.filter(r => r.poly && /lift|elevator|shaft/i.test(r.raw));
        for (const w of wallsOk) {
            if (w.rc) { w.rcWhy = 'drawn on a concrete layer'; continue; }
            if (thinHatch.some(h => inBox(h.box, w.mid.x, w.mid.y) && Core.pointInPolygon(w.mid.x, w.mid.y, h.poly))) { w.rc = true; w.rcWhy = 'hatched as concrete'; continue; }
            if (lifts.some(r => distToPoly(w.mid, r.poly) * k <= w.tm / 2 + 0.15)) { w.rc = true; w.rcWhy = 'lift shaft wall'; }
        }
        // window bands on the facade: a thin piece (<= 13.5 cm) on the external envelope whose ends meet a
        // column or a thicker wall is the frame / glazing of a window between them, not a wall
        {
            const structSegs = segs.filter(s => s.role === 'struct');
            const nearEnd = q => structSegs.some(s => distToSeg(q, s.a, s.b) * k <= 0.12) ||
                wallsOk.some(o => o.tm >= 0.15 && distToSeg(q, o.a, o.b) <= o.t / 2 + 0.06 / k);
            const fr = wallsOk.filter(w => w.ext && w.tm <= 0.135 && w.len <= 20 && nearEnd(w.a) && nearEnd(w.b));   // up to 20 m: shop-front glazing
            for (const w of fr) {
                if (!windows.some(x => distToSeg(x.mid, w.a, w.b) * k <= 0.25)) windows.push({ w: Math.round(w.len * 20) / 20, mid: w.mid, p1: w.a, p2: w.b, fromFrame: true, ext: true, src: null });
            }
            if (fr.length) { const set = new Set(fr); wallsOk = wallsOk.filter(w => !set.has(w)); }
            frameCount = fr.length;
        }
        const nearestWall = p => { let best = null, bd = Infinity; for (const w of wallsOk) { const dd2 = distToSeg(p, w.a, w.b); if (dd2 < bd) { bd = dd2; best = w; } } return bd * k <= 0.35 ? best : null; };
        for (const dd of doors) { const w = nearestWall(dd.mid); dd.cls = w ? w.cls : 20; dd.wt = w ? w.tm : 0.2; dd.ext = w ? w.ext : false; dd.rc = w ? !!w.rc : false; }
        for (const w of windows) { const ww = nearestWall(w.mid); w.cls = ww ? ww.cls : 20; w.wt = ww ? ww.tm : 0.2; w.ext = ww ? ww.ext : true; }

        // handrails / balustrades: lines on rail layers (drawn as a pair → counted once)
        let rail = 0;
        { const rs = segs.filter(s => /hand ?rail|balust|railing|guard ?rail/i.test(s.layer) && dist(s.a, s.b) * k >= 0.3);
          let paired = 0, tot = 0;
          for (const s1 of rs) { const L1 = dist(s1.a, s1.b); tot += L1; const ux = (s1.b.x - s1.a.x) / L1, uy = (s1.b.y - s1.a.y) / L1;
            if (rs.some(s2 => s2 !== s1 && Math.abs(ux * (s2.b.y - s2.a.y) - uy * (s2.b.x - s2.a.x)) / (dist(s2.a, s2.b) || 1) < 0.02 && Math.abs((s2.a.x - s1.a.x) * -uy + (s2.a.y - s1.a.y) * ux) * k <= 0.12 && Math.abs((s2.a.x - s1.a.x) * -uy + (s2.a.y - s1.a.y) * ux) * k > 0.005)) paired += L1; }
          rail = tot * k * (paired > tot * 0.5 ? 0.5 : 1); }

        // outline (gross area): largest face of the wall graph
        let gross = 0; for (const f of graphA.faces) gross = Math.max(gross, f.area);
        const net = rooms.reduce((s, r) => s + (r.area || 0), 0);

        return {
            title: plan.title, floors: plan.floors, floorsHow: plan.floorsHow, unsureFloors: plan.unsure, box: plan.box, titleSrc: plan.src,
            frames: frames.size + frameCount, treads: treads.size, rooms, doors, windows, walls: wallsOk.filter(w => !w.free).map(w => ({ cls: w.cls, t: Math.round(w.tm * 100) / 100, len: w.len, ext: w.ext, rc: !!w.rc, rcWhy: w.rcWhy || '', a: w.a, b: w.b })),
            freeWalls: wallsOk.filter(w => w.free).reduce((s, w) => s + w.len, 0),
            netArea: net, issues, wallLayer: useWallLayer, rail,
            debug: opts.debug ? { bnd: bndA, faces: graphA.faces.map(f => f.poly), gaps } : undefined
        };
    }

    // ── main ───────────────────────────────────────────────────────────
    /** Opening sizes drawn in the elevations: groups of window / door lines → width × height (m). */
    function elevationOpenings(g, views, planBoxes, k) {
        const titles = views.filter(v => /ELEVATION|FA[CÇ]ADE/i.test(v.t) && !/PLAN/i.test(v.t));
        if (!titles.length) return { win: [], door: [], n: 0 };
        const boxes = titles.map(t => { const cx = t.x + 0.55 * t.h * t.t.length / 2; return { minX: cx - 25 / k, maxX: cx + 25 / k, minY: t.y, maxY: t.y + 30 / k }; });
        const inAny = (bs, q) => bs.some(b => q.x >= b.minX && q.x <= b.maxX && q.y >= b.minY && q.y <= b.maxY);
        const out = { win: [], door: [], n: titles.length };
        for (const role of ['window', 'door']) {
            const list = g.segs.filter(s => s.role === role && inAny(boxes, s.a) && inAny(boxes, s.b) && !inAny(planBoxes, s.a));
            if (!list.length) continue;
            const par = list.map((_, i) => i), find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
            const pad = 0.02 / k, cell = 0.5 / k, grid = new Map();
            list.forEach((s, i) => {
                const b = { minX: Math.min(s.a.x, s.b.x) - pad, maxX: Math.max(s.a.x, s.b.x) + pad, minY: Math.min(s.a.y, s.b.y) - pad, maxY: Math.max(s.a.y, s.b.y) + pad }; s._e = b;
                for (let x = Math.floor(b.minX / cell); x <= Math.floor(b.maxX / cell); x++) for (let y = Math.floor(b.minY / cell); y <= Math.floor(b.maxY / cell); y++) {
                    const kk = x + ',' + y; let l = grid.get(kk); if (!l) grid.set(kk, l = []);
                    for (const j of l) { const o = list[j]._e; if (o.minX <= b.maxX && o.maxX >= b.minX && o.minY <= b.maxY && o.maxY >= b.minY) par[find(i)] = find(j); }
                    l.push(i);
                }
            });
            const groups = new Map();
            list.forEach((s, i) => { const r = find(i); let b = groups.get(r); if (!b) groups.set(r, b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity, n: 0 }); b.minX = Math.min(b.minX, s.a.x, s.b.x); b.maxX = Math.max(b.maxX, s.a.x, s.b.x); b.minY = Math.min(b.minY, s.a.y, s.b.y); b.maxY = Math.max(b.maxY, s.a.y, s.b.y); b.n++; });
            for (const b of groups.values()) {
                const w = (b.maxX - b.minX) * k, h = (b.maxY - b.minY) * k;
                if (b.n < 4 || w < 0.3 || h < 0.3 || w > 6.5 || h > 3.4) continue;
                if (role === 'door' && (h < 1.8 || h > 3.4)) continue;
                out[role === 'window' ? 'win' : 'door'].push({ w: Math.round(w * 20) / 20, h: Math.round(h * 20) / 20 });
            }
        }
        return out;
    }
    /** Height for an opening width: the most common elevation height among openings of that width. */
    function heightFor(list, w) {
        const c = {};
        for (const o of list) if (Math.abs(o.w - w) <= 0.075) c[o.h] = (c[o.h] || 0) + 1;
        let best = null, bn = 0; for (const h in c) if (c[h] > bn) { bn = c[h]; best = +h; }
        return best === null ? null : { h: best, n: bn };
    }

    function levelsFrom(texts) {
        // floor levels are the values repeated most often (plans, elevations, sections); sill,
        // landing and parapet levels appear once or twice and would break the storey steps
        const cnt = new Map();
        for (const t of texts) {
            if (t.t.length > 40) continue;
            const m = /(?:^|[\s@=:(])([+±\-])\s*(\d{1,2}[.,:]\d{2,3})\s*(?:m\b|$|\))/i.exec(' ' + t.t.trim());
            if (!m) continue;
            const v = Math.round(parseFloat(m[2].replace(/[,:]/, '.')) * (m[1] === '-' ? -1 : 1) * 100) / 100;
            if (v >= 0) cnt.set(v, (cnt.get(v) || 0) + 1);
        }
        if (!cnt.size) return null;
        const max = Math.max(...cnt.values());
        // most repeated levels first (floor levels), then a looser cut if that gives no storey step
        let main = [], votes = {};
        for (const cut of [0.5, 0.25]) {
            main = [...cnt.entries()].filter(([, c]) => c >= Math.max(2, max * cut)).map(([v]) => v).sort((x, y) => x - y);
            votes = {};
            for (let i = 1; i < main.length; i++) { const dd = Math.round((main[i] - main[i - 1]) * 100) / 100; if (dd >= 2.6 && dd <= 4.6) votes[dd] = (votes[dd] || 0) + Math.min(cnt.get(main[i]), cnt.get(main[i - 1])); }
            if (Object.keys(votes).length) break;
        }
        let best = null, bn = 0; for (const x in votes) if (votes[x] > bn) { bn = votes[x]; best = +x; }
        // one level pair only (e.g. ±0.00 and the roof top of a single-storey house) is trusted up to 3.6 m
        if (best && Object.keys(votes).length === 1 && main.length <= 2 && best > 3.6) return null;
        return best;
    }

    function analyse(d, opts) {
        opts = Object.assign({}, DEFAULTS, opts || {});
        const g = flatten(d);
        g.imp = STD() ? STD().unitsOf(d) : null;
        g.fileUnits = d.header && d.header.insunits;
        const U = detectUnits(g, (opts.units && opts.units !== 'auto' ? opts.units : (d.header && d.header.fcUnits) || opts.units));
        const k = U.k;
        const texts = g.texts.filter(t => !t.inBlock || t.t.length > 2);
        // view titles (plans, elevations, sections) and plan titles
        const views = texts.filter(t => VIEW_TITLE.test(t.t) && t.t.length < 80 && !ROOM_RX.test(t.t.replace(/PLAN|ELEVATION|SECTION|DETAIL/ig, '')) || (VIEW_TITLE.test(t.t) && /FLOOR|ELEVATION|SECTION/i.test(t.t) && t.t.length < 80));
        let titles = views.filter(t => isPlanTitle(t.t));
        // A sheet exported from a building model (one view to a file, as Revit writes them) has no title under its plan: the
        // title stands in the title block on the layout. The plan is then everything the walls cover, named from the layout
        // (SECURITY BLOCK GROUND FLOOR), or simply GROUND FLOOR PLAN.
        if (!titles.length) {
            const walls = g.segs.filter(q => q.role === 'wall');
            if (walls.length >= 20) {
                let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
                for (const q of walls) for (const pt of [q.a, q.b]) { if (pt.x < x0) x0 = pt.x; if (pt.x > x1) x1 = pt.x; if (pt.y < y0) y0 = pt.y; if (pt.y > y1) y1 = pt.y; }
                const size = Math.max(x1 - x0, y1 - y0);
                const clean = v => String(v || '').replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '').replace(/\s+/g, ' ').trim();
                const sheet = (d.entities || []).filter(e => e.space && e.space !== 'model' && (e.type === 'TEXT' || e.type === 'MTEXT')).map(e => clean(e.text))
                    .filter(t => t.length >= 8 && t.length < 60 && /FLOOR|LEVEL|BASEMENT|STOREY|MEZZ/i.test(t) && !/LEGEND|NOTE|SCHEDULE|SCALE|SHEET|DRAWING|REFER|SEE |FINISH|\bFOR\b/i.test(t));
                let name = (sheet.sort((a, b) => b.length - a.length)[0] || 'GROUND FLOOR').replace(/^[\s_-]+/, '').toUpperCase();
                if (!/\bPLAN\b/.test(name)) name += ' PLAN';
                if (!isPlanTitle(name)) name = 'GROUND FLOOR PLAN';
                const tt = { t: name, x: (x0 + x1) / 2, y: y0 - 0.08 * size, h: 0.02 * size, rot: 0, type: 'TEXT', layer: '0', src: null, inBlock: false, fromSheet: true, wallBox: { minX: x0, minY: y0, maxX: x1, maxY: y1 } };
                texts.push(tt); views.push(tt); titles = [tt];
            }
        }
        // room labels with their area / finish lines
        const roomTexts = [];
        const extra = [];
        const TAG_LAYER = /AREA[-_ ]?IDEN|ROOM[-_ ]?(IDEN|NAME|TAG)|^A[-_]ROOM|RM[-_ ]?(NAME|TAG|IDEN)/i, tagged = new Set();
        {
            const tags = texts.filter(t => TAG_LAYER.test(t.layer || '') && !t.fromSheet && t.t.length <= 40).sort((a, b) => a.x - b.x || b.y - a.y), used = new Set();
            const isName = v => /^[A-Za-z][A-Za-z .&'\/]*$/.test(v) && v.replace(/[^A-Za-z]/g, '').length >= 2;
            for (const t of tags) {
                if (used.has(t)) continue;
                // the lines of one tag stand under each other, left edges together
                const col = tags.filter(q => !used.has(q) && Math.abs(q.x - t.x) < 3.5 * t.h && Math.abs(q.y - t.y) < 9 * t.h).sort((a, b) => b.y - a.y);
                const lines = []; let last = null;
                for (const q of col) { if (last && last.y - q.y > 2.6 * t.h) break; lines.push(q); last = q; }
                lines.forEach(q => { used.add(q); tagged.add(q); });
                const names = lines.filter(q => isName(q.t.trim()));
                if (!names.length) continue;
                const top = names[0], label = names.map(q => q.t.trim()).join(' ').replace(/\s*\/\s*/g, ' / ');
                roomTexts.push(Object.assign({}, top, { t: label, area: null, finish: null, fromTag: true }));
            }
        }
        for (const t of texts) {
            if (tagged.has(t)) continue;
            if (NOT_ROOM.test(t.t) && !(areaOf(t.t) && ROOM_RX.test(t.t) && !/TOTAL|TYPE|APARTMENT/i.test(t.t))) continue;
            if (ROOM_RX.test(t.t) && t.t.length <= 60) roomTexts.push(Object.assign({}, t, { area: areaOf(t.t), finish: finishOf(t.t) }));
            else if (areaOf(t.t) !== null || finishOf(t.t)) extra.push(t);
        }
        for (const e of extra) {
            let best = null, bd = Infinity;
            for (const r of roomTexts) { const dx = Math.abs(e.x - r.x), dy = r.y - e.y; if (dy >= -r.h * 0.5 && dy < r.h * 6 && dx < r.h * 12) { const dd = dy + dx * 0.3; if (dd < bd) { bd = dd; best = r; } } }
            if (best) { if (best.area === null && areaOf(e.t) !== null) best.area = areaOf(e.t); if (!best.finish && finishOf(e.t)) best.finish = finishOf(e.t); }
        }
        // assign every room label to the nearest plan title below it (same column of views)
        const vlist = views.map(v => ({ v, x: v.x + 0.55 * v.h * v.t.length / 2, y: v.y }));
        const tlist = titles.map(t => ({ t, x: t.x + 0.55 * t.h * t.t.length / 2, y: t.y, rooms: [] }));
        const maxUp = 60 / k, maxSide = 35 / k;
        for (const r of roomTexts) {
            let best = null, bd = Infinity;
            for (const v of vlist) {
                const dy = r.y - v.y, dx = Math.abs(r.x - v.x);
                if (dy <= 0 || dy > maxUp || dx > maxSide) continue;
                const score = dy + dx * 1.5;
                if (score < bd) { bd = score; best = v; }
            }
            if (!best) continue;
            const tl = tlist.find(x => x.t === best.v);
            if (tl) tl.rooms.push(r);
        }
        const plans = [];
        const issues = [];
        // Plans drawn in a row, each over its title. Each drawing in the row is found from its walls (a cluster with a clear
        // gap to the next), and the titles are matched to the drawings in their order along the row, so that the total
        // distance from title to drawing is least. A drawing with no title of its own (a site plan, an older version) is
        // left out, and no plan takes in the next one.
        const wallSegs = g.segs.filter(q => q.role === 'wall' || q.role === 'elev');      // a plan may have its walls on an elevation layer
        {
            const rows = [];
            for (const tl of tlist.slice().sort((a, b) => a.x - b.x)) { const r = rows.find(q => Math.abs(q[0].y - tl.y) < 3 / k); if (r) r.push(tl); else rows.push([tl]); }
            for (const row of rows) {
                if (row.length < 2) continue;
                const y0 = Math.min(...row.map(t => t.y)), y1 = y0 + maxUp, xa = row[0].x - 40 / k, xb = row[row.length - 1].x + 40 / k;
                const segs = wallSegs.filter(q => { const mx = (q.a.x + q.b.x) / 2, my = (q.a.y + q.b.y) / 2; return my > y0 && my < y1 && mx > xa && mx < xb; })
                    .map(q => ({ x0: Math.min(q.a.x, q.b.x), x1: Math.max(q.a.x, q.b.x), y0: Math.min(q.a.y, q.b.y), y1: Math.max(q.a.y, q.b.y), L: Math.hypot(q.a.x - q.b.x, q.a.y - q.b.y) }))
                    .sort((a, b) => a.x0 - b.x0);
                const cl = [];
                for (const q of segs) { const c = cl[cl.length - 1]; if (c && q.x0 <= c.maxX + 2 / k) { c.maxX = Math.max(c.maxX, q.x1); c.minY = Math.min(c.minY, q.y0); c.maxY = Math.max(c.maxY, q.y1); c.L += q.L; } else cl.push({ minX: q.x0, maxX: q.x1, minY: q.y0, maxY: q.y1, L: q.L }); }
                const blds = cl.filter(c => c.L >= 15 / k && c.maxX - c.minX >= 4 / k);
                const n = row.length, m = blds.length;
                if (m < n) continue;
                // order-preserving match of n titles to m drawings, least total distance between centres
                const cx = c => (c.minX + c.maxX) / 2, cost = (i, j) => Math.abs(row[i].x - cx(blds[j]));
                const D = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(Infinity)), how = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
                for (let j = 0; j <= m; j++) D[0][j] = 0;
                for (let i = 1; i <= n; i++) for (let j = i; j <= m; j++) {
                    const skip = D[i][j - 1], take = D[i - 1][j - 1] + cost(i - 1, j - 1);
                    if (take <= skip) { D[i][j] = take; how[i][j] = 1; } else { D[i][j] = skip; how[i][j] = 0; }
                }
                if (D[n][m] / n > 25 / k) continue;                       // the titles do not stand by drawings: leave the row as it was
                const got = new Array(n);
                for (let i = n, j = m; i > 0; j--) if (how[i][j]) { got[i - 1] = blds[j - 1]; i--; }
                // trusted only when every title stands by its drawing, and no drawing has two titles under it (two plans drawn
                // so close that their walls run together): otherwise the row is read as before
                const off = (t, c) => Math.max(0, c.minX - t.x, t.x - c.maxX);
                const shared = blds.some(c => row.filter(t => t.x > c.minX && t.x < c.maxX).length > 1);
                if (!shared && row.every((t, i) => got[i] && off(t, got[i]) <= 8 / k)) row.forEach((t, i) => { t.bld = got[i]; });
            }
        }
        for (const tl of tlist) {
            const strip = tl.bld ? { minX: tl.bld.minX - 1.5 / k, maxX: tl.bld.maxX + 1.5 / k } : null;
            if (strip) tl.rooms = roomTexts.filter(r => r.x > strip.minX && r.x < strip.maxX && r.y > tl.y && r.y < tl.y + maxUp);
            if (tl.rooms.length < (tl.bld ? 0 : tl.t.wallBox ? 1 : 2)) continue;          // a titled drawing found from its walls is a plan even with few room names (a roof terrace)
            const bb = tl.rooms.length ? bboxOf(tl.rooms) : { minX: tl.bld.minX, minY: tl.bld.minY, maxX: tl.bld.maxX, maxY: tl.bld.maxY };
            const pad = 4 / k;
            const box = { minX: bb.minX - pad, minY: Math.max(tl.y, bb.minY - pad), maxX: bb.maxX + pad, maxY: bb.maxY + pad };
            if (tl.t.wallBox) { const w = tl.t.wallBox, m2 = 2.5 / k; box.minX = Math.min(box.minX, w.minX - m2); box.maxX = Math.max(box.maxX, w.maxX + m2); box.minY = Math.min(box.minY, w.minY - m2); box.maxY = Math.max(box.maxY, w.maxY + m2); }
            if (strip) {
                // the whole drawing over the title, not only the rooms that carry a name; and nothing of the drawings beside it
                const m2 = 1.5 / k, B = tl.bld;
                box.minX = strip.minX; box.maxX = strip.maxX; box.minY = Math.max(tl.y, Math.min(box.minY, B.minY - m2)); box.maxY = Math.max(box.maxY, B.maxY + m2);
            }
            const fl = floorsOf(tl.t.t);
            plans.push({ title: tl.t.t.replace(/\s*(SCALE|SC\.?)\s*1\s*:\s*\d+.*$/i, '').trim(), floors: fl.n, floorsHow: fl.how, unsure: !!fl.unsure, box, texts: tl.rooms, src: { t: tl.t.t, x: tl.t.x, y: tl.t.y, h: tl.t.h, frame: 'model', ent: tl.t.src } });
        }
        // drop duplicate plans (same title, overlapping) – keep the one with more rooms
        plans.sort((a, b) => b.texts.length - a.texts.length);
        const kept = [];
        for (const p of plans) { if (kept.some(q => q.title.toUpperCase() === p.title.toUpperCase() && !(q.box.maxX < p.box.minX || q.box.minX > p.box.maxX || q.box.maxY < p.box.minY || q.box.minY > p.box.maxY))) continue; kept.push(p); }
        kept.sort((a, b) => a.src.x - b.src.x || b.src.y - a.src.y);
        const storeyRead = levelsFrom(texts);
        const storey = opts.storey > 0 ? opts.storey : (storeyRead || 3.0);
        const res = { kind: 'arch', opts: Object.assign({}, opts, { storey }), units: U, storeyFrom: opts.storey > 0 ? 'entered' : storeyRead ? 'level texts' : 'assumed', plans: [], issues };
        for (const p of kept) {
            // a plan drawn at another scale inside the drawing: its dimensions say e.g. 2.00 over 1.00 drawn
            const gF = U.dimF || 1;      // the whole drawing is dimensioned in another unit than it is drawn in: that is in the unit already, not a scale of this plan
            const ds = g.dimGeo.filter(dd => inBox(p.box, dd.x, dd.y)).map(dd => dd.m / dd.geo / gF).filter(v => v > 0.05 && v < 20).sort((a, b) => a - b);
            let kp = k;
            if (ds.length >= 6) {
                const m = ds[Math.floor(ds.length / 2)], q1 = ds[Math.floor(ds.length / 4)], q3 = ds[Math.floor(ds.length * 3 / 4)];
                if (Math.abs(m - 1) > 0.08 && (q3 - q1) / m < 0.1) { kp = k * m; issues.push('"' + p.title + '" is drawn at another scale than its dimensions (x' + (Math.round(m * 100) / 100) + ') - measured to the dimensions'); }
            }
            try { const ap = analysePlan(g, p, kp, opts); ap.kScale = kp / k; res.plans.push(ap); }
            catch (e) { issues.push('Could not measure “' + p.title + '”: ' + (e.message || e)); }
        }
        // wall classes: drawings that draw the plaster (23 / 18 / 13 cm) are shifted back to 20 / 15 / 10
        {
            const hist = []; for (const p of res.plans) for (const w of p.walls) if (!w.rc) hist.push([w.t, w.len]);
            const err = off => hist.reduce((sum, [t, L]) => sum + L * Math.min(...[0.10, 0.15, 0.20].map(n => Math.abs(t - off - n))), 0);
            let best = 0, be = err(0);
            for (const off of [0.02, 0.03, 0.04, 0.05]) { const e2 = err(off); if (e2 < be * 0.6) { be = e2; best = off; } }
            res.thkOffset = best;
            if (best) issues.push('Walls are drawn with plaster (' + Math.round(best * 100) + ' cm) - classed as ' + [10, 15, 20].map(n => (n + Math.round(best * 100)) + '->' + n).join(', ') + ' cm HCB');
            const cls = t => { const b = t - best; return b < 0.125 ? 10 : b < 0.175 ? 15 : b < 0.245 ? 20 : 25; };
            for (const p of res.plans) { for (const w of p.walls) w.cls = cls(w.t); for (const o of p.doors.concat(p.windows)) o.cls = cls(o.wt || 0.2); }
            const thick = res.plans.reduce((sum, p) => sum + p.walls.filter(w => w.cls === 25 && !w.rc).reduce((a, w) => a + w.len * p.floors, 0), 0);
            if (thick > 1) issues.push(Math.round(thick) + ' m of wall is 25 cm or thicker - check whether it is double HCB, stone or RC (own BOQ line)');
        }

        // opening heights from the elevations (plans only give widths)
        const elev = elevationOpenings(g, views, kept.map(p => p.box), k);
        res.elev = { views: elev.n, win: elev.win.length, door: elev.door.length };
        res.auto = {};
        for (const p of res.plans) {
            for (const w of p.windows) { const key = 'W' + w.w.toFixed(2); if (res.auto[key]) continue; const hf = heightFor(elev.win, w.w); if (hf) res.auto[key] = { h: hf.h, how: 'elevation' }; else if (w.w <= 0.7) res.auto[key] = { h: 0.6, how: 'small (vent) window' }; }
            for (const dd of p.doors) { const key = 'D' + dd.w.toFixed(2); if (res.auto[key]) continue; const hf = heightFor(elev.door, dd.w); if (hf) res.auto[key] = { h: hf.h, how: 'elevation' }; }
        }
        if (!kept.length) issues.push(titles.length ? 'Floor plan titles were found but no room names above them' : 'No floor plan titles (e.g. GROUND FLOOR PLAN) were found in Model space');
        if (res.plans.some(p => p.rooms.some(r => r.type === 'stair' && /lift|elevator/i.test(r.raw)))) issues.push('Walls around the lift (and often the stair) are usually RC shear walls – if so, reduce the 20 cm HCB quantity by their area');
        for (const p of res.plans) if (!p.doors.length && p.rooms.length > 2) issues.push('No door swings found on “' + p.title + '” (they may be drawn as polylines) – door counts and opening deductions for this plan are missing');
        for (const p of res.plans) { p.on = true; if (p.unsureFloors) issues.push('“' + p.title + '” is a typical floor – enter how many floors it represents'); issues.push(...p.issues); }
        compute(res);
        return res;
    }

    // ── 7. Quantities and BOQ ──────────────────────────────────────────
    function compute(res) {
        const o = res.opts, H = o.storey, hRoom = Math.max(2.2, H - o.slab), hWall = Math.max(2.2, H - o.slab);
        const sizes = res.sizes = res.sizes || {};
        const auto = res.auto || {};
        const pick = (key, def) => (sizes[key] && sizes[key].h) || (auto[key] && auto[key].h) || def;
        const doorH = w => pick('D' + w.toFixed(2), o.doorH);
        // shop fronts / glazed screens run to the ceiling unless the elevations or the user say otherwise
        const sfH = Math.max(2.1, o.storey - o.slab - 0.2);
        const winH = (w, obj) => { const key = 'W' + w.toFixed(2); if ((sizes[key] && sizes[key].h) || (auto[key] && auto[key].h)) return pick(key, o.winH); return obj && obj.fromFrame && w >= 2.5 ? sfH : o.winH; };
        const Q = { masonry: { 25: 0, 20: 0, 15: 0, 10: 0 }, masonryLen: { 25: 0, 20: 0, 15: 0, 10: 0 }, plasterInt: 0, plasterExt: 0, ceiling: 0, paintInt: 0, paintExt: 0, wallTile: 0, skirting: 0, floors: {}, sill: 0, glazing: 0, doors: {}, windows: {}, extLen: 0, gross: 0, net: 0, retaining: 0, rcWall: 0, waterproof: 0, rail: 0 };
        const src = { masonry: [], plaster: [], floors: {}, doors: {}, windows: {} };
        for (const p of res.plans) {
            if (!p.on) continue;
            const n = Math.max(0, p.floors || 0);
            // block work: walls less openings in them
            const opening = { 25: 0, 20: 0, 15: 0, 10: 0 };
            for (const dd of p.doors) opening[dd.cls] += dd.w * doorH(dd.w);
            for (const w of p.windows) opening[w.cls] += w.w * winH(w.w, w);
            let extLen = 0, extOpen = 0;
            const basement = /BASEMENT|CELLAR|UNDER\s*GROUND/i.test(p.title);
            const hcb = w => !w.rc && !(basement && w.ext);   // RC walls and the basement perimeter are structural
            if (basement) Q.retaining += p.walls.filter(w => w.ext).reduce((s, w) => s + w.len, 0) * n;
            for (const w of p.walls) { if (w.rc) Q.rcWall += w.len * n; if (w.rc && w.ext && !basement) extLen += w.len; if (!hcb(w)) continue; Q.masonryLen[w.cls] += w.len * n; if (w.ext) extLen += w.len; }
            for (const c of [25, 20, 15, 10]) {
                const len = p.walls.filter(w => w.cls === c && hcb(w)).reduce((s, w) => s + w.len, 0);
                Q.masonry[c] += Math.max(0, len * hWall - opening[c]) * n;
            }
            for (const dd of p.doors) if (dd.ext) extOpen += dd.w * doorH(dd.w);
            for (const w of p.windows) if (w.ext) extOpen += w.w * winH(w.w, w);
            Q.extLen += extLen * n;
            Q.plasterExt += Math.max(0, extLen * H - extOpen) * n;
            Q.rail += (p.rail || 0) * n;
            for (const dd of p.doors) { const key = dd.w.toFixed(2) + '×' + doorH(dd.w).toFixed(2); Q.doors[key] = (Q.doors[key] || 0) + n; (src.doors[key] = src.doors[key] || []).push(dd); }
            for (const w of p.windows) {
                const key = w.w.toFixed(2) + '×' + winH(w.w, w).toFixed(2); Q.windows[key] = (Q.windows[key] || 0) + n; (src.windows[key] = src.windows[key] || []).push(w);
                Q.glazing += w.w * winH(w.w, w) * n; if (w.ext) Q.sill += w.w * n;
            }
            // rooms
            for (const r of p.rooms) {
                if (r.off) { r.q = { floor: 0, skirting: 0, plaster: 0, tile: 0, paint: 0, ceiling: 0 }; continue; }
                const A = r.userArea != null ? r.userArea : (r.area || 0), P = r.userPer != null ? r.userPer : (r.per || 0);
                const rtype = r.userType || r.type;
                const dW = r.doors.reduce((s, x) => s + x.w, 0);
                const dA = r.doors.reduce((s, x) => s + x.w * doorH(x.w), 0);
                const wA = r.windows.reduce((s, x) => s + x.w * winH(x.w, x), 0);
                r.q = { floor: 0, skirting: 0, plaster: 0, tile: 0, paint: 0, ceiling: 0 };
                if (rtype === 'stair' || rtype === 'park') { r.q.plaster = Math.max(0, P * hRoom - dA - wA); r.q.paint = r.q.plaster; r.q.ceiling = A; }
                else if (rtype === 'ext') r.q.floor = A;
                else {
                    r.q.floor = A; r.q.ceiling = A;
                    r.q.plaster = Math.max(0, P * hRoom - dA - wA);
                    if (r.openPlan && r.kitchenIn) r.q.tile = o.kitchenTileH * (o.counter || 3);   // counter wall only
                    else if (rtype === 'wet' || rtype === 'kitchen') {
                        const th = rtype === 'wet' ? o.wetTileH : o.kitchenTileH, share = rtype === 'wet' ? 1 : 0.5;   // kitchens: counter walls only
                        const below = r.windows.reduce((s, x) => s + x.w * Math.max(0, th - o.sill), 0);
                        r.q.tile = Math.max(0, (P - dW) * th * share - below * share);
                    }
                    if (rtype !== 'wet') r.q.skirting = Math.max(0, P - dW - (r.openPlan && r.kitchenIn ? (o.counter || 3) : 0));
                    r.q.paint = Math.max(0, r.q.plaster - r.q.tile);
                }
                const def = rtype === 'wet' ? o.floorWet : rtype === 'ext' ? o.floorExt : (rtype === 'stair' || rtype === 'park') ? null : o.floorDry;
                const mat = r.userFinish || (r.finish && r.finish !== 'Ceramic floor tile' ? r.finish : def);
                r.material = mat;
                if (mat && r.q.floor) { Q.floors[mat] = (Q.floors[mat] || 0) + r.q.floor * n; (src.floors[mat] = src.floors[mat] || []).push(r.src); }
                if ((rtype === 'wet' || rtype === 'ext') && A) Q.waterproof += (A + (rtype === 'wet' ? P * 0.3 : 0)) * n;   // floor + 30 cm upturn in wet rooms
                Q.skirting += r.q.skirting * n; Q.plasterInt += r.q.plaster * n; Q.wallTile += r.q.tile * n; Q.paintInt += r.q.paint * n; Q.ceiling += r.q.ceiling * n; Q.net += A * n;
            }
        }
        Q.paintExt = Q.plasterExt;
        res.q = Q;
        res.types = assignTypes(res, doorH, winH);
        res.checks = selfChecks(res, doorH, winH);
        res.boq = buildBoq(Q, res, src);
        const over = res.over || {};
        for (const r of res.boq) { const key = r.desc + '|' + r.unit; if (r.unit && over[key] !== undefined) { r.calc = r.qty; r.qty = over[key]; r.userQty = r.qty; } }
        return res;
    }

    // ── door / window types: category + size → code (D-01, W-01, V-01, SF-01) ──
    const DOOR_CATS = ['External door (metal)', 'Balcony door (aluminium, glazed)', 'Internal double-leaf door', 'Internal flush door (wood)', 'Toilet / bathroom door', 'Sliding door'];
    const WIN_CATS = ['Aluminium window', 'Shop front / glazed screen', 'Ventilator (high level)'];
    const WOOD = new Set(['Internal double-leaf door', 'Internal flush door (wood)', 'Toilet / bathroom door', 'Sliding door']);
    function assignTypes(res, doorH, winH) {
        const groups = new Map();
        const add = (kind, cat, o, w, h, n, plan) => {
            const key = kind + '|' + cat + '|' + w.toFixed(2) + '|' + h.toFixed(2);
            let g = groups.get(key);
            if (!g) groups.set(key, g = { kind, cat, w, h, count: 0, items: [], key, hKey: (kind === 'door' ? 'D' : 'W') + w.toFixed(2) });
            g.count += n; g.items.push({ o, plan }); o.cat = cat;
        };
        for (const p of res.plans) {
            if (!p.on) continue;
            const n = Math.max(0, p.floors || 0);
            const near = new Map();   // opening -> types of the rooms it opens into
            for (const r of p.rooms) { if (r.off) continue; const t = r.userType || r.type; for (const o of r.doors.concat(r.windows)) { let l = near.get(o); if (!l) near.set(o, l = new Set()); l.add(t); } }
            for (const dd of p.doors) {
                const rt = near.get(dd) || new Set();
                const cat = dd.ext ? (rt.has('ext') ? DOOR_CATS[1] : DOOR_CATS[0]) : dd.sliding ? DOOR_CATS[5] : rt.has('wet') ? DOOR_CATS[4] : (dd.double || dd.w >= 1.2) ? DOOR_CATS[2] : DOOR_CATS[3];
                add('door', cat, dd, dd.w, doorH(dd.w), n, p);
            }
            for (const w of p.windows) {
                const h = winH(w.w, w);
                const cat = (w.fromFrame && w.w >= 2.5) ? WIN_CATS[1] : (w.w <= 0.7 && h <= 0.8) ? WIN_CATS[2] : WIN_CATS[0];
                add('window', cat, w, w.w, h, n, p);
            }
        }
        // widths measured from the geometry vary by a few cm: openings of one category within 7.5 cm of
        // each other are one type (the most common width of the run)
        {
            const byCat = new Map();
            for (const g of groups.values()) { const kk = g.kind + '|' + g.cat + '|' + g.h.toFixed(2); let l = byCat.get(kk); if (!l) byCat.set(kk, l = []); l.push(g); }
            for (const l of byCat.values()) {
                l.sort((a, b) => a.w - b.w);
                let run = [];
                const flush = () => {
                    if (run.length > 1) {
                        const top = run.slice().sort((a, b) => b.count - a.count || b.w - a.w)[0];
                        for (const g of run) if (g !== top) { top.count += g.count; top.items.push(...g.items); groups.delete(g.key); }
                        top.merged = run.map(g => Math.round(g.w * 100)).join('/');
                    }
                    run = [];
                };
                for (const g of l) { if (run.length && g.w - run[run.length - 1].w > 0.075) flush(); run.push(g); }
                flush();
            }
        }
        const order = g => (g.kind === 'door' ? DOOR_CATS.indexOf(g.cat) : 10 + WIN_CATS.indexOf(g.cat));
        const list = [...groups.values()].sort((a, b) => order(a) - order(b) || b.w - a.w || b.h - a.h);
        const seq = {};
        for (const g of list) {
            const pre = g.kind === 'door' ? 'D' : g.cat === WIN_CATS[2] ? 'V' : g.cat === WIN_CATS[1] ? 'SF' : 'W';
            seq[pre] = (seq[pre] || 0) + 1;
            g.code = pre + '-' + String(seq[pre]).padStart(2, '0');
            for (const it of g.items) it.o.code = g.code;
        }
        return list;
    }

    /** Checks of the measurement against itself and normal building ratios (no outside BOQ). */
    function selfChecks(res, doorH, winH) {
        const out = [], k2 = v => Math.round(v * 100) / 100;
        const RANGE = { bed: [6, 40], wet: [1.2, 15], kitchen: [3, 40], dry: [2, 400], circ: [1, 300] };
        res.plans.forEach((p, pi) => {
            if (!p.on) return;
            const rooms = p.rooms.filter(r => !r.off);
            const net = rooms.reduce((s, r) => s + (r.userArea != null ? r.userArea : r.area || 0), 0);
            const foot = p.walls.reduce((s, w) => s + w.len * (w.t || 0.2), 0);
            if (net > 20 && foot > 0) {
                const ratio = net / (net + foot);
                if (ratio < 0.78) out.push({ t: p.title + ': walls take ' + Math.round((1 - ratio) * 100) + ' % of the floor – walls may be counted twice or rooms missed (usual 8–20 %)', level: 'warn' });
                else if (ratio > 0.93) out.push({ t: p.title + ': walls take only ' + Math.round((1 - ratio) * 100) + ' % of the floor – some walls were probably not found (usual 8–20 %)', level: 'warn' });
            }
            const hcbLen = p.walls.filter(w => !w.rc).reduce((s, w) => s + w.len, 0) * (res.opts.storey - res.opts.slab);
            if (net > 30) { const r = hcbLen / net; if (r < 1.2 || r > 3.0) out.push({ t: p.title + ': ' + k2(r) + ' m² of wall per m² of floor (usual 1.2–3.0) – check the walls tab', level: 'warn' }); }
            rooms.forEach(r => {
                const ri = p.rooms.indexOf(r), A = r.userArea != null ? r.userArea : r.area || 0, typ = r.userType || r.type;
                if (!A) return;
                if (!r.doors.length && (typ === 'dry' || typ === 'wet' || typ === 'kitchen') && r.poly) out.push({ t: p.title + ' – ' + r.name + ': no door found into this room – the outline may be wrong or the door missed', room: [pi, ri], level: 'warn' });
                const key = typ === 'dry' && /bed/i.test(r.raw) ? 'bed' : typ;
                const rg = RANGE[key];
                if (rg && (A < rg[0] || A > rg[1])) out.push({ t: p.title + ' – ' + r.name + ': ' + k2(A) + ' m² is unusual for this room (' + rg[0] + '–' + rg[1] + ' m²)', room: [pi, ri], level: 'warn' });
                if ((typ === 'dry' || typ === 'kitchen') && /bed|living|salon|sitting|dining|dinning|office|study|kitchen|family/i.test(r.raw) && A >= 4) {
                    const wa = r.windows.reduce((s, w) => s + w.w * winH(w.w, w), 0);
                    if (wa < A / 10) out.push({ t: p.title + ' – ' + r.name + ': window area ' + k2(wa) + ' m² is below 1/10 of the floor (' + k2(A / 10) + ' m²) – daylight requirement', room: [pi, ri], level: 'info' });
                }
            });
            // overlapping outlines = the same floor counted twice
            const polys = rooms.filter(r => r.poly);
            for (let i = 0; i < polys.length; i++) for (let j = i + 1; j < polys.length; j++) {
                const a = polys[i], b = polys[j];
                if ((a.carve || []).includes(b) || (b.carve || []).includes(a)) continue;
                const inside = b.poly.filter(q => Core.pointInPolygon(q.x, q.y, a.poly)).length + a.poly.filter(q => Core.pointInPolygon(q.x, q.y, b.poly)).length;
                if (inside >= 3) out.push({ t: p.title + ': “' + a.name + '” and “' + b.name + '” overlap – one floor area may be counted twice', room: [pi, p.rooms.indexOf(b)], level: 'warn' });
            }
        });
        return out;
    }
    const round2 = v => Math.round(v * 100) / 100;
    const hHow = (res, key) => (res.sizes || {})[key] ? 'entered' : (res.auto || {})[key] ? 'from the ' + res.auto[key].how : 'assumed (standard)';
    function buildBoq(Q, res, src) {
        const out = [{ head: 'C. ARCHITECTURAL AND FINISHING WORKS', arch: true }];
        let sec = 0, it = 0;
        const head = t => { sec++; it = 0; out.push({ head: sec + '. ' + t, arch: true }); };
        const row = (desc, unit, qty, note, s) => { it++; out.push({ no: sec + '.' + it, desc, unit, qty: qty === null ? null : round2(qty), note: note || '', src: s || null, arch: true }); };
        const firstSrc = list => (list || []).find(Boolean) || null;
        const o = res.opts;
        head('BLOCK WORK');
        row('20 cm thick HCB wall (class C) bedded in cement-sand mortar 1:4, external and main walls', 'm²', Q.masonry[20], 'centre-line length × ' + (o.storey - o.slab).toFixed(2) + ' m less openings');
        if (Q.masonry[15] > 0.5) row('Ditto but 15 cm thick HCB wall', 'm²', Q.masonry[15]);
        if (Q.masonry[10] > 0.5) row('Ditto but 10 cm thick HCB partition wall', 'm²', Q.masonry[10]);
        if (Q.masonry[25] > 0.5) row('Walls 25 cm and thicker (double HCB / stone - check the type)', 'm²', Q.masonry[25], 'drawn 25 cm or more');
        if (Q.rcWall > 0.5) out.push({ desc: 'Note: ' + round2(Q.rcWall) + ' m of RC wall (hatched as concrete, on concrete layers or around lifts) is in the structural BOQ, not HCB', arch: true, sub: true });
        if (Q.retaining > 0.5) out.push({ desc: 'Note: ' + round2(Q.retaining) + ' m of basement perimeter wall is taken as RC retaining wall (structural BOQ), not HCB', arch: true, sub: true });
        const types = res.types || [];
        const typeRow = g => row(g.code + ' – ' + g.cat + ', ' + Math.round(g.w * 1000) + ' × ' + Math.round(g.h * 1000) + ' mm', 'No', g.count, 'width from the plan, height ' + hHow(res, g.hKey), { t: g.code, x: g.items[0].o.mid.x, y: g.items[0].o.mid.y, h: 20, frame: 'model' });
        const wood = types.filter(g => g.kind === 'door' && WOOD.has(g.cat)), metalD = types.filter(g => g.kind === 'door' && !WOOD.has(g.cat)), wins = types.filter(g => g.kind === 'window');
        head('CARPENTRY AND JOINERY');
        out.push({ desc: 'Internal doors – supply and fix complete with frame (architrave), ironmongery, lock and finish', arch: true, sub: true });
        wood.forEach(typeRow);
        if (!wood.length) out.push({ desc: 'No internal doors found', arch: true, sub: true });
        head('METAL AND ALUMINIUM WORKS');
        if (metalD.length) { out.push({ desc: 'External and balcony doors – metal / aluminium, complete with frame, ironmongery and glazing where glazed', arch: true, sub: true }); metalD.forEach(typeRow); }
        if (wins.length) { out.push({ desc: 'Windows, ventilators and glazed screens – aluminium profile frames, supply and fix', arch: true, sub: true }); wins.forEach(typeRow); }
        if (Q.rail > 0.5) row('Handrail / balustrade to balconies, terraces and stairs as detailed', 'm', Q.rail, 'measured along the rail lines on the plans');
        head('PLASTERING');
        row('Two coats cement-sand plaster to internal walls', 'm²', Q.plasterInt, 'room perimeters × ' + (o.storey - o.slab).toFixed(2) + ' m less openings');
        row('Ditto to ceilings (soffit of slabs)', 'm²', Q.ceiling, 'room areas, balconies and terraces excluded');
        row('Three coats cement-sand plaster to external walls', 'm²', Q.plasterExt, 'external wall length × storey ' + o.storey.toFixed(2) + ' m less openings');
        head('PAVING AND FLOORING');
        Object.keys(Q.floors).sort().forEach(m => row(m + ', bedded in cement-sand mortar', 'm²', Q.floors[m], 'net room areas', firstSrc(src.floors[m])));
        row('10 cm high ceramic tile skirting', 'm', Q.skirting, 'room perimeters less door widths (not in wet rooms)');
        row('20×30 cm ceramic wall tile to wet-room and kitchen walls', 'm²', Q.wallTile, o.wetTileH + ' m high in toilets / baths, ' + o.kitchenTileH + ' m band in kitchens');
        row('Marble window sill 270×30 mm', 'm', Q.sill, 'external window widths');
        if (Q.waterproof > 0.5) row('Cementitious waterproofing (2 coats) under tiles in wet rooms and balconies', 'm²', Q.waterproof, 'floor area + 30 cm upturn in wet rooms');
        head('PAINTING');
        row('Three coats plastic emulsion paint to internal plastered walls', 'm²', Q.paintInt, 'plastered walls less tiled areas');
        row('Ditto to ceilings', 'm²', Q.ceiling);
        row('Three coats weather-proof (quartz) paint to external walls', 'm²', Q.paintExt);
        head('GLAZING');
        const balc = types.filter(g => g.cat === DOOR_CATS[1]).reduce((a, g) => a + g.w * g.h * g.count * 0.7, 0);
        row('4 mm clear glass to windows, screens and glazed balcony doors', 'm²', Q.glazing + balc, 'window sizes' + (balc ? ' + 70 % of balcony doors' : ''));
        return out;
    }

    function recalc(res) { return compute(res); }

    // ── Excel ──────────────────────────────────────────────────────────
    function toWorkbook(res, info) {
        const XW = global.XlsxWriter || (typeof require !== 'undefined' ? require('./xlsx-writer.js') : null);
        const wb = new XW();
        const title = (info && info.project) || 'Drawing';
        const sh = wb.sheet('BOQ', [10, 70, 8, 12, 12, 16]);
        sh.row(['BILL OF QUANTITIES – ARCHITECTURAL AND FINISHING WORKS'], 'title');
        sh.row([title + (info && info.owner ? ' · ' + info.owner : '')]);
        sh.row([]);
        sh.row(['Item', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], 'head');
        for (const r of res.boq) {
            if (r.head) { sh.row(['', r.head], 'total'); continue; }
            if (r.sub) { sh.row(['', r.desc]); continue; }
            const n = sh.rows.length + 1;
            sh.row([r.no, r.desc, r.unit, r.qty === null ? '' : r.qty, '', { f: 'IF(E' + n + '="","",D' + n + '*E' + n + ')' }]);
        }
        const rs = wb.sheet('Rooms', [26, 34, 8, 10, 10, 26, 10, 10, 10, 10, 10, 30]);
        rs.row(['Floor plan', 'Room', '× floors', 'Area m²', 'Perim. m', 'Floor finish', 'Skirting m', 'Plaster m²', 'Wall tile m²', 'Paint m²', 'Ceiling m²', 'Note'], 'head');
        for (const p of res.plans) if (p.on) for (const r of p.rooms) rs.row([p.title, r.name, p.floors, round2(r.area), round2(r.per), r.material || '', round2(r.q.skirting), round2(r.q.plaster), round2(r.q.tile), round2(r.q.paint), round2(r.q.ceiling), r.flag || r.how]);
        const ds = wb.sheet('Door & window schedule', [8, 38, 10, 10, 8, 22]);
        ds.row(['Type', 'Category', 'Width mm', 'Height mm', 'No', 'Height from'], 'head');
        for (const g of res.types || []) ds.row([g.code, g.cat, Math.round(g.w * 1000), Math.round(g.h * 1000), g.count, hHow(res, g.hKey).replace(/^from the /, '')]);
        const ws = wb.sheet('Walls & openings', [26, 22, 12, 12, 12]);
        ws.row(['Floor plan', 'Item', 'Size', 'Qty / length', '× floors'], 'head');
        for (const p of res.plans) {
            if (!p.on) continue;
            for (const c of [25, 20, 15, 10]) { const L = p.walls.filter(w => w.cls === c); if (L.length) { ws.row([p.title, c + ' cm wall – external', '', round2(L.filter(w => w.ext).reduce((s, w) => s + w.len, 0)), p.floors]); ws.row([p.title, c + ' cm wall – internal', '', round2(L.filter(w => !w.ext).reduce((s, w) => s + w.len, 0)), p.floors]); } }
            const cnt = (arr, pre) => { const m = {}; arr.forEach(x => { m[x.w.toFixed(2)] = (m[x.w.toFixed(2)] || 0) + 1; }); return Object.keys(m).sort().map(w => [p.title, pre, Math.round(+w * 100) + ' cm wide', m[w], p.floors]); };
            cnt(p.doors, 'Door').forEach(r => ws.row(r)); cnt(p.windows, 'Window').forEach(r => ws.row(r));
        }
        const cs = wb.sheet('Check', [100]);
        cs.row(['Assumptions and items to check'], 'head');
        cs.row(['Drawing units: ' + res.units.name + ' (' + res.units.how + ')']);
        cs.row(['Storey height ' + res.opts.storey + ' m (' + res.storeyFrom + '), slab ' + res.opts.slab + ' m, doors ' + res.opts.doorH + ' m high, windows ' + res.opts.winH + ' m high unless entered']);
        for (const i of res.issues) cs.row([i]);
        for (const p of res.plans) for (const r of p.rooms) if (r.flag) cs.row([p.title + ' – ' + r.name + ': ' + r.flag]);
        return wb.build();
    }

    const ArchTakeoff = { DEFAULTS, analyse, recalc, compute, toWorkbook, flatten, detectUnits, floorsOf, isPlanTitle, roomType, layerRole, faceGraph };
    global.ArchTakeoff = ArchTakeoff;
    if (typeof module !== 'undefined' && module.exports) module.exports = ArchTakeoff;
})(typeof window !== 'undefined' ? window : globalThis);
