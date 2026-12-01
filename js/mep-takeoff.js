/**
 * Sanitary and electrical take-off (MEP) – reads the service drawings and builds a BOQ in the
 * layout Ethiopian QS offices use (sanitary: fixtures / water supply / waste water / external;
 * electrical: boards / feeder cables / light points / switches / socket points / sockets /
 * fittings / earthing / manholes / data & TV).
 *
 *  1. Every symbol (block) is classified from, in this order: what the user chose before for
 *     that block name, the drawing's own LEGEND (text written right of a legend symbol), the
 *     block name, the layer name and finally the symbol's shape.
 *  2. Symbols are given to the plan whose title is below them; the title says which floors the
 *     plan stands for (GROUND, TYPICAL THIRD TO FIFTH, 1st-4th …). Plans drawn twice for the same
 *     floor (lighting + socket plan, water supply + waste water plan) are not added: for every
 *     floor and item the larger count is taken.
 *  3. Pipes are measured on the service layers inside each plan, sized from the nearest Ø label
 *     (passed along connected pipe runs), plus risers / stacks over the building height and drops
 *     to each fixture.
 *  4. Board schedules (SDB …, 5x6, 32 A) give the boards, breakers and feeder cables.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);
    const Arch = global.ArchTakeoff || (typeof require !== 'undefined' ? require('./arch-takeoff.js') : null);
    const STD = () => global.DrawingStd || (typeof window === 'undefined' && typeof require !== 'undefined' && !global.__noStd ? (() => { try { return require('./drawing-std.js'); } catch (e) { return null; } })() : null);

    const DEFAULTS = {
        units: 'auto', storey: 0,
        // electrical
        lightsPerCircuit: 10, socketsPerCircuit: 8, feederExtra: 10, mainCable: 15, earthLen: 15,
        // sanitary
        dropWS: 1.0, dropWW: 0.6, wastePct: 5
    };

    // ── Categories ────────────────────────────────────────────────────────
    const EL_CATS = {
        L_CEIL: 'Ceiling light point (bulb / LED)', L_WALL: 'Wall bracket light', L_FLUO: 'Fluorescent / LED tube fitting, single',
        L_FLUO2: 'Fluorescent / LED tube fitting, double', L_DOWN: 'Downlight / spot light', L_CHAND: 'Chandelier / decorative fitting',
        L_OUT: 'Outdoor / flood light', L_EMERG: 'Emergency / exit light',
        SW_1: 'Single switch (one gang)', SW_2: 'Double switch (two gang)', SW_2W: 'Two-way switch', SW_INT: 'Intermediate switch',
        SO_1: 'Socket outlet 10–16 A, single', SO_2: 'Socket outlet 10–16 A, double', SO_20: 'Socket outlet 20 A (water heater / cooker)', SO_3P: 'Three-phase / industrial socket',
        TV: 'TV outlet', TEL: 'Telephone outlet', DATA: 'Data outlet (RJ-45)', BELL: 'Bell with push button',
        DB: 'Distribution board', FAN: 'Ceiling fan', ISO: 'Isolator / cooker control unit', JB: 'Junction box',
        CIRC: 'Circuit / home-run tag (not counted)', IGNORE: 'Not electrical (not counted)', UNK: 'Unknown – choose'
    };
    const SN_CATS = {
        WC: 'Water closet (WC)', HB: 'Hand wash basin', KS: 'Kitchen sink', SH: 'Shower', BT: 'Bath tub', UR: 'Urinal', BD: 'Bidet',
        WH: 'Water heater', FD: 'Floor drain', GV: 'Gate valve', CV: 'Check (non-return) valve', VC: 'Vent cap', MH: 'Manhole / inspection chamber',
        WM: 'Water meter', DP: 'Down pipe', IGNORE: 'Not sanitary (not counted)', UNK: 'Unknown – choose'
    };
    const LIGHTS = ['L_CEIL', 'L_WALL', 'L_FLUO', 'L_FLUO2', 'L_DOWN', 'L_CHAND', 'L_OUT', 'L_EMERG'];
    const SOCKETS = ['SO_1', 'SO_2', 'SO_20', 'SO_3P'];
    const FIXTURES = ['WC', 'HB', 'KS', 'SH', 'BT', 'UR', 'BD', 'WH'];

    // ordered rules: first match wins (text = legend description, block name or layer)
    const EL_RULES = [
        [/two[ -]?way|2[ -]?way|\b2w\b|twsw|change ?over/, 'SW_2W'],
        [/intermed/, 'SW_INT'],
        [/double[ -]?(pole )?switch|two[ -]?gang|2[ -]?gang|double[ -]?gang|dbsw|\bdsw\b|sw\s*\(?2\)?$/, 'SW_2'],
        [/switch|snsw|^sw\b|\bsw\d?\b|^s\d?w/, 'SW_1'],
        [/water ?heater|\bheater|cooker|stove|20\s*a\b|25\s*a\b|oven|skt\s*2[05]/, 'SO_20'],
        [/3[ -]?ph|three[ -]?phase|industrial|cee\b|32\s*a\b/, 'SO_3P'],
        [/double socket|twin socket|duplex|double outlet|2[ -]?gang socket|socket.*double/, 'SO_2'],
        [/\btv\b|^tv|tv[-_ ]|television|coax|antenna|satell/, 'TV'],
        [/data|rj ?45|cat ?[56]|network|computer/, 'DATA'],
        [/tele|phone|\btel\b|^tel|rj ?11/, 'TEL'],
        [/socket|soket|soucate|outlet|skt|power ?point|receptacle|\bso\d?\b/, 'SO_1'],      // SKT, SSKT: a block named for a socket is one, whatever layer it was drawn on
        [/bell|chime|\bpb\b|^pb$|push ?button/, 'BELL'],
        [/distrib|\bdb\b|^db|\bmdb\b|\bsdb\b|panel ?board|consumer unit|^board|\bboard\b|^e-panel/, 'DB'],
        [/emerg|exit/, 'L_EMERG'],
        [/wall ?mount|bracket|wall ?light|wall ?lamp|\bwl\b|^wl$/, 'L_WALL'],
        [/double (fl|flor|fluor)|2\s*x\s*(18|36|58)|twin (tube|fluor)|double tube/, 'L_FLUO2'],
        [/(?!compact)(fluor|florescent|flor|tube|\bt[58]\b|36 ?w|58 ?w|18 ?w|batten)/, 'L_FLUO'],
        [/down ?light|spot|recess/, 'L_DOWN'],
        [/chandel|pendant|decorat/, 'L_CHAND'],
        [/flood|outdoor|street|garden|bollard|post ?light|pole light|security light/, 'L_OUT'],
        [/light|lamp|luminair|bulb|incandesc|ltp|\bled\b|cfl|fitting|lum\b|^lp$|lighting point|ceiling/, 'L_CEIL'],
        [/\bfan\b|^fan/, 'FAN'],
        [/isolat|control unit/, 'ISO'],
        [/junction|terminal box|telebox|\bjb\b/, 'JB'],
        [/riser|going out|coming in|home ?run|arrow|circuit/, 'CIRC']
    ];
    const SN_RULES = [
        [/\bwc\b|^wc|wc[-_ \d]|w\.c\b|toilet|closet|wclos|^clos|commode|\btoto\b|squat|pan\b/, 'WC'],
        [/urinal/, 'UR'],
        [/bidet/, 'BD'],
        [/bath ?tub|bathtub|\btub\b/, 'BT'],
        [/shower|^sh\b|\bsh\b|shwr|tray/, 'SH'],
        [/kitchen|k\.s\b|\bks\b|^ks|sink(?! - oval)|double bowl/, 'KS'],
        [/basin|\bhb\b|^hb|h\.b\b|lavab|lavator|wash ?hand|whb|hwb|sink - oval|vanity|hand ?wash/, 'HB'],
        [/heater|boiler|geyser|\biwh\b|^wh\b|\bw\.h\b/, 'WH'],
        [/floor ?drain|\bfd\b|^fd|f\.d\b|gully|_m_fd/, 'FD'],
        [/check|non.?return|\bcv\b/, 'CV'],
        [/valve|\bgv\b|^gv/, 'GV'],
        [/vent ?cap|\bvc\b/, 'VC'],
        [/man ?hole|\bmh\b|^mh|inspection/, 'MH'],
        [/meter|\bwm\b/, 'WM'],
        [/down ?pipe|\bdp\b|^dp\d*$/, 'DP']
    ];
    const NOT_EL = /tree|plant|car\b|^car|people|person|man\b|chair|table|sofa|bed\b|^bed|desk|door|window|wardrobe|toilet|basin|sink|shower|bath|faucet|stair|column|^col|hatch|north|grid|axis|title|frame|border|logo|arrow ?north|section|elev|level|dim/;
    const NOT_SN = /tree|plant|car\b|^car|people|person|chair|table|sofa|bed\b|^bed|desk|door|window|wardrobe|stair|column|hatch|north|grid|axis|title|frame|border|logo|faucet|tap|mixer|stove|fridge|refrig|oven|dish/;
    const EL_LAYER = /^e[-_ ]|^el[-_ ]|elec|light|lite|lumin|sock|power|switch|\btel|^tv|e-tv|data|bell|wiring|cable|circuit|fixture? el/;
    const WIRE_LAYER = /wir|cable|circuit|conduit|-line\b|_line\b|e-line|power-line|light-line|socket-line|tv ?line|cond/;

    // pipe systems by layer name
    function pipeSystem(layer, again) {
        const l = String(layer || '').toLowerCase();
        if (/leader|text|txt|dim|riser fix|indicator|anno|tag|label|hatch|symbol|fix(ture)?s?$|floor drain|_m_fd|f\.d|manhol|man hole|septic|tank|arrow|level/.test(l)) return null;
        if (/vent/.test(l)) return 'vent';
        if (/hot/.test(l)) return 'hot';
        if (/\brain|storm|roof ?drain|down ?pipe|\bdp\b|sn dp/.test(l)) return 'rain';
        if (/waste|wast|west|soil|sewer|sewage|drain|\bww\b|u\.?p\.?v\.?c|sanitary line/.test(l)) return 'ww';
        if (/cold|water ?supp|supply|\bws\b|ppr|g\.?s\.? pipe|water ?layer|^water$|^cold|potable|hdpe/.test(l)) return 'ws';
        // layer names of other languages and standard codes (EAU FROIDE, ABWASSER, P-SANR, DCW …)
        const S = STD(), en = !again && S ? S.term(l, 'pipe') : '';
        return en ? pipeSystem(en, true) : null;
    }
    const SYS_NAME = { ws: 'Cold water supply', hot: 'Hot water supply', ww: 'Waste / soil water', vent: 'Vent pipe', rain: 'Rain water / down pipe' };
    const SYS_DEFAULT = { ws: 20, hot: 20, ww: 50, vent: 50, rain: 110 };

    // ── helpers ───────────────────────────────────────────────────────────
    const round2 = v => Math.round((+v || 0) * 100) / 100;
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    function distToSeg(p, a, b) {
        const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
        let t = L2 ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2 : 0; t = Math.max(0, Math.min(1, t));
        return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
    }
    function classify(text, rules) {
        const s = String(text || '').toLowerCase().replace(/\s+/g, ' ').trim(); if (!s) return null;
        for (const [rx, c] of rules) if (rx.test(s)) return c;
        // names of other languages and standards (Steckdose, interrupteur, inodoro, GFCI …)
        const S = STD(), en = S ? S.term(s) : '';
        if (en) for (const [rx, c] of rules) if (rx.test(en)) return c;
        return null;
    }
    const cleanT = t => { const s = String(t || '').replace(/%%c/gi, 'Ø').replace(/[øΦφ⌀]/g, 'Ø').trim(), S = STD(); return S ? S.pipe(s) : s; };   // DN25, 3/4" → Ø25, Ø20
    const titleCx = t => t.x + 0.55 * t.h * t.t.length / 2;

    // ── floors from a plan title ──────────────────────────────────────────
    const ORD = { BASEMENT: -1, 'SEMI-BASEMENT': -1, 'SEMI BASEMENT': -1, GROUND: 0, GRUOND: 0, GROUN: 0, MEZZANINE: 0.5, FIRST: 1, SECOND: 2, THIRD: 3, FOURTH: 4, FIFTH: 5, SIXTH: 6, SIX: 6, SEVENTH: 7, EIGHTH: 8, NINTH: 9, TENTH: 10, ELEVENTH: 11, TWELFTH: 12, TERRACE: 99, ROOF: 99 };
    function floorSet(title) {
        const s = String(title).toUpperCase().replace(/SCALE.*$|S\s*\.\s*C\s*\.?\s*1\s*:.*$|SC\.?\s*1\s*[:.].*$|\(\s*SCALE[^)]*\)/g, ' ').replace(/TIPICAL/g, 'TYPICAL');
        const m = /\(\s*[X×]\s*(\d+)\s*\)|\b(\d+)\s*(?:FLOORS|STOREYS|TIMES)\b/.exec(s);
        const toks = [];
        const re = /\b(SEMI[- ]BASEMENT|BASEMENT|GROUND|GRUOND|GROUN|MEZZANINE|FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH|SIX|SEVENTH|EIGHTH|NINTH|TENTH|ELEVENTH|TWELFTH|TERRACE|ROOF)\b|\b(\d{1,2})\s*(?:ST|ND|RD|TH|RT)\b/g;
        let q; while ((q = re.exec(s))) toks.push({ v: q[1] ? ORD[q[1].replace(/\s+/, ' ')] : +q[2], at: q.index, end: re.lastIndex });
        if (!toks.length) return m ? { set: null, n: +(m[1] || m[2]), how: 'from title' } : { set: null, n: 1, how: '' };
        const set = new Set();
        for (let i = 0; i < toks.length; i++) {
            set.add(toks[i].v);
            if (i + 1 < toks.length) {
                const between = s.slice(toks[i].end, toks[i + 1].at);
                if (/^\s*(-|–|TO|THRU|THROUGH)\s*$/.test(between.replace(/FLOORS?/g, '')) && toks[i + 1].v > toks[i].v && toks[i + 1].v - toks[i].v < 40) for (let f = Math.ceil(toks[i].v); f < toks[i + 1].v; f++) set.add(f);
            }
        }
        const arr = [...set].sort((a, b) => a - b);
        return { set: arr, n: arr.length, how: arr.length > 1 ? arr.length + ' floors (' + arr.map(fName).join(', ') + ')' : '' };
    }
    function fName(v) { return v === -1 ? 'B' : v === 0 ? 'G' : v === 0.5 ? 'M' : v === 99 ? 'T' : String(v); }

    const VIEW_RX = /\b(PLAN|LAYOUT|DIAGRAM|DIYAGRAM|SCHEDULE|LEGENDS?|DETAIL|SECTION|ELEVATION|ISOMETRIC|SCHEMATIC|NOTES?)\b/i;
    function planKind(t, trade) {
        const s = t.toUpperCase();
        if (/\bSITE\b/.test(s)) return 'site';
        if (/RISER|DIAGRAM|DIYAGRAM|SCHEDULE|DETAIL|SECTION|ELEVATION|ISOMETRIC|SCHEMATIC|LEGEND|BAR |SEPTIC|KEY PLAN|LOCATION/.test(s)) return null;
        if (!/PLAN|LAYOUT/.test(s) || s.length > 120) return null;
        if (/FOUNDATION|FOOTING|COLUMN|BEAM|SLAB|FRAMING|REINFORCEMENT|FURNITURE|CEILING/.test(s)) return null;
        if (trade === 'el') {
            if (/FIRE ALARM|SPEAKER|CCTV/.test(s)) return 'other';
            const L = /LIGHT/.test(s), P = /SOCKET|POWER/.test(s), T = /\bTV\b|TELE|\bTEL\b|DATA|BELL/.test(s), I = /INSTALLATION|ELECTRICAL/.test(s);
            if (L && !P) return 'light';
            if (P && !L) return T ? 'socket' : 'socket';
            if (T && !I && !L && !P) return 'tele';
            return 'all';
        }
        const W = /WATER\s*SUPP|SUPPLAY|SUPPLY|W\.\s*S\b/.test(s), D = /WASTE|WAST\b|WEST\b|SEWER|SOIL|DRAIN|DISPOSAL|W\.\s*W\b/.test(s);
        if (W && !D) return 'ws';
        if (D && !W) return 'ww';
        return 'all';
    }

    // ── geometry of one symbol instance ────────────────────────────────────
    function symGeo(g, I, k) {
        let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, n = 0;
        for (let i = I.segFrom; i < I.segTo; i++) { const s = g.segs[i]; for (const p of [s.a, s.b]) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; } n++; }
        if (!n) return null;
        const arcs = g.arcs.slice(I.arcFrom, I.arcTo);
        const w = (x1 - x0) * k, h = (y1 - y0) * k;
        // straight pieces (segments not belonging to arcs)
        const inArc = new Set(); for (const a of arcs) for (let i = a.segFrom; i < a.segTo; i++) inArc.add(i);
        const lines = []; for (let i = I.segFrom; i < I.segTo; i++) if (!inArc.has(i)) lines.push(g.segs[i]);
        // an X: two straight diagonal pieces that cross near the middle
        let hasX = false; const c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
        const diag = lines.filter(s => { const a = Math.abs(Math.atan2(s.b.y - s.a.y, s.b.x - s.a.x) * 180 / Math.PI) % 180; return (a > 25 && a < 65) || (a > 115 && a < 155); });
        for (let i = 0; i < diag.length && !hasX; i++) for (let j = i + 1; j < diag.length; j++) { const ip = Core.segIntersect(diag[i].a, diag[i].b, diag[j].a, diag[j].b); if (ip) { hasX = true; break; } }
        const full = arcs.filter(a => a.sweep > 300).length, half = arcs.filter(a => a.sweep > 150 && a.sweep < 210).length;
        return { w, h, lines: lines.length, arcs: arcs.length, full, half, hasX, c };
    }
    /** Shape signature of a symbol (size in 5 cm steps, pieces) – a symbol taught once is known again under another block name. */
    function sigOf(f) {
        if (!f) return '';
        const big = Math.max(f.w, f.h), small = Math.min(f.w, f.h);
        if (big < 0.05 || big > 2.5 || f.lines + f.arcs < 2) return '';
        return [Math.round(big * 20), Math.round(small * 20), f.lines, f.arcs, f.full, f.half, f.hasX ? 1 : 0].join('.');
    }
    function geoClassEl(f) {
        if (!f) return null;
        const big = Math.max(f.w, f.h), small = Math.min(f.w, f.h);
        if (big < 0.05 || big > 2.5) return null;
        if (big >= 0.45 && big <= 1.6 && small > 0.04 && big / Math.max(small, 1e-6) > 2.8 && f.lines >= 4) return 'L_FLUO';
        if (f.hasX && big <= 0.9 && small > 0.1) return 'L_CEIL';
        if (f.arcs >= 4 && f.lines >= 4 && big <= 0.6) return big / Math.max(small, 1e-6) < 1.3 ? 'L_CEIL' : 'SW_1';
        if (f.half >= 1 && !f.full && f.arcs <= 3 && big < 0.6) return 'SO_1';
        return null;
    }

    // ── 1. read the drawing ────────────────────────────────────────────────
    function analyse(d, opts) {
        opts = Object.assign({}, DEFAULTS, opts || {});
        const trade = opts.trade === 'sn' ? 'sn' : 'el';
        const g = Arch.flatten(d);
        g.imp = STD() ? STD().unitsOf(d) : null;
        g.fileUnits = d.header && d.header.insunits;
        const U = Arch.detectUnits(g, (opts.units && opts.units !== 'auto' ? opts.units : (d.header && d.header.fcUnits) || opts.units));
        // service symbols are 0.1–0.6 m across: when the door-leaf / dimension guess makes them 10× too big or small, trust the symbols
        if (!opts.units || opts.units === 'auto') {
            const sz = [];
            for (const I of g.inserts) { if (I.segTo <= I.segFrom) continue; const lay = String(I.layer).toLowerCase(); if (trade === 'el' ? !EL_LAYER.test(lay) : !/sn|sanit|fixt|valve/.test(lay)) continue; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; for (let i = I.segFrom; i < I.segTo; i++) { const q = g.segs[i]; x0 = Math.min(x0, q.a.x, q.b.x); x1 = Math.max(x1, q.a.x, q.b.x); y0 = Math.min(y0, q.a.y, q.b.y); y1 = Math.max(y1, q.a.y, q.b.y); } const m = Math.max(x1 - x0, y1 - y0); if (m > 0) sz.push(m); }
            if (sz.length >= 15) {
                sz.sort((a2, b2) => a2 - b2); const med = sz[Math.floor(sz.length / 2)] * U.k;
                if (med > 0.9 && med < 9) Object.assign(U, { k: U.k / 10, name: U.k === 0.01 ? 'mm' : U.k === 1 ? 'dm' : U.name, how: 'symbol sizes (≈' + Math.round(med * 100) + ' mm)' });
                else if (med > 0.009 && med < 0.06) Object.assign(U, { k: U.k * 10, name: U.k === 0.001 ? 'cm' : U.k === 0.01 ? 'dm' : U.name, how: 'symbol sizes' });
            }
        }
        const k = U.k;
        const texts = g.texts.filter(t => !t.inBlock || /^\s*(Ø|%%c|DN\s?\d)/i.test(t.t)).map(t => Object.assign({}, t, { t: cleanT(t.t) }));
        const issues = [];

        // view titles and plans
        const views = texts.filter(t => VIEW_RX.test(t.t) && t.t.length < 120 && t.h * k > 0.08);
        const plans = [];
        for (const v of views) {
            const kind = planKind(v.t, trade);
            if (!kind) continue;
            plans.push({ title: v.t.replace(/\s*(SCALE|S\s*\.\s*C|SC\.?)\s*\.?\s*1\s*[:.]\s*\d+.*$/i, '').replace(/\s*\(\s*scale[^)]*\)\s*/i, ' ').trim(), kind, src: v, cx: titleCx(v), y: v.y, syms: [], on: true });
        }
        const vlist = views.map(v => ({ v, cx: titleCx(v), y: v.y }));
        const maxUp = 60 / k, maxSide = 35 / k;
        const ownerOf = p => {
            let best = null, bd = Infinity;
            for (const v of vlist) { const dy = p.y - v.y, dx = Math.abs(p.x - v.cx); if (dy <= 0 || dy > maxUp || dx > maxSide) continue; const sc = dy + dx * 1.5; if (sc < bd) { bd = sc; best = v; } }
            return best ? plans.find(pl => pl.src === best.v) || null : null;
        };

        // symbols
        const legendTitles = texts.filter(t => /^\s*(LEGENDS?|SYMBOLS?|KEY)\s*:?\s*$/i.test(t.t));
        const rules = trade === 'el' ? EL_RULES : SN_RULES, notRx = trade === 'el' ? NOT_EL : NOT_SN;
        const KW = trade === 'el' ? /switch|socket|outlet|light|lamp|fluor|flor|bulb|led|spot|chandel|bracket|ceiling|fan|bell|push|\btv\b|tele|phone|data|rj|distrib|board|\bdb\b|panel|isolat|heater|cooker|stove|emerg|exit|flood|junction/i : /wc|w\.c|closet|toilet|basin|lavat|sink|shower|bath|urinal|bidet|floor ?drain|valve|vent|manhole|meter|heater|down ?pipe|gully/i;
        const byName = {};
        g.inserts.forEach((I, idx) => {
            if (I.segTo <= I.segFrom) return;
            const f = symGeo(g, I, k); if (!f) return;
            const p = f.c;
            const rec = byName[I.name] || (byName[I.name] = { key: I.name, layer: I.layer, n: 0, inst: [], geo: f, legend: null });
            rec.inst.push({ x: p.x, y: p.y, idx, size: Math.max(f.w, f.h) / k, layer: I.layer });
        });
        // legend descriptions: every key-word text near a LEGEND title belongs to the nearest symbol on its left (same row)
        const ttxt = texts.filter(t => t.t.length > 2 && t.t.length < 110 && KW.test(t.t));
        const allInst = []; for (const rec of Object.values(byName)) for (const s of rec.inst) allInst.push({ rec, s });
        for (const t of ttxt) {
            const nearLegend = legendTitles.some(L => t.h >= L.h * 0.25 && t.x > L.x - L.h * 8 && t.x < L.x + L.h * 40 && t.y < L.y + L.h && t.y > L.y - L.h * 50);
            if (!nearLegend) continue;
            let best = null;
            for (const it of allInst) {
                const s = it.s, dy = Math.abs(t.y + t.h * 0.4 - s.y), dx = t.x - s.x;
                if (dy > Math.max(s.size * 0.7, t.h * 1.3) || dx < 0 || dx > Math.max(s.size * 4, t.h * 14)) continue;
                const sc = dx / t.h + dy / t.h * 3; if (!best || sc < best.sc) best = { sc, it };
            }
            if (!best) continue;
            best.it.s.legendInst = true;
            const rec = best.it.rec;
            if (!rec.legend || best.sc < rec.legend.sc) rec.legend = { sc: best.sc, t: t.t, at: { x: best.it.s.x, y: best.it.s.y } };
        }
        const saved = opts.map || {}, savedSig = opts.sigMap || {};
        const symbols = [];
        const nameRules = trade === 'el' ? rules.filter(r => r[1] !== 'SO_20').concat([[/water ?heater|\bheater|20\s*a\b/, 'SO_20']]) : rules;
        const nested = (name, depth, acc) => { const bl = d.blocks && d.blocks[name]; if (!bl || depth > 3) return acc; for (const e of bl.entities || []) if (e.type === 'INSERT') { acc.push(e.name); nested(e.name, depth + 1, acc); } return acc; };
        const furnLayer = /fur|furn|fixture|equip|sanit|plumb|kitchen/i;
        const bare = n => String(n).replace(/^A\$C[0-9A-F]+$/i, '');
        for (const rec of Object.values(byName)) {
            let cat = null, how = '';
            const nm = bare(rec.key);
            const size = Math.max(rec.geo.w, rec.geo.h);
            if (saved[rec.key]) { cat = saved[rec.key]; how = 'your choice'; }
            if (!cat && rec.legend) { cat = classify(rec.legend.t, rules); if (cat) how = 'legend: “' + rec.legend.t + '”'; }
            const skipName = trade === 'el' && furnLayer.test(rec.layer);
            const foreign = STD() ? STD().term(nm) : '';       // 'tablero', 'tableau' … must not be dropped as furniture ('table')
            if (!cat && nm && !skipName && (foreign || !notRx.test(nm.toLowerCase()))) { cat = classify(nm, nameRules); if (cat) how = foreign ? 'block name (' + foreign + ')' : 'block name'; }
            if (!cat && !skipName) {
                const inner = nested(rec.key, 0, []).filter(n => !notRx.test(bare(n).toLowerCase()));
                const ic = inner.map(n => classify(bare(n), nameRules)).filter(Boolean);
                if (trade === 'el' && ic.filter(c => LIGHTS.includes(c)).length >= 3) { cat = 'L_CHAND'; how = 'group of ' + ic.length + ' lights'; }
                else if (ic.length) { cat = ic[0]; how = 'contains block “' + inner.find(n => classify(bare(n), nameRules)) + '”'; }
            }
            if (!cat && savedSig[sigOf(rec.geo)] && !notRx.test(nm.toLowerCase())) { cat = savedSig[sigOf(rec.geo)]; how = 'same shape as a symbol you named before'; }
            if (!cat && trade === 'el' && EL_LAYER.test(rec.layer.toLowerCase()) && !furnLayer.test(rec.layer)) {
                const lc = size <= 0.75 ? classify(rec.layer.replace(/^e[-_ ]/i, ''), rules.filter(r => r[1] !== 'CIRC')) : null;
                const gc = geoClassEl(rec.geo);
                if (WIRE_LAYER.test(rec.layer.toLowerCase())) { cat = 'CIRC'; how = 'mark on wiring layer ' + rec.layer; }
                else if (size > 0.6 && !gc) { cat = 'CIRC'; how = 'large mark on layer ' + rec.layer + ' (arrow / circuit tag)'; }
                else if (gc && (!lc || lc === gc || (LIGHTS.includes(gc) && LIGHTS.includes(lc)))) { cat = gc; how = 'shape on layer ' + rec.layer; }
                else if (lc && !/light/i.test(rec.layer)) { cat = lc; how = 'layer ' + rec.layer; }
                else if (gc) { cat = gc; how = 'shape'; }
                else { cat = 'UNK'; how = 'on layer ' + rec.layer; }
            }
            if (!cat && trade === 'el' && !/wall|door|win|col|axis|grid|furn|fur\b|fur\.|^fur|dim|hatch|stair|rail|tree|plant|car|text|anno|border|title|frame|level|sxn|gls/i.test(rec.layer) && !notRx.test(nm.toLowerCase())) {
                const gc = geoClassEl(rec.geo);
                if (gc === 'L_FLUO' && rec.geo.hasX && !/fixt|fire|mob|^sn|green|wal|furn|equip|sanit/i.test(rec.layer) && rec.inst.length >= 3) { cat = gc; how = 'shape (layer ' + rec.layer + ')'; }
            }
            if (!cat && trade === 'sn' && /sn|sanit|fixt|fd|valve|manhol/i.test(rec.layer) && !/leader|dim/i.test(rec.layer)) { cat = classify(rec.layer, rules); if (cat) how = 'layer ' + rec.layer; }
            if (!cat && trade === 'sn' && size >= 0.3 && size <= 1.0 && !notRx.test(nm.toLowerCase()) && !/bed|sofa|chair|table|door|win|wall|stair|col|dim|hatch|tree|car/i.test(rec.layer + ' ' + nm)) { cat = 'UNK'; how = 'fixture-sized block – choose what it is'; }
            if (!cat) continue;
            symbols.push({ key: rec.key, sig: sigOf(rec.geo), layer: rec.layer, cat, how, legend: rec.legend ? rec.legend.t : '', geo: rec.geo, inst: rec.inst, n: 0, auto: saved[rec.key] ? null : cat });
        }

        // Sanitary fixtures drawn as the architect's own blocks (named '2', '6', 'yuio' ...): told apart by size and proportion,
        // and accepted only where they stand beside fixtures of another kind, as in a bathroom - a chair or a small table of
        // the same size stands alone or among its own kind.
        // (not on a drawing this app generated: there the architect's fixtures are only the grey background under the app's own symbols)
        if (trade === 'sn' && !(d.header && d.header.fcGenerated)) {
            const shape = f => {
                const L = Math.max(f.w, f.h), S = Math.min(f.w, f.h), r = L / Math.max(S, 1e-6);
                if (L >= 0.66 && L <= 1.0 && r <= 1.15 && f.hasX) return 'SH';                          // shower tray: square, 70 to 100, with its falls drawn as a cross (a plain square is a column or a duct)
                if (L >= 0.6 && L <= 0.85 && r >= 1.3 && r <= 1.9 && S >= 0.33) return 'WC';    // pan and cistern: about 70 x 40
                if (L >= 0.4 && L < 0.66 && r < 1.3 && S >= 0.3) return 'HB';                   // basin: about 55 x 45
                if (L >= 0.8 && L <= 1.0 && r >= 1.6 && S >= 0.4) return 'KS';                  // sink
                return null;
            };
            const NAME = { SH: 'shower tray', WC: 'water closet', HB: 'hand wash basin', KS: 'sink' };
            const cand = symbols.filter(q => q.cat === 'UNK' && /fixture-sized/.test(q.how)).map(q => ({ q, c: shape(q.geo) })).filter(o => o.c);
            for (const o of cand) {
                const beside = o.q.inst.filter(i => cand.some(v => v.c !== o.c && v.q.inst.some(j => Math.hypot(i.x - j.x, i.y - j.y) * k <= 4))).length;      // within one toilet block
                if (beside >= Math.max(2, o.q.inst.length * 0.3)) { o.q.cat = o.c; if (o.q.auto) o.q.auto = o.c; o.q.how = 'size and shape of a ' + NAME[o.c] + ', beside other fixtures'; }
            }
        }

        // place the symbol instances on the plans
        const roomTxt = trade === 'sn' ? texts.filter(t => t.t.length < 40 && /KITCHEN|TOILET|BATH|W\.?\s?C\b|SHOWER|LAUNDRY|WASH/i.test(t.t)) : [];
        for (const sy of symbols) for (const s of sy.inst) {
            if (s.legendInst) continue;
            const pl = ownerOf(s); s.plan = pl; if (!pl) continue;
            const it = { sym: sy, x: s.x, y: s.y };
            if (trade === 'sn' && sy.cat === 'HB' && !/hand|hb|whb|hwb|lav/i.test(sy.key)) { let best = null, bd = 4 / k; for (const t of roomTxt) { const dd = Math.hypot(t.x - s.x, t.y - s.y); if (dd < bd) { bd = dd; best = t; } } if (best && /KITCHEN/i.test(best.t)) it.alt = 'KS'; }
            pl.syms.push(it);
        }

        // sanitary text tags (WC, HB, FD …) and water heaters written as text
        const tags = [];
        if (trade === 'sn') {
            for (const t of texts) {
                const s = t.t.trim();
                let m;
                if ((m = /^(\d{2,3})\s*(L|LT|LIT|LITRE|LITER)S?\.?\s*(W\.?H|IWH|WATER HEATER|HEATER|E\.?W\.?H)\b/i.exec(s)) || /^(I\.?W\.?H|E\.?W\.?H)$/i.test(s)) { tags.push({ cat: 'WH', cap: m ? +m[1] : null, x: t.x, y: t.y, t: s }); continue; }
                const c = /^(WC|HB|H\.B|WHB|HWB|LAV|SH|KS|K\.S|FD|F\.D|UR|BD|BT|VC|MH|GV|WM|DP)\s*\d*$/i.exec(s);
                if (c) tags.push({ cat: classify(c[1].replace('.', ''), SN_RULES) || c[1].toUpperCase(), x: t.x, y: t.y, t: s });
            }
            for (const tg of tags) { const pl = ownerOf(tg); if (pl) (pl.tags = pl.tags || []).push(tg); }
        }

        // floors per plan, plan boxes from their symbols (and title)
        for (const p of plans) {
            const fl = floorSet(p.title);
            p.floorSet = fl.set; p.floors = fl.n; p.floorsHow = fl.how;
            p.unsure = !fl.set && /TYPICAL/i.test(p.title);
            const blk = /BLOCK\s*([A-Z0-9]+)/i.exec(p.title); p.block = blk ? blk[1].toUpperCase() : '';
            const pts = p.syms.map(s => s).concat(p.tags || []);
            if (pts.length) {
                let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
                for (const q of pts) { x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); }
                const pad = 2 / k; p.box = { minX: x0 - pad, minY: Math.min(y0 - pad, p.src.y), maxX: x1 + pad, maxY: y1 + pad };
            } else p.box = { minX: p.cx - 10 / k, maxX: p.cx + 10 / k, minY: p.src.y, maxY: p.src.y + 15 / k };
        }
        // keep plans that have something on them; drop duplicate titles (same text, overlapping)
        let kept = plans.filter(p => p.syms.length || (p.tags && p.tags.length) || trade === 'sn');
        kept.sort((a, b) => b.syms.length - a.syms.length);
        const out = [];
        for (const p of kept) { if (out.some(q => q.title.toUpperCase() === p.title.toUpperCase() && !(q.box.maxX < p.box.minX || q.box.minX > p.box.maxX || q.box.maxY < p.box.minY || q.box.minY > p.box.maxY))) continue; out.push(p); }
        out.sort((a, b) => a.src.x - b.src.x || b.src.y - a.src.y);

        const storeyRead = levelsStorey(texts);
        const storey = opts.storey > 0 ? opts.storey : (storeyRead || 3.0);
        const res = { kind: 'mep', trade, units: U, opts: Object.assign({}, opts, { storey }), storeyFrom: opts.storey > 0 ? 'entered' : storeyRead ? 'level marks' : 'assumed', plans: out, symbols, issues, legendTitles: legendTitles.length };

        if (trade === 'sn') measurePipes(g, res, texts);
        else { measureWires(g, res); res.boards = boardSchedule(texts, k); res.earth = earthInfo(texts); }
        if (trade === 'sn') res.ext = externalSn(texts, res);

        if (!out.length) issues.push('No ' + (trade === 'el' ? 'electrical' : 'sanitary') + ' floor plan titles were found in Model space (e.g. GROUND FLOOR ELECTRICAL INSTALLATION PLAN / GROUND FLOOR WATER SUPPLY INSTALLATION PLAN). Plans placed only on layout sheets are not read yet.');
        for (const p of out) if (p.unsure) issues.push('“' + p.title + '” is a typical floor but the title does not say which floors – enter the number of floors in Settings');
        const unk = symbols.filter(s => s.cat === 'UNK' && s.inst.some(i => i.plan));
        if (unk.length) issues.push(unk.length + ' symbol type(s) on the electrical layers could not be identified – open the Symbols tab and choose what each one is');
        if (trade === 'el') for (const p of out) if (p.kind === 'socket' && !p.syms.some(x => SOCKETS.includes(x.sym.cat))) issues.push('“' + p.title + '” has no socket symbols that are blocks – sockets drawn as loose lines cannot be counted; enter them in the BOQ');
        if (trade === 'el') for (const p of out) if ((p.kind === 'light' || p.kind === 'all') && p.syms.length > 5 && !p.syms.some(x => LIGHTS.includes(x.sym.cat))) issues.push('“' + p.title + '” has no light symbols recognised – check the Symbols tab');
        if (!legendTitles.length) issues.push('No LEGEND found – symbols were identified from their names, layers and shapes only; check the Symbols tab');
        compute(res);
        return res;
    }

    function levelsStorey(texts) {
        const lv = [];
        for (const t of texts) { const m = /^[±+]?\s*(\d{1,2}[.,]\d{2})\s*(m)?$/.exec(t.t.trim()); if (m) { const v = +m[1].replace(',', '.'); if (v > 0 && v < 60) lv.push(v); } }
        const u = [...new Set(lv.map(v => Math.round(v * 100) / 100))].sort((a, b) => a - b);
        const diffs = []; for (let i = 1; i < u.length; i++) { const dd = u[i] - u[i - 1]; if (dd >= 2.6 && dd <= 4.5) diffs.push(Math.round(dd * 100) / 100); }
        if (diffs.length < 2) return null;
        const c = {}; diffs.forEach(v => { c[v] = (c[v] || 0) + 1; });
        const best = Object.entries(c).sort((a, b) => b[1] - a[1])[0];
        return best[1] >= 2 ? +best[0] : null;
    }

    // ── 2a. electrical wiring runs (informative) ─────────────────────────────
    function measureWires(g, res) {
        const k = res.units.k;
        for (const p of res.plans) {
            p.wire = 0;
            for (const s of g.segs) {
                if (s.ins >= 0 || !WIRE_LAYER.test(String(s.layer).toLowerCase())) continue;
                if (s.a.x < p.box.minX || s.a.x > p.box.maxX || s.a.y < p.box.minY || s.a.y > p.box.maxY) continue;
                p.wire += dist(s.a, s.b) * k;
            }
        }
    }

    // board schedules: rows naming a board (SDB / DB / MDB) with a cable size (5x6, 3x2.5 mm²) and a current (32 A)
    function boardSchedule(texts, k) {
        const boards = [], rows = [];
        const names = texts.filter(t => /^(M?S?D\.?B|L\.?P\.?P|M\.?D\.?B|FDB|PDB)[\s.\-_]*[A-Z0-9 ._\-/]{0,14}$/i.test(t.t.trim()) && t.t.length < 22);
        for (const nm of names) {
            const row = texts.filter(t => t !== nm && Math.abs(t.y - nm.y) < nm.h * 0.8 && t.x > nm.x && t.x - nm.x < nm.h * 80);
            const cable = row.map(t => /^(\d)\s*[xX×]\s*(\d+(?:[.,]\d+)?)\s*(mm2|mm²|sq\.?\s*mm)?$/.exec(t.t.trim())).find(Boolean);
            const amp = row.map(t => /^(\d{1,3})\s*A?$/.exec(t.t.trim())).find(m => m && +m[1] >= 6 && +m[1] <= 630);
            if (!cable) continue;
            const key = nm.t.trim().toUpperCase().replace(/\s+/g, ' ');
            if (rows.some(r => r.name === key)) continue;
            rows.push({ name: key, cores: +cable[1], size: +cable[2].replace(',', '.'), amp: amp ? +amp[1] : null, at: { x: nm.x, y: nm.y } });
        }
        boards.push(...rows);
        return boards;
    }
    function earthInfo(texts) {
        let cond = null;
        for (const t of texts) { const m = /earth\w*\s*conductor[^0-9]*(?:1\s*[xX]\s*)?(\d{1,2})\s*(sq|mm)/i.exec(t.t); if (m) { cond = +m[1]; break; } }
        return { conductor: cond || 16 };
    }

    // ── 2b. sanitary pipes ─────────────────────────────────────────────────
    function measurePipes(g, res, texts) {
        const k = res.units.k;
        const sizes = texts.map(t => { const m = /Ø\s*(\d{2,3})(?:\s*\/\s*(\d{2,3}))?/.exec(t.t); return m ? { x: t.x + t.h * 0.3 * t.t.length / 2, y: t.y + t.h / 2, d: +m[1], d2: m[2] ? +m[2] : null, t: t.t } : null; }).filter(Boolean)
            .filter(s => s.d >= 12 && s.d <= 315);
        const segsBySys = {};
        for (let i = 0; i < g.segs.length; i++) { const s = g.segs[i]; if (s.ins >= 0) continue; const sys = pipeSystem(s.layer); if (!sys) continue; (segsBySys[sys] = segsBySys[sys] || []).push(s); }
        res.pipeLayers = {};
        for (const [sys, L] of Object.entries(segsBySys)) for (const s of L) res.pipeLayers[s.layer] = sys;
        const reach = 2.5 / k, tol = 0.05 / k;
        for (const p of res.plans) {
            p.pipes = {}; p.pipeSegs = [];
            if (p.kind === 'site') continue;
            const inB = q => q.x >= p.box.minX && q.x <= p.box.maxX && q.y >= p.box.minY && q.y <= p.box.maxY;
            const labs = sizes.filter(inB);
            for (const [sys, L] of Object.entries(segsBySys)) {
                if (p.kind === 'ws' && (sys === 'ww' || sys === 'vent' || sys === 'rain')) continue;
                if (p.kind === 'ww' && (sys === 'ws' || sys === 'hot')) continue;
                const segs = L.filter(s => inB(s.a) && inB(s.b));
                if (!segs.length) continue;
                // size from the nearest label, then passed along connected pieces
                const sz = segs.map(s => { const ml = /(?:^|[-_ ])(?:DN?|Ø)\s?(\d{2,3})$/i.exec(s.layer); if (ml) return +ml[1];      // size written in the layer name (SN-COLD-WATER-D20)
                    let best = null, bd = reach; for (const l of labs) { const dd = distToSeg(l, s.a, s.b); if (dd < bd) { bd = dd; best = l; } } return best ? pickSize(best, sys) : null; });
                const key = q => Math.round(q.x / tol) + ',' + Math.round(q.y / tol);
                const at = new Map(); segs.forEach((s, i) => { for (const q of [s.a, s.b]) { const kk = key(q); if (!at.has(kk)) at.set(kk, []); at.get(kk).push(i); } });
                let changed = true, guard = 0;
                while (changed && guard++ < 200) {
                    changed = false;
                    segs.forEach((s, i) => { if (sz[i]) return; for (const q of [s.a, s.b]) for (const j of at.get(key(q)) || []) if (sz[j]) { sz[i] = sz[j]; changed = true; return; } });
                }
                segs.forEach((s, i) => {
                    const d = sz[i] || SYS_DEFAULT[sys];
                    const len = dist(s.a, s.b) * k;
                    const kk = sys + '|' + d;
                    p.pipes[kk] = (p.pipes[kk] || 0) + len;
                    if (!sz[i]) p.pipes[sys + '|?'] = (p.pipes[sys + '|?'] || 0) + len;
                    p.pipeSegs.push({ a: s.a, b: s.b, sys, d });
                });
            }
            // floor drains drawn as loose lines on their own layer
            {
                const fd = g.segs.filter(sg => sg.ins < 0 && /floor ?drain|_m_fd|f\.d\b|\bfd\b/i.test(sg.layer) && inB(sg.a));
                const cell = 0.35 / k, cl = new Map();
                for (const sg of fd) { const kk = Math.round(sg.a.x / cell) + ',' + Math.round(sg.a.y / cell); if (!cl.has(kk)) cl.set(kk, 0); cl.set(kk, cl.get(kk) + 1); }
                // merge neighbouring cells
                const seen = new Set(); let n = 0;
                for (const kk of cl.keys()) { if (seen.has(kk)) continue; n++; const st = [kk]; while (st.length) { const c = st.pop(); if (seen.has(c)) continue; seen.add(c); const [cx, cy] = c.split(',').map(Number); for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) { const nk = (cx + dx) + ',' + (cy + dy); if (cl.has(nk) && !seen.has(nk)) st.push(nk); } } }
                p.looseFD = n;
            }
            // risers / stacks written on the plan (W1, W2 … S1, S2 …)
            p.risers = [...new Set(texts.filter(t => inB(t) && /^(W|S|WS|SW|SS|VS|R)\s*-?\s*\d{1,2}$/i.test(t.t.trim())).map(t => t.t.trim().toUpperCase().replace(/[\s-]/g, '')))];
        }
    }
    function pickSize(l, sys) {
        if (l.d2) return (sys === 'ww' || sys === 'vent' || sys === 'rain') ? Math.max(l.d, l.d2) : Math.min(l.d, l.d2);
        // a supply label of 50/110 near a waste pipe is a drainage size and the other way round
        return l.d;
    }

    function externalSn(texts, res) {
        const ext = { septic: null, tanks: [], pumps: 0 };
        for (const t of texts) {
            const s = t.t;
            let m;
            if (/septic/i.test(s) && (m = /(\d{1,3}(?:[.,]\d+)?)\s*(m3|m³|cu\.?\s*m)/i.exec(s))) ext.septic = ext.septic || { vol: +m[1].replace(',', '.'), t: s };
            if (/tank/i.test(s) && !/septic/i.test(s) && (m = /(\d{1,3}(?:[.,]\d+)?)\s*(m3|m³|lit|liter|litre|lt|l)\b/i.exec(s))) { const v = /m/i.test(m[2]) ? +m[1].replace(',', '.') : +m[1].replace(',', '.') / 1000; if (v > 0.2 && v < 200 && !ext.tanks.some(x => Math.abs(x.x - t.x) < t.h * 20 && Math.abs(x.y - t.y) < t.h * 20)) ext.tanks.push({ vol: v, t: s, x: t.x, y: t.y }); }
        }
        if (!ext.septic && texts.some(t => /septic/i.test(t.t))) ext.septic = { vol: null, t: 'septic tank (size not read)' };
        return ext;
    }

    // ── 3. quantities ────────────────────────────────────────────────────────
    function catOf(res, sy) { return (res.userMap && res.userMap[sy.key]) || sy.cat; }

    /** Per floor (and block), the larger count of every category over the plans that show that floor. */
    function perFloor(res) {
        const floors = new Map();   // key → { label, n, counts: {cat: n}, plans:[] }
        res.plans.forEach((p, pi) => {
            if (!p.on || p.kind === 'site' || p.kind === 'other') return;
            const c = {};
            for (const s of p.syms) { let cat = catOf(res, s.sym); if (s.alt && cat === 'HB') cat = s.alt; if (!cat || cat === 'IGNORE' || cat === 'UNK' || cat === 'CIRC') continue; c[cat] = (c[cat] || 0) + 1; }
            if (res.trade === 'sn') {
                // text tags count only for categories no symbol shows on this plan
                const tagC = {}; for (const t of p.tags || []) tagC[t.cat] = (tagC[t.cat] || 0) + 1;
                for (const [cat, n] of Object.entries(tagC)) if (!c[cat]) c[cat] = n;
                if (!c.FD && p.looseFD) c.FD = p.looseFD;
                // basins inside a kitchen are kitchen sinks
            }
            p.counts = c;
            const set = p.floorSet && p.floorSet.length === p.floors ? p.floorSet : null;
            const keys = set ? set.map(f => (p.block || '') + '#' + f) : ['plan' + pi];
            const mult = set ? 1 : p.floors;
            for (const kk of keys) {
                if (!floors.has(kk)) floors.set(kk, { key: kk, n: mult, counts: {}, plans: [], label: set ? (p.block ? p.block + ' ' : '') + fName(+kk.split('#')[1]) : p.title });
                const F = floors.get(kk);
                F.n = Math.max(F.n, mult); F.plans.push(pi);
                for (const [cat, n] of Object.entries(c)) F.counts[cat] = Math.max(F.counts[cat] || 0, n);
            }
        });
        return [...floors.values()];
    }

    function compute(res) {
        const o = res.opts;
        const F = perFloor(res);
        res.floors = F;
        const tot = {};
        for (const f of F) for (const [cat, n] of Object.entries(f.counts)) tot[cat] = (tot[cat] || 0) + n * f.n;
        res.tot = tot;
        for (const sy of res.symbols) sy.n = 0;
        res.plans.forEach(p => { if (!p.on) return; for (const s of p.syms) s.sym.n += p.floors; });
        if (res.trade === 'el') computeEl(res, F, tot, o); else computeSn(res, F, tot, o);
        applyOverrides(res);
        return res;
    }
    function applyOverrides(res) {
        const over = res.over || {};
        for (const r of res.boq) { if (!r.unit) continue; const kk = r.desc + '|' + r.unit; r.calc = r.qty; if (over[kk] !== undefined) { r.qty = over[kk]; r.userQty = true; } else delete r.userQty; }
    }

    function computeEl(res, F, tot, o) {
        const q = {}; const used = new Set(); const t = c => { used.add(c); return tot[c] || 0; }; t.used = used;
        q.lights = LIGHTS.reduce((s, c) => s + t(c), 0);
        q.sockets = SOCKETS.reduce((s, c) => s + t(c), 0);
        // distribution boards: one per floor that shows a board (or one per floor), breakers from the points on the floor
        const groups = new Map();
        const nFloorsTotal = F.reduce((s, f) => s + f.n, 0);
        F.forEach(f => {
            const L = LIGHTS.reduce((s, c) => s + (f.counts[c] || 0), 0), S = (f.counts.SO_1 || 0) + (f.counts.SO_2 || 0), H = (f.counts.SO_20 || 0), P3 = f.counts.SO_3P || 0;
            if (!L && !S && !H) return;
            const nDb = Math.max(1, f.counts.DB || 0);
            const lc = Math.ceil(L / o.lightsPerCircuit / nDb), sc = Math.ceil(S / o.socketsPerCircuit / nDb), hc = Math.ceil(H / nDb);
            const ph3 = (lc + sc + hc) > 9 || P3 > 0;
            const comp = { main: ph3 ? 40 : 32, ph3, m10: lc, m16: sc, m20: hc, m3: P3 ? Math.ceil(P3 / nDb) : 0 };
            const key = JSON.stringify(comp);
            if (!groups.has(key)) groups.set(key, { comp, n: 0, floors: [] });
            const gr = groups.get(key); gr.n += nDb * f.n; gr.floors.push(f.label + (f.n > 1 ? ' ×' + f.n : ''));
        });
        q.dbGroups = [...groups.values()];
        q.sdb = q.dbGroups.reduce((s, gg) => s + gg.n, 0);
        // feeders: from the board schedule, else one 5x6 (or 3x6) per board
        const feeders = {};
        const sched = res.boards || [];
        let feederLen = 0;
        if (sched.length) {
            sched.forEach((b, i) => {
                if (/^M\.?D\.?B/.test(b.name)) return;
                const L = round2((i + 0.5) * o.storey + o.feederExtra);
                const kk = b.cores + 'x' + b.size; feeders[kk] = (feeders[kk] || 0) + L; feederLen += L;
            });
        } else {
            let lvl = 0;
            for (const gg of q.dbGroups) for (let i = 0; i < gg.n; i++) { const L = round2(lvl * o.storey + o.feederExtra); const kk = (gg.comp.ph3 ? 5 : 3) + 'x6'; feeders[kk] = (feeders[kk] || 0) + L; feederLen += L; lvl++; }
        }
        const main = sched.find(b => /^M\.?D\.?B/.test(b.name));
        q.mainCable = main ? main.cores + 'x' + main.size : (q.sdb > 3 ? '5x25' : '5x16');
        q.feeders = feeders; q.feederLen = feederLen;
        q.wire = res.plans.filter(p => p.on).reduce((s, p) => s + (p.wire || 0) * p.floors, 0);
        q.nFloors = nFloorsTotal;
        res.q = q;
        res.boq = buildBoqEl(res, q, t);
    }

    function computeSn(res, F, tot, o) {
        const q = {}; const used = new Set(); const t = c => { used.add(c); return tot[c] || 0; }; t.used = used;
        // pipes: per floor the larger of the plans showing it, × floors
        const pipeF = new Map();
        res.plans.forEach((p, pi) => {
            if (!p.on || !p.pipes) return;
            const set = p.floorSet && p.floorSet.length === p.floors ? p.floorSet : null;
            const keys = set ? set.map(f => (p.block || '') + '#' + f) : ['plan' + pi];
            const mult = set ? 1 : p.floors;
            for (const kk of keys) { if (!pipeF.has(kk)) pipeF.set(kk, { n: mult, pipes: {} }); const P = pipeF.get(kk); for (const [s, L] of Object.entries(p.pipes)) P.pipes[s] = Math.max(P.pipes[s] || 0, L); }
        });
        const pipes = {};
        for (const P of pipeF.values()) for (const [s, L] of Object.entries(P.pipes)) pipes[s] = (pipes[s] || 0) + L * P.n;
        // risers and stacks over the building height
        const nFl = Math.max(1, F.reduce((s, f) => s + f.n, 0));
        const H = nFl * o.storey + 1;
        const risers = new Set(); res.plans.forEach(p => { if (p.on) (p.risers || []).forEach(r => risers.add(r)); });
        const wR = [...risers].filter(r => /^W/.test(r)).length, sR = [...risers].filter(r => /^S/.test(r)).length;
        q.riserW = wR; q.riserS = sR; q.height = H;
        if (wR) pipes['ws|25'] = (pipes['ws|25'] || 0) + wR * H;
        if (sR) pipes['ww|110'] = (pipes['ww|110'] || 0) + sR * H;
        // drops / connections to the fixtures
        const fx = FIXTURES.filter(c => c !== 'WH').reduce((s, c) => s + t(c), 0);
        pipes['ws|20'] = (pipes['ws|20'] || 0) + fx * o.dropWS;
        pipes['ww|110'] = (pipes['ww|110'] || 0) + t('WC') * o.dropWW;
        pipes['ww|50'] = (pipes['ww|50'] || 0) + (t('HB') + t('KS') + t('SH') + t('BT') + t('UR') + t('BD') + t('FD')) * o.dropWW;
        // hot water to basins, sinks and showers where hot pipes were not drawn
        const hotDrawn = Object.keys(pipes).some(kk => /^hot\|/.test(kk));
        if (!hotDrawn && t('WH')) pipes['hot|20'] = (t('HB') + t('KS') + t('SH') + t('BT')) * (o.dropWS + 1.5);
        const f = 1 + (o.wastePct || 0) / 100;
        for (const kk of Object.keys(pipes)) if (!/\|\?$/.test(kk)) pipes[kk] = pipes[kk] * f;
        q.pipes = pipes;
        q.unsized = Object.entries(pipes).filter(([kk]) => /\|\?$/.test(kk)).reduce((s, [, v]) => s + v, 0);
        q.fixtures = fx;
        // water heaters: capacities written on the drawing
        const caps = {}; res.plans.forEach(p => { if (!p.on) return; for (const tg of p.tags || []) if (tg.cat === 'WH' && tg.cap) caps[tg.cap] = (caps[tg.cap] || 0) + p.floors; });
        q.whCap = Object.keys(caps).length ? +Object.entries(caps).sort((a, b) => b[1] - a[1])[0][0] : 50;
        res.q = q;
        res.boq = buildBoqSn(res, q, t);
    }

    // ── 4. BOQ (MESELECH / Ethiopian QS layout) ─────────────────────────────
    /** used: the symbol categories read (through t) since the last row – kept on the row so a BOQ line can be shown on the drawing */
    function boqWriter(head, flag, used) {
        const out = [{ head, mep: flag }]; let sec = 0, it = 0;
        return {
            out,
            sec(t) { sec++; it = 0; out.push({ head: sec + '. ' + t, mep: flag }); },
            row(desc, unit, qty, note) { it++; const cats = used ? [...used] : []; if (used) used.clear(); out.push({ no: sec + '.' + it, desc, unit, qty: qty === null ? null : round2(qty), note: note || '', mep: flag, cats: cats.length ? cats : undefined }); },
            sub(desc) { out.push({ desc, sub: true, mep: flag }); }
        };
    }

    function buildBoqEl(res, q, t) {
        t.used.clear(); const W = boqWriter('ELECTRICAL INSTALLATION', 'el', t.used);
        W.sec('Distribution Boards');
        W.row('Flush mounted main distribution board (MDB) in sheet steel enclosure with lockable door, bus bars, main MCB ' + (q.sdb > 3 ? '100' : '63') + ' A / 3 phase and one outgoing MCB per sub-board, all fixing and connecting accessories', 'No', q.sdb ? 1 : 0, 'one main board for the building');
        q.dbGroups.forEach((gg, i) => {
            t.used.clear(); t('DB');
            const c = gg.comp, parts = ['1 pc ' + c.main + 'A main MCB, ' + (c.ph3 ? '3' : '1') + ' phase'];
            if (c.m10) parts.push(c.m10 + ' pcs 10A MCB, 1 phase'); if (c.m16) parts.push(c.m16 + ' pcs 16A MCB, 1 phase'); if (c.m20) parts.push(c.m20 + ' pcs 20A MCB, 1 phase'); if (c.m3) parts.push(c.m3 + ' pcs 20A MCB, 3 phase');
            W.row((i ? 'Ditto' : 'Flush mounted sub-distribution board (SDB) in sheet steel enclosure with lockable door and bus bars') + ' consisting of: ' + parts.join('; '), 'No', gg.n, 'floors ' + gg.floors.join(', ') + ' – 1 lighting circuit per ' + res.opts.lightsPerCircuit + ' points, 1 socket circuit per ' + res.opts.socketsPerCircuit + ', 1 per 20 A outlet');
        });
        t.used.clear(); W.sec('Feeder Power Cables');
        W.sub('Multi-core power cable copper conductor, PVC/PVC, colour coded, in cable shaft and PVC conduits, connected and tested');
        W.row('(' + q.mainCable.replace('x', 'x') + ') mm² – main incoming cable, meter to MDB', 'ml', res.opts.mainCable, 'length assumed – check the site plan');
        Object.entries(q.feeders).sort().forEach(([s, L]) => W.row('(' + s + ') mm² – MDB to sub-boards', 'ml', L, (res.boards && res.boards.length ? 'sizes from the board schedule; ' : '') + 'riser height per floor + ' + res.opts.feederExtra + ' m'));
        W.row('PVC conduit of 50 mm diameter for feeder cables', 'ml', q.feederLen + res.opts.mainCable);
        W.sec('Light Points');
        t.used.clear(); LIGHTS.forEach(c => t(c));
        W.row('Flush mounted light points fed through PVC insulated conductors of 3x2.5mm² inside PVC conduits of 16mm diameter, including junction boxes with covers and insulating screw cap connectors, complete with all necessary materials', 'No', q.lights);
        W.sec('Extra Over Light Points for Flush Mounted Switches');
        W.row('Flush mounting single switch type Legrand or approved equivalent', 'No', t('SW_1'));
        W.row('Flush mounting double switch type Legrand or approved equivalent', 'No', t('SW_2'));
        W.row('Flush mounting two way switch type Legrand or approved equivalent', 'No', t('SW_2W'));
        if (t('SW_INT')) W.row('Flush mounting intermediate switch type Legrand or approved equivalent', 'No', t('SW_INT'));
        W.sec('Socket Outlet Points');
        W.row('Flush mounted socket outlet points fed through PVC insulated conductors of 3x2.5mm² inside PVC conduits of 16mm diameter, including junction boxes with covers and insulating screw cap connectors, complete with all necessary materials', 'No', t('SO_1') + t('SO_2'));
        if (t('SO_20')) W.row('Ditto but 20A socket outlet points fed through 3x4mm² conductors (water heater / cooker)', 'No', t('SO_20'));
        if (t('SO_3P')) W.row('Ditto but three-phase socket outlet points fed through 5x4mm² conductors', 'No', t('SO_3P'));
        W.sec('Flush Mounted Socket Outlets');
        W.row('Flush mounting single 10-16A/1P with earth, Legrand type or approved equivalent', 'No', t('SO_1'));
        if (t('SO_2')) W.row('Flush mounting double 10-16A/1P with earth, Legrand type or approved equivalent', 'No', t('SO_2'));
        if (t('SO_20')) W.row('Flush mounting single 20A/1P with earth, Legrand type or approved equivalent', 'No', t('SO_20'));
        if (t('SO_3P')) W.row('Three-phase socket outlet 16-32A/3P+N+E', 'No', t('SO_3P'));
        W.sec('Light Fittings and Lamps');
        W.sub('Connected and tested including lamps and accessories complete, as described in the lighting fittings schedule and shown on the drawings');
        const LF = { L_CEIL: 'Ceiling mounted light fitting with LED lamp', L_WALL: 'Wall bracket light fitting with LED lamp', L_FLUO: 'Fluorescent / LED tube fitting 1x36W (1x18W LED)', L_FLUO2: 'Fluorescent / LED tube fitting 2x36W (2x18W LED)', L_DOWN: 'Recessed downlight / spot light', L_CHAND: 'Chandelier / decorative pendant fitting', L_OUT: 'Outdoor / flood light fitting, weatherproof', L_EMERG: 'Emergency / exit light fitting with battery' };
        for (const c of LIGHTS) if (t(c)) W.row(LF[c], 'No', t(c));
        if (t('FAN')) W.row('Ceiling fan complete with regulator', 'No', t('FAN'));
        if (t('BELL')) W.row('Electric bell complete with push button', 'No', t('BELL'));
        W.sec('Low Voltage System Earth');
        W.row('16x2400mm copper clad earth rod', 'No', 1);
        W.row('1x' + (res.earth ? res.earth.conductor : 16) + ' sq mm bare copper earth conductor from MDB earth terminal to earth rods in PVC pipe 50mm diameter', 'ml', res.opts.earthLen, 'length assumed – check the site plan');
        W.sec('Manhole');
        W.row('Manhole in bricks with concrete base internally 700x700x700mm, removable reinforced concrete cover with lifting hole (earthing pit)', 'No', 1);
        W.sec('Data / Telecom and TV Points');
        const dt = t('TEL') + t('DATA');
        W.row('Data / telephone point fed through cat6 cable inside PVC conduit of 19mm diameter, including junction boxes, for flush mounting', 'No', dt);
        W.row('Data / telephone socket outlet (RJ-45 / RJ-11) flush mounting (Legrand mosaic range)', 'No', dt);
        W.row('TV point fed through coaxial cable in PVC conduit of 19mm diameter, including junction boxes and TV outlet, for flush mounting', 'No', t('TV'));
        return W.out;
    }

    function buildBoqSn(res, q, t) {
        t.used.clear(); const W = boqWriter('SANITARY INSTALLATION', 'sn', t.used);
        W.sec('SANITARY EQUIPMENT (FIXTURES)');
        W.sub('All fixtures and accessories subject to approval based on samples, catalogues and brochures presented by the contractor');
        W.row('Supply and fix hand wash basin with pedestal, white vitreous china, complete with chrome plated faucet, chain, plug, P-trap and all accessories – 500 x 405 mm', 'No', t('HB'));
        W.row('Supply and fix low flush water closet, white vitreous china, with low flush cistern, universal mechanism and float valve, plastic seat and cover and all accessories', 'No', t('WC'));
        W.row('Supply and fix toilet paper holder, white vitreous china with chrome plated roller – 200 x 200 mm', 'No', t('WC'), 'one per WC');
        W.row('Supply and fix soap holder, white vitreous china – 200 x 200 mm', 'No', t('HB') + t('SH'), 'one per basin and shower');
        W.row('Supply and fix crystal glass mirror with copper back protection and chrome plated clips – 500 x 400 mm', 'No', t('HB'), 'one per basin');
        W.row('Supply and fix shower unit with chrome plated shower head, mixing valve, smell trap and accessories – 700 x 700 mm', 'No', t('SH'));
        if (t('KS')) W.row('Supply and fix stainless steel kitchen sink, single bowl with drainer, complete with mixer, trap and accessories', 'No', t('KS'));
        if (t('BT')) W.row('Supply and fix bath tub complete with mixer, shower set, waste and overflow', 'No', t('BT'));
        if (t('UR')) W.row('Supply and fix urinal bowl, white vitreous china, complete with flush valve and trap', 'No', t('UR'));
        if (t('BD')) W.row('Supply and fix bidet, white vitreous china, complete with mixer and trap', 'No', t('BD'));
        W.row('Supply and fix electric water heater complete with safety and non-return valve, 3x2.5mm cable with plug and accessories – ' + q.whCap + ' litre capacity', 'No', t('WH'));
        W.sec('WATER SUPPLY PIPES AND VALVES');
        W.sub('Supply and install PPR pipes PN 20 to internal cold and hot water distribution, complete with all fittings (elbows, tees, reducers), supports and fixing straps; chiselling of walls and floors and making good; pressure tested');
        const sizesOf = sys => Object.keys(q.pipes).filter(kk => kk.startsWith(sys + '|') && !/\|\?$/.test(kk)).map(kk => +kk.split('|')[1]);
        const ppr = {}; for (const sys of ['ws', 'hot']) for (const d of sizesOf(sys)) ppr[d] = (ppr[d] || 0) + q.pipes[sys + '|' + d];
        Object.keys(ppr).map(Number).sort((a, b) => a - b).forEach(d => W.row('PPR pipe Ø' + d + ' mm', 'm', ppr[d], d === 20 ? 'drawn runs + ' + res.opts.dropWS + ' m per fixture' : ''));
        W.row('Supply and fix gate valves compatible with PPR pipes, with union and hand wheel – Ø20 mm', 'No', t('GV') || Math.ceil((t('WC') + t('HB') + t('SH') + t('KS')) / 3), t('GV') ? 'counted on the drawing' : 'not drawn – one per wet room (about one per three fixtures)');
        if (t('CV')) W.row('Supply and fix check (non-return) valves', 'No', t('CV'));
        if (t('WM')) W.row('Supply and fix water meter complete with valves and box', 'No', t('WM'));
        W.sec('SOIL, WASTE WATER AND VENT PIPES AND FITTINGS');
        W.sub('Supply and install soil, waste water and vent pipes of rigid PVC in horizontal branches (2 % slope) and vertical stacks, complete with bends, Y, T and all fittings, chiselling, hanging and making good');
        const pvc = {}; for (const sys of ['ww', 'vent', 'rain']) for (const d of sizesOf(sys)) pvc[d] = (pvc[d] || 0) + q.pipes[sys + '|' + d];
        Object.keys(pvc).map(Number).sort((a, b) => a - b).forEach(d => W.row('PVC pipe Ø' + d + ' mm', 'm', pvc[d]));
        W.row('Supply and fix stainless steel floor drain with smell trap – Ø50 mm', 'No', t('FD'));
        W.row('Supply and install PVC vent caps on the roof terminal of vent pipes, including flashing – Ø50 mm', 'No', t('VC') || q.riserS, t('VC') ? '' : 'one per stack (S1, S2 …)');
        W.sec('ROOF WATER TANK AND EXTERNAL WORKS');
        const ext = res.ext || {};
        const tanks = {}; for (const tk of ext.tanks || []) tanks[tk.vol] = (tanks[tk.vol] || 0) + 1;
        if (Object.keys(tanks).length) Object.entries(tanks).forEach(([v, n]) => W.row('Supply and mount fibre glass / plastic water tank on the roof, complete with inlet, outlet, overflow, drain and float valve – ' + (+v >= 1 ? v + ' m³' : Math.round(+v * 1000) + ' litre') + ' capacity', 'No', n));
        else W.row('Supply and mount water tank on the roof complete with inlet, outlet, overflow, drain and float valve (size as per drawing)', 'No', null);
        W.row('Construct manholes of 20 cm HCB, internally plastered, on 10 cm RC base over hard core, with 8 cm RC cover and handle, incl. excavation, backfill and cart away', 'No', t('MH') || null, t('MH') ? '' : 'count the manholes on the site sanitary plan');
        W.row('Construct septic tank of RC walls and slabs with manhole covers as per the sanitary and structural drawings, incl. excavation, backfill and cart away' + (ext.septic && ext.septic.vol ? ' – effective volume ' + ext.septic.vol + ' m³' : ''), 'No', ext.septic ? 1 : null);
        W.sec('WATER AND DAMP PROOFING WORK');
        W.row('Supply and apply waterproofing to suspended floors of toilets and showers, floor and walls up to 300 mm above FFL, as per manufacturer’s instructions', 'm²', null, 'take the wet-room areas from the architectural take-off');
        return W.out;
    }

    function recalc(res) { return compute(res); }

    // ── 5. Excel ───────────────────────────────────────────────────────────
    function toWorkbook(res, info) {
        const XW = global.XlsxWriter || (typeof require !== 'undefined' ? require('./xlsx-writer.js') : null);
        const wb = new XW();
        const title = (info && info.project) || 'Drawing';
        const el = res.trade === 'el';
        const sh = wb.sheet('BOQ', [10, 80, 8, 12, 12, 16]);
        sh.row(['BILL OF QUANTITIES – ' + (el ? 'ELECTRICAL' : 'SANITARY') + ' INSTALLATION'], 'title');
        sh.row([title]);
        sh.row([]);
        sh.row(['Item', 'Description of Work', 'Unit', 'Qty', 'Rate', 'Amount'], 'head');
        const first = sh.rows.length + 1;
        for (const r of res.boq) {
            if (r.head) { sh.row(['', r.head], 'total'); continue; }
            if (r.sub) { sh.row(['', r.desc]); continue; }
            const n = sh.rows.length + 1;
            sh.row([r.no, r.desc + (r.note ? '  [' + r.note + ']' : ''), r.unit, r.qty === null ? '' : r.qty, '', { f: 'IF(E' + n + '="","",D' + n + '*E' + n + ')' }]);
        }
        const last = sh.rows.length;
        sh.row(['', 'Total Carried to Summary', '', '', '', { f: 'SUM(F' + first + ':F' + last + ')' }], 'total');
        const cs = wb.sheet(el ? 'Points per floor' : 'Fixtures per floor', [28, 10].concat(Array(14).fill(10)));
        const cats = el ? Object.keys(EL_CATS).filter(c => !/IGNORE|UNK|CIRC/.test(c)) : Object.keys(SN_CATS).filter(c => !/IGNORE|UNK/.test(c));
        const used = cats.filter(c => (res.tot[c] || 0) > 0);
        cs.row(['Floor', '× floors'].concat(used), 'head');
        for (const f of res.floors) cs.row([f.label, f.n].concat(used.map(c => f.counts[c] || 0)));
        cs.row(['Total', ''].concat(used.map(c => res.tot[c] || 0)), 'total');
        cs.row([]);
        used.forEach(c => cs.row([c, (el ? EL_CATS : SN_CATS)[c]]));
        const ss = wb.sheet('Symbols', [22, 18, 8, 34, 50]);
        ss.row(['Symbol (block)', 'Layer', 'No', 'Taken as', 'Why'], 'head');
        for (const s of res.symbols.filter(x => x.n > 0).sort((a, b) => b.n - a.n)) ss.row([s.key, s.layer, s.n, (el ? EL_CATS : SN_CATS)[catOf(res, s)] || catOf(res, s), (res.userMap && res.userMap[s.key]) ? 'your choice' : s.how]);
        if (el) {
            const ws = wb.sheet('Boards & cables', [24, 10, 10, 12]);
            ws.row(['Board (schedule)', 'Cable', 'Current A', ''], 'head');
            for (const b of res.boards || []) ws.row([b.name, b.cores + 'x' + b.size, b.amp || '']);
            ws.row([]); ws.row(['Wiring drawn on the plans (all floors)', round2(res.q.wire) + ' m', '', 'included in the point rates']);
        } else {
            const ps = wb.sheet('Pipes', [30, 16, 10, 14]);
            ps.row(['Plan', 'System', 'Ø mm', 'Length m (per floor)'], 'head');
            for (const p of res.plans) if (p.on && p.pipes) for (const [kk, L] of Object.entries(p.pipes)) { const [sys, d] = kk.split('|'); if (d === '?') continue; ps.row([p.title + ' ×' + p.floors, SYS_NAME[sys], +d, round2(L)]); }
            ps.row([]); ps.row(['Risers W: ' + res.q.riserW + ', stacks S: ' + res.q.riserS + ' over ' + round2(res.q.height) + ' m; drops ' + res.opts.dropWS + ' m (supply) / ' + res.opts.dropWW + ' m (waste) per fixture; +' + res.opts.wastePct + ' % waste']);
        }
        const ck = wb.sheet('Check', [110]);
        ck.row(['Assumptions and items to check'], 'head');
        ck.row(['Drawing units: ' + res.units.name + ' (' + res.units.how + '); storey height ' + res.opts.storey + ' m (' + res.storeyFrom + ')']);
        for (const p of res.plans) ck.row([(p.on ? '' : '[left out] ') + p.title + ' – ×' + p.floors + (p.floorsHow ? ' (' + p.floorsHow + ')' : '')]);
        for (const i of res.issues) ck.row([i]);
        return wb.build();
    }

    const MepTakeoff = { DEFAULTS, EL_CATS, SN_CATS, LIGHTS, SOCKETS, FIXTURES, analyse, recalc, compute, toWorkbook, floorSet, fName, sigOf, classify, pipeSystem, EL_RULES, SN_RULES, catOf, SYS_NAME };
    global.MepTakeoff = MepTakeoff;
    if (typeof module !== 'undefined' && module.exports) module.exports = MepTakeoff;
})(typeof window !== 'undefined' ? window : globalThis);
