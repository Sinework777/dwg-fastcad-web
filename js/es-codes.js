/**
 * Ethiopian Standards (ESEN / CES 2015) used by the design and drafting tools.
 *
 *   EsCodes.CODES            the seven codes read, with what each is applied to
 *   EsCodes.town(name)       seismic zone and agR of a town (ES EN 1998-1 Annex D, Table D2)
 *   EsCodes.nearest(lon,lat) the same by coordinates (safer than the name: the code table has doubtful names)
 *   EsCodes.towns()          the whole list, for a picker
 *   EsCodes.cover(...)       nominal cover, ES EN 1992-1-1 4.4.1 (same rule as the structural drafter)
 *   EsCodes.STRUCT           structural rules: topic, rule, clause, status
 *   EsCodes.basis()          every rule of every trade (structural + MepDesign.BASIS)
 *   EsCodesUI.start()        reference panel: codes, rules by trade, seismic zone look-up, cover calculator
 *
 * Status of a rule: 'code' = read from the code text · 'practice' = the code is silent or its table is an
 * image in the copy read, general practice is used · 'assumed' = a designer's choice to change in the settings.
 * The Ethiopian texts keep the Eurocode notes ("recommended values") and have no separate National Annex.
 */
(function (global) {
    'use strict';
    const req = n => (typeof require !== 'undefined' ? require(n) : null);
    const ZONES = () => global.ES_ZONES || req('./es-zones.js') || [];
    const ZONE_AG = [0, 0.04, 0.07, 0.10, 0.15, 0.20];

    const CODES = [
        { id: 'ES-0', ces: 'CES 141:2015', en: 'ES EN 1990', title: 'Basis of structural design', use: 'Load factors and combinations, ψ factors, design working life – structural drafter' },
        { id: 'ES-2', ces: 'CES 149:2015', en: 'ES EN 1992-1-1', title: 'Design of concrete structures – Part 1-1', use: 'Section design, cover, anchorage and laps, detailing rules – structural drafter, bar schedule and structural take-off' },
        { id: 'ES-7', ces: 'CES 158:2015', en: 'ES EN 1997-1', title: 'Geotechnical design – Part 1', use: 'Footing bearing on the effective area, settlement limits – structural drafter foundations' },
        { id: 'ES-8', ces: 'CES 160:2015', en: 'ES EN 1998-1', title: 'Design of structures for earthquake resistance', use: 'Seismic zones of towns, importance factor, design spectrum, DCM detailing, tie beams – structural drafter' },
        { id: 'ES-9', ces: 'CES 161:2015', en: '', title: 'Plumbing services of buildings', use: 'Water demand and storage, drainage units, stacks, vents, gradients, manholes, septic tank, soak-away – services design (sanitary)' },
        { id: 'ES-10', ces: 'CES 162:2015', en: '', title: 'Electric work', use: 'Lighting levels, circuits, demand, cables, voltage drop, earthing, lightning protection, symbols – services design (electrical)' },
        { id: 'ES-11', ces: 'CES 163:2015', en: '', title: 'Mechanical ventilation and air-conditioning', use: 'Air changes for rooms without windows, toilet and kitchen exhaust, intakes – services design (ventilation) and the mechanical bill' }
    ];

    const norm = s => String(s || '').toLowerCase().replace(/[^a-z]/g, '');
    // Main towns by their own coordinates, so that the usual spellings are found whatever the code table calls the place
    // ([lon E, lat N, doubtful]). The zone is read from the nearest row of Table D2.
    const MAIN = {
        'Addis Ababa': [38.764, 8.976], 'Adama (Nazret)': [39.268, 8.539], 'Bishoftu (Debre Zeit)': [38.988, 8.747], 'Hawassa': [38.476, 7.05], 'Mekele': [39.551, 13.406],
        'Bahir Dar': [37.37, 11.572], 'Gondar': [37.449, 12.573], 'Dire Dawa': [41.839, 9.503], 'Harar': [42.12, 9.31, 1], 'Jimma': [36.841, 7.68], 'Dessie': [39.671, 11.047],
        'Kombolcha': [39.719, 11.093], 'Semera': [41.132, 11.73], 'Axum': [38.725, 14.122], 'Adigrat': [39.56, 14.186], 'Woldia': [39.647, 11.807, 1], 'Debre Birhan': [39.556, 9.623, 1],
        'Debre Markos': [37.727, 10.324], 'Shashemene': [38.588, 7.2], 'Wolaita Sodo': [37.757, 6.853], 'Arba Minch': [37.547, 6.003], 'Hosaina': [37.856, 7.508], 'Dilla': [38.299, 6.407],
        'Nekemte': [36.547, 9.083], 'Assosa': [34.806, 10.391], 'Gambela': [34.621, 8.258], 'Jijiga': [42.8, 9.35, 1], 'Asela': [39.133, 7.935], 'Ziway (Batu)': [38.718, 7.928], 'Butajira': [38.383, 8.116]
    };
    const ALIAS = { addisabeba: 'Addis Ababa', addis: 'Addis Ababa', nazret: 'Adama (Nazret)', nazareth: 'Adama (Nazret)', adama: 'Adama (Nazret)', debrezeit: 'Bishoftu (Debre Zeit)', debrezeyit: 'Bishoftu (Debre Zeit)', bishoftu: 'Bishoftu (Debre Zeit)',
        awassa: 'Hawassa', hawasa: 'Hawassa', awasa: 'Hawassa', mekelle: 'Mekele', makale: 'Mekele', bahirdar: 'Bahir Dar', gonder: 'Gondar', dese: 'Dessie', dessie: 'Dessie', aksum: 'Axum', woldiya: 'Woldia', weldiya: 'Woldia', woldya: 'Woldia',
        debreberhan: 'Debre Birhan', debremarkos: 'Debre Markos', sodo: 'Wolaita Sodo', wolaytasodo: 'Wolaita Sodo', hossana: 'Hosaina', hosanna: 'Hosaina', dila: 'Dilla', nekemt: 'Nekemte', asosa: 'Assosa', gambella: 'Gambela', jigjiga: 'Jijiga', assela: 'Asela', asella: 'Asela', ziway: 'Ziway (Batu)', batu: 'Ziway (Batu)', harer: 'Harar', jima: 'Jimma' };
    let LIST = null;
    /** The main towns first, then every town and woreda of Table D2 (the higher zone where the table repeats a name). */
    function towns() {
        if (LIST) return LIST;
        const by = new Map();
        for (const [name, lon, lat, zone, doubt] of ZONES()) {
            const k = norm(name), o = by.get(k);
            if (!o || zone > o.zone) by.set(k, { name, lon, lat, zone, ag: ZONE_AG[zone], doubt: !!doubt || !!(o && o.zone !== zone) });
            else if (o.zone !== zone) o.doubt = true;
        }
        const main = Object.entries(MAIN).map(([name, [lon, lat, doubt]]) => { const n = nearest(lon, lat, 40); return n ? { name, lon, lat, zone: n.zone, ag: n.ag, doubt: !!doubt, main: true, from: n.name + (n.km > 3 ? ', ' + n.km + ' km away' : '') } : null; }).filter(Boolean);
        const mk = new Set(main.map(t => norm(t.name)));
        LIST = main.concat([...by.values()].filter(t => !mk.has(norm(t.name))).sort((a, b) => a.name.localeCompare(b.name)));
        return LIST;
    }
    function town(name) {
        const k = norm(name); if (!k) return null;
        const L = towns(), al = ALIAS[k] || Object.keys(MAIN).find(n => norm(n) === k || norm(n.replace(/\(.*\)/, '')) === k);
        if (al) return L.find(t => t.name === al) || null;
        return L.find(t => norm(t.name) === k) || L.find(t => norm(t.name).startsWith(k) && k.length >= 4) || L.find(t => k.startsWith(norm(t.name)) && norm(t.name).length >= 5) || null;
    }
    /** Nearest listed place to a point (degrees); null when it is more than `maxKm` away. */
    function nearest(lon, lat, maxKm) {
        let best = null, bd = Infinity;
        for (const [name, lo, la, zone] of ZONES()) { const dx = (lo - lon) * 110 * Math.cos(lat * Math.PI / 180), dy = (la - lat) * 111, d = Math.hypot(dx, dy); if (d < bd) { bd = d; best = { name, lon: lo, lat: la, zone, ag: ZONE_AG[zone], km: Math.round(d) }; } }
        return best && bd <= (maxKm || 60) ? best : null;
    }

    // ── cover: ES EN 1992-1-1 4.4.1, Table 4.4N (structural class S4, 50 years) ──
    const CMIN_DUR = [[10, 10, 10, 15, 20, 25, 30], [10, 10, 15, 20, 25, 30, 35], [10, 10, 20, 25, 30, 35, 40], [10, 15, 25, 30, 35, 40, 45], [15, 20, 30, 35, 40, 45, 50], [20, 25, 35, 40, 45, 50, 55]];
    const EXP_COL = { X0: 0, XC1: 1, XC2: 2, XC3: 2, XC4: 3, XD1: 4, XD2: 5, XD3: 6 }, STRONG = { X0: 30, XC1: 30, XC2: 35, XC3: 35, XC4: 40, XD1: 40, XD2: 40, XD3: 45 };
    const EXPOSURE = { X0: 'no risk of corrosion', XC1: 'dry or permanently wet (inside buildings)', XC2: 'wet, rarely dry (foundations)', XC3: 'moderate humidity (sheltered outside)', XC4: 'cyclic wet and dry (exposed outside)', XD1: 'chlorides, moderate humidity', XD2: 'chlorides, wet', XD3: 'chlorides, cyclic wet and dry' };
    function cover(exp, member, dia, fck, blinding) {
        let sc = 4; if (member === 'slab' || member === 'wall') sc--; if (fck >= STRONG[exp]) sc--; sc = Math.max(1, sc);
        const cminDur = CMIN_DUR[sc - 1][EXP_COL[exp]], cmin = Math.max(dia, cminDur, 10);
        let cnom = Math.ceil((cmin + 10) / 5) * 5; if (member === 'footing') cnom = Math.max(cnom, blinding === false ? 75 : 40);
        return { cnom, cmin, cminDur, cls: 'S' + sc };
    }
    /** Design anchorage and lap of a fully stressed straight bar (mm), ES EN 1992-1-1 8.4, 8.7, with αct = 0.85. */
    function anchorage(dia, fck, fyk, goodBond) {
        const fctm = fck <= 50 ? 0.3 * Math.pow(fck, 2 / 3) : 2.12 * Math.log(1 + (fck + 8) / 10), fctd = 0.85 * 0.7 * fctm / 1.5;
        const fbd = 2.25 * (goodBond === false ? 0.7 : 1) * fctd, lbd = Math.ceil(dia / 4 * (fyk / 1.15) / fbd / 10) * 10;
        return { fbd: +fbd.toFixed(2), lbd, lap: Math.ceil(1.5 * lbd / 50) * 50 };
    }

    const STRUCT = [
        ['ES-0', 'Load combination', 'Ultimate: 1.35 Gk + 1.5 Qk (unfavourable), 1.0 Gk where favourable; accompanying variable actions × ψ0. Serviceability factors 1.0', 'ES EN 1990 6.4.3.2 (6.10), Table A1.2(B)', 'code'],
        ['ES-0', 'ψ factors (ψ0 / ψ1 / ψ2)', 'A residential and B office 0.7 / 0.5 / 0.3 · C assembly and D shopping 0.7 / 0.7 / 0.6 · E storage 1.0 / 0.9 / 0.8 · H roofs 0 · wind 0.6 / 0.2 / 0', 'ES EN 1990 Table A1.1', 'code'],
        ['ES-0', 'Seismic combination', 'Gk + AEd + ψ2 Qk; partial factors 1.0', 'ES EN 1990 6.4.3.4 (6.12b), Table A1.3', 'code'],
        ['ES-0', 'Design working life', 'Buildings 50 years (category 4); monumental buildings 100 years', 'ES EN 1990 Table 2.1', 'code'],
        ['ES-2', 'Material factors', 'Concrete γc = 1.5, steel γs = 1.15 (accidental 1.2 / 1.0); αcc = 0.85 and αct = 0.85 – the Ethiopian notes recommend 0.85 where the EN recommends 1.0', 'ES EN 1992-1-1 Table 2.1N, 3.1.6', 'code'],
        ['ES-2', 'Reinforcement', 'Ribbed weldable bars, fyk 400 to 600 MPa, ductility class A, B or C. Grade 300 is outside the code', 'ES EN 1992-1-1 3.2.2(3)P, Annex C', 'code'],
        ['ES-2', 'Nominal cover', 'cnom = cmin + 10 mm; cmin = larger of bar diameter and Table 4.4N (S4: XC1 15, XC2/XC3 25, XC4 30, XD1 35 mm; slabs one class lower). Cast on blinding at least 40 mm, against soil 75 mm. The cover is stated on the drawings', 'ES EN 1992-1-1 4.4.1, Tables 4.3N, 4.4N, 4.4.1.3(4)', 'code'],
        ['ES-2', 'Bending', 'Rectangular stress block; x/d at most 0.45 without redistribution; As,min = 0.26 fctm/fyk × b d, not below 0.0013 b d; As,max 4 % outside laps', 'ES EN 1992-1-1 3.1.7, 5.5(4), 9.2.1.1', 'code'],
        ['ES-2', 'Shear', 'VRd,c with CRd,c = 0.18/γc and vmin = 0.035 k^1.5 √fck; links by the variable strut method, 1 ≤ cot θ ≤ 2.5; minimum links ρw = 0.08 √fck / fyk; spacing at most 0.75 d', 'ES EN 1992-1-1 6.2.2, 6.2.3, 9.2.2', 'code'],
        ['ES-2', 'Deflection', 'Span / effective depth by expression (7.16) with K = 1.0 simply supported, 1.3 end span, 1.5 interior span, 1.2 flat slab, 0.4 cantilever; limits span/250 and span/500', 'ES EN 1992-1-1 7.4.1, 7.4.2, Table 7.4N', 'code'],
        ['ES-2', 'Anchorage and laps', 'fbd = 2.25 η1 η2 fctd with fctd = 0.85 × 0.7 fctm / 1.5; lap = α6 × anchorage, α6 = 1.5 when all bars are lapped at one section; lap at least 15 Ø and 200 mm', 'ES EN 1992-1-1 8.4.2–8.4.4, 8.7.3, Table 8.3', 'code'],
        ['ES-2', 'Bar spacing and bends', 'Clear spacing at least the bar diameter, aggregate + 5 mm and 20 mm; mandrel 4 Ø up to Ø16, 7 Ø above', 'ES EN 1992-1-1 8.2(2), Table 8.1N', 'code'],
        ['ES-2', 'Slabs', 'Main bars at most 3 h or 400 mm apart (2 h or 250 mm at maximum moment); secondary steel at least 20 % of the main steel, at most 3.5 h or 450 mm', 'ES EN 1992-1-1 9.3.1.1', 'code'],
        ['ES-2', 'Columns', 'Bars at least Ø8 (Ø12 in practice), one in each corner; As between 0.10 NEd/fyd or 0.2 % and 4 %; links at least Ø6 and Ø/4, at most 20 Ø, the least dimension and 400 mm apart, × 0.6 near beams and at laps', 'ES EN 1992-1-1 9.5.2, 9.5.3', 'code'],
        ['ES-2', 'Walls and footings', 'Walls: vertical steel 0.2 % to 4 %, horizontal at least 25 % of it and 0.1 %, spacing at most 3 t and 400 mm. Footings and tie beams: bars at least Ø8', 'ES EN 1992-1-1 9.6, 9.8', 'code'],
        ['ES-7', 'Bearing', 'The design load is checked on the effective foundation area (B − 2e); eccentricity beyond one third of the width needs special precautions. No overstress is given for earthquake or wind', 'ES EN 1997-1 6.5.2, 6.5.4, Annex D', 'code'],
        ['ES-7', 'Allowable pressure', 'Entered from the soil report (default 200 kPa). The code gives a presumed bearing chart for rock only', 'ES EN 1997-1 6.5.2.4, Annex G', 'assumed'],
        ['ES-7', 'Settlement', 'Framed buildings: relative rotation about 1/500, total settlement of isolated footings up to 50 mm', 'ES EN 1997-1 Annex H', 'code'],
        ['ES-7', 'Design approach', 'The Ethiopian text does not choose design approach 1, 2 or 3; footings are sized on characteristic loads against the allowable pressure of the soil report', 'ES EN 1997-1 2.4.7.3.4; ES EN 1990 A1.3.1(5)', 'practice'],
        ['ES-8', 'Seismic zones', 'Zone 0 none · 1 0.04 g · 2 0.07 g · 3 0.10 g · 4 0.15 g · 5 0.20 g (475-year return period, rock). Towns in Table D2: Addis Ababa 3, Adama 4, Hawassa 4, Mekele 4, Dire Dawa 3, Dessie 3, Semera 5, Jimma 1, Bahir Dar 0, Gondar 0', 'ES EN 1998-1 Annex D, Tables D1, D2', 'code'],
        ['ES-8', 'Importance', 'γI = 0.8 class I (minor) · 1.0 class II (ordinary) · 1.2 class III (schools, assembly) · 1.4 class IV (hospitals, fire stations)', 'ES EN 1998-1 4.2.5, Table 4.3', 'code'],
        ['ES-8', 'Seismicity level', 'ag up to 0.04 g: very low, the earthquake rules need not be applied. Up to 0.08 g: low, ductility class low (q ≤ 1.5) allowed. Above: DCM or DCH', 'ES EN 1998-1 3.2.1(4), (5), 5.3', 'code'],
        ['ES-8', 'Ground types and spectrum', 'Type 1 spectrum, S / TB / TC / TD: A 1.0 / 0.15 / 0.4 / 2.0 · B 1.2 / 0.15 / 0.5 / 2.0 · C 1.15 / 0.20 / 0.6 / 2.0 · D 1.35 / 0.20 / 0.8 / 2.0 · E 1.4 / 0.15 / 0.5 / 2.0; lower bound 0.2 ag. The code does not choose between Type 1 and Type 2', 'ES EN 1998-1 3.2.2.2, Table 3.2, 3.2.2.5', 'practice'],
        ['ES-8', 'Lateral force method', 'T1 = Ct H^0.75 (Ct 0.075 RC frames, 0.05 walls and others); λ = 0.85 when T1 ≤ 2 TC and more than two storeys; accidental eccentricity 5 %; seismic mass Gk + φ ψ2 Qk with φ 0.8 on floors and 1.0 on the roof', 'ES EN 1998-1 4.3.3.2, 4.3.2, 4.2.4 Table 4.2', 'code'],
        ['ES-8', 'Behaviour factor', 'DCM: frames and coupled walls 3.0 αu/α1, uncoupled walls 3.0 × kw with kw = (1 + α0)/3 between 0.5 and 1', 'ES EN 1998-1 5.2.2.2, Table 5.1', 'code'],
        ['ES-8', 'Drift', 'Storey drift × ν at most 0.5 % of the storey height with brittle partitions (0.75 % ductile, 1 % none); ν = 0.5 for importance I–II, 0.4 for III–IV', 'ES EN 1998-1 4.4.3.2', 'code'],
        ['ES-8', 'DCM beams', 'Critical length = beam depth; links there at most h/4, 24 link Ø, 225 mm and 8 bar Ø, the first within 50 mm of the column; tension steel at least 0.5 fctm/fyk', 'ES EN 1998-1 5.4.3.1.2', 'code'],
        ['ES-8', 'DCM columns', 'Steel 1 % to 4 % with a bar between the corners on every face; critical length the larger of the column size, clear height / 6 and 450 mm; links there at most b0/2, 175 mm and 8 bar Ø; bars restrained every 200 mm; concrete at least C16/20', 'ES EN 1998-1 5.4.3.2, 5.4.1.1', 'code'],
        ['ES-8', 'DCM walls', 'Web at least 150 mm and storey height / 20; boundary elements at least 200 mm thick with 0.5 % steel; normalised axial load at most 0.4; design shear 1.5 × the analysis shear', 'ES EN 1998-1 5.4.3.4, 5.4.2.4', 'code'],
        ['ES-8', 'Tie beams', 'Footings tied both ways: section at least 250 × 400 mm (500 mm deep from four storeys), 0.4 % steel top and bottom; axial force ζ (ag/g) S NEd from ES EN 1998-5, which is not among the codes read', 'ES EN 1998-1 5.8.2', 'code']
    ].map(([code, topic, rule, src, status]) => ({ trade: 'st', code, topic, rule, src, status }));

    function basis() {
        const M = global.MepDesign || (typeof require !== 'undefined' ? null : null);
        const mep = M ? M.BASIS.map(b => Object.assign({ code: b.trade === 'el' ? 'ES-10' : b.trade === 'sn' ? 'ES-9' : 'ES-11' }, b)) : [];
        return STRUCT.concat(mep);
    }

    const EsCodes = { CODES, ZONE_AG, EXPOSURE, STRUCT, towns, town, nearest, cover, anchorage, basis };

    // ── reference panel ──────────────────────────────────────────────────
    const UI = () => global.UI;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const EsCodesUI = {
        el: null, tab: 'codes', q: '', calc: { exp: 'XC1', member: 'beam', dia: 16, fck: 25, fyk: 500, blinding: true, town: 'Addis Ababa' },
        start(engine, tab) { if (tab) this.tab = tab; this.open(); },
        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'es-codes-panel'; document.body.appendChild(el); this.el = el;
                el.addEventListener('click', e => { const t = e.target.closest('[data-tab],[data-act]'); if (!t) return; if (t.dataset.act === 'close') return this.close(); if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); } });
                el.addEventListener('input', e => { const t = e.target; if (t.dataset.q !== undefined) { this.q = t.value; this.renderBody(true); } if (t.dataset.c) { this.calc[t.dataset.c] = t.type === 'checkbox' ? t.checked : t.type === 'number' ? +t.value : t.value; this.renderBody(true); } });
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },
        render() {
            const tabs = [['codes', 'Codes'], ['st', 'Structural'], ['el', 'Electrical'], ['sn', 'Plumbing'], ['vent', 'Ventilation'], ['zone', 'Seismic zone'], ['calc', 'Cover & laps']];
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${UI().icon('x', 18)}</button>
                <div class="to-title"><b>Ethiopian building codes</b><small>ESEN 2015 – what the design and drafting tools apply</small></div></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body"></div>`;
            this.renderBody(false);
        },
        renderBody(keepFocus) {
            const bd = this.el.querySelector('.to-body'), act = keepFocus && document.activeElement, key = act && (act.dataset.q !== undefined ? 'q' : act.dataset.c ? 'c:' + act.dataset.c : ''), pos = act && act.selectionStart;
            bd.innerHTML = this['tab_' + (['st', 'el', 'sn', 'vent'].includes(this.tab) ? 'rules' : this.tab)]();
            if (key) { const n = key === 'q' ? bd.querySelector('[data-q]') : bd.querySelector('[data-c="' + key.slice(2) + '"]'); if (n) { n.focus(); try { if (pos !== null && pos !== undefined && n.setSelectionRange) n.setSelectionRange(pos, pos); } catch (e) { /* number inputs */ } } }
        },
        tab_codes() {
            return `<div class="to-note" style="margin-top:0">These are the compulsory Ethiopian Standards the tools follow. The Ethiopian texts keep the Eurocode notes with their recommended values and have no separate National Annex, so the recommended values are used. Every rule is marked <span class="fb-lv ok">From the code</span>, <span class="fb-lv check">General practice</span> (the code is silent, or its table is an image in the copy read) or <span class="fb-lv low">Assumed – check</span>.</div>
                <table class="to-tbl md">${CODES.map(c => `<tr><td><b>${c.id}</b><small class="to-sub">${c.ces}${c.en ? ' · ' + c.en : ''}</small></td><td>${esc(c.title)}<small class="to-sub">${esc(c.use)}</small></td></tr>`).join('')}</table>
                <div class="to-note">Not among the codes read: ES EN 1991 (loads and wind), ES EN 1998-5 (foundations in earthquakes), ES EN 1993 (steel), the fire and building-planning codes. Their values in the tools are Eurocode values or your own entries. Generated designs are drafts for a licensed engineer to check.</div>`;
        },
        tab_rules() {
            const ST = { code: ['ok', 'From the code'], practice: ['check', 'General practice'], assumed: ['low', 'Assumed – check'] }, q = this.q.trim().toLowerCase();
            const rows = basis().filter(b => b.trade === this.tab && (!q || (b.topic + ' ' + b.rule + ' ' + b.src).toLowerCase().includes(q)));
            return `<input class="input" data-q placeholder="Search the rules" value="${esc(this.q)}" style="width:100%;margin-bottom:8px">
                ${rows.length ? `<table class="to-tbl md">${rows.map(b => `<tr><td><b>${esc(b.topic)}</b><small class="to-sub">${esc(b.code)} · <span class="fb-lv ${ST[b.status][0]}">${ST[b.status][1]}</span></small></td><td>${esc(b.rule)}<small class="to-sub">${esc(b.src)}</small></td></tr>`).join('')}</table>` : '<div class="to-note">No rule matches.</div>'}`;
        },
        tab_zone() {
            const q = this.q.trim(), k = norm(q), L = towns().filter(t => !k || norm(t.name).includes(k)).slice(0, 80);
            const cnt = [0, 0, 0, 0, 0, 0]; towns().forEach(t => cnt[t.zone]++);
            return `<div class="to-note" style="margin-top:0">ES EN 1998-1:2015 Annex D. Table D1: zone → bedrock acceleration ratio a<sub>gR</sub>/g for a 475-year return period. Table D2 lists ${towns().length} towns and woredas. Multiply by the importance factor (0.8 / 1.0 / 1.2 / 1.4).</div>
                <table class="to-tbl md"><tr><th>Zone</th>${ZONE_AG.map((a, i) => `<th>${i}</th>`).join('')}</tr><tr><td>a<sub>gR</sub> / g</td>${ZONE_AG.map(a => `<td class="num">${a}</td>`).join('')}</tr><tr><td>Places listed</td>${cnt.map(n => `<td class="num">${n}</td>`).join('')}</tr></table>
                <input class="input" data-q placeholder="Search a town" value="${esc(this.q)}" style="width:100%;margin:8px 0">
                <table class="to-tbl md"><tr><th>Town / woreda</th><th>Zone</th><th>a<sub>gR</sub></th><th>Seismicity</th><th>Lon E, Lat N</th></tr>${L.map(t => `<tr><td><b>${esc(t.name)}</b>${t.doubt ? '<small class="to-sub">name or zone doubtful in the code table – check the map</small>' : ''}</td><td class="num">${t.zone}</td><td class="num">${t.ag} g</td><td>${t.ag <= 0.04 ? 'very low' : t.ag <= 0.08 ? 'low' : 'DCM needed'}</td><td class="num">${t.lon}, ${t.lat}</td></tr>`).join('')}</table>
                ${L.length === 80 ? '<div class="to-note">First 80 shown – type more letters.</div>' : ''}`;
        },
        tab_calc() {
            const c = this.calc, cv = cover(c.exp, c.member, +c.dia || 12, +c.fck || 25, c.blinding), an = anchorage(+c.dia || 12, +c.fck || 25, +c.fyk || 500, true), anP = anchorage(+c.dia || 12, +c.fck || 25, +c.fyk || 500, false);
            const sel = (k, opts) => `<select class="input" data-c="${k}">${opts.map(([v, t]) => `<option value="${v}"${String(c[k]) === String(v) ? ' selected' : ''}>${esc(t)}</option>`).join('')}</select>`;
            const all = ['slab', 'beam', 'column', 'footing'].map(m => `<td class="num">${cover(c.exp, m, m === 'slab' ? 12 : +c.dia || 16, +c.fck || 25, c.blinding).cnom}</td>`).join('');
            return `<div class="sd-grid">
                    <label>Exposure class${sel('exp', Object.entries(EXPOSURE).map(([k, t]) => [k, k + ' – ' + t]))}</label>
                    <label>Member${sel('member', [['slab', 'Slab'], ['beam', 'Beam'], ['column', 'Column'], ['wall', 'Wall'], ['footing', 'Footing']])}</label>
                    <label>Bar Ø (mm)<input class="input" type="number" data-c="dia" value="${esc(c.dia)}"></label>
                    <label>Concrete fck (MPa)<input class="input" type="number" data-c="fck" value="${esc(c.fck)}"></label>
                    <label>Steel fyk (MPa)<input class="input" type="number" data-c="fyk" value="${esc(c.fyk)}"></label>
                </div>
                <label class="sd-check"><input type="checkbox" data-c="blinding"${c.blinding ? ' checked' : ''}> Footing cast on blinding concrete</label>
                <div class="to-cards"><div class="to-card"><small>Nominal cover</small><b>${cv.cnom} mm</b><span>cmin ${cv.cmin} + 10 · class ${cv.cls}</span></div>
                    <div class="to-card"><small>Anchorage Ø${esc(c.dia)}</small><b>${an.lbd} mm</b><span>${Math.round(an.lbd / (+c.dia || 12))} Ø · top bars ${anP.lbd}</span></div>
                    <div class="to-card"><small>Lap Ø${esc(c.dia)}</small><b>${an.lap} mm</b><span>${Math.round(an.lap / (+c.dia || 12))} Ø · top bars ${anP.lap}</span></div></div>
                <table class="to-tbl md"><tr><th>${esc(c.exp)}</th><th>Slab</th><th>Beam</th><th>Column</th><th>Footing</th></tr><tr><td>Nominal cover, mm</td>${all}</tr></table>
                ${(+c.fyk < 400 || +c.fyk > 600) ? '<div class="to-note warn">⚠ fyk is outside the 400–600 MPa range of ES EN 1992-1-1 (3.2.2(3)P).</div>' : ''}
                <div class="to-note">Cover: ES EN 1992-1-1 4.4.1 – c<sub>nom</sub> = c<sub>min</sub> + 10 mm, c<sub>min</sub> the larger of the bar diameter and Table 4.4N for structural class S4 (one class lower for slabs and for strong concrete). Anchorage and lap: 8.4 and 8.7 for a fully stressed straight bar with α<sub>ct</sub> = 0.85 (f<sub>bd</sub> = ${an.fbd} MPa), all bars lapped at one section (α<sub>6</sub> = 1.5); "top bars" are in poor bond conditions.</div>`;
        }
    };

    global.EsCodes = EsCodes; global.EsCodesUI = EsCodesUI;
    if (typeof module !== 'undefined') module.exports = EsCodes;
})(typeof window !== 'undefined' ? window : globalThis);
