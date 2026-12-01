/**
 * CadFonts – user font library for drawing text.
 *  • SHX shape fonts (AutoCAD-86 "shapes 1.0/1.1", "unifont 1.0", "bigfont 1.0") are parsed
 *    and drawn as vector strokes, exactly like AutoCAD.
 *  • TTF / OTF fonts are registered with the browser (FontFace) and used by name.
 * Fonts are imported by the user (e.g. copied from a PC's AutoCAD /Fonts folder) and kept
 * in app storage, so drawings that use romans.shx, txt.shx, arial.ttf … look right offline.
 */
(function (global) {
    'use strict';

    // 16 standard shape directions (unit vectors before length scaling)
    const DIRS = [[1, 0], [1, 0.5], [1, 1], [0.5, 1], [0, 1], [-0.5, 1], [-1, 1], [-1, 0.5],
        [-1, 0], [-1, -0.5], [-1, -1], [-0.5, -1], [0, -1], [0.5, -1], [1, -1], [1, -0.5]];
    const s8 = (b) => (b > 127 ? b - 256 : b);

    class ShxFont {
        constructor(name, buf) {
            this.name = name;
            const u8 = new Uint8Array(buf), dv = new DataView(buf);
            let hdrEnd = u8.indexOf(0x1A);
            if (hdrEnd < 0 || hdrEnd > 64) throw new Error('Not an SHX font');
            const sig = String.fromCharCode.apply(null, u8.subarray(0, hdrEnd)).trim();
            this.kind = /unifont/i.test(sig) ? 'unifont' : /bigfont/i.test(sig) ? 'bigfont' : 'shapes';
            this.defs = new Map();   // shape number → Uint8Array spec (name stripped)
            this.cache = new Map();  // shape number → { paths: [[x,y,...]], adv: [dx,dy] }
            this.above = 1; this.below = 0;
            let p = hdrEnd + 1;
            const stripName = (bytes) => { const z = bytes.indexOf(0); return z >= 0 ? bytes.subarray(z + 1) : bytes; };
            if (this.kind === 'unifont') {
                const n = dv.getUint32(p, true); p += 4;
                const infoLen = dv.getUint16(p, true); p += 2;
                const info = u8.subarray(p, p + infoLen); p += infoLen;
                const z = info.indexOf(0);
                if (z >= 0) { this.above = info[z + 1] || 1; this.below = info[z + 2] || 0; }
                for (let k = 0; k < n && p + 4 <= u8.length; k++) {
                    const num = dv.getUint16(p, true), len = dv.getUint16(p + 2, true); p += 4;
                    if (p + len > u8.length) break;
                    this.defs.set(num, stripName(u8.subarray(p, p + len))); p += len;
                }
            } else if (this.kind === 'bigfont') {
                /* const itemLen = */ dv.getUint16(p, true); p += 2;
                const n = dv.getUint16(p, true); p += 2;
                const nr = dv.getUint16(p, true); p += 2;
                p += nr * 4; // escape ranges
                for (let k = 0; k < n && p + 8 <= u8.length; k++) {
                    const num = dv.getUint16(p, true), len = dv.getUint16(p + 2, true), off = dv.getUint32(p + 4, true); p += 8;
                    if (!len || off + len > u8.length) continue;
                    const def = u8.subarray(off, off + len);
                    if (num === 0) { const z = def.indexOf(0); if (z >= 0) { let j = z + 1; while (j < def.length && !def[j]) j++; this.above = def[j] || 1; this.below = 0; } continue; }
                    this.defs.set(num, stripName(def));
                }
            } else {
                /* first, last */ p += 4;
                const n = dv.getUint16(p, true); p += 2;
                const index = [];
                for (let k = 0; k < n; k++) { index.push([dv.getUint16(p, true), dv.getUint16(p + 2, true)]); p += 4; }
                for (const [num, len] of index) {
                    const def = u8.subarray(p, p + len); p += len;
                    if (num === 0) { const z = def.indexOf(0); if (z >= 0) { this.above = def[z + 1] || 1; this.below = def[z + 2] || 0; } continue; }
                    this.defs.set(num, stripName(def));
                }
            }
        }

        has(code) { return this.defs.has(code); }

        /** Shape number for a character. Big fonts are numbered by their double-byte code page. */
        codeFor(ch) {
            const cp = ch.codePointAt(0);
            if (this.kind !== 'bigfont' || cp < 128) return cp;
            if (!this.rev) {
                this.rev = new Map();
                const n = this.name;
                const enc = /^(chineset|big5)/.test(n) ? 'big5' : /extfont|^@/.test(n) ? 'shift_jis' : /^wh(g|t)/.test(n) ? 'euc-kr' : 'gbk';
                let dec; try { dec = new TextDecoder(enc); } catch (e) { return -1; }
                for (const num of this.defs.keys()) {
                    if (num < 0x100) continue;
                    const c = dec.decode(Uint8Array.of(num >> 8, num & 255));
                    if (c && c.length === 1 && c !== '�' && !this.rev.has(c)) this.rev.set(c, num);
                }
            }
            const v = this.rev.get(ch);
            return v === undefined ? -1 : v;
        }

        /** Strokes of a shape in font units: { paths: [[x0,y0,x1,y1…]…], adv: [dx,dy] }. */
        glyph(code) {
            let g = this.cache.get(code);
            if (g !== undefined) return g;
            g = this.defs.has(code) ? this.build(code) : null;
            this.cache.set(code, g);
            return g;
        }

        build(code) {
            const paths = [];
            let x = 0, y = 0, pen = true, scale = 1, cur = null;
            const stack = [];
            const move = (nx, ny) => {
                if (pen) {
                    if (!cur) { cur = [x, y]; paths.push(cur); }
                    cur.push(nx, ny);
                } else cur = null;
                x = nx; y = ny;
            };
            const arcTo = (cx, cy, r, a0, sweep) => { // radians, sweep signed
                const steps = Math.max(2, Math.ceil(Math.abs(sweep) / (Math.PI / 12)));
                for (let i = 1; i <= steps; i++) { const a = a0 + sweep * i / steps; move(cx + r * Math.cos(a), cy + r * Math.sin(a)); }
            };
            const bulgeTo = (dx, dy, bulge) => {
                if (!bulge) { move(x + dx, y + dy); return; }
                const b = bulge / 127, chord = Math.hypot(dx, dy);
                if (!chord) return;
                const sweep = 4 * Math.atan(b), r = chord / (2 * Math.sin(Math.abs(sweep) / 2));
                const mx = x + dx / 2, my = y + dy / 2, nx = -dy / chord, ny = dx / chord;
                const sag = r - Math.abs(b) * chord / 2; // distance centre → chord
                const sgn = b > 0 ? 1 : -1;
                const cx = mx + nx * sag * sgn, cy = my + ny * sag * sgn;
                arcTo(cx, cy, r, Math.atan2(y - cy, x - cx), sweep);
            };
            const run = (bytes, depth) => {
                let i = 0, skip = false;
                const next = () => bytes[i++];
                while (i < bytes.length) {
                    const op = next();
                    const doIt = !skip; skip = false;
                    if (op === 0) break;
                    if (op > 0x0E) {           // vector: length (high nibble) × direction (low nibble)
                        const len = (op >> 4) * scale, d = DIRS[op & 15];
                        if (doIt) move(x + d[0] * len, y + d[1] * len);
                        continue;
                    }
                    switch (op) {
                        case 1: if (doIt) pen = true; break;
                        case 2: if (doIt) { pen = false; cur = null; } break;
                        case 3: { const v = next(); if (doIt && v) scale /= v; break; }
                        case 4: { const v = next(); if (doIt) scale *= v; break; }
                        case 5: if (doIt) stack.push([x, y]); break;
                        case 6: if (doIt && stack.length) { const q = stack.pop(); x = q[0]; y = q[1]; cur = null; } break;
                        case 7: {
                            let num;
                            if (this.kind === 'unifont') { num = (next() << 8) | next(); }
                            else if (this.kind === 'bigfont') {
                                num = next();
                                if (num === 0) { num = (next() << 8) | next(); i += 4; } // extended: origin + size (approximate)
                            } else num = next();
                            if (doIt && depth < 8 && this.defs.has(num)) { const sp = pen; run(this.defs.get(num), depth + 1); pen = sp; }
                            break;
                        }
                        case 8: { const dx = s8(next()) * scale, dy = s8(next()) * scale; if (doIt) move(x + dx, y + dy); break; }
                        case 9: {
                            for (;;) {
                                const dx = s8(next()), dy = s8(next());
                                if (!dx && !dy) break;
                                if (doIt) move(x + dx * scale, y + dy * scale);
                                if (i >= bytes.length) break;
                            }
                            break;
                        }
                        case 10: { // octant arc
                            const r = next() * scale, b = s8(next());
                            if (!doIt) break;
                            const s0 = (Math.abs(b) >> 4) & 7; let n = Math.abs(b) & 7; if (!n) n = 8;
                            const dir = b < 0 ? -1 : 1, a0 = s0 * Math.PI / 4;
                            const cx = x - r * Math.cos(a0), cy = y - r * Math.sin(a0);
                            arcTo(cx, cy, r, a0, dir * n * Math.PI / 4);
                            break;
                        }
                        case 11: { // fractional arc
                            const so = next(), eo = next(), rh = next(), rl = next(), b = s8(next());
                            if (!doIt) break;
                            const r = (rh * 256 + rl) * scale;
                            const s0 = (Math.abs(b) >> 4) & 7; let n = Math.abs(b) & 7; if (!n) n = 8;
                            const dir = b < 0 ? -1 : 1, oct = Math.PI / 4;
                            const a0 = s0 * oct + dir * (so / 256) * oct;
                            let sweep = n * oct - (so / 256) * oct; if (eo) sweep -= (1 - eo / 256) * oct;
                            const cx = x - r * Math.cos(a0), cy = y - r * Math.sin(a0);
                            arcTo(cx, cy, r, a0, dir * Math.max(0, sweep));
                            break;
                        }
                        case 12: { const dx = s8(next()) * scale, dy = s8(next()) * scale, bu = s8(next()); if (doIt) bulgeTo(dx, dy, bu); break; }
                        case 13: {
                            for (;;) {
                                const dx = s8(next()), dy = s8(next());
                                if (!dx && !dy) break;
                                const bu = s8(next());
                                if (doIt) bulgeTo(dx * scale, dy * scale, bu);
                                if (i >= bytes.length) break;
                            }
                            break;
                        }
                        case 14: skip = true; break; // next command is for vertical text only
                    }
                }
            };
            try { run(this.defs.get(code), 0); } catch (e) { /* malformed shape – keep what we have */ }
            return { paths: paths.filter(p => p.length >= 4).map(p => Float32Array.from(p)), adv: [x, y] };
        }
    }

    /**
     * Built-in stroke font (Hershey data) with the same interface as ShxFont. Used when a drawing
     * names an SHX font that isn't installed, so text keeps its CAD look instead of a system font.
     * Metrics match romans.shx: cap height 21, descender 7.
     */
    class HersheyFont {
        constructor(name, data) {
            this.name = name; this.kind = 'builtin'; this.above = 21; this.below = 7;
            this.data = data; this.cache = new Map();
        }
        has(code) { return (code >= 33 && code < 33 + this.data.length) || code === 32 || HersheyFont.EXTRA[code] !== undefined; }
        codeFor(ch) { return ch.codePointAt(0); }
        glyph(code) {
            let g = this.cache.get(code);
            if (g !== undefined) return g;
            g = null;
            if (code === 32) g = { paths: [], adv: [12, 0] };
            else if (code >= 33 && code < 33 + this.data.length) {
                const [o, d] = this.data[code - 33];
                const paths = [];
                for (const part of String(d).split('M')) {
                    const nums = part.replace(/L/g, ' ').trim().split(/[\s,]+/).filter(Boolean).map(Number);
                    if (nums.length < 4) continue;
                    const arr = new Float32Array(nums.length);
                    for (let i = 0; i < nums.length; i += 2) { arr[i] = nums[i]; arr[i + 1] = 22 - nums[i + 1]; }
                    paths.push(arr);
                }
                g = { paths, adv: [o * 2, 0] };
            } else if (HersheyFont.EXTRA[code]) g = HersheyFont.EXTRA[code]();
            this.cache.set(code, g);
            return g;
        }
    }
    const ring = (cx, cy, r, n) => { const a = new Float32Array((n + 1) * 2); for (let i = 0; i <= n; i++) { a[i * 2] = cx + r * Math.cos(i / n * Math.PI * 2); a[i * 2 + 1] = cy + r * Math.sin(i / n * Math.PI * 2); } return a; };
    HersheyFont.EXTRA = {
        0x00B0: () => ({ paths: [ring(5, 18, 3, 16)], adv: [10, 0] }),                                            // °
        0x00B1: () => ({ paths: [Float32Array.of(9, 18, 9, 6), Float32Array.of(3, 12, 15, 12), Float32Array.of(3, 3, 15, 3)], adv: [18, 0] }), // ±
        0x00D8: () => ({ paths: [ring(10, 10.5, 8, 28), Float32Array.of(3, 1, 17, 20)], adv: [20, 0] }),          // Ø
        0x2205: () => ({ paths: [ring(10, 10.5, 8, 28), Float32Array.of(3, 1, 17, 20)], adv: [20, 0] }),
        0x2300: () => ({ paths: [ring(10, 10.5, 8, 28), Float32Array.of(3, 1, 17, 20)], adv: [20, 0] }),
        0x00B2: () => ({ paths: [Float32Array.of(3, 19, 5, 21, 8, 21, 10, 19, 10, 17, 3, 12, 10, 12)], adv: [13, 0] }), // ²
        0x00B3: () => ({ paths: [Float32Array.of(3, 21, 10, 21, 6, 17, 9, 17, 10, 15, 10, 13, 8, 12, 4, 12, 3, 13)], adv: [13, 0] }) // ³
    };

    // AutoCAD special characters inside classic SHX fonts
    const SPECIAL = { 0x00B0: [127, 0x00B0], 0x00B1: [128, 0x00B1], 0x00D8: [129, 0x2205, 0x00D8], 0x2300: [129, 0x2205] };

    const CadFonts = {
        shx: new Map(),   // lower-case base name → ShxFont
        ttf: new Map(),   // lower-case base name → CSS family
        store: null,      // { get(key), set(key, value), del(key) } supplied by the app
        onChange: null,

        base(name) { return String(name || '').split(/[\\/]/).pop().toLowerCase().replace(/\.(shx|ttf|otf|ttc)$/, ''); },

        async init(store) {
            this.store = store;
            const list = (await store.get('fonts-index')) || [];
            for (const f of list) {
                try { const buf = await store.get('font:' + f.name); if (buf) await this.register(f.name, buf); }
                catch (e) { console.warn('font', f.name, e); }
            }
        },

        async register(fileName, buf) {
            const lower = fileName.toLowerCase(), key = this.base(fileName);
            if (/\.shx$/.test(lower)) { this.shx.set(key, new ShxFont(key, buf)); return 'shx'; }
            if (/\.(ttf|otf)$/.test(lower)) {
                const family = 'cadf_' + key.replace(/[^a-z0-9]/g, '_');
                const face = new FontFace(family, buf);
                await face.load();
                document.fonts.add(face);
                this.ttf.set(key, family);
                return 'ttf';
            }
            throw new Error('Unsupported font type');
        },

        /** Import File objects chosen by the user; returns { added: [...], failed: [...] }. */
        async importFiles(files) {
            const added = [], failed = [];
            const list = (this.store && (await this.store.get('fonts-index'))) || [];
            for (const file of files) {
                try {
                    const buf = await file.arrayBuffer();
                    const kind = await this.register(file.name, buf);
                    if (this.store) {
                        await this.store.set('font:' + file.name, buf);
                        const i = list.findIndex(f => f.name.toLowerCase() === file.name.toLowerCase());
                        const rec = { name: file.name, kind, size: buf.byteLength };
                        if (i >= 0) list[i] = rec; else list.push(rec);
                    }
                    added.push(file.name);
                } catch (e) { failed.push(file.name); }
            }
            if (this.store) await this.store.set('fonts-index', list);
            if (added.length && this.onChange) this.onChange();
            return { added, failed };
        },

        async remove(name) {
            const key = this.base(name);
            this.shx.delete(key); this.ttf.delete(key);
            if (this.store) {
                await this.store.del('font:' + name);
                const list = ((await this.store.get('fonts-index')) || []).filter(f => f.name !== name);
                await this.store.set('fonts-index', list);
            }
            if (this.onChange) this.onChange();
        },

        async list() { return (this.store && (await this.store.get('fonts-index'))) || []; },

        /** Font for a text style: { shx, big } for SHX (installed or built-in stroke font), { family } / { css } for TrueType. */
        resolve(style) {
            if (!style) return null;
            const raw = String(style.font || 'txt'), key = this.base(raw);
            const big = style.bigFont ? this.shx.get(this.base(style.bigFont)) || null : null;
            if (this.shx.has(key)) return { shx: this.shx.get(key), big };
            if (this.ttf.has(key)) return { family: this.ttf.get(key) };
            const isTtf = /\.(ttf|otf|ttc)$/i.test(raw);
            if (isTtf) {
                // not installed: closest font on the device, never a condensed fallback
                if (/isocp|isoct|^iso|simplex|romans|txt/.test(key)) { const b = this.builtin('futural'); if (b) return { shx: b, big }; }
                return { css: this.cssFor(key) };
            }
            const b = this.builtin(this.builtinFor(key));
            return b ? { shx: b, big } : null;
        },

        builtinFor(key) {
            if (/greek/.test(key)) return 'greek';
            if (/cyril/.test(key)) return 'cyrillic';
            if (/script/.test(key)) return 'scripts';
            if (/gothic/.test(key)) return 'gothiceng';
            if (/romant|romanc|complex|italic|times/.test(key)) return 'timesr';
            if (/romand|bold|duplex/.test(key)) return 'futuram';
            return 'futural'; // txt, romans, simplex, isocp, monotxt, …
        },
        builtin(name) {
            if (!global.HersheyFonts || !global.HersheyFonts[name]) return null;
            this._builtin = this._builtin || {};
            return this._builtin[name] || (this._builtin[name] = new HersheyFont(name, global.HersheyFonts[name]));
        },
        cssFor(key) {
            if (/times|roman|serif|dutch|georgia|garamond|book|cambria|batang|song|mincho/.test(key)) return '"Times New Roman","Noto Serif",serif';
            if (/cour|mono|consol|lucida ?con/.test(key)) return '"Courier New","Roboto Mono",monospace';
            if (/narrow|condensed|arialn/.test(key)) return '"Arial Narrow","Roboto Condensed",sans-serif-condensed,sans-serif';
            if (/black|bold|impact/.test(key)) return '"Arial Black",Roboto,sans-serif';
            return 'Arial,Roboto,"Helvetica Neue",sans-serif';
        },

        /** Glyph for a character from the main SHX font or its big font; null if neither has it. */
        glyphFor(f, ch) {
            const code = ch.codePointAt(0);
            const tries = [code].concat(SPECIAL[code] || []);
            for (const c of tries) if (f.shx.has(c)) return { g: f.shx.glyph(c), font: f.shx };
            if (f.big) { const bc = f.big.codeFor(ch); if (bc >= 0 && f.big.has(bc)) return { g: f.big.glyph(bc), font: f.big }; }
            if (f.shx.kind === 'bigfont') { const bc = f.shx.codeFor(ch); if (bc >= 0 && f.shx.has(bc)) return { g: f.shx.glyph(bc), font: f.shx }; }
            return null;
        },

        /** Width of a string in units of the main font's cap height (above = 1). */
        measure(f, str) {
            let w = 0;
            for (const ch of str) {
                const r = this.glyphFor(f, ch);
                if (r && r.g) w += r.g.adv[0] / r.font.above;
                else w += 0.6;
            }
            return w;
        },

        /** True when every visible character of str can be drawn with this SHX font. */
        covers(f, str) {
            for (const ch of str) { if (ch === ' ') continue; const r = this.glyphFor(f, ch); if (!r || !r.g) return false; }
            return true;
        }
    };

    global.ShxFont = ShxFont;
    global.HersheyFont = HersheyFont;
    global.CadFonts = CadFonts;
})(window);
