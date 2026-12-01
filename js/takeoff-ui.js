/**
 * Take-off screens: scope & settings → results (Summary · Bars · Concrete · BOQ · Check)
 * → Excel / CSV export. Rows open their label on the drawing; values can be edited and
 * all totals, steel weights and the BOQ follow.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const patBar = p => { const parts = []; p.text.split(' + ').forEach(t => { const [c, v] = t.split(' × ').map(Number); for (let i = 0; i < c; i++) parts.push(v); }); return '<span class="pbar">' + parts.map(v => '<i style="width:' + (v / 120).toFixed(2) + '%"></i>').join('') + (p.off > 0 ? '<i class="off" style="width:' + (p.off / 120).toFixed(2) + '%"></i>' : '') + '</span>'; };
    const tick = () => new Promise(res => setTimeout(res, 40));
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const fromNote = (res) => { const fr = (res.opts && res.opts.from) || {}; const t = []; if (fr.excDepth) t.push('excavation depth ' + res.opts.excDepth + ' m from the drawing notes'); if (fr.storey) t.push('storey height ' + res.storeys.typical + ' m from ' + fr.storey); if (fr.titles) t.push('detail titles sit ' + fr.titles.split(' (')[0]); return t.length ? '<div class="to-note">Read from the drawing: ' + t.map(esc).join(' · ') + '</div>' : ''; };
    const f2 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const f0 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : Math.round(+v).toLocaleString();
    const store = { get(k, d) { try { const v = localStorage.getItem('fc.to.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('fc.to.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };

    const TakeoffUI = {
        res: null, info: null, tab: 'summary', el: null,

        async start(engine) {
            this.engine = engine;
            const lays = engine.layoutList();
            const inPaper = engine.space !== 'model';
            const opts = Object.assign({}, global.Takeoff.DEFAULTS, store.get('opts', {}));
            const scopeOpts = [];
            if (inPaper) scopeOpts.push({ value: 'sheet', label: 'This layout (' + engine.spaceName() + ') – choose pages' });
            if (lays.length > 1 || (lays.length && !inPaper)) scopeOpts.push({ value: 'sheets', label: 'Layout sheets (' + lays.length + ' layout' + (lays.length > 1 ? 's' : '') + ') – choose pages' });
            scopeOpts.push({ value: 'details', label: 'Model space – choose from the details found' });
            scopeOpts.push({ value: 'pick', label: 'Model space – pick details by window on the drawing' });
            scopeOpts.push({ value: 'view', label: 'What is on screen now' });
            scopeOpts.push({ value: 'all', label: 'Whole drawing (may include old versions)' });
            const r = await UI().form({
                title: 'Quantity take-off',
                message: 'Reads bar labels (e.g. 3Ø14 L=898, Ø8 c/c 200), member titles (GFB-1 (4pcs) (20x40), BEAM ON AXIS 1,2 & 3, Footing F1 (5Pcs)), sizes and levels, and builds the bar schedule, concrete, earthwork and BOQ.' + (lays.length ? '' : ' This drawing has no layout sheets – choose the details in Model space.'),
                okText: 'Next',
                fields: [
                    { key: 'scope', label: 'Measure', type: 'select', value: inPaper ? 'sheet' : (lays.length ? 'sheets' : 'details'), options: scopeOpts },
                    { key: 'units', label: 'Lengths in labels', type: 'select', value: opts.units, options: [{ value: 'auto', label: 'Detect automatically' }, { value: 'mm', label: 'Millimetres (L=4300)' }, { value: 'cm', label: 'Centimetres (L=430)' }] },
                    { key: 'waste', label: 'Reinforcement waste %', type: 'number', value: Math.round(opts.waste * 100) },
                    { key: 'cover', label: 'Concrete cover (cm)', type: 'number', value: Math.round(opts.cover * 1000) / 10 },
                    { key: 'workSpace', label: 'Working space each side (cm)', type: 'number', value: Math.round(opts.workSpace * 100) },
                    { key: 'excDepth', label: 'Pit excavation depth (m) – empty = from the drawing notes', type: 'number', value: opts.excDepth === global.Takeoff.DEFAULTS.excDepth ? '' : opts.excDepth },
                    { key: 'groundArea', label: 'Ground floor area (m²) – hard-core, ground slab, mesh', type: 'number', value: '' },
                    { key: 'slabArea', label: 'Typical suspended slab area per floor (m²)', type: 'number', value: '' },
                    { key: 'detailWidth', label: 'Stair / detail width when not drawn (m)', type: 'number', value: opts.detailWidth },
                    { key: 'fck', label: 'Concrete grade C (e.g. 25) – empty = from the drawing notes', type: 'number', value: opts.fck || '' },
                    { key: 'fyk', label: 'Steel fyk in MPa (e.g. 400) – empty = from the drawing notes', type: 'number', value: opts.fyk || '' }
                ]
            });
            if (!r) return;
            Object.assign(opts, { units: r.units, waste: (+r.waste || 0) / 100, cover: (+r.cover || 2.5) / 100, workSpace: (+r.workSpace || 0) / 100, excDepth: +r.excDepth || global.Takeoff.DEFAULTS.excDepth, groundArea: +r.groundArea || 0, slabArea: +r.slabArea || 0, detailWidth: +r.detailWidth || global.Takeoff.DEFAULTS.detailWidth, fck: +r.fck >= 12 && +r.fck <= 60 ? +r.fck : 0, fyk: +r.fyk >= 200 && +r.fyk <= 700 ? +r.fyk : 0 });
            store.set('opts', { units: opts.units, waste: opts.waste, cover: opts.cover, workSpace: opts.workSpace, excDepth: opts.excDepth, detailWidth: opts.detailWidth });
            const d = engine.drawing;
            const label = scopeOpts.find(o => o.value === r.scope).label;

            // ── 2nd step: what exactly to measure ──
            let jobs = null, scopeText = label, offKind = 'sheet', chosenRects = null;
            if (r.scope === 'sheet' || r.scope === 'sheets') {
                const useLays = r.scope === 'sheet' ? lays.filter(l => l.space === engine.space) : lays;
                UI().loading(true, 'Finding the pages…'); await tick();
                const pgs = [];
                for (const l of useLays) for (const p of global.Takeoff.pages(d, l.space)) pgs.push(Object.assign(p, { lay: l }));
                UI().loading(false);
                if (!pgs.length) { UI().alert('No viewports', '<p>This layout has no viewports showing the drawing. Choose a Model-space option instead.</p>'); return this.start(engine); }
                const multiLay = useLays.length > 1;
                const per = {}; pgs.forEach(p => { per[p.lay.name] = (per[p.lay.name] || 0) + 1; });
                const summary = Object.keys(per).map(n => n + ': ' + per[n] + ' page' + (per[n] > 1 ? 's' : '')).join(' · ');
                const c = await UI().form({
                    title: 'Confirm pages – ' + pgs.length + ' page' + (pgs.length > 1 ? 's' : ''),
                    message: (multiLay ? summary : useLays[0].name + ' holds ' + pgs.length + ' page' + (pgs.length > 1 ? 's' : '') + ' (drawing sheets).') + ' Untick a page to leave it out (e.g. a general-notes or architectural sheet).',
                    okText: 'Measure',
                    fields: pgs.map((p, i) => ({ key: 'p' + i, type: 'checkbox', value: true, label: (multiLay ? p.lay.name + ' · ' : '') + p.label + ' – ' + p.vps.length + ' viewport' + (p.vps.length > 1 ? 's' : ''), checkLabel: p.titles.length ? p.titles.slice(0, 3).join(' · ') + (p.titles.length > 3 ? ' …' : '') : 'no member titles on this page' }))
                });
                if (!c) return;
                const sel = pgs.filter((p, i) => c['p' + i]);
                if (!sel.length) { UI().toast && UI().toast('No page selected'); return; }
                jobs = [];
                for (const l of useLays) {
                    const all = pgs.filter(p => p.lay === l), mine = sel.filter(p => p.lay === l);
                    if (!mine.length) continue;
                    jobs.push(mine.length === all.length ? { mode: 'space', space: l.space } : { mode: 'window', space: l.space, rects: mine.map(p => p.rect) });
                }
                scopeText = sel.length === pgs.length ? 'All ' + pgs.length + ' pages of ' + useLays.map(l => l.name).join(', ') : sel.map(p => (multiLay ? p.lay.name + ' ' : '') + p.label).join(', ');
            } else if (r.scope === 'details') {
                UI().loading(true, 'Finding the details in Model space…'); await tick();
                let dets = [];
                try { dets = global.Takeoff.modelDetails(d); } finally { UI().loading(false); }
                if (!dets.length) { UI().alert('No details found', '<p>No groups of bar labels were found in Model space. Try “pick details by window”.</p>'); return; }
                const c = await UI().form({
                    title: 'Choose details – ' + dets.length + ' found',
                    message: 'Groups of bar labels found in Model space, top-left first. Untick old versions, duplicates or anything that is not part of this building.',
                    okText: 'Measure',
                    fields: dets.map((x, i) => ({ key: 'd' + i, type: 'checkbox', value: true, label: (i + 1) + '. ' + x.title, checkLabel: x.n + ' bar labels · Ø' + x.dia.join(', Ø') + (x.kg ? ' · ≈ ' + Math.round(x.kg).toLocaleString() + ' kg' : '') + (x.titles.length > 1 ? ' · ' + x.titles.length + ' members' : '') }))
                });
                if (!c) return;
                const sel = dets.filter((x, i) => c['d' + i]);
                if (!sel.length) return;
                chosenRects = sel.map(x => x.rect);
                jobs = [{ mode: 'window', space: 'model', rects: chosenRects }];
                scopeText = sel.length === dets.length ? 'All ' + dets.length + ' Model-space details' : sel.length + ' of ' + dets.length + ' Model-space details';
                offKind = 'model';
                this.pendingOff = dets.filter((x, i) => !c['d' + i]);
            } else if (r.scope === 'pick') {
                const rects = await this.pickAreas(engine);
                if (!rects || !rects.length) return;
                chosenRects = rects;
                jobs = [{ mode: 'window', space: 'model', rects }];
                scopeText = rects.length + ' area' + (rects.length > 1 ? 's' : '') + ' picked in Model space';
                offKind = 'model';
            } else if (r.scope === 'view') {
                const b = engine.visibleWorldBox();
                jobs = [{ mode: 'window', space: engine.space, rect: { minX: b.minX, minY: b.minY, maxX: b.maxX, maxY: b.maxY } }];
            } else jobs = [{ mode: 'all' }];

            UI().loading(true, 'Reading labels…');
            await tick();
            try {
                const run = (scope) => global.Takeoff.analyse(d, scope, opts);
                let res = jobs.length === 1 ? run(jobs[0]) : this.merge(jobs.map(run));
                global.Takeoff.recalc(res);
                // details that are not in the chosen scope
                if (offKind === 'sheet' && (r.scope === 'sheet' || r.scope === 'sheets')) {
                    res.offSheet = global.Takeoff.offSheet(d, lays.map(l => l.space));
                    res.offKind = 'sheet';
                } else if (offKind === 'model') {
                    let left = this.pendingOff;
                    if (r.scope === 'pick') {
                        const hit = (a, b) => a.minX <= b.maxX && a.maxX >= b.minX && a.minY <= b.maxY && a.maxY >= b.minY;
                        left = global.Takeoff.modelDetails(d).filter(x => !chosenRects.some(q => hit(q, x.box)));
                    }
                    res.offSheet = left || [];
                    res.offKind = 'model';
                }
                this.pendingOff = null;
                if (global.ProjectCore) res.drawingSignature = ProjectCore.hash(engine.drawing);
                if (global.ProjectUI && ProjectUI.document && ProjectUI.document.takeoff) res.boq.push(...ProjectCore.copy(ProjectUI.document.takeoff.boq.filter(r => r.manual || r.arch)));
                this.res = res; this.opts = opts;
                this.info = { project: projectName(engine), owner: findOwner(d), company: (global.AppInfo && global.AppInfo.developer) || 'Ethio Builders S.C', scope: scopeText };
                this.tab = 'summary';
                this.open();
            } catch (e) { console.error(e); UI().alert('Take-off failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },

        /** Let the user drag / tap rectangles around details in Model space; resolves with the rectangles. */
        pickAreas(engine) {
            const tools = global.cadTools;
            if (!tools) return Promise.resolve(null);
            if (engine.space !== 'model') { engine.setSpace('model'); if (global.cadAfterSpace) global.cadAfterSpace(); }
            return new Promise((resolve) => {
                const bar = document.createElement('div');
                bar.className = 'to-pickbar';
                const upd = () => { const n = (tools.takeoffRects || []).length; bar.innerHTML = '<span>Tap two corners around each detail to measure' + (n ? ' · <b>' + n + ' picked</b>' : '') + '</span><button class="to-btn" data-k="undo"' + (n ? '' : ' disabled') + '>Undo</button><button class="to-btn" data-k="cancel">Cancel</button><button class="to-btn primary" data-k="done"' + (n ? '' : ' disabled') + '>Measure ' + (n || '') + '</button>'; };
                const end = (val) => { bar.remove(); tools.onTakeoffRect = null; const rr = tools.takeoffRects || []; tools.takeoffRects = null; tools.setTool('SELECT'); engine.render(); resolve(val ? rr : null); };
                bar.addEventListener('click', (e) => {
                    const k = e.target.closest('[data-k]'); if (!k) return;
                    if (k.dataset.k === 'done') end(true);
                    else if (k.dataset.k === 'cancel') end(false);
                    else if (k.dataset.k === 'undo') { (tools.takeoffRects || []).pop(); tools.pts = []; upd(); engine.render(); }
                });
                tools.takeoffRects = [];
                tools.onTakeoffRect = () => upd();
                upd();
                document.body.appendChild(bar);
                tools.setTool('TAKEOFF_AREA');
            });
        },

        /** Several sheets: keep every row, drop the same label read twice (same text, same place). */
        merge(list) {
            const base = list[0];
            if (!base) return null;
            const seen = new Set(), keyOf = r => r.member + '|' + r.src[0].t + '|' + Math.round(r.src[0].x) + '|' + Math.round(r.src[0].y) + '|' + r.d;
            const rows = [], conc = [], issues = [], cseen = new Set();
            for (const r of list) {
                for (const x of r.rows) { const k = keyOf(x); if (!seen.has(k)) { seen.add(k); rows.push(x); } }
                for (const c of r.conc) { const k = c.kind + '|' + c.name + '|' + (c.src ? Math.round(c.src.x) + ',' + Math.round(c.src.y) : ''); if (!cseen.has(k)) { cseen.add(k); conc.push(c); } }
                for (const i of r.issues) if (!issues.some(j => j.msg === i.msg)) issues.push(i);
            }
            // slab thickness / floors / values read from notes may come from any sheet
            const thk = Object.assign({}, base.thk), from = {};
            for (const r of list) {
                for (const k in r.thk || {}) if (r.thk[k] && !thk[k]) thk[k] = r.thk[k];
                Object.assign(from, r.opts.from || {});
            }
            const opts = Object.assign({}, base.opts, { from });
            const ex = list.find(r => r.opts.from && r.opts.from.excDepth);
            if (ex) opts.excDepth = ex.opts.excDepth;
            // drawn-bar checks: add up what each job confirmed
            const ds = list.map(r => r.drawn).filter(Boolean);
            const drawn = ds.length ? { confirmed: ds.reduce((a, x) => a + (x.confirmed || 0), 0), filled: ds.reduce((a, x) => a + (x.filled || 0), 0), typo: ds.reduce((a, x) => a + (x.typo || 0), 0), mismatch: [].concat(...ds.map(x => x.mismatch || [])), layers: [...new Set([].concat(...ds.map(x => x.layers || [])))], rejected: ds.every(x => x.rejected) ? ds[0].rejected : null } : null;
            return Object.assign({}, base, { rows, conc, issues, thk, opts, drawn });
        },

        // ── Results panel ───────────────────────────────────────────────
        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'takeoff-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', (e) => this.onClick(e));
                el.addEventListener('change', (e) => {
                    const k = e.target.dataset && e.target.dataset.bbs; if (!k || !this.res) return;
                    const o = this.res.bbsOpts = Object.assign({}, this.res.bbsOpts || {});
                    o[k] = e.target.type === 'checkbox' ? e.target.checked : e.target.value;
                    store.set('bbs', o);
                    const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
                    this.render(); const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc;
                });
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } this.showReturn(false); },

        render() {
            const res = this.res, I = (n, s) => UI().icon(n, s || 18);
            const tabs = [['summary', 'Summary'], ['bars', 'Bars'], ['bbs', 'BBS'], ['concrete', 'Concrete'], ['boq', 'BOQ'], ['check', 'Check (' + this.checkCount() + ')']];
            if (global.ProjectUI && ProjectUI.document) ProjectUI.captureTakeoff(res, this.info).catch(e => ProjectUI.error(e));
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Quantity take-off</b><small>${esc(this.info.project)} · ${esc(this.info.scope)}</small></div>
                    <button class="to-btn" data-act="redo">${I('settings', 16)}<span>Redo</span></button></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab](res)}</div>
                <div class="to-foot"><button class="to-btn" data-act="project">Review & price</button><button class="to-btn" data-act="csv">${I('list', 16)}<span>CSV</span></button>${this.tab === 'bbs' ? `<button class="to-btn" data-act="bbsins">${I('block', 16)}<span>Insert in drawing</span></button><button class="to-btn" data-act="bbspdf">${I('file', 16)}<span>BBS PDF</span></button>` : ''}<button class="to-btn primary" data-act="xlsx">${I('file', 16)}<span>Export Excel</span></button></div>`;
        },

        checkCount() { return this.res.issues.length + (this.res.offSheet || []).filter(o => !o.added).length + this.res.boq.filter(i => !i.head && i.unit && i.qty === null).length; },

        tab_summary(res) {
            const sub = res.steel.filter(s => s.zone === 'sub'), sup = res.steel.filter(s => s.zone === 'super');
            const tot = a => a.reduce((s, x) => s + x.kg, 0);
            const vol = k => res.conc.filter(c => k(c)).reduce((s, c) => s + (c.vol || 0), 0);
            const steelTbl = (list) => list.length ? `<table class="to-tbl"><tr><th>Ø</th><th>Length (m)</th><th>kg/m</th><th>Weight (kg)</th></tr>${list.map(s => `<tr><td>Ø${s.d}</td><td>${f2(s.length)}</td><td>${s.kgm}</td><td><b>${f0(s.kg)}</b></td></tr>`).join('')}<tr class="tot"><td colspan="3">Total</td><td>${f0(tot(list))} kg</td></tr></table>` : '<div class="to-empty">No bars read</div>';
            const vSub = vol(c => c.zone === 'sub'), vSup = vol(c => c.zone === 'super');
            const ratio = (kg, v) => v > 0 ? Math.round(kg / v) + ' kg/m³' : '–';
            const members = res.groups.filter(g => g.labels.length || g.member.type === 'footing');
            return `<div class="to-cards">
                    <div class="to-card"><small>Reinforcement</small><b>${f2((tot(sub) + tot(sup)) / 1000)} t</b><span>incl. ${Math.round(res.opts.waste * 100)}% waste</span></div>
                    <div class="to-card"><small>Concrete measured</small><b>${f2(vSub + vSup)} m³</b><span>footings, columns, beams</span></div>
                    <div class="to-card"><small>Members read</small><b>${members.length}</b><span>${res.rows.length} bar rows</span></div>
                    <div class="to-card ${this.checkCount() ? 'warn' : ''}"><small>To check</small><b>${this.checkCount()}</b><span>open the Check tab</span></div>
                </div>
                <h4>Substructure steel <small>(${ratio(tot(sub), vSub)})</small></h4>${steelTbl(sub)}
                <h4>Superstructure steel <small>(${ratio(tot(sup), vSup)})</small></h4>${steelTbl(sup)}
                <div class="to-note">Lengths in labels read as <b>${res.pref.replace('-ish', '')}</b> · typical storey ${f2(res.storeys.typical)} m · ${Object.keys(res.counts).length ? 'plan tags: ' + Object.entries(res.counts).slice(0, 12).map(([k, v]) => esc(k) + '×' + v).join(', ') : 'no plan tags found'}</div>
                ${fromNote(res)}
                ${res.det ? '<div class="to-note">Detailing to ' + esc(res.det.code) + ': concrete C' + res.det.fck + ' (' + esc(res.det.fckFrom) + '), steel fyk ' + res.det.fyk + ' MPa (' + esc(res.det.fykFrom) + ') · laps ' + res.det.lapK + 'Ø (top bars ' + Math.ceil(res.det.lapK / 0.7) + 'Ø), anchorage ' + res.det.lbRqd + 'Ø · covers footing ' + Math.round((res.opts.coverFooting || 0.05) * 1000) + ' / beam & column ' + Math.round(res.opts.cover * 1000) + ' / slab ' + Math.round((res.opts.coverSlab || 0.02) * 1000) + ' mm · stirrup hooks 135° ' + res.opts.hook + 'Ø' + ((res.issues || []).some(i => i.rule) ? ' · ' + res.issues.filter(i => i.rule).length + ' code findings in the Check tab' : '') + '.</div>' : ''}
                ${res.drawn && res.drawn.confirmed ? '<div class="to-note">Checked against the drawn bars (layers ' + esc(res.drawn.layers.join(', ')) + '): ' + res.drawn.confirmed + ' label lengths confirmed' + (res.drawn.filled ? ', ' + res.drawn.filled + ' VAR / missing lengths measured on the drawing' : '') + (res.drawn.typo ? ', ' + res.drawn.typo + ' labels written in the wrong unit corrected' : '') + (res.drawn.mismatch.length ? ', ' + res.drawn.mismatch.length + ' labels the drawing contradicts (Check tab)' : '') + '.</div>' : res.drawn && res.drawn.rejected ? '<div class="to-note">Drawn bars not used: ' + esc(res.drawn.rejected) + '.</div>' : ''}
                ${(res.offSheet || []).some(o => !o.added) ? '<div class="to-note warn">' + res.offSheet.filter(o => !o.added).length + ' detail(s) with bar labels are ' + (res.offKind === 'model' ? 'outside your selection' : 'not on any layout sheet') + ' – see the Check tab.</div>' : ''}
                <div class="to-note">Usual ranges for buildings like this: beams 120–200 kg/m³, columns 150–250, footings 60–110. Big differences usually mean a label was linked to the wrong member or a multiplier is missing – check in the Bars tab.</div>`;
        },

        tab_bars(res) {
            const by = new Map();
            res.rows.forEach((r, i) => { const k = r.zone + '|' + r.member; if (!by.has(k)) by.set(k, []); by.get(k).push([r, i]); });
            let html = '';
            for (const zone of ['sub', 'super']) {
                const groups = [...by.entries()].filter(([k]) => k.startsWith(zone + '|'));
                if (!groups.length) continue;
                html += `<h4>${zone === 'sub' ? 'Substructure' : 'Superstructure'}</h4>`;
                for (const [k, list] of groups) {
                    const kg = list.reduce((s, [r]) => s + r.total * global.Takeoff.kgPerM(r.d), 0);
                    html += `<details class="to-grp"><summary><span>${esc(k.split('|')[1])}</span><small>${list.length} rows · ${f0(kg)} kg · ×${esc(list[0][0].members)}</small></summary>
                        <table class="to-tbl rows"><tr><th>Ø</th><th>No.</th><th>×</th><th>L (m)</th><th>Total</th><th></th></tr>
                        ${list.map(([r, i]) => `<tr data-row="${i}" class="${r.len === null || !r.n ? 'bad' : ''}"><td>Ø${r.d}</td><td>${esc(r.n)}</td><td>${esc(r.members)}</td><td>${r.len === null ? '?' : f2(r.len)}</td><td>${f2(r.total)}</td><td><button class="to-ed" data-edit="${i}">${UI().icon('properties', 14)}</button></td></tr>
                            <tr class="src" data-row="${i}"><td colspan="6">${esc(r.src[0].t)}${r.note ? ' · <i>' + esc(r.note) + '</i>' : ''}</td></tr>`).join('')}</table></details>`;
                }
            }
            return html || '<div class="to-empty">No bar labels found in this scope.</div>';
        },

        /** Bar bending schedule in construction order: marks, shapes, legs, numbers, checks, cutting plan. */
        tab_bbs(res) {
            const B = global.Bbs;
            if (!B) return '<div class="to-empty">Bar bending schedule module not loaded.</div>';
            const o = res.bbsOpts = res.bbsOpts || store.get('bbs', { cutMode: 'label', combine: false });
            const b = B.build(res, o);
            this.bbs = b;
            if (!b.items.length) return '<div class="to-empty">No bars with a length to schedule.</div>';
            const drawn = b.items.filter(i => i.from === 'drawing').length;
            const bars12 = b.byDia.reduce((s2, r) => s2 + (r.bars12 || 0), 0);
            let html = `<div class="bbs-bar">
                    <label>Cut length <select data-bbs="cutMode"><option value="label" ${o.cutMode !== 'shape' ? 'selected' : ''}>as labelled (designer)</option><option value="shape" ${o.cutMode === 'shape' ? 'selected' : ''}>from shape – bend deductions</option></select></label>
                    <label class="chk"><input type="checkbox" data-bbs="combine" ${o.combine ? 'checked' : ''}> Combine identical bars</label>
                </div>
                <div class="to-cards">
                    <div class="to-card"><small>Bar marks</small><b>${b.items.length}</b><span>${drawn} shapes as drawn</span></div>
                    <div class="to-card"><small>Bars to cut</small><b>${b.totals.count.toLocaleString()}</b><span>net ${f2(b.totals.kg / 1000)} t</span></div>
                    <div class="to-card"><small>12 m bars to buy</small><b>${bars12.toLocaleString()}</b><span>${f2(b.totals.stockKg / 1000)} t of stock</span></div>
                    <div class="to-card ${b.totals.checks ? 'warn' : ''}"><small>To check</small><b>${b.totals.checks}</b><span>marks with a remark</span></div>
                </div>
                <h4>Per diameter · 12 m cutting plan</h4>
                <table class="to-tbl"><tr><th>Ø</th><th>Bars</th><th>Length (m)</th><th>Net kg</th><th>12 m bars</th><th>Offcut</th></tr>${b.byDia.map(r => `<tr><td>Ø${r.d}</td><td>${r.count.toLocaleString()}</td><td>${f2(r.length)}</td><td><b>${f0(r.kg)}</b></td><td><b>${(r.bars12 || 0).toLocaleString()}</b></td><td>${(r.wastePct || 0).toFixed(1)}%</td></tr>`).join('')}<tr class="tot"><td>Total</td><td>${b.totals.count.toLocaleString()}</td><td></td><td>${f0(b.totals.kg)}</td><td>${bars12.toLocaleString()}</td><td>${b.totals.stockKg ? ((b.totals.stockKg - b.totals.kg) / b.totals.stockKg * 100).toFixed(1) + '%' : ''}</td></tr></table>
                <details class="to-grp"><summary><span>Cutting patterns for the bar bender</span><small>${b.byDia.reduce((s2, r) => s2 + (r.patterns || []).length, 0)} patterns</small></summary>
                ${b.byDia.map(r => `<div class="bbs-pat"><b>Ø${r.d}</b> – ${r.bars12} bars of 12 m${(r.patterns || []).slice(0, 40).map(p => `<div><span>${p.n} ×</span> ${esc(p.text)} <i>offcut ${p.off}</i>${patBar(p)}</div>`).join('')}${(r.patterns || []).length > 40 ? '<div><i>… ' + (r.patterns.length - 40) + ' more in Excel / PDF</i></div>' : ''}</div>`).join('')}</details>`;
            for (const sec of b.sections) {
                html += `<h4>${esc(sec.title)} <small>${f0(sec.kg)} kg</small></h4>`;
                for (const m of sec.members) {
                    html += `<details class="to-grp"><summary><span>${esc(m.member)}</span><small>${m.items.length} marks · ${f0(m.kg)} kg${m.items.some(i => i.checks.length) ? ' · ⚠' : ''}</small></summary>
                        <table class="to-tbl bbs"><tr><th>Mark</th><th>Shape</th><th>Ø</th><th>No.</th><th>Cut</th><th>kg</th><th></th></tr>
                        ${m.items.map((it, k2) => `<tr data-row="${it.idx}" class="${it.checks.length ? 'warnrow' : ''}"><td><b>${esc(it.mark)}</b>${it.labelMark ? '<br><small>' + esc(it.labelMark) + '</small>' : ''}</td><td class="sk" title="${esc(it.shape)}">${B.svg(it, 76, 34)}<small>${it.code}${it.from === 'rule' ? '*' : it.from === 'edited' ? '✎' : ''}</small></td><td>Ø${it.d}</td><td>${it.combined ? '' : it.nMembers + '×' + it.nPer + '<br>'}<b>${it.total}</b></td><td>${it.cutMm}</td><td>${f0(it.kg)}</td><td>${it.combined ? '' : `<button class="to-ed" data-bbsedit="${it.idx}">${UI().icon('properties', 14)}</button>`}</td></tr>
                            <tr class="src" data-row="${it.idx}"><td colspan="7">${it.legs.map((v, i2) => 'ABCDEFGH'[i2] + '=' + v).join('  ')}${it.checks.length ? ' · <b class="warn">' + esc(it.checks.join('; ')) + '</b>' : ''} · ${esc(it.combined ? it.membersList.join(', ') : it.label)}</td></tr>`).join('')}</table></details>`;
                }
            }
            html += '<div class="to-note">Shape codes (BS 8666 style): ' + Object.keys(B.SHAPES).map(k2 => k2 + ' ' + esc(B.SHAPES[k2])).join(' · ') + '. * = shape from detailing rules, ✎ = edited. Legs A, B, C… are outside dimensions in mm. Cut length from shape = sum of legs − bend deductions (45° 1d, 90° 2d, 135° 3d, 180° 4d); links 2(A+B)+20d. Net weights are without waste; the cutting plan packs all bars into 12 m stock bars (bars over 12 m spliced with 40Ø laps). Tap ✎ to correct a shape.</div>';
            return html;
        },

        /** Edit a bar's shape, legs and numbers in the BBS (stored on the take-off row). */
        async editBbs(idx) {
            const r = this.res.rows[idx], B = global.Bbs;
            const it = (this.bbs && this.bbs.items.find(x => x.idx === idx)) || null;
            if (!r || !it) return;
            const legs = it.legs.slice();
            const v = await UI().form({
                title: 'Edit bar ' + it.mark, message: (r.src[0] ? r.src[0].t : '') + ' · ' + r.member, okText: 'Save',
                fields: [
                    { key: 'code', label: 'Shape code', type: 'select', value: it.code, options: Object.keys(B.SHAPES).filter(k => k !== '99' || it.code === '99').map(k => ({ value: k, label: k + ' – ' + B.SHAPES[k] })) },
                    { key: 'A', label: 'A (mm) – 0 removes a leg', type: 'number', value: legs[0] || '' },
                    { key: 'B', label: 'B (mm)', type: 'number', value: legs[1] || '' },
                    { key: 'C', label: 'C (mm)', type: 'number', value: legs[2] || '' },
                    { key: 'D', label: 'D (mm)', type: 'number', value: legs[3] || '' },
                    { key: 'E', label: 'E (mm)', type: 'number', value: legs[4] || '' },
                    { key: 'd', label: 'Diameter (mm)', type: 'number', value: r.d },
                    { key: 'members', label: 'Number of members', type: 'number', value: r.members },
                    { key: 'n', label: 'Bars per member', type: 'number', value: r.n },
                    { key: 'cut', label: 'Cut length (mm) – leave empty to work it out from the shape (now ' + Math.round(r.len * 1000) + ')', type: 'number', value: '' },
                    { key: 'reset', label: 'Shape', type: 'checkbox', value: false, checkLabel: 'Go back to the shape read from the drawing' }
                ]
            });
            if (!v) return;
            if (v.reset) delete r.bbs;
            else {
                const n = B.LEGS[v.code] || 1;
                const lg = ['A', 'B', 'C', 'D', 'E'].slice(0, n).map(k => (+v[k] || 0) / 1000).filter((x, i) => x > 0 || i === 0);
                r.bbs = { code: v.code, legs: lg };
            }
            Object.assign(r, { d: +v.d || r.d, members: +v.members || r.members, n: +v.n || r.n });
            if (v.cut === '' || v.cut === null || !(+v.cut > 0)) { const sh = r.bbs || { code: it.code, legs: it.legs.map(x => x / 1000) }; r.len = +B.shapeCut(sh.code, sh.legs, B.geomFor(sh.code, sh.legs), r.d).toFixed(3); }
            else r.len = +v.cut / 1000;
            r.note = (r.note ? r.note.replace(/ · edited$/, '') + ' · ' : '') + 'edited';
            global.Takeoff.recalc(this.res);
            this.render();
        },

        /** Put the schedule into the drawing as row blocks with attributes (editable, self-calculating). */
        async insertBbs() {
            const B = global.Bbs, eng = this.engine, tools = global.cadTools;
            if (!B || !tools) return;
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            const d = eng.drawing, lays = eng.layoutList();
            const spaces = [{ value: 'model', label: 'Model space' }].concat(lays.map(l => ({ value: l.space, label: 'Layout: ' + l.name })));
            const o = this.res.bbsOpts || {};
            const v = await UI().form({
                title: 'Insert BBS in the drawing',
                message: 'Each bar mark becomes a block with attributes. Double-tap a row to change Ø, shape, legs or numbers – total, length, weight, sketch, subtotals and the Ø summary update by themselves' + (this.res ? ', and so does this take-off while it is open' : '') + '. Saved with the drawing (DXF / DWG), editable in AutoCAD too.' + (o.combine ? ' Combined rows are not linked back to the take-off.' : ''),
                okText: 'Place',
                fields: [
                    { key: 'space', label: 'Place in', type: 'select', value: eng.space === 'model' ? 'model' : eng.space, options: spaces },
                    { key: 'scale', label: 'Scale (for Model space)', type: 'select', value: '50', options: ['1', '10', '20', '25', '50', '100', '200'].map(x => ({ value: x, label: '1:' + x })) },
                    { key: 'rows', label: 'Rows per sheet', type: 'number', value: 40 }
                ]
            });
            if (!v) return;
            const b = B.build(this.res, o);
            const um = global.PlotStyles && global.PlotStyles.unitMM ? (global.PlotStyles.unitMM(d.header && d.header.insunits) || 1) : 1;   // mm per drawing unit
            const scale = (v.space !== 'model' ? 1 : +v.scale || 50) / um;          // drawing units per paper mm
            const per = Math.max(10, +v.rows || 40);
            const sz = B.tableSize(b, per);
            this.close();
            if (eng.space !== v.space) { eng.setSpace(v.space); if (global.cadAfterSpace) global.cadAfterSpace(); }
            tools.bbsPlaceSize = { w: sz.w * scale, h: sz.h * scale };
            tools.onBbsPlace = (p) => {
                const r = B.insertTable(d, b, { x: p.x, y: p.y, space: v.space, scale, rowsPerSheet: per, info: this.info });
                this.res._bbsId = r.id;
                eng.invalidate();
                if (tools.saveState) tools.saveState();
                eng.zoomToBox(r.box.minX, r.box.minY, r.box.maxX, r.box.maxY, 0.05);
                if (UI().toast) UI().toast('BBS inserted (' + sz.sheets + ' sheet' + (sz.sheets > 1 ? 's' : '') + ') – double-tap a row to edit it');
            };
            tools.setTool('BBS_PLACE');
        },

        /** A BBS row was edited in the drawing: carry the change into the open take-off. */
        syncFromTable(out) {
            const res = this.res;
            if (!res || res._bbsId !== out.id || out.idx === null || out.idx === undefined) return;
            const r = res.rows[out.idx];
            if (!r) return;
            if (out.d) r.d = out.d;
            if (out.nmem) r.members = out.nmem;
            if (out.nper) r.n = out.nper;
            if (out.cut) r.len = out.cut;
            if (out.legs && out.legs.length) r.bbs = { code: out.code, legs: out.legs };
            r.note = (r.note ? r.note.replace(/ · edited in drawing$/, '') + ' · ' : '') + 'edited in drawing';
            global.Takeoff.recalc(res);
            if (this.el && this.el.classList.contains('open')) this.render();
        },

        async exportBbsPdf() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building BBS PDF…');
            await new Promise(r => setTimeout(r, 30));
            try { const b = global.Bbs.build(this.res, this.res.bbsOpts || {}); saveFile(fileBase(this.info.project) + ' - bar bending schedule.pdf', 'application/pdf', global.Bbs.pdf(b, this.info)); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },

        tab_concrete(res) {
            if (!res.conc.length) return '<div class="to-empty">No members with sizes found. Footing sizes are read from titles or numbers beside the footing detail; beam sizes from titles like (25X30).</div>';
            const kinds = ['footing', 'foundation column', 'grade beam', 'column', 'beam'];
            return kinds.map(k => {
                const list = res.conc.map((c, i) => [c, i]).filter(([c]) => c.kind === k);
                if (!list.length) return '';
                const tv = list.reduce((s, [c]) => s + c.vol, 0);
                return `<h4>${k[0].toUpperCase() + k.slice(1)}s <small>${f2(tv)} m³</small></h4><table class="to-tbl rows"><tr><th>Member</th><th>No.</th><th>L</th><th>B</th><th>H</th><th>m³</th><th></th></tr>
                    ${list.map(([c, i]) => `<tr data-conc="${i}" class="${c.vol ? '' : 'bad'}"><td>${esc(c.name.slice(0, 26))}</td><td>${c.n}</td><td>${f2(c.dims[0])}</td><td>${f2(c.dims[1])}</td><td>${f2(c.dims[2])}</td><td>${f2(c.vol)}</td><td><button class="to-ed" data-cedit="${i}">${UI().icon('properties', 14)}</button></td></tr>`).join('')}</table>`;
            }).join('');
        },

        tab_boq(res) {
            return `<table class="to-tbl boq"><tr><th>Item</th><th>Description</th><th>Unit</th><th>Qty</th></tr>${res.boq.map((it, i) => it.head
                ? `<tr class="head"><td colspan="4">${esc(it.head)}</td></tr>`
                : `<tr data-boq="${i}" class="${it.unit && it.qty === null ? 'bad' : ''}"><td>${esc(it.no)}</td><td>${esc(it.desc)}${it.note && it.qty === null ? ' <i>(' + esc(it.note) + ')</i>' : ''}</td><td>${esc(it.unit)}</td><td>${it.unit ? (it.qty === null ? '<b>enter</b>' : f2(it.qty)) : ''}</td></tr>`).join('')}</table>
                <div class="to-note">Tap a quantity to change it. Rates and amounts are filled in the Excel file (Amount = Qty × Rate).</div>`;
        },

        tab_check(res) {
            const off = res.offSheet || [];
            const offKg = off.filter(o => !o.added).reduce((a, o) => a + (o.kg || 0), 0);
            const offHtml = off.length ? `<div class="to-off"><div class="to-off-h">${UI().icon('layers', 16)}<b>${res.offKind === 'model' ? 'Model-space details not in your selection' : 'Not on any layout sheet'}: ${off.length} detail${off.length > 1 ? 's' : ''}${offKg ? ', about ' + (offKg / 1000).toFixed(1) + ' t of steel' : ''}</b></div><div class="to-note">${res.offKind === 'model' ? 'Details with bar labels that you did not select. Add any that belong to this building.' : 'These details are drawn in Model space but no sheet shows them – extra details, older versions, or details forgotten on the plot. Check each one; add it only if it is part of the issued design.'}</div>` +
                off.map((o, i) => `<div class="to-issue${o.added ? ' done' : ''}"><span data-off="${i}">${esc(o.title)}<br><i>${o.n} bar labels · Ø${o.dia.join(', Ø')}${o.kg ? ' · ≈ ' + Math.round(o.kg).toLocaleString() + ' kg' : ''}</i></span><small data-off="${i}">show</small>${o.added ? '<small>added</small>' : `<small data-offadd="${i}">add</small>`}</div>`).join('') + '</div>' : '';
            const items = res.issues.map((x, i) => `<div class="to-issue" ${x.src ? `data-issue="${i}"` : ''}>${UI().icon('info', 16)}<span>${esc(x.msg)}</span>${x.src ? '<small>show</small>' : ''}</div>`);
            res.boq.forEach((it, i) => { if (!it.head && it.unit && it.qty === null) items.push(`<div class="to-issue" data-boq="${i}">${UI().icon('properties', 16)}<span>${esc(it.desc)} – ${esc(it.note || 'enter quantity')}</span><small>enter</small></div>`); });
            return offHtml + (items.join('') || (offHtml ? '' : '<div class="to-empty">Nothing to check.</div>'));
        },

        // ── Interaction ────────────────────────────────────────────────
        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-edit],[data-cedit],[data-row],[data-conc],[data-boq],[data-issue],[data-off],[data-offadd],[data-bbsedit]');
            if (!t) return;
            const res = this.res;
            if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); return; }
            if (t.dataset.act === 'project') { this.close(); return ProjectUI.open('review'); }
            if (t.dataset.act === 'close') return this.close();
            if (t.dataset.act === 'redo') { this.close(); return this.start(this.engine); }
            if (t.dataset.act === 'xlsx') return this.exportXlsx();
            if (t.dataset.act === 'csv') return this.exportCsv();
            if (t.dataset.act === 'bbspdf') return this.exportBbsPdf();
            if (t.dataset.act === 'bbsins') return this.insertBbs();
            if (t.dataset.edit !== undefined) { e.stopPropagation(); return this.editRow(+t.dataset.edit); }
            if (t.dataset.cedit !== undefined) { e.stopPropagation(); return this.editConc(+t.dataset.cedit); }
            if (t.dataset.boq !== undefined) return this.editBoq(+t.dataset.boq);
            if (t.dataset.row !== undefined) return this.show(res.rows[+t.dataset.row].src[0]);
            if (t.dataset.conc !== undefined) return this.show(res.conc[+t.dataset.conc].src);
            if (t.dataset.issue !== undefined) return this.show(res.issues[+t.dataset.issue].src);
            if (t.dataset.offadd !== undefined) return this.addOff(+t.dataset.offadd);
            if (t.dataset.bbsedit !== undefined) { e.stopPropagation(); return this.editBbs(+t.dataset.bbsedit); }
            if (t.dataset.off !== undefined) return this.show(res.offSheet[+t.dataset.off].src);
        },

        /** Measure an off-sheet detail and add it to the take-off (rows marked "off-sheet"). */
        addOff(i) {
            const res = this.res, o = res.offSheet && res.offSheet[i];
            if (!o || o.added) return;
            const add = global.Takeoff.analyse(this.engine.drawing, { mode: 'window', space: 'model', rect: o.rect }, this.opts);
            const key = r => r.src[0].t + '|' + Math.round(r.src[0].x) + '|' + Math.round(r.src[0].y) + '|' + r.d;
            const have = new Set(res.rows.map(key));
            for (const r of add.rows) if (!have.has(key(r))) { r.member = r.member + ' (off-sheet)'; r.note = (r.note ? r.note + ' · ' : '') + 'added from Model space'; res.rows.push(r); }
            for (const c of add.conc) { c.name = c.name + ' (off-sheet)'; res.conc.push(c); }
            for (const x of add.issues) if (x.src && !res.issues.some(j => j.msg === x.msg)) res.issues.push(x);
            o.added = true;
            global.Takeoff.recalc(res);
            this.render();
            UI().toast && UI().toast('Added: ' + o.title);
        },

        async editRow(i) {
            const r = this.res.rows[i];
            const v = await UI().form({ title: 'Edit bar row', message: r.src[0].t, okText: 'Save', fields: [
                { key: 'd', label: 'Diameter (mm)', type: 'number', value: r.d },
                { key: 'n', label: 'Number of bars', type: 'number', value: r.n },
                { key: 'members', label: 'Number of members (×)', type: 'number', value: r.members },
                { key: 'len', label: 'Length of one bar (m)', type: 'number', value: r.len === null ? '' : +r.len.toFixed(3) },
                { key: 'del', label: 'Remove this row', type: 'checkbox', value: false, checkLabel: 'Not a quantity (remove)' }] });
            if (!v) return;
            if (v.del) this.res.rows.splice(i, 1);
            else Object.assign(r, { d: +v.d || r.d, n: +v.n || 0, members: +v.members || 0, len: v.len === '' || v.len === null ? null : +v.len, note: (r.note ? r.note + ' · ' : '') + 'edited' });
            global.Takeoff.recalc(this.res); this.render();
        },
        async editConc(i) {
            const c = this.res.conc[i];
            const v = await UI().form({ title: 'Edit ' + c.kind, message: c.name, okText: 'Save', fields: [
                { key: 'n', label: 'Number', type: 'number', value: c.n },
                { key: 'L', label: c.kind === 'footing' ? 'Length (m)' : /column/.test(c.kind) ? 'Height (m)' : 'Length (m)', type: 'number', value: c.dims[0] === null ? '' : +(+c.dims[0]).toFixed(3) },
                { key: 'B', label: 'Width (m)', type: 'number', value: c.dims[1] === null ? '' : +(+c.dims[1]).toFixed(3) },
                { key: 'H', label: c.kind === 'footing' ? 'Depth (m)' : 'Depth / height of section (m)', type: 'number', value: c.dims[2] === null ? '' : +(+c.dims[2]).toFixed(3) }] });
            if (!v) return;
            c.n = +v.n || 0; c.dims = [+v.L || null, +v.B || null, +v.H || null]; c.note = (c.note ? c.note + ' · ' : '') + 'edited';
            global.Takeoff.recalc(this.res); this.render();
        },
        async editBoq(i) {
            const it = this.res.boq[i];
            if (!it || it.head || !it.unit) return;
            const v = await UI().form({ title: 'Quantity', message: it.desc, okText: 'Save', fields: [{ key: 'q', label: 'Quantity (' + it.unit + ')', type: 'number', value: it.qty === null ? '' : it.qty }] });
            if (!v) return;
            it.qty = v.q === '' ? null : +v.q; it.userQty = it.qty;
            this.render();
        },

        /** Close the panel, go to the label's space and zoom to it; a floating button returns. */
        show(src) {
            if (!src) return;
            const eng = this.engine;
            const sp = src.frame || 'model';
            if (eng.space !== sp) { eng.setSpace(sp); if (global.cadAfterSpace) global.cadAfterSpace(); }
            const r = Math.max(src.h || 2.5, 1) * 25;
            eng.zoomToBox(src.x - r, src.y - r * 0.6, src.x + r, src.y + r * 0.6, 0.05);
            eng.selectedEntities.clear();
            if (src.ent && src.ent.id) eng.selectedEntities.add(src.ent.id);
            if (global.cadTools) global.cadTools.measureOverlay = { type: 'multi', pts: [{ x: src.x, y: src.y }], lines: [], label: 'label', labelAt: { x: src.x, y: src.y + (src.h || 2.5) * 2 } };
            eng.render();
            this.el.classList.remove('open');
            this.showReturn(true);
        },
        showReturn(on) {
            let b = document.getElementById('to-return');
            if (on && !b) {
                b = document.createElement('button'); b.id = 'to-return'; b.className = 'to-return';
                b.innerHTML = UI().icon('list', 16) + '<span>Back to take-off</span>';
                b.addEventListener('click', () => { if (global.cadTools) global.cadTools.measureOverlay = null; this.engine.selectedEntities.clear(); this.engine.render(); this.open(); this.showReturn(false); });
                document.body.appendChild(b);
            } else if (!on && b) b.remove();
        },

        async exportXlsx() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building Excel file…');
            await new Promise(r => setTimeout(r, 30));
            try { saveFile(fileBase(this.info.project) + ' - takeoff.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', global.Takeoff.toWorkbook(this.res, this.info)); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },
        exportCsv() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            saveFile(fileBase(this.info.project) + ' - bar schedule.csv', 'text/csv', new TextEncoder().encode('﻿' + global.Takeoff.toCsv(this.res)));
        }
    };

    function saveFile(name, mime, bytes) {
        const B = global.AndroidBridge;
        if (B && B.saveFile) {
            let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            B.saveFile(name, mime, btoa(s)); return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }
    const fileBase = s => String(s || 'Drawing').replace(/\.(dwg|dxf)$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Drawing';
    function projectName(engine) { const n = document.getElementById('file-name'); return (n && n.textContent) || 'Drawing'; }
    function findOwner(d) {
        for (const e of d.entities) { if ((e.type === 'TEXT' || e.type === 'MTEXT') && e.text && /^(ATO|W\/RO|W\/T|MR\.?|MRS\.?|DR\.?)\s+[A-Z]/i.test(e.text.trim()) && e.text.length < 50) return e.text.trim(); }
        return '';
    }

    global.TakeoffUI = TakeoffUI;
})(window);
