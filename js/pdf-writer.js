/**
 * PdfWriter – vector "Plot to PDF". Provides a tiny Canvas2D-compatible recorder that
 * the renderer draws into; paths, fills, dashes, clipping and text become PDF operators.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore, M = Core.M;
    const f = n => (Math.round(n * 1000) / 1000).toString();

    class PdfPath {
        constructor() { this.ops = []; }
        moveTo(x, y) { this.ops.push(['m', x, y]); }
        lineTo(x, y) { this.ops.push(['l', x, y]); }
        closePath() { this.ops.push(['h']); }
        rect(x, y, w, h) { this.ops.push(['m', x, y], ['l', x + w, y], ['l', x + w, y + h], ['l', x, y + h], ['h']); }
        arc(cx, cy, r, a1, a2, ccw) { this.ops.push(['arc', cx, cy, r, a1, a2, !!ccw]); }
    }

    class PdfCtx {
        constructor(pageH) {
            this.out = [];
            this.pageH = pageH;
            this.m = [1, 0, 0, 1, 0, 0];
            this.stack = [];
            this.path = new PdfPath();
            this.strokeStyle = '#000'; this.fillStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1;
            this.font = '10px sans-serif'; this.textAlign = 'left'; this.textBaseline = 'alphabetic';
            this.lineCap = 'round'; this.lineJoin = 'round'; this.lineDashOffset = 0;
            this.dash = [];
            this.lineWidthScale = 1;
            this._mc = document.createElement('canvas').getContext('2d');
            this.__pdf = true;
            this.alphaStates = new Set();
        }
        createPath2D() { return new PdfPath(); }
        save() { this.stack.push({ m: this.m.slice(), s: this.strokeStyle, f: this.fillStyle, w: this.lineWidth, a: this.globalAlpha, font: this.font, ta: this.textAlign, tb: this.textBaseline, d: this.dash }); this.out.push('q'); }
        restore() { const s = this.stack.pop(); if (!s) return; this.m = s.m; this.strokeStyle = s.s; this.fillStyle = s.f; this.lineWidth = s.w; this.globalAlpha = s.a; this.font = s.font; this.textAlign = s.ta; this.textBaseline = s.tb; this.dash = s.d; this.out.push('Q'); }
        setTransform(a, b, c, d, e, g) { this.m = [a, b, c, d, e, g]; }
        translate(x, y) { this.m = M.mul(this.m, M.translate(x, y)); }
        rotate(a) { this.m = M.mul(this.m, M.rotate(a)); }
        scale(x, y) { this.m = M.mul(this.m, M.scale(x, y)); }
        setLineDash(d) { this.dash = d || []; }
        beginPath() { this.path = new PdfPath(); }
        moveTo(x, y) { this.path.moveTo(x, y); }
        lineTo(x, y) { this.path.lineTo(x, y); }
        closePath() { this.path.closePath(); }
        rect(x, y, w, h) { this.path.rect(x, y, w, h); }
        arc(cx, cy, r, a1, a2, ccw) { this.path.arc(cx, cy, r, a1, a2, ccw); }
        measureText(t) { this._mc.font = this.font; return this._mc.measureText(t); }
        fillRect(x, y, w, h) { const p = new PdfPath(); p.rect(x, y, w, h); this.emitPath(p); this.out.push(this.col(this.fillStyle, true), 'f'); }
        strokeRect(x, y, w, h) { const p = new PdfPath(); p.rect(x, y, w, h); this.emitPath(p); this.strokeOps(); }
        clearRect() { }
        drawImage() { }

        pt(x, y) { const p = M.apply(this.m, x, y); return f(p.x) + ' ' + f(this.pageH - p.y); }
        emitPath(path) {
            let cur = null, start = null;
            for (const op of path.ops) {
                if (op[0] === 'm') { this.out.push(this.pt(op[1], op[2]) + ' m'); cur = start = { x: op[1], y: op[2] }; }
                else if (op[0] === 'l') { if (!cur) { this.out.push(this.pt(op[1], op[2]) + ' m'); start = { x: op[1], y: op[2] }; } else this.out.push(this.pt(op[1], op[2]) + ' l'); cur = { x: op[1], y: op[2] }; }
                else if (op[0] === 'h') { this.out.push('h'); cur = start; }
                else if (op[0] === 'arc') {
                    const [, cx, cy, r, a1, a2in, ccw] = op;
                    let a2 = a2in, sweep;
                    if (ccw) { sweep = a2 - a1; while (sweep > 0) sweep -= Math.PI * 2; if (sweep < -Math.PI * 2) sweep = -Math.PI * 2; if (Math.abs(a2in - a1) >= Math.PI * 2 - 1e-9) sweep = -Math.PI * 2; }
                    else { sweep = a2 - a1; while (sweep < 0) sweep += Math.PI * 2; if (sweep > Math.PI * 2) sweep = Math.PI * 2; if (Math.abs(a2in - a1) >= Math.PI * 2 - 1e-9) sweep = Math.PI * 2; }
                    const sx = cx + r * Math.cos(a1), sy = cy + r * Math.sin(a1);
                    if (!cur) { this.out.push(this.pt(sx, sy) + ' m'); start = { x: sx, y: sy }; } else this.out.push(this.pt(sx, sy) + ' l');
                    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2)));
                    const d = sweep / n, k = 4 / 3 * Math.tan(d / 4);
                    let a = a1;
                    for (let i = 0; i < n; i++) {
                        const b = a + d;
                        const p0 = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }, p3 = { x: cx + r * Math.cos(b), y: cy + r * Math.sin(b) };
                        const p1 = { x: p0.x - k * r * Math.sin(a), y: p0.y + k * r * Math.cos(a) }, p2 = { x: p3.x + k * r * Math.sin(b), y: p3.y - k * r * Math.cos(b) };
                        this.out.push(this.pt(p1.x, p1.y) + ' ' + this.pt(p2.x, p2.y) + ' ' + this.pt(p3.x, p3.y) + ' c');
                        a = b;
                    }
                    cur = { x: cx + r * Math.cos(a1 + sweep), y: cy + r * Math.sin(a1 + sweep) };
                }
            }
        }
        col(c, fill) {
            const { r, g, b } = Core.hexToRgb(c && c.startsWith && (c.startsWith('#') || c.startsWith('rgb')) ? c : '#000000');
            const s = f(r / 255) + ' ' + f(g / 255) + ' ' + f(b / 255);
            let alpha = '';
            if (this.globalAlpha < 0.999) { const key = Math.round(this.globalAlpha * 100); this.alphaStates.add(key); alpha = `/GA${key} gs `; }
            return alpha + s + (fill ? ' rg' : ' RG');
        }
        strokeOps() {
            const s = Math.sqrt(Math.abs(M.det(this.m))) || 1;
            this.out.push(f(Math.max(0.1, this.lineWidth * this.lineWidthScale * s)) + ' w');
            this.out.push(this.dash && this.dash.length ? '[' + this.dash.map(v => f(Math.max(0.01, v * s))).join(' ') + '] 0 d' : '[] 0 d');
            this.out.push(this.col(this.strokeStyle, false), 'S');
        }
        stroke(p) { this.emitPath(p || this.path); this.strokeOps(); }
        fill(p, rule) {
            if (typeof p === 'string') { rule = p; p = null; }
            this.emitPath(p || this.path);
            this.out.push(this.col(this.fillStyle, true), rule === 'evenodd' ? 'f*' : 'f');
        }
        clip(p, rule) {
            if (typeof p === 'string') { rule = p; p = null; }
            this.emitPath(p || this.path);
            this.out.push(rule === 'evenodd' ? 'W* n' : 'W n');
        }
        fillText(text, x, y) {
            if (!text) return;
            // characters outside WinAnsi (Helvetica): dashes, ≥ ≤, curly quotes
            text = String(text).replace(/[–—]/g, '-').replace(/≥/g, '>=').replace(/≤/g, '<=').replace(/[‘’]/g, "'").replace(/[“”]/g, '"').replace(/…/g, '...').replace(/≠/g, '<>').replace(/✎/g, '');
            const px = parseFloat(this.font) || 10;
            const w = this.measureText(text).width;
            let dx = 0, dy = 0;
            if (this.textAlign === 'center') dx = -w / 2; else if (this.textAlign === 'right' || this.textAlign === 'end') dx = -w;
            if (this.textBaseline === 'middle') dy = px * 0.35; else if (this.textBaseline === 'top') dy = px * 0.75; else if (this.textBaseline === 'bottom') dy = -px * 0.2;
            const m = M.mul(this.m, M.translate(x + dx, y + dy));
            // canvas y-down → PDF y-up: flip the text matrix vertically
            const a = m[0], b = -m[1], c = -m[2], d = m[3];
            const sz = px * 0.92;
            const enc = Array.from(text).map(ch => { const code = ch.charCodeAt(0); if (ch === '(' || ch === ')' || ch === '\\') return '\\' + ch; if (code === 0x2300) return '\\330'; if (code < 32) return ' '; if (code > 126) return code < 256 ? '\\' + code.toString(8) : '?'; return ch; }).join('');
            const wStretch = w > 0 ? 1 : 1;
            this.out.push('BT', '/F1 ' + f(sz) + ' Tf', [a * wStretch, b, c, d, m[4], this.pageH - m[5]].map(f).join(' ') + ' Tm', this.col(this.fillStyle, true), '(' + enc + ') Tj', 'ET');
        }
    }

    const PAPER = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], Letter: [215.9, 279.4], Legal: [215.9, 355.6], Tabloid: [279.4, 431.8], 'ARCH D': [609.6, 914.4] };

    /** Assemble page contents into a PDF file: pages = [{W, H, content, alpha, images}]. */
    function assemble(pages, title) {
        const enc = new TextEncoder();
        const esc = s => String(s || '').replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\x7E]/g, '?');
        // Assemble: 1 catalog, 2 pages, 3 font, 4 info, then per page: page, content, images
        const objs = [];
        const add = (o) => { objs.push(o); return objs.length; };
        add(null); add(null);
        const fontN = add('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>');
        const infoN = add(`<< /Producer (DWG FastCAD) /Title (${esc(title || 'Document')}) >>`);
        const kids = [];
        for (const pg of pages) {
            const cBytes = enc.encode(pg.content);
            const contN = add({ stream: cBytes, dict: `<< /Length ${cBytes.length} >>` });
            const imgRefs = pg.images.map((im, k) => {
                const b64 = im.data.split(',')[1], bin = atob(b64), bytes = new Uint8Array(bin.length);
                for (let q = 0; q < bin.length; q++) bytes[q] = bin.charCodeAt(q);
                const n = add({ stream: bytes, dict: `<< /Type /XObject /Subtype /Image /Width ${im.w} /Height ${im.h} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${bytes.length} >>` });
                return `/Im${k} ${n} 0 R`;
            });
            const gs = [...pg.alpha].map(k => `/GA${k} << /Type /ExtGState /ca ${k / 100} /CA ${k / 100} >>`).join(' ');
            kids.push(add(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(pg.W)} ${f(pg.H)}] /Resources << /Font << /F1 ${fontN} 0 R >> /ExtGState << ${gs} >> /XObject << ${imgRefs.join(' ')} >> >> /Contents ${contN} 0 R >>`));
        }
        objs[0] = '<< /Type /Catalog /Pages 2 0 R >>';
        objs[1] = `<< /Type /Pages /Kids [${kids.map(k => k + ' 0 R').join(' ')}] /Count ${kids.length} >>`;
        const parts = []; let offset = 0;
        const push = s => { const b = typeof s === 'string' ? enc.encode(s) : s; parts.push(b); offset += b.length; };
        const xref = [];
        push('%PDF-1.4\n');
        objs.forEach((o, i) => {
            xref.push(offset);
            if (o && o.stream) { push(`${i + 1} 0 obj\n${o.dict}\nstream\n`); push(o.stream); push('\nendstream\nendobj\n'); }
            else push(`${i + 1} 0 obj\n${o}\nendobj\n`);
        });
        const xs = offset;
        let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
        xref.forEach(o => { x += String(o).padStart(10, '0') + ' 00000 n \n'; });
        x += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info ${infoN} 0 R >>\nstartxref\n${xs}\n%%EOF\n`;
        push(x);
        const total = new Uint8Array(offset); let p = 0; parts.forEach(b => { total.set(b, p); p += b.length; });
        return total;
    }

    const PdfWriter = {
        PAPER,
        /** opts: {paper, orientation:'auto'|'landscape'|'portrait', area:'extents'|'view', monochrome, marginMm} */
        /**
         * opts: {paper, orientation, area:'extents'|'view'|'window', window:{minX..}, monochrome,
         *        scaleRatio (real/paper, null = fit), pens (fn), stamp (bool), title}
         */
        build(engine, opts) {
            const mm = 72 / 25.4;
            let [pw, ph] = PAPER[opts.paper] || PAPER.A4;
            let box = opts.area === 'window' && opts.window ? opts.window : opts.area === 'view' ? engine.visibleWorldBox() : (engine.drawingExtents(true) || engine.visibleWorldBox());
            const landscape = opts.orientation === 'landscape' || (opts.orientation !== 'portrait' && (box.maxX - box.minX) > (box.maxY - box.minY));
            if (landscape) [pw, ph] = [ph, pw];
            const W = pw * mm, H = ph * mm, margin = (opts.marginMm === undefined ? 10 : opts.marginMm) * mm;
            const aw = W - margin * 2, ah = H - margin * 2;
            if (opts.scaleRatio) {
                // exact scale: paper mm × ratio = real mm; centre the plot area on the chosen region
                const um = global.PlotStyles ? global.PlotStyles.unitMM(engine.drawing.header.insunits) : 1;
                const ww = (aw / mm) * opts.scaleRatio / um, wh = (ah / mm) * opts.scaleRatio / um;
                const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2;
                box = { minX: cx - ww / 2, maxX: cx + ww / 2, minY: cy - wh / 2, maxY: cy + wh / 2 };
            }
            const ctx = new PdfCtx(H);
            ctx.lineWidthScale = 1;
            const prevPens = engine.plotPens, prevLw = engine.plotLw;
            engine.plotPens = opts.pens || (opts.monochrome ? (c, lw) => ({ color: '#000000', lw }) : null);
            engine.plotLw = mm;
            try {
                ctx.out.push('q', '1 0 0 1 ' + f(margin) + ' ' + f(-margin) + ' cm');
                ctx.out.push(`0 0 ${f(aw)} ${f(-ah)} re`); // placeholder path (ignored)
                ctx.out.push('n');
                ctx.out.push(`${f(0)} ${f(H - ah)} ${f(aw)} ${f(ah)} re W n`); // clip to printable area
                engine.renderToContext(ctx, aw, ah, box, { theme: 'light', transparent: true, lineweights: true, plotOnly: true });
                ctx.out.push('Q');
            } finally { engine.plotPens = prevPens; engine.plotLw = prevLw; }
            if (opts.stamp !== false) {
                const label = (opts.title || '') + (opts.scaleLabel ? '   Scale ' + opts.scaleLabel : '') + '   ' + new Date().toLocaleDateString();
                ctx.out.push(`BT /F1 7 Tf 1 0 0 1 ${f(margin)} ${f(margin * 0.45)} Tm 0.4 0.4 0.4 rg (${label.replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\x7E]/g, '?')}) Tj ET`);
            }
            const content = ctx.out.join('\n');
            const gs = [...ctx.alphaStates].map(k => `/GA${k} << /Type /ExtGState /ca ${k / 100} /CA ${k / 100} >>`).join(' ');
            const objs = [
                '<< /Type /Catalog /Pages 2 0 R >>',
                '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
                `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f(W)} ${f(H)}] /Resources << /Font << /F1 5 0 R >> /ExtGState << ${gs} >> >> /Contents 4 0 R >>`,
                null,
                '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
                `<< /Producer (DWG FastCAD) /Title (${String(opts.title || 'Drawing').replace(/[()\\]/g, '')}) >>`
            ];
            const enc = new TextEncoder();
            const contentBytes = enc.encode(content);
            const parts = [];
            let offset = 0;
            const push = (s) => { const b = typeof s === 'string' ? enc.encode(s) : s; parts.push(b); offset += b.length; };
            const xref = [];
            push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
            objs.forEach((o, i) => {
                xref.push(offset);
                if (i === 3) { push(`4 0 obj\n<< /Length ${contentBytes.length} >>\nstream\n`); push(contentBytes); push('\nendstream\nendobj\n'); }
                else push(`${i + 1} 0 obj\n${o}\nendobj\n`);
            });
            const xrefStart = offset;
            let x = `xref\n0 ${objs.length + 1}\n0000000000 65535 f \n`;
            xref.forEach(o => { x += String(o).padStart(10, '0') + ' 00000 n \n'; });
            x += `trailer\n<< /Size ${objs.length + 1} /Root 1 0 R /Info 6 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
            push(x);
            const total = new Uint8Array(offset);
            let p = 0; parts.forEach(b => { total.set(b, p); p += b.length; });
            return total;
        },

        /**
         * Markup report: page 1 = the drawing with numbered photo pins, then one page per
         * photo (image, number, note, time, coordinates). Photos are embedded as JPEG.
         */
        buildReport(engine, opts) {
            const mm = 72 / 25.4, enc = new TextEncoder();
            const pages = [];
            // Page 1 – drawing (A4/A3 landscape)
            let [pw, ph] = PAPER[opts.paper] || PAPER.A3; [pw, ph] = [ph, pw];
            const W = pw * mm, H = ph * mm, margin = 10 * mm;
            const ctx = new PdfCtx(H); ctx.lineWidthScale = 0.5;
            const box = engine.drawingExtents(true) || engine.visibleWorldBox();
            ctx.out.push('q', '1 0 0 1 ' + f(margin) + ' ' + f(-margin - 14) + ' cm');
            engine.renderToContext(ctx, W - margin * 2, H - margin * 2 - 14, box, { theme: 'light', monochrome: !!opts.monochrome, transparent: true, lineweights: true });
            ctx.out.push('Q');
            const esc = s => String(s || '').replace(/[\\()]/g, m => '\\' + m).replace(/[^\x20-\x7E]/g, '?');
            const title = (x, y, size, text) => `BT /F1 ${f(size)} Tf 1 0 0 1 ${f(x)} ${f(y)} Tm 0 0 0 rg (${esc(text)}) Tj ET`;
            ctx.out.push(title(margin, H - margin + 2, 12, (opts.title || 'Drawing') + ' - markup report  ' + new Date().toLocaleDateString()));
            pages.push({ W, H, content: ctx.out.join('\n'), alpha: ctx.alphaStates, images: [] });
            // Photo pages – A4 portrait
            const PW = 210 * mm, PH = 297 * mm;
            const U = Core.Units;
            (opts.photos || []).forEach((p, i) => {
                const lines = [];
                lines.push(title(margin, PH - margin - 14, 16, `Photo ${p.num || i + 1}`));
                let y = PH - margin - 34;
                if (p.time) { lines.push(title(margin, y, 10, new Date(p.time).toLocaleString())); y -= 14; }
                lines.push(title(margin, y, 10, `Location: X ${U.length(p.x)}   Y ${U.length(p.y)}   Layer: ${p.layer}`)); y -= 18;
                String(p.note || '').split('\n').forEach(t => { for (let k = 0; k < Math.max(1, t.length); k += 90) { lines.push(title(margin, y, 11, t.slice(k, k + 90))); y -= 15; } });
                const imgs = [];
                if (p.image) {
                    const maxW = PW - margin * 2, maxH = y - margin - 10;
                    const k = Math.min(maxW / p.image.w, maxH / p.image.h);
                    const iw = p.image.w * k, ih = p.image.h * k;
                    lines.push(`q ${f(iw)} 0 0 ${f(ih)} ${f(margin)} ${f(y - 10 - ih)} cm /Im0 Do Q`);
                    imgs.push(p.image);
                }
                pages.push({ W: PW, H: PH, content: lines.join('\n'), alpha: new Set(), images: imgs });
            });
            return assemble(pages, opts.title || 'Markup report');
        },

        /** Pages drawn with a canvas-like context: list = [{W, H, draw(ctx)}] in points. */
        buildPages(list, title) {
            const pages = list.map(p => { const ctx = new PdfCtx(p.H); ctx.lineWidthScale = 1; p.draw(ctx); return { W: p.W, H: p.H, content: ctx.out.join('\n'), alpha: ctx.alphaStates, images: [] }; });
            return assemble(pages, title);
        }
    };

    global.PdfWriter = PdfWriter;
})(window);
