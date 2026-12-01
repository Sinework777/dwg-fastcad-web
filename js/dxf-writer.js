/**
 * DXF Writer – exports the drawing as DXF R12 (AC1009), the most widely compatible
 * DXF flavour (AutoCAD, BricsCAD, DraftSight, LibreCAD, QCAD…).
 * Blocks and inserts are preserved; dimensions are written with their graphics in
 * anonymous *D blocks; entities that R12 lacks (ellipse, spline, multiline text,
 * leaders) are converted to polylines / text so the drawing looks the same.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);

    const LT_DEFAULTS = {
        DASHED: [12.7, -6.35], HIDDEN: [6.35, -3.175], CENTER: [31.75, -6.35, 6.35, -6.35], PHANTOM: [31.75, -6.35, 6.35, -6.35, 6.35, -6.35],
        DOT: [0, -6.35], DOTTED: [0, -6.35], DASHDOT: [12.7, -6.35, 0, -6.35], BORDER: [12.7, -6.35, 12.7, -6.35, 0, -6.35], DIVIDE: [12.7, -6.35, 0, -6.35, 0, -6.35]
    };

    class DxfWriter {
        constructor() { this.out = []; this.dimBlocks = []; this.dimCount = 0; }

        static sym(name) { return String(name || '0').replace(/[^A-Za-z0-9_$\-*]/g, '_') || '0'; }

        static encText(s) {
            return String(s || '').replace(/⌀/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p')
                .replace(/[^\x20-\x7E]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
        }

        g(code, val) { this.out.push(String(code), typeof val === 'number' ? DxfWriter.num(val) : String(val)); }
        static num(v) { if (!isFinite(v)) return '0'; const s = (+v.toFixed(8)).toString(); return s.includes('e') ? v.toFixed(10) : s; }

        generateDxf(drawing) {
            this.out = []; this.dimBlocks = []; this.dimCount = 0;
            this.drawing = drawing;
            const hdr = drawing.header || {};
            // Pre-pass: generate entity output first (it may create dimension blocks)
            const saved = this.out;
            this.out = [];
            // R12 has one paper space: the active layout is written, other layouts are omitted
            for (const e of drawing.entities) if (!e.space || e.space === 'model' || e.space === 'paper') this.writeEntity(e, e.space === 'paper');
            const entOut = this.out;
            const blkOut = [];
            this.out = blkOut;
            for (const name in drawing.blocks || {}) {
                const b = drawing.blocks[name];
                const up = name.toUpperCase();
                if (up === '*MODEL_SPACE' || up.startsWith('*PAPER_SPACE')) continue;
                this.writeBlock(name, b.baseX || 0, b.baseY || 0, b.entities, (b.flags || 0) & 3);
            }
            // dimension blocks created during entity output (and nested ones)
            for (let i = 0; i < this.dimBlocks.length; i++) { const d = this.dimBlocks[i]; this.writeBlock(d.name, 0, 0, d.entities, 1, true); }
            this.out = saved;

            // HEADER
            const ext = this.extents(drawing);
            this.g(0, 'SECTION'); this.g(2, 'HEADER');
            this.g(9, '$ACADVER'); this.g(1, 'AC1009');
            this.g(9, '$INSBASE'); this.g(10, 0); this.g(20, 0); this.g(30, 0);
            this.g(9, '$EXTMIN'); this.g(10, ext.minX); this.g(20, ext.minY); this.g(30, 0);
            this.g(9, '$EXTMAX'); this.g(10, ext.maxX); this.g(20, ext.maxY); this.g(30, 0);
            this.g(9, '$LTSCALE'); this.g(40, hdr.ltscale || 1);
            if (hdr.pdmode) { this.g(9, '$PDMODE'); this.g(70, hdr.pdmode); }
            this.g(9, '$INSUNITS'); this.g(70, hdr.insunits || 0);
            this.g(0, 'ENDSEC');

            // TABLES
            this.g(0, 'SECTION'); this.g(2, 'TABLES');
            const lts = this.usedLinetypes(drawing);
            this.g(0, 'TABLE'); this.g(2, 'LTYPE'); this.g(70, lts.length + 1);
            this.g(0, 'LTYPE'); this.g(2, 'CONTINUOUS'); this.g(70, 0); this.g(3, 'Solid line'); this.g(72, 65); this.g(73, 0); this.g(40, 0);
            for (const lt of lts) {
                this.g(0, 'LTYPE'); this.g(2, DxfWriter.sym(lt.name)); this.g(70, 0); this.g(3, lt.description || lt.name); this.g(72, 65);
                this.g(73, lt.pattern.length); this.g(40, lt.pattern.reduce((s, v) => s + Math.abs(v), 0));
                lt.pattern.forEach(v => this.g(49, v));
            }
            this.g(0, 'ENDTAB');
            const layers = Object.assign({}, drawing.layers);
            const ensure = list => list.forEach(e => { if (e.layer && !layers[e.layer]) layers[e.layer] = { name: e.layer, color: '#FFFFFF', visible: true }; });
            ensure(drawing.entities); for (const k in drawing.blocks || {}) ensure(drawing.blocks[k].entities);
            delete layers['__grip_hidden__'];
            this.g(0, 'TABLE'); this.g(2, 'LAYER'); this.g(70, Object.keys(layers).length);
            const ltNames = new Set(lts.map(l => l.name.toUpperCase()));
            for (const name in layers) {
                const L = layers[name];
                let aci = Core.hexToAci(L.color || '#FFFFFF');
                if (aci === 256 || aci === 0) aci = 7;
                const lt = (L.linetype || 'CONTINUOUS').toUpperCase();
                this.g(0, 'LAYER'); this.g(2, DxfWriter.sym(name));
                this.g(70, (L.frozen ? 1 : 0) | (L.locked ? 4 : 0));
                this.g(62, L.visible === false ? -aci : aci);
                this.g(6, ltNames.has(lt) ? DxfWriter.sym(lt) : 'CONTINUOUS');
            }
            this.g(0, 'ENDTAB');
            this.g(0, 'TABLE'); this.g(2, 'STYLE'); this.g(70, 1);
            this.g(0, 'STYLE'); this.g(2, 'STANDARD'); this.g(70, 0); this.g(40, 0); this.g(41, 1); this.g(50, 0); this.g(71, 0); this.g(42, 2.5); this.g(3, 'txt'); this.g(4, '');
            this.g(0, 'ENDTAB');
            this.g(0, 'ENDSEC');

            this.g(0, 'SECTION'); this.g(2, 'BLOCKS');
            for (const x of blkOut) this.out.push(x);
            this.g(0, 'ENDSEC');
            this.g(0, 'SECTION'); this.g(2, 'ENTITIES');
            for (const x of entOut) this.out.push(x);
            this.g(0, 'ENDSEC');
            this.g(0, 'EOF');
            return this.out.join('\r\n') + '\r\n';
        }

        extents(d) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            const add = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; if (x < minX) minX = x; if (y < minY) minY = y; if (x > maxX) maxX = x; if (y > maxY) maxY = y; };
            for (const e of d.entities) {
                if (e.space && e.space !== 'model') continue;
                for (const k of [['x1', 'y1'], ['x2', 'y2'], ['x', 'y'], ['cx', 'cy']]) if (e[k[0]] !== undefined && e.type !== 'XLINE' && e.type !== 'RAY') add(e[k[0]], e[k[1]]);
                (e.points || []).forEach(p => add(p.x, p.y));
                if (e.r) { add(e.cx - e.r, e.cy - e.r); add(e.cx + e.r, e.cy + e.r); }
            }
            if (minX === Infinity) return { minX: 0, minY: 0, maxX: 100, maxY: 100 };
            return { minX, minY, maxX, maxY };
        }

        usedLinetypes(d) {
            const names = new Set();
            const scan = list => list.forEach(e => { if (e.linetype && e.linetype !== 'BYBLOCK' && e.linetype !== 'CONTINUOUS') names.add(e.linetype.toUpperCase()); });
            scan(d.entities); for (const k in d.blocks || {}) scan(d.blocks[k].entities);
            for (const k in d.layers) { const lt = (d.layers[k].linetype || '').toUpperCase(); if (lt && lt !== 'CONTINUOUS') names.add(lt); }
            const imperial = [1, 2].includes((d.header || {}).insunits);
            const out = [];
            names.forEach(n => {
                const def = d.linetypes && d.linetypes[n];
                let pat = def && def.pattern && def.pattern.length ? def.pattern : null;
                if (!pat && LT_DEFAULTS[n]) pat = imperial ? LT_DEFAULTS[n].map(v => v / 25.4) : LT_DEFAULTS[n];
                if (pat) out.push({ name: def ? def.name : n, description: def ? def.description : n, pattern: pat });
            });
            return out;
        }

        writeBlock(name, bx, by, ents, flags, isDim) {
            const nm = DxfWriter.sym(name);
            this.g(0, 'BLOCK'); this.g(8, '0'); this.g(2, nm); this.g(70, flags || 0);
            this.g(10, bx); this.g(20, by); this.g(30, 0); this.g(3, nm);
            for (const e of ents || []) if (!e.isAttdef) this.writeEntity(e, false);
            this.g(0, 'ENDBLK'); this.g(8, '0');
        }

        common(type, e, paper) {
            this.g(0, type);
            this.g(8, DxfWriter.sym(e.layer || '0'));
            if (e.linetype) this.g(6, e.linetype === 'BYBLOCK' ? 'BYBLOCK' : DxfWriter.sym(e.linetype));
            const c = e.color;
            if (c === 'BYBLOCK') this.g(62, 0);
            else if (c) this.g(62, Core.hexToAci(c));
            if (paper) this.g(67, 1);
        }

        polyline(e, pts, closed, paper, width) {
            if (!pts || pts.length < 2) return;
            this.common('POLYLINE', e, paper);
            this.g(66, 1); this.g(10, 0); this.g(20, 0); this.g(30, 0); this.g(70, closed ? 1 : 0);
            if (width) { this.g(40, width); this.g(41, width); }
            for (const p of pts) {
                this.g(0, 'VERTEX'); this.g(8, DxfWriter.sym(e.layer || '0'));
                this.g(10, p.x); this.g(20, p.y); this.g(30, 0);
                if (p.b) this.g(42, p.b);
            }
            this.g(0, 'SEQEND'); this.g(8, DxfWriter.sym(e.layer || '0'));
        }

        text(e, x, y, str, h, rot, ha, va, paper, wf) {
            this.common('TEXT', e, paper);
            this.g(10, x); this.g(20, y); this.g(30, 0);
            this.g(40, h || 2.5); this.g(1, DxfWriter.encText(str));
            if (rot) this.g(50, rot);
            if (wf && wf !== 1) this.g(41, wf);
            if (ha || va) { this.g(72, ha || 0); this.g(11, x); this.g(21, y); this.g(31, 0); if (va) this.g(73, va); }
        }

        writeEntity(e, paper) {
            switch (e.type) {
                case 'LINE':
                    this.common('LINE', e, paper); this.g(10, e.x1); this.g(20, e.y1); this.g(30, 0); this.g(11, e.x2); this.g(21, e.y2); this.g(31, 0); break;
                case 'XLINE': case 'RAY': {
                    const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L = Math.hypot(dx, dy) || 1, ext = this.extents(this.drawing);
                    const far = Math.max(ext.maxX - ext.minX, ext.maxY - ext.minY, 1) * 10;
                    const s = e.type === 'RAY' ? 0 : far;
                    this.common('LINE', e, paper);
                    this.g(10, e.x1 - dx / L * s); this.g(20, e.y1 - dy / L * s); this.g(30, 0); this.g(11, e.x1 + dx / L * far); this.g(21, e.y1 + dy / L * far); this.g(31, 0);
                    break;
                }
                case 'CIRCLE': this.common('CIRCLE', e, paper); this.g(10, e.cx); this.g(20, e.cy); this.g(30, 0); this.g(40, e.r); break;
                case 'ARC':
                    this.common('ARC', e, paper); this.g(10, e.cx); this.g(20, e.cy); this.g(30, 0); this.g(40, e.r);
                    this.g(50, ((e.startAngle % 360) + 360) % 360); this.g(51, ((e.endAngle % 360) + 360) % 360); break;
                case 'POINT': this.common('POINT', e, paper); this.g(10, e.x); this.g(20, e.y); this.g(30, 0); break;
                case 'PHOTO': // photo pins: a point plus the note (images are kept in the app and the markup report)
                    this.common('POINT', e, paper); this.g(10, e.x); this.g(20, e.y); this.g(30, 0);
                    this.text(e, e.x, e.y, `[Photo ${e.num || ''}] ${String(e.note || '').replace(/\n/g, ' ')}`.trim(), (this.drawing.header.textsize || 2.5), 0, 0, 0, paper);
                    break;
                case 'LWPOLYLINE': this.polyline(e, e.points, e.isClosed, paper, e.width); break;
                case 'ELLIPSE': this.polyline(e, Core.ellipsePoints(e, 96), Core.isFullEllipse(e), paper); break;
                case 'SPLINE': this.polyline(e, Core.splinePts(e), false, paper); break;
                case 'LEADER': {
                    this.polyline(e, e.points, false, paper);
                    const p = e.points; if (p.length >= 2 && e.arrow !== false) {
                        const a = Math.atan2(p[1].y - p[0].y, p[1].x - p[0].x), L = e.arrowSize || 2.5;
                        const q1 = { x: p[0].x + L * Math.cos(a + 0.3), y: p[0].y + L * Math.sin(a + 0.3) }, q2 = { x: p[0].x + L * Math.cos(a - 0.3), y: p[0].y + L * Math.sin(a - 0.3) };
                        this.solid(e, [p[0], q1, q2, q2], paper);
                    }
                    if (e.text) { const l = p[p.length - 1]; this.text(e, l.x, l.y, e.text, e.textHeight || 2.5, 0, 0, 2, paper); }
                    break;
                }
                case 'TEXT': {
                    const ha = e.halign || 0, va = (e.halign === 4) ? 0 : (e.valign || 0);
                    this.text(e, e.x, e.y, e.text, e.height, e.rotation, ha, va, paper, e.widthFactor);
                    break;
                }
                case 'MTEXT': {
                    const h = e.height || 2.5, sp = h * 1.667 * (e.lineSpacing || 1);
                    const maxChars = e.width > 0 ? Math.max(4, Math.floor(e.width / (h * 0.62 * (e.widthFactor || 1)))) : 0;
                    const lines = [];
                    String(e.text || '').split('\n').forEach(par => {
                        if (!maxChars || par.length <= maxChars) { lines.push(par); return; }
                        let cur = '';
                        par.split(' ').forEach(w => { if (cur && (cur + ' ' + w).length > maxChars) { lines.push(cur); cur = w; } else cur = cur ? cur + ' ' + w : w; });
                        lines.push(cur);
                    });
                    const r = (e.rotation || 0) * Math.PI / 180, a = e.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                    const totalH = h + (lines.length - 1) * sp, top = row === 0 ? 0 : row === 1 ? totalH / 2 : totalH;
                    lines.forEach((t, i) => { if (!t) return; const ly = top - h - i * sp; this.text(e, e.x - ly * Math.sin(r), e.y + ly * Math.cos(r), t, h, e.rotation || 0, col, 0, paper, e.widthFactor); });
                    break;
                }
                case 'SOLID': this.solid(e, [e.pts[0], e.pts[1], e.pts[3], e.pts[2]], paper); break;
                case 'IMAGE': this.polyline(e, e.pts, true, paper); break;
                case 'HATCH': {
                    const solid = e.solid || (e.pattern || '').toUpperCase() === 'SOLID';
                    if (solid && e.loops.length === 1) {
                        const tris = DxfWriter.triangulate(Core.polylinePoints({ points: e.loops[0], isClosed: true }, 36).slice(0, -1));
                        if (tris) { tris.forEach(t => this.solid(e, [t[0], t[1], t[2], t[2]], paper)); break; }
                    }
                    e.loops.forEach(l => this.polyline(e, l, true, paper));
                    break;
                }
                case 'INSERT': {
                    if (!this.drawing.blocks[e.name]) break;
                    this.common('INSERT', e, paper);
                    this.g(2, DxfWriter.sym(e.name)); this.g(10, e.x); this.g(20, e.y); this.g(30, 0);
                    if (e.sx !== undefined && e.sx !== 1) this.g(41, e.sx);
                    if (e.sy !== undefined && e.sy !== 1) this.g(42, e.sy);
                    if (e.rotation) this.g(50, e.rotation);
                    if ((e.cols || 1) > 1) { this.g(70, e.cols); this.g(44, e.colSpacing || 0); }
                    if ((e.rows || 1) > 1) { this.g(71, e.rows); this.g(45, e.rowSpacing || 0); }
                    (e.attribs || []).forEach(a => this.writeEntity(a, paper));
                    break;
                }
                case 'DIMENSION': case 'ALIGNED_DIM': case 'RADIAL_DIM': case 'DIAMETER_DIM': case 'ANGULAR_DIM': case 'ARCLEN_DIM': {
                    let ents;
                    if (e.type === 'DIMENSION' && e.block && this.drawing.blocks[e.block]) ents = this.drawing.blocks[e.block].entities;
                    else ents = DxfWriter.dimPrimitives(e);
                    const name = '*D' + (++this.dimCount);
                    this.dimBlocks.push({ name, entities: ents });
                    this.common('DIMENSION', e, paper);
                    this.g(2, name);
                    const dp = e.lx2 !== undefined ? { x: e.lx2, y: e.ly2 } : { x: e.defX !== undefined ? e.defX : (e.x2 || e.cx || 0), y: e.defY !== undefined ? e.defY : (e.y2 || e.cy || 0) };
                    this.g(10, dp.x); this.g(20, dp.y); this.g(30, 0);
                    const tp = e.tx !== undefined ? { x: e.tx, y: e.ty } : dp;
                    this.g(11, tp.x); this.g(21, tp.y); this.g(31, 0);
                    const typeCode = { DIMENSION: e.dimType === 1 ? 1 : 0, ALIGNED_DIM: 1, RADIAL_DIM: 4, DIAMETER_DIM: 3, ANGULAR_DIM: 2 }[e.type];
                    this.g(70, typeCode);
                    if (e.text) this.g(1, DxfWriter.encText(e.text));
                    if (e.x1 !== undefined) { this.g(13, e.x1); this.g(23, e.y1); this.g(33, 0); this.g(14, e.x2); this.g(24, e.y2); this.g(34, 0); }
                    break;
                }
            }
        }

        solid(e, p, paper) {
            this.common('SOLID', e, paper);
            for (let i = 0; i < 4; i++) { this.g(10 + i, p[i].x); this.g(20 + i, p[i].y); this.g(30 + i, 0); }
        }

        /** Geometry for dimensions created in the app (lines, ticks/arrows, text). */
        static dimPrimitives(e) {
            const base = { layer: e.layer, color: e.color };
            const L = (a, b) => Object.assign({ type: 'LINE', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, base);
            const T = (x, y, text, h, rot, ha, va) => Object.assign({ type: 'TEXT', x, y, text, height: h, rotation: rot || 0, halign: ha, valign: va }, base);
            const h = e.textHeight || 2.5, out = [];
            const U = Core.Units;
            if (e.type === 'DIMENSION' || e.type === 'ALIGNED_DIM') {
                const ox = e.offsetX || 0, oy = e.offsetY || 0;
                const a = e.lx1 !== undefined ? { x: e.lx1, y: e.ly1 } : { x: e.x1 + ox, y: e.y1 + oy };
                const b = e.lx2 !== undefined ? { x: e.lx2, y: e.ly2 } : { x: e.x2 + ox, y: e.y2 + oy };
                out.push(L({ x: e.x1, y: e.y1 }, a), L({ x: e.x2, y: e.y2 }, b), L(a, b));
                const ang = Math.atan2(b.y - a.y, b.x - a.x), t = h * 0.5;
                for (const p of [a, b]) out.push(L({ x: p.x - Math.cos(ang + Math.PI / 4) * t, y: p.y - Math.sin(ang + Math.PI / 4) * t }, { x: p.x + Math.cos(ang + Math.PI / 4) * t, y: p.y + Math.sin(ang + Math.PI / 4) * t }));
                let deg = ang * 180 / Math.PI; if (deg > 90.01) deg -= 180; if (deg < -89.99) deg += 180;
                const nr = (deg + 90) * Math.PI / 180, mx = (a.x + b.x) / 2 + Math.cos(nr) * h * 0.6, my = (a.y + b.y) / 2 + Math.sin(nr) * h * 0.6;
                out.push(T(mx, my, e.text || U.length(Math.hypot(b.x - a.x, b.y - a.y)).replace(/ (mm|cm|m|in|ft)$/, ''), h, deg, 1, 1));
            } else if (e.type === 'RADIAL_DIM') {
                out.push(L({ x: e.cx, y: e.cy }, { x: e.ex, y: e.ey }));
                out.push(T((e.cx + e.ex) / 2, (e.cy + e.ey) / 2, e.text, h, 0, 1, 1));
            } else if (e.type === 'DIAMETER_DIM') {
                const a = (e.angle || 0) * Math.PI / 180, r = e.radius;
                out.push(L({ x: e.cx + r * Math.cos(a), y: e.cy + r * Math.sin(a) }, { x: e.cx - r * Math.cos(a), y: e.cy - r * Math.sin(a) }));
                out.push(T(e.cx, e.cy, e.text, h, 0, 1, 1));
            } else if (e.type === 'ARCLEN_DIM') {
                const r = e.radius, ro = e.ro || r, sa = e.startAngle, ea = sa + Core.arcSweep(e.startAngle, e.endAngle);
                out.push(Object.assign({ type: 'ARC', cx: e.cx, cy: e.cy, r, startAngle: sa, endAngle: ea }, base));
                for (const a of [sa, ea]) { const c = Math.cos(a * Math.PI / 180), s = Math.sin(a * Math.PI / 180); out.push(L({ x: e.cx + ro * c, y: e.cy + ro * s }, { x: e.cx + r * c, y: e.cy + r * s })); }
                const mid = (sa + ea) / 2 * Math.PI / 180;
                out.push(T(e.cx + (r + h) * Math.cos(mid), e.cy + (r + h) * Math.sin(mid), e.text, h, 0, 4, 0));
            } else {
                const r = e.radius || 10, s = Math.min(e.startAngle, e.endAngle), en = Math.max(e.startAngle, e.endAngle);
                out.push(Object.assign({ type: 'ARC', cx: e.cx, cy: e.cy, r, startAngle: s, endAngle: en }, base));
                const mid = (s + en) / 2 * Math.PI / 180;
                out.push(T(e.cx + (r + h) * Math.cos(mid), e.cy + (r + h) * Math.sin(mid), e.text, h, 0, 4, 0));
            }
            return out;
        }

        /** Ear-clipping triangulation of a simple polygon. */
        static triangulate(pts) {
            const n = pts.length;
            if (n < 3 || n > 3000) return null;
            const idx = pts.map((_, i) => i);
            if (Core.polygonArea(pts) < 0) idx.reverse();
            const tris = [];
            const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
            const inTri = (p, a, b, c) => cross(a, b, p) >= 0 && cross(b, c, p) >= 0 && cross(c, a, p) >= 0;
            let guard = 0;
            while (idx.length > 3 && guard++ < n * n) {
                let clipped = false;
                for (let i = 0; i < idx.length; i++) {
                    const a = pts[idx[(i + idx.length - 1) % idx.length]], b = pts[idx[i]], c = pts[idx[(i + 1) % idx.length]];
                    if (cross(a, b, c) <= 0) continue;
                    let ok = true;
                    for (let j = 0; j < idx.length && ok; j++) { const p = pts[idx[j]]; if (p !== a && p !== b && p !== c && inTri(p, a, b, c)) ok = false; }
                    if (!ok) continue;
                    tris.push([a, b, c]); idx.splice(i, 1); clipped = true; break;
                }
                if (!clipped) return null;
            }
            if (idx.length === 3) tris.push([pts[idx[0]], pts[idx[1]], pts[idx[2]]]);
            return tris;
        }
    }

    global.DxfWriter = DxfWriter;
    if (typeof module !== 'undefined' && module.exports) module.exports = DxfWriter;
})(typeof window !== 'undefined' ? window : globalThis);
