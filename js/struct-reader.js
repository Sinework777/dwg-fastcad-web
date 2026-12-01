/**
 * Structural layout reader – reads the structure out of an architectural floor plan by its geometry,
 * not by layer names (every office names its layers differently):
 *
 *   axes     the axis bubbles (a circle with a letter or number) standing in a row, and the line that
 *            runs into each; without bubbles the long centre / dashed lines, else the column lines
 *   columns  small rectangles – outlined, hatched, solid or four loose lines – that sit in a wall or on
 *            an axis crossing and repeat with the same size
 *   slab     the outer edge of the walls and rooms measured by the architectural reader (ArchTakeoff)
 *   stairs   the rooms named stair
 *   units    from the door leaves and dimension values (the file header is often wrong)
 *
 *   floors   the plan titles (GROUND FLOOR PLAN, 1st FLOOR PLAN, TYPICAL 2nd - 4th ...) give the floors of the
 *            building, bottom to top, and the plan each slab follows; the roof follows the top floor
 *
 * The plans of one building are laid over each other by their axes (reconcile): an axis read a little
 * differently on two plans becomes one axis, and a column found on one plan but missed on the next is
 * taken over. A grid that is not square to the sheet (rotated, skewed, curved) is recognised, and the layers
 * that hold its axes and columns are named for the drafter's own reader.
 *
 * The result is editable (the check screen of the structural drafting panel) and is turned into the
 * drafter's layout in millimetres by toLayout().
 */
