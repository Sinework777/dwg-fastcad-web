/**
 * Drawing compare (like AutoCAD DWG Compare): matches objects of two drawings by their
 * geometry and reports what was added, removed or changed (same place, different
 * properties or text).
 */
(function (global) {
    'use strict';
    const GEOM_KEYS = ['x1', 'y1', 'x2', 'y2', 'cx', 'cy', 'r', 'startAngle', 'endAngle', 'rx', 'ry', 'rotation', 'x', 'y', 'height', 'sx', 'sy', 'width', 'lx1', 'ly1', 'lx2', 'ly2', 'radius', 'ex', 'ey'];
    const PROP_KEYS = ['layer', 'color', 'linetype', 'lineweight', 'text', 'name', 'block', 'pattern', 'solid', 'isClosed'];

    function makeSig(q, ignore, blocks) {
        const R = v => typeof v === 'number' ? Math.round(v / q) : v;
        const pts = a => (a || []).map(p => R(p.x) + ',' + R(p.y) + (p.b ? 'b' + Math.round(p.b * 1e4) : '')).join(';');
        return function (e) {
            let g = e.type + '|';
            if (e.type === 'LINE') {
                const a = R(e.x1) + ',' + R(e.y1), b = R(e.x2) + ',' + R(e.y2);
                g += a < b ? a + '|' + b : b + '|' + a;
            } else {
                for (const k of GEOM_KEYS) if (e[k] !== undefined && !(e.type === 'TEXT' && k === 'width')) g += k + R(e[k]) + '|';
                if (e.points) g += 'P' + pts(e.points);
                if (e.pts) g += 'S' + pts(e.pts);
                if (e.loops) g += 'H' + e.loops.map(pts).join('/');
                if (e.controlPoints && e.controlPoints.length) g += 'C' + pts(e.controlPoints);
                else if (e.fitPoints && e.fitPoints.length) g += 'F' + pts(e.fitPoints);
            }
            let f = g;
            for (const k of PROP_KEYS) if (!ignore.includes(k) && e[k] !== undefined && e[k] !== null) f += '|' + k + '=' + e[k];
            if (e.attribs && e.attribs.length) f += '|A' + e.attribs.map(a => a.tag + '=' + a.text).join(',');
            if (e.type === 'INSERT') f += '|definition=' + blockSig(e.name, new Set());
            return { g, f };
        };
        function blockSig(name, seen) {
            if (seen.has(name)) return '[cycle]';
            const b = blocks[name]; if (!b) return '[missing]';
            const next = new Set(seen); next.add(name);
            return JSON.stringify([b.baseX || 0, b.baseY || 0, (b.entities || []).map(e => {
                const x = {};
                Object.keys(e).sort().filter(k => !k.startsWith('_') && k !== 'id' && !ignore.includes(k)).forEach(k => x[k] = e[k]);
                if (e.type === 'INSERT') x.definition = blockSig(e.name, next);
                return x;
            })]);
        }
    }

    /**
     * a = old drawing, b = new drawing (same space only: model).
     * Returns {drawing (merged, for display), status: Map(id → 'same'|'added'|'removed'|'changed'), counts, diffs: [ids]}
     */
    function compare(a, b, extentSize, options = {}) {
        const q = Math.max(1e-9, (extentSize || 1) * 1e-6);
        const sigA = makeSig(q, options.ignore || [], a.blocks || {}), sigB = makeSig(q, options.ignore || [], b.blocks || {});
        const inModel = e => !e.space || e.space === 'model';
        const aEnts = a.entities.filter(inModel), bEnts = b.entities.filter(inModel);
        const aFull = new Map(), aGeom = new Map();
        aEnts.forEach(e => {
            const s = sigA(e);
            if (!aFull.has(s.f)) aFull.set(s.f, []); aFull.get(s.f).push(e);
            if (!aGeom.has(s.g)) aGeom.set(s.g, []); aGeom.get(s.g).push(e);
        });
        const used = new Set();
        const status = new Map();
        const out = [];
        const counts = { same: 0, added: 0, removed: 0, changed: 0 };
        const take = (map, key) => { const l = map.get(key); if (!l) return null; while (l.length) { const e = l.pop(); if (!used.has(e)) return e; } return null; };
        bEnts.forEach(e => {
            const s = sigB(e);
            const c = Object.assign({}, e, { id: 'n_' + e.id });
            let st;
            const same = take(aFull, s.f);
            if (same) { used.add(same); st = 'same'; }
            else { const g = take(aGeom, s.g); if (g) { used.add(g); st = 'changed'; } else st = 'added'; }
            status.set(c.id, st); counts[st]++; out.push(c);
        });
        aEnts.forEach(e => {
            if (used.has(e)) return;
            const c = Object.assign({}, e, { id: 'o_' + e.id });
            status.set(c.id, 'removed'); counts.removed++; out.push(c);
        });
        // Keep old and new definitions separate so an old insert cannot render a new block.
        const blocks = {};
        function renamed(e, prefix) { const c = Object.assign({}, e); if (c.type === 'INSERT') c.name = prefix + c.name; return c; }
        for (const [prefix, source] of [['old::', a.blocks || {}], ['new::', b.blocks || {}]]) {
            for (const [name, block] of Object.entries(source)) blocks[prefix + name] = Object.assign({}, block, { name: prefix + name, entities: (block.entities || []).map(e => renamed(e, prefix)) });
        }
        out.forEach(e => { if (e.type === 'INSERT') e.name = (e.id.startsWith('o_') ? 'old::' : 'new::') + e.name; });
        const layers = Object.assign({}, a.layers, b.layers);
        for (const k in layers) layers[k] = Object.assign({}, layers[k], { visible: true, frozen: false });
        const drawing = Object.assign({}, b, { entities: out, blocks, layers, linetypes: Object.assign({}, a.linetypes, b.linetypes), layouts: [] });
        const diffs = out.filter(e => status.get(e.id) !== 'same').map(e => e.id);
        return { drawing, status, counts, diffs };
    }

    const COLORS = { added: '#2ECC71', removed: '#FF453A', changed: '#FFD60A', same: '#5F6368' };

    global.DrawingCompare = { compare, COLORS };
})(window);
