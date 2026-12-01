/**
 * Properties inspector – edits common properties of any selection (layer, colour,
 * linetype, lineweight) and the geometry of single objects, with live read-outs
 * (length, area, angle…). Changes apply immediately.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore, U = Core.Units;
    const esc = s => Core.escapeHtml(s);

    const GEOM = {
        LINE: [['x1', 'Start X'], ['y1', 'Start Y'], ['x2', 'End X'], ['y2', 'End Y']],
        XLINE: [['x1', 'Base X'], ['y1', 'Base Y']], RAY: [['x1', 'Base X'], ['y1', 'Base Y']],
        CIRCLE: [['cx', 'Center X'], ['cy', 'Center Y'], ['r', 'Radius']],
        ARC: [['cx', 'Center X'], ['cy', 'Center Y'], ['r', 'Radius'], ['startAngle', 'Start angle °'], ['endAngle', 'End angle °']],
        ELLIPSE: [['cx', 'Center X'], ['cy', 'Center Y'], ['rx', 'Major radius'], ['ry', 'Minor radius'], ['rotation', 'Rotation °']],
        TEXT: [['x', 'Position X'], ['y', 'Position Y'], ['height', 'Height'], ['rotation', 'Rotation °'], ['widthFactor', 'Width factor']],
        MTEXT: [['x', 'Position X'], ['y', 'Position Y'], ['height', 'Height'], ['rotation', 'Rotation °'], ['width', 'Box width (0 = none)']],
        POINT: [['x', 'X'], ['y', 'Y']],
        INSERT: [['x', 'Position X'], ['y', 'Position Y'], ['sx', 'Scale X'], ['sy', 'Scale Y'], ['rotation', 'Rotation °']],
        DIMENSION: [['textHeight', 'Text height']]
    };

    class PropertiesPanel {
        constructor(engine, tools, layerManager) {
            this.engine = engine; this.tools = tools; this.layers = layerManager;
            this.el = null; this.sel = [];
        }
        init(el) { this.el = el; }

        show(sel) {
            this.sel = sel || [];
            if (!this.el) return;
            if (!this.sel.length) { this.hide(); return; }
            this.render();
            UI.openPanel(this.el);
        }
        hide() { if (this.el) UI.closePanel(this.el); }
        refresh(sel) { if (this.el && this.el.classList.contains('open')) { this.sel = sel; if (!sel.length) this.hide(); else this.render(); } }

        common(key) {
            const vals = new Set(this.sel.map(e => e[key] === undefined ? null : e[key]));
            return vals.size === 1 ? [...vals][0] : '*VARIES*';
        }

        info(e) {
            const rows = [];
            const L = (k, v) => rows.push([k, v]);
            switch (e.type) {
                case 'LINE': { const len = Math.hypot(e.x2 - e.x1, e.y2 - e.y1); L('Length', U.length(len)); L('Angle', U.angle(((Math.atan2(e.y2 - e.y1, e.x2 - e.x1) * 180 / Math.PI) + 360) % 360)); L('ΔX', U.length(e.x2 - e.x1)); L('ΔY', U.length(e.y2 - e.y1)); break; }
                case 'CIRCLE': L('Diameter', U.length(e.r * 2)); L('Circumference', U.length(2 * Math.PI * e.r)); L('Area', U.area(Math.PI * e.r * e.r)); break;
                case 'ARC': { const sw = Core.arcSweep(e.startAngle, e.endAngle); L('Arc length', U.length(e.r * sw * Math.PI / 180)); L('Included angle', U.angle(sw)); break; }
                case 'LWPOLYLINE': {
                    const pts = Core.polylinePoints(e, 96);
                    L('Vertices', String(e.points.length)); L('Closed', e.isClosed ? 'Yes' : 'No'); L('Length', U.length(Core.polylineLength(pts, false)));
                    if (e.isClosed) L('Area', U.area(Math.abs(Core.polygonArea(pts))));
                    break;
                }
                case 'HATCH': { let a = 0; (e.loops || []).forEach((l, i) => { const A = Math.abs(Core.polygonArea(Core.polylinePoints({ points: l, isClosed: true }, 48))); a += i === 0 ? A : -A; }); L('Pattern', e.pattern || 'SOLID'); L('Area', U.area(Math.abs(a))); break; }
                case 'INSERT': {
                    L('Block', e.name);
                    const blk = this.engine.drawing.blocks && this.engine.drawing.blocks[e.name];
                    if (blk) {
                        L('Entities in block', String((blk.entities || []).length));
                        if (blk.baseX !== undefined) L('Base point', `${blk.baseX.toFixed(2)}, ${blk.baseY.toFixed(2)}`);
                    } else {
                        L('Definition', 'Missing definition');
                    }
                    if (e.attribs && e.attribs.length) e.attribs.forEach(a => L('Attr: ' + (a.tag || 'Tag'), a.text));
                    break;
                }
                case 'DIMENSION': if (e.measurement) L('Measurement', U.length(e.measurement)); else if (e.lx1 !== undefined) L('Measurement', U.length(Math.hypot(e.lx2 - e.lx1, e.ly2 - e.ly1))); break;
                case 'SPLINE': L('Length', U.length(Core.polylineLength(Core.splinePts(e), false))); break;
                case 'ELLIPSE': L('Area (full)', U.area(Math.PI * e.rx * e.ry)); break;
            }
            return rows;
        }

        render() {
            const sel = this.sel, one = sel.length === 1 ? sel[0] : null;
            const layers = Object.keys(this.engine.drawing.layers).filter(n => n !== '__grip_hidden__').sort();
            const layer = this.common('layer'), color = this.common('color'), lt = this.common('linetype'), lw = this.common('lineweight');
            const types = {}; sel.forEach(e => { types[e.type] = (types[e.type] || 0) + 1; });
            const title = one ? (one.type === 'LWPOLYLINE' ? 'Polyline' : one.type === 'INSERT' ? 'Block reference' : one.type.charAt(0) + one.type.slice(1).toLowerCase().replace('_dim', ' dim')) : `${sel.length} objects`;
            const colorLabel = color === null ? 'ByLayer' : color === 'BYBLOCK' ? 'ByBlock' : color === '*VARIES*' ? 'Varies' : color;
            const swatch = color === null ? (this.engine.drawing.layers[layer] || {}).color || '#888' : color === '*VARIES*' || color === 'BYBLOCK' ? 'transparent' : color;
            const lts = ['BYLAYER', 'BYBLOCK', ...this.layers.linetypeNames()];
            const lws = ['ByLayer', 0, 0.09, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0, 1.4, 2.0];
            const I = UI.icon;
            let html = `<div class="sheet-handle"></div>
                <div class="sheet-head"><div class="sheet-title">${esc(title)}</div>
                    <button class="icon-btn" id="pp-close" aria-label="Close">${I('x')}</button></div>
                ${!one ? `<div class="type-chips">${Object.entries(types).map(([t, n]) => `<span class="chip static">${esc(t)} × ${n}</span>`).join('')}</div>` : ''}
                <div class="prop-grid">
                    <label>Layer</label><select class="input" data-p="layer">${layer === '*VARIES*' ? '<option selected>*VARIES*</option>' : ''}${layers.map(l => `<option ${l === layer ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select>
                    <label>Colour</label><button class="input color-btn" id="pp-color"><span class="swatch-sm" style="background:${esc(swatch)}"></span>${esc(colorLabel)}</button>
                    <label>Linetype</label><select class="input" data-p="linetype">${lt === '*VARIES*' ? '<option selected>*VARIES*</option>' : ''}${lts.map(l => `<option value="${l}" ${(l === 'BYLAYER' ? lt === null : l === lt) ? 'selected' : ''}>${l === 'BYLAYER' ? 'ByLayer' : l === 'BYBLOCK' ? 'ByBlock' : esc(l)}</option>`).join('')}</select>
                    <label>Lineweight</label><select class="input" data-p="lineweight">${lw === '*VARIES*' ? '<option selected>*VARIES*</option>' : ''}${lws.map(w => `<option value="${w}" ${(w === 'ByLayer' ? (lw === null || lw === undefined) : w === lw) ? 'selected' : ''}>${w === 'ByLayer' ? 'ByLayer' : w.toFixed(2) + ' mm'}</option>`).join('')}</select>`;
            if (one && GEOM[one.type]) {
                html += `<div class="prop-sec">Geometry</div>`;
                for (const [k, label] of GEOM[one.type]) {
                    if (one[k] === undefined && k !== 'widthFactor') continue;
                    const v = one[k] === undefined ? 1 : one[k];
                    html += `<label>${esc(label)}</label><input class="input" type="number" inputmode="decimal" step="any" data-g="${k}" value="${+(+v).toFixed(6)}">`;
                }
            }
            if (one && (one.type === 'TEXT' || one.type === 'MTEXT' || (one.type === 'DIMENSION' && !one.block) || one.type.endsWith('_DIM'))) {
                html += `<label>Text</label><textarea class="input" rows="${one.type === 'MTEXT' ? 3 : 1}" data-g="text" placeholder="${one.type.includes('DIM') ? '(measured value)' : ''}">${esc(one.text || '')}</textarea>`;
            }
            if (one && one.type === 'INSERT' && one.attribs && one.attribs.length) {
                html += `<div class="prop-sec">Attributes</div>`;
                one.attribs.forEach((a, i) => { html += `<label>${esc(a.tag || 'ATTR' + i)}</label><input class="input" data-attr="${i}" value="${esc(a.text)}">`; });
            }
            if (one && one.type === 'LWPOLYLINE') {
                html += `<label>Closed</label><label class="check"><input type="checkbox" data-g="isClosed" ${one.isClosed ? 'checked' : ''}><span>Closed polyline</span></label>`;
                html += `<label>Global width</label><input class="input" type="number" step="any" data-g="width" value="${one.width || 0}">`;
            }
            html += `</div>`;
            if (one) {
                const rows = this.info(one);
                if (rows.length) html += `<div class="prop-sec">Information</div><div class="info-grid">${rows.map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>`;
            }
            html += `<div class="sheet-actions">
                    <button class="btn" id="pp-zoom">${I('zoomWindow', 18)}<span>Zoom to</span></button>
                    ${one && one.type === 'INSERT' ? `<button class="btn" id="pp-inspect-blk">${I('block', 18)}<span>Inspect components</span></button>` : ''}
                    ${one && one.type === 'INSERT' ? `<button class="btn" id="pp-selblk">${I('block', 18)}<span>Select same block</span></button>` : ''}
                    ${one ? `<button class="btn" id="pp-focus-lay">${I('eye', 18)}<span>Focus layer</span></button>` : ''}
                    <button class="btn btn-danger" id="pp-del">${I('trash', 18)}<span>Delete</span></button>
                </div>`;
            this.el.innerHTML = html;
            const locked = sel.some(e => this.tools.isLocked(e));
            if (locked) this.el.querySelectorAll('select,input,textarea,#pp-color').forEach(x => x.disabled = true);

            this.el.querySelector('#pp-close').addEventListener('click', () => this.hide());
            this.el.querySelector('#pp-del').addEventListener('click', () => { this.tools.deleteSelected(); this.hide(); });
            this.el.querySelector('#pp-zoom').addEventListener('click', () => {
                let b = null;
                sel.forEach(e => { const bb = this.engine.getEntityBBox(e); if (bb && !bb.infinite) b = b ? { minX: Math.min(b.minX, bb.minX), minY: Math.min(b.minY, bb.minY), maxX: Math.max(b.maxX, bb.maxX), maxY: Math.max(b.maxY, bb.maxY) } : { ...bb }; });
                if (b) { const pad = Math.max(b.maxX - b.minX, b.maxY - b.minY) * 0.3 + 1e-6; this.engine.zoomToBox(b.minX - pad, b.minY - pad, b.maxX + pad, b.maxY + pad); }
            });
            const ib = this.el.querySelector('#pp-inspect-blk');
            if (ib && one && one.type === 'INSERT') {
                ib.addEventListener('click', () => {
                    const blk = this.engine.drawing.blocks && this.engine.drawing.blocks[one.name];
                    if (!blk) { UI.alert('Block Definition', '<p>Block definition not found.</p>'); return; }
                    const types = {};
                    (blk.entities || []).forEach(e => { types[e.type] = (types[e.type] || 0) + 1; });
                    const listHtml = Object.entries(types).map(([t, n]) => `<div class="ref-row"><span>${esc(t)}</span><b>${n}</b></div>`).join('');
                    UI.dialog({
                        title: `Block “${one.name}”`,
                        body: `
                            <div class="modal-text">
                                <p>Definition base point: <b>${(blk.baseX || 0).toFixed(2)}, ${(blk.baseY || 0).toFixed(2)}</b></p>
                                <p>Total internal entities: <b>${(blk.entities || []).length}</b></p>
                            </div>
                            <div class="menu-list">${listHtml || '<div class="empty">Empty block definition</div>'}</div>
                        `,
                        buttons: [{ text: 'Close', value: null }]
                    });
                });
            }
            const fl = this.el.querySelector('#pp-focus-lay');
            if (fl && one) {
                fl.addEventListener('click', () => {
                    if (this.layers && this.layers.focusLayer) {
                        this.layers.focusLayer(one.layer);
                        this.hide();
                    }
                });
            }
            const sb = this.el.querySelector('#pp-selblk');
            if (sb) sb.addEventListener('click', () => {
                this.engine.drawing.entities.forEach(e => { if (e.type === 'INSERT' && e.name === one.name && this.engine.inSpace(e)) this.engine.selectedEntities.add(e.id); });
                this.tools.notifySelection(); this.engine.render();
            });
            this.el.querySelector('#pp-color').addEventListener('click', async () => {
                const c = await this.layers.pickColor(color, true);
                if (!c) return;
                const v = c === 'BYLAYER' ? null : c;
                sel.forEach(e => { e.color = v; });
                this.apply();
            });
            this.el.querySelectorAll('[data-p]').forEach(inp => inp.addEventListener('change', () => {
                const p = inp.dataset.p; let v = inp.value;
                if (v === '*VARIES*') return;
                if (p === 'linetype') v = v === 'BYLAYER' ? null : v;
                if (p === 'lineweight') v = v === 'ByLayer' ? null : parseFloat(v);
                sel.forEach(e => { e[p] = v; });
                this.apply();
            }));
            this.el.querySelectorAll('[data-g]').forEach(inp => inp.addEventListener('change', () => {
                const k = inp.dataset.g;
                if (inp.type === 'checkbox') one[k] = inp.checked;
                else if (inp.tagName === 'TEXTAREA' || k === 'text') { one.text = inp.value; delete one._wrap; }
                else { const n = parseFloat(inp.value); if (isNaN(n)) return; if (k === 'width' && !n) delete one.width; else one[k] = n; }
                this.apply();
            }));
            this.el.querySelectorAll('[data-attr]').forEach(inp => inp.addEventListener('change', () => { one.attribs[+inp.dataset.attr].text = inp.value; if (window.Bbs && /^BBS_R_/.test(one.name || '')) { const d = this.engine && this.engine.drawing; const out = d && window.Bbs.onEdit(d, one); if (out && window.TakeoffUI && window.TakeoffUI.syncFromTable) window.TakeoffUI.syncFromTable(out); if (this.engine) this.engine.invalidate(); } this.apply(); }));
        }

        apply() {
            this.sel.forEach(e => this.engine.invalidate(e));
            this.tools.saveState();
            // the history snapshot re-creates nothing; selection objects stay valid
            this.render();
            this.engine.render();
        }
    }

    global.PropertiesPanel = PropertiesPanel;
})(window);
