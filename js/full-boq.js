/**
 * Complete BOQ – one bill for the whole building from the AR, ST, SN and EL drawings of a project
 * (or one combined drawing), plus mechanical installation and site works, in the layout of the
 * Ethiopian QS offices (MESELECH B+G+7 workbook):
 *   GRAND SUMMARY → MAIN SUMMARY (A. Substructure / B. Superstructure 1–12 / C. Site works) → BILL.
 *
 * Every take-off runs headless with its defaults on the drawing chosen for that trade:
 *   Takeoff (structural), ArchTakeoff, MepTakeoff (sn / el). The architectural plans give the
 *   ground-floor and slab areas the structural BOQ needs, the lift / wet rooms for mechanical and the
 *   footprint for the site works. Mechanical items and site works are read from texts and the site
 *   plan (plot boundary, PLOT AREA, GATE, GREEN AREA, LIFT, FIRE HOSE REEL, PUMP, GENERATOR …).
 */
(function (global) {
    'use strict';
    const req = n => (typeof require !== 'undefined' ? require('./' + n) : null);
    const T = () => global.Takeoff || req('takeoff.js');
    const A = () => global.ArchTakeoff || req('arch-takeoff.js');
    const M = () => global.MepTakeoff || req('mep-takeoff.js');
    const round2 = v => Math.round((+v || 0) * 100) / 100;

    const TRADES = { st: 'Structural', ar: 'Architectural', sn: 'Sanitary', el: 'Electrical' };
    const NAME_HINT = {
        st: /(^|[^A-Z])(ST|STR|STRUCT\w*)([^A-Z]|$)/i,
        ar: /(^|[^A-Z])(AR|ARC|ARCH\w*)([^A-Z]|$)/i,
        sn: /(^|[^A-Z])(SN|SAN\w*|PLUMB\w*)([^A-Z]|$)/i,
        el: /(^|[^A-Z])(EL|ELE|ELEC\w*)([^A-Z]|$)/i
    };

    // MESELECH main summary
    const SECTIONS = [
        ['A', 'A. SUBSTRUCTURE', [['A1', 'Excavation and Earth Work'], ['A2', 'Concrete Work'], ['A3', 'Masonry Work']]],
        ['B', 'B. SUPERSTRUCTURE', [['B1', 'Concrete Work'], ['B2', 'Block Work'], ['B3', 'Roofing Work'], ['B4', 'Carpentry and Joinery'], ['B5', 'Metal and Aluminium Work'], ['B6', 'Plastering Work'], ['B7', 'Paving and Flooring'], ['B8', 'Painting'], ['B9', 'Glazing'], ['B10', 'Sanitary Installation'], ['B11', 'Electrical Installation'], ['B12', 'Mechanical Installation']]],
        ['C', 'C. EXTERNAL AND SITE WORKS', [['C1', 'Site Works']]]
    ];
    function sectionOf(zone, head, trade) {
        const h = String(head || '').toUpperCase();
        if (trade === 'sn') return 'B10';
        if (trade === 'el') return 'B11';
        if (trade === 'mech') return 'B12';
        if (trade === 'site') return 'C1';
        if (trade === 'roof') return 'B3';
        if (zone === 'A') { if (/EXCAV|EARTH/.test(h)) return 'A1'; if (/MASON|STONE/.test(h)) return 'A3'; return 'A2'; }
        if (/BLOCK|HCB|MASON/.test(h)) return 'B2';
        if (/ROOF/.test(h)) return 'B3';
        if (/CARPENT|JOINER|WOOD/.test(h)) return 'B4';
        if (/METAL|ALUMIN|STEEL WORK/.test(h)) return 'B5';
        if (/PLASTER/.test(h)) return 'B6';
        if (/PAVING|FLOOR/.test(h)) return 'B7';
        if (/PAINT/.test(h)) return 'B8';
        if (/GLAZ/.test(h)) return 'B9';
        return 'B1';
    }

    // ── 1. run the take-offs ───────────────────────────────────────────────
    /** Run one trade on one drawing; returns the engine result or null. */
    function runTrade(trade, d, ctx) {
        ctx = ctx || {};
        try {
            if (trade === 'ar') { const r = A().analyse(d, {}); return r.plans.length ? r : null; }
            if (trade === 'sn' || trade === 'el') { const r = M().analyse(d, { trade, map: (ctx.maps || {})[trade] || {}, sigMap: (ctx.sigs || {})[trade] || {} }); return r.plans.length && Object.keys(r.tot).length ? r : null; }
            if (trade === 'st') {
                const TT = T(); if (!TT) return null;
                const opts = Object.assign({}, TT.DEFAULTS, ctx.stOpts || {});
                const r = TT.analyse(d, { mode: 'all' }, opts);
                if (!r || !(r.rows || []).length && !(r.conc || []).length) return null;
                TT.recalc(r); return r;
            }
        } catch (e) { if (ctx.errors) ctx.errors.push(TRADES[trade] + ': ' + (e.message || e)); }
        return null;
    }
    function score(trade, r) {
        if (!r) return 0;
        if (trade === 'ar') return r.plans.reduce((s, p) => s + p.rooms.length, 0);
        if (trade === 'st') return (r.rows || []).length + (r.conc || []).length;
        return Object.values(r.tot).reduce((s, v) => s + v, 0);
    }

    /**
     * Pick the drawing for every trade. drawings: [{id, name, drawing}]. choice: {trade: id|'none'} (optional).
     * Drawings whose name says the trade (AR / ST / SN / EL) are tried first; a combined drawing may serve several.
     */
    function pickSources(drawings, choice, ctx) {
        const out = {};
        for (const tr of Object.keys(TRADES)) {
            const want = choice && choice[tr];
            if (want === 'none') { out[tr] = null; continue; }
            let list = want ? drawings.filter(x => x.id === want) : drawings.filter(x => NAME_HINT[tr].test(x.name));
            if (!list.length) list = drawings.filter(x => !Object.keys(NAME_HINT).some(o => o !== tr && NAME_HINT[o].test(x.name) && !NAME_HINT[tr].test(x.name)));
            if (!list.length && drawings.length === 1) list = drawings;
            let best = null;
            for (const x of list) { const r = runTrade(tr, x.drawing, ctx); const s = score(tr, r); if (r && (!best || s > best.s)) best = { id: x.id, name: x.name, res: r, s, drawing: x.drawing }; }
            out[tr] = best;
        }
        return out;
    }

    // ── 2. areas from the architectural plans ─────────────────────────────
    function archAreas(ar) {
        if (!ar) return {};
        const gross = p => p.netArea + p.walls.reduce((s, w) => s + w.len * (w.t || 0.2), 0);
        const plans = ar.plans.filter(p => p.on !== false);
        const ground = plans.find(p => /GROUND|G\.?\s*F|^PLAN/i.test(p.title)) || plans[0];
        const floors = plans.reduce((s, p) => s + p.floors, 0);
        const upper = plans.filter(p => p !== ground && !/BASEMENT/i.test(p.title));
        const slab = upper.reduce((s, p) => s + gross(p) * p.floors, 0);
        return { groundArea: ground ? round2(gross(ground)) : null, slabArea: round2(slab), floors, topArea: plans.length ? round2(gross(plans[plans.length - 1])) : null, groundTitle: ground && ground.title };
    }

    // ── 3. mechanical and site works ──────────────────────────────────────
    function textsOf(d) {
        if (!d) return [];
        const g = A().flatten(d);
        return g.texts.map(t => ({ t: String(t.t).replace(/%%c/gi, 'Ø'), x: t.x, y: t.y, h: t.h }));
    }
    function uniqCount(list, rx, near) {
        const hits = list.filter(t => rx.test(t.t)); const kept = [];
        for (const t of hits) if (!kept.some(k => Math.abs(k.x - t.x) < (near || t.h * 15) && Math.abs(k.y - t.y) < (near || t.h * 15))) kept.push(t);
        return kept.length;
    }
    const AREA_RX = (word) => new RegExp('\\b(' + word + ')\\s*(AREA)?\\s*[=:\\-]?\\s*([0-9]+(?:[.,][0-9]+)?)\\s*(m2|m²|sq\\.?\\s*m|sqm|m\\^2)', 'i');
    function readArea(texts, word) { for (const t of texts) { const m = AREA_RX(word).exec(t.t); if (m) return +m[3].replace(',', '.'); } return null; }

    function siteFrom(d, k) {
        if (!d) return null;
        const g = A().flatten(d);
        const texts = g.texts.map(t => ({ t: String(t.t), x: t.x, y: t.y, h: t.h }));
        const plot = readArea(texts, 'PLOT|SITE|LAND|PARCEL|COMPOUND|TOTAL PLOT|TOTAL LAND');
        const built = readArea(texts, 'BUILT[- ]?UP|FOOT ?PRINT|BUILDING FOOT ?PRINT|COVERAGE|BUILT');
        const green = readArea(texts, 'GREEN(?:ERY)?|LANDSCAPE|GARDEN');
        // plot boundary: the largest closed outline on a boundary / plot / site layer
        let boundary = null;
        for (const e of d.entities || []) {
            if ((e.space || 'model') !== 'model') continue;
            if (!/^(LWPOLYLINE|POLYLINE)$/.test(e.type) || !(e.isClosed || e.closed || e.shape)) continue;
            if (!/bound|plot|^site$|site ?(line|bound)|property|fence|compound|parcel|cadast/i.test(e.layer || '')) continue;
            const pts = (e.points || e.vertices || []).map(p => ({ x: p.x, y: p.y })); if (pts.length < 3) continue;
            let a = 0, per = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p.x * q.y - q.x * p.y; per += Math.hypot(q.x - p.x, q.y - p.y); }
            const area = Math.abs(a / 2) * k * k, L = per * k;
            if (area > 50 && area < 200000 && (!boundary || area > boundary.area)) boundary = { area, per: L, layer: e.layer };
        }
        // no plot layer: measure the SITE PLAN view – the largest closed outline in it, else the extent of its lines
        const siteT = texts.filter(t => /\bSITE\b[\w\s&,.]{0,30}PLAN|LOCATION\s*PLAN|PLOT\s*PLAN/i.test(t.t) && t.t.length < 60);
        let siteBox = null;
        if (siteT.length) {
            const views = texts.filter(t => /\b(PLAN|ELEVATION|SECTION|DETAIL|LEGENDS?|SCHEDULE)\b/i.test(t.t) && t.t.length < 90);
            const T0 = siteT[0], cx = T0.x + 0.55 * T0.h * T0.t.length / 2, maxUp = 80 / k, side = 50 / k;
            const owner = (x, y) => { let best = null, bd = Infinity; for (const v of views) { const vx = v.x + 0.55 * v.h * v.t.length / 2, dy = y - v.y, dx = Math.abs(x - vx); if (dy <= 0 || dy > maxUp || dx > side) continue; const sc = dy + dx * 1.5; if (sc < bd) { bd = sc; best = v; } } return best; };
            const skip = /text|txt|dim|hatch|tree|plant|car|people|north|anno|title|border|frame|axis|grid/i;
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
            for (const sg of g.segs) { if (skip.test(sg.layer) || sg.ins >= 0) continue; const mx = (sg.a.x + sg.b.x) / 2, my = (sg.a.y + sg.b.y) / 2; if (Math.abs(mx - cx) > side || my < T0.y || my > T0.y + maxUp) continue; if (owner(mx, my) !== T0) continue; x0 = Math.min(x0, sg.a.x, sg.b.x); x1 = Math.max(x1, sg.a.x, sg.b.x); y0 = Math.min(y0, sg.a.y, sg.b.y); y1 = Math.max(y1, sg.a.y, sg.b.y); n++; }
            if (n > 10) siteBox = { minX: x0, minY: y0, maxX: x1, maxY: y1 };
            if (siteBox && !boundary) {
                const inS = p => p.x >= siteBox.minX - 1e-6 && p.x <= siteBox.maxX + 1e-6 && p.y >= siteBox.minY - 1e-6 && p.y <= siteBox.maxY + 1e-6;
                for (const e of d.entities || []) {
                    if ((e.space || 'model') !== 'model' || !/^(LWPOLYLINE|POLYLINE)$/.test(e.type) || !(e.isClosed || e.closed || e.shape) || skip.test(e.layer || '')) continue;
                    const pts = (e.points || e.vertices || []).map(p => ({ x: p.x, y: p.y })); if (pts.length < 3 || !pts.every(inS)) continue;
                    let a2 = 0, per = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a2 += p.x * q.y - q.x * p.y; per += Math.hypot(q.x - p.x, q.y - p.y); }
                    const area = Math.abs(a2 / 2) * k * k; if (area > 80 && area < 50000 && (!boundary || area > boundary.area)) boundary = { area, per: per * k, layer: e.layer, how: 'largest closed outline on the site plan' };
                }
                const bw = (siteBox.maxX - siteBox.minX) * k, bh = (siteBox.maxY - siteBox.minY) * k;
                if (!boundary && bw * bh > 80 && bw * bh < 50000) boundary = { area: bw * bh, per: 2 * (bw + bh), layer: '', rough: true, how: 'extent of the site plan (' + Math.round(bw * 10) / 10 + ' × ' + Math.round(bh * 10) / 10 + ' m) – check' };
            }
        }
        // green areas hatched on the site plan
        let greenH = null;
        if (siteBox && green == null) {
            let sum = 0;
            for (const h of g.hatches) { if (!/green|grass|garden|land ?scape|lawn|plant/i.test(h.layer + ' ' + h.pattern)) continue; const c = h.poly[0]; if (c.x < siteBox.minX || c.x > siteBox.maxX || c.y < siteBox.minY || c.y > siteBox.maxY) continue; let a2 = 0; for (let i = 0; i < h.poly.length; i++) { const p = h.poly[i], q = h.poly[(i + 1) % h.poly.length]; a2 += p.x * q.y - q.x * p.y; } sum += Math.abs(a2 / 2) * k * k; }
            if (sum > 2) greenH = Math.round(sum * 100) / 100;
        }
        const gates = uniqCount(texts, /\bGATE\b/i);
        const guard = texts.some(t => /GUARD/i.test(t.t));
        const parking = texts.some(t => /PARKING/i.test(t.t));
        const sitePlan = texts.some(t => /SITE\s*PLAN/i.test(t.t));
        return { plot, built, green: green != null ? green : greenH, boundary, gates, guard, parking, sitePlan };
    }

    function mechanical(src, areas) {
        const ar = src.ar && src.ar.res, sn = src.sn && src.sn.res;
        const allT = [].concat(...['ar', 'sn', 'el', 'st'].map(tr => src[tr] && src[tr].texts ? src[tr].texts : []));
        const m = { lifts: 0, stops: areas.floors || 0, fe: 0, hose: 0, hydrant: false, pumps: 0, fans: 0, gen: false, solar: 0, ac: 0 };
        if (ar) {
            for (const p of ar.plans) { if (p.on === false) continue; const lifts = p.rooms.filter(r => /LIFT|ELEVATOR/i.test(r.raw || r.name)).length; m.lifts = Math.max(m.lifts, lifts); m.fans += p.rooms.filter(r => r.type === 'wet' && !(r.windows || []).length).length * p.floors; }
        }
        if (!m.lifts) m.lifts = Math.min(4, uniqCount(allT, /^\s*(LIFT|ELEVATOR)\s*\d*\s*$/i) ? 1 : 0);
        if (sn) { for (const p of sn.plans) if (p.on !== false) for (const t of p.tags || []) if (/^FE/i.test(t.t)) m.fe += p.floors; }
        if (!m.fe) m.fe = uniqCount(allT, /^\s*F\.?E\.?\s*\d*\s*$|FIRE EXTINGUISHER/i);
        m.hose = uniqCount(allT, /HOSE ?REEL|F\.?H\.?C\b|FIRE (HOSE )?CABINET/i);
        m.hydrant = allT.some(t => /HYDRANT|FIRE ?RISER|FIRE FIGHTING/i.test(t.t));
        m.pumps = allT.some(t => /\bPUMP\b/i.test(t.t)) ? 2 : 0;
        m.gen = allT.some(t => /GENERATOR|GEN-?SET|STAND ?BY POWER/i.test(t.t));
        m.solar = uniqCount(allT, /SOLAR/i) ? 1 : 0;
        m.ac = uniqCount(allT, /\bSPLIT\b|AIR ?CONDITION|\bA\/C\b/i);
        return m;
    }

    // ── 4. the combined bill ──────────────────────────────────────────────
    function rowsOf(boq, trade) {
        const out = []; let zone = trade === 'sn' || trade === 'el' ? 'B' : 'B', head = '';
        for (const r of boq || []) {
            if (r.head) {
                if (/^A\.\s/.test(r.head)) { zone = 'A'; head = ''; continue; }
                if (/^[B-Z]\.\s/.test(r.head)) { zone = 'B'; head = ''; continue; }
                head = r.head.replace(/^\d+\.\s*/, ''); continue;
            }
            out.push(Object.assign({}, r, { sec: sectionOf(zone, head, trade), from: trade, subHead: head }));
        }
        return out;
    }

    function siteMechRows(m, site, areas, opts) {
        const rows = [];
        const add = (sec, desc, unit, qty, note) => rows.push({ sec, desc, unit, qty: qty === null || qty === undefined ? null : round2(qty), note: note || '', from: sec === 'B12' ? 'mech' : sec === 'B3' ? 'roof' : 'site' });
        const fl = areas.floors || 1;
        // roofing (from the top floor area)
        if (areas.topArea) {
            if (opts.roof === 'pitched') { add('B3', 'Supply and fix G-28 corrugated / EGA-400 pre-painted roof sheet on steel purlins (RHS) including ridge cover, flashing and fixing accessories', 'm²', areas.topArea * 1.15, 'top floor area × 1.15 for slope and overhang'); add('B3', 'Supply and fix gutters and PVC down pipes Ø110', 'm', Math.sqrt(areas.topArea) * 4 * 1.0 + fl * 3.0 * 4, 'roof perimeter + 4 down pipes'); }
            else add('B3', 'Supply and apply torch-on bitumen waterproofing membrane (4 mm) with screed to falls on the roof slab, upturned 30 cm at parapets', 'm²', areas.topArea, 'top floor area (flat RC roof)');
        }
        // mechanical
        if (m.lifts) add('B12', 'Supply, install, test and commission passenger lift (8 persons / 630 kg, 1.0 m/s) serving ' + m.stops + ' stops, complete with machine, controls, doors and car finishes', 'No', m.lifts, 'lift shaft on the architectural plans');
        else if (fl >= 5) add('B12', 'Passenger lift – required for the building height; no lift found on the plans', 'No', null, 'check the architectural drawings');
        add('B12', 'Supply and fix portable fire extinguisher, 6 kg dry powder, with wall bracket', 'No', m.fe || fl * 2, m.fe ? 'FE marks on the drawings' : 'not drawn – 2 per floor assumed');
        if (m.hose || m.hydrant || fl >= 5) add('B12', 'Supply and install fire hose reel cabinet complete with 30 m hose, nozzle and valve', 'No', m.hose || (m.hydrant || fl >= 5 ? fl : null), m.hose ? 'hose reel marks on the drawings' : 'one per floor');
        if (m.hydrant || fl >= 5) add('B12', 'Supply and install galvanised steel fire riser pipe Ø80 mm with fittings, landing valves and fire brigade inlet', 'm', fl * (opts.storey || 3) + 3, 'building height');
        if (m.pumps) add('B12', 'Supply and install booster / transfer water pump set (duty + standby) with pressure vessel, controls and valves', 'No', m.pumps, 'pump shown on the sanitary drawings');
        if (m.fans) add('B12', 'Supply and install ceiling / wall exhaust fan with duct to outside for toilets without windows, 10 air changes per hour (CES 163:2015 ES-11 Table 2.1)', 'No', m.fans, 'wet rooms without a window on the plans');
        if (m.gen) add('B12', 'Supply, install and commission standby diesel generator with ATS, enclosure and fuel tank (size as per electrical design)', 'No', 1);
        if (m.solar) add('B12', 'Supply and install solar water heater system complete with tank and pipe work', 'No', m.solar);
        if (m.ac) add('B12', 'Supply and install split air conditioning unit complete with piping and drain', 'No', m.ac);
        // site works
        if (site) {
            const rough = site.boundary && site.boundary.rough && !site.plot ? site.boundary : null;
            const plot = site.plot || (site.boundary && !rough && round2(site.boundary.area)) || null;
            const per = site.boundary && !rough ? site.boundary.per : (plot ? 4 * Math.sqrt(plot) : null);
            const foot = site.built || areas.groundArea || null;
            const gateW = (site.gates || 2) >= 2 ? 5 : 4;
            if (per) {
                const L = Math.max(0, per - gateW);
                add('C1', 'Compound wall: excavation for wall footing 60 x 80 cm in ordinary soil', 'm³', L * 0.6 * 0.8, site.boundary ? 'plot boundary ' + round2(per) + ' m less gates' + (site.boundary.how ? ' (' + site.boundary.how + ')' : '') : 'plot area – square perimeter assumed');
                add('C1', 'Compound wall: stone masonry footing 50 x 60 cm in cement mortar 1:4', 'm³', L * 0.5 * 0.6);
                add('C1', 'Compound wall: RC C-25 tie beam 20 x 20 cm incl. reinforcement and formwork', 'm', L);
                add('C1', 'Compound wall: 20 cm HCB wall 2.40 m high above ground with RC posts at 3 m', 'm²', L * 2.4);
                add('C1', 'Compound wall: plastering and painting both faces', 'm²', L * 2.4 * 2);
            } else add('C1', 'Compound wall complete: excavation, masonry footing, RC tie beam, 20 cm HCB wall 2.40 m high, plaster and paint', 'm', null, rough ? 'plot boundary not drawn as one outline – the site plan measures about ' + rough.how.replace(/^extent of the site plan \(|\).*$/g, '') + ' incl. surroundings; enter the boundary length' : 'plot boundary not found – enter the boundary length');
            add('C1', 'Supply and fix metal vehicle gate 4.00 x 2.40 m with frame, lock and paint', 'No', 1);
            add('C1', 'Supply and fix metal pedestrian gate 1.00 x 2.40 m with frame, lock and paint', 'No', 1);
            if (site.guard) add('C1', 'Guard house complete (as per drawing)', 'No', 1);
            if (plot && foot) {
                const open = Math.max(0, plot - foot);
                const green = site.green != null ? Math.min(site.green, open) : null;
                add('C1', 'Site paving: 6 cm interlocking concrete blocks / cobble stone on 15 cm compacted sub-base, incl. kerbs', 'm²', green != null ? open - green : open * 0.8, green != null ? 'plot ' + plot + ' – building ' + round2(foot) + ' – green ' + green + ' m²' : 'plot ' + plot + ' – building ' + round2(foot) + ' m², 80 % paved assumed');
                add('C1', 'Landscaping: 20 cm top soil and grass planting to green areas', 'm²', green != null ? green : open * 0.2, green != null ? 'GREEN AREA on the site plan' : '20 % of the open area assumed');
            } else { add('C1', 'Site paving: 6 cm interlocking concrete blocks / cobble stone on 15 cm compacted sub-base, incl. kerbs', 'm²', null, 'enter: plot area less building' + (foot ? ' (' + round2(foot) + ' m²)' : '') + ' less green area'); add('C1', 'Landscaping: 20 cm top soil and grass planting to green areas', 'm²', site.green != null ? site.green : null, site.green != null ? 'green hatch on the site plan' : 'enter the green area'); }
            add('C1', 'Surface water drainage channel 30 x 30 cm in masonry with RC cover', 'm', per ? per * 0.5 : null, 'about half the boundary – check the site plan');
        }
        return rows;
    }

    /**
     * Build the complete bill. src: { st, ar, sn, el } as returned by pickSources (each {res, name} or null).
     * Returns { boq, sections:[{code,name,zone}], src, areas, mech, site, issues }.
     */
    function build(src, opts) {
        opts = Object.assign({ roof: 'flat' }, opts || {});
        const issues = [];
        const areas = archAreas(src.ar && src.ar.res);
        // re-run the structural BOQ with the areas from the architectural plans
        if (src.st && src.st.res && areas.groundArea) {
            const r = src.st.res; r.opts.groundArea = r.opts.groundArea > 0 ? r.opts.groundArea : areas.groundArea; r.opts.slabArea = r.opts.slabArea > 0 ? r.opts.slabArea : (areas.slabArea || null);
            try { T().recalc(r); } catch (e) { issues.push('Structural BOQ: ' + e.message); }
        }
        opts.storey = (src.ar && src.ar.res && src.ar.res.opts.storey) || (src.st && src.st.res && src.st.res.opts && src.st.res.opts.storey) || 3;
        let site = null;
        for (const tr of ['ar', 'sn', 'el', 'st']) { const x = src[tr]; if (!x || !x.drawing) continue; const k = (x.res && x.res.units && x.res.units.k) || 0.01; const st = siteFrom(x.drawing, k); if (!site) site = st; if (st && (st.plot || st.boundary)) { site = Object.assign({}, st, { from: x.name }); break; } }
        for (const tr of Object.keys(TRADES)) if (src[tr] && src[tr].drawing && !src[tr].texts) src[tr].texts = textsOf(src[tr].drawing);
        const mech = mechanical(src, areas);
        if (!opts.roofSet) { const at = (src.ar && src.ar.texts) || []; opts.roof = at.some(t => /\bEGA|C\.?I\.?S\b|CORRUGAT|ROOF(ING)? SHEET|PURLIN|TRUSS|G-?28|G-?32/i.test(t.t)) ? 'pitched' : 'flat'; }
        let rows = [];
        if (src.st && src.st.res) rows = rows.concat(rowsOf(src.st.res.boq.filter(r => !r.arch && !r.mep), 'st')); else issues.push('No structural drawing – substructure and RC frame are missing');
        if (src.ar && src.ar.res) rows = rows.concat(rowsOf(src.ar.res.boq, 'ar')); else issues.push('No architectural drawing – block work and finishes are missing');
        if (src.sn && src.sn.res) rows = rows.concat(rowsOf(src.sn.res.boq, 'sn').filter(r => !(r.unit === 'm²' && r.qty === null && /waterproof/i.test(r.desc) && src.ar && src.ar.res))); else issues.push('No sanitary drawing – sanitary installation is missing');
        if (src.el && src.el.res) rows = rows.concat(rowsOf(src.el.res.boq, 'el')); else issues.push('No electrical drawing – electrical installation is missing');
        rows = rows.concat(siteMechRows(mech, site, areas, opts));
        if (!site || (!site.plot && (!site.boundary || site.boundary.rough))) issues.push('Plot area / boundary not found on the drawings – site works quantities need the plot size');
        if (areas.groundArea) issues.push('Ground floor area ' + areas.groundArea + ' m² and suspended slab area ' + areas.slabArea + ' m² were taken from the architectural plans (" ' + (areas.groundTitle || '') + '") for the hard-core, ground slab and slab items');
        // order and number: section → items 1, 2, 3 … (rows without a number stay sub-items: a) b) c))
        const boq = [], sections = [];
        for (const [zone, zname, list] of SECTIONS) {
            const zr = rows.filter(r => r.sec[0] === zone); if (!zr.length) continue;
            boq.push({ head: zname, full: true, zone: true });
            list.forEach(([code, name], si) => {
                const sr = rows.filter(r => r.sec === code); if (!sr.length) return;
                const no = code.slice(1);
                sections.push({ code, name, zone, zname });
                boq.push({ head: no + '. ' + name.toUpperCase(), full: true, code });
                let it = 0, lastSub = null;
                for (const r of sr) {
                    if (r.sub) { boq.push({ desc: r.desc, sub: true, full: true, code }); continue; }
                    if (r.from !== 'sn' && r.from !== 'el' && r.subHead && r.subHead !== lastSub && (r.from === 'ar') && sr.filter(x => x.subHead === r.subHead).length < sr.length) { lastSub = r.subHead; }
                    const numbered = r.no === undefined || r.no !== '';
                    if (numbered) it++;
                    boq.push(Object.assign({}, r, { no: numbered ? no + '.' + it : '', full: true, code, src: r.src ? { t: r.src.t, x: r.src.x, y: r.src.y, h: r.src.h, frame: r.src.frame } : null }));
                }
            });
        }
        return { boq, sections, src, areas, mech, site, issues, opts };
    }

    // ── 5. Excel: grand summary, main summary, bill ─────────────────────────
    function toWorkbook(full, info) {
        const XW = global.XlsxWriter || req('xlsx-writer.js');
        const wb = new XW();
        const title = (info && info.project) || 'Building';
        const gs = wb.sheet('GRAND SUM', [8, 60, 22]);
        const sm = wb.sheet('SUM MAIN', [10, 50, 22]);
        const sh = wb.sheet('BILL OF QUANTITY', [10, 80, 8, 12, 12, 16]);
        sh.row(['BILL OF QUANTITIES – ' + title], 'title');
        sh.row([]);
        sh.row(['Item no', 'Description of Work', 'Unit', 'Qty', 'Rate', 'Amount'], 'head');
        const secTotal = {};
        let first = null, code = null;
        const close = () => { if (code && first !== null) { const last = sh.rows.length; const n = sh.row(['', 'Total Carried to Summary', '', '', '', { f: 'SUM(F' + first + ':F' + last + ')' }], 'total'); secTotal[code] = n; } first = null; };
        for (const r of full.boq) {
            if (r.head) {
                if (r.zone) { close(); code = null; sh.row(['', r.head], 'total'); continue; }
                close(); code = r.code; sh.row(['', r.head], 'total'); first = sh.rows.length + 1; continue;
            }
            if (r.sub) { sh.row(['', r.desc]); continue; }
            const n = sh.rows.length + 1;
            sh.row([r.no, r.desc + (r.note ? '  [' + r.note + ']' : ''), r.unit, r.qty === null || r.qty === undefined ? '' : r.qty, '', r.unit ? { f: 'IF(E' + n + '="","",D' + n + '*E' + n + ')' } : '']);
        }
        close();
        sm.row(['Item No.', 'Description', 'Amount (Birr)'], 'head');
        const zoneRows = {};
        for (const [zone, zname] of SECTIONS) {
            const secs = full.sections.filter(s => s.zone === zone); if (!secs.length) continue;
            sm.row([]); sm.row(['', zname], 'total');
            const f0 = sm.rows.length + 1;
            for (const s of secs) sm.row([s.code.slice(1), s.name, secTotal[s.code] ? { f: "'BILL OF QUANTITY'!F" + secTotal[s.code] } : 0]);
            const f1 = sm.rows.length;
            zoneRows[zone] = sm.row(['', 'Sub total (' + zone + ')', { f: 'SUM(C' + f0 + ':C' + f1 + ')' }], 'total');
        }
        const zs = Object.keys(zoneRows);
        sm.row([]);
        const tot = sm.row(['', 'Total (' + zs.join('+') + ')', { f: zs.map(z => 'C' + zoneRows[z]).join('+') || '0' }], 'total');
        gs.row(['GRAND SUMMARY'], 'title'); gs.row([]);
        gs.row(['No', 'DESCRIPTION', 'AMOUNT (ETB)'], 'head');
        gs.row(['A.', title, { f: "'SUM MAIN'!C" + tot }]);
        gs.row([]);
        const g1 = gs.row(['', 'Total before VAT', { f: 'C4' }], 'total');
        gs.row(['', 'VAT 15 %', { f: 'C' + g1 + '*0.15' }]);
        gs.row(['', 'GRAND TOTAL', { f: 'C' + g1 + '*1.15' }], 'total');
        const src = wb.sheet('Sources & checks', [22, 50, 60]);
        src.row(['Trade', 'Drawing', 'Read'], 'head');
        for (const tr of Object.keys(TRADES)) { const s = full.src[tr]; src.row([TRADES[tr], s ? s.name : '— not available —', s ? summaryOf(tr, s.res) : '']); }
        src.row([]); src.row(['Checks'], 'head');
        for (const i of full.issues) src.row(['', i]);
        for (const tr of Object.keys(TRADES)) { const s = full.src[tr]; if (s && s.res && s.res.issues) for (const i of s.res.issues.slice(0, 15)) src.row([TRADES[tr], i]); }
        return wb.build();
    }
    function summaryOf(tr, r) {
        if (!r) return '';
        if (tr === 'ar') return r.plans.length + ' plans, ' + r.plans.reduce((s, p) => s + p.rooms.length, 0) + ' rooms';
        if (tr === 'st') return (r.rows || []).length + ' bar rows, ' + (r.conc || []).length + ' concrete members';
        return r.plans.length + ' plans, ' + Object.values(r.tot).reduce((s, v) => s + v, 0) + ' items counted';
    }

    const FullBoq = { TRADES, SECTIONS, NAME_HINT, runTrade, pickSources, build, toWorkbook, archAreas, siteFrom, mechanical, summaryOf };
    global.FullBoq = FullBoq;
    if (typeof module !== 'undefined' && module.exports) module.exports = FullBoq;
})(typeof window !== 'undefined' ? window : globalThis);
