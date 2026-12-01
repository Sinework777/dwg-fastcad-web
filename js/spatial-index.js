/**
 * SpatialGrid – uniform-grid spatial index over entity bounding boxes.
 * Used for view culling (model space, block contents, layout viewports) and for
 * tap picking, so a frame only touches the objects near the visible area.
 * query() returns indices in ascending order, preserving the drawing order.
 */
(function (global) {
    'use strict';
    class SpatialGrid {
        /** boxes: array of {minX,minY,maxX,maxY,infinite?} or null (null = never returned). */
        constructor(boxes) {
            const n = boxes.length;
            this.n = n;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const b of boxes) {
                if (!b || b.infinite) continue;
                if (b.minX < minX) minX = b.minX; if (b.minY < minY) minY = b.minY;
                if (b.maxX > maxX) maxX = b.maxX; if (b.maxY > maxY) maxY = b.maxY;
            }
            this.always = [];
            if (minX === Infinity) { this.cols = this.rows = 0; for (let i = 0; i < n; i++) if (boxes[i]) this.always.push(i); this.stamp = new Uint32Array(n); this.q = 0; return; }
            const w = Math.max(maxX - minX, 1e-9), h = Math.max(maxY - minY, 1e-9);
            const target = Math.max(1, Math.min(65536, n / 3));            // ~3 objects per cell
            let cols = Math.max(1, Math.round(Math.sqrt(target * w / h))), rows = Math.max(1, Math.round(target / cols));
            cols = Math.min(cols, 512); rows = Math.min(rows, 512);
            Object.assign(this, { minX, minY, cols, rows, cw: w / cols, ch: h / rows });
            const big = Math.max(cols, rows) * 0.25;
            const counts = new Uint32Array(cols * rows + 1);
            const span = new Int32Array(n * 4);
            for (let i = 0; i < n; i++) {
                const b = boxes[i];
                if (!b) { span[i * 4] = -2; continue; }
                if (b.infinite) { span[i * 4] = -1; this.always.push(i); continue; }
                const c0 = this.cx(b.minX), c1 = this.cx(b.maxX), r0 = this.cy(b.minY), r1 = this.cy(b.maxY);
                if (c1 - c0 > big || r1 - r0 > big) { span[i * 4] = -1; this.always.push(i); continue; }
                span[i * 4] = c0; span[i * 4 + 1] = c1; span[i * 4 + 2] = r0; span[i * 4 + 3] = r1;
                for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) counts[r * cols + c + 1]++;
            }
            for (let k = 1; k < counts.length; k++) counts[k] += counts[k - 1];
            this.start = counts;
            this.items = new Uint32Array(counts[counts.length - 1]);
            const fill = counts.slice(0, cols * rows);
            for (let i = 0; i < n; i++) {
                if (span[i * 4] < 0) continue;
                const c0 = span[i * 4], c1 = span[i * 4 + 1], r0 = span[i * 4 + 2], r1 = span[i * 4 + 3];
                for (let r = r0; r <= r1; r++) for (let c = c0; c <= c1; c++) this.items[fill[r * cols + c]++] = i;
            }
            this.stamp = new Uint32Array(n); this.q = 0;
        }
        cx(x) { return Math.max(0, Math.min(this.cols - 1, Math.floor((x - this.minX) / this.cw))); }
        cy(y) { return Math.max(0, Math.min(this.rows - 1, Math.floor((y - this.minY) / this.ch))); }
        /** Indices whose cells overlap rect r (a superset; callers still test the real box). */
        query(r) {
            if (++this.q === 0xFFFFFFFF) { this.stamp.fill(0); this.q = 1; }
            const q = this.q, st = this.stamp, out = [];
            for (const i of this.always) { st[i] = q; out.push(i); }
            if (this.cols && !(r.maxX < this.minX || r.maxY < this.minY || r.minX > this.minX + this.cw * this.cols || r.minY > this.minY + this.ch * this.rows)) {
                const c0 = this.cx(r.minX), c1 = this.cx(r.maxX), r0 = this.cy(r.minY), r1 = this.cy(r.maxY);
                for (let rr = r0; rr <= r1; rr++) for (let c = c0; c <= c1; c++) {
                    const k = rr * this.cols + c;
                    for (let j = this.start[k], e = this.start[k + 1]; j < e; j++) { const i = this.items[j]; if (st[i] !== q) { st[i] = q; out.push(i); } }
                }
            }
            return Uint32Array.from(out).sort();
        }
    }
    global.SpatialGrid = SpatialGrid;
    if (typeof module !== 'undefined' && module.exports) module.exports = SpatialGrid;
})(typeof window !== 'undefined' ? window : globalThis);
