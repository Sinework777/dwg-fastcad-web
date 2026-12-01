/**
 * Services drawing sets on real sheets.
 *
 * The services design (mep-design.js) draws its electrical and sanitary layouts over the architectural plans,
 * with the legend, schedules and diagrams in one long column beside them. This module lays the same content
 * out the way a set is issued: one floor plan per A1 sheet with the architectural plan as a grey background,
 * then sheets for the legend, schedules, single-line and riser diagrams, each with the title block of the
 * structural set (structural drafter's Drawing class). Series: EL- electrical, SN- sanitary, MV- mechanical
 * ventilation. It also lists where the services and the structure meet (coordination).
 */
(function (global) {
    'use strict';
    const req = n => (typeof window === 'undefined' && typeof require !== 'undefined' ? require(n) : null);
    const Core = () => global.CadCore || req('./cad-core.js');
    const SD = () => global.StructDrafter;
    const MD = () => global.MepDesign;

    const TRADES = {
        el: { prefix: 'EL', plan: 'ELECTRICAL INSTALLATION PLAN', more: 'LEGEND, LOAD SCHEDULES AND SINGLE LINE DIAGRAM', sub: 'Electrical installation to CES 162:2015 (ES-10); IEC 60364 where the code is silent' },
        sn: { prefix: 'SN', plan: 'WATER SUPPLY AND WASTE WATER INSTALLATION PLAN', more: 'LEGEND, PIPE SCHEDULES AND RISER DIAGRAM', sub: 'Plumbing services to CES 161:2015 (ES-9)' },
        mv: { prefix: 'MV', plan: 'MECHANICAL VENTILATION PLAN', more: 'VENTILATION SCHEDULE', sub: 'Mechanical ventilation to CES 163:2015 (ES-11)' }
    };
    // layers of the generated content: colour index that prints on white, line weight (mm)
    const L = (color, lw, ltype) => ({ color, lw, ltype: ltype || 'CONTINUOUS' });
    const LAYERS = {
        'E-LIGHT': L(2, 0.25), 'E-POWER': L(5, 0.25), 'E-TV-DATA': L(6, 0.25), 'E-BOARD': L(1, 0.35), 'E-LIGHT-LINE': L(1, 0.18), 'E-POWER-LINE': L(4, 0.18, 'DASHED'), 'E-TEXT': L(4, 0.18), 'E-TABLE': L(8, 0.13), 'E-EARTH': L(3, 0.25), 'E-LPS': L(6, 0.25, 'DASHED'),
        'SN-FIXTURE': L(7, 0.25), 'SN-COLD-WATER': L(4, 0.35, 'CENTER'), 'SN-HOT-WATER': L(1, 0.35, 'DASHED'), 'SN-WASTE-WATER': L(5, 0.5), 'SN-VENT': L(3, 0.25, 'HIDDEN'), 'SN-RAIN-WATER': L(6, 0.35, 'CENTER'), 'SN-TEXT': L(3, 0.18), 'SN-TABLE': L(8, 0.13),
        'M-FAN': L(3, 0.35), 'M-TEXT': L(7, 0.18)
    };
    const ACH = { toilet: 10, bath: 10, laundry: 10, kitchen: 10, classroom: 8, office: 6, shop: 6, garage: 6, corridor: 4, stair: 4, store: 4 };

    /** A viewer drawing as simple shapes in millimetres: { t: 'l' | 'p' | 'c' | 't', layer, ... , ref: {x, y} }. */
    function flatten(out, K) {
        const C = Core(), M = C.M, res = [];
        const insM = (e, blk) => { let m = M.translate(e.x || 0, e.y || 0); m = M.mul(m, M.rotate((e.rotation || 0) * Math.PI / 180)); m = M.mul(m, M.scale(e.sx === undefined ? 1 : e.sx, e.sy === undefined ? 1 : e.sy)); return M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0))); };
        const visit = (e, m, depth, inh) => {
            const layer = (!e.layer || e.layer === '0') && inh ? inh : (e.layer || '0'), sized = layer.replace(/-D\d+$/, ''), lay = LAYERS[layer] ? layer : LAYERS[sized] ? sized : 'A-REF';      // pipe layers carry the size (SN-COLD-WATER-D25)
            const P = (x, y) => { const q = M.apply(m, x, y); return { x: q.x * K, y: q.y * K }; };
            const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1, rot = Math.atan2(m[1], m[0]) * 180 / Math.PI;
            switch (e.type) {
                case 'LINE': res.push({ t: 'p', layer: lay, pts: [P(e.x1, e.y1), P(e.x2, e.y2)], closed: false }); return;
                case 'LWPOLYLINE': case 'POLYLINE': { const pts = C.polylinePoints(e, 12).map(q => P(q.x, q.y)); if (pts.length > 1) res.push({ t: 'p', layer: lay, pts, closed: !!(e.isClosed || e.closed) }); return; }
                case 'CIRCLE': { const c = P(e.cx, e.cy); res.push({ t: 'c', layer: lay, x: c.x, y: c.y, r: e.r * sc * K }); return; }
                case 'ARC': { const pts = C.arcPoints(e.cx, e.cy, e.r, e.startAngle, e.endAngle, 24).map(q => P(q.x, q.y)); if (pts.length > 1) res.push({ t: 'p', layer: lay, pts, closed: false }); return; }
                case 'ELLIPSE': if (C.ellipsePoints) { const pts = C.ellipsePoints(e, 24).map(q => P(q.x, q.y)); if (pts.length > 1) res.push({ t: 'p', layer: lay, pts, closed: false }); } return;
                case 'SPLINE': if (C.splinePts) { const pts = C.splinePts(e).map(q => P(q.x, q.y)); if (pts.length > 1) res.push({ t: 'p', layer: lay, pts, closed: false }); } return;
                case 'TEXT': case 'MTEXT': {
                    const s = String(e.text || '').replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\\[A-Za-z][^;]*;|[{}]/g, '').trim(); if (!s) return;
                    const p = P(e.x || 0, e.y || 0); res.push({ t: 't', layer: lay, x: p.x, y: p.y, h: (e.height || 2.5) * sc * K, rot: (e.rotation || 0) + rot, s, ha: e.halign === 1 || e.halign === 4 ? 'c' : e.halign === 2 ? 'r' : 'l' }); return;
                }
                case 'INSERT': { const b = out.blocks && out.blocks[e.name]; if (!b || depth > 4) return; const bm = M.mul(m, insM(e, b)); for (const c of b.entities || []) visit(c, bm, depth + 1, layer); return; }
                default: return;
            }
        };
        const I = M.identity();
        for (const e of out.entities || []) {
            const n0 = res.length; visit(e, I, 0, null);
            // every shape of one generated entity (a symbol with all its lines) goes to the sheet together; the architectural
            // background is placed shape by shape, because a whole building is often one block holding every plan
            if (res.length > n0) {
                const own = q => { let x = 0, y = 0, n = 0; for (const p of q.pts || [q]) { x += p.x; y += p.y; n++; } return { x: x / n, y: y / n }; };
                if (res[n0].layer === 'A-REF') for (let i = n0; i < res.length; i++) res[i].ref = own(res[i]);
                else { let x = 0, y = 0, n = 0; for (let i = n0; i < res.length; i++) { const c = own(res[i]); x += c.x; y += c.y; n++; } const ref = { x: x / n, y: y / n }; for (let i = n0; i < res.length; i++) res[i].ref = ref; }
            }
        }
        return res;
    }
    const put = (dr, q, dx, dy) => {
        if (q.t === 'p') dr.poly(q.layer, q.pts.map(p => ({ x: p.x + dx, y: p.y + dy })), q.closed);
        else if (q.t === 'c') dr.circle(q.layer, q.x + dx, q.y + dy, q.r);
        else dr.text(q.layer, q.x + dx, q.y + dy, q.s, { h: q.h, rot: q.rot, ha: q.ha });
    };
    const boundsOf = list => { let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; const add = (x, y) => { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }; for (const q of list) { if (q.t === 'p') q.pts.forEach(p => add(p.x, p.y)); else if (q.t === 'c') { add(q.x - q.r, q.y - q.r); add(q.x + q.r, q.y + q.r); } else { add(q.x, q.y); add(q.x + q.s.length * q.h * 0.7, q.y + q.h); } } return { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 }; };
    const cleanTitle = t => String(t).replace(/\s*(sc|scale|s\.c)\.?\s*[:.]?\s*1\s*[:.]\s*\d+.*$/i, '').replace(/\s*(&|AND|,)\s*(ELEVATIONS?|SECTIONS?|DETAILS?|SCHEDULES?)\b/gi, '').replace(/\bPLAN\b/gi, '').replace(/\s+/g, ' ').trim().toUpperCase() || 'FLOOR';

    /** The floor boxes of the design, in mm, a little larger than the plans (as the services drawing uses them). */
    function floorBoxes(des, K) {
        return des.floors.map(f => { const mx = (f.box.maxX - f.box.minX) * 0.12, my = (f.box.maxY - f.box.minY) * 0.12; return { x0: (f.box.minX - mx) * K, x1: (f.box.maxX + mx) * K, y0: (f.box.minY - my * 1.6) * K, y1: (f.box.maxY + my) * K }; });
    }

    /** The structural layout of a floor of the services design: the one corrected in the structural drafting, else a fresh reading. */
    function structureOf(src, des, fl) {
        const BM = global.BuildingModel, plan = des.arch && (des.arch.plans.find(p => p.title === fl.title && p.box === fl.box) || des.arch.plans[fl.pi]);
        if (!BM || !plan) return null;
        try { return BM.structure(src, plan); } catch (e) { return null; }
    }
    /** Axes with their bubbles and the columns, over a services plan: the structure the services must fit round. */
    function drawGrid(dr, r, K, ox, oy, b) {
        if (!r || !r.xs || r.xs.length < 2 || r.ys.length < 2 || Math.abs(r.s / K - 1) > 1e-6) return false;
        const th = dr.th, R0 = 2.2 * th, e = 4 * th, x0 = Math.min(r.xs[0].v, b.x0) - ox, x1 = Math.max(r.xs[r.xs.length - 1].v, b.x1) - ox, y0 = Math.min(r.ys[0].v, b.y0) - oy, y1 = Math.max(r.ys[r.ys.length - 1].v, b.y1) - oy;
        r.xs.forEach((a, i) => { const x = a.v - ox; dr.line('S-GRID', x, y0 - e, x, y1 + e); if (a.label) return; dr.circle('S-GRID', x, y1 + e + R0, R0); dr.text('S-TEXT', x, y1 + e + R0, String(i + 1), { ha: 'c', va: 'm', h: th * 1.1 }); });      // an axis the architect lettered keeps the architect's bubble: no second one
        r.ys.forEach((a, j) => { const y = a.v - oy; dr.line('S-GRID', x0 - e, y, x1 + e, y); if (a.label) return; dr.circle('S-GRID', x0 - e - R0, y, R0); dr.text('S-TEXT', x0 - e - R0, y, String.fromCharCode(65 + j % 26), { ha: 'c', va: 'm', h: th * 1.1 }); });
        for (const c of r.columns || []) dr.solidRect('S-COLS', c.x - ox - c.b / 2, c.y - oy - c.h / 2, c.x - ox + c.b / 2, c.y - oy + c.h / 2);
        return true;
    }

    /** Sheets of one trade (el | sn) from the services drawing. */
    function tradeSheets(src, des, trade) {
        const T = TRADES[trade], D = SD().Drawing, K = 1000 / des.U, out = MD().draw(src, des, trade), flat = flatten(out, K), boxes = floorBoxes(des, K);
        const right = (Math.max(...des.floors.map(f => f.box.maxX)) + 9 * des.U) * K - 500;
        const side = [], perFloor = des.floors.map(() => []);
        const dist = (b, p) => Math.hypot(Math.max(b.x0 - p.x, 0, p.x - b.x1), Math.max(b.y0 - p.y, 0, p.y - b.y1));
        for (const q of flat) {
            if (q.ref.x >= right) { if (q.layer !== 'A-REF') side.push(q); continue; }
            if (q.t === 't' && q.layer !== 'A-REF' && /INSTALLATION PLAN/i.test(q.s)) continue;
            let bi = 0, bd = Infinity; boxes.forEach((b, i) => { const d0 = dist(b, q.ref); if (d0 < bd) { bd = d0; bi = i; } });
            if (q.layer === 'A-REF' && (bd > 0 || (q.t === 't' && q.s.length < 70 && /(PLAN|SCALE|SC\s*[:.]?\s*1)/i.test(q.s)))) continue;            // background outside every plan: another view of the architect's sheet
            perFloor[bi].push(q);
        }
        const sheets = [];
        const no = () => T.prefix + '-' + String(sheets.length + 1).padStart(2, '0');
        des.floors.forEach((f, i) => {
            if (!perFloor[i].length) return;
            const b = boundsOf(perFloor[i]), dr = new D(no(), cleanTitle(f.title) + ' ' + T.plan + (f.floors > 1 ? ' (TYPICAL, ' + f.floors + ' FLOORS)' : ''), 100);
            for (const q of perFloor[i]) put(dr, q, -b.x0, -b.y0);
            const bx = boxes[i]; drawGrid(dr, structureOf(src, des, f), K, b.x0, b.y0, { x0: Math.max(b.x0, bx.x0), x1: Math.min(b.x1, bx.x1), y0: Math.max(b.y0, bx.y0), y1: Math.min(b.y1, bx.y1) });
            dr.frame('', T.sub); if (dr.legible) dr.legible(); sheets.push(dr);
        });
        // the column of legend, schedules and diagrams: cut at its headings and packed into sheet-sized columns
        if (side.length) {
            const heads = side.filter(q => q.t === 't' && q.h >= 280 && q.h <= 320 && Math.abs(q.x - (right + 500)) < 200).map(q => q.y).sort((a, b) => b - a);
            const cuts = heads.map(y => y + 500), secs = cuts.length ? cuts.map(() => []) : [[]];
            for (const q of side) { let k = 0; for (let i = 0; i < cuts.length; i++) if (q.ref.y <= cuts[i]) k = i; secs[k].push(q); }
            const HMAX = 50000, WMAX = 60000, GAP = 2500;
            let dr = null, cx = 0, cy = 0, colW = 0;
            const flush = () => { if (dr) { dr.frame('', T.sub); if (dr.legible) dr.legible(); sheets.push(dr); dr = null; } };
            for (const sec of secs.filter(sc => sc.length)) {
                const b = boundsOf(sec);
                if (dr && cy + b.h > HMAX && cy > 0) { cx += colW + GAP; cy = 0; colW = 0; }
                if (dr && cx + b.w > WMAX && cx > 0) flush();
                if (!dr) { dr = new D(no(), T.more, 100); cx = 0; cy = 0; colW = 0; }
                for (const q of sec) put(dr, q, cx - b.x0, -cy - b.y1);
                cy += b.h + GAP; colW = Math.max(colW, b.w);
            }
            flush();
        }
        return sheets;
    }

    /** Ventilation: every room the code gives an air change rate, how it is ventilated, and the fans; a plan for each floor with fans. */
    function ventSheets(src, des) {
        const T = TRADES.mv, D = SD().Drawing, K = 1000 / des.U, v = des.vent || { fans: [] }, sheets = [];
        const no = () => T.prefix + '-' + String(sheets.length + 1).padStart(2, '0');
        const withFans = [...new Set(v.fans.map(f => f.fi))].sort();
        if (withFans.length) {
            const out = MD().draw(src, des, 'el'), flat = flatten(out, K).filter(q => q.layer === 'A-REF'), boxes = floorBoxes(des, K), SYM = MD().SYM && MD().SYM['EL-EXHAUST-FAN'];
            let n = 0;
            for (const fi of withFans) {
                const b0 = boxes[fi], bg = flat.filter(q => q.ref.x >= b0.x0 && q.ref.x <= b0.x1 && q.ref.y >= b0.y0 && q.ref.y <= b0.y1);
                if (!bg.length) continue;
                const b = boundsOf(bg), f0 = des.floors[fi], dr = new D(no(), cleanTitle(f0.title) + ' ' + T.plan + (f0.floors > 1 ? ' (TYPICAL, ' + f0.floors + ' FLOORS)' : ''), 100);
                for (const q of bg) put(dr, q, -b.x0, -b.y0);
                for (const f of v.fans.filter(q => q.fi === fi)) {
                    const x = f.at.x * K - b.x0, y = f.at.y * K - b.y0, s = 1000; f.mark = 'EF-' + (++n);
                    for (const q of SYM || [['C', 0, 0, .15]]) {
                        if (q[0] === 'L') dr.line('M-FAN', x + q[1] * s, y + q[2] * s, x + q[3] * s, y + q[4] * s);
                        else if (q[0] === 'C') dr.circle('M-FAN', x + q[1] * s, y + q[2] * s, q[3] * s);
                        else if (q[0] === 'P') { const pts = []; for (let i = 1; i < q.length; i += 2) pts.push({ x: x + q[i] * s, y: y + q[i + 1] * s }); dr.poly('M-FAN', pts, true); }
                    }
                    // duct to the nearest outside wall: sized so that the air does not pass 5 m/s
                    const plan = des.arch && (des.arch.plans.find(p => p.title === f0.title && p.box === f0.box) || des.arch.plans[f0.pi]);
                    let best = null;
                    for (const w of (plan ? plan.walls : []).filter(q => q.ext)) {
                        const ax = w.a.x * K - b.x0, ay = w.a.y * K - b.y0, bx2 = w.b.x * K - b.x0, by2 = w.b.y * K - b.y0, dx = bx2 - ax, dy = by2 - ay, L2 = dx * dx + dy * dy;
                        let t = L2 ? ((x - ax) * dx + (y - ay) * dy) / L2 : 0; t = Math.max(0.05, Math.min(0.95, t));
                        const px = ax + t * dx, py = ay + t * dy, dd = Math.hypot(px - x, py - y);
                        if (!best || dd < best.d) best = { x: px, y: py, d: dd };
                    }
                    const q1 = f.Q / Math.max(1, f.n) / 3600; let dia = f.dia; for (const dn of [100, 125, 150, 200, 250, 315, 400]) { if (dn < dia) continue; dia = dn; if (q1 / (Math.PI * (dn / 1000) ** 2 / 4) <= 5) break; }
                    f.duct = best && best.d > 600 ? { dia, len: Math.round(best.d / 100) / 10 + 0.5, v: Math.round(q1 / (Math.PI * (dia / 1000) ** 2 / 4) * 10) / 10 } : { dia: f.dia, len: 0, v: Math.round(q1 / (Math.PI * (f.dia / 1000) ** 2 / 4) * 10) / 10 };
                    if (best && best.d > 600) {
                        const ux = (best.x - x) / best.d, uy = (best.y - y) / best.d, nx = -uy * dia / 2, ny = ux * dia / 2;
                        dr.line('M-FAN', x + nx, y + ny, best.x + nx, best.y + ny); dr.line('M-FAN', x - nx, y - ny, best.x - nx, best.y - ny);
                        dr.line('M-FAN', best.x + 2 * nx, best.y + 2 * ny, best.x - 2 * nx, best.y - 2 * ny);                     // weather louvre on the wall
                        dr.text('M-TEXT', (x + best.x) / 2 + 150, (y + best.y) / 2 + 150, 'Ø' + dia + ' duct, ' + f.duct.len.toFixed(1) + ' m', { h: 150 });
                    }
                    dr.text('M-TEXT', x + 250, y + 220, f.mark + '  Ø' + f.dia + (f.n > 1 ? ' x ' + f.n : ''), { h: 180 });
                    dr.text('M-TEXT', x + 250, y - 60, f.Q + ' m3/h', { h: 150 });
                }
                dr.frame('', T.sub); if (dr.legible) dr.legible(); sheets.push(dr);
            }
        }
        // schedule of rooms
        const dr = new D(no(), T.more, 100), th = dr.th, rows = [['FLOOR', 'ROOM', 'AREA m2', 'WINDOW', 'VENTILATION', 'AIR CHANGES / h', 'FLOW m3/h', 'FAN', 'DUCT TO OUTSIDE']];
        des.floors.forEach(fl => fl.rooms.forEach(r => {
            const rate = ACH[r.kind]; if (!rate) return;
            const fan = v.fans.find(q => q.id === r.id), win = (r.windows || []).length;
            rows.push([cleanTitle(fl.title) + (fl.floors > 1 ? ' x' + fl.floors : ''), String(r.name).toUpperCase().slice(0, 28), (Math.round(r.area * 10) / 10).toFixed(1), win ? String(win) : (r.open ? 'open plan' : 'none'),
                fan ? 'MECHANICAL EXHAUST' : win || r.open ? 'NATURAL' : 'CHECK - NO WINDOW FOUND', fan ? String(fan.ach) : String(rate), fan ? String(fan.Q) : '-', fan ? (fan.mark || 'EF') + '  Ø' + fan.dia + (fan.n > 1 ? ' x ' + fan.n : '') + ', ' + fan.W + ' W' : '-', fan && fan.duct ? (fan.duct.len ? 'Ø' + fan.duct.dia + ', ' + fan.duct.len.toFixed(1) + ' m, ' + fan.duct.v + ' m/s' : 'through the wall, ' + fan.duct.v + ' m/s') : '-']);
        }));
        const W = [42, 46, 20, 22, 46, 30, 24, 46, 52].map(w => w * th * 0.42);
        let y = 0; y -= dr.table(0, y, W, rows) + 4 * th;
        dr.notes(0, y, 'NOTES', ['Air change rates are those of CES 163:2015 (ES-11) Table 2.1, on a ceiling height of not more than 2.5 m.', 'A room with an opening window to outside air is naturally ventilated; a room with none is exhausted by fan.',
            'Toilets and bathrooms exhaust straight to outside, not into a shaft shared with a kitchen (cl. 2.4).', 'Exhaust outlets are at least 5 m from any fresh-air intake; make-up air comes through a door louvre or a 15 mm undercut (cl. 5.2.2).',
            'Fans are wired from the lighting circuit of the room through its switch, or a run-on timer.', 'Ducts are rigid galvanised steel or uPVC, sized for not more than 5 m/s, laid to fall to the outside and ending in a weather louvre with an insect screen. The length shown is plan length plus 0.5 m for the rise; a fan on a duct longer than 3 m is to be a centrifugal (in-line) type chosen for the duct resistance.', 'Domestic kitchens are not in Table 2.1: 10 air changes are used. A commercial kitchen needs a hood and 20 to 60 air changes (cl. 2.3).',
            ...(v.checks || []).filter(t => /no window was found/.test(t)).slice(0, 8)]);
        dr.frame('', T.sub); if (dr.legible) dr.legible(); sheets.push(dr);
        return sheets;
    }

    /** Lighting by the lumen method, room by room (ES-10 cl. 3.3): what is needed and what the drawing provides. */
    function lightingSheet(des) {
        const D = SD().Drawing, dr = new D('EL', 'LIGHTING CALCULATION', 100), th = dr.th, o = des.opts || {}, UF = o.UF || 0.5, MF = o.MF || 0.8;
        const rows = [['FLOOR', 'ROOM', 'USE', 'AREA m2', 'LUX REQUIRED', 'FITTING lm', 'POINTS NEEDED', 'POINTS DRAWN', 'LUX ACHIEVED', 'CHECK']];
        let low = 0;
        des.floors.forEach(fl => fl.rooms.forEach(r => {
            if (!r.el) return;
            const need = Math.max(1, Math.round(r.area * r.el.lux / (r.el.lm * UF * MF))), ok = r.el.luxGot >= 0.8 * r.el.lux; if (!ok) low++;
            rows.push([cleanTitle(fl.title) + (fl.floors > 1 ? ' x' + fl.floors : ''), String(r.name).toUpperCase().slice(0, 26), String(r.K.n).toUpperCase().slice(0, 18), (Math.round(r.area * 10) / 10).toFixed(1), String(r.el.lux), String(r.el.lm), String(need), String(r.el.lights.length), String(r.el.luxGot), ok ? 'OK' : 'LOW - ADD A POINT']);
        }));
        const Wd = [42, 44, 32, 20, 26, 22, 28, 28, 26, 34].map(w => w * th * 0.42);
        let y = 0; y -= dr.table(0, y, Wd, rows) + 4 * th;
        dr.notes(0, y, 'NOTES', ['Number of points N = E x A / (F x UF x MF): E the illuminance required (lx), A the floor area (m2), F the lumens of one fitting, UF = ' + UF + ' the utilisation factor, MF = ' + MF + ' the maintenance factor (ES-10 cl. 3.3, lumen method).',
            'The illuminance in service is not to fall below 0.8 of the required value (cl. 3.4.1): ' + (low ? low + ' room(s) are marked LOW.' : 'every room passes.'),
            'Wall bracket lights at mirrors, on stairs and on balconies are counted with the points of their room.', 'Fittings with a different light output change the number of points in proportion: recalculate before changing the fitting type.']);
        dr.frame('', TRADES.el.sub); if (dr.legible) dr.legible(); return dr;
    }

    /**
     * Septic tank and soak-away as built details, dimensioned from the design, and the manholes with their
     * invert levels along the house drain. Levels are from the finished ground at the first manhole (0.00):
     * the site has to be levelled before they are used.
     */
    function drainageSheet(des) {
        const D = SD().Drawing, sn = des.sn, dr = new D('SN', 'SEPTIC TANK, SOAK-AWAY AND MANHOLE SCHEDULE', 25), th = dr.th, T = (x, y, t, h) => dr.text('S-TEXT', x, y, t, { h: (h || 1) * th });
        const sp = sn.septic || { L: 2.4, W: 0.9, depth: 1.5, V: 3 }, L = sp.L * 1000, Wd = sp.W * 1000, Hl = sp.depth * 1000, tw = 200, tb = 200, tc = 150, fb = 300, L1 = Math.round(L * 2 / 3 / 50) * 50, tp = 150, dn = sn.drainSize || 110;
        // plan
        const py = 0; T(0, py + Wd + 2 * tw + 14 * th, 'SEPTIC TANK - PLAN', 1.5);
        T(0, py + Wd + 2 * tw + 11 * th, 'Liquid volume ' + sp.V + ' m3 for ' + (sp.people || sn.people || '-') + ' persons: ' + sp.L + ' x ' + sp.W + ' x ' + sp.depth + ' m deep (two compartments, 2/3 and 1/3)');
        dr.rect('S-CONC', -tw, py - tw, L + tp + tw, py + Wd + tw); dr.rect('S-CONC', 0, py, L1, py + Wd); dr.rect('S-CONC', L1 + tp, py, L + tp, py + Wd);
        for (const cx of [L1 / 2, L1 + tp + (L - L1) / 2]) { dr.rect('S-OPEN', cx - 300, py + Wd / 2 - 300, cx + 300, py + Wd / 2 + 300); T(cx - 280, py + Wd / 2 - 60, 'MH 600x600', 0.8); }
        dr.line('S-SLAB', -tw - 800, py + Wd / 2, 0, py + Wd / 2); T(-tw - 800, py + Wd / 2 + 0.6 * th, 'INLET Ø' + dn, 0.9);
        dr.line('S-SLAB', L + tp, py + Wd / 2, L + tp + tw + 800, py + Wd / 2); T(L + tp + tw + 100, py + Wd / 2 + 0.6 * th, 'OUTLET Ø' + dn + ' TO SOAK-AWAY', 0.9);
        dr.dimH(0, L1, py - tw - 4 * th); dr.dimH(L1 + tp, L + tp, py - tw - 4 * th); dr.dimH(-tw, L + tp + tw, py - tw - 8 * th); dr.dimV(py, py + Wd, -tw - 5 * th);
        // section
        const sy = py - tw - 30 * th - (Hl + fb + tc), gy = sy + Hl + fb + tc;      // sy: top of the base slab; gy: top of the cover slab = ground
        T(0, gy + 12 * th, 'SEPTIC TANK - LONGITUDINAL SECTION', 1.5);
        dr.rect('S-CONC', -tw, sy - tb, L + tp + tw, sy);                                   // base
        dr.rect('S-CONC', -tw, sy, 0, sy + Hl + fb); dr.rect('S-CONC', L + tp, sy, L + tp + tw, sy + Hl + fb);   // end walls
        dr.rect('S-CONC', -tw, sy + Hl + fb, L + tp + tw, gy);                               // cover slab
        dr.rect('S-CONC', L1, sy, L1 + tp, sy + Hl * 0.35); dr.rect('S-CONC', L1, sy + Hl * 0.35 + 300, L1 + tp, sy + Hl + fb);       // partition with a slot at mid depth
        dr.line('S-SLAB', 0, sy + Hl, L1, sy + Hl); dr.line('S-SLAB', L1 + tp, sy + Hl, L + tp, sy + Hl); T(L1 / 2 - 400, sy + Hl + 0.5 * th, 'LIQUID LEVEL', 0.9);
        // inlet tee 75 mm above the outlet, both dipping 450 mm; outlet invert is the liquid level
        dr.line('S-SLAB', -tw - 800, sy + Hl + 75, 150, sy + Hl + 75); dr.line('S-SLAB', 150, sy + Hl + 250, 150, sy + Hl - 450);
        dr.line('S-SLAB', L + tp - 150, sy + Hl, L + tp + tw + 800, sy + Hl); dr.line('S-SLAB', L + tp - 150, sy + Hl + 200, L + tp - 150, sy + Hl - 450);
        dr.line('S-SLAB', L1 / 4, gy, L1 / 4, gy + 500); T(L1 / 4 + 80, gy + 200, 'VENT Ø50, CARRIED 2.0 m ABOVE GROUND', 0.8);
        T(L1 + tp + 100, sy + Hl * 0.35 + 80, 'SLOT 300 HIGH', 0.8); T(-tw - 800, sy + Hl + 75 + 0.6 * th, 'INLET TEE', 0.8); T(L + tp + tw + 100, sy + Hl + 0.6 * th, 'OUTLET TEE', 0.8);
        dr.dimV(sy, sy + Hl, L + tp + tw + 9 * th); dr.dimV(sy + Hl, sy + Hl + fb, L + tp + tw + 9 * th); dr.dimV(sy - tb, gy, L + tp + tw + 14 * th);
        dr.notes(0, sy - tb - 4 * th, 'SEPTIC TANK NOTES', ['Concrete C25/30, walls and base 200 mm, cover slab 150 mm, reinforced Ø12 at 150 both ways each face; 50 mm blinding under the base.', 'Inside faces rendered 20 mm in 1:3 cement mortar with a waterproofing admixture; test with water for 24 hours before backfilling.',
            'Freeboard 300 mm above the liquid; a 600 x 600 mm access cover over each compartment, sealed against gas.', 'Keep the tank at least 1.5 m from the building and 15 m from any well; desludge when the sludge reaches one third of the liquid depth.', 'Volume and proportions by CES 161:2015 (ES-9); the reinforcement is the usual minimum and is to be checked for the ground on site.']);
        // soak-away
        const so = sn.soak || { area: 0, trenches: 1, each: 10, width: 0.6, Vp: 20 }, sx = L + tp + tw + 40 * th, wT = (so.width || 0.6) * 1000;
        T(sx, py + Wd + 2 * tw + 14 * th, 'SOAK-AWAY TRENCH - SECTION', 1.5);
        T(sx, py + Wd + 2 * tw + 11 * th, so.trenches + ' trench(es) ' + (so.width || 0.6) + ' m wide x ' + so.each + ' m long, 2.0 m apart: ' + so.area + ' m2 of trench floor at a percolation value of ' + so.Vp + ' s/mm');
        const ty = py + Wd - 900; dr.poly('S-CONC', [{ x: sx, y: ty + 900 }, { x: sx, y: ty }, { x: sx + wT, y: ty }, { x: sx + wT, y: ty + 900 }], false);
        dr.line('S-SLAB', sx, ty + 450, sx + wT, ty + 450); dr.line('S-SLAB', sx, ty + 150, sx + wT, ty + 150); dr.circle('S-SLAB', sx + wT / 2, ty + 300, 50);
        T(sx + wT + 150, ty + 650, 'TOPSOIL BACKFILL 450'); T(sx + wT + 150, ty + 460, 'GEOTEXTILE OR BUILDING PAPER'); T(sx + wT + 150, ty + 280, 'PERFORATED PIPE Ø100, FALL 1 IN 200, IN 20-50 mm CLEAN STONE 300 DEEP'); T(sx + wT + 150, ty + 40, 'TRENCH FLOOR LEVEL, UNDISTURBED GROUND');
        dr.dimH(sx, sx + wT, ty - 4 * th); dr.dimV(ty, ty + 900, sx - 4 * th);
        dr.notes(sx, ty - 10 * th, 'SOAK-AWAY NOTES', ['The percolation value must be measured on site by the test of ES-9 before the trench length is confirmed.', 'Trenches at least 2.0 m apart, 5 m from the building, 18 m from any well, and 1.2 m above the highest ground water.', 'A distribution chamber after the septic tank shares the flow equally between the trenches.']);
        // manholes and inverts
        const mh = (sn.site && sn.site.mh) || [], U = des.U, fall = dn >= 160 ? 60 : 40, rows = [['MANHOLE', 'COVER LEVEL m', 'INVERT LEVEL m', 'DEPTH m', 'CHAMBER mm', 'RUN TO NEXT m', 'PIPE', 'FALL']];
        let il = -0.45; const stops = mh.map(q => ({ t: q.t, x: q.x, y: q.y })); if (sn.site && sn.site.septicAt) stops.push({ t: 'SEPTIC TANK', x: sn.site.septicAt.x, y: sn.site.septicAt.y });
        stops.forEach((q, i) => {
            const nx = stops[i + 1], run = nx ? Math.hypot(nx.x - q.x, nx.y - q.y) / U : 0, dep = -il, ch = /SEPTIC/.test(q.t) ? 'see detail' : dep <= 0.9 ? '600 x 450' : dep <= 1.5 ? '900 x 600' : '1200 x 750, step irons';
            rows.push([q.t, '0.00', il.toFixed(2), dep.toFixed(2), ch, nx ? run.toFixed(1) : '-', nx ? 'uPVC Ø' + dn : '-', nx ? '1 in ' + fall : '-']);
            il -= run / fall;
        });
        const my = sy - tb - 34 * th; T(0, my + 3 * th, 'MANHOLE SCHEDULE AND INVERT LEVELS', 1.5);
        let y2 = my; if (rows.length > 1) y2 -= dr.table(0, y2, [30, 30, 30, 24, 48, 30, 30, 24].map(w => w * th * 0.42), rows) + 3 * th; else { T(0, my - 2 * th, 'No manholes are in the design.'); y2 -= 6 * th; }
        dr.notes(0, y2, 'DRAIN NOTES', ['Levels are relative to the finished ground at the first manhole (0.00) and assume level ground: add the ground levels of the site before setting out.', 'The first invert is 450 mm below ground; each run falls at 1 in ' + fall + ' for Ø' + dn + ' (self-cleansing gradient, ES-9).',
            'Chamber sizes by depth are those of usual practice: check them against ES-9 before construction. Benching in 1:2:4 concrete, channels in half-round pipe.', 'A manhole at every change of direction or gradient, at every junction, and not more than 30 m apart.']);
        dr.frame('', TRADES.sn.sub); if (dr.legible) dr.legible(); return dr;
    }

    /**
     * Water supply isometric: every floor's cold and hot water pipes at their level, the risers through the
     * floors, the roof tank and the incoming main. Floors are laid over each other by their first stack.
     * Lengths in plan are to scale; the height between floors is the storey height.
     */
    /**
     * The water supply isometric, at the scale at which it fits the sheet (1:50, 1:100 or 1:200) so that its lettering is
     * drawn for that scale; a building too large for one sheet even at 1:200 has its lower and upper floors on two sheets.
     */
    function isometricSheets(des) {
        const count = ((des.sn && des.sn.levels) || []).reduce((t, lv) => t + Math.max(1, lv.fl.floors || 1), 0);
        const fit = (range, part) => { let dr = null; for (const sc of [50, 100, 200]) { dr = isoBuild(des, sc, range, part); if (!dr.sheet || dr.sheet.S <= sc) return { dr, ok: true }; } return { dr, ok: false }; };
        const one = fit(null, '');
        if (one.ok || count < 4) return [one.dr];
        const half = Math.ceil(count / 2);
        return [fit([0, half], ' (LOWER FLOORS, 1 OF 2)').dr, fit([half, count], ' (UPPER FLOORS, 2 OF 2)').dr];
    }
    function isometricSheet(des) { return isometricSheets(des)[0]; }
    function isoBuild(des, scale, range, part) {
        const D = SD().Drawing, sn = des.sn, K = 1000 / des.U, dr = new D('SN', 'WATER SUPPLY ISOMETRIC' + (part || ''), scale), th = dr.th;
        // An oblique view: the long side of the building runs across the sheet at its true length, the short side goes back at
        // 45 degrees and a third of its length, and the floors are set far enough apart that each stands clear above the one below.
        // (In a true isometric a long plan climbs the sheet by far more than a storey, and the floors run into each other.)
        let Hs = ((des.opts && des.opts.storey) || 3) * 1000, swap = false;
        const BACK = 0.25, iso = (x, y, z) => { if (swap) { const t = x; x = y; y = t; } return { x: x + BACK * y, y: z + BACK * y }; };
        const levels = [], FX = (MD() && MD().FIX) || {};
        let zi = 0, ref = null;
        for (const lv of sn.levels || []) {
            const sk = (lv.stacks || [])[0], o = sk && sk.at ? { x: sk.at.x, y: sk.at.y } : { x: lv.fl.box.minX, y: lv.fl.box.minY };
            if (!ref) ref = sk ? sk.st : null;
            const mine = (lv.stacks || []).find(q => q.st === ref), org = lv.fl.org ? { x: lv.fl.org.x, y: lv.fl.org.y } : mine && mine.at ? { x: mine.at.x, y: mine.at.y } : o;
            for (let k = 0; k < Math.max(1, lv.fl.floors || 1); k++) levels.push({ lv, z: (zi++) * Hs, org, rep: k });
        }
        if (!levels.length) { dr.text('S-TEXT', 0, 0, 'No water supply pipes are in the design.'); dr.frame('', TRADES.sn.sub); if (dr.legible) dr.legible(); return dr; }
        {
            let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
            for (const L of levels) for (const p of L.lv.pipes || []) if (p.sys === 'ws' || p.sys === 'hot') for (const q of p.pts) { const X = (q.x - L.org.x) * K, Y = (q.y - L.org.y) * K; if (X < x0) x0 = X; if (X > x1) x1 = X; if (Y < y0) y0 = Y; if (Y > y1) y1 = Y; }
            if (x1 > x0) { swap = y1 - y0 > x1 - x0; const depth = swap ? x1 - x0 : y1 - y0; Hs = Math.max(Hs, Math.ceil((BACK * depth + 1500) / 500) * 500); levels.forEach((L, i) => { L.z = i * Hs; }); }
        }
        const P3 = (L, q) => iso((q.x - L.org.x) * K, (q.y - L.org.y) * K, L.z);
        const line = (layer, a, b) => dr.line(layer, a.x, a.y, b.x, b.y);
        const show = range ? levels.slice(range[0], range[1]) : levels, toRoof = !range || range[1] >= levels.length;
        let n = 0;
        for (const L of show) {
            const lv = L.lv;
            for (const p of lv.pipes || []) {
                if (p.sys !== 'ws' && p.sys !== 'hot') continue;
                const layer = p.sys === 'hot' ? 'SN-HOT-WATER' : 'SN-COLD-WATER';
                for (let i = 0; i + 1 < p.pts.length; i++) line(layer, P3(L, p.pts[i]), P3(L, p.pts[i + 1]));
                if (p.main && L.rep === 0) { const m = P3(L, p.pts[Math.floor((p.pts.length - 1) / 2)]); dr.text('SN-TEXT', m.x + 0.6 * th, m.y + 0.6 * th, 'Ø' + p.size, { h: th * 0.9 }); }
                n++;
            }
            // each fixture: a drop from the pipe level to its tap, and its name
            for (const f of lv.fixtures || []) {
                if (!FX[f.cat] || !FX[f.cat].w) continue;
                const a = P3(L, f), b = { x: a.x, y: a.y - 450 };
                line('SN-COLD-WATER', a, b); dr.circle('SN-FIXTURE', b.x, b.y, 60);
                if (L.rep === 0) dr.text('SN-TEXT', b.x + 0.5 * th, b.y - 0.9 * th, f.cat, { h: th * 0.8 });
            }
            const xs = (lv.pts || []).filter(q => q.cat === 'RISER').map(q => P3(L, q)), lab = xs.length ? xs.reduce((a, b) => (a.x < b.x ? a : b)) : iso(0, 0, L.z);
            dr.text('SN-TEXT', lab.x - 30 * th, lab.y, cleanTitle(lv.fl.title) + (lv.fl.floors > 1 ? ' (' + (L.rep + 1) + ' of ' + lv.fl.floors + ')' : ''), { h: th, va: 'm' });
        }
        // risers: each stack's riser from the lowest floor it serves up to the roof tank
        const top = show[show.length - 1].z + Hs, tanks = [];
        for (const st of sn.stacks || []) {
            const on = show.filter(L => (L.lv.stacks || []).some(q => q.st === st)); if (!on.length) continue;
            const at = L => { const sk = L.lv.stacks.find(q => q.st === st), r = (L.lv.pts || []).filter(q => q.cat === 'RISER').sort((a, b) => Math.hypot(a.x - sk.at.x, a.y - sk.at.y) - Math.hypot(b.x - sk.at.x, b.y - sk.at.y))[0]; return r || sk.at; };
            const lo = on[0], q0 = at(lo), a = iso((q0.x - lo.org.x) * K, (q0.y - lo.org.y) * K, lo.z), b = iso((q0.x - lo.org.x) * K, (q0.y - lo.org.y) * K, top);
            line('SN-COLD-WATER', a, b); tanks.push(b);
            dr.text('SN-TEXT', a.x + 0.6 * th, (a.y + b.y) / 2, 'RISER ' + st.id + '  Ø' + (st.riser || 25) + (st.q ? '  ' + (Math.round(st.q * 100) / 100) + ' l/s' : ''), { h: th * 0.9, rot: 90 });
        }
        if (tanks.length && !toRoof) { const q = tanks.reduce((a, b) => (a.x < b.x ? a : b)); dr.text('SN-TEXT', q.x - 2 * th, q.y + 1.5 * th, 'RISERS CONTINUE ON THE SHEET OF THE UPPER FLOORS', { h: th }); }
        if (tanks.length && toRoof) {
            const tx = tanks.reduce((a, b) => a + b.x, 0) / tanks.length, ty = Math.max(...tanks.map(q => q.y)) + 600;
            for (const q of tanks) { line('SN-COLD-WATER', q, { x: q.x, y: ty }); line('SN-COLD-WATER', { x: q.x, y: ty }, { x: tx, y: ty }); }
            dr.rect('SN-FIXTURE', tx - 900, ty, tx + 900, ty + 1200); dr.text('SN-TEXT', tx, ty + 600, 'ROOF TANK', { ha: 'c', va: 'm', h: th }); dr.text('SN-TEXT', tx, ty + 600 - 1.6 * th, (sn.tank || 0).toLocaleString() + ' l', { ha: 'c', va: 'm', h: th });
            // rising main from the ground (or the pump) to the tank
            const g0 = iso(-2500, 0, show[0].z), g1 = { x: tx - 1300, y: ty + 1000 };
            line('SN-COLD-WATER', g0, { x: g1.x, y: g0.y }); line('SN-COLD-WATER', { x: g1.x, y: g0.y }, g1); line('SN-COLD-WATER', g1, { x: tx - 900, y: g1.y });
            dr.text('SN-TEXT', g0.x - 1.0 * th, g0.y + 0.6 * th, (sn.pump ? 'FROM THE GROUND RESERVOIR AND PUMP' : 'FROM THE CITY MAIN') + (sn.mainSupply && sn.mainSupply.od ? '  Ø' + sn.mainSupply.od : ''), { h: th * 0.9, ha: 'r' });
        }
        const bb = dr.bounds();
        dr.text('S-TEXT', bb.minX, bb.maxY + 8 * th, 'WATER SUPPLY ISOMETRIC  -  lengths along the building to scale, across it at a third; floors drawn ' + (Hs / 1000).toFixed(1) + ' m apart to stand clear', { h: th * 1.5 });
        dr.notes(bb.maxX + 12 * th, bb.maxY, 'NOTES', ['Cold water: continuous blue lines. Hot water: dashed red lines. Sizes are outside diameters of PPR pipe, PN 20.', 'Each fixture is shown by a drop and its code: WC water closet, HB basin, SH shower, BT bath, KS kitchen sink, WH water heater.',
            'Risers are sized by the fixture units they serve (ES-9; flow by the fixture-unit method), at not more than ' + ((des.opts && des.opts.vmax) || 2) + ' m/s.', 'A gate valve at the foot of every riser and on every branch to a wet room, so that one room can be shut off.',
            'The roof tank feeds the risers by gravity; its outlet is at least 2.0 m above the highest shower head, or a booster pump is added.', 'The floors stand above one another as the plans were laid over each other in the design; a floor whose plan could not be lined up with the one below is shown where its outline fits best.',
            n ? '' : 'No cold or hot water pipes were drawn in the design: this sheet shows the risers only.'].filter(Boolean));
        dr.frame('', TRADES.sn.sub); if (dr.legible) dr.legible(); return dr;
    }

    /**
     * Where services meet the structure, floor by floor: drainage stacks standing on a beam line or at a column,
     * and drain runs that cross a beam line (each needs a sleeve cast in). The structure is the grid and
     * columns read from the same plan by the structural reader.
     * @returns [{ floor, kind, text }]
     */
    function coordination(src, des) {
        const R = global.StructReader, out = [];
        if (!R || !des.sn || !des.arch) return out;
        let flat = null;
        for (const lv of des.sn.levels || []) {
            const fl = lv.fl, plan = des.arch.plans.find(p => p.title === fl.title && p.box === fl.box) || des.arch.plans[fl.pi];
            if (!plan) continue;
            let r = structureOf(src, des, fl);
            if (!r) { try { flat = flat || R.flatten(src); const pad = 4 * des.U; r = R.read(src, { box: { minX: plan.box.minX - pad, minY: plan.box.minY - pad, maxX: plan.box.maxX + pad, maxY: plan.box.maxY + pad }, ar: des.arch, plan, flat }); } catch (e) { continue; } }
            if (!r || r.xs.length < 2 || r.ys.length < 2) continue;
            const s = r.s, name = cleanTitle(fl.title), mm = p => ({ x: p.x * s, y: p.y * s }), half = 125 + 100;       // half a 250 beam + clearance
            const xl = a => a.label || '?';
            for (const st of lv.stacks || []) {
                const p = mm(st.at || st), col = r.columns.find(c => Math.abs(c.x - p.x) <= c.b / 2 + 150 && Math.abs(c.y - p.y) <= c.h / 2 + 150);
                const ax = r.xs.find(a => Math.abs(a.v - p.x) <= half), ay = r.ys.find(a => Math.abs(a.v - p.y) <= half), id = (st.st && st.st.id) || st.id || 'stack';
                if (col) out.push({ floor: name, kind: 'must', text: 'Stack ' + id + ' stands at the column near axis ' + (ax ? xl(ax) : '?') + '/' + (ay ? xl(ay) : '?') + ': a pipe may not pass through a column. Move the stack at least 300 mm clear of the column face.' });
                else if (ax || ay) out.push({ floor: name, kind: 'check', text: 'Stack ' + id + ' stands on the beam line of axis ' + xl(ax || ay) + ': move it 300 mm clear of the beam, or box it beside the beam. A vertical pipe is not cast through a beam.' });
            }
            let cross = 0, big = 0; const where = new Set();
            for (const p of lv.pipes || []) {
                if (p.sys !== 'ww' && p.sys !== 'rain') continue;
                for (let i = 0; i + 1 < p.pts.length; i++) {
                    const a = mm(p.pts[i]), b = mm(p.pts[i + 1]);
                    for (const q of r.xs) if ((a.x - q.v) * (b.x - q.v) < 0) { cross++; if (p.size >= 110) big++; where.add(xl(q)); }
                    for (const q of r.ys) if ((a.y - q.v) * (b.y - q.v) < 0) { cross++; if (p.size >= 110) big++; where.add(xl(q)); }
                }
            }
            const ground = lv === (des.sn.levels || [])[0];
            if (cross && ground) out.push({ floor: name, kind: 'check', text: cross + ' drain run(s) in the ground cross the tie beam lines of axes ' + [...where].join(', ') + '. Lay each pipe under the tie beam where the fall allows; otherwise cast a sleeve one size larger through the tie beam at mid-depth, away from the column.' });
            else if (cross) out.push({ floor: name, kind: big ? 'must' : 'check', text: cross + ' drain run(s) cross the beam lines of axes ' + [...where].join(', ') + (big ? ' (' + big + ' of Ø110 or larger)' : '') + '. Run them under the slab below the beam soffit (in the ceiling void), or cast a sleeve one size larger at mid-depth of the beam, in the middle third of its span and never within its depth of a column face. A Ø110 sleeve needs a beam at least 400 mm deep.' });
        }
        return out;
    }

    /**
     * All services sets. info: title block fields (project, client, consultant ...) and paper.
     * @returns { sets: [{ key, label, sheets }], coordination, layers }
     */
    function make(src, des, info) {
        const S = SD();
        if (!S || !S.Drawing || !S.setSheetInfo) throw new Error('The drawing sheet module did not load.');
        S.setSheetInfo(Object.assign({ date: new Date().toISOString().slice(0, 10) }, info || {}));
        const sets = [];
        for (const [key, label, fn] of [['el', 'Electrical', () => tradeSheets(src, des, 'el')], ['sn', 'Sanitary', () => tradeSheets(src, des, 'sn')], ['mv', 'Ventilation', () => ventSheets(src, des)]]) {
            const sheets = fn();
            for (const extra of key === 'el' ? [lightingSheet] : key === 'sn' ? [isometricSheets, drainageSheet] : []) { try { for (const dr of [].concat(extra(des))) { dr.id = TRADES[key].prefix + '-' + String(sheets.length + 1).padStart(2, '0'); sheets.push(dr); } } catch (e) { if (global.console) console.warn(e); } }
            sheets.forEach((dr, i) => dr.stamp(i + 1, sheets.length));
            sets.push({ key, label, sheets });
        }
        let coord = []; try { coord = coordination(src, des); } catch (e) { coord = []; }
        return { sets, coordination: coord, layers: LAYERS };
    }

    const ServiceSheets = { make, tradeSheets, ventSheets, lightingSheet, drainageSheet, isometricSheet, isometricSheets, coordination, flatten, LAYERS, TRADES };
    global.ServiceSheets = ServiceSheets;
    if (typeof module !== 'undefined' && module.exports) module.exports = ServiceSheets;
})(typeof window !== 'undefined' ? window : globalThis);
