/**
 * Built-in symbol library. Symbols are defined in millimetres and inserted as blocks
 * (scaled automatically to the drawing's units).
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;

    // primitive helpers (block coordinates, mm)
    const L = (x1, y1, x2, y2) => ({ type: 'LINE', x1, y1, x2, y2 });
    const R = (x, y, w, h) => ({ type: 'LWPOLYLINE', points: [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }], isClosed: true });
    const PL = (pts, closed) => ({ type: 'LWPOLYLINE', points: pts.map(([x, y, b]) => (b ? { x, y, b } : { x, y })), isClosed: !!closed });
    const C = (cx, cy, r) => ({ type: 'CIRCLE', cx, cy, r });
    const A = (cx, cy, r, s, e) => ({ type: 'ARC', cx, cy, r, startAngle: s, endAngle: e });
    const E = (cx, cy, rx, ry) => ({ type: 'ELLIPSE', cx, cy, rx, ry, rotation: 0, startParam: 0, endParam: Math.PI * 2 });
    const T = (x, y, h, text, halign) => ({ type: 'TEXT', x, y, height: h, text, rotation: 0, halign: halign || 0, valign: halign ? 2 : 0 });
    const ATT = (tag, def, x, y, h) => ({ type: 'TEXT', x, y, height: h, text: tag, tag, defaultText: def, isAttdef: true, rotation: 0, halign: 0, valign: 0 });
    const S = (pts) => ({ type: 'SOLID', pts: pts.map(([x, y]) => ({ x, y })) });

    const door = w => [L(0, 0, 0, w), A(0, 0, w, 0, 90), L(0, 0, 40, 0), L(0, w, 40, w)];
    const chair = (x, y, rot) => { const c = Math.cos(rot), s = Math.sin(rot); const P = ([px, py]) => [x + px * c - py * s, y + px * s + py * c]; return PL([[-225, -225], [225, -225], [225, 225], [-225, 225]].map(P), true); };

    const SYMBOLS = [
        // Doors & windows
        { id: 'DOOR_800', cat: 'Doors & windows', name: 'Door 800', ents: door(800) },
        { id: 'DOOR_900', cat: 'Doors & windows', name: 'Door 900', ents: door(900) },
        { id: 'DOOR_DOUBLE_1600', cat: 'Doors & windows', name: 'Double door 1600', ents: [L(0, 0, 0, 800), A(0, 0, 800, 0, 90), L(1600, 0, 1600, 800), A(1600, 0, 800, 90, 180)] },
        { id: 'DOOR_SLIDING_1800', cat: 'Doors & windows', name: 'Sliding door 1800', ents: [R(0, -20, 950, 40), R(850, 20, 950, 40), L(0, -75, 0, 75), L(1800, -75, 1800, 75)] },
        { id: 'WINDOW_1200', cat: 'Doors & windows', name: 'Window 1200', ents: [R(0, 0, 1200, 200), L(0, 80, 1200, 80), L(0, 120, 1200, 120)] },
        { id: 'WINDOW_900', cat: 'Doors & windows', name: 'Window 900', ents: [R(0, 0, 900, 200), L(0, 80, 900, 80), L(0, 120, 900, 120)] },
        // Furniture
        { id: 'BED_DOUBLE', cat: 'Furniture', name: 'Double bed 1600×2000', ents: [R(0, 0, 1600, 2000), R(100, 1600, 600, 300), R(900, 1600, 600, 300), L(0, 1400, 1600, 1400)] },
        { id: 'BED_SINGLE', cat: 'Furniture', name: 'Single bed 900×2000', ents: [R(0, 0, 900, 2000), R(150, 1600, 600, 300), L(0, 1400, 900, 1400)] },
        { id: 'SOFA_3', cat: 'Furniture', name: 'Sofa 3-seat', ents: [R(0, 0, 2000, 900), R(150, 0, 1700, 650), L(717, 0, 717, 650), L(1283, 0, 1283, 650), L(0, 650, 2000, 650)] },
        { id: 'ARMCHAIR', cat: 'Furniture', name: 'Armchair', ents: [R(0, 0, 850, 850), R(150, 0, 550, 650), L(0, 650, 850, 650)] },
        { id: 'TABLE_4', cat: 'Furniture', name: 'Dining table + 4 chairs', ents: [R(-600, -400, 1200, 800), chair(-300, 650, 0), chair(300, 650, 0), chair(-300, -650, 0), chair(300, -650, 0)] },
        { id: 'TABLE_ROUND', cat: 'Furniture', name: 'Round table Ø1200', ents: [C(0, 0, 600), chair(0, 850, 0), chair(0, -850, 0), chair(850, 0, Math.PI / 2), chair(-850, 0, Math.PI / 2)] },
        { id: 'DESK', cat: 'Furniture', name: 'Office desk + chair', ents: [R(0, 0, 1600, 800), C(800, -350, 250), L(650, -150, 950, -150)] },
        { id: 'WARDROBE', cat: 'Furniture', name: 'Wardrobe 1200', ents: [R(0, 0, 1200, 600), L(600, 0, 600, 600), L(0, 300, 1200, 300)] },
        // Bathroom
        { id: 'WC', cat: 'Bathroom', name: 'WC', ents: [R(-250, 550, 500, 200), E(0, 280, 190, 260), E(0, 300, 140, 200)] },
        { id: 'BASIN', cat: 'Bathroom', name: 'Wash basin', ents: [R(-300, 0, 600, 450), E(0, 220, 220, 160), C(0, 380, 25)] },
        { id: 'SHOWER_900', cat: 'Bathroom', name: 'Shower 900×900', ents: [R(0, 0, 900, 900), L(0, 0, 900, 900), L(900, 0, 0, 900), C(450, 450, 50)] },
        { id: 'BATH', cat: 'Bathroom', name: 'Bathtub 1700×750', ents: [R(0, 0, 1700, 750), PL([[100, 100], [1350, 100], [1600, 375, 0.4142], [1350, 650], [100, 650]], true), C(1450, 375, 40)] },
        // Kitchen
        { id: 'SINK_DOUBLE', cat: 'Kitchen', name: 'Double sink', ents: [R(0, 0, 1200, 500), R(60, 60, 480, 380), R(660, 60, 480, 380), C(300, 250, 30), C(900, 250, 30)] },
        { id: 'HOB_4', cat: 'Kitchen', name: 'Hob 4-ring', ents: [R(0, 0, 600, 600), C(160, 160, 100), C(440, 160, 80), C(160, 440, 80), C(440, 440, 100)] },
        { id: 'FRIDGE', cat: 'Kitchen', name: 'Fridge', ents: [R(0, 0, 700, 700), L(0, 0, 700, 700), T(350, 350, 120, 'REF', 1)] },
        // Electrical
        { id: 'SOCKET', cat: 'Electrical', name: 'Socket outlet', ents: [C(0, 0, 100), L(-100, 0, 100, 0), L(-50, 100, -50, 160), L(50, 100, 50, 160)] },
        { id: 'LIGHT', cat: 'Electrical', name: 'Light point', ents: [C(0, 0, 150), L(-106, -106, 106, 106), L(-106, 106, 106, -106)] },
        { id: 'SWITCH', cat: 'Electrical', name: 'Switch', ents: [C(0, 0, 60), L(42, 42, 180, 180), L(180, 180, 230, 130)] },
        { id: 'DB', cat: 'Electrical', name: 'Distribution board', ents: [R(-300, -100, 600, 200), S([[-300, -100], [300, -100], [-300, 100], [300, 100]])] },
        { id: 'SMOKE', cat: 'Electrical', name: 'Smoke detector', ents: [C(0, 0, 150), T(0, 0, 120, 'S', 1)] },
        // Plumbing
        { id: 'FLOOR_DRAIN', cat: 'Plumbing', name: 'Floor drain', ents: [R(-100, -100, 200, 200), C(0, 0, 70), L(-70, 0, 70, 0), L(0, -70, 0, 70)] },
        { id: 'VALVE', cat: 'Plumbing', name: 'Valve', ents: [PL([[-150, -80], [150, 80], [150, -80], [-150, 80]], true)] },
        // Annotation
        { id: 'NORTH', cat: 'Annotation', name: 'North arrow', ents: [C(0, 0, 500), S([[0, 600], [-200, -300], [0, -100], [0, -100]]), PL([[0, 600], [200, -300], [0, -100]], true), T(0, 750, 220, 'N', 1)] },
        { id: 'SECTION', cat: 'Annotation', name: 'Section marker', ents: [C(0, 0, 400), L(-400, 0, 400, 0), S([[-400, 0], [400, 0], [0, 650], [0, 650]]), ATT('NO', 'A', -110, 80, 200), ATT('SHEET', 'A-101', -230, -280, 140)] },
        { id: 'LEVEL', cat: 'Annotation', name: 'Level marker', ents: [PL([[0, 0], [-200, 250], [200, 250]], true), L(200, 250, 1300, 250), ATT('LEVEL', '+0.000', 250, 330, 180)] },
        { id: 'GRID_BUBBLE', cat: 'Annotation', name: 'Grid bubble', ents: [C(0, 0, 400), ATT('GRID', 'A', -120, -110, 280)] },
        { id: 'REV_TRIANGLE', cat: 'Annotation', name: 'Revision triangle', ents: [PL([[0, 400], [-350, -200], [350, -200]], true), ATT('REV', '1', -60, -110, 240)] },
        {
            id: 'TITLE_A3', cat: 'Title blocks', name: 'A3 title block', ents: [
                R(0, 0, 420, 297), R(10, 10, 400, 277), R(230, 10, 180, 50), L(230, 35, 410, 35), L(320, 10, 320, 35), L(320, 35, 320, 60),
                T(233, 54, 2.5, 'PROJECT'), ATT('PROJECT', 'Project name', 233, 40, 4),
                T(323, 54, 2.5, 'DRAWING TITLE'), ATT('TITLE', 'Drawing title', 323, 40, 4),
                T(233, 29, 2.5, 'DRAWN'), ATT('DRAWN', '', 233, 15, 3.5),
                T(278, 29, 2.5, 'DATE'), ATT('DATE', new Date().toLocaleDateString(), 278, 15, 3.5), L(275, 10, 275, 35),
                T(323, 29, 2.5, 'SCALE'), ATT('SCALE', '1:100', 323, 15, 3.5), L(365, 10, 365, 35),
                T(368, 29, 2.5, 'DWG NO.'), ATT('DWGNO', 'A-101', 368, 15, 3.5)
            ], paperScale: true
        }
    ];

    function categories() { return [...new Set(SYMBOLS.map(s => s.cat))]; }

    /** Make sure the symbol exists as a block in the drawing; returns the block name. */
    function ensureBlock(drawing, sym) {
        const name = 'LIB_' + sym.id;
        if (!drawing.blocks[name]) {
            drawing.blocks[name] = {
                name, baseX: 0, baseY: 0, flags: 0,
                entities: sym.ents.map(e => Object.assign({ id: Core.newId(e.type), layer: '0', color: null, linetype: null }, JSON.parse(JSON.stringify(e))))
            };
        }
        return name;
    }

    /** Scale that converts the symbol's millimetres into drawing units. */
    function unitScale(drawing, sym) {
        if (sym.paperScale) return 1;
        const um = global.PlotStyles ? global.PlotStyles.unitMM(drawing.header.insunits) : 1;
        return 1 / um;
    }

    /** Render a small preview of a symbol onto a canvas. */
    function thumbnail(sym, size, color) {
        const c = document.createElement('canvas'); c.width = size; c.height = size;
        const ctx = c.getContext('2d');
        const pts = [];
        const addP = (x, y) => pts.push({ x, y });
        sym.ents.forEach(e => {
            if (e.type === 'LINE') { addP(e.x1, e.y1); addP(e.x2, e.y2); }
            else if (e.type === 'CIRCLE' || e.type === 'ARC') { addP(e.cx - e.r, e.cy - e.r); addP(e.cx + e.r, e.cy + e.r); }
            else if (e.type === 'ELLIPSE') { addP(e.cx - e.rx, e.cy - e.ry); addP(e.cx + e.rx, e.cy + e.ry); }
            else if (e.points) e.points.forEach(p => addP(p.x, p.y));
            else if (e.pts) e.pts.forEach(p => addP(p.x, p.y));
        });
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        pts.forEach(p => { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); });
        const pad = size * 0.12, k = Math.min((size - pad * 2) / ((maxX - minX) || 1), (size - pad * 2) / ((maxY - minY) || 1));
        const ox = size / 2 - (minX + maxX) / 2 * k, oy = size / 2 + (minY + maxY) / 2 * k;
        const X = x => ox + x * k, Y = y => oy - y * k;
        ctx.strokeStyle = color || '#E8EAED'; ctx.fillStyle = color || '#E8EAED'; ctx.lineWidth = 1.4; ctx.lineJoin = 'round';
        sym.ents.forEach(e => {
            ctx.beginPath();
            if (e.type === 'LINE') { ctx.moveTo(X(e.x1), Y(e.y1)); ctx.lineTo(X(e.x2), Y(e.y2)); ctx.stroke(); }
            else if (e.type === 'CIRCLE') { ctx.arc(X(e.cx), Y(e.cy), e.r * k, 0, Math.PI * 2); ctx.stroke(); }
            else if (e.type === 'ARC') { ctx.arc(X(e.cx), Y(e.cy), e.r * k, -e.startAngle * Math.PI / 180, -e.endAngle * Math.PI / 180, true); ctx.stroke(); }
            else if (e.type === 'ELLIPSE') { ctx.ellipse(X(e.cx), Y(e.cy), e.rx * k, e.ry * k, 0, 0, Math.PI * 2); ctx.stroke(); }
            else if (e.type === 'LWPOLYLINE') { const p = Core.polylinePoints(e, 24); p.forEach((q, i) => i ? ctx.lineTo(X(q.x), Y(q.y)) : ctx.moveTo(X(q.x), Y(q.y))); ctx.stroke(); }
            else if (e.type === 'SOLID') { const p = e.pts; ctx.moveTo(X(p[0].x), Y(p[0].y)); ctx.lineTo(X(p[1].x), Y(p[1].y)); ctx.lineTo(X(p[3].x), Y(p[3].y)); ctx.lineTo(X(p[2].x), Y(p[2].y)); ctx.closePath(); ctx.fill(); }
            else if (e.type === 'TEXT' && !e.isAttdef && e.height * k > 4) { ctx.font = Math.round(e.height * k * 1.3) + 'px sans-serif'; ctx.textAlign = e.halign ? 'center' : 'left'; ctx.textBaseline = e.halign ? 'middle' : 'alphabetic'; ctx.fillText(e.text, X(e.x), Y(e.y)); }
        });
        return c.toDataURL();
    }

    global.SymbolLibrary = { SYMBOLS, categories, ensureBlock, unitScale, thumbnail };
})(window);
