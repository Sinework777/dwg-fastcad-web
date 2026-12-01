/**
 * Boundary detection (like AutoCAD BOUNDARY / BPOLY): given line segments of the visible
 * geometry and a point, find the smallest closed region around the point formed by any
 * mix of lines, polylines, arcs and circles — even when they only touch or cross.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;

    function find(segs, pt, opts = {}) {
        if (!segs.length) return null;
        // bounding size → tolerances
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [a, b] of segs) { minX = Math.min(minX, a.x, b.x); maxX = Math.max(maxX, a.x, b.x); minY = Math.min(minY, a.y, b.y); maxY = Math.max(maxY, a.y, b.y); }
        const size = Math.max(maxX - minX, maxY - minY) || 1;
        const tol = opts.tol || size * 1e-7;

        // 1. split every segment at all intersections (uniform grid to keep it fast)
        const n = segs.length;
        const cells = Math.max(8, Math.min(256, Math.ceil(Math.sqrt(n))));
        const cw = (maxX - minX) / cells || 1, ch = (maxY - minY) / cells || 1;
        const grid = new Map();
        const cellRange = (a, b) => [Math.floor((Math.min(a.x, b.x) - minX) / cw), Math.floor((Math.max(a.x, b.x) - minX) / cw), Math.floor((Math.min(a.y, b.y) - minY) / ch), Math.floor((Math.max(a.y, b.y) - minY) / ch)];
        segs.forEach((s, i) => {
            const [x0, x1, y0, y1] = cellRange(s[0], s[1]);
            for (let x = x0; x <= x1; x++) for (let y = y0; y <= y1; y++) { const k = x * 100000 + y; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i); }
        });
        const params = segs.map(() => [0, 1]);
        const tested = new Set();
        grid.forEach(list => {
            for (let p = 0; p < list.length; p++) for (let q = p + 1; q < list.length; q++) {
                const i = list[p], j = list[q];
                const key = i < j ? i * n + j : j * n + i;
                if (tested.has(key)) continue; tested.add(key);
                const ip = Core.segIntersect(segs[i][0], segs[i][1], segs[j][0], segs[j][1]);
                if (ip) { params[i].push(Math.max(0, Math.min(1, ip.t))); params[j].push(Math.max(0, Math.min(1, ip.u))); }
            }
        });

        // 2. build the planar graph with merged vertices
        const nodes = [], nodeMap = new Map();
        const q = 1 / (tol * 10);
        const nodeOf = p => {
            const kx = Math.round(p.x * q), ky = Math.round(p.y * q);
            for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
                const id = nodeMap.get((kx + dx) + ',' + (ky + dy));
                if (id !== undefined) return id;
            }
            const id = nodes.length; nodes.push({ x: p.x, y: p.y, out: [] }); nodeMap.set(kx + ',' + ky, id);
            return id;
        };
        const edges = []; // directed half-edges {from,to,twin,ang,used}
        const edgeSet = new Set();
        segs.forEach((s, i) => {
            const ts = [...new Set(params[i].map(t => Math.round(t * 1e9) / 1e9))].sort((a, b) => a - b);
            for (let k = 0; k < ts.length - 1; k++) {
                const a = { x: s[0].x + (s[1].x - s[0].x) * ts[k], y: s[0].y + (s[1].y - s[0].y) * ts[k] };
                const b = { x: s[0].x + (s[1].x - s[0].x) * ts[k + 1], y: s[0].y + (s[1].y - s[0].y) * ts[k + 1] };
                const u = nodeOf(a), v = nodeOf(b);
                if (u === v) continue;
                const key = u < v ? u + '_' + v : v + '_' + u;
                if (edgeSet.has(key)) continue; edgeSet.add(key);
                const e1 = { from: u, to: v }, e2 = { from: v, to: u };
                e1.twin = edges.length + 1; e2.twin = edges.length;
                edges.push(e1, e2);
            }
        });
        if (!edges.length) return null;
        edges.forEach((e, idx) => { const a = nodes[e.from], b = nodes[e.to]; e.ang = Math.atan2(b.y - a.y, b.x - a.x); nodes[e.from].out.push(idx); });
        nodes.forEach(nd => nd.out.sort((a, b) => edges[a].ang - edges[b].ang));

        // next edge keeping the face on the left: at the end vertex, turn to the edge just clockwise of the reverse edge
        const next = ei => {
            const e = edges[ei], v = nodes[e.to], tw = e.twin;
            const k = v.out.indexOf(tw);
            return v.out[(k - 1 + v.out.length) % v.out.length];
        };

        // 3. candidate start edges: those hit by rays from the point (try several directions)
        const tryFace = start => {
            const poly = [];
            let ei = start, guard = 0;
            do {
                poly.push({ x: nodes[edges[ei].from].x, y: nodes[edges[ei].from].y });
                ei = next(ei);
                if (++guard > edges.length + 5) return null;
            } while (ei !== start);
            return poly;
        };
        const candidates = [];
        for (let r = 0; r < 8; r++) {
            const ang = r * Math.PI / 4 + 0.0137, far = { x: pt.x + Math.cos(ang) * size * 4, y: pt.y + Math.sin(ang) * size * 4 };
            let best = null, bd = Infinity;
            for (let ei = 0; ei < edges.length; ei += 2) {
                const a = nodes[edges[ei].from], b = nodes[edges[ei].to];
                const ip = Core.segIntersect(pt, far, a, b);
                if (ip && ip.t < bd) { bd = ip.t; best = ei; }
            }
            if (best === null) continue;
            const a = nodes[edges[best].from], b = nodes[edges[best].to];
            const left = (b.x - a.x) * (pt.y - a.y) - (b.y - a.y) * (pt.x - a.x) > 0;
            candidates.push(left ? best : edges[best].twin);
        }
        let bestPoly = null, bestArea = Infinity;
        for (const c of candidates) {
            const poly = tryFace(c);
            if (!poly || poly.length < 3) continue;
            const cleaned = removeSpikes(poly, tol);
            if (cleaned.length < 3) continue;
            const area = Core.polygonArea(cleaned);
            if (area <= 0) continue; // outer (unbounded) face
            if (!Core.pointInPolygon(pt.x, pt.y, cleaned)) continue;
            if (area < bestArea) { bestArea = area; bestPoly = cleaned; }
        }
        return bestPoly;
    }

    // remove back-and-forth spikes caused by dangling lines that poke into the region
    function removeSpikes(poly, tol) {
        let p = poly.slice(), changed = true;
        while (changed && p.length > 3) {
            changed = false;
            for (let i = 0; i < p.length; i++) {
                const a = p[(i - 1 + p.length) % p.length], c = p[(i + 1) % p.length];
                if (Math.hypot(a.x - c.x, a.y - c.y) <= tol * 20) { p.splice(i, 1); const j = i % p.length; p.splice(j, 1); changed = true; break; }
                const b = p[i];
                const cross = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
                if (Math.abs(cross) <= tol * tol && ((b.x - a.x) * (c.x - b.x) + (b.y - a.y) * (c.y - b.y)) > 0) { p.splice(i, 1); changed = true; break; } // collinear point
            }
        }
        return p;
    }

    global.Boundary = { find };
})(window);
