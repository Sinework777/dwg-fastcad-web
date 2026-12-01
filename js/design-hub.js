/**
 * Building design – one screen for every design tool.
 *
 * The four disciplines (structural, electrical, sanitary, mechanical ventilation) work from the same
 * architectural drawing, so they are offered together: what each produces, one tap to start it, and below
 * them the quantities and the codes. The screen is short on purpose – everything is in view on a phone.
 */
(function (global) {
    'use strict';
    const UI = () => global.UI;
    const esc = s => global.UI.esc(String(s === undefined || s === null ? '' : s));

    const DISCIPLINES = [
        { a: 'STRUCTDRAFT', icon: 'frame', cls: 'st', title: 'Structural', sub: 'Frame, slabs, beams, columns, stairs, foundations', out: 'S- sheets · bar schedule · calculations' },
        { a: 'MEPDESIGN_EL', icon: 'bolt', cls: 'el', title: 'Electrical', sub: 'Lighting, power, boards, earthing, lightning', out: 'EL- sheets · load schedules' },
        { a: 'MEPDESIGN_SN', icon: 'drop', cls: 'sn', title: 'Sanitary', sub: 'Water supply, drainage, septic tank, rain water', out: 'SN- sheets · isometric · pipe schedules' },
        { a: 'MEPDESIGN_MV', icon: 'fan', cls: 'mv', title: 'Ventilation', sub: 'Exhaust fans and ducts for rooms with no window', out: 'MV- sheets · fan schedule' }
    ];
    const TAKEOFFS = [['TAKEOFF_ST', 'Structural'], ['TAKEOFF_AR', 'Architectural'], ['TAKEOFF_EL', 'Electrical'], ['TAKEOFF_SN', 'Sanitary']];

    const DesignHub = {
        el: null, engine: null, info: null,

        open(engine) {
            this.engine = engine;
            const app = global.cadApp, d = engine && engine.drawing;
            if (!(app && app.started && app.started() && d && (d.entities || []).length)) return UI().alert('Open the architectural drawing first', '<p>The design tools work from the floor plans of the drawing that is open: its axes, columns, walls, rooms and floors.</p>');
            if (!this.el) { const el = document.createElement('div'); el.className = 'to-panel dh-panel'; el.id = 'design-hub'; document.body.appendChild(el); this.el = el; el.addEventListener('click', e => this.onClick(e)); }
            this.el.classList.add('open');
            if (!this.backFn) this.backFn = UI().pushBack(() => this.close());
            this.info = null; this.render();
            // what the drawing holds, read once and shared with the tools (shown when it is ready)
            setTimeout(() => { try { this.info = this.describe(d); } catch (e) { this.info = { error: true }; } if (this.el.classList.contains('open')) this.render(); }, 60);
        },
        close() { if (this.el) this.el.classList.remove('open'); if (this.backFn) { UI().removeBack(this.backFn); this.backFn = null; } },

        /** The floor plans of the drawing and the slabs they give. */
        describe(d) {
            const BM = global.BuildingModel, R = global.StructReader;
            if (!BM || !global.ArchTakeoff) return { plans: 0 };
            const ar = BM.arch(d), titles = ar.plans.map(p => p.title);
            const st = R && R.floorStack && titles.length ? R.floorStack(titles) : null;
            return { plans: titles.length, titles, slabs: st ? st.storeys : 0, floors: st ? st.floors.map(f => f.name) : [], rooms: ar.plans.reduce((t, p) => t + p.rooms.length, 0), units: ar.units ? ar.units.name : '' };
        },

        render() {
            const I = (n, s) => UI().icon(n, s || 18), app = global.cadApp, i = this.info;
            const name = (app && app.name && app.name()) || 'Drawing';
            const status = !i ? '<span class="dh-wait">Reading the floor plans…</span>'
                : i.error || !i.plans ? '<b class="warn">No floor plans with room names were found.</b> The tools still open: choose the plan on screen, or check that each plan has a title such as GROUND FLOOR PLAN.'
                : `<b>${i.plans} floor plan${i.plans > 1 ? 's' : ''}</b> · ${i.rooms} rooms · ${i.slabs} slab${i.slabs > 1 ? 's' : ''} to design${i.floors.length ? ' (' + esc(i.floors.map(f => f.toLowerCase()).join(', ')) + ')' : ''}`;
            this.el.innerHTML = `<div class="to-head"><button class="icon-btn" data-act="close" aria-label="Close">${I('x')}</button>
                    <div class="to-title"><b>Building design</b><small>${esc(name)} · one drawing, four disciplines</small></div></div>
                <div class="to-body dh-body">
                    <div class="dh-status">${status}</div>
                    <h4>Design and drawings</h4>
                    <div class="dh-grid">${DISCIPLINES.map(x => `<button class="dh-card ${x.cls}" data-a="${x.a}"><span class="dh-ic">${I(x.icon, 22)}</span><b>${x.title}</b><span>${x.sub}</span><i>${x.out}</i></button>`).join('')}</div>
                    <h4>Quantities</h4>
                    <button class="dh-row" data-a="TAKEOFF_FULL">${I('file', 18)}<span><b>Project bill of quantities</b><small>Every trade in one priced bill</small></span>${I('chevronRight', 16)}</button>
                    <div class="dh-chips"><small>Take-off by trade</small>${TAKEOFFS.map(([a, t]) => `<button class="to-btn" data-a="${a}"><span>${t}</span></button>`).join('')}</div>
                    <h4>Reference</h4>
                    <div class="dh-two"><button class="dh-row" data-a="ESCODES">${I('file', 18)}<span><b>Ethiopian codes</b><small>Rules applied, by clause</small></span></button>
                        <button class="dh-row" data-a="DRAWGUIDE">${I('info', 18)}<span><b>Drawing guide</b><small>Symbols and notation</small></span></button></div>
                    <div class="to-note">Every design is a draft for a licensed engineer to check, complete and approve.</div>
                </div>`;
        },

        onClick(e) {
            const t = e.target.closest('[data-act],[data-a]');
            if (!t) return;
            if (t.dataset.act === 'close') return this.close();
            const a = t.dataset.a, app = global.cadApp;
            this.close();
            if (app && app.action) app.action(a);
        }
    };

    global.DesignHub = DesignHub;
})(typeof window !== 'undefined' ? window : globalThis);
