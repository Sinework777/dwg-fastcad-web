/**
 * Services design screen: the open architectural drawing → proposed electrical and sanitary design.
 * Tabs: Rooms (what every room gets – tap to change), Electrical (boards, circuits, sizes),
 * Sanitary (fixtures, stacks, pipes, tank, septic tank), Check, Basis (every rule and its source).
 * "Electrical drawing" / "Sanitary drawing" open the generated drawing; "Calculations" saves the workbook.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const D = () => global.MepDesign;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const tick = () => new Promise(res => setTimeout(res, 40));
    const r1 = v => Math.round(v * 10) / 10, r2 = v => Math.round(v * 100) / 100;
    const store = { get(k, d) { try { const v = localStorage.getItem('fc.mepdesign.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } }, set(k, v) { try { localStorage.setItem('fc.mepdesign.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } } };
    const XLSX = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    const fileBase = n => String(n).replace(/\.(dwg|dxf)$/i, '').replace(/[\\/:*?"<>|]+/g, ' ').trim() || 'Building';
    function saveFile(name, mime, bytes) {
        const B = global.AndroidBridge;
        if (B && B.saveFile) { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000)); B.saveFile(name, mime, btoa(s)); return; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([bytes], { type: mime })); a.download = name; document.body.appendChild(a); a.click();
        setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 2000);
    }

    const MepDesignUI = {
        el: null, engine: null, src: null, des: null, tab: 'rooms', opts: null, name: '', sh: null,

        async start(engine, tab) {
            this.engine = engine; const want = ['el', 'sn', 'vent'].includes(tab) ? tab : null;
            const a = global.cadApp, d = engine && engine.drawing;
            if (!(a && a.started && a.started() && d && (d.entities || []).length)) return UI().alert('Open the architectural drawing first', '<p>The electrical and sanitary design is worked out from the floor plans of the drawing that is open: rooms, doors, wet rooms and floors.</p>');
            if (d._mepDesigned && this.des) { if (want) this.tab = want; return this.open(); }        // back to the design to make the other drawing
            if (d._mepDesigned) return UI().alert('This is a generated drawing', '<p>Open the architectural drawing again to change the design. This drawing can be edited with the drawing tools and measured with the Sanitary / Electrical take-off.</p>');
            this.src = d; this.name = (a.name && a.name()) || 'Drawing';
            this.opts = Object.assign({}, store.get('opts', {}), { over: {} });
            this.sh = null;
            if (!await this.compute()) return;
            this.tab = want || 'rooms'; this.open();
        },
        async compute() {
            UI().loading(true, 'Reading the floor plans and designing the services…'); await tick();
            try { this.des = D().design(this.src, this.opts); }
            catch (e) { console.error(e); UI().loading(false); UI().alert('The services could not be designed', '<p>' + esc(e.message || e) + '</p>'); return false; }
            UI().loading(false); return true;
        },
        open() {
            if (!this.el) { const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'mep-design-panel'; document.body.appendChild(el); this.el = el; el.addEventListener('click', e => this.onClick(e)); }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },

        /** Title block fields, shared with the structural drafting (same consultant, names and paper on every set). */
        titleInfo() {
            let p = {}; try { p = JSON.parse(localStorage.getItem('fc.sd.params') || '{}') || {}; } catch (e) { p = {}; }
            const own = store.get('title', {}), o = { project: fileBase(this.name) };
            for (const k of ['paper', 'consultant', 'consultantAddress', 'designedBy', 'drawnBy', 'checkedBy', 'approvedBy']) if (p[k]) o[k] = p[k];
            return Object.assign(o, own);
        },
        /** The services drawings as issued sets: A1 sheets with a title block, one plan per sheet. */
        async sheets() {
            const SS = global.ServiceSheets;
            if (!SS || !global.StructDrafter) return UI().alert('Sheets', '<p>The sheet module did not load.</p>');
            UI().loading(true, 'Laying out the sheets…'); await tick();
            try { const r = SS.make(this.src, this.des, this.titleInfo()); this.sh = { sets: r.sets, coord: r.coordination, layers: r.layers, set: this.sh ? this.sh.set : 0, i: 0, view: this.sh && this.sh.view === 'coord' ? 'coord' : 'sheet' }; }
            catch (e) { console.error(e); UI().loading(false); return UI().alert('The sheets could not be made', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false); this.render();
        },
        async editTitle() {
            const t = this.titleInfo(), F = [['project', 'Project'], ['client', 'Client'], ['location', 'Location'], ['consultant', 'Consultant / firm'], ['consultantAddress', 'Consultant address, phone'], ['projectNo', 'Project No.'], ['designedBy', 'Designed by'], ['drawnBy', 'Drawn by'], ['checkedBy', 'Checked by'], ['approvedBy', 'Approved by']];
            const v = await UI().form({ title: 'Title block', okText: 'Use', message: 'These go on every sheet. The consultant and the names are shared with the structural drawings.', fields: [{ key: 'paper', type: 'select', label: 'Paper size', value: t.paper || 'A1', options: ['A1', 'A0', 'A2'].map(q => ({ value: q, label: q })) }].concat(F.map(([k, label]) => ({ key: k, type: 'text', label, value: t[k] || '' }))) });
            if (!v) return;
            const own = {}; for (const k of ['project', 'client', 'location', 'projectNo']) if (String(v[k] || '').trim()) own[k] = String(v[k]).trim();
            store.set('title', own);
            let p = {}; try { p = JSON.parse(localStorage.getItem('fc.sd.params') || '{}') || {}; } catch (e) { p = {}; }
            for (const k of ['paper', 'consultant', 'consultantAddress', 'designedBy', 'drawnBy', 'checkedBy', 'approvedBy']) p[k] = String(v[k] || '').trim();
            try { localStorage.setItem('fc.sd.params', JSON.stringify(p)); } catch (e) { /* ignore */ }
            return this.sheets();
        },
        renderSheets() {
            const I = (n, s) => UI().icon(n, s || 18), sh = this.sh, S = global.StructDrafter, set = sh.sets[sh.set], dr = set.sheets[Math.min(sh.i, set.sheets.length - 1)], nC = sh.coord.length;
            const tabs = sh.sets.map((q, k) => `<button class="${sh.view === 'sheet' && k === sh.set ? 'on' : ''}" data-set="${k}">${esc(q.label)} (${q.sheets.length})</button>`).join('') + `<button class="${sh.view === 'coord' ? 'on' : ''}" data-set="coord">Coordination (${nC})</button>`;
            const coord = () => `<div class="to-body"><div class="to-note" style="margin-top:0">Where the services meet the structure, from the grid and columns read off the same plans. Settle each one before the drawings are issued.</div>
                ${nC ? sh.coord.map(c => `<div class="sd-issue"><span class="fb-lv ${c.kind === 'must' ? 'low' : 'check'}">${c.kind === 'must' ? 'Must be settled' : 'Check'}</span> ${esc(c.text)}<i>${esc(c.floor)}</i></div>`).join('') : '<div class="sd-empty"><b>Nothing found</b><span>No stack stands on a beam line or at a column, and no drain run crosses a beam line.</span></div>'}</div>`;
            const body = sh.view === 'coord' ? coord() : `<div class="sd-sheet"><div class="sd-bar"><select class="input" data-sheet="1">${set.sheets.map((q, k) => `<option value="${k}"${q === dr ? ' selected' : ''}>${esc(q.id + '  ' + q.title)}</option>`).join('')}</select>
                    <button class="to-btn" data-act="sh-prev"${sh.i ? '' : ' disabled'}><span>‹</span></button><button class="to-btn" data-act="sh-next"${sh.i < set.sheets.length - 1 ? '' : ' disabled'}><span>›</span></button></div>
                    <div class="sd-cap">Sheet ${sh.i + 1} of ${set.sheets.length} · ${esc(dr.sheet.paper + ' · 1:' + dr.sheet.S)}<small>drag to pan, pinch / wheel to zoom</small></div>
                    <div class="sd-view">${S.toSvg(dr, sh.layers).replace('<svg ', '<svg style="width:100%;height:100%;display:block;touch-action:none" ')}</div></div>`;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="sh-back" aria-label="Back">${I('x')}</button>
                    <div class="to-title"><b>Services drawings</b><small>${esc(this.name)} · ${sh.sets.reduce((t, q) => t + q.sheets.length, 0)} sheets on ${esc(dr.sheet.paper)} · draft for an engineer to check</small></div>
                    <button class="to-btn" data-act="sh-title"><span>Title block</span></button></div>
                <div class="to-tabs">${tabs}</div>${body}
                <div class="to-foot"><button class="to-btn" data-act="sh-back"><span>‹ Design</span></button><button class="to-btn primary" data-act="sh-save">${I('save', 16)}<span>Save PDF and DXF</span></button></div>`;
            const svg = this.el.querySelector('.sd-view svg');
            if (svg && global.StructDrafterUI) global.StructDrafterUI.panZoom(svg);
            if (!this.shBound) { this.shBound = true; this.el.addEventListener('change', e => { if (e.target.dataset.sheet && this.sh) { this.sh.i = +e.target.value; this.render(); } }); }
        },
        async saveSheets() {
            const sh = this.sh, S = global.StructDrafter, base = fileBase(this.name), enc = t => new TextEncoder().encode(t);
            for (const q of sh.sets) {
                const tag = q.key.toUpperCase();
                saveFile(base + ' - ' + tag + ' drawings.pdf', 'application/pdf', S.toPdf(q.sheets, sh.layers)); await tick();
                saveFile(base + ' - ' + tag + ' drawings.dxf', 'application/dxf', enc(S.toDxf(q.sheets, sh.layers))); await tick();
            }
            if (sh.coord.length) saveFile(base + ' - coordination.txt', 'text/plain', enc('SERVICES AND STRUCTURE - COORDINATION\r\n' + base + '\r\n\r\n' + sh.coord.map((c, i) => (i + 1) + '. [' + c.floor + '] ' + (c.kind === 'must' ? 'MUST BE SETTLED: ' : 'CHECK: ') + c.text).join('\r\n\r\n') + '\r\n'));
            UI().toast('Saved the electrical, sanitary and ventilation sets as PDF and DXF' + (sh.coord.length ? ', and the coordination list' : ''));
        },

        render() {
            if (this.sh) return this.renderSheets();
            const I = (n, s) => UI().icon(n, s || 18), des = this.des, nCheck = des.el.checks.length + des.sn.checks.length;
            const tabs = [['rooms', 'Rooms'], ['el', 'Electrical'], ['sn', 'Sanitary'], ['vent', 'Ventilation'], ['check', 'Check (' + nCheck + ')'], ['basis', 'Basis']];
            const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Services design</b><small>${esc(this.name)} · electrical · sanitary · ventilation · ${des.floors.length} plan(s)</small></div>
                    <button class="to-btn" data-act="settings">${I('settings', 16)}<span>Settings</span></button></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab](des).replace(/<table/g, '<div class="to-x"><table').replace(/<\/table>/g, '</table></div>')}</div>
                <div class="to-foot"><button class="to-btn" data-act="xlsx">${I('file', 16)}<span>Calculations</span></button><button class="to-btn" data-act="draw-el">EL in viewer</button><button class="to-btn" data-act="draw-sn">SN in viewer</button><button class="to-btn primary" data-act="sheets">${I('grid', 16)}<span>A1 sheets</span></button></div>`;
            if (this.keepScroll) { const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc; this.keepScroll = false; }
        },

        tab_rooms(des) {
            const el = des.el, sn = des.sn, t = c => el.tot[c] || 0;
            const cards = `<div class="to-cards">
                <div class="to-card"><small>Light points</small><b>${t('L_CEIL') + t('L_FLUO') + t('L_WALL')}</b><span>${t('SW_1') + t('SW_2') + t('SW_2W')} switches</span></div>
                <div class="to-card"><small>Socket outlets</small><b>${t('SO_1')}</b><span>${t('SO_20')} cooker / heater points</span></div>
                <div class="to-card"><small>Maximum demand</small><b>${r1(el.main.lineA)} A</b><span>${el.main.three ? 'per phase, three-phase' : 'single-phase'}, main ${el.main.In} A</span></div>
                <div class="to-card"><small>Sanitary fixtures</small><b>${['WC', 'HB', 'SH', 'BT', 'KS', 'BD', 'UR'].reduce((s, c) => s + (sn.tot[c] || 0), 0)}</b><span>${sn.stacks.length} stack(s), ${sn.people} persons</span></div></div>`;
            const rows = des.floors.map(f => `<tr class="head"><td colspan="6">${esc(f.title)}${f.floors > 1 ? ' × ' + f.floors : ''}</td></tr>` + f.rooms.map(r => {
                const b = el.boards.find(q => q.floor === f.title), p = b ? b.pts.filter(q => q.room === r.id) : [];
                const extra = [p.some(q => q.cat === 'TV') ? 'TV' : '', p.some(q => q.cat === 'DATA') ? 'data' : '', r.el.cooker ? 'cooker' : '', r.el.heater ? 'heater' : ''].filter(Boolean).join(', ');
                return `<tr data-room="${esc(r.id)}"><td>${esc(r.name)}<small class="to-sub">${esc(r.K.n)} · ${r1(r.area)} m²${r.open ? ' · walls not closed' : ''}</small></td><td class="num">${r.el.lights.length}<small class="to-sub">${r.el.luxGot} lx</small></td><td class="num">${r.el.sockets.length}</td><td>${esc(extra || '–')}</td><td>${r.sn ? esc(r.sn.fx.map(q => q.cat).join(' ') + (r.sn.wh ? ' WH' : '')) : '–'}</td></tr>`;
            }).join('')).join('');
            return `${cards}<h4>Rooms <small>tap a room to change what it gets</small></h4>
                <table class="to-tbl md"><tr><th>Room</th><th>Lights</th><th>Sockets</th><th>Other</th><th>Fixtures</th></tr>${rows}</table>
                <div class="to-note">Lights come from the lighting level of the room and its area; sockets, TV and data points from the kind of room; sanitary fixtures from the plan where they are drawn, otherwise from the kind of room. WC = water closet, HB = basin, SH = shower, BT = bath, KS = kitchen sink, FD = floor drain, WH = water heater.</div>`;
        },
        tab_el(des) {
            const el = des.el;
            const boards = el.boards.map(b => `<h4>${esc(b.name)} <small>in ${esc(b.at || '')} · ${esc(b.floor)}${b.floors > 1 ? ' × ' + b.floors : ''} · demand ${r1(b.demandA)} A · breaker ${b.In} A · feeder ${b.feeder.cores}×${b.feeder.mm2} mm²</small></h4>
                <table class="to-tbl md"><tr><th>Circuit</th><th>Serves</th><th>Load</th><th>Breaker</th><th>Cable</th><th>Run</th><th>Drop</th></tr>${b.circuits.map(c => `<tr><td><b>${c.id}</b></td><td>${esc(c.desc)}${c.rcd ? '<small class="to-sub">30 mA RCD</small>' : ''}</td><td class="num">${Math.round(c.W)} W<small class="to-sub">${r1(c.Ib)} A</small></td><td class="num">${c.In} A</td><td class="num">${c.mm2} mm²</td><td class="num">${Math.round(c.len)} m</td><td class="num">${c.vd} %</td></tr>`).join('')}</table>`).join('');
            return `<div class="to-cards"><div class="to-card"><small>Supply</small><b class="dg-fact">${el.main.three ? '380 / 230 V three-phase' : '230 V single-phase'}</b><span>50 Hz</span></div>
                <div class="to-card"><small>Maximum demand</small><b>${r1(el.main.lineA)} A</b><span>${el.main.three ? 'per phase · ' : ''}${el.main.kW} kVA after diversity</span></div>
                <div class="to-card"><small>Main breaker</small><b>${el.main.In} A</b><span>${el.main.device}, cable ${el.main.runs > 1 ? el.main.runs + ' × ' : ''}${el.main.cable} mm² copper</span></div>
                <div class="to-card"><small>Boards</small><b>${el.boards.length}</b><span>${el.boards.reduce((s, b) => s + b.circuits.length, 0)} circuits drawn</span></div></div>
                <h4>Main supply, earthing and lightning</h4><table class="to-tbl md">
                ${el.main.transformer ? `<tr><td><b>Transformer</b></td><td>${el.main.transformer} kVA, with a ${el.main.kvar} kvar capacitor bank<small class="to-sub">demand ${el.main.kW} kVA is above ${des.opts.transformerFrom} kVA</small></td></tr>` : ''}
                ${el.motors.map(m => `<tr><td><b>${esc(m.id === 'LIFT' ? 'Lift' : 'Pump')}</b></td><td>${m.kW} kW, ${r1(m.I)} A · ${m.In} A breaker · ${m.three ? '4×' : '3×'}${m.mm2} mm²<small class="to-sub">${esc(m.desc)}</small></td></tr>`).join('')}
                <tr><td><b>Earth electrode</b></td><td>${el.earth.n} rod(s) Ø16 × 3.0 m, about ${el.earth.R} Ω<small class="to-sub">soil ${el.earth.rho} Ω·m assumed, target ${el.earth.target} Ω${el.earth.ok ? '' : ' – not reached'}</small></td></tr>
                <tr><td><b>Earthing conductors</b></td><td>protective ${el.earth.pe} mm² · earthing ${el.earth.conductor} mm² · bonding ${el.earth.bond} mm² copper</td></tr>
                <tr><td><b>Lightning protection</b></td><td>${el.lps.need ? `${el.lps.mesh} m roof mesh, ${el.lps.down} down conductors (one per ${el.lps.spacing} m of perimeter)` : 'Not required'}<small class="to-sub">${el.lps.Nd} strikes a year expected, ${el.lps.Nc} tolerable · building ${el.lps.L} × ${el.lps.W} × ${el.lps.H} m</small></td></tr>
                </table>${boards}
                <div class="to-note">Designed to CES 162:2015 (ES-10): breaker not above the cable rating, voltage drop within 4 % from the supply to any point (1.5 % feeder + 2.5 % final circuit), demand by the ES-10 cl. 6.5 method, 30 mA RCD on socket, dwelling lighting and bathroom circuits (IEC practice). Breaking capacity ${el.main.kA} kA at the main board, ${el.main.boardKA} kA in floor boards. The drawing also carries the single-line diagram, the earth pit and the roof lightning conductors.</div>`;
        },
        tab_sn(des) {
            const sn = des.sn, N = D().FIX;
            const fx = Object.entries(sn.tot).filter(([c]) => N[c]).map(([c, n]) => `<tr><td>${esc(N[c].n)}</td><td class="num">${n}</td><td class="num">${N[c].dfu}</td><td class="num">${N[c].w || '–'}</td><td class="num">Ø${N[c].waste}</td></tr>`).join('');
            const st = sn.stacks.map(s => `<tr><td><b>${s.id}</b></td><td class="num">${s.levels}</td><td class="num">${Math.round(s.dfu)}</td><td class="num">Ø${s.size}</td><td>${s.vent ? 'Ø' + s.vent : 'stack vent'}</td><td class="num">${r1(s.wsfu)}</td><td class="num">${r2(s.q)} l/s</td><td class="num">Ø${s.riser}</td></tr>`).join('');
            const NM = { ws: 'Cold water, PPR', hot: 'Hot water, PPR', ww: 'Soil and waste, uPVC', vent: 'Vent, uPVC' };
            const pipes = Object.entries(sn.pipeTot).sort().map(([k, v]) => { const [sys, size] = k.split('|'); return `<tr><td>${NM[sys] || sys}</td><td class="num">Ø${size}</td><td class="num">${r1(v)} m</td></tr>`; }).join('');
            return `<div class="to-cards"><div class="to-card"><small>Water demand</small><b>${Math.round(sn.day).toLocaleString()} l/day</b><span>${sn.people} persons × ${des.opts.perCapita} l</span></div>
                <div class="to-card"><small>Roof tank</small><b>${sn.tank.toLocaleString()} l</b><span>${sn.pump ? 33 : Math.round(des.opts.tankShare * 100)} % of a day</span></div>
                <div class="to-card"><small>Septic tank</small><b>${sn.septic.V} m³</b><span>${sn.septic.L} × ${sn.septic.W} × ${sn.septic.depth} m</span></div>
                ${sn.pump ? `<div class="to-card"><small>Ground reservoir</small><b>${sn.reservoir.toLocaleString()} l</b><span>67 % of a day</span></div><div class="to-card"><small>Transfer pump</small><b>${sn.pump.kW} kW</b><span>${sn.pump.Q} l/s at ${sn.pump.H} m, duty + standby</span></div>` : ''}
                <div class="to-card"><small>Soak-away</small><b>${sn.soak.area} m²</b><span>${sn.soak.trenches} trench(es) 0.6 × ${sn.soak.each} m at ${sn.soak.Vp} s/mm</span></div>
                <div class="to-card"><small>Rain water</small><b>${sn.nDP} × Ø110</b><span>${Math.round(sn.roof)} m² of roof</span></div></div>
                <h4>Fixtures</h4><table class="to-tbl md"><tr><th>Fixture</th><th>No</th><th>Drain units</th><th>Supply units</th><th>Waste pipe</th></tr>${fx}</table>
                <h4>Stacks and risers</h4>${st ? `<table class="to-tbl md"><tr><th>Stack</th><th>Floors</th><th>Drain units</th><th>Soil stack</th><th>Vent</th><th>Supply units</th><th>Flow</th><th>Riser</th></tr>${st}</table>` : '<div class="to-note">No wet rooms were found.</div>'}
                <h4>Pipes <small>drawn runs, stacks and risers</small></h4><table class="to-tbl md"><tr><th>Pipe</th><th>Size</th><th>Length</th></tr>${pipes}</table>
                <div class="to-note">Drainage units, waste sizes, stack capacity, gradients, tank and septic tank follow CES 161:2015 (ES-9); water pipes are sized by the International Plumbing Code fixture-unit method at no more than ${des.opts.vmax} m/s.</div>`;
        },
        tab_vent(des) {
            const v = des.vent || { fans: [], total: 0, Q: 0 };
            const rows = v.fans.map(f => `<tr><td>${esc(f.floor)}${f.floors > 1 ? ' × ' + f.floors : ''}</td><td><b>${esc(f.room)}</b></td><td class="num">${f.area} m²</td><td class="num">${f.ach}</td><td class="num">${f.Q} m³/h</td><td class="num">${f.n} × Ø${f.dia}</td></tr>`).join('');
            return `<div class="to-cards"><div class="to-card"><small>Exhaust fans</small><b>${v.total}</b><span>rooms with no window</span></div>
                <div class="to-card"><small>Total exhaust</small><b>${Math.round(v.Q).toLocaleString()} m³/h</b><span>all floors</span></div></div>
                ${rows ? `<table class="to-tbl md"><tr><th>Floor</th><th>Room</th><th>Area</th><th>Air changes / h</th><th>Flow</th><th>Fan</th></tr>${rows}</table>` : '<div class="to-note">Every toilet, bathroom and kitchen has a window on the plans, so no exhaust fan is required by ES-11.</div>'}
                <div class="to-note">CES 163:2015 (ES-11) Table 2.1: a room with no window to outside air needs mechanical ventilation – toilets and bathrooms 10 air changes an hour, on a ceiling height of at most 2.5 m. Fans are drawn on the electrical layout and discharge straight to outside. If a window was missed on the plan, the room is listed here in error: check the plan.</div>`;
        },
        tab_check(des) {
            const list = des.el.checks.map(t => ['Electrical', t]).concat(des.sn.checks.map(t => ['Sanitary', t]), ((des.vent || {}).checks || []).map(t => ['Ventilation', t]));
            return `<table class="to-tbl md">${list.map(([k, t]) => `<tr><td><span class="fb-lv check">${k}</span></td><td>${esc(t)}</td></tr>`).join('')}</table>
                <div class="to-note">The generated drawings are ordinary drawings: after opening one, move, delete or add symbols and pipes with the drawing tools, then run the Electrical or Sanitary take-off on it for the bill of quantities.</div>`;
        },
        tab_basis() {
            const ST = { code: ['ok', 'From the code'], practice: ['check', 'General practice'], assumed: ['low', 'Assumed – check'] };
            const part = tr => D().BASIS.filter(b => b.trade === tr).map(b => `<tr><td><b>${esc(b.topic)}</b><small class="to-sub"><span class="fb-lv ${ST[b.status][0]}">${ST[b.status][1]}</span></small></td><td>${esc(b.rule)}<small class="to-sub">${esc(b.src)}</small></td></tr>`).join('');
            return `<div class="to-note" style="margin-top:0">Sources: the compulsory Ethiopian Standards CES 162:2015 (ES-10) Electric work, CES 161:2015 (ES-9) Plumbing services of buildings and CES 163:2015 (ES-11) Mechanical ventilation. Where a code is silent, or its table or figure is an image in the copy read, IEC 60364 or International Plumbing Code practice is used and marked "General practice".</div>
                <h4>Electrical – ES-10</h4><table class="to-tbl md">${part('el')}</table><h4>Sanitary – ES-9</h4><table class="to-tbl md">${part('sn')}</table><h4>Ventilation – ES-11</h4><table class="to-tbl md">${part('vent')}</table>`;
        },

        async onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-room],[data-set]');
            if (!t) return;
            if (t.dataset.set !== undefined && this.sh) { if (t.dataset.set === 'coord') this.sh.view = 'coord'; else { this.sh.view = 'sheet'; this.sh.set = +t.dataset.set; this.sh.i = 0; } return this.render(); }
            if (this.sh) {
                const a2 = t.dataset.act;
                if (a2 === 'sh-back') { this.sh = null; return this.render(); }
                if (a2 === 'sh-prev' || a2 === 'sh-next') { const n = this.sh.sets[this.sh.set].sheets.length; this.sh.i = Math.max(0, Math.min(n - 1, this.sh.i + (a2 === 'sh-next' ? 1 : -1))); return this.render(); }
                if (a2 === 'sh-title') return this.editTitle();
                if (a2 === 'sh-save') { try { await this.saveSheets(); } catch (err) { console.error(err); UI().alert('Could not save', '<p>' + esc(err.message || err) + '</p>'); } return; }
                return;
            }
            if (t.dataset.tab) { this.tab = t.dataset.tab; return this.render(); }
            if (t.dataset.room) return this.editRoom(t.dataset.room);
            const a = t.dataset.act;
            if (a === 'close') return this.close();
            if (a === 'settings') return this.settings();
            if (a === 'xlsx') { try { saveFile(fileBase(this.name) + ' - services design.xlsx', XLSX, D().report(this.des, { project: fileBase(this.name) })); UI().toast('Calculation sheets saved'); } catch (err) { console.error(err); UI().alert('Could not save', '<p>' + esc(err.message || err) + '</p>'); } return; }
            if (a === 'sheets') return this.sheets();
            if (a === 'draw-el' || a === 'draw-sn') return this.openDrawing(a === 'draw-el' ? 'el' : 'sn');
        },
        async editRoom(id) {
            let room = null; for (const f of this.des.floors) for (const r of f.rooms) if (r.id === id) room = r;
            if (!room) return;
            const K = D().KIND, ov = this.opts.over[id] || {};
            const fields = [
                { key: 'kind', type: 'select', label: 'This room is a', value: room.kind, options: Object.entries(K).map(([k, v]) => ({ value: k, label: v.n })) },
                { key: 'lights', type: 'number', label: 'Light points (' + room.el.lux + ' lx wanted, now ' + room.el.luxGot + ' lx)', value: room.el.lights.length },
                { key: 'sockets', type: 'number', label: 'Socket outlets', value: room.el.sockets.length },
                { key: 'tv', type: 'number', label: 'TV outlets', value: ov.tv !== undefined ? ov.tv : '' },
                { key: 'data', type: 'number', label: 'Data outlets', value: ov.data !== undefined ? ov.data : '' },
                { key: 'fixtures', type: 'text', label: 'Sanitary fixtures (WC HB SH BT KS BD UR) – empty = automatic', value: ov.fixtures || '' },
                { key: 'skip', type: 'checkbox', label: 'Leave this room out', checkLabel: 'no points, no fixtures', value: false }
            ];
            const v = await UI().form({ title: room.name, fields, okText: 'Apply' });
            if (!v) return;
            const o = {};
            if (v.kind !== room.kind) o.kind = v.kind;
            else { if (ov.kind) o.kind = ov.kind; if (+v.lights !== room.el.lights.length || ov.lights !== undefined) o.lights = Math.max(0, Math.round(+v.lights || 0)); if (+v.sockets !== room.el.sockets.length || ov.sockets !== undefined) o.sockets = Math.max(0, Math.round(+v.sockets || 0)); }
            if (v.tv !== '' && v.tv !== null && isFinite(+v.tv)) o.tv = Math.max(0, Math.round(+v.tv));
            if (v.data !== '' && v.data !== null && isFinite(+v.data)) o.data = Math.max(0, Math.round(+v.data));
            if (String(v.fixtures || '').trim()) o.fixtures = String(v.fixtures).toUpperCase().trim();
            if (v.skip) o.skip = true;
            this.opts.over[id] = o;
            this.keepScroll = true;
            if (await this.compute()) this.render();
        },
        async settings() {
            const o = this.des.opts;
            const v = await UI().form({ title: 'Design settings', okText: 'Design again', fields: [
                { key: 'lampLm', type: 'number', label: 'Ceiling light fitting – lumens (LED 20 W ≈ 2000)', value: o.lampLm },
                { key: 'battenLm', type: 'number', label: 'Batten fitting for kitchens, offices, shops – lumens', value: o.battenLm },
                { key: 'lightW', type: 'number', label: 'Design load per light point (W)', value: o.lightW },
                { key: 'socketVA', type: 'number', label: 'Design load per socket outlet (VA)', value: o.socketVA },
                { key: 'cookerW', type: 'number', label: 'Cooker (W)', value: o.cookerW },
                { key: 'heaterW', type: 'number', label: 'Water heater (W)', value: o.heaterW },
                { key: 'maxLights', type: 'number', label: 'Light points per circuit, at most', value: o.maxLights },
                { key: 'maxSockets', type: 'number', label: 'Socket outlets per circuit, at most', value: o.maxSockets },
                { key: 'threePhaseA', type: 'number', label: 'Three-phase supply above this demand (A)', value: o.threePhaseA },
                { key: 'storey', type: 'number', label: 'Storey height, floor to floor (m)', value: o.storey },
                { key: 'occupants', type: 'number', label: 'Number of occupants (0 = two per bedroom)', value: o.occupants },
                { key: 'perCapita', type: 'number', label: 'Water per person per day (litres)', value: o.perCapita },
                { key: 'roofPerDP', type: 'number', label: 'Roof area drained by one Ø110 down pipe (m²)', value: o.roofPerDP },
                { key: 'percolation', type: 'number', label: 'Percolation value of the ground (s/mm) – from the test', value: o.percolation },
                { key: 'groundTank', type: 'select', label: 'Ground reservoir and pump', value: o.groundTank, options: [{ value: 'auto', label: 'From three storeys' }, { value: 'yes', label: 'Always' }, { value: 'no', label: 'Never – mains fill the roof tank' }] },
                { key: 'liftFrom', type: 'number', label: 'Lift when the building has this many storeys (0 = no lift)', value: o.liftFrom },
                { key: 'soilRho', type: 'number', label: 'Soil resistivity (Ω·m) – measured', value: o.soilRho },
                { key: 'earthTarget', type: 'number', label: 'Earth electrode resistance wanted (Ω)', value: o.earthTarget },
                { key: 'Ng', type: 'number', label: 'Lightning flashes to ground per km² per year', value: o.Ng },
                { key: 'transformerFrom', type: 'number', label: 'Own transformer above this demand (kVA)', value: o.transformerFrom }
            ] });
            if (!v) return;
            const keep = {}; for (const k of Object.keys(v)) if (k === 'groundTank') keep[k] = v[k]; else if (isFinite(+v[k]) && +v[k] >= 0 && v[k] !== '') keep[k] = +v[k];
            for (const k of ['lampLm', 'battenLm', 'lightW', 'socketVA', 'maxLights', 'maxSockets', 'storey', 'perCapita', 'roofPerDP', 'percolation', 'soilRho', 'earthTarget', 'Ng', 'transformerFrom']) if (!(keep[k] > 0)) delete keep[k];
            store.set('opts', keep);
            this.opts = Object.assign({}, keep, { over: this.opts.over });
            if (await this.compute()) this.render();
        },
        async openDrawing(trade) {
            const app = global.cadApp; if (!app) return;
            if (app.confirmDiscard && !(await app.confirmDiscard())) return;
            UI().loading(true, 'Drawing the ' + (trade === 'el' ? 'electrical' : 'sanitary') + ' plans…'); await tick();
            let out;
            try { out = D().draw(this.src, this.des, trade); }
            catch (e) { console.error(e); UI().loading(false); return UI().alert('The drawing could not be made', '<p>' + esc(e.message || e) + '</p>'); }
            UI().loading(false);
            Object.defineProperty(out, '_mepDesigned', { value: trade, enumerable: false });
            this.close();
            app.load(out, fileBase(this.name) + (trade === 'el' ? ' - EL (generated).dxf' : ' - SN (generated).dxf'), 'dxf');
            UI().toast((trade === 'el' ? 'Electrical' : 'Sanitary') + ' drawing opened. Save it as DXF. Services design in the Design ribbon brings the design back for the other drawing.');
        }
    };

    global.MepDesignUI = MepDesignUI;
})(typeof window !== 'undefined' ? window : globalThis);
