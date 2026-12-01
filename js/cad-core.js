/**
 * CadCore – shared geometry, color, text and unit helpers used by the parser,
 * renderer, tools and writers.
 *
 * Internal entity model (world coordinates, angles in degrees unless noted):
 *   LINE        {x1,y1,x2,y2}
 *   CIRCLE      {cx,cy,r}
 *   ARC         {cx,cy,r,startAngle,endAngle}            (counter-clockwise)
 *   ELLIPSE     {cx,cy,rx,ry,rotation,startParam,endParam} (params in radians)
 *   LWPOLYLINE  {points:[{x,y,b}],isClosed,width}         (b = bulge to next vertex)
 *   SPLINE      {controlPoints,knots,weights,degree,fitPoints,renderPoints}
 *   TEXT        {x,y,text,height,rotation,halign,valign,widthFactor}
 *   MTEXT       {x,y,text,height,rotation,attach,width}
 *   POINT       {x,y}
 *   SOLID       {pts:[p1,p2,p3,p4]}                       (drawing order)
 *   HATCH       {loops:[[{x,y,b}]],solid,pattern,patternLines,patternScale,patternAngle}
 *   INSERT      {name,x,y,sx,sy,rotation,cols,rows,colSpacing,rowSpacing,attribs:[TEXT]}
 *   DIMENSION   {x1,y1,x2,y2,text,block?,dimType,offset?}
 *   LEADER      {points,text,textHeight}
 *   XLINE / RAY {x1,y1,x2,y2}
 *   ALIGNED_DIM, ANGULAR_DIM, RADIAL_DIM, DIAMETER_DIM  (created by tools)
 * Common: id, layer, color (hex | null = ByLayer | 'BYBLOCK'), linetype (null = ByLayer),
 *         lineweight (mm | null), ltscale, space ('model' | 'paper').
 */
