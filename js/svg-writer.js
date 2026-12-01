/**
 * SVG export – a Canvas2D-compatible recorder the renderer draws into; produces a
 * standalone vector SVG of the drawing (lines, arcs, fills, hatches, text).
 */
(function (global) {
    'use strict';
    const Core = global.CadCore, M = Core.M;
    const f = n => (Math.round(n * 100) / 100).toString();
    const xml = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

    class SvgPath {
        constructor() { this.d = []; }
        moveTo(x, y) { this.d.push(['M', x, y]); }
        lineTo(x, y) { this.d.push(['L', x, y]); }
        closePath() { this.d.push(['Z']); }
        rect(x, y, w, h) { this.d.push(['M', x, y], ['L', x + w, y], ['L', x + w, y + h], ['L', x, y + h], ['Z']); }
        arc(cx, cy, r, a1, a2, ccw) { this.d.push(['A', cx, cy, r, a1, a2, !!ccw]); }
    }

    class SvgCtx {
        constructor() {
            this.out = []; this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; this.path = new SvgPath();
            this.strokeStyle = '#000'; this.fillStyle = '#000'; this.lineWidth = 1; this.globalAlpha = 1; this.dash = [];
            this.font = '10px sans-serif'; this.textAlign = 'left'; this.textBaseline = 'alphabetic';
            this.clipN = 0; this.openGroups = 0; this._mc = document.createElement('canvas').getContext('2d');
        }
        createPath2D() { return new SvgPath(); }
        save() { this.stack.push({ m: this.m.slice(), s: this.strokeStyle, fs: this.fillStyle, w: this.lineWidth, a: this.globalAlpha, font: this.font, ta: this.textAlign, tb: this.textBaseline, d: this.dash, g: this.openGroups }); }
        restore() { const s = this.stack.pop(); if (!s) return; while (this.openGroups > s.g) { this.out.push('</g>'); this.openGroups--; } Object.assign(this, { m: s.m, strokeStyle: s.s, fillStyle: s.fs, lineWidth: s.w, globalAlpha: s.a, font: s.font, textAlign: s.ta, textBaseline: s.tb, dash: s.d }); }
        setTransform(a, b, c, d, e, g) { this.m = [a, b, c, d, e, g]; }
        transform(a, b, c, d, e, g) { this.m = M.mul(this.m, [a, b, c, d, e, g]); }
        translate(x, y) { this.m = M.mul(this.m, M.translate(x, y)); }
        rotate(a) { this.m = M.mul(this.m, M.rotate(a)); }
        scale(x, y) { this.m = M.mul(this.m, M.scale(x, y)); }
        setLineDash(d) { this.dash = d || []; }
        beginPath() { this.path = new SvgPath(); }
        moveTo(x, y) { this.path.moveTo(x, y); }
        lineTo(x, y) { this.path.lineTo(x, y); }
        closePath() { this.path.closePath(); }
        rect(x, y, w, h) { this.path.rect(x, y, w, h); }
        arc(cx, cy, r, a1, a2, ccw) { this.path.arc(cx, cy, r, a1, a2, ccw); }
        measureText(t) { this._mc.font = this.font; return this._mc.measureText(t); }
        fillRect(x, y, w, h) { const p = new SvgPath(); p.rect(x, y, w, h); this.fill(p); }
        strokeRect(x, y, w, h) { const p = new SvgPath(); p.rect(x, y, w, h); this.stroke(p); }
        clearRect() { } drawImage() { }

        P(x, y) { const p = M.apply(this.m, x, y); return f(p.x) + ' ' + f(p.y); }
        dstr(path) {
            const o = []; let started = false;
            for (const op of path.d) {
                if (op[0] === 'M') { o.push('M' + this.P(op[1], op[2])); started = true; }
                else if (op[0] === 'L') { o.push((started ? 'L' : 'M') + this.P(op[1], op[2])); started = true; }
                else if (op[0] === 'Z') o.push('Z');
                else {
                    const [, cx, cy, r, a1, a2in, ccw] = op;
                    let sweep = a2in - a1;
                    const full = Math.abs(sweep) >= Math.PI * 2 - 1e-9;
                    if (ccw) { while (sweep > 0) sweep -= Math.PI * 2; if (full) sweep = -Math.PI * 2; } else { while (sweep < 0) sweep += Math.PI * 2; if (full) sweep = Math.PI * 2; }
                    const n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 2))), d = sweep / n, k = 4 / 3 * Math.tan(d / 4);
                    const sx = cx + r * Math.cos(a1), sy = cy + r * Math.sin(a1);
                    o.push((started ? 'L' : 'M') + this.P(sx, sy)); started = true;
                    let a = a1;
                    for (let i = 0; i < n; i++) {
                        const b = a + d;
                        const p0 = { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) }, p3 = { x: cx + r * Math.cos(b), y: cy + r * Math.sin(b) };
                        o.push('C' + this.P(p0.x - k * r * Math.sin(a), p0.y + k * r * Math.cos(a)) + ' ' + this.P(p3.x + k * r * Math.sin(b), p3.y - k * r * Math.cos(b)) + ' ' + this.P(p3.x, p3.y));
                        a = b;
                    }
                }
            }
            return o.join('');
        }
        alpha() { return this.globalAlpha < 0.999 ? ` opacity="${f(this.globalAlpha)}"` : ''; }
        stroke(p) {
            const d = this.dstr(p || this.path); if (!d) return;
            const s = Math.sqrt(Math.abs(M.det(this.m))) || 1;
            this.out.push(`<path d="${d}" fill="none" stroke="${xml(this.strokeStyle)}" stroke-width="${f(Math.max(0.1, this.lineWidth * s))}"${this.dash.length ? ` stroke-dasharray="${this.dash.map(v => f(Math.max(0.01, v * s))).join(' ')}"` : ''} stroke-linecap="round" stroke-linejoin="round"${this.alpha()}/>`);
        }
        fill(p, rule) {
            if (typeof p === 'string') { rule = p; p = null; }
            const d = this.dstr(p || this.path); if (!d) return;
            this.out.push(`<path d="${d}" fill="${xml(this.fillStyle)}"${rule === 'evenodd' ? ' fill-rule="evenodd"' : ''}${this.alpha()}/>`);
        }
        clip(p, rule) {
            if (typeof p === 'string') { rule = p; p = null; }
            const id = 'c' + (++this.clipN);
            this.out.push(`<clipPath id="${id}"><path d="${this.dstr(p || this.path)}"${rule === 'evenodd' ? ' clip-rule="evenodd"' : ''}/></clipPath><g clip-path="url(#${id})">`);
            this.openGroups++;
        }
        fillText(text, x, y) {
            if (!text) return;
            const px = parseFloat(this.font) || 10;
            const anchor = this.textAlign === 'center' ? 'middle' : (this.textAlign === 'right' || this.textAlign === 'end') ? 'end' : 'start';
            const base = this.textBaseline === 'middle' ? 'central' : this.textBaseline === 'top' ? 'hanging' : 'alphabetic';
            const m = M.mul(this.m, M.translate(x, y));
            this.out.push(`<text transform="matrix(${m.map(f).join(' ')})" font-size="${f(px)}" font-family="Arial Narrow, Arial, sans-serif" text-anchor="${anchor}" dominant-baseline="${base}" fill="${xml(this.fillStyle)}"${this.alpha()}>${xml(text)}</text>`);
        }
    }

    const SvgWriter = {
        build(engine, opts = {}) {
            const box = opts.area === 'view' ? engine.visibleWorldBox() : (engine.drawingExtents(true) || engine.visibleWorldBox());
            const W = opts.width || 2000, ratio = (box.maxY - box.minY) / Math.max(1e-9, box.maxX - box.minX);
            const H = Math.max(50, Math.round(W * Math.max(0.1, Math.min(10, ratio))));
            const ctx = new SvgCtx();
            engine.renderToContext(ctx, W, H, box, { theme: opts.theme || 'light', transparent: true });
            while (ctx.openGroups-- > 0) ctx.out.push('</g>');
            const bg = opts.theme === 'dark' ? '#1B1D22' : '#FFFFFF';
            return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}"><rect width="100%" height="100%" fill="${bg}"/>\n${ctx.out.join('\n')}\n</svg>\n`;
        }
    };

    global.SvgWriter = SvgWriter;
})(window);
