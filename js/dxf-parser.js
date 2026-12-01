/**
 * DXF Parser – converts ASCII DXF (R12 … 2018) into the internal drawing model.
 * Supports header variables, LAYER / LTYPE / STYLE tables, BLOCKS (+ nested INSERTs
 * with attributes), and the common 2D entities (LINE, CIRCLE, ARC, ELLIPSE,
 * LWPOLYLINE / POLYLINE with bulges, SPLINE, TEXT, MTEXT, ATTRIB, POINT, SOLID, TRACE,
 * 3DFACE, HATCH, DIMENSION, LEADER, MLEADER, XLINE, RAY, WIPEOUT, IMAGE, VIEWPORT).
 * DWG binaries are detected and handed to DwgLoader (see dwg-loader.js).
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);

    const DWG_VERSIONS = {
        'AC1.40': 'R1.40', 'AC1.50': 'R2.05', 'AC2.10': 'R2.10', 'AC1001': 'R2.5', 'AC1002': 'R2.6', 'AC1003': 'R9', 'AC1004': 'R10',
        'AC1006': 'R10', 'AC1009': 'R11/R12', 'AC1012': 'R13', 'AC1014': 'R14', 'AC1015': 'AutoCAD 2000', 'AC1018': 'AutoCAD 2004',
        'AC1021': 'AutoCAD 2007', 'AC1024': 'AutoCAD 2010', 'AC1027': 'AutoCAD 2013', 'AC1032': 'AutoCAD 2018+'
    };

    class DxfParser {
        /** Detect DWG binary by magic bytes. Returns version string or null. */
        static detectDwg(buffer) {
            if (!(buffer instanceof ArrayBuffer) || buffer.byteLength < 6) return null;
            const b = new Uint8Array(buffer, 0, 6);
            const sig = String.fromCharCode.apply(null, b);
            if (/^AC\d{4}$/.test(sig) || sig.startsWith('AC1.') || sig.startsWith('AC2.')) return sig;
            return null;
        }
        static dwgVersionName(sig) { return DWG_VERSIONS[sig] || ('DWG ' + sig); }

        /** Decode a DXF ArrayBuffer to text (UTF-8, falling back to Windows-1252). */
        static decodeText(buffer) {
            const bytes = new Uint8Array(buffer);
            const head = String.fromCharCode.apply(null, bytes.subarray(0, Math.min(22, bytes.length)));
            if (head.startsWith('AutoCAD Binary DXF')) throw new Error('Binary DXF is not supported. Please save as ASCII DXF.');
            try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
            catch (e) {
                try { return new TextDecoder('windows-1252').decode(bytes); }
                catch (e2) { return new TextDecoder('utf-8').decode(bytes); }
            }
        }

        parse(data) {
            if (data instanceof ArrayBuffer) {
                const sig = DxfParser.detectDwg(data);
                if (sig) { const err = new Error('DWG_BINARY'); err.dwgVersion = sig; throw err; }
                data = DxfParser.decodeText(data);
            }
            return this.parseDxfString(data);
        }

        // ── Tokenizer ──────────────────────────────────────────────────────
        tokenize(text) {
            const lines = text.split(/\r\n|\r|\n/);
            const codes = [], vals = [];
            const n = lines.length - 1;
            for (let i = 0; i < n; i += 2) {
                const code = parseInt(lines[i], 10);
                if (isNaN(code)) { i--; continue; } // resync on blank/bad lines
                let v = lines[i + 1];
                v = (code === 1 || code === 3 || code === 304) ? v.replace(/\s+$/, '') : v.trim();
                codes.push(code); vals.push(v);
            }
            return { codes, vals };
        }

        parseDxfString(text) {
            const { codes, vals } = this.tokenize(text);
            const drawing = Core.emptyDrawing();
            drawing.styles = {};
            drawing.header.dxfVersion = '';
            this.dwg = drawing;
            let i = 0;
            const N = codes.length;
            while (i < N) {
                if (codes[i] === 0 && vals[i] === 'SECTION' && codes[i + 1] === 2) {
                    const name = vals[i + 1];
                    i += 2;
                    const start = i;
                    while (i < N && !(codes[i] === 0 && vals[i] === 'ENDSEC')) i++;
                    const end = i;
                    if (name === 'HEADER') this.parseHeader(codes, vals, start, end, drawing);
                    else if (name === 'TABLES') this.parseTables(codes, vals, start, end, drawing);
                    else if (name === 'BLOCKS') this.parseBlocks(codes, vals, start, end, drawing);
                    else if (name === 'ENTITIES') drawing.entities = this.parseEntityList(codes, vals, start, end, false);
                    else if (name === 'OBJECTS') this.parseLayouts(codes, vals, start, end);
                    i++;
                } else if (codes[i] === 0 && vals[i] === 'EOF') break;
                else i++;
            }
            this.finalize(drawing);
            return drawing;
        }

        parseHeader(codes, vals, s, e, d) {
            let v = null;
            for (let i = s; i < e; i++) {
                if (codes[i] === 9) { v = vals[i]; continue; }
                const c = codes[i], val = vals[i];
                switch (v) {
                    case '$ACADVER': d.header.dxfVersion = val; break;
                    case '$INSUNITS': d.header.insunits = parseInt(val, 10) || 0; break;
                    case '$LTSCALE': d.header.ltscale = parseFloat(val) || 1; break;
                    case '$PDMODE': d.header.pdmode = parseInt(val, 10) || 0; break;
                    case '$PDSIZE': d.header.pdsize = parseFloat(val) || 0; break;
                    case '$DIMSCALE': d.header.dimscale = parseFloat(val) || 1; break;
                    case '$TEXTSIZE': d.header.textsize = parseFloat(val) || 2.5; break;
                    case '$MEASUREMENT': d.header.measurement = parseInt(val, 10); break;
                    case '$LUNITS': d.header.lunits = parseInt(val, 10); break;
                    case '$LUPREC': d.header.luprec = parseInt(val, 10); break;
                    case '$EXTMIN': if (c === 10) d.header.extMinX = +val; if (c === 20) d.header.extMinY = +val; break;
                    case '$EXTMAX': if (c === 10) d.header.extMaxX = +val; if (c === 20) d.header.extMaxY = +val; break;
                }
            }
        }

        parseTables(codes, vals, s, e, d) {
            let i = s;
            while (i < e) {
                if (codes[i] === 0 && (vals[i] === 'LAYER' || vals[i] === 'LTYPE' || vals[i] === 'STYLE' || vals[i] === 'BLOCK_RECORD' || vals[i] === 'VPORT')) {
                    const kind = vals[i];
                    const g = [];
                    i++;
                    while (i < e && codes[i] !== 0) { g.push([codes[i], vals[i]]); i++; }
                    if (kind === 'LAYER') this.addLayer(g, d);
                    else if (kind === 'LTYPE') this.addLtype(g, d);
                    else if (kind === 'STYLE') this.addStyle(g, d);
                    else if (kind === 'VPORT') this.addVport(g, d);
                    else { let h = null, n = null; for (const [c, v] of g) { if (c === 5) h = v; else if (c === 2) n = v; } if (h && n) (this.blockRecords || (this.blockRecords = {}))[h.toUpperCase()] = n; }
                } else i++;
            }
        }

        addLayer(g, d) {
            let name = null, color = 7, flags = 0, lt = 'CONTINUOUS', tc = null, lw = null, plot = true;
            for (const [c, v] of g) {
                if (c === 2) name = v; else if (c === 62) color = parseInt(v, 10); else if (c === 70) flags = parseInt(v, 10);
                else if (c === 6) lt = v; else if (c === 420) tc = parseInt(v, 10); else if (c === 370) lw = parseInt(v, 10);
                else if (c === 290) plot = v !== '0';
            }
            if (name === null) return;
            d.layers[name] = {
                name, color: tc !== null ? Core.rgbIntToHex(tc) : Core.aciToHex(Math.abs(color) || 7),
                visible: color >= 0, frozen: !!(flags & 1), locked: !!(flags & 4),
                linetype: lt, lineweight: lw !== null && lw >= 0 ? lw / 100 : null, plot
            };
        }

        addLtype(g, d) {
            let name = null, desc = '';
            const pattern = [];
            for (const [c, v] of g) {
                if (c === 2) name = v; else if (c === 3) desc = v; else if (c === 49) pattern.push(parseFloat(v));
            }
            if (name) d.linetypes[name.toUpperCase()] = { name, description: desc, pattern };
        }

        /** Saved view (VPORT *ACTIVE, plan view): the drawing opens where it was saved. */
        addVport(g, d) {
            const Nm = DxfParser.num, V = DxfParser.val;
            if (String(V(g, 2, '')).toUpperCase() !== '*ACTIVE') return;
            if (Math.abs(Nm(g, 16, 0)) > 1e-6 || Math.abs(Nm(g, 26, 0)) > 1e-6) return; // 3D view direction
            const h = Nm(g, 40, 0); if (!(h > 0)) return;
            const a = (Nm(g, 11, 1) - Nm(g, 10, 0)) * (Nm(g, 21, 1) - Nm(g, 20, 0));
            if (d.header.view && d.header.view._a >= a) return;
            d.header.view = { cx: Nm(g, 12, 0) + Nm(g, 17, 0), cy: Nm(g, 22, 0) + Nm(g, 27, 0), h, aspect: Nm(g, 41, 0), _a: a };
        }

        addStyle(g, d) {
            let name = null, font = '', bigFont = '', width = 1, height = 0;
            for (const [c, v] of g) {
                if (c === 2) name = v; else if (c === 3) font = v; else if (c === 4) bigFont = v; else if (c === 41) width = parseFloat(v) || 1; else if (c === 40) height = parseFloat(v) || 0;
            }
            if (name) d.styles[name.toUpperCase()] = { name, font, bigFont, width, height };
        }

        parseBlocks(codes, vals, s, e, d) {
            let i = s;
            while (i < e) {
                if (codes[i] === 0 && vals[i] === 'BLOCK') {
                    i++;
                    let name = '', bx = 0, by = 0, flags = 0, layer = '0';
                    while (i < e && codes[i] !== 0) {
                        const c = codes[i], v = vals[i];
                        if (c === 1 && v) this._xrefPath = v;
                        if (c === 2) name = v; else if (c === 10) bx = +v; else if (c === 20) by = +v; else if (c === 70) flags = parseInt(v, 10);
                        else if (c === 8) layer = v;
                        i++;
                    }
                    const start = i;
                    while (i < e && !(codes[i] === 0 && vals[i] === 'ENDBLK')) i++;
                    const ents = this.parseEntityList(codes, vals, start, i, true);
                    if (name) { d.blocks[name] = { name, baseX: bx, baseY: by, flags, layer, entities: ents }; if (flags & 4) { d.blocks[name].xref = true; d.blocks[name].xrefPath = this._xrefPath || name; } }
                    this._xrefPath = null;
                    // skip ENDBLK record
                    i++;
                    while (i < e && codes[i] !== 0) i++;
                } else i++;
            }
        }

        // ── Entities ───────────────────────────────────────────────────────
        parseEntityList(codes, vals, s, e, inBlock) {
            const out = [];
            let i = s;
            while (i < e) {
                if (codes[i] !== 0) { i++; continue; }
                const type = vals[i];
                const g = [];
                i++;
                while (i < e && codes[i] !== 0) { g.push([codes[i], vals[i]]); i++; }

                if (type === 'POLYLINE') {
                    const verts = [];
                    while (i < e && codes[i] === 0 && vals[i] === 'VERTEX') {
                        const vg = []; i++;
                        while (i < e && codes[i] !== 0) { vg.push([codes[i], vals[i]]); i++; }
                        verts.push(vg);
                    }
                    if (i < e && codes[i] === 0 && vals[i] === 'SEQEND') { i++; while (i < e && codes[i] !== 0) i++; }
                    this.pushAll(out, this.convertPolyline(g, verts), inBlock);
                    continue;
                }
                if (type === 'INSERT') {
                    const attribs = [];
                    const has66 = g.some(([c, v]) => c === 66 && v.trim() === '1');
                    if (has66 || (i < e && codes[i] === 0 && vals[i] === 'ATTRIB')) {
                        while (i < e && codes[i] === 0 && vals[i] === 'ATTRIB') {
                            const ag = []; i++;
                            while (i < e && codes[i] !== 0) { ag.push([codes[i], vals[i]]); i++; }
                            const a = this.convertText(ag, 'ATTRIB');
                            if (a) attribs.push(a);
                        }
                        if (i < e && codes[i] === 0 && vals[i] === 'SEQEND') { i++; while (i < e && codes[i] !== 0) i++; }
                    }
                    const ins = this.convertEntity(type, g);
                    if (ins) { ins.attribs = attribs; this.pushAll(out, ins, inBlock); }
                    continue;
                }
                const ent = this.convertEntity(type, g);
                if (ent) this.pushAll(out, ent, inBlock);
            }
            return out;
        }

        pushAll(out, ent, inBlock) {
            if (!ent) return;
            if (Array.isArray(ent)) { ent.forEach(x => this.pushAll(out, x, inBlock)); return; }
            if (ent._invisible) return;
            out.push(ent);
        }

        common(type, g) {
            const ent = { id: Core.newId(type), type, layer: '0', color: null, linetype: null };
            let tc = null, aci = null, extZ = 1, z30 = 0, z31 = 0, z38 = 0;
            for (const [c, v] of g) {
                switch (c) {
                    case 5: ent.handle = v; break;
                    case 8: ent.layer = v; break;
                    case 6: { const u = v.toUpperCase(); ent.linetype = u === 'BYLAYER' ? null : u; break; }
                    case 62: aci = parseInt(v, 10); break;
                    case 420: tc = parseInt(v, 10); break;
                    case 48: ent.ltscale = parseFloat(v); break;
                    case 370: { const lw = parseInt(v, 10); if (lw >= 0) ent.lineweight = lw / 100; break; }
                    case 60: if (v.trim() === '1') ent._invisible = true; break;
                    case 67: if (v.trim() === '1') ent.space = 'paper'; break;
                    case 230: extZ = parseFloat(v); break;
                    case 30: z30 = parseFloat(v) || 0; break;
                    case 31: z31 = parseFloat(v) || 0; break;
                    case 38: z38 = parseFloat(v) || 0; break;
                    case 39: { const t = parseFloat(v); if (t) ent.thick = t; break; }
                }
            }
            // 3D data (ignored by the 2D views, used by the 3D viewer)
            if (type === 'LINE') { if (z30 || z31) { ent.z1 = z30; ent.z2 = z31; } }
            else if (type === 'LWPOLYLINE') { if (z38) ent.elev = z38; }
            else if (z30 && type !== 'HATCH' && type !== 'DIMENSION' && type !== 'SOLID') ent.z = z30;
            if (tc !== null) ent.color = Core.rgbIntToHex(tc);
            else if (aci !== null) {
                if (aci === 0) ent.color = 'BYBLOCK';
                else if (aci === 256 || aci < 0) ent.color = null;
                else ent.color = Core.aciToHex(aci);
            }
            ent._extNeg = extZ < 0;
            return ent;
        }

        static val(g, code, def) { for (const [c, v] of g) if (c === code) return v; return def; }
        static num(g, code, def) { for (const [c, v] of g) if (c === code) { const n = parseFloat(v); return isNaN(n) ? def : n; } return def; }

        convertEntity(type, g) {
            const V = DxfParser.val, Nm = DxfParser.num;
            let ent;
            switch (type) {
                case 'LINE':
                    ent = this.common('LINE', g);
                    Object.assign(ent, { x1: Nm(g, 10, 0), y1: Nm(g, 20, 0), x2: Nm(g, 11, 0), y2: Nm(g, 21, 0) });
                    break;
                case 'POINT':
                    ent = this.common('POINT', g);
                    Object.assign(ent, { x: Nm(g, 10, 0), y: Nm(g, 20, 0) });
                    if (ent._extNeg) ent.x = -ent.x;
                    break;
                case 'CIRCLE':
                    ent = this.common('CIRCLE', g);
                    Object.assign(ent, { cx: Nm(g, 10, 0), cy: Nm(g, 20, 0), r: Nm(g, 40, 1) });
                    if (ent._extNeg) ent.cx = -ent.cx;
                    break;
                case 'ARC':
                    ent = this.common('ARC', g);
                    Object.assign(ent, { cx: Nm(g, 10, 0), cy: Nm(g, 20, 0), r: Nm(g, 40, 1), startAngle: Nm(g, 50, 0), endAngle: Nm(g, 51, 360) });
                    if (ent._extNeg) { ent.cx = -ent.cx; const s = 180 - ent.endAngle, e = 180 - ent.startAngle; ent.startAngle = s; ent.endAngle = e; }
                    break;
                case 'ELLIPSE': {
                    ent = this.common('ELLIPSE', g);
                    const mx = Nm(g, 11, 1), my = Nm(g, 21, 0), ratio = Nm(g, 40, 1);
                    const rx = Math.hypot(mx, my);
                    let sp = Nm(g, 41, 0), ep = Nm(g, 42, Math.PI * 2);
                    if (ent._extNeg) { const t = sp; sp = -ep; ep = -t; }
                    Object.assign(ent, { cx: Nm(g, 10, 0), cy: Nm(g, 20, 0), rx, ry: rx * ratio, rotation: Math.atan2(my, mx) * 180 / Math.PI, startParam: sp, endParam: ep });
                    break;
                }
                case 'LWPOLYLINE': {
                    ent = this.common('LWPOLYLINE', g);
                    const pts = [];
                    let flags = 0, cw = 0;
                    for (const [c, v] of g) {
                        if (c === 10) pts.push({ x: parseFloat(v), y: 0 });
                        else if (c === 20 && pts.length) pts[pts.length - 1].y = parseFloat(v);
                        else if (c === 42 && pts.length) { const b = parseFloat(v); if (b) pts[pts.length - 1].b = b; }
                        else if (c === 70) flags = parseInt(v, 10);
                        else if (c === 43) cw = parseFloat(v);
                    }
                    if (ent._extNeg) pts.forEach(p => { p.x = -p.x; if (p.b) p.b = -p.b; });
                    ent.points = pts; ent.isClosed = !!(flags & 1);
                    if (cw) ent.width = cw;
                    if (!pts.length) return null;
                    break;
                }
                case 'SPLINE': {
                    ent = this.common('SPLINE', g);
                    const ctrl = [], fit = [], knots = [], weights = [];
                    for (const [c, v] of g) {
                        if (c === 10) ctrl.push({ x: parseFloat(v), y: 0 });
                        else if (c === 20 && ctrl.length) ctrl[ctrl.length - 1].y = parseFloat(v);
                        else if (c === 11) fit.push({ x: parseFloat(v), y: 0 });
                        else if (c === 21 && fit.length) fit[fit.length - 1].y = parseFloat(v);
                        else if (c === 40) knots.push(parseFloat(v));
                        else if (c === 41) weights.push(parseFloat(v));
                    }
                    Object.assign(ent, { degree: Nm(g, 71, 3), controlPoints: ctrl, fitPoints: fit, knots, weights: weights.length ? weights : undefined, flags: Nm(g, 70, 0) });
                    break;
                }
                case 'TEXT': case 'ATTDEF':
                    return this.convertText(g, type);
                case 'MTEXT': {
                    ent = this.common('MTEXT', g);
                    let txt = '', last = '';
                    for (const [c, v] of g) { if (c === 3) txt += v; else if (c === 1) last = v; }
                    txt += last;
                    let rot = Nm(g, 50, null);
                    const dx = Nm(g, 11, null), dy = Nm(g, 21, null);
                    if (dx !== null && dy !== null && (dx || dy)) rot = Math.atan2(dy, dx) * 180 / Math.PI;
                    const style = this.dwg.styles[(V(g, 7, 'STANDARD') || '').toUpperCase()];
                    Object.assign(ent, {
                        x: Nm(g, 10, 0), y: Nm(g, 20, 0), height: Nm(g, 40, 2.5), width: Nm(g, 41, 0), attach: Nm(g, 71, 1),
                        rotation: rot || 0, text: Core.stripMText(txt), lineSpacing: Nm(g, 44, 1), widthFactor: style ? style.width : 1
                    });
                    if (Core.hasMTextFormat(txt)) ent.rich = txt;
                    if (V(g, 7, '')) ent.style = V(g, 7, '');
                    if (ent._extNeg) ent.x = -ent.x;
                    break;
                }
                case 'SOLID': case 'TRACE': {
                    ent = this.common('SOLID', g);
                    const p = k => ({ x: Nm(g, 10 + k, 0), y: Nm(g, 20 + k, 0) });
                    const p1 = p(0), p2 = p(1), p3 = p(2);
                    const has4 = g.some(([c]) => c === 13);
                    const p4 = has4 ? p(3) : p3;
                    ent.pts = [p1, p2, p4, p3];
                    if (ent._extNeg) ent.pts.forEach(q => { q.x = -q.x; });
                    break;
                }
                case '3DFACE': {
                    ent = this.common('LWPOLYLINE', g);
                    const p = k => { const q = { x: Nm(g, 10 + k, 0), y: Nm(g, 20 + k, 0) }; const z = Nm(g, 30 + k, 0); if (z) q.z = z; return q; };
                    ent.points = [p(0), p(1), p(2), p(3)]; ent.isClosed = true; ent.face3d = true;
                    break;
                }
                case 'INSERT': {
                    ent = this.common('INSERT', g);
                    Object.assign(ent, {
                        name: V(g, 2, ''), x: Nm(g, 10, 0), y: Nm(g, 20, 0), sx: Nm(g, 41, 1), sy: Nm(g, 42, 1), rotation: Nm(g, 50, 0),
                        cols: Nm(g, 70, 1) || 1, rows: Nm(g, 71, 1) || 1, colSpacing: Nm(g, 44, 0), rowSpacing: Nm(g, 45, 0)
                    });
                    if (ent._extNeg) { ent.x = -ent.x; ent.rotation = -ent.rotation; ent.sx = -ent.sx; }
                    break;
                }
                case 'DIMENSION': {
                    ent = this.common('DIMENSION', g);
                    const dt = Nm(g, 70, 0) & 7;
                    let txt = V(g, 1, '');
                    Object.assign(ent, {
                        block: V(g, 2, null), dimType: dt, measurement: Nm(g, 42, null),
                        defX: Nm(g, 10, 0), defY: Nm(g, 20, 0), tx: Nm(g, 11, 0), ty: Nm(g, 21, 0),
                        x1: Nm(g, 13, Nm(g, 15, 0)), y1: Nm(g, 23, Nm(g, 25, 0)), x2: Nm(g, 14, Nm(g, 10, 0)), y2: Nm(g, 24, Nm(g, 20, 0)),
                        rotation: Nm(g, 50, 0)
                    });
                    if (!ent.block && !g.some(([c]) => c === 13)) { // legacy files written by older versions of this app
                        Object.assign(ent, { x1: Nm(g, 10, 0), y1: Nm(g, 20, 0), x2: Nm(g, 11, 0), y2: Nm(g, 21, 0) });
                        delete ent.tx; delete ent.ty;
                    }
                    if (txt === '<>') txt = '';
                    ent.text = Core.stripMText(txt);
                    break;
                }
                case 'LEADER': {
                    ent = this.common('LEADER', g);
                    const pts = [];
                    for (const [c, v] of g) {
                        if (c === 10) pts.push({ x: parseFloat(v), y: 0 });
                        else if (c === 20 && pts.length) pts[pts.length - 1].y = parseFloat(v);
                    }
                    ent.points = pts; ent.arrow = Nm(g, 71, 1) !== 0; ent.text = '';
                    if (pts.length < 2) return null;
                    break;
                }
                case 'ACAD_TABLE': {
                    ent = this.common('INSERT', g);
                    const dx = Nm(g, 11, 1), dy = Nm(g, 21, 0);
                    Object.assign(ent, { name: V(g, 2, ''), x: Nm(g, 10, 0), y: Nm(g, 20, 0), sx: 1, sy: 1, rotation: Math.atan2(dy, dx) * 180 / Math.PI, attribs: [], isTable: true });
                    if (!ent.name) return null;
                    break;
                }
                case 'MULTILEADER': case 'MLEADER':
                    return this.convertMLeader(g);
                case 'XLINE': case 'RAY': {
                    ent = this.common(type, g);
                    const x = Nm(g, 10, 0), y = Nm(g, 20, 0);
                    Object.assign(ent, { x1: x, y1: y, x2: x + Nm(g, 11, 1), y2: y + Nm(g, 21, 0) });
                    break;
                }
                case 'HATCH':
                    return this.convertHatch(g);
                case 'WIPEOUT': case 'IMAGE': {
                    ent = this.common(type, g);
                    const ix = Nm(g, 10, 0), iy = Nm(g, 20, 0), ux = Nm(g, 11, 1), uy = Nm(g, 21, 0), vx = Nm(g, 12, 0), vy = Nm(g, 22, 1);
                    const w = type === 'IMAGE' ? Nm(g, 13, 1) : 1, h = type === 'IMAGE' ? Nm(g, 23, 1) : 1;
                    const clip = [];
                    for (const [c, v] of g) {
                        if (c === 14) clip.push({ x: parseFloat(v), y: 0 });
                        else if (c === 24 && clip.length) clip[clip.length - 1].y = parseFloat(v);
                    }
                    const map = (px, py) => ({ x: ix + ux * (px + 0.5) + vx * (h - 0.5 - py), y: iy + uy * (px + 0.5) + vy * (h - 0.5 - py) });
                    let poly;
                    if (type === 'WIPEOUT' && clip.length > 2) poly = clip.map(p => map(p.x, p.y));
                    else if (type === 'WIPEOUT' && clip.length === 2) poly = [map(clip[0].x, clip[0].y), map(clip[1].x, clip[0].y), map(clip[1].x, clip[1].y), map(clip[0].x, clip[1].y)];
                    else poly = [{ x: ix, y: iy }, { x: ix + ux * w, y: iy + uy * w }, { x: ix + ux * w + vx * h, y: iy + uy * w + vy * h }, { x: ix + vx * h, y: iy + vy * h }];
                    if (type === 'WIPEOUT') { ent.type = 'WIPEOUT'; ent.pts = poly; }
                    else { ent.type = 'IMAGE'; ent.pts = poly; ent.pxW = w; ent.pxH = h; ent._defH = (V(g, 340, '') || '').toUpperCase(); }
                    break;
                }
                case 'OLE2FRAME': {
                    ent = this.common('IMAGE', g);
                    const x1 = Nm(g, 10, 0), y1 = Nm(g, 20, 0), x2 = Nm(g, 11, 0), y2 = Nm(g, 21, 0);
                    ent.pts = [{ x: x1, y: y2 }, { x: x2, y: y2 }, { x: x2, y: y1 }, { x: x1, y: y1 }];
                    ent.file = ''; ent.ole = true;
                    break;
                }
                case 'VIEWPORT': {
                    ent = this.common('VIEWPORT', g);
                    Object.assign(ent, {
                        cx: Nm(g, 10, 0), cy: Nm(g, 20, 0), w: Nm(g, 40, 0), h: Nm(g, 41, 0),
                        viewX: Nm(g, 12, 0), viewY: Nm(g, 22, 0), viewHeight: Nm(g, 45, 1), twist: Nm(g, 51, 0), vpId: Nm(g, 69, 0)
                    });
                    // View centre (12/22) is in display coordinates relative to the view target (17/27)
                    ent.viewX += Nm(g, 17, 0); ent.viewY += Nm(g, 27, 0);
                    if (!(Math.abs(ent.twist) <= 360)) ent.twist = 0;
                    if (g.some(([c, v]) => c === 68 && +v === 0)) ent.off = true;
                    if (ent.vpId === 1) return null;
                    // the layout's overall paper viewport (shows the sheet itself at 1:1) is not drawn by AutoCAD
                    const tol = Math.max(1e-6, ent.h * 1e-6);
                    if (Math.abs(ent.viewX - ent.cx) < tol && Math.abs(ent.viewY - ent.cy) < tol && Math.abs(ent.viewHeight - ent.h) < tol) return null;
                    break;
                }
                case 'MLINE': {
                    ent = this.common('LWPOLYLINE', g);
                    const pts = [];
                    for (const [c, v] of g) {
                        if (c === 11) pts.push({ x: parseFloat(v), y: 0 });
                        else if (c === 21 && pts.length) pts[pts.length - 1].y = parseFloat(v);
                    }
                    ent.points = pts; ent.isClosed = !!(Nm(g, 71, 0) & 2);
                    if (pts.length < 2) return null;
                    break;
                }
                default:
                    return null;
            }
            if (ent) delete ent._extNeg;
            return ent;
        }

        convertText(g, type) {
            const V = DxfParser.val, Nm = DxfParser.num;
            const ent = this.common(type === 'TEXT' ? 'TEXT' : type, g);
            const h = Nm(g, 72, 0), vcode = (type === 'TEXT') ? 73 : 74;
            const va = Nm(g, vcode, 0);
            const flags = Nm(g, 70, 0);
            const useSecond = (h !== 0 || va !== 0) && h !== 3 && h !== 5 && g.some(([c]) => c === 11);
            const style = this.dwg.styles[(V(g, 7, 'STANDARD') || '').toUpperCase()];
            Object.assign(ent, {
                x: useSecond ? Nm(g, 11, 0) : Nm(g, 10, 0), y: useSecond ? Nm(g, 21, 0) : Nm(g, 20, 0),
                height: Nm(g, 40, 2.5), rotation: Nm(g, 50, 0), widthFactor: Nm(g, 41, style ? style.width : 1),
                halign: (h === 3 || h === 5) ? 0 : h, valign: va, text: Core.decodeSpecial(V(g, 1, '')), style: V(g, 7, '') || undefined
            });
            if (h === 3 || h === 5) {
                const x2 = Nm(g, 11, ent.x), y2 = Nm(g, 21, ent.y);
                ent.fitWidth = Math.hypot(x2 - ent.x, y2 - ent.y);
                if (ent.fitWidth) ent.rotation = Math.atan2(y2 - ent.y, x2 - ent.x) * 180 / Math.PI;
            }
            if (ent._extNeg) { ent.x = -ent.x; ent.rotation = 180 - ent.rotation; }
            delete ent._extNeg;
            if (type === 'ATTRIB' || type === 'ATTDEF') {
                ent.tag = V(g, 2, '');
                if (flags & 1) ent._invisible = true;
                if (type === 'ATTRIB') ent.type = 'TEXT';
                else { ent.type = 'TEXT'; ent.isAttdef = true; ent.defaultText = ent.text; ent.text = ent.tag; }
            }
            return ent;
        }

        convertPolyline(g, verts) {
            const Nm = DxfParser.num;
            const flags = Nm(g, 70, 0);
            const base = this.common('LWPOLYLINE', g);
            const extNeg = base._extNeg; delete base._extNeg;
            const vx = vg => ({ x: Nm(vg, 10, 0), y: Nm(vg, 20, 0), z: Nm(vg, 30, 0), b: Nm(vg, 42, 0), f: Nm(vg, 70, 0), i: [Nm(vg, 71, 0), Nm(vg, 72, 0), Nm(vg, 73, 0), Nm(vg, 74, 0)] });
            const P3 = p => (p.z ? { x: p.x, y: p.y, z: p.z } : { x: p.x, y: p.y });
            const vs = verts.map(vx);
            if (flags & 64) { // polyface mesh
                const positions = vs.filter(v => (v.f & 64) && (v.f & 128));
                const faces = vs.filter(v => !(v.f & 64) && (v.f & 128));
                return faces.map(f => {
                    const pts = f.i.filter(k => k !== 0).map(k => positions[Math.abs(k) - 1]).filter(Boolean).map(P3);
                    if (pts.length < 2) return null;
                    return Object.assign({}, base, { id: Core.newId('face'), points: pts, isClosed: true, face3d: pts.length >= 3 });
                }).filter(Boolean);
            }
            if (flags & 16) { // 3D polygon mesh → rows of polylines
                const m = Nm(g, 71, 0), n = Nm(g, 72, 0);
                const out = [];
                for (let r = 0; r < m; r++) {
                    const row = vs.slice(r * n, r * n + n).map(P3);
                    if (row.length > 1) out.push(Object.assign({}, base, { id: Core.newId('mesh'), points: row, isClosed: !!(flags & 32) }));
                }
                return out;
            }
            const pts = vs.filter(v => !(v.f & 16)).map(v => { const p = { x: v.x, y: v.y }; if (v.b) p.b = v.b; if ((flags & 8) && v.z) p.z = v.z; return p; });
            if (!(flags & 8) && Nm(g, 30, 0)) base.elev = Nm(g, 30, 0);
            if (extNeg && !(flags & 8)) pts.forEach(p => { p.x = -p.x; if (p.b) p.b = -p.b; });
            if (!pts.length) return null;
            base.points = pts; base.isClosed = !!(flags & 1);
            const w = Nm(g, 40, 0); if (w && w === Nm(g, 41, 0)) base.width = w;
            return base;
        }

        convertMLeader(g) {
            const ent = this.common('LEADER', g);
            delete ent._extNeg;
            let text = '', tx = null, ty = null, th = 0;
            const lines = [];
            let cur = null, inLine = false;
            for (let k = 0; k < g.length; k++) {
                const [c, v] = g[k];
                if (c === 304 && !text) text = v;
                else if (c === 12 && tx === null) { tx = parseFloat(v); }
                else if (c === 22 && ty === null) { ty = parseFloat(v); }
                else if (c === 41 && !th) th = parseFloat(v);
                else if (c === 304 && v === 'LEADER_LINE{') { inLine = true; cur = []; }
                else if (c === 305 || (c === 303 && v === '}')) { if (cur && cur.length) lines.push(cur); cur = null; inLine = false; }
                else if (inLine && c === 10) cur.push({ x: parseFloat(v), y: 0 });
                else if (inLine && c === 20 && cur.length) cur[cur.length - 1].y = parseFloat(v);
            }
            if (cur && cur.length) lines.push(cur);
            // Use the leader line + landing point (code 110/120 not always present) – simple approximation
            const pts = lines.length ? lines[0] : [];
            if (tx !== null && pts.length) pts.push({ x: tx, y: ty });
            const out = [];
            if (pts.length >= 2) { ent.points = pts; ent.arrow = true; out.push(ent); }
            if (text && tx !== null) {
                out.push({
                    id: Core.newId('mtext'), type: 'MTEXT', layer: ent.layer, color: ent.color, linetype: null,
                    x: tx, y: ty, height: th || (this.dwg.header.textsize || 2.5), width: 0, attach: 1, rotation: 0, text: Core.stripMText(text)
                });
            }
            return out;
        }

        convertHatch(g) {
            const ent = this.common('HATCH', g);
            const extNeg = ent._extNeg; delete ent._extNeg;
            let k = 0;
            const n = g.length;
            const next = () => g[k++];
            const peek = () => g[k];
            const loops = [];
            ent.pattern = DxfParser.val(g, 2, 'SOLID');
            ent.solid = DxfParser.num(g, 70, 0) === 1;
            // seek to 91
            while (k < n && peek()[0] !== 91) k++;
            if (k >= n) return null;
            const nLoops = parseInt(next()[1], 10);
            for (let L = 0; L < nLoops && k < n; L++) {
                while (k < n && peek()[0] !== 92) k++;
                if (k >= n) break;
                const flag = parseInt(next()[1], 10);
                const loop = [];
                if (flag & 2) {
                    let hasBulge = false, closed = true, nv = 0;
                    while (k < n && [72, 73, 93].includes(peek()[0])) {
                        const [c, v] = next();
                        if (c === 72) hasBulge = v.trim() !== '0'; else if (c === 73) closed = v.trim() !== '0'; else nv = parseInt(v, 10);
                    }
                    for (let j = 0; j < nv && k < n; j++) {
                        while (k < n && peek()[0] !== 10) k++;
                        const x = parseFloat(next()[1]);
                        const y = (k < n && peek()[0] === 20) ? parseFloat(next()[1]) : 0;
                        const p = { x, y };
                        if (hasBulge && k < n && peek()[0] === 42) { const b = parseFloat(next()[1]); if (b) p.b = b; }
                        loop.push(p);
                    }
                } else {
                    while (k < n && peek()[0] !== 93) k++;
                    const ne = parseInt(next()[1], 10);
                    for (let j = 0; j < ne && k < n; j++) {
                        while (k < n && peek()[0] !== 72) k++;
                        const et = parseInt(next()[1], 10);
                        const rd = (code) => { while (k < n && peek()[0] !== code) k++; return k < n ? parseFloat(next()[1]) : 0; };
                        if (et === 1) {
                            const x1 = rd(10), y1 = rd(20), x2 = rd(11), y2 = rd(21);
                            if (!loop.length || Math.hypot(loop[loop.length - 1].x - x1, loop[loop.length - 1].y - y1) > 1e-9) loop.push({ x: x1, y: y1 });
                            loop.push({ x: x2, y: y2 });
                        } else if (et === 2) {
                            const cx = rd(10), cy = rd(20), r = rd(40);
                            let sa = rd(50), ea = rd(51);
                            const ccw = (k < n && peek()[0] === 73) ? next()[1].trim() !== '0' : true;
                            let pts = Core.arcPoints(cx, cy, r, sa, ea, 72);
                            // clockwise edges store angles in a mirrored system: actual angle = -angle
                            if (!ccw) pts = pts.map(p => ({ x: p.x, y: 2 * cy - p.y }));
                            pts.forEach(p => loop.push(p));
                        } else if (et === 3) {
                            const cx = rd(10), cy = rd(20), mx = rd(11), my = rd(21), ratio = rd(40);
                            const sa = rd(50) * Math.PI / 180, ea = rd(51) * Math.PI / 180;
                            const ccw = (k < n && peek()[0] === 73) ? next()[1].trim() !== '0' : true;
                            const rx = Math.hypot(mx, my);
                            let pts = Core.ellipsePoints({ cx, cy, rx, ry: rx * ratio, rotation: Math.atan2(my, mx) * 180 / Math.PI, startParam: ccw ? sa : -ea, endParam: ccw ? ea : -sa }, 72);
                            if (!ccw) pts = pts.reverse();
                            pts.forEach(p => loop.push(p));
                        } else if (et === 4) {
                            const deg = rd(94);
                            while (k < n && peek()[0] !== 95) k++;
                            const nk = parseInt(next()[1], 10);
                            const nc = (k < n && peek()[0] === 96) ? parseInt(next()[1], 10) : 0;
                            const knots = [], ctrl = [], w = [];
                            for (let q = 0; q < nk; q++) knots.push(rd(40));
                            for (let q = 0; q < nc; q++) { const x = rd(10), y = rd(20); ctrl.push({ x, y }); if (k < n && peek()[0] === 42) w.push(parseFloat(next()[1])); }
                            Core.nurbsPoints(ctrl, deg, knots, w.length === nc ? w : null, Math.max(16, nc * 6)).forEach(p => loop.push(p));
                            // skip fit data
                            if (k < n && peek()[0] === 97) { const nf = parseInt(next()[1], 10); for (let q = 0; q < nf; q++) { rd(11); rd(21); } }
                        }
                    }
                }
                // skip source boundary objects
                if (k < n && peek()[0] === 97) { const ns = parseInt(next()[1], 10); for (let q = 0; q < ns && k < n; q++) if (peek()[0] === 330) next(); }
                if (loop.length >= 2) loops.push(loop);
            }
            // Pattern definition
            const patLines = [];
            while (k < n) {
                const [c, v] = next();
                if (c === 52) ent.patternAngle = parseFloat(v);
                else if (c === 41) ent.patternScale = parseFloat(v);
                else if (c === 53) patLines.push({ angle: parseFloat(v), bx: 0, by: 0, ox: 0, oy: 0, dashes: [] });
                else if (patLines.length) {
                    const pl = patLines[patLines.length - 1];
                    if (c === 43) pl.bx = parseFloat(v); else if (c === 44) pl.by = parseFloat(v);
                    else if (c === 45) pl.ox = parseFloat(v); else if (c === 46) pl.oy = parseFloat(v);
                    else if (c === 49) pl.dashes.push(parseFloat(v));
                }
            }
            if (extNeg) loops.forEach(l => l.forEach(p => { p.x = -p.x; if (p.b) p.b = -p.b; }));
            if (!loops.length) return null;
            ent.loops = loops;
            if (patLines.length) ent.patternLines = patLines;
            return ent;
        }

        parseLayouts(codes, vals, s, e) {
            this.layoutObjs = [];
            for (let i = s; i < e; i++) {
                if (codes[i] === 0 && vals[i] === 'IMAGEDEF') {
                    let h = null, file = null;
                    for (i++; i < e && codes[i] !== 0; i++) { if (codes[i] === 5) h = vals[i].toUpperCase(); else if (codes[i] === 1) file = vals[i]; }
                    i--;
                    if (h && file) (this.imageDefs || (this.imageDefs = {}))[h] = file;
                    continue;
                }
                if (codes[i] !== 0 || vals[i] !== 'LAYOUT') continue;
                let name = null, tab = 0, br = null, inLayout = false;
                for (i++; i < e && codes[i] !== 0; i++) {
                    const c = codes[i], v = vals[i];
                    if (c === 100 && v === 'AcDbLayout') inLayout = true;
                    else if (inLayout && c === 1) name = v;
                    else if (inLayout && c === 71) tab = parseInt(v, 10);
                    else if (inLayout && c === 330) br = v.toUpperCase();
                }
                i--;
                if (name) this.layoutObjs.push({ name, tab, br });
            }
        }

        finalize(d) {
            const defs = this.imageDefs || {};
            const fixImg = list => list.forEach(en => { if (en.type === 'IMAGE') { en.file = defs[en._defH] || ''; delete en._defH; } });
            fixImg(d.entities); for (const k in d.blocks) fixImg(d.blocks[k].entities);
            // Layout tabs: active layout = entities with 67=1, others live in *Paper_SpaceN blocks
            d.layouts = [];
            const recs = this.blockRecords || {};
            for (const L of this.layoutObjs || []) {
                const bname = recs[L.br];
                if (!bname || /^\*model_space$/i.test(bname)) continue;
                if (/^\*paper_space$/i.test(bname)) d.layouts.push({ name: L.name, space: 'paper', tab: L.tab });
                else if (/^\*paper_space/i.test(bname) && d.blocks[bname]) {
                    const sp = 'paper:' + bname;
                    d.blocks[bname].entities.forEach(en => { en.space = sp; d.entities.push(en); });
                    d.blocks[bname].entities = [];
                    d.layouts.push({ name: L.name, space: sp, tab: L.tab });
                }
            }
            d.layouts.sort((a, b) => a.tab - b.tab);
            const fix = list => {
                for (const e of list) {
                    if (e.layer && !d.layers[e.layer]) d.layers[e.layer] = { name: e.layer, color: '#FFFFFF', visible: true, frozen: false, locked: false, linetype: 'CONTINUOUS' };
                }
            };
            fix(d.entities);
            for (const name in d.blocks) fix(d.blocks[name].entities);
            // INSERTs that reference missing blocks are dropped silently by the renderer.
        }
    }

    DxfParser.DWG_VERSIONS = DWG_VERSIONS;
    global.DxfParser = DxfParser;
    if (typeof module !== 'undefined' && module.exports) module.exports = DxfParser;
})(typeof window !== 'undefined' ? window : globalThis);
