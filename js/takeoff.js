/**
 * Takeoff – structural quantity take-off from drawing labels (Ethiopian QS practice).
 *
 *  1. collect()  – texts and dimensions in the chosen scope (whole drawing, a layout sheet
 *                  through its viewports, or a window), in one coordinate frame per space.
 *  2. parseLabel() – reads every bar / spacing / member / tag / level / thickness label style
 *                  found in the sample drawings (see TAKEOFF_ANALYSIS.md).
 *  3. link()     – each bar label belongs to the nearest member title (beam, column, footing…);
 *                  multipliers come from (n pcs), axis lists and floor ranges.
 *  4. compute()  – bar bending schedule (ROUNDUP(span/s)+1, kg/m table, waste), concrete,
 *                  formwork, earthwork and the BOQ in the standard Ethiopian item order.
 * Pure data → works in the app and in Node tests. Every row keeps its source labels so the
 * review screen can zoom to them, and every assumption is editable.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || (typeof require !== 'undefined' ? require('./cad-core.js') : null);
    const M = Core.M;

    const STD = () => global.DrawingStd || (typeof window === 'undefined' && typeof require !== 'undefined' && !global.__noStd ? (() => { try { return require('./drawing-std.js'); } catch (e) { return null; } })() : null);
    // 13, 19, 29, 36: US / Japanese / Canadian sizes (#4, #6, #9, #11 · D13, D19, D29 · 35M); 40: Eurocode
    const KG_M = { 6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888, 13: 0.994, 14: 1.21, 16: 1.58, 18: 2.0, 19: 2.235, 20: 2.47, 22: 2.98, 24: 3.55, 25: 3.85, 28: 4.83, 29: 5.06, 32: 6.31, 36: 7.99, 40: 9.86 };
    const kgPerM = d => KG_M[d] || (d * d / 162);

    const DEFAULTS = {
        units: 'auto',          // 'auto' | 'mm' | 'cm' – how lengths in labels are written
        cover: 0.025,           // m, concrete cover for stirrup cut lengths
        hook: 10,               // × Ø per stirrup hook
        waste: 0.05,            // 5 % on reinforcement weight
        workSpace: 0.25,        // m each side of footing pads for pit excavation
        excDepth: 1.5,          // m, pit excavation depth below reduced level
        footingDepth: 0.4,      // m, used when a footing depth can't be read
        leanThk: 0.05,          // m, lean concrete C-5
        hardcoreThk: 0.25,      // m
        groundSlabThk: 0.10,    // m
        storey: 3.0,            // m, used when no level texts are found
        detailWidth: 1.5,       // m, distribution width assumed for spaced bars in details without one (stairs …)
        groundArea: 0,          // m², ground floor slab / hard-core area (0 = enter in BOQ)
        slabArea: 0,            // m², one typical suspended floor slab (0 = enter in BOQ)
        coverFooting: 0.05,     // m, ES EN 1992-1-1 §4.4.1.3: cast on blinding (k1 40 mm + Δcdev 10 mm)
        coverSlab: 0.02,        // m, XC1 slabs (cmin,dur 10 + Δcdev 10)
        stock: 12,              // m, stock bar length – longer bars need laps
        laps: true,             // add laps for bars longer than the stock length (EN 1992-1-1 §8.7)
        fck: 0, fyk: 0          // MPa, 0 = from the drawing notes, else C25/30 and B400
    };

    // ── 1. Collect labels and dimensions in scope ────────────────────────
    function insertMatrix(ins, blk) {
        let m = M.translate(ins.x || 0, ins.y || 0);
        m = M.mul(m, M.rotate((ins.rotation || 0) * Math.PI / 180));
        m = M.mul(m, M.scale(ins.sx === undefined ? 1 : ins.sx, ins.sy === undefined ? 1 : ins.sy));
        return M.mul(m, M.translate(-(blk.baseX || 0), -(blk.baseY || 0)));
    }

    /** Model-space rectangle a layout viewport shows. */
    function viewportRect(vp) {
        const k = vp.h / (vp.viewHeight || 1);
        const hw = vp.w / 2 / k, hh = vp.h / 2 / k;
        return { minX: vp.viewX - hw, maxX: vp.viewX + hw, minY: vp.viewY - hh, maxY: vp.viewY + hh, vp, k };
    }

    /**
     * scope: { mode: 'all' | 'space' | 'window', space: 'model'|'paper'|'paper:…', rect?: {minX,minY,maxX,maxY} (in that space) }
     * returns { texts: [{t, x, y, h, frame, ent}], dims: [{m, x, y, frame, ent}] }
     */
    function collect(d, scope) {
        scope = scope || { mode: 'all' };
        const texts = [], dims = [], segs = [];
        const inRect = (r, x, y) => !r || (x >= r.minX && x <= r.maxX && y >= r.minY && y <= r.maxY);
        // model-space regions included
        // window scope: one rectangle (rect) or several (rects – picked details, chosen pages)
        const winRects = scope.mode === 'window' ? (scope.rects && scope.rects.length ? scope.rects : scope.rect ? [scope.rect] : null) : null;
        let modelRects = null, paperSpace = null, paperRects = null, modelAll = false;
        if (scope.mode === 'all') modelAll = true;
        else if ((scope.space || 'model') === 'model') { modelRects = winRects; modelAll = !modelRects; }
        else {
            paperSpace = scope.space; paperRects = winRects;
            modelRects = [];
            for (const e of d.entities) {
                if (e.type !== 'VIEWPORT' || (e.space || 'model') !== paperSpace || e.off) continue;
                const vr = viewportRect(e);
                if (paperRects) {
                    // part of the viewport inside each window, mapped back to model space
                    for (const pr of paperRects) {
                        const x0 = Math.max(pr.minX, e.cx - e.w / 2), x1 = Math.min(pr.maxX, e.cx + e.w / 2);
                        const y0 = Math.max(pr.minY, e.cy - e.h / 2), y1 = Math.min(pr.maxY, e.cy + e.h / 2);
                        if (x1 <= x0 || y1 <= y0) continue;
                        modelRects.push({ minX: e.viewX + (x0 - e.cx) / vr.k, maxX: e.viewX + (x1 - e.cx) / vr.k, minY: e.viewY + (y0 - e.cy) / vr.k, maxY: e.viewY + (y1 - e.cy) / vr.k });
                    }
                } else modelRects.push(vr);
            }
        }
        const inPaper = (x, y) => !paperRects || paperRects.some(r => inRect(r, x, y));
        const wantModel = (x, y) => modelAll || (modelRects && modelRects.some(r => inRect(r, x, y)));
        // which viewport of the sheet shows a model point (details are framed one per viewport)
        const vpOf = (frame, x, y) => {
            if (frame !== 'model' || !modelRects || !modelRects.length) return null;
            for (let i = 0; i < modelRects.length; i++) if (inRect(modelRects[i], x, y)) return i;
            return null;
        };
        const BAR_IN_DIM = /Ø|%%[cC]|%%13[0-3]|[⌀∅Φφø]|#\s?\d|\b[HTYRN]\d{1,2}\s*[-@]/;
        const take = (e, m, frame, depth, ok) => {
            if (e.type === 'TEXT' || e.type === 'MTEXT') {
                const p = M.apply(m, e.x || 0, e.y || 0);
                const t = String(e.text || '').replace(/\s+/g, ' ').trim();
                if (t && ok(p.x, p.y)) texts.push({ t, x: p.x, y: p.y, h: (e.height || 2.5) * Math.abs(m[3] || 1), frame, ent: depth ? null : e, layer: e.layer, vp: vpOf(frame, p.x, p.y) });
            } else if (e.type === 'DIMENSION' && depth === 0) {
                const x = e.tx !== undefined ? e.tx : e.defX, y = e.ty !== undefined ? e.ty : e.defY;
                const raw = e.text ? String(e.text) : '';
                if (raw && BAR_IN_DIM.test(raw)) {
                    // bar label written as the dimension text ("3Ø12-6766", "Ø8c/c180" over the stirrup zone)
                    const parts = raw.replace(/\\P/g, '\n').split('\n').map(s => s.replace(/<>/g, '').replace(/\s+/g, ' ').trim()).filter(Boolean);
                    const t = parts.find(s => BAR_IN_DIM.test(s));
                    if (t && ok(x, y)) texts.push({ t, x, y, h: 0, frame, ent: e, layer: e.layer, vp: vpOf(frame, x, y), run: e.measurement > 0 ? e.measurement : null, dim: true });
                    return;
                }
                // column size written as the dimension text along a column elevation: "500x500", "500x<>"
                const secM = raw && /^\s*(\d{2,4})\s*[xX×*]\s*(\d{2,4}|<>)\s*$/.exec(raw.replace(/\P/g, ' '));
                if (secM && ok(x, y)) {
                    const b2 = secM[2] === '<>' ? Math.round(e.measurement || 0) : +secM[2];
                    if (b2 > 0) { texts.push({ t: secM[1] + 'x' + b2, x, y, h: 0, frame, ent: e, layer: e.layer, vp: vpOf(frame, x, y), dim: true }); return; }
                }
                const val = raw && /^\d+(?:\.\d*)?$/.test(raw.trim()) ? +raw : e.measurement;
                if (isFinite(val) && val > 0 && ok(x, y)) dims.push({ m: val, x, y, frame, ent: e, rot: Math.round(((e.rotation || 0) % 180 + 180) % 180), vp: vpOf(frame, x, y) });
            } else if ((e.type === 'LINE' || e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') && depth === 0 && frame === 'model') {
                // straight model-space segments: rebar lines and beam edges (slab strip widths)
                const pts = e.type === 'LINE' ? [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }] : e.points;
                if (!pts || pts.length < 2 || !ok(pts[0].x, pts[0].y)) return;
                let tot = 0;
                for (let i = 1; i < pts.length; i++) tot += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
                for (let i = 1; i < pts.length; i++) {
                    const a = pts[i - 1], b = pts[i], L = Math.hypot(b.x - a.x, b.y - a.y);
                    if (L > 0) segs.push({ a, b, L, tot, layer: e.layer || '0', ent: e });
                }
            } else if (e.type === 'INSERT' && depth < 2) {
                const blk = d.blocks && d.blocks[e.name];
                for (const a of e.attribs || []) if (a.text && ok(a.x, a.y)) texts.push({ t: String(a.text).trim(), x: a.x, y: a.y, h: a.height || 2.5, frame, ent: null, layer: a.layer, vp: vpOf(frame, a.x, a.y) });
                if (blk && !/^\*/.test(e.name) && blk.entities.length < 4000) {
                    const bm = M.mul(m, insertMatrix(e, blk));
                    for (const c of blk.entities) take(c, bm, frame, depth + 1, ok);
                }
            }
        };
        const I = M.identity();
        for (const e of d.entities) {
            const sp = e.space || 'model';
            if (sp === 'model') { if (modelAll || modelRects) take(e, I, 'model', 0, wantModel); }
            else if (scope.mode === 'all' || sp === paperSpace) take(e, I, sp, 0, inPaper);
        }
        return { texts: joinFragments(texts), dims, segs };
    }

    /**
     * Bar labels written as separate texts on one line (AutoRebar "exploded marks": "297" "3" "Ø12" "L=8315",
     * footing meshes "118" "Ø12" "/160" "L=6532" "(Top)") are joined into one label before reading.
     */
    function joinFragments(texts) {
        const FR = /^(?:\d{1,5}|(?:%%[cC]|[ØøΦφ⌀∅])\s*\d{1,2}(?:\s*\/\s*\d{2,3})?|\/\s*\d{2,3}|c\/c\s*\d{2,3}|L\s*=\s*\d{2,5}|\((?:top|bot\w*|btm)\))$/i;
        const DIA = /^(?:%%[cC]|[ØøΦφ⌀∅])/;
        const cand = texts.filter(t => t.h > 0 && !t.dim && FR.test(t.t));
        if (cand.length < 2) return texts;
        const used = new Set(), out = [];
        // reading direction of each text (vertical labels along vertical bars)
        for (const t of cand) { const r = ((t.ent && t.ent.rotation) || 0) * Math.PI / 180; t._c = Math.cos(r); t._s = Math.sin(r); }
        const along = (a, b) => (b.x - a.x) * a._c + (b.y - a.y) * a._s, across = (a, b) => -(b.x - a.x) * a._s + (b.y - a.y) * a._c;
        const byRow = cand.slice().sort((a, b) => (a.x * a._c + a.y * a._s) - (b.x * b._c + b.y * b._s));
        for (let i = 0; i < byRow.length; i++) {
            const a = byRow[i];
            if (used.has(a)) continue;
            // texts on the same baseline to the right, close enough to be one label
            const chain = [a];
            let cur = a;
            for (;;) {
                let nx = null;
                for (const b of cand) {
                    if (b === cur || used.has(b) || chain.includes(b) || b.frame !== cur.frame || Math.abs(b.h - cur.h) > cur.h * 0.3) continue;
                    if (Math.abs(b._c - cur._c) > 0.05 || Math.abs(b._s - cur._s) > 0.05 || Math.abs(across(cur, b)) > cur.h * 0.6) continue;
                    const gap = along(cur, b);
                    if (gap <= 0 || gap > (cur.t.length * 0.9 + 4.5) * cur.h) continue;
                    if (!nx || gap < along(cur, nx)) nx = b;
                }
                if (!nx) break;
                chain.push(nx); cur = nx;
            }
            const di = chain.findIndex(t => DIA.test(t.t));
            if (chain.length < 2 || di < 0 || !chain.some((t, k) => k > di)) continue;
            // numbers in front of Ø: "mark count Ø" → count; a lone number before a spaced bar is its mark
            const nums = chain.slice(0, di);
            if (nums.some(t => !/^\d+$/.test(t.t))) continue;
            const rest = chain.slice(di).map(t => t.t.replace(/\s+/g, '')).join(' ').replace(/\s+(\/)/g, '$1');
            const spaced = /\//.test(rest) || /c\/c/i.test(rest);
            let count = '';
            if (nums.length >= 2) count = nums[nums.length - 1].t;
            else if (nums.length === 1 && !spaced) count = nums[0].t;
            if (count && +count > 60) count = '';
            const t = (count ? count : '') + rest;
            const at = chain[di];
            chain.forEach(c => used.add(c));
            out.push(Object.assign({}, at, { t, x: at.x, y: at.y, joined: chain.length }));
        }
        for (const t of cand) { delete t._c; delete t._s; }
        out.forEach(t => { delete t._c; delete t._s; });
        if (!used.size) return texts;
        return texts.filter(t => !used.has(t)).concat(out);
    }

    // ── 2. Label reader ───────────────────────────────────────────────────
    const norm0 = s => String(s)
        .replace(/%%[cC]|[⌀∅ΦφØø]/g, 'Ø')
        .replace(/[–—]/g, '-').replace(/\s+/g, ' ').trim();
    // bar call-outs of other standards (H12-200, #4 @ 12", 12Ø @ 150 …) and member words of other languages are
    // rewritten into the form read below; labels already in that form come back unchanged
    const norm = s => { const t = norm0(s), S = STD(); return S ? S.words(S.bar(t)) : t; };
    const LEN = '(\\d+(?:\\.\\d+)?|VAR\\.?|Var\\.?|var\\.?)';
    const RX = {
        mixed: new RegExp('^(?:([a-z]\\\'?)[\\s.\\-]*)?(\\d+)\\s*Ø\\s*(\\d+)\\s*\\+\\s*(\\d+)\\s*Ø\\s*(\\d+)\\s*(?:-|L\\s*[=\\-]?)\\s*' + LEN, 'i'),
        layered: new RegExp('(\\d+)\\s*[xX×]\\s*(\\d+)\\s*Ø\\s*(\\d+)\\s*\\/\\s*(\\d+)\\s*L\\s*[=\\-]?\\s*' + LEN, 'i'),
        main: new RegExp('^(?:([a-z]{1,2}\\\'?\\d?)[\\s.\\-]+|([a-z]))?(\\d+)\\s*Ø\\s*(\\d+)\\s*[,;]?\\s*(?:-?\\s*L\\s*[=\\-]?\\s*|-\\s*)' + LEN, 'i'),
        countOnly: /^(?:[a-z][\s.\-]*)?(\d+)\s*Ø\s*(\d+)\s*$/i,
        stirLen: new RegExp('(ST(?:IR)?\\.?|STIRRUP|ST-[A-Z])\\s*Ø\\s*(\\d+)\\s*(?:L\\s*[=\\-]?\\s*' + LEN + ')(?:\\s*c\\/c\\s*=?\\s*(\\d+))?', 'i'),
        spaced: new RegExp('(?:^|[^\\d])Ø\\s*(\\d+)\\s*(?:c\\/c|c-c|cc|@|\\/)\\s*=?\\s*(\\d+(?:\\.\\d+)?)\\s*(?:mm|cm)?\\s*(?:[,;]?\\s*(?:-?\\s*L\\s*[=\\-]?\\s*|-\\s*)' + LEN + ')?', 'i'),
        perStep: /Ø\s*(\d+)\s*(?:\/\s*STEP|in every step|per step|C\/per step)(?:.*?L\s*[=\-]?\s*(\d+))?/i,
        section: /(\d{2,3}(?:\.\d)?)\s*[xX×*]\s*(\d{2,3}(?:\.\d)?)(?:\s*[xX×*]\s*(\d{2,3}))?/,
        pcs: /(\d+)\s*(?:pcs|pc|nos?\b|no\.)|\(\s*(\d+)\s*\)\s*$|\)\s*0?(\d+)\s*P(?:C|CS)?\b/i,
        level: /^[+\-±]\s*\d+[.,]\d{2,3}\s*m?$/,
        thickness: /(\d+(?:\.\d+)?)\s*(mm|cm)\s*(?:thick\s*)?(?:(?:R\.?C\.?|RC)\s*)?(SLAB|HARD\s*-?\s*CORE|LEAN\s*CONCRETE|SELECTED\s*FILL|BLINDING)|(SLAB)\s*(?:THICKNESS)?\s*=\s*(\d+(?:\.\d+)?)\s*(mm|cm)|\((\d+)\s*(CM|MM)\)/i,
        tag: /^(?:COLUMN\s+|FOOTING[\s\-]*(?:TYPE)?[\s\-]*)?(CF|LF|SF|IF|F|SC|C|GB|GTTB|TB|RB|FB|GFB|FFB|SFB|TFB|RFB|SB|ST)[\s\-]?(\d+)('?)$/i
    };

    /** Classify one text. Lengths stay raw numbers here; units are resolved later. */
    function parseLabel(raw) {
        let t = norm(raw);
        if (/^COLUMN\s+(?:SC|C)[\s\-]?\d+'?\s+S(?:c|CALE)\b/i.test(t)) t = t.replace(/\s+S(?:c|CALE)\.?\s*,?\s*1\s*:\s*\d+\s*$/i, '');
        if (t.length > 110) return null;          // general notes, not labels
        let m;
        if ((m = RX.mixed.exec(t))) return { kind: 'bar', mark: m[1] || '', bars: [{ n: +m[2], d: +m[3] }, { n: +m[4], d: +m[5] }], len: num(m[6]) };
        if ((m = RX.layered.exec(t))) return { kind: 'bar', mark: '', bars: [{ n: +m[1] * +m[2], d: +m[3] }], len: num(m[5]), spacingRaw: +m[4] };
        if ((m = RX.stirLen.exec(t))) return { kind: 'stirrup', d: +m[2], cutRaw: num(m[3]), sRaw: m[4] ? +m[4] : null };
        if ((m = RX.main.exec(t)) && !/c\/c|@|\//i.test(t.slice(m.index, m.index + m[0].length).replace(/^\d+\s*Ø\s*\d+/, ''))) return { kind: 'bar', mark: m[1] || m[2] || '', bars: [{ n: +m[3], d: +m[4] }], len: num(m[5]) };
        if ((m = RX.countOnly.exec(t))) return { kind: 'callout', n: +m[1], d: +m[2] };
        if ((m = RX.perStep.exec(t))) return { kind: 'perstep', d: +m[1], lenRaw: m[2] ? +m[2] : null };
        if ((m = RX.spaced.exec(t))) {
            const mesh = /mesh/i.test(t), both = /both\s*(?:sides|ways)|B\/W|e\.?w\.?/i.test(t), stir = /^\s*(st|stir|stirrup)\b/i.test(t);
            return { kind: 'spaced', d: +m[1], sRaw: +m[2], len: num(m[3]), mesh, both, stir };
        }
        if (/^\d{2,4}(?:\.\d+)?$/.test(t)) return { kind: 'number', v: +t };
        if (RX.section.test(t) && t.length < 40 && /^[@(\s]*(?:LEVEL\s*[+\-±]?[\d.]+\s*m?\s*)?\(?\s*(?:SIZE\s*)?\d{2,3}\s*[xX×*]\s*\d{2,3}\s*(?:mm|cm)?\s*\)?\s*$/i.test(t)) { const m2 = RX.section.exec(t); const f2 = Math.max(+m2[1], +m2[2]) > 100 ? 1000 : 100; return { kind: 'section', b: +m2[1] / f2, h: +m2[2] / f2 }; }
        if (RX.level.test(t)) return { kind: 'level', v: parseFloat(t.replace(/[^\d.,\-]/g, '').replace(',', '.')) * (t.trim()[0] === '-' ? -1 : 1) };
        // circular column size: "c.col 400", "C.COL Ø500"
        if ((m = /^c\.?\s*col\.?\s*Ø?\s*(\d{2,3})\s*(?:mm|cm)?$/i.exec(t))) { const f = +m[1] > 100 ? 1000 : 100; return { kind: 'section', b: +m[1] / f, h: +m[1] / f, circ: true }; }
        // plan titles: "TYPICAL 1ST-4TH FLOOR BEAM LAYOUT & SLAB REINFORCMENT, SLAB DEPTH =160mm"
        if (/(?:FLOOR|ROOF|FOUNDATION|SLAB|GROUND).*\b(?:LAYOUT|PLAN)\b|SLAB\s+REINF/i.test(t) && !/\bSECTION|DETAIL\b|SCALE\s*1/i.test(t)) return Object.assign({ kind: 'plan' }, parsePlan(t));
        // member titles: a section size, or pcs, together with a member word / mark
        const up = t.toUpperCase();
        const sec = RX.section.exec(t);
        const memberWord = /BEAM|GREAD|GRADE|FOOTING|COLUMN|SLAB|STAIR|LINTEL|TIE|\b(?:GB|FB|GFB|FFB|SFB|TFB|RFB|RB|TB|GTTB|SB|C|F|CF|LF)[\s\-]{0,2}\d/i.test(t);
        const titleOnly = /BEAM\s+(?:ON|at)\s+AXIS|BEAM\s+on\s+Axis|^\s*(?:ISOLATED\s*|L-?\s*|COMBI?NE?D\s*)?FOOTING[\s\-]*(?:TYPE)?[\s\-(]*(?:CF|LF|F)[\s\-]?\d|^COLUMN\s+(?:SC|C)[\s\-]?\d+'?$/i.test(t);
        const pm = RX.pcs.exec(t);
        if (((sec || pm) && memberWord || titleOnly) && !/REINFORCEMENT|LAYOUT|PLAN\b|DETAIL$|SCALE|STIRRUP DETAIL|SECTIONS?$/i.test(up) || /^(?:COLUMN|C)[\s\-]?\d+'?\s*\(\s*\d+\s*PCS?/i.test(t)) {
            return Object.assign({ kind: 'member' }, parseMember(t, sec, pm));
        }
        if ((m = RX.tag.exec(t))) return { kind: 'tag', type: tagType(m[1]), mark: (m[1] + '-' + m[2] + m[3]).toUpperCase() };
        if ((m = RX.thickness.exec(t))) {
            let v, u, what;
            if (m[1]) { v = +m[1]; u = m[2]; what = m[3]; } else if (m[4]) { v = +m[5]; u = m[6]; what = 'SLAB'; } else { v = +m[7]; u = m[8]; what = /SLAB/i.test(t) ? 'SLAB' : ''; }
            if (what) return { kind: 'thickness', what: what.toUpperCase().replace(/\s+|-/g, ''), m: u.toLowerCase() === 'mm' ? v / 1000 : v / 100, scope: /GROUND/i.test(t) ? 'ground' : /ROOF/i.test(t) ? 'roof' : '' };
        }
        return null;
    }
    const num = s => (s === undefined || s === null) ? null : /var/i.test(s) ? 'VAR' : parseFloat(s);
    const tagType = p => { p = p.toUpperCase(); return /^(CF|LF|SF|IF|F)$/.test(p) ? 'footing' : /^(SC|C)$/.test(p) ? 'column' : /^ST$/.test(p) ? 'stair' : 'beam'; };

    function parseMember(t, sec, pm) {
        const up = t.toUpperCase();
        let type = /FOOTING|^\s*(CF|LF|SF|IF|F)[\s\-]?\d/i.test(t) ? 'footing'
            : /COLUMN|^\s*(SC|C)[\s\-]?\d/i.test(t) ? 'column'
            : /STAIR|^\s*ST[\s\-]?\d/i.test(t) ? 'stair'
            : /SLAB/i.test(t) ? 'slab' : 'beam';
        const markM = /\b(GTTB|GFB|FFB|SFB|TFB|RFB|GB|FB|RB|TB|SB|CF|LF|SF|IF|F|SC|C|ST|B)[\s\-]{0,2}(\d+)('?)/i.exec(t);
        const mark = markM ? (markM[1] + '-' + markM[2] + markM[3]).toUpperCase() : '';
        const sub = /GRADE|GREAD|GREADE|GROUND\s*(?:FLOOR\s*)?BEAM|\bGB\b|FOUNDATION|FOOTING|PLINTH|STRAP|\bGFB\b|\bGTTB\b|TIE\s*BEAM\s*@\s*-|LEVEL\s*\+?0\.00/i.test(t) || type === 'footing';
        let b = null, h = null, depth = null;
        if (sec) {
            let a1 = +sec[1], a2 = +sec[2], a3 = sec[3] ? +sec[3] : null;
            const f = Math.max(a1, a2) > 100 ? 1000 : 100;      // (25X30) cm  /  (250X400) mm
            b = a1 / f; h = a2 / f; if (a3) depth = a3 / f;
        }
        let pcs = null;
        if (pm) pcs = +(pm[1] || pm[2] || pm[3]);
        // axes: "ON AXIS-1,2,3 & 4", "On Axis- D And B", "AXIS= 1-6"
        let axes = 1;
        const ax = /AXIS\s*[-=:]?\s*([A-Z0-9'\s,&\-]+?)(?:\(|$|\bAND\b(?=\s*[A-Z]{3,}))/i.exec(t);
        if (ax) {
            const list = ax[1].replace(/\bAND\b/gi, ',').replace(/&/g, ',').split(',').map(s => s.trim()).filter(Boolean);
            let n = 0;
            for (const it of list) {
                const r = /^(\d+)\s*-\s*(\d+)$/.exec(it);
                if (r) n += Math.abs(+r[2] - +r[1]) + 1; else if (/^[A-Z0-9]{1,3}'?$/i.test(it)) n += 1;
            }
            if (n > 0) axes = n;
        }
        // floors: "1ST & 2ND FLOOR", "2ND-4TH FLOOR", "TYPICAL (1ST and 2ND)"
        let floors = 1;
        const fr = /(\d)\s*(?:ST|ND|RD|TH)\s*-\s*(\d)\s*(?:ST|ND|RD|TH)/i.exec(t);
        const fa = up.match(/\d\s*(?:ST|ND|RD|TH)\b/g);
        const words = up.match(/\b(FIRST|SECOND|THIRD|FOURTH|FIFTH|SIXTH)\b/g);
        if (fr) floors = Math.abs(+fr[2] - +fr[1]) + 1; else if (fa && fa.length > 1 && /&|AND|,/.test(up)) floors = fa.length;
        else if (words && words.length > 1 && /&|AND|,/.test(up) && /FLOOR/.test(up)) floors = new Set(words).size;
        const mult = pcs || axes * floors;
        return { type, mark, sub, b, h, depth, pcs, axes, floors, mult, title: t };
    }

    /** Plan title → how many floors it stands for, substructure or not, slab thickness. */
    function parsePlan(t) {
        const up = t.toUpperCase();
        let floors = 1;
        const fr = /(\d)\s*(?:ST|ND|RD|TH)\s*(?:-|TO)\s*(\d)\s*(?:ST|ND|RD|TH)/i.exec(t);
        const fa = up.match(/\d\s*(?:ST|ND|RD|TH)\b/g);
        if (fr) floors = Math.abs(+fr[2] - +fr[1]) + 1; else if (fa && fa.length > 1 && /&|AND|,/.test(up)) floors = fa.length;
        const sub = /FOUNDATION|GROUND|BASEMENT|GRADE/.test(up) && !/ROOF/.test(up);
        const th = /SLAB\s*(?:DEPTH|THICKNESS|THK\.?)\s*[=:\-]?\s*(\d+(?:\.\d+)?)\s*(mm|cm)?/i.exec(t);
        const thk = th ? (th[2] && th[2].toLowerCase() === 'cm' || +th[1] < 50 ? +th[1] / 100 : +th[1] / 1000) : null;
        return { floors, sub, roof: /ROOF/.test(up), slab: /SLAB/.test(up), thk, title: t };
    }

    // ── Units ─────────────────────────────────────────────────────────────
    /** Convert a raw label length to metres, choosing mm or cm by what is plausible for that bar. */
    // ── 2b. Bars as drawn ─────────────────────────────────────────────────
    /** Lines / polylines / arcs of model space (and one level of blocks) with drawn length and box. */
    function drawnEntities(d) {
        const out = [];
        const lenOf = (e, m) => {
            const P = (x, y) => M.apply(m, x, y);
            let pts = null;
            if (e.type === 'LINE') pts = [P(e.x1, e.y1), P(e.x2, e.y2)];
            else if (e.type === 'LWPOLYLINE' || e.type === 'POLYLINE') pts = Core.polylinePoints(e, 16).map(q => P(q.x, q.y));
            else if (e.type === 'ARC') pts = Core.arcPoints(e.cx, e.cy, e.r, e.startAngle, e.endAngle, 16).map(q => P(q.x, q.y));
            else if (e.type === 'SPLINE' && Core.splinePts) pts = Core.splinePts(e).map(q => P(q.x, q.y));
            if (!pts || pts.length < 2) return null;
            let L = 0, x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
            for (let i = 0; i < pts.length; i++) { const q = pts[i]; if (i) L += Math.hypot(q.x - pts[i - 1].x, q.y - pts[i - 1].y); x0 = Math.min(x0, q.x); y0 = Math.min(y0, q.y); x1 = Math.max(x1, q.x); y1 = Math.max(y1, q.y); }
            return L > 0 ? { len: L, box: { minX: x0, minY: y0, maxX: x1, maxY: y1 }, pts } : null;
        };
        const visit = (e, m, depth, layer) => {
            const lay = (!e.layer || e.layer === '0') && layer ? layer : (e.layer || '0');
            if (/dim|text|hatch|axis|grid|center|border|title/i.test(lay)) return;
            if (e.type === 'INSERT') {
                const blk = d.blocks && d.blocks[e.name];
                if (!blk || depth > 1 || /^\*/.test(e.name) || (blk.entities || []).length > 400) return;
                const bm = M.mul(m, insertMatrix(e, blk));
                for (const c of blk.entities || []) visit(c, bm, depth + 1, lay);
                return;
            }
            const g = lenOf(e, m);
            if (g) out.push(Object.assign(g, { layer: lay, ent: depth ? null : e }));
        };
        for (const e of d.entities || []) if ((e.space || 'model') === 'model') visit(e, M.identity(), 0, null);
        return out;
    }

    function drawnBars(d, items, pref, H, opts) {
        const res = { pairs: 0, confirmed: 0, filled: 0, typo: 0, mismatch: [], layers: [], f: null };
        const bars = items.filter(i => (i.kind === 'bar' || i.kind === 'spaced') && i.src && i.src.frame === 'model');
        if (!bars.length) return res;
        const ents = drawnEntities(d);
        if (!ents.length) return res;
        // spatial grid of entity boxes
        const cell = Math.max(H * 20, 1e-6), grid = new Map();
        ents.forEach((e, i) => {
            for (let x = Math.floor(e.box.minX / cell); x <= Math.floor(e.box.maxX / cell); x++) for (let y = Math.floor(e.box.minY / cell); y <= Math.floor(e.box.maxY / cell); y++) {
                const k = x + ',' + y; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(i);
            }
        });
        const R = H * 6;
        const near = (x, y, rad) => {
            const R = rad || H * 6;
            const seen = new Set(), out = [];
            for (let gx = Math.floor((x - R) / cell); gx <= Math.floor((x + R) / cell); gx++) for (let gy = Math.floor((y - R) / cell); gy <= Math.floor((y + R) / cell); gy++) {
                for (const i of grid.get(gx + ',' + gy) || []) {
                    if (seen.has(i)) continue; seen.add(i);
                    const b = ents[i].box, dx = Math.max(b.minX - x, 0, x - b.maxX), dy = Math.max(b.minY - y, 0, y - b.maxY), dd = Math.hypot(dx, dy);
                    if (dd <= R) out.push({ e: ents[i], dd });
                }
            }
            return out.sort((a, b) => a.dd - b.dd);
        };
        const unitM = pref === 'cm-ish' || pref === 'cm' ? 0.01 : 0.001;
        const labelM = it => { const L = toMetres(it.len, 0.3, 16, pref); return L || null; };
        // 1. the drawing's own scale: metres of label per drawn unit (includes the office's hook / lap allowance)
        const ratios = [];
        for (const it of bars) {
            const L = labelM(it); if (!L) continue;
            it._near = near(it.src.x, it.src.y).slice(0, 8);
            for (const c of it._near) ratios.push(Math.log10(L / c.e.len));
        }
        if (ratios.length < 3) return res;
        const bin = 0.02, hist = new Map();
        for (const r of ratios) { const b = Math.round(r / bin); hist.set(b, (hist.get(b) || 0) + 1); }
        let bestB = null, bestN = 0;
        for (const [b, n] of hist) { const w = n + (hist.get(b - 1) || 0) + (hist.get(b + 1) || 0); if (w > bestN) { bestN = w; bestB = b; } }
        const f0 = Math.pow(10, bestB * bin);
        const okR = r => Math.abs(r / f0 - 1) <= 0.15;
        // 2. confirmed pairs → refined scale and the rebar layers
        const pairs = [];
        for (const it of bars) {
            const L = labelM(it); if (!L || !it._near) continue;
            const c = it._near.find(c2 => okR(L / c2.e.len));
            if (c) { pairs.push({ it, e: c.e, r: L / c.e.len }); it.drawnLen = c.e.len; }
        }
        if (pairs.length < 3) return res;
        const rs = pairs.map(q => q.r).sort((a, b) => a - b);
        const f = rs[Math.floor(rs.length / 2)];
        // the scale must be a real drawing unit (mm / cm / m) give or take the hook / lap allowance
        if (![0.001, 0.01, 1].some(u => f / u >= 0.85 && f / u <= 1.2)) { res.rejected = 'drawn bars do not match the labels at a normal scale'; return res; }
        const layerN = {}; pairs.forEach(q => { layerN[q.e.layer] = (layerN[q.e.layer] || 0) + 1; });
        const layers = Object.keys(layerN).filter(l => layerN[l] >= Math.max(2, pairs.length * 0.1));
        Object.assign(res, { pairs: pairs.length, confirmed: pairs.length, f, layers, unitGuess: [0.001, 0.01, 1].reduce((a, u) => Math.abs(Math.log(f / u)) < Math.abs(Math.log(f / a)) ? u : a, 0.001) });
        const onLayer = e => layers.includes(e.layer);
        const unit = res.unitGuess;
        const steelLayer = e => onLayer(e) || /rein|rebar|\bbar|stir|steel/i.test(e.layer);
        const closed = e => (e.ent && (e.ent.isClosed || e.ent.closed)) || (e.pts.length > 3 && Math.hypot(e.pts[0].x - e.pts[e.pts.length - 1].x, e.pts[0].y - e.pts[e.pts.length - 1].y) <= e.len * 0.02);
        /** Nearest drawn bar (metres, with the drawing's allowance) on the rebar layers. */
        res.near = (x, y, minM, maxM, rad) => { const c = near(x, y, rad || H * 8).find(q => onLayer(q.e) && q.e.len * f >= minM && q.e.len * f <= maxM); return c ? c.e.len * f : null; };
        /** Perimeter (m) of the nearest drawn stirrup: a closed shape on a steel layer, sides 8–120 cm. */
        const dimR = [];
        for (const e of d.entities || []) {
            if (e.type !== 'DIMENSION' || (e.space || 'model') !== 'model' || !(e.measurement > 0) || !(e.dimType === 0 || e.dimType === 1)) continue;
            const dx = e.x2 - e.x1, dy = e.y2 - e.y1, rr = (e.rotation || 0) * Math.PI / 180;
            const geo = e.dimType === 1 ? Math.hypot(dx, dy) : Math.abs(dx * Math.cos(rr) + dy * Math.sin(rr));
            if (geo > 0 && isFinite(geo)) dimR.push({ x: (e.x1 + e.x2) / 2, y: (e.y1 + e.y2) / 2, r: e.measurement / geo });
        }
        const medR = a => { const z = a.slice().sort((p2, q2) => p2 - q2); return z.length ? z[Math.floor(z.length / 2)] : null; };
        const globalR = medR(dimR.map(q => q.r));
        const localScale = (x, y, rad) => {
            if (!globalR) return 1;
            const loc = dimR.filter(q => Math.hypot(q.x - x, q.y - y) <= rad).map(q => q.r);
            if (loc.length < 2) return 1;
            const k = medR(loc) / globalR;
            return (k > 0.1 && k < 0.92) || (k > 1.08 && k < 10) ? k : 1;
        };
        res.stirrup = (x, y, rad, maxW, maxH) => {
            for (const q of near(x, y, rad || H * 40)) {
                const e = q.e; if (!steelLayer(e) || !closed(e)) continue;
                const ks = localScale((e.box.minX + e.box.maxX) / 2, (e.box.minY + e.box.maxY) / 2, H * 30);   // enlarged section detail
                const w = (e.box.maxX - e.box.minX) * unit * ks, h = (e.box.maxY - e.box.minY) * unit * ks;
                const lo = Math.min(w, h), hi = Math.max(w, h);
                if (lo >= 0.08 && lo <= (maxW || 1.2) && hi <= (maxH || 1.2)) return { per: e.len * unit * ks, w, h, detailScale: ks };
            }
            return null;
        };
        // 3. VAR / missing lengths from the drawn bar; unit typos; contradictions
        for (const it of bars) {
            const L = labelM(it);
            const cand = (it._near || near(it.src.x, it.src.y).slice(0, 8)).filter(c => onLayer(c.e) && c.e.len * f >= 0.3);
            if (!cand.length) continue;
            const c = cand[0], dM = c.e.len * f;
            const missing = it.len === 'VAR' || it.len === null || it.len === undefined || !isFinite(it.len);
            if (it.kind === 'spaced' && it.len !== 'VAR') continue;     // stirrups / meshes: cut length comes from the section
            if (missing) {
                it.labelLen = it.len; it.len = Math.round(dM / unitM); it.lenFrom = 'drawn'; it.drawnLen = c.e.len; res.filled++;
                continue;
            }
            if (it.drawnLen) continue;                       // already confirmed
            if (!L) {                                         // label length unreadable
                it.labelLen = it.len; it.len = Math.round(dM / unitM); it.lenFrom = 'drawn'; res.filled++; continue;
            }
            const r = L / dM;
            if (Math.abs(r / 10 - 1) <= 0.15 || Math.abs(r * 10 - 1) <= 0.15) {   // written in the wrong unit
                it.labelLen = it.len; it.len = Math.round(dM / unitM); it.lenFrom = 'drawn (unit typo in label)'; res.typo++;
                continue;
            }
            if ((r > 1.5 || r < 0.67) && cand[0].dd <= H * 1.5 && it.kind === 'bar') res.mismatch.push({ src: it.src, label: L, drawn: dM });
        }
        for (const it of bars) delete it._near;
        return res;
    }

    // ── 2c. Detailing rules: EN 1992-1-1 as adopted in Ethiopia (ES EN 1992-1-1), ES EN 1998-1 ──
    const FCTK005 = { 12: 1.1, 16: 1.3, 20: 1.5, 25: 1.8, 30: 2.0, 35: 2.2, 40: 2.5, 45: 2.7, 50: 2.9 };   // EN Table 3.1
    const FCTM = { 12: 1.6, 16: 1.9, 20: 2.2, 25: 2.6, 30: 2.9, 35: 3.2, 40: 3.5, 45: 3.8, 50: 4.1 };
    const near5 = (tbl, f) => { const ks = Object.keys(tbl).map(Number); let b = ks[0]; for (const k of ks) if (Math.abs(k - f) < Math.abs(b - f)) b = k; return tbl[b]; };
    /** Concrete and steel grades from the notes, bond strength, anchorage and lap lengths. */
    function detailingRules(texts, opts) {
        let fck = opts.fck || 0, fyk = opts.fyk || 0, fckFrom = opts.fck ? 'entered' : '', fykFrom = opts.fyk ? 'entered' : '';
        if (!fck || !fyk) {
            const cc = {}, sc = {};
            for (const x of texts) {
                const t = x.t; if (t.length > 160) continue;
                let m;
                if (!fck && (m = /(?:\bC\s*[-–]?\s*(\d{2})(?:\s*\/\s*\d{2})?\b|concrete\s*(?:grade|class)?\s*[:=]?\s*C?\s*[-–]?\s*(\d{2})\b)/i.exec(t)) && (/concrete|grade|class|C\s*[-–]\s*\d|C\d{2}\s*\//i.test(t))) { const v = +(m[1] || m[2]); if (v >= 15 && v <= 50) cc[v] = (cc[v] || 0) + 1; }
                if (!fyk && (m = /(?:f\s*y\s*k?|fy)\s*[=:]?\s*(\d{3})|\bS\s*[-–]?\s*(\d{3})\b|\bgrade\s*(\d{3})\b|\bB\s*(\d{3})\b/i.exec(t))) { const v = +(m[1] || m[2] || m[3] || m[4]); if (v >= 240 && v <= 600) sc[v] = (sc[v] || 0) + 1; }
            }
            const top = o => { let b = 0, n = 0; for (const k in o) if (o[k] > n) { n = o[k]; b = +k; } return b; };
            if (!fck && top(cc)) { fck = top(cc); fckFrom = 'drawing notes'; }
            if (!fyk && top(sc)) { fyk = top(sc); fykFrom = 'drawing notes'; }
        }
        if (!fck) { fck = 25; fckFrom = 'assumed (C25/30)'; }
        if (!fyk) { fyk = 400; fykFrom = 'assumed (B400)'; }
        // ES EN 1992-1-1 3.1.6(2)P: the Ethiopian note recommends alpha_ct = 0.85 (EN: 1.0), so laps are about 18 % longer than by the EN value
        const alphaCt = opts.alphaCt || 0.85;
        const fctd = alphaCt * near5(FCTK005, fck) / 1.5, fbdGood = 2.25 * 1 * 1 * fctd, fyd = fyk / 1.15;   // 3.1.6, 8.4.2
        const lbRqd = fyd / (4 * fbdGood);                       // × Ø  (EN 8.4.3, σsd = fyd)
        const a6 = 1.5;                                          // > 50 % lapped in one section (EN Table 8.3)
        const lapK = Math.max(a6 * lbRqd, 15);                   // × Ø, good bond (EN 8.7.3)
        const lapMm = d => Math.ceil(Math.max(lapK * d, 0.3 * a6 * lbRqd * d, 15 * d, 200) / 10) * 10;
        const lapTopMm = d => Math.ceil(Math.max(lapK / 0.7 * d, 200) / 10) * 10;       // poor bond η1 = 0.7
        return { fck, fyk, fckFrom, fykFrom, fctm: near5(FCTM, fck), fbd: +fbdGood.toFixed(2), lbRqd: Math.ceil(lbRqd), lapK: Math.ceil(lapK), lapMm, lapTopMm, a6, alphaCt,
            fykOutside: fyk < 400 || fyk > 600,                  // ES EN 1992-1-1 3.2.2(3)P: rules valid for fyk 400 to 600 MPa
            code: 'ES EN 1992-1-1:2015 (CES 149, alpha_ct = 0.85) with ES EN 1998-1:2015 (CES 160) detailing' };
    }

    /** Checks of each member's bars against its concrete (EN 1992-1-1 §9, ES EN 1998-1 §5.4.3). */
    function codeChecks(groups, rows, det, opts, thk) {
        const out = [], A = d => Math.PI * d * d / 4e6;     // m²
        const asMinK = Math.max(0.26 * det.fctm / det.fyk, 0.0013);   // EN 9.2.1.1(1)
        if (det.fykOutside) out.push({ msg: 'Steel fyk ' + det.fyk + ' MPa (' + det.fykFrom + ') is outside the 400 to 600 MPa range of ES EN 1992-1-1 (3.2.2(3)P): its detailing rules may not apply', src: null, rule: 'fyk-range' });
        const rowsOf = mb => rows.filter(r => r.src && r.src.length && r.member && r._mb === mb);
        for (const g of groups) {
            const mb = g.member, name = (mb.mark || '') + ' ' + (mb.title || '');
            const rs = rowsOf(mb);
            const mains = rs.filter(r => r.kind === 'main'), stir = rs.filter(r => r.kind === 'stirrup');
            const at = (mb.src && mb.src.frame) ? mb.src : null;
            if (mb.type === 'column' && mb.b && mb.h) {
                const Ac = mb.circ ? Math.PI * mb.b * mb.b / 4 : mb.b * mb.h;
                // one label is one level's bars (e.g. 8Ø16): take the strongest level
                const As = Math.max(0, ...g.labels.filter(it => it.kind === 'bar').map(it => it.bars.reduce((a, b) => a + b.n * A(b.d), 0)));
                if (As > 0) {
                    const rho = As / Ac;
                    if (rho < 0.01) out.push({ msg: name + ': column steel ' + (rho * 100).toFixed(2) + ' % of the section – below 1 % (ES EN 1998-1 §5.4.3.2.2) ', src: at, rule: 'col-min' });
                    if (rho > 0.04) out.push({ msg: name + ': column steel ' + (rho * 100).toFixed(2) + ' % – above 4 % outside laps (EN 1992-1-1 §9.5.2(3))', src: at, rule: 'col-max' });
                }
                const dl = g.labels.filter(it => it.kind === 'bar').flatMap(it => it.bars.map(b => b.d));
                if (dl.length && Math.min(...dl) < 12) out.push({ msg: name + ': column bars Ø' + Math.min(...dl) + ' – Ethiopian practice / ES EN 1998-1 use Ø12 minimum', src: at, rule: 'col-dia' });
                const ties = g.labels.filter(it => (it.kind === 'spaced' && (it.stir || it.d <= 10)) || it.kind === 'stirrup');
                for (const t of ties) {
                    const sp = spacingM(t.sRaw);
                    const lim = Math.min(20 * (dl.length ? Math.min(...dl) : 12) / 1000, Math.min(mb.b, mb.h), 0.4);
                    if (sp && sp > lim + 1e-6) { out.push({ msg: name + ': ties at ' + Math.round(sp * 1000) + ' mm – max ' + Math.round(lim * 1000) + ' mm = min(20Ø, b, 400) (EN 1992-1-1 §9.5.3(3))', src: t.src, rule: 'col-tie-s' }); break; }
                    if (dl.length && t.d < Math.max(6, Math.max(...dl) / 4)) { out.push({ msg: name + ': ties Ø' + t.d + ' – min Ø' + Math.max(6, Math.ceil(Math.max(...dl) / 4)) + ' (EN 1992-1-1 §9.5.3(1))', src: t.src, rule: 'col-tie-d' }); break; }
                }
            }
            if (mb.type === 'beam' && mb.b && mb.h) {
                const dEff = mb.h - (opts.cover || 0.025) - 0.018;
                const span = g.span || Math.max(0, ...mains.map(r => r.len || 0));
                const cont = mains.filter(r => r.len && span && r.len >= 0.6 * span);
                const As = cont.reduce((a, r) => a + r.n * A(r.d), 0);
                const asMin = asMinK * mb.b * dEff;
                if (cont.length && As < 2 * asMin * 0.999) out.push({ msg: name + ': continuous bars ' + Math.round(As * 1e6) + ' mm² top + bottom – less than 2 × As,min ' + Math.round(asMin * 1e6) + ' mm² (EN 1992-1-1 §9.2.1.1(1))', src: at, rule: 'beam-min' });
                const ties = g.labels.filter(it => (it.kind === 'spaced' && (it.stir || it.d <= 10)) || it.kind === 'stirrup');
                for (const t of ties) { const sp = spacingM(t.sRaw); if (sp && sp > 0.75 * dEff + 1e-6) { out.push({ msg: name + ': stirrups at ' + Math.round(sp * 1000) + ' mm – max 0.75 d = ' + Math.round(0.75 * dEff * 1000) + ' mm (EN 1992-1-1 §9.2.2(6))', src: t.src, rule: 'beam-stir-s' }); break; } }
            }
            if (mb.type === 'footing') {
                const depth = g.depth || mb.depth || opts.footingDepth;
                for (const r of rs.filter(r2 => r2.kind === 'mesh' && r2._s)) {
                    const dEff = depth - (opts.coverFooting || 0.05) - r.d / 1000;
                    const asm = A(r.d) / r._s, asMin = asMinK * dEff;        // per metre width
                    if (asm < asMin * 0.999) { out.push({ msg: name + ': mesh Ø' + r.d + ' @ ' + Math.round(r._s * 1000) + ' = ' + Math.round(asm * 1e6) + ' mm²/m – below As,min ' + Math.round(asMin * 1e6) + ' mm²/m (EN 1992-1-1 §9.2.1.1, §9.8.2)', src: r.src[0], rule: 'ftg-min' }); break; }
                }
            }
        }
        // slabs: bar spacing and minimum steel per metre (EN 9.3.1.1)
        const h = (thk && thk.slabThk) || 0.15;
        const sl = rows.filter(r => r.kind === 'slab' && r._s);
        let worst = null;
        for (const r of sl) {
            const dEff = h - (opts.coverSlab || 0.02) - r.d / 1000;
            const smax = Math.min(3 * h, 0.4), asm = A(r.d) / r._s, asMin = asMinK * dEff;
            if (r._s > smax + 1e-6 && !worst) worst = { msg: r.member + ': Ø' + r.d + ' @ ' + Math.round(r._s * 1000) + ' mm – max ' + Math.round(smax * 1000) + ' mm = min(3h, 400) for main bars (EN 1992-1-1 §9.3.1.1(3))', src: r.src[0], rule: 'slab-s' };
            if (asm < asMin * 0.999) { out.push({ msg: r.member + ': Ø' + r.d + ' @ ' + Math.round(r._s * 1000) + ' = ' + Math.round(asm * 1e6) + ' mm²/m – below As,min ' + Math.round(asMin * 1e6) + ' mm²/m (EN 1992-1-1 §9.3.1.1(1))', src: r.src[0], rule: 'slab-min' }); break; }
        }
        if (worst) out.push(worst);
        return out;
    }

    function toMetres(v, lo, hi, pref) {
        if (v === null || v === 'VAR' || !isFinite(v)) return null;
        const mm = v / 1000, cm = v / 100;
        const okMm = mm >= lo && mm <= hi, okCm = cm >= lo && cm <= hi;
        if (pref === 'mm') return mm; if (pref === 'cm') return cm;
        if (okMm && !okCm) return mm; if (okCm && !okMm) return cm;
        if (okMm && okCm) return pref === 'cm-ish' ? cm : mm;
        if (cm > hi * 2.5 || mm < lo / 2.5) return null;             // e.g. "L-99727" – a typing error in the drawing
        return Math.abs(Math.log(mm / ((lo + hi) / 2))) < Math.abs(Math.log(cm / ((lo + hi) / 2))) ? mm : cm;
    }
    const spacingM = s => (s === null || !isFinite(s)) ? null : (s < 50 ? s / 100 : s / 1000);

    // ── 3. Link labels to members ─────────────────────────────────────────
    function analyse(d, scope, opts) {
        opts = Object.assign({}, DEFAULTS, opts || {});
        const { texts, dims, segs } = collect(d, scope);
        const items = [];
        const badDia = [];
        for (const x of texts) {
            const p = parseLabel(x.t);
            if (!p) continue;
            // bar diameters that don't exist are typing errors: "Ø110c/c150" → Ø10
            const fix = d => KG_M[d] ? d : (d > 100 && KG_M[d % 100] ? d % 100 : null);
            let ok = true;
            if (p.d !== undefined) { const f = fix(p.d); if (f === null) ok = false; else if (f !== p.d) { badDia.push({ msg: 'Diameter Ø' + p.d + ' read as Ø' + f + ' – check "' + x.t + '"', src: x }); p.d = f; } }
            if (p.bars) for (const b of p.bars) { const f = fix(b.d); if (f === null) ok = false; else if (f !== b.d) { badDia.push({ msg: 'Diameter Ø' + b.d + ' read as Ø' + f + ' – check "' + x.t + '"', src: x }); b.d = f; } }
            if (p.kind === 'callout') { const f = fix(p.d); if (f === null) ok = false; }
            if (ok) items.push(Object.assign(p, { src: x }));
            else badDia.push({ msg: 'Unknown bar diameter, label skipped: "' + x.t + '"', src: x });
        }
        const H = median(texts.map(x => x.h).filter(h => h > 0)) || 2.5;
        // general notes: "the recommended foundation depth is 3.0 meter" → pit excavation depth
        opts.from = {};
        if (opts.excDepth === DEFAULTS.excDepth) {
            for (const x of texts) {
                if (x.t.length < 40) continue;
                const m = /foundation\s+depth\s*(?:is|of|=|:|shall be|should be)?\s*(?:min(?:imum)?\.?\s*)?(\d+(?:[.,]\d+)?)\s*(?:m\b|meters?|metres?|mts?)/i.exec(x.t);
                if (m) { const v = parseFloat(m[1].replace(',', '.')); if (v >= 0.8 && v <= 6) { opts.excDepth = v; opts.from.excDepth = 'drawing note'; break; } }
            }
        }
        // document preference for main-bar lengths: most values ≥ 1500 → mm, else cm
        const mainLens = items.filter(i => i.kind === 'bar' && isFinite(i.len)).map(i => i.len);
        const big = mainLens.filter(v => v >= 1500).length;
        const pref = opts.units !== 'auto' ? opts.units : (mainLens.length && big / mainLens.length < 0.35 ? 'cm-ish' : 'mm-ish');
        // bars as drawn: learn this drawing's rebar layers and scale from its own labels, fill VAR /
        // missing lengths from the drawn bar, catch unit typos, flag labels the drawing contradicts
        const drawn = drawnBars(d, items, pref, H, opts);
        const det = detailingRules(texts, opts);
        // footing / column names written down a plan, one per row ("Combined footing (CF-2)" beside each
        // row of the foundation plan): a column of three or more aligned titles is a set of plan tags
        {
            const named = items.filter(i => i.kind === 'member' && (i.type === 'footing' || i.type === 'column') && i.mark && !i.b && !i.pcs && i.src);
            for (const a of named) {
                if (a.kind !== 'member') continue;
                const h = a.src.h || H;
                const col = named.filter(b => b.src.frame === a.src.frame && b.type === a.type && Math.abs(b.src.x - a.src.x) < 4 * h && Math.abs(b.src.y - a.src.y) < 60 * h);
                if (col.length < 3) continue;
                const ys = col.map(b => b.src.y).sort((p2, q) => p2 - q), gaps = ys.slice(1).map((y, k) => y - ys[k]);
                if (Math.max(...gaps) > 40 * h) continue;
                for (const b of col) { b.kind = 'tag'; b.fromList = true; }
            }
        }
        const members = items.filter(i => i.kind === 'member');
        const levels = [...new Set(items.filter(i => i.kind === 'level').map(i => +i.v.toFixed(2)))].sort((a, b) => a - b);
        const thick = items.filter(i => i.kind === 'thickness');
        const tags = items.filter(i => i.kind === 'tag');
        const footings = members.filter(m => m.type === 'footing');
        const numbersNear = new Map(footings.map(m => [m, []]));
        if (footings.length) {
            const cand = items.filter(i => i.kind === 'number').map(i => ({ v: i.v, x: i.src.x, y: i.src.y, frame: i.src.frame, vp: i.src.vp, rot: null }))
                .concat(dims.map(dm => ({ v: dm.m, x: dm.x, y: dm.y, frame: dm.frame, vp: dm.vp, rot: dm.rot })));
            for (const c of cand) {
                let best = null, bd = Infinity;
                for (const m of footings) { if (m.src.frame !== c.frame || (c.vp !== null && c.vp !== undefined && m.src.vp !== null && m.src.vp !== undefined && c.vp !== m.src.vp)) continue; const dd = Math.hypot(m.src.x - c.x, (m.src.y - c.y) * 0.8); if (dd < bd) { bd = dd; best = m; } }
                if (best && bd < (c.vp !== null && c.vp !== undefined && c.vp === best.src.vp ? 150 : 60) * H) numbersNear.get(best).push(c);
            }
        }
        // level texts mark column elevations
        const levelItems = items.filter(i => i.kind === 'level');

        // link each quantity label to the nearest member title in the same frame (and the same
        // layout viewport when both are seen through one – a viewport frames one detail)
        const R = 90 * H;
        const sameVp = (a, b) => a.vp === null || a.vp === undefined || b.vp === null || b.vp === undefined || a.vp === b.vp;
        const colCx = mb => mb.src.x + (mb.src.ent && mb.src.ent.type === 'MTEXT' ? 0 : 0.4 * mb.src.h * mb.src.t.length);
        const isColElev = mb => mb.type === 'column' && !mb.pcs && /^COLUMN\s/i.test(mb.title);
        // does this office put detail titles above or below the drawing? Vote with the labels found
        // beyond the outermost titles of each stack of details (above the top one / below the bottom one).
        let conv = null;
        {
            const det = members.filter(m => !isColElev(m));
            const qty = items.filter(i => ['bar', 'spaced', 'stirrup', 'perstep', 'callout'].includes(i.kind));
            let A = 0, B = 0;
            for (const mb of det) {
                const near = o => o !== mb && o.src.frame === mb.src.frame && sameVp(o.src, mb.src) && Math.abs(o.src.x - mb.src.x) < 60 * H;
                const hasAbove = det.some(o => near(o) && o.src.y > mb.src.y && o.src.y - mb.src.y < 200 * H);
                const hasBelow = det.some(o => near(o) && o.src.y < mb.src.y && mb.src.y - o.src.y < 200 * H);
                const inX = it => it.src.frame === mb.src.frame && sameVp(it.src, mb.src) && Math.abs(it.src.x - mb.src.x) < 60 * H;
                if (!hasAbove) A += qty.filter(it => inX(it) && it.src.y > mb.src.y + 2 * H && it.src.y - mb.src.y < 100 * H).length;
                if (!hasBelow) B += qty.filter(it => inX(it) && it.src.y < mb.src.y - 2 * H && mb.src.y - it.src.y < 100 * H).length;
            }
            conv = B > 2 * A + 3 ? 'above' : A > 2 * B + 3 ? 'below' : null;
            if (conv) opts.from.titles = conv + ' the details (' + A + '/' + B + ')';
        }
        // how far above its title a column elevation reaches: up to its top level mark (+26.20 …)
        const colUpCache = new Map();
        const colUpMax = mb => {
            if (colUpCache.has(mb)) return colUpCache.get(mb);
            const hT = Math.max(H, mb.src.h || 0);
            const lv = items.filter(i => i.kind === 'level' && i.src && i.src.frame === mb.src.frame && i.src.x > mb.src.x - 5 * hT && i.src.x < mb.src.x + 30 * hT && i.src.y > mb.src.y && i.src.y - mb.src.y < 400 * hT);
            const v = lv.length >= 2 ? Math.max(...lv.map(i => i.src.y)) - mb.src.y + 10 * hT : 320 * H;
            colUpCache.set(mb, v); return v;
        };
        const linkScore = (it) => {
            let best = null, bs = Infinity, bestOther = null, bo = Infinity;
            for (const mb of members) {
                if (mb.src.frame !== it.src.frame) continue;
                let s;
                if (isColElev(mb)) {
                    // column elevation: the title sits under a tall drawing, labels are above it
                    const dx = Math.abs(colCx(mb) - it.src.x), up = it.src.y - mb.src.y, upMax = colUpMax(mb);
                    // elevations drawn side by side in a row: a label belongs to the nearest title on its left
                    const row = members.filter(o => o !== mb && isColElev(o) && o.src.frame === mb.src.frame && Math.abs(o.src.y - mb.src.y) < 5 * H);
                    if (row.length) {
                        const left = it.src.x - mb.src.x, rowH = Math.max(H, mb.src.h || 0);
                        const owned = row.some(o => o.src.x > mb.src.x && o.src.x <= it.src.x + rowH);
                        // no further right than the spacing between the titles of the row
                        const xs = row.map(o => o.src.x).concat(mb.src.x).sort((a, b) => a - b), gaps = xs.slice(1).map((x, k) => x - xs[k]).filter(v => v > rowH);
                        const rowSp = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 40 * rowH;
                        s = up > -5 * H && up < upMax && left > -2 * rowH && left < Math.min(40 * rowH, rowSp * 0.95) && !owned ? Math.abs(left) * 0.5 + up * 0.02 : Infinity;
                    } else s = up > -5 * H && up < upMax && dx < 30 * H ? dx + up * 0.02 : Infinity;
                } else {
                    const dx = Math.abs(mb.src.x - it.src.x), dy = Math.abs(mb.src.y - it.src.y);
                    // labels on the wrong side of a title (for this office's layout) count three times as far
                    const wrong = conv === 'above' ? it.src.y > mb.src.y + 3 * H : conv === 'below' ? it.src.y < mb.src.y - 3 * H : false;
                    s = (wrong ? dy * 3 : dy) + dx * 0.35;
                    if (s > (mb.type === 'footing' ? Math.max(R, 50 * (mb.src.h || 0)) : R)) s = Infinity;
                }
                if (!isFinite(s)) continue;
                if (sameVp(mb.src, it.src)) { if (s < bs) { bs = s; best = mb; } }
                else if (s < bo) { bo = s; bestOther = mb; }
            }
            return best ? { mb: best, s: bs } : bestOther ? { mb: bestOther, s: bo + R } : { mb: null, s: Infinity };
        };
        const linkTo = it => linkScore(it).mb;
        // plan titles: slab bars inside a floor plan belong to that plan (× floors it stands for)
        const plans = items.filter(i => i.kind === 'plan');
        const planOf = (it, list) => {
            let best = null, bs = Infinity;
            for (const pl of list || plans) {
                if (pl.src.frame !== it.src.frame) continue;
                if (it.src.vp !== null && it.src.vp !== undefined) { if (pl.src.vp !== it.src.vp) continue; }
                const dx = Math.abs(pl.src.x - it.src.x), dy = it.src.y - pl.src.y;
                if (it.src.vp === null || it.src.vp === undefined) { if (dy < -10 * H || dy > 220 * H || dx > 180 * H) continue; }
                const s = Math.abs(dy) + dx * 0.35;
                if (s < bs) { bs = s; best = pl; }
            }
            return best;
        };
        const groups = new Map();      // member → {member, labels[]}
        const loose = [], slabLabels = [];
        for (const it of items) {
            if (!['bar', 'spaced', 'stirrup', 'perstep'].includes(it.kind)) continue;
            const ls = linkScore(it);
            const pl = it.kind === 'spaced' && !it.stir && !it.mesh ? planOf(it) : null;
            if (pl && (!ls.mb || (it.src.vp !== null && it.src.vp !== undefined ? ls.mb.src.vp !== it.src.vp : ls.s > 40 * H))) { slabLabels.push({ it, plan: pl }); continue; }
            const mb = ls.mb;
            // beams and columns have main bars and stirrups, never long spaced bars: a long "Ø10 c/c 150-8694"
            // next to a beam detail belongs to the slab drawn beside it
            if (mb && (mb.type === 'beam' || mb.type === 'column') && it.kind === 'spaced' && !it.stir && !it.mesh) {
                const Ls = toMetres(it.len, 0.4, 16, pref);
                // longer than the member could hold as a stirrup (1.6 × its perimeter, or 2.2 m if the size is unknown)
                const stirMax = mb.b && mb.h ? 1.6 * 2 * (mb.b + mb.h) : 2.2;
                if (Ls && (Ls > 3.5 || Ls > stirMax)) { slabLabels.push({ it, plan: pl || { title: 'Slab bars beside ' + mb.title, floors: 1, sub: !!mb.sub }, moved: true }); continue; }
            }
            if (mb) { if (!groups.has(mb)) groups.set(mb, { member: mb, labels: [] }); groups.get(mb).labels.push(it); }
            else loose.push(it);
        }
        // separate section texts ("@ LEVEL +3.06m (20X30)") give a size to the nearest member without one;
        // column elevations carry one size per storey ("400x300", "c.col 500")
        for (const sc of items.filter(i => i.kind === 'section')) {
            const lc = linkScore(sc);
            if (lc.mb && lc.mb.type === 'column' && /^COLUMN\s/i.test(lc.mb.title) && lc.s < 30 * H) { (lc.mb.secs = lc.mb.secs || []).push(sc); continue; }
            let best = null, bd = Infinity;
            for (const mb of members) { if (mb.b || mb.src.frame !== sc.src.frame || !sameVp(mb.src, sc.src)) continue; const dd = Math.hypot(mb.src.x - sc.src.x, mb.src.y - sc.src.y); if (dd < bd) { bd = dd; best = mb; } }
            if (best && bd < 25 * H) { best.b = sc.b; best.h = sc.h; best.circ = sc.circ; }
        }
        for (const mb of members) if (mb.secs && mb.secs.length && !mb.b) { const top = mb.secs.slice().sort((a, b) => b.src.y - a.src.y)[0]; mb.b = top.b; mb.h = top.h; mb.circ = top.circ; }
        // section callouts ("3Ø16") – used when a beam detail gives no bar lengths
        for (const co of items.filter(i => i.kind === 'callout')) {
            const mb = linkTo(co);
            if (mb) { if (!groups.has(mb)) groups.set(mb, { member: mb, labels: [] }); (groups.get(mb).callouts = groups.get(mb).callouts || []).push(co); }
        }
        // members without labels still count (concrete), e.g. footing / column titles
        for (const mb of members) if (!groups.has(mb)) groups.set(mb, { member: mb, labels: [] });

        // tag counts (plans): F-1 ×5, C-1 ×8 …
        // counted per plan, then the largest plan count is used: the same footing / column tags are
        // repeated on other plans and in older versions kept in the file
        const tagCount = {};
        {
            // only part of a sheet / Model space measured: plan tags still count from the whole space
            // (the foundation plan with the F-1 / C-1 tags may be on a page that was left out)
            let tagList = tags, planList = plans;
            if (scope && scope.mode === 'window') {
                const full = collect(d, { mode: 'space', space: scope.space || 'model' }).texts;
                tagList = []; planList = [];
                for (const x of full) { const p = parseLabel(x.t); if (!p) continue; if (p.kind === 'tag') tagList.push(Object.assign(p, { src: x })); else if (p.kind === 'plan') planList.push(Object.assign(p, { src: x })); }
            }
            const per = {};
            for (const tg of tagList) {
                const pl = planOf(tg, planList);
                const k = (pl ? planList.indexOf(pl) : -1) + '|' + tg.mark;
                per[k] = (per[k] || 0) + 1;
            }
            for (const k in per) { const mark = k.slice(k.indexOf('|') + 1); tagCount[mark] = Math.max(tagCount[mark] || 0, per[k]); }
        }

        // dimensions near a member (footing sizes)
        const dimsNear = (mb, r) => dims.filter(dm => dm.frame === mb.src.frame && Math.hypot(dm.x - mb.src.x, dm.y - mb.src.y) <= r);

        return compute({ d, opts, pref, H, badDia, groups: [...groups.values()], loose, slabLabels, plans, segs, levels, thick, tagCount, dimsNear, numbersNear, levelItems, items, dims, texts, drawn, det });
    }

    // ── 4. Quantities ─────────────────────────────────────────────────────
    function compute(ctx) {
        const { opts, pref, groups, loose, levels, thick, tagCount, dimsNear, H } = ctx;
        const rows = [];          // bar schedule rows
        const issues = (ctx.badDia || []).slice();
        // members without a section size: take the stirrup shape drawn in their section
        if (ctx.drawn && ctx.drawn.stirrup) for (const g of groups) {
            const mb = g.member;
            if ((mb.b && mb.h) || !(mb.type === 'beam' || mb.type === 'column')) continue;
            const st = g.labels.find(it => it.kind === 'stirrup' || (it.kind === 'spaced' && (it.stir || it.d <= 10)));
            const at = st ? st.src : mb.src;
            if (at.frame !== 'model') continue;
            // a stirrup core is small: columns <= 60 cm, beams <= 50 cm wide and 90 cm deep (else another outline)
            const mw = mb.type === 'column' ? 0.6 : 0.5, mh = mb.type === 'column' ? 0.6 : 0.9;
            const ds = ctx.drawn.stirrup(at.x, at.y, null, mw, mh) || (st ? ctx.drawn.stirrup(mb.src.x, mb.src.y, null, mw, mh) : null);
            if (ds) {
                mb.drawnPerim = ds.per;
                // the stirrup outline is the core of the section: + cover and the stirrup bar each side
                const add = 2 * (opts.cover + (st ? st.d : 8) / 1000);
                const lo = Math.min(ds.w, ds.h), hi = Math.max(ds.w, ds.h);
                // a stirrup core is small: columns <= 60 cm, beams <= 50 cm wide and 90 cm deep (else it is another outline)
                if (!mb.b && !mb.h) { mb.b = +(lo + add).toFixed(2); mb.h = +(hi + add).toFixed(2); mb.sizeFrom = 'drawn stirrup + cover'; }
            }
        }
        const conc = [];          // concrete / formwork elements
        // no level texts in scope: storey height = typical column bar length − one 40Ø lap
        let storeyDef = opts.storey;
        if (levels.filter(v => v >= 0).length < 2) {
            const colL = [];
            for (const g of groups) if (g.member.type === 'column' && /^COLUMN\s/i.test(g.member.title))
                for (const it of g.labels) if (it.kind === 'bar' && isFinite(it.len)) { const L = toMetres(it.len, 1, 8, pref); if (L) colL.push(+(L - 0.04 * it.bars[0].d).toFixed(2)); }
            const st = mode(colL.filter(v => v >= 2.4 && v <= 5));
            if (st) { storeyDef = st; (opts.from = opts.from || {}).storey = 'column bar length − 40Ø lap'; }
        }
        const storeys = storeyHeights(levels, storeyDef);
        const plans = ctx.plans || [];
        const planThk = plans.find(p => p.thk && !p.sub && !p.roof) || plans.find(p => p.thk && !p.sub);
        const gPlanThk = plans.find(p => p.thk && p.sub);
        const slabThk = (planThk && planThk.thk) || (thick.find(t => t.what === 'SLAB' && t.scope !== 'ground') || {}).m || null;
        const gSlabThk = (gPlanThk && gPlanThk.thk) || (thick.find(t => t.what === 'SLAB' && t.scope === 'ground') || {}).m || opts.groundSlabThk;
        const typFloors = (plans.filter(p => p.slab && !p.sub && !p.roof).reduce((s, p) => s + (p.floors || 1), 0)) || null;
        ctx.slabThk = slabThk;
        const hcThk = (thick.find(t => /HARD/.test(t.what)) || {}).m || opts.hardcoreThk;
        const leanThk = (thick.find(t => /LEAN|BLIND/.test(t.what)) || {}).m || opts.leanThk;

        const widthsAll = [];
        const groupRows = (g) => {
            const mb = g.member;
            let mult = mb.mult || 1;
            // footings / columns: use plan tag count when no pcs given
            if (!mb.pcs && mb.mark && (mb.type === 'footing' || mb.type === 'column') && tagCount[mb.mark]) mult = tagCount[mb.mark];
            g.mult = mult;
            const name = (mb.mark ? mb.mark + ' · ' : '') + shortTitle(mb.title);
            const zone = mb.sub ? 'sub' : 'super';
            // column elevation drawn storey by storey: the lowest bars / section are the foundation column
            const elev = mb.type === 'column' && /^COLUMN\s/i.test(mb.title);
            const barYs = [...new Set(g.labels.filter(it => it.kind === 'bar').map(it => Math.round(it.src.y / H)))].sort((a, b) => a - b);
            const lowY = elev && barYs.length >= 3 ? barYs[0] : null;
            g.elevSub = lowY;
            const zoneOf = it => (lowY !== null && Math.round(it.src.y / H) <= lowY) ? 'sub' : zone;
            const nameOf = it => zoneOf(it) === 'sub' && zone !== 'sub' ? name + ' (foundation column)' : name;
            const mains = [];
            for (const it of g.labels) if (it.kind === 'bar') {
                let L = toMetres(it.len, 0.4, 16, pref);
                const fromDim = !L && it.src.run && (it.len === 'VAR' || it.len === null) ? toMetres(it.src.run, 0.4, 16, pref) : null;
                if (fromDim) L = fromDim;
                for (const b of it.bars) {
                    const row = { _mb: mb, zone: zoneOf(it), member: nameOf(it), type: mb.type, mark: it.mark || '', d: b.d, n: b.n, members: mult, len: L, src: [it.src], kind: 'main', note: '' };
                    if (fromDim) row.note = 'VAR length = dimensioned extent ' + fmt(L) + ' m – check laps';
                    if (L === null && it.len === 'VAR' && elev && zoneOf(it) === 'sub' && ctx.det) {
                        // foundation-column starter bars: column height to ground + footing depth less cover
                        // + 90° foot bend (12Ø) + ES EN 1992-1-1 lap to the bars above
                        const zs = g.labels.filter(q => q.kind === 'spaced' && q.src.run).sort((a, b) => a.src.y - b.src.y);
                        const zr = zs.length ? toMetres(zs[0].src.run, 0.5, 6, pref) : null;
                        const fd = opts.footingDepth || 0.4, hf = zr || Math.max(0.5, (opts.excDepth || 1.5) - fd);
                        const est = +(hf + fd - (opts.coverFooting || 0.05) + 12 * b.d / 1000 + ctx.det.lapMm(b.d) / 1000).toFixed(2);
                        row.len = est; L = est;
                        row.note = 'VAR: estimated ' + fmt(hf) + ' m column + ' + fmt(fd - (opts.coverFooting || 0.05)) + ' m into footing + 12Ø bend + lap ' + ctx.det.lapMm(b.d) + ' mm (ES EN 1992-1-1) – check';
                        issues.push({ msg: 'Variable length estimated (foundation column): ' + it.src.t + ' → ' + fmt(est) + ' m', src: it.src });
                    }
                    if (L === null) { row.note = it.len === 'VAR' ? 'length VAR – enter length' : 'length not readable – check the label'; issues.push({ msg: (it.len === 'VAR' ? 'Variable length: ' : 'Check length (typing error?): ') + it.src.t, src: it.src }); }
                    rows.push(row); if (L) mains.push(L);
                }
            }
            let span = mains.length ? Math.max(...mains) : null;
            if (!span && mb.type === 'beam') {
                // no bar lengths: overall length = largest dimension next to the title
                const lens = ctx.dims.filter(dm => dm.frame === mb.src.frame && Math.hypot(dm.x - mb.src.x, dm.y - mb.src.y) < 40 * H)
                    .map(dm => toMetres(dm.m, 1.5, 25, 'mm-ish')).filter(v => v && v >= 1.5 && v <= 25);
                if (lens.length) { span = Math.max(...lens); g.spanFrom = 'dimension'; }
                if (span && g.callouts && g.callouts.length) {
                    const seenC = new Set();
                    for (const co of g.callouts) {
                        const k = co.n + 'Ø' + co.d; if (seenC.has(k)) continue; seenC.add(k);
                        rows.push({ zone, member: name, type: mb.type, mark: '', d: co.d, n: co.n, members: mult, len: span, src: [co.src], kind: 'main', note: 'estimate: bars from section × beam length ' + fmt(span) + ' m – check' });
                    }
                    issues.push({ msg: name + ': bar lengths are dimensions on the drawing – estimated from sections × beam length', src: mb.src });
                }
            }
            g.span = span;
            const isTie = (it) => it.d <= 10 && it.len !== 'VAR' && toMetres(it.len, 0.3, 2.2, 'mm-ish') !== null && toMetres(it.len, 0.3, 2.2, 'mm-ish') <= 2.2 && !it.mesh;
            const meshLabels = g.labels.filter(it => it.kind === 'spaced' && !it.mesh && it.len !== 'VAR' && !(mb.type === 'footing' && isTie(it)));
            if (mb.type === 'footing') {
                const sz = footingSize(mb, ctx);
                if (sz) { g.side = sz.side; g.side2 = sz.side2 || sz.side; g.depth = sz.depth; }
                // a pad is no bigger than its bottom bars + cover: when the dimension read is clearly larger
                // (an overall / excavation dimension), take the size from the mesh bars (label or drawn bar)
                if (!(mb.b > 0.5)) {
                    const barL = meshLabels.map(it => toMetres(it.len, 0.5, 12, 'mm-ish') || (ctx.drawn && ctx.drawn.near && it.src.frame === 'model' ? ctx.drawn.near(it.src.x, it.src.y, 0.5, 6) : null)).filter(Boolean).sort((a, b) => b - a);
                    if (barL.length) {
                        const two = barL.length > 1 && barL[0] - barL[barL.length - 1] > 0.2;
                        const cf = opts.coverFooting || opts.cover;
                        const s1 = +(barL[0] + 2 * cf).toFixed(2), s2 = +((two ? barL[barL.length - 1] : barL[0]) + 2 * cf).toFixed(2);
                        // bars of two lengths give both sides; one length gives only the side it spans
                        if (!g.side) { g.side = s1; g.side2 = s2; g.sizeFrom = 'mesh bars'; }
                        else if (two && s1 < g.side * 0.8) { g.sizeWas = g.side; g.side = s1; g.side2 = s2; g.sizeFrom = 'mesh bars'; }
                        else if (!two && s1 < (g.side2 || g.side) * 0.8) { g.sizeWas = g.side2 || g.side; g.side2 = s1; g.sizeFrom = 'mesh bars'; }
                        // bars longer than the pad read from the dimensions: the pad is at least bars + cover
                        else if (two && s1 > 1.6 * s2 && s1 > Math.max(g.side, g.side2 || 0) * 1.25) { g.sizeWas = g.side; g.side = s1; g.side2 = s2; g.sizeFrom = 'mesh bars (longer than the dimension read)'; }
                    }
                }
            }
            for (const it of g.labels) {
                if (it.kind === 'spaced' && it.src.run && (mb.type === 'beam' || mb.type === 'column' || mb.type === 'stair')) {
                    // spacing written on a dimension: the dimension is the zone the bars are spread over
                    const s = spacingM(it.sRaw);
                    const run = toMetres(it.src.run, 0.05, 30, pref);
                    if (!s || !run) continue;
                    const long = it.len && it.len !== 'VAR' && !it.stir && toMetres(it.len, 0.4, 16, pref) > 3.5;
                    const cut = long ? toMetres(it.len, 0.4, 16, pref) : (it.len && it.len !== 'VAR' ? toMetres(it.len, 0.3, 3.5, 'mm-ish') : null) || stirrupCut(mb, it.d, opts, mb.circ);
                    const n = Math.ceil(run / s) + 1;
                    rows.push({ zone: zoneOf(it), member: nameOf(it), type: mb.type, mark: long ? '' : 'stirrup', d: it.d, n, members: mult, len: cut, src: [it.src], kind: long ? 'spaced' : 'stirrup', fromRun: true, note: `ROUNDUP(${fmt(run)}/${fmt(s)})+1 over the dimensioned zone` + (cut ? (!long && !(mb.b && mb.h) && mb.drawnPerim ? '; cut length from the drawn stirrup' : '') : ' – enter cut length') });
                    if (!cut) issues.push({ msg: 'Stirrup cut length unknown in ' + name + ' – add the section size', src: it.src });
                    continue;
                }
                if (it.kind === 'spaced') {
                    const s = spacingM(it.sRaw);
                    if (!s) continue;
                    if (it.mesh || it.len === 'VAR') { issues.push({ msg: (it.mesh ? 'Mesh' : 'Variable length') + ' "' + it.src.t + '" in ' + name + ' – enter quantity', src: it.src }); continue; }
                    if (mb.type === 'footing' && isTie(it)) {
                        const cut = toMetres(it.len, 0.3, 2.2, 'mm-ish');
                        const run = opts.excDepth;
                        rows.push({ zone, member: name + ' (foundation column ties)', type: 'column', mark: 'stirrup', d: it.d, n: Math.ceil(run / s) + 1, members: mult, len: cut, src: [it.src], kind: 'stirrup', note: 'ROUNDUP(' + fmt(run) + '/' + fmt(s) + ')+1, column height = excavation depth' });
                        continue;
                    }
                    if (mb.type === 'footing') {
                        let L = toMetres(it.len, 0.5, 12, 'mm-ish'), Lhow = '';
                        if (!L && ctx.drawn && ctx.drawn.near && it.src.frame === 'model') { L = ctx.drawn.near(it.src.x, it.src.y, 0.5, 6); if (L) Lhow = 'bar length measured on the drawn bar'; }
                        if (!L && (g.side || (mb.b && mb.b > 0.5))) { const sd = g.side2 || g.side || mb.b; L = +(sd - 2 * (opts.coverFooting || opts.cover) + 2 * opts.hook * it.d / 1000).toFixed(3); Lhow = 'bar length = pad size less cover + hooks (assumed)'; }
                        let side = g.side || (mb.b && mb.b > 0.5 ? mb.b : (L ? Math.max(0.5, L - 0.3) : null));
                        // rectangular pad: bars running along one side are spread across the other
                        if (g.side && g.side2 && Math.abs(g.side - g.side2) > 0.05 && L) side = Math.abs(L - g.side) < Math.abs(L - g.side2) ? g.side2 : g.side;
                        const n = side ? Math.ceil(side / s) + 1 : 0;
                        const dirs = it.both || meshLabels.length === 1 ? 2 : 1;
                        // the same mesh is labelled in the plan and again in the section (and repeated details):
                        // one bar size + spacing + layer runs in two directions at most
                        const mk = it.d + '|' + s + '|' + (/top/i.test(it.src.t) ? 'top' : 'bot');
                        g._mesh = g._mesh || {};
                        g._mesh[mk] = (g._mesh[mk] || 0) + dirs;
                        if (g._mesh[mk] > 2) { if (!g._meshDup) issues.push({ msg: 'Repeated mesh label "' + it.src.t + '" in ' + name + ' taken as the same bars (plan + section) – if the footing also has a top mesh with this label, add it', src: it.src }); g._meshDup = (g._meshDup || 0) + 1; continue; }
                        rows.push({ _mb: mb, _s: s, zone, member: name, type: mb.type, mark: '', d: it.d, n, members: mult * dirs, len: L, src: [it.src], kind: 'mesh', note: `ROUNDUP(${fmt(side)}/${fmt(s)})+1, ${dirs} direction(s)` + (g.side || mb.b ? '' : ' – footing size estimated') + (Lhow ? '; ' + Lhow : '') });
                    } else if ((mb.type === 'beam' || mb.type === 'column') && it.both) {
                        issues.push({ msg: 'Face / wall bars "' + it.src.t + '" in ' + name + ' – enter quantity', src: it.src });
                    } else if ((mb.type === 'beam' || mb.type === 'column') && (!it.len || it.stir || toMetres(it.len, 0.4, 3.5, 'mm-ish') !== null && (it.len < 3500 || it.stir))) {
                        // stirrups: number from member length, cut length from label or section
                        let cut = it.len ? toMetres(it.len, 0.4, 3.5, 'mm-ish') : null;
                        if (!cut) cut = stirrupCut(mb, it.d, opts);
                        const runLen = mb.type === 'column' ? (span || storeys.typical) : span;
                        const n = runLen ? Math.ceil(runLen / s) + 1 : 0;
                        const row = { zone, member: name, type: mb.type, mark: 'stirrup', d: it.d, n, members: mult, len: cut, src: [it.src], kind: 'stirrup', note: runLen ? `ROUNDUP(${fmt(runLen)}/${fmt(s)})+1` : 'member length unknown – enter count' };
                        if (!runLen || !cut) issues.push({ msg: 'Check stirrups of ' + name, src: it.src });
                        rows.push(row);
                    } else {
                        // slab / other spaced bars: count over the distribution width (estimated = bar length)
                        const L = toMetres(it.len, 0.5, 14, 'mm-ish');
                        if (!L) { issues.push({ msg: 'Check length (typing error?): ' + it.src.t, src: it.src }); continue; }
                        const width = stripWidth(it, ctx, pref);
                        const row = { zone, member: name, type: mb.type, mark: '', d: it.d, n: width ? Math.ceil(width / s) + 1 : 0, members: mult, len: L, src: [it.src], kind: 'spaced', note: width ? 'ROUNDUP(' + fmt(width) + '/' + fmt(s) + ')+1, strip between beams' : '' };
                        if (!width) { row.needW = s; } else widthsAll.push(width);
                        rows.push(row);
                    }
                } else if (it.kind === 'stirrup') {
                    const s = spacingM(it.sRaw) || 0.2;
                    const cut = toMetres(it.cutRaw, 0.4, 3.5, 'mm-ish') || stirrupCut(mb, it.d, opts);
                    const runLen = mb.type === 'column' ? (span || storeys.typical) : span;
                    const n = runLen ? Math.ceil(runLen / s) + 1 : 0;
                    rows.push({ zone, member: name, type: mb.type, mark: 'stirrup', d: it.d, n, members: mult, len: cut, src: [it.src], kind: 'stirrup', note: runLen ? `ROUNDUP(${fmt(runLen)}/${fmt(s)})+1` : 'enter count' });
                } else if (it.kind === 'perstep') {
                    issues.push({ msg: 'Stair bars "' + it.src.t + '" – enter number of steps', src: it.src });
                }
            }
            // stirrups: one row per member for each Ø + spacing (labels repeat per span / section)
            {
                const seenS = new Map();
                for (let k = rows.length - 1; k >= 0; k--) {
                    const r = rows[k];
                    if (r.member !== name || r.kind !== 'stirrup' || r.fromRun) continue;
                    const key = r.d + '|' + (r.note || '').replace(/^.*?\//, '').slice(0, 20) + '|' + r.member;
                    if (seenS.has(key)) {
                        const keep = seenS.get(key);
                        keep.src.push(...r.src);
                        if (!keep.len && r.len) keep.len = r.len;
                        rows.splice(k, 1);
                    } else seenS.set(key, r);
                }
            }
            // concrete for the member
            const el = concreteFor(mb, g, ctx, storeys, opts);
            if (Array.isArray(el)) conc.push(...el); else if (el) conc.push(el);
        };
        for (const g of groups) {
            const k0 = rows.length;
            groupRows(g);
            const mb = g.member;
            for (let k = k0; k < rows.length; k++) {
                const r = rows[k];
                let b = mb.b, h = mb.h, circ = mb.circ;
                // column elevations: links take the size of their own storey ("400x300" beside it)
                if (r.kind === 'stirrup' && mb.secs && mb.secs.length && r.src[0]) {
                    const y = r.src[0].y;
                    const s = mb.secs.slice().sort((p, q) => Math.abs(p.src.y - y) - Math.abs(q.src.y - y))[0];
                    b = s.b; h = s.h; circ = s.circ;
                    // cut length was worked out from the section (no length in the label) → redo for this storey
                    if (!/L\s*[=\-]|-\s*\d{3,}/i.test(r.src[0].t)) { const c = stirrupCut({ b, h, circ }, r.d, opts, circ); if (c) { r.len = c; } }
                }
                r.geo = { b, h, circ, side: g.side, side2: g.side2, depth: g.depth || mb.depth };
            }
        }

        // slab bars inside floor plans: number = ROUNDUP(strip width / spacing) + 1, × floors of the plan
        const widths = [];
        const slabRows = [];
        for (const { it, plan } of ctx.slabLabels || []) {
            const s = spacingM(it.sRaw);
            const L = toMetres(it.len, 0.5, 16, pref);
            const pname = 'Slab · ' + shortTitle(plan.title).replace(/\s*,?\s*SLAB\s*(?:DEPTH|THICKNESS).*$/i, '');
            if (!s) continue;
            if (!L) { issues.push({ msg: (it.len === 'VAR' ? 'Variable length' : 'Slab bar without length') + ' "' + it.src.t + '" – enter quantity', src: it.src }); continue; }
            const w = stripWidth(it, ctx, pref);
            if (w) { widths.push(w); widthsAll.push(w); }
            slabRows.push({ it, plan, s, L, w, row: { _s: s, zone: plan.sub ? 'sub' : 'super', member: pname, type: 'slab', mark: '', d: it.d, n: 0, members: plan.floors || 1, len: L, src: [it.src], kind: 'slab', note: '' } });
        }
        const wTyp = median(widths) || median(widthsAll) || null;
        for (const sr of slabRows) {
            const w = sr.w || wTyp || Math.min(sr.L, 4);
            sr.row.n = Math.ceil(w / sr.s) + 1;
            sr.row.note = `ROUNDUP(${fmt(w)}/${fmt(sr.s)})+1, ` + (sr.w ? 'strip between beams' : 'strip width estimated – check') + ((sr.plan.floors || 1) > 1 ? ', × ' + sr.plan.floors + ' floors' : '');
            rows.push(sr.row);
        }
        for (const r of rows) if (r.needW) {
            const w = wTyp || Math.min(r.len, 3);
            r.n = Math.ceil(w / r.needW) + 1;
            r.note = 'ROUNDUP(' + fmt(w) + '/' + fmt(r.needW) + ')+1, strip width estimated – check';
            delete r.needW;
        }

        // loose labels (no member title nearby): slab / mesh / general
        const nearLevel = (it) => ctx.levelItems.some(l => l.src.frame === it.src.frame && Math.abs(l.src.y - it.src.y) < 30 * H && Math.abs(l.src.x - it.src.x) < 60 * H);
        for (const it of loose) {
            if (it.kind === 'bar' && nearLevel(it)) {
                const L = toMetres(it.len, 1.0, 16, 'mm-ish');
                for (const b of it.bars) rows.push({ zone: 'super', member: 'Columns (elevation details)', type: 'column', mark: '', d: b.d, n: b.n, members: 1, len: L, src: [it.src], kind: 'main', note: 'one drawn column per label – check' });
                if (L === null) issues.push({ msg: 'Variable length: ' + it.src.t, src: it.src });
                continue;
            }
            if (it.kind === 'bar') {
                const L = toMetres(it.len, 0.4, 16, pref);
                for (const b of it.bars) rows.push({ zone: 'super', member: 'Not linked to a member', type: 'other', mark: it.mark || '', d: b.d, n: b.n, members: 1, len: L, src: [it.src], kind: 'main', note: 'check member / multiplier' });
            } else if (it.kind === 'spaced' && !it.mesh) {
                const L = toMetres(it.len, 0.5, 14, 'mm-ish');
                const s = spacingM(it.sRaw);
                const run = it.src.run ? toMetres(it.src.run, 0.05, 30, pref) : null;
                if (!L) { issues.push({ msg: 'Spacing without length: ' + it.src.t, src: it.src }); continue; }
                // distribution width: the dimension it is written on, the strip between beams, or the assumed detail width
                const sw = run ? null : stripWidth(it, ctx, pref);
                const w = run || (sw && sw <= 4 ? sw : null);       // stairs / small details are narrow
                const W = w || Math.min(L, opts.detailWidth);
                rows.push({ zone: 'super', member: 'Stair / other details (not linked)', type: 'other', mark: '', d: it.d, n: Math.ceil(W / s) + 1, members: 1, len: L, src: [it.src], kind: 'spaced', note: `ROUNDUP(${fmt(W)}/${fmt(s)})+1, ` + (run ? 'width from dimension' : w ? 'strip between edges' : 'width assumed – check, × no. of flights / floors') });
            } else if (it.kind === 'spaced' && it.mesh) {
                issues.push({ msg: 'Mesh "' + it.src.t + '" – enter slab area', src: it.src });
            }
        }
        // remove duplicate labels (same text at the same place, e.g. the same detail in two viewports)
        const seen = new Set();
        const uniq = rows.filter(r => { const s = r.src[0]; const k = r.member + '|' + s.t + '|' + Math.round(s.x) + '|' + Math.round(s.y) + '|' + r.d; if (seen.has(k)) return false; seen.add(k); return true; });
        uniq.forEach(r => { r.total = (r.n || 0) * (r.members || 1) * (r.len || 0); });

        // columns drawn with main bars but no tie label linked (ties only on a typical detail):
        // ties per ES EN 1998-1 §5.4.3.2.2 (critical zones) and EN 1992-1-1 §9.5.3 (elsewhere)
        if (ctx.det) {
            const bh = groups.map(g2 => g2.member).filter(m => m.type === 'beam' && m.h > 0.2 && m.h < 1.2).map(m => m.h).sort((a, b) => a - b);
            const hBeam = bh.length ? bh[Math.floor(bh.length / 2)] : 0.45;
            const r025 = v => Math.max(0.075, Math.floor(v / 0.025 + 1e-6) * 0.025);   // 75 mm: smallest practical tie pitch
            for (const g of groups) {
                const mb = g.member; if (mb.type !== 'column') continue;
                const nm = (mb.mark ? mb.mark + ' · ' : '') + shortTitle(mb.title);
                const mine = uniq.filter(r => r.member === nm || r.member === nm + ' (foundation column)');
                if (!mine.length || mine.some(r => r.kind === 'stirrup' || (r.kind === 'spaced' && r.d <= 12))) continue;
                const mains = mine.filter(r => r.kind === 'main'); if (!mains.length) continue;
                const dMax = Math.max(...mains.map(r => r.d)), dMin = Math.min(...mains.map(r => r.d));
                const cName = (mb.mark || '') + ' ' + shortTitle(mb.title);
                const segs = conc.filter(c => /column/.test(c.kind) && c.name.indexOf(cName) === 0 && c.dims && c.dims[0] > 0 && c.dims[1] > 0);
                if (!segs.length) continue;
                const dt = Math.max(8, Math.ceil(dMax / 4 / 2) * 2), cv = opts.cover, hk = 10 * dt / 1000;
                for (const c of segs) {
                    const [Hc, b, h] = c.dims, small = Math.min(b, h), big = Math.max(b, h);
                    const b0 = small - 2 * cv - dt / 1000;
                    const sCr = r025(Math.min(b0 / 2, 0.175, 8 * dMin / 1000)), sMid = r025(Math.min(20 * dMin / 1000, small, 0.4));
                    const Lc = Math.max(0.5, Hc - hBeam), lcr = Math.max(big, Lc / 6, 0.45);
                    const n = 2 * Math.ceil(lcr / sCr) + Math.max(0, Math.ceil((Lc - 2 * lcr) / sMid)) + Math.ceil(hBeam / sCr) + 1;
                    // perimeter tie + cross-ties so no bar is more than 200 mm from a restrained one (ES EN 1998-1 DCM)
                    const xb = Math.max(0, Math.ceil((b - 2 * cv) / 0.2) - 1), xh = Math.max(0, Math.ceil((h - 2 * cv) / 0.2) - 1);
                    const cut = +(2 * ((b - 2 * cv) + (h - 2 * cv)) + 2 * hk + xb * ((h - 2 * cv) + 2 * hk) + xh * ((b - 2 * cv) + 2 * hk)).toFixed(3);
                    const sub = c.kind === 'foundation column';
                    uniq.push({ zone: c.zone, member: nm + (sub ? ' (foundation column)' : ''), type: 'column', mark: 'stirrup', d: dt, n, members: c.n, len: cut, src: [c.src], kind: 'stirrup', codeTies: true, total: n * c.n * cut,
                        note: 'ties by code (no tie label linked): Ø' + dt + ' @ ' + Math.round(sCr * 1000) + ' over lcr ' + fmt(+lcr.toFixed(2)) + ' m at each end and through the beam, @ ' + Math.round(sMid * 1000) + ' elsewhere (ES EN 1998-1 §5.4.3.2.2, EN 1992-1-1 §9.5.3); ' + (xb + xh ? (xb + xh) + ' cross-tie(s) per set, ' : '') + '135° hooks 10Ø – check the typical column detail' });
                }
                issues.push({ msg: nm + ': no tie label linked – ties generated by ES EN 1998-1 / EN 1992-1-1 rules (check the typical column detail)', src: mb.src });
            }
        }
        if (!conc.some(c => c.kind === 'footing')) issues.push({ msg: 'No footing details recognised in this scope – add footing sizes and numbers', src: null });
        if (!conc.some(c => /column/.test(c.kind))) issues.push({ msg: 'Column concrete not measured – enter column sizes, numbers and heights', src: null });
        if (opts.groundArea > 0) {
            const meshIt = ctx.items.find(i => i.kind === 'spaced' && i.mesh);
            if (meshIt) {
                const sM = spacingM(meshIt.sRaw) || 0.2, side = Math.sqrt(opts.groundArea);
                const row = { zone: 'sub', member: 'Ground floor slab mesh', type: 'slab', mark: '', d: meshIt.d, n: 2 * (Math.ceil(side / sM) + 1), members: 1, len: +side.toFixed(3), src: [meshIt.src], kind: 'mesh', note: 'both ways over ' + fmt(opts.groundArea) + ' m² ground floor area' };
                row.total = row.n * row.len; uniq.push(row);
                for (let k = issues.length - 1; k >= 0; k--) if (/^Mesh /.test(issues[k].msg)) issues.splice(k, 1);
            }
        }
        { const seenI = new Set(); for (let k = 0; k < issues.length; k++) { const key = issues[k].msg; if (seenI.has(key)) { issues.splice(k, 1); k--; } else seenI.add(key); } }
        const steel = steelTotals(uniq, opts.waste);
        const boq = buildBoq(conc, steel, { gSlabThk, hcThk, leanThk, slabThk, typFloors }, opts);
        attachShapes(uniq, ctx);
        // laps for bars longer than the stock length (EN 1992-1-1 §8.7, good bond, α6 = 1.5)
        const det = ctx.det;
        if (det) opts._fyk = det.fyk;
        if (det && opts.laps) for (const r of uniq) {
            if (!r.len || r.len <= opts.stock || r.kind === 'stirrup') continue;
            const l0 = det.lapMm(r.d) / 1000, nLap = Math.ceil((r.len - opts.stock) / (opts.stock - l0));
            if (nLap > 0) { r.lap = +(nLap * l0).toFixed(3); r.note = (r.note ? r.note + '; ' : '') + '+ ' + nLap + ' lap' + (nLap > 1 ? 's' : '') + ' × ' + fmt(l0) + ' m (' + det.lapK + 'Ø, ES EN 1992-1-1 §8.7.3)'; }
        }
        if (det) for (const c of codeChecks(groups, uniq, det, opts, { slabThk })) issues.push(c);

        // self-checks: steel per m³ of concrete for each member type against its own concrete (no outside BOQ)
        {
            const kgT = t => uniq.filter(r => r.type === t && r.len && r.total).reduce((a, r) => a + r.total * kgPerM(r.d) * (1 + opts.waste), 0);
            const vT = re => conc.filter(c => re.test(c.kind)).reduce((a, c) => a + (c.vol || 0), 0);
            for (const [t, re, lo, hi, nm] of [['footing', /footing/, 40, 140, 'Footings'], ['column', /column/, 100, 320, 'Columns'], ['beam', /beam/, 120, 420, 'Beams (concrete below the slab)']]) {
                const k = kgT(t), v = vT(re);
                if (v > 0.5 && k > 0) { const r = k / v; if (r < lo || r > hi) issues.push({ msg: nm + ': ' + Math.round(r) + ' kg of steel per m³ of their concrete (usual ' + lo + '–' + hi + ') – a member size, count or bar label may be wrong', src: null }); }
            }
        }
        // lengths taken from the drawn bars, and labels the drawing contradicts
        if (ctx.drawn) {
            const bySrc = new Map(ctx.items.filter(i => i.lenFrom).map(i => [i.src, i]));
            for (const r of uniq) { const it = bySrc.get(r.src && r.src[0]); if (it && !/drawn/.test(r.note || '')) r.note = (it.lenFrom === 'drawn' ? 'length measured on the drawn bar' + (it.labelLen === 'VAR' ? ' (label says VAR)' : '') : 'label written in the wrong unit – length from the drawn bar') + (r.note ? '; ' + r.note : ''); }
            for (const m of ctx.drawn.mismatch) issues.push({ msg: 'Label says ' + fmt(m.label) + ' m but the drawn bar is ' + fmt(m.drawn) + ' m: "' + m.src.t + '"', src: m.src });
        }
        for (const r of uniq) { delete r._mb; }
        return { opts, pref, storeys, rows: uniq, conc, steel, boq, issues, groups, counts: tagCount, levels, H, thk: { gSlabThk, hcThk, leanThk, slabThk, typFloors }, drawn: ctx.drawn, det: det ? Object.assign({}, det, { lapMm: undefined, lapTopMm: undefined, laps: [8, 10, 12, 14, 16, 20, 24].map(d => ({ d, lap: det.lapMm(d), lapTop: det.lapTopMm(d), anch: Math.ceil(det.lbRqd * d / 10) * 10 })) }) : null };
    }

    /**
     * Bar shapes for the bending schedule: find the bar drawn for each label (a polyline / line
     * of about the labelled length, close to the label, on a rebar-like layer) and keep its legs
     * in metres as row.geom = [{x, y}, …]. Rows without a drawn bar get their shape from rules
     * later (Bbs module).
     */
    function attachShapes(rows, ctx) {
        const segs = ctx.segs;
        if (!segs || !segs.length) return;
        // one entry per drawn bar entity
        const bars = new Map();
        const bad = /CONC|BEAM|COLUMN|^COL|WALL|AXIS|GRID|CENT|DIM|TEXT|TXT|HATCH|HACTH|FRAME|BORDER|TITLE|FURN|DOOR|WIND|STAIR|SLAB|FOUN|FOOT|CONCRETE|COVER/i;
        const good = /REINF|BAR|REBAR|STEEL|STIRR|MAIN|TOP|BOT|LINK|^R[-_]/i;
        for (const s of segs) {
            if (bars.has(s.ent)) continue;
            const L = s.layer || '';
            if (bad.test(L) && !good.test(L)) continue;
            const e = s.ent;
            const pts = e.type === 'LINE' ? [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }] : e.points;
            if (!pts || pts.length < 2 || pts.length > 12) continue;
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const p of pts) { minX = Math.min(minX, p.x); maxX = Math.max(maxX, p.x); minY = Math.min(minY, p.y); maxY = Math.max(maxY, p.y); }
            bars.set(e, { pts, tot: s.tot, minX, minY, maxX, maxY, good: good.test(L), closed: !!e.isClosed });
        }
        const list = [...bars.values()].sort((a, b) => a.tot - b.tot);
        const lowIdx = (v) => { let lo = 0, hi = list.length; while (lo < hi) { const m = (lo + hi) >> 1; if (list[m].tot < v) lo = m + 1; else hi = m; } return lo; };
        const used = new Set();
        for (const r of rows) {
            if (!r.len || r.kind === 'stirrup' || !r.src[0] || r.src[0].frame !== 'model') continue;
            const p = r.src[0];
            let best = null, bd = Infinity, bu = 1000;
            for (const u of [1000, 100, 1]) {                    // drawing units per metre (mm, cm, m)
                const want = r.len * u, R = Math.max(2.5, 0.6 * r.len) * u;
                for (let k = lowIdx(want * 0.92); k < list.length && list[k].tot <= want * 1.08; k++) {
                    const b = list[k];
                    const dx = Math.max(b.minX - p.x, 0, p.x - b.maxX), dy = Math.max(b.minY - p.y, 0, p.y - b.maxY);
                    const dd = Math.hypot(dx, dy) * (b.good ? 0.6 : 1) * (used.has(b) ? 1.5 : 1) + Math.abs(b.tot - want) * 0.2;
                    if (Math.hypot(dx, dy) <= R && dd < bd) { bd = dd; best = b; bu = u; }
                }
            }
            if (!best) continue;
            used.add(best);
            // clean: drop zero legs, merge straight runs; scale so the legs add up to the labelled length
            const q = [];
            for (const pt of best.pts) { const l = q[q.length - 1]; if (!l || Math.hypot(pt.x - l.x, pt.y - l.y) > 1e-6 * bu) q.push({ x: pt.x / bu, y: pt.y / bu }); }
            for (let k = q.length - 2; k >= 1; k--) {
                const a = q[k - 1], b = q[k], c = q[k + 1];
                const cr = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
                const l1 = Math.hypot(b.x - a.x, b.y - a.y), l2 = Math.hypot(c.x - b.x, c.y - b.y);
                if (Math.abs(cr) < 0.02 * l1 * l2) q.splice(k, 1);
            }
            if (best.closed && q.length >= 3) q.push({ x: q[0].x, y: q[0].y });
            const tot = q.reduce((s, pt, i) => i ? s + Math.hypot(pt.x - q[i - 1].x, pt.y - q[i - 1].y) : 0, 0);
            if (tot <= 0) continue;
            const k = r.len / tot, o = q[0];
            r.geom = q.map(pt => ({ x: (pt.x - o.x) * k, y: (pt.y - o.y) * k }));
        }
    }

    /** Footing plan side and depth from numbers / dimensions next to its title. */
    function footingSize(mb, ctx) {
        if (mb.b && mb.b > 0.5) return { side: mb.b, side2: mb.h && mb.h > 0.5 ? mb.h : mb.b, depth: mb.depth || null };
        const vals = (ctx.numbersNear && ctx.numbersNear.get(mb)) || [];
        const combined = /COMBI|CF[\s\-]?\d|STRIP|MAT|RAFT/i.test(mb.title);
        const maxSide = combined ? 12 : 5;
        const ms = vals.map(c => ({ m: toMetres(c.v, 0.15, maxSide + 1, c.rot === null ? 'cm-ish' : 'mm-ish'), rot: c.rot })).filter(c => c.m);
        const plan = ms.filter(c => c.m >= 0.6 && c.m <= maxSide).sort((a, b) => b.m - a.m);
        if (!plan.length) return null;
        // dimensions keep their direction: largest horizontal × largest vertical (rectangular / combined footings)
        const hx = plan.filter(c => c.rot === 0), vy = plan.filter(c => c.rot === 90);
        let side = plan[0].m, side2 = side;
        if (hx.length && vy.length) { side = hx[0].m; side2 = vy[0].m; if (!combined && Math.max(side, side2) / Math.min(side, side2) > 1.6) side2 = side = Math.min(side, side2); }
        else if (combined && plan.length > 1) side2 = plan.find(c => c.m < side * 0.8) ? plan.find(c => c.m < side * 0.8).m : side;
        // depth: the largest vertical dimension that can be a pad thickness (sections show the full depth)
        const halfSide = v => Math.abs(v - side / 2) < 0.03 || Math.abs(v - side2 / 2) < 0.03;   // half-width dims in plan
        const depV = ms.filter(c => c.rot === 90 && c.m >= 0.3 && c.m <= 1.0 && !halfSide(c.m)).map(c => c.m);
        const dep = ms.filter(c => c.m >= 0.3 && c.m <= 1.0 && !halfSide(c.m)).map(c => c.m);
        return { side, side2, depth: depV.length ? Math.max(...depV) : dep.length ? mode(dep) : null };
    }

    function stirrupCut(mb, d, opts, circ) {
        const c = opts.cover, dm = d / 1000;
        if (!mb.b || !mb.h) return mb.drawnPerim ? +(mb.drawnPerim + 2 * opts.hook * dm).toFixed(3) : null;   // drawn stirrup
        if (circ || mb.circ) return +(Math.PI * (mb.b - 2 * c) + 2 * opts.hook * dm + 0.1).toFixed(3);   // hoop + lap
        return +(2 * (mb.b - 2 * c + mb.h - 2 * c) + 2 * opts.hook * dm).toFixed(3);
    }

    /**
     * Width over which a slab bar is spread: find the drawn bar (a line whose length matches the
     * label, close to it), then the nearest parallel edges on both sides (beam / slab edges).
     */
    function stripWidth(it, ctx, pref) {
        const segs = ctx.segs;
        if (!segs || !segs.length || it.src.frame !== 'model' || !isFinite(it.len)) return null;
        const Lm = toMetres(it.len, 0.5, 16, pref);
        if (!Lm) return null;
        const unit = it.len / Lm;                     // drawing units per metre (label units)
        const Lr = it.len, p = it.src, R = 3.5 * unit;
        const dist = (s) => { const vx = s.b.x - s.a.x, vy = s.b.y - s.a.y; let t = ((p.x - s.a.x) * vx + (p.y - s.a.y) * vy) / (vx * vx + vy * vy); t = Math.max(0, Math.min(1, t)); return Math.hypot(s.a.x + t * vx - p.x, s.a.y + t * vy - p.y); };
        let bar = null, bd = R;
        for (const s of segs) {
            if (Math.abs(s.L - Lr) / Lr > 0.06 && Math.abs(s.tot - Lr) / Lr > 0.06) continue;
            if (Math.abs(s.a.x - p.x) > Lr + R && Math.abs(s.b.x - p.x) > Lr + R) continue;
            const dd = dist(s);
            if (dd < bd) { bd = dd; bar = s; }
        }
        if (!bar) return null;
        // longest straight leg of the matched bar gives its direction
        const ux = (bar.b.x - bar.a.x) / bar.L, uy = (bar.b.y - bar.a.y) / bar.L, nx = -uy, ny = ux;
        const mx = (bar.a.x + bar.b.x) / 2, my = (bar.a.y + bar.b.y) / 2;
        const along = q => (q.x - mx) * ux + (q.y - my) * uy, across = q => (q.x - mx) * nx + (q.y - my) * ny;
        const skip = new RegExp('REINF|BAR|REBAR|STIRR|DIM|TEXT|TXT|AXIS|GRID|CENT|HATCH|HACTH|' + bar.layer.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
        let left = Infinity, right = Infinity;
        const minGap = 0.05 * unit, maxGap = 8 * unit;
        for (const s of segs) {
            if (s === bar || skip.test(s.layer) || s.L < 0.5 * unit) continue;
            const sx = (s.b.x - s.a.x) / s.L, sy = (s.b.y - s.a.y) / s.L;
            if (Math.abs(sx * nx + sy * ny) > 0.05) continue;          // not parallel
            const c1 = across(s.a);
            if (Math.abs(c1) > maxGap) continue;
            const a1 = along(s.a), a2 = along(s.b);
            if (Math.min(a1, a2) > 0 || Math.max(a1, a2) < 0) continue;  // does not pass the bar's middle
            const c = (c1 + across(s.b)) / 2;
            if (c > minGap && c < left) left = c;
            if (c < -minGap && -c < right) right = -c;
        }
        if (!isFinite(left) || !isFinite(right)) return null;
        const w = (left + right) / unit;
        return w >= 0.6 && w <= 12 ? +w.toFixed(3) : null;
    }

    function storeyHeights(levels, def) {
        const pos = levels.filter(v => v >= 0 && v < 80);
        const diffs = []; for (let i = 1; i < pos.length; i++) { const dd = +(pos[i] - pos[i - 1]).toFixed(2); if (dd >= 2.4 && dd <= 5) diffs.push(dd); }
        const typical = median(diffs) || def;
        return { typical, top: pos.length ? pos[pos.length - 1] : null, levels: pos };
    }

    function concreteFor(mb, g, ctx, storeys, opts) {
        const mult = g.mult || 1;
        if (mb.type === 'beam') {
            if (!mb.b || !mb.h || !g.span) return null;
            const L = g.span;
            // floor beams are measured below the slab (the slab is measured over the full floor area)
            const t = !mb.sub && ctx.slabThk && mb.h > ctx.slabThk + 0.1 ? ctx.slabThk : 0;
            const hb = +(mb.h - t).toFixed(3);
            return { zone: mb.sub ? 'sub' : 'super', kind: mb.sub ? 'grade beam' : 'beam', name: (mb.mark || '') + ' ' + shortTitle(mb.title), n: mult, dims: [L, mb.b, hb], vol: mult * L * mb.b * hb, form: mult * L * (mb.b + 2 * hb), src: mb.src, note: 'length from longest bar' + (mb.sizeFrom ? ', section ' + Math.round(mb.b * 100) + '×' + Math.round(mb.h * 100) + ' from the ' + mb.sizeFrom : '') + (t ? ', depth below ' + Math.round(t * 1000) + ' mm slab' : '') };
        }
        if (mb.type === 'column' && mb.secs && mb.secs.length > 1) {
            // one size per storey in the elevation; the lowest one is the foundation column when the
            // lowest bars were read as foundation-column bars
            const secs = mb.secs.slice().sort((a, b) => a.src.y - b.src.y);
            const out = [];
            const area = s => s.circ ? Math.PI * s.b * s.b / 4 : s.b * s.h;
            const per = s => s.circ ? Math.PI * s.b : 2 * (s.b + s.h);
            let k0 = 0;
            const nm = (mb.mark || '') + ' ' + shortTitle(mb.title);
            if (g.elevSub !== null && g.elevSub !== undefined && secs.length >= 3) {
                // height: the lowest dimensioned stirrup zone, else excavation depth − footing
                const zones = g.labels.filter(it => it.kind === 'spaced' && it.src.run).sort((a, b) => a.src.y - b.src.y);
                const zr = zones.length ? toMetres(zones[0].src.run, 0.5, 6, ctx.pref) : null;
                const s = secs[0], hf = zr || Math.max(0.5, opts.excDepth - (opts.footingDepth || 0.4));
                out.push({ zone: 'sub', kind: 'foundation column', name: nm, n: mult, dims: [hf, s.b, s.circ ? s.b : s.h], vol: mult * hf * area(s), form: mult * hf * per(s), circ: !!s.circ, src: mb.src, note: (zr ? 'height from the dimensioned column zone' : 'height = excavation depth − footing') + (s.circ ? ', circular' : '') });
                k0 = 1;
            }
            const h = storeys.typical;
            for (let k = k0; k < secs.length; k++) {
                const s = secs[k];
                out.push({ zone: 'super', kind: 'column', name: nm + ' · storey ' + (k - k0 + 1), n: mult, dims: [h, s.b, s.circ ? s.b : s.h], vol: mult * h * area(s), form: mult * h * per(s), circ: !!s.circ, src: s.src, note: 'storey height ' + fmt(h) + (s.circ ? ', circular Ø' + fmt(s.b) : '') });
            }
            return out;
        }
        if (mb.type === 'column') {
            const hgt = g.span || storeys.typical;
            const b = mb.b || 0.3, h = mb.h || mb.b || 0.3;
            return { zone: mb.sub ? 'sub' : 'super', kind: mb.sub ? 'foundation column' : 'column', name: (mb.mark || '') + ' ' + shortTitle(mb.title), n: mult, dims: [hgt, b, h], vol: mult * hgt * b * h, form: mult * hgt * 2 * (b + h), src: mb.src, note: (mb.sizeFrom ? 'section ' + Math.round(mb.b * 100) + '×' + Math.round(mb.h * 100) + ' from the ' + mb.sizeFrom + ' – ' : mb.b ? '' : 'section assumed 30×30 – ') + (g.span ? 'height from column bars' : 'height = storey') };
        }
        if (mb.type === 'footing') {
            let side = mb.b, side2 = mb.h, depth = mb.depth;
            if (!side && g.side) { side = g.side; side2 = g.side2 || g.side; depth = depth || g.depth; }
            if (!side) {
                const ds = ctx.dimsNear(mb, 60 * ctx.H).map(dm => toMetres(dm.m, 0.15, 6, 'mm-ish')).filter(Boolean);
                const plan = ds.filter(v => v >= 0.6 && v <= 5).sort((a, b) => b - a);
                const dep = ds.filter(v => v >= 0.2 && v <= 1.0).sort((a, b) => a - b);
                if (plan.length) { side = mode(plan); side2 = side; }
                if (!depth && dep.length) depth = mode(dep);
            }
            if (!side) return { zone: 'sub', kind: 'footing', name: mb.mark || shortTitle(mb.title), n: mult, dims: [null, null, null], vol: 0, form: 0, src: mb.src, note: 'footing size not found – enter size' };
            side2 = side2 || side; depth = depth || opts.footingDepth;
            return { zone: 'sub', kind: 'footing', name: mb.mark || shortTitle(mb.title), n: mult, dims: [side, side2, depth], vol: mult * side * side2 * depth, form: mult * 2 * (side + side2) * depth, src: mb.src, note: (mb.b ? 'size from title' : g.sizeFrom === 'mesh bars' ? 'size from the mesh bars + cover' + (g.sizeWas ? ' (dimension ' + g.sizeWas + ' m is larger than the bars allow)' : '') : 'size from dimensions') + (mb.depth ? '' : ', depth ' + (depth === opts.footingDepth ? 'assumed' : 'from dimensions')) };
        }
        return null;
    }

    function steelTotals(rows, waste) {
        const by = {};
        for (const r of rows) {
            if (!r.d || !r.total) continue;
            const k = r.zone + '|' + r.d;
            by[k] = by[k] || { zone: r.zone, d: r.d, length: 0 };
            by[k].length += r.total;
        }
        const list = Object.values(by).map(x => Object.assign(x, { kgm: kgPerM(x.d), kg: x.length * kgPerM(x.d) * (1 + waste) }));
        list.sort((a, b) => (a.zone === b.zone ? 0 : a.zone === 'sub' ? -1 : 1) || a.d - b.d);
        return list;
    }

    /** BOQ in the order used by the sample BOQs (A. Substructure, B. Superstructure). */
    function buildBoq(conc, steel, thk, opts) {
        const sum = (f) => conc.filter(f).reduce((s, c) => s + (c.vol || 0), 0);
        const sumF = (f) => conc.filter(f).reduce((s, c) => s + (c.form || 0), 0);
        const foot = conc.filter(c => c.kind === 'footing' && c.dims[0]);
        const ws = opts.workSpace;
        const pit = foot.reduce((s, c) => s + c.n * (c.dims[0] + 2 * ws) * (c.dims[1] + 2 * ws) * opts.excDepth, 0);
        const lean = foot.reduce((s, c) => s + c.n * (c.dims[0] + 0.1) * (c.dims[1] + 0.1), 0);
        const gbLen = conc.filter(c => c.kind === 'grade beam').reduce((s, c) => s + c.n * c.dims[0], 0);
        const gbWidth = (conc.find(c => c.kind === 'grade beam') || { dims: [0, 0.25] }).dims[1];
        const footVol = sum(c => c.kind === 'footing'), fcVol = sum(c => c.kind === 'foundation column'), gbVol = sum(c => c.kind === 'grade beam');
        const backfill = Math.max(0, pit - footVol - fcVol - lean * thk.leanThk);
        const it = [];
        const add = (no, desc, unit, qty, extra) => it.push(Object.assign({ no, desc, unit, qty: qty === null ? null : +(+qty).toFixed(2) }, extra || {}));
        it.push({ head: 'A. SUBSTRUCTURE' });
        it.push({ head: '1. EXCAVATION AND EARTH WORK' });
        add('1.1', 'Pit excavation for isolated footings in ordinary soil to a depth not exceeding ' + opts.excDepth + ' m, ' + Math.round(ws * 100) + ' cm working space each side', 'm3', pit);
        add('1.2', 'Backfill around footing pads and foundation columns with selected material compacted in 20 cm layers', 'm3', backfill);
        add('1.3', 'Cart away surplus excavated soil', 'm3', Math.max(0, pit - backfill));
        add('1.4', (thk.hcThk * 100).toFixed(0) + ' cm thick basaltic stone hard-core, well rolled and blinded', 'm2', opts.groundArea > 0 ? opts.groundArea : null, { note: 'enter ground floor area' });
        it.push({ head: '2. CONCRETE WORK' });
        add('2.1', (thk.leanThk * 100).toFixed(0) + ' cm thick lean concrete C-5 under: a) footing pads', 'm2', lean);
        add('', 'b) grade beams', 'm2', gbLen * gbWidth);
        add('2.2', 'RC C-25 in ' + (thk.gSlabThk * 100).toFixed(0) + ' cm ground floor slab', 'm2', opts.groundArea > 0 ? opts.groundArea : null, { note: 'enter ground floor area' });
        add('2.3', 'RC C-25: a) in footing pads', 'm3', footVol);
        add('', 'b) in foundation columns', 'm3', fcVol);
        add('', 'c) in grade beams', 'm3', gbVol);
        add('2.4', 'Formwork: a) footing pads', 'm2', sumF(c => c.kind === 'footing'));
        add('', 'b) foundation columns', 'm2', sumF(c => c.kind === 'foundation column'));
        add('', 'c) grade beams', 'm2', sumF(c => c.kind === 'grade beam'));
        const fixDesc = 'Reinforcement bars to ES EN 1992-1-1 (fyk ' + (opts._fyk || 400) + ' MPa), cut, bent and fixed incl. laps, hooks, spacers, binding wire and ' + Math.round(opts.waste * 100) + '% waste:';
        const wire = z => Math.round(steel.filter(x => x.zone === z).reduce((a, x) => a + x.kg, 0) * 0.008);
        add('2.5', fixDesc, '', null);
        for (const s of steel.filter(s => s.zone === 'sub')) add('', 'Ø' + s.d + ' mm deformed bar', 'kg', s.kg);
        if (wire('sub')) add('', 'Binding wire ≈ ' + wire('sub') + ' kg (8 kg per tonne) – included in the rates above', '', null);
        it.push({ head: 'B. SUPERSTRUCTURE' });
        it.push({ head: '1. CONCRETE WORK' });
        add('1.1', 'RC C-25: a) in elevation columns', 'm3', sum(c => c.kind === 'column'));
        add('', 'b) in floor beams and tie beams', 'm3', sum(c => c.kind === 'beam'));
        const slabM2 = opts.slabArea > 0 ? opts.slabArea * (thk.typFloors || 1) + (thk.roofSlab ? opts.slabArea : 0) : null;
        add('', 'c) in ' + (thk.slabThk ? (thk.slabThk * 100).toFixed(0) + ' cm ' : '') + 'suspended floor slabs' + (opts.slabArea > 0 && thk.typFloors ? ' (' + fmt(opts.slabArea) + ' m² × ' + thk.typFloors + ' floors)' : ''), 'm2', slabM2, { note: 'enter slab area' });
        add('', 'd) in staircase', 'm3', null, { note: 'enter' });
        add('1.2', 'Formwork: a) elevation columns', 'm2', sumF(c => c.kind === 'column'));
        add('', 'b) floor and tie beams', 'm2', sumF(c => c.kind === 'beam'));
        add('', 'c) suspended slabs (soffit)', 'm2', slabM2, { note: 'enter slab area' });
        add('1.3', fixDesc, '', null);
        for (const s of steel.filter(s => s.zone === 'super')) add('', 'Ø' + s.d + ' mm deformed bar', 'kg', s.kg);
        if (wire('super')) add('', 'Binding wire ≈ ' + wire('super') + ' kg (8 kg per tonne) – included in the rates above', '', null);
        return it;
    }

    // ── helpers ──────────────────────────────────────────────────────────
    function median(a) { if (!a.length) return null; const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; }
    /** Most frequent value (ties → the smaller one). */
    function mode(a) { const c = {}; for (const v of a) { const k = v.toFixed(2); c[k] = (c[k] || 0) + 1; } let best = null, bn = 0; for (const k in c) { const v = +k; if (c[k] > bn || (c[k] === bn && v < best)) { bn = c[k]; best = v; } } return best; }
    const fmt = v => (v === null || v === undefined) ? '?' : (+v).toFixed(2);
    const shortTitle = t => String(t || '').replace(/\s+/g, ' ').slice(0, 60);

    // ── Totals that follow user edits ────────────────────────────────────
    /** Recompute totals, steel and BOQ after rows / elements were edited in the review screen. */
    function recalc(res) {
        res.rows.forEach(r => { r.total = (+r.n || 0) * (+r.members || 0) * ((+r.len || 0) + (+r.lap || 0)); });
        res.conc.forEach(c => {
            const [L, B, H] = c.dims.map(v => +v || 0);
            if (c.kind === 'footing') { c.vol = c.n * L * B * H; c.form = c.n * 2 * (L + B) * H; }
            else if (c.kind === 'beam' || c.kind === 'grade beam') { c.vol = c.n * L * B * H; c.form = c.n * L * (B + 2 * H); }
            else if (/column/.test(c.kind)) { c.vol = c.circ ? c.n * L * Math.PI * B * B / 4 : c.n * L * B * H; c.form = c.circ ? c.n * L * Math.PI * B : c.n * L * 2 * (B + H); }
        });
        res.steel = steelTotals(res.rows, res.opts.waste);
        const manual = res.boq ? res.boq.filter(i => i.manual) : [];
        const keepQty = {}; (res.boq || []).forEach(i => { if (i.userQty !== undefined) keepQty[i.desc] = i.userQty; });
        res.boq = buildBoq(res.conc, res.steel, res.thk || { gSlabThk: res.opts.groundSlabThk, hcThk: res.opts.hardcoreThk, leanThk: res.opts.leanThk, slabThk: null }, res.opts);
        res.boq.forEach(i => { if (keepQty[i.desc] !== undefined) { i.userQty = keepQty[i.desc]; i.qty = keepQty[i.desc]; } });
        res.boq.push(...manual);
        return res;
    }

    // ── Export: Excel workbook in the QS team's format ──────────────────
    function toWorkbook(res, info) {
        const XW = global.XlsxWriter || (typeof require !== 'undefined' ? require('./xlsx-writer.js') : null);
        const wb = new XW();
        info = info || {};
        wb.props = { title: 'Quantity take-off – ' + (info.project || ''), author: info.company || 'DWG FastCAD' };
        const head = (sh, title, cols) => {
            sh.row([title], 'title'); sh.merge('A1:' + XW.colName(cols - 1) + '1');
            sh.row(['Project: ' + (info.project || '') + (info.owner ? '   Owner: ' + info.owner : '') + (info.location ? '   Location: ' + info.location : '')], 'note');
            sh.row(['Prepared with DWG FastCAD – ' + (info.company || 'Ethio Builders S.C') + ' · ' + new Date().toLocaleDateString() + ' · Scope: ' + (info.scope || 'whole drawing')], 'note');
            sh.row([]);
        };

        // 1. BOQ
        const b = wb.sheet('BOQ', [7, 64, 7, 12, 13, 16]);
        head(b, 'BILL OF QUANTITIES – STRUCTURAL WORKS', 6);
        b.row(['Item', 'Description', 'Unit', 'Qty', 'Rate (ETB)', 'Amount (ETB)'], 'head');
        let first = null; const sectionRows = [];
        for (const it of res.boq) {
            if (it.head) {
                if (/^[AB]\./.test(it.head) && first !== null) { const rr = b.row(['', 'Total carried to summary', '', '', '', { f: 'SUM(F' + first + ':F' + (b.rows.length) + ')' }], 'total'); sectionRows.push(rr); first = null; }
                b.row(['', it.head], 'total'); continue;
            }
            const rn = b.rows.length + 1;
            if (first === null) first = rn;
            b.row([it.no, it.desc + (it.note && it.qty === null ? '  (' + it.note + ')' : ''), it.unit, it.qty === null ? null : +it.qty.toFixed(2), it.rate || null, it.unit ? { f: 'IFERROR(D' + rn + '*E' + rn + ',0)', s: 'money' } : null]);
        }
        if (first !== null) sectionRows.push(b.row(['', 'Total carried to summary', '', '', '', { f: 'SUM(F' + first + ':F' + b.rows.length + ')' }], 'total'));
        b.row(['', 'GRAND TOTAL (structural)', '', '', '', { f: sectionRows.map(r => 'F' + r).join('+') || '0', s: 'money' }], 'total');

        // 2. Rebar schedule (REBAR sheet layout)
        const dias = [...new Set(res.rows.filter(r => r.d && r.total).map(r => r.d))].sort((x, y) => x - y);
        const r = wb.sheet('Rebar schedule', [34, 10, 7, 9, 10, 10].concat(dias.map(() => 10)).concat([40]));
        const nCols = 6 + dias.length + 1;
        head(r, 'REINFORCING BAR SCHEDULE', nCols);
        for (const zone of ['sub', 'super']) {
            const zr = res.rows.filter(x => x.zone === zone && x.d);
            if (!zr.length) continue;
            r.row([zone === 'sub' ? 'SUB STRUCTURE' : 'SUPER STRUCTURE'], 'total');
            r.row(['Member', 'Bar', 'Ø (mm)', 'No. of bars', 'No. of members', 'Length (m)'].concat(dias.map(d => 'Ø' + d)).concat(['Source label / note']), 'head');
            const start = r.rows.length + 1;
            let last = '';
            for (const x of zr) {
                const rn = r.rows.length + 1;
                const cells = [x.member === last ? '' : x.member, x.mark || x.kind, x.d, x.n, x.members, x.len === null ? null : +x.len.toFixed(3)];
                dias.forEach((d, i) => cells.push({ f: 'IF($C' + rn + '=' + d + ',$D' + rn + '*$E' + rn + '*$F' + rn + ',"")', v: x.d === d ? +x.total.toFixed(3) : undefined }));
                cells.push(x.src[0].t + (x.note ? ' · ' + x.note : ''));
                r.row(cells);
                last = x.member;
            }
            const end = r.rows.length;
            const tl = r.row(['', '', '', '', '', 'Total length (m)'].concat(dias.map((d, i) => ({ f: 'SUM(' + XW.colName(6 + i) + start + ':' + XW.colName(6 + i) + end + ')' }))), 'total');
            const km = r.row(['', '', '', '', '', 'kg / m'].concat(dias.map(d => ({ v: kgPerM(d), s: 'num' }))));
            r.row(['', '', '', '', '', 'Weight (kg) +' + Math.round(res.opts.waste * 100) + '%'].concat(dias.map((d, i) => ({ f: XW.colName(6 + i) + tl + '*' + XW.colName(6 + i) + km + '*' + (1 + res.opts.waste) }))), 'total');
            r.row([]);
        }

        // 2b. Bar bending schedule + cutting plan
        const BB = global.Bbs || (typeof require !== 'undefined' ? (() => { try { return require('./bbs.js'); } catch (e) { return null; } })() : null);
        if (BB) {
            const bb = BB.build(res, res.bbsOpts || {});
            const s2 = wb.sheet('BBS', [10, 34, 8, 6, 7, 26, 8, 8, 8, 8, 8, 9, 9, 9, 11, 12, 8, 12, 30, 36]);
            head(s2, 'BAR BENDING SCHEDULE – cut length ' + ((res.bbsOpts || {}).cutMode === 'shape' ? 'from shape (bend deductions)' : 'as labelled'), 20);
            s2.row(['Bar mark', 'Member', 'Label mark', 'Ø (mm)', 'Shape code', 'Shape', 'A (mm)', 'B (mm)', 'C (mm)', 'D (mm)', 'E (mm)', 'No. of members', 'Bars / member', 'Total no.', 'Cut length (mm)', 'Total length (m)', 'kg/m', 'Weight (kg)', 'Remarks / checks', 'Source label'], 'head');
            for (const sec of bb.sections) {
                const list = [].concat(...sec.members.map(m => m.items));
                if (!list.length) continue;
                s2.row([sec.title.toUpperCase()], 'total');
                const st = s2.rows.length + 1;
                for (const it of list) {
                    const rn = s2.rows.length + 1, L = it.legs;
                    s2.row([it.mark, it.member, it.labelMark, it.d, it.code, it.shape + (it.from === 'rule' ? ' (rule)' : it.from === 'edited' ? ' (edited)' : ''), L[0], L[1], L[2], L[3], L[4], it.combined ? '' : it.nMembers, it.combined ? '' : it.nPer, it.combined ? it.total : { f: 'L' + rn + '*M' + rn, v: it.total }, it.cutMm, { f: 'N' + rn + '*O' + rn + '/1000', v: +it.totalLen.toFixed(3) }, { v: +it.kgm.toFixed(3), s: 'num' }, { f: 'P' + rn + '*Q' + rn, v: +it.kg.toFixed(2) }, it.checks.join('; '), it.combined ? it.membersList.join(', ') : it.label]);
                }
                s2.row(['', 'Total ' + sec.title.toLowerCase(), '', '', '', '', '', '', '', '', '', '', '', { f: 'SUM(N' + st + ':N' + s2.rows.length + ')' }, '', { f: 'SUM(P' + st + ':P' + s2.rows.length + ')' }, '', { f: 'SUM(R' + st + ':R' + s2.rows.length + ')' }], 'total');
                s2.row([]);
            }
            s2.row(['Shape codes: ' + Object.keys(BB.SHAPES).map(k => k + ' = ' + BB.SHAPES[k]).join('; ') + '. Legs A, B, C… in mm along the bar. "(rule)" = no drawn bar found, shape from detailing rules.'], 'note');
            const cp = wb.sheet('Cutting plan', [10, 12, 16, 9, 14, 16, 16, 12, 14]);
            head(cp, 'CUTTING PLAN – 12 m STOCK BARS', 9);
            cp.row(['Ø (mm)', 'Bars to cut', 'Net length (m)', 'kg/m', 'Net weight (kg)', '12 m bars to buy', 'Stock weight (kg)', 'Offcut %', 'Offcuts ≥ 1 m'], 'head');
            const c0 = cp.rows.length + 1;
            for (const r of bb.byDia) { const rn = cp.rows.length + 1; cp.row([r.d, r.count, +r.length.toFixed(2), { v: +kgPerM(r.d).toFixed(3), s: 'num' }, { f: 'C' + rn + '*D' + rn, v: +r.kg.toFixed(2) }, r.bars12 || 0, { f: 'F' + rn + '*12*D' + rn, v: +(r.stockKg || 0).toFixed(2) }, +(r.wastePct || 0).toFixed(1), r.reusable || 0]); }
            const c1 = cp.rows.length;
            cp.row(['Total', { f: 'SUM(B' + c0 + ':B' + c1 + ')' }, '', '', { f: 'SUM(E' + c0 + ':E' + c1 + ')' }, { f: 'SUM(F' + c0 + ':F' + c1 + ')' }, { f: 'SUM(G' + c0 + ':G' + c1 + ')' }], 'total');
            cp.row(['Best-fit packing of every cut length into 12 m bars, longest first; offcuts reused for shorter bars. Bars longer than 12 m are spliced with 40Ø laps.'], 'note');
            cp.row([]);
            cp.row(['CUTTING PATTERNS'], 'total');
            cp.row(['Ø (mm)', 'No. of 12 m bars', 'Cut each bar into (mm)', '', '', '', 'Offcut (mm)'], 'head');
            for (const r of bb.byDia) for (const p of r.patterns || []) cp.row([r.d, p.n, p.text, '', '', '', p.off]);
        }

        // 3. Take-off sheet (dimension paper)
        const t = wb.sheet('Take-off sheet', [40, 8, 10, 10, 10, 12, 7, 36]);
        head(t, 'TAKE-OFF SHEET – CONCRETE, FORMWORK, EARTHWORK', 8);
        t.row(['Description', 'No.', 'L (m)', 'B (m)', 'H (m)', 'Result', 'Unit', 'Note'], 'head');
        const groupsT = [['Footing pads – concrete', c => c.kind === 'footing', 'vol', 'm3'], ['Foundation columns – concrete', c => c.kind === 'foundation column', 'vol', 'm3'], ['Grade beams – concrete', c => c.kind === 'grade beam', 'vol', 'm3'], ['Elevation columns – concrete', c => c.kind === 'column', 'vol', 'm3'], ['Floor beams – concrete', c => c.kind === 'beam', 'vol', 'm3']];
        for (const [title, fn, , unit] of groupsT) {
            const list = res.conc.filter(fn); if (!list.length) continue;
            t.row([title], 'total');
            const st = t.rows.length + 1;
            for (const c of list) { const rn = t.rows.length + 1; t.row([c.name, c.n, c.dims[0] === null ? null : +(+c.dims[0]).toFixed(3), c.dims[1] === null ? null : +(+c.dims[1]).toFixed(3), c.dims[2] === null ? null : +(+c.dims[2]).toFixed(3), { f: 'IFERROR(B' + rn + '*C' + rn + '*D' + rn + '*E' + rn + ',0)', v: +c.vol.toFixed(3) }, unit, c.note || '']); }
            t.row(['', '', '', '', 'Total', { f: 'SUM(F' + st + ':F' + t.rows.length + ')' }, unit], 'total');
        }
        // 4. Check list
        const c = wb.sheet('Check list', [70, 50]);
        head(c, 'ITEMS TO CHECK OR COMPLETE', 2);
        c.row(['What to check', 'Label in drawing'], 'head');
        for (const o of res.offSheet || []) c.row(['Not on any layout sheet' + (o.added ? ' (ADDED to this take-off)' : '') + ': ' + o.title + ' – ' + o.n + ' bar labels, about ' + Math.round(o.kg || 0) + ' kg', 'Model space']);
        for (const i of res.issues) c.row([i.msg, i.src ? i.src.t : '']);
        for (const it of res.boq) if (!it.head && it.qty === null && it.unit) c.row([it.desc + ' – ' + (it.note || 'enter quantity'), '']);
        // 5. Assumptions
        const a = wb.sheet('Assumptions', [44, 18]);
        head(a, 'ASSUMPTIONS USED', 2);
        a.row(['Setting', 'Value'], 'head');
        const o = res.opts;
        [['Lengths in labels', res.pref.replace('-ish', '') + (o.units === 'auto' ? ' (detected)' : '')], ['Concrete cover (m)', o.cover], ['Stirrup hooks (× Ø each)', o.hook], ['Reinforcement waste', Math.round(o.waste * 100) + ' %'], ['Working space each side (m)', o.workSpace], ['Pit excavation depth (m)', o.excDepth], ['Lean concrete (m)', o.leanThk], ['Hard-core (m)', o.hardcoreThk], ['Typical storey height (m)', res.storeys.typical], ['Bars at spacing', 'ROUNDUP(span / spacing) + 1'], ['Weight', 'length × kg/m × (1 + waste)']]
            .forEach(x => a.row(x));
        const fr = o.from || {};
        if (fr.excDepth) a.row(['Excavation depth taken from', fr.excDepth]);
        if (fr.storey) a.row(['Storey height taken from', fr.storey]);
        if (fr.titles) a.row(['Detail titles', fr.titles]);
        if (o.groundArea) a.row(['Ground floor area (m²)', o.groundArea]);
        if (o.slabArea) a.row(['Typical slab area per floor (m²)', o.slabArea]);
        a.row(['Slab bars', 'ROUNDUP(strip width between beams / spacing) + 1 × floors of the plan']);
        if (res.det) {
            const dt = res.det, ds = wb.sheet('Detailing (ES EN)', [22, 16, 16, 18, 52]);
            ds.row(['Reinforcement detailing – ' + dt.code], 'title');
            ds.row(['Concrete', 'C' + dt.fck, dt.fckFrom]);
            ds.row(['Steel', 'fyk ' + dt.fyk + ' MPa', dt.fykFrom]);
            ds.row(['Bond strength fbd', dt.fbd + ' MPa', 'EN 8.4.2: 2.25 η1 η2 fctd (good bond)']);
            ds.row(['Basic anchorage lb,rqd', dt.lbRqd + ' Ø', 'EN 8.4.3: Ø/4 × fyd / fbd']);
            ds.row(['Lap length l0', dt.lapK + ' Ø', 'EN 8.7.3: α6 = 1.5 (more than 50 % lapped), min 15Ø / 200 mm']);
            ds.row(['Covers', 'footing ' + Math.round((res.opts.coverFooting || 0.05) * 1000) + ' mm', 'beam / column ' + Math.round(res.opts.cover * 1000) + ' mm, slab ' + Math.round((res.opts.coverSlab || 0.02) * 1000) + ' mm (EN 4.4.1)']);
            ds.row(['Stirrup hooks', '135°, ' + res.opts.hook + 'Ø', 'ES EN 1998-1 §5.4.3 (seismic detailing)']);
            ds.row(['Stock length', res.opts.stock + ' m', 'longer bars get laps added to the quantity']);
            ds.row([]);
            ds.row(['Bar Ø (mm)', 'Anchorage (mm)', 'Lap, bottom (mm)', 'Lap, top bars (mm)', 'Top bars: poor bond η1 = 0.7'], 'head');
            for (const l of dt.laps || []) ds.row([l.d, l.anch, l.lap, l.lapTop, '']);
            const cks = (res.issues || []).filter(i => i.rule);
            if (cks.length) { ds.row([]); ds.row(['Code checks of the bars against their concrete'], 'head'); for (const c of cks) ds.row([c.msg]); }
        }
        return wb.build();
    }

    function toCsv(res) {
        const q = v => { const t = v === null || v === undefined ? '' : String(v); return /[",\n]/.test(t) ? '"' + t.replace(/"/g, '""') + '"' : t; };
        const lines = [['Zone', 'Member', 'Bar', 'Dia (mm)', 'No. of bars', 'No. of members', 'Length (m)', 'Total length (m)', 'kg/m', 'Weight (kg)', 'Label', 'Note'].join(',')];
        for (const r of res.rows) lines.push([r.zone, r.member, r.mark || r.kind, r.d, r.n, r.members, r.len === null ? '' : r.len.toFixed(3), r.total.toFixed(3), kgPerM(r.d), (r.total * kgPerM(r.d)).toFixed(2), r.src[0].t, r.note].map(q).join(','));
        return lines.join('\r\n');
    }

    /**
     * Details drawn in Model space that no layout viewport shows: groups of bar labels outside
     * every sheet, each named after the nearest detail title. Lets the user decide whether the
     * plotted sheets are complete (QS measure from the issued sheets; designers often leave extra
     * or old details in Model space).
     */
    function offSheet(d, spaces, o) {
        o = o || {};
        const key = x => Math.round(x.x) + ',' + Math.round(x.y) + ',' + x.t;
        const shown = new Set();
        for (const sp of spaces || []) for (const x of collect(d, { mode: 'space', space: sp }).texts) if (x.frame === 'model') shown.add(key(x));
        if (!shown.size && !o.all) return [];
        const all = collect(d, { mode: 'space', space: 'model' }).texts;
        const H = median(all.map(x => x.h).filter(h => h > 0)) || 2.5;
        const isQty = p => p && ['bar', 'spaced', 'stirrup', 'perstep'].includes(p.kind);
        const off = [], titles = [];
        for (const x of all) {
            const p = parseLabel(x.t);
            if (p && (p.kind === 'member' || p.kind === 'plan')) titles.push({ x, p, on: shown.has(key(x)) });
            if (isQty(p) && !shown.has(key(x))) off.push({ x, p, c: -1 });
        }
        // cluster labels closer than 40 × text height (grid hash + flood fill)
        const G = (o.gap || 40) * H, cell = new Map();
        const ck = (i, j) => i + ':' + j;
        off.forEach((o, k) => { const c = ck(Math.floor(o.x.x / G), Math.floor(o.x.y / G)); if (!cell.has(c)) cell.set(c, []); cell.get(c).push(k); });
        const groups = [];
        for (let k = 0; k < off.length; k++) {
            if (off[k].c >= 0) continue;
            const g = []; const st = [k]; off[k].c = groups.length;
            while (st.length) {
                const a = off[st.pop()]; g.push(a);
                const gi = Math.floor(a.x.x / G), gj = Math.floor(a.x.y / G);
                for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const b of cell.get(ck(gi + di, gj + dj)) || []) {
                    if (off[b].c >= 0) continue;
                    if (Math.hypot(off[b].x.x - a.x.x, off[b].x.y - a.x.y) <= G) { off[b].c = groups.length; st.push(b); }
                }
            }
            groups.push(g);
        }
        const out = [];
        for (const g of groups) {
            if (g.length < 3) continue;
            const xs = g.map(o => o.x.x), ys = g.map(o => o.x.y);
            const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
            const cx = (box.minX + box.maxX) / 2, cy = (box.minY + box.maxY) / 2, pad = 30 * H;
            let best = null, bd = Infinity;
            for (const t of titles) {
                if (t.on) continue;
                const x = t.x;
                if (x.x < box.minX - pad || x.x > box.maxX + pad || x.y < box.minY - pad || x.y > box.maxY + pad) continue;
                const dd = Math.hypot(x.x - cx, (x.y - cy) * 1.5);
                if (dd < bd) { bd = dd; best = t; }
            }
            const dia = [...new Set(g.map(o => o.p.d || (o.p.bars && o.p.bars[0].d)).filter(Boolean))].sort((a, b) => a - b);
            // no member title: use the biggest wording near the group (e.g. "SECTION 1-1", "SHEAR WALL")
            let alt = null;
            if (!best) for (const x of all) {
                if (x.h < 1.2 * H || x.t.length < 5 || !/[A-Za-z]{3}/.test(x.t) || /SCALE\s*1|^[+\-±]/i.test(x.t) || shown.has(key(x))) continue;
                if (x.x < box.minX - pad || x.x > box.maxX + pad || x.y < box.minY - pad || x.y > box.maxY + pad) continue;
                if (!alt || x.h > alt.h) alt = x;
            }
            const title = best ? shortTitle(best.x.t) : alt ? shortTitle(alt.t) : 'Detail without title near "' + g[0].x.t.slice(0, 24) + '"';
            const inside = titles.filter(t => !t.on && t.x.x >= box.minX - pad && t.x.x <= box.maxX + pad && t.x.y >= box.minY - pad && t.x.y <= box.maxY + pad).map(t => shortTitle(t.x.t));
            const rect = { minX: box.minX - pad, maxX: box.maxX + pad, minY: box.minY - pad, maxY: box.maxY + pad };
            let kg = 0;
            try { kg = analyse(d, { mode: 'window', space: 'model', rect }).steel.reduce((s, x) => s + x.kg, 0); } catch (e) { /* estimate only */ }
            out.push({ title, titles: [...new Set(inside)], n: g.length, dia, box, rect, kg, src: best ? best.x : (alt || g[0].x) });
        }
        if (o.all) return out.sort((a, b) => (b.box.maxY - a.box.maxY) > 40 * H ? 1 : (a.box.maxY - b.box.maxY) > 40 * H ? -1 : a.box.minX - b.box.minX);
        return out.sort((a, b) => b.n - a.n);
    }

    /** All details in Model space (groups of bar labels with their titles) – for drawings without layout sheets. */
    function modelDetails(d) { return offSheet(d, [], { all: true, gap: 15 }); }

    // ── Pages of a layout: one layout often holds several drawing sheets (title-block frames) ──
    const bbCache = new WeakMap();
    function blockBox(blk) {
        if (bbCache.has(blk)) return bbCache.get(blk);
        let b = null;
        const add = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; if (!b) b = { minX: x, minY: y, maxX: x, maxY: y }; else { b.minX = Math.min(b.minX, x); b.maxX = Math.max(b.maxX, x); b.minY = Math.min(b.minY, y); b.maxY = Math.max(b.maxY, y); } };
        for (const e of blk.entities || []) {
            if (e.type === 'LINE') { add(e.x1, e.y1); add(e.x2, e.y2); }
            else if (e.points) for (const p of e.points) add(p.x, p.y);
            else if (e.type === 'CIRCLE' || e.type === 'ARC') { add(e.cx - e.r, e.cy - e.r); add(e.cx + e.r, e.cy + e.r); }
        }
        bbCache.set(blk, b);
        return b;
    }
    /**
     * Pages (drawing sheets) placed on one layout. Frames are found from a title-block / border
     * block inserted once per sheet, or from equal closed rectangles; viewports are given to the
     * frame that contains them (or, for title strips, the strip on their right).
     * Returns [{ rect, vps, no, label, titles }].
     */
    function pages(d, space) {
        const ents = d.entities.filter(e => (e.space || 'model') === space);
        const vps = ents.filter(e => e.type === 'VIEWPORT' && !e.off && e.w > 0 && e.h > 0);
        if (!vps.length) return [];
        const sets = {};
        for (const e of ents) {
            if (e.type === 'INSERT' && d.blocks && d.blocks[e.name] && e.name[0] !== '*') {
                const blk = d.blocks[e.name], bb = blockBox(blk);
                if (!bb) continue;
                const m = insertMatrix(e, blk);
                const ps = [M.apply(m, bb.minX, bb.minY), M.apply(m, bb.maxX, bb.maxY), M.apply(m, bb.minX, bb.maxY), M.apply(m, bb.maxX, bb.minY)];
                const box = { minX: Math.min(...ps.map(p => p.x)), maxX: Math.max(...ps.map(p => p.x)), minY: Math.min(...ps.map(p => p.y)), maxY: Math.max(...ps.map(p => p.y)) };
                (sets['B:' + e.name] = sets['B:' + e.name] || []).push(box);
            } else if (/POLYLINE/.test(e.type) && e.points && e.points.length >= 4 && e.points.length <= 5) {
                const xs = e.points.map(p => p.x), ys = e.points.map(p => p.y);
                const box = { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
                const k = 'R:' + Math.round(Math.log(box.maxX - box.minX + 1) * 30) + 'x' + Math.round(Math.log(box.maxY - box.minY + 1) * 30);
                (sets[k] = sets[k] || []).push(box);
            }
        }
        const inside = (b, v) => v.cx >= b.minX && v.cx <= b.maxX && v.cy >= b.minY && v.cy <= b.maxY;
        const area = b => (b.maxX - b.minX) * (b.maxY - b.minY);
        // several sheets: frames that contain the viewports, or a title block repeated once per sheet
        const cand = Object.keys(sets).map(k => ({ k, bs: sets[k].filter((b, i, a) => !a.some((o, j) => j !== i && area(o) > area(b) && b.minX >= o.minX && b.maxX <= o.maxX && b.minY >= o.minY && b.maxY <= o.maxY)) }));
        // frames of different sizes (A1 / A2 sheets on one layout): all rectangles that hold viewports,
        // without the border around everything and without inner frame lines
        {
            let pool = [].concat(...Object.keys(sets).filter(k => k[0] === 'R').map(k => sets[k])).filter(r => vps.some(v => inside(r, v)));
            const holds = r => vps.filter(v => inside(r, v)).length;
            if (pool.filter(r => holds(r) < vps.length * 0.7).length >= 2) pool = pool.filter(r => holds(r) < vps.length * 0.7);
            pool = pool.filter((r, i) => !pool.some((o, j) => j !== i && area(o) >= area(r) && r.minX >= o.minX && r.maxX <= o.maxX && r.minY >= o.minY && r.maxY <= o.maxY && (area(o) > area(r) || j < i)));
            if (pool.length >= 2) cand.push({ k: 'R:pool', bs: pool });
        }
        cand.forEach(c => { c.n = vps.filter(v => c.bs.some(b => inside(b, v))).length; });
        const frames = cand.filter(c => c.n >= vps.length * 0.6).sort((x, y) => y.bs.length - x.bs.length || y.n - x.n)[0];
        const titleBlk = cand.filter(c => c.k[0] === 'B' && c.bs.length >= 2).sort((x, y) => y.bs.length - x.bs.length)[0];
        let pick = frames || null, strip = false;
        if (titleBlk && (!pick || titleBlk.bs.length > pick.bs.length)) { pick = titleBlk; strip = titleBlk.n < vps.length * 0.6; }
        let pg = [];
        const ctr = r => ({ x: (r.minX + r.maxX) / 2, y: (r.minY + r.maxY) / 2 });
        if (pick && (pick.bs.length > 1 || !strip)) {
            pg = pick.bs.map(b => ({ rect: Object.assign({}, b), vps: [] }));
            for (const v of vps) {
                let p = pg.find(q => inside(q.rect, v));
                if (!p) {
                    // title strip on the right-hand side of each sheet: the nearest strip to the viewport's right
                    const sc = q => { const c = ctr(q.rect), dx = c.x - v.cx; return strip ? (dx >= -v.w / 2 ? dx : 4 * -dx) + 2 * Math.abs(c.y - v.cy) : Math.hypot(dx, c.y - v.cy); };
                    p = pg.slice().sort((a, b) => sc(a) - sc(b))[0];
                }
                p.vps.push(v);
            }
        } else pg = [{ rect: null, vps: vps.slice() }];
        pg = pg.filter(p => p.vps.length);
        for (const p of pg) {
            for (const v of p.vps) {
                const r = { minX: v.cx - v.w / 2, maxX: v.cx + v.w / 2, minY: v.cy - v.h / 2, maxY: v.cy + v.h / 2 };
                p.rect = p.rect ? { minX: Math.min(p.rect.minX, r.minX), maxX: Math.max(p.rect.maxX, r.maxX), minY: Math.min(p.rect.minY, r.minY), maxY: Math.max(p.rect.maxY, r.maxY) } : r;
            }
            const c = collect(d, { mode: 'window', space, rects: [p.rect] });
            for (const x of c.texts) if (x.frame !== 'model' && !p.no) {
                if (/^\s*\d{1,3}\s*\/\s*\d{1,3}\s*$/.test(x.t) || /^(?:SHEET|DWG\.?|DRAWING)\s*(?:NO\.?)?\s*[:\-]?\s*[A-Z]{0,3}[\-\s]?\d{1,3}$/i.test(x.t)) p.no = x.t.trim();
            }
            const tl = [];
            for (const x of c.texts) { const q = parseLabel(x.t); if (q && (q.kind === 'plan' || q.kind === 'member')) tl.push(shortTitle(x.t)); }
            if (!tl.length) { const big = c.texts.filter(x => x.frame !== 'model' && /[A-Za-z]{4}/.test(x.t) && x.t.length < 60 && /PLAN|LAYOUT|DETAIL|SECTION|ELEVATION|SCHEDULE|FOUNDATION|FOOTING|BEAM|COLUMN|SLAB|STAIR/i.test(x.t)).sort((p, q) => q.h - p.h); for (const x of big.slice(0, 3)) tl.push(shortTitle(x.t)); }
            p.titles = [...new Set(tl)];
        }
        pg.sort((a, b) => {
            const na = a.no ? parseInt(a.no, 10) : NaN, nb = b.no ? parseInt(b.no, 10) : NaN;
            if (isFinite(na) && isFinite(nb) && na !== nb) return na - nb;
            return Math.abs(a.rect.maxY - b.rect.maxY) > (a.rect.maxY - a.rect.minY) / 2 ? b.rect.maxY - a.rect.maxY : a.rect.minX - b.rect.minX;
        });
        pg.forEach((p, i) => { p.label = 'Page ' + (i + 1) + (p.no ? ' (' + p.no + ')' : ''); });
        return pg;
    }

    const Takeoff = { DEFAULTS, KG_M, kgPerM, collect, parseLabel, parseMember, analyse, toMetres, spacingM, recalc, toWorkbook, toCsv, offSheet, modelDetails, pages };
    global.Takeoff = Takeoff;
    if (typeof module !== 'undefined' && module.exports) module.exports = Takeoff;
})(typeof window !== 'undefined' ? window : globalThis);
