/**
 * Project BOQ screen – one tap from a set of drawings to a priced, checkable bill.
 *
 *   quick()   pick the AR / ST / SN / EL files → a project is made, every drawing is recognised,
 *             all take-offs run, the bill is compiled and priced from the rate library.
 *   start()   the same for the open project (or the open drawing) – no questions asked.
 *
 * Tabs: Summary · BOQ (quantity, rate, amount; tap = edit, pin = show on the drawing) · Review (lines
 * that rest on an assumption or an unconfirmed symbol, symbols to name once) · Floors (one floor list
 * for all trades) · Drawings (what was used, add / replace with a new revision) · Changes (change BOQ
 * against an earlier build). Exports: Excel workbook (cover, summaries, bill, take-off sheets), PDF.
 * Edits, checks, rates and builds are kept in the project.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const F = () => global.FullBoq, PB = () => global.ProjectBoq, RL = () => global.RateLib, M = () => global.MepTakeoff;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const f2 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const f0 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : Math.round(+v).toLocaleString();
    const tick = () => new Promise(res => setTimeout(res, 40));
    const ls = (k, d) => { try { return JSON.parse(localStorage.getItem(k) || 'null') || d; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* ignore */ } };
    const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const LV = { ok: 'Measured', check: 'Check', low: 'Confirm' };

    const FullBoqUI = {
        full: null, el: null, engine: null, tab: 'summary', info: null, mem: null, filter: 'open',

        // ── project data ──
        proj() { const P = global.ProjectUI; return P && P.project ? P.project : null; },
        /** { choice, roof, state: {over, checked, rates, vat, cont}, snaps: [], info: {location} } – in the project when there is one */
        data() {
            const p = this.proj();
            const blank = () => ({ choice: {}, roof: 'auto', state: { over: {}, checked: {}, rates: {}, vat: 15, cont: 0 }, snaps: [], info: {} });
            if (p) { if (!p.boq || !p.boq.state) p.boq = blank(); return p.boq; }
            return this.mem || (this.mem = blank());
        },
        async save(action) {
            const P = global.ProjectUI, p = this.proj(); if (!p) return;
            try { if (action) global.ProjectCore.audit(p, action, 'Project BOQ'); await P.persist(); } catch (e) { console.error(e); UI().toast('Could not save the project: ' + (e.message || e)); }
        },
        drawings() {
            const P = global.ProjectUI, list = [];
            const eng = this.engine, cur = eng && eng.drawing, started = !P || !P.app || P.app.started();
            const curName = (document.getElementById('file-name') || {}).textContent || 'Open drawing';
            if (P && P.project) for (const d of P.project.drawings) { const live = P.document && P.document.id === d.id && cur && started; list.push({ id: d.id, name: d.name, drawing: live ? cur : d.drawing, cls: live ? null : d._cls, doc: d }); }
            if (started && cur && cur.entities && cur.entities.length && !(P && P.document) && !list.some(x => x.drawing === cur)) list.unshift({ id: 'current', name: curName, drawing: cur });
            return list;
        },

        // ── entry points ──
        /** One click from the start screen: pick the drawings of a building, get its BOQ. */
        async quick() {
            const P = global.ProjectUI, C = global.ProjectCore;
            if (!P || !P.app || !P.app.pickFiles) return UI().toast('Projects are not available');
            this.engine = P.app.engine;
            const files = await P.app.pickFiles('.dwg,.dxf', true);
            if (!files.length) return;
            const names = files.map(f => f.name.replace(/\.(dwg|dxf)$/i, ''));
            let name = names[0];
            if (names.length > 1) { let i = 0; while (i < name.length && names.every(n => n[i] && n[i].toLowerCase() === name[i].toLowerCase())) i++; const common = name.slice(0, i).replace(/[\s\-_.+]+$/, '').trim(); name = common.length >= 3 ? common : name.replace(/\b(AR|ST|SN|EL|ELE)\b/gi, '').replace(/\s+/g, ' ').trim() || name; }
            try {
                await P.saveCurrent();
                P.project = C.create(name); P.project.company = 'Ethio Builders S.C'; P.document = null;
                const n = await this.addFiles(files);
                if (!n) return;
                await this.run();
            } catch (e) { console.error(e); UI().loading(false); UI().alert('Project BOQ', '<p>' + esc(e.message || e) + '</p>'); }
        },
        /** Decode files and add them to the project (never shows them in the viewer). Returns how many were added. */
        async addFiles(files, replace) {
            const P = global.ProjectUI, C = global.ProjectCore, bad = []; let n = 0;
            for (const f of files) {
                UI().loading(true, 'Reading ' + f.name + '…'); await tick();
                try {
                    const r = await P.app.decodeFile(f);
                    if (replace) {
                        const d = replace;
                        d.revisions.push({ id: C.uid(), name: 'Before ' + f.name, at: new Date().toISOString(), drawing: d.drawing, takeoff: d.takeoff || null, rates: {}, estimate: C.copy(P.project.estimate) });
                        d.revisions = d.revisions.slice(-3);
                        d.drawing = r.drawing; d.type = r.type; d.takeoff = null; d._cls = null; d.file = f.name;
                        if (P.document === d) { P.loading = true; try { P.app.load(C.copy(d.drawing), d.name, d.type); } finally { P.loading = false; } }
                    } else P.project.drawings.push({ id: C.uid(), name: f.name, type: r.type, drawing: r.drawing, revisions: [] });
                    n++;
                } catch (e) { console.error(e); if (e && e.message === 'CANCELLED') break; bad.push(f.name + ' – ' + (e.message || e)); }
            }
            UI().loading(true, 'Saving the project…'); await tick();
            await this.save(replace ? 'Replace drawing with a new revision' : 'Add ' + n + ' drawing(s)');
            UI().loading(false);
            if (bad.length) await UI().alert('Some files could not be read', '<p>' + bad.map(esc).join('<br>') + '</p>');
            return n;
        },
        /** Ribbon / menu: build for the open project or drawing straight away. */
        async start(engine) {
            this.engine = engine || this.engine || (global.ProjectUI && global.ProjectUI.app && global.ProjectUI.app.engine);
            if (!this.drawings().length) return this.quick();
            return this.run();
        },

        async run() {
            const list = this.drawings();
            if (!list.length) return UI().alert('Project BOQ', '<p>Add the drawings of the building first.</p>');
            const D = this.data(), T = F().TRADES, p = this.proj();
            const ctx = { errors: [], maps: { sn: ls('fc.mep.map.sn', {}), el: ls('fc.mep.map.el', {}) }, sigs: { sn: ls('fc.mep.sig.sn', {}), el: ls('fc.mep.sig.el', {}) } };
            try {
                UI().loading(true, 'Recognising ' + list.length + ' drawing(s)…'); await tick();
                for (const x of list) { if (!x.cls) x.cls = PB().classify(x.drawing, x.name); if (x.doc) Object.defineProperty(x.doc, '_cls', { value: x.cls, enumerable: false, writable: true, configurable: true }); }
                const src = {};
                for (const tr of PB().TR) { UI().loading(true, T[tr] + ' take-off…'); await tick(); src[tr] = PB().assignOne(tr, list, D.choice, ctx); }
                UI().loading(true, 'Compiling the bill…'); await tick();
                const full = F().build(src, D.roof && D.roof !== 'auto' ? { roof: D.roof, roofSet: true } : {});
                full.issues.unshift(...ctx.errors);
                full.floorReg = PB().floors(src);
                full.list = list.map(x => ({ id: x.id, name: x.name, cls: x.cls }));
                full.missed = {}; for (const tr of PB().TR) if (!src[tr]) { const m = list.find(x => x.cls && x.cls.best === tr); if (m) full.missed[tr] = m.name; }
                PB().annotate(full);
                this.full = full;
                this.reprice();
                this.info = { project: p ? p.name : ((document.getElementById('file-name') || {}).textContent || 'Building').replace(/\.(dwg|dxf)$/i, ''), company: (p && p.company) || 'Ethio Builders S.C', client: (p && p.client) || '', location: D.info.location || '' };
                // keep this build to compare later builds against
                const snap = PB().snapshot(full, 'Build ' + new Date().toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }));
                const last = D.snaps[D.snaps.length - 1];
                if (!PB().sameSnap(last, snap)) { D.snaps.push(snap); const keep = D.snaps.filter(s => s.pinned), rest = D.snaps.filter(s => !s.pinned).slice(-8); D.snaps = D.snaps.filter(s => keep.includes(s) || rest.includes(s)); }
                await this.save('Build BOQ');
            } catch (e) { console.error(e); UI().loading(false); return UI().alert('Project BOQ failed', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            this.tab = 'summary';
            this.open();
        },
        reprice() { const D = this.data(); PB().applyState(this.full, D.state); return PB().price(this.full, D.state); },

        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'full-boq-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', (e) => this.onClick(e).catch(err => { console.error(err); UI().loading(false); UI().toast(err.message || String(err)); }));
                el.addEventListener('change', (e) => { const s = e.target.closest('[data-choice]'); if (s) { if (s.dataset.choice === '__roof') this.data().roof = s.value; else this.data().choice[s.dataset.choice] = s.value; this.dirtyChoice = true; this.keepScroll = true; this.render(); } const b = e.target.closest('[data-base]'); if (b) { this.base = b.value; this.render(); } });
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.showReturn(false);
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },

        review() { return PB().reviewList(this.full); },
        render() {
            const I = (n, s) => UI().icon(n, s || 18), full = this.full, rv = this.review(), open = rv.filter(r => !r.checked).length + PB().unknownSymbols(full).length;
            const D = this.data();
            const tabs = [['summary', 'Summary'], ['boq', 'BOQ'], ['review', 'Review' + (open ? ' (' + open + ')' : '')], ['floors', 'Floors'], ['drawings', 'Drawings'], ['changes', 'Changes']];
            const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Project BOQ</b><small>${esc(this.info.project)}${this.proj() ? ' · saved in the project' : ' · open drawing only'}</small></div>
                    <button class="to-btn" data-act="rebuild">${I('rotate', 16)}<span>Build again</span></button></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab](full, D).replace(/<table/g, '<div class="to-x"><table').replace(/<\/table>/g, '</table></div>')}</div>
                <div class="to-foot"><button class="to-btn" data-act="rates">${I('list', 16)}<span>Rates</span></button><button class="to-btn" data-act="pdf">${I('pdf', 16)}<span>PDF</span></button><button class="to-btn primary" data-act="xlsx">${I('file', 16)}<span>Excel</span></button></div>`;
            if (this.keepScroll) { const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc; this.keepScroll = false; }
        },

        // ── tabs ──
        tab_summary(full) {
            const T = F().TRADES, t = full.totals, rv = this.review(), open = rv.filter(r => !r.checked).length, unk = PB().unknownSymbols(full).length;
            const src = PB().TR.map(tr => { const s = full.src[tr]; return `<tr class="${s ? '' : 'bad'}"><td>${T[tr]}</td><td>${s ? esc(s.name) + '<small class="to-sub">' + esc(s.how || '') + '</small>' : (full.missed || {})[tr] ? '<b>could not be read</b><small class="to-sub">' + esc(full.missed[tr]) + ' – open it and run its own take-off to see why</small>' : '<b>no drawing</b>'}</td><td>${s ? esc(F().summaryOf(tr, s.res)) : ''}</td></tr>`; }).join('');
            const items = code => full.boq.filter(b => b.code === code && b.unit).length;
            const secs = full.sections.map(s => `<tr><td>${esc(s.zone)}.${esc(s.code.slice(1))}</td><td>${esc(s.name)}</td><td>${items(s.code)}</td><td class="num">${t.sec[s.code] ? f0(t.sec[s.code]) : '–'}</td></tr>`).join('');
            const a = full.areas, st = full.site;
            return `<div class="to-cards">
                    <div class="to-card"><small>Grand total incl. VAT</small><b>${t.priced ? f0(t.total) : '–'}</b><span>${t.priced ? 'ETB · ' + t.priced + ' of ' + t.n + ' items priced' : 'no rates yet – tap Rates'}</span></div>
                    <div class="to-card"><small>BOQ items</small><b>${t.n}</b><span>${full.sections.length} sections · ${full.boq.filter(b => b.key && b.qty === null).length} to enter</span></div>
                    <div class="to-card"><small>Building</small><b>${a.groundArea ? f2(a.groundArea) + ' m²' : '–'}</b><span>ground floor · ${a.floors || 0} floor(s)</span></div>
                    <div class="to-card ${open + unk ? 'warn' : ''}"><small>To review</small><b>${open + unk}</b><span>${rv.length - open} of ${rv.length} lines checked</span></div></div>
                <h4>Drawings used</h4><table class="to-tbl"><tr><th>Trade</th><th>Drawing</th><th>Read</th></tr>${src}</table>
                <h4>Main summary</h4><table class="to-tbl sum"><tr><th>No</th><th>Section</th><th>Items</th><th>Amount</th></tr>${secs}
                    <tr class="tot"><td></td><td>Total before VAT</td><td></td><td class="num">${f0(t.direct + t.cont)}</td></tr><tr><td></td><td>VAT ${t.vatPct} %${t.contPct ? ' (after ' + t.contPct + ' % contingency)' : ''}</td><td></td><td class="num">${f0(t.vat)}</td></tr><tr class="tot"><td></td><td>Grand total</td><td></td><td class="num">${f0(t.total)}</td></tr></table>
                <div class="to-note">Site: ${st ? (st.plot ? 'plot ' + f2(st.plot) + ' m²' : st.boundary && !st.boundary.rough ? 'plot outline ' + f2(st.boundary.area) + ' m² / ' + f2(st.boundary.per) + ' m' : 'plot not found') + (st.from ? ' (' + esc(st.from) + ')' : '') : 'no site plan'} · roof: ${esc(full.opts.roof)} · mechanical: ${full.mech.lifts ? full.mech.lifts + ' lift(s), ' : ''}${full.mech.fe || 0} extinguisher marks${full.mech.pumps ? ', pumps' : ''}${full.mech.gen ? ', generator' : ''}.</div>
                <div style="margin-top:12px"><button class="to-btn" data-act="details">Project details, VAT and contingency</button></div>`;
        },

        tab_boq(full) {
            const I = UI().icon('locate', 15);
            return `<table class="to-tbl boq6"><tr><th>Item</th><th>Description</th><th>Unit</th><th>Qty</th><th>Rate</th><th>Amount</th><th></th></tr>${full.boq.map((it, i) => it.head
                ? `<tr class="head"><td colspan="7">${esc(it.head)}</td></tr>`
                : it.sub ? `<tr class="sub"><td></td><td colspan="6"><i>${esc(it.desc)}</i></td></tr>`
                    : !it.key ? `<tr><td>${esc(it.no)}</td><td colspan="6">${esc(it.desc)}</td></tr>`
                        : `<tr data-boq="${i}" class="${it.qty === null ? 'bad' : ''}"><td>${esc(it.no)}</td><td><span class="fb-dot ${it.checked ? 'ok' : it.conf.lv}"></span>${esc(it.desc)}${it.note ? '<small class="to-sub">' + esc(it.note) + '</small>' : ''}</td><td>${esc(it.unit)}</td>
                            <td class="num">${it.qty === null || it.qty === undefined ? '<b>enter</b>' : f2(it.qty)}${it.userQty ? '*' : ''}</td><td class="num">${it.rate === null ? '<span class="fb-none">set</span>' : f2(it.rate) + (it.rateHow === 'similar' ? '<span class="fb-sim" title="rate of a similar item">≈</span>' : '')}</td><td class="num">${it.amount === null ? '' : f0(it.amount)}</td><td><button class="to-mini" data-loc="${i}" aria-label="Show on the drawing">${I}</button></td></tr>`).join('')}</table>
                <div class="to-note">Tap a line to change its quantity or rate. The pin shows where it was measured. <span class="fb-dot ok"></span> measured · <span class="fb-dot check"></span> check · <span class="fb-dot low"></span> confirm · * quantity entered by you · ≈ rate taken from a similar item in your rate library.</div>`;
        },

        tab_review(full) {
            const I = UI().icon('locate', 15), all = this.review(), unk = PB().unknownSymbols(full), cats = tr => tr === 'el' ? M().EL_CATS : M().SN_CATS;
            const list = this.filter === 'open' ? all.filter(r => !r.checked) : all;
            const done = all.filter(r => r.checked).length;
            const sym = unk.length ? `<h4>Symbols to name (${unk.length})</h4><table class="to-tbl">${unk.map((u, i) => `<tr><td><b>${esc(u.key)}</b><small class="to-sub">${F().TRADES[u.tr]} · layer ${esc(u.layer)} · ${u.n} on the plans</small></td><td style="white-space:nowrap"><button class="to-mini" data-usym="${i}">${I}</button> <button class="to-mini" data-teach="${i}">Name it</button></td></tr>`).join('')}</table><div class="to-note">A symbol you name is remembered – by its block name and by its shape – for every later drawing.</div>` : '';
            const rows = list.map(r => { const i = full.boq.indexOf(r); return `<tr class="${r.checked ? 'off2' : ''}"><td><span class="fb-lv ${r.conf.lv}">${LV[r.conf.lv]}</span></td><td data-boq="${i}"><b>${esc(r.no || '')}</b> ${esc(r.desc)}<small class="to-sub">${esc(r.conf.why)}</small></td><td class="num">${r.qty === null ? '<b>enter</b>' : f2(r.qty)} ${esc(r.unit)}</td><td style="white-space:nowrap"><button class="to-mini" data-loc="${i}">${I}</button> <button class="to-mini" data-ok="${i}">${r.checked ? 'Undo' : 'OK'}</button></td></tr>`; }).join('');
            const gen = full.issues.length ? `<h4>General notes</h4><table class="to-tbl">${full.issues.map(t => `<tr><td>${esc(t)}</td></tr>`).join('')}</table>` : '';
            return `<div class="fb-bar"><div class="fb-prog"><i style="width:${all.length ? Math.round(done / all.length * 100) : 100}%"></i></div><span>${done} of ${all.length} checked</span>
                    <button class="to-mini" data-act="filter">${this.filter === 'open' ? 'Show all' : 'Show open only'}</button>${list.some(r => !r.checked && r.conf.lv === 'check') ? '<button class="to-mini" data-act="okall">OK all “Check”</button>' : ''}</div>
                ${sym}<h4>Lines to review</h4>${rows ? `<table class="to-tbl">${rows}</table>` : '<div class="to-empty">Nothing left to review</div>'}
                <div class="to-note"><b>Confirm</b>: not measured, or counted from symbols recognised only by shape or layer. <b>Check</b>: rests on an assumption written under the line. Everything else was measured directly on the drawings.</div>${gen}`;
        },

        tab_floors(full) {
            const fr = full.floorReg, cell = a => a.length ? a.map(esc).join('<br>') : '<span class="fb-none">–</span>';
            const have = tr => full.src[tr] && full.src[tr].res;
            const rows = fr.rows.map(r => `<tr><td><b>${esc(r.name)}</b></td><td>${have('ar') ? cell(r.ar) : ''}</td><td>${have('sn') ? cell(r.sn) : ''}</td><td>${have('el') ? cell(r.el) : ''}</td></tr>`).join('');
            const loose = fr.loose.length ? `<h4>Plans without a floor in the title</h4><table class="to-tbl">${fr.loose.map(l => `<tr><td>${F().TRADES[l.tr]}</td><td>${esc(l.title)}</td><td>× ${l.floors}</td></tr>`).join('')}</table>` : '';
            const iss = fr.issues.length ? `<h4>To check</h4><table class="to-tbl">${fr.issues.map(i => `<tr class="bad"><td>${esc(i.t)}</td></tr>`).join('')}</table>` : '<div class="to-note">The floors named on the plans of the different trades agree.</div>';
            return `${rows ? `<table class="to-tbl"><tr><th>Floor</th><th>Architectural</th><th>Sanitary</th><th>Electrical</th></tr>${rows}</table>` : '<div class="to-empty">No floor names were found in the plan titles</div>'}${loose}${iss}
                <div class="to-note">Floors counted: architectural ${fr.total.ar || '–'}, sanitary ${fr.total.sn || '–'}, electrical ${fr.total.el || '–'}. A floor shown on several plans of one trade (lighting and socket plans, water and waste plans) is counted once.</div>`;
        },

        tab_drawings(full, D) {
            const T = F().TRADES, P = global.ProjectUI, p = this.proj(), list = this.drawings();
            const opts = tr => [['auto', 'Find automatically']].concat(list.map(x => [x.id, x.name])).concat([['none', 'Not available']]).map(([v, l]) => `<option value="${esc(v)}" ${(D.choice[tr] || 'auto') === v ? 'selected' : ''}>${esc(l)}</option>`).join('');
            const used = id => PB().TR.filter(tr => full.src[tr] && full.src[tr].id === id).map(tr => T[tr]).join(', ');
            const rows = list.map(x => { const c = (full.list.find(l => l.id === x.id) || {}).cls || x.cls; return `<tr><td><b>${esc(x.name)}</b><small class="to-sub">${c && c.best ? 'looks like: ' + T[c.best] + ' (' + esc(c.why) + ')' : c && c.other ? esc(c.otherName) + ' drawing (' + esc(c.why) + ') – there is no take-off for this trade, it is not used' : 'not recognised'}${x.doc && x.doc.revisions.length ? ' · ' + x.doc.revisions.length + ' earlier revision(s)' : ''}</small></td><td>${esc(used(x.id) || '—')}</td><td>${x.doc ? `<button class="to-mini" data-replace="${esc(x.id)}">New revision</button>` : ''}</td></tr>`; }).join('');
            return `<table class="to-tbl"><tr><th>Drawing</th><th>Used for</th><th></th></tr>${rows}</table>
                <div class="fb-bar">${p ? '<button class="to-btn" data-act="add">' + UI().icon('plus', 16) + '<span>Add drawings</span></button>' : '<button class="to-btn" data-act="quick">' + UI().icon('plus', 16) + '<span>Pick a set of drawings</span></button>'}</div>
                <h4>Drawing for each trade</h4><div class="fb-choice">${PB().TR.map(tr => `<label><span>${T[tr]}</span><select class="input" data-choice="${tr}">${opts(tr)}</select></label>`).join('')}
                    <label><span>Roof</span><select class="input" data-choice="__roof">${[['auto', 'From the drawings'], ['flat', 'Flat RC roof (waterproofing)'], ['pitched', 'Pitched sheet roof on purlins']].map(([v, l]) => `<option value="${v}" ${(D.roof || 'auto') === v ? 'selected' : ''}>${l}</option>`).join('')}</select></label></div>
                ${this.dirtyChoice ? '<div class="fb-bar"><button class="to-btn primary" data-act="rebuild">Build again with these drawings</button></div>' : ''}
                <div class="to-note">${p ? 'A new revision replaces the drawing in the project (the old one is kept under Project → Revisions). Build again, then open Changes to see what the revision added, removed or changed.' : 'Only the open drawing is used. Pick the AR, ST, SN and EL files together to get the whole building – they are kept as a project.'}</div>`;
        },

        tab_changes(full, D) {
            const snaps = D.snaps, cur = PB().snapshot(full, 'Now');
            if (snaps.length < 1) return '<div class="to-empty">No earlier build to compare with</div>';
            const cand = snaps.filter(s => !PB().sameSnap(s, cur));
            const base = snaps.find(s => s.id === this.base) || cand[cand.length - 1] || snaps[snaps.length - 1];
            const d = this.lastDiff = PB().diff(base, cur);
            const rows = d.rows.map(r => `<tr><td><span class="fb-lv ${r.state === 'Added' ? 'ok' : r.state === 'Removed' ? 'low' : 'check'}">${r.state}</span></td><td>${esc(r.desc)}<small class="to-sub">${esc(PB().secName(r.code))}</small></td><td class="num">${f2(r.before)}</td><td class="num">${f2(r.after)}</td><td class="num">${r.dq > 0 ? '+' : ''}${f2(r.dq)} ${esc(r.unit)}</td><td class="num">${r.cost === null ? '' : (r.cost > 0 ? '+' : '') + f0(r.cost)}</td></tr>`).join('');
            return `<div class="fb-choice"><label><span>Compare the bill now with</span><select class="input" data-base>${snaps.slice().reverse().map(s => `<option value="${esc(s.id)}" ${s === base ? 'selected' : ''}>${esc(s.name)}${s.pinned ? ' ★' : ''}</option>`).join('')}</select></label></div>
                <div class="to-cards"><div class="to-card"><small>Added</small><b>${d.counts.Added}</b><span>new lines</span></div><div class="to-card"><small>Removed</small><b>${d.counts.Removed}</b><span>lines</span></div><div class="to-card"><small>Changed</small><b>${d.counts.Changed}</b><span>quantities</span></div><div class="to-card ${d.cost ? 'warn' : ''}"><small>Net change</small><b>${(d.cost > 0 ? '+' : '') + f0(d.cost)}</b><span>ETB before VAT${d.unpriced ? ' · ' + d.unpriced + ' unpriced' : ''}</span></div></div>
                ${rows ? `<table class="to-tbl"><tr><th></th><th>Item</th><th>Before</th><th>After</th><th>Difference</th><th>Amount</th></tr>${rows}</table>` : '<div class="to-empty">No difference</div>'}
                <div class="fb-bar"><button class="to-btn" data-act="baseline">Keep the bill now as a named baseline</button>${rows ? '<button class="to-btn" data-act="chgxlsx">' + UI().icon('file', 16) + '<span>Change BOQ (Excel)</span></button>' : ''}</div>
                <div class="to-note">Every build is kept (the last 8, and all named baselines). For a drawing revision: Drawings → New revision → Build again, then compare here – the Excel file is the variation bill, valued at the current rates.</div>`;
        },

        // ── actions ──
        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-loc],[data-ok],[data-usym],[data-teach],[data-replace],[data-boq]');
            if (!t) return;
            const full = this.full, D = this.data();
            if (t.dataset.tab) { this.tab = t.dataset.tab; return this.render(); }
            if (t.dataset.loc !== undefined) return this.locate(full.boq[+t.dataset.loc]);
            if (t.dataset.ok !== undefined) { const r = full.boq[+t.dataset.ok]; if (r.checked) delete D.state.checked[r.key]; else D.state.checked[r.key] = true; this.reprice(); this.keepScroll = true; this.render(); return this.save(); }
            if (t.dataset.usym !== undefined) { const u = PB().unknownSymbols(full)[+t.dataset.usym]; return this.showAt({ id: u.id, frame: 'model', pts: u.pts, label: u.key, box: null, tr: u.tr }); }
            if (t.dataset.teach !== undefined) return this.teach(PB().unknownSymbols(full)[+t.dataset.teach]);
            if (t.dataset.replace !== undefined) return this.replace(t.dataset.replace);
            if (t.dataset.boq !== undefined) return this.editLine(+t.dataset.boq);
            const a = t.dataset.act;
            if (a === 'close') return this.close();
            if (a === 'rebuild') { this.dirtyChoice = false; return this.run(); }
            if (a === 'filter') { this.filter = this.filter === 'open' ? 'all' : 'open'; return this.render(); }
            if (a === 'okall') { for (const r of this.review()) if (r.conf.lv === 'check') D.state.checked[r.key] = true; this.reprice(); this.render(); return this.save('Check BOQ lines'); }
            if (a === 'xlsx') return this.exportXlsx();
            if (a === 'pdf') return this.exportPdf();
            if (a === 'rates') return this.ratesDialog();
            if (a === 'details') return this.details();
            if (a === 'quick') { this.close(); return this.quick(); }
            if (a === 'add') { const P = global.ProjectUI; const files = await P.app.pickFiles('.dwg,.dxf', true); if (!files.length) return; if (await this.addFiles(files)) return this.run(); return; }
            if (a === 'baseline') { const name = await UI().prompt('Baseline', 'Name (for example: Tender drawings, Rev A)', 'Baseline ' + (D.snaps.filter(s => s.pinned).length + 1)); if (!name) return; const s = PB().snapshot(full, name); s.pinned = true; D.snaps.push(s); this.base = null; this.render(); return this.save('Save BOQ baseline'); }
            if (a === 'chgxlsx') { if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return; return saveFile(fileBase(this.info.project) + ' - change BOQ.xlsx', XLSX, PB().diffWorkbook(this.lastDiff)); }
        },

        async editLine(i) {
            const it = this.full.boq[i], D = this.data();
            if (!it || !it.key) return;
            const lib = it.rateHow === 'similar' ? 'Rate ' + f2(it.rate) + ' is from a similar library item: “' + it.rateFrom.slice(0, 90) + '”. ' : '';
            const v = await UI().form({
                title: (it.no ? it.no + ' · ' : '') + it.unit, okText: 'Save',
                message: it.desc + '\n' + LV[it.conf.lv] + ': ' + it.conf.why + (it.calc !== null && it.calc !== undefined ? '\nMeasured: ' + f2(it.calc) + ' ' + it.unit : '') + (lib ? '\n' + lib : ''),
                fields: [{ key: 'q', label: 'Quantity (' + it.unit + ') – empty = measured', type: 'text', value: it.userQty ? it.qty : '' },
                    { key: 'r', label: 'Rate per ' + it.unit + ' (ETB) – empty = from the rate library', type: 'text', value: it.rate === null ? '' : it.rate },
                    { key: 'lib', label: 'Rate library', type: 'checkbox', value: true, checkLabel: 'Keep this rate for all my projects' },
                    { key: 'ok', label: 'Review', type: 'checkbox', value: !!it.checked || it.conf.lv === 'ok', checkLabel: 'I have checked this line' }]
            });
            if (!v) return;
            const q = parseFloat(String(v.q || '').replace(/,/g, '')), r = parseFloat(String(v.r || '').replace(/,/g, ''));
            if (isFinite(q) && q >= 0) D.state.over[it.key] = Math.round(q * 100) / 100; else delete D.state.over[it.key];
            const typed = String(v.r || '').trim() !== '' && isFinite(r) && r >= 0, changed = typed && r !== it.rate;
            if (!typed) delete D.state.rates[it.key];
            else if (changed || it.rateHow === 'similar') { if (v.lib) { RL().set(it.rdesc, it.unit, r, this.info.project); delete D.state.rates[it.key]; } else D.state.rates[it.key] = r; }
            if (v.ok && it.conf.lv !== 'ok') D.state.checked[it.key] = true; else if (!v.ok) delete D.state.checked[it.key];
            this.reprice(); this.keepScroll = true; this.render();
            return this.save();
        },

        async teach(u) {
            if (!u) return;
            const cats = u.tr === 'el' ? M().EL_CATS : M().SN_CATS;
            const v = await UI().form({ title: 'Symbol “' + u.key + '”', message: u.n + ' on the ' + F().TRADES[u.tr].toLowerCase() + ' plans · layer ' + u.layer + '. Use the pin first to look at one on the drawing.', okText: 'Save', fields: [{ key: 'c', label: 'What is it?', type: 'select', value: 'IGNORE', options: Object.keys(cats).filter(c => c !== 'UNK').map(c => ({ value: c, label: cats[c] })) }] });
            if (!v) return;
            const map = ls('fc.mep.map.' + u.tr, {}); map[u.key] = v.c; lsSet('fc.mep.map.' + u.tr, map);
            if (u.sig) { const sg = ls('fc.mep.sig.' + u.tr, {}); sg[u.sig] = v.c; lsSet('fc.mep.sig.' + u.tr, sg); }
            const res = this.full.src[u.tr].res; res.userMap = res.userMap || {}; res.userMap[u.key] = v.c;
            UI().loading(true, 'Updating the bill…'); await tick();
            try {
                M().recalc(res);
                const old = this.full, full = F().build(old.src, old.opts.roofSet ? { roof: old.opts.roof, roofSet: true } : {});
                full.issues.unshift(...old.issues.filter(t => /looks like the/.test(t)));
                full.floorReg = PB().floors(full.src); full.list = old.list; full.missed = old.missed; PB().annotate(full); this.full = full; this.reprice();
            } finally { UI().loading(false); }
            this.keepScroll = true; this.render();
            return this.save('Name symbol ' + u.key);
        },

        async replace(id) {
            const P = global.ProjectUI, d = this.proj() && this.proj().drawings.find(x => x.id === id);
            if (!d) return;
            const files = await P.app.pickFiles('.dwg,.dxf', false);
            if (!files.length) return;
            if (!await UI().confirm('New revision of ' + d.name, 'Replace it with “' + files[0].name + '”? The current drawing is kept as an earlier revision, and the bill is built again so you can see the changes.')) return;
            if (await this.addFiles(files, d)) { await this.run(); this.tab = 'changes'; this.render(); }
        },

        async details() {
            const p = this.proj(), D = this.data(), I = this.info;
            const v = await UI().form({
                title: 'Project details', okText: 'Save',
                fields: [{ key: 'name', label: 'Project name', value: I.project }, { key: 'client', label: 'Client / owner', value: I.client || '' }, { key: 'location', label: 'Location', value: I.location || '' }, { key: 'company', label: 'Prepared by', value: I.company || '' },
                    { key: 'cont', label: 'Contingency %', type: 'number', value: D.state.cont || 0 }, { key: 'vat', label: 'VAT %', type: 'number', value: D.state.vat === undefined ? 15 : D.state.vat }]
            });
            if (!v) return;
            Object.assign(I, { project: String(v.name || I.project).trim() || I.project, client: v.client, location: v.location, company: v.company });
            D.info.location = v.location; D.state.cont = Math.max(0, +v.cont || 0); D.state.vat = Math.max(0, isFinite(+v.vat) ? +v.vat : 15);
            if (p) { p.name = I.project; p.client = v.client; p.company = v.company; }
            this.reprice(); this.render();
            return this.save('Project details');
        },

        // ── rate library ──
        async ratesDialog() {
            const t = this.full.totals, n = RL().count();
            const a = await UI().dialog({
                title: 'Rate library',
                body: `<div class="modal-text"><p><b>${n}</b> rate(s) in your library · this bill: <b>${t.priced}</b> of ${t.n} items priced${t.similar ? ' (' + t.similar + ' from a similar item ≈)' : ''}.</p>
                    <p>A rate you enter on a BOQ line is kept here and prices the same item in every later project. To fill the library in one step, import a priced BOQ you already have in Excel – the Description, Unit and Rate columns are read.</p></div>`,
                buttons: [{ text: 'Close', value: null }, { text: 'Export library', value: 'export' }, { text: 'Import library file', value: 'json' }, { text: 'Import priced Excel BOQ', value: 'xlsx', primary: true }]
            });
            if (!a) return;
            const P = global.ProjectUI;
            if (a === 'export') { if (!n) return UI().toast('The library is empty'); saveFile('rate library.xlsx', XLSX, RL().toWorkbook()); return saveFile('rate library.json', 'application/json', new TextEncoder().encode(RL().toJSON())); }
            const files = await P.app.pickFiles(a === 'xlsx' ? '.xlsx' : '.json', false);
            if (!files.length) return;
            UI().loading(true, 'Reading ' + files[0].name + '…'); await tick();
            let rows;
            try { rows = a === 'xlsx' ? RL().fromSheets(await global.XlsxReader.read(await files[0].arrayBuffer())) : RL().fromJSON(await files[0].text()); }
            catch (e) { UI().loading(false); return UI().alert('Could not read the file', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            if (!rows.length) return UI().alert('No rates found', '<p>No rows with a description, a unit and a rate were found. The sheet needs a header row with <b>Description</b>, <b>Unit</b> and <b>Rate</b>.</p>');
            const sample = rows.slice(0, 4).map(r => '<tr><td>' + esc(r.desc.slice(0, 70)) + '</td><td>' + esc(r.unit) + '</td><td class="num">' + f2(r.rate) + '</td></tr>').join('');
            const how = await UI().dialog({ title: rows.length + ' rate(s) found', body: '<div class="to-x"><table class="to-tbl">' + sample + '</table></div><div class="modal-text"><p>Add them to your rate library?</p></div>', buttons: [{ text: 'Cancel', value: null }, { text: 'Add, keep my rates', value: 'keep' }, { text: 'Add and replace', value: 'all', primary: true }] });
            if (!how) return;
            const r = RL().importRows(rows, files[0].name.replace(/\.\w+$/, ''), how === 'all');
            this.reprice(); this.render();
            UI().toast(r.added + ' added, ' + r.updated + ' updated – ' + this.full.totals.priced + ' of ' + this.full.totals.n + ' items now priced');
        },

        // ── show on the drawing ──
        async locate(row) {
            if (!row || !row.key) return;
            const ev = PB().evidence(this.full, row);
            if (!ev) return UI().toast(row.from === 'site' || row.from === 'mech' || row.from === 'roof' ? 'Worked out from the building size, not drawn: ' + (row.note || row.conf.why) : 'No place on the drawing is linked to this line – ' + row.conf.why);
            return this.showAt(ev);
        },
        async showAt(ev) {
            const P = global.ProjectUI, eng = this.engine;
            const active = ev.id === 'current' ? !(P && P.document) : (P && P.document && P.document.id === ev.id && (!P.app || P.app.started()));
            if (!active) {
                const d = this.proj() && this.proj().drawings.find(x => x.id === ev.id);
                if (!d) return UI().toast('Open “' + (ev.name || 'the drawing') + '” to see this line on it');
                UI().loading(true, 'Opening ' + d.name + '…'); await tick();
                try { await P.switchDrawing(d); } finally { UI().loading(false); }
                if (!(P.document && P.document.id === d.id)) return;
            }
            const sp = ev.frame || 'model';
            if (eng.space !== sp) { eng.setSpace(sp); if (global.cadAfterSpace) global.cadAfterSpace(); }
            let b = ev.box;
            if (!b && ev.pts.length) { const p = ev.pts[0], k = ((this.full.src[ev.tr] || {}).res || { units: { k: 0.01 } }).units.k, r = 3 / k; b = { minX: p.x - r, minY: p.y - r * 0.7, maxX: p.x + r, maxY: p.y + r * 0.7 }; }
            if (b) eng.zoomToBox(b.minX, b.minY, b.maxX, b.maxY, 0.06);
            if (global.cadTools) global.cadTools.measureOverlay = ev.pts.length ? { type: 'multi', lines: [], pts: ev.pts.map(p => ({ x: p.x, y: p.y })), label: ev.label, labelAt: { x: ev.pts[0].x, y: ev.pts[0].y } } : null;
            eng.render();
            this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; }
            this.showReturn(true);
            if (ev.how) UI().toast(ev.how);
        },
        showReturn(on) {
            let b = document.getElementById('fb-return');
            if (on && !b) {
                b = document.createElement('button'); b.id = 'fb-return'; b.className = 'to-return';
                b.innerHTML = UI().icon('list', 16) + '<span>Back to the BOQ</span>';
                b.addEventListener('click', () => { if (global.cadTools) global.cadTools.measureOverlay = null; this.engine.render(); this.keepScroll = true; this.open(); });
                document.body.appendChild(b);
            } else if (!on && b) b.remove();
        },

        // ── exports ──
        async exportXlsx() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building the Excel workbook…'); await tick();
            try { saveFile(fileBase(this.info.project) + ' - BOQ.xlsx', XLSX, PB().toWorkbook(this.full, this.info, this.tab === 'changes' && this.lastDiff && this.lastDiff.rows.length ? { diff: this.lastDiff } : {})); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },
        async exportPdf() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building the PDF…'); await tick();
            try { saveFile(fileBase(this.info.project) + ' - BOQ.pdf', 'application/pdf', this.pdf()); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },
        /** A4 portrait: cover with the grand summary, main summary, then the bill. */
        pdf() {
            const full = this.full, I = this.info, t = full.totals, W = 595, H = 842, L = 34, R = 561, pages = [];
            const mc = document.createElement('canvas').getContext('2d');
            const clean = s => String(s === null || s === undefined ? '' : s).replace(/[“”]/g, '"').replace(/[‘’]/g, "'").replace(/≈/g, '~').replace(/[^\x20-\x7E\xA0-\xFF–—]/g, '');
            const wrap = (text, width, font) => { mc.font = font; const out = []; let line = ''; for (const w of clean(text).split(/\s+/)) { const nx = line ? line + ' ' + w : w; if (mc.measureText(nx).width > width && line) { out.push(line); line = w; } else line = nx; } if (line) out.push(line); return out.length ? out : ['']; };
            const foot = (ctx, n) => { ctx.font = '8px Arial'; ctx.fillStyle = '#5B6675'; ctx.textAlign = 'left'; ctx.fillText(clean(I.project + ' – Bill of Quantities'), L, H - 24); ctx.textAlign = 'right'; ctx.fillText('Page ' + n, R, H - 24); ctx.textAlign = 'left'; };
            const money = v => v === null || v === undefined ? '' : Math.round(v).toLocaleString('en-US');
            // cover
            pages.push({ W, H, draw: ctx => {
                ctx.fillStyle = '#12324A'; ctx.fillRect(0, 0, W, 210);
                ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 13px Arial'; ctx.fillText(clean(I.company || ''), L, 60);
                ctx.font = 'bold 30px Arial'; ctx.fillText('BILL OF QUANTITIES', L, 120);
                ctx.font = '16px Arial'; wrap(I.project, R - L, '16px Arial').slice(0, 2).forEach((ln, i) => ctx.fillText(ln, L, 152 + i * 22));
                ctx.fillStyle = '#17202C'; let y = 250;
                const kv = (k, v) => { ctx.font = '10px Arial'; ctx.fillStyle = '#5B6675'; ctx.fillText(k, L, y); ctx.fillStyle = '#17202C'; ctx.font = '11px Arial'; ctx.fillText(clean(v || '–').slice(0, 80), L + 120, y); y += 20; };
                kv('Client / owner', I.client); kv('Location', I.location); kv('Date', new Date().toLocaleDateString()); kv('Building', (full.areas.floors || '?') + ' floor(s)' + (full.areas.groundArea ? ', ground floor ' + f2(full.areas.groundArea) + ' m2' : ''));
                y += 8; ctx.font = 'bold 11px Arial'; ctx.fillText('Drawings measured', L, y); y += 18;
                for (const tr of PB().TR) kv(F().TRADES[tr], full.src[tr] ? full.src[tr].name : 'not available');
                y += 14; ctx.fillStyle = '#EEF3F8'; ctx.fillRect(L, y, R - L, 96); ctx.fillStyle = '#17202C'; y += 24;
                const line = (k, v, b) => { ctx.font = (b ? 'bold ' : '') + '12px Arial'; ctx.textAlign = 'left'; ctx.fillText(k, L + 14, y); ctx.textAlign = 'right'; ctx.fillText(v, R - 14, y); ctx.textAlign = 'left'; y += 22; };
                line('Total before VAT' + (t.contPct ? ' (incl. ' + t.contPct + ' % contingency)' : ''), money(t.direct + t.cont)); line('VAT ' + t.vatPct + ' %', money(t.vat)); line('GRAND TOTAL (ETB)', money(t.total), true);
                y += 26; ctx.font = '9px Arial'; ctx.fillStyle = '#5B6675';
                const open = this.review().filter(r => !r.checked).length;
                wrap((t.priced < t.n ? (t.n - t.priced) + ' of ' + t.n + ' items have no rate yet, so the total is not complete. ' : '') + (open ? open + ' line(s) still rest on an assumption or an unconfirmed symbol (see the review list). ' : '') + 'Quantities were measured from the drawings with DWG FastCAD.', R - L, '9px Arial').forEach(ln => { ctx.fillText(ln, L, y); y += 12; });
                foot(ctx, 1);
            } });
            // main summary
            pages.push({ W, H, draw: ctx => {
                ctx.fillStyle = '#17202C'; ctx.font = 'bold 15px Arial'; ctx.fillText('MAIN SUMMARY', L, 56);
                let y = 86; ctx.font = 'bold 9px Arial'; ctx.fillText('Item', L, y); ctx.fillText('Description', L + 50, y); ctx.textAlign = 'right'; ctx.fillText('Amount (ETB)', R, y); ctx.textAlign = 'left'; y += 8;
                for (const [zone, zname] of F().SECTIONS) {
                    const secs = full.sections.filter(s => s.zone === zone); if (!secs.length) continue;
                    y += 18; ctx.font = 'bold 10px Arial'; ctx.fillText(zname, L, y); let sub = 0;
                    for (const s of secs) { y += 17; ctx.font = '10px Arial'; ctx.fillText(s.code.slice(1), L, y); ctx.fillText(s.name, L + 50, y); ctx.textAlign = 'right'; ctx.fillText(money(t.sec[s.code] || 0), R, y); ctx.textAlign = 'left'; sub += t.sec[s.code] || 0; ctx.strokeStyle = '#D5DCE5'; ctx.lineWidth = 0.4; ctx.beginPath(); ctx.moveTo(L, y + 5); ctx.lineTo(R, y + 5); ctx.stroke(); }
                    y += 18; ctx.font = 'bold 10px Arial'; ctx.fillText('Sub total (' + zone + ')', L + 50, y); ctx.textAlign = 'right'; ctx.fillText(money(sub), R, y); ctx.textAlign = 'left';
                }
                y += 30; ctx.font = 'bold 11px Arial'; ctx.fillText('Total before VAT', L + 50, y); ctx.textAlign = 'right'; ctx.fillText(money(t.direct + t.cont), R, y); ctx.textAlign = 'left';
                y += 18; ctx.font = '11px Arial'; ctx.fillText('VAT ' + t.vatPct + ' %', L + 50, y); ctx.textAlign = 'right'; ctx.fillText(money(t.vat), R, y); ctx.textAlign = 'left';
                y += 20; ctx.font = 'bold 12px Arial'; ctx.fillText('GRAND TOTAL', L + 50, y); ctx.textAlign = 'right'; ctx.fillText(money(t.total), R, y); ctx.textAlign = 'left';
                foot(ctx, 2);
            } });
            // bill
            const col = { no: L, desc: L + 40, unit: L + 318, qty: L + 392, rate: L + 452, amt: R }, DW = 270, FN = '9px Arial';
            const items = [];
            for (const r of full.boq) {
                if (r.head) { items.push({ head: clean(r.head), zone: r.zone, h: r.zone ? 24 : 20 }); continue; }
                const lines = wrap(r.desc + (r.key && r.note && r.conf.lv !== 'ok' ? '  [' + r.note + ']' : ''), DW, FN);
                items.push({ r, lines, h: lines.length * 11 + 6 });
            }
            let batch = [], used = 0; const top = 78, bottom = H - 44;
            const flush = () => { const list = batch, n = pages.length + 1; pages.push({ W, H, draw: ctx => {
                ctx.fillStyle = '#12324A'; ctx.fillRect(L, 44, R - L, 20); ctx.fillStyle = '#FFFFFF'; ctx.font = 'bold 9px Arial';
                ctx.fillText('Item', col.no + 4, 58); ctx.fillText('Description of work', col.desc, 58); ctx.fillText('Unit', col.unit, 58); ctx.textAlign = 'right'; ctx.fillText('Qty', col.qty, 58); ctx.fillText('Rate', col.rate, 58); ctx.fillText('Amount', col.amt - 4, 58); ctx.textAlign = 'left';
                let y = top;
                for (const it of list) {
                    if (it.head) { ctx.fillStyle = it.zone ? '#DCE6F0' : '#EEF3F8'; ctx.fillRect(L, y - 3, R - L, it.h - 4); ctx.fillStyle = '#17202C'; ctx.font = 'bold ' + (it.zone ? '10px' : '9px') + ' Arial'; ctx.fillText(it.head, col.no + 4, y + (it.zone ? 11 : 9)); y += it.h; continue; }
                    const r = it.r; ctx.fillStyle = r.sub ? '#5B6675' : '#17202C'; ctx.font = FN;
                    ctx.fillText(clean(r.no || ''), col.no + 4, y + 9);
                    it.lines.forEach((ln, i) => ctx.fillText(ln, col.desc, y + 9 + i * 11));
                    if (r.key) { ctx.fillText(clean(r.unit).replace('m²', 'm2').replace('m³', 'm3'), col.unit, y + 9); ctx.textAlign = 'right'; ctx.fillText(r.qty === null || r.qty === undefined ? '' : (+r.qty).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }), col.qty, y + 9); ctx.fillText(r.rate === null ? '' : (+r.rate).toLocaleString('en-US', { maximumFractionDigits: 2 }), col.rate, y + 9); ctx.fillText(money(r.amount), col.amt - 4, y + 9); ctx.textAlign = 'left'; }
                    y += it.h; ctx.strokeStyle = '#E1E6EC'; ctx.lineWidth = 0.3; ctx.beginPath(); ctx.moveTo(L, y - 2); ctx.lineTo(R, y - 2); ctx.stroke();
                }
                foot(ctx, n);
            } }); batch = []; used = 0; };
            for (const it of items) { if (used + it.h > bottom - top && batch.length) flush(); batch.push(it); used += it.h; }
            if (batch.length) flush();
            return global.PdfWriter.buildPages(pages, I.project + ' – BOQ');
        }
    };

    const fileBase = n => String(n).replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Building';
    function saveFile(name, mime, bytes) {
        const B = global.AndroidBridge;
        if (B && B.saveFile) {
            let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            B.saveFile(name, mime, btoa(s)); return;
        }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }

    global.FullBoqUI = FullBoqUI;
})(typeof window !== 'undefined' ? window : globalThis);