(function (global) {
    'use strict';
    const req = n => (typeof window === 'undefined' && typeof require !== 'undefined' ? require(n) : null);
    const Core = () => global.CadCore || req('./cad-core.js');
    const AT = () => global.ArchTakeoff;

    const FURN_BLOCK = /bed|sofa|chair|table|tbl|desk|\bwc\b|^wc|toilet|basin|sink|shower|bath|tub|\bcar|tree|plant|people|person|tv|lamp|oven|range|stove|fridge|refrig|kitchen|cabinet|wardrobe|din\d|dining|urinal|bidet|counter|piano|vanity|cook|manhole/i;
    const COL_BLOCK = /colu?mn|kolon|pillar|(^|[-_ ])col([-_ \d]|$)|rectangular-co/i;
    const SOFT_HATCH = /grass|earth|gravel|sand|dots|wood|tile|net\b|net\d|brick|stone|insul|honey|cross|plast|swamp|sacncr|flex|angle|square|star|zigzag|tri/i;
    const HARD_HATCH = /^ansi3|solid|conc|^line$|steel|^jis|^iso|^ar-?con/i;
    const AXIS_LT = /center|centre|phantom|dash|dot|iso0[2-9]|iso1\d|^c$|hidden/i;
    const BUBBLE_TEXT = /^(?=.{1,4}$)[A-Z]{0,2}\d{0,2}[A-Z]?['′`"]{0,2}$/;

    const bbox = pts => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
    const polyArea = p => Math.abs(p.reduce((a, q, i) => a + q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y, 0)) / 2;
    const distSeg = (p, a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy; let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy); };
    /** Group nearby values: [{v: mean, items: [...]}], ascending. */
    function clusters(items, val, tol) {
        const s = items.slice().sort((a, b) => val(a) - val(b)), out = [];
        let g = null;
        for (const it of s) { if (g && val(it) - val(g.items[g.items.length - 1]) <= tol) g.items.push(it); else out.push(g = { items: [it] }); }
        for (const c of out) c.v = c.items.reduce((t, it) => t + val(it), 0) / c.items.length;
        return out;
    }

    /** Model space with blocks expanded, as simple shapes in drawing units. */
    /**
     * The roof as the architect calls it up in the notes of the drawing: the covering (EGA, corrugated sheet, tile),
     * the trusses (eucalyptus poles or steel hollow sections, their spacing), the purlins (size and spacing) and the pitch.
     * null where the drawing shows no sheeted roof: the roof is then the concrete slab.
     */
    function roofInfo(d, flat) {
      const T = (flat || flatten(d)).filter(e => e.t === 'T' && e.text && e.text.length < 90).map(e => String(e.text).replace(/\s+/g, ' ').trim().toUpperCase());
      const has = re => T.filter(t => re.test(t));
      const cover = has(/\bEGA\b|\bC\.?\s?I\.?\s?S\b|CORRUGATED|SHEET METAL RO|TILE ROOF/), truss = has(/TRUSS|RAFTER/), purl = has(/PURLIN/);
      if (!cover.length && !truss.length) return null;
      const count = l => { const m = new Map(); for (const t of l) m.set(t, (m.get(t) || 0) + 1); return [...m.entries()].sort((a, b) => b[1] - a[1]).map(q => q[0]); };
      const cv = count(cover), tr = count(truss), pu = count(purl), all = tr.concat(pu).join(' | ');
      const cm = (re, lo, hi) => { const m = re.exec(all); if (!m) return 0; const v = parseFloat(m[1]); return v >= lo && v <= hi ? v : 0; };
      // "C/C120CM TRUSS MEMBER", "C/C90CM5X7CM ZIGBA PURLIN", "5*7CM ZIGBA PURLIN", "Ø10 EUCALYPTUS ..."
      const tSp = (/C\/C\s*(\d{2,3})\s*CM[^|]*TRUSS/.exec(all) || [])[1], pSp = (/C\/C\s*(\d{2,3})\s*CM[^|]*PURLIN/.exec(all) || [])[1];
      const pSz = /(\d{1,2})\s*(?:CM|MM)?\s*[X*]\s*(\d{1,2})\s*(?:CM|MM)?[^|]*PURLIN/.exec(all), dia = cm(/[Ø@]\s*(\d{1,2})\s*(?:CM)?\s*(?:EUCALYPTUS|RAFTER|HORIZONTAL|DIAGONAL)/, 6, 20);
      const steel = /RHS|STEEL|METAL|LTZ/.test(tr.join(' ')) && !/EUCALYPT|ZIGBA|TIMBER|WOOD/.test(tr.join(' '));
      const pitchT = T.map(t => /(\d{1,2}(?:\.\d)?)\s*(?:°|DEG)/.exec(t)).filter(Boolean).map(m => parseFloat(m[1])).filter(v => v >= 8 && v <= 40)[0];
      const slopeT = T.map(t => /SLOPE\s*(\d{1,2}(?:\.\d)?)\s*%|(\d{1,2}(?:\.\d)?)\s*%\s*SLOPE/.exec(t)).filter(Boolean).map(m => parseFloat(m[1] || m[2])).filter(v => v >= 10 && v <= 80)[0];
      const b = pSz ? Math.min(+pSz[1], +pSz[2]) * 10 : 50, h = pSz ? Math.max(+pSz[1], +pSz[2]) * 10 : 70;
      return { material: steel ? 'rhs' : 'eucalyptus', spacing: tSp ? +tSp * 10 : 1200, pitch: pitchT || (slopeT ? Math.round(Math.atan(slopeT / 100) * 180 / Math.PI) : 15), memberDia: dia ? dia * 10 : undefined,
        purlin: { b, h, spacing: pSp ? +pSp * 10 : 900, material: steel && !/ZIGBA|TIMBER|WOOD/.test(pu.join(' ')) ? 'rhs' : 'zigba' },
        cover: (cv[0] || 'EGA ROOFING').replace(/ ROOF COVER| ROOFING/, ' ROOF SHEET'), source: cv.slice(0, 1).concat(tr.slice(0, 2), pu.slice(0, 1)) };
    }

    function flatten(d) {
        const C = Core(), M = C.M, out = [];
        const layLt = n => { const l = d.layers && d.layers[n]; return (l && l.linetype) || ''; };
        const lt = (e, layer) => { const t = e.linetype; return !t || /^by/i.test(t) ? layLt(layer) : t; };
        const insM = (e, blk) => { let m = M.translate(e.x || 0, e.y || 0); m = M.mul(m, M.rotate((e.rotation || 0) * Math.PI / 180)); m = M.mul(m, M.scale(e.sx === undefined ? 1 : e.sx, e.sy === undefined ? 1 : e.sy)); return M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0))); };
        const clean = t => String(t || '').replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\\[A-Za-z][^;]*;|[{}]/g, '').trim();
        const visit = (e, m, depth, inh, blk) => {
            const layer = (!e.layer || e.layer === '0') && inh ? inh : (e.layer || '0');
            const P = (x, y) => M.apply(m, x, y);
            switch (e.type) {
                case 'LINE': out.push({ t: 'L', layer, blk, lt: lt(e, layer), pts: [P(e.x1, e.y1), P(e.x2, e.y2)] }); return;
                case 'LWPOLYLINE': case 'POLYLINE': {
                    const pts = C.polylinePoints(e, 8).map(q => P(q.x, q.y));
                    if (pts.length > 1) out.push({ t: 'P', layer, blk, lt: lt(e, layer), pts, closed: !!(e.isClosed || e.closed) });
                    return;
                }
                case 'CIRCLE': { const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; out.push({ t: 'C', layer, blk, pts: [P(e.cx, e.cy)], r: e.r * sc }); return; }
                case 'HATCH': for (const l of e.loops || []) { const pts = C.polylinePoints({ points: l, isClosed: true }, 8).map(q => P(q.x, q.y)); if (pts.length > 2) out.push({ t: 'H', layer, blk, pts, closed: true, solid: !!e.solid, pat: e.pattern || '' }); } return;
                case 'SOLID': { const pts = (e.pts || []).map(q => P(q.x, q.y)); if (pts.length > 2) out.push({ t: 'H', layer, blk, pts, closed: true, solid: true, pat: 'SOLID' }); return; }
                case 'TEXT': case 'MTEXT': { const t = clean(e.text); if (t) out.push({ t: 'T', layer, blk, pts: [P(e.x || 0, e.y || 0)], text: t }); return; }
                case 'INSERT': {
                    const b = d.blocks && d.blocks[e.name];
                    if (!b || depth > 4 || /^\*/.test(e.name)) return;
                    for (const a of e.attribs || []) if (a.text) out.push({ t: 'T', layer, blk: e.name, pts: [{ x: a.x, y: a.y }], text: clean(a.text) });
                    const bm = M.mul(m, insM(e, b));
                    for (const c of b.entities || []) visit(c, bm, depth + 1, layer, e.name);
                    return;
                }
                default: return;
            }
        };
        const I = M.identity();
        for (const e of d.entities || []) if ((e.space || 'model') === 'model') visit(e, I, 0, null, null);
        return out;
    }

    // ── slab edge: outer boundary of the rooms and walls, on a 100 mm raster ─────────────────────────
    function footprint(polys, walls, cell) {
        const all = []; polys.forEach(p => all.push(...p)); walls.forEach(w => all.push(w.a, w.b));
        if (all.length < 3) return null;
        const b = bbox(all), pad = 4, nx = Math.ceil(b.w / cell) + 2 * pad, ny = Math.ceil(b.h / cell) + 2 * pad;
        if (nx * ny > 4e6 || nx < 3 || ny < 3) return null;
        const X0 = b.x0 - pad * cell, Y0 = b.y0 - pad * cell;
        let g = new Uint8Array(nx * ny);
        for (const p of polys) {                                    // scan-line fill
            const pb = bbox(p), j0 = Math.max(0, Math.floor((pb.y0 - Y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((pb.y1 - Y0) / cell));
            for (let j = j0; j <= j1; j++) {
                const y = Y0 + (j + 0.5) * cell, xs = [];
                for (let i = 0; i < p.length; i++) { const a = p[i], c = p[(i + 1) % p.length]; if ((a.y > y) !== (c.y > y)) xs.push(a.x + (c.x - a.x) * (y - a.y) / (c.y - a.y)); }
                xs.sort((u, v) => u - v);
                for (let n = 0; n + 1 < xs.length; n += 2) { const i0 = Math.max(0, Math.ceil((xs[n] - X0) / cell - 0.5)), i1 = Math.min(nx - 1, Math.floor((xs[n + 1] - X0) / cell - 0.5)); for (let i = i0; i <= i1; i++) g[j * nx + i] = 1; }
            }
        }
        for (const w of walls) {                                     // wall bands
            const r = (w.t || 200) / 2 + cell * 0.5, wb = bbox([w.a, w.b]);
            const i0 = Math.max(0, Math.floor((wb.x0 - r - X0) / cell)), i1 = Math.min(nx - 1, Math.ceil((wb.x1 + r - X0) / cell));
            const j0 = Math.max(0, Math.floor((wb.y0 - r - Y0) / cell)), j1 = Math.min(ny - 1, Math.ceil((wb.y1 + r - Y0) / cell));
            for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) if (!g[j * nx + i] && distSeg({ x: X0 + (i + 0.5) * cell, y: Y0 + (j + 0.5) * cell }, w.a, w.b) <= r) g[j * nx + i] = 1;
        }
        const morph = (src, grow) => { const o = new Uint8Array(nx * ny); for (let j = 1; j < ny - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; let v = src[k]; if (grow) v = v || src[k - 1] || src[k + 1] || src[k - nx] || src[k + nx] || src[k - nx - 1] || src[k - nx + 1] || src[k + nx - 1] || src[k + nx + 1]; else v = v && src[k - 1] && src[k + 1] && src[k - nx] && src[k + nx] && src[k - nx - 1] && src[k - nx + 1] && src[k + nx - 1] && src[k + nx + 1]; o[k] = v ? 1 : 0; } return o; };
        g = morph(morph(morph(morph(g, true), true), false), false);   // close slits up to 400 mm
        // Rooms that were not closed (door gaps, halls with no name) leave the inside open. A cell that has
        // building on both sides in its row and in its column is inside: L and U shapes keep their notch.
        // parts up to 3 m apart in a row or a column are one building (a passage or a stair between them)
        {
            const G = Math.round(3000 / cell), add = [];
            for (let j = 0; j < ny; j++) { let last = -1; for (let i = 0; i < nx; i++) if (g[j * nx + i]) { if (last >= 0 && i - last > 1 && i - last <= G) for (let q = last + 1; q < i; q++) add.push(j * nx + q); last = i; } }
            for (let i = 0; i < nx; i++) { let last = -1; for (let j = 0; j < ny; j++) if (g[j * nx + i]) { if (last >= 0 && j - last > 1 && j - last <= G) for (let q = last + 1; q < j; q++) add.push(q * nx + i); last = j; } }
            for (const k of add) g[k] = 1;
        }
        for (let pass = 0; pass < 4; pass++) {
            const r0 = new Int32Array(ny).fill(-1), r1 = new Int32Array(ny).fill(-1), c0 = new Int32Array(nx).fill(-1), c1 = new Int32Array(nx).fill(-1);
            for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) if (g[j * nx + i]) { if (r0[j] < 0) r0[j] = i; r1[j] = i; if (c0[i] < 0) c0[i] = j; c1[i] = j; }
            let ch = 0;
            for (let j = 0; j < ny; j++) for (let i = r0[j]; i >= 0 && i <= r1[j]; i++) if (!g[j * nx + i] && c0[i] >= 0 && j > c0[i] && j < c1[i]) { g[j * nx + i] = 1; ch++; }
            if (!ch) break;
        }
        // outside = what a flood from the border reaches; everything else is building (holes filled)
        const out = new Uint8Array(nx * ny), st = [];
        const push = k => { if (!g[k] && !out[k]) { out[k] = 1; st.push(k); } };
        for (let i = 0; i < nx; i++) { push(i); push((ny - 1) * nx + i); }
        for (let j = 0; j < ny; j++) { push(j * nx); push(j * nx + nx - 1); }
        while (st.length) { const k = st.pop(), i = k % nx, j = (k - i) / nx; if (i > 0) push(k - 1); if (i < nx - 1) push(k + 1); if (j > 0) push(k - nx); if (j < ny - 1) push(k + nx); }
        // largest connected piece
        const lab = new Int32Array(nx * ny); let best = 0, bestN = 0, n = 0;
        for (let k0 = 0; k0 < nx * ny; k0++) {
            if (out[k0] || lab[k0]) continue;
            n++; let cnt = 0; lab[k0] = n; st.push(k0);
            while (st.length) { const k = st.pop(); cnt++; for (const q of [k - 1, k + 1, k - nx, k + nx]) if (q >= 0 && q < nx * ny && !out[q] && !lab[q]) { lab[q] = n; st.push(q); } }
            if (cnt > bestN) { bestN = cnt; best = n; }
        }
        if (!best) return null;
        // boundary edges, building on the left
        const inC = (i, j) => i >= 0 && j >= 0 && i < nx && j < ny && lab[j * nx + i] === best;
        const next = new Map(), key = (i, j) => j * (nx + 1) + i;
        const edge = (a, c) => { const l = next.get(a); if (l) l.push(c); else next.set(a, [c]); };
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            if (!inC(i, j)) continue;
            if (!inC(i, j - 1)) edge(key(i, j), key(i + 1, j));
            if (!inC(i + 1, j)) edge(key(i + 1, j), key(i + 1, j + 1));
            if (!inC(i, j + 1)) edge(key(i + 1, j + 1), key(i, j + 1));
            if (!inC(i - 1, j)) edge(key(i, j + 1), key(i, j));
        }
        let loop = null, loopA = 0;
        for (const start of [...next.keys()]) {
            const l0 = next.get(start); if (!l0 || !l0.length) continue;
            const pts = []; let cur = start, guard = 0;
            while (guard++ < 4e6) { const l = next.get(cur); if (!l || !l.length) break; const nx2 = l.pop(); pts.push({ x: X0 + (cur % (nx + 1)) * cell, y: Y0 + Math.floor(cur / (nx + 1)) * cell }); cur = nx2; if (cur === start) break; }
            const A = pts.length > 2 ? polyArea(pts) : 0;
            if (A > loopA) { loopA = A; loop = pts; }
        }
        if (!loop) return null;
        return { poly: simplify(loop, cell * 1.5), area: loopA };
    }
    /** Douglas–Peucker on a closed ring, then drop collinear points. */
    function simplify(ring, tol) {
        if (ring.length < 5) return ring;
        let far = 0, fd = -1; for (let i = 1; i < ring.length; i++) { const dd = Math.hypot(ring[i].x - ring[0].x, ring[i].y - ring[0].y); if (dd > fd) { fd = dd; far = i; } }
        const dp = pts => {
            if (pts.length < 3) return pts.slice(0, -1);
            let m = 0, md = -1; const a = pts[0], b = pts[pts.length - 1];
            for (let i = 1; i < pts.length - 1; i++) { const dd = distSeg(pts[i], a, b); if (dd > md) { md = dd; m = i; } }
            if (md <= tol) return [a];
            return dp(pts.slice(0, m + 1)).concat(dp(pts.slice(m)));
        };
        const r = dp(ring.slice(0, far + 1)).concat(dp(ring.slice(far).concat([ring[0]])));
        // square up: nearly horizontal / vertical edges become exact
        const out = r.map(p => ({ x: p.x, y: p.y }));
        for (let i = 0; i < out.length; i++) { const a = out[i], b = out[(i + 1) % out.length]; if (Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) > 4 * tol) b.x = a.x; else if (Math.abs(a.y - b.y) <= tol && Math.abs(a.x - b.x) > 4 * tol) b.y = a.y; }
        return out.filter((p, i) => { const a = out[(i + out.length - 1) % out.length], b = out[(i + 1) % out.length]; return Math.abs((p.x - a.x) * (b.y - a.y) - (p.y - a.y) * (b.x - a.x)) > 1 && Math.hypot(p.x - a.x, p.y - a.y) > 1; });
    }

    // ── axes ──────────────────────────────────────────────────────────────────────────────────────────
    function readAxes(E, ext, near) {
        const reach = 9000, close = p => !near || (p.x > near.x0 - reach && p.x < near.x1 + reach && p.y > near.y0 - reach && p.y < near.y1 + reach);
        const circ = E.filter(e => e.t === 'C' && e.r >= 120 && e.r <= 650 && close(e.pts[0]));
        const txt = E.filter(e => e.t === 'T' && BUBBLE_TEXT.test(e.text.toUpperCase()));
        let bub = [];
        for (const c of circ) {
            let lab = null, bd = Infinity;
            for (const t of txt) { const dd = Math.hypot(t.pts[0].x - c.pts[0].x, t.pts[0].y - c.pts[0].y); if (dd < c.r * 1.15 && dd < bd) { bd = dd; lab = t.text.toUpperCase(); } }
            if (lab) bub.push({ x: c.pts[0].x, y: c.pts[0].y, r: c.r, label: lab, layer: c.layer });
        }
        bub = bub.filter((b, i) => !bub.slice(0, i).some(o => Math.hypot(o.x - b.x, o.y - b.y) < b.r * 0.5));
        const out = { xs: [], ys: [], how: '', bubbles: bub.length, oblique: 0, attached: 0, gridLayers: [] };
        {
            const segs = [];
            for (const e of E) { if (e.t !== 'L' && e.t !== 'P') continue; for (let i = 0; i + 1 < e.pts.length; i++) { const a = e.pts[i], b = e.pts[i + 1]; if (Math.hypot(a.x - b.x, a.y - b.y) >= 1500) segs.push({ a, b, layer: e.layer }); } }
            const lay = {};
            for (const b of bub) {
                let best = null, bd = Infinity;
                for (const g of segs) {
                    const L = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y), off = Math.abs((b.x - g.a.x) * (g.b.y - g.a.y) - (b.y - g.a.y) * (g.b.x - g.a.x)) / L;
                    if (off > b.r * 0.6) continue;
                    const end = Math.min(Math.hypot(b.x - g.a.x, b.y - g.a.y), Math.hypot(b.x - g.b.x, b.y - g.b.y));
                    if (end > b.r * 2.2) continue;
                    if (off < bd) { bd = off; best = g; }
                }
                if (!best) continue;
                out.attached++; lay[best.layer] = (lay[best.layer] || 0) + 1;
                let ang = Math.atan2(best.b.y - best.a.y, best.b.x - best.a.x) * 180 / Math.PI; ang = ((ang % 180) + 180) % 180;
                if (Math.min(ang, Math.abs(ang - 90), 180 - ang) > 1.5) out.oblique++;
            }
            out.gridLayers = Object.entries(lay).sort((a, b) => b[1] - a[1]).filter(([, n], i, l) => n >= Math.max(2, l[0][1] * 0.3)).map(([k]) => k);
        }
        // long straight lines an axis could be drawn with
        const lines = [];
        for (const e of E) {
            if (e.t !== 'L' && e.t !== 'P') continue;
            for (let i = 0; i + 1 < e.pts.length; i++) {
                const a = e.pts[i], b = e.pts[i + 1], dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y), L = Math.hypot(dx, dy);
                if (L < 1500) continue;
                if (dx < L * 0.004) lines.push({ v: true, at: (a.x + b.x) / 2, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y), L, lt: e.lt, layer: e.layer });
                else if (dy < L * 0.004) lines.push({ v: false, at: (a.y + b.y) / 2, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x), L, lt: e.lt, layer: e.layer });
            }
        }
        if (bub.length >= 3) {
            // the axis bubbles are the largest set of equal circles on one layer (section marks and room tags differ)
            const sets = {}; for (const b of bub) { const k = b.layer + '|' + Math.round(Math.log(b.r) / Math.log(1.12)); (sets[k] = sets[k] || []).push(b); }
            const main = Object.values(sets).sort((a, b) => b.length - a.length)[0], rm = main[0].r;
            const fam = bub.filter(b => Math.abs(b.r - rm) <= rm * 0.07 && (b.layer === main[0].layer || main.length < 3));
            // bubbles of the X axes stand in a row (same y), those of the Y axes in a column (same x)
            const pick = (along, across) => {
                const res = [];
                for (const row of clusters(fam, across, rm * 1.2)) {
                    const sep = clusters(row.items, along, 300);
                    if (sep.length < 2 || new Set(row.items.map(b => b.label)).size < 2) continue;
                    for (const s of sep) res.push({ b: s.items[0], n: sep.length });
                }
                return res;
            };
            const rows = pick(b => b.x, b => b.y), cols = pick(b => b.y, b => b.x);
            const inRow = new Map(rows.map(r => [r.b, r.n])), inCol = new Map(cols.map(r => [r.b, r.n]));
            const ax = (list, other, vertical) => {
                const vals = [];
                for (const { b, n } of list) {
                    if (other.has(b) && other.get(b) > n) continue;
                    // the axis line runs into the bubble: take its position (drawn more exactly than the bubble)
                    let at = vertical ? b.x : b.y, best = Infinity;
                    for (const l of lines) {
                        if (l.v !== vertical) continue;
                        const off = Math.abs(l.at - (vertical ? b.x : b.y)); if (off > b.r) continue;
                        const c = vertical ? b.y : b.x, gap = c < l.lo ? l.lo - c : c > l.hi ? c - l.hi : 0;
                        if (gap > b.r * 4) continue;
                        if (off < best) { best = off; at = l.at; }
                    }
                    vals.push({ v: at, label: b.label });
                }
                return clusters(vals, o => o.v, 60).map(c => ({ v: c.v, label: c.items[0].label }));
            };
            out.xs = ax(rows, inCol, true); out.ys = ax(cols, inRow, false);
            if (out.xs.length >= 2 || out.ys.length >= 2) out.how = 'axis bubbles';
        }
        // centre / dashed lines that cross most of the building (used where a direction has no bubbles)
        const dashed = vertical => {
            const need = Math.max(3000, 0.5 * (vertical ? ext.h : ext.w));
            const l = lines.filter(q => q.v === vertical && q.L >= need && (AXIS_LT.test(q.lt || '') || (AT() && AT().layerRole(q.layer) === 'axis')));
            return clusters(l, q => q.at, 60).map(c => ({ v: c.v, label: '' }));
        };
        out.lineXs = dashed(true); out.lineYs = dashed(false);
        return out;
    }

    // ── columns ───────────────────────────────────────────────────────────────────────────────────────
    function rectCandidates(E) {
        const cand = [];
        const add = (b, e, kind) => {
            if (b.w < 140 || b.h < 140 || b.w > 1300 || b.h > 1300 || Math.max(b.w, b.h) / Math.min(b.w, b.h) > 4.6) return;
            cand.push({ x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2, b: b.w, h: b.h, kind, layer: e.layer, blk: e.blk || '', hatch: kind === 'H' && (e.solid || HARD_HATCH.test(e.pat || '')), soft: kind === 'H' && !e.solid && SOFT_HATCH.test(e.pat || '') });
        };
        const hs = new Map(), vs = new Map(), q = v => Math.round(v / 5);
        for (const e of E) {
            if (e.t === 'H' || (e.t === 'P' && e.pts.length >= 4 && (e.closed || Math.hypot(e.pts[0].x - e.pts[e.pts.length - 1].x, e.pts[0].y - e.pts[e.pts.length - 1].y) < 5))) {
                const b = bbox(e.pts); if (b.w > 0 && b.h > 0 && polyArea(e.pts) >= 0.9 * b.w * b.h) add(b, e, e.t);
            } else if (e.t === 'C' && e.r >= 100 && e.r <= 450) {
                // round columns are read only when hatched (see the grouping); kept as a candidate
                cand.push({ x: e.pts[0].x, y: e.pts[0].y, b: 2 * e.r, h: 2 * e.r, kind: 'C', layer: e.layer, blk: e.blk || '', hatch: false, round: true });
            }
            if (e.t === 'L' || (e.t === 'P' && !e.closed && e.pts.length <= 4)) for (let i = 0; i + 1 < e.pts.length; i++) {
                const a = e.pts[i], c = e.pts[i + 1], dx = Math.abs(a.x - c.x), dy = Math.abs(a.y - c.y), L = Math.hypot(dx, dy);
                if (L < 140 || L > 1300) continue;
                if (dy < 2) hs.set(q(Math.min(a.x, c.x)) + ',' + q(a.y) + ',' + q(Math.max(a.x, c.x)), e);
                else if (dx < 2) { const k0 = q(a.x) + ',' + q(Math.min(a.y, c.y)); if (!vs.has(k0)) vs.set(k0, []); vs.get(k0).push({ y1: q(Math.max(a.y, c.y)), e }); }
            }
        }
        // four loose lines that close a rectangle
        for (const [k, e] of hs) {
            const [x0, y0, x1] = k.split(',').map(Number);
            for (const v of vs.get(x0 + ',' + y0) || []) {
                if (!(vs.get(x1 + ',' + y0) || []).some(o => o.y1 === v.y1) || !hs.has(x0 + ',' + v.y1 + ',' + x1)) continue;
                add({ x0: x0 * 5, y0: y0 * 5, x1: x1 * 5, y1: v.y1 * 5, w: (x1 - x0) * 5, h: (v.y1 - y0) * 5 }, e, 'L');
            }
        }
        return cand.length > 6000 ? cand.slice(0, 6000) : cand;
    }

    /** Layers that hold many small right-angled closed shapes (columns drawn at any angle), most first. */
    function columnLayers(E) {
        const role = n => (AT() ? AT().layerRole(n) : 'other'), cnt = {};
        for (const e of E) {
            if (e.t !== 'P' && e.t !== 'H') continue;
            const q = e.pts.length === 5 && Math.hypot(e.pts[0].x - e.pts[4].x, e.pts[0].y - e.pts[4].y) < 5 ? e.pts.slice(0, 4) : e.pts;
            if (q.length !== 4 || !(e.closed || q !== e.pts)) continue;
            const u = { x: q[1].x - q[0].x, y: q[1].y - q[0].y }, v = { x: q[2].x - q[1].x, y: q[2].y - q[1].y }, a = Math.hypot(u.x, u.y), b = Math.hypot(v.x, v.y);
            if (a < 140 || b < 140 || a > 1300 || b > 1300 || Math.max(a, b) / Math.min(a, b) > 4.6) continue;
            if (Math.abs(u.x * v.x + u.y * v.y) > 0.03 * a * b) continue;
            if (FURN_BLOCK.test(e.blk || '') || ['furn', 'door', 'window', 'stair'].includes(role(e.layer))) continue;
            cnt[e.layer] = (cnt[e.layer] || 0) + 1;
        }
        return Object.entries(cnt).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1]).slice(0, 2).map(([k]) => k);
    }

    function readColumns(E, walls, axes) {
        const cand = rectCandidates(E), role = n => (AT() ? AT().layerRole(n) : 'other');
        // shapes drawn on top of each other are one column: outline + hatch, or structure + plaster line
        const cell = new Map(), ck = (x, y) => Math.round(x / 200) + ',' + Math.round(y / 200), groups = [];
        for (const c of cand) {
            let g = null;
            const gx = Math.round(c.x / 200), gy = Math.round(c.y / 200);
            for (let i = -1; i <= 1 && !g; i++) for (let j = -1; j <= 1 && !g; j++) for (const o of cell.get((gx + i) + ',' + (gy + j)) || []) {
                const m = o.items[0];
                if (Math.hypot(m.x - c.x, m.y - c.y) <= 45 && Math.max(m.b, c.b) / Math.min(m.b, c.b) <= 1.4 && Math.max(m.h, c.h) / Math.min(m.h, c.h) <= 1.4) { g = o; break; }
            }
            if (g) g.items.push(c);
            else { g = { items: [c] }; groups.push(g); const kk = ck(c.x, c.y); if (!cell.has(kk)) cell.set(kk, []); cell.get(kk).push(g); }
        }
        const xs = axes.xs.map(a => a.v), ys = axes.ys.map(a => a.v);
        const near = (arr, v, tol) => arr.some(a => Math.abs(a - v) <= tol);
        const list = [];
        for (const g of groups) {
            const it = g.items, hatched = it.filter(c => c.hatch), rect = it.filter(c => !c.round);
            const bare = !rect.length && !hatched.length;                    // a circle with no hatch: a column only on an axis crossing
            if (it.every(c => c.soft)) continue;
            // the structural size: the hatched shape, else the innermost outline (the outer one is plaster)
            const pick = (hatched.length ? hatched : bare ? it : rect).slice().sort((a, b) => a.b * a.h - b.b * b.h)[0];
            const lay = it.map(c => c.layer), roles = lay.map(role);
            const furn = roles.some(r => r === 'furn' || r === 'door' || r === 'window' || r === 'stair') || it.some(c => FURN_BLOCK.test(c.blk));
            const tol = Math.max(pick.b, pick.h) / 2 + 80;
            const onWall = walls.some(w => distSeg(pick, w.a, w.b) <= Math.max(pick.b, pick.h) / 2 + 60);
            const onX = near(xs, pick.x, tol + 150), onY = near(ys, pick.y, tol + 150);
            let score = 0;
            if (hatched.length) score += 3;
            if (roles.includes('struct')) score += 3;
            else if (it.some(c => COL_BLOCK.test(c.blk))) score += 3;
            if (furn) score -= 6;
            if (onWall) score += 2;
            if (onX && onY) score += 2; else if (onX || onY) score += 1;
            if (bare) { if (!(near(xs, pick.x, 90) && near(ys, pick.y, 90))) continue; score += 2; }
            list.push({ x: pick.x, y: pick.y, b: Math.round(pick.b / 10) * 10, h: Math.round(pick.h / 10) * 10, round: !!pick.round, score, hatched: hatched.length > 0, layer: pick.layer, blk: pick.blk, fam: Math.round(pick.b / 40) + 'x' + Math.round(pick.h / 40) + '|' + pick.layer + '|' + pick.blk });
        }
        const famN = {}; for (const c of list) famN[c.fam] = (famN[c.fam] || 0) + 1;
        for (const c of list) { c.n = Math.max(famN[c.fam], famN[Math.round(c.h / 40) + 'x' + Math.round(c.b / 40) + '|' + c.layer + '|' + c.blk] || 0); if (c.n >= 4) c.score += 1; }
        let ok = list.filter(c => c.score >= 4);
        // the same shape on the same layer as accepted columns is a column too (e.g. one standing free in a hall)
        const fams = new Set(ok.map(c => c.fam));
        ok = ok.concat(list.filter(c => c.score >= 2 && c.score < 4 && fams.has(c.fam)));
        // one column per place
        ok.sort((a, b) => b.score - a.score);
        const kept = [];
        for (const c of ok) if (!kept.some(o => Math.abs(o.x - c.x) < (o.b + c.b) / 2 * 0.8 && Math.abs(o.y - c.y) < (o.h + c.h) / 2 * 0.8)) kept.push(c);
        return kept;
    }

    // ── stair wells from the treads ──────────────────────────────────────────────────────────────────────────
    /**
     * A flight is drawn as a row of equal parallel lines 220 to 340 mm apart, 0.8 to 2.2 m long. Rows that stand
     * together (two flights and their landing) are one stair well: its bounding rectangle.
     */
    function stairWells(E) {
        const runs = [];
        for (const vert of [false, true]) {
            const L = [];
            for (const e of E) {
                if (e.t !== 'L' && e.t !== 'P') continue;
                for (let i = 0; i + 1 < e.pts.length; i++) {
                    const a = e.pts[i], b = e.pts[i + 1], dx = Math.abs(a.x - b.x), dy = Math.abs(a.y - b.y), len = Math.hypot(dx, dy);
                    if (len < 800 || len > 2200) continue;
                    if (!vert && dy < 3) L.push({ at: a.y, lo: Math.min(a.x, b.x), hi: Math.max(a.x, b.x) });
                    else if (vert && dx < 3) L.push({ at: a.x, lo: Math.min(a.y, b.y), hi: Math.max(a.y, b.y) });
                }
            }
            L.sort((p, q) => p.at - q.at);
            const used = new Set();
            for (let i = 0; i < L.length; i++) {
                if (used.has(i)) continue;
                const chain = [i]; let last = L[i], step = 0;
                for (let j = i + 1; j < L.length && L[j].at - last.at <= 345; j++) {
                    if (used.has(j)) continue;
                    const q = L[j], d = q.at - last.at;
                    if (d < 215 || Math.abs(q.lo - last.lo) > 60 || Math.abs(q.hi - last.hi) > 60) continue;
                    if (step && Math.abs(d - step) > 25) continue;
                    step = step || d; chain.push(j); last = q;
                }
                if (chain.length < 5) continue;
                chain.forEach(k => used.add(k));
                const f = L[chain[0]], t = L[chain[chain.length - 1]];
                // tread lines upright on the sheet: the flight runs along X; level: along Y
                runs.push(Object.assign(vert ? { x0: f.at, x1: t.at, y0: f.lo, y1: f.hi } : { x0: f.lo, x1: f.hi, y0: f.at, y1: t.at }, { dir: vert ? 'X' : 'Y', lines: chain.length, going: step, width: f.hi - f.lo }));
            }
        }
        // a flight drawn in two pieces (cut by the break line): pieces in line, one after the other, are one flight
        for (let i = 0; i < runs.length; i++) for (let j = 0; j < runs.length; j++) {
            const a = runs[i], b = runs[j]; if (!a || !b || i === j || a.dir !== b.dir) continue;
            const X = a.dir === 'X', lat = X ? [a.y0, a.y1, b.y0, b.y1] : [a.x0, a.x1, b.x0, b.x1], gap = X ? b.x0 - a.x1 : b.y0 - a.y1;
            if (Math.abs(lat[0] - lat[2]) > 80 || Math.abs(lat[1] - lat[3]) > 80 || gap <= 0 || gap > 3.2 * a.going || Math.abs(a.going - b.going) > 25) continue;
            a.lines += b.lines + Math.max(0, Math.round(gap / a.going) - 1); if (X) a.x1 = b.x1; else a.y1 = b.y1;
            runs[j] = null; j = -1;
        }
        for (let i = runs.length - 1; i >= 0; i--) if (!runs[i]) runs.splice(i, 1);
        // flights of one stair touch or stand within 1.6 m of each other
        const wells = [];
        for (const r of runs) {
            const w = wells.find(o => r.x0 <= o.x1 + 1600 && r.x1 >= o.x0 - 1600 && r.y0 <= o.y1 + 1600 && r.y1 >= o.y0 - 1600);
            if (w) { w.x0 = Math.min(w.x0, r.x0); w.x1 = Math.max(w.x1, r.x1); w.y0 = Math.min(w.y0, r.y0); w.y1 = Math.max(w.y1, r.y1); w.n++; w.runs.push(r); } else wells.push({ n: 1, x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y1, runs: [r] });
        }
        // the flights of each well: direction, going, width, risers, and where they start and end
        for (const w of wells) {
            const nx = w.runs.filter(r => r.dir === 'X').length, dir = nx * 2 >= w.runs.length ? 'X' : 'Y', fl = w.runs.filter(r => r.dir === dir);
            const med = a => a.slice().sort((p, q) => p - q)[Math.floor(a.length / 2)];
            w.info = { cx: (w.x0 + w.x1) / 2, cy: (w.y0 + w.y1) / 2, dir, going: med(fl.map(r => r.going)), width: med(fl.map(r => r.width)), risers: Math.max(...fl.map(r => r.lines)), flights: fl.length,
                from: Math.min(...fl.map(r => (dir === 'X' ? r.x0 : r.y0))), to: Math.max(...fl.map(r => (dir === 'X' ? r.x1 : r.y1))) };
        }
        // the end the stair is entered at: the UP mark (or the far end from a DN mark) lies at the foot of the first flight
        const marks = E.filter(e => e.t === 'T' && /^(UP|DN|DOWN|UPSTAIRS?)\.?$/i.test(String(e.text || '').trim()));
        for (const w of wells) {
            const m = marks.filter(e => { const q = e.pts[0]; return q.x > w.x0 - 600 && q.x < w.x1 + 600 && q.y > w.y0 - 600 && q.y < w.y1 + 600; });
            const up = m.find(e => /^UP/i.test(e.text.trim())), dn = m.find(e => /^D/i.test(e.text.trim())), mk = up || dn; if (!mk) continue;
            const v = w.info.dir === 'X' ? mk.pts[0].x : mk.pts[0].y, mid = (w.info.from + w.info.to) / 2;
            if (Math.abs(v - mid) < 0.15 * (w.info.to - w.info.from)) continue;          // written in the middle of the flight: it says nothing of the end
            const low = v < mid; w.info.entry = (up ? low : !low) ? 'low' : 'high';
        }
        return wells.filter(w => w.x1 - w.x0 >= 900 && w.y1 - w.y0 >= 900 && w.x1 - w.x0 <= 8000 && w.y1 - w.y0 <= 8000);
    }

    // ── main ──────────────────────────────────────────────────────────────────────────────────────────
    /**
     * @param d     the viewer's drawing
     * @param opts  { box: {minX,minY,maxX,maxY} | null, ar: ArchTakeoff.analyse result | null, plan: one of ar.plans | null, flat: flatten(d) cache }
     */
    function read(d, opts) {
        opts = opts || {};
        const notes = [], ar = opts.ar || null, plan = opts.plan || null;
        const km = ar && ar.units ? ar.units.k * ((plan && plan.kScale) || 1) : 0.01;      // metres per drawing unit
        const s = km * 1000;                                                                // mm per drawing unit
        const unitName = ar && ar.units ? ar.units.name + ' (' + ar.units.how + ')' : 'cm (assumed)';
        const box = opts.box, flat = opts.flat || flatten(d);
        const W = box ? box.maxX - box.minX : Infinity, H = box ? box.maxY - box.minY : Infinity;
        const E = [];
        for (const e of flat) {
            const b = bbox(e.pts);
            if (box) { const cx = (b.x0 + b.x1) / 2, cy = (b.y0 + b.y1) / 2; if (cx < box.minX || cx > box.maxX || cy < box.minY || cy > box.maxY || b.w > W * 1.3 || b.h > H * 1.3) continue; }
            E.push(Object.assign({}, e, { pts: e.pts.map(p => ({ x: p.x * s, y: p.y * s })), r: e.r ? e.r * s : undefined }));
        }
        const mm = p => ({ x: p.x * s, y: p.y * s });
        const walls = plan ? plan.walls.map(w => ({ a: mm(w.a), b: mm(w.b), t: (w.t || 0.2) * 1000, ext: !!w.ext })) : [];
        const rooms = plan ? plan.rooms.filter(r => r.poly && r.poly.length > 2) : [];
        const roomPolys = rooms.filter(r => r.type !== 'park').map(r => r.poly.map(mm));
        const stairs = rooms.filter(r => r.type === 'stair').map(r => { const b = bbox(r.poly.map(mm)); return [{ x: b.x0, y: b.y0 }, { x: b.x1, y: b.y0 }, { x: b.x1, y: b.y1 }, { x: b.x0, y: b.y1 }]; });

        // stair wells the room names did not give: from the tread lines
        {
            const mid = o => ({ x: o.reduce((t, q) => t + q.x, 0) / o.length, y: o.reduce((t, q) => t + q.y, 0) / o.length }), lim = walls.length > 3 ? bbox(walls.flatMap(w => [w.a, w.b])) : null;
            let n = 0;
            for (const w of stairWells(E)) {
                const c = { x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2 };
                if (lim && (c.x < lim.x0 || c.x > lim.x1 || c.y < lim.y0 || c.y > lim.y1)) continue;         // a stair detail beside the plan
                // a room named stair already gives the well: the treads add its flights
                const named = stairs.find(o => { const b = bbox(o), m = mid(o); return (c.x > b.x0 && c.x < b.x1 && c.y > b.y0 && c.y < b.y1) || (m.x > w.x0 && m.x < w.x1 && m.y > w.y0 && m.y < w.y1); });
                if (named) { if (!named.info) named.info = w.info; continue; }
                const poly = [{ x: w.x0, y: w.y0 }, { x: w.x1, y: w.y0 }, { x: w.x1, y: w.y1 }, { x: w.x0, y: w.y1 }]; poly.info = w.info;
                stairs.push(poly); n++;
            }
            if (n) notes.push('Stair wells: ' + n + ' found from the tread lines (no room there is named stair).');
            const got = stairs.filter(o => o.info);
            if (got.length) notes.push('Stair flights: ' + got.map(o => o.info.flights + ' flight(s) along ' + o.info.dir + ', ' + o.info.risers + ' risers drawn, going ' + Math.round(o.info.going) + ' mm, width ' + Math.round(o.info.width) + ' mm').join('; ') + '.');
        }
        // slab edge
        let outline = null;
        if (walls.length + roomPolys.length >= 3) {
            const fp = footprint(roomPolys, walls, 100);
            if (fp && fp.poly.length >= 4 && fp.area > 4e6) { outline = fp.poly; notes.push('Slab edge: traced round the walls and rooms, ' + (fp.area / 1e6).toFixed(0) + ' m² (' + fp.poly.length + ' corners).'); }
        }
        if (!outline) notes.push('Slab edge: not found' + (plan ? '' : ' (no floor plan with room names was recognised)') + ' – the slab is every bay with a column at its four corners.');
        const extAll = bbox(outline || (walls.length ? walls.flatMap(w => [w.a, w.b]) : E.flatMap(e => e.pts)));

        // axes, then columns, then the axes the columns add
        const ax = readAxes(E, extAll, walls.length > 3 ? bbox(walls.flatMap(w => [w.a, w.b])) : null);
        let xs = ax.xs, ys = ax.ys;
        const how = { x: xs.length >= 2 ? 'bubbles' : '', y: ys.length >= 2 ? 'bubbles' : '' };
        if (xs.length < 2 && ax.lineXs.length >= 2) { xs = ax.lineXs; how.x = 'lines'; }
        if (ys.length < 2 && ax.lineYs.length >= 2) { ys = ax.lineYs; how.y = 'lines'; }
        if (xs.length < 2) xs = [];
        if (ys.length < 2) ys = [];
        let cols = readColumns(E, walls, { xs, ys });
        // keep the building: columns far outside the slab edge belong to another view
        const built = walls.flatMap(w => [w.a, w.b]).concat(...roomPolys), ob = built.length > 3 ? bbox(built) : null;
        if (ob) cols = cols.filter(c => c.x > ob.x0 - 1500 && c.x < ob.x1 + 1500 && c.y > ob.y0 - 1500 && c.y < ob.y1 + 1500);
        const colTol = c => Math.max(c.b, c.h) / 2 + 250;
        const fromCols = (cur, val, how1, other, oval) => {
            // dashed lines are axes only where columns stand on them
            if (how1 === 'lines' && cols.length >= 4) cur = cur.filter(a => cols.some(c => Math.abs(val(c) - a.v) <= colTol(c)));
            const off = cols.filter(c => !cur.some(a => Math.abs(val(c) - a.v) <= colTol(c)));
            const add = [];
            for (const g of clusters(off, val, 150)) {
                // an axis needs two columns in line (three where the architect drew the axes: fins and wall stubs
                // beside the grid are not columns of the frame) – or, with no drawn axes at all, any column
                const strong = g.items.length >= (how1 === 'bubbles' ? 3 : 2) || (!cur.length && how1 === '');
                if (strong) add.push({ v: g.v, label: '', added: true });
            }
            return cur.concat(add).sort((a, b) => a.v - b.v);
        };
        // an axis read twice (bubbles at both ends of a slightly skewed line, or a copy of the grid): one axis, the one more columns stand on
        const dedupe = (list, val) => {
            const out = [];
            for (const a of list) {
                const o = out.find(q => Math.abs(q.v - a.v) < 700 && (q.label === a.label || !q.label || !a.label));
                if (!o) { out.push(a); continue; }
                const n = v => cols.filter(c => Math.abs(val(c) - v) <= colTol(c)).length;
                if (n(a.v) > n(o.v)) { o.v = a.v; if (a.label) o.label = a.label; }
            }
            return out.sort((p, q) => p.v - q.v);
        };
        xs = dedupe(xs, c => c.x); ys = dedupe(ys, c => c.y);
        const nx0 = xs.length, ny0 = ys.length;
        xs = fromCols(xs, c => c.x, how.x); ys = fromCols(ys, c => c.y, how.y);
        // single columns left over when the axes come from the columns: an axis each, unless it is within a metre of one
        const lone = (cur, val, how1) => { if (how1 === 'bubbles') return cur; const off = cols.filter(c => !cur.some(a => Math.abs(val(c) - a.v) <= 1000)); return cur.concat(clusters(off, val, 150).map(g => ({ v: g.v, label: '', added: true }))).sort((a, b) => a.v - b.v); };
        xs = lone(xs, c => c.x, how.x); ys = lone(ys, c => c.y, how.y);
        // drop axes outside the building (title block bubbles, another view)
        const lim = ob || bbox(cols);
        if (isFinite(lim.x0)) { xs = xs.filter(a => a.v > lim.x0 - 2500 && a.v < lim.x1 + 2500); ys = ys.filter(a => a.v > lim.y0 - 2500 && a.v < lim.y1 + 2500); }
        // two buildings drawn side by side under one title repeat their axis names: keep the one with more columns
        let wallsK = walls, roomsK = roomPolys, stairsK = stairs;
        for (const dir of ['x', 'y']) {
            const list = dir === 'x' ? xs : ys, labs = list.map(a => a.label).filter(Boolean);
            if (list.length < 4 || new Set(labs).size === labs.length) continue;
            const gaps = list.slice(1).map((a, i) => a.v - list[i].v), gs = gaps.slice().sort((a, b) => a - b), cut = gaps.indexOf(gs[gs.length - 1]);
            const A = list.slice(0, cut + 1), B = list.slice(cut + 1);
            if (gs[gs.length - 1] < 1.5 * gs[Math.floor(gs.length / 2)] || !A.some(a => a.label && B.some(b => b.label === a.label))) continue;
            const n = part => cols.filter(c => c[dir] > part[0].v - 1500 && c[dir] < part[part.length - 1].v + 1500).length;
            const keep = n(B) > n(A) ? B : A, lo = keep[0].v - 3000, hi = keep[keep.length - 1].v + 3000, inK = q => q[dir] > lo && q[dir] < hi;
            const mid = poly => ({ x: poly.reduce((t, q) => t + q.x, 0) / poly.length, y: poly.reduce((t, q) => t + q.y, 0) / poly.length });
            if (dir === 'x') xs = keep; else ys = keep;
            cols = cols.filter(inK); wallsK = wallsK.filter(w => inK(w.a) && inK(w.b)); roomsK = roomsK.filter(q => inK(mid(q))); stairsK = stairsK.filter(q => inK(mid(q)));
            outline = null;
            notes.push('Two buildings are drawn under this plan title (their axis names repeat): the one with more columns is read. For the other, zoom to it and choose “the part of the drawing on screen”.');
        }
        const R0 = { xs, ys, columns: cols, walls: wallsK, roomPolys: roomsK, addBays: [], outline, slabNote: '' };
        retrace(R0); outline = R0.outline;
        { const n0 = notes.findIndex(t => /^Slab edge/.test(t)); if (R0.slabNote) { if (n0 >= 0) notes[n0] = R0.slabNote; else notes.push(R0.slabNote); } }
        const say = (n, n0, h1, dir) => n + ' ' + dir + (h1 === 'bubbles' ? ' from the axis bubbles' : h1 === 'lines' ? ' from the centre lines' : ' from the column lines') + (h1 && n > n0 ? ' (+' + (n - n0) + ' from columns standing off the drawn axes)' : '');
        notes.unshift('Axes: ' + say(xs.length, nx0, how.x, 'across') + ', ' + say(ys.length, ny0, how.y, 'up') + '.');
        const sizes = {}; cols.forEach(c => { const k2 = c.b + '×' + c.h; sizes[k2] = (sizes[k2] || 0) + 1; });
        notes.splice(1, 0, cols.length ? 'Columns: ' + cols.length + ' found (' + Object.entries(sizes).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([k2, n]) => n + ' of ' + k2).join(', ') + ' mm' + (cols.some(c => c.hatched) ? ', hatched' : '') + ').' : 'Columns: none found – one is placed at every axis crossing of the slab.');
        if (stairs.length) notes.push('Stair wells: ' + stairs.length + ' (rooms named stair).');
        notes.push('Units: ' + unitName + '.');
        const med = a => { const q = a.slice().sort((u, v) => u - v); return q.length ? q[Math.floor(q.length / 2)] : 300; };
        return {
            s, xs, ys, columns: cols.map(c => ({ x: c.x, y: c.y, b: c.b, h: c.h })), outline, stairs: stairsK, voids: [], addBays: [], roomPolys: roomsK, walls: wallsK,
            // a grid that is not square to the sheet: the drafter's own reader turns, unrolls or skews it, from these layers
            nonOrtho: ax.attached >= 3 && ax.oblique / ax.attached > 0.4, layers: { grid: ax.gridLayers, column: columnLayers(E) },
            defCol: { b: med(cols.map(c => c.b)), h: med(cols.map(c => c.h)) }, notes, gridFromColumns: how.x === '' && how.y === '',
            ext: bbox([].concat(outline || [], walls.flatMap(w => [w.a, w.b]), cols, xs.map(a => ({ x: a.v, y: extAll.y0 })), ys.map(a => ({ x: extAll.x0, y: a.v }))))
        };
    }

    /** Trace the slab edge again: walls + rooms + every bay with a column at its four corners + the bays added by hand. */
    function retrace(r) {
        const tol = c => Math.max(c.b, c.h) / 2 + 250, xs = r.xs, ys = r.ys;
        const at = (x, y) => r.columns.some(c => Math.abs(c.x - x) <= tol(c) && Math.abs(c.y - y) <= tol(c)), bays = [];
        for (let i = 0; i + 1 < xs.length; i++) for (let j = 0; j + 1 < ys.length; j++) {
            const x0 = xs[i].v, x1 = xs[i + 1].v, y0 = ys[j].v, y1 = ys[j + 1].v;
            if (at(x0, y0) && at(x1, y0) && at(x0, y1) && at(x1, y1)) bays.push([{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }]);
        }
        const mine = (r.addBays || []).map(v => [{ x: v.x0, y: v.y0 }, { x: v.x1, y: v.y0 }, { x: v.x1, y: v.y1 }, { x: v.x0, y: v.y1 }]);
        const polys = (r.roomPolys || []).concat(bays, mine);
        if (polys.length + r.walls.length < 3 && !mine.length) return r;
        const fp = footprint(polys, r.walls, 100);
        if (fp && fp.poly.length >= 4 && fp.area > 4e6) { r.outline = fp.poly; r.slabNote = 'Slab edge: traced round the walls, the rooms and the column bays, ' + (fp.area / 1e6).toFixed(0) + ' m² (' + fp.poly.length + ' corners).'; }
        return r;
    }

    /** The (edited) reading as the drafter's layout: millimetres, origin at the first axes. */
    function toLayout(r) {
        if (r.xs.length < 2 || r.ys.length < 2) throw new Error('The grid needs at least two axes in each direction. Add the missing axes on the check drawing.');
        const xs = r.xs.map(a => a.v), ys = r.ys.map(a => a.v), ox = xs[0], oy = ys[0];
        const T = p => ({ x: p.x - ox, y: p.y - oy });
        const warnings = [];
        if (r.gridFromColumns) warnings.push('No axis bubbles or centre lines were found; the axes were taken from the column lines.');
        if (!r.outline) warnings.push('No slab edge could be traced; the slab is taken as every grid bay that has a column at all four corners.');
        return {
            xs: xs.map(x => x - ox), ys: ys.map(y => y - oy),
            xLabels: r.xs.map(a => a.label || ''), yLabels: r.ys.map(a => a.label || ''),
            columns: r.columns.map(c => ({ x: c.x - ox, y: c.y - oy, b: c.b, h: c.h, added: !!c.added })),
            outline: r.outline ? r.outline.map(T) : null,
            openings: r.voids.map(v => [{ x: v.x0, y: v.y0 }, { x: v.x1, y: v.y0 }, { x: v.x1, y: v.y1 }, { x: v.x0, y: v.y1 }].map(T)),
            stairs: r.stairs.map(o => o.map(T)),
            stairInfo: r.stairs.filter(o => o.info).map(o => { const i = o.info, d0 = i.dir === 'X' ? ox : oy; return { cx: i.cx - ox, cy: i.cy - oy, dir: i.dir, going: i.going, width: i.width, risers: i.risers, flights: i.flights, from: i.from - d0, to: i.to - d0, entry: i.entry }; }),
            walls: r.walls.map(w => ({ a: T(w.a), b: T(w.b), t: Math.round(w.t || 0) || undefined })),
            heavyWalls: r.walls.filter(w => (w.t || 0) >= 180).map(w => ({ a: T(w.a), b: T(w.b) })),
            shearWalls: [], unitScale: r.s, gridFromColumns: !!r.gridFromColumns, warnings,
            grid: 'ortho', rotation: 0, boundary: [], retaining: [], tanks: [],
            origin: { x: ox, y: oy }, toGrid: q => ({ x: q.x * r.s, y: q.y * r.s })
        };
    }

    /**
     * Floor levels written on the drawing (+3.20, ±0.00, +6.40 ... in metres): the storey heights between them, mm,
     * bottom first. Only when the levels make a believable run of storeys (each 2.4 to 6 m); else null.
     */
    function storeyHeights(flat) {
        const vals = new Set();
        for (const e of flat) {
            if (e.t !== 'T') continue;
            const m = /^\s*([+±]|\+\/-)\s*(\d{1,2})[.,](\d{2,3})\s*(m|M)?\s*$/.exec(e.text || '');
            if (m) vals.add(Math.round(parseFloat(m[2] + '.' + m[3]) * 1000));
        }
        const lv = [...vals].filter(v => v >= 0 && v < 60000).sort((a, b) => a - b);
        if (!lv.length || lv[0] > 600) lv.unshift(0);                   // the ground floor is the datum when it is not written
        // the longest run of levels from the bottom whose steps are storeys; a parapet or a roof ridge after it is left out
        const hs = []; let base = lv[0] <= 600 ? lv[0] : 0;
        for (const v of lv.slice(1)) { const d = v - base; if (d < 2400) continue; if (d > 6000) break; hs.push(d); base = v; }
        // sills, landings and parapets are written as levels too: unless every step is an ordinary storey (2.7 to 5 m) the list is not trusted
        return hs.length >= 1 && hs.every(d => d >= 2700 && d <= 5000) ? hs : null;
    }

    // ── floors of the building ────────────────────────────────────────────────────────────────────────────────
    const ORD = ['GROUND', 'FIRST', 'SECOND', 'THIRD', 'FOURTH', 'FIFTH', 'SIXTH', 'SEVENTH', 'EIGHTH', 'NINTH', 'TENTH', 'ELEVENTH', 'TWELFTH'];
    const floorName = k => (k === 0 ? 'GROUND FLOOR' : k < ORD.length ? ORD[k] + ' FLOOR' : k + 'TH FLOOR');
    /** What a plan title says: { kind: 'basement' | 'ground' | 'floor' | 'typical' | 'roof' | 'unknown', levels: [floor numbers, ground = 0] }. */
    function floorInfo(title) {
        const t = String(title || '').toUpperCase();
        if (/BASEMENT|CELLAR|SEMI.?BASE/.test(t)) return { kind: 'basement', levels: [-1] };
        const found = [];
        ORD.forEach((w, k) => { const re = new RegExp('\\b' + w + '\\b', 'g'); let m; while ((m = re.exec(t))) found.push({ k, at: m.index, end: m.index + w.length }); });
        { const re = /(\d{1,2})\s*(ST|ND|RD|TH)\b/g; let m; while ((m = re.exec(t))) found.push({ k: +m[1], at: m.index, end: m.index + m[0].length }); }
        { const m = /\bG\.?\s*F\b/.exec(t); if (m && !found.some(f => f.k === 0)) found.push({ k: 0, at: m.index, end: m.index + m[0].length }); }
        found.sort((a, b) => a.at - b.at);
        let levels = [...new Set(found.map(f => f.k))];
        if (found.length === 2 && found[1].k > found[0].k + 1 && /-|–|—|\bTO\b|THRU|THROUGH|UP ?TO/.test(t.slice(found[0].end, found[1].at))) { levels = []; for (let k = found[0].k; k <= found[1].k; k++) levels.push(k); }
        levels.sort((a, b) => a - b);
        if (/\bROOF\b|TERRACE|TOP FLOOR SLAB/.test(t) && !levels.length) return { kind: 'roof', levels: [] };
        if (levels.length) return { kind: levels[0] === 0 && levels.length === 1 ? 'ground' : 'floor', levels };
        if (/TYPICAL|TYP\.|UPPER FLOORS?/.test(t)) return { kind: 'typical', levels: [] };
        return { kind: 'unknown', levels: [] };
    }
    /**
     * The floors of the building from its plan titles. Each suspended slab takes the plan of the floor it is
     * (the first-floor slab carries the first-floor walls and has the first-floor outline); the roof slab takes a
     * roof plan, else the plan of the top floor. `storeys`, when given, overrides the count read from the titles.
     * @returns { storeys, floors: [{ name, plan (index), level }], base (index of the plan the columns start on), top, notes }
     */
    function floorStack(titles, storeys) {
        const info = titles.map(floorInfo), notes = [];
        const byLevel = new Map();
        let top = 0;
        info.forEach((f, i) => f.levels.forEach(k => { if (k >= 0) { if (!byLevel.has(k)) byLevel.set(k, i); top = Math.max(top, k); } }));
        // a "typical floor plan" with no numbers is the floor (or floors) above the highest numbered one
        const typ = info.findIndex(f => f.kind === 'typical');
        if (typ >= 0) { top += 1; byLevel.set(top, typ); notes.push('“' + titles[typ] + '” gives no floor numbers: it is taken as the ' + floorName(top).toLowerCase() + ' – set the number of floors if it stands for more.'); }
        const basement = info.findIndex(f => f.kind === 'basement'), roof = info.findIndex(f => f.kind === 'roof');
        let ground = byLevel.has(0) ? byLevel.get(0) : info.findIndex(f => f.kind === 'unknown');
        if (ground < 0) ground = titles.length ? 0 : -1;
        const first = basement >= 0 ? 0 : 1;                         // the lowest suspended slab: over a basement it is the ground floor
        let n = top - first + 2;                                      // floors first..top, and the roof
        if (storeys >= 1) n = Math.round(storeys);
        const planOf = k => { for (let q = k; q >= 0; q--) if (byLevel.has(q)) return byLevel.get(q); return ground; };
        const floors = [];
        for (let i = 0; i < n; i++) {
            const k = first + i, isRoof = i === n - 1;
            floors.push(isRoof ? { name: 'ROOF', level: k, plan: roof >= 0 ? roof : planOf(k - 1 >= 0 ? k - 1 : 0) } : { name: floorName(k), level: k, plan: planOf(k) });
        }
        return { storeys: n, floors, base: basement >= 0 ? basement : ground, ground, top, notes, info };
    }

    /** Move everything of a reading by (dx, dy) mm. */
    function shiftRead(r, dx, dy) {
        if (!dx && !dy) return;
        const P = q => { q.x += dx; q.y += dy; };
        r.xs.forEach(a => (a.v += dx)); r.ys.forEach(a => (a.v += dy)); r.columns.forEach(P);
        (r.outline || []).forEach(P); r.stairs.forEach(o => { o.forEach(P); if (o.info) { o.info.cx += dx; o.info.cy += dy; const d0 = o.info.dir === 'X' ? dx : dy; o.info.from += d0; o.info.to += d0; } }); r.roomPolys.forEach(o => o.forEach(P));
        r.walls.forEach(w => { P(w.a); P(w.b); });
        for (const v of r.voids.concat(r.addBays)) { v.x0 += dx; v.x1 += dx; v.y0 += dy; v.y1 += dy; }
        r.moved = { x: (r.moved ? r.moved.x : 0) + dx, y: (r.moved ? r.moved.y : 0) + dy };
    }
    /**
     * Lay the plans of one building over the reference plan (plans are drawn side by side on the sheet):
     * the shift is the one that puts most axes on each other, names agreeing. Then an axis within 80 mm of a
     * reference axis becomes that axis, and a column that one plan shows on an axis crossing where the
     * other plan has none is taken over (columns run through the floors; a missed one is a reading error
     * far more often than a column that really stops).
     * @returns notes
     */
    function reconcile(ref, others) {
        const notes = [], list = others.filter(r => r && r !== ref);
        const best = (A, B) => {
            let bd = null, bs = 0;
            for (const a of A) for (const b of B) {
                const d = a.v - b.v; let sc = 0;
                for (const q of B) { const hit = A.find(o => Math.abs(o.v - (q.v + d)) <= 80); if (hit) sc += 1 + (hit.label && hit.label === q.label ? 1 : 0); }
                if (sc > bs) { bs = sc; bd = d; }
            }
            return { d: bd, score: bs };
        };
        for (const r of list) {
            r.aligned = false;
            if (Math.abs(r.s / ref.s - 1) > 1e-6 || r.xs.length < 2 || r.ys.length < 2 || ref.xs.length < 2 || ref.ys.length < 2) continue;
            const bx = best(ref.xs, r.xs), by = best(ref.ys, r.ys);
            if (bx.d === null || by.d === null || bx.score < 2 || by.score < 2) continue;
            shiftRead(r, bx.d, by.d);
            for (const [A, B, k] of [[ref.xs, r.xs, 'x'], [ref.ys, r.ys, 'y']]) for (const b of B) {
                const hit = A.find(o => Math.abs(o.v - b.v) <= 80);
                if (!hit || hit.v === b.v) continue;
                const d = hit.v - b.v; r.columns.forEach(c => { if (Math.abs(c[k] - b.v) <= Math.max(c.b, c.h) / 2 + 250) c[k] += d; }); b.v = hit.v;
                if (!b.label && hit.label) b.label = hit.label;
            }
            r.aligned = true;
        }
        // columns one plan has and the next misses
        const all = [ref].concat(list.filter(r => r.aligned)), tol = c => Math.max(c.b, c.h) / 2 + 250;
        const before = all.map(r => r.columns.slice());
        const inside = (c, r) => {
            if (!r.outline) { const b = bbox(r.columns.length ? r.columns : [c]); return c.x > b.x0 - 500 && c.x < b.x1 + 500 && c.y > b.y0 - 500 && c.y < b.y1 + 500; }
            let inP = false; const o = r.outline;
            for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const a = o[i], q = o[j]; if ((a.y > c.y) !== (q.y > c.y) && c.x < (q.x - a.x) * (c.y - a.y) / (q.y - a.y) + a.x) inP = !inP; }
            return inP || o.some((a, i) => distSeg(c, a, o[(i + 1) % o.length]) <= 450);
        };
        all.forEach((r, i) => {
            let n = 0;
            all.forEach((o, j) => {
                if (i === j) return;
                for (const c of before[j]) {
                    if (r.columns.some(q => Math.abs(q.x - c.x) <= 400 && Math.abs(q.y - c.y) <= 400)) continue;
                    if (!r.xs.some(a => Math.abs(a.v - c.x) <= tol(c)) || !r.ys.some(a => Math.abs(a.v - c.y) <= tol(c)) || !inside(c, r)) continue;
                    r.columns.push({ x: c.x, y: c.y, b: c.b, h: c.h, borrowed: true }); n++;
                }
            });
            if (n) { r.notes.push('Columns: ' + n + ' more taken from the other floor plans (shown with a ring) – the plan does not show them at those axis crossings.'); notes.push(n); }
            if (!r.defCol.b && r.columns.length) r.defCol = { b: r.columns[0].b, h: r.columns[0].h };
            retrace(r);
        });
        return notes;
    }

    const pip = (c, o) => { let inP = false; for (let i = 0, j = o.length - 1; i < o.length; j = i++) { const a = o[i], q = o[j]; if ((a.y > c.y) !== (q.y > c.y) && c.x < (q.x - a.x) * (c.y - a.y) / (q.y - a.y) + a.x) inP = !inP; } return inP; };
    const colTol = c => Math.max(c.b, c.h) / 2 + 250;
    /** The bays of the grid that are slab: [{ i, j, x0, y0, x1, y1 }]. */
    function slabBays(r) {
        const out = [], at = (x, y) => r.columns.some(c => Math.abs(c.x - x) <= colTol(c) && Math.abs(c.y - y) <= colTol(c));
        for (let i = 0; i + 1 < r.xs.length; i++) for (let j = 0; j + 1 < r.ys.length; j++) {
            const b = { i, j, x0: r.xs[i].v, x1: r.xs[i + 1].v, y0: r.ys[j].v, y1: r.ys[j + 1].v }, c = { x: (b.x0 + b.x1) / 2, y: (b.y0 + b.y1) / 2 };
            if (r.voids.some(v => c.x > v.x0 && c.x < v.x1 && c.y > v.y0 && c.y < v.y1) || r.stairs.some(o => pip(c, o))) continue;
            if (r.outline ? pip(c, r.outline) : (!r.columns.length || (at(b.x0, b.y0) && at(b.x1, b.y0) && at(b.x0, b.y1) && at(b.x1, b.y1)))) out.push(b);
        }
        return out;
    }
    /** Axis crossings at a corner of the slab where no column stands: the commonest thing to put right before designing. */
    function openNodes(r) {
        if (!r.columns.length || r.xs.length < 2 || r.ys.length < 2) return [];
        const seen = new Map();
        for (const b of slabBays(r)) for (const [x, y] of [[b.x0, b.y0], [b.x1, b.y0], [b.x0, b.y1], [b.x1, b.y1]]) seen.set(x + ',' + y, { x, y });
        return [...seen.values()].filter(n => !r.columns.some(c => Math.abs(c.x - n.x) <= colTol(c) && Math.abs(c.y - n.y) <= colTol(c)));
    }
    /**
     * Leave out the axes no column stands on (the edge of a balcony, a wall line the architect also gave a bubble):
     * they are not frame lines, and each would cut the bays it crosses into slabs with corners in the air.
     * Only where the columns were read well (most axes carry some). Returns the names of the axes left out.
     */
    function tidy(r) {
        const gone = [];
        if (r.columns.length < 4) return gone;
        for (const [k, key] of [['x', 'xs'], ['y', 'ys']]) {
            const list = r[key], has = a => r.columns.some(c => Math.abs(c[k] - a.v) <= colTol(c)), keep = list.filter(has);
            if (keep.length === list.length || keep.length < 2 || keep.length < 0.6 * list.length) continue;
            list.forEach((a, i) => { if (!has(a)) gone.push(a.label || (k === 'x' ? 'upright ' : 'level ') + (i + 1)); });
            r[key] = keep;
        }
        if (gone.length) { r.notes.push('Axes left out because no column stands on them: ' + gone.join(', ') + '. Put one back with the Axis tools if it is a frame line.'); retrace(r); }
        return gone;
    }

    /**
     * Complete the frame as an engineer would, where the architect's plan leaves it open. Each column added is marked
     * (added: true, ringed on the check drawing) so that it can be taken out again with a tap.
     *  1. A corner of the slab with no column gets one where walls meet there (the column hides in the wall), or
     *     where a beam through it would otherwise span more than SPAN_PREF.
     *  2. A bay longer than SPAN_MAX between two axes gets an axis of its own on the wall line that crosses it
     *     nearest its middle, with columns where that wall meets the other axes. A bay no wall crosses (a hall) is
     *     left as it is: its long beams are designed deep and reported.
     */
    const SPAN_PREF = 6000, SPAN_MAX = 7000;
    function complete(r, opts) {
        const out = [], below = (opts && opts.below) || null;
        if (!r || r.columns.length < 4 || r.xs.length < 2 || r.ys.length < 2) return out;
        const dc = { b: r.defCol.b || 300, h: r.defCol.h || 300 }, walls = r.walls || [];
        const at = (x, y) => r.columns.some(c => Math.abs(c.x - x) <= colTol(c) && Math.abs(c.y - y) <= colTol(c));
        const nearWall = (x, y, d) => walls.some(w => distSeg({ x, y }, w.a, w.b) <= d + (w.t || 200) / 2);
        const wallsMeet = (x, y) => { const k = walls.filter(w => distSeg({ x, y }, w.a, w.b) <= 350 + (w.t || 200) / 2); return k.some(w => Math.abs(w.a.x - w.b.x) < 60) && k.some(w => Math.abs(w.a.y - w.b.y) < 60); };
        const spanAt = (x, y, dir) => {
            const on = r.columns.filter(c => (dir === 'x' ? Math.abs(c.y - y) <= colTol(c) : Math.abs(c.x - x) <= colTol(c))).map(c => (dir === 'x' ? c.x : c.y)), v = dir === 'x' ? x : y;
            const lo = on.filter(u => u < v - 1), hi = on.filter(u => u > v + 1);
            if (!lo.length && !hi.length) return 0;                      // no column on this line: no beam runs along it
            return (hi.length ? Math.min(...hi) : Infinity) - (lo.length ? Math.max(...lo) : -Infinity);
        };
        const carries = (x, y, dir) => r.columns.some(c => (dir === 'x' ? Math.abs(c.y - y) <= colTol(c) : Math.abs(c.x - x) <= colTol(c)));
        // On an upper floor a column added here must continue down: the floor below gets it too where it has slab there;
        // where it has none, nothing is added (the column would stand on the slab below), and the beam spans past as drawn.
        const belowHas = (x, y) => below.columns.some(c => Math.abs(c.x - x) <= colTol(c) && Math.abs(c.y - y) <= colTol(c));
        const belowSlab = (x, y) => (below.outline ? pip({ x, y }, below.outline) || below.outline.some((a, i) => distSeg({ x, y }, a, below.outline[(i + 1) % below.outline.length]) <= 450) : false)
            || slabBays(below).some(q => (Math.abs(q.x0 - x) < 1 || Math.abs(q.x1 - x) < 1) && (Math.abs(q.y0 - y) < 1 || Math.abs(q.y1 - y) < 1));
        const put = (x, y, why) => {
            if (below && !belowHas(x, y)) {
                if (!belowSlab(x, y)) return;
                below.columns.push({ x, y, b: dc.b, h: dc.h, added: true }); retrace(below);
                below.notes.push('Frame completed: a column added at an axis crossing of the floor above continues down through this floor.');
                why += ' (continues down to the floors below)';
            }
            r.columns.push({ x, y, b: dc.b, h: dc.h, added: true }); out.push({ x, y, why });
        };
        // 1. open corners of the slab
        for (const n of openNodes(r)) {
            const span = Math.max(spanAt(n.x, n.y, 'x'), spanAt(n.x, n.y, 'y'));
            // walls meeting at a crossing of two frame lines (both carry columns): the column the architect left out
            if ((wallsMeet(n.x, n.y) || nearWall(n.x, n.y, 150)) && carries(n.x, n.y, 'x') && carries(n.x, n.y, 'y')) put(n.x, n.y, 'walls meet at a corner of the slab');
            else if (span > SPAN_PREF) put(n.x, n.y, 'the beam through it would span ' + (isFinite(span) ? (span / 1000).toFixed(1) + ' m' : 'to nothing'));
        }
        // 2. long bays: an axis on the wall that crosses the bay
        let newAxes = 0;
        for (const [k, key, other] of [['x', 'xs', 'ys'], ['y', 'ys', 'xs']]) {
            for (let guard = 0; guard < 8; guard++) {
                const list = r[key], bays = slabBays(r);
                let did = false;
                for (let i = 0; i + 1 < list.length && !did; i++) {
                    const a = list[i].v, b = list[i + 1].v;
                    if (b - a <= SPAN_MAX) continue;
                    const strip = bays.filter(q => (k === 'x' ? q.i === i : q.j === i));
                    if (!strip.length) continue;
                    const oneBay = Math.min(...strip.map(q => (k === 'x' ? q.y1 - q.y0 : q.x1 - q.x0)));
                    const cand = [];
                    for (const w of walls) {
                        const square = k === 'x' ? Math.abs(w.a.x - w.b.x) < 60 : Math.abs(w.a.y - w.b.y) < 60;
                        if (!square || (w.t || 200) < 90) continue;
                        const v = k === 'x' ? (w.a.x + w.b.x) / 2 : (w.a.y + w.b.y) / 2;
                        if (v < a + 1500 || v > b - 1500) continue;
                        // only the part of the wall over the slab of this strip counts
                        let len = 0;
                        for (const q of strip) { const [lo, hi] = k === 'x' ? [q.y0, q.y1] : [q.x0, q.x1], [w0, w1] = k === 'x' ? [Math.min(w.a.y, w.b.y), Math.max(w.a.y, w.b.y)] : [Math.min(w.a.x, w.b.x), Math.max(w.a.x, w.b.x)]; len += Math.max(0, Math.min(hi, w1) - Math.max(lo, w0)); }
                        if (len > 0) cand.push({ v, len });
                    }
                    // wall lines across at least one bay, nearest the middle first; one is taken where columns can stand on it
                    const mid = (a + b) / 2, lines = clusters(cand, c => c.v, 300).map(g => ({ v: Math.round(g.v), len: g.items.reduce((t, c) => t + c.len, 0) }))
                        .filter(g => g.len >= 0.6 * oneBay).sort((p, q) => Math.abs(p.v - mid) - Math.abs(q.v - mid));
                    for (const best of lines) {
                        const spots = r[other].map(o => (k === 'x' ? { x: best.v, y: o.v } : { x: o.v, y: best.v }))
                            .filter(q => strip.some(z => (k === 'x' ? q.y >= z.y0 - 1 && q.y <= z.y1 + 1 : q.x >= z.x0 - 1 && q.x <= z.x1 + 1)) && !at(q.x, q.y) && nearWall(q.x, q.y, 250));
                        if (!spots.length) continue;
                        // the line's own beams run between the columns on it: none may be longer than the bay it relieves
                        const along = spots.map(q => (k === 'x' ? q.y : q.x)).concat(r.columns.filter(c => Math.abs((k === 'x' ? c.x : c.y) - best.v) <= colTol(c)).map(c => (k === 'x' ? c.y : c.x))).sort((u, v) => u - v);
                        if (along.slice(1).some((u, j) => u - along[j] > SPAN_MAX)) continue;
                        list.splice(i + 1, 0, { v: best.v, label: (list[i].label || '') + "'", added: true });
                        newAxes++;
                        for (const q of spots) put(q.x, q.y, 'a ' + ((b - a) / 1000).toFixed(1) + ' m bay is divided on the wall that crosses it');
                        did = true;
                        break;
                    }
                }
                if (!did) break;
            }
        }
        if (out.length) {
            retrace(r);
            r.notes.push('Frame completed: ' + out.length + ' column(s) added' + (newAxes ? ' and ' + newAxes + ' axis line(s) on the walls that cross bays longer than ' + SPAN_MAX / 1000 + ' m' : '') + ' (ringed on the check drawing): '
                + [...new Set(out.map(o => o.why))].join('; ') + '. Beams are kept to about ' + SPAN_PREF / 1000 + ' m where the walls allow it. Remove any that cannot stand there; confirm the others with the architect.');
        }
        return out;
    }

    const StructReader = { complete, storeyHeights, stairWells, roofInfo, flatten, read, toLayout, footprint, retrace, floorInfo, floorStack, floorName, reconcile, shiftRead, slabBays, openNodes, tidy };
    global.StructReader = StructReader;
    if (typeof module !== 'undefined' && module.exports) module.exports = StructReader;
})(typeof window !== 'undefined' ? window : globalThis);
