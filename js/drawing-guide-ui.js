/**
 * Drawing guide – how drawings from different countries are written, and what the open drawing says.
 *   This drawing : discipline, layer standard, units, language, bar notation; every abbreviation and
 *                  notation found in it with its meaning (tap = show it on the drawing); layers decoded.
 *   Abbreviations: international list, searchable, by discipline.
 *   Symbols      : architectural, structural, electrical, plumbing, mechanical and fire symbols.
 *   Notation     : how each country writes bars, grades, levels, pipes, cables; and a decoder box.
 *   Standards    : which standards the conventions come from.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const S = () => global.DrawingStd;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));
    const tick = () => new Promise(res => setTimeout(res, 40));
    const KIND = { bar: 'Reinforcement', concrete: 'Concrete', steel: 'Steel', pipe: 'Pipes', cable: 'Electrical', level: 'Levels', scale: 'Scales', slope: 'Slopes', size: 'Imperial sizes' };

    const DrawingGuideUI = {
        el: null, engine: null, tab: 'drawing', ex: null, exFor: null, q: '', disc: '', sdisc: '', dq: '',

        hasDrawing() { const a = global.cadApp, d = this.engine && this.engine.drawing; return !!(a && a.started && a.started() && d && ((d.entities || []).length || Object.keys(d.blocks || {}).length)); },
        fileName() { const a = global.cadApp; return (a && a.name && a.name()) || 'Drawing'; },

        async start(engine, tab) {
            this.engine = engine || this.engine || (global.cadApp && global.cadApp.engine);
            this.tab = tab || (this.hasDrawing() ? 'drawing' : 'abbr');
            if (this.hasDrawing() && this.exFor !== this.engine.drawing) {
                UI().loading(true, 'Reading the drawing…'); await tick();
                try { this.ex = S().explain(this.engine.drawing, this.fileName()); this.exFor = this.engine.drawing; }
                catch (e) { console.error(e); this.ex = null; }
                UI().loading(false);
            }
            if (!this.hasDrawing()) { this.ex = null; this.exFor = null; }
            this.open();
        },
        open() {
            if (!this.el) {
                const el = document.createElement('div'); el.className = 'to-panel'; el.id = 'drawing-guide-panel';
                document.body.appendChild(el); this.el = el;
                el.addEventListener('click', e => this.onClick(e));
                el.addEventListener('input', e => this.onInput(e));
                el.addEventListener('change', e => this.onInput(e));
            }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.showReturn(false);
            this.render();
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },

        render() {
            const I = (n, s) => UI().icon(n, s || 18), ex = this.ex;
            const tabs = (ex ? [['drawing', 'This drawing']] : []).concat([['abbr', 'Abbreviations'], ['symbols', 'Symbols'], ['notation', 'Notation'], ['standards', 'Standards']]);
            if (!tabs.some(t => t[0] === this.tab)) this.tab = tabs[0][0];
            const sc = this.el.querySelector('.to-body') ? this.el.querySelector('.to-body').scrollTop : 0;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Drawing guide</b><small>${ex ? esc(this.fileName()) + ' · ' + esc(ex.bestName || 'discipline not recognised') : 'International drawing conventions'}</small></div></div>
                <div class="to-tabs">${tabs.map(([k, t]) => `<button class="${this.tab === k ? 'on' : ''}" data-tab="${k}">${t}</button>`).join('')}</div>
                <div class="to-body">${this['tab_' + this.tab]()}</div>`;
            if (this.keepScroll) { const bd = this.el.querySelector('.to-body'); if (bd) bd.scrollTop = sc; this.keepScroll = false; }
        },
        wrap(html) { return html.replace(/<table/g, '<div class="to-x"><table').replace(/<\/table>/g, '</table></div>'); },

        // ── This drawing ──
        tab_drawing() {
            const ex = this.ex, I = UI().icon('locate', 15);
            const loc = (kind, i, at) => at ? `<button class="to-mini" data-loc="${kind}:${i}" aria-label="Show on the drawing">${I}</button>` : '';
            const facts = ex.facts.map(f => `<div class="to-card"><small>${esc(f.k)}</small><b class="dg-fact">${esc(f.v)}</b><span>${esc(f.sub || '')}</span></div>`).join('');
            let notes = '', lastKind = '';
            ex.notes.slice(0, 120).forEach((o, i) => {
                if (o.kind !== lastKind) { notes += `<tr class="head"><td colspan="4">${esc(KIND[o.kind] || o.kind)}</td></tr>`; lastKind = o.kind; }
                notes += `<tr><td class="dg-raw">${esc(o.raw)}</td><td>${esc(o.text)}</td><td class="num">${o.n}×</td><td>${loc('n', i, o.at)}</td></tr>`;
            });
            const abbr = ex.abbr.slice(0, 150).map((a, i) => `<tr><td class="dg-raw">${esc(a.a)}</td><td>${esc(a.text)}<small class="to-sub">${esc(S().DISC[a.d] || '')}${a.sample && a.sample.toUpperCase() !== a.a ? ' · “' + esc(a.sample) + '”' : ''}</small></td><td class="num">${a.n}×</td><td>${loc('a', i, a.at)}</td></tr>`).join('');
            const foreign = ex.foreign.slice(0, 40).map((f, i) => `<tr><td>${esc(f.raw)}</td><td>${esc(f.text)}</td><td>${loc('f', i, f.at)}</td></tr>`).join('');
            const layers = ex.layers.slice(0, 200).map(l => `<tr><td class="dg-raw">${esc(l.name)}</td><td>${esc(l.text)}<small class="to-sub">${esc(l.std)}</small></td></tr>`).join('');
            return this.wrap(`<div class="to-cards">${facts}</div>
                <div class="to-note">The take-offs read this drawing with these conventions. Tap the pin beside a line to see where it is written on the drawing.</div>
                ${notes ? `<h4>Notations in this drawing <small>${ex.notes.length}</small></h4><table class="to-tbl dg">${notes}</table>` : ''}
                ${abbr ? `<h4>Abbreviations in this drawing <small>${ex.abbr.length}</small></h4><table class="to-tbl dg">${abbr}</table>` : '<div class="to-note">No standard abbreviations were found in the texts of this drawing.</div>'}
                ${foreign ? `<h4>Titles and labels in another language <small>read as</small></h4><table class="to-tbl dg">${foreign}</table>` : ''}
                ${layers ? `<h4>Layer names understood <small>${ex.layers.length} of ${ex.layerTotal}</small></h4><table class="to-tbl dg">${layers}</table>` : `<h4>Layers</h4><div class="to-note">The ${ex.layerTotal} layer names follow the office’s own naming; the take-offs read them by key words (wall, door, light, water …).</div>`}`);
        },

        // ── Abbreviations ──
        abbrRows() {
            const q = this.q.trim().toUpperCase().replace(/[.\s]/g, ''), qw = this.q.trim().toLowerCase(), dz = this.disc;
            const list = S().ABBR.filter(a => (!dz || a.means.some(m => m.d === dz)) && (!q || a.key.startsWith(q) || a.means.some(m => m.t.toLowerCase().includes(qw))));
            list.sort((a, b) => (b.key === q) - (a.key === q) || (b.key.startsWith(q) && !!q) - (a.key.startsWith(q) && !!q) || a.a.localeCompare(b.a));
            if (!list.length) return `<div class="to-note">Nothing found for “${esc(this.q)}”. Try the Notation tab: its box explains bar marks, grades, pipe sizes and cable sizes.</div>`;
            return this.wrap(`<table class="to-tbl dg">${list.slice(0, 400).map(a => `<tr><td class="dg-raw">${esc(a.a)}</td><td>${a.means.filter(m => !dz || m.d === dz || a.means.length === 1).map(m => esc(m.t) + ` <small class="dg-d">${esc(S().DISC[m.d] || '')}</small>`).join('<br>')}</td></tr>`).join('')}</table>`);
        },
        discSelect(cur, attr) { const D = S().DISC; return `<select class="input dg-sel" ${attr}>${[['', 'All disciplines']].concat(Object.entries(D)).map(([k, v]) => `<option value="${k}" ${cur === k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select>`; },
        tab_abbr() {
            return `<div class="dg-bar"><input class="input" type="search" data-q="abbr" placeholder="Search ${S().ABBR.length} abbreviations – FFL, lap, valve…" value="${esc(this.q)}" autocomplete="off" autocapitalize="characters">${this.discSelect(this.disc, 'data-disc="abbr"')}</div>
                <div id="dg-list">${this.abbrRows()}</div>
                <div class="to-note">The same letters can mean different things on different drawings: FCU is a fan coil unit on a mechanical drawing and a fused connection unit on an electrical one. The drawing’s own legend always comes first.</div>`;
        },

        // ── Symbols ──
        symRows() {
            const dz = this.sdisc, list = S().SYMBOLS.filter(s => !dz || s.d === dz);
            return `<div class="dg-syms">${list.map(s => `<div class="dg-sym"><svg viewBox="0 0 48 48" width="52" height="52" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round">${s.svg}</svg><div><b>${esc(s.name)}</b><small>${esc(s.text)}</small><i>${esc(S().DISC[s.d])}</i></div></div>`).join('')}</div>`;
        },
        tab_symbols() {
            return `<div class="dg-bar">${this.discSelect(this.sdisc, 'data-disc="sym"')}</div><div id="dg-list">${this.symRows()}</div>
                <div class="to-note">Symbols follow ISO and IEC practice, with the American form where it differs. Offices draw their own variations, so a drawing’s legend overrides this sheet. In the sanitary and electrical take-off you can name any symbol the app does not know; it is then remembered by block name and by shape.</div>`;
        },

        // ── Notation ──
        decodeHtml() {
            const t = this.dq.trim(); if (!t) return '';
            const out = S().decode(t), a = /^[A-Za-z0-9.&\/']{1,9}$/.test(t) ? S().abbr(t) : null;
            const w = S().words(t, { levels: true }), li = S().layerInfo(t);
            const rows = out.map(o => `<tr><td class="dg-raw">${esc(o.raw)}</td><td>${esc(o.text)}</td></tr>`);
            if (a) rows.push(`<tr><td class="dg-raw">${esc(a.a)}</td><td>${a.means.map(m => esc(m.t) + ` <small class="dg-d">${esc(S().DISC[m.d] || '')}</small>`).join('<br>')}</td></tr>`);
            if (w !== t) rows.push(`<tr><td class="dg-raw">${esc(t)}</td><td>read as “${esc(w)}”</td></tr>`);
            if (li) rows.push(`<tr><td class="dg-raw">${esc(t)}</td><td>layer name: ${esc(li.text)}<small class="to-sub">${esc(li.std)}</small></td></tr>`);
            return rows.length ? this.wrap(`<table class="to-tbl dg">${rows.join('')}</table>`) : '<div class="to-note">Not a notation the guide knows. Check the drawing’s general notes and legend.</div>';
        },
        tab_notation() {
            const groups = S().NOTATION.map(([title, rows]) => `<h4>${esc(title)}</h4><table class="to-tbl dg">${rows.map(r => `<tr><td class="dg-raw">${esc(r[0])}<small class="to-sub">${esc(r[1])}</small></td><td>${esc(r[2])}</td></tr>`).join('')}</table>`).join('');
            return `<div class="dg-bar"><input class="input" type="search" data-q="decode" placeholder="Type any mark to explain it – 12H16-01-150 B1, C25/30, DN25, 3x2.5mm²" value="${esc(this.dq)}" autocomplete="off"></div>
                <div id="dg-decode">${this.decodeHtml()}</div>${this.wrap(groups)}
                <div class="to-note">The structural take-off reads every bar notation above and counts it as diameter and spacing in millimetres. US bar numbers and inch spacings are converted to the nearest metric size.</div>`;
        },

        // ── Standards ──
        tab_standards() {
            return this.wrap(`<table class="to-tbl dg">${S().STANDARDS.map(s => `<tr><td><b>${esc(s.k)}</b></td><td>${esc(s.v)}<small class="to-sub">${esc(s.t)}</small></td></tr>`).join('')}</table>`) +
                `<h4>What the app does with them</h4><div class="to-note dg-list">
                <p><b>Languages.</b> Plan titles, floor names, room names, member names and layer names in French, German, Spanish, Portuguese, Italian and Turkish are read as their English meaning.</p>
                <p><b>Floors.</b> Ground / 1st / 2nd, Rez-de-chaussée / 1er étage, Erdgeschoss / 1. Obergeschoss, Planta baja / Piso 1, Level 1 / Level 2 are all put into one floor list.</p>
                <p><b>Reinforcement.</b> Ø12 c/c 200, H12-200, T12-200, Y12-200, N12-200, #4 @ 12", 15M @ 300, 12Ø @ 150 and Φ8@200 all give the same bar schedule.</p>
                <p><b>Symbols and pipes.</b> Block and layer names such as Steckdose, interrupteur, tomacorriente, inodoro, lavabo, EAU FROIDE or P-SANR-PIPE are recognised; DN and inch pipe sizes are read as nominal millimetres.</p>
                <p><b>Disciplines.</b> Sheet numbers (A-101, S-201, P-301, E-501) and standard layer prefixes help to sort a drawing set. Mechanical, fire-protection and civil drawings are recognised and set aside: there is no take-off for them yet.</p>
                <p><b>Limits.</b> Inch and foot drawings are detected from feet-inch dimensions; choose the units in the take-off settings if a drawing is read at the wrong size. Scripts other than Latin (Arabic, Chinese, Cyrillic, Amharic) are not translated.</p></div>`;
        },

        onInput(e) {
            const t = e.target;
            if (t.dataset.q === 'abbr') { this.q = t.value; const l = this.el.querySelector('#dg-list'); if (l) l.innerHTML = this.abbrRows(); }
            else if (t.dataset.q === 'decode') { this.dq = t.value; const l = this.el.querySelector('#dg-decode'); if (l) l.innerHTML = this.decodeHtml(); }
            else if (t.dataset.disc === 'abbr') { this.disc = t.value; const l = this.el.querySelector('#dg-list'); if (l) l.innerHTML = this.abbrRows(); }
            else if (t.dataset.disc === 'sym') { this.sdisc = t.value; const l = this.el.querySelector('#dg-list'); if (l) l.innerHTML = this.symRows(); }
        },
        onClick(e) {
            const t = e.target.closest('[data-tab],[data-act],[data-loc]');
            if (!t) return;
            if (t.dataset.tab) { this.tab = t.dataset.tab; return this.render(); }
            if (t.dataset.act === 'close') return this.close();
            if (t.dataset.loc) {
                const [k, i] = t.dataset.loc.split(':'), it = (k === 'n' ? this.ex.notes : k === 'a' ? this.ex.abbr : this.ex.foreign)[+i];
                if (it && it.at) this.showAt(it.at, k === 'a' ? it.a + ' = ' + it.text : (it.raw + (it.text ? ' = ' + it.text : '')));
            }
        },
        showAt(at, label) {
            const eng = this.engine, sp = at.space || 'model';
            if (eng.space !== sp) { eng.setSpace(sp); if (global.cadAfterSpace) global.cadAfterSpace(); }
            const r = Math.max((at.h || 2.5) * 22, 1e-6);
            eng.zoomToBox(at.x - r, at.y - r * 0.7, at.x + r, at.y + r * 0.7, 0.06);
            if (global.cadTools) global.cadTools.measureOverlay = { type: 'multi', lines: [], pts: [{ x: at.x, y: at.y }], label: label.length > 70 ? label.slice(0, 68) + '…' : label, labelAt: { x: at.x, y: at.y } };
            eng.render();
            this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; }
            this.showReturn(true);
            UI().toast(label.length > 110 ? label.slice(0, 108) + '…' : label);
        },
        showReturn(on) {
            let b = document.getElementById('dg-return');
            if (on && !b) {
                b = document.createElement('button'); b.id = 'dg-return'; b.className = 'to-return';
                b.innerHTML = UI().icon('list', 16) + '<span>Back to the guide</span>';
                b.addEventListener('click', () => { if (global.cadTools) global.cadTools.measureOverlay = null; this.engine.render(); this.keepScroll = true; this.open(); });
                document.body.appendChild(b);
            } else if (!on && b) b.remove();
        }
    };

    global.DrawingGuideUI = DrawingGuideUI;
})(typeof window !== 'undefined' ? window : globalThis);
