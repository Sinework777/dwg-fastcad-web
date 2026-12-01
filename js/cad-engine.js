/**
 * CadEngine – viewport, renderer, hit-testing, object snaps, grips and touch gestures.
 *
 * Rendering composes affine matrices in JS (double precision) so drawings with large
 * coordinates (survey / site plans) stay stable, and block references (INSERT) are
 * drawn by recursion with ByLayer / ByBlock / layer-0 inheritance like AutoCAD.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;
    const M = Core.M;
    const FONT = '"Arial Narrow","Roboto Condensed","sans-serif-condensed","Helvetica Neue",Arial,sans-serif';
    const FONT_RATIO = 1.38;   // canvas font size / AutoCAD cap height
    const MAX_DEPTH = 10;

    // Metric (acadiso.lin) patterns; divided by 25.4 for imperial drawings.
    const BUILTIN_LT = {
        DASHED: [12.7, -6.35], DASHED2: [6.35, -3.175], DASHEDX2: [25.4, -12.7],
        HIDDEN: [6.35, -3.175], HIDDEN2: [3.175, -1.5875], HIDDENX2: [12.7, -6.35],
        CENTER: [31.75, -6.35, 6.35, -6.35], CENTER2: [19.05, -3.175, 3.175, -3.175], CENTERX2: [63.5, -12.7, 12.7, -12.7],
        PHANTOM: [31.75, -6.35, 6.35, -6.35, 6.35, -6.35], PHANTOM2: [15.875, -3.175, 3.175, -3.175, 3.175, -3.175],
        DOT: [0, -6.35], DOTTED: [0, -6.35], DOT2: [0, -3.175],
        DASHDOT: [12.7, -6.35, 0, -6.35], DASHDOT2: [6.35, -3.175, 0, -3.175],
        BORDER: [12.7, -6.35, 12.7, -6.35, 0, -6.35], DIVIDE: [12.7, -6.35, 0, -6.35, 0, -6.35]
    };

    const SNAP_PRIORITY = { ENDPOINT: 1, INTERSECTION: 1, NODE: 1, INSERTION: 2, MIDPOINT: 2, CENTER: 3, QUADRANT: 3, PERPENDICULAR: 4, NEAREST: 9 };

    class CadEngine {
        constructor(canvas, options = {}) {
            this.canvas = canvas;
            this.ctx = canvas.getContext('2d');
            this.drawing = Core.emptyDrawing();
            this.panX = 0; this.panY = 0; this.zoom = 1;
            this.dpr = Math.min(window.devicePixelRatio || 1, 3);

            this.showGrid = false; this.snapEnabled = true; this.orthoEnabled = false;
            this.polarEnabled = false; this.polarAngle = 15;
            this.showLineweights = false; this.theme = 'dark';
            this.snapModes = { ENDPOINT: true, MIDPOINT: true, CENTER: true, QUADRANT: true, INTERSECTION: true, PERPENDICULAR: true, NEAREST: false, NODE: true, INSERTION: true };
            this.space = 'model';
            this.snapTolerance = 14;
            this.activeSnapPoint = null;
            this.snapFrom = null;
            this.crosshairPos = { x: -100, y: -100, worldX: 0, worldY: 0 };
            this.showCrosshair = false;
            this.selectedEntities = new Set();
            this.isSelecting = false; this.selRectStart = null; this.selRectEnd = null;
            this.viewHistory = [];
            this.loupe = null;

            this.focusLayers = null;
            this.dimUnfocused = true;
            this.compareMode = 'diff'; // 'diff' | 'split' | 'blink'
            this.compareSplitPos = 0.5;
            this.compareBlinkPhase = 0;

            this.onCoordChange = options.onCoordChange || null;
            this.onViewChange = options.onViewChange || null;
            this.onLongPress = options.onLongPress || null;

            this._bb = new WeakMap(); this._geo = new WeakMap(); this._blockBB = new Map();
            this._measure = new Map();
            this._raf = 0; this._lastRenderMs = 0; this._snapCanvas = null; this._snapView = null; this._interacting = false; this._settleTimer = 0;

            this.pointers = new Map();
            this.gesture = null;
            this.lastTap = null;

            this.initCanvasSize();
            this.bindEvents();
        }

        // ── Setup ────────────────────────────────────────────────────────
        initCanvasSize() {
            const rect = this.canvas.parentElement.getBoundingClientRect();
            const w = Math.max(1, rect.width), h = Math.max(1, rect.height);
            const oldW = this.width, oldH = this.height;
            this.width = w; this.height = h;
            this.canvas.width = Math.round(w * this.dpr); this.canvas.height = Math.round(h * this.dpr);
            this.canvas.style.width = w + 'px'; this.canvas.style.height = h + 'px';
            if (oldW) { this.panX += (w - oldW) / 2; this.panY += (h - oldH) / 2; }
            else { this.panX = w / 2; this.panY = h / 2; }
        }

        resize() { this.initCanvasSize(); this.renderNow(); }

        setDrawing(drawing) {
            this._lastFit = null; this._fontCache = null;
            this.drawing = drawing;
            if (!this.drawing.blocks) this.drawing.blocks = {};
            if (!this.drawing.linetypes) this.drawing.linetypes = {};
            if (!this.drawing.header) this.drawing.header = {};
            this.selectedEntities.clear();
            this.invalidate();
            const hasModel = drawing.entities.some(e => !e.space || e.space === 'model');
            const hasPaper = drawing.entities.some(e => e.space === 'paper');
            const lays = this.layoutList();
            this.space = (!hasModel && lays.length) ? lays[0].space : 'model';
            this.viewHistory = [];
            // Open at the view the drawing was saved with (like AutoCAD / FastView); otherwise fit.
            const sv = this.savedView();
            if (sv) this.zoomToBox(sv.minX, sv.minY, sv.maxX, sv.maxY, 0, true);
            else this.zoomExtents(true);
        }

        /** The drawing's saved model-space view (VPORT *ACTIVE) when it is sensible, else null. */
        savedView() {
            const v = this.drawing.header && this.drawing.header.view;
            if (!v || !(v.h > 0) || this.space !== 'model' || !isFinite(v.cx) || !isFinite(v.cy)) return null;
            const asp = v.aspect > 0 ? v.aspect : (this.width / Math.max(1, this.height));
            const w = v.h * asp;
            const box = { minX: v.cx - w / 2, maxX: v.cx + w / 2, minY: v.cy - v.h / 2, maxY: v.cy + v.h / 2 };
            const f = this.drawingExtents(false);
            if (!f) return null;
            const fw = Math.max(f.maxX - f.minX, f.maxY - f.minY, 1e-9);
            if (box.maxX < f.minX || box.minX > f.maxX || box.maxY < f.minY || box.minY > f.maxY) return null; // looks at empty space
            if (v.h > fw * 50 || v.h < fw * 1e-7) return null;
            // must show a reasonable part of the drawing
            let inside = 0, n = 0;
            for (const e of this.drawing.entities) { if (!this.inSpace(e)) continue; const b = this.getEntityBBox(e); if (!b || b.infinite) continue; n++; const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2; if (cx >= box.minX && cx <= box.maxX && cy >= box.minY && cy <= box.maxY) inside++; if (n > 4000) break; }
            if (!n || inside < Math.min(20, n * 0.2)) return null;
            return box;
        }

        /** Layout tabs that contain something: [{name, space}] ('paper' = active layout, 'paper:<block>' = others). */
        layoutList() {
            const used = new Set(); for (const e of this.drawing.entities) if (e.space && e.space !== 'model') used.add(e.space);
            const list = (this.drawing.layouts || []).filter(l => used.has(l.space));
            used.forEach(s => { if (!list.some(l => l.space === s)) list.push({ name: s === 'paper' ? 'Layout' : s.slice(6).replace(/^\*/, ''), space: s }); });
            return list;
        }
        /** Every layout the drawing defines, for the tabs: those with nothing on them too ({ empty: true }), as AutoCAD shows them. */
        layoutTabs() {
            const full = this.layoutList(), out = [];
            for (const l of this.drawing.layouts || []) { if (!l || !l.space || l.space === 'model') continue; const hit = full.find(q => q.space === l.space); out.push(hit || { name: l.name || 'Layout', space: l.space, empty: true }); }
            for (const l of full) if (!out.includes(l)) out.push(l);
            return out;
        }
        hasPaperSpace() { return this.layoutList().length > 0; }
        spaceName() { if (this.space === 'model') return 'Model'; const l = this.layoutList().find(x => x.space === this.space); return l ? l.name : 'Layout'; }

        setSpace(space) { this.space = space; this.selectedEntities.clear(); this._lastFit = null; this.zoomExtents(true); }

        invalidate(ent) {
            this._idxVer = (this._idxVer || 0) + 1;
            if (ent) { this._bb.delete(ent); this._geo.delete(ent); delete ent._wrap; }
            else { this._bb = new WeakMap(); this._geo = new WeakMap(); this._blockBB.clear(); this._idx = new WeakMap(); this._fontCache = null; this._richCache = null; }
            this.render();
        }

        // ── View transforms ──────────────────────────────────────────────
        viewMatrix() { return [this.zoom, 0, 0, -this.zoom, this.panX, this.panY]; }
        worldToScreen(wx, wy) { return { x: this.panX + wx * this.zoom, y: this.panY - wy * this.zoom }; }
        screenToWorld(sx, sy) { return { x: (sx - this.panX) / this.zoom, y: (this.panY - sy) / this.zoom }; }

        pushViewState() {
            const last = this.viewHistory[this.viewHistory.length - 1];
            if (last && last.zoom === this.zoom && last.panX === this.panX && last.panY === this.panY) return;
            this.viewHistory.push({ panX: this.panX, panY: this.panY, zoom: this.zoom });
            if (this.viewHistory.length > 30) this.viewHistory.shift();
        }

        zoomPrevious() {
            const v = this.viewHistory.pop();
            if (v) { this.panX = v.panX; this.panY = v.panY; this.zoom = v.zoom; this.viewChanged(); this.renderNow(); }
        }

        /** robust = ignore a small number of far-away stray objects (common in real drawings). */
        drawingExtents(robust) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            const boxes = [];
            for (const ent of this.drawing.entities) {
                if (!this.inSpace(ent) || ent.type === 'XLINE' || ent.type === 'RAY') continue;
                if (!this.isLayerOn(ent.layer)) continue;
                const b = this.getEntityBBox(ent);
                if (!b || !isFinite(b.minX) || !isFinite(b.maxX)) continue;
                boxes.push(b);
                if (b.minX < minX) minX = b.minX; if (b.minY < minY) minY = b.minY;
                if (b.maxX > maxX) maxX = b.maxX; if (b.maxY > maxY) maxY = b.maxY;
            }
            if (minX === Infinity) return null;
            const full = { minX, minY, maxX, maxY };
            if (!robust || boxes.length < 50) return full;
            const pct = (arr, p) => arr[Math.min(arr.length - 1, Math.max(0, Math.floor(arr.length * p)))];
            const cx = boxes.map(b => (b.minX + b.maxX) / 2).sort((a, b) => a - b), cy = boxes.map(b => (b.minY + b.maxY) / 2).sort((a, b) => a - b);
            const lx = pct(cx, 0.1), hx = pct(cx, 0.9), ly = pct(cy, 0.1), hy = pct(cy, 0.9);
            const span = Math.max(hx - lx, hy - ly, 1e-9);
            const core = { minX: lx - span * 2, maxX: hx + span * 2, minY: ly - span * 2, maxY: hy + span * 2 };
            let r = null, dropped = 0;
            for (const b of boxes) {
                const mx = (b.minX + b.maxX) / 2, my = (b.minY + b.maxY) / 2;
                if (mx < core.minX || mx > core.maxX || my < core.minY || my > core.maxY) { dropped++; continue; }
                r = r ? { minX: Math.min(r.minX, b.minX), minY: Math.min(r.minY, b.minY), maxX: Math.max(r.maxX, b.maxX), maxY: Math.max(r.maxY, b.maxY) } : { ...b };
            }
            if (!r || dropped > boxes.length * 0.1) return full;
            const fw = full.maxX - full.minX, fh = full.maxY - full.minY, rw = r.maxX - r.minX, rh = r.maxY - r.minY;
            if (fw < rw * 4 && fh < rh * 4) return full;
            r.outliers = dropped;
            return r;
        }

        zoomExtents(noHistory) {
            if (!noHistory) this.pushViewState();
            // First fit ignores stray far-away objects; fitting again while already there includes everything.
            let e = this.drawingExtents(true);
            if (e && e.outliers && this._lastFit && this._lastFit.zoom === this.zoom && this._lastFit.panX === this.panX && this._lastFit.panY === this.panY) e = this.drawingExtents(false);
            else if (e && e.outliers && window.UI && !noHistory) UI.toast(`${e.outliers} far-away object(s) left out – tap Fit again to include them`);
            this._fitPending = true;
            if (!e) { this.zoom = 1; this.panX = this.width / 2; this.panY = this.height / 2; this.viewChanged(); this.renderNow(); return; }
            this.zoomToBox(e.minX, e.minY, e.maxX, e.maxY, 0.06, true);
            this._lastFit = { zoom: this.zoom, panX: this.panX, panY: this.panY };
        }

        zoomToBox(minX, minY, maxX, maxY, marginFrac = 0.08, noHistory) {
            if (!noHistory) this.pushViewState();
            const w = Math.max(maxX - minX, 1e-6), h = Math.max(maxY - minY, 1e-6);
            const avW = this.width * (1 - marginFrac * 2), avH = this.height * (1 - marginFrac * 2);
            this.zoom = Math.min(avW / w, avH / h);
            if (!isFinite(this.zoom) || this.zoom <= 0) this.zoom = 1;
            this.panX = this.width / 2 - ((minX + maxX) / 2) * this.zoom;
            this.panY = this.height / 2 + ((minY + maxY) / 2) * this.zoom;
            this.viewChanged();
            this.renderNow();
        }

        zoomToEntity(ent) {
            const b = this.getEntityBBox(ent);
            if (!b) return;
            const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.6 + 1e-3;
            this.zoomToBox(b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad);
        }

        zoomAtScreenPoint(sx, sy, factor) {
            const before = this.screenToWorld(sx, sy);
            this.zoom = Math.max(1e-9, Math.min(1e9, this.zoom * factor));
            this.panX = sx - before.x * this.zoom;
            this.panY = sy + before.y * this.zoom;
            this.viewChanged();
            this.renderInteractive();
        }

        zoomBy(factor) { this.pushViewState(); this.zoomAtScreenPoint(this.width / 2, this.height / 2, factor); this.settle(); }

        viewChanged() { if (this.onViewChange) this.onViewChange(); }

        // ── Visibility & style resolution ────────────────────────────────
        inSpace(ent) { return (ent.space || 'model') === this.space; }

        isLayerOn(name) {
            const L = this.drawing.layers[name];
            if (L && (L.visible === false || L.frozen)) return false;
            if (this.focusLayers && !this.dimUnfocused) {
                return this.focusLayers.has(name);
            }
            return true;
        }

        setLayerFocus(layersOrName, dim = true) {
            if (!layersOrName) {
                this.focusLayers = null;
                this.dimUnfocused = false;
            } else if (typeof layersOrName === 'string') {
                this.focusLayers = new Set([layersOrName]);
                this.dimUnfocused = dim;
            } else if (Array.isArray(layersOrName) || layersOrName instanceof Set) {
                this.focusLayers = new Set(layersOrName);
                this.dimUnfocused = dim;
            }
            this.invalidate();
            this.render();
        }

        clearLayerFocus() {
            this.setLayerFocus(null);
        }

        isLight() { return this.theme === 'light'; }

        adjustColor(c) {
            if (!c) return this.isLight() ? '#000000' : '#FFFFFF';
            const u = c.length === 7 ? c.toUpperCase() : c;
            if (this.isLight()) { if (u === '#FFFFFF') return '#000000'; }
            else if (u === '#000000') return '#FFFFFF';
            return c;
        }

        resolveStyle(ent, rc) {
            const layerName = (rc && ent.layer === '0' && rc.layer) ? rc.layer : ent.layer;
            const L = this.drawing.layers[layerName] || {};
            let color = ent.color;
            if (color === null || color === undefined) color = L.color || '#FFFFFF';
            else if (color === 'BYBLOCK') color = (rc && rc.color) || '#FFFFFF';
            let lt = ent.linetype;
            if (lt === null || lt === undefined) lt = L.linetype || 'CONTINUOUS';
            else if (lt === 'BYBLOCK') lt = (rc && rc.lt) || 'CONTINUOUS';
            let lw = ent.lineweight;
            if (lw === null || lw === undefined) lw = (L.lineweight !== undefined && L.lineweight !== null) ? L.lineweight : (rc && rc.lw) || null;
            return { layer: layerName, color, lt: String(lt).toUpperCase(), lw };
        }

        linePattern(ltName, scalePx, ent) {
            if (!ltName || ltName === 'CONTINUOUS' || ltName === 'BYLAYER') return null;
            const def = this.drawing.linetypes && this.drawing.linetypes[ltName];
            let pat = def && def.pattern && def.pattern.length ? def.pattern : null;
            if (!pat) {
                const b = BUILTIN_LT[ltName] || BUILTIN_LT[ltName.replace(/[^A-Z]/g, '')];
                if (!b) return null;
                const imperial = [1, 2].includes(this.drawing.header.insunits) || (this.drawing.header.insunits === 0 && this.drawing.header.measurement === 0);
                pat = imperial ? b.map(v => v / 25.4) : b;
            }
            const k = scalePx * (this.drawing.header.ltscale || 1) * (ent.ltscale || 1);
            let total = 0;
            const out = [];
            for (const v of pat) {
                const isGap = v < 0;
                const len = v === 0 ? 0.6 : Math.abs(v) * k;
                total += len;
                if (out.length % 2 === (isGap ? 0 : 1)) { // wrong slot → merge
                    if (out.length) out[out.length - 1] += len; else out.push(0.0001, len);
                } else out.push(len);
            }
            if (total < 5 || total > 20000) return null;
            if (out.length % 2 === 1) out.push(0.0001);
            return out;
        }

        // ── Bounding boxes & tessellated geometry ────────────────────────
        textWidth100(str) {
            let w = this._measure.get(str);
            if (w === undefined) {
                const ctx = this.ctx;
                ctx.save(); ctx.font = '100px ' + FONT; w = ctx.measureText(str).width; ctx.restore();
                if (this._measure.size > 20000) this._measure.clear();
                this._measure.set(str, w);
            }
            return w;
        }

        textWorldWidth(str, h, wf, ent) {
            if (ent) { const f = this.textFont(ent); if (f && f.shx && global.CadFonts.covers(f, str)) return global.CadFonts.measure(f, str) * h * (wf || 1); }
            return this.textWidth100(str) / 100 * h * FONT_RATIO * (wf || 1);
        }

        mtextLines(ent) {
            if (ent._wrap && ent._wrap.src === ent.text && ent._wrap.w === ent.width && ent._wrap.h === ent.height) return ent._wrap.lines;
            const h = ent.height || 2.5, wf = ent.widthFactor || 1;
            const raw = String(ent.text || '').split('\n');
            const lines = [];
            const boxW = ent.width > h * 2 ? ent.width : 0;
            for (const para of raw) {
                // AutoCAD sized the box for its own font; only wrap text clearly longer than it
                const maxW = boxW && this.textWorldWidth(para, h, wf, ent) > boxW * 1.35 ? boxW * 1.12 : 0;
                if (!maxW) { lines.push(para); continue; }
                const words = para.split(' ');
                let cur = '';
                for (const w of words) {
                    const t = cur ? cur + ' ' + w : w;
                    if (cur && this.textWorldWidth(t, h, wf, ent) > maxW) { lines.push(cur); cur = w; }
                    else cur = t;
                }
                lines.push(cur);
            }
            Object.defineProperty(ent, '_wrap', { value: { src: ent.text, w: ent.width, h: ent.height, lines }, writable: true, configurable: true, enumerable: false });
            return lines;
        }

        /** Corners of a TEXT / MTEXT box in world coordinates. */
        textCorners(ent) {
            const h = ent.height || 2.5, wf = ent.widthFactor || 1;
            let w, x0, y0, totalH;
            if (ent.type === 'MTEXT' && ent.rich) {
                const L = this.richLayout(ent);
                w = L.w; totalH = L.h;
                const a = ent.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                x0 = col === 0 ? 0 : col === 1 ? -w / 2 : -w;
                y0 = row === 0 ? -totalH : row === 1 ? -totalH / 2 : 0;
            } else if (ent.type === 'MTEXT') {
                const lines = this.mtextLines(ent);
                w = 0; for (const l of lines) w = Math.max(w, this.textWorldWidth(l, h, wf, ent));
                const sp = h * 1.667 * (ent.lineSpacing || 1);
                totalH = h + (lines.length - 1) * sp;
                const a = ent.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                x0 = col === 0 ? 0 : col === 1 ? -w / 2 : -w;
                y0 = row === 0 ? -totalH : row === 1 ? -totalH / 2 : 0;
            } else {
                w = ent.fitWidth || this.textWorldWidth(ent.text || '', h, wf, ent);
                totalH = h;
                const ha = ent.halign || 0, va = ent.valign || 0;
                x0 = (ha === 1 || ha === 4) ? -w / 2 : ha === 2 ? -w : 0;
                // y0 = baseline position relative to the alignment point
                y0 = (ha === 4 || va === 2) ? -h / 2 : va === 3 ? -h : va === 1 ? h * 0.25 : 0;
            }
            const r = (ent.rotation || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
            const P = (lx, ly) => ({ x: ent.x + lx * c - ly * s, y: ent.y + lx * s + ly * c });
            const yb = ent.type === 'MTEXT' ? y0 : y0 - h * 0.25;
            const yt = ent.type === 'MTEXT' ? y0 + totalH : y0 + h;
            return [P(x0, yb), P(x0 + w, yb), P(x0 + w, yt), P(x0, yt)];
        }

        blockBBox(name, depth = 0) {
            if (this._blockBB.has(name)) return this._blockBB.get(name);
            const blk = this.drawing.blocks[name];
            let bb = null;
            if (blk && depth < MAX_DEPTH) {
                this._blockBB.set(name, null); // recursion guard
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                for (const e of blk.entities) {
                    if (e.isAttdef || e.type === 'XLINE' || e.type === 'RAY') continue;
                    const b = this.getEntityBBox(e, depth + 1);
                    if (!b) continue;
                    minX = Math.min(minX, b.minX); minY = Math.min(minY, b.minY); maxX = Math.max(maxX, b.maxX); maxY = Math.max(maxY, b.maxY);
                }
                if (minX !== Infinity) bb = { minX, minY, maxX, maxY };
            }
            this._blockBB.set(name, bb);
            return bb;
        }

        static bboxOfPoints(pts) {
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const p of pts) { if (p.x < minX) minX = p.x; if (p.y < minY) minY = p.y; if (p.x > maxX) maxX = p.x; if (p.y > maxY) maxY = p.y; }
            return minX === Infinity ? null : { minX, minY, maxX, maxY };
        }

        static transformBBox(b, m) {
            const pts = [M.apply(m, b.minX, b.minY), M.apply(m, b.maxX, b.minY), M.apply(m, b.maxX, b.maxY), M.apply(m, b.minX, b.maxY)];
            return CadEngine.bboxOfPoints(pts);
        }

        /** Spatial index for an entity list (model space or a block), rebuilt lazily after edits. */
        spatialIndex(list, depth) {
            if (!global.SpatialGrid || list.length < 300) return null;
            if (!this._idx) this._idx = new WeakMap();
            const ver = this._idxVer || 0;
            let c = this._idx.get(list);
            // block contents rarely change: keep their index across edits unless the list changed
            if (c && c.len === list.length && (c.ver === ver || depth > 0)) return c.grid;
            const boxes = new Array(list.length);
            for (let i = 0; i < list.length; i++) boxes[i] = list[i].isAttdef ? null : this.getEntityBBox(list[i], depth);
            c = { grid: new global.SpatialGrid(boxes), len: list.length, ver };
            this._idx.set(list, c);
            return c.grid;
        }
        /** World-space box covered by a screen rectangle under matrix m (handles rotation). */
        static worldRectOf(view, m) {
            const inv = M.invert(m); if (!inv) return null;
            const pts = [M.apply(inv, view.minX, view.minY), M.apply(inv, view.maxX, view.minY), M.apply(inv, view.maxX, view.maxY), M.apply(inv, view.minX, view.maxY)];
            return { minX: Math.min(pts[0].x, pts[1].x, pts[2].x, pts[3].x), maxX: Math.max(pts[0].x, pts[1].x, pts[2].x, pts[3].x), minY: Math.min(pts[0].y, pts[1].y, pts[2].y, pts[3].y), maxY: Math.max(pts[0].y, pts[1].y, pts[2].y, pts[3].y) };
        }

        getEntityBBox(ent, depth = 0) {
            let b = this._bb.get(ent);
            if (b !== undefined) return b;
            b = this.computeBBox(ent, depth);
            this._bb.set(ent, b);
            return b;
        }

        computeBBox(ent, depth) {
            const B = CadEngine.bboxOfPoints;
            switch (ent.type) {
                case 'LINE': case 'DIMENSION': case 'ALIGNED_DIM': {
                    if (ent.type === 'DIMENSION' && ent.block && this.drawing.blocks[ent.block]) {
                        const bb = this.blockBBox(ent.block, depth);
                        if (bb) return bb;
                    }
                    const pts = [{ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }];
                    if (ent.lx1 !== undefined) { pts.push({ x: ent.lx1, y: ent.ly1 }); pts.push({ x: ent.lx2, y: ent.ly2 }); }
                    if (ent.offsetX !== undefined) { pts.push({ x: ent.x1 + ent.offsetX, y: ent.y1 + ent.offsetY }); pts.push({ x: ent.x2 + ent.offsetX, y: ent.y2 + ent.offsetY }); }
                    return B(pts);
                }
                case 'CIRCLE': return { minX: ent.cx - ent.r, minY: ent.cy - ent.r, maxX: ent.cx + ent.r, maxY: ent.cy + ent.r };
                case 'ARC': return B(Core.arcPoints(ent.cx, ent.cy, ent.r, ent.startAngle, ent.endAngle, 64));
                case 'ELLIPSE': return B(Core.ellipsePoints(ent, 64));
                case 'LWPOLYLINE': return B(Core.hasBulges(ent) ? Core.polylinePoints(ent, 36) : ent.points);
                case 'LEADER': return B(ent.points || []);
                case 'SPLINE': return B(Core.splinePts(ent));
                case 'TEXT': case 'MTEXT': return B(this.textCorners(ent));
                case 'POINT': case 'PHOTO': return { minX: ent.x, minY: ent.y, maxX: ent.x, maxY: ent.y };
                case 'SOLID': case 'WIPEOUT': case 'IMAGE': return B(ent.pts || []);
                case 'HATCH': { const all = []; (ent.loops || []).forEach(l => l.forEach(p => all.push(p))); return B(all); }
                case 'INSERT': {
                    const blk = this.drawing.blocks[ent.name];
                    if (!blk) return { minX: ent.x, minY: ent.y, maxX: ent.x, maxY: ent.y };
                    const bb = this.blockBBox(ent.name, depth);
                    let res = null;
                    if (bb) {
                        const cols = ent.cols || 1, rows = ent.rows || 1;
                        const pts = [];
                        for (const [c, r] of [[0, 0], [cols - 1, 0], [0, rows - 1], [cols - 1, rows - 1]]) {
                            const tb = CadEngine.transformBBox(bb, this.insertCellMatrix(ent, blk, c, r));
                            if (tb) { pts.push({ x: tb.minX, y: tb.minY }); pts.push({ x: tb.maxX, y: tb.maxY }); }
                        }
                        res = B(pts);
                    }
                    for (const a of ent.attribs || []) {
                        const ab = this.getEntityBBox(a, depth);
                        if (ab) res = res ? { minX: Math.min(res.minX, ab.minX), minY: Math.min(res.minY, ab.minY), maxX: Math.max(res.maxX, ab.maxX), maxY: Math.max(res.maxY, ab.maxY) } : ab;
                    }
                    return res || { minX: ent.x, minY: ent.y, maxX: ent.x, maxY: ent.y };
                }
                case 'XLINE': case 'RAY': return { minX: Math.min(ent.x1, ent.x2), minY: Math.min(ent.y1, ent.y2), maxX: Math.max(ent.x1, ent.x2), maxY: Math.max(ent.y1, ent.y2), infinite: true };
                case 'ANGULAR_DIM': case 'DIAMETER_DIM': case 'ARCLEN_DIM': {
                    const r = ent.radius || 80;
                    return { minX: ent.cx - r, minY: ent.cy - r, maxX: ent.cx + r, maxY: ent.cy + r };
                }
                case 'RADIAL_DIM': return B([{ x: ent.cx, y: ent.cy }, { x: ent.ex, y: ent.ey }]);
                case 'VIEWPORT': return { minX: ent.cx - ent.w / 2, minY: ent.cy - ent.h / 2, maxX: ent.cx + ent.w / 2, maxY: ent.cy + ent.h / 2 };
                default: return null;
            }
        }

        insertCellMatrix(ent, blk, c, r) {
            let m = M.translate(ent.x || 0, ent.y || 0);
            m = M.mul(m, M.rotate((ent.rotation || 0) * Math.PI / 180));
            if (c || r) m = M.mul(m, M.translate(c * (ent.colSpacing || 0), r * (ent.rowSpacing || 0)));
            m = M.mul(m, M.scale(ent.sx === undefined ? 1 : ent.sx, ent.sy === undefined ? 1 : ent.sy));
            m = M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0)));
            return m;
        }

        /** Tessellated polylines (world coords) for hit-testing, crossing selection and export. */
        entityPolylines(ent) {
            let g = this._geo.get(ent);
            if (g) return g;
            g = [];
            switch (ent.type) {
                case 'LINE': case 'XLINE': case 'RAY': g.push([{ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }]); break;
                case 'CIRCLE': g.push(Core.arcPoints(ent.cx, ent.cy, ent.r, 0, 360, 96)); break;
                case 'ARC': g.push(Core.arcPoints(ent.cx, ent.cy, ent.r, ent.startAngle, ent.endAngle, 96)); break;
                case 'ELLIPSE': g.push(Core.ellipsePoints(ent, 96)); break;
                case 'LWPOLYLINE': g.push(Core.polylinePoints(ent, 64)); break;
                case 'LEADER': g.push(ent.points || []); break;
                case 'SPLINE': g.push(Core.splinePts(ent)); break;
                case 'SOLID': case 'WIPEOUT': case 'IMAGE': { const p = (ent.pts || []).slice(); if (p.length) p.push(p[0]); g.push(p); break; }
                case 'HATCH': (ent.loops || []).forEach(l => { const p = Core.polylinePoints({ points: l, isClosed: true }, 48); g.push(p); }); break;
                case 'TEXT': case 'MTEXT': { const c = this.textCorners(ent); c.push(c[0]); g.push(c); break; }
                case 'DIMENSION': case 'ALIGNED_DIM': {
                    if (ent.lx1 !== undefined) { g.push([{ x: ent.x1, y: ent.y1 }, { x: ent.lx1, y: ent.ly1 }, { x: ent.lx2, y: ent.ly2 }, { x: ent.x2, y: ent.y2 }]); break; }
                    const ox = ent.offsetX || 0, oy = ent.offsetY || 0;
                    g.push([{ x: ent.x1, y: ent.y1 }, { x: ent.x1 + ox, y: ent.y1 + oy }, { x: ent.x2 + ox, y: ent.y2 + oy }, { x: ent.x2, y: ent.y2 }]);
                    break;
                }
                case 'RADIAL_DIM': g.push([{ x: ent.cx, y: ent.cy }, { x: ent.ex, y: ent.ey }]); break;
                case 'DIAMETER_DIM': { const a = (ent.angle || 0) * Math.PI / 180, r = ent.radius; g.push([{ x: ent.cx + r * Math.cos(a), y: ent.cy + r * Math.sin(a) }, { x: ent.cx - r * Math.cos(a), y: ent.cy - r * Math.sin(a) }]); break; }
                case 'ARCLEN_DIM': g.push(Core.arcPoints(ent.cx, ent.cy, ent.radius, ent.startAngle, ent.endAngle, 48)); break;
                case 'ANGULAR_DIM': g.push(Core.arcPoints(ent.cx, ent.cy, ent.radius || 80, Math.min(ent.startAngle, ent.endAngle), Math.max(ent.startAngle, ent.endAngle), 48)); break;
                case 'POINT': g.push([{ x: ent.x, y: ent.y }]); break;
            }
            this._geo.set(ent, g);
            return g;
        }

        // ── Rendering ────────────────────────────────────────────────────
        render() {
            if (this._raf) return;
            this._raf = requestAnimationFrame(() => { this._raf = 0; this.renderNow(); });
        }

        /** Fast path during pan / pinch: reuse the last full frame as a bitmap. */
        renderInteractive() {
            this._interacting = true;
            if (this._lastRenderMs < 28 || !this._snapCanvas || !this._snapView) { this.render(); return; }
            if (this._raf) return;
            this._raf = requestAnimationFrame(() => {
                this._raf = 0;
                const ctx = this.ctx, sv = this._snapView;
                const k = this.zoom / sv.zoom;
                // The bitmap only holds what was on screen: once it is magnified a lot, moved far or
                // getting old, draw a real frame (throttled by the frame's own cost).
                const age = performance.now() - (this._snapTime || 0);
                const moved = Math.abs(this.panX - sv.panX * k) > this.width * 0.5 || Math.abs(this.panY - sv.panY * k) > this.height * 0.5;
                if ((k > 2.5 || k < 0.4 || moved || age > 350) && age > Math.min(600, this._lastRenderMs * 1.5)) { this.renderNow(); return; }
                ctx.setTransform(1, 0, 0, 1, 0, 0);
                ctx.fillStyle = this.bgColor();
                ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
                const dx = (this.panX - sv.panX * k) * this.dpr, dy = (this.panY - sv.panY * k) * this.dpr;
                ctx.drawImage(this._snapCanvas, dx, dy, this._snapCanvas.width * k, this._snapCanvas.height * k);
                ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
                this.drawOverlays();
            });
        }

        settle() {
            clearTimeout(this._settleTimer);
            this._settleTimer = setTimeout(() => { this._interacting = false; this.renderNow(); }, 140);
        }

        bgColor() { return this.isLight() ? '#FFFFFF' : this.theme === 'black' ? '#000000' : '#1B1D22'; }

        renderNow() {
            if (this._raf) { cancelAnimationFrame(this._raf); this._raf = 0; }
            const t0 = performance.now();
            const ctx = this.ctx;
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.fillStyle = this.bgColor();
            ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
            ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
            ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            if (this.showGrid) this.drawGrid();

            const vm = this.viewMatrix();
            const view = { minX: -20, minY: -20, maxX: this.width + 20, maxY: this.height + 20 };
            this.batch = { key: null, open: false };
            this._drawn = 0;
            const ents = this.drawing.entities;
            const grid = this.spatialIndex(ents, 0), wr = grid && CadEngine.worldRectOf(view, vm);
            const order = grid && wr ? grid.query(wr) : null;
            const cnt = order ? order.length : ents.length;
            if (this.compareStatus && this.compareMode === 'split') {
                const splitPx = this.width * Math.max(0.02, Math.min(0.98, this.compareSplitPos !== undefined ? this.compareSplitPos : 0.5));
                // Left pass: Drawing A (Old / Baseline)
                ctx.save();
                ctx.beginPath();
                ctx.rect(0, 0, splitPx, this.height);
                ctx.clip();
                for (let k = 0; k < cnt; k++) {
                    const ent = ents[order ? order[k] : k];
                    if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                    const cs = this.compareStatus.get(ent.id);
                    if (cs === 'added' || (ent.id.startsWith('n_') && cs !== 'same')) continue;
                    this.drawEntity(ent, vm, null, view, 0);
                }
                this.flush();
                ctx.restore();

                // Right pass: Drawing B (New / Revised)
                ctx.save();
                ctx.beginPath();
                ctx.rect(splitPx, 0, this.width - splitPx, this.height);
                ctx.clip();
                for (let k = 0; k < cnt; k++) {
                    const ent = ents[order ? order[k] : k];
                    if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                    const cs = this.compareStatus.get(ent.id);
                    if (cs === 'removed' || ent.id.startsWith('o_')) continue;
                    this.drawEntity(ent, vm, null, view, 0);
                }
                this.flush();
                ctx.restore();

                // Vertical divider bar & handle
                ctx.save();
                ctx.strokeStyle = '#4FC3F7';
                ctx.lineWidth = 2.5;
                ctx.beginPath();
                ctx.moveTo(splitPx, 0);
                ctx.lineTo(splitPx, this.height);
                ctx.stroke();

                const hy = this.height / 2;
                ctx.fillStyle = '#16181D';
                ctx.strokeStyle = '#4FC3F7';
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(splitPx, hy, 16, 0, Math.PI * 2);
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = '#FFFFFF';
                ctx.font = 'bold 11px system-ui, sans-serif';
                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                ctx.fillText('◀ ▶', splitPx, hy);

                ctx.font = '600 11px system-ui, sans-serif';
                ctx.fillStyle = 'rgba(255,255,255,0.75)';
                ctx.fillText('BEFORE (Old)', Math.max(50, splitPx - 60), 28);
                ctx.fillText('AFTER (New)', Math.min(this.width - 50, splitPx + 60), 28);
                ctx.restore();
            } else if (this.compareStatus && this.compareMode === 'blink') {
                const isB = (this.compareBlinkPhase % 2) === 1;
                for (let k = 0; k < cnt; k++) {
                    const ent = ents[order ? order[k] : k];
                    if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                    const cs = this.compareStatus.get(ent.id);
                    if (!isB) {
                        if (cs === 'added' || (ent.id.startsWith('n_') && cs !== 'same')) continue;
                    } else {
                        if (cs === 'removed' || ent.id.startsWith('o_')) continue;
                    }
                    this.drawEntity(ent, vm, null, view, 0);
                }
                this.flush();
                ctx.save();
                ctx.font = 'bold 12px system-ui, sans-serif';
                ctx.fillStyle = isB ? '#2ECC71' : '#FF9500';
                ctx.fillText(isB ? '● BLINK: AFTER (New)' : '● BLINK: BEFORE (Old)', 20, 30);
                ctx.restore();
            } else {
                for (let k = 0; k < cnt; k++) {
                    const ent = ents[order ? order[k] : k];
                    if (!this.inSpace(ent)) continue;
                    if (!this.isLayerOn(ent.layer)) continue;
                    this.drawEntity(ent, vm, null, view, 0);
                }
                this.flush();
            }

            // Remember how long a full frame takes; slow frames are kept as the bitmap shown while
            // panning / pinching (refreshed during long gestures so zoomed-in detail never vanishes).
            this._lastRenderMs = performance.now() - t0;
            if (this._lastRenderMs >= 28) this.captureSnapshot();
            this.drawOverlays();
        }

        /**
         * Render the current space into another 2D context (PNG / PDF export).
         * box = world rectangle to fit into w×h (in target units).
         */
        renderToContext(ctx, w, h, box, opts = {}) {
            const saved = { ctx: this.ctx, width: this.width, height: this.height, theme: this.theme, zoom: this.zoom, panX: this.panX, panY: this.panY, lw: this.showLineweights };
            const bw = Math.max(box.maxX - box.minX, 1e-9), bh = Math.max(box.maxY - box.minY, 1e-9);
            const zoom = Math.min(w / bw, h / bh);
            this.ctx = ctx; this.width = w; this.height = h; this.zoom = zoom;
            this.panX = w / 2 - (box.minX + box.maxX) / 2 * zoom;
            this.panY = h / 2 + (box.minY + box.maxY) / 2 * zoom;
            this.theme = opts.theme || 'light';
            if (opts.lineweights !== undefined) this.showLineweights = opts.lineweights;
            const mono = opts.monochrome;
            const origAdjust = this.adjustColor;
            if (mono) this.adjustColor = () => '#000000';
            try {
                if (!opts.transparent) { ctx.fillStyle = this.bgColor(); ctx.fillRect(0, 0, w, h); }
                ctx.lineCap = 'round'; ctx.lineJoin = 'round';
                const vm = this.viewMatrix();
                const view = { minX: -5, minY: -5, maxX: w + 5, maxY: h + 5 };
                this.batch = { key: null, open: false };
                for (const ent of this.drawing.entities) {
                    if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                    const L = this.drawing.layers[ent.layer];
                    if (opts.plotOnly && L && L.plot === false) continue;
                    this.drawEntity(ent, vm, null, view, 0);
                }
                this.flush();
            } finally {
                this.adjustColor = origAdjust;
                Object.assign(this, { ctx: saved.ctx, width: saved.width, height: saved.height, theme: saved.theme, zoom: saved.zoom, panX: saved.panX, panY: saved.panY, showLineweights: saved.lw });
                this.batch = { key: null, open: false };
            }
            return zoom;
        }

        visibleWorldBox() {
            const a = this.screenToWorld(0, this.height), b = this.screenToWorld(this.width, 0);
            return { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y };
        }

        captureSnapshot() {
            if (!this._snapCanvas) this._snapCanvas = document.createElement('canvas');
            const sc = this._snapCanvas;
            if (sc.width !== this.canvas.width || sc.height !== this.canvas.height) { sc.width = this.canvas.width; sc.height = this.canvas.height; }
            const c2 = sc.getContext('2d');
            c2.setTransform(1, 0, 0, 1, 0, 0);
            c2.clearRect(0, 0, sc.width, sc.height);
            c2.drawImage(this.canvas, 0, 0);
            this._snapView = { zoom: this.zoom, panX: this.panX, panY: this.panY };
            this._snapTime = performance.now();
        }

        drawOverlays() {
            const ctx = this.ctx;
            const vm = this.viewMatrix();
            // Selection highlight + grips
            if (this.selectedEntities.size) {
                const hl = this.isLight() ? '#0B74DE' : '#4FC3F7';
                let n = 0;
                this.batch = { key: null, open: false };
                for (const ent of this.drawing.entities) {
                    if (!this.selectedEntities.has(ent.id)) continue;
                    if (++n > 3000) break;
                    this.drawEntity(ent, vm, { color: hl, highlight: true, layer: null }, null, 0);
                }
                this.flush();
                if (this.selectedEntities.size <= 60 && window.cadTools && window.cadTools.currentTool === 'SELECT') {
                    for (const ent of this.drawing.entities) if (this.selectedEntities.has(ent.id)) this.drawGrips(ent);
                }
            }
            if (window.cadTools && window.cadTools.drawPreview) {
                ctx.save();
                try { window.cadTools.drawPreview(this, ctx); } catch (e) { console.warn(e); }
                ctx.restore();
            }
            if (this.activeSnapPoint) this.drawSnapMarker(this.activeSnapPoint);
            if (this.isSelecting && this.selRectStart && this.selRectEnd) this.drawSelectionRect();
            if (this.showCrosshair) this.drawCrosshair();
            this.drawUcsIcon();
            if (this.loupe) this.drawLoupe();
        }

        // Batching of strokes with identical style → one path / one stroke() call
        beginStroke(color, width, dash) {
            const key = color + '|' + width + '|' + (dash ? dash.join(',') : '');
            const ctx = this.ctx;
            if (this.batch.key !== key) {
                this.flush();
                ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash || []);
                ctx.beginPath();
                this.batch.key = key; this.batch.open = true;
            } else if (dash) {
                // Each dashed entity restarts its pattern
                this.flush();
                ctx.strokeStyle = color; ctx.lineWidth = width; ctx.setLineDash(dash);
                ctx.beginPath(); this.batch.key = key; this.batch.open = true;
            }
        }

        flush() {
            if (this.batch && this.batch.open) { this.ctx.stroke(); this.batch.open = false; this.batch.key = null; }
            this.ctx.setLineDash([]);
        }

        strokeWidth(lw, rc) {
            if (rc && rc.highlight) return rc.thin ? 1.2 : 2.2;
            if (this.plotLw) return Math.max(0.1, (lw && lw > 0 ? lw : 0.25) * this.plotLw); // true plotted widths (points)
            if (!this.showLineweights || !lw || lw <= 0.25) return 1;
            return Math.min(8, Math.max(1, lw / 0.25));
        }

        drawEntity(ent, m, rc, view, depth) {
            if (ent.isAttdef) return;
            // cull
            if (view) {
                const b = this.getEntityBBox(ent, depth);
                if (!b) return;
                if (!b.infinite) {
                    const sb = CadEngine.transformBBox(b, m);
                    if (sb.maxX < view.minX || sb.minX > view.maxX || sb.maxY < view.minY || sb.minY > view.maxY) return;
                    // tiny entity: draw a dot
                    if (sb.maxX - sb.minX < 0.6 && sb.maxY - sb.minY < 0.6 && ent.type !== 'INSERT' && ent.type !== 'POINT') return;
                }
            }
            if (this.compareStatus && !rc && depth === 0) {
                const cs = this.compareStatus.get(ent.id);
                if (cs) return this.drawEntity(ent, m, { highlight: true, thin: cs === 'same', color: global.DrawingCompare.COLORS[cs] }, view, depth);
            }
            if (this.focusLayers && this.dimUnfocused && depth === 0 && (!rc || !rc.highlight)) {
                if (!this.focusLayers.has(ent.layer)) {
                    rc = Object.assign({}, rc, {
                        dim: true,
                        color: this.isLight() ? 'rgba(0,0,0,0.18)' : 'rgba(255,255,255,0.22)'
                    });
                }
            }
            const st = this.resolveStyle(ent, rc && !rc.highlight ? rc : null);
            let color = (rc && rc.highlight) ? rc.color : this.adjustColor(st.color);
            let lwv = st.lw;
            if (this.plotPens && !(rc && rc.highlight)) { const pen = this.plotPens(st.color, lwv); color = pen.color; lwv = pen.lw; }
            const ctx = this.ctx;
            const scale = M.scaleOf(m);
            const width = this.strokeWidth(lwv, rc);
            const dash = (rc && rc.highlight) ? null : this.linePattern(st.lt, scale, ent);
            const P = (x, y) => M.apply(m, x, y);
            this._drawn++;

            switch (ent.type) {
                case 'LINE': {
                    this.beginStroke(color, width, dash);
                    const a = P(ent.x1, ent.y1), b = P(ent.x2, ent.y2);
                    ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y);
                    break;
                }
                case 'CIRCLE': case 'ARC': {
                    this.beginStroke(color, width, dash);
                    this.pathArc(ent.cx, ent.cy, ent.r, ent.type === 'CIRCLE' ? 0 : ent.startAngle, ent.type === 'CIRCLE' ? 360 : ent.endAngle, m, ent.type === 'CIRCLE');
                    break;
                }
                case 'ELLIPSE': {
                    this.beginStroke(color, width, dash);
                    const segs = Math.min(360, Math.max(24, Math.ceil(ent.rx * scale / 3)));
                    this.pathPoints(Core.ellipsePoints(ent, segs), m, false);
                    break;
                }
                case 'LWPOLYLINE': {
                    const pw = ent.width && !rc?.highlight ? Math.max(width, ent.width * scale) : width;
                    this.beginStroke(color, Math.min(pw, 200), dash);
                    if (Core.hasBulges(ent)) this.pathPolylineBulge(ent, m);
                    else this.pathPoints(ent.points, m, ent.isClosed);
                    break;
                }
                case 'SPLINE': {
                    this.beginStroke(color, width, dash);
                    const pts = Core.splinePts(ent);
                    this.pathPoints(pts, m, false);
                    break;
                }
                case 'LEADER': {
                    this.beginStroke(color, width, dash);
                    const pts = ent.points || [];
                    this.pathPoints(pts, m, false);
                    if (pts.length >= 2 && ent.arrow !== false) {
                        const a = P(pts[0].x, pts[0].y), b = P(pts[1].x, pts[1].y);
                        const ang = Math.atan2(b.y - a.y, b.x - a.x);
                        const L = ent.arrowSize ? ent.arrowSize * scale : Math.min(14, Math.max(4, (this.drawing.header.dimscale || 1) * 2.5 * scale));
                        this.flush();
                        ctx.fillStyle = color;
                        ctx.beginPath(); ctx.moveTo(a.x, a.y);
                        ctx.lineTo(a.x + L * Math.cos(ang + 0.3), a.y + L * Math.sin(ang + 0.3));
                        ctx.lineTo(a.x + L * Math.cos(ang - 0.3), a.y + L * Math.sin(ang - 0.3));
                        ctx.closePath(); ctx.fill();
                    }
                    if (ent.text) {
                        const last = pts[pts.length - 1];
                        this.flush();
                        this.fillText({ type: 'TEXT', x: last.x, y: last.y, height: ent.textHeight || 2.5, text: ent.text, halign: 0, valign: 2 }, m, color, 1);
                    }
                    break;
                }
                case 'XLINE': case 'RAY': {
                    this.beginStroke(color, width, dash);
                    const a = P(ent.x1, ent.y1), b = P(ent.x2, ent.y2);
                    let dx = b.x - a.x, dy = b.y - a.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
                    const far = (this.width + this.height) * 4 + Math.hypot(a.x, a.y);
                    ctx.moveTo(ent.type === 'RAY' ? a.x : a.x - dx * far, ent.type === 'RAY' ? a.y : a.y - dy * far);
                    ctx.lineTo(a.x + dx * far, a.y + dy * far);
                    break;
                }
                case 'POINT': {
                    this.flush();
                    const p = P(ent.x, ent.y);
                    const pd = this.drawing.header.pdmode || 0;
                    ctx.fillStyle = color; ctx.strokeStyle = color; ctx.lineWidth = 1;
                    if (pd === 0 || pd === 1) { ctx.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4); }
                    else {
                        const s = 5; ctx.beginPath();
                        if ((pd & 7) === 3) { ctx.moveTo(p.x - s, p.y - s); ctx.lineTo(p.x + s, p.y + s); ctx.moveTo(p.x + s, p.y - s); ctx.lineTo(p.x - s, p.y + s); }
                        else { ctx.moveTo(p.x - s, p.y); ctx.lineTo(p.x + s, p.y); ctx.moveTo(p.x, p.y - s); ctx.lineTo(p.x, p.y + s); }
                        if (pd & 32) ctx.arc(p.x, p.y, s * 0.8, 0, Math.PI * 2);
                        ctx.stroke();
                    }
                    break;
                }
                case 'TEXT': case 'MTEXT':
                    this.flush();
                    this.fillText(ent, m, color, scale, rc);
                    break;
                case 'SOLID': {
                    this.flush();
                    const pts = ent.pts || [];
                    if (!pts.length) break;
                    ctx.beginPath();
                    pts.forEach((q, i) => { const p = P(q.x, q.y); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
                    ctx.closePath();
                    if (rc && rc.highlight) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); }
                    else { ctx.fillStyle = color; ctx.fill(); }
                    break;
                }
                case 'WIPEOUT': {
                    this.flush();
                    const pts = ent.pts || [];
                    if (!pts.length) break;
                    ctx.beginPath();
                    pts.forEach((q, i) => { const p = P(q.x, q.y); if (i) ctx.lineTo(p.x, p.y); else ctx.moveTo(p.x, p.y); });
                    ctx.closePath();
                    if (rc && rc.highlight) { ctx.strokeStyle = color; ctx.lineWidth = 2; ctx.stroke(); }
                    else { ctx.fillStyle = this.bgColor(); ctx.fill(); }
                    break;
                }
                case 'HATCH':
                    this.flush();
                    this.drawHatch(ent, m, color, rc, scale);
                    break;
                case 'INSERT':
                    this.drawInsert(ent, m, rc, view, depth, st, color);
                    break;
                case 'DIMENSION':
                    if (ent.block && this.drawing.blocks[ent.block] && depth < MAX_DEPTH) {
                        const blk = this.drawing.blocks[ent.block];
                        const child = rc && rc.highlight ? rc : { layer: st.layer, color: st.color, lt: st.lt, lw: st.lw };
                        for (const e of blk.entities) {
                            if (!(rc && rc.highlight) && e.layer !== '0' && !this.isLayerOn(e.layer)) continue;
                            this.drawEntity(e, m, child, null, depth + 1);
                        }
                    } else this.drawSimpleDim(ent, m, color, width, scale);
                    break;
                case 'ALIGNED_DIM':
                    this.drawSimpleDim(ent, m, color, width, scale);
                    break;
                case 'RADIAL_DIM': case 'DIAMETER_DIM': case 'ANGULAR_DIM': case 'ARCLEN_DIM':
                    this.drawToolDim(ent, m, color, width, scale);
                    break;
                case 'VIEWPORT':
                    this.drawViewport(ent, m, color, rc);
                    break;
                case 'IMAGE': {
                    this.flush();
                    const pts = ent.pts || [];
                    if (pts.length < 4) break;
                    const img = ent.embed ? this.embedImage(ent) : this.images && this.images[CadEngine.fileKey(ent.file)];
                    const s0 = P(pts[3].x, pts[3].y), s1 = P(pts[2].x, pts[2].y), s3 = P(pts[0].x, pts[0].y);
                    if (img && img.complete && img.naturalWidth && !(rc && rc.highlight)) {
                        const W = img.naturalWidth, H = img.naturalHeight;
                        ctx.save();
                        ctx.transform((s1.x - s0.x) / W, (s1.y - s0.y) / W, (s3.x - s0.x) / H, (s3.y - s0.y) / H, s0.x, s0.y);
                        try { ctx.drawImage(img, 0, 0, W, H); } catch (err) { /* PDF context: frame only */ }
                        ctx.restore();
                    } else {
                        const s2 = P(pts[1].x, pts[1].y);
                        ctx.strokeStyle = color; ctx.lineWidth = rc && rc.highlight ? 2 : 1; ctx.setLineDash(rc && rc.highlight ? [] : [6, 4]);
                        ctx.beginPath(); ctx.moveTo(s3.x, s3.y); ctx.lineTo(s2.x, s2.y); ctx.lineTo(s1.x, s1.y); ctx.lineTo(s0.x, s0.y); ctx.closePath(); ctx.stroke();
                        ctx.setLineDash([]);
                        if (!(rc && rc.highlight)) {
                            const cx = (s0.x + s2.x) / 2, cy = (s0.y + s2.y) / 2;
                            ctx.fillStyle = color; ctx.font = '12px system-ui, sans-serif'; ctx.textAlign = 'center';
                            ctx.fillText('Image: ' + String(ent.file || '').split(/[\\/]/).pop(), cx, cy); ctx.textAlign = 'left';
                        }
                    }
                    break;
                }
                case 'PHOTO': {
                    // Screen-size pin with the photo number
                    this.flush();
                    const p = P(ent.x, ent.y), hl = rc && rc.highlight;
                    ctx.save();
                    ctx.fillStyle = hl ? rc.color : '#E5484D'; ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 2;
                    ctx.beginPath(); ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - 8, p.y - 14); ctx.arc(p.x, p.y - 18, 10, Math.PI * 0.8, Math.PI * 0.2, false); ctx.closePath();
                    ctx.fill(); ctx.stroke();
                    ctx.fillStyle = '#FFFFFF'; ctx.font = '600 11px system-ui, sans-serif'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
                    ctx.fillText(String(ent.num || '📷'), p.x, p.y - 18);
                    ctx.restore();
                    break;
                }
            }
        }

        pathPoints(pts, m, closed) {
            if (!pts || !pts.length) return;
            const ctx = this.ctx;
            let p = M.apply(m, pts[0].x, pts[0].y);
            ctx.moveTo(p.x, p.y);
            if (pts.length === 1) { ctx.lineTo(p.x + 0.1, p.y); return; }
            let lx = p.x, ly = p.y;
            const n = pts.length;
            for (let i = 1; i < n; i++) {
                p = M.apply(m, pts[i].x, pts[i].y);
                if (i < n - 1 && Math.abs(p.x - lx) < 0.35 && Math.abs(p.y - ly) < 0.35) continue; // decimate sub-pixel steps
                ctx.lineTo(p.x, p.y); lx = p.x; ly = p.y;
            }
            if (closed) ctx.closePath();
        }

        pathArc(cx, cy, r, sa, ea, m, full) {
            const ctx = this.ctx;
            if (M.isConformal(m)) {
                const c = M.apply(m, cx, cy);
                const rs = r * M.scaleOf(m);
                if (rs < 0.3) { ctx.moveTo(c.x, c.y); ctx.lineTo(c.x + 0.3, c.y); return; }
                if (full) { ctx.moveTo(c.x + rs, c.y); ctx.arc(c.x, c.y, rs, 0, Math.PI * 2); return; }
                const s = M.apply(m, cx + r * Math.cos(sa * Math.PI / 180), cy + r * Math.sin(sa * Math.PI / 180));
                const e = M.apply(m, cx + r * Math.cos(ea * Math.PI / 180), cy + r * Math.sin(ea * Math.PI / 180));
                const a1 = Math.atan2(s.y - c.y, s.x - c.x), a2 = Math.atan2(e.y - c.y, e.x - c.x);
                const anticlockwise = M.det(m) < 0;
                ctx.moveTo(s.x, s.y);
                const sweep = Core.arcSweep(sa, ea);
                if (sweep >= 359.999) { ctx.arc(c.x, c.y, rs, a1, a1 + (anticlockwise ? -1 : 1) * Math.PI * 2, anticlockwise); return; }
                ctx.arc(c.x, c.y, rs, a1, a2, anticlockwise);
            } else {
                const rs = r * M.scaleOf(m);
                this.pathPoints(Core.arcPoints(cx, cy, r, sa, ea, Math.min(360, Math.max(24, Math.ceil(rs)))), m, false);
            }
        }

        pathPolylineBulge(ent, m) {
            const pts = ent.points;
            if (!pts.length) return;
            const ctx = this.ctx;
            const p0 = M.apply(m, pts[0].x, pts[0].y);
            ctx.moveTo(p0.x, p0.y);
            const n = ent.isClosed ? pts.length : pts.length - 1;
            const conformal = M.isConformal(m);
            for (let i = 0; i < n; i++) {
                const a = pts[i], b = pts[(i + 1) % pts.length];
                if (a.b) {
                    const arc = Core.bulgeArc(a, b, a.b);
                    if (arc && conformal) {
                        const c = M.apply(m, arc.cx, arc.cy), s = M.apply(m, a.x, a.y), e = M.apply(m, b.x, b.y);
                        const rs = arc.r * M.scaleOf(m);
                        const a1 = Math.atan2(s.y - c.y, s.x - c.x), a2 = Math.atan2(e.y - c.y, e.x - c.x);
                        const ccwWorld = arc.sweep > 0;
                        const anticlockwise = (M.det(m) < 0) === ccwWorld;
                        ctx.arc(c.x, c.y, rs, a1, a2, anticlockwise);
                        continue;
                    } else if (arc) {
                        const out = [];
                        Core.tessBulge(a, b, a.b, out, 48);
                        for (const q of out) { const p = M.apply(m, q.x, q.y); ctx.lineTo(p.x, p.y); }
                        continue;
                    }
                }
                const p = M.apply(m, b.x, b.y);
                ctx.lineTo(p.x, p.y);
            }
            if (ent.isClosed) ctx.closePath();
        }

        fillText(ent, m, color, scale, rc) {
            const ctx = this.ctx;
            const h = ent.height || 2.5;
            const r = (ent.rotation || 0) * Math.PI / 180;
            const dir = M.applyVec(m, Math.cos(r), Math.sin(r));
            const up = M.applyVec(m, -Math.sin(r), Math.cos(r));
            const hs = Math.hypot(up.x, up.y) * h;
            if (hs < 1.2) return;
            const anchor = M.apply(m, ent.x, ent.y);
            if (hs < 3.5) { // greeked text: thin bar
                const c = this.textCorners(ent);
                const a = M.apply(m, c[0].x, c[0].y), b = M.apply(m, c[1].x, c[1].y);
                ctx.strokeStyle = color; ctx.globalAlpha = 0.55; ctx.lineWidth = Math.max(1, hs * 0.6);
                ctx.beginPath(); ctx.moveTo(a.x, a.y - (hs / 2) * 0); ctx.lineTo(b.x, b.y); ctx.stroke(); ctx.globalAlpha = 1;
                return;
            }
            const uf = this.textFont(ent);
            if (ent.type === 'MTEXT' && ent.rich) { this.drawRichMText(ent, m, color, uf, rc); return; }
            if (uf && uf.shx && this.drawShxText(ent, m, color, uf)) return;
            const ang = Math.atan2(dir.y, dir.x);
            const stretch = (Math.hypot(dir.x, dir.y) / Math.hypot(up.x, up.y)) * (ent.widthFactor || 1);
            const fontPx = hs * FONT_RATIO;
            ctx.save();
            ctx.translate(anchor.x, anchor.y);
            ctx.rotate(ang);
            ctx.font = fontPx.toFixed(2) + 'px ' + (uf && uf.family ? '"' + uf.family + '",' + FONT : uf && uf.css ? uf.css : FONT);
            ctx.fillStyle = color;
            if (ent.type === 'MTEXT') {
                const lines = this.mtextLines(ent);
                const sp = hs * 1.667 * (ent.lineSpacing || 1);
                const totalH = hs + (lines.length - 1) * sp;
                const a = ent.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                ctx.scale(stretch, 1);
                ctx.textAlign = col === 0 ? 'left' : col === 1 ? 'center' : 'right';
                ctx.textBaseline = 'alphabetic';
                let y0 = row === 0 ? hs : row === 1 ? hs - totalH / 2 : hs - totalH;
                for (let i = 0; i < lines.length; i++) {
                    if (lines[i]) ctx.fillText(lines[i], 0, y0 + i * sp);
                }
            } else {
                const ha = ent.halign || 0, va = ent.valign || 0;
                if (ent.fitWidth) {
                    const natural = this.textWorldWidth(ent.text || '', h, 1) / h * hs;
                    const want = ent.fitWidth / h * hs;
                    if (natural > 0) ctx.scale(want / natural, 1);
                } else ctx.scale(stretch, 1);
                ctx.textAlign = (ha === 1 || ha === 4) ? 'center' : ha === 2 ? 'right' : 'left';
                ctx.textBaseline = ha === 4 || va === 2 ? 'middle' : va === 3 ? 'top' : va === 1 ? 'bottom' : 'alphabetic';
                let yOff = 0;
                if (ctx.textBaseline === 'middle') yOff = hs * 0.08;
                if (ctx.textBaseline === 'top') yOff = -hs * 0.18;
                ctx.fillText(ent.text || '', 0, yOff);
            }
            ctx.restore();
        }

        /** User font (SHX / TTF) for a text entity's style, or null for the built-in font. */
        textFont(ent) {
            const F = global.CadFonts;
            if (!F) return null;
            const styles = this.drawing.styles || {};
            const key = String(ent.style || 'STANDARD').toUpperCase();
            const fc = this._fontCache || (this._fontCache = new Map());
            if (fc.has(key)) return fc.get(key);
            const st = styles[key] || styles.STANDARD || { font: 'txt' };
            const r = F.resolve(st);
            fc.set(key, r);
            return r;
        }

        /** Draw TEXT / MTEXT with an SHX shape font as vector strokes. Returns false to fall back. */
        drawShxText(ent, m, color, f) {
            const F = global.CadFonts;
            const isM = ent.type === 'MTEXT';
            const lines = isM ? this.mtextLines(ent) : [ent.text || ''];
            for (const ln of lines) if (!F.covers(f, ln)) return false;
            const h = ent.height || 2.5, above = f.shx.above || 1, s = h / above;
            const r = (ent.rotation || 0) * Math.PI / 180, cs = Math.cos(r), sn = Math.sin(r);
            let wf = ent.widthFactor || 1;
            const widths = lines.map(ln => F.measure(f, ln) * h);
            let offs = [];
            if (isM) {
                const sp = h * 1.667 * (ent.lineSpacing || 1), totalH = h + (lines.length - 1) * sp;
                const a = ent.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                const y0 = row === 0 ? -h : row === 1 ? -h + totalH / 2 : -h + totalH;
                offs = lines.map((ln, i) => [-(widths[i] * wf) * (col / 2), y0 - i * sp]);
            } else {
                if (ent.fitWidth && widths[0] > 0) wf = ent.fitWidth / widths[0];
                const ha = ent.halign || 0, va = ent.valign || 0, W = widths[0] * wf;
                const ax = ha === 1 || ha === 4 ? -W / 2 : ha === 2 ? -W : 0;
                const ay = ha === 4 || va === 2 ? -h / 2 : va === 3 ? -h : va === 1 ? (f.shx.below || 0) * s : 0;
                offs = [[ax, ay]];
            }
            this.flush();
            const ctx = this.ctx;
            ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
            ctx.beginPath();
            for (let li = 0; li < lines.length; li++) {
                let pen = 0; // advance in font units of the main font
                const [ox, oy] = offs[li];
                for (const ch of lines[li]) {
                    const gl = F.glyphFor(f, ch);
                    if (!gl || !gl.g) { pen += 0.6 * above; continue; }
                    const k = above / gl.font.above; // big-font glyphs are scaled to the main font's height
                    for (const path of gl.g.paths) {
                        for (let i = 0; i < path.length; i += 2) {
                            const lx = (pen + path[i] * k) * s * wf + ox, ly = path[i + 1] * k * s + oy;
                            const wx = ent.x + lx * cs - ly * sn, wy = ent.y + lx * sn + ly * cs;
                            const q = M.apply(m, wx, wy);
                            if (i) ctx.lineTo(q.x, q.y); else ctx.moveTo(q.x, q.y);
                        }
                    }
                    pen += gl.g.adv[0] * k;
                }
            }
            ctx.stroke();
            return true;
        }

        // ── Rich MTEXT ───────────────────────────────────────────────────
        /** CSS font + cap-height ratio for a run (inline TrueType font, or the style's font). */
        runFont(run, uf) {
            if (run.font && !run.font.shx) {
                const n = run.font.name.replace(/"/g, '');
                const serif = /times|roman|serif|georgia|garamond|cambria|book/i.test(n), mono = /cour|mono|consol/i.test(n);
                const css = '"' + n + '",' + (serif ? '"Times New Roman","Noto Serif",serif' : mono ? '"Courier New",monospace' : 'Arial,Roboto,sans-serif');
                return { css, ratio: serif ? 1.5 : mono ? 1.7 : 1.4, bold: run.font.bold, italic: run.font.italic };
            }
            if (run.font && run.font.shx && global.CadFonts) { const f = global.CadFonts.resolve({ font: run.font.name }); if (f && f.shx) return { shx: f }; }
            if (uf && uf.shx) return { shx: uf };
            if (uf && uf.family) return { css: '"' + uf.family + '",' + FONT, ratio: 1.4 };
            if (uf && uf.css) return { css: uf.css, ratio: /serif/.test(uf.css) && !/sans/.test(uf.css) ? 1.5 : 1.4 };
            return { css: FONT, ratio: FONT_RATIO };
        }

        /** Width of a run's text in world units. */
        runWidth(t, run, rf) {
            if (!t) return 0;
            const wf = run.wf || 1;
            if (rf.shx && global.CadFonts.covers(rf.shx, t)) return global.CadFonts.measure(rf.shx, t) * run.h * wf;
            const css = rf.css || FONT, key = (rf.bold ? 'b' : '') + (rf.italic ? 'i' : '') + css + '|' + t;
            let w = this._measure.get(key);
            if (w === undefined) {
                const ctx = this.ctx; ctx.save();
                ctx.font = (rf.italic ? 'italic ' : '') + (rf.bold ? 'bold ' : '') + '100px ' + css;
                w = ctx.measureText(t).width; ctx.restore();
                if (this._measure.size > 20000) this._measure.clear();
                this._measure.set(key, w);
            }
            return w / 100 * run.h * (rf.ratio || FONT_RATIO) * wf;
        }

        /** Lines of positioned runs for a rich MTEXT, in text space (x right, baseline y up). Cached. */
        richLayout(ent) {
            const c = this._richCache || (this._richCache = new WeakMap());
            let L = c.get(ent);
            if (L && L.src === ent.rich && L.h0 === ent.height && L.w0 === ent.width) return L;
            const base = ent.height || 2.5, uf = this.textFont(ent), ewf = ent.widthFactor || 1;
            const paras = Core.parseMText(ent.rich, base);
            // a box narrower than two characters is not a real wrapping width (some readers report junk here)
            const boxW = ent.width > base * 2 ? ent.width : 0;
            const lines = [];
            for (const p of paras) {
                // AutoCAD sized the box for its own font and phone fonts differ a little, so only
                // wrap paragraphs clearly longer than the box (otherwise labels split and overlap).
                let maxW = 0;
                if (boxW) {
                    let nat = 0;
                    for (const run of p.runs) if (!run.stack && run.t) nat += this.runWidth(run.t, Object.assign({}, run, { wf: (run.wf || 1) * ewf }), this.runFont(run, uf));
                    if (nat > boxW * 1.35) maxW = boxW * 1.12;
                }
                let line = { items: [], w: 0, h: 0, align: p.align };
                const push = () => { lines.push(line); line = { items: [], w: 0, h: 0, align: p.align }; };
                for (const run of p.runs) {
                    const rf = this.runFont(run, uf);
                    const r = Object.assign({}, run, { wf: (run.wf || 1) * ewf });
                    if (r.stack) {
                        const sh = r.h * 0.7, sw = Math.max(this.runWidth(r.stack.a, Object.assign({}, r, { h: sh }), rf), this.runWidth(r.stack.b, Object.assign({}, r, { h: sh }), rf)) + r.h * 0.2;
                        line.items.push({ run: r, rf, x: line.w, w: sw }); line.w += sw; line.h = Math.max(line.h, r.h); continue;
                    }
                    line.h = Math.max(line.h, r.h);
                    const words = maxW ? r.t.split(/(\s+)/) : [r.t];
                    for (const wd of words) {
                        if (!wd) continue;
                        const ww = this.runWidth(wd, r, rf);
                        if (maxW && line.w > 0 && line.w + ww > maxW && !/^\s+$/.test(wd)) { push(); line.h = r.h; }
                        if (maxW && line.w === 0 && /^\s+$/.test(wd) && line.items.length) continue;
                        const last = line.items[line.items.length - 1];
                        if (last && last.run === r && !last.run.stack) { last.t += wd; last.w += ww; }
                        else line.items.push({ run: r, rf, t: wd, x: line.w, w: ww });
                        line.w += ww;
                    }
                }
                if (!line.h) line.h = (p.runs[0] && p.runs[0].h) || base;
                push();
            }
            // vertical metrics: first baseline one cap height down; then 5/3 of each line's tallest text
            const ls = ent.lineSpacing || 1;
            let y = 0, w = 0;
            lines.forEach((ln, i) => { y -= i === 0 ? ln.h : ln.h * 1.667 * ls; ln.y = y; w = Math.max(w, ln.w); });
            const h = -y;
            L = { src: ent.rich, h0: ent.height, w0: ent.width, lines, w, h };
            c.set(ent, L);
            return L;
        }

        drawRichMText(ent, m, color, uf, rc) {
            const L = this.richLayout(ent);
            const ctx = this.ctx;
            const r = (ent.rotation || 0) * Math.PI / 180;
            const dir = M.applyVec(m, Math.cos(r), Math.sin(r)), up = M.applyVec(m, -Math.sin(r), Math.cos(r));
            const s = Math.hypot(up.x, up.y); if (!(s > 0)) return;
            const sx = Math.hypot(dir.x, dir.y) / s;
            const anchor = M.apply(m, ent.x, ent.y);
            const a = ent.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
            const yTop = row === 0 ? 0 : row === 1 ? L.h / 2 : L.h; // text-space y of the first line's top
            const hl = rc && rc.highlight;
            this.flush();
            ctx.save();
            ctx.translate(anchor.x, anchor.y);
            ctx.rotate(Math.atan2(dir.y, dir.x));
            ctx.scale(sx, 1);
            for (const ln of L.lines) {
                const align = ln.align === 'c' ? 1 : ln.align === 'r' ? 2 : ln.align === 'l' ? 0 : col;
                const lx = align === 0 ? (col === 0 ? 0 : col === 1 ? -L.w / 2 : -L.w) : align === 1 ? -ln.w / 2 : -ln.w;
                const base = (ln.y + yTop);
                for (const it of ln.items) {
                    const run = it.run, rf = it.rf;
                    let col2 = color;
                    if (!hl && run.color && run.color !== 'BYBLOCK') col2 = this.plotPens ? this.plotPens(run.color, null).color : this.adjustColor(run.color);
                    const X = (lx + it.x) * s, Y = -base * s, hpx = run.h * s;
                    if (hpx < 1.2) continue;
                    ctx.fillStyle = col2; ctx.strokeStyle = col2;
                    if (run.stack) {
                        const sh = run.h * 0.7, sub = Object.assign({}, run, { h: sh });
                        this.richRunText(run.stack.a, sub, rf, X, Y - run.h * 0.55 * s, s);
                        this.richRunText(run.stack.b, sub, rf, X, Y + run.h * 0.25 * s + sh * s * 0.45, s);
                        if (run.stack.kind !== '^') { ctx.lineWidth = Math.max(1, hpx * 0.06); ctx.beginPath(); ctx.moveTo(X, Y - run.h * 0.42 * s); ctx.lineTo(X + it.w * s, Y - run.h * 0.42 * s); ctx.stroke(); }
                        continue;
                    }
                    this.richRunText(it.t, run, rf, X, Y, s);
                    if (run.u || run.o || run.k) {
                        ctx.lineWidth = Math.max(1, hpx * 0.07);
                        ctx.beginPath();
                        const x2 = X + it.w * s;
                        if (run.u) { ctx.moveTo(X, Y + hpx * 0.2); ctx.lineTo(x2, Y + hpx * 0.2); }
                        if (run.o) { ctx.moveTo(X, Y - hpx * 1.2); ctx.lineTo(x2, Y - hpx * 1.2); }
                        if (run.k) { ctx.moveTo(X, Y - hpx * 0.5); ctx.lineTo(x2, Y - hpx * 0.5); }
                        ctx.stroke();
                    }
                }
            }
            ctx.restore();
        }

        /** Draw one run of text at screen offset (X, Y = baseline) in the current rotated frame. */
        richRunText(t, run, rf, X, Y, s) {
            if (!t || !t.trim()) return;
            const ctx = this.ctx, wf = run.wf || 1, F = global.CadFonts;
            if (rf.shx && F.covers(rf.shx, t)) {
                const f = rf.shx, above = f.shx.above || 1, k0 = run.h * s / above;
                ctx.save(); ctx.lineWidth = 1; ctx.beginPath();
                let pen = 0;
                for (const ch of t) {
                    const gl = F.glyphFor(f, ch);
                    if (!gl || !gl.g) { pen += 0.6 * above; continue; }
                    const kk = above / gl.font.above;
                    for (const path of gl.g.paths) for (let i = 0; i < path.length; i += 2) {
                        const px = X + (pen + path[i] * kk) * k0 * wf, py = Y - path[i + 1] * kk * k0;
                        if (i) ctx.lineTo(px, py); else ctx.moveTo(px, py);
                    }
                    pen += gl.g.adv[0] * kk;
                }
                ctx.stroke(); ctx.restore();
                return;
            }
            const px = run.h * s * (rf.ratio || FONT_RATIO);
            ctx.save();
            ctx.font = (rf.italic ? 'italic ' : '') + (rf.bold ? 'bold ' : '') + px.toFixed(2) + 'px ' + (rf.css || FONT);
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
            ctx.translate(X, Y); if (wf !== 1) ctx.scale(wf, 1);
            if (run.q) ctx.transform(1, 0, -Math.tan(run.q * Math.PI / 180), 1, 0, 0);
            ctx.fillText(t, 0, 0);
            ctx.restore();
        }

        /** Image object for an embedded picture (data URL); redraws once it has decoded. */
        embedImage(ent) {
            const c = this._embeds || (this._embeds = new Map());
            let img = c.get(ent.embed);
            if (!img) {
                img = new Image();
                img.onload = () => { this.invalidate(); };
                img.src = ent.embed;
                c.set(ent.embed, img);
            }
            return img;
        }

        drawHatch(ent, m, color, rc, scale) {
            const ctx = this.ctx;
            const path = ctx.createPath2D ? ctx.createPath2D() : new Path2D();
            for (const loop of ent.loops || []) {
                const pts = Core.polylinePoints({ points: loop, isClosed: true }, 48);
                pts.forEach((q, i) => { const p = M.apply(m, q.x, q.y); if (i) path.lineTo(p.x, p.y); else path.moveTo(p.x, p.y); });
                path.closePath();
            }
            if (rc && rc.highlight) { ctx.strokeStyle = color; ctx.lineWidth = 1.5; ctx.stroke(path); return; }
            const pattern = (ent.pattern || '').toUpperCase();
            if (ent.solid || pattern === 'SOLID' || !ent.patternLines || !ent.patternLines.length) {
                ctx.fillStyle = color;
                ctx.globalAlpha = (ent.solid || pattern === 'SOLID') ? 1 : 0.25;
                ctx.fill(path, 'evenodd');
                ctx.globalAlpha = 1;
                return;
            }
            // Pattern lines
            const all = []; (ent.loops || []).forEach(l => l.forEach(p => all.push(p)));
            const bb = CadEngine.bboxOfPoints(all);
            if (!bb) return;
            let totalLines = 0;
            const plans = [];
            for (const pl of ent.patternLines) {
                const a = pl.angle * Math.PI / 180, dx = Math.cos(a), dy = Math.sin(a);
                const nx = -dy, ny = dx;
                const spacing = pl.ox * nx + pl.oy * ny;
                if (Math.abs(spacing) < 1e-12) continue;
                if (Math.abs(spacing) * scale < 3) { totalLines = Infinity; break; }
                const corners = [[bb.minX, bb.minY], [bb.maxX, bb.minY], [bb.maxX, bb.maxY], [bb.minX, bb.maxY]];
                let kmin = Infinity, kmax = -Infinity;
                for (const [x, y] of corners) { const k = ((x - pl.bx) * nx + (y - pl.by) * ny) / spacing; kmin = Math.min(kmin, k); kmax = Math.max(kmax, k); }
                kmin = Math.floor(kmin); kmax = Math.ceil(kmax);
                totalLines += kmax - kmin;
                plans.push({ pl, dx, dy, kmin, kmax, corners });
            }
            if (totalLines > 4000) {
                ctx.fillStyle = color; ctx.globalAlpha = 0.3; ctx.fill(path, 'evenodd'); ctx.globalAlpha = 1; return;
            }
            ctx.save();
            ctx.clip(path, 'evenodd');
            ctx.strokeStyle = color; ctx.lineWidth = 1;
            for (const { pl, dx, dy, kmin, kmax, corners } of plans) {
                let dash = null;
                if (pl.dashes && pl.dashes.length) {
                    const arr = []; let tot = 0;
                    for (const v of pl.dashes) { const len = v === 0 ? 0.8 : Math.abs(v) * scale; tot += len; if (arr.length % 2 === (v < 0 ? 0 : 1)) { if (arr.length) arr[arr.length - 1] += len; else arr.push(0.0001, len); } else arr.push(len); }
                    if (arr.length % 2) arr.push(0.0001);
                    if (tot >= 3) dash = arr;
                }
                ctx.setLineDash(dash || []);
                ctx.beginPath();
                for (let k = kmin; k <= kmax; k++) {
                    const ox = pl.bx + k * pl.ox, oy = pl.by + k * pl.oy;
                    let tmin = Infinity, tmax = -Infinity;
                    for (const [x, y] of corners) { const t = (x - ox) * dx + (y - oy) * dy; tmin = Math.min(tmin, t); tmax = Math.max(tmax, t); }
                    if (dash && pl.dashes.length) {
                        const plen = pl.dashes.reduce((s, v) => s + Math.abs(v), 0);
                        if (plen > 0) tmin = Math.floor(tmin / plen) * plen;
                    }
                    const p1 = M.apply(m, ox + dx * tmin, oy + dy * tmin), p2 = M.apply(m, ox + dx * tmax, oy + dy * tmax);
                    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
                }
                ctx.stroke();
            }
            ctx.restore();
            ctx.setLineDash([]);
        }

        drawInsert(ent, m, rc, view, depth, st, color) {
            const blk = this.drawing.blocks[ent.name];
            if (blk && depth < MAX_DEPTH) {
                const child = rc && rc.highlight ? rc : { layer: st.layer, color: st.color, lt: st.lt, lw: st.lw };
                const cols = ent.cols || 1, rows = ent.rows || 1;
                for (let r = 0; r < rows; r++) {
                    for (let c = 0; c < cols; c++) {
                        const bm = M.mul(m, this.insertCellMatrix(ent, blk, c, r));
                        if (view) {
                            const bb = this.blockBBox(ent.name, depth);
                            if (!bb) continue;
                            const sb = CadEngine.transformBBox(bb, bm);
                            if (sb.maxX < view.minX || sb.minX > view.maxX || sb.maxY < view.minY || sb.minY > view.maxY) continue;
                            if (sb.maxX - sb.minX < 1.5 && sb.maxY - sb.minY < 1.5) { // sub-pixel block → dot
                                this.flush(); this.ctx.fillStyle = color; this.ctx.fillRect(sb.minX, sb.minY, 1, 1); continue;
                            }
                        }
                        const list = blk.entities, grid = view ? this.spatialIndex(list, depth + 1) : null;
                        const wr = grid && CadEngine.worldRectOf(view, bm), order = grid && wr ? grid.query(wr) : null;
                        const cnt = order ? order.length : list.length;
                        for (let k = 0; k < cnt; k++) {
                            const e = list[order ? order[k] : k];
                            if (!(rc && rc.highlight) && e.layer !== '0' && !this.isLayerOn(e.layer)) continue;
                            this.drawEntity(e, bm, child, view, depth + 1);
                        }
                    }
                }
            }
            for (const a of ent.attribs || []) {
                if (!(rc && rc.highlight) && a.layer !== '0' && !this.isLayerOn(a.layer)) continue;
                this.drawEntity(a, m, rc && rc.highlight ? rc : { layer: st.layer, color: st.color, lt: st.lt, lw: st.lw }, view, depth + 1);
            }
        }

        dimTextHeight(ent, scale) {
            if (ent.textHeight) return ent.textHeight;
            const h = this.drawing.header;
            return (h.dimscale || 1) * (h.insunits === 1 || h.insunits === 2 ? 0.18 : 2.5);
        }

        drawSimpleDim(ent, m, color, width, scale) {
            const ctx = this.ctx;
            const ox = ent.offsetX || 0, oy = ent.offsetY || 0;
            let a = { x: ent.x1 + ox, y: ent.y1 + oy }, b = { x: ent.x2 + ox, y: ent.y2 + oy };
            const explicit = ent.lx1 !== undefined;
            if (explicit) { a = { x: ent.lx1, y: ent.ly1 }; b = { x: ent.lx2, y: ent.ly2 }; }
            this.beginStroke(color, width, null);
            const P = (p) => M.apply(m, p.x, p.y);
            if (explicit) {
                const e1 = P({ x: ent.x1, y: ent.y1 }), e2 = P(a), e3 = P({ x: ent.x2, y: ent.y2 }), e4 = P(b);
                ctx.moveTo(e1.x, e1.y); ctx.lineTo(e2.x, e2.y); ctx.moveTo(e3.x, e3.y); ctx.lineTo(e4.x, e4.y);
            } else if (ox || oy) {
                const e1 = P({ x: ent.x1, y: ent.y1 }), e2 = P(a), e3 = P({ x: ent.x2, y: ent.y2 }), e4 = P(b);
                ctx.moveTo(e1.x, e1.y); ctx.lineTo(e2.x, e2.y); ctx.moveTo(e3.x, e3.y); ctx.lineTo(e4.x, e4.y);
            }
            const sa = P(a), sb = P(b);
            ctx.moveTo(sa.x, sa.y); ctx.lineTo(sb.x, sb.y);
            const ang = Math.atan2(sb.y - sa.y, sb.x - sa.x);
            const tl = Math.max(3, Math.min(9, this.dimTextHeight(ent) * 0.6 * scale));
            const arrowType = this.drawing.header.dimArrow || 'tick';
            if (arrowType === 'tick') for (const p of [sa, sb]) {
                ctx.moveTo(p.x - Math.cos(ang + Math.PI / 4) * tl, p.y - Math.sin(ang + Math.PI / 4) * tl);
                ctx.lineTo(p.x + Math.cos(ang + Math.PI / 4) * tl, p.y + Math.sin(ang + Math.PI / 4) * tl);
            }
            this.flush();
            if (arrowType === 'arrow') { this.arrowHead(sa, ang + Math.PI, color, tl * 1.6); this.arrowHead(sb, ang, color, tl * 1.6); }
            else if (arrowType === 'dot') { ctx.fillStyle = color; for (const p of [sa, sb]) { ctx.beginPath(); ctx.arc(p.x, p.y, Math.max(1.5, tl * 0.4), 0, Math.PI * 2); ctx.fill(); } }
            const len = Math.hypot(b.x - a.x, b.y - a.y);
            const dp = this.drawing.header.dimPrec;
            const fmtLen = v => { if (dp === undefined || dp === null || dp === '') return Core.Units.length(v); const sv = Core.Units.precision; Core.Units.precision = +dp; const s = Core.Units.length(v); Core.Units.precision = sv; return s; };
            const txt = ent.text || fmtLen(ent.measurement || len).replace(/ (mm|cm|m|in|ft)$/, '') + (this.drawing.header.dimSuffix || '');
            let wAng = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
            if (wAng > 90.01) wAng -= 180; if (wAng < -89.99) wAng += 180;
            const th = ent.textHeight || Math.max(this.dimTextHeight(ent), len / 40);
            const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
            const nr = (wAng + 90) * Math.PI / 180;
            this.fillText({ type: 'TEXT', x: mx + Math.cos(nr) * th * 0.6, y: my + Math.sin(nr) * th * 0.6, height: th, rotation: wAng, text: txt, halign: 1, valign: 1 }, m, color, scale);
        }

        drawToolDim(ent, m, color, width, scale) {
            const ctx = this.ctx;
            const P = (x, y) => M.apply(m, x, y);
            const th = this.dimTextHeight(ent);
            this.beginStroke(color, width, null);
            if (ent.type === 'RADIAL_DIM') {
                const c = P(ent.cx, ent.cy), e = P(ent.ex, ent.ey);
                ctx.moveTo(c.x, c.y); ctx.lineTo(e.x, e.y);
                this.flush();
                this.arrowHead(e, Math.atan2(e.y - c.y, e.x - c.x), color, Math.max(4, th * scale * 0.8));
                this.fillText({ type: 'TEXT', x: (ent.cx + ent.ex) / 2, y: (ent.cy + ent.ey) / 2, height: th, rotation: 0, text: ent.text || '', halign: 1, valign: 1 }, m, color, scale);
            } else if (ent.type === 'DIAMETER_DIM') {
                const a = (ent.angle || 0) * Math.PI / 180, r = ent.radius;
                const p1 = P(ent.cx + r * Math.cos(a), ent.cy + r * Math.sin(a)), p2 = P(ent.cx - r * Math.cos(a), ent.cy - r * Math.sin(a));
                ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
                this.flush();
                const sa = Math.atan2(p1.y - p2.y, p1.x - p2.x);
                this.arrowHead(p1, sa, color, Math.max(4, th * scale * 0.8)); this.arrowHead(p2, sa + Math.PI, color, Math.max(4, th * scale * 0.8));
                this.fillText({ type: 'TEXT', x: ent.cx, y: ent.cy, height: th, rotation: 0, text: ent.text || '', halign: 1, valign: 1 }, m, color, scale);
            } else if (ent.type === 'ARCLEN_DIM') {
                // dimension arc concentric with the measured arc, extension lines from its ends, arrows, ⌒ text
                const r = ent.radius, ro = ent.ro || r;
                const sa = ent.startAngle, sw = Core.arcSweep(ent.startAngle, ent.endAngle), ea = sa + sw;
                this.pathArc(ent.cx, ent.cy, r, sa, ea, m, false);
                for (const a of [sa, ea]) {
                    const c = Math.cos(a * Math.PI / 180), s2 = Math.sin(a * Math.PI / 180);
                    const g = th * 0.4 * (r > ro ? 1 : -1);
                    const p1 = P(ent.cx + (ro + g) * c, ent.cy + (ro + g) * s2), p2 = P(ent.cx + (r + g) * c, ent.cy + (r + g) * s2);
                    ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y);
                }
                this.flush();
                const L = Math.max(4, th * scale * 0.8);
                const tip = (a, dir) => { const c = Math.cos(a * Math.PI / 180), s2 = Math.sin(a * Math.PI / 180); const p = P(ent.cx + r * c, ent.cy + r * s2); const t = P(ent.cx + r * c - s2 * dir, ent.cy + r * s2 + c * dir); this.arrowHead(p, Math.atan2(p.y - t.y, p.x - t.x), color, L); };
                tip(sa, 1); tip(ea, -1);
                const mid = (sa + sw / 2) * Math.PI / 180;
                let rot = mid * 180 / Math.PI - 90; if (rot > 90) rot -= 180; if (rot < -90) rot += 180;
                this.fillText({ type: 'TEXT', x: ent.cx + (r + th * 0.7) * Math.cos(mid), y: ent.cy + (r + th * 0.7) * Math.sin(mid), height: th, rotation: rot, text: ent.text || '', halign: 4 }, m, color, scale);
            } else {
                const r = ent.radius || 80;
                const s = Math.min(ent.startAngle, ent.endAngle), e = Math.max(ent.startAngle, ent.endAngle);
                this.pathArc(ent.cx, ent.cy, r, s, e, m, false);
                this.flush();
                const mid = (s + e) / 2 * Math.PI / 180;
                this.fillText({ type: 'TEXT', x: ent.cx + (r + th) * Math.cos(mid), y: ent.cy + (r + th) * Math.sin(mid), height: th, rotation: 0, text: ent.text || '', halign: 4 }, m, color, scale);
            }
        }

        arrowHead(p, ang, color, L) {
            const ctx = this.ctx;
            ctx.fillStyle = color; ctx.beginPath(); ctx.moveTo(p.x, p.y);
            ctx.lineTo(p.x - L * Math.cos(ang - 0.3), p.y - L * Math.sin(ang - 0.3));
            ctx.lineTo(p.x - L * Math.cos(ang + 0.3), p.y - L * Math.sin(ang + 0.3));
            ctx.closePath(); ctx.fill();
        }

        drawViewport(vp, m, color, rc) {
            const ctx = this.ctx;
            this.flush();
            const c1 = M.apply(m, vp.cx - vp.w / 2, vp.cy - vp.h / 2), c2 = M.apply(m, vp.cx + vp.w / 2, vp.cy + vp.h / 2);
            const x = Math.min(c1.x, c2.x), y = Math.min(c1.y, c2.y), w = Math.abs(c2.x - c1.x), h = Math.abs(c2.y - c1.y);
            if (!(rc && rc.highlight) && !vp.off && vp.viewHeight > 0 && w > 2 && h > 2) {
                const k = vp.h / vp.viewHeight;
                let vmx = M.translate(vp.cx, vp.cy);
                if (vp.twist) vmx = M.mul(vmx, M.rotate(-vp.twist * Math.PI / 180));
                vmx = M.mul(vmx, M.scale(k));
                vmx = M.mul(vmx, M.translate(-vp.viewX, -vp.viewY));
                const mm = M.mul(m, vmx);
                ctx.save();
                ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip();
                const view = { minX: Math.max(-20, x), minY: Math.max(-20, y), maxX: Math.min(this.width + 20, x + w), maxY: Math.min(this.height + 20, y + h) };
                const saved = this.batch; this.batch = { key: null, open: false };
                const all = this.drawing.entities, grid = this.spatialIndex(all, 0), wr = grid && CadEngine.worldRectOf(view, mm);
                const order = grid && wr ? grid.query(wr) : null, cnt = order ? order.length : all.length;
                for (let k = 0; k < cnt; k++) {
                    const ent = all[order ? order[k] : k];
                    if ((ent.space && ent.space !== 'model') || !this.isLayerOn(ent.layer)) continue;
                    this.drawEntity(ent, mm, null, view, 1);
                }
                this.flush();
                this.batch = saved;
                ctx.restore();
            }
            ctx.strokeStyle = (rc && rc.highlight) ? color : (this.isLight() ? 'rgba(0,0,0,0.35)' : 'rgba(255,255,255,0.3)');
            ctx.lineWidth = (rc && rc.highlight) ? 2 : 1;
            ctx.strokeRect(x, y, w, h);
        }

        drawGrid() {
            const ctx = this.ctx;
            const target = 40 / this.zoom;
            const p10 = Math.pow(10, Math.floor(Math.log10(target)));
            let step = p10;
            if (target / p10 > 5) step = p10 * 10; else if (target / p10 > 2) step = p10 * 5; else if (target / p10 > 1) step = p10 * 2;
            const tl = this.screenToWorld(0, 0), br = this.screenToWorld(this.width, this.height);
            const sx = Math.floor(tl.x / step) * step, ex = Math.ceil(br.x / step) * step;
            const sy = Math.floor(br.y / step) * step, ey = Math.ceil(tl.y / step) * step;
            if ((ex - sx) / step > 400 || (ey - sy) / step > 400) return;
            const minor = this.isLight() ? 'rgba(0,0,0,0.06)' : 'rgba(255,255,255,0.05)';
            const major = this.isLight() ? 'rgba(0,0,0,0.12)' : 'rgba(255,255,255,0.10)';
            for (const pass of [0, 1]) {
                ctx.strokeStyle = pass ? major : minor; ctx.lineWidth = 1; ctx.beginPath();
                for (let x = sx; x <= ex; x += step) {
                    const isMajor = Math.abs(Math.round(x / step) % 5) === 0;
                    if (isMajor !== !!pass) continue;
                    const s = Math.round(this.panX + x * this.zoom) + 0.5; ctx.moveTo(s, 0); ctx.lineTo(s, this.height);
                }
                for (let y = sy; y <= ey; y += step) {
                    const isMajor = Math.abs(Math.round(y / step) % 5) === 0;
                    if (isMajor !== !!pass) continue;
                    const s = Math.round(this.panY - y * this.zoom) + 0.5; ctx.moveTo(0, s); ctx.lineTo(this.width, s);
                }
                ctx.stroke();
            }
        }

        drawUcsIcon() {
            const ctx = this.ctx, x = 18, y = this.height - 18;
            ctx.lineWidth = 1.5;
            ctx.strokeStyle = '#E5484D'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + 28, y); ctx.stroke();
            ctx.strokeStyle = '#30A46C'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y - 28); ctx.stroke();
            ctx.font = '10px sans-serif'; ctx.fillStyle = '#E5484D'; ctx.fillText('X', x + 31, y + 4);
            ctx.fillStyle = '#30A46C'; ctx.fillText('Y', x - 3, y - 32);
        }

        drawSnapMarker(snap) {
            const ctx = this.ctx, pt = this.worldToScreen(snap.x, snap.y);
            ctx.strokeStyle = '#FFB224'; ctx.lineWidth = 2; ctx.setLineDash([]);
            const s = 7;
            ctx.beginPath();
            switch (snap.type) {
                case 'ENDPOINT': ctx.rect(pt.x - s, pt.y - s, s * 2, s * 2); break;
                case 'MIDPOINT': ctx.moveTo(pt.x, pt.y - s); ctx.lineTo(pt.x - s, pt.y + s * 0.8); ctx.lineTo(pt.x + s, pt.y + s * 0.8); ctx.closePath(); break;
                case 'CENTER': ctx.arc(pt.x, pt.y, s, 0, Math.PI * 2); break;
                case 'QUADRANT': ctx.moveTo(pt.x, pt.y - s); ctx.lineTo(pt.x + s, pt.y); ctx.lineTo(pt.x, pt.y + s); ctx.lineTo(pt.x - s, pt.y); ctx.closePath(); break;
                case 'INTERSECTION': ctx.moveTo(pt.x - s, pt.y - s); ctx.lineTo(pt.x + s, pt.y + s); ctx.moveTo(pt.x + s, pt.y - s); ctx.lineTo(pt.x - s, pt.y + s); break;
                case 'PERPENDICULAR': ctx.moveTo(pt.x - s, pt.y - s); ctx.lineTo(pt.x - s, pt.y + s); ctx.lineTo(pt.x + s, pt.y + s); ctx.moveTo(pt.x - s, pt.y); ctx.lineTo(pt.x, pt.y); ctx.lineTo(pt.x, pt.y + s); break;
                case 'NODE': ctx.arc(pt.x, pt.y, s, 0, Math.PI * 2); ctx.moveTo(pt.x - s, pt.y - s); ctx.lineTo(pt.x + s, pt.y + s); ctx.moveTo(pt.x + s, pt.y - s); ctx.lineTo(pt.x - s, pt.y + s); break;
                case 'INSERTION': ctx.rect(pt.x - s, pt.y - s, s, s); ctx.rect(pt.x, pt.y, s, s); break;
                default: ctx.moveTo(pt.x - s, pt.y - s); ctx.lineTo(pt.x + s, pt.y - s); ctx.lineTo(pt.x - s, pt.y + s); ctx.lineTo(pt.x + s, pt.y + s); ctx.closePath();
            }
            ctx.stroke();
            const label = { ENDPOINT: 'Endpoint', MIDPOINT: 'Midpoint', CENTER: 'Center', QUADRANT: 'Quadrant', INTERSECTION: 'Intersection', PERPENDICULAR: 'Perpendicular', NEAREST: 'Nearest', NODE: 'Node', INSERTION: 'Insertion' }[snap.type];
            if (label) {
                ctx.font = '11px sans-serif';
                const w = ctx.measureText(label).width + 10;
                ctx.fillStyle = 'rgba(20,22,26,0.85)'; ctx.fillRect(pt.x + 12, pt.y + 10, w, 18);
                ctx.fillStyle = '#FFB224'; ctx.fillText(label, pt.x + 17, pt.y + 23);
            }
        }

        drawSelectionRect() {
            const ctx = this.ctx;
            const x = Math.min(this.selRectStart.x, this.selRectEnd.x), y = Math.min(this.selRectStart.y, this.selRectEnd.y);
            const w = Math.abs(this.selRectEnd.x - this.selRectStart.x), h = Math.abs(this.selRectEnd.y - this.selRectStart.y);
            const isWindow = this.selRectEnd.x > this.selRectStart.x;
            ctx.strokeStyle = isWindow ? '#3B82F6' : '#22C55E';
            ctx.fillStyle = isWindow ? 'rgba(59,130,246,0.12)' : 'rgba(34,197,94,0.12)';
            ctx.setLineDash(isWindow ? [] : [6, 4]); ctx.lineWidth = 1.5;
            ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); ctx.setLineDash([]);
        }

        drawCrosshair() {
            const ctx = this.ctx, cx = this.crosshairPos.x, cy = this.crosshairPos.y;
            ctx.strokeStyle = this.isLight() ? 'rgba(0,0,0,0.45)' : 'rgba(255,255,255,0.5)'; ctx.lineWidth = 1;
            const L = this.loupe ? 26 : 40;
            ctx.beginPath(); ctx.moveTo(cx - L, cy); ctx.lineTo(cx + L, cy); ctx.moveTo(cx, cy - L); ctx.lineTo(cx, cy + L); ctx.stroke();
            ctx.strokeRect(cx - 4, cy - 4, 8, 8);
        }

        drawLoupe() {
            const ctx = this.ctx, d = this.dpr;
            const R = 62, zoomK = 2;
            const cx = this.crosshairPos.x, cy = this.crosshairPos.y;
            let lx = cx, ly = cy - R - 54;
            if (ly - R < 4) ly = cy + R + 54;
            lx = Math.max(R + 4, Math.min(this.width - R - 4, lx));
            const src = R / zoomK;
            ctx.save();
            ctx.setTransform(1, 0, 0, 1, 0, 0);
            ctx.beginPath(); ctx.arc(lx * d, ly * d, R * d, 0, Math.PI * 2); ctx.closePath();
            ctx.fillStyle = this.bgColor(); ctx.fill();
            ctx.clip();
            try { ctx.drawImage(this.canvas, (cx - src) * d, (cy - src) * d, src * 2 * d, src * 2 * d, (lx - R) * d, (ly - R) * d, R * 2 * d, R * 2 * d); } catch (e) { /* ignore */ }
            ctx.restore();
            ctx.beginPath(); ctx.arc(lx, ly, R, 0, Math.PI * 2);
            ctx.strokeStyle = '#4FC3F7'; ctx.lineWidth = 2; ctx.stroke();
        }

        // ── Grips ────────────────────────────────────────────────────────
        getGrips(ent) {
            const g = [];
            const add = (x, y, apply, kind) => g.push({ x, y, apply, kind: kind || 'point' });
            switch (ent.type) {
                case 'LINE': case 'DIMENSION': case 'ALIGNED_DIM': case 'XLINE': case 'RAY':
                    if (ent.type === 'DIMENSION' && ent.block) break;
                    add(ent.x1, ent.y1, (e, p) => { e.x1 = p.x; e.y1 = p.y; });
                    add(ent.x2, ent.y2, (e, p) => { e.x2 = p.x; e.y2 = p.y; });
                    if (ent.lx1 !== undefined) { add((ent.lx1 + ent.lx2) / 2, (ent.ly1 + ent.ly2) / 2, (e, p, o) => { const dx = p.x - (o.lx1 + o.lx2) / 2, dy = p.y - (o.ly1 + o.ly2) / 2; e.lx1 = o.lx1 + dx; e.ly1 = o.ly1 + dy; e.lx2 = o.lx2 + dx; e.ly2 = o.ly2 + dy; }); break; }
                    add((ent.x1 + ent.x2) / 2, (ent.y1 + ent.y2) / 2, (e, p, o) => { const dx = p.x - (o.x1 + o.x2) / 2, dy = p.y - (o.y1 + o.y2) / 2; e.x1 = o.x1 + dx; e.y1 = o.y1 + dy; e.x2 = o.x2 + dx; e.y2 = o.y2 + dy; }, 'move');
                    break;
                case 'CIRCLE':
                    add(ent.cx, ent.cy, (e, p) => { e.cx = p.x; e.cy = p.y; }, 'move');
                    [0, 90, 180, 270].forEach(a => add(ent.cx + ent.r * Math.cos(a * Math.PI / 180), ent.cy + ent.r * Math.sin(a * Math.PI / 180), (e, p) => { e.r = Math.max(1e-6, Math.hypot(p.x - e.cx, p.y - e.cy)); }));
                    break;
                case 'ARC': {
                    add(ent.cx, ent.cy, (e, p) => { e.cx = p.x; e.cy = p.y; }, 'move');
                    const sa = ent.startAngle * Math.PI / 180, ea = ent.endAngle * Math.PI / 180;
                    add(ent.cx + ent.r * Math.cos(sa), ent.cy + ent.r * Math.sin(sa), (e, p) => { e.startAngle = Math.atan2(p.y - e.cy, p.x - e.cx) * 180 / Math.PI; });
                    add(ent.cx + ent.r * Math.cos(ea), ent.cy + ent.r * Math.sin(ea), (e, p) => { e.endAngle = Math.atan2(p.y - e.cy, p.x - e.cx) * 180 / Math.PI; });
                    const mid = (ent.startAngle + Core.arcSweep(ent.startAngle, ent.endAngle) / 2) * Math.PI / 180;
                    add(ent.cx + ent.r * Math.cos(mid), ent.cy + ent.r * Math.sin(mid), (e, p) => { e.r = Math.max(1e-6, Math.hypot(p.x - e.cx, p.y - e.cy)); });
                    break;
                }
                case 'ELLIPSE':
                    add(ent.cx, ent.cy, (e, p) => { e.cx = p.x; e.cy = p.y; }, 'move');
                    break;
                case 'LWPOLYLINE': case 'LEADER':
                    if ((ent.points || []).length > 200) break;
                    ent.points.forEach((pt, i) => add(pt.x, pt.y, (e, p) => { e.points[i].x = p.x; e.points[i].y = p.y; }));
                    break;
                case 'SPLINE': {
                    const arr = ent.fitPoints && ent.fitPoints.length ? 'fitPoints' : 'controlPoints';
                    (ent[arr] || []).forEach((pt, i) => add(pt.x, pt.y, (e, p) => { e[arr][i].x = p.x; e[arr][i].y = p.y; if (arr === 'fitPoints') e.knots = []; e.renderPoints = Core.splineRenderPoints(e); }));
                    break;
                }
                case 'TEXT': case 'MTEXT': case 'INSERT': case 'POINT': case 'PHOTO':
                    add(ent.x, ent.y, (e, p, o) => {
                        const dx = p.x - o.x, dy = p.y - o.y; e.x = p.x; e.y = p.y;
                        if (e.attribs && o.attribs) e.attribs.forEach((a, i) => { a.x = o.attribs[i].x + dx; a.y = o.attribs[i].y + dy; });
                    }, 'move');
                    break;
                case 'SOLID': case 'WIPEOUT': case 'IMAGE':
                    (ent.pts || []).forEach((pt, i) => add(pt.x, pt.y, (e, p) => { e.pts[i].x = p.x; e.pts[i].y = p.y; }));
                    break;
                case 'RADIAL_DIM': add(ent.ex, ent.ey, (e, p) => { e.ex = p.x; e.ey = p.y; }); break;
            }
            return g;
        }

        drawGrips(ent) {
            const ctx = this.ctx;
            for (const gr of this.getGrips(ent)) {
                const p = this.worldToScreen(gr.x, gr.y);
                ctx.fillStyle = gr.kind === 'move' ? '#2563EB' : '#3B82F6';
                ctx.strokeStyle = '#FFFFFF'; ctx.lineWidth = 1;
                ctx.fillRect(p.x - 5, p.y - 5, 10, 10); ctx.strokeRect(p.x - 5, p.y - 5, 10, 10);
            }
        }

        findGripAt(sx, sy) {
            if (!this.selectedEntities.size || this.selectedEntities.size > 60) return null;
            const tol = 22;
            let best = null, bd = tol;
            for (const ent of this.drawing.entities) {
                if (!this.selectedEntities.has(ent.id)) continue;
                const L = this.drawing.layers[ent.layer];
                if (L && L.locked) continue;
                for (const gr of this.getGrips(ent)) {
                    const p = this.worldToScreen(gr.x, gr.y);
                    const d = Math.hypot(p.x - sx, p.y - sy);
                    if (d < bd) { bd = d; best = { ent, grip: gr }; }
                }
            }
            return best;
        }

        // ── Hit testing ──────────────────────────────────────────────────
        findEntityAt(sx, sy, tolPx) {
            const tolScreen = tolPx || (this._lastPointerType === 'mouse' ? 8 : 16);
            const w = this.screenToWorld(sx, sy), tol = tolScreen / this.zoom;
            let best = null, bestD = Infinity;
            const ents = this.drawing.entities;
            const grid = this.spatialIndex(ents, 0);
            const order = grid ? grid.query({ minX: w.x - tol, minY: w.y - tol, maxX: w.x + tol, maxY: w.y + tol }) : null;
            for (let k = (order ? order.length : ents.length) - 1; k >= 0; k--) {
                const ent = ents[order ? order[k] : k];
                if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                const b = this.getEntityBBox(ent);
                if (!b) continue;
                if (!b.infinite && (w.x < b.minX - tol || w.x > b.maxX + tol || w.y < b.minY - tol || w.y > b.maxY + tol)) continue;
                const d = this.distanceToEntity(ent, w.x, w.y, tol, 0);
                if (d <= tol && d < bestD) { bestD = d; best = ent; if (d === 0 && ent.type !== 'HATCH') break; }
            }
            return best;
        }

        findAllEntitiesAt(sx, sy, tolPx, maxHits = 10) {
            const tolScreen = tolPx || (this._lastPointerType === 'mouse' ? 8 : 16);
            const w = this.screenToWorld(sx, sy), tol = tolScreen / this.zoom;
            const results = [];
            const ents = this.drawing.entities;
            const grid = this.spatialIndex(ents, 0);
            const order = grid ? grid.query({ minX: w.x - tol, minY: w.y - tol, maxX: w.x + tol, maxY: w.y + tol }) : null;
            const seen = new Set();
            const cnt = order ? order.length : ents.length;
            for (let k = cnt - 1; k >= 0; k--) {
                const ent = ents[order ? order[k] : k];
                if (!ent || seen.has(ent.id)) continue;
                if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                const b = this.getEntityBBox(ent);
                if (!b) continue;
                if (!b.infinite && (w.x < b.minX - tol || w.x > b.maxX + tol || w.y < b.minY - tol || w.y > b.maxY + tol)) continue;
                const d = this.distanceToEntity(ent, w.x, w.y, tol, 0);
                if (d <= tol) {
                    seen.add(ent.id);
                    const st = this.resolveStyle(ent);
                    let label = ent.type;
                    if (ent.type === 'INSERT') label = 'Block: ' + (ent.name || 'Block');
                    else if (ent.text) label = String(ent.text).slice(0, 24);
                    else if (ent.type === 'LINE') label = 'Line';
                    else if (ent.type === 'LWPOLYLINE') label = ent.isClosed ? 'Polyline (closed)' : 'Polyline';
                    results.push({ ent, distance: d, type: ent.type, layer: ent.layer, color: st.color, label });
                    if (results.length >= maxHits * 2) break;
                }
            }
            results.sort((a, b) => {
                const diff = a.distance - b.distance;
                if (Math.abs(diff) > 1e-4) return diff;
                if (a.type === 'HATCH' && b.type !== 'HATCH') return 1;
                if (b.type === 'HATCH' && a.type !== 'HATCH') return -1;
                return 0;
            });
            return results.slice(0, maxHits);
        }

        distanceToEntity(ent, x, y, tol, depth) {
            const D = Core.distToSeg;
            switch (ent.type) {
                case 'LINE': return D(x, y, ent.x1, ent.y1, ent.x2, ent.y2);
                case 'XLINE': case 'RAY': {
                    const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1, L = Math.hypot(dx, dy) || 1;
                    let t = ((x - ent.x1) * dx + (y - ent.y1) * dy) / (L * L);
                    if (ent.type === 'RAY' && t < 0) t = 0;
                    return Math.hypot(x - (ent.x1 + t * dx), y - (ent.y1 + t * dy));
                }
                case 'CIRCLE': return Math.abs(Math.hypot(x - ent.cx, y - ent.cy) - ent.r);
                case 'ARC': {
                    const a = Math.atan2(y - ent.cy, x - ent.cx) * 180 / Math.PI;
                    const sw = Core.arcSweep(ent.startAngle, ent.endAngle), rel = Core.arcSweep(ent.startAngle, a);
                    if (rel <= sw || rel >= 359.999) return Math.abs(Math.hypot(x - ent.cx, y - ent.cy) - ent.r);
                    const sa = ent.startAngle * Math.PI / 180, ea = ent.endAngle * Math.PI / 180;
                    return Math.min(Math.hypot(x - ent.cx - ent.r * Math.cos(sa), y - ent.cy - ent.r * Math.sin(sa)), Math.hypot(x - ent.cx - ent.r * Math.cos(ea), y - ent.cy - ent.r * Math.sin(ea)));
                }
                case 'TEXT': case 'MTEXT': {
                    const c = this.textCorners(ent);
                    if (Core.pointInPolygon(x, y, c)) return 0;
                    let d = Infinity; for (let i = 0; i < 4; i++) d = Math.min(d, D(x, y, c[i].x, c[i].y, c[(i + 1) % 4].x, c[(i + 1) % 4].y));
                    return d;
                }
                case 'POINT': return Math.hypot(x - ent.x, y - ent.y);
                case 'PHOTO': return Math.max(0, Math.hypot(x - ent.x, y - (ent.y + 16 / this.zoom)) - 14 / this.zoom);
                case 'SOLID': case 'WIPEOUT': case 'IMAGE': if (Core.pointInPolygon(x, y, ent.pts || [])) return 0; break;
                case 'HATCH': {
                    let inside = false;
                    for (const l of ent.loops || []) if (Core.pointInPolygon(x, y, Core.polylinePoints({ points: l, isClosed: true }, 24))) inside = !inside;
                    if (inside) return tol * 0.9;
                    break;
                }
                case 'INSERT': {
                    const blk = this.drawing.blocks[ent.name];
                    let best = Infinity;
                    if (blk && depth < 6) {
                        const cols = ent.cols || 1, rows = ent.rows || 1;
                        for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                            const bm = this.insertCellMatrix(ent, blk, c, r), inv = M.invert(bm);
                            const lp = M.apply(inv, x, y), s = M.scaleOf(bm) || 1, ltol = tol / s;
                            for (const e of blk.entities) {
                                if (e.isAttdef) continue;
                                const b = this.getEntityBBox(e, depth + 1);
                                if (!b || lp.x < b.minX - ltol || lp.x > b.maxX + ltol || lp.y < b.minY - ltol || lp.y > b.maxY + ltol) continue;
                                const d = this.distanceToEntity(e, lp.x, lp.y, ltol, depth + 1) * s;
                                if (d < best) best = d;
                                if (best === 0) return 0;
                            }
                        }
                    }
                    for (const a of ent.attribs || []) best = Math.min(best, this.distanceToEntity(a, x, y, tol, depth + 1));
                    return best;
                }
                case 'DIMENSION':
                    if (ent.block && this.drawing.blocks[ent.block]) {
                        let best = Infinity;
                        for (const e of this.drawing.blocks[ent.block].entities) best = Math.min(best, this.distanceToEntity(e, x, y, tol, depth + 1));
                        return best;
                    }
                    break;
                case 'VIEWPORT': {
                    const c = [{ x: ent.cx - ent.w / 2, y: ent.cy - ent.h / 2 }, { x: ent.cx + ent.w / 2, y: ent.cy - ent.h / 2 }, { x: ent.cx + ent.w / 2, y: ent.cy + ent.h / 2 }, { x: ent.cx - ent.w / 2, y: ent.cy + ent.h / 2 }];
                    let d = Infinity; for (let i = 0; i < 4; i++) d = Math.min(d, D(x, y, c[i].x, c[i].y, c[(i + 1) % 4].x, c[(i + 1) % 4].y));
                    return d;
                }
            }
            let d = Infinity;
            for (const pl of this.entityPolylines(ent)) {
                if (pl.length === 1) d = Math.min(d, Math.hypot(x - pl[0].x, y - pl[0].y));
                for (let i = 0; i < pl.length - 1; i++) d = Math.min(d, D(x, y, pl[i].x, pl[i].y, pl[i + 1].x, pl[i + 1].y));
            }
            return d;
        }

        entitiesInRect(screenRect, isWindow) {
            const a = this.screenToWorld(Math.min(screenRect.x1, screenRect.x2), Math.min(screenRect.y1, screenRect.y2));
            const b = this.screenToWorld(Math.max(screenRect.x1, screenRect.x2), Math.max(screenRect.y1, screenRect.y2));
            const r = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
            const out = [];
            for (const ent of this.drawing.entities) {
                if (!this.inSpace(ent) || !this.isLayerOn(ent.layer)) continue;
                const bb = this.getEntityBBox(ent);
                if (!bb || bb.infinite) continue;
                const inside = bb.minX >= r.minX && bb.maxX <= r.maxX && bb.minY >= r.minY && bb.maxY <= r.maxY;
                if (inside) { out.push(ent); continue; }
                if (isWindow) continue;
                if (bb.maxX < r.minX || bb.minX > r.maxX || bb.maxY < r.minY || bb.minY > r.maxY) continue;
                if (this.crossesRect(ent, r)) out.push(ent);
            }
            return out;
        }

        crossesRect(ent, r) {
            if (['INSERT', 'HATCH', 'TEXT', 'MTEXT', 'DIMENSION', 'SOLID', 'WIPEOUT', 'VIEWPORT'].includes(ent.type)) return true;
            const inR = p => p.x >= r.minX && p.x <= r.maxX && p.y >= r.minY && p.y <= r.maxY;
            const edges = [[{ x: r.minX, y: r.minY }, { x: r.maxX, y: r.minY }], [{ x: r.maxX, y: r.minY }, { x: r.maxX, y: r.maxY }], [{ x: r.maxX, y: r.maxY }, { x: r.minX, y: r.maxY }], [{ x: r.minX, y: r.maxY }, { x: r.minX, y: r.minY }]];
            for (const pl of this.entityPolylines(ent)) {
                for (let i = 0; i < pl.length; i++) {
                    if (inR(pl[i])) return true;
                    if (i < pl.length - 1) for (const [p, q] of edges) if (Core.segIntersect(pl[i], pl[i + 1], p, q)) return true;
                }
            }
            return false;
        }

        selectEntitiesInRect(screenRect, isWindow) {
            for (const e of this.entitiesInRect(screenRect, isWindow)) this.selectedEntities.add(e.id);
        }

        getSelected() { return this.drawing.entities.filter(e => this.selectedEntities.has(e.id)); }

        // ── Object snap ──────────────────────────────────────────────────
        findSnapPoint(wx, wy) {
            if (!this.snapEnabled) return null;
            const tol = this.snapTolerance * (this._lastPointerType === 'mouse' ? 1 : 1.6) / this.zoom;
            const cands = [];
            const segs = [];
            const modes = this.snapModes;
            const add = (x, y, type) => { if (modes[type]) cands.push({ x, y, type, d: Math.hypot(x - wx, y - wy) }); };
            const from = this.snapFrom;
            const visit = (ent, m, depth) => {
                const P = (x, y) => m ? M.apply(m, x, y) : { x, y };
                const addP = (x, y, type) => { const p = P(x, y); add(p.x, p.y, type); };
                const seg = (a, b) => { if (segs.length < 400) segs.push([P(a.x, a.y), P(b.x, b.y)]); };
                const nearestOnPolyline = (pts) => {
                    let bd = Infinity, bp = null;
                    for (let i = 0; i < pts.length - 1; i++) {
                        const a = P(pts[i].x, pts[i].y), b = P(pts[i + 1].x, pts[i + 1].y);
                        const dx = b.x - a.x, dy = b.y - a.y, l2 = dx * dx + dy * dy;
                        let t = l2 ? ((wx - a.x) * dx + (wy - a.y) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t));
                        const px = a.x + t * dx, py = a.y + t * dy, d = Math.hypot(px - wx, py - wy);
                        if (d < bd) { bd = d; bp = { x: px, y: py }; }
                        if (from && modes.PERPENDICULAR && l2) {
                            const tf = ((from.x - a.x) * dx + (from.y - a.y) * dy) / l2;
                            if (tf > 0 && tf < 1) add(a.x + tf * dx, a.y + tf * dy, 'PERPENDICULAR');
                        }
                    }
                    if (bp) add(bp.x, bp.y, 'NEAREST');
                };
                switch (ent.type) {
                    case 'LINE':
                        addP(ent.x1, ent.y1, 'ENDPOINT'); addP(ent.x2, ent.y2, 'ENDPOINT');
                        addP((ent.x1 + ent.x2) / 2, (ent.y1 + ent.y2) / 2, 'MIDPOINT');
                        seg({ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 });
                        nearestOnPolyline([{ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }]);
                        break;
                    case 'LWPOLYLINE': case 'LEADER': {
                        const pts = ent.points || [];
                        const n = pts.length;
                        for (let i = 0; i < n; i++) addP(pts[i].x, pts[i].y, 'ENDPOINT');
                        const segN = ent.isClosed ? n : n - 1;
                        for (let i = 0; i < segN; i++) {
                            const a = pts[i], b = pts[(i + 1) % n];
                            if (a.b) { const arc = Core.bulgeArc(a, b, a.b); if (arc) { addP(arc.cx, arc.cy, 'CENTER'); const am = arc.a1 + arc.sweep / 2; addP(arc.cx + arc.r * Math.cos(am), arc.cy + arc.r * Math.sin(am), 'MIDPOINT'); } }
                            else { addP((a.x + b.x) / 2, (a.y + b.y) / 2, 'MIDPOINT'); seg(a, b); }
                        }
                        nearestOnPolyline(Core.polylinePoints(ent, 48));
                        break;
                    }
                    case 'CIRCLE': case 'ARC': {
                        addP(ent.cx, ent.cy, 'CENTER');
                        const full = ent.type === 'CIRCLE';
                        for (const a of [0, 90, 180, 270]) {
                            if (!full && Core.arcSweep(ent.startAngle, a) > Core.arcSweep(ent.startAngle, ent.endAngle)) continue;
                            addP(ent.cx + ent.r * Math.cos(a * Math.PI / 180), ent.cy + ent.r * Math.sin(a * Math.PI / 180), 'QUADRANT');
                        }
                        if (!full) {
                            const sa = ent.startAngle * Math.PI / 180, ea = ent.endAngle * Math.PI / 180;
                            addP(ent.cx + ent.r * Math.cos(sa), ent.cy + ent.r * Math.sin(sa), 'ENDPOINT');
                            addP(ent.cx + ent.r * Math.cos(ea), ent.cy + ent.r * Math.sin(ea), 'ENDPOINT');
                            const mid = (ent.startAngle + Core.arcSweep(ent.startAngle, ent.endAngle) / 2) * Math.PI / 180;
                            addP(ent.cx + ent.r * Math.cos(mid), ent.cy + ent.r * Math.sin(mid), 'MIDPOINT');
                        }
                        const pts = this.entityPolylines(ent)[0];
                        for (let i = 0; i < pts.length - 1 && segs.length < 400; i++) seg(pts[i], pts[i + 1]);
                        nearestOnPolyline(pts);
                        break;
                    }
                    case 'ELLIPSE': {
                        addP(ent.cx, ent.cy, 'CENTER');
                        const r = ent.rotation * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
                        if (Core.isFullEllipse(ent)) [[ent.rx, 0], [-ent.rx, 0], [0, ent.ry], [0, -ent.ry]].forEach(([lx, ly]) => addP(ent.cx + lx * c - ly * s, ent.cy + lx * s + ly * c, 'QUADRANT'));
                        const pts = this.entityPolylines(ent)[0];
                        if (!Core.isFullEllipse(ent)) { addP(pts[0].x, pts[0].y, 'ENDPOINT'); addP(pts[pts.length - 1].x, pts[pts.length - 1].y, 'ENDPOINT'); }
                        nearestOnPolyline(pts);
                        break;
                    }
                    case 'SPLINE': {
                        const pts = Core.splinePts(ent);
                        if (pts.length) { addP(pts[0].x, pts[0].y, 'ENDPOINT'); addP(pts[pts.length - 1].x, pts[pts.length - 1].y, 'ENDPOINT'); }
                        nearestOnPolyline(pts);
                        break;
                    }
                    case 'POINT': addP(ent.x, ent.y, 'NODE'); break;
                    case 'TEXT': case 'MTEXT': addP(ent.x, ent.y, 'INSERTION'); break;
                    case 'SOLID': (ent.pts || []).forEach(p => addP(p.x, p.y, 'ENDPOINT')); break;
                    case 'DIMENSION': case 'ALIGNED_DIM':
                        if (ent.block && this.drawing.blocks[ent.block] && depth < 4) { for (const e of this.drawing.blocks[ent.block].entities) visit(e, m, depth + 1); }
                        else { addP(ent.x1, ent.y1, 'ENDPOINT'); addP(ent.x2, ent.y2, 'ENDPOINT'); }
                        break;
                    case 'INSERT': {
                        addP(ent.x, ent.y, 'INSERTION');
                        const blk = this.drawing.blocks[ent.name];
                        if (!blk || depth >= 4) break;
                        const bm = m ? M.mul(m, this.insertCellMatrix(ent, blk, 0, 0)) : this.insertCellMatrix(ent, blk, 0, 0);
                        const inv = M.invert(bm), lp = M.apply(inv, wx, wy), ltol = tol / (M.scaleOf(bm) || 1);
                        for (const e of blk.entities) {
                            if (e.isAttdef || (e.layer !== '0' && !this.isLayerOn(e.layer))) continue;
                            const b = this.getEntityBBox(e, depth + 1);
                            if (!b || lp.x < b.minX - ltol || lp.x > b.maxX + ltol || lp.y < b.minY - ltol || lp.y > b.maxY + ltol) continue;
                            visit(e, bm, depth + 1);
                        }
                        break;
                    }
                    case 'RADIAL_DIM': addP(ent.cx, ent.cy, 'CENTER'); addP(ent.ex, ent.ey, 'ENDPOINT'); break;
                }
            };
            const ents = this.drawing.entities;
            for (let i = 0; i < ents.length; i++) {
                const ent = ents[i];
                if (!this.inSpace(ent) || !this.isLayerOn(ent.layer) || ent.type === 'HATCH' || ent.id === 'temp_poly' || ent.id === 'temp_spline') continue;
                const b = this.getEntityBBox(ent);
                if (!b || b.infinite) continue;
                if (wx < b.minX - tol || wx > b.maxX + tol || wy < b.minY - tol || wy > b.maxY + tol) continue;
                visit(ent, null, 0);
            }
            if (modes.INTERSECTION && segs.length > 1) {
                const near = segs.filter(([a, b]) => Core.distToSeg(wx, wy, a.x, a.y, b.x, b.y) < tol * 2);
                for (let i = 0; i < near.length; i++) for (let j = i + 1; j < near.length; j++) {
                    const ip = Core.segIntersect(near[i][0], near[i][1], near[j][0], near[j][1]);
                    if (ip) add(ip.x, ip.y, 'INTERSECTION');
                }
            }
            let best = null;
            for (const c of cands) {
                if (c.d > tol) continue;
                if (!best) { best = c; continue; }
                const pc = SNAP_PRIORITY[c.type] || 5, pb = SNAP_PRIORITY[best.type] || 5;
                if (pc < pb || (pc === pb && c.d < best.d)) best = c;
            }
            return best ? { x: best.x, y: best.y, type: best.type } : null;
        }

        // ── Pointer / touch input ────────────────────────────────────────
        bindEvents() {
            const c = this.canvas;
            c.addEventListener('pointerdown', e => this.onPointerDown(e));
            c.addEventListener('pointermove', e => this.onPointerMove(e));
            c.addEventListener('pointerup', e => this.onPointerUp(e));
            c.addEventListener('pointercancel', e => this.onPointerCancel(e));
            c.addEventListener('pointerleave', e => { if (e.pointerType === 'mouse' && !this.pointers.size) { this.showCrosshair = false; this.activeSnapPoint = null; this.render(); } });
            c.addEventListener('contextmenu', e => e.preventDefault());
            c.addEventListener('wheel', e => {
                e.preventDefault();
                const r = c.getBoundingClientRect();
                if (!this._wheelT || performance.now() - this._wheelT > 400) this.pushViewState();
                this._wheelT = performance.now();
                const k = Math.pow(1.0018, -e.deltaY * (e.deltaMode === 1 ? 30 : 1));
                this.zoomAtScreenPoint(e.clientX - r.left, e.clientY - r.top, Math.max(0.5, Math.min(2, k)));
                this.settle();
            }, { passive: false });
        }

        localPos(e) { const r = this.canvas.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }

        tool() { return window.cadTools ? window.cadTools.currentTool : 'SELECT'; }
        isViewTool() { const t = this.tool(); return t === 'SELECT' || t === 'PAN' || !!(window.cadTools && window.cadTools.picking); }
        isSelectLike() { return window.cadTools ? window.cadTools.isSelectLike() : this.tool() === 'SELECT'; }

        updateAim(sx, sy) {
            this.crosshairPos.x = sx; this.crosshairPos.y = sy;
            const w = this.screenToWorld(sx, sy);
            this.crosshairPos.worldX = w.x; this.crosshairPos.worldY = w.y;
            const sketch = this.tool() === 'SKETCH';
            const prevSnap = this.activeSnapPoint;
            this.activeSnapPoint = (this.isViewTool() && !this.gesture?.grip) || sketch ? null : this.findSnapPoint(w.x, w.y);
            const sp = this.activeSnapPoint;
            if (sp && (!prevSnap || prevSnap.x !== sp.x || prevSnap.y !== sp.y) && window.cadHaptic) window.cadHaptic(1);
            const p = this.activeSnapPoint || w;
            if (this.onCoordChange) this.onCoordChange(p.x, p.y);
            if (window.cadTools && window.cadTools.onCanvasMove) window.cadTools.onCanvasMove(p, { screenX: sx, screenY: sy, dragging: !!(this.gesture && (this.gesture.kind === 'aim' || this.gesture.kind === 'mousedrag')) });
            return p;
        }

        onPointerDown(e) {
            // Stylus palm rejection: while a pen is in use, single touches are ignored (two-finger pinch still works)
            if (e.pointerType === 'pen') this._penTime = performance.now();
            if (e.pointerType === 'touch' && this._penTime && performance.now() - this._penTime < 1500) {
                const pos0 = this.localPos(e);
                this.palms = this.palms || new Map();
                this.palms.set(e.pointerId, { x: pos0.x, y: pos0.y, type: 'touch' });
                if (this.palms.size === 2 && !this.pointers.size) { this.palms.forEach((q, k) => this.pointers.set(k, q)); this.palms.clear(); this.startPinch(); }
                return;
            }
            this._lastPointerType = e.pointerType;
            const pos = this.localPos(e);
            try { this.canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ }
            this.pointers.set(e.pointerId, { x: pos.x, y: pos.y, type: e.pointerType });

            if (this.pointers.size === 2) { this.startPinch(); return; }
            if (this.pointers.size > 2) return;

            if (this.compareStatus && this.compareMode === 'split') {
                const splitPx = this.width * Math.max(0.02, Math.min(0.98, this.compareSplitPos !== undefined ? this.compareSplitPos : 0.5));
                if (Math.abs(pos.x - splitPx) < 28) {
                    this.gesture = { kind: 'splitdrag', start: pos, last: pos };
                    return;
                }
            }

            if (e.pointerType === 'mouse' && (e.button === 1 || e.button === 2)) {
                this.gesture = { kind: 'pan', last: pos }; this.pushViewState(); return;
            }
            if (e.pointerType === 'mouse' && e.button !== 0) return;

            const tool = this.tool();
            const g = { kind: 'pending', start: pos, last: pos, t: performance.now(), type: e.pointerType, shift: e.shiftKey };
            this.gesture = g;

            if (tool === 'PAN') { g.kind = 'pan'; this.pushViewState(); return; }
            if (this.isSelectLike()) {
                const grip = tool === 'SELECT' ? this.findGripAt(pos.x, pos.y) : null;
                if (grip) { g.gripCandidate = grip; }
                if (e.pointerType !== 'mouse') {
                    g.lpTimer = setTimeout(() => {
                        if (this.gesture === g && g.kind === 'pending') {
                            if (g.gripCandidate) { this.beginGrip(g); return; }
                            g.kind = 'window';
                            this.isSelecting = true; this.selRectStart = { ...g.start }; this.selRectEnd = { ...g.start };
                            if (navigator.vibrate) try { navigator.vibrate(15); } catch (err) { /* ignore */ }
                            if (window.cadTools) window.cadTools.setPrompt('Drag to select: → window (inside) · ← crossing (touching)');
                            this.render();
                        }
                    }, 420);
                }
            } else {
                // Drawing / modify tool: show aim immediately for touch
                if (e.pointerType !== 'mouse') {
                    this.showCrosshair = true;
                    this.updateAim(pos.x, pos.y);
                    this.render();
                }
            }
        }

        beginGrip(g) {
            g.kind = 'grip';
            g.grip = g.gripCandidate;
            g.orig = JSON.parse(JSON.stringify(g.grip.ent));
            this.snapFrom = { x: g.grip.grip.x, y: g.grip.grip.y };
            this.showCrosshair = true;
            if (g.type !== 'mouse') this.loupe = true;
            if (window.cadTools) window.cadTools.setPrompt('Drag the grip to the new location and release.');
        }

        onPointerMove(e) {
            if (this.palms && this.palms.has(e.pointerId)) return;
            const pos = this.localPos(e);
            const p = this.pointers.get(e.pointerId);
            if (p) { p.x = pos.x; p.y = pos.y; }
            if (this.gesture && this.gesture.kind === 'pinch') { if (this.pointers.size >= 2) this.movePinch(); return; }

            const g = this.gesture;
            if (g && g.kind === 'splitdrag') {
                this.compareSplitPos = Math.max(0.02, Math.min(0.98, pos.x / this.width));
                this.renderNow();
                return;
            }
            if (!g) {
                if (e.pointerType === 'pen') this._penTime = performance.now();
                if (e.pointerType === 'mouse' || e.pointerType === 'pen') {
                    this._lastPointerType = e.pointerType;
                    this.showCrosshair = true;
                    this.updateAim(pos.x, pos.y);
                    this.render();
                }
                return;
            }
            const moved = Math.hypot(pos.x - g.start.x, pos.y - g.start.y);
            const slop = g.type === 'mouse' ? 4 : g.type === 'pen' ? 6 : 10;
            if (g.kind === 'pending' && moved > slop) {
                clearTimeout(g.lpTimer);
                if (this.isSelectLike()) {
                    if (g.gripCandidate) this.beginGrip(g);
                    else if (g.type === 'mouse' || (g.type === 'pen' && !this.isViewTool())) { g.kind = 'window'; this.isSelecting = true; this.selRectStart = { ...g.start }; this.selRectEnd = { ...pos }; }
                    else { g.kind = 'pan'; this.pushViewState(); }
                } else {
                    g.kind = g.type === 'mouse' || g.type === 'pen' ? 'mousedrag' : 'aim';
                    if (g.kind === 'aim' && this.tool() !== 'SKETCH') this.loupe = true;
                }
            }
            switch (g.kind) {
                case 'pan':
                    this.panX += pos.x - g.last.x; this.panY += pos.y - g.last.y;
                    g.last = pos; this.viewChanged(); this.renderInteractive();
                    break;
                case 'window':
                    this.selRectEnd = { x: pos.x, y: pos.y }; this.render();
                    break;
                case 'grip': {
                    const wp = this.updateAimForGrip(pos);
                    const ent = g.grip.ent;
                    const orig = g.orig;
                    let pt = wp;
                    if (this.orthoEnabled) { const b = { x: g.grip.grip.x, y: g.grip.grip.y }; if (Math.abs(pt.x - b.x) > Math.abs(pt.y - b.y)) pt = { x: pt.x, y: b.y }; else pt = { x: b.x, y: pt.y }; }
                    // restore then apply (so 'move' grips are relative to original)
                    Object.keys(orig).forEach(k => { ent[k] = JSON.parse(JSON.stringify(orig[k])); });
                    g.grip.grip.apply(ent, pt, orig);
                    this.invalidate(ent);
                    this.render();
                    break;
                }
                case 'aim': case 'mousedrag':
                case 'pending':
                    if (g.kind !== 'pending' || g.type !== 'mouse') {
                        if (!this.isViewTool()) { this.showCrosshair = true; this.updateAim(pos.x, pos.y); this.render(); }
                    }
                    break;
            }
            g.last = pos;
        }

        updateAimForGrip(pos) {
            this.crosshairPos.x = pos.x; this.crosshairPos.y = pos.y;
            const w = this.screenToWorld(pos.x, pos.y);
            this.crosshairPos.worldX = w.x; this.crosshairPos.worldY = w.y;
            const g = this.gesture;
            // exclude the entity being edited from snapping
            const ent = g.grip.ent; const saveLayer = ent.layer;
            const hidden = '__grip_hidden__';
            this.drawing.layers[hidden] = { name: hidden, visible: false };
            ent.layer = hidden;
            this.activeSnapPoint = this.findSnapPoint(w.x, w.y);
            ent.layer = saveLayer; delete this.drawing.layers[hidden];
            const p = this.activeSnapPoint || w;
            if (this.onCoordChange) this.onCoordChange(p.x, p.y);
            return p;
        }

        onPointerUp(e) {
            if (this.palms && this.palms.delete(e.pointerId)) return;
            const pos = this.localPos(e);
            const wasPinch = this.gesture && this.gesture.kind === 'pinch';
            this.pointers.delete(e.pointerId);
            if (wasPinch) {
                if (this.pointers.size === 0) { this.gesture = null; this.settle(); }
                else this.gesture = { kind: 'consumed' };
                return;
            }
            const g = this.gesture;
            if (!g) return;
            if (this.pointers.size === 0) this.gesture = null;
            if (g.kind === 'splitdrag') return;
            clearTimeout(g.lpTimer);
            this.loupe = null;
            const tools = window.cadTools;
            switch (g.kind) {
                case 'pending': { // tap
                    const tool = this.tool();
                    if (this.isViewTool()) {
                        const now = performance.now();
                        if (this.lastTap && now - this.lastTap.t < 300 && Math.hypot(pos.x - this.lastTap.x, pos.y - this.lastTap.y) < 30 && g.type !== 'mouse') {
                            this.lastTap = null;
                            const hit = tool === 'SELECT' && tools && tools.onDoubleTap ? this.findEntityAt(pos.x, pos.y) : null;
                            if (hit) { tools.onDoubleTap(hit); return; }
                            this.pushViewState(); this.zoomAtScreenPoint(pos.x, pos.y, 2); this.settle();
                            return;
                        }
                        this.lastTap = { t: now, x: pos.x, y: pos.y };
                        if (tool !== 'PAN' && tools) tools.onCanvasClick(this.screenToWorld(pos.x, pos.y), { screenX: pos.x, screenY: pos.y, shiftKey: g.shift, pointerType: g.type });
                    } else {
                        const p = this.updateAim(pos.x, pos.y);
                        if (tools) tools.onCanvasClick(p, { screenX: pos.x, screenY: pos.y, shiftKey: g.shift, pointerType: g.type });
                        if (g.type !== 'mouse') { this.showCrosshair = false; this.activeSnapPoint = null; }
                    }
                    this.render();
                    break;
                }
                case 'aim': case 'mousedrag': {
                    const p = this.activeSnapPoint || this.screenToWorld(this.crosshairPos.x, this.crosshairPos.y);
                    if (tools) tools.onCanvasClick({ x: p.x, y: p.y }, { screenX: this.crosshairPos.x, screenY: this.crosshairPos.y, shiftKey: g.shift, pointerType: g.type });
                    if (g.type !== 'mouse') { this.showCrosshair = false; this.activeSnapPoint = null; }
                    this.render();
                    break;
                }
                case 'pan': this.settle(); break;
                case 'window': {
                    const w = Math.abs(this.selRectEnd.x - this.selRectStart.x), h = Math.abs(this.selRectEnd.y - this.selRectStart.y);
                    if (w > 4 || h > 4) {
                        if (!g.shift && !(tools && tools.additiveSelect)) this.selectedEntities.clear();
                        this.selectEntitiesInRect({ x1: this.selRectStart.x, y1: this.selRectStart.y, x2: this.selRectEnd.x, y2: this.selRectEnd.y }, this.selRectEnd.x > this.selRectStart.x);
                        if (tools) tools.notifySelection();
                    }
                    this.isSelecting = false; this.selRectStart = this.selRectEnd = null;
                    this.render();
                    break;
                }
                case 'grip': {
                    this.snapFrom = null; this.activeSnapPoint = null;
                    if (g.type !== 'mouse') this.showCrosshair = false;
                    if (tools) { tools.saveState(); tools.notifySelection(); tools.setPrompt('Grip edit applied.'); }
                    this.invalidate();
                    break;
                }
            }
        }

        onPointerCancel(e) {
            if (this.palms && this.palms.delete(e.pointerId)) return;
            this.pointers.delete(e.pointerId);
            const g = this.gesture;
            if (g && g.kind === 'grip' && g.orig) { Object.keys(g.orig).forEach(k => { g.grip.ent[k] = g.orig[k]; }); this.invalidate(g.grip.ent); }
            if (g) clearTimeout(g.lpTimer);
            if (!this.pointers.size) { this.gesture = null; this.loupe = null; this.isSelecting = false; this.settle(); }
        }

        startPinch() {
            const g = this.gesture;
            if (g) {
                clearTimeout(g.lpTimer);
                if (g.kind === 'grip' && g.orig) { Object.keys(g.orig).forEach(k => { g.grip.ent[k] = g.orig[k]; }); this.invalidate(g.grip.ent); }
            }
            this.isSelecting = false; this.selRectStart = this.selRectEnd = null; this.loupe = null;
            this.showCrosshair = false; this.activeSnapPoint = null;
            const [a, b] = [...this.pointers.values()];
            this.gesture = { kind: 'pinch', dist: Math.hypot(b.x - a.x, b.y - a.y), center: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 } };
            this.pushViewState();
        }

        movePinch() {
            const g = this.gesture;
            const [a, b] = [...this.pointers.values()];
            const dist = Math.hypot(b.x - a.x, b.y - a.y);
            const center = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
            if (g.dist > 0) {
                const before = this.screenToWorld(g.center.x, g.center.y);
                this.zoom = Math.max(1e-9, Math.min(1e9, this.zoom * dist / g.dist));
                this.panX = center.x - before.x * this.zoom;
                this.panY = center.y + before.y * this.zoom;
            }
            g.dist = dist; g.center = center;
            this.viewChanged();
            this.renderInteractive();
        }
    }

    /** Lookup key for external files: lower-case base name without extension. */
    CadEngine.fileKey = p => String(p || '').split(/[\\/]/).pop().replace(/\.[^.]*$/, '').toLowerCase();
    CadEngine.FONT = FONT;
    CadEngine.FONT_RATIO = FONT_RATIO;
    global.CadEngine = CadEngine;
    if (typeof module !== 'undefined' && module.exports) module.exports = CadEngine;
})(typeof window !== 'undefined' ? window : globalThis);
