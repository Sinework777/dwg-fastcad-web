/**
 * Structural drafting (auto design) – merged from the Structural Drafter project
 * (modules/structural-drafter, bundled to lib/structdrafter/structural-drafter.js as window.StructDrafter).
 *
 * Reads the architectural layout already open in the viewer (DWG or DXF – no DXF export needed) by its
 * geometry (struct-reader.js: axis bubbles, column rectangles, slab edge round the walls), shows the
 * reading on a check drawing where axes, columns and slab bays can be corrected by tapping, and then
 * generates the RC drawing set to ES EN 1992-1-1 / ES EN 1998-1 (framing, slab, beams, columns, schedule
 * and quantities, foundations, stairs, shear walls, site works, typical details, 3D frame analysis,
 * section). Reading by layer names stays as the fall-back, and is the way for skewed and curved grids.
 * An upper-floor plan from the same drawing can be stacked on the main one. Sheets can be viewed here,
 * opened in the viewer as a drawing, or saved as DXF and PDF together with the calculation report, bar
 * schedule and quantities.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const S = () => global.StructDrafter;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const tick = () => new Promise(res => setTimeout(res, 40));
    const store = { get(k, d) { try { const v = localStorage.getItem('fc.sd.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('fc.sd.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };

    const ROLES = [['grid', 'Grid / axis lines'], ['column', 'Columns'], ['shearwall', 'RC shear walls'], ['slab', 'Slab outline'], ['stair', 'Stair wells'], ['opening', 'Voids (shafts, lifts) and wall door openings'], ['wall', 'Masonry walls'],
        ['upper', 'Upper floors outline (setback)'], ['boundary', 'Property lines'], ['retaining', 'Retaining walls'], ['tank', 'Water tanks']];
    // settings by subject; the first group is open
    const GROUPS = [
        ['Building and loads', 'storey height, use, floor loads', [['storeyHeight', 'Typical storey height (mm)', 50], ['qk', 'Imposed load (kN/m²)', 0.5], ['finishes', 'Finishes (kN/m²)', 0.1], ['partitions', 'Partitions (kN/m²)', 0.1], ['wallLoadExt', 'Perimeter wall (kN/m)', 0.5], ['wallLoadInt', 'Interior wall (kN/m)', 0.5], ['balconyQk', 'Balcony imposed (kN/m²)', 0.5], ['parapetLoad', 'Parapet at tip (kN/m)', 0.5], ['stairQk', 'Stair imposed (kN/m²)', 0.5], ['stairGoing', 'Stair going (mm)', 10]]],
        ['Concrete and steel', 'grades, exposure, cover', [['fck', 'Concrete fck (MPa)', 1], ['fyk', 'Steel fyk (MPa)', 10]]],
        ['Site: soil, earthquake, wind', 'town, soil bearing, foundation', [['soilBearing', 'Soil bearing (kPa)', 10], ['foundationDepth', 'Founding depth (mm)', 100], ['bearingIncrease', 'Bearing factor, earthquake', 0.01], ['ag', 'Ground accel. agR (g)', 0.01], ['windSpeed', 'Basic wind speed (m/s, 0 = use the pressure)', 1], ['windPressure', 'Wind pressure (kN/m²)', 0.05]]],
        ['Members and analysis', 'beam width, slab span, method', [['beamWidth', 'Beam width (mm)', 50], ['maxSlabSpan', 'Max slab span (mm)', 100]]]
    ];
    // usual imposed floor load of each use category (ES EN 1991-1-1 Table 6.2), set when the category is chosen
    const QK_OF = { A: 2, B: 3, C: 4, D: 5, E: 7.5 };
    const FIELDS = [
        ['storeys', 'Suspended floors', 1], ['storeyHeight', 'Storey height (mm)', 50], ['fck', 'Concrete fck (MPa)', 1], ['fyk', 'Steel fyk (MPa)', 10],
        ['qk', 'Imposed load (kN/m²)', 0.5], ['finishes', 'Finishes (kN/m²)', 0.1], ['partitions', 'Partitions (kN/m²)', 0.1], ['beamWidth', 'Beam width (mm)', 50],
        ['wallLoadExt', 'Perimeter wall (kN/m)', 0.5], ['wallLoadInt', 'Interior wall (kN/m)', 0.5], ['soilBearing', 'Soil bearing (kPa)', 10], ['bearingIncrease', 'Bearing factor, earthquake', 0.01], ['foundationDepth', 'Founding depth (mm)', 100],
        ['ag', 'Ground accel. ag (g)', 0.01], ['windPressure', 'Wind pressure (kN/m²)', 0.05], ['stairQk', 'Stair imposed (kN/m²)', 0.5], ['stairGoing', 'Stair going (mm)', 10],
        ['maxSlabSpan', 'Max slab span (mm)', 100], ['balconyQk', 'Balcony imposed (kN/m²)', 0.5], ['parapetLoad', 'Parapet at tip (kN/m)', 0.5]
    ];
    // less common inputs, in a folded section; 0 means "none" or "let the app choose" where the label says so
    const MORE = [
        ['roofQk', 'Roof imposed (kN/m²)', 0.25], ['roofFinishes', 'Roof finishes (kN/m²)', 0.1], ['cantSlabMax', 'Balcony slab up to (mm)', 100], ['minColumn', 'Smallest column (mm)', 50],
        ['minSlabThickness', 'Min slab thickness (mm, 0 = auto)', 10], ['slabMaxSpacing', 'Max slab bar spacing (mm, 0 = code limit)', 25], ['minSlabBar', 'Smallest slab bar (mm: 8 code, 10 office)', 2], ['minBeamBars', 'Continuous bars per beam face (2 code, 3 office)', 1], ['wallDensity', 'Wall weight with plaster (kN/m3, 0 = fixed wall loads)', 1], ['minBeamDepth', 'Min beam depth (mm, 0 = auto)', 50], ['minFootingThickness', 'Min footing thickness (mm, 0 = auto)', 50], ['boundaryOffset', 'Property line beyond axes (mm, -1 = none)', 100],
        ['basementDepth', 'Basement depth (mm, 0 = none)', 100], ['waterTableDepth', 'Ground water depth (mm, 0 = none)', 100], ['retainingHeight', 'Retained height (mm, 0 = none)', 100], ['wallOpeningHeight', 'Door height between shear walls (mm)', 100],
        ['pileDia', 'Pile diameter (mm)', 50], ['pileLength', 'Pile length (mm)', 500], ['pileCapacity', 'Pile safe load (kN, 0 = calculate)', 50], ['soilCu', 'Clay strength cu at piles (kPa, 0 = sand)', 5],
        ['soilEs', 'Soil modulus for settlement (MPa, 0 = skip)', 1], ['soilMv', 'Clay compressibility mv (m²/MN, 0 = none)', 0.01], ['tankL', 'Water tank length (mm, 0 = none)', 100], ['tankB', 'Water tank width (mm)', 100],
        ['tankDepth', 'Water depth (mm, 0 = 2500)', 100], ['tankStaging', 'Tank staging height (mm)', 500], ['septicUsers', 'Septic tank users (0 = none)', 1], ['setbackStorey', 'Setback: full-size floors (0 = none)', 1],
        ['rateConcrete', 'Concrete rate (Birr/m³, 0 = no cost)', 100], ['rateSteel', 'Steel rate (Birr/kg)', 1], ['rateFormwork', 'Formwork rate (Birr/m²)', 10]
    ];
    const SELECTS = [
        ['materials', 'Concrete and steel grades', [['code', 'From the codes (exposure class, B500)'], ['set', 'As entered below']]],
        ['slabSystem', 'Floor system', [['solid', 'Solid slab on beams'], ['ribbed', 'Ribbed (hollow block)'], ['waffle', 'Waffle'], ['flat', 'Flat slab'], ['precast', 'Precast hollow-core']]],
        ['foundation', 'Foundation', [['auto', 'Auto'], ['pads', 'Pads + tie beams'], ['strip', 'Strip footings'], ['raft', 'Raft'], ['piles', 'Piles']]],
        ['analysis', 'Analysis', [['3d', '3D frame'], ['simple', 'Simplified']]],
        ['seismicMethod', 'Earthquake analysis', [['modal', 'Modal response spectrum'], ['lateral', 'Lateral force method']]],
        ['roofType', 'Roof', [['auto', 'As the architect shows (trusses under a sheeted roof)'], ['slab', 'Concrete slab only'], ['eucalyptus', 'Eucalyptus trusses and sheeting'], ['rhs', 'Steel hollow-section trusses and sheeting']]],
        ['sheetLimit', 'Number of sheets', [['yes', 'At most floors + foundation + 2 (drawings share sheets)'], ['no', 'One drawing a sheet, as many as it takes']]],
        ['maxBarDia', 'Largest bar', [['0', 'By the height: Ø14 to G+2, Ø20 to G+8, Ø24 above'], ['14', 'Ø14'], ['16', 'Ø16'], ['20', 'Ø20'], ['24', 'Ø24'], ['32', 'No limit']]],
        ['grouping', 'Group similar beams, columns and footings', [['0.1', 'Yes, within 10 % more steel (fewer sheets)'], ['0.2', 'Yes, within 20 % more steel (fewest sheets)'], ['0', 'Identical members only (least steel)']]],
        ['edgeFooting', 'Footing at property line', [['strap', 'Strap footing'], ['eccentric', 'Eccentric footing']]],
        ['flatPunching', 'Flat slab punching', [['drops', 'Drop panels'], ['links', 'Shear links']]],
        ['tankType', 'Water tank position', [['ground', 'On the ground'], ['buried', 'Buried'], ['elevated', 'Elevated on a staging']]],
        ['tankShape', 'Water tank shape', [['rect', 'Rectangular'], ['circular', 'Circular']]]
    ];
    const UNITS = { 1: 'in', 2: 'ft', 4: 'mm', 5: 'cm', 6: 'm' };
    const townOptions = () => (global.EsCodes ? global.EsCodes.towns() : []).map(t => `<option value="${esc(t.name)}">zone ${t.zone} · ${t.ag} g</option>`).join('');
    /** One line on the seismic zone of the town and what it means (ES EN 1998-1 Annex D, 3.2.1, 4.2.5). */
    function zoneNote(p) {
        const E = global.EsCodes, z = E && E.town(p.town), gI = (S().GAMMA_I || {})[p.importance || 'II'] || 1, agD = (+p.ag || 0) * gI, lvl = S().seismicity ? S().seismicity(agD) : '';
        const head = z ? `<b>${esc(z.name)}</b>: seismic zone ${z.zone}, a<sub>gR</sub> = ${z.ag} g (ES EN 1998-1 Annex D, Table D2${z.doubt ? '; the name is doubtful in the code table – check the zone map' : ''}).` : (p.town ? `"${esc(p.town)}" is not in the Annex D town list: enter a<sub>g</sub> from the zone map (zone 1 0.04 · 2 0.07 · 3 0.10 · 4 0.15 · 5 0.20 g).` : 'No town chosen: a<sub>g</sub> is as entered.');
        const what = lvl === 'very low' ? 'Very low seismicity: the earthquake rules need not be applied.' : lvl === 'low' ? 'Low seismicity: ductility class low (DCL) is also allowed.' : 'Earthquake design with DCM detailing is required.';
        return `${head} Design a<sub>g</sub> = ${p.ag} × γ<sub>I</sub> ${gI} = ${agD.toFixed(3)} g. ${what}`;
    }

    /** The viewer's drawing (model space, blocks expanded) as the drafter's neutral DxfDoc. */
    function toDoc(d) {
        const Core = global.CadCore, M = Core.M;
        const entities = [], layers = new Set();
        const insM = (e, blk) => {
            let m = M.translate(e.x || 0, e.y || 0);
            m = M.mul(m, M.rotate((e.rotation || 0) * Math.PI / 180));
            m = M.mul(m, M.scale(e.sx === undefined ? 1 : e.sx, e.sy === undefined ? 1 : e.sy));
            return M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0)));
        };
        const visit = (e, m, depth, inhLayer) => {
            const layer = (!e.layer || e.layer === '0') && inhLayer ? inhLayer : (e.layer || '0');
            const P = (x, y) => M.apply(m, x, y);
            switch (e.type) {
                case 'LINE': entities.push({ type: 'LINE', layer, pts: [P(e.x1, e.y1), P(e.x2, e.y2)] }); break;
                case 'LWPOLYLINE': case 'POLYLINE': {
                    const pts = Core.polylinePoints(e, 8).map(q => P(q.x, q.y));
                    const closed = !!(e.isClosed || e.closed);
                    if (closed && pts.length > 2) { const a = pts[0], b = pts[pts.length - 1]; if (Math.hypot(a.x - b.x, a.y - b.y) < 1e-9) pts.pop(); }
                    if (pts.length > 1) entities.push({ type: 'POLYLINE', layer, pts, closed });
                    break;
                }
                case 'ARC': {
                    // centre, start and end point (anticlockwise); a mirrored block turns the arc the other way round
                    const rad = Math.PI / 180, at = a => P(e.cx + e.r * Math.cos(a * rad), e.cy + e.r * Math.sin(a * rad)), det = m[0] * m[3] - m[1] * m[2], sc = Math.sqrt(Math.abs(det)) || 1;
                    const a0 = at(e.startAngle || 0), a1 = at(e.endAngle === undefined ? 360 : e.endAngle);
                    entities.push({ type: 'ARC', layer, pts: det < 0 ? [P(e.cx, e.cy), a1, a0] : [P(e.cx, e.cy), a0, a1], r: e.r * sc });
                    break;
                }
                case 'CIRCLE': { const c = P(e.cx, e.cy); const sc = Math.sqrt(Math.abs(m[0] * m[3] - m[1] * m[2])) || 1; entities.push({ type: 'CIRCLE', layer, pts: [c], r: e.r * sc }); break; }
                case 'HATCH': { let any = false; for (const l of e.loops || []) { if (l.length < 3 || l.length > 8) continue; entities.push({ type: 'POLYLINE', layer, pts: l.map(q => P(q.x, q.y)), closed: true }); any = true; } if (!any) return; break; }
                case 'SOLID': { const pts = (e.pts || []).map(q => P(q.x, q.y)); if (pts.length < 3) return; entities.push({ type: 'POLYLINE', layer, pts: pts.length === 4 ? [pts[0], pts[1], pts[3], pts[2]] : pts, closed: true }); break; }
                case 'TEXT': case 'MTEXT': { const t = String(e.text || '').replace(/\\P/g, ' ').replace(/\{\\[^;]*;|\\[A-Za-z][^;]*;|[{}]/g, '').trim(); if (t) entities.push({ type: 'TEXT', layer, pts: [P(e.x || 0, e.y || 0)], text: t }); break; }
                case 'INSERT': {
                    const blk = d.blocks && d.blocks[e.name];
                    if (!blk || depth > 4 || /^\*/.test(e.name)) return;
                    const bm = M.mul(m, insM(e, blk));
                    for (const c of blk.entities || []) visit(c, bm, depth + 1, layer);
                    return;
                }
                default: return;
            }
            layers.add(layer);
        };
        const I = M.identity();
        for (const e of d.entities || []) if ((e.space || 'model') === 'model') visit(e, I, 0, null);
        return { insUnits: (d.header && d.header.insunits) || 0, entities, layers: [...layers].sort((a, b) => a.localeCompare(b)) };
    }

    const StructDrafterUI = {
        el: null, engine: null, doc: null, layers: null, params: null, unit: 'auto', result: null, tab: 'setup', error: '',
        read: null, auto: true, tool: 'col', checkVB: null, ar: null, flat: null, view: 0, floors: null, gridNote: '',

        async start(engine) {
            if (!S()) return UI().alert('Structural drafting', '<p>The structural drafting module did not load.</p>');
            this.engine = engine;
            UI().loading(true, 'Reading the layout…'); await tick();
            let plans = [];
            try {
                this.full = toDoc(engine.drawing);
                // floor plans found by the architectural reader (title + room names) – one of them is designed
                this.ar = null; this.flat = null;
                if (global.ArchTakeoff) { try { const ar = global.BuildingModel ? global.BuildingModel.arch(engine.drawing) : global.ArchTakeoff.analyse(engine.drawing, {}); this.ar = ar; const pad = 4 / ar.units.k; plans = ar.plans.map(p => ({ title: p.title, ar: p, box: { minX: p.box.minX - pad, minY: p.box.minY - pad, maxX: p.box.maxX + pad, maxY: p.box.maxY + pad } })); } catch (e) { console.warn(e); } }
            } catch (e) { console.error(e); UI().loading(false); return UI().alert('Could not read the drawing', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            if (!this.full.entities.length) return UI().alert('Nothing to design', '<p>Model space is empty. Open the architectural floor plan (with grid lines or columns) first.</p>');
            this.plans = plans; this.floorChoice = null; this.planChoice = null; this.heightsEdited = false;
            const d = engine.drawing.header || {};
            this.unit = store.get('unit', 'auto');
            const OFFICE = { materials: 'code', grouping: '0.1', sheetLimit: 'yes', maxBarDia: '0', roofType: 'auto', fck: 25, fyk: 500, storeyHeight: 3200, minSlabThickness: 150, minBeamDepth: 400, slabMaxSpacing: 200, minBeamBars: 3, minSlabBar: 10, wallDensity: 14 };
            // once, on settings saved before these starting values existed: values still at the old defaults move to the office's
            if (!store.get('office1', false)) { const sv = store.get('params', null), D0 = S().DEFAULT_PARAMS; if (sv) { for (const k in OFFICE) if (sv[k] === undefined || sv[k] === D0[k]) sv[k] = OFFICE[k]; store.set('params', sv); } store.set('office1', true); }
            // grades from the Ethiopian codes (ES EN 1992-1-1 Table E.1N and Annex C) unless set by hand afterwards
            if (!store.get('office3', false)) { const sv = store.get('params', null); if (sv) { sv.materials = 'code'; store.set('params', sv); } store.set('office3', true); }
            if (!store.get('office2', false)) { const sv = store.get('params', null); if (sv && (sv.fyk === undefined || sv.fyk === S().DEFAULT_PARAMS.fyk)) { sv.fyk = OFFICE.fyk; store.set('params', sv); } store.set('office2', true); }
            this.params = Object.assign({}, S().DEFAULT_PARAMS, OFFICE, store.get('params', {}), { project: projectName().replace(/\.(dwg|dxf)$/i, '') });
            this.info = UNITS[d.insunits] ? 'Drawing units ' + UNITS[d.insunits] : 'Drawing units not set (detected from the grid)';
            // storey heights from the level marks of the sections and elevations, when the drawing has them
            this.storeyNote = ''; this.levelHeights = null; this.params.storeyHeights = undefined;
            try {
                const R = global.StructReader, fl = R && R.storeyHeights ? R.storeyHeights(global.BuildingModel ? global.BuildingModel.flat(engine.drawing) : R.flatten(engine.drawing)) : null;
                if (fl && fl.length) { this.levelHeights = fl; this.params.storeyHeight = fl.slice().sort((p, q) => p - q)[Math.floor(fl.length / 2)]; }
                else if (this.ar && this.ar.storeyFrom === 'level texts' && this.ar.opts && this.ar.opts.storey >= 2.4 && this.ar.opts.storey <= 6) { this.params.storeyHeight = Math.round(this.ar.opts.storey * 1000 / 10) * 10; this.storeyNote = 'Storey height ' + this.params.storeyHeight + ' mm was read from the level marks of the drawing.'; }
            } catch (e) { console.warn(e); }
            if (!(await this.pickPlan(true))) return;
            this.open();
        },

        /**
         * The floors of the building. The plan titles of the drawing (GROUND FLOOR PLAN, 1st FLOOR PLAN, TYPICAL
         * 2nd - 4th ...) give the number of slabs and the plan each one follows; both can be changed here.
         */
        async pickPlan(first) {
            const eng = this.engine, R = global.StructReader, plans = this.plans, titles = plans.map(p => p.title);
            const opts = plans.map((p, i) => ({ value: 'p' + i, label: p.title }));
            opts.push({ value: 'screen', label: 'The part of the drawing on screen now' }, { value: 'all', label: 'All of Model space (drawing has only one plan)' });
            const st0 = R && plans.length ? R.floorStack(titles) : null;
            const defPlan = st0 ? 'p' + st0.floors[0].plan : plans.length ? 'p0' : 'screen';
            const found = st0 ? 'Plans found: ' + titles.join(', ') + '. Slabs to design: ' + st0.floors.map(f => f.name.toLowerCase()).join(', ') + '. ' + st0.notes.join(' ') : 'No floor plan titles were found: zoom to the plan and choose “on screen”.';
            const r = await UI().form({ title: 'Structural drafting – floors', okText: 'Next', message: found + ' Each slab follows the plan of its own floor; the roof follows the top floor.',
                fields: [{ key: 'storeys', type: 'number', label: 'Number of slabs, the roof included', value: this.planChoice ? this.params.storeys : (st0 ? st0.storeys : this.params.storeys) },
                    { key: 'plan', type: 'select', label: 'Plan of the lowest slab' + (st0 ? ' (' + st0.floors[0].name.toLowerCase() + ')' : ''), value: this.planChoice || defPlan, options: opts }]
                    .concat(plans.length > 1 ? [{ key: 'mode', type: 'select', label: 'Plan of the other floors', value: this.floorMode || 'auto', options: [{ value: 'auto', label: 'As their titles say (recommended)' }, { value: 'ask', label: 'Let me choose the plan of each floor' }] }] : []) });
            if (!r) return false;
            if (this.planChoice && this.planChoice !== r.plan) this.floorChoice = null;
            this.floorMode = r.mode || 'auto'; if (this.floorMode === 'auto') this.floorChoice = null;
            this.planChoice = r.plan;
            this.params.changeStorey = 0;
            const n = Math.round(+r.storeys); if (n >= 1 && n <= 40) this.params.storeys = n;
            let box = null, label = 'all of Model space', arPlan = null;
            if (r.plan === 'screen') { const a = eng.screenToWorld(0, eng.height), b = eng.screenToWorld(eng.width, 0); box = { minX: a.x, minY: a.y, maxX: b.x, maxY: b.y }; label = 'the area on screen'; }
            else if (r.plan[0] === 'p') { const p = plans[+r.plan.slice(1)]; box = p.box; label = p.title; arPlan = p.ar; }
            this.doc = box ? clip(this.full, box) : this.full;
            this.planLabel = label;
            if (!this.doc.entities.length) { await UI().alert('Nothing there', '<p>No lines were found in ' + esc(label) + '. Zoom to the floor plan and choose “on screen”, or pick another plan.</p>'); return this.pickPlan(first); }
            const guess = S().guessLayers(this.doc.layers), saved = store.get('layers', {});
            for (const role of Object.keys(guess)) { const keep = (saved[role] || []).filter(l => this.doc.layers.includes(l)); if (keep.length) guess[role] = keep; }
            this.layers = suggestLayers(this.doc, guess);
            // the floors by name, and the plan of each
            const st = R && plans.length ? R.floorStack(titles, this.params.storeys) : null;
            this.floors = st ? st.floors.map(f => ({ name: f.name, plan: f.plan })) : Array.from({ length: this.params.storeys }, (_, i, l) => ({ name: i === l.length - 1 ? 'ROOF' : (R ? R.floorName(i + 1) : 'FLOOR ' + (i + 1)), plan: -1 }));
            if (r.plan[0] !== 'p') this.floors.forEach(f => (f.plan = -1));
            else if (st && +r.plan.slice(1) !== st.floors[0].plan) { const from = st.floors[0].plan, to = +r.plan.slice(1); this.floors.forEach(f => { if (f.plan === from) f.plan = to; }); }
            this.params.floorNames = this.floors.map(f => f.name);
            if (this.levelHeights && !this.heightsEdited) {
                const L = this.levelHeights, n2 = this.params.storeys, hs = Array.from({ length: n2 }, (_, i) => L[Math.min(i, L.length - 1)]);
                this.params.storeyHeights = hs.some(v => v !== hs[0]) ? hs : undefined; if (!this.params.storeyHeights) this.params.storeyHeight = hs[0];
                this.storeyNote = 'Storey heights were read from the level marks of the drawing: ' + hs.join(', ') + ' mm, bottom first' + (L.length < n2 ? ' (the drawing gives ' + L.length + '; the last is repeated)' : '') + '.';
            }
            if (!(await this.pickFloors(r.plan))) return false;
            // the layout of every plan by its geometry (axes, columns, slab edge) – corrected on the check drawing
            this.read = null; this.checkVB = null; this.view = 0; this.gridNote = '';
            if (R) {
                UI().loading(true, 'Reading axes, columns and slab edge…'); await tick();
                try {
                    this.flat = this.flat || (global.BuildingModel ? global.BuildingModel.flat(eng.drawing) : R.flatten(eng.drawing));
                    this.read = R.read(eng.drawing, { box, ar: this.ar, plan: arPlan, flat: this.flat });
                    for (const u of this.uppers || []) { try { u.read = R.read(eng.drawing, { box: u.box, ar: this.ar, plan: u.ar, flat: this.flat }); } catch (e) { console.warn(e); u.read = null; } }
                    // the plan the columns start on (ground floor or basement) lends the columns the other plans miss
                    const others = (this.uppers || []).map(u => u.read).filter(Boolean);
                    if (st && r.plan[0] === 'p' && st.base >= 0 && st.base !== +r.plan.slice(1) && !(this.uppers || []).some(u => u.planIndex === st.base)) {
                        try { const pb = plans[st.base]; this.baseRead = R.read(eng.drawing, { box: pb.box, ar: this.ar, plan: pb.ar, flat: this.flat }); this.baseRead.title = pb.title; others.push(this.baseRead); } catch (e) { console.warn(e); this.baseRead = null; }
                    } else this.baseRead = null;
                    if (others.length) R.reconcile(this.read, others);
                    for (const q of [this.read].concat((this.uppers || []).map(u => u.read).filter(Boolean))) R.tidy(q);
                    if (R.complete) { R.complete(this.read); for (const u of this.uppers || []) if (u.read) R.complete(u.read, { below: this.read }); }      // the main layout first: an upper floor's added columns continue down
                } catch (e) { console.error(e); }
                UI().loading(false);
            }
            this.auto = !!this.read && store.get('auto', true) !== false;
            // a grid that is not square to the sheet is turned, skewed or unrolled by the drafter's own reader: geometry names its layers
            if (this.read) {
                const gl = (this.read.layers.grid || []).filter(l => this.doc.layers.includes(l)), cl = (this.read.layers.column || []).filter(l => this.doc.layers.includes(l));
                if (gl.length && (this.read.nonOrtho || !this.layers.grid.length)) this.layers.grid = gl;
                if (cl.length && !this.layers.column.length) this.layers.column = cl;
                if (this.read.nonOrtho) { this.auto = false; this.gridNote = 'The axes of this plan are not square to the sheet (a rotated, skewed or curved grid). Such a grid is read from its layers, which were found from the drawing itself: axes on ' + (gl.join(', ') || 'no layer found') + ', columns on ' + (this.layers.column.join(', ') || 'no layer found') + '. Check them below.'; }
            }
            this.result = null; this.error = ''; this.tab = 'layout'; this.sheetId = '';
            return true;
        },

        /**
         * Floor by floor: which plan of the drawing each slab follows, prefilled from the plan titles. Floors in a
         * row on the same plan are designed as one block; a floor on another plan starts a new block, standing on
         * the one below (columns continue, or land on transfer beams).
         */
        async pickFloors(mainKey) {
            const n = this.params.storeys, plans = this.plans, fl = this.floors || [];
            this.uppers = [];
            if (plans.length < 2 || n < 2 || mainKey[0] !== 'p') return true;
            const mainTitle = plans[+mainKey.slice(1)].title, saved = this.floorChoice || {};
            const opts = [{ value: 'same', label: 'Same as the floor below' }].concat(plans.map((p, i) => ({ value: 'p' + i, label: p.title })));
            const fields = []; let prev = mainKey;
            for (let f = 2; f <= n; f++) {
                const want = fl[f - 1] && fl[f - 1].plan >= 0 ? 'p' + fl[f - 1].plan : prev, def = want === prev ? 'same' : want;
                fields.push({ key: 'f' + f, type: 'select', label: (fl[f - 1] ? fl[f - 1].name : 'Floor ' + f) + ' slab', value: saved['f' + f] || def, options: opts });
                prev = want;
            }
            const auto = {}; fields.forEach(f => (auto[f.key] = f.value));
            const r = this.floorMode !== 'ask' ? auto : await UI().form({ title: 'Plan of each floor', okText: 'Use', message: 'The ' + (fl[0] ? fl[0].name.toLowerCase() : 'lowest') + ' slab follows “' + mainTitle + '”. The plans below were matched to the floors by their titles: change one only if it is wrong.', fields });
            if (!r) return false;
            this.floorChoice = r;
            let cur = mainKey; const ups = [];
            for (let f = 2; f <= n; f++) { const c = r['f' + f]; if (c && c !== 'same' && c !== cur) { ups.push({ from: f - 1, key: c }); cur = c; } }
            if (ups.length > 4) { await UI().alert('Too many changes of plan', '<p>The building can change plan at most four times over its height. Group the floors that are alike.</p>'); this.floorMode = 'ask'; return this.pickFloors(mainKey); }
            this.uppers = ups.map((u, i) => { const k = +u.key.slice(1), pl = plans[k], to = i + 1 < ups.length ? ups[i + 1].from : n; return { from: u.from, to, label: pl.title, planIndex: k, doc: clip(this.full, pl.box), box: pl.box, ar: pl.ar }; }).filter(u => u.doc.entities.length);
            return true;
        },

        /** The plans that are designed, bottom first: { label, read }. */
        views() {
            const fl = this.floors || [], n = this.params.storeys, ups = (this.uppers || []).filter(u => u.from < n), nm = (a, b) => { const l = fl.slice(a, b).map(f => f.name); return l.length > 1 ? l[0] + ' – ' + l[l.length - 1] : (l[0] || ''); };
            const out = [{ label: nm(0, ups.length ? ups[0].from : n), plan: this.planLabel, read: this.read }];
            ups.forEach(u => { if (u.read) out.push({ label: nm(u.from, u.to), plan: u.label, read: u.read }); });
            return out;
        },
        curRead() { const v = this.views(); return (v[this.view] || v[0]).read; },

        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel sd-panel'; el.id = 'struct-drafter-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', e => this.onClick(e));
                el.addEventListener('change', e => this.onChange(e));
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },

        render() {
            const I = (n, sz) => UI().icon(n, sz || 18), r = this.result, p = this.params;
            if (!['layout', 'settings', 'result'].includes(this.tab)) this.tab = 'layout';
            const sheet = r && this.tab === 'result' && this.sheetId ? r.sheets.find(q => q.id === this.sheetId) : null;
            const tabs = [['layout', '1  Layout'], ['settings', '2  Settings'], ['result', r ? '3  Drawings (' + r.sheets.length + ')' : '3  Drawings']];
            const key = this.tab + '|' + (this.sub || '') + '|' + (this.sheetId || '');
            const body0 = this.el.querySelector('.to-body'), keep = body0 && this.lastTab === key ? body0.scrollTop : 0; this.lastTab = key;
            let body;
            if (sheet) {
                const i = r.sheets.indexOf(sheet);
                body = `<div class="sd-sheet"><div class="sd-bar"><button class="to-btn" data-act="summary"><span>‹ Summary</span></button>
                        <select class="input" data-sheet="1">${r.sheets.map(q => `<option value="${esc(q.id)}"${q === sheet ? ' selected' : ''}>${esc(q.id + '  ' + q.title)}</option>`).join('')}</select>
                        <button class="to-btn" data-act="prev"${i ? '' : ' disabled'}><span>‹</span></button><button class="to-btn" data-act="next"${i < r.sheets.length - 1 ? '' : ' disabled'}><span>›</span></button></div>
                    <div class="sd-cap">Sheet ${i + 1} of ${r.sheets.length} · ${esc(sheet.sheet ? sheet.sheet.paper + ' · 1:' + sheet.sheet.S : '1:' + sheet.scale)}<small>drag to pan, pinch / wheel to zoom</small></div>
                    <div class="sd-view">${S().toSvg(sheet).replace('<svg ', '<svg style="width:100%;height:100%;display:block;touch-action:none" ')}</div></div>`;
            } else body = `<div class="to-body">${this.tab === 'layout' ? this.tabLayout() : this.tab === 'settings' ? this.tabSettings() : this.sub === 'bars' && r ? this.tabBars() : this.sub === 'calc' && r ? `<div class="to-actions"><button class="to-btn" data-act="summary"><span>‹ Summary</span></button></div><pre class="sd-pre">${esc(r.report)}</pre>` : this.tabResult()}</div>`;
            const next = this.tab === 'layout' ? `<button class="to-btn" data-tab="settings"><span>Settings ›</span></button>` : '';
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Structural drafting</b><small>${esc(p.project)} · ${(this.floors || []).length} slab(s) · ${r ? r.sheets.length + ' sheets ready' : 'not generated yet'}</small></div></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${esc(t)}</button>`).join('')}</div>
                ${body}
                <div class="to-foot">${r && this.tab === 'result' ? `<button class="to-btn" data-act="files">${I('save', 16)}<span>Save files</span></button><button class="to-btn" data-act="viewer">${I('layers', 16)}<span>Open in viewer</span></button>` : next}
                    <button class="to-btn primary" data-act="run">${I('grid', 16)}<span>${r ? 'Generate again' : 'Generate drawings'}</span></button></div>`;
            if (keep) { const b1 = this.el.querySelector('.to-body'); if (b1) b1.scrollTop = keep; }   // a tap on the check drawing must not jump to the top
            if (sheet) this.panZoom(this.el.querySelector('.sd-view svg'));
            else if (this.tab === 'layout' && this.auto && this.read) this.panZoom(this.el.querySelector(".sd-plan svg"), (x, y, tol) => this.onCheckTap(x, y, tol), vb => { this.checkVB = vb; });
            else if (this.tab === 'layout') this.panZoom(this.el.querySelector(".sd-plan svg"));
        },

        /** Step 1: the floors, and what was read of each plan. */
        tabLayout() {
            const doc = this.doc, L = this.layers, fl = this.floors || [], plans = this.plans;
            const roleBox = ([role, label]) => {
                const on = L[role] || [];
                return `<details class="to-grp"${on.length || !['grid', 'column'].includes(role) ? '' : ' open'}><summary><span>${esc(label)}</span><small>${on.length ? esc(on.join(', ')) : 'none'}</small></summary>
                    <div class="sd-chips">${doc.layers.map(l => `<label class="sd-chip${on.includes(l) ? ' on' : ''}"><input type="checkbox" data-role="${role}" value="${esc(l)}"${on.includes(l) ? ' checked' : ''}>${esc(l)}</label>`).join('')}</div></details>`;
            };
            // floors in a row on one plan are one line
            const rows = []; fl.forEach(f => { const t = f.plan >= 0 && plans[f.plan] ? plans[f.plan].title : this.planLabel, last = rows[rows.length - 1]; if (last && last.t === t) last.n.push(f.name); else rows.push({ t, n: [f.name] }); });
            const floors = `<div class="sd-floors">${rows.slice().reverse().map(q => `<div><b>${esc(q.n.length > 1 ? q.n[0] + ' – ' + q.n[q.n.length - 1] : q.n[0])}</b><span>${esc(q.t)}</span></div>`).join('')}${this.baseRead ? `<div class="base"><b>COLUMNS START ON</b><span>${esc(this.baseRead.title)}</span></div>` : ''}</div>`;
            const byLayers = `<details class="to-grp"${this.auto && this.read ? '' : ' open'}><summary><span>Read by layer names instead</span><small>${this.auto && this.read ? 'off' : 'on'}</small></summary>
                    ${this.read ? `<label class="sd-check"><input type="checkbox" data-auto="1"${this.auto ? '' : ' checked'}> Use the layers ticked below, not the reading above</label>` : ''}
                    <div class="to-note" style="margin-top:0">For a rotated, skewed or curved grid, or when the reading above is wrong and easier to fix by layer. Tick the layer of the axis lines and the layer of the columns; the others are optional.</div>
                    ${ROLES.map(roleBox).join('')}</details>`;
            return `${this.error ? this.errorBox() : ''}
                <h4>Floors <small>from the plan titles of the drawing</small></h4>
                ${floors}
                <div class="to-actions"><button class="to-btn" data-act="plan">${UI().icon('area', 16)}<span>Change floors or plans</span></button></div>
                ${this.gridNote ? `<div class="to-note warn">${esc(this.gridNote)}</div>` : ''}
                ${this.auto && this.read ? this.tabCheck() : this.layerPreview()}
                ${byLayers}`;
        },

        /**
         * What the layer reading makes of the plan: the grid squared up (a turned grid is turned back, a skewed or
         * curved one unrolled), with its columns and slab. To look at, not to tap: it follows the layers ticked below.
         */
        layerPreview() {
            const L = this.layers;
            if (!S().interpret || (!(L.grid || []).length && !(L.column || []).length)) return '';
            let a; try { a = S().interpret(this.doc, L, this.unit); } catch (e) { return `<div class="to-note warn">With the layers ticked below the grid cannot be read: ${esc(e.message || e)}</div>`; }
            const lab = (l, i, f) => (l && l[i]) || f(i);
            const r = { xs: a.xs.map((v, i) => ({ v, label: lab(a.xLabels, i, k => String(k + 1)) })), ys: a.ys.map((v, i) => ({ v, label: lab(a.yLabels, i, k => String.fromCharCode(65 + k % 26)) })), columns: a.columns, outline: a.outline, stairs: a.stairs || [], voids: [], addBays: [],
                walls: (a.walls || []).map(w => ({ a: w.a, b: w.b, t: 150 })) };
            const kind = a.grid === 'polar' ? 'a curved grid, shown unrolled (arcs drawn straight)' : a.grid === 'skew' ? 'a skewed grid, shown squared up' : a.rotation ? 'a grid turned ' + Math.abs(Math.round(a.rotation * 10) / 10) + '° on the sheet, shown turned back' : 'a square grid';
            return `<h4>What the layers give <small>to check before generating</small></h4>
                <div class="sd-status"><div class="sd-st ${a.xs.length >= 2 && a.ys.length >= 2 ? 'ok' : 'warn'}"><i>${a.xs.length >= 2 && a.ys.length >= 2 ? '✓' : '!'}</i><span><b>${a.xs.length} × ${a.ys.length} axes</b>, ${esc(kind)}</span></div>
                    <div class="sd-st ${a.columns.length ? 'ok' : 'warn'}"><i>${a.columns.length ? '✓' : '!'}</i><span>${a.columns.length ? `<b>${a.columns.length} columns</b>` : 'No columns on the column layer: one is placed at every axis crossing of the slab.'}</span></div>
                    <div class="sd-st ${a.outline ? 'ok' : 'warn'}"><i>${a.outline ? '✓' : '!'}</i><span>${a.outline ? '<b>Slab outline</b> read from the slab layer' : 'No slab outline: every bay with four columns is slab.'}</span></div></div>
                <div class="sd-plan" style="cursor:grab">${checkSvg(r, null, [])}</div>
                <div class="to-note" style="margin-top:0">This picture follows the layers ticked below; change them and it changes. It cannot be corrected by tapping.${(a.warnings || []).length ? ' ' + esc(a.warnings.join(' ')) : ''}</div>`;
        },

        /** Step 2: the design settings, by subject. */
        tabSettings() {
            const p = this.params;
            const num = ([k, label, step]) => `<label>${esc(label)}<input class="input" type="number" step="${step}" data-p="${k}" value="${esc(p[k])}"></label>`;
            const sel = ([k, label, opts]) => `<label>${esc(label)}<select class="input" data-p="${k}">${opts.map(([v, t]) => `<option value="${v}"${p[k] === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`;
            const SEL = Object.fromEntries(SELECTS.map(q => [q[0], q]));
            const extra = [
                `<label>Storey heights, bottom first (mm)<input class="input" type="text" data-heights="1" placeholder="all as the typical height" value="${esc((p.storeyHeights || []).join(', '))}"></label><label>Use of the floors<select class="input" data-p="category">${Object.entries(S().CATEGORY_TEXT).map(([k, t]) => `<option value="${k}"${p.category === k ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select></label>${sel(SEL.slabSystem)}`,
                `<label>Exposure, superstructure<select class="input" data-p="exposure">${S().EXPOSURES.map(k => `<option value="${k}"${p.exposure === k ? ' selected' : ''}>${k} – ${esc(S().EXPOSURE_TEXT[k])}</option>`).join('')}</select></label>
                 <label>Exposure, foundation<select class="input" data-p="exposureFoundation">${S().EXPOSURES.map(k => `<option value="${k}"${p.exposureFoundation === k ? ' selected' : ''}>${k} – ${esc(S().EXPOSURE_TEXT[k])}</option>`).join('')}</select></label>`,
                `<label>Site town (seismic zone)<input class="input" list="sd-towns" data-town="1" value="${esc(p.town || '')}" placeholder="type a town"><datalist id="sd-towns">${townOptions()}</datalist></label>
                 <label>Importance class<select class="input" data-p="importance">${Object.entries(S().IMPORTANCE_TEXT).map(([k, t]) => `<option value="${k}"${p.importance === k ? ' selected' : ''}>${esc(t)} (γI ${S().GAMMA_I[k]})</option>`).join('')}</select></label>
                 <label>Ground type<select class="input" data-p="groundType">${['A', 'B', 'C', 'D', 'E'].map(g => `<option${p.groundType === g ? ' selected' : ''}>${g}</option>`).join('')}</select></label>${sel(SEL.foundation)}
                 <label>Terrain for wind<select class="input" data-p="terrain">${[['0', '0 – sea, coast'], ['I', 'I – lake, flat open country'], ['II', 'II – farmland, few obstacles'], ['III', 'III – suburb, village, forest'], ['IV', 'IV – city, buildings over 15 m']].map(([v, t]) => `<option value="${v}"${(p.terrain || 'III') === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`,
                `${sel(SEL.analysis)}${sel(SEL.seismicMethod)}<label>Beams under thick walls<select class="input" data-p="beamsUnderWalls"><option value="yes"${p.beamsUnderWalls === false ? '' : ' selected'}>Yes – a secondary beam under each</option><option value="no"${p.beamsUnderWalls === false ? ' selected' : ''}>No – walls bear on the slab</option></select></label><label>Drawing units (layer reading)<select class="input" data-unit="1">${[['auto', 'Detect'], ['mm', 'mm'], ['cm', 'cm'], ['m', 'm']].map(([v, t]) => `<option value="${v}"${this.unit === v ? ' selected' : ''}>${t}</option>`).join('')}</select></label>`
            ];
            const after = ['',
                `<label class="sd-check"><input type="checkbox" data-p="blinding"${p.blinding !== false ? ' checked' : ''}> Footings cast on blinding concrete (40 mm cover; 75 mm if cast against soil)</label>`,
                `<label class="sd-check"><input type="checkbox" data-p="seismicDCM"${p.seismicDCM ? ' checked' : ''}> Seismic detailing (ES EN 1998-1 DCM)</label><div class="to-note" data-zone="1">${zoneNote(p)}</div>`, ''];
            return `<div class="to-note" style="margin-top:0">The values below are the usual ones: change only what differs for this building. The floors are set on the Layout step.${this.storeyNote ? ' ' + esc(this.storeyNote) : ''}</div>
                ${GROUPS.map(([title, hint, fields], i) => `<details class="to-grp"${i === 0 ? ' open' : ''}><summary><span>${esc(title)}</span><small>${esc(hint)}</small></summary>
                    <div class="sd-grid" style="padding:6px 0 10px">${i === 0 ? extra[0] : ''}${fields.map(num).join('')}${i ? extra[i] : ''}</div>${after[i]}</details>`).join('')}
                <details class="to-grp"><summary><span>More options</span><small>roof, basement, piles, soil, tanks, setback, costs</small></summary>
                    <div class="sd-grid" style="padding:6px 0 10px">
                        ${MORE.map(num).join('')}
                        ${SELECTS.slice(4).map(sel).join('')}
                        <label>Imposed load per floor, bottom first<input class="input" type="text" data-p="floorQk" placeholder="e.g. 5,3,2" value="${esc(p.floorQk || '')}"></label>
                        <label>Setback: axes the upper floors cover<input class="input" type="text" data-p="setbackExtent" placeholder="e.g. 2-4/A-C" value="${esc(p.setbackExtent || '')}"></label>
                    </div>
                    <label class="sd-check"><input type="checkbox" data-p="tankCover"${p.tankCover ? ' checked' : ''}> Water tank has a roof slab</label>
                    <label class="sd-check"><input type="checkbox" data-p="reduceColumns"${p.reduceColumns ? ' checked' : ''}> Let enlarged columns get smaller on upper storeys</label>
                </details>
                <details class="to-grp"><summary><span>Sheets and title block</span><small>${esc((p.paper || 'A1') + (p.consultant ? ' · ' + p.consultant : ' · fill in the consultant, client and names'))}</small></summary>
                    <div class="sd-grid" style="padding:6px 0 10px">
                        <label>Paper size<select class="input" data-p="paper">${['A1', 'A0', 'A2'].map(v => `<option value="${v}"${(p.paper || 'A1') === v ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
                        ${[['project', 'Project'], ['client', 'Client'], ['location', 'Location'], ['consultant', 'Consultant / firm'], ['consultantAddress', 'Consultant address, phone'], ['projectNo', 'Project No.'], ['date', 'Date'], ['designedBy', 'Designed by'], ['drawnBy', 'Drawn by'], ['checkedBy', 'Checked by'], ['approvedBy', 'Approved by']].map(([k, label]) => `<label>${label}<input class="input" type="text" data-p="${k}" value="${esc(p[k] || '')}"${k === 'date' ? ' placeholder="today"' : ''}></label>`).join('')}
                    </div>
                    <div class="to-note" style="margin-top:0">Every sheet is drawn on the paper chosen, at a standard scale, with a title block down the right side.</div>
                </details>
                <div class="to-note">Codes applied: ES EN 1990 (CES 141) · ES EN 1992-1-1 (CES 149), α<sub>cc</sub> = α<sub>ct</sub> = 0.85, covers from Table 4.4N · ES EN 1997-1 (CES 158) · ES EN 1998-1 (CES 160) Annex D zones, importance factor, DCM detailing.</div>`;
        },

        /** What went wrong, and what to do about it. */
        errorBox() {
            const e = this.error, tips = [
                [/two axes|structural grid|No grid/i, 'The grid could not be read. On the Layout step, add the missing axes with the Axis tools, or open “Read by layer names instead” and tick the layer of the axis lines.'],
                [/Column could not be sized|axial load/i, 'A column is carrying far too much. Usually a column is missing next to it, or the number of slabs is too high. On the Layout step, look for the orange marks (slab corners with no column) and add the columns that are really there.'],
                [/footing.*could not be sized|bearing/i, 'A footing could not be sized. Check the soil bearing pressure and the founding depth in Settings › Site, and that the drawing units were read correctly (the sizes on the Layout step should look right).'],
                [/No slab bays/i, 'No slab was found inside the grid. On the Layout step, use the Slab bay tool to tap the bays that are floor.'],
                [/upper layout|line up|floors are built to the main layout/i, 'The plans of the floors do not fit together. Use “Change floors or plans” on the Layout step and check the plan of each floor.'],
                [/Tick the layer/i, 'Tick the layer of the axis lines or of the columns under “Read by layer names instead”, or switch that option off.']];
            const tip = (tips.find(([re]) => re.test(e)) || [0, 'Check the Layout step first: the axes, the columns and the slab edge should match the plan. Then try again.'])[1];
            return `<div class="to-off"><div class="to-off-h"><b>The drawings could not be generated</b></div><div>${esc(tip)}</div><div class="sd-raw">${esc(e)}</div></div>`;
        },

        /** Step 3: what was produced, what needs attention, and the sheets. */
        tabResult() {
            const r = this.result;
            if (!r) return `${this.error ? this.errorBox() : ''}<div class="sd-empty"><b>No drawings yet</b><span>Check the Layout step, change any Settings that differ, then tap Generate drawings.</span></div>`;
            const fl = (this.floors || []).map(f => f.name), n = this.params.storeys, ups = r.uppers || [];
            const nm = (a, b) => { const l = fl.slice(a, b); return l.length > 1 ? l[0] + ' – ' + l[l.length - 1] : (l[0] || 'floors ' + (a + 1) + '–' + b); };
            const first = ups.length ? ups[0].fromStorey - 1 : n;
            // one line per message, with the floors it is about
            const map = new Map();
            for (const w of r.design.warnings) {
                let where = '', t = w; const m = /^Storeys (\d+)-(\d+): |^Upper floors: /.exec(w);
                if (m) { t = w.slice(m[0].length); where = m[1] ? nm(+m[1] - 1, +m[2]) : nm(first, n); } else if (ups.length) where = nm(0, first);
                const cur = map.get(t) || { t, where: [] }; if (where && !cur.where.includes(where)) cur.where.push(where); map.set(t, cur);
            }
            const kind = t => /could not|cannot|not designed|more than this section can carry|is more than|above the .*limit|not resisted|fails|too (thin|small|slender|large)|could float|exceeds|is not enough|add a transfer beam/i.test(t) ? 0
                : /by hand|were ignored|was ignored|has no column|were placed|was placed|is below|assumed|check|confirm|estimate|need two layers|beside the main plan/i.test(t) ? 1 : 2;
            const groups = [[], [], []]; for (const q of map.values()) groups[kind(q.t)].push(q);
            const head = ['Must be put right', 'Check these', 'For information'], cls = ['bad', 'warn', 'info'], lead = ['The design does not work here as drawn: change the layout or the sizes, then generate again.', 'The design went ahead on an assumption: confirm each one on the drawings.', 'How the design was made.'];
            const issues = groups.map((g, i) => g.length ? `<details class="to-grp sd-iss ${cls[i]}"${i < 2 ? ' open' : ''}><summary><span>${head[i]}</span><small>${g.length}</small></summary><div class="to-note" style="margin-top:0">${lead[i]}${i < 2 && g.some(q => /no column|not on a grid|stands on the slab|no edge beam/i.test(q.t)) ? ' Missing columns and slab bays are put right on the Layout step.' : ''}</div>${i < 2 && g.some(q => /no column|not on a grid|stands on the slab|no edge beam/i.test(q.t)) ? '<div class="to-actions"><button class="to-btn" data-tab="layout"><span>‹ Go to Layout</span></button></div>' : ''}${g.map(q => `<div class="sd-issue">${esc(q.t)}${q.where.length && ups.length ? `<i>${esc(q.where.join(' · '))}</i>` : ''}</div>`).join('')}</details>` : '').join('');
            // sheets by block of floors
            const blocks = [{ label: ups.length ? nm(0, first) : 'Whole building', pre: 'S' }].concat(ups.map(u => ({ label: nm(u.fromStorey - 1, u.toStorey), pre: u.prefix })));
            const known = new Set(blocks.map(b => b.pre)), other = r.sheets.filter(q => !known.has(q.id.split('-')[0]));
            const list = blocks.map(b => ({ label: b.label, sheets: r.sheets.filter(q => q.id.split('-')[0] === b.pre) })).concat(other.length ? [{ label: 'Other parts', sheets: other }] : []);
            const conc = Math.round((r.design.quantities || []).reduce((a, q) => a + q.concrete, 0));
            return `<div class="to-cards">
                    <div class="to-card"><small>Sheets</small><b>${r.sheets.length}</b><span>${esc((r.sheets[0].sheet ? r.sheets[0].sheet.paper : 'A1') + ' with title block')}</span></div>
                    <div class="to-card"><small>Reinforcement</small><b>${Math.round((r.design.quantities || []).reduce((a, q) => a + (q.steel || 0), 0) || barKg(r.design.bbs)).toLocaleString()} kg</b><span>whole building</span></div>
                    <div class="to-card"><small>Concrete</small><b>${conc.toLocaleString()} m³</b><span>whole building</span></div>
                    <div class="to-card ${groups[0].length ? 'bad' : groups[1].length ? 'warn' : ''}"><small>To put right / to check</small><b>${groups[0].length} / ${groups[1].length}</b><span>${groups[0].length ? 'see below' : groups[1].length ? 'confirm on the drawings' : 'nothing flagged'}</span></div></div>
                ${issues}
                <h4>Sheets <small>tap one to open it</small></h4>
                ${list.map(b => `<div class="sd-blk"><b>${esc(b.label)}</b>${b.sheets.map(q => `<button class="sd-sh" data-open="${esc(q.id)}"><i>${esc(q.id)}</i><span>${esc(q.title)}</span></button>`).join('')}</div>`).join('')}
                <div class="to-actions"><button class="to-btn" data-act="bars"><span>Bar schedule</span></button><button class="to-btn" data-act="calc"><span>Calculations</span></button></div>
                <div class="to-note">Save files writes the drawings as DXF and PDF, the calculation report, the bar schedule and the quantities. Preliminary machine-generated design: it must be checked, completed and approved by a licensed structural engineer before construction.</div>`;
        },

        /** The reading drawn over the walls, with the tools to correct it. */
        tabCheck() {
            const vs = this.views(); if (this.view >= vs.length) this.view = 0;
            const r = vs[this.view].read, T = [['col', 'Column'], ['ax', 'Axis │'], ['ay', 'Axis ─'], ['bay', 'Slab bay']];
            const hint = { col: 'Tap a column to remove it; tap an axis crossing to add one.', ax: 'Tap an upright axis to remove it; tap elsewhere to add one there (it snaps to a column or wall).', ay: 'Tap a level axis to remove it; tap elsewhere to add one there (it snaps to a column or wall).', bay: 'Tap a bay to take it out of the slab (a void) or to add it to the slab. Tap a stair well (orange) to remove it if it is not a stair.' }[this.tool];
            const bad = r.xs.length < 2 || r.ys.length < 2;
            const open = global.StructReader.openNodes(r), area = r.outline ? Math.round(polyArea(r.outline) / 1e6) : 0;
            const row = (ok, text, extra) => `<div class="sd-st ${ok ? 'ok' : 'warn'}"><i>${ok ? '✓' : '!'}</i><span>${text}</span>${extra || ''}</div>`;
            return `<h4>Check the reading <small>it should match the plan</small></h4>
                ${vs.length > 1 ? `<div class="sd-tools">${vs.map((v, i) => `<button class="to-btn${i === this.view ? ' primary' : ''}" data-view="${i}"><span>${esc(v.label)}</span></button>`).join('')}</div>` : ''}
                <div class="sd-status">
                    ${row(!bad, bad ? 'The grid needs at least two axes each way: add them with the Axis tools.' : `<b>${r.xs.length} × ${r.ys.length} axes</b> ${esc(r.xs.map(a => a.label || '?').join(' ') + ' / ' + r.ys.map(a => a.label || '?').join(' '))}`)}
                    ${row(r.columns.length > 0, r.columns.length ? `<b>${r.columns.length} columns</b> ${r.defCol.b} × ${r.defCol.h} mm${r.columns.some(c => c.added) ? ', ' + r.columns.filter(c => c.added).length + ' added to complete the frame (ringed)' : ''}${r.columns.some(c => c.borrowed) ? ', ' + r.columns.filter(c => c.borrowed).length + ' taken from another floor plan (ringed)' : ''}` : 'No columns were found on this plan: one will be placed at every axis crossing of the slab.')}
                    ${open.length ? row(false, `<b>${open.length} slab corner${open.length > 1 ? 's have' : ' has'} no column</b> (orange marks). If a column stands there, add it; if not, the beams span past it.`, `<button class="to-btn" data-act="fillcols"><span>Add ${open.length > 1 ? 'all ' + open.length : 'it'}</span></button>`) : ''}
                    ${row(!!r.outline, r.outline ? `<b>Slab ${area} m²</b>${r.stairs.length ? ', ' + r.stairs.length + ' stair well' + (r.stairs.length > 1 ? 's' : '') : ''}${r.voids.length ? ', ' + r.voids.length + ' void' + (r.voids.length > 1 ? 's' : '') : ''}` : 'The slab edge was not found: every bay with four columns is taken as slab.')}
                </div>
                <div class="sd-tools">${T.map(([k, t]) => `<button class="to-btn${this.tool === k ? ' primary' : ''}" data-tool="${k}"><span>${t}</span></button>`).join('')}<button class="to-btn" data-act="reread"><span>Undo my changes</span></button></div>
                <div class="to-note" style="margin-top:0">${hint} Drag to pan, pinch or wheel to zoom.</div>
                <div class="sd-plan">${checkSvg(r, this.checkVB, open)}</div>
                <div class="sd-legend"><span><i style="background:#d33"></i>axis</span><span><i style="background:var(--text, #111)"></i>column</span><span><i style="border:2px solid #f90;box-sizing:border-box"></i>corner with no column</span><span><i style="background:rgba(40,130,255,.35)"></i>slab</span><span><i style="background:rgba(255,150,0,.55)"></i>stair / void</span><span><i style="background:#9aa"></i>wall</span></div>
                <details class="to-grp"><summary><span>How it was read</span><small>${esc(vs[this.view].plan)}</small></summary>${r.notes.map(n => `<div class="to-note">${esc(n)}</div>`).join('')}</details>`;
        },

        /** A tap on the check drawing, in drawing millimetres. */
        onCheckTap(x, y, tol) {
            const r = this.curRead(), R = global.StructReader; if (!r) return;
            const say = t => { if (UI().toast) UI().toast(t); };
            if (this.tool === 'col') {
                const i = r.columns.findIndex(c => Math.abs(c.x - x) <= c.b / 2 + tol && Math.abs(c.y - y) <= c.h / 2 + tol);
                if (i >= 0) r.columns.splice(i, 1);
                else {
                    if (r.xs.length < 1 || r.ys.length < 1) return say('Add the axes first');
                    const nx = r.xs.reduce((a, o) => Math.abs(o.v - x) < Math.abs(a.v - x) ? o : a), ny = r.ys.reduce((a, o) => Math.abs(o.v - y) < Math.abs(a.v - y) ? o : a);
                    if (Math.hypot(nx.v - x, ny.v - y) > Math.max(1200, 4 * tol)) return say('Tap nearer to an axis crossing');
                    r.columns.push({ x: nx.v, y: ny.v, b: r.defCol.b || 300, h: r.defCol.h || 300 });
                }
            } else if (this.tool === 'ax' || this.tool === 'ay') {
                const up = this.tool === 'ax', list = up ? r.xs : r.ys, v = up ? x : y;
                const i = list.findIndex(a => Math.abs(a.v - v) <= tol * 1.5);
                if (i >= 0) list.splice(i, 1);
                else {
                    // snap to a column line, else to a wall, else to 50 mm
                    let at = Math.round(v / 50) * 50, best = 350;
                    for (const c of r.columns) { const d = Math.abs((up ? c.x : c.y) - v); if (d < best) { best = d; at = up ? c.x : c.y; } }
                    if (best >= 350) for (const w of r.walls) { const flat = up ? Math.abs(w.a.x - w.b.x) < 30 : Math.abs(w.a.y - w.b.y) < 30; if (!flat) continue; const p = up ? (w.a.x + w.b.x) / 2 : (w.a.y + w.b.y) / 2, d = Math.abs(p - v); if (d < best) { best = d; at = p; } }
                    if (list.some(a => Math.abs(a.v - at) < 100)) return;
                    list.push({ v: at, label: '', added: true }); list.sort((a, b) => a.v - b.v);
                    if (list.some(a => !a.label)) say('Axes without a bubble are numbered when the drawings are generated');
                }
                r.gridFromColumns = false;
            } else {
                const i = r.xs.findIndex((a, n) => n + 1 < r.xs.length && x > a.v && x < r.xs[n + 1].v), j = r.ys.findIndex((a, n) => n + 1 < r.ys.length && y > a.v && y < r.ys[n + 1].v);
                // a stair well read by mistake (parking lines, a ramp) is taken away by tapping it
                const si = r.stairs.findIndex(o => inPoly({ x, y }, o));
                if (si >= 0) { r.stairs.splice(si, 1); say('Stair well removed: the floor runs through there'); R.retrace(r); this.result = null; this.error = ''; return this.render(); }
                if (i < 0 || j < 0) return say('Tap inside a bay, between the axes');
                const bay = { x0: r.xs[i].v, x1: r.xs[i + 1].v, y0: r.ys[j].v, y1: r.ys[j + 1].v }, c = { x: (bay.x0 + bay.x1) / 2, y: (bay.y0 + bay.y1) / 2 };
                const inside = (l) => l.findIndex(v => c.x > v.x0 && c.x < v.x1 && c.y > v.y0 && c.y < v.y1);
                const iv = inside(r.voids), ia = inside(r.addBays);
                if (iv >= 0) r.voids.splice(iv, 1);
                else if (ia >= 0) r.addBays.splice(ia, 1);
                else if (r.outline ? inPoly(c, r.outline) : false) r.voids.push(bay);
                else r.addBays.push(bay);
            }
            R.retrace(r);
            this.result = null; this.error = '';
            this.render();
        },

        tabBars() {
            const bbs = this.result.design.bbs, back = '<div class="to-actions"><button class="to-btn" data-act="summary"><span>‹ Summary</span></button></div>';
            const rows = bbs.map(b => { const fl = b.floors || 1, L = fl * b.members * b.perMember * b.length / 1000; return `<tr><td>${esc(b.member)}</td><td>${esc(b.bar)}</td><td>${fl > 1 ? fl + ' × ' : ''}${b.members} × ${b.perMember}</td><td>${(b.length / 1000).toFixed(2)}</td><td>${L.toFixed(1)}</td><td>${(L * b.dia * b.dia / 162).toFixed(1)}</td></tr>`; }).join('');
            const byDia = {}; bbs.forEach(b => { byDia[b.dia] = (byDia[b.dia] || 0) + (b.floors || 1) * b.members * b.perMember * b.length / 1000 * b.dia * b.dia / 162; });
            return `${back}<table class="to-tbl"><tr><th>Ø mm</th><th>Weight kg</th></tr>${Object.keys(byDia).map(Number).sort((a, b) => a - b).map(dd => `<tr><td>Ø${dd}</td><td>${byDia[dd].toFixed(1)}</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${barKg(bbs).toFixed(1)}</td></tr></table>
                <h4>Bar schedule</h4><table class="to-tbl"><tr><th>Member</th><th>Bar</th><th>No</th><th>Length m</th><th>Total m</th><th>kg</th></tr>${rows}</table>
                <div class="to-note">The whole building: floors × members × bars in each. Weights at d²/162 kg/m. The bending schedule with bar shapes is a document of its own (BBS-01 onward); the cutting list from 12 m bars is with the general notes. "Save files" writes both as CSV.</div>`;
        },

        onChange(e) {
            const t = e.target;
            if (t.dataset.role) {
                const set = new Set(this.layers[t.dataset.role] || []);
                if (t.checked) set.add(t.value); else set.delete(t.value);
                this.layers[t.dataset.role] = [...set]; t.closest('.sd-chip').classList.toggle('on', t.checked);
                const sm = t.closest('details').querySelector('summary small'); sm.textContent = set.size ? [...set].join(', ') : 'none';
                this.result = null; this.render();
                return;
            }
            if (t.dataset.unit) { this.unit = t.value; return; }
            if (t.dataset.heights) {
                // one height per storey, bottom first; fewer than the storeys: the last is repeated; empty: the typical height
                const l = t.value.split(/[,;\s]+/).map(Number).filter(v => isFinite(v) && v > 0).map(v => (v < 20 ? Math.round(v * 1000) : Math.round(v)));
                this.heightsEdited = true;
                if (!l.length) { this.params.storeyHeights = undefined; t.value = ''; return; }
                if (l.some(v => v < 2000 || v > 8000)) { if (UI().toast) UI().toast('Each storey height is between 2000 and 8000 mm'); t.value = (this.params.storeyHeights || []).join(', '); return; }
                this.params.storeyHeights = Array.from({ length: this.params.storeys }, (_, i) => l[Math.min(i, l.length - 1)]); t.value = this.params.storeyHeights.join(', ');
                return;
            }
            if (t.dataset.sheet) { this.sheetId = t.value; this.render(); return; }
            if (t.dataset.auto) { this.auto = !t.checked; store.set('auto', this.auto); this.result = null; this.render(); return; }
            if (t.dataset.town) {
                this.params.town = t.value.trim();
                const z = global.EsCodes && global.EsCodes.town(this.params.town);
                if (z) { this.params.ag = z.ag; const agIn = this.el.querySelector('[data-p="ag"]'); if (agIn) agIn.value = z.ag; }
                const zn = this.el.querySelector('[data-zone]'); if (zn) zn.innerHTML = zoneNote(this.params);
                return;
            }
            if (t.dataset.p) {
                const k = t.dataset.p;
                if (t.type === 'checkbox') this.params[k] = t.checked;
                else if (k === 'beamsUnderWalls') this.params[k] = t.value !== 'no';
                else if (t.tagName === 'SELECT') { this.params[k] = t.value; if (k === 'category' && QK_OF[t.value]) { this.params.qk = QK_OF[t.value]; const q = this.el.querySelector('[data-p="qk"]'); if (q) q.value = this.params.qk; if (UI().toast) UI().toast('Imposed load set to ' + this.params.qk + ' kN/m² for this use'); } }
                else if (t.type === 'text') this.params[k] = t.value.trim();
                else { const v = parseFloat(t.value); if (isFinite(v) && (v >= 0 || (k === 'boundaryOffset' && v >= -1))) this.params[k] = k === 'storeys' ? Math.max(1, Math.round(v)) : v; }
                if (k === 'ag' || k === 'importance') { const zn = this.el.querySelector('[data-zone]'); if (zn) zn.innerHTML = zoneNote(this.params); }
            }
        },

        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-tool],[data-view],[data-open]');
            if (!t) return;
            if (t.dataset.tool) { this.tool = t.dataset.tool; this.render(); return; }
            if (t.dataset.view) { this.view = +t.dataset.view; this.checkVB = null; this.render(); return; }
            if (t.dataset.open) { this.tab = 'result'; this.sub = ''; this.sheetId = t.dataset.open; this.render(); return; }
            if (t.dataset.tab) { this.tab = t.dataset.tab; this.sub = ''; this.sheetId = ''; this.render(); return; }
            const a = t.dataset.act;
            if (a === 'close') return this.close();
            if (a === 'run') return this.run();
            if (a === 'plan') { if (await this.pickPlan(false)) this.render(); return; }
            if (a === 'reread') { if (await this.pickPlan(false)) this.render(); return; }
            if (a === 'summary') { this.sub = ''; this.sheetId = ''; this.render(); return; }
            if (a === 'bars' || a === 'calc') { this.sub = a; this.sheetId = ''; this.render(); return; }
            if (a === 'prev' || a === 'next') { const l = this.result.sheets, i = l.findIndex(q => q.id === this.sheetId) + (a === 'next' ? 1 : -1); if (l[i]) { this.sheetId = l[i].id; this.render(); } return; }
            if (a === 'fillcols') { const r = this.curRead(), R = global.StructReader; for (const o of R.openNodes(r)) r.columns.push({ x: o.x, y: o.y, b: r.defCol.b || 300, h: r.defCol.h || 300 }); R.retrace(r); this.result = null; this.render(); return; }
            if (a === 'files') return this.saveFiles();
            if (a === 'viewer') return this.openInViewer();
        },

        async run() {
            if (global.Pro && global.Pro.allow && !global.Pro.allow('TAKEOFF')) return;
            const L = this.layers, auto = this.auto && this.read;
            if (!auto && !(L.grid || []).length && !(L.column || []).length) { this.error = 'Tick the layer with the grid (axis) lines or the columns.'; this.tab = 'layout'; return this.render(); }
            UI().loading(true, 'Designing and drafting…'); await tick();
            try {
                const R = global.StructReader, ups = (this.uppers || []).filter(u => u.from < this.params.storeys);
                // a floor plan above that could not be read by its geometry is read by the layer names
                const upper = ups.length ? ups.map(u => { let lay = null; if (auto && u.read) { try { lay = R.toLayout(u.read); } catch (e) { lay = null; } } return { doc: lay || u.doc, layers: L, from: u.from, alignOrigins: !(lay && u.read.aligned) }; }) : undefined;
                this.params.floorNames = (this.floors || []).length === this.params.storeys ? this.floors.map(f => f.name) : undefined;
                if (this.params.storeyHeights && this.params.storeyHeights.length !== this.params.storeys) { const l = this.params.storeyHeights; this.params.storeyHeights = Array.from({ length: this.params.storeys }, (_, i) => l[Math.min(i, l.length - 1)]); }
                // the roof: trusses where the architect's notes show a sheeted roof (or as set), else the concrete slab
                { const rt = this.params.roofType || 'auto'; let ri = null; try { ri = R.roofInfo(engine.drawing); } catch (e) { ri = null; }
                  const base = ri || { material: 'eucalyptus', spacing: 1200, pitch: 15, purlin: { b: 50, h: 70, spacing: 900, material: 'zigba' }, cover: 'EGA ROOF SHEET', source: [] };
                  this.params.roofTruss = rt === 'slab' ? null : rt === 'auto' ? ri : Object.assign({}, base, { material: rt, purlin: Object.assign({}, base.purlin, { material: rt === 'rhs' ? 'rhs' : 'zigba' }) }); }
                this.result = auto ? S().generateFromLayout(R.toLayout(this.read), this.params, upper) : S().generate(this.doc, L, this.params, this.unit, upper);
                this.error = ''; this.tab = 'result'; this.sub = ''; this.sheetId = '';
                // the layout as corrected here is what the services drawings show and are checked against
                if (auto && global.BuildingModel) { try { const list = []; if (this.planChoice && this.planChoice[0] === 'p') list.push({ title: this.plans[+this.planChoice.slice(1)].title, read: this.read }); for (const u of ups) if (u.read) list.push({ title: u.label, read: u.read }); global.BuildingModel.setStructure(this.engine.drawing, list); } catch (e) { console.warn(e); } }
                store.set('layers', L); store.set('unit', this.unit);
                const keep = Object.assign({}, this.params); for (const k of ['project', 'floorNames', 'client', 'location', 'projectNo', 'date', 'windSet', 'agR', 'storeyHeights']) delete keep[k]; store.set('params', keep);
            } catch (err) { console.error(err); this.result = null; this.error = err.message || String(err); this.tab = 'layout'; this.sheetId = ''; }
            finally { UI().loading(false); }
            this.render();
        },

        async saveFiles() {
            const r = this.result, base = fileBase(this.params.project);
            saveFile(base + ' - structural.dxf', 'application/dxf', r.dxf);
            await tick(); saveFile(base + ' - calculations.md', 'text/markdown', r.report);
            await tick(); saveFile(base + ' - bar schedule.csv', 'text/csv', r.bbsCsv);
            await tick(); saveFile(base + ' - quantities.csv', 'text/csv', r.quantitiesCsv);
            await tick(); saveFile(base + ' - structural drawings.pdf', 'application/pdf', S().toPdf(r.sheets));
            // the bar bending schedule and the check sheets are documents of their own, beside the drawings
            if (r.bbsSheets && r.bbsSheets.length) { await tick(); saveFile(base + ' - bar bending schedule.pdf', 'application/pdf', S().toPdf(r.bbsSheets)); await tick(); saveFile(base + ' - bar bending schedule.dxf', 'application/dxf', r.bbsDxf); }
            if (r.checkSheets && r.checkSheets.length) { await tick(); saveFile(base + ' - check sheets.pdf', 'application/pdf', S().toPdf(r.checkSheets)); }
            if (UI().toast) UI().toast('Saved the drawings (DXF, PDF), the bar bending schedule, the check sheets, the calculation report and the quantities');
        },

        /** Load the generated drawing set into the viewer (asks before discarding unsaved changes). */
        async openInViewer() {
            const app = global.cadApp; if (!app) return;
            if (app.confirmDiscard && !(await app.confirmDiscard())) return;
            try {
                // the viewer shows the drawings, then the check sheets and the bar bending schedule after them
                const rr = this.result, extra = [].concat(rr.checkSheets || [], rr.bbsSheets || []);
                const d = new global.DxfParser().parse(extra.length ? S().toDxf(rr.sheets.concat(extra)) : rr.dxf);
                this.close();
                app.load(d, fileBase(this.params.project) + ' - structural.dxf', 'dxf');
            } catch (e) { console.error(e); UI().alert('Could not open the sheets', '<p>' + esc(e.message || e) + '</p>'); }
        },

        panZoom(svg, onTap, onView) {
            if (!svg) return;
            let [x, y, w, h] = svg.getAttribute('viewBox').split(' ').map(Number);
            const set = () => { svg.setAttribute('viewBox', `${x} ${y} ${w} ${h}`); if (onView) onView([x, y, w, h]); };
            let moved = 0, downAt = null;
            const unit = () => { const r = svg.getBoundingClientRect(); return Math.max(w / r.width, h / r.height); };
            const zoomAt = (cx, cy, f) => { const r = svg.getBoundingClientRect(), k = unit(); const px = x + w / 2 + (cx - r.left - r.width / 2) * k, py = y + h / 2 + (cy - r.top - r.height / 2) * k; x = px - (px - x) * f; y = py - (py - y) * f; w *= f; h *= f; set(); };
            svg.addEventListener('wheel', ev => { ev.preventDefault(); zoomAt(ev.clientX, ev.clientY, ev.deltaY > 0 ? 1.2 : 1 / 1.2); }, { passive: false });
            const pts = new Map(); let last = null, pinch = 0;
            svg.addEventListener('pointerdown', ev => { svg.setPointerCapture(ev.pointerId); pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY }); last = { x: ev.clientX, y: ev.clientY }; if (pts.size === 1) { moved = 0; downAt = { x: ev.clientX, y: ev.clientY }; } else downAt = null; if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); } });
            svg.addEventListener('pointermove', ev => {
                if (!pts.has(ev.pointerId)) return;
                pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
                if (pts.size === 2) { const [a, b] = [...pts.values()], dd = Math.hypot(a.x - b.x, a.y - b.y); if (pinch && dd) zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, pinch / dd); pinch = dd; return; }
                moved += Math.abs(ev.clientX - last.x) + Math.abs(ev.clientY - last.y);
                if (onTap && moved < 8) return;                 // a tap, not a drag
                const k = unit(); x -= (ev.clientX - last.x) * k; y -= (ev.clientY - last.y) * k; last = { x: ev.clientX, y: ev.clientY }; set();
            });
            const up = ev => {
                const tap = onTap && ev.type === 'pointerup' && downAt && pts.size === 1 && moved < 8;
                pts.delete(ev.pointerId); pinch = 0; const r = [...pts.values()][0]; if (r) last = { x: r.x, y: r.y };
                if (tap) { const b = svg.getBoundingClientRect(), k = unit(); onTap(x + w / 2 + (ev.clientX - b.left - b.width / 2) * k, -(y + h / 2 + (ev.clientY - b.top - b.height / 2) * k), 14 * k); }
            };
            svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
        }
    };

    const polyArea = p => Math.abs(p.reduce((a, q, i) => a + q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y, 0)) / 2;
    function inPoly(pt, poly) { let inside = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > pt.y) !== (b.y > pt.y) && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) inside = !inside; } return inside; }
    /** The reading as a picture: walls, slab, stairs and voids, axes with their bubbles, columns (y is drawn upwards). */
    function checkSvg(r, vb, open) {
        const pts = [].concat(r.outline || [], r.walls.flatMap(w => [w.a, w.b]), r.columns, r.xs.map(a => ({ x: a.v, y: r.ys.length ? r.ys[0].v : 0 })), r.ys.map(a => ({ x: r.xs.length ? r.xs[0].v : 0, y: a.v })));
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const p of pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
        if (!isFinite(x0)) { x0 = 0; y0 = 0; x1 = 10000; y1 = 10000; }
        const ext = Math.max(x1 - x0, y1 - y0, 3000), m = ext * 0.12, u = ext / 420, f = v => v.toFixed(0);
        const box = vb || [x0 - m, -y1 - m, x1 - x0 + 2 * m, y1 - y0 + 2 * m];
        const poly = (p, style) => `<polygon points="${p.map(q => f(q.x) + ',' + f(-q.y)).join(' ')}" ${style}/>`;
        const rect = (v, style) => `<rect x="${f(v.x0)}" y="${f(-v.y1)}" width="${f(v.x1 - v.x0)}" height="${f(v.y1 - v.y0)}" ${style}/>`;
        let g = '';
        if (r.outline) g += poly(r.outline, `fill="rgba(40,130,255,.16)" stroke="#2a82ff" stroke-width="${f(1.4 * u)}"`);
        for (const v of r.addBays) g += rect(v, `fill="rgba(40,130,255,.22)" stroke="#2a82ff" stroke-dasharray="${f(4 * u)} ${f(3 * u)}" stroke-width="${f(u)}"`);
        for (const w of r.walls) g += `<line x1="${f(w.a.x)}" y1="${f(-w.a.y)}" x2="${f(w.b.x)}" y2="${f(-w.b.y)}" stroke="#9aa" stroke-opacity=".75" stroke-width="${f(Math.max(w.t || 200, 1.2 * u))}"/>`;
        for (const s of r.stairs) g += poly(s, 'fill="rgba(255,150,0,.4)" stroke="#f90" stroke-width="' + f(u) + '"');
        for (const v of r.voids) g += rect(v, 'fill="rgba(255,150,0,.4)" stroke="#f90" stroke-width="' + f(u) + '"') + `<line x1="${f(v.x0)}" y1="${f(-v.y0)}" x2="${f(v.x1)}" y2="${f(-v.y1)}" stroke="#f90" stroke-width="${f(u)}"/>`;
        const bub = 7 * u, far = 2.2 * bub, ax = `stroke="#d33" stroke-width="${f(0.9 * u)}" stroke-dasharray="${f(9 * u)} ${f(3 * u)} ${f(2 * u)} ${f(3 * u)}"`;
        const tag = (cx, cy, t) => `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(bub)}" fill="var(--surface, #fff)" stroke="#d33" stroke-width="${f(0.9 * u)}"/><text x="${f(cx)}" y="${f(cy + bub * 0.36)}" font-size="${f(bub * 1.05)}" text-anchor="middle" fill="#d33" font-family="sans-serif">${global.UI.esc(t)}</text>`;
        r.xs.forEach((a, i) => { g += `<line x1="${f(a.v)}" y1="${f(-y1 - far)}" x2="${f(a.v)}" y2="${f(-y0 + far)}" ${ax}/>` + tag(a.v, -y1 - far - bub, a.label || String(i + 1) + '?'); });
        r.ys.forEach((a, j) => { g += `<line x1="${f(x0 - far)}" y1="${f(-a.v)}" x2="${f(x1 + far)}" y2="${f(-a.v)}" ${ax}/>` + tag(x0 - far - bub, -a.v, a.label || String.fromCharCode(65 + j % 26) + '?'); });
        for (const c of r.columns) { const b = Math.max(c.b, 2.2 * u), h = Math.max(c.h, 2.2 * u); if (c.borrowed || c.added) g += `<circle cx="${f(c.x)}" cy="${f(-c.y)}" r="${f(Math.max(b, h) * 0.5 + 2.2 * u)}" fill="none" stroke="#f90" stroke-width="${f(0.8 * u)}"/>`; g += `<rect x="${f(c.x - b / 2)}" y="${f(-c.y - h / 2)}" width="${f(b)}" height="${f(h)}" fill="var(--text, #111)" stroke="var(--surface, #fff)" stroke-width="${f(0.4 * u)}"/>`; }
        for (const o of open || []) g += `<rect x="${f(o.x - 4 * u)}" y="${f(-o.y - 4 * u)}" width="${f(8 * u)}" height="${f(8 * u)}" fill="rgba(255,150,0,.18)" stroke="#f90" stroke-width="${f(1.1 * u)}"/>`;
        return `<svg viewBox="${box.map(f).join(' ')}" preserveAspectRatio="xMidYMid meet" style="width:100%;height:100%;display:block;touch-action:none">${g}</svg>`;
    }
    const barKg = bbs => bbs.reduce((s, b) => s + (b.floors || 1) * b.members * b.perMember * b.length / 1000 * b.dia * b.dia / 162, 0);
    function saveFile(name, mime, data) {
        const bytes = typeof data === 'string' ? new TextEncoder().encode(data) : data, B = global.AndroidBridge;
        if (B && B.saveFile) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); B.saveFile(name, mime, btoa(s)); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    const fileBase = s => String(s || 'Drawing').replace(/\.(dwg|dxf)$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Drawing';
    function projectName() { const n = document.getElementById('file-name'); return (n && n.textContent) || 'Drawing'; }

    /** Only the entities of one floor plan: centre inside the box and not much larger than it. */
    function clip(doc, b) {
        const W = b.maxX - b.minX, H = b.maxY - b.minY;
        const entities = doc.entities.filter(e => {
            let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (const p of e.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
            const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
            return cx >= b.minX && cx <= b.maxX && cy >= b.minY && cy <= b.maxY && x1 - x0 <= W * 1.3 && y1 - y0 <= H * 1.3;
        });
        const layers = [...new Set(entities.map(e => e.layer))].sort((a, c) => a.localeCompare(c));
        return { insUnits: doc.insUnits, entities, layers };
    }

    /** When the layer names say nothing: the grid is the layer whose straight lines end at axis bubbles
     *  (circles), the columns the layer with the most small near-square closed outlines. */
    function suggestLayers(doc, L) {
        const ents = doc.entities;
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
        for (const e of ents) for (const p of e.pts) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
        const ext = Math.max(x1 - x0, y1 - y0) || 1;
        if (!L.grid.length) {
            const circ = ents.filter(e => e.type === 'CIRCLE' && e.r > ext * 0.002 && e.r < ext * 0.03);
            const cell = ext / 50, grid = new Map();
            circ.forEach(c => { const kk = Math.floor(c.pts[0].x / cell) + ',' + Math.floor(c.pts[0].y / cell); if (!grid.has(kk)) grid.set(kk, []); grid.get(kk).push(c); });
            const near = p => { const gx = Math.floor(p.x / cell), gy = Math.floor(p.y / cell); for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const c of grid.get((gx + i) + ',' + (gy + j)) || []) if (Math.abs(Math.hypot(p.x - c.pts[0].x, p.y - c.pts[0].y) - c.r) < c.r * 0.35 || Math.hypot(p.x - c.pts[0].x, p.y - c.pts[0].y) < c.r * 0.35) return true; return false; };
            const score = {};
            for (const e of ents) {
                if (e.type !== 'LINE' && !(e.type === 'POLYLINE' && e.pts.length === 2)) continue;
                const a = e.pts[0], b = e.pts[e.pts.length - 1], len = Math.hypot(b.x - a.x, b.y - a.y);
                if (len < ext * 0.15 || (Math.abs(a.x - b.x) > len * 0.02 && Math.abs(a.y - b.y) > len * 0.02)) continue;
                if (near(a) || near(b)) score[e.layer] = (score[e.layer] || 0) + 1;
            }
            const best = Object.entries(score).filter(([, n]) => n >= 4).sort((a, b) => b[1] - a[1])[0];
            if (best) L.grid = [best[0]];
        }
        if (!L.column.length) {
            const score = {};
            for (const e of ents) {
                if (e.type !== 'POLYLINE' || !e.closed || e.pts.length < 4 || e.pts.length > 5) continue;
                let a = Infinity, b = Infinity, c = -Infinity, dd = -Infinity; for (const p of e.pts) { a = Math.min(a, p.x); c = Math.max(c, p.x); b = Math.min(b, p.y); dd = Math.max(dd, p.y); }
                const w = c - a, h = dd - b; if (!w || !h || Math.max(w, h) / Math.min(w, h) > 2.5) continue;
                if (Math.max(w, h) < ext * 0.004 || Math.max(w, h) > ext * 0.04) continue;
                score[e.layer] = (score[e.layer] || 0) + 1;
            }
            const best = Object.entries(score).filter(([l, n]) => n >= 4 && !/furn|door|win|stair|text|dim|hatch|tile|sanit|fixt/i.test(l)).sort((a, b) => b[1] - a[1])[0];
            if (best) L.column = [best[0]];
        }
        return L;
    }

    StructDrafterUI.toDoc = toDoc; StructDrafterUI.clip = clip; StructDrafterUI.suggestLayers = suggestLayers;
    global.StructDrafterUI = StructDrafterUI;
})(typeof window !== 'undefined' ? window : globalThis);
