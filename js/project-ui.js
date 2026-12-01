/* Offline project workspace; all user data stays local until an explicit sync. */
(function (g) {
    'use strict';
    const C = g.ProjectCore, S = g.ProjectStore, esc = x => UI.esc(String(x == null ? '' : x));
    const f = x => x === null || x === undefined ? 'Not set' : Number(x).toLocaleString(undefined, { maximumFractionDigits: 2 });
    const button = (a, text, id = '', cls = '') => `<button class="pw-btn ${cls}" data-pw="${a}" data-id="${esc(id)}">${esc(text)}</button>`;
    const field = (key, label, value, type = 'text', options) => ({ key, label, value, type, options });
    const P = {
        project: null, document: null, tab: 'overview', queue: Promise.resolve(), loading: false, timer: 0,
        init(adapter) {
            this.app = adapter;
            const b = document.createElement('button'); b.id = 'project-button'; b.className = 'icon-btn'; b.title = 'Project workspace'; b.setAttribute('aria-label', 'Project workspace'); b.innerHTML = UI.icon('folder');
            document.querySelector('.topbar').appendChild(b); b.onclick = () => this.open();
            const start = document.createElement('button'); start.className = 'big-btn'; start.id = 'start-projects'; start.innerHTML = UI.icon('folder') + '<span><b>Projects</b><small>Drawings, verified quantities, estimates and site issues</small></span>';
            document.querySelector('.start-actions').appendChild(start); start.onclick = () => this.open();
            window.addEventListener('online', () => { if (this.project && this.project.sync.dirty) UI.toast('Connection available. Open Project → Sync to send queued changes.'); });
            document.addEventListener('visibilitychange', () => { if (document.hidden && this.document) this.saveCurrent().catch(e => this.error(e)); });
            const last = localStorage.getItem('fc.project.active');
            if (last) S.get(last).then(p => { if (!p) return; const resume = document.createElement('button'); resume.className = 'big-btn'; resume.innerHTML = UI.icon('clock') + '<span><b>Resume ' + esc(p.name) + '</b><small>Continue your last saved project</small></span>'; document.querySelector('.start-actions').appendChild(resume); resume.onclick = async () => { this.project = await S.get(last); const d = this.project.drawings.find(x => x.id === localStorage.getItem('fc.project.drawing')) || this.project.drawings[0]; if (d) await this.switchDrawing(d); else this.open(); }; }).catch(e => this.error(e));
        },
        error(e) { console.error(e); UI.toast(e.message || 'Could not save project', 'error', 7000); },
        async persist() {
            if (!this.project) return;
            const data = C.copy(this.project);
            const pending = this.queue.catch(() => {}).then(() => S.put(data));
            this.queue = pending; await pending;
            localStorage.setItem('fc.project.active', data.id);
            if (this.document) localStorage.setItem('fc.project.drawing', this.document.id);
            const b = document.getElementById('project-button'); if (b) b.title = this.project.name + ' · Saved locally';
        },
        changed() {
            if (!this.document || this.loading) return;
            clearTimeout(this.timer); this.timer = setTimeout(() => this.saveCurrent().catch(e => this.error(e)), 3000);
        },
        drawingLoaded() {
            if (this.loading) return;
            this.document = null;
            if (g.TakeoffUI) { TakeoffUI.close(); TakeoffUI.res = null; }
        },
        async saveCurrent() {
            if (!this.project || !this.document || this.app.isComparing()) return;
            clearTimeout(this.timer);
            const d = this.document, e = this.app.engine;
            const drawing = C.copy(e.drawing), view = { panX: e.panX, panY: e.panY, zoom: e.zoom, space: e.space, calibration: CadTools.UM.k };
            const takeoff = TakeoffUI.res && TakeoffUI.engine === e ? C.copy(TakeoffUI.res) : d.takeoff;
            if (takeoff && takeoff.drawingSignature) { takeoff.stale = takeoff.drawingSignature !== C.hash(drawing); if (TakeoffUI.res) TakeoffUI.res.stale = takeoff.stale; }
            const signature = C.hash([drawing, view, takeoff]);
            if (this.savedDocument === d.id && this.savedSignature === signature) return;
            d.drawing = drawing; d.view = view;
            if (takeoff) { d.takeoff = takeoff; d.info = C.copy(TakeoffUI.info || d.info || { project: d.name, scope: 'Saved project' }); }
            C.audit(this.project, 'Save drawing', d.name); await this.persist();
            this.savedDocument = d.id; this.savedSignature = signature;
        },
        async captureTakeoff(res, info) {
            if (!this.document) return;
            if (res.drawingSignature) res.stale = res.drawingSignature !== C.hash(this.app.engine.drawing);
            this.document.takeoff = C.copy(res); this.document.info = C.copy(info);
            C.audit(this.project, 'Update quantities', this.document.name); await this.persist();
        },
        async create() {
            const r = await UI.form({ title: 'New project', fields: [field('name', 'Project name', ''), field('client', 'Client / owner', ''), field('company', 'Your company', 'Ethio Builders S.C')] }); if (!r) return;
            await this.saveCurrent();
            this.project = C.create(r.name); this.project.client = r.client; this.project.company = r.company; this.document = null;
            if (this.app.started()) await this.attach(); else await this.persist();
            this.tab = 'drawings'; this.render();
        },
        async attach() {
            if (!this.project) return this.create();
            if (!this.app.started()) throw new Error('Open or create a drawing first');
            if (this.document) await this.saveCurrent();
            else {
                const res = TakeoffUI.res, info = TakeoffUI.info;
                const d = { id: C.uid(), name: this.app.name(), type: this.app.type(), drawing: C.copy(this.app.engine.drawing), revisions: [] };
                this.project.drawings.push(d); this.document = d;
                if (res && TakeoffUI.engine === this.app.engine) { d.takeoff = C.copy(res); d.info = C.copy(info); }
                await this.saveCurrent();
            }
        },
        async open(tab) {
            try {
                if (!this.el) {
                    this.el = document.createElement('section'); this.el.className = 'pw-panel'; this.el.setAttribute('aria-label', 'Project workspace'); document.body.appendChild(this.el);
                    this.el.addEventListener('click', e => { const b = e.target.closest('[data-pw]'); if (b) this.act(b.dataset.pw, b.dataset.id).catch(err => this.error(err)); });
                }
                this.tab = tab || this.tab; this.el.classList.add('open');
                if (!this.back) this.back = UI.pushBack(() => this.close());
                await this.saveCurrent(); this.projects = await S.list(); this.render();
            } catch (e) { this.error(e); }
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.back) { UI.removeBack(this.back); this.back = null; } },
        render() {
            if (!this.el) return;
            const p = this.project;
            const tabs = ['overview','drawings','review','estimate','issues','revisions','health','sync'];
            this.el.innerHTML = `<header class="pw-head"><div><small>PROJECT WORKSPACE</small><h2>${esc(p ? p.name : 'Your projects')}</h2><p>${esc(this.document ? this.document.name : 'Offline workspace · Changes are saved on this device')}</p></div>${button('close', 'Close')}</header>
                <nav class="pw-tabs" aria-label="Project sections">${tabs.map(t => button('tab', t[0].toUpperCase() + t.slice(1), t, this.tab === t ? 'active' : '')).join('')}</nav>
                <main class="pw-body">${this['page_' + this.tab]()}</main><footer class="pw-footer">${p ? 'Saved locally · ' + esc(new Date(p.updated).toLocaleString()) + ' · ' + (p.sync.dirty ? 'Changes queued for sync' : 'Synced') : 'No account required for offline work'}</footer>`;
        },
        empty(text) { return `<div class="pw-empty">${esc(text)}</div>`; },
        page_overview() {
            const p = this.project;
            return `<div class="pw-actions">${button('new','New project')}${button('restore','Import project backup')}${p ? button('backup','Export project backup') : ''}</div>
                ${p ? `<div class="pw-grid"><article class="pw-card"><small>DRAWINGS</small><strong>${p.drawings.length}</strong></article><article class="pw-card"><small>OPEN ISSUES</small><strong>${p.issues.filter(i => i.status !== 'Closed').length}</strong></article><article class="pw-card"><small>CURRENCY</small><strong>${esc(p.estimate.currency)}</strong></article></div><p>${esc(p.client || 'No client set')} · ${esc(p.company || '')}</p>${button('projectsettings','Project details')}<h3>Recent activity</h3>${p.audit.slice(-6).reverse().map(a => `<p class="pw-muted">${esc(new Date(a.at).toLocaleString())} · ${esc(a.action)} · ${esc(a.detail)}</p>`).join('')}` : this.empty('Create a project, then add drawings to keep your work together.')}
                <h3>Projects on this device</h3>${(this.projects || []).map(x => `<article class="pw-row"><div><b>${esc(x.name)}</b><p>${x.drawings.length} drawings · ${esc(new Date(x.updated).toLocaleDateString())}</p></div>${button('project', 'Open', x.id)}</article>`).join('') || this.empty('No saved projects yet.')}`;
        },
        page_drawings() {
            if (!this.project) return this.empty('Create or open a project from Overview.');
            return `<div class="pw-actions">${button('fullboq','Project BOQ')}${button('attach','Add current drawing')}${button('save','Save current drawing')}${button('pdf','Import PDF drawing')}</div>${this.project.drawings.map(d => `<article class="pw-row"><div><b>${esc(d.name)}</b><p>${d.drawing.entities.length.toLocaleString()} objects · ${d.revisions.length} revisions${d.id === (this.document && this.document.id) ? ' · Active' : ''}</p></div>${button('drawing','Open',d.id)}</article>`).join('') || this.empty('Open a DWG/DXF or import a PDF, then add it to this project.')}`;
        },
        page_review() {
            const d = this.document;
            if (!d || !d.takeoff) return `<p>Open a project drawing and run Quantity take-off first.</p>${button('takeoff','Run takeoff')}`;
            const rows = C.reviewEntries(d.takeoff), counts = s => rows.filter(r => r.review.status === s).length;
            return `<div class="pw-actions">${button('takeoffresume','Open quantity editor')}${button('reviewexport','Export review register')}</div>${d.takeoff.stale ? '<div class="pw-card">Drawing changed. Recalculate quantities before checking or approving them.</div>' : ''}<p>${counts('Approved')} approved · ${counts('Checked')} checked · ${counts('Needs review')} need review</p><p class="pw-muted">Checking records who reviewed the source and assumptions. Changed values invalidate the previous review.</p>${rows.map((r,i) => `<article class="pw-row"><div><span class="pw-status">${esc(r.review.status)}</span><b>${esc(r.label)}</b><p>${esc(r.type === 'bar' ? r.row.n + ' bars × ' + r.row.members + ' members × ' + f(r.row.len) + ' m = ' + f(r.row.total) + ' m' : (r.type === 'measured' || r.type === 'arch') ? f(r.row.qty) + ' ' + r.row.unit : r.row.n + ' × ' + r.row.dims.map(f).join(' × ') + ' = ' + f(r.row.vol) + ' m³')}</p><p>${esc(r.flags.join(' · ') || 'Source available; verify before approval')}</p><small>${esc((r.review.reviewer || '') + ' ' + (r.review.note || ''))}</small></div><div>${button('source','Source',i)}${button('review','Review',i)}</div></article>`).join('')}`;
        },
        cost() { const res=this.document.takeoff,c=C.estimate(res, this.project.rates, this.project.estimate); c.stale=!!res.stale;c.unreviewed=C.reviewEntries(res).filter(r=>r.review.status!=='Approved').length;return c; },
        page_estimate() {
            if (!this.document || !this.document.takeoff) return this.empty('Add a project drawing, then send a measurement to BOQ or add a measured item.') + (this.document ? button('manualitem','Add measured item') : '');
            const c = this.cost();
            return `<div class="pw-actions">${button('fullboq','Project BOQ (all drawings)')}${button('estsettings','Currency & markups')}${button('estimateexport','Export priced Excel')}${button('quotation','Quotation / print report')}${button('ratesexport','Export rate library')}${button('ratesimport','Import rate library')}${button('manualitem','Add measured item')}</div>
                <div class="pw-grid"><article class="pw-card"><small>${c.stale ? 'DRAWING CHANGED — RECALCULATE' : c.missing ? 'PARTIAL ESTIMATE' : c.unreviewed ? 'DRAFT ESTIMATE' : 'TOTAL ESTIMATE'} · ${esc(c.currency)}</small><strong>${f(c.total)}</strong></article><article class="pw-card"><small>UNPRICED / UNMEASURED</small><strong>${c.missing}</strong></article></div><p class="pw-muted">${c.unreviewed} source quantities await approval.${c.stale ? " Drawing changed: recalculate quantities before relying on this estimate." : ""}</p><p class="pw-muted">Material waste applies to material rates only. Set it to zero when the measured quantity already includes waste. Profit applies after overhead; tax applies after profit.</p>
                <div class="pw-tablewrap"><table><thead><tr><th>Item</th><th>Quantity</th><th>Unit rate</th><th>Amount</th><th></th></tr></thead><tbody>${c.rows.map((r,i) => `<tr><td>${esc(r.desc)}<small>${esc(r.rateDate || 'No rate recorded')}</small></td><td>${f(r.quantity)} ${esc(r.unit)}</td><td>${f(r.rate)}</td><td>${f(r.amount)}</td><td>${button('rate','Set rate',i)}</td></tr>`).join('')}</tbody></table></div><p>Direct ${f(c.direct)} · Overhead ${f(c.overhead)} · Profit ${f(c.profit)} · Tax ${f(c.tax)}</p>`;
        },
        page_issues() {
            if (!this.project) return this.empty('Open a project first.');
            return `<div class="pw-actions">${button('issue','New issue')}${button('issuephoto','Create from selected photo pin')}${button('issuereport','Export inspection report')}</div>${this.project.issues.map(i => `<article class="pw-row"><div><span class="pw-status">${esc(i.ref)} · ${esc(i.status)} · ${esc(i.priority)}</span><b>${esc(i.title)}</b><p>${esc(i.location || '')} · ${esc(i.trade || '')} · ${esc(i.assignee || 'Unassigned')} · Due ${esc(i.due || 'not set')}</p><small>${esc(i.description || '')}</small></div><div>${button('issuelocate','Locate',i.id)}${button('issue','Edit',i.id)}${button('issueimages','Photos',i.id)}${button('comment','Comment',i.id)}</div></article>`).join('') || this.empty('Track observations, defects and site instructions. Select a drawing object or photo pin before creating an issue to anchor it.')}`;
        },
        page_revisions() {
            if (!this.document) return this.empty('Open a project drawing first.');
            const rev = this.document.revisions;
            return `<div class="pw-actions">${button('snapshot','Save revision snapshot')}${button('impact','Compare quantity & cost impact')}</div><p class="pw-muted">Snapshots preserve the drawing, quantities and rates at the time. Comparing never replaces your current quantities.</p>${rev.slice().reverse().map(r => `<article class="pw-row"><div><b>${esc(r.name)}</b><p>${esc(new Date(r.at).toLocaleString())} · ${r.takeoff ? 'Quantities included' : 'Drawing only'}</p></div>${button('revisionview','Compare drawing',r.id)}${button('revisionrestore','Restore as a copy',r.id)}</article>`).join('') || this.empty('Save a snapshot before making a revision, then save another after updating the quantities.')}`;
        },
        page_health() {
            const d = this.app.engine.drawing, checks = C.health(d);
            const all = [...d.entities, ...Object.values(d.blocks || {}).flatMap(b => b.entities || [])];
            const fonts = [...new Set(Object.values(d.styles || {}).flatMap(s => [s.font, s.bigFont]).filter(Boolean))];
            for (const font of fonts) { const key = CadFonts.base(font); if (!CadFonts.shx.has(key) && !CadFonts.ttf.has(key)) checks.push({level:'Review',text:'Font not installed; fallback used: ' + font}); }
            return `<div class="pw-actions">${button('benchmark','Benchmark current drawing')}${button('fonts','Manage fonts')}</div><p>${all.length.toLocaleString()} objects including block contents · ${Object.keys(d.layers).length} layers</p>${checks.map(x => `<article class="pw-card"><b>${esc(x.level)}</b><p>${esc(x.text)}</p></article>`).join('') || '<p>No issues detected by the basic compatibility checks.</p>'}<h3>Font dependencies</h3><p>${fonts.map(esc).join(', ') || 'No named font dependencies found.'}</p><p class="pw-muted">Basic checks cannot certify DWG fidelity. Verify important drawings in the receiving CAD application.</p>${this.benchmark ? `<pre>${esc(this.benchmark)}</pre>` : ''}`;
        },
        page_sync() {
            if (!this.project) return this.empty('Open a project first.');
            const p = this.project;
            return `<h3>Offline first, explicit sync</h3><p>All project edits queue locally. Sync sends this complete project, including photos and drawings, only to the server you configure.</p><p>Server revision ${p.sync.base || 0} · ${p.sync.dirty ? 'Local changes waiting' : 'Up to date at last sync'}</p><div class="pw-actions">${button('syncsettings','Configure secure server')}${button('sync','Sync now')}${button('backup','Export project for offline exchange')}${button('exchange','Merge offline issues & comments')}</div><p class="pw-muted">Conflicting project versions require a choice; neither version is silently overwritten. Offline exchange merges new issues and comments and asks before replacing edited issues. It does not merge drawing geometry.</p>${p.sync.conflict ? `<article class="pw-card"><h3>Conflicting server version</h3><p>Keep both locally before choosing what to use.</p>${button('conflictlocal','Keep local; send on next sync')}${button('conflictremote','Use server; preserve local copy')}</article>` : ''}`;
        },
        async switchDrawing(d) {
            await this.saveCurrent();
            if (!await this.app.confirmDiscard()) return;
            this.loading = true;
            try {
                this.app.load(C.copy(d.drawing), d.name, d.type); this.document = d;
                if (d.view) { this.app.engine.setSpace(d.view.space || 'model'); Object.assign(this.app.engine, { panX: d.view.panX, panY: d.view.panY, zoom: d.view.zoom }); CadTools.UM.k = d.view.calibration || 1; this.app.engine.render(); }
                TakeoffUI.close(); TakeoffUI.res = d.takeoff ? C.copy(d.takeoff) : null; TakeoffUI.info = d.info || { project: d.name, scope: 'Saved project' }; TakeoffUI.engine = this.app.engine; TakeoffUI.opts = d.takeoff && d.takeoff.opts;
            } finally { this.loading = false; }
            this.close();
        },
        async act(a, id) {
            if (a === 'close') return this.close();
            if (a === 'tab') { await this.saveCurrent(); this.tab = id; this.projects = await S.list(); return this.render(); }
            if (a === 'new') return this.create();
            if (a === 'project') {
                await this.saveCurrent(); const p = await S.get(id); if (!p) throw new Error('Project no longer available');
                this.project = p; this.document = null; TakeoffUI.res = null; this.tab = 'drawings'; this.render(); return;
            }
            if (a === 'restore') return this.importBackup();
            if (a === 'pdf') { this.close(); return PdfImport.open(this.app); }
            if (a === 'fonts') { this.close(); return this.app.action('FONTS'); }
            if (!this.project) throw new Error('Create or open a project first');
            if (a === 'attach') { await this.attach(); this.render(); return; }
            if (a === 'save') { await this.saveCurrent(); UI.toast('Project saved on this device', 'ok'); this.render(); return; }
            if (a === 'drawing') return this.switchDrawing(this.project.drawings.find(d => d.id === id));
            if (a === 'backup') { await this.saveCurrent(); return this.download(this.project.name + '.fastcad.json', 'application/json', C.backup(this.project)); }
            if (a === 'takeoff') { if (!this.document) await this.attach(); this.close(); return TakeoffUI.start(this.app.engine); }
            if (a === 'takeoffresume') { this.close(); TakeoffUI.open(); return; }
            if (a === 'source') { const r = C.reviewEntries(this.document.takeoff)[+id]; if (r && r.src) { this.close(); TakeoffUI.show(r.src); } return; }
            if (a === 'review') await this.review(+id);
            else if (a === 'projectsettings') {
                const p = this.project, r = await UI.form({ title: 'Project details', fields: [field('name','Name',p.name),field('client','Client',p.client || ''),field('company','Company',p.company || '')] }); if (!r) return;
                if (!r.name.trim()) throw new Error('Enter a name'); Object.assign(p,r); C.audit(p,'Edit project',r.name);
            }
            else if (a === 'fullboq') { if (window.FullBoqUI) { this.close(); return FullBoqUI.start(this.app.engine); } }
            else if (a === 'estsettings') await this.estimateSettings();
            else if (a === 'rate') await this.editRate(+id);
            else if (a === 'manualitem') await this.manualItem();
            else if (a === 'ratesexport') return this.download('rate-library.json','application/json', JSON.stringify({ format: 'FastCAD-rates', currency: this.project.estimate.currency, rates: this.project.rates }));
            else if (a === 'ratesimport') await this.importRates();
            else if (a === 'estimateexport') return this.exportEstimate();
            else if (a === 'quotation') return this.quotation();
            else if (a === 'reviewexport') return this.exportReviews();
            else if (a === 'issue' || a === 'issuephoto') await this.editIssue(id, a === 'issuephoto');
            else if (a === 'issueimages') await this.issueImages(id);
            else if (a === 'issuelocate') return this.locateIssue(id);
            else if (a === 'comment') await this.comment(id);
            else if (a === 'issuereport') return this.issueReport();
            else if (a === 'snapshot') await this.snapshot();
            else if (a === 'impact') return this.showImpact();
            else if (a === 'revisionview') return this.compareRevision(id);
            else if (a === 'revisionrestore') await this.restoreRevision(id);
            else if (a === 'benchmark') await this.runBenchmark();
            else if (a === 'syncsettings') await this.syncSettings();
            else if (a === 'sync') await this.sync();
            else if (a === 'conflictlocal' || a === 'conflictremote') await this.resolveConflict(a === 'conflictremote');
            else if (a === 'exchange') await this.exchange();
            await this.persist(); this.render();
        },
        async review(i) {
            const res = this.document.takeoff, entry = C.reviewEntries(res)[i], old = entry.review;
            const r = await UI.form({ title: 'Review quantity', message: entry.label + '\n' + entry.flags.join('; '), fields: [field('status','Status',old.status,'select',['Needs review','Checked','Approved']),field('reviewer','Reviewer',old.reviewer || ''),field('note','Evidence / assumption resolution',old.note || '','textarea')] }); if (!r) return;
            C.setReview(res,entry,r.status,r.reviewer,r.note); TakeoffUI.res = C.copy(res); C.audit(this.project,'Quantity ' + r.status, entry.label + ' · ' + r.reviewer);
        },
        async estimateSettings() {
            const o = this.project.estimate;
            const r = await UI.form({ title: 'Estimate settings', fields: [field('currency','Currency code',o.currency),field('overhead','Overhead %',o.overhead,'number'),field('profit','Profit % after overhead',o.profit,'number'),field('tax','Tax % after profit',o.tax,'number'),field('reset','Reset rates for currency change',false,'checkbox')] }); if (!r) return;
            if (!/^[A-Za-z]{3}$/.test(r.currency)) throw new Error('Use a three-letter currency code');
            const currency = r.currency.toUpperCase();
            if (currency !== o.currency && Object.keys(this.project.rates).length) {
                if (!r.reset) throw new Error('Export your rates, then select Reset rates to change currency. Rates are not automatically converted.');
                this.project.rateArchives = this.project.rateArchives || []; this.project.rateArchives.push({at:new Date().toISOString(),currency:o.currency,rates:C.copy(this.project.rates)}); this.project.rates = {};
            }
            for (const k of ['overhead','profit','tax']) C.num(r[k], k + ' percentage',1000);
            this.project.estimate = Object.assign(r,{currency}); C.audit(this.project,'Estimate settings',currency);
        },
        async editRate(i) {
            const item = this.cost().rows[i], old = this.project.rates[item.key] || {};
            const r = await UI.form({ title: 'Unit rate · ' + this.project.estimate.currency, message: item.desc + ' / ' + item.unit, fields: [field('material','Material per unit',old.material || 0,'number'),field('labour','Labour per unit',old.labour || 0,'number'),field('equipment','Equipment per unit',old.equipment || 0,'number'),field('waste','Additional material waste %',old.waste || 0,'number'),field('date','Rate date',old.date || new Date().toISOString().slice(0,10),'date'),field('source','Supplier / source',old.source || '')] }); if (!r) return;
            for (const k of ['material','labour','equipment','waste']) C.num(r[k],k,k === 'waste' ? 1000 : 1e15);
            if (!/^\d{4}-\d{2}-\d{2}$/.test(r.date)) throw new Error('Enter the rate date');
            this.project.rates[item.key] = r; C.audit(this.project,'Set rate',item.desc);
        },
        async manualItem() {
            this.ensureMeasuredTakeoff();
            const r = await UI.form({ title: 'Add measured item', fields: [field('desc','Description',''),field('unit','Unit','m2','select',['m','m2','m3','kg','No','sum']),field('qty','Quantity',0,'number')] }); if (!r) return;
            if (!r.desc.trim()) throw new Error('Enter a description'); C.num(r.qty,'quantity');
            this.document.takeoff.boq.push(Object.assign(r,{no:'M-' + C.uid().slice(0,6),manual:true,userQty:r.qty})); TakeoffUI.res = C.copy(this.document.takeoff); C.audit(this.project,'Add measured item',r.desc);
        },
        ensureMeasuredTakeoff() {
            if (!this.document) throw new Error('Add the current drawing to a project first');
            if (this.document.takeoff) return;
            const result = Takeoff.analyse(CadCore.emptyDrawing(),{mode:'all'},{...Takeoff.DEFAULTS,units:'mm'});
            result.boq=[]; result.issues=[]; this.document.takeoff=result;
            result.drawingSignature=C.hash(this.app.engine.drawing);
            this.document.info={project:this.project.name,company:this.project.company,scope:'Manual measurements'};
            TakeoffUI.res=result;TakeoffUI.info=this.document.info;TakeoffUI.opts=result.opts;TakeoffUI.engine=this.app.engine;
        },
        async addMeasurement(measurement) {
            if (!this.project) { await this.open('overview'); throw new Error('Create a project, then measure again to add the quantity.'); }
            if (!this.document) await this.attach();
            this.ensureMeasuredTakeoff();
            const factor={1:0.0254,2:0.3048,4:0.001,5:0.01,6:1,7:1000}[measurement.insunits];
            if (!factor) throw new Error('Set drawing units before adding a measured quantity');
            const qty=measurement.value*Math.pow(factor,measurement.dimension),unit=measurement.dimension===2?'m2':'m';
            const r=await UI.form({title:'Add measurement to BOQ',message:'Measured '+f(qty)+' '+unit+'. Calibration is included. Verify the drawing scale before accepting.',fields:[field('desc','Description','Measured '+(unit==='m2'?'area':'length')),field('qty','Quantity ('+unit+')',qty,'number')]});if(!r)return;
            C.num(r.qty,'quantity');if(!r.desc.trim())throw new Error('Enter a description');
            const points=measurement.points || [],center=points[0] || {x:0,y:0};
            this.document.takeoff.boq.push({no:'M-'+C.uid().slice(0,6),desc:r.desc,unit,qty:r.qty,userQty:r.qty,manual:true,measurement:{...C.copy(measurement),src:{t:r.desc,x:center.x,y:center.y,h:10,frame:this.app.engine.space}}});
            TakeoffUI.res=C.copy(this.document.takeoff); C.audit(this.project,'Add measurement',r.desc);await this.persist();UI.toast('Measurement added to project BOQ','ok');
        },
        async importRates() {
            const file = await this.pick('.json'); if (!file) return; const b = JSON.parse(await file.text());
            if (b.format !== 'FastCAD-rates' || b.currency !== this.project.estimate.currency || !b.rates || typeof b.rates !== 'object' || Array.isArray(b.rates)) throw new Error('Choose a rate library in ' + this.project.estimate.currency);
            for (const r of Object.values(b.rates)) for (const k of ['material','labour','equipment','waste']) C.num(r[k] || 0,k,k === 'waste' ? 1000 : 1e15);
            if (!await UI.confirm('Import rates?', 'Matching items will use the imported rates.')) return;
            this.project.rates = Object.assign({},this.project.rates,b.rates); C.audit(this.project,'Import rates',file.name);
        },
        exportEstimate() {
            const c = this.cost(), wb = new XlsxWriter(), sh = wb.sheet('Estimate',[18,65,12,15,16,18,20]);
            sh.row([this.project.company || '',this.project.name],'head'); sh.row(['Client',this.project.client || '']); sh.row(['Currency',c.currency,c.stale ? 'STALE: recalculate against current drawing' : c.missing ? 'PARTIAL: missing quantities/rates' : c.unreviewed ? 'DRAFT: source quantities await approval' : 'Estimate']);
            sh.row(['Item','Description','Unit','Quantity','Unit rate','Amount','Rate date'],'head');
            c.rows.forEach(r => sh.row([r.no,r.desc,r.unit,r.quantity,r.rate,r.amount,r.rateDate || '']));
            for (const k of ['direct','overhead','profit','tax','total']) sh.row([k.toUpperCase(),'','','','',c[k]],'head');
            const rates = wb.sheet('Rate breakdown',[70,12,18,18,18,15,18,35]); rates.row(['Item','Currency','Material','Labour','Equipment','Waste %','Date','Source'],'head'); c.rows.forEach(r => { const v = this.project.rates[r.key] || {}; rates.row([r.desc,c.currency,v.material,v.labour,v.equipment,v.waste,v.date,v.source]); });
            this.download(this.project.name + '-estimate.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',wb.build());
        },
        report(title, body) {
            const p = this.project;
            return '<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>' + esc(title) + '</title><style>body{font:15px Arial;margin:32px;color:#17202c}h1{font-size:26px}table{border-collapse:collapse;width:100%;margin:20px 0}th,td{border:1px solid #ccd3dc;text-align:left;padding:9px}th{background:#edf3f8}small{display:block;color:#526174}img{max-width:300px;max-height:240px}article{break-inside:avoid;margin:24px 0}@media print{button{display:none}body{margin:12mm}}</style></head><body><h1>' + esc(p.company || 'Project report') + '</h1><h2>' + esc(title) + '</h2><p>' + esc(p.name) + ' · Client: ' + esc(p.client || '') + '</p><small>Generated ' + esc(new Date().toLocaleString()) + '</small><button onclick="window.print()">Print / save as PDF</button>' + body + '</body></html>';
        },
        tablePdf(title, columns, rows, notes=[]) {
            const pages=[], widths=columns.map(c=>c.width), available=760, company=this.project.company || 'Project report', project=this.project.name;
            const wrap=(ctx,text,width)=>{const words=String(text==null?'':text).split(/\s+/),lines=[];let line='';for(const word of words){const next=line?line+' '+word:word;if(ctx.measureText(next).width>width && line){lines.push(line);line=word;}else line=next;}if(line)lines.push(line);return lines.length?lines:[''];};
            // Pre-measure wrapped rows using the same font as the PDF recorder.
            const measure=document.createElement('canvas').getContext('2d');measure.font='10px Arial';
            const prepared=rows.flatMap(row=>{const cells=row.map((v,i)=>wrap(measure,v,widths[i]-12)),result=[];const n=Math.max(...cells.map(x=>x.length));for(let offset=0;offset<n;offset+=40){const part=cells.map(x=>x.slice(offset,offset+40));result.push({cells:part,height:Math.max(...part.map(x=>x.length))*13+14});}return result;});
            let batch=[],used=0;
            const flush=()=>{const index=pages.length+1,items=batch,pageColumns=columns.slice(),pageWidths=widths.slice();pages.push({W:595,H:842,draw:ctx=>{
                ctx.fillStyle='#173e53';ctx.fillRect(0,0,595,92);ctx.fillStyle='#FFFFFF';ctx.font='bold 17px Arial';ctx.fillText(company.slice(0,50),28,30);ctx.font='12px Arial';ctx.fillText(title.slice(0,70),28,53);ctx.font='10px Arial';ctx.fillText(project.slice(0,85),28,74);
                let y=112;ctx.fillStyle='#17202c';ctx.font='bold 10px Arial';let x=28;pageColumns.forEach((c,i)=>{ctx.fillText(c.label,x+6,y);x+=pageWidths[i];});y+=12;
                ctx.font='10px Arial';for(const row of items){ctx.strokeStyle='#c6d1dc';ctx.lineWidth=0.4;ctx.beginPath();ctx.moveTo(28,y);ctx.lineTo(567,y);ctx.stroke();x=28;row.cells.forEach((lines,i)=>{for(let n=0;n<lines.length;n++)ctx.fillText(lines[n],x+6,y+15+n*13);x+=pageWidths[i];});y+=row.height;}
                ctx.font='9px Arial';ctx.fillStyle='#526174';ctx.fillText('Page '+index+' · '+new Date().toLocaleDateString(),28,817);
            }});batch=[];used=0;};
            for(const row of prepared){if(used+row.height>available-140&&batch.length)flush();batch.push(row);used+=row.height;}if(batch.length||!pages.length)flush();
            if(notes.length){const textRows=notes.map(n=>[n]);const measured=textRows.map(row=>{const cells=[wrap(measure,row[0],520)];return {cells,height:cells[0].length*13+14};});batch=measured;columns=[{label:'Estimate notes / totals',width:539}];widths.splice(0,widths.length,539);flush();}
            return PdfWriter.buildPages(pages,title);
        },
        async quotation() {
            const c = this.cost();
            const format=await UI.dialog({title:'Export quotation',body:'<p>PDF is ready to share. The HTML report can also be opened in a browser and printed.</p>',buttons:[{text:'Cancel',value:null},{text:'HTML / print',value:'html'},{text:'PDF',value:'pdf',primary:true}]});if(!format)return;
            if(format==='pdf'){
                const status=c.stale?'STALE — recalculate quantities':c.missing?'PARTIAL — missing quantities or rates':c.unreviewed?'DRAFT — quantities await approval':'Estimate for review';
                const rows=c.rows.map(r=>[r.desc,f(r.quantity)+' '+r.unit,f(r.rate),f(r.amount)]);
                const notes=[status,'Currency: '+c.currency,'Direct: '+f(c.direct),'Overhead: '+f(c.overhead),'Profit: '+f(c.profit),'Tax: '+f(c.tax),'Total: '+c.currency+' '+f(c.total),'Client: '+(this.project.client || ''),'Prepared by: ____________________ Accepted by: ____________________'];
                return this.download(this.project.name+'-quotation.pdf','application/pdf',this.tablePdf((c.stale || c.missing || c.unreviewed ? 'DRAFT ' : '')+'Quotation · '+c.currency,[{label:'Description',width:285},{label:'Quantity',width:90},{label:'Rate',width:75},{label:'Amount',width:89}],rows,notes));
            }
            this.download(this.project.name + '-quotation.html','text/html',this.report('Quotation · ' + c.currency, `<p>${c.stale ? 'STALE — drawing changed; recalculate before use.' : c.missing ? 'DRAFT / PARTIAL — ' + c.missing + ' items need quantities or rates.' : c.unreviewed ? 'DRAFT — ' + c.unreviewed + ' source quantities await approval.' : 'Estimate for review and acceptance.'}</p><table><tr><th>Description</th><th>Quantity</th><th>Rate</th><th>Amount</th></tr>${c.rows.map(r => `<tr><td>${esc(r.desc)}</td><td>${f(r.quantity)} ${esc(r.unit)}</td><td>${f(r.rate)}</td><td>${f(r.amount)}</td></tr>`).join('')}</table><p>Direct ${f(c.direct)} · Overhead ${f(c.overhead)} · Profit ${f(c.profit)} · Tax ${f(c.tax)}</p><h2>Total ${esc(c.currency)} ${f(c.total)}</h2><p>Prepared by: ___________________ Accepted by: ___________________ Date: __________</p>`));
        },
        exportReviews() {
            const wb = new XlsxWriter(), sh = wb.sheet('Review register',[45,20,30,60,60,25]); sh.row(['Item','Status','Reviewer','Notes','Flags','Reviewed at'],'head');
            C.reviewEntries(this.document.takeoff).forEach(r => sh.row([r.label,r.review.status,r.review.reviewer,r.review.note,r.flags.join('; '),r.review.at]));
            this.download('quantity-review.xlsx','application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',wb.build());
        },
        async editIssue(id, fromPhoto) {
            let issue = this.project.issues.find(i => i.id === id), selected = this.app.engine.getSelected()[0];
            if (fromPhoto && (!selected || selected.type !== 'PHOTO')) throw new Error('Select a photo pin on the drawing first');
            const old = issue || { title: selected && selected.note || '', priority: 'Normal', status:'Open' };
            const r = await UI.form({ title: issue ? 'Edit ' + issue.ref : 'New site issue', fields: [field('title','Title',old.title),field('description','Description',old.description || '','textarea'),field('location','Location / floor',old.location || ''),field('trade','Trade',old.trade || ''),field('priority','Priority',old.priority,'select',['Low','Normal','High','Urgent']),field('assignee','Assigned to',old.assignee || ''),field('due','Due date',old.due || '','date'),field('status','Status',old.status,'select',['Open','In progress','Ready for inspection','Closed']),field('author','Updated by',old.author || '')] }); if (!r) return;
            if (!r.title.trim()) throw new Error('Enter an issue title');
            if (!issue) {
                issue = { id:C.uid(),ref:'ISS-' + String(this.project.issues.length + 1).padStart(3,'0'),comments:[],photos:[],drawingId:this.document && this.document.id };
                if (selected) { issue.entityId = selected.id; issue.anchor = C.copy(selected); }
                if (fromPhoto) { const img = (this.app.engine.drawing.photos || {})[selected.photoId]; if (img) issue.photos.push({ id:C.uid(),stage:'Before',data:img.data || img }); }
                this.project.issues.push(issue);
            }
            Object.assign(issue,r,{updated:new Date().toISOString()}); C.audit(this.project,'Update issue',issue.ref + ' ' + r.status);
        },
        async comment(id) {
            const i = this.project.issues.find(x => x.id === id), r = await UI.form({ title:'Comment on ' + i.ref,fields:[field('author','Your name',''),field('text','Comment','','textarea')] }); if (!r) return;
            if (!r.text.trim() || !r.author.trim()) throw new Error('Enter your name and comment');
            i.comments.push(Object.assign(r,{id:C.uid(),at:new Date().toISOString()})); i.updated = new Date().toISOString(); C.audit(this.project,'Issue comment',i.ref);
        },
        async issueImages(id) {
            const i = this.project.issues.find(x => x.id === id);
            const r = await UI.dialog({ title:i.ref + ' photos',body:(i.photos || []).map(p => `<figure><img style="max-width:100%;max-height:220px" src="${esc(p.data)}" alt="${esc(p.stage)}"><figcaption>${esc(p.stage)}</figcaption></figure>`).join('') || '<p>No photos attached</p>',buttons:[{text:'Close',value:null},{text:'Add before',value:'Before'},{text:'Add after',value:'After',primary:true}] }); if (!r) return;
            const file = await this.pick('image/*'); if (!file) return;
            if (file.size > 20*1024*1024) throw new Error('Choose a photo below 20 MB');
            const bitmap = await createImageBitmap(file), scale = Math.min(1,1600/Math.max(bitmap.width,bitmap.height)), canvas = document.createElement('canvas'); canvas.width = Math.round(bitmap.width*scale); canvas.height = Math.round(bitmap.height*scale); canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height); bitmap.close();
            i.photos.push({id:C.uid(),stage:r,data:canvas.toDataURL('image/jpeg',0.8)}); i.updated = new Date().toISOString(); C.audit(this.project,'Add issue photo',i.ref + ' ' + r);
        },
        async locateIssue(id) {
            const i = this.project.issues.find(x => x.id === id), d = this.project.drawings.find(x => x.id === i.drawingId);
            if (!d) throw new Error('This issue has no linked project drawing');
            if (this.document !== d) await this.switchDrawing(d);
            const e = this.app.engine.drawing.entities.find(x => x.id === i.entityId) || i.anchor;
            if (!e) throw new Error('This issue has no drawing anchor'); this.close(); this.app.engine.zoomToEntity(e); this.app.engine.selectedEntities = new Set([e.id]); this.app.engine.render();
        },
        async issueReport() {
            const format=await UI.dialog({title:'Export inspection report',body:'<p>The PDF register lists issues and comments. The HTML photo report includes before and after images and can be printed from a browser.</p>',buttons:[{text:'Cancel',value:null},{text:'Photo report (HTML)',value:'html'},{text:'PDF register',value:'pdf',primary:true}]});if(!format)return;
            if(format==='pdf')return this.download(this.project.name+'-inspection.pdf','application/pdf',this.tablePdf('Site inspection register',[{label:'Issue / location',width:170},{label:'Observation / comments',width:210},{label:'Status / assigned / due',width:159}],this.project.issues.map(i=>[i.ref+' '+i.title+'\n'+(i.location||''),i.description+' '+i.comments.map(c=>c.author+': '+c.text).join('; '),i.status+' · '+i.priority+' · '+(i.assignee||'Unassigned')+' · '+(i.due||'No due date')])));
            this.download(this.project.name + '-inspection.html','text/html',this.report('Site inspection register',this.project.issues.map(i => `<article><h3>${esc(i.ref)} · ${esc(i.title)}</h3><p>${esc(i.status)} · ${esc(i.priority)} · ${esc(i.trade)} · ${esc(i.location)}</p><p>Assigned: ${esc(i.assignee)} · Due: ${esc(i.due)}</p><p>${esc(i.description)}</p>${(i.photos || []).map(p => `<figure><img src="${esc(p.data)}" alt="${esc(p.stage)}"><figcaption>${esc(p.stage)}</figcaption></figure>`).join('')}${i.comments.map(c => `<p>${esc(c.author)} · ${esc(c.at)}: ${esc(c.text)}</p>`).join('')}</article>`).join('')));
        },
        async snapshot() {
            if (!this.document) throw new Error('Open a project drawing');
            const name = await UI.prompt('Save revision snapshot','Revision name','Revision ' + (this.document.revisions.length + 1)); if (!name) return;
            await this.saveCurrent(); const d = this.document;
            d.revisions.push({id:C.uid(),name,at:new Date().toISOString(),drawing:C.copy(d.drawing),takeoff:d.takeoff ? C.copy(d.takeoff) : null,rates:C.copy(this.project.rates),estimate:C.copy(this.project.estimate)}); C.audit(this.project,'Save revision',name);
        },
        async showImpact() {
            const d = this.document, revisions = d.revisions.filter(r => r.takeoff);
            if (!d.takeoff || !revisions.length) throw new Error('Save at least one revision with quantities, then update the current takeoff');
            const r = await UI.form({ title:'Quantity & cost impact',fields:[field('before','Baseline revision',revisions[0].id,'select',revisions.map(x => ({value:x.id,label:x.name}))),field('basis','Cost comparison','constant','select',[{value:'constant',label:'Current rates for both revisions — quantity impact only'},{value:'historic',label:'Saved baseline rates versus current rates'}])] }); if (!r) return;
            const base = revisions.find(x => x.id === r.before), result = C.impact(base.takeoff,d.takeoff,this.project.rates,this.project.estimate);
            if (r.basis === 'historic') { if (base.estimate.currency !== this.project.estimate.currency) throw new Error('Cannot compare totals in different currencies'); result.before = C.estimate(base.takeoff,base.rates,base.estimate); result.delta = result.after.total - result.before.total; }
            const body = `<p>${esc(base.name)} versus current · ${esc(r.basis === 'constant' ? 'Current rates held constant' : 'Historical baseline rates')}</p><p>Before ${f(result.before.total)} · After ${f(result.after.total)} · Change ${esc(this.project.estimate.currency)} ${f(result.delta)}</p>${result.before.missing || result.after.missing ? '<p>PARTIAL: missing quantities or rates; totals are not a complete variation valuation.</p>' : ''}<table><tr><th>Item</th><th>Before</th><th>After</th><th>Quantity change</th><th>Cost change at current rates</th></tr>${result.rows.map(x => `<tr><td>${esc(x.desc)}</td><td>${f(x.before)}</td><td>${f(x.after)}</td><td>${f(x.delta)} ${esc(x.unit)}</td><td>${f(x.cost)}</td></tr>`).join('')}</table>`;
            const choice = await UI.dialog({title:'Revision impact',body:'<div class="pw-tablewrap">' + body + '</div>',buttons:[{text:'Close',value:false},{text:'Export report',value:true,primary:true}]});
            if (choice) this.download(this.project.name + '-revision-impact.html','text/html',this.report('Revision impact',body));
        },
        async compareRevision(id) {
            const rev = this.document.revisions.find(r => r.id === id);
            const r = await UI.form({title:'Compare drawing revision',message:'Align the baseline to the current drawing. Offsets use drawing units.',fields:[field('dx','Baseline X offset',0,'number'),field('dy','Baseline Y offset',0,'number'),field('ignore','Ignore properties','none','select',['none','color','layer','color,layer'])]}); if (!r) return;
            const e = this.app.engine, baseline = C.copy(rev.drawing);
            if (!Number.isFinite(+r.dx) || !Number.isFinite(+r.dy)) throw new Error('Invalid alignment offset');
            baseline.entities.forEach(x => CadCore.transformEntity(x,CadCore.M.translate(+r.dx,+r.dy)));
            const box = e.drawingExtents(), extent = box ? Math.max(box.maxX-box.minX,box.maxY-box.minY) : 1;
            const result = DrawingCompare.compare(baseline,e.drawing,extent,{ignore:r.ignore === 'none' ? [] : r.ignore.split(',')});
            const ids = new Set(result.diffs), changed = result.drawing.entities.filter(x => ids.has(x.id));
            const pick = await UI.dialog({title:'Drawing comparison',body:`<p>${result.counts.added} added · ${result.counts.removed} removed · ${result.counts.changed} changed</p><p>Block definition changes are included. Results use the alignment you supplied.</p>`,buttons:[{text:'Close',value:false},{text:'Open comparison copy',value:true,primary:true}]});
            if (pick) {
                await this.saveCurrent(); this.loading = true;
                try { this.app.load(result.drawing,'Comparison — ' + rev.name,'dxf'); this.document = null; TakeoffUI.res = null; e.compareStatus = result.status; if (changed.length) e.zoomToEntity(changed[0]); e.render(); } finally { this.loading = false; }
                this.close();
            }
        },
        async restoreRevision(id) {
            const r = this.document.revisions.find(x => x.id === id);
            const d = {id:C.uid(),name:this.document.name + ' — ' + r.name,type:this.document.type,drawing:C.copy(r.drawing),takeoff:r.takeoff && C.copy(r.takeoff),info:C.copy(this.document.info || {}),revisions:[]}; this.project.drawings.push(d); C.audit(this.project,'Restore revision as copy',r.name); await this.persist(); await this.switchDrawing(d);
        },
        async runBenchmark() {
            const e = this.app.engine, t = performance.now(), text = JSON.stringify(e.drawing), serialized = performance.now()-t;
            const p = performance.now(); const parsed = JSON.parse(text), parseMs = performance.now()-p;
            const draws = []; for (let i=0;i<5;i++) { await new Promise(requestAnimationFrame); const s=performance.now(); e.invalidate(); e.renderNow(); draws.push(performance.now()-s); }
            this.benchmark = JSON.stringify({objects:parsed.entities.length,serializedMB:+(new Blob([text]).size/1048576).toFixed(2),serializeMs:+serialized.toFixed(1),parseMs:+parseMs.toFixed(1),renderMs:draws.map(x=>+x.toFixed(1)),device:navigator.userAgent,at:new Date().toISOString()},null,2);
        },
        async syncSettings() {
            const old = JSON.parse(localStorage.getItem('fc.sync.settings') || '{}');
            const r = await UI.form({title:'Secure project sync',message:'Use your own HTTPS sync server. The token is stored only on this device and is excluded from backups.',fields:[field('url','Server URL',old.url || ''),field('token','Access token',old.token || '','password')]}); if (!r) return;
            if (r.url) { const url=new URL(r.url); if (url.protocol !== 'https:' && !['localhost','127.0.0.1'].includes(url.hostname)) throw new Error('Use HTTPS for a remote sync server'); if(url.username || url.password || url.search || url.hash) throw new Error('Use a server URL without credentials or query parameters'); }
            localStorage.setItem('fc.sync.settings',JSON.stringify({url:r.url.replace(/\/$/,''),token:r.token}));
        },
        async sync() {
            await this.saveCurrent(); const cfg=JSON.parse(localStorage.getItem('fc.sync.settings') || '{}');
            if (!cfg.url || !cfg.token) throw new Error('Configure a secure server and token first');
            const p=this.project; if(p.sync.conflict) throw new Error('Resolve the conflicting version first');
            const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),30000);
            try {
                UI.loading(true,'Syncing project…');
                const version = p.updated, payload=C.copy(p); delete payload.sync.conflict;
                const response=await fetch(cfg.url+'/api/projects/'+encodeURIComponent(p.id),{method:'PUT',headers:{'Content-Type':'application/json','Authorization':'Bearer '+cfg.token},body:JSON.stringify({base:p.sync.base || 0,project:payload}),signal:controller.signal});
                const body=await response.json();
                if(response.status===409) { p.sync.conflict={revision:body.revision,project:C.restore(JSON.stringify({format:'FastCAD-project',version:1,project:body.project}))}; UI.toast('A different version is on the server. Choose how to resolve it.'); }
                else if(!response.ok) throw new Error(body.error || 'Sync failed ('+response.status+')');
                else { p.sync.base=body.revision; p.sync.dirty=p.updated!==version; UI.toast('Project synced','ok'); }
            } finally {clearTimeout(timer);UI.loading(false);}
        },
        async resolveConflict(useRemote) {
            const p=this.project,c=p.sync.conflict;if(!c)return;
            const local=C.copy(p); local.id=C.uid();local.name+=' — local conflict copy';delete local.sync.conflict;local.sync={base:0,dirty:true};await S.put(local);
            if(useRemote) { const remote=c.project;remote.sync={base:c.revision,dirty:false};await this.saveCurrent();this.project=remote;this.document=null;TakeoffUI.res=null; }
            else {p.sync={base:c.revision,dirty:true};C.audit(p,'Resolve sync conflict','Kept local; preserved local copy');}
            UI.toast('Conflict resolved. A local copy was preserved.');
        },
        async exchange() {
            const file=await this.pick('.json');if(!file)return;const other=C.restore(await file.text());
            if(other.id!==this.project.id)throw new Error('Choose a backup of the same project');
            for(const incoming of other.issues){
                const existing=this.project.issues.find(i=>i.id===incoming.id);
                if(!existing){this.project.issues.push(incoming);continue;}
                const ids=new Set(existing.comments.map(c=>c.id));for(const c of incoming.comments || [])if(!ids.has(c.id))existing.comments.push(c);
                if(C.hash(Object.assign({},existing,{comments:[]}))!==C.hash(Object.assign({},incoming,{comments:[]})) && await UI.confirm('Conflicting issue '+existing.ref,'Replace the local issue details and photos with the imported version? Comments are kept.')){const comments=existing.comments;Object.assign(existing,incoming,{comments});}
            }
            C.audit(this.project,'Merge offline issues',file.name);
        },
        async importBackup() {
            const file=await this.pick('.json');if(!file)return;
            await this.saveCurrent();const p=C.restore(await file.text()),existing=await S.get(p.id);
            if(existing){p.id=C.uid();p.name+=' — imported copy';}
            p.sync={base:0,dirty:true};C.audit(p,'Import backup',file.name);await S.put(p);this.project=p;this.document=null;TakeoffUI.res=null;this.projects=await S.list();this.tab='drawings';this.render();
        },
        pick(accept) {
            return new Promise(resolve=>{const input=document.createElement('input');input.type='file';input.accept=accept;input.hidden=true;document.body.appendChild(input);let done=false;const end=f=>{if(done)return;done=true;input.remove();resolve(f);};input.onchange=()=>end(input.files[0] || null);input.addEventListener('cancel',()=>end(null));input.click();});
        },
        download(name,mime,data) {
            const bytes=typeof data==='string'?new TextEncoder().encode(data):data;
            if(g.AndroidBridge && AndroidBridge.saveFile){let s='';for(let i=0;i<bytes.length;i+=0x8000)s+=String.fromCharCode.apply(null,bytes.subarray(i,i+0x8000));AndroidBridge.saveFile(name,mime,btoa(s));}
            else{const url=URL.createObjectURL(new Blob([bytes],{type:mime})),a=document.createElement('a');a.href=url;a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);}
        }
    };
    g.ProjectUI=P;
})(window);
