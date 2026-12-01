/**
 * DXF 2000 (AC1015) writer – full-fidelity export: handles and owners, all layouts,
 * hatch patterns, true colours, lineweights, splines, multiline text, attributes and
 * associative-style dimensions (with their graphics blocks).
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);
    const R12 = global.DxfWriter || (typeof require !== 'undefined' ? require('./dxf-writer.js') : null);

    const LT_DEFAULTS = {
        DASHED: [12.7, -6.35], HIDDEN: [6.35, -3.175], CENTER: [31.75, -6.35, 6.35, -6.35], PHANTOM: [31.75, -6.35, 6.35, -6.35, 6.35, -6.35],
        DOT: [0, -6.35], DOTTED: [0, -6.35], DASHDOT: [12.7, -6.35, 0, -6.35], BORDER: [12.7, -6.35, 12.7, -6.35, 0, -6.35], DIVIDE: [12.7, -6.35, 0, -6.35, 0, -6.35]
    };
    const KNOWN_PATTERNS = new Set(['ANSI31', 'ANSI32', 'ANSI33', 'ANSI34', 'ANSI35', 'ANSI36', 'ANSI37', 'ANSI38', 'LINE', 'NET', 'DOTS', 'BRICK', 'CROSS', 'AR-CONC', 'AR-SAND', 'HONEY', 'EARTH', 'GRAVEL', 'SQUARE', 'ZIGZAG']);

    const num = v => { if (!isFinite(v)) return '0'; const s = (+(+v).toFixed(10)).toString(); return s.includes('e') ? (+v).toFixed(12) : s; };

    class Dxf2000Writer {
        g(c, v) { this.o.push(String(c), typeof v === 'number' ? num(v) : String(v === undefined || v === null ? '' : v)); }
        H() { return (this.seed++).toString(16).toUpperCase(); }

        static textEnc(s) {
            return String(s || '').replace(/⌀/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p')
                .replace(/[\u0000-\u001F]/g, ' ')
                .replace(/[^\x20-\x7E]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
        }
        static mtextEnc(s) {
            return String(s || '').replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\r?\n/g, '\\P')
                .replace(/⌀/g, '%%c').replace(/°/g, '%%d').replace(/±/g, '%%p')
                .replace(/[^\x20-\x7E]/g, ch => '\\U+' + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, '0'));
        }

        generateDxf(d) {
            this.d = d; this.seed = 0x20; this.o = [];
            const hdr = d.header || {};
            // ── Handles for fixed objects ──
            const T = {}; ['VPORT', 'LTYPE', 'LAYER', 'STYLE', 'VIEW', 'UCS', 'APPID', 'DIMSTYLE', 'BLOCK_RECORD'].forEach(n => { T[n] = this.H(); });
            const root = this.H(), groupDict = this.H(), layoutDict = this.H(), psDict = this.H(), placeholder = this.H();
            this.styleH = this.H(); this.dimstyleH = this.H(); const appH = this.H(), vportH = this.H();
            // Linetypes
            this.ltypes = this.collectLinetypes(d);
            const ltH = {}; ['BYBLOCK', 'BYLAYER', 'CONTINUOUS'].concat(this.ltypes.map(l => l.key)).forEach(k => { ltH[k] = this.H(); });
            // Layers
            const layers = Object.assign({}, d.layers);
            // text styles (fonts) – kept so SHX / TTF fonts survive a save
            this.styleNames = new Map();
            this.extraStyles = [];
            for (const st of Object.values(d.styles || {})) {
                const nm = String(st.name || '').trim();
                if (!nm || /^standard$/i.test(nm) || /[<>\/":;?*|=']/.test(nm)) continue;
                this.styleNames.set(nm.toUpperCase(), nm); this.extraStyles.push(st);
            }
            this.stdStyle = (d.styles && d.styles.STANDARD) || null;
            const ensure = list => list.forEach(e => { if (e.layer && !layers[e.layer]) layers[e.layer] = { name: e.layer, color: '#FFFFFF', visible: true }; (e.attribs || []).forEach(a => { if (a.layer && !layers[a.layer]) layers[a.layer] = { name: a.layer, color: '#FFFFFF', visible: true }; }); });
            ensure(d.entities); for (const k in d.blocks || {}) ensure(d.blocks[k].entities);
            delete layers.__grip_hidden__;
            if (!layers['0']) layers['0'] = { name: '0', color: '#FFFFFF', visible: true };
            const layerH = {}; Object.keys(layers).forEach(k => { layerH[k] = this.H(); });

            // Spaces / layouts
            const spaces = [{ key: 'model', block: '*Model_Space', layoutName: 'Model', tab: 0 }];
            const lays = (d.layouts || []).slice();
            if (!lays.some(l => l.space === 'paper')) lays.unshift({ name: 'Layout1', space: 'paper', tab: 1 });
            const used = new Set(d.entities.map(e => e.space || 'model'));
            let pn = 0;
            lays.forEach((l, i) => {
                if (l.space !== 'paper' && !used.has(l.space)) return;
                spaces.push({ key: l.space, block: l.space === 'paper' ? '*Paper_Space' : '*Paper_Space' + (pn++), layoutName: l.name || ('Layout' + (i + 1)), tab: i + 1 });
            });
            spaces.forEach(s => { s.br = this.H(); s.layout = this.H(); s.blockH = this.H(); s.endH = this.H(); });
            const spaceBy = {}; spaces.forEach(s => { spaceBy[s.key] = s; });

            // Blocks
            this.blockNames = Object.keys(d.blocks || {}).filter(n => !/^\*(model|paper)_space/i.test(n));
            this.extraBlocks = []; this.anon = 0;
            const allNames = new Set(this.blockNames);
            this.newAnon = prefix => { let n; do { n = prefix + (++this.anon); } while (allNames.has(n)); allNames.add(n); return n; };
            this.brH = {}; this.blockNames.forEach(n => { this.brH[n] = { br: this.H(), b: this.H(), e: this.H() }; });

            // ── Entity output (collect first: it may create anonymous dimension blocks) ──
            const out = this.o;
            const entOut = [];
            this.o = entOut;
            for (const e of d.entities) {
                const sp = spaceBy[e.space || 'model'];
                if (!sp || (sp.key !== 'model' && sp.key !== 'paper')) continue;
                this.entity(e, sp.br, sp.key === 'paper');
            }
            const blkOut = [];
            this.o = blkOut;
            for (const sp of spaces) {
                this.blockBegin(sp.blockH, sp.br, sp.block, 0, 0, 0, sp.key !== 'model');
                if (sp.key !== 'model' && sp.key !== 'paper') for (const e of d.entities) if (e.space === sp.key) this.entity(e, sp.br, true);
                this.blockEnd(sp.endH, sp.br, sp.key !== 'model');
            }
            for (const n of this.blockNames) {
                const b = d.blocks[n], h = this.brH[n];
                // Unresolved xrefs stay xrefs (flag 4 + path); xrefs attached in the app are written bound (as normal blocks)
                const isXref = b.xref && !b.entities.length;
                this.blockBegin(h.b, h.br, n, ((b.flags || 0) & 3) | (isXref ? 4 : 0), b.baseX || 0, b.baseY || 0, false, isXref ? (b.xrefPath || n) : '');
                for (const e of b.entities) this.entity(e, h.br, false);
                this.blockEnd(h.e, h.br, false);
            }
            for (let i = 0; i < this.extraBlocks.length; i++) {
                const xb = this.extraBlocks[i];
                this.blockBegin(xb.b, xb.br, xb.name, 1, 0, 0, false);
                for (const e of xb.entities) this.entity(e, xb.br, false);
                this.blockEnd(xb.e, xb.br, false);
            }
            this.o = out;

            // ── HEADER ──
            const ext = R12.prototype.extents.call({ }, d);
            const metric = ![1, 2].includes(hdr.insunits);
            this.g(0, 'SECTION'); this.g(2, 'HEADER');
            this.g(9, '$ACADVER'); this.g(1, 'AC1015');
            this.g(9, '$ACADMAINTVER'); this.g(70, 6);
            this.g(9, '$DWGCODEPAGE'); this.g(3, 'ANSI_1252');
            this.g(9, '$INSBASE'); this.g(10, 0); this.g(20, 0); this.g(30, 0);
            this.g(9, '$EXTMIN'); this.g(10, ext.minX); this.g(20, ext.minY); this.g(30, 0);
            this.g(9, '$EXTMAX'); this.g(10, ext.maxX); this.g(20, ext.maxY); this.g(30, 0);
            this.g(9, '$LTSCALE'); this.g(40, hdr.ltscale || 1);
            this.g(9, '$TEXTSTYLE'); this.g(7, 'Standard');
            this.g(9, '$CLAYER'); this.g(8, '0');
            this.g(9, '$DIMSTYLE'); this.g(2, 'Standard');
            this.g(9, '$MEASUREMENT'); this.g(70, metric ? 1 : 0);
            this.g(9, '$INSUNITS'); this.g(70, hdr.insunits || 0);
            if (hdr.pdmode) { this.g(9, '$PDMODE'); this.g(70, hdr.pdmode); }
            if (hdr.pdsize) { this.g(9, '$PDSIZE'); this.g(40, hdr.pdsize); }
            this.g(9, '$LWDISPLAY'); this.g(290, 0);
            const seedPos = this.o.length; this.g(9, '$HANDSEED'); this.g(5, 'FFFFF');
            this.g(0, 'ENDSEC');

            // ── CLASSES ──
            this.g(0, 'SECTION'); this.g(2, 'CLASSES');
            for (const [n, cpp] of [['ACDBDICTIONARYWDFLT', 'AcDbDictionaryWithDefault'], ['ACDBPLACEHOLDER', 'AcDbPlaceHolder'], ['LAYOUT', 'AcDbLayout']]) {
                this.g(0, 'CLASS'); this.g(1, n); this.g(2, cpp); this.g(3, 'ObjectDBX Classes'); this.g(90, 0); this.g(280, 0); this.g(281, 0);
            }
            this.g(0, 'ENDSEC');

            // ── TABLES ──
            this.g(0, 'SECTION'); this.g(2, 'TABLES');
            const table = (name, h, count, sub) => { this.g(0, 'TABLE'); this.g(2, name); this.g(5, h); this.g(330, 0); this.g(100, 'AcDbSymbolTable'); this.g(70, count); if (sub) this.g(100, sub); };
            const rec = (type, h, owner, sub, handleCode) => { this.g(0, type); this.g(handleCode || 5, h); this.g(330, owner); this.g(100, 'AcDbSymbolTableRecord'); this.g(100, sub); };
            // VPORT
            const vb = R12.prototype.extents.call({}, d);
            table('VPORT', T.VPORT, 1);
            rec('VPORT', vportH, T.VPORT, 'AcDbViewportTableRecord'); this.g(2, '*Active'); this.g(70, 0);
            [[10, 0], [20, 0], [11, 1], [21, 1], [12, (vb.minX + vb.maxX) / 2], [22, (vb.minY + vb.maxY) / 2], [13, 0], [23, 0], [14, 10], [24, 10], [15, 10], [25, 10], [16, 0], [26, 0], [36, 1], [17, 0], [27, 0], [37, 0],
            [40, Math.max(1, (vb.maxY - vb.minY) * 1.1)], [41, 1.6], [42, 50], [43, 0], [44, 0], [50, 0], [51, 0], [71, 0], [72, 1000], [73, 1], [74, 3], [75, 0], [76, 0], [77, 0], [78, 0], [281, 0], [65, 1],
            [110, 0], [120, 0], [130, 0], [111, 1], [121, 0], [131, 0], [112, 0], [122, 1], [132, 0], [79, 0], [146, 0]].forEach(([c, v]) => this.g(c, v));
            this.g(0, 'ENDTAB');
            // LTYPE
            table('LTYPE', T.LTYPE, 3 + this.ltypes.length);
            const ltRec = (key, name, desc, pat) => {
                rec('LTYPE', ltH[key], T.LTYPE, 'AcDbLinetypeTableRecord'); this.g(2, name); this.g(70, 0); this.g(3, desc); this.g(72, 65);
                this.g(73, pat.length); this.g(40, pat.reduce((s, v) => s + Math.abs(v), 0));
                pat.forEach(v => { this.g(49, v); this.g(74, 0); });
            };
            ltRec('BYBLOCK', 'ByBlock', '', []); ltRec('BYLAYER', 'ByLayer', '', []); ltRec('CONTINUOUS', 'Continuous', 'Solid line', []);
            this.ltypes.forEach(l => ltRec(l.key, l.name, l.description || l.name, l.pattern));
            this.g(0, 'ENDTAB');
            // LAYER
            table('LAYER', T.LAYER, Object.keys(layers).length);
            for (const name in layers) {
                const L = layers[name];
                rec('LAYER', layerH[name], T.LAYER, 'AcDbLayerTableRecord');
                this.g(2, name); this.g(70, (L.frozen ? 1 : 0) | (L.locked ? 4 : 0));
                const { aci, tc } = this.color(L.color || '#FFFFFF');
                const a = aci === 0 || aci === 256 ? 7 : aci;
                this.g(62, L.visible === false ? -a : a); if (tc !== null) this.g(420, tc);
                this.g(6, this.ltName(L.linetype || 'CONTINUOUS'));
                if (L.plot === false) this.g(290, 0);
                this.g(370, L.lineweight !== null && L.lineweight !== undefined ? Math.round(L.lineweight * 100) : -3);
                this.g(390, placeholder);
            }
            this.g(0, 'ENDTAB');
            // STYLE
            table('STYLE', T.STYLE, 1 + this.extraStyles.length);
            const std = this.stdStyle;
            rec('STYLE', this.styleH, T.STYLE, 'AcDbTextStyleTableRecord'); this.g(2, 'Standard'); this.g(70, 0); this.g(40, (std && std.height) || 0); this.g(41, (std && std.width) || 1); this.g(50, 0); this.g(71, 0); this.g(42, 2.5); this.g(3, (std && std.font) || 'txt'); this.g(4, (std && std.bigFont) || '');
            for (const st of this.extraStyles) {
                rec('STYLE', this.H(), T.STYLE, 'AcDbTextStyleTableRecord'); this.g(2, st.name); this.g(70, 0); this.g(40, st.height || 0); this.g(41, st.width || 1); this.g(50, 0); this.g(71, 0); this.g(42, 2.5); this.g(3, st.font || 'txt'); this.g(4, st.bigFont || '');
            }
            this.g(0, 'ENDTAB');
            table('VIEW', T.VIEW, 0); this.g(0, 'ENDTAB');
            table('UCS', T.UCS, 0); this.g(0, 'ENDTAB');
            table('APPID', T.APPID, 1);
            rec('APPID', appH, T.APPID, 'AcDbRegAppTableRecord'); this.g(2, 'ACAD'); this.g(70, 0);
            this.g(0, 'ENDTAB');
            table('DIMSTYLE', T.DIMSTYLE, 1, 'AcDbDimStyleTable'); this.g(71, 0);
            rec('DIMSTYLE', this.dimstyleH, T.DIMSTYLE, 'AcDbDimStyleTableRecord', 105); this.g(2, 'Standard'); this.g(70, 0);
            this.g(0, 'ENDTAB');
            // BLOCK_RECORD
            const brs = spaces.map(s => ({ h: s.br, name: s.block, layout: s.layout }))
                .concat(this.blockNames.map(n => ({ h: this.brH[n].br, name: n })))
                .concat(this.extraBlocks.map(x => ({ h: x.br, name: x.name })));
            table('BLOCK_RECORD', T.BLOCK_RECORD, brs.length);
            for (const b of brs) { rec('BLOCK_RECORD', b.h, T.BLOCK_RECORD, 'AcDbBlockTableRecord'); this.g(2, b.name); if (b.layout) this.g(340, b.layout); }
            this.g(0, 'ENDTAB');
            this.g(0, 'ENDSEC');

            // ── BLOCKS / ENTITIES ──
            this.g(0, 'SECTION'); this.g(2, 'BLOCKS'); for (const x of blkOut) this.o.push(x); this.g(0, 'ENDSEC');
            this.g(0, 'SECTION'); this.g(2, 'ENTITIES'); for (const x of entOut) this.o.push(x); this.g(0, 'ENDSEC');

            // ── OBJECTS ──
            this.g(0, 'SECTION'); this.g(2, 'OBJECTS');
            this.g(0, 'DICTIONARY'); this.g(5, root); this.g(330, 0); this.g(100, 'AcDbDictionary'); this.g(281, 1);
            this.g(3, 'ACAD_GROUP'); this.g(350, groupDict); this.g(3, 'ACAD_LAYOUT'); this.g(350, layoutDict); this.g(3, 'ACAD_PLOTSTYLENAME'); this.g(350, psDict);
            this.g(0, 'DICTIONARY'); this.g(5, groupDict); this.g(330, root); this.g(100, 'AcDbDictionary'); this.g(281, 1);
            this.g(0, 'ACDBDICTIONARYWDFLT'); this.g(5, psDict); this.g(330, root); this.g(100, 'AcDbDictionary'); this.g(281, 1); this.g(3, 'Normal'); this.g(350, placeholder); this.g(100, 'AcDbDictionaryWithDefault'); this.g(340, placeholder);
            this.g(0, 'ACDBPLACEHOLDER'); this.g(5, placeholder); this.g(330, psDict);
            this.g(0, 'DICTIONARY'); this.g(5, layoutDict); this.g(330, root); this.g(100, 'AcDbDictionary'); this.g(281, 1);
            spaces.forEach(s => { this.g(3, s.layoutName); this.g(350, s.layout); });
            const paperW = metric ? 420 : 17, paperH = metric ? 297 : 11;
            for (const s of spaces) {
                this.g(0, 'LAYOUT'); this.g(5, s.layout); this.g(330, layoutDict);
                this.g(100, 'AcDbPlotSettings'); this.g(1, ''); this.g(2, 'none_device'); this.g(4, ''); this.g(6, '');
                [[40, 0], [41, 0], [42, 0], [43, 0], [44, paperW], [45, paperH], [46, 0], [47, 0], [48, 0], [49, 0], [140, 0], [141, 0], [142, 1], [143, 1], [70, 688], [72, metric ? 1 : 0], [73, 0], [74, 5]].forEach(([c, v]) => this.g(c, v));
                this.g(7, ''); this.g(75, 16); this.g(147, 1); this.g(148, 0); this.g(149, 0);
                this.g(100, 'AcDbLayout'); this.g(1, s.layoutName); this.g(70, 1); this.g(71, s.tab);
                [[10, 0], [20, 0], [11, paperW], [21, paperH], [12, 0], [22, 0], [32, 0], [14, 0], [24, 0], [34, 0], [15, 0], [25, 0], [35, 0], [146, 0], [13, 0], [23, 0], [33, 0], [16, 1], [26, 0], [36, 0], [17, 0], [27, 1], [37, 0], [76, 0]].forEach(([c, v]) => this.g(c, v));
                this.g(330, s.br);
            }
            this.g(0, 'ENDSEC');
            this.g(0, 'EOF');
            this.o[seedPos + 3] = this.H();
            return this.o.join('\r\n') + '\r\n';
        }

        collectLinetypes(d) {
            const names = new Set();
            const scan = list => list.forEach(e => { if (e.linetype && !['BYBLOCK', 'BYLAYER', 'CONTINUOUS'].includes(e.linetype.toUpperCase())) names.add(e.linetype.toUpperCase()); });
            scan(d.entities); for (const k in d.blocks || {}) scan(d.blocks[k].entities);
            for (const k in d.layers) { const lt = (d.layers[k].linetype || '').toUpperCase(); if (lt && lt !== 'CONTINUOUS') names.add(lt); }
            const imperial = [1, 2].includes((d.header || {}).insunits);
            const out = [];
            names.forEach(n => {
                const def = d.linetypes && d.linetypes[n];
                let pat = def && def.pattern ? def.pattern : null;
                if ((!pat || !pat.length) && LT_DEFAULTS[n]) pat = imperial ? LT_DEFAULTS[n].map(v => v / 25.4) : LT_DEFAULTS[n];
                out.push({ key: n, name: def ? def.name : n, description: def ? def.description : n, pattern: pat || [] });
            });
            return out;
        }

        ltName(lt) {
            const u = String(lt || '').toUpperCase();
            if (u === 'BYBLOCK') return 'ByBlock'; if (u === 'BYLAYER') return 'ByLayer';
            const f = this.ltypes.find(l => l.key === u);
            return f ? f.name : 'Continuous';
        }

        color(c) {
            if (c === 'BYBLOCK') return { aci: 0, tc: null };
            if (!c) return { aci: 256, tc: null };
            const hex = Core.normalizeHex(c), aci = Core.hexToAci(hex);
            return { aci, tc: Core.normalizeHex(Core.aciToHex(aci)) === hex ? null : parseInt(hex.slice(1), 16) };
        }

        blockBegin(h, br, name, flags, bx, by, paper, xrefPath) {
            this.g(0, 'BLOCK'); this.g(5, h); this.g(330, br); this.g(100, 'AcDbEntity'); if (paper) this.g(67, 1); this.g(8, '0');
            this.g(100, 'AcDbBlockBegin'); this.g(2, name); this.g(70, flags); this.g(10, bx); this.g(20, by); this.g(30, 0); this.g(3, name); this.g(1, xrefPath || '');
        }
        blockEnd(h, br, paper) { this.g(0, 'ENDBLK'); this.g(5, h); this.g(330, br); this.g(100, 'AcDbEntity'); if (paper) this.g(67, 1); this.g(8, '0'); this.g(100, 'AcDbBlockEnd'); }

        head(type, e, owner, paper, sub) {
            const h = this.H();
            this.g(0, type); this.g(5, h); this.g(330, owner); this.g(100, 'AcDbEntity'); if (paper) this.g(67, 1);
            this.g(8, e.layer || '0');
            if (e.linetype) this.g(6, this.ltName(e.linetype));
            if (e.color) { const { aci, tc } = this.color(e.color); this.g(62, aci); if (tc !== null) this.g(420, tc); }
            if (e.lineweight !== null && e.lineweight !== undefined && e.lineweight >= 0) this.g(370, Math.round(e.lineweight * 100));
            if (e.ltscale && e.ltscale !== 1) this.g(48, e.ltscale);
            if (sub) this.g(100, sub);
            return h;
        }

        lwpoly(e, pts, closed, owner, paper, width) {
            if (!pts || pts.length < 2) return;
            this.head('LWPOLYLINE', e, owner, paper, 'AcDbPolyline');
            this.g(90, pts.length); this.g(70, closed ? 1 : 0); if (width) this.g(43, width);
            for (const p of pts) { this.g(10, p.x); this.g(20, p.y); if (p.b) this.g(42, p.b); }
        }

        styleOf(e) { return (e && e.style && this.styleNames && this.styleNames.get(String(e.style).toUpperCase())) || 'Standard'; }

        text(e, owner, paper, sub2) {
            this.head('TEXT', e, owner, paper, 'AcDbText');
            this.g(10, e.x); this.g(20, e.y); this.g(30, 0); this.g(40, e.height || 2.5); this.g(1, Dxf2000Writer.textEnc(e.text));
            if (e.rotation) this.g(50, e.rotation);
            if (e.widthFactor && e.widthFactor !== 1) this.g(41, e.widthFactor);
            this.g(7, this.styleOf(e));
            const ha = e.halign || 0, va = e.halign === 4 ? 0 : (e.valign || 0);
            if (ha) this.g(72, ha);
            if (ha || va) { this.g(11, e.x); this.g(21, e.y); this.g(31, 0); }
            if (sub2) return { ha, va };
            this.g(100, 'AcDbText'); if (va) this.g(73, va);
        }

        anonBlock(prefix, entities) {
            const name = this.newAnon(prefix);
            this.extraBlocks.push({ name, entities, br: this.H(), b: this.H(), e: this.H() });
            return name;
        }

        entity(e, owner, paper) {
            if (e.isAttdef) return;
            switch (e.type) {
                case 'LINE': this.head('LINE', e, owner, paper, 'AcDbLine'); this.g(10, e.x1); this.g(20, e.y1); this.g(30, 0); this.g(11, e.x2); this.g(21, e.y2); this.g(31, 0); break;
                case 'XLINE': case 'RAY': {
                    const dx = e.x2 - e.x1, dy = e.y2 - e.y1, L = Math.hypot(dx, dy) || 1;
                    this.head(e.type, e, owner, paper, e.type === 'XLINE' ? 'AcDbXline' : 'AcDbRay');
                    this.g(10, e.x1); this.g(20, e.y1); this.g(30, 0); this.g(11, dx / L); this.g(21, dy / L); this.g(31, 0); break;
                }
                case 'CIRCLE': this.head('CIRCLE', e, owner, paper, 'AcDbCircle'); this.g(10, e.cx); this.g(20, e.cy); this.g(30, 0); this.g(40, e.r); break;
                case 'ARC':
                    this.head('ARC', e, owner, paper, 'AcDbCircle'); this.g(10, e.cx); this.g(20, e.cy); this.g(30, 0); this.g(40, e.r);
                    this.g(100, 'AcDbArc'); this.g(50, ((e.startAngle % 360) + 360) % 360); this.g(51, ((e.endAngle % 360) + 360) % 360); break;
                case 'ELLIPSE': {
                    let rx = e.rx, ry = e.ry, rot = (e.rotation || 0) * Math.PI / 180, sp = e.startParam || 0, ep = e.endParam === undefined ? Math.PI * 2 : e.endParam;
                    if (ry > rx) { const t = rx; rx = ry; ry = t; rot += Math.PI / 2; sp -= Math.PI / 2; ep -= Math.PI / 2; }
                    if (Core.isFullEllipse(e)) { sp = 0; ep = Math.PI * 2; }
                    this.head('ELLIPSE', e, owner, paper, 'AcDbEllipse');
                    this.g(10, e.cx); this.g(20, e.cy); this.g(30, 0); this.g(11, rx * Math.cos(rot)); this.g(21, rx * Math.sin(rot)); this.g(31, 0);
                    this.g(40, rx ? ry / rx : 1); this.g(41, sp); this.g(42, ep); break;
                }
                case 'POINT': this.head('POINT', e, owner, paper, 'AcDbPoint'); this.g(10, e.x); this.g(20, e.y); this.g(30, 0); break;
                case 'LWPOLYLINE': this.lwpoly(e, e.points, e.isClosed, owner, paper, e.width); break;
                case 'SPLINE': {
                    const cp = e.controlPoints || [], kn = e.knots || [];
                    if (cp.length >= 2 && kn.length === cp.length + (e.degree || 3) + 1) {
                        const w = e.weights && e.weights.length === cp.length ? e.weights : null;
                        this.head('SPLINE', e, owner, paper, 'AcDbSpline');
                        this.g(210, 0); this.g(220, 0); this.g(230, 1);
                        this.g(70, 8 | (w ? 4 : 0)); this.g(71, e.degree || 3); this.g(72, kn.length); this.g(73, cp.length); this.g(74, 0);
                        this.g(42, 1e-10); this.g(43, 1e-10);
                        kn.forEach(k => this.g(40, k)); if (w) w.forEach(x => this.g(41, x));
                        cp.forEach(p => { this.g(10, p.x); this.g(20, p.y); this.g(30, 0); });
                    } else this.lwpoly(e, Core.splinePts(e), false, owner, paper);
                    break;
                }
                case 'TEXT': this.text(e, owner, paper); break;
                case 'MTEXT': {
                    this.head('MTEXT', e, owner, paper, 'AcDbMText');
                    this.g(10, e.x); this.g(20, e.y); this.g(30, 0); this.g(40, e.height || 2.5); this.g(41, e.width || 0); this.g(71, e.attach || 1); this.g(72, 1);
                    const s = Dxf2000Writer.mtextEnc(e.text);
                    for (let i = 0; i + 250 < s.length; i += 250) this.g(3, s.slice(i, i + 250));
                    this.g(1, s.slice(Math.floor(Math.max(0, s.length - 1) / 250) * 250));
                    this.g(7, this.styleOf(e)); if (e.rotation) this.g(50, e.rotation); if (e.lineSpacing && e.lineSpacing !== 1) { this.g(73, 1); this.g(44, e.lineSpacing); }
                    break;
                }
                case 'SOLID': {
                    const p = e.pts; this.head('SOLID', e, owner, paper, 'AcDbTrace');
                    [p[0], p[1], p[3], p[2]].forEach((q, i) => { this.g(10 + i, q.x); this.g(20 + i, q.y); this.g(30 + i, 0); });
                    break;
                }
                case 'HATCH': this.hatch(e, owner, paper); break;
                case 'INSERT': {
                    if (!this.d.blocks[e.name]) break;
                    const has = (e.attribs || []).length > 0;
                    const h = this.head('INSERT', e, owner, paper, 'AcDbBlockReference');
                    if (has) this.g(66, 1);
                    this.g(2, e.name); this.g(10, e.x); this.g(20, e.y); this.g(30, 0);
                    if (e.sx !== undefined && e.sx !== 1) this.g(41, e.sx);
                    if (e.sy !== undefined && e.sy !== 1) this.g(42, e.sy);
                    if (e.rotation) this.g(50, e.rotation);
                    if ((e.cols || 1) > 1) { this.g(70, e.cols); this.g(44, e.colSpacing || 0); }
                    if ((e.rows || 1) > 1) { this.g(71, e.rows); this.g(45, e.rowSpacing || 0); }
                    if (has) {
                        for (const a of e.attribs) {
                            this.head('ATTRIB', a, h, paper, 'AcDbText');
                            this.g(10, a.x); this.g(20, a.y); this.g(30, 0); this.g(40, a.height || 2.5); this.g(1, Dxf2000Writer.textEnc(a.text));
                            if (a.rotation) this.g(50, a.rotation); if (a.widthFactor && a.widthFactor !== 1) this.g(41, a.widthFactor);
                            this.g(7, this.styleOf(a));
                            const ha = a.halign || 0, va = a.halign === 4 ? 0 : (a.valign || 0);
                            if (ha) this.g(72, ha);
                            if (ha || va) { this.g(11, a.x); this.g(21, a.y); this.g(31, 0); }
                            this.g(100, 'AcDbAttribute'); this.g(2, String(a.tag || 'ATTR').replace(/\s/g, '_')); this.g(70, 0); if (va) this.g(74, va);
                        }
                        this.g(0, 'SEQEND'); this.g(5, this.H()); this.g(330, h); this.g(100, 'AcDbEntity'); if (paper) this.g(67, 1); this.g(8, e.layer || '0');
                    }
                    break;
                }
                case 'LEADER': {
                    const p = e.points || []; if (p.length < 2) break;
                    this.head('LEADER', e, owner, paper, 'AcDbLeader');
                    this.g(3, 'Standard'); this.g(71, e.arrow === false ? 0 : 1); this.g(72, 0); this.g(73, 3); this.g(74, 1); this.g(75, 0); this.g(40, 0); this.g(41, 0);
                    this.g(76, p.length); p.forEach(q => { this.g(10, q.x); this.g(20, q.y); this.g(30, 0); });
                    if (e.text) { const l = p[p.length - 1]; this.text({ layer: e.layer, color: e.color, x: l.x, y: l.y, height: e.textHeight || 2.5, text: e.text, halign: 0, valign: 2 }, owner, paper); }
                    break;
                }
                case 'DIMENSION': case 'ALIGNED_DIM': case 'RADIAL_DIM': case 'DIAMETER_DIM': case 'ANGULAR_DIM': case 'ARCLEN_DIM':
                    this.dimension(e, owner, paper); break;
                case 'VIEWPORT': {
                    this.head('VIEWPORT', e, owner, true, 'AcDbViewport');
                    this.vpId = (this.vpId || 1) + 1;
                    [[10, e.cx], [20, e.cy], [30, 0], [40, e.w], [41, e.h], [68, 1], [69, this.vpId], [12, e.viewX], [22, e.viewY], [13, 0], [23, 0], [14, 10], [24, 10], [15, 10], [25, 10],
                    [16, 0], [26, 0], [36, 1], [17, 0], [27, 0], [37, 0], [42, 50], [43, 0], [44, 0], [45, e.viewHeight], [50, 0], [51, (e.twist || 0) * Math.PI / 180], [72, 1000], [90, 32864]].forEach(([c, v]) => this.g(c, v));
                    this.g(1, ''); this.g(281, 0); this.g(71, 1); this.g(74, 0);
                    [[110, 0], [120, 0], [130, 0], [111, 1], [121, 0], [131, 0], [112, 0], [122, 1], [132, 0], [79, 0], [146, 0]].forEach(([c, v]) => this.g(c, v));
                    break;
                }
                case 'IMAGE': if (e.pts) this.lwpoly(e, e.pts, true, owner, paper); break;
                case 'PHOTO':
                    this.head('POINT', e, owner, paper, 'AcDbPoint'); this.g(10, e.x); this.g(20, e.y); this.g(30, 0);
                    this.text({ layer: e.layer, color: e.color, x: e.x, y: e.y, height: (this.d.header.textsize || 2.5), text: `[Photo ${e.num || ''}] ${String(e.note || '').replace(/\n/g, ' ')}`.trim() }, owner, paper);
                    break;
            }
        }

        hatch(e, owner, paper) {
            const loops = (e.loops || []).filter(l => l.length >= 3 || (l.length >= 2 && l.some(p => p.b)));
            if (!loops.length) return;
            const solid = !!e.solid || (e.pattern || '').toUpperCase() === 'SOLID';
            const name = solid ? 'SOLID' : (e.pattern || 'USER').toUpperCase().replace(/[^A-Z0-9_\-]/g, '_');
            this.head('HATCH', e, owner, paper, 'AcDbHatch');
            this.g(10, 0); this.g(20, 0); this.g(30, 0); this.g(210, 0); this.g(220, 0); this.g(230, 1);
            this.g(2, name); this.g(70, solid ? 1 : 0); this.g(71, 0); this.g(91, loops.length);
            loops.forEach((l, i) => {
                const bulge = l.some(p => p.b);
                this.g(92, i === 0 ? 3 : 2); this.g(72, bulge ? 1 : 0); this.g(73, 1); this.g(93, l.length);
                l.forEach(p => { this.g(10, p.x); this.g(20, p.y); if (bulge) this.g(42, p.b || 0); });
                this.g(97, 0);
            });
            this.g(75, 0); this.g(76, solid ? 1 : (KNOWN_PATTERNS.has(name) ? 1 : 0));
            if (!solid) {
                this.g(52, e.patternAngle || 0); this.g(41, e.patternScale || 1); this.g(77, 0);
                const pl = e.patternLines || [];
                this.g(78, pl.length);
                pl.forEach(p => { this.g(53, p.angle); this.g(43, p.bx); this.g(44, p.by); this.g(45, p.ox); this.g(46, p.oy); this.g(79, (p.dashes || []).length); (p.dashes || []).forEach(dl => this.g(49, dl)); });
            }
            this.g(98, 0);
        }

        dimension(e, owner, paper) {
            let block = e.type === 'DIMENSION' && e.block && this.d.blocks[e.block] ? e.block : null;
            let type, defP, textP, p13, p14, p15, rot = 0;
            if (e.type === 'DIMENSION' || e.type === 'ALIGNED_DIM') {
                const aligned = e.type === 'ALIGNED_DIM' || e.dimType === 1;
                if (e.lx1 !== undefined) {
                    defP = { x: e.lx2, y: e.ly2 }; p13 = { x: e.x1, y: e.y1 }; p14 = { x: e.x2, y: e.y2 };
                    rot = Math.atan2(e.ly2 - e.ly1, e.lx2 - e.lx1) * 180 / Math.PI;
                    textP = { x: (e.lx1 + e.lx2) / 2, y: (e.ly1 + e.ly2) / 2 };
                    type = aligned ? 1 : 0;
                } else if (e.defX !== undefined) {
                    type = e.dimType; defP = { x: e.defX, y: e.defY }; textP = { x: e.tx, y: e.ty }; p13 = { x: e.x1, y: e.y1 }; p14 = { x: e.x2, y: e.y2 }; rot = e.rotation || 0;
                    if (type === 3 || type === 4) p15 = { x: e.x1, y: e.y1 };
                } else {
                    const ox = e.offsetX || 0, oy = e.offsetY || 0;
                    defP = { x: e.x2 + ox, y: e.y2 + oy }; p13 = { x: e.x1, y: e.y1 }; p14 = { x: e.x2, y: e.y2 };
                    textP = { x: (e.x1 + e.x2) / 2 + ox, y: (e.y1 + e.y2) / 2 + oy }; type = 1;
                }
            } else if (e.type === 'RADIAL_DIM') { type = 4; defP = { x: e.cx, y: e.cy }; p15 = { x: e.ex, y: e.ey }; textP = { x: (e.cx + e.ex) / 2, y: (e.cy + e.ey) / 2 }; }
            else if (e.type === 'DIAMETER_DIM') {
                const a = (e.angle || 0) * Math.PI / 180;
                type = 3; defP = { x: e.cx - e.radius * Math.cos(a), y: e.cy - e.radius * Math.sin(a) }; p15 = { x: e.cx + e.radius * Math.cos(a), y: e.cy + e.radius * Math.sin(a) }; textP = { x: e.cx, y: e.cy };
            } else type = 2;

            if (!block) block = this.anonBlock('*D', R12.dimPrimitives(e));
            // Types we cannot describe fully (angular, ordinate) are written as plain block references
            if (![0, 1, 3, 4].includes(type)) {
                this.head('INSERT', e, owner, paper, 'AcDbBlockReference'); this.g(2, block); this.g(10, 0); this.g(20, 0); this.g(30, 0);
                return;
            }
            this.head('DIMENSION', e, owner, paper, 'AcDbDimension');
            this.g(2, block); this.g(10, defP.x); this.g(20, defP.y); this.g(30, 0); this.g(11, textP.x); this.g(21, textP.y); this.g(31, 0);
            this.g(70, type | 32); if (e.text) this.g(1, Dxf2000Writer.textEnc(e.text)); this.g(71, 5); this.g(3, 'Standard');
            if (type === 0 || type === 1) {
                this.g(100, 'AcDbAlignedDimension'); this.g(13, p13.x); this.g(23, p13.y); this.g(33, 0); this.g(14, p14.x); this.g(24, p14.y); this.g(34, 0);
                if (type === 0) { this.g(50, rot); this.g(100, 'AcDbRotatedDimension'); }
            } else {
                this.g(100, type === 4 ? 'AcDbRadialDimension' : 'AcDbDiametricDimension');
                this.g(15, p15.x); this.g(25, p15.y); this.g(35, 0); this.g(40, 0);
            }
        }
    }

    global.Dxf2000Writer = Dxf2000Writer;
    if (typeof module !== 'undefined' && module.exports) module.exports = Dxf2000Writer;
})(typeof window !== 'undefined' ? window : globalThis);
