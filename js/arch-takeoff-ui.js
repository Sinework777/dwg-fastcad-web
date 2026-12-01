/**
 * Architectural take-off review screen: plans found → settings → Summary / Rooms / Doors & windows /
 * Walls / BOQ / Check tabs. Every row zooms to the drawing; rooms, sizes and quantities can be edited
 * and the BOQ is rebuilt (ArchTakeoff.recalc). "Review & price" merges the BOQ into the project.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const A = () => global.ArchTakeoff;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const f2 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(undefined, { maximumFractionDigits: 2, minimumFractionDigits: 2 });
    const f1 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : (+v).toLocaleString(undefined, { maximumFractionDigits: 1, minimumFractionDigits: 1 });
    const f0 = v => (v === null || v === undefined || !isFinite(v)) ? '–' : Math.round(+v).toLocaleString();
    const tick = () => new Promise(res => setTimeout(res, 40));
    const store = { get(k, d) { try { const v = localStorage.getItem('fc.ato.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('fc.ato.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
    const TYPES = [['dry', 'Room (bed, living, office, shop…)'], ['wet', 'Wet room (toilet, bath, shower, laundry)'], ['kitchen', 'Kitchen'], ['circ', 'Corridor / lobby / hall'], ['ext', 'Balcony / terrace'], ['stair', 'Stair / lift'], ['park', 'Parking / garage']];
    const TYPE_SHORT = { dry: 'room', wet: 'wet', kitchen: 'kitchen', circ: 'circulation', ext: 'balcony', stair: 'stair', park: 'parking' };
    const FINISHES = ['Ceramic floor tile 60×60 cm', 'Non-slip ceramic floor tile 30×30 cm', 'Non-slip ceramic floor tile (balcony / terrace)', 'Porcelain tile', 'PVC floor tile', 'Terrazzo tile', 'Marble', 'Granite', 'Parquet / wood', 'Cement screed', 'Epoxy floor', 'Carpet'];

    const ArchTakeoffUI = {
        res: null, info: null, tab: 'summary', el: null, engine: null,

        async start(engine) {
            this.engine = engine;
            const d = engine.drawing;
            const saved = store.get('opts', {});
            UI().loading(true, 'Finding floor plans…'); await tick();
            let res;
            try { res = A().analyse(d, Object.assign({}, saved, { storey: 0 })); }
            catch (e) { console.error(e); UI().loading(false); return UI().alert('Take-off failed', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            if (!res.plans.length) {
                return UI().alert('No floor plans found', '<p>The architectural take-off looks for floor plan titles (for example <b>GROUND FLOOR PLAN</b>, <b>2nd - 4th FLOOR PLAN</b>) in Model space with room names above them (BED ROOM, TOILET, KITCHEN…).</p><p>' + esc(res.issues.join(' ')) + '</p>');
            }
            const ok = await this.settings(res, true);
            if (!ok) return;
            this.res = res;
            this.info = { project: projectName(), company: (global.AppInfo && global.AppInfo.developer) || 'Ethio Builders S.C', scope: res.plans.filter(p => p.on).length + ' floor plan(s)' };
            this.tab = 'summary';
            this.open();
        },

        /** Plans to include, floors per plan and the heights. Returns false when cancelled. */
        async settings(res, first) {
            const o = res.opts;
            const fields = [];
            res.plans.forEach((p, i) => {
                const doors = p.doors.length, wins = p.windows.length;
                fields.push({ key: 'p' + i, type: 'checkbox', value: p.on !== false, label: p.title, checkLabel: p.rooms.length + ' rooms · ' + f1(p.netArea) + ' m² · ' + doors + ' doors · ' + wins + ' windows' + (p.floorsHow ? ' · ' + p.floorsHow : '') });
                fields.push({ key: 'n' + i, type: 'number', label: '“' + p.title + '” – number of floors' + (p.unsureFloors ? ' (typical floor – check)' : ''), value: p.floors });
            });
            fields.push({ key: 'storey', type: 'number', label: 'Storey height, floor to floor (m)' + (res.storeyFrom === 'level texts' ? ' – from the level marks' : ' – assumed'), value: o.storey });
            fields.push({ key: 'slab', type: 'number', label: 'Slab + floor finish deducted for wall height (m)', value: o.slab });
            fields.push({ key: 'doorH', type: 'number', label: 'Door height (m)', value: o.doorH });
            fields.push({ key: 'winH', type: 'number', label: 'Window height (m)', value: o.winH });
            fields.push({ key: 'sill', type: 'number', label: 'Window sill height (m)', value: o.sill });
            fields.push({ key: 'wetTileH', type: 'number', label: 'Wall tile height in toilets / baths (m)', value: o.wetTileH });
            fields.push({ key: 'kitchenTileH', type: 'number', label: 'Tile band above kitchen counters (m)', value: o.kitchenTileH });
            fields.push({ key: 'counter', type: 'number', label: 'Kitchen counter length in open-plan spaces (m)', value: o.counter || 3 });
            if (first) fields.push({ key: 'units', type: 'select', label: 'Drawing units', value: o.units, options: [{ value: 'auto', label: 'Detect – ' + res.units.name + ' (' + res.units.how + ')' }, { value: 'cm', label: 'Centimetres' }, { value: 'mm', label: 'Millimetres' }, { value: 'm', label: 'Metres' }] });
            const r = await UI().form({
                title: 'Architectural take-off – ' + res.plans.length + ' floor plan' + (res.plans.length > 1 ? 's' : ''),
                message: 'Walls, rooms, doors and windows were read from these plans. Untick old versions or duplicates and check the number of floors each plan stands for.',
                okText: first ? 'Measure' : 'Update', fields
            });
            if (!r) return false;
            if (first && r.units !== o.units && r.units !== 'auto') {
                // units changed: measure again in the chosen units
                UI().loading(true, 'Measuring again…'); await tick();
                try { const again = A().analyse(this.engine.drawing, Object.assign({}, o, { units: r.units, storey: 0 })); Object.keys(res).forEach(k => delete res[k]); Object.assign(res, again); }
                finally { UI().loading(false); }
                o.units = r.units;
            }
            res.plans.forEach((p, i) => { if (r['p' + i] !== undefined) p.on = !!r['p' + i]; if (r['n' + i] !== undefined && r['n' + i] !== '') p.floors = Math.max(0, Math.round(+r['n' + i])); });
            const num = (k, lo, hi) => { const v = +r[k]; return isFinite(v) && v >= lo && v <= hi ? v : res.opts[k]; };
            Object.assign(res.opts, { storey: num('storey', 2.2, 8), slab: num('slab', 0, 1), doorH: num('doorH', 1.5, 4), winH: num('winH', 0.3, 4), sill: num('sill', 0, 2), wetTileH: num('wetTileH', 0, 4), kitchenTileH: num('kitchenTileH', 0, 3), counter: num('counter', 0, 20) });
            if (res.opts.storey !== o.storey) res.storeyFrom = 'entered';
            store.set('opts', { units: o.units || 'auto', slab: res.opts.slab, doorH: res.opts.doorH, winH: res.opts.winH, sill: res.opts.sill, wetTileH: res.opts.wetTileH, kitchenTileH: res.opts.kitchenTileH, counter: res.opts.counter });
            A().recalc(res);
            return true;
        },

        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'arch-takeoff-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', (e) => this.onClick(e));
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } this.showReturn(false); },

        checks() {
            const res = this.res, out = [];
            res.issues.forEach(t => out.push({ t }));
            (res.checks || []).forEach(c => out.push({ t: (c.level === 'info' ? 'ℹ ' : '') + c.t, room: c.room }));
            res.plans.forEach((p, pi) => { if (p.on) p.rooms.forEach((r, ri) => { if (r.flag && !r.off) out.push({ t: p.title + ' – ' + r.name + ': ' + r.flag, room: [pi, ri] }); }); });
            res.boq.forEach(b => { if (b.unit && b.qty === null) out.push({ t: b.desc + ': no quantity' }); });
            return out;
        },

        render() {
            const res = this.res, I = (n, s) => UI().icon(n, s || 18);
            const nCheck = this.checks().length;
            const tabs = [['summary', 'Summary'], ['rooms', 'Rooms'], ['open', 'Doors & windows'], ['walls', 'Walls'], ['boq', 'BOQ'], ['check', 'Check (' + nCheck + ')']];
            const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Architectural take-off</b><small>${esc(this.info.project)} · ${esc(this.info.scope)}</small></div>
                    <button class="to-btn" data-act="redo">${I('settings', 16)}<span>Settings</span></button></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab](res).replace(/<table/g, '<div class="to-x"><table').replace(/<\/table>/g, '</table></div>')}</div>
                <div class="to-foot"><button class="to-btn" data-act="project">Review & price</button><button class="to-btn primary" data-act="xlsx">${I('file', 16)}<span>Export Excel</span></button></div>`;
            if (this.keepScroll) { const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc; this.keepScroll = false; }
        },

        tab_summary(res) {
            const q = res.q, on = res.plans.filter(p => p.on);
            const wallM2 = q.masonry[20] + q.masonry[15] + q.masonry[10];
            const doors = Object.values(q.doors).reduce((s, v) => s + v, 0), wins = Object.values(q.windows).reduce((s, v) => s + v, 0);
            const nCheck = this.checks().length;
            const rows = on.map((p, i) => {
                const ext = p.walls.filter(w => w.ext).reduce((s, w) => s + w.len, 0), int = p.walls.filter(w => !w.ext).reduce((s, w) => s + w.len, 0);
                const net = p.rooms.filter(r => !r.off).reduce((s, r) => s + (r.userArea != null ? r.userArea : r.area || 0), 0);
                return `<tr data-plan="${res.plans.indexOf(p)}"><td>${esc(p.title)}</td><td>×${p.floors}</td><td>${p.rooms.length}</td><td>${f1(net)}</td><td>${f1(ext)}</td><td>${f1(int)}</td><td>${p.doors.length} / ${p.windows.length}</td></tr>`;
            }).join('');
            return `<div class="to-cards">
                    <div class="to-card"><small>Net floor area</small><b>${f0(q.net)} m²</b><span>all floors, finishes basis</span></div>
                    <div class="to-card"><small>Block work</small><b>${f0(wallM2)} m²</b><span>HCB less openings</span></div>
                    <div class="to-card"><small>Doors / windows</small><b>${doors} / ${wins}</b><span>${f1(q.glazing)} m² glazing</span></div>
                    <div class="to-card ${nCheck ? 'warn' : ''}"><small>To check</small><b>${nCheck}</b><span>open the Check tab</span></div>
                </div>
                <h4>Floor plans</h4>
                <table class="to-tbl"><tr><th>Plan</th><th>Floors</th><th>Rooms</th><th>Net m²</th><th>Ext. wall m</th><th>Int. wall m</th><th>Doors / win.</th></tr>${rows}</table>
                <h4>Main quantities</h4>
                <table class="to-tbl"><tr><th>Item</th><th>Qty</th></tr>
                    <tr><td>Internal plaster</td><td>${f0(q.plasterInt)} m²</td></tr><tr><td>External plaster</td><td>${f0(q.plasterExt)} m²</td></tr>
                    <tr><td>Ceiling plaster / paint</td><td>${f0(q.ceiling)} m²</td></tr>
                    ${Object.keys(q.floors).map(m => `<tr><td>${esc(m)}</td><td>${f0(q.floors[m])} m²</td></tr>`).join('')}
                    <tr><td>Skirting</td><td>${f0(q.skirting)} m</td></tr><tr><td>Ceramic wall tile</td><td>${f0(q.wallTile)} m²</td></tr>
                    <tr><td>Internal paint</td><td>${f0(q.paintInt)} m²</td></tr><tr><td>External paint</td><td>${f0(q.paintExt)} m²</td></tr></table>
                <div class="to-note">Drawing units <b>${esc(res.units.name)}</b> (${esc(res.units.how)}) · storey ${f2(res.opts.storey)} m (${esc(res.storeyFrom)}) · walls ${f2(res.opts.storey - res.opts.slab)} m high · doors ${f2(res.opts.doorH)} m, windows ${f2(res.opts.winH)} m high unless set per size.</div>
                <div class="to-note">Room areas are net (inside the walls). Tap a plan to see it, a room in the Rooms tab to check its outline on the drawing.</div>`;
        },

        tab_rooms(res) {
            return res.plans.map((p, pi) => !p.on ? '' : `<h4>${esc(p.title)} <small>×${p.floors}</small></h4>
                <table class="to-tbl"><tr><th>Room</th><th>Type</th><th>Area m²</th><th>Perim. m</th><th>Floor finish</th><th></th></tr>
                ${p.rooms.map((r, ri) => {
                    const A2 = r.userArea != null ? r.userArea : r.area, P2 = r.userPer != null ? r.userPer : r.per;
                    return `<tr data-room="${pi}.${ri}" class="${r.off ? 'off' : r.flag ? 'bad' : ''}"><td>${esc(r.name)}${r.flag ? ' <i>⚠</i>' : ''}</td><td>${esc(r.openPlan ? 'open plan' + (r.kitchenIn ? ' + kitchen' : '') : (TYPE_SHORT[r.userType || r.type] || ''))}</td><td>${r.off ? 'off' : f2(A2)}${r.userArea != null ? '*' : ''}</td><td>${f2(P2)}${r.userPer != null ? '*' : ''}</td><td>${esc(r.material || '–')}</td><td><button class="to-mini" data-redit="${pi}.${ri}">Edit</button></td></tr>`;
                }).join('')}</table>`).join('') + '<div class="to-note">* entered by you. Tap a room to see its outline; Edit to change the area, type, finish or leave it out.</div>';
        },

        tab_open(res) {
            const types = res.types || [];
            if (!types.length) return '<div class="to-empty">No doors or windows found</div>';
            const sizes = res.sizes || {}, auto = res.auto || {};
            const how = g => sizes[g.hKey] ? 'entered' : auto[g.hKey] ? auto[g.hKey].how : /^Shop/.test(g.cat) ? 'ceiling height' : 'standard';
            const tbl = list => list.length ? `<table class="to-tbl"><tr><th>Type</th><th>Category</th><th>Size cm</th><th>No</th><th>Height</th><th></th></tr>${list.map(g => `<tr data-type="${esc(g.code)}"><td><b>${esc(g.code)}</b></td><td>${esc(g.cat)}${g.merged ? '<small class="to-sub">widths ' + esc(g.merged) + ' cm taken as one type</small>' : ''}</td><td>${Math.round(g.w * 100)} × ${Math.round(g.h * 100)}</td><td>${g.count}</td><td>${esc(how(g))}</td><td><button class="to-mini" data-hedit="${esc(g.hKey)}">Height</button></td></tr>`).join('')}</table>` : '<div class="to-empty">None</div>';
            return `<div class="to-actions"><button class="to-btn" data-act="label">${UI().icon('text', 16)}<span>Label on drawing</span></button></div>
                <h4>Doors</h4>${tbl(types.filter(g => g.kind === 'door'))}
                <h4>Windows, ventilators and glazed screens</h4>${tbl(types.filter(g => g.kind === 'window'))}
                <div class="to-note">Every door and window got a type code from its category and size (counts are × floors). “Label on drawing” writes the codes on the plans (layer FC-OPENING-TYPES, undo removes them). Heights come from the elevations where drawn, otherwise the standard size – tap Height to set one from the schedule.</div>`;
        },

        tab_walls(res) {
            const H = res.opts.storey - res.opts.slab;
            return res.plans.map(p => {
                if (!p.on) return '';
                const basement = /BASEMENT|CELLAR|UNDER\s*GROUND/i.test(p.title);
                const rows = [25, 20, 15, 10].map(c => {
                    const L = p.walls.filter(w => w.cls === c); if (!L.length) return '';
                    const e = L.filter(w => w.ext).reduce((s, w) => s + w.len, 0), i = L.filter(w => !w.ext).reduce((s, w) => s + w.len, 0);
                    return `<tr><td>${c} cm</td><td>${f1(e)}${basement && e ? ' (RC)' : ''}</td><td>${f1(i)}</td><td>${f1(((basement ? 0 : e) + i) * H)}</td></tr>`;
                }).join('');
                return `<h4>${esc(p.title)} <small>×${p.floors}</small></h4><table class="to-tbl"><tr><th>Wall</th><th>External m</th><th>Internal m</th><th>Gross m² / floor</th></tr>${rows || '<tr><td colspan="4">No walls read</td></tr>'}</table>`;
            }).join('') + `<div class="to-note">Wall thickness as drawn: 20 cm (incl. 18–32 cm), 15 cm, 10 cm. Gross area = centre-line length × ${f2(H)} m; the BOQ deducts doors and windows. Basement perimeter walls are taken as RC retaining walls.</div>`;
        },

        tab_boq(res) {
            return `<table class="to-tbl boq"><tr><th>Item</th><th>Description</th><th>Unit</th><th>Qty</th></tr>${res.boq.map((it, i) => it.head
                ? `<tr class="head"><td colspan="4">${esc(it.head)}</td></tr>`
                : it.sub ? `<tr class="sub"><td></td><td colspan="3"><i>${esc(it.desc)}</i></td></tr>`
                    : `<tr data-boq="${i}" class="${it.unit && it.qty === null ? 'bad' : ''}"><td>${esc(it.no)}</td><td>${esc(it.desc)}${it.note ? '<small class="to-sub">' + esc(it.note) + '</small>' : ''}</td><td>${esc(it.unit)}</td><td>${it.qty === null ? '<b>enter</b>' : f2(it.qty)}${it.userQty !== undefined ? '*' : ''}</td></tr>`).join('')}</table>
                <div class="to-note">Tap a quantity to change it (* = entered, kept when the take-off is recalculated). Rates and amounts go in the Excel file or in Review & price.</div>`;
        },

        tab_check(res) {
            const list = this.checks();
            return list.length ? `<table class="to-tbl">${list.map((c, i) => `<tr data-chk="${i}"><td>${esc(c.t)}</td></tr>`).join('')}</table>` : '<div class="to-empty">Nothing to check</div>';
        },

        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-room],[data-redit],[data-type],[data-hedit],[data-boq],[data-plan],[data-chk]');
            if (!t) return;
            const res = this.res;
            if (t.dataset.tab) { this.tab = t.dataset.tab; this.render(); return; }
            if (t.dataset.act === 'close') return this.close();
            if (t.dataset.act === 'redo') { if (await this.settings(res, false)) { this.info.scope = res.plans.filter(p => p.on).length + ' floor plan(s)'; this.render(); } return; }
            if (t.dataset.act === 'xlsx') return this.exportXlsx();
            if (t.dataset.act === 'project') return this.sendToProject();
            if (t.dataset.act === 'label') return this.labelOnDrawing();
            if (t.dataset.redit) { e.stopPropagation(); const [pi, ri] = t.dataset.redit.split('.').map(Number); return this.editRoom(pi, ri); }
            if (t.dataset.hedit) { e.stopPropagation(); return this.editHeight(t.dataset.hedit); }
            if (t.dataset.room) { const [pi, ri] = t.dataset.room.split('.').map(Number); return this.showRoom(res.plans[pi].rooms[ri]); }
            if (t.dataset.type) {
                const g = (res.types || []).find(x => x.code === t.dataset.type);
                if (g && g.items.length) { const o = g.items[0].o; return this.showAt(o.mid, g.code + ' · ' + Math.round(g.w * 100) + ' × ' + Math.round(g.h * 100), [o.p1, o.p2]); }
                return;
            }
            if (t.dataset.boq !== undefined) return this.editBoq(+t.dataset.boq);
            if (t.dataset.plan !== undefined) { const p = res.plans[+t.dataset.plan]; return this.showBox(p.box, p.title); }
            if (t.dataset.chk !== undefined) { const c = this.checks()[+t.dataset.chk]; if (c && c.room) return this.showRoom(res.plans[c.room[0]].rooms[c.room[1]]); }
        },

        async editRoom(pi, ri) {
            const res = this.res, r = res.plans[pi].rooms[ri];
            const fin = r.userFinish || r.material || '';
            const v = await UI().form({
                title: r.name, message: (r.how || '') + (r.flag ? ' – ' + r.flag : '') + (r.label ? ' · drawing says ' + r.label + ' m²' : ''), okText: 'Save',
                fields: [
                    { key: 'name', label: 'Name', type: 'text', value: r.name },
                    { key: 'type', label: 'Type', type: 'select', value: r.userType || r.type, options: TYPES.map(([value, label]) => ({ value, label })) },
                    { key: 'area', label: 'Area (m²) – measured ' + f2(r.area) + ', empty = measured', type: 'text', value: r.userArea != null ? r.userArea : '' },
                    { key: 'per', label: 'Perimeter (m) – measured ' + f2(r.per) + ', empty = measured', type: 'text', value: r.userPer != null ? r.userPer : '' },
                    { key: 'fin', label: 'Floor finish', type: 'select', value: FINISHES.includes(fin) ? fin : (fin ? '__c' : FINISHES[0]), options: FINISHES.map(x => ({ value: x, label: x })).concat(fin && !FINISHES.includes(fin) ? [{ value: '__c', label: fin }] : []) },
                    { key: 'on', type: 'checkbox', value: !r.off, label: 'Include', checkLabel: 'Count this room' }
                ]
            });
            if (!v) return;
            r.name = v.name || r.name; r.userType = v.type !== r.type ? v.type : undefined;
            r.userArea = numOrUndef(v.area); r.userPer = numOrUndef(v.per);
            if (v.fin !== '__c') r.userFinish = v.fin;
            r.off = !v.on;
            if (r.userArea != null && r.flag && /enter the area|not found/.test(r.flag)) r.flag = '';
            A().recalc(res); this.keepScroll = true; this.render();
        },

        async editHeight(key) {
            const res = this.res, kind = key[0], w = +key.slice(1);
            res.sizes = res.sizes || {};
            const cur = res.sizes[key] ? res.sizes[key].h : (kind === 'D' ? res.opts.doorH : res.opts.winH);
            const v = await UI().form({ title: (kind === 'D' ? 'Door ' : 'Window ') + Math.round(w * 100) + ' cm wide', okText: 'Save', fields: [{ key: 'h', label: 'Height (cm)', type: 'number', value: Math.round(cur * 100) }] });
            if (!v) return;
            const h = +v.h / 100;
            if (h > 0.2 && h < 5) res.sizes[key] = { h }; else delete res.sizes[key];
            A().recalc(res); this.keepScroll = true; this.render();
        },

        async editBoq(i) {
            const it = this.res.boq[i];
            if (!it || it.head || !it.unit) return;
            const v = await UI().form({ title: 'Quantity', message: it.desc + (it.calc !== undefined ? ' · calculated ' + f2(it.calc) : ''), okText: 'Save', fields: [{ key: 'q', label: 'Quantity (' + it.unit + ') – empty = calculated', type: 'text', value: it.userQty !== undefined ? it.qty : '' }] });
            if (!v) return;
            const over = this.res.over = this.res.over || {}, key = it.desc + '|' + it.unit;
            const q = numOrUndef(v.q); if (q === undefined) delete over[key]; else over[key] = q;
            A().recalc(this.res); this.keepScroll = true; this.render();
        },

        // ── show on the drawing ──
        goModel() { const eng = this.engine; if (eng.space !== 'model') { eng.setSpace('model'); if (global.cadAfterSpace) global.cadAfterSpace(); } },
        showRoom(r) {
            if (!r) return;
            const eng = this.engine; this.goModel();
            const pts = r.poly && r.poly.length ? r.poly : [r.at];
            const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
            const pad = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys), (r.src && r.src.h || 10) * 20) * 0.6;
            eng.zoomToBox(Math.min(...xs) - pad, Math.min(...ys) - pad, Math.max(...xs) + pad, Math.max(...ys) + pad, 0.05);
            const A2 = r.userArea != null ? r.userArea : r.area;
            if (global.cadTools) global.cadTools.measureOverlay = { type: 'multi', path: r.poly ? r.poly.concat([r.poly[0]]) : null, pts: [r.at], lines: [], label: r.name + ' · ' + f2(A2) + ' m²', labelAt: r.at };
            eng.render(); this.leave();
        },
        showAt(p, label, seg) {
            const eng = this.engine; this.goModel();
            const r = 150 / ((this.res && this.res.units.k) ? this.res.units.k * 100 : 1);
            eng.zoomToBox(p.x - r, p.y - r * 0.7, p.x + r, p.y + r * 0.7, 0.05);
            if (global.cadTools) global.cadTools.measureOverlay = { type: 'multi', lines: seg ? [{ a: seg[0], b: seg[1], label }] : [], pts: [p], label, labelAt: p, ticks: true };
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
            let b = document.getElementById('ato-return');
            if (on && !b) {
                b = document.createElement('button'); b.id = 'ato-return'; b.className = 'to-return';
                b.innerHTML = UI().icon('list', 16) + '<span>Back to take-off</span>';
                b.addEventListener('click', () => { if (global.cadTools) global.cadTools.measureOverlay = null; this.engine.render(); this.open(); this.showReturn(false); });
                document.body.appendChild(b);
            } else if (!on && b) b.remove();
        },

        /** Write the type codes on the plans (own layer, replaces earlier labels, undoable). */
        labelOnDrawing() {
            const res = this.res, eng = this.engine, d = eng.drawing, tools = global.cadTools, Core = global.CadCore;
            const LAYER = 'FC-OPENING-TYPES';
            d.layers = d.layers || {};
            if (!d.layers[LAYER]) d.layers[LAYER] = { name: LAYER, color: '#FFD54A', visible: true };
            const before = d.entities.length;
            d.entities = d.entities.filter(e => e.layer !== LAYER);
            const removed = before - d.entities.length;
            let n = 0;
            for (const p of res.plans) {
                if (!p.on) continue;
                const k = res.units.k * (p.kScale || 1), h = 0.2 / k;
                for (const o of p.doors.concat(p.windows)) {
                    if (!o.code || !o.mid) continue;
                    const w = 0.6 * h * o.code.length;
                    d.entities.push({ id: Core.newId ? Core.newId('TEXT') : 'TEXT_' + Math.random().toString(36).slice(2), type: 'TEXT', layer: LAYER, color: null, linetype: null, x: o.mid.x - w / 2, y: o.mid.y - h / 2, height: h, rotation: 0, text: o.code });
                    n++;
                }
            }
            if (eng.invalidate) eng.invalidate();
            if (tools && tools.saveState) tools.saveState();
            if (global.cadApp && global.cadApp.refreshLayers) global.cadApp.refreshLayers();
            const first = res.plans.find(p => p.on);
            if (first) this.showBox(first.box, n + ' door / window labels placed' + (removed ? ' (earlier labels replaced)' : '') + ' – layer ' + LAYER);
        },

        // ── outputs ──
        async exportXlsx() {
            if (global.Pro && !global.Pro.allow('TAKEOFF_EXPORT')) return;
            UI().loading(true, 'Building Excel file…'); await tick();
            try { saveFile(fileBase(this.info.project) + ' - architectural takeoff.xlsx', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet', A().toWorkbook(this.res, this.info)); }
            catch (e) { console.error(e); UI().alert('Export failed', '<p>' + esc(e.message || e) + '</p>'); }
            finally { UI().loading(false); }
        },

        /** Put the architectural BOQ into the project's take-off (replacing an earlier one) and open the estimate. */
        async sendToProject() {
            const P = global.ProjectUI, C = global.ProjectCore;
            if (!P || !C) return UI().toast('Projects are not available');
            try {
                if (!P.project) await P.create();
                if (P.project && !P.document) await P.attach();
                if (!P.document) return;
                const doc = P.document;
                if (!doc.takeoff) doc.takeoff = { boq: [], issues: [], rows: [], conc: [], opts: { units: this.res.units.name }, drawingSignature: C.hash(this.engine.drawing) };
                doc.takeoff.boq = doc.takeoff.boq.filter(r => !r.arch).concat(C.copy(this.res.boq.map(r => Object.assign({}, r, { src: r.src ? { t: r.src.t, x: r.src.x, y: r.src.y, h: r.src.h, frame: r.src.frame } : null }))));
                if (!doc.info) doc.info = { project: this.info.project, company: this.info.company, scope: 'Architectural take-off' };
                doc.archInfo = { at: new Date().toISOString(), plans: this.res.plans.filter(p => p.on).map(p => p.title + ' ×' + p.floors) };
                if (global.TakeoffUI && TakeoffUI.res && TakeoffUI.engine === this.engine) TakeoffUI.res.boq = TakeoffUI.res.boq.filter(r => !r.arch).concat(C.copy(doc.takeoff.boq.filter(r => r.arch)));
                C.audit(P.project, 'Architectural take-off', doc.name);
                await P.persist();
                this.close();
                P.open('estimate');
            } catch (e) { console.error(e); if (P.error) P.error(e); else UI().alert('Could not add to the project', '<p>' + esc(e.message || e) + '</p>'); }
        }
    };

    function numOrUndef(v) { const n = parseFloat(String(v === null || v === undefined ? '' : v).replace(',', '.')); return isFinite(n) && n >= 0 ? n : undefined; }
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

    global.ArchTakeoffUI = ArchTakeoffUI;
})(window);
