/**
 * One reading of the building, shared by every discipline.
 *
 * The architectural reader (plans, rooms, walls, doors, units) and the structural reader (axes, columns, slab
 * edge) each take a second or more on a large drawing, and the structural drafting, the services design and
 * the services sheets all need them. Here they are read once per open drawing and kept, so that the
 * disciplines work from the same plans, the same units and the same grid. The structural layout the user
 * corrected on the check drawing is kept too: the services sheets draw that grid, and the coordination list is
 * checked against it.
 */
(function (global) {
    'use strict';
    const cache = new WeakMap();
    const AT = () => global.ArchTakeoff, R = () => global.StructReader;

    /** The record of a drawing; a new one when the drawing was edited (its entity count changed). */
    function rec(d) {
        let c = cache.get(d); const n = (d.entities || []).length;
        if (!c || c.n !== n) { c = { n, ar: null, flat: null, reads: new Map(), struct: null }; cache.set(d, c); }
        return c;
    }
    /** The architectural reading (ArchTakeoff.analyse with default options). */
    function arch(d) { const c = rec(d); if (!c.ar) c.ar = AT().analyse(d, {}); return c.ar; }
    /** Model space flattened for the structural reader. */
    function flat(d) { const c = rec(d); if (!c.flat) c.flat = R().flatten(d); return c.flat; }
    /** The plan of an architectural reading by its index, with the box the structural reader uses (4 m round the rooms). */
    function planBox(ar, plan) { const pad = 4 / ar.units.k; return { minX: plan.box.minX - pad, minY: plan.box.minY - pad, maxX: plan.box.maxX + pad, maxY: plan.box.maxY + pad }; }
    /**
     * The structural layout of one plan, in millimetres at the plan's own place on the sheet:
     * the layout corrected in the structural drafting if there is one, else a fresh reading.
     * @returns { xs, ys, columns, outline, s } or null
     */
    function structure(d, plan) {
        const c = rec(d), ar = arch(d), pi = ar.plans.indexOf(plan);
        const fixed = c.struct && c.struct.get(plan.title);
        if (fixed) return fixed;
        if (!R()) return null;
        if (!c.reads.has(pi)) { let r = null; try { r = R().read(d, { box: planBox(ar, plan), ar, plan, flat: flat(d) }); if (R().tidy) R().tidy(r); } catch (e) { r = null; } c.reads.set(pi, r); }
        return c.reads.get(pi);
    }
    /**
     * Keep the layouts as corrected on the check drawing. list: [{ title, read }]; a reading that was moved onto
     * another plan (reconcile) is put back at its own place.
     */
    function setStructure(d, list) {
        const c = rec(d); c.struct = new Map();
        for (const { title, read } of list || []) {
            if (!title || !read) continue;
            const mx = read.moved ? read.moved.x : 0, my = read.moved ? read.moved.y : 0, P = q => ({ x: q.x - mx, y: q.y - my });
            c.struct.set(title, { s: read.s, corrected: true, xs: read.xs.map(a => ({ v: a.v - mx, label: a.label })), ys: read.ys.map(a => ({ v: a.v - my, label: a.label })),
                columns: read.columns.map(q => Object.assign({}, q, P(q))), outline: read.outline ? read.outline.map(P) : null, stairs: (read.stairs || []).map(o => o.map(P)), walls: read.walls || [], voids: [], notes: [] });
        }
    }
    const hasStructure = d => { const c = cache.get(d); return !!(c && c.struct && c.struct.size); };

    const BuildingModel = { arch, flat, planBox, structure, setStructure, hasStructure };
    global.BuildingModel = BuildingModel;
    if (typeof module !== 'undefined' && module.exports) module.exports = BuildingModel;
})(typeof window !== 'undefined' ? window : globalThis);
