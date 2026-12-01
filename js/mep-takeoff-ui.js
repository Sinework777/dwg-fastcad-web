/**
 * Sanitary / electrical take-off review screen: plans found → settings → Summary / Symbols / Floors /
 * Pipes (sanitary) / BOQ / Check tabs. In Symbols every block type can be set to what it really is
 * (remembered for that block name on this phone), rows zoom to the drawing, quantities can be edited and
 * the BOQ is rebuilt (MepTakeoff.recalc). "Review & price" merges the BOQ into the project.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const M = () => global.MepTakeoff;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const f2 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const f0 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : Math.round(+v).toLocaleString();
    const tick = () => new Promise(res => setTimeout(res, 40));
    const store = { get(k, d) { try { const v = localStorage.getItem('fc.mep.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('fc.mep.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };

    const MepTakeoffUI = {
        res: null, info: null, tab: 'summary', el: null, engine: null, trade: 'el',

        async start(engine, trade) {
            this.engine = engine; this.trade = trade === 'sn' ? 'sn' : 'el';
            const saved = store.get('opts.' + this.trade, {});
            const map = store.get('map.' + this.trade, {});
            UI().loading(true, this.trade === 'el' ? 'Reading the electrical plans…' : 'Reading the sanitary plans…'); await tick();
            let res;
            try { res = M().analyse(engine.drawing, Object.assign({}, saved, { trade: this.trade, map, sigMap: store.get('sig.' + this.trade, {}), storey: 0 })); }
            catch (e) { console.error(e); UI().loading(false); return UI().alert('Take-off failed', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            if (!res.plans.length) {
                return UI().alert('No ' + this.name() + ' plans found', '<p>The take-off looks for plan titles in Model space such as <b>' + (this.trade === 'el' ? 'GROUND FLOOR ELECTRICAL INSTALLATION PLAN' : 'GROUND FLOOR WATER SUPPLY INSTALLATION PLAN') + '</b> or <b>TYPICAL 2nd–4th FLOOR …</b>, with the symbols above the title.</p><p>' + esc(res.issues.join(' ')) + '</p>');
            }
            if (!await this.settings(res, true)) return;
            this.res = res;
            this.info = { project: projectName(), company: (global.AppInfo && global.AppInfo.developer) || 'Ethio Builders S.C', scope: res.plans.filter(p => p.on).length + ' plan(s)' };
            this.tab = 'summary';
            this.open();
        },
        name() { return this.trade === 'el' ? 'electrical' : 'sanitary'; },
        cats() { return this.trade === 'el' ? M().EL_CATS : M().SN_CATS; },

        async settings(res, first) {
            const o = res.opts, el = this.trade === 'el';
            const fields = [];
            res.plans.forEach((p, i) => {
                const n = p.syms.length;
                fields.push({ key: 'p' + i, type: 'checkbox', value: p.on !== false, label: p.title, checkLabel: n + ' symbols' + (p.floorsHow ? ' · ' + p.floorsHow : '') + (p.kind === 'site' ? ' · site plan' : '') });
                fields.push({ key: 'n' + i, type: 'number', label: '“' + p.title + '” – number of floors' + (p.unsure ? ' (typical floor – check)' : ''), value: p.floors });
            });
            fields.push({ key: 'storey', type: 'number', label: 'Storey height, floor to floor (m)' + (res.storeyFrom === 'level marks' ? ' – from the level marks' : ' – assumed'), value: o.storey });
            if (el) {
                fields.push({ key: 'lightsPerCircuit', type: 'number', label: 'Light points per lighting circuit (10 A MCB)', value: o.lightsPerCircuit });
                fields.push({ key: 'socketsPerCircuit', type: 'number', label: 'Socket points per socket circuit (16 A MCB)', value: o.socketsPerCircuit });
                fields.push({ key: 'feederExtra', type: 'number', label: 'Horizontal run added to every feeder cable (m)', value: o.feederExtra });
                fields.push({ key: 'mainCable', type: 'number', label: 'Main incoming cable, meter to MDB (m)', value: o.mainCable });
                fields.push({ key: 'earthLen', type: 'number', label: 'Earth conductor, MDB to earth pit (m)', value: o.earthLen });
            } else {
                fields.push({ key: 'dropWS', type: 'number', label: 'Supply pipe drop / connection per fixture (m)', value: o.dropWS });
                fields.push({ key: 'dropWW', type: 'number', label: 'Waste pipe connection per fixture (m)', value: o.dropWW });
                fields.push({ key: 'wastePct', type: 'number', label: 'Waste / allowance on pipes (%)', value: o.wastePct });
            }
            if (first) fields.push({ key: 'units', type: 'select', label: 'Drawing units', value: o.units, options: [{ value: 'auto', label: 'Detect – ' + res.units.name + ' (' + res.units.how + ')' }, { value: 'cm', label: 'Centimetres' }, { value: 'mm', label: 'Millimetres' }, { value: 'm', label: 'Metres' }] });
            const r = await UI().form({
                title: (el ? 'Electrical' : 'Sanitary') + ' take-off – ' + res.plans.length + ' plan' + (res.plans.length > 1 ? 's' : ''),
                message: 'Symbols were read from these plans. A floor shown on two plans (e.g. lighting and socket plan, or water supply and waste plan) is counted once. Untick old versions and check the number of floors of typical plans.',
                okText: first ? 'Count' : 'Update', fields
            });
            if (!r) return false;
            if (first && r.units !== o.units && r.units !== 'auto') {
                UI().loading(true, 'Reading again…'); await tick();
                try { const again = M().analyse(this.engine.drawing, Object.assign({}, o, { units: r.units, storey: 0, trade: this.trade, map: store.get('map.' + this.trade, {}) })); Object.keys(res).forEach(k => delete res[k]); Object.assign(res, again); }
                finally { UI().loading(false); }
                res.opts.units = r.units;
            }
            res.plans.forEach((p, i) => { if (r['p' + i] !== undefined) p.on = !!r['p' + i]; if (r['n' + i] !== undefined && r['n' + i] !== '') { const n = Math.max(0, Math.round(+r['n' + i])); if (n !== p.floors) { p.floors = n; p.floorSet = null; } } });
            const num = (k, lo, hi) => { const v = +r[k]; return isFinite(v) && v >= lo && v <= hi ? v : res.opts[k]; };
            const keys = el ? [['lightsPerCircuit', 1, 30], ['socketsPerCircuit', 1, 20], ['feederExtra', 0, 200], ['mainCable', 0, 500], ['earthLen', 0, 300]] : [['dropWS', 0, 5], ['dropWW', 0, 5], ['wastePct', 0, 30]];
            const upd = { storey: num('storey', 2.2, 8) }; keys.forEach(([k, lo, hi]) => { upd[k] = num(k, lo, hi); });
            if (upd.storey !== res.opts.storey) res.storeyFrom = 'entered';
            Object.assign(res.opts, upd);
            const keep = { units: res.opts.units || 'auto' }; keys.forEach(([k]) => { keep[k] = res.opts[k]; });
            store.set('opts.' + this.trade, keep);
            M().recalc(res);
            return true;
        },

        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'mep-takeoff-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', (e) => this.onClick(e));
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } this.showReturn(false); },

        usedSymbols() { return this.res.symbols.filter(s => s.inst.some(i => i.plan && i.plan.on)); },
        checks() {
            const res = this.res, out = [];
            res.issues.forEach(t => out.push({ t }));
            this.usedSymbols().filter(s => M().catOf(res, s) === 'UNK').forEach(s => out.push({ t: 'Symbol “' + s.key + '” (' + s.n + '×, layer ' + s.layer + ') – choose what it is', sym: s.key }));
            res.boq.forEach(b => { if (b.unit && b.qty === null) out.push({ t: b.desc.slice(0, 90) + '…: enter the quantity' }); });
            return out;
        },

        render() {
            const res = this.res, I = (n, s) => UI().icon(n, s || 18);
            const nCheck = this.checks().length;
            const tabs = [['summary', 'Summary'], ['symbols', 'Symbols'], ['floors', 'Floors']].concat(this.trade === 'sn' ? [['pipes', 'Pipes']] : []).concat([['boq', 'BOQ'], ['check', 'Check (' + nCheck + ')']]);
            const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>${this.trade === 'el' ? 'Electrical' : 'Sanitary'} take-off</b><small>${esc(this.info.project)} · ${esc(this.info.scope)}</small></div>
                    <button class="to-btn" data-act="redo">${I('settings', 16)}<span>Settings</span></button></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab](res).replace(/<table/g, '<div class="to-x"><table').replace(/<\/table>/g, '</table></div>')}</div>
                <div class="to-foot"><button class="to-btn" data-act="project">Review & price</button><button class="to-btn primary" data-act="xlsx">${I('file', 16)}<span>Export Excel</span></button></div>`;
            if (this.keepScroll) { const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc; this.keepScroll = false; }
        },

        tab_summary(res) {
            const t = c => res.tot[c] || 0, q = res.q, nCheck = this.checks().length;
            let cards;
            if (this.trade === 'el') {
                const sw = t('SW_1') + t('SW_2') + t('SW_2W') + t('SW_INT');
                cards = `<div class="to-card"><small>Light points</small><b>${f0(q.lights)}</b><span>all floors</span></div>
                    <div class="to-card"><small>Socket points</small><b>${f0(q.sockets)}</b><span>${f0(t('SO_20'))} × 20 A</span></div>
                    <div class="to-card"><small>Switches</small><b>${f0(sw)}</b><span>TV ${f0(t('TV'))} · tel/data ${f0(t('TEL') + t('DATA'))}</span></div>`;
            } else {
                const pipeLen = sys => Object.entries(q.pipes).filter(([k]) => k.startsWith(sys + '|') && !/\?$/.test(k)).reduce((s, [, v]) => s + v, 0);
                cards = `<div class="to-card"><small>Fixtures</small><b>${f0(q.fixtures)}</b><span>WC ${f0(t('WC'))} · basin ${f0(t('HB'))} · shower ${f0(t('SH'))}</span></div>
                    <div class="to-card"><small>Supply pipe</small><b>${f0(pipeLen('ws') + pipeLen('hot'))} m</b><span>PPR, all sizes</span></div>
                    <div class="to-card"><small>Waste pipe</small><b>${f0(pipeLen('ww') + pipeLen('vent') + pipeLen('rain'))} m</b><span>PVC, all sizes</span></div>`;
            }
            const rows = res.plans.map((p, i) => `<tr data-plan="${i}" class="${p.on ? '' : 'off'}"><td>${esc(p.title)}</td><td>${p.kind}</td><td>×${p.floors}</td><td>${p.syms.length}</td></tr>`).join('');
            return `<div class="to-cards">${cards}<div class="to-card ${nCheck ? 'warn' : ''}"><small>To check</small><b>${nCheck}</b><span>open the Check tab</span></div></div>
                <h4>Plans</h4><table class="to-tbl"><tr><th>Plan</th><th>Kind</th><th>Floors</th><th>Symbols</th></tr>${rows}</table>
                <div class="to-note">Drawing units <b>${esc(res.units.name)}</b> (${esc(res.units.how)}) · storey ${f2(res.opts.storey)} m (${esc(res.storeyFrom)}). Tap a plan to see it. Symbols are recognised from the legend, block names, layers and shapes – check the Symbols tab, your choices are remembered for the next drawings.</div>`;
        },

        tab_symbols(res) {
            const cats = this.cats(), list = this.usedSymbols().sort((a, b) => (M().catOf(res, a) === 'UNK' ? -1 : 0) - (M().catOf(res, b) === 'UNK' ? -1 : 0) || b.n - a.n);
            if (!list.length) return '<div class="to-empty">No symbols on the plans</div>';
            return `<table class="to-tbl"><tr><th>Symbol</th><th>No</th><th>Taken as</th><th>Why</th><th></th></tr>${list.map(s => {
                const c = M().catOf(res, s), mine = res.userMap && res.userMap[s.key];
                return `<tr data-sym="${esc(s.key)}" class="${c === 'UNK' ? 'bad' : (c === 'IGNORE' || c === 'CIRC') ? 'off' : ''}"><td><b>${esc(s.key)}</b><small class="to-sub">${esc(s.layer)}</small></td><td>${s.n}</td><td>${esc(cats[c] || c)}</td><td><small>${esc(mine ? 'your choice' : s.how)}</small></td><td><button class="to-mini" data-sedit="${esc(s.key)}">Change</button></td></tr>`;
            }).join('')}</table><div class="to-note">No = instances on the plans × floors. Tap a row to see one on the drawing, Change to set what it is – it is kept for this block name in later drawings too.</div>`;
        },

        tab_floors(res) {
            const cats = this.cats();
            const used = Object.keys(cats).filter(c => (res.tot[c] || 0) > 0);
            if (!used.length) return '<div class="to-empty">Nothing counted</div>';
            return `<table class="to-tbl"><tr><th>Floor</th><th>×</th>${used.map(c => `<th title="${esc(cats[c])}">${c}</th>`).join('')}</tr>
                ${res.floors.map(f => `<tr><td>${esc(f.label)}</td><td>${f.n}</td>${used.map(c => `<td>${f.counts[c] || ''}</td>`).join('')}</tr>`).join('')}
                <tr class="head"><td>Total</td><td></td>${used.map(c => `<td>${res.tot[c]}</td>`).join('')}</tr></table>
                <div class="to-note">${used.map(c => '<b>' + c + '</b> ' + esc(cats[c])).join(' · ')}</div>
                <div class="to-note">Where two plans show the same floor the larger count of each item is used.</div>`;
        },

        tab_pipes(res) {
            const S = M().SYS_NAME, q = res.q;
            const ord = { ws: 0, hot: 1, ww: 2, vent: 3, rain: 4 }, key = k => { const [s2, d] = k.split('|'); return ord[s2] * 1000 + (+d || 0); };
            const rows = Object.entries(q.pipes).filter(([k]) => !/\?$/.test(k)).sort((a, b) => key(a[0]) - key(b[0])).map(([k, v]) => { const [sys, d] = k.split('|'); return `<tr><td>${esc(S[sys])}</td><td>Ø${d}</td><td>${f2(v)}</td></tr>`; }).join('');
            const per = res.plans.filter(p => p.on && p.pipes && Object.keys(p.pipes).length).map(p => `<h4>${esc(p.title)} <small>×${p.floors}</small></h4><table class="to-tbl"><tr><th>System</th><th>Ø</th><th>m / floor</th></tr>${Object.entries(p.pipes).filter(([k]) => !/\?$/.test(k)).map(([k, v]) => { const [sys, d] = k.split('|'); return `<tr><td>${esc(S[sys])}</td><td>${d}</td><td>${f2(v)}</td></tr>`; }).join('')}</table>`).join('');
            const lay = Object.entries(res.pipeLayers || {}).map(([l, s]) => esc(l) + ' → ' + esc(S[s])).join('; ');
            return `<h4>Total (incl. risers, drops and ${res.opts.wastePct} %)</h4><table class="to-tbl"><tr><th>System</th><th>Size</th><th>m</th></tr>${rows}</table>
                <div class="to-note">Risers W: ${q.riserW}, stacks S: ${q.riserS}, each ${f2(q.height)} m high. ${q.unsized > 0.5 ? f0(q.unsized) + ' m had no Ø label nearby and got the usual size. ' : ''}Layers read as pipes: ${lay || 'none'}.</div>${per}`;
        },

        tab_boq(res) {
            return `<table class="to-tbl boq"><tr><th>Item</th><th>Description</th><th>Unit</th><th>Qty</th></tr>${res.boq.map((it, i) => it.head
                ? `<tr class="head"><td colspan="4">${esc(it.head)}</td></tr>`
                : it.sub ? `<tr class="sub"><td></td><td colspan="3"><i>${esc(it.desc)}</i></td></tr>`
                    : `<tr data-boq="${i}" class="${it.unit && it.qty === null ? 'bad' : ''}"><td>${esc(it.no)}</td><td>${esc(it.desc)}${it.note ? '<small class="to-sub">' + esc(it.note) + '</small>' : ''}</td><td>${esc(it.unit)}</td><td>${it.qty === null ? '<b>enter</b>' : f2(it.qty)}${it.userQty ? '*' : ''}</td></tr>`).join('')}</table>
                <div class="to-note">Tap a quantity to change it (* = entered, kept when the take-off is recalculated).</div>`;
        },

        tab_check(res) {
            const list = this.checks();
            return list.length ? `<table class="to-tbl">${list.map((c, i) => `<tr data-chk="${i}"><td>${esc(c.t)}</td></tr>`).join('')}</table>` : '<div class="to-empty">Nothing to check</div>';
        },

        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-sym],[data-sedit],[data-boq],[data-plan],[data-chk]');
            if (!t) return;
            const res = this.res;
            if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); return; }
            if (t.dataset.act === 'close') return this.close();
            if (t.dataset.act === 'redo') { if (await this.settings(res, false)) { this.info.scope = res.plans.filter(p => p.on).length + ' plan(s)'; this.render(); } return; }
            if (t.dataset.act === 'xlsx') return this.exportXlsx();
            if (t.dataset.act === 'project') return this.sendToProject();
            if (t.dataset.sedit) { e.stopPropagation(); return this.editSymbol(t.dataset.sedit); }
            if (t.dataset.sym) return this.showSymbol(t.dataset.sym);
            if (t.dataset.boq !== undefined) return this.editBoq(+t.dataset.boq);
            if (t.dataset.plan !== undefined) { const p = res.plans[+t.dataset.plan]; return this.showBox(p.box, p.title); }
            if (t.dataset.chk !== undefined) { const c = this.checks()[+t.dataset.chk]; if (c && c.sym) { this.tab = 'symbols'; this.render(); return this.editSymbol(c.sym); } }
        },

        async editSymbol(key) {
            const res = this.res, s = res.symbols.find(x => x.key === key); if (!s) return;
            const cats = this.cats();
            const v = await UI().form({
                title: 'Symbol “' + key + '”', message: s.n + ' on the plans · layer ' + s.layer + (s.legend ? ' · legend: ' + s.legend : '') + ' · read as: ' + (cats[s.auto || s.cat] || s.cat), okText: 'Save',
                fields: [{ key: 'c', label: 'What is it?', type: 'select', value: M().catOf(res, s), options: Object.keys(cats).filter(c => c !== 'UNK').map(c => ({ value: c, label: cats[c] })) }]
            });
            if (!v) return;
            res.userMap = res.userMap || {};
            res.userMap[key] = v.c;
            const map = store.get('map.' + this.trade, {}); map[key] = v.c; store.set('map.' + this.trade, map);
            if (s.sig) { const sg = store.get('sig.' + this.trade, {}); if (v.c === 'UNK') delete sg[s.sig]; else sg[s.sig] = v.c; store.set('sig.' + this.trade, sg); }
            M().recalc(res); this.keepScroll = true; this.render();
        },

        async editBoq(i) {
            const it = this.res.boq[i];
            if (!it || it.head || !it.unit) return;
            const v = await UI().form({ title: 'Quantity', message: it.desc + (it.calc !== undefined && it.calc !== null ? ' · calculated ' + f2(it.calc) : ''), okText: 'Save', fields: [{ key: 'q', label: 'Quantity (' + it.unit + ') – empty = calculated', type: 'text', value: it.userQty ? it.qty : '' }] });
            if (!v) return;
            const over = this.res.over = this.res.over || {}, key = it.desc + '|' + it.unit;
            const n = parseFloat(String(v.q || '').replace(',', '.'));
            if (isFinite(n) && n >= 0) over[key] = n; else delete over[key];
            M().recalc(this.res); this.keepScroll = true; this.render();
        },

        // ── show on the drawing ──
        goModel() { const eng = this.engine; if (eng.space !== 'model') { eng.setSpace('model'); if (global.cadAfterSpace) global.cadAfterSpace(); } },
        showSymbol(key) {
            const s = this.res.symbols.find(x => x.key === key); if (!s) return;
            const inst = s.inst.filter(i => i.plan && i.plan.on);
            if (!inst.length) return;
            const eng = this.engine; this.goModel();
            const p = inst[0], r = 2.5 / this.res.units.k;
            eng.zoomToBox(p.x - r, p.y - r * 0.7, p.x + r, p.y + r * 0.7, 0.05);
            if (global.cadTools) global.cadTools.measureOverlay = { type: 'multi', lines: [], pts: inst.filter(i => i.plan === p.plan).map(i => ({ x: i.x, y: i.y })), label: key + ' · ' + (this.cats()[M().catOf(this.res, s)] || ''), labelAt: { x: p.x, y: p.y } };
            eng.render(); this.leave();
        },
        showBox(b, label) {
            const eng = this.engine; this.goModel();
            eng.zoomToBox(b.minX, b.minY, b.maxX, b.maxY, 0.04);
            if (global.cadTools) global.cadTools.measureOverlay = null;
            eng.render(); this.leave();
            if (UI().toast) UI().toast(label);
        },
        leave() { this.el.classList.remove('open'); this.showReturn(true); },
        showReturn(on) {
            let b = document.getElementById('mto-return');
            if (on && !b) {
                b = document.createElement('button'); b.id = 'mto-return'; b.className = 'to-return';
                b.innerHTML = UI().icon('list', 16) + '<span>Back to take-off</span>';
                b.addEventListener('click', () => { if (global.cadTools) global.cadTools.measureOverlay = null; this.engine.render(); this.open(); this.showReturn(false); });
                document.body.appendChild(b);
            } else if (!on && b) b.remove();
        },

        // ── outputs ──
        async exportXlsx() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building Excel file…'); await tick();
            try { saveFile(fileBase(this.info.project) + ' - ' + this.name() + ' BOQ.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', M().toWorkbook(this.res, this.info)); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },

        async sendToProject() {
            const P = global.ProjectUI, C = global.ProjectCore;
            if (!P || !C) return UI().toast('Projects are not available');
            try {
                if (!P.project) await P.create();
                if (P.project && !P.document) await P.attach();
                if (!P.document) return;
                const doc = P.document, tr = this.trade;
                if (!doc.takeoff) doc.takeoff = { boq: [], issues: [], rows: [], conc: [], opts: { units: this.res.units.name }, drawingSignature: C.hash(this.engine.drawing) };
                doc.takeoff.boq = doc.takeoff.boq.filter(r => r.mep !== tr).concat(C.copy(this.res.boq));
                if (!doc.info) doc.info = { project: this.info.project, company: this.info.company, scope: (tr === 'el' ? 'Electrical' : 'Sanitary') + ' take-off' };
                doc[tr === 'el' ? 'elInfo' : 'snInfo'] = { at: new Date().toISOString(), plans: this.res.plans.filter(p => p.on).map(p => p.title + ' ×' + p.floors) };
                if (global.TakeoffUI && TakeoffUI.res && TakeoffUI.engine === this.engine) TakeoffUI.res.boq = TakeoffUI.res.boq.filter(r => r.mep !== tr).concat(C.copy(this.res.boq));
                C.audit(P.project, (tr === 'el' ? 'Electrical' : 'Sanitary') + ' take-off', doc.name);
                await P.persist();
                this.close();
                P.open('estimate');
            } catch (e) { console.error(e); if (P.error) P.error(e); else UI().alert('Could not add to the project', '<p>' + esc(e.message || e) + '</p>'); }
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
    function projectName() { const n = document.getElementById('file-name'); return (n && n.textContent) || 'Drawing'; }

    global.MepTakeoffUI = MepTakeoffUI;
})(typeof window !== 'undefined' ? window : globalThis);
