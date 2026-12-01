/**
 * Layer manager – current layer, on/off, freeze, lock, colour, linetype, rename,
 * delete, isolate, and search (handy for drawings with hundreds of layers).
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;
    const esc = s => Core.escapeHtml(s);

    class LayerManager {
        constructor(engine, tools, containerEl) {
            this.engine = engine; this.tools = tools; this.el = containerEl;
            this.filter = '';
            this.onChange = null;
        }

        counts() {
            const c = {};
            for (const e of this.engine.drawing.entities) c[e.layer] = (c[e.layer] || 0) + 1;
            return c;
        }

        changed(save) {
            this.engine.invalidate();
            if (save) this.tools.saveState();
            if (this.onChange) this.onChange();
            this.render();
        }

        render() {
            if (!this.el) return;
            const layers = this.engine.drawing.layers, counts = this.counts();
            const names = Object.keys(layers).filter(n => n !== '__grip_hidden__').sort((a, b) => a === '0' ? -1 : b === '0' ? 1 : a.localeCompare(b, undefined, { numeric: true }));
            const q = this.filter.toLowerCase();
            const shown = names.filter(n => !q || n.toLowerCase().includes(q));
            const I = UI.icon;
            this.el.innerHTML = `
                <div class="layer-tools">
                    <div class="search-box">${I('search', 18)}<input id="layer-search" type="search" placeholder="Search ${names.length} layers" value="${esc(this.filter)}"></div>
                    <button class="btn btn-primary btn-sm" id="layer-add">${I('plus', 18)}<span>New</span></button>
                </div>
                <div class="layer-bulk">
                    <button class="chip" data-bulk="on">${I('eye', 16)} All on</button>
                    <button class="chip" data-bulk="thaw">${I('freeze', 16)} Thaw all</button>
                    <button class="chip" data-bulk="unlock">${I('unlock', 16)} Unlock all</button>
                    <button class="chip" data-preset="ARCH">Arch</button>
                    <button class="chip" data-preset="STRUCT">Struct</button>
                    <button class="chip" data-preset="MEP">MEP</button>
                    <button class="chip" data-preset="ANNO">Anno</button>
                    <button class="chip" data-preset="INVERT">Invert</button>
                    <button class="chip" data-preset="CUSTOM">Presets…</button>
                </div>
                <div class="layer-list">${shown.map(n => {
                    const L = layers[n], cur = this.tools.activeLayer === n;
                    return `<div class="layer-row ${cur ? 'current' : ''} ${L.visible === false || L.frozen ? 'dim' : ''}" data-layer="${esc(n)}">
                        <button class="swatch" data-act="color" style="background:${esc(L.color || '#fff')}" aria-label="Layer colour"></button>
                        <button class="layer-name" data-act="current"><span class="nm">${esc(n)}</span><span class="cnt">${counts[n] || 0} objects${cur ? ' · current' : ''}</span></button>
                        <button class="tbtn ${L.visible === false ? 'off' : ''}" data-act="vis" aria-label="On/off">${I(L.visible === false ? 'eyeOff' : 'eye', 20)}</button>
                        <button class="tbtn ${L.frozen ? 'warn' : ''}" data-act="freeze" aria-label="Freeze">${I('freeze', 20)}</button>
                        <button class="tbtn ${L.locked ? 'warn' : ''}" data-act="lock" aria-label="Lock">${I(L.locked ? 'lock' : 'unlock', 20)}</button>
                        <button class="tbtn" data-act="menu" aria-label="More">${I('more', 20)}</button>
                    </div>`;
                }).join('')}${shown.length ? '' : '<div class="empty">No layers match.</div>'}</div>`;

            const search = this.el.querySelector('#layer-search');
            search.addEventListener('input', () => { this.filter = search.value; const pos = search.selectionStart; this.render(); const s2 = this.el.querySelector('#layer-search'); s2.focus(); try { s2.setSelectionRange(pos, pos); } catch (e) { } });
            this.el.querySelector('#layer-add').addEventListener('click', () => this.createLayerDialog());
            this.el.querySelectorAll('[data-bulk]').forEach(b => b.addEventListener('click', () => {
                for (const n in layers) { const L = layers[n]; if (b.dataset.bulk === 'on') L.visible = true; else if (b.dataset.bulk === 'thaw') L.frozen = false; else L.locked = false; }
                this.changed(true);
            }));
            this.el.querySelectorAll('[data-preset]').forEach(b => b.addEventListener('click', () => {
                const p = b.dataset.preset;
                const P = window.ViewerExtensions && window.ViewerExtensions.Presets;
                if (p === 'INVERT') {
                    if (P) P.invert(this.engine);
                    this.changed(true);
                } else if (p === 'CUSTOM') {
                    this.customPresetsDialog();
                } else if (P) {
                    const c = P.applyDiscipline(this.engine, p);
                    this.changed(true);
                    UI.toast(`Applied ${p} preset (${c} layers shown)`, 'ok');
                }
            }));
            this.el.querySelectorAll('.layer-row').forEach(row => {
                const name = row.dataset.layer, L = layers[name];
                row.querySelectorAll('[data-act]').forEach(btn => btn.addEventListener('click', (e) => {
                    e.stopPropagation();
                    switch (btn.dataset.act) {
                        case 'current': this.setActiveLayer(name); break;
                        case 'vis': if (name === this.tools.activeLayer && L.visible !== false) UI.toast('Turning off the current layer'); L.visible = L.visible === false; this.changed(true); break;
                        case 'freeze': if (name === this.tools.activeLayer) { UI.toast('The current layer cannot be frozen'); return; } L.frozen = !L.frozen; this.changed(true); break;
                        case 'lock': L.locked = !L.locked; this.changed(true); break;
                        case 'color': this.pickColor(L.color).then(c => { if (c) { L.color = c; this.changed(true); } }); break;
                        case 'menu': this.layerMenu(name); break;
                    }
                }));
            });
        }

        setActiveLayer(name) {
            if (!this.engine.drawing.layers[name]) return;
            const L = this.engine.drawing.layers[name];
            if (L.frozen) { L.frozen = false; this.engine.invalidate(); }
            if (L.visible === false) { L.visible = true; this.engine.invalidate(); }
            this.tools.activeLayer = name;
            this.tools.setPrompt(`Current layer: ${name}`);
            if (this.onChange) this.onChange();
            this.render();
        }

        async createLayerDialog() {
            const r = await UI.form({ title: 'New layer', fields: [{ key: 'name', label: 'Name', value: 'Layer' + Object.keys(this.engine.drawing.layers).length }, { key: 'color', label: 'Colour', type: 'color', value: '#4FC3F7' }, { key: 'lt', label: 'Linetype', type: 'select', value: 'CONTINUOUS', options: this.linetypeNames() }] });
            if (!r) return;
            this.createLayer(r.name, r.color.toUpperCase(), r.lt);
        }

        linetypeNames() {
            const s = new Set(['CONTINUOUS', 'DASHED', 'HIDDEN', 'CENTER', 'PHANTOM', 'DOT', 'DASHDOT', 'BORDER', 'DIVIDE']);
            Object.keys(this.engine.drawing.linetypes || {}).forEach(n => { if (!['BYLAYER', 'BYBLOCK'].includes(n)) s.add(n); });
            return [...s];
        }

        createLayer(name, color = '#4FC3F7', lt = 'CONTINUOUS') {
            const clean = String(name || '').trim();
            if (!clean) return;
            if (this.engine.drawing.layers[clean]) { UI.toast(`Layer “${clean}” already exists`); return; }
            this.engine.drawing.layers[clean] = { name: clean, color, visible: true, frozen: false, locked: false, linetype: lt };
            this.tools.activeLayer = clean;
            this.changed(true);
            UI.toast(`Layer “${clean}” created and set current`);
        }

        async layerMenu(name) {
            const layers = this.engine.drawing.layers, L = layers[name];
            const count = this.counts()[name] || 0;
            const choice = await UI.dialog({
                title: `Layer “${name}”`,
                body: `<div class="menu-list">
                    <button class="menu-item" data-v="current">${UI.icon('check')}<span>Make current</span></button>
                    <button class="menu-item" data-v="focus">${UI.icon('eye')}<span>Focus (dim other layers)</span></button>
                    <button class="menu-item" data-v="isolate">${UI.icon('eye')}<span>Isolate (turn other layers off)</span></button>
                    <button class="menu-item" data-v="select">${UI.icon('select')}<span>Select all objects on this layer (${count})</span></button>
                    <button class="menu-item" data-v="linetype">${UI.icon('lineweight')}<span>Linetype: ${UI.esc(L.linetype || 'CONTINUOUS')}</span></button>
                    ${name !== '0' ? `<button class="menu-item" data-v="rename">${UI.icon('text')}<span>Rename</span></button>` : ''}
                    ${name !== '0' ? `<button class="menu-item danger" data-v="delete">${UI.icon('trash')}<span>Delete${count ? ' (moves objects to layer 0)' : ''}</span></button>` : ''}
                </div>`,
                buttons: [{ text: 'Close', value: null }],
                onOpen: (root, close) => root.querySelectorAll('.menu-item').forEach(b => b.addEventListener('click', () => close(b.dataset.v)))
            });
            switch (choice) {
                case 'current': this.setActiveLayer(name); break;
                case 'focus': this.focusLayer(name); break;
                case 'isolate': for (const n in layers) layers[n].visible = n === name; L.frozen = false; this.tools.activeLayer = name; this.changed(true); break;
                case 'select':
                    this.engine.selectedEntities.clear();
                    this.engine.drawing.entities.forEach(e => { if (e.layer === name && this.engine.inSpace(e)) this.engine.selectedEntities.add(e.id); });
                    this.tools.setTool('SELECT'); this.tools.notifySelection(); this.engine.render();
                    break;
                case 'linetype': {
                    const r = await UI.form({ title: 'Layer linetype', fields: [{ key: 'lt', label: 'Linetype', type: 'select', value: L.linetype || 'CONTINUOUS', options: this.linetypeNames() }] });
                    if (r) { L.linetype = r.lt; this.changed(true); }
                    break;
                }
                case 'rename': {
                    const nn = await UI.prompt('Rename layer', 'New name', name);
                    if (!nn || nn === name) break;
                    if (layers[nn]) { UI.toast('A layer with that name exists'); break; }
                    layers[nn] = Object.assign({}, L, { name: nn }); delete layers[name];
                    const fix = list => list.forEach(e => { if (e.layer === name) e.layer = nn; (e.attribs || []).forEach(a => { if (a.layer === name) a.layer = nn; }); });
                    fix(this.engine.drawing.entities); for (const b in this.engine.drawing.blocks) fix(this.engine.drawing.blocks[b].entities);
                    if (this.tools.activeLayer === name) this.tools.activeLayer = nn;
                    this.changed(true);
                    break;
                }
                case 'delete': {
                    if (count && !(await UI.confirm('Delete layer', `${count} objects will move to layer 0.`, 'Delete', true))) break;
                    this.engine.drawing.entities.forEach(e => { if (e.layer === name) e.layer = '0'; });
                    delete layers[name];
                    if (this.tools.activeLayer === name) this.tools.activeLayer = '0';
                    this.changed(true);
                    break;
                }
            }
        }

        focusLayer(name) {
            if (!this._savedLayerVisibility) {
                this._savedLayerVisibility = {};
                for (const [k, L] of Object.entries(this.engine.drawing.layers)) {
                    this._savedLayerVisibility[k] = { visible: L.visible !== false, frozen: !!L.frozen };
                }
            }
            this.engine.setLayerFocus(name, true);
            this.showFocusBanner(name);
            this.changed(false);
            UI.toast(`Focus mode active: ${name}`, 'ok');
        }

        showFocusBanner(name) {
            let banner = document.getElementById('focus-mode-hud');
            if (!banner) {
                banner = document.createElement('div');
                banner.id = 'focus-mode-hud';
                banner.className = 'focus-mode-hud';
                const vp = document.getElementById('viewport');
                if (vp) vp.appendChild(banner);
            }
            banner.innerHTML = `<span>Focus: <b>${esc(name)}</b></span><button class="focus-exit-btn">Exit Focus</button>`;
            banner.querySelector('.focus-exit-btn').onclick = () => this.exitFocus();
        }

        exitFocus() {
            if (this.engine.focusLayers) {
                this.engine.clearLayerFocus();
                if (this._savedLayerVisibility) {
                    for (const [k, s] of Object.entries(this._savedLayerVisibility)) {
                        if (this.engine.drawing.layers[k]) {
                            this.engine.drawing.layers[k].visible = s.visible;
                            this.engine.drawing.layers[k].frozen = s.frozen;
                        }
                    }
                    this._savedLayerVisibility = null;
                }
                const banner = document.getElementById('focus-mode-hud');
                if (banner) banner.remove();
                this.changed(false);
                UI.toast('Restored original layer visibility', 'ok');
            }
        }

        async customPresetsDialog() {
            const d = this.engine.drawing;
            const presets = d.layerPresets || (d.layerPresets = {});
            const names = Object.keys(presets);
            const choice = await UI.dialog({
                title: 'Layer Presets',
                body: `
                    <div class="menu-list">
                        ${names.length ? names.map(n => `<div class="ref-row"><button class="menu-item" style="flex:1" data-load="${esc(n)}"><span>${esc(n)}</span></button><button class="tbtn" data-del="${esc(n)}">${UI.icon('trash', 18)}</button></div>`).join('') : '<div class="modal-text">No custom presets saved yet. Save current layer setup to recall anytime.</div>'}
                    </div>
                `,
                buttons: [{ text: 'Close', value: null }, { text: 'Save Current Setup…', value: 'save', primary: true }],
                onOpen: (root, close) => {
                    root.querySelectorAll('[data-load]').forEach(b => b.addEventListener('click', () => close({ load: b.dataset.load })));
                    root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => close({ del: b.dataset.del })));
                }
            });
            if (!choice) return;
            if (choice === 'save') {
                const name = await UI.prompt('Save Layer Preset', 'Preset Name (e.g. Electrical Review, Structural Only)', 'Preset ' + (names.length + 1));
                if (!name || !name.trim()) return;
                const P = window.ViewerExtensions && window.ViewerExtensions.Presets;
                if (P) P.savePreset(this.engine, name.trim());
                this.tools.saveState();
                UI.toast(`Saved preset “${name.trim()}”`, 'ok');
            } else if (choice.load) {
                const P = window.ViewerExtensions && window.ViewerExtensions.Presets;
                if (P) P.restorePreset(this.engine, choice.load);
                this.changed(true);
                UI.toast(`Restored preset “${choice.load}”`, 'ok');
            } else if (choice.del) {
                delete presets[choice.del];
                this.tools.saveState();
                this.customPresetsDialog();
            }
        }

        /** ACI palette picker; resolves to a hex colour, 'BYLAYER', 'BYBLOCK' or null (cancel). */
        pickColor(current, allowBy) {
            const std = [1, 2, 3, 4, 5, 6, 7, 8, 9, 250, 251, 252, 253, 254];
            const ext = []; for (let i = 10; i < 250; i += 2) ext.push(i);
            const sw = i => `<button class="pal" data-c="${Core.aciToHex(i)}" title="ACI ${i}" style="background:${Core.aciToHex(i)}"></button>`;
            return UI.dialog({
                title: 'Colour', wide: true,
                body: `${allowBy ? `<div class="pal-by"><button class="chip" data-c="BYLAYER">ByLayer</button><button class="chip" data-c="BYBLOCK">ByBlock</button></div>` : ''}
                    <div class="pal-grid std">${std.map(sw).join('')}</div>
                    <div class="pal-grid">${ext.map(sw).join('')}</div>
                    <label class="field"><span class="field-label">Custom (true colour)</span><span class="field-input"><input type="color" id="pal-custom" class="input" value="${Core.normalizeHex(current && current.startsWith && current.startsWith('#') ? current : '#FFFFFF')}"></span></label>`,
                buttons: [{ text: 'Cancel', value: null }, { text: 'Use custom', primary: true, value: root => root.querySelector('#pal-custom').value.toUpperCase() }],
                onOpen: (root, close) => root.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => close(b.dataset.c)))
            });
        }
    }

    global.LayerManager = LayerManager;
})(window);