(function (global) {
    'use strict';

    // ── AutoCAD Color Index (full 256 palette) ──────────────────────────────
    const ACI = (function buildAci() {
        const base = ['#000000', '#FF0000', '#FFFF00', '#00FF00', '#00FFFF', '#0000FF', '#FF00FF', '#FFFFFF', '#808080', '#C0C0C0'];
        const table = base.slice();
        // Indices 10..249: 24 hues x 10 shades (5 brightness levels, full/half saturation)
        const vals = [1.0, 0.8, 0.6, 0.5, 0.3];
        for (let i = 10; i < 250; i++) {
            const hueIdx = Math.floor((i - 10) / 10);
            const shade = (i - 10) % 10;
            const h = hueIdx * 15;
            const v = vals[Math.floor(shade / 2)];
            const s = shade % 2 === 0 ? 1.0 : 0.5;
            table.push(hsvToHex(h, s, v));
        }
        // 250..255 grays
        ['#333333', '#505050', '#696969', '#828282', '#BEBEBE', '#FFFFFF'].forEach(c => table.push(c));
        return table;
    })();

    function hsvToHex(h, s, v) {
        const c = v * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - c;
        let r = 0, g = 0, b = 0;
        if (h < 60) { r = c; g = x; } else if (h < 120) { r = x; g = c; } else if (h < 180) { g = c; b = x; }
        else if (h < 240) { g = x; b = c; } else if (h < 300) { r = x; b = c; } else { r = c; b = x; }
        const to = n => Math.round((n + m) * 255).toString(16).padStart(2, '0');
        return ('#' + to(r) + to(g) + to(b)).toUpperCase();
    }

    function aciToHex(aci) {
        aci = Math.abs(aci | 0);
        if (aci < 1 || aci > 255) return '#FFFFFF';
        return ACI[aci];
    }

    function hexToRgb(hex) {
        if (!hex || typeof hex !== 'string') return { r: 255, g: 255, b: 255 };
        if (hex.startsWith('rgb')) {
            const m = hex.match(/\d+/g) || [255, 255, 255];
            return { r: +m[0], g: +m[1], b: +m[2] };
        }
        let h = hex.replace('#', '');
        if (h.length === 3) h = h.split('').map(c => c + c).join('');
        const n = parseInt(h, 16);
        return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
    }

    function rgbIntToHex(n) {
        return '#' + (n & 0xFFFFFF).toString(16).padStart(6, '0').toUpperCase();
    }

    function hexToAci(hex) {
        if (!hex || hex === 'BYBLOCK') return hex === 'BYBLOCK' ? 0 : 256;
        const { r, g, b } = hexToRgb(hex);
        let best = 7, bestD = Infinity;
        for (let i = 1; i < 256; i++) {
            const c = hexToRgb(ACI[i]);
            const d = (c.r - r) ** 2 + (c.g - g) ** 2 + (c.b - b) ** 2;
            if (d < bestD) { bestD = d; best = i; if (d === 0) break; }
        }
        return best;
    }

    function normalizeHex(c) {
        if (!c || c === 'BYBLOCK') return c;
        const { r, g, b } = hexToRgb(c);
        return '#' + [r, g, b].map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
    }

    // ── Affine matrices [a,b,c,d,e,f]: x' = a x + c y + e, y' = b x + d y + f ──
    const M = {
        identity: () => [1, 0, 0, 1, 0, 0],
        mul(m, n) { // m ∘ n (apply n first)
            return [
                m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
                m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
                m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]
            ];
        },
        apply(m, x, y) { return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }; },
        applyVec(m, x, y) { return { x: m[0] * x + m[2] * y, y: m[1] * x + m[3] * y }; },
        invert(m) {
            const det = m[0] * m[3] - m[1] * m[2];
            if (Math.abs(det) < 1e-300) return M.identity();
            const id = 1 / det;
            return [m[3] * id, -m[1] * id, -m[2] * id, m[0] * id,
                (m[2] * m[5] - m[3] * m[4]) * id, (m[1] * m[4] - m[0] * m[5]) * id];
        },
        det: m => m[0] * m[3] - m[1] * m[2],
        scaleOf: m => Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])),
        isConformal(m) {
            return (Math.abs(m[0] - m[3]) < 1e-9 * (Math.abs(m[0]) + 1) && Math.abs(m[1] + m[2]) < 1e-9 * (Math.abs(m[1]) + 1)) ||
                (Math.abs(m[0] + m[3]) < 1e-9 * (Math.abs(m[0]) + 1) && Math.abs(m[1] - m[2]) < 1e-9 * (Math.abs(m[1]) + 1));
        },
        translate: (x, y) => [1, 0, 0, 1, x, y],
        rotate(rad) { const c = Math.cos(rad), s = Math.sin(rad); return [c, s, -s, c, 0, 0]; },
        scale: (sx, sy) => [sx, 0, 0, sy === undefined ? sx : sy, 0, 0],
        mirror(p1, p2) {
            const dx = p2.x - p1.x, dy = p2.y - p1.y, l2 = dx * dx + dy * dy || 1;
            const a = (dx * dx - dy * dy) / l2, b = 2 * dx * dy / l2;
            const m = [a, b, b, -a, 0, 0];
            const t = M.apply(m, p1.x, p1.y);
            m[4] = p1.x - t.x; m[5] = p1.y - t.y;
            return m;
        }
    };

    function insertMatrix(ins, block) {
        const bx = block && block.baseX || 0, by = block && block.baseY || 0;
        let m = M.translate(ins.x || 0, ins.y || 0);
        m = M.mul(m, M.rotate((ins.rotation || 0) * Math.PI / 180));
        m = M.mul(m, M.scale(ins.sx === undefined ? 1 : ins.sx, ins.sy === undefined ? 1 : ins.sy));
        m = M.mul(m, M.translate(-bx, -by));
        return m;
    }

    // ── Curve helpers ───────────────────────────────────────────────────────
    function bulgeArc(p1, p2, b) {
        const theta = 4 * Math.atan(b);
        const dx = p2.x - p1.x, dy = p2.y - p1.y, chord = Math.hypot(dx, dy);
        if (chord < 1e-12 || Math.abs(b) < 1e-12) return null;
        const r = chord / (2 * Math.sin(theta / 2));
        const mx = (p1.x + p2.x) / 2, my = (p1.y + p2.y) / 2;
        const h = r * Math.cos(theta / 2);
        const nx = -dy / chord, ny = dx / chord;
        const cx = mx + nx * h, cy = my + ny * h;
        const a1 = Math.atan2(p1.y - cy, p1.x - cx);
        return { cx, cy, r: Math.abs(r), a1, sweep: theta };
    }

    function tessBulge(p1, p2, b, out, segsPerCircle) {
        const arc = bulgeArc(p1, p2, b);
        if (!arc) { out.push({ x: p2.x, y: p2.y }); return; }
        const n = Math.max(2, Math.ceil(Math.abs(arc.sweep) / (2 * Math.PI) * (segsPerCircle || 72)));
        for (let i = 1; i <= n; i++) {
            const a = arc.a1 + arc.sweep * i / n;
            out.push({ x: arc.cx + arc.r * Math.cos(a), y: arc.cy + arc.r * Math.sin(a) });
        }
    }

    function polylinePoints(ent, segs) {
        const pts = ent.points || [];
        if (pts.length === 0) return [];
        const out = [{ x: pts[0].x, y: pts[0].y }];
        const n = ent.isClosed ? pts.length : pts.length - 1;
        for (let i = 0; i < n; i++) {
            const p1 = pts[i], p2 = pts[(i + 1) % pts.length];
            if (p1.b) tessBulge(p1, p2, p1.b, out, segs);
            else out.push({ x: p2.x, y: p2.y });
        }
        return out;
    }

    function hasBulges(ent) { return (ent.points || []).some(p => p.b); }

    function arcSweep(startDeg, endDeg) {
        let s = startDeg % 360, e = endDeg % 360;
        if (s < 0) s += 360; if (e < 0) e += 360;
        let sw = e - s; if (sw <= 0) sw += 360;
        return sw;
    }

    function arcPoints(cx, cy, r, startDeg, endDeg, segsPerCircle) {
        const sw = arcSweep(startDeg, endDeg);
        const n = Math.max(2, Math.ceil(sw / 360 * (segsPerCircle || 72)));
        const out = [];
        for (let i = 0; i <= n; i++) {
            const a = (startDeg + sw * i / n) * Math.PI / 180;
            out.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) });
        }
        return out;
    }

    function ellipsePoints(e, segs) {
        const rot = (e.rotation || 0) * Math.PI / 180, c = Math.cos(rot), s = Math.sin(rot);
        let t0 = e.startParam || 0, t1 = e.endParam === undefined ? Math.PI * 2 : e.endParam;
        if (t1 <= t0) t1 += Math.PI * 2;
        const n = Math.max(8, Math.ceil((t1 - t0) / (Math.PI * 2) * (segs || 96)));
        const out = [];
        for (let i = 0; i <= n; i++) {
            const t = t0 + (t1 - t0) * i / n;
            const lx = e.rx * Math.cos(t), ly = e.ry * Math.sin(t);
            out.push({ x: e.cx + lx * c - ly * s, y: e.cy + lx * s + ly * c });
        }
        return out;
    }

    function isFullEllipse(e) {
        const t0 = e.startParam || 0, t1 = e.endParam === undefined ? Math.PI * 2 : e.endParam;
        return Math.abs(Math.abs(t1 - t0) - Math.PI * 2) < 1e-6 || (t0 === 0 && t1 === 0);
    }

    // NURBS evaluation (de Boor) with optional weights
    function nurbsPoints(ctrl, degree, knots, weights, samples) {
        const n = ctrl.length;
        if (n < 2) return ctrl.slice();
        const p = Math.min(degree || 3, n - 1);
        let U = knots && knots.length === n + p + 1 ? knots : null;
        if (!U) { // clamped uniform
            U = [];
            for (let i = 0; i <= n + p; i++) U.push(i <= p ? 0 : i >= n ? n - p : i - p);
        }
        const W = weights && weights.length === n ? weights : null;
        const u0 = U[p], u1 = U[n];
        const total = samples || Math.min(400, Math.max(24, n * 10));
        const out = [];
        for (let k = 0; k <= total; k++) {
            let u = u0 + (u1 - u0) * k / total;
            if (k === total) u = u1 - 1e-10 * (u1 - u0);
            let s = p;
            while (s < n - 1 && U[s + 1] <= u) s++;
            const d = [];
            for (let j = 0; j <= p; j++) {
                const cp = ctrl[s - p + j], w = W ? W[s - p + j] : 1;
                d.push({ x: cp.x * w, y: cp.y * w, w });
            }
            for (let r = 1; r <= p; r++) {
                for (let j = p; j >= r; j--) {
                    const i = s - p + j;
                    const den = U[i + p - r + 1] - U[i];
                    const a = den === 0 ? 0 : (u - U[i]) / den;
                    d[j] = { x: (1 - a) * d[j - 1].x + a * d[j].x, y: (1 - a) * d[j - 1].y + a * d[j].y, w: (1 - a) * d[j - 1].w + a * d[j].w };
                }
            }
            out.push({ x: d[p].x / d[p].w, y: d[p].y / d[p].w });
        }
        return out;
    }

    function catmullRom(pts, segments) {
        if (pts.length < 3) return pts.map(p => ({ x: p.x, y: p.y }));
        const result = [];
        for (let i = 0; i < pts.length - 1; i++) {
            const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
            for (let k = 0; k < segments; k++) {
                const t = k / segments, t2 = t * t, t3 = t2 * t;
                result.push({
                    x: 0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
                    y: 0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3)
                });
            }
        }
        const last = pts[pts.length - 1];
        result.push({ x: last.x, y: last.y });
        return result;
    }

    /**
     * Tessellated spline outline, computed on first use and stored as a NON-enumerable
     * property: it is left out of JSON (undo history, cache, worker transfer), which
     * keeps big drawings several times smaller and faster to open.
     */
    function splinePts(sp) {
        let rp = sp.renderPoints;
        if (!rp || !rp.length) {
            rp = splineRenderPoints(sp);
            Object.defineProperty(sp, 'renderPoints', { value: rp, writable: true, configurable: true, enumerable: false });
        }
        return rp;
    }

    function splineRenderPoints(sp) {
        if (sp.controlPoints && sp.controlPoints.length >= 2 && sp.knots && sp.knots.length) {
            return nurbsPoints(sp.controlPoints, sp.degree || 3, sp.knots, sp.weights);
        }
        if (sp.fitPoints && sp.fitPoints.length >= 2) return catmullRom(sp.fitPoints, 16);
        if (sp.controlPoints && sp.controlPoints.length >= 2) return catmullRom(sp.controlPoints, 20);
        return [];
    }

    // ── Text helpers ────────────────────────────────────────────────────────
    function decodeSpecial(s) {
        if (!s) return '';
        return s.replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±')
            .replace(/%%[uUoOkK]/g, '').replace(/%%%/g, '%')
            .replace(/%%(\d{3})/g, (m, n) => String.fromCharCode(+n))
            .replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/\\M\+[0-9A-Fa-f](\w{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)))
            .replace(/[∅⌀]/g, 'Ø'); // diameter sign: AutoCAD shows it as Ø
    }

    /** Strip MTEXT inline formatting codes and return plain text with \n line breaks. */
    function stripMText(s) {
        if (!s) return '';
        let t = s;
        t = t.replace(/\\p[^;\\]*;/g, '');                                  // \p…; paragraph indents / tabs (lowercase)
        t = t.replace(/\\P/g, '\n').replace(/\\~/g, ' ');                   // \P = new paragraph
        t = t.replace(/\\S([^;]*?)[\^\/#]([^;]*?);/g, '$1/$2');           // stacked fractions
        t = t.replace(/\\[fFcCHhTtQqWwA][^;\\]*;/g, '');                // font, color, height, ...
        t = t.replace(/\\[LlOoKkNn]/g, '');                                 // underline, overline, ...
        t = t.replace(/\\X/g, '\n');
        t = decodeSpecial(t);
        t = t.replace(/\\\\/g, '\u0001').replace(/\\\{/g, '\u0002').replace(/\\\}/g, '\u0003');
        t = t.replace(/[{}]/g, '');
        t = t.replace(/\u0001/g, '\\').replace(/\u0002/g, '{').replace(/\u0003/g, '}');
        return t;
    }

    /** True when an MTEXT string carries inline formatting worth rendering. */
    function hasMTextFormat(s) { return !!s && /\\[HhCcFfLlOoKkSQqWwTpA]|[{}]/.test(s); }

    /**
     * Parse AutoCAD MTEXT formatting into paragraphs of styled runs.
     * Supported: \P new paragraph, \H height (absolute or "x" relative), \C ACI colour, \c true colour,
     * \f / \F font (TrueType name with |b|i flags, or .shx file), \L/\l underline, \O/\o overline,
     * \K/\k strike, \W width factor, \Q oblique, \S stacked fractions, \pxq[lcr] alignment, {…} groups,
     * escapes \\ \{ \} \~ and %%c/%%d/%%p symbols.
     * Run: { t, h, color: null | 'BYBLOCK' | '#RRGGBB', font: null | {name, bold, italic, shx}, u, o, k, wf, q, stack }.
     */
    function parseMText(raw, baseH) {
        const paras = [];
        let para = { runs: [], align: null };
        let st = { h: baseH, color: null, font: null, u: false, o: false, k: false, wf: 1, q: 0 };
        const stack = [];
        let buf = '';
        const flush = () => { if (buf) { para.runs.push(Object.assign({ t: decodeSpecial(buf) }, st, { font: st.font && Object.assign({}, st.font) })); buf = ''; } };
        const newPara = () => { flush(); if (!para.runs.length) para.runs.push(Object.assign({ t: '' }, st)); paras.push(para); para = { runs: [], align: para.align }; };
        const s = String(raw || '');
        let i = 0;
        const readArg = () => { const j = s.indexOf(';', i); const v = j < 0 ? s.slice(i) : s.slice(i, j); i = j < 0 ? s.length : j + 1; return v; };
        while (i < s.length) {
            const ch = s[i];
            if (ch === '{') { flush(); stack.push(Object.assign({}, st, { font: st.font && Object.assign({}, st.font) })); i++; continue; }
            if (ch === '}') { flush(); if (stack.length) st = stack.pop(); i++; continue; }
            if (ch !== '\\') { buf += ch; i++; continue; }
            const c = s[i + 1]; i += 2;
            switch (c) {
                case 'P': newPara(); break;
                case 'X': newPara(); break;
                case '~': buf += '\u00A0'; break;
                case '\\': case '{': case '}': buf += c; break;
                case 'H': case 'h': { flush(); const v = readArg(); const n = parseFloat(v); if (n > 0) st.h = /x\s*$/i.test(v) ? st.h * n : n; break; }
                case 'C': { flush(); const n = parseInt(readArg(), 10); st.color = n === 256 || isNaN(n) ? null : n === 0 ? 'BYBLOCK' : aciToHex(n); break; }
                case 'c': { flush(); const n = parseInt(readArg(), 10); if (!isNaN(n)) { const r = n & 255, g = (n >> 8) & 255, b = (n >> 16) & 255; st.color = '#' + [r, g, b].map(x => x.toString(16).padStart(2, '0')).join('').toUpperCase(); } break; }
                case 'f': case 'F': {
                    flush(); const v = readArg(); const parts = v.split('|'); const name = parts[0].trim();
                    if (!name) break;
                    st.font = { name, bold: parts.some(p => /^b1/i.test(p)), italic: parts.some(p => /^i1/i.test(p)), shx: /\.shx$/i.test(name) || c === 'F' && !/\.(ttf|otf)$/i.test(name) };
                    break;
                }
                case 'L': flush(); st.u = true; break;
                case 'l': flush(); st.u = false; break;
                case 'O': flush(); st.o = true; break;
                case 'o': flush(); st.o = false; break;
                case 'K': flush(); st.k = true; break;
                case 'k': flush(); st.k = false; break;
                case 'W': { flush(); const n = parseFloat(readArg()); if (n > 0) st.wf = n; break; }
                case 'Q': { flush(); const n = parseFloat(readArg()); st.q = isNaN(n) ? 0 : n; break; }
                case 'T': case 'A': readArg(); break;
                case 'p': { const v = readArg(); const m = /q([lcrjd])/i.exec(v); if (m) para.align = m[1].toLowerCase(); break; }
                case 'S': {
                    flush(); const v = readArg(); const m = /^(.*?)([\^\/#])(.*)$/.exec(v);
                    const a = decodeSpecial((m ? m[1] : v).replace(/\\(.)/g, '$1')), b = decodeSpecial(m ? m[3].replace(/\\(.)/g, '$1') : '');
                    para.runs.push(Object.assign({ t: '' }, st, { stack: { a: a.trim(), b: b.trim(), kind: m ? m[2] : '/' } }));
                    break;
                }
                case 'N': break;
                default: if (c !== undefined) buf += c;
            }
        }
        flush();
        if (para.runs.length || !paras.length) paras.push(para);
        // a trailing empty paragraph adds nothing visible
        while (paras.length > 1 && paras[paras.length - 1].runs.every(r => !r.t && !r.stack)) paras.pop();
        return paras;
    }

    // ── Units ───────────────────────────────────────────────────────────────
    const UNIT_NAMES = { 0: '', 1: 'in', 2: 'ft', 3: 'mi', 4: 'mm', 5: 'cm', 6: 'm', 7: 'km', 8: 'µin', 9: 'mil', 10: 'yd', 14: 'dm' };

    const Units = {
        insunits: 4, format: 'decimal', precision: 2,
        configure(opts) { Object.assign(this, opts || {}); },
        suffix() { return UNIT_NAMES[this.insunits] || ''; },
        length(v) {
            if (v === undefined || v === null || isNaN(v)) return '—';
            const fmt = this.format;
            if (fmt === 'architectural' || fmt === 'engineering') {
                let inches = this.insunits === 2 ? v * 12 : v; // feet drawings
                const neg = inches < 0; inches = Math.abs(inches);
                let ft = Math.floor(inches / 12);
                let rest = inches - ft * 12;
                let str;
                if (fmt === 'engineering') {
                    str = `${ft}'-${rest.toFixed(this.precision)}"`;
                } else {
                    const den = 16;
                    let whole = Math.floor(rest), frac = Math.round((rest - whole) * den);
                    if (frac === den) { whole++; frac = 0; }
                    if (whole === 12) { ft++; whole = 0; }
                    let f = '';
                    if (frac) { let n = frac, d = den; while (n % 2 === 0) { n /= 2; d /= 2; } f = ` ${n}/${d}`; }
                    str = `${ft}'-${whole}${f}"`;
                }
                return (neg ? '-' : '') + str;
            }
            const sfx = this.suffix();
            return v.toFixed(this.precision) + (sfx ? ' ' + sfx : '');
        },
        area(a) {
            const p = this.precision;
            switch (this.insunits) {
                case 4: return a >= 1e5 ? `${(a / 1e6).toFixed(3)} m² (${Math.round(a).toLocaleString()} mm²)` : `${a.toFixed(p)} mm²`;
                case 5: return `${a.toFixed(p)} cm² (${(a / 1e4).toFixed(4)} m²)`;
                case 6: return `${a.toFixed(p)} m²`;
                case 1: return `${a.toFixed(p)} in² (${(a / 144).toFixed(3)} ft²)`;
                case 2: return `${a.toFixed(p)} ft²`;
                default: return `${a.toFixed(p)} sq units`;
            }
        },
        angle(deg) { return deg.toFixed(Math.min(this.precision, 2)) + '°'; }
    };

    // ── Entity transforms (used by Move / Copy / Rotate / Scale / Mirror) ─────
    function transformEntity(ent, m) {
        const P = (x, y) => M.apply(m, x, y);
        const det = M.det(m), mirrored = det < 0;
        const s = Math.sqrt(Math.abs(det));
        const rotDeg = Math.atan2(m[1], m[0]) * 180 / Math.PI;
        const tp = (o, kx, ky) => { const p = P(o[kx], o[ky]); o[kx] = p.x; o[ky] = p.y; };
        const tpts = arr => arr && arr.forEach(pt => { const p = P(pt.x, pt.y); pt.x = p.x; pt.y = p.y; if (mirrored && pt.b) pt.b = -pt.b; });
        switch (ent.type) {
            case 'LINE': case 'XLINE': case 'RAY': case 'DIMENSION': case 'ALIGNED_DIM':
                tp(ent, 'x1', 'y1'); tp(ent, 'x2', 'y2');
                if (ent.offsetX !== undefined) { const v = M.applyVec(m, ent.offsetX, ent.offsetY); ent.offsetX = v.x; ent.offsetY = v.y; }
                if (ent.tx !== undefined) tp(ent, 'tx', 'ty');
                if (ent.lx1 !== undefined) { tp(ent, 'lx1', 'ly1'); tp(ent, 'lx2', 'ly2'); }
                if (ent.textHeight) ent.textHeight *= s;
                if (ent.block) delete ent.block; // regenerate dimension graphics ourselves
                break;
            case 'CIRCLE': tp(ent, 'cx', 'cy'); ent.r *= s; break;
            case 'ARC': {
                tp(ent, 'cx', 'cy'); ent.r *= s;
                if (mirrored) {
                    const a1 = mirrorAngle(ent.endAngle, m), a2 = mirrorAngle(ent.startAngle, m);
                    ent.startAngle = a1; ent.endAngle = a2;
                } else { ent.startAngle += rotDeg; ent.endAngle += rotDeg; }
                break;
            }
            case 'ELLIPSE': {
                tp(ent, 'cx', 'cy'); ent.rx *= s; ent.ry *= s;
                if (mirrored) {
                    const v = M.applyVec(m, Math.cos(ent.rotation * Math.PI / 180), Math.sin(ent.rotation * Math.PI / 180));
                    ent.rotation = Math.atan2(v.y, v.x) * 180 / Math.PI;
                    if (ent.startParam !== undefined && ent.endParam !== undefined && !isFullEllipse(ent)) {
                        const sp = -ent.endParam, ep = -ent.startParam; ent.startParam = sp; ent.endParam = ep;
                    }
                } else ent.rotation = (ent.rotation || 0) + rotDeg;
                break;
            }
            case 'LWPOLYLINE': case 'LEADER': tpts(ent.points); break;
            case 'SPLINE': tpts(ent.controlPoints); tpts(ent.fitPoints); tpts(ent.renderPoints); break;
            case 'TEXT': case 'MTEXT': case 'POINT': case 'PHOTO':
                tp(ent, 'x', 'y');
                if (ent.type !== 'POINT' && ent.type !== 'PHOTO') {
                    ent.height = (ent.height || 2.5) * s;
                    if (ent.width) ent.width *= s;
                    if (!mirrored) ent.rotation = (ent.rotation || 0) + rotDeg;
                    else { const v = M.applyVec(m, Math.cos((ent.rotation || 0) * Math.PI / 180), Math.sin((ent.rotation || 0) * Math.PI / 180)); ent.rotation = Math.atan2(v.y, v.x) * 180 / Math.PI + 180; if (Math.abs(ent.rotation) > 180) ent.rotation -= 360; }
                }
                break;
            case 'SOLID': case 'WIPEOUT': case 'IMAGE': tpts(ent.pts); break;
            case 'HATCH': (ent.loops || []).forEach(tpts); if (ent.patternScale) ent.patternScale *= s; if (!mirrored) ent.patternAngle = (ent.patternAngle || 0) + rotDeg; ent._pl = null; break;
            case 'INSERT': {
                tp(ent, 'x', 'y');
                ent.sx = (ent.sx === undefined ? 1 : ent.sx) * s; ent.sy = (ent.sy === undefined ? 1 : ent.sy) * s;
                if (mirrored) { ent.sy = -ent.sy; const v = M.applyVec(m, Math.cos((ent.rotation || 0) * Math.PI / 180), Math.sin((ent.rotation || 0) * Math.PI / 180)); ent.rotation = Math.atan2(v.y, v.x) * 180 / Math.PI; }
                else ent.rotation = (ent.rotation || 0) + rotDeg;
                if (ent.colSpacing) ent.colSpacing *= s; if (ent.rowSpacing) ent.rowSpacing *= s;
                (ent.attribs || []).forEach(a => transformEntity(a, m));
                break;
            }
            case 'RADIAL_DIM': tp(ent, 'cx', 'cy'); tp(ent, 'ex', 'ey'); if (ent.radius) ent.radius *= s; break;
            case 'DIAMETER_DIM': tp(ent, 'cx', 'cy'); ent.radius *= s; ent.angle = (ent.angle || 0) + rotDeg; break;
            case 'ARCLEN_DIM': tp(ent, 'cx', 'cy'); ent.radius *= s; ent.ro = (ent.ro || 0) * s; if (ent.textHeight) ent.textHeight *= s;
                if (!mirrored) { ent.startAngle += rotDeg; ent.endAngle += rotDeg; } else { const a1 = mirrorAngle(ent.endAngle, m), a2 = mirrorAngle(ent.startAngle, m); ent.startAngle = a1; ent.endAngle = a2; } break;
            case 'ANGULAR_DIM': tp(ent, 'cx', 'cy'); ent.radius = (ent.radius || 80) * s;
                if (!mirrored) { ent.startAngle += rotDeg; ent.endAngle += rotDeg; } break;
        }
        return ent;
    }

    function mirrorAngle(deg, m) {
        const v = M.applyVec(m, Math.cos(deg * Math.PI / 180), Math.sin(deg * Math.PI / 180));
        return Math.atan2(v.y, v.x) * 180 / Math.PI;
    }

    function cloneEntity(ent) {
        const c = JSON.parse(JSON.stringify(ent, (k, v) => (k === '_pl' || k === '_bb') ? undefined : v));
        c.id = newId(ent.type);
        delete c.handle;
        return c;
    }

    let idCounter = 0;
    function newId(prefix) { return (prefix || 'e').toLowerCase() + '_' + Date.now().toString(36) + '_' + (idCounter++).toString(36); }

    // ── Misc geometry ───────────────────────────────────────────────────────
    function distToSeg(px, py, x1, y1, x2, y2) {
        const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy;
        let t = l2 ? ((px - x1) * dx + (py - y1) * dy) / l2 : 0;
        t = Math.max(0, Math.min(1, t));
        return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
    }

    function segIntersect(a, b, c, d) {
        const den = (a.x - b.x) * (c.y - d.y) - (a.y - b.y) * (c.x - d.x);
        if (Math.abs(den) < 1e-12) return null;
        const t = ((a.x - c.x) * (c.y - d.y) - (a.y - c.y) * (c.x - d.x)) / den;
        const u = -((a.x - b.x) * (a.y - c.y) - (a.y - b.y) * (a.x - c.x)) / den;
        if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
        return { x: a.x + t * (b.x - a.x), y: a.y + t * (b.y - a.y), t, u };
    }

    function pointInPolygon(x, y, pts) {
        let inside = false;
        for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
            const xi = pts[i].x, yi = pts[i].y, xj = pts[j].x, yj = pts[j].y;
            if (((yi > y) !== (yj > y)) && (x < (xj - xi) * (y - yi) / (yj - yi) + xi)) inside = !inside;
        }
        return inside;
    }

    function polygonArea(pts) {
        let a = 0;
        for (let i = 0; i < pts.length; i++) { const j = (i + 1) % pts.length; a += pts[i].x * pts[j].y - pts[j].x * pts[i].y; }
        return a / 2;
    }

    function polylineLength(pts, closed) {
        let L = 0;
        for (let i = 0; i < pts.length - 1; i++) L += Math.hypot(pts[i + 1].x - pts[i].x, pts[i + 1].y - pts[i].y);
        if (closed && pts.length > 2) L += Math.hypot(pts[0].x - pts[pts.length - 1].x, pts[0].y - pts[pts.length - 1].y);
        return L;
    }

    function escapeHtml(s) {
        return String(s === undefined || s === null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    }

    function emptyDrawing() {
        return {
            header: { insunits: 4, ltscale: 1 },
            layers: { '0': { name: '0', color: '#FFFFFF', visible: true, frozen: false, locked: false, linetype: 'CONTINUOUS' } },
            linetypes: {},
            blocks: {},
            entities: []
        };
    }

    const CadCore = {
        ACI, aciToHex, hexToAci, hexToRgb, rgbIntToHex, normalizeHex,
        M, insertMatrix,
        bulgeArc, tessBulge, polylinePoints, hasBulges, arcSweep, arcPoints, ellipsePoints, isFullEllipse,
        nurbsPoints, catmullRom, splineRenderPoints, splinePts, parseMText, hasMTextFormat,
        decodeSpecial, stripMText,
        Units, UNIT_NAMES,
        transformEntity, cloneEntity, newId,
        distToSeg, segIntersect, pointInPolygon, polygonArea, polylineLength,
        escapeHtml, emptyDrawing
    };

    global.CadCore = CadCore;
    if (typeof module !== 'undefined' && module.exports) module.exports = CadCore;
})(typeof window !== 'undefined' ? window : globalThis);
