/**
 * App controller – wires the engine, tools, panels and the Android bridge together.
 */
(function () {
    'use strict';
    const Core = window.CadCore, U = Core.Units, I = UI.icon, esc = UI.esc;
    const $ = id => document.getElementById(id);
    const Bridge = window.AndroidBridge || null;
    const store = {
        get(k, d) { try { const v = localStorage.getItem('fc.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
        set(k, v) { try { localStorage.setItem('fc.' + k, JSON.stringify(v)); } catch (e) { /* ignore */ } }
    };

    // ── Core objects ─────────────────────────────────────────────────────
    const engine = new CadEngine($('cad-canvas'), {
        onCoordChange: (x, y) => { $('coords').textContent = `${U.length(x)},  ${U.length(y)}`; }
    });
    const tools = new CadTools(engine);
    const layers = new LayerManager(engine, tools, $('layer-list'));
    const props = new PropertiesPanel(engine, tools, layers);
    const cmd = new CommandBar(engine, tools);
    window.cadEngine = engine; window.cadTools = tools;
    props.init($('props-sheet'));
    cmd.init($('cmdline'));

    const state = { fileName: 'Drawing1.dxf', sourceType: 'dxf', ribbonTab: store.get('tab', 'Draw'), started: false };

    // ── Settings ─────────────────────────────────────────────────────────
    const settings = Object.assign({ theme: 'black', format: null, precision: null, snapModes: null, grid: false, lwt: false }, store.get('settings', {}));
    // Drawings look as in AutoCAD: classic black model space by default (one-time switch from the old grey)
    if (!settings.themeV2) { if (settings.theme === 'dark') settings.theme = 'black'; settings.themeV2 = true; try { store.set('settings', settings); } catch (e) { /* ignore */ } }
    function applySettings() {
        engine.theme = settings.theme;
        engine.showGrid = !!settings.grid;
        engine.showLineweights = !!settings.lwt;
        if (settings.snapModes) Object.assign(engine.snapModes, settings.snapModes);
        engine.polarEnabled = !!settings.polar; engine.polarAngle = settings.polarAngle || 15;
        $('viewport').style.background = engine.bgColor();
        updateToggles();
    }
    function saveSettings() { store.set('settings', settings); }
    function configureUnits() {
        const h = engine.drawing.header || {};
        let ins = h.insunits || 0;
        if (!ins) ins = h.measurement === 0 ? 1 : 4;
        const imperial = ins === 1 || ins === 2;
        U.configure({
            insunits: ins,
            format: settings.format || (imperial ? 'architectural' : 'decimal'),
            precision: settings.precision !== null && settings.precision !== undefined ? settings.precision : (h.luprec !== undefined ? Math.min(6, h.luprec) : (ins === 6 ? 3 : 2))
        });
    }

    // ── Static icons ─────────────────────────────────────────────────────
    const setIcon = (id, name, size) => { const el = $(id); if (el) el.innerHTML = I(name, size); };
    setIcon('btn-menu', 'menu'); setIcon('btn-undo', 'undo'); setIcon('btn-redo', 'redo'); setIcon('btn-find', 'search');
    setIcon('btn-layers', 'layers'); setIcon('btn-save', 'save'); setIcon('layers-close', 'x');
    setIcon('fab-fit', 'fit'); setIcon('fab-in', 'zoomIn'); setIcon('fab-out', 'zoomOut'); setIcon('fab-prev', 'zoomPrev'); setIcon('fab-exitfs', 'x'); setIcon('tog-cmd', 'keyboard', 16);
    document.querySelector('#start-open .bi').innerHTML = I('folder');
    document.querySelector('#start-new .bi').innerHTML = I('filePlus');
    if (document.querySelector('#start-boq .bi')) document.querySelector('#start-boq .bi').innerHTML = I('list');
    if (document.querySelector('#start-design .bi')) document.querySelector('#start-design .bi').innerHTML = I('building');
    if (document.querySelector('#start-guide .bi')) document.querySelector('#start-guide .bi').innerHTML = I('info');
    document.querySelector('#start-sample .bi').innerHTML = I('file');

    // ── Ribbon ───────────────────────────────────────────────────────────
    // Tabs → labelled groups → tools  [id, icon, label]
    const RIBBON = {
        View: [
            ['Navigate', [['SELECT', 'select', 'Select'], ['PAN', 'pan', 'Pan'], ['@FIT', 'fit', 'Extents'], ['ZOOM_WINDOW', 'zoomWindow', 'Window'], ['@PREV', 'zoomPrev', 'Previous'], ['@VIEWS', 'zoomWindow', 'Bookmarks'], ['@SHEETS', 'grid', 'Sheets'], ['@MINIMAP', 'grid', 'Minimap']]],
            ['3D', [['@VIEW3D', 'cube', '3D view']]],
            ['Display', [['@LAYERS', 'layers', 'Layers'], ['@THEME', 'sun', 'Background'], ['@OUTDOOR', 'eye', 'Outdoor'],['@PRESENT', 'star', 'Present'], ['@FULLSCREEN', 'fit', 'Full screen'], ['@FIDELITY', 'check', 'Fidelity']]],
            ['Find', [['@FIND', 'search', 'Smart search'], ['@SELECTALL', 'select', 'Select all'], ['@SIMILAR', 'select', 'Similar'], ['@COMPARE', 'layers', 'Compare']]]
        ],
        Design: [
            ['Design', [['@DESIGN', 'building', 'All design'], ['@STRUCTDRAFT', 'frame', 'Structural'], ['@MEPDESIGN_EL', 'bolt', 'Electrical'], ['@MEPDESIGN_SN', 'drop', 'Sanitary'], ['@MEPDESIGN_MV', 'fan', 'Ventilation']]],
            ['Quantities', [['@TAKEOFF_FULL', 'file', 'Project BOQ'], ['@TAKEOFF_ST', 'frame', 'Structural'], ['@TAKEOFF_AR', 'area', 'Architect.'], ['@TAKEOFF_EL', 'bolt', 'Electrical'], ['@TAKEOFF_SN', 'drop', 'Sanitary']]],
            ['Reference', [['@ESCODES', 'file', 'Eth. codes'], ['@DRAWGUIDE', 'info', 'Drawing guide']]]
        ],
        Draw: [
            ['Lines', [['LINE', 'line', 'Line'], ['POLYLINE', 'polyline', 'Polyline'], ['SPLINE', 'spline', 'Spline'], ['XLINE', 'xline', 'Constr. line'], ['SKETCH', 'spline', 'Sketch']]],
            ['Shapes', [['RECT', 'rect', 'Rectangle'], ['CIRCLE', 'circle', 'Circle'], ['ARC', 'arc', 'Arc'], ['ELLIPSE', 'ellipse', 'Ellipse'], ['POLYGON', 'polygon', 'Polygon'], ['REVCLOUD', 'polygon', 'Rev cloud']]],
            ['Fill & blocks', [['HATCH', 'hatch', 'Hatch'], ['@LIBRARY', 'block', 'Symbols'], ['INSERT', 'block', 'Insert block']]],
            ['Points', [['POINT', 'point', 'Point'], ['DIVIDE', 'point', 'Divide'], ['MEASURE_ALONG', 'ruler', 'Measure along']]]
        ],
        Edit: [
            ['Transform', [['MOVE', 'move', 'Move'], ['COPY', 'copy', 'Copy'], ['ROTATE', 'rotate', 'Rotate'], ['SCALE', 'scale', 'Scale'], ['MIRROR', 'mirror', 'Mirror'], ['STRETCH', 'scale', 'Stretch'], ['ALIGN', 'move', 'Align']]],
            ['Shape', [['OFFSET', 'offset', 'Offset'], ['TRIM', 'trim', 'Trim'], ['EXTEND', 'extend', 'Extend'], ['FILLET', 'fillet', 'Fillet'], ['CHAMFER', 'chamfer', 'Chamfer'], ['BREAK', 'trim', 'Break'], ['LENGTHEN', 'extend', 'Lengthen'], ['JOIN', 'join', 'Join'], ['EXPLODE', 'explode', 'Explode']]],
            ['Array', [['ARRAY_RECT', 'array', 'Array'], ['ARRAY_POLAR', 'arrayPolar', 'Polar array']]],
            ['Blocks & groups', [['BLOCK', 'block', 'Make block'], ['GROUP', 'layers', 'Group'], ['UNGROUP', 'explode', 'Ungroup'], ['MATCHPROP', 'properties', 'Match prop']]],
            ['Clipboard', [['@CLIPCOPY', 'copy', 'Copy clip'], ['PASTE', 'file', 'Paste']]],
            ['Clean up', [['ERASE', 'erase', 'Erase'], ['@OVERKILL', 'erase', 'Overkill'], ['@PURGE', 'trash', 'Purge']]]
        ],
        Dimension: [
            ['Linear', [['DIMENSION', 'dimLinear', 'Linear'], ['ALIGNED_DIM', 'dimAligned', 'Aligned'], ['DIM_CONTINUE', 'dimContinue', 'Continue'], ['DIM_BASELINE', 'dimBaseline', 'Baseline']]],
            ['Angles', [['ANGULAR_DIM', 'dimAngular', 'Angular'], ['ANGULAR3_DIM', 'dimAngular', '3-point']]],
            ['Arcs & circles', [['RADIAL_DIM', 'dimRadius', 'Radius'], ['DIAMETER_DIM', 'dimDiameter', 'Diameter'], ['ARCLEN_DIM', 'arc', 'Arc length']]],
            ['Style', [['@DIMSTYLE', 'settings', 'Dim styles']]]
        ],
        Annotate: [
            ['Text', [['TEXT', 'text', 'Text'], ['LEADER', 'leader', 'Leader']]],
            ['Markup', [['MK_REVCLOUD', 'polygon', 'Cloud'], ['MK_SKETCH', 'spline', 'Pen'], ['MK_LEADER', 'leader', 'Note'], ['MK_TEXT', 'text', 'Text'], ['MK_RECT', 'rect', 'Box'], ['MK_CIRCLE', 'circle', 'Circle'], ['MK_LINE', 'line', 'Line'], ['MK_DIMENSION', 'dimLinear', 'Dimension'], ['MK_PHOTO', 'image', 'Photo']]],
            ['Review', [['@REPORT', 'pdf', 'Report'], ['@MARKUPS', 'eye', 'Show/hide']]]
        ],
        Measure: [
            ['Quick', [['MEASURE_QUICK', 'quick', 'Quick']]],
            ['Distance', [['MEASURE_DIST', 'ruler', 'Distance'], ['MEASURE_PATH', 'path', 'Path'], ['MEASURE_GAP', 'perp', 'Perpend.'], ['MEASURE_ANGLE', 'dimAngular', 'Angle']]],
            ['Objects', [['MEASURE_LENGTH', 'measureLen', 'Length'], ['MEASURE_RADIUS', 'dimRadius', 'Radius'], ['MEASURE_AREA', 'area', 'Area']]],
            ['Scale', [['MEASURE_CALIBRATE', 'ruler', 'Calibrate']]],
            ['Points', [['ID', 'locate', 'Coordinates'], ['@LIST', 'list', 'List'], ['@CSV', 'list', 'Export coords'], ['@UNITS', 'settings', 'Units']]]
        ],
        Project: [
            ['Project', [['@PROJECTS', 'folder', 'Projects'], ['@PROJDRAWINGS', 'file', 'Drawings']]],
            ['Bill', [['@TAKEOFF_FULL', 'file', 'Project BOQ'], ['@QTYREVIEW', 'check', 'Review qty'], ['@ESTIMATE', 'list', 'Estimate']]],
            ['Site', [['@ISSUES', 'info', 'Issues'], ['@REVISIONS', 'clock', 'Revisions'], ['@HEALTH', 'check', 'Health']]],
            ['Help', [['@GUIDE', 'help', 'Guide']]]
        ]
    };
    const TAB_ALIAS = { Modify: 'Edit', Markup: 'Annotate' };
    if (TAB_ALIAS[state.ribbonTab]) state.ribbonTab = TAB_ALIAS[state.ribbonTab];

    function favTools() {
        const all = {};
        Object.keys(RIBBON).forEach(t => { if (t !== '★') RIBBON[t].forEach(([, list]) => list.forEach(x => { all[x[0]] = x; })); });
        return (settings.favTools || []).map(id => all[id]).filter(Boolean);
    }
    function renderRibbon() {
        const fav = favTools();
        if (fav.length) RIBBON['★'] = [['Favorites', fav]]; else delete RIBBON['★'];
        if (fav.length && !state.favOrdered) { const r = Object.assign({ '★': RIBBON['★'] }, RIBBON); Object.keys(RIBBON).forEach(k => delete RIBBON[k]); Object.assign(RIBBON, r); state.favOrdered = true; }
        if (!RIBBON[state.ribbonTab]) state.ribbonTab = 'Draw';
        const collapsed = !!settings.ribbonCollapsed;
        document.body.classList.toggle('ribbon-min', collapsed);
        $('ribbon-tabs').innerHTML = Object.keys(RIBBON).map(t => `<button class="rtab ${t === state.ribbonTab ? 'on' : ''}" data-tab="${t}">${t}</button>`).join('')
            + `<button class="rtab rtab-min" data-min="1" aria-label="${collapsed ? 'Show tools' : 'Minimise ribbon'}">${I(collapsed ? 'chevronDown' : 'chevronDown', 16)}</button>`;
        { const on = $('ribbon-tabs').querySelector('.rtab.on'), bar = $('ribbon-tabs'); if (on && bar && (on.offsetLeft < bar.scrollLeft || on.offsetLeft + on.offsetWidth > bar.scrollLeft + bar.clientWidth)) bar.scrollLeft = Math.max(0, on.offsetLeft - 16); }
        const btn = ([id, ic, label]) => `<button class="tool ${id === state.activeRibbonId || (id === tools.currentTool && !state.activeRibbonId) ? 'on' : ''}" data-tool="${id}">${I(ic)}<span>${label}</span>${window.Pro ? Pro.badge(id) : ''}</button>`;
        const cg = settings.collapsedGroups || {};
        $('ribbon-tools').innerHTML = RIBBON[state.ribbonTab].map(([g, list]) => {
            const key = state.ribbonTab + '/' + g, folded = cg[key] && list.length > 1;
            const active = list.some(x => x[0] === state.activeRibbonId || x[0] === tools.currentTool);
            return `<div class="rgroup ${folded ? 'folded' : ''}"><button class="rg-label" data-group="${esc(key)}">${g}${list.length > 1 ? ' ' + I(folded ? 'chevronRight' : 'chevronDown', 10) : ''}</button><div class="rg-tools">${folded ? `<button class="tool rg-unfold ${active ? 'on' : ''}" data-group="${esc(key)}">${I(list[0][1])}<span>${g} ▸</span></button>` : list.map(btn).join('')}</div></div>`;
        }).join('');
    }
    const tabsEnd = () => { const t = $('ribbon-tabs'); t.classList.toggle('at-end', t.scrollLeft + t.clientWidth >= t.scrollWidth - 4); };
    $('ribbon-tabs').addEventListener('scroll', tabsEnd, { passive: true });
    window.addEventListener('resize', tabsEnd);
    setTimeout(tabsEnd, 0);
    $('ribbon-tabs').addEventListener('click', e => {
        if (e.target.closest('[data-min]')) { settings.ribbonCollapsed = !settings.ribbonCollapsed; saveSettings(); renderRibbon(); haptic(); setTimeout(() => engine.resize(), 30); return; }
        const b = e.target.closest('[data-tab]'); if (!b) return;
        // AutoCAD-style: tapping the open tab minimises the ribbon; any tab restores it
        if (b.dataset.tab === state.ribbonTab && !settings.ribbonCollapsed) settings.ribbonCollapsed = true;
        else settings.ribbonCollapsed = false;
        saveSettings(); haptic();
        setTimeout(() => engine.resize(), 30);
        state.ribbonTab = b.dataset.tab; store.set('tab', state.ribbonTab); renderRibbon();
        $('ribbon-tools').scrollLeft = 0;
    });
    // Long-press a tool to add it to / remove it from the ★ Favorites tab
    let favTimer = 0, favLong = false;
    $('ribbon-tools').addEventListener('pointerdown', e => {
        const b = e.target.closest('[data-tool]'); if (!b) return;
        favLong = false;
        favTimer = setTimeout(async () => {
            favLong = true;
            const id = b.dataset.tool, list = settings.favTools || [];
            const has = list.includes(id);
            settings.favTools = has ? list.filter(x => x !== id) : list.concat([id]);
            saveSettings(); state.favOrdered = false; renderRibbon();
            UI.toast(has ? 'Removed from ★ Favorites' : 'Added to ★ Favorites (long-press again to remove)', 'ok');
        }, 550);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => $('ribbon-tools').addEventListener(ev, () => clearTimeout(favTimer)));
    $('ribbon-tools').addEventListener('click', e => {
        if (favLong) { favLong = false; e.preventDefault(); return; }
        const gb = e.target.closest('[data-group]');
        if (gb) { const cg = settings.collapsedGroups || (settings.collapsedGroups = {}); const k = gb.dataset.group; if (cg[k]) delete cg[k]; else cg[k] = 1; saveSettings(); renderRibbon(); haptic(); return; }
        const b = e.target.closest('[data-tool]'); if (!b) return;
        const id = b.dataset.tool;
        haptic();
        if (id.startsWith('@')) { action(id.slice(1)); return; }
        const markup = id.startsWith('MK_'), tool = markup ? id.slice(3) : id;
        if (id === state.activeRibbonId && id !== 'SELECT') { state.activeRibbonId = null; tools.setMarkup(false); tools.setTool('SELECT'); return; }
        if (window.Pro && !Pro.allow(id)) return;
        tools.setMarkup(markup);
        state.activeRibbonId = id;
        tools.setTool(tool).then(() => { if (markup) { layers.render(); updateSub(); } renderRibbon(); });
    });

    // ── Tool callbacks ───────────────────────────────────────────────────
    let viewer3d = null;
    /** Light vibration feedback (native haptics on Android; navigator.vibrate elsewhere). */
    function haptic(kind) {
        if (settings.haptics === false) return;
        try { if (Bridge && Bridge.haptic) Bridge.haptic(kind || 1); else if (navigator.vibrate) navigator.vibrate(kind === 2 ? 18 : 8); } catch (e) { /* ignore */ }
    }
    window.cadHaptic = haptic;
    let promptTimer = 0;
    tools.onPromptChange = msg => {
        const el = $('prompt'); el.textContent = msg; el.classList.remove('idle');
        clearTimeout(promptTimer);
        promptTimer = setTimeout(() => { if (tools.currentTool === 'SELECT') el.classList.add('idle'); }, 5000);
    };
    tools.onToolChange = (t) => { if (t === 'SELECT') { tools.setMarkup(false); state.activeRibbonId = null; } else if (state.activeRibbonId && state.activeRibbonId.replace(/^MK_/, '') !== t) { state.activeRibbonId = null; tools.setMarkup(false); } renderRibbon(); hideMeasure(); };
    tools.onContextChange = acts => renderContext(acts);
    tools.onSelectionChange = sel => { renderSelBar(sel); props.refresh(sel); };
    tools.onMeasure = r => showMeasure(r);
    tools.onOpenProperties = sel => props.show(sel);
    tools.onDirtyChange = d => { $('dirty-dot').hidden = !d; if (d) { scheduleAutosave(); if (window.ProjectUI) ProjectUI.changed(); } };
    layers.onChange = () => { engine.render(); updateSub(); };

    function renderContext(acts) {
        const el = $('context-bar');
        el.innerHTML = acts.map(a => `<button class="cbtn ${a.primary ? 'primary' : ''}" data-act="${a.id}" ${a.disabled ? 'disabled' : ''}>${I(a.icon, 18)}<span>${esc(a.label)}</span></button>`).join('');
        $('sel-bar').style.display = acts.length ? 'none' : '';
    }
    $('context-bar').addEventListener('click', e => { const b = e.target.closest('[data-act]'); if (b) tools.runContextAction(b.dataset.act); });

    function renderSelBar(sel) {
        const el = $('sel-bar');
        if (!sel || !sel.length || tools.currentTool !== 'SELECT') { el.innerHTML = ''; return; }
        const btn = (id, ic, label) => `<button class="cbtn" data-sel="${id}">${I(ic, 18)}<span>${label}</span></button>`;
        el.innerHTML = `<span class="count">${sel.length}</span>` +
            btn('PROPS', 'properties', 'Properties') + btn('MOVE', 'move', 'Move') + btn('COPY', 'copy', 'Copy') + btn('ROTATE', 'rotate', 'Rotate') +
            btn('SCALE', 'scale', 'Scale') + btn('MIRROR', 'mirror', 'Mirror') + btn('ERASE', 'erase', 'Erase') +
            (sel.some(e => ['INSERT', 'LWPOLYLINE', 'DIMENSION', 'HATCH', 'MTEXT'].includes(e.type)) ? btn('EXPLODE', 'explode', 'Explode') : '') +
            btn('ARRAY_RECT', 'array', 'Array') + btn('SIMILAR', 'select', 'Similar') + btn('BLOCK', 'block', 'Make block') + btn('CLEAR', 'x', 'Deselect');
    }
    $('sel-bar').addEventListener('click', e => {
        const b = e.target.closest('[data-sel]'); if (!b) return;
        const id = b.dataset.sel;
        if (id === 'PROPS') props.show(engine.getSelected());
        else if (id === 'SIMILAR') tools.selectSimilar();
        else if (id === 'CLEAR') { engine.selectedEntities.clear(); tools.notifySelection(); engine.render(); }
        else tools.setTool(id);
    });

    function showMeasure(r) {
        const el = $('measure-card');
        if (CadTools.UM && CadTools.UM.k !== 1 && /^(Distance|Path|Area|Perp|Length|Line|Arc|Circle|Quick|Polyline|Spline|Ellipse|Object|Hatch|Angle)/.test(r.title)) r = Object.assign({}, r, { rows: (r.rows || []).concat([['Calibrated scale', '×' + +CadTools.UM.k.toPrecision(6)]]) });
        el.innerHTML = `<div class="mc-head"><span>${esc(r.title)}</span><button class="icon-btn mc-x" id="mc-x">${I('x', 16)}</button></div>
            <div class="mc-main">${esc(r.main)}</div><div class="mc-rows">${(r.rows || []).map(([k, v]) => `<span>${esc(k)}</span><b>${esc(v)}</b>`).join('')}</div>`;
        if (r.measurement) { const add=document.createElement('button'); add.className='btn'; add.textContent='Add to project BOQ'; add.onclick=()=>ProjectUI.addMeasurement(r.measurement).catch(e=>ProjectUI.error(e)); el.appendChild(add); }
        el.classList.add('show');
        $('mc-x').addEventListener('click', hideMeasure);
    }
    function hideMeasure() { $('measure-card').classList.remove('show'); }

    // ── Top bar & FABs ───────────────────────────────────────────────────
    $('btn-undo').addEventListener('click', () => tools.undo());
    $('btn-redo').addEventListener('click', () => tools.redo());
    $('btn-layers').addEventListener('click', () => action('LAYERS'));
    $('layers-close').addEventListener('click', () => UI.closePanel($('layer-drawer')));
    $('btn-save').addEventListener('click', () => action('SAVE'));
    $('btn-find').addEventListener('click', () => action('FIND'));
    $('btn-menu').addEventListener('click', () => openMenu());
    $('fab-fit').addEventListener('click', () => engine.zoomExtents());
    $('fab-in').addEventListener('click', () => engine.zoomBy(1.6));
    $('fab-out').addEventListener('click', () => engine.zoomBy(1 / 1.6));
    $('fab-prev').addEventListener('click', () => engine.zoomPrevious());
    $('fab-exitfs').addEventListener('click', () => setFullscreen(false));
    $('coords').addEventListener('click', () => action('UNITS'));
    $('space-toggle').addEventListener('click', e => {
        if (e.target.closest('#btn-open-sheets')) { openSheetBrowser(); return; }
        const b = e.target.closest('[data-space]');
        if (b) setSpace(b.dataset.space);
    });
    function renderSpaceTabs() {
        const lays = engine.layoutTabs ? engine.layoutTabs() : engine.layoutList();
        $('space-toggle').innerHTML = `<button class="sheets-gallery-btn" id="btn-open-sheets" title="Sheet browser">${I('grid', 14)} Sheets</button>` + [{ name: 'Model', space: 'model' }].concat(lays).map(l => `<button data-space="${esc(l.space)}" class="${l.space === engine.space ? 'on' : ''}${l.empty ? ' empty' : ''}">${esc(l.name)}</button>`).join('');
    }

    window.cadAfterSpace = () => { renderSpaceTabs(); updateSub(); };
    function setSpace(sp) {
        engine.setSpace(sp);
        if (sp !== 'model' && engine.layoutTabs && (engine.layoutTabs().find(l => l.space === sp) || {}).empty) UI.toast('Nothing is drawn on this layout. The drawing is on the Model tab.');
        renderSpaceTabs();
        updateSub();
    }

    // ── Status toggles ───────────────────────────────────────────────────
    function updateToggles() {
        $('tog-snap').classList.toggle('on', engine.snapEnabled);
        $('tog-ortho').classList.toggle('on', engine.orthoEnabled);
        $('tog-polar').classList.toggle('on', engine.polarEnabled);
        $('tog-grid').classList.toggle('on', engine.showGrid);
        $('tog-lwt').classList.toggle('on', engine.showLineweights);
        $('tog-cmd').classList.toggle('on', cmd.visible);
    }
    let snapPressT = 0, snapLong = false;
    $('tog-snap').addEventListener('pointerdown', () => { snapLong = false; snapPressT = setTimeout(() => { snapLong = true; action('OSNAP'); }, 500); });
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => $('tog-snap').addEventListener(ev, () => clearTimeout(snapPressT)));
    $('tog-snap').addEventListener('click', () => { if (snapLong) return; action('SNAP'); });
    $('tog-ortho').addEventListener('click', () => action('ORTHO'));
    $('tog-color').addEventListener('click', () => action('COLOR'));
    function updateColorSwatch() {
        const c = tools.activeColor, L = engine.drawing.layers[tools.activeLayer] || {};
        const sw = $('color-swatch');
        sw.style.background = c === null || c === undefined ? (L.color || '#FFF') : c === 'BYBLOCK' ? 'transparent' : c;
        sw.classList.toggle('bylayer', c === null || c === undefined);
        $('tog-color').title = c ? 'Colour ' + c : 'Colour ByLayer';
    }
    $('tog-polar').addEventListener('click', () => action('POLAR'));
    $('tog-grid').addEventListener('click', () => action('GRID'));
    $('tog-lwt').addEventListener('click', () => action('LWT'));
    $('tog-cmd').addEventListener('click', () => { cmd.toggle(); updateToggles(); setTimeout(() => engine.resize(), 30); });
    cmd.onAction = a => action(a);

    // ── Actions ──────────────────────────────────────────────────────────
    async function action(a) {
        if (window.Pro && !Pro.allow(a)) return;
        switch (a) {
            case 'PROJECTS': ProjectUI.open(); break;
            case 'HEALTH': ProjectUI.open('health'); break;
            case 'PROJDRAWINGS': ProjectUI.open('drawings'); break;
            case 'QTYREVIEW': ProjectUI.open('review'); break;
            case 'ESTIMATE': ProjectUI.open('estimate'); break;
            case 'ISSUES': ProjectUI.open('issues'); break;
            case 'REVISIONS': ProjectUI.open('revisions'); break;
            case 'OUTDOOR': {
                const on = document.body.classList.toggle('outdoor');
                settings.theme = on ? 'light' : 'black'; saveSettings(); applySettings(); engine.render(); store.set('outdoor', on);
                UI.toast(on ? 'Outdoor mode on – high contrast for sunlight' : 'Outdoor mode off', 'ok');
                break;
            }
            case 'GUIDE': {
                const start = await UI.dialog({ title: 'Try a complete workflow', body: '<ol><li>Open the sample plan or your own drawing.</li><li>Create a project and add the drawing (Project ▸ Projects).</li><li>Measure distance or area; use Calibrate if scale is unknown.</li><li>For structural drawings, run Measure ▸ Take-off and review every assumption.</li><li>Set rates in Project ▸ Estimate, then save a revision before editing.</li><li>Select an object or photo pin and create a site issue (Project ▸ Issues).</li><li>Export a complete project backup.</li></ol>', buttons: [{text:'Close',value:false},{text:'Open sample',value:true,primary:true}] });
                if (start && await confirmDiscard()) openSample();
                break;
            }
            case 'PDFIMPORT': PdfImport.open(window.cadApp); break;
            case 'ABOUT': AboutUI.open(); break;
            case 'EDITIONS': Pro.showUpgrade(null); break;
            case 'UNDO': tools.undo(); break;
            case 'REDO': tools.redo(); break;
            case 'FIT': case 'ZOOM_EXTENTS': engine.zoomExtents(); break;
            case 'PREV': case 'ZOOM_PREV': engine.zoomPrevious(); break;
            case 'LAYERS': layers.render(); UI.togglePanel($('layer-drawer')); break;
            case 'PROPERTIES': { const s = engine.getSelected(); if (s.length) props.show(s); else UI.toast('Select objects first'); break; }
            case 'FIND': openFind(); break;
            case 'SAVE': quickSave(); break;
            case 'SAVEAS': saveDxf(); break;
            case 'SAVEDWG': saveDwg(); break;
            case 'VERSIONS': versionsDialog(); break;
            case 'RECOVERY': recoveryDialog(); break;
            case 'OPEN': openFile(); break;
            case 'NEW': newDrawing(); break;
            case 'PDF': exportPdf(); break;
            case 'PRINT': exportPdf(true); break;
            case 'PNG': exportPng(); break;
            case 'FONTS': fontsDialog(); break;
            case 'TAKEOFF': {
                const kind = await UI.dialog({ title: 'Quantity take-off', body: '<div class="modal-text"><b>Structural</b> reads bar labels, member titles and sizes: bar schedule, concrete, formwork, earthwork.<br><br><b>Architectural</b> reads the floor plans: block work, doors and windows, plastering, floor and wall tiles, skirting, painting, glazing.<br><br><b>Sanitary</b> reads the water supply and waste plans: fixtures, PPR and PVC pipes by size, floor drains, valves, manholes.<br><br><b>Electrical</b> reads the installation plans: boards, light / socket points, switches, sockets, fittings, TV and telephone.<br><br><b>Project BOQ</b> does all of them in one step: it recognises the AR, ST, SN and EL drawings of the project, runs every take-off, adds mechanical installation and site works, prices the bill from your rate library and lists what to check.</div>', buttons: [{ text: 'Cancel', value: null }, { text: 'Project BOQ', value: 'full' }, { text: 'Electrical', value: 'el' }, { text: 'Sanitary', value: 'sn' }, { text: 'Architectural', value: 'arch' }, { text: 'Structural', value: 'st', primary: true }] });
                if (kind === 'st') TakeoffUI.start(engine); else if (kind === 'arch') ArchTakeoffUI.start(engine); else if ((kind === 'el' || kind === 'sn') && window.MepTakeoffUI) MepTakeoffUI.start(engine, kind); else if (kind === 'full' && window.FullBoqUI) FullBoqUI.start(engine);
                break;
            }
            case 'TAKEOFF_ST': TakeoffUI.start(engine); break;
            case 'TAKEOFF_AR': ArchTakeoffUI.start(engine); break;
            case 'TAKEOFF_EL': if (window.MepTakeoffUI) MepTakeoffUI.start(engine, 'el'); break;
            case 'TAKEOFF_FULL': if (window.FullBoqUI) FullBoqUI.start(engine); break;
            case 'DRAWGUIDE': if (window.DrawingGuideUI) DrawingGuideUI.start(engine); break;
            case 'ESCODES': if (window.EsCodesUI) EsCodesUI.start(engine); break;
            case 'MEPDESIGN': if (window.MepDesignUI) MepDesignUI.start(engine); break;
            case 'MEPDESIGN_EL': if (window.MepDesignUI) MepDesignUI.start(engine, 'el'); break;
            case 'MEPDESIGN_SN': if (window.MepDesignUI) MepDesignUI.start(engine, 'sn'); break;
            case 'MEPDESIGN_MV': if (window.MepDesignUI) MepDesignUI.start(engine, 'vent'); break;
            case 'DESIGN': if (window.DesignHub) DesignHub.open(engine); break;
            case 'TAKEOFF_SN': if (window.MepTakeoffUI) MepTakeoffUI.start(engine, 'sn'); break;
            case 'STRUCTDRAFT': if (window.StructDrafterUI) StructDrafterUI.start(engine); break;
            case 'HAPTICS': settings.haptics = settings.haptics === false; saveSettings(); haptic(2); UI.toast('Vibration feedback ' + (settings.haptics ? 'on' : 'off')); break;
            case 'SCREENON': settings.keepScreenOn = settings.keepScreenOn === false; saveSettings(); applyDevice(); UI.toast(settings.keepScreenOn ? 'Screen stays on while the app is open' : 'Screen turns off normally'); break;
            case 'VOLZOOM': settings.volumeZoom = !settings.volumeZoom; saveSettings(); applyDevice(); UI.toast(settings.volumeZoom ? 'Volume up / down now zoom in / out' : 'Volume keys change the volume again'); break;
            case 'VIEW3D': {
                if (!viewer3d) { viewer3d = new Viewer3D(engine); viewer3d.onSaveImage = (bytes) => deliver(baseName() + '-3d.png', 'image/png', bytes, false); }
                viewer3d.open();
                break;
            }
            case 'SHARE': shareDxf(); break;
            case 'LIST': listSelection(); break;
            case 'REGEN': engine.invalidate(); engine.renderNow(); UI.toast('Regenerated'); break;
            case 'GRID': settings.grid = engine.showGrid = !engine.showGrid; saveSettings(); updateToggles(); engine.render(); break;
            case 'SNAP': engine.snapEnabled = !engine.snapEnabled; updateToggles(); UI.toast('Object snap ' + (engine.snapEnabled ? 'on' : 'off')); break;
            case 'ORTHO': engine.orthoEnabled = !engine.orthoEnabled; if (engine.orthoEnabled) engine.polarEnabled = false; updateToggles(); UI.toast('Ortho ' + (engine.orthoEnabled ? 'on' : 'off')); break;
            case 'LWT': settings.lwt = engine.showLineweights = !engine.showLineweights; saveSettings(); updateToggles(); engine.render(); break;
            case 'OSNAP': osnapDialog(); break;
            case 'POLAR': engine.polarEnabled = !engine.polarEnabled; if (engine.polarEnabled) engine.orthoEnabled = false; settings.polar = engine.polarEnabled; saveSettings(); updateToggles(); UI.toast(`Polar tracking ${engine.polarEnabled ? 'on (' + engine.polarAngle + '°)' : 'off'}`); break;
            case 'SIMILAR': tools.selectSimilar(); break;
            case 'PURGE': tools.purge(); break;
            case 'UNITS': unitsDialog(); break;
            case 'THEME': {
                // Dark → Classic CAD black → White
                const order = ['dark', 'black', 'light'], names = { dark: 'Dark background', black: 'Classic CAD black', light: 'White background' };
                settings.theme = order[(order.indexOf(settings.theme) + 1) % order.length] || 'dark';
                saveSettings(); applySettings(); engine.renderNow(); UI.toast(names[settings.theme]);
                break;
            }
            case 'SELECTALL':
                tools.setTool('SELECT').then(() => {
                    engine.drawing.entities.forEach(e => { if (engine.inSpace(e) && engine.isLayerOn(e.layer)) engine.selectedEntities.add(e.id); });
                    tools.notifySelection(); engine.render();
                });
                break;
            case 'HELP': helpDialog(); break;
            case 'INFO': drawingInfo(); break;
            case 'MODEL': setSpace('model'); break;
            case 'LAYOUT': if (engine.hasPaperSpace()) setSpace(engine.layoutList()[0].space); else UI.toast('This drawing has no layout (paper space) content'); break;
            case 'HOME': showStart(); break;
            case 'CLIPCOPY': tools.copyToClipboard(); break;
            case 'COLOR': {
                const sel = tools.editable(engine.getSelected());
                const c = await layers.pickColor(sel.length ? sel[0].color : tools.activeColor, true);
                if (!c) break;
                const v = c === 'BYLAYER' ? null : c;
                if (sel.length) { sel.forEach(e => { e.color = v; engine.invalidate(e); }); tools.saveState(); UI.toast(`Colour applied to ${sel.length} object(s)`, 'ok'); }
                else { tools.activeColor = v; UI.toast(v ? 'New objects will be drawn in this colour' : 'New objects use the layer colour (ByLayer)', 'ok'); }
                updateColorSwatch(); engine.render();
                break;
            }
            case 'DIMSTYLE': dimStyleDialog(); break;
            case 'SVG': exportSvg(); break;
            case 'CSV': exportCsv(); break;
            case 'FILES': openFiles(); break;
            case 'OVERKILL': tools.overkill(engine.getSelected()); break;
            case 'VIEWS': case 'BOOKMARKS': openBookmarks(); break;
            case 'SHEETS': openSheetBrowser(); break;
            case 'PRESENT': case 'PRESENTATION': togglePresentationMode(); break;
            case 'MINIMAP': toggleMinimap(); break;
            case 'FIDELITY': openFidelityDialog(); break;
            case 'COMPARE': startCompare(); break;
            case 'LIBRARY': openLibrary(); break;
            case 'REPORT': markupReport(); break;
            case 'XREFS': refsDialog(false); break;
            case 'FULLSCREEN': setFullscreen(!document.body.classList.contains('viewer')); break;
            case 'MARKUPS': { const L = engine.drawing.layers.MARKUP; if (!L) { UI.toast('No markups in this drawing yet'); break; } L.visible = L.visible === false; engine.invalidate(); UI.toast(L.visible ? 'Markups shown' : 'Markups hidden'); break; }
        }
        updateToggles();
    }

    // ── Menu drawer ──────────────────────────────────────────────────────
    function openMenu() {
        const el = $('menu-drawer');
        const item = (a, ic, label, small) => `<button class="menu-item" data-a="${a}">${I(ic)}<span>${label}</span>${small ? `<small>${esc(small)}</small>` : ''}</button>`;
        const onOff = v => (v ? 'On' : 'Off');
        // Categories (accordion: one open at a time, remembered)
        const groups = [
            { id: 'project', icon: 'folder', title: 'Projects & site work', sub: 'Quantities, costs, issues, revisions', items: [['PROJECTS','folder','Project workspace'],['HEALTH','check','Drawing health'],['PDFIMPORT','pdf','Import PDF drawing']] },
            { id: 'file', icon: 'folder', title: 'File', sub: 'Open, recent, new, versions', items: [
                ['HOME', 'clock', 'Recent files'], ['OPEN', 'folder', 'Open…', 'DWG / DXF'], ['FILES', 'folder', 'File browser'],
                ['NEW', 'filePlus', 'New drawing'], ['VERSIONS', 'clock', 'Versions'], ['RECOVERY', 'undo', 'Recover drawings']] },
            { id: 'design', icon: 'building', title: 'Building design', sub: 'Structural, electrical, sanitary, ventilation', items: [
                ['DESIGN', 'building', 'All design', 'one screen'],
                ['STRUCTDRAFT', 'frame', 'Structural', 'frame, footings'], ['MEPDESIGN_EL', 'bolt', 'Electrical', 'light, power'],
                ['MEPDESIGN_SN', 'drop', 'Sanitary', 'water, drains'], ['MEPDESIGN_MV', 'fan', 'Ventilation', 'fans, ducts'],
                ['ESCODES', 'file', 'Eth. codes', 'ESEN 2015']] },
            { id: 'qty', icon: 'list', title: 'Quantities & BOQ', sub: 'Take-off by trade, priced bill', items: [
                ['TAKEOFF_FULL', 'file', 'Project BOQ', 'priced bill'], ['TAKEOFF_ST', 'frame', 'Structural', 'take-off'], ['TAKEOFF_AR', 'area', 'Architectural', 'take-off'],
                ['TAKEOFF_EL', 'bolt', 'Electrical', 'take-off'], ['TAKEOFF_SN', 'drop', 'Sanitary', 'take-off']] },
            { id: 'save', icon: 'save', title: 'Save & export', sub: 'DXF, DWG, image, SVG, CSV', items: [
                ['SAVE', 'save', 'Save', state.uri && state.sourceType === 'dxf' ? 'to ' + state.fileName : ''], ['SAVEAS', 'save', 'Save as DXF…'],
                ['SAVEDWG', 'save', 'Save as DWG…', '2004 – 2018'], ['SHARE', 'share', 'Share DXF'], ['PNG', 'image', 'Export image…'],
                ['SVG', 'image', 'Export SVG…'], ['CSV', 'list', 'Coordinates (CSV)']] },
            { id: 'print', icon: 'pdf', title: 'Print & plot', sub: 'PDF, print, markup report', items: [
                ['PDF', 'pdf', 'Plot to PDF'], ['PRINT', 'image', 'Print…'], ['REPORT', 'pdf', 'Markup report']] },
            { id: 'view', icon: 'eye', title: 'View', sub: '3D, background, layouts, grid', items: [
                ['VIEW3D', 'cube', '3D view', 'orbit, shaded'],
                ['SHEETS', 'grid', 'Sheet browser', 'Layout thumbnails'],
                ['VIEWS', 'zoomWindow', 'View bookmarks', 'Saved views & layers'],
                ['MINIMAP', 'grid', 'Drawing minimap'],
                ['PRESENT', 'star', 'Presentation mode', 'Clean & pointer'],
                ['FIDELITY', 'check', 'Drawing fidelity', 'Compatibility & objects'],
                ['THEME', settings.theme === 'light' ? 'moon' : 'sun', 'Background', settings.theme === 'black' ? 'Classic black' : settings.theme === 'light' ? 'White' : 'Dark'],
                engine.hasPaperSpace() ? (engine.space !== 'model' ? ['MODEL', 'model', 'Model'] : ['LAYOUT', 'layout', 'Layouts']) : null,
                ['LWT', 'lineweight', 'Lineweights', onOff(engine.showLineweights)], ['GRID', 'grid', 'Grid', onOff(engine.showGrid)],
                ['CMD', 'keyboard', 'Command line', onOff(cmd.visible)], ['FULLSCREEN', 'fit', 'Full screen']] },
            { id: 'drawing', icon: 'settings', title: 'Drawing', sub: 'Units, styles, snaps, fonts, xrefs', items: [
                ['DRAWGUIDE', 'info', 'Drawing guide', 'What this drawing says: abbreviations, symbols, notation'], ['UNITS', 'settings', 'Units', U.suffix() || 'unitless'], ['DIMSTYLE', 'dimLinear', 'Dim & text style'],
                ['OSNAP', 'magnet', 'Object snap'], ['FONTS', 'text', 'Fonts', window.CadFonts ? (CadFonts.shx.size + CadFonts.ttf.size) + ' added' : ''],
                ['XREFS', 'layers', 'Xrefs & images'], ['COMPARE', 'layers', 'Compare'], ['INFO', 'info', 'Drawing info']] },
            { id: 'settings', icon: 'magnet', title: 'Settings', sub: 'Vibration, screen, volume keys', items: [
                ['HAPTICS', 'magnet', 'Vibration', onOff(settings.haptics !== false)], ['SCREENON', 'sun', 'Keep screen on', onOff(settings.keepScreenOn !== false)],
                ['VOLZOOM', 'zoomIn', 'Volume keys zoom', onOff(!!settings.volumeZoom)]] }
        ];
        const openId = settings.menuOpen === undefined ? 'file' : settings.menuOpen;
        const quick = [['OPEN', 'folder', 'Open'], ['SAVE', 'save', 'Save'], ['SHARE', 'share', 'Share'], ['HOME', 'clock', 'Recent']];
        el.innerHTML = `<div class="drawer-head"><span>DWG FastCAD</span><button class="icon-btn" data-a="CLOSE">${I('x')}</button></div>
            <div class="drawer-body">
                <div class="menu-quick">${quick.map(([a2, ic, t]) => `<button class="mq" data-a="${a2}">${I(ic)}<span>${t}</span></button>`).join('')}</div>
                <div class="menu-file">${esc(state.fileName || '')}<small>${esc(engine.spaceName ? engine.spaceName() : '')} · ${(engine.drawing.entities.length || 0).toLocaleString()} objects</small></div>
                ${groups.map(g => `<div class="menu-group ${g.id === openId ? 'open' : ''}" data-g="${g.id}">
                    <button class="mg-head">${I(g.icon)}<span class="mg-t"><b>${g.title}</b><small>${g.sub}</small></span><span class="mg-ch">${I('chevronDown', 16)}</span></button>
                    <div class="mg-items">${g.items.filter(Boolean).map(x => item(x[0], x[1], x[2], x[3])).join('')}</div>
                </div>`).join('')}
                <div class="menu-foot">${item('EDITIONS', 'star', 'Free & Pro editions', window.Pro && Pro.isPro() ? 'Pro' : '')}${item('HELP', 'help', 'Gestures & help')}${item('ABOUT', 'info', 'About', 'Ethio Builders S.C')}</div>
            </div>`;
        el.querySelectorAll('.menu-group').forEach(grp => {
            grp.querySelector('.mg-head').addEventListener('click', () => {
                const opening = !grp.classList.contains('open');
                el.querySelectorAll('.menu-group.open').forEach(o => o.classList.remove('open'));
                if (opening) grp.classList.add('open');
                settings.menuOpen = opening ? grp.dataset.g : null; saveSettings(); haptic();
                if (opening) setTimeout(() => grp.scrollIntoView({ block: 'nearest', behavior: 'smooth' }), 60);
            });
        });
        el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
            const a = b.dataset.a;
            UI.closePanel(el);
            if (a === 'CLOSE') return;
            if (a === 'CMD') { cmd.toggle(); updateToggles(); setTimeout(() => engine.resize(), 30); return; }
            setTimeout(() => action(a), 120);
        }));
        UI.openPanel(el);
    }

    // ── Dialogs ──────────────────────────────────────────────────────────
    async function osnapDialog() {
        const names = { ENDPOINT: 'Endpoint', MIDPOINT: 'Midpoint', CENTER: 'Center', QUADRANT: 'Quadrant', INTERSECTION: 'Intersection', PERPENDICULAR: 'Perpendicular', NODE: 'Node (point)', INSERTION: 'Insertion', NEAREST: 'Nearest' };
        const r = await UI.form({
            title: 'Drafting settings', fields: [{ key: '__on', label: 'Object snap', type: 'checkbox', value: engine.snapEnabled, checkLabel: 'Snap to geometry while drawing' }, { key: '__pa', label: 'Polar tracking angle', type: 'select', value: String(engine.polarAngle), options: ['5', '10', '15', '22.5', '30', '45', '90'] }]
                .concat(Object.keys(names).map(k => ({ key: k, label: '', type: 'checkbox', value: engine.snapModes[k], checkLabel: names[k] })))
        });
        if (!r) return;
        engine.snapEnabled = r.__on; engine.polarAngle = parseFloat(r.__pa) || 15; settings.polarAngle = engine.polarAngle;
        Object.keys(names).forEach(k => { engine.snapModes[k] = r[k]; });
        settings.snapModes = Object.assign({}, engine.snapModes); saveSettings(); updateToggles();
    }

    async function unitsDialog() {
        const h = engine.drawing.header;
        const r = await UI.form({
            title: 'Units & precision', fields: [
                { key: 'ins', label: 'Drawing units', type: 'select', value: U.insunits, options: [{ value: 4, label: 'Millimeters' }, { value: 5, label: 'Centimeters' }, { value: 6, label: 'Meters' }, { value: 1, label: 'Inches' }, { value: 2, label: 'Feet' }, { value: 0, label: 'Unitless' }] },
                { key: 'fmt', label: 'Length format', type: 'select', value: U.format, options: [{ value: 'decimal', label: 'Decimal' }, { value: 'architectural', label: 'Architectural (ft-in, fractions)' }, { value: 'engineering', label: 'Engineering (ft-in decimal)' }] },
                { key: 'prec', label: 'Decimal places', type: 'number', value: U.precision }]
        });
        if (!r) return;
        h.insunits = +r.ins; settings.format = r.fmt; settings.precision = Math.max(0, Math.min(8, Math.round(r.prec)));
        saveSettings(); configureUnits(); updateSub(); engine.render();
        UI.toast('Units updated');
    }

    function helpDialog() {
        UI.alert('Gestures & tips', `<div class="help-grid">
            <b>Pan</b><span>Drag with one finger (Select tool) or two fingers anytime</span>
            <b>Zoom</b><span>Pinch, double-tap, or the + / − buttons</span>
            <b>Select</b><span>Tap an object. Long-press then drag for a window: drag right = inside only, drag left = crossing</span>
            <b>Grips</b><span>Select an object, then drag a blue square to stretch or move it</span>
            <b>Draw precisely</b><span>Touch and drag to aim – a magnifier and snap markers appear – lift to place the point</span>
            <b>Exact values</b><span>Use the “Length… / Radius… / Distance…” chip, or type numbers in the command line (e.g. <kbd>@500&lt;45</kbd>)</span>
            <b>Snaps</b><span>OSNAP toggles snapping; long-press it to choose snap types</span>
            <b>Double-tap</b><span>On text or a block with attributes to edit it; on other objects to open properties</span>
            <b>Polar</b><span>POLAR locks drawing to angle steps (set the step in Drafting settings)</span>
            <b>Commands</b><span>Open the keyboard (status bar) and type AutoCAD aliases: L, PL, C, TR, O, F, M, CO, RO…</span>
            <b>Back</b><span>Cancels the current command, closes panels, clears selection</span></div>`);
    }

    function drawingInfo() {
        const d = engine.drawing, counts = {};
        d.entities.forEach(e => { counts[e.type] = (counts[e.type] || 0) + 1; });
        const ext = engine.drawingExtents();
        UI.alert('Drawing information', `<div class="help-grid">
            <b>File</b><span>${esc(state.fileName)}</span>
            <b>Format</b><span>${esc(d.header.dwgVersion ? 'DWG ' + d.header.dwgVersion : (d.header.dxfVersion ? 'DXF ' + d.header.dxfVersion : state.sourceType.toUpperCase()))}</span>
            <b>Units</b><span>${esc(U.suffix() || 'unitless')}</span>
            <b>Objects</b><span>${d.entities.length}</span>
            <b>Layers</b><span>${Object.keys(d.layers).length}</span>
            <b>Blocks</b><span>${Object.keys(d.blocks || {}).filter(n => !n.startsWith('*')).length}</span>
            ${ext ? `<b>Extents</b><span>${esc(U.length(ext.maxX - ext.minX))} × ${esc(U.length(ext.maxY - ext.minY))}</span>` : ''}
            <b>Types</b><span>${Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([t, n]) => `${esc(t)} ${n}`).join(', ')}</span></div>`);
    }

    function listSelection() {
        const sel = engine.getSelected();
        if (!sel.length) { UI.toast('Select objects first'); return; }
        props.show(sel);
    }

    // ── Find text & Smart Object Search ────────────────────────────────────
    function openFind() {
        const el = $('find-sheet');
        el.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div class="sheet-title">Smart Object Search</div><button class="icon-btn" id="find-x">${I('x')}</button></div>
            <div class="find-row"><div class="search-box" style="flex:1">${I('search', 18)}<input id="find-q" type="search" placeholder="Text, block (DOOR), tag (D01), type:line..."></div></div>
            <div class="find-filters" id="find-filters">
                <button class="chip on" data-cat="all">All</button>
                <button class="chip" data-cat="text">Text</button>
                <button class="chip" data-cat="block">Blocks</button>
                <button class="chip" data-cat="attrib">Attribs</button>
                <button class="chip" data-cat="dim">Dims</button>
                <button class="chip" data-cat="layer">Layers</button>
            </div>
            <div class="find-results" id="find-res"></div>`;
        UI.openPanel(el);
        const q = $('find-q'), res = $('find-res');
        let currentCat = 'all';

        $('find-x').addEventListener('click', () => UI.closePanel(el));

        el.querySelectorAll('[data-cat]').forEach(chip => chip.addEventListener('click', () => {
            el.querySelectorAll('[data-cat]').forEach(c => c.classList.toggle('on', c === chip));
            currentCat = chip.dataset.cat;
            run();
        }));

        const run = () => {
            const s = q.value.trim();
            if (s.length < 1) { res.innerHTML = '<div class="empty">Type to search text, nested blocks, attributes (e.g. D01), and layers.</div>'; return; }
            const hits = window.ViewerExtensions && window.ViewerExtensions.Search
                ? ViewerExtensions.Search.search(engine.drawing, engine.space, s, { category: currentCat, includeNested: true })
                : [];

            if (!hits.length) { res.innerHTML = '<div class="empty">No matches found for “' + esc(s) + '”.</div>'; return; }

            res.innerHTML = hits.map((h, i) => {
                const badge = h.matchType;
                const pathStr = h.nestedPath ? `<span class="find-nested-path">${esc(h.nestedPath.join(' › '))}</span>` : '';
                return `<button class="find-item" data-i="${i}">
                    <span class="find-badge ${badge.toLowerCase()}">${esc(badge)}</span>
                    <div class="find-item-body">
                        <span class="ft">${esc(h.matchValue.replace(/\n/g, ' '))}</span>
                        <small class="find-sub">Layer: ${esc(h.layer)}${pathStr ? ' · ' + pathStr : ''}</small>
                    </div>
                </button>`;
            }).join('');

            res.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
                const h = hits[+b.dataset.i];
                tools.setTool('SELECT').then(() => {
                    engine.selectedEntities.clear(); engine.selectedEntities.add(h.ent.id);
                    engine.zoomToEntity(h.ent); tools.notifySelection();
                    if (window.innerWidth < 760) UI.closePanel(el);
                });
            }));
        };
        q.addEventListener('input', run);
        run();
        setTimeout(() => q.focus(), 150);
    }

    let sheetBrowser = null;
    function openSheetBrowser() {
        if (!sheetBrowser && window.ViewerExtensions) {
            sheetBrowser = new ViewerExtensions.SheetBrowser(engine, (space) => setSpace(space));
        }
        if (sheetBrowser) sheetBrowser.open();
    }

    let bookmarksManager = null;
    function openBookmarks() {
        if (!bookmarksManager && window.ViewerExtensions) {
            bookmarksManager = new ViewerExtensions.BookmarksManager(engine, tools, layers);
        }
        if (bookmarksManager) bookmarksManager.open();
    }

    let presentationMode = null;
    function togglePresentationMode() {
        if (!presentationMode && window.ViewerExtensions) {
            presentationMode = new ViewerExtensions.PresentationMode(engine);
        }
        if (presentationMode) {
            if (presentationMode.active) presentationMode.exit();
            else presentationMode.enter();
        }
    }

    let drawingMinimap = null;
    function toggleMinimap() {
        const mm = $('cad-minimap');
        if (!mm) return;
        mm.hidden = !mm.hidden;
        if (!mm.hidden) {
            if (!drawingMinimap && window.ViewerExtensions) {
                drawingMinimap = new ViewerExtensions.DrawingMinimap(engine);
                drawingMinimap.init(mm);
            }
            if (drawingMinimap) drawingMinimap.update();
        }
    }

    function openFidelityDialog() {
        if (!window.ViewerExtensions || !ViewerExtensions.Fidelity) return;
        const report = ViewerExtensions.Fidelity.analyze(engine.drawing);
        if (!report) return;

        const unsuppKeys = Object.keys(report.unsupportedCounts);
        const unsuppHtml = unsuppKeys.length ? `
            <div class="prop-sec">Unsupported / Proprietary Objects</div>
            <div class="menu-list">
                ${unsuppKeys.map(k => `
                    <div class="ref-row" style="flex-direction:column;align-items:flex-start;gap:4px">
                        <div><b>${esc(k)}</b>: ${report.unsupportedCounts[k]} object(s)</div>
                        <small style="color:var(--text-2)">${esc(report.explanations[k] || 'Proprietary CAD object not supported in mobile 2D renderer.')}</small>
                    </div>
                `).join('')}
            </div>
        ` : '<div class="prop-sec ok" style="color:#2ECC71">✔ All drawing entities are natively supported and rendered.</div>';

        const missingBlkHtml = report.missingBlocks.length ? `
            <div class="prop-sec">Missing Block Definitions</div>
            <div class="menu-list">
                ${report.missingBlocks.map(b => `<div class="ref-row"><span>Block: <b>${esc(b)}</b></span><small class="dim">Missing in drawing table</small></div>`).join('')}
            </div>
        ` : '';

        UI.dialog({
            title: 'Drawing Fidelity & Health',
            wide: true,
            body: `
                <div class="modal-text">
                    <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:12px">
                        <span>Fidelity Score:</span>
                        <b style="font-size:18px;color:${report.fidelityScore >= 90 ? '#2ECC71' : '#F59E0B'}">${report.fidelityScore}%</b>
                    </div>
                    <p>Total entities: <b>${report.totalEntities.toLocaleString()}</b> (Supported: <b>${report.supportedEntities.toLocaleString()}</b>)</p>
                </div>
                ${unsuppHtml}
                ${missingBlkHtml}
            `,
            buttons: [{ text: 'Close', value: null }]
        });
    }

    // ── File handling ────────────────────────────────────────────────────
    function updateSub() {
        try { updateColorSwatch(); } catch (e) { /* first paint */ }
        const d = engine.drawing;
        const fmt = d.header.dwgVersion ? 'DWG' : state.sourceType.toUpperCase();
        $('file-sub').textContent = `${engine.spaceName()} · ${fmt} · ${U.suffix() || 'unitless'} · layer ${tools.activeLayer}`;
        $('file-name').textContent = state.fileName;
        renderSpaceTabs();
    }

    function hideStart() { $('start-screen').classList.add('hidden'); state.started = true; }
    function showStart() { renderRecent(); $('start-screen').classList.remove('hidden'); }

    async function confirmDiscard() {
        if (layers && layers.exitFocus) layers.exitFocus();
        if (window.ProjectUI) await ProjectUI.saveCurrent();
        if (!tools.dirty) return true;
        const r = await UI.dialog({ title: 'Unsaved changes', body: '<div class="modal-text">Save your changes as DXF before continuing?</div>', buttons: [{ text: 'Cancel', value: null }, { text: 'Discard', value: 'discard', danger: true }, { text: 'Save', value: 'save', primary: true }] });
        if (r === 'save') { await saveDxf(); return false; }
        return r === 'discard';
    }

    function loadDrawing(drawing, name, type) {
        if (state.afterOpen) { const w = state.afterOpen; state.afterOpen = null; if (Date.now() - w.t < 180000) setTimeout(() => action(w.a), 700); }
        if (window.ProjectUI) ProjectUI.drawingLoaded();
        engine.setDrawing(drawing);
        if (CadTools.UM) CadTools.UM.k = 1; // calibration belongs to one drawing
        state.fileName = name; state.sourceType = type; state.uri = state.pendingUri || null; state.pendingUri = null;
        state.dxfVersion = drawing.header.dxfVersion || '';
        tools.activeLayer = drawing.layers['0'] ? '0' : Object.keys(drawing.layers)[0];
        tools.activeColor = null;
        configureUnits();
        tools.setTool('SELECT');
        tools.resetHistory();
        hideStart(); hideMeasure();
        updateSub();
        layers.render();
        const n = drawing.entities.length;
        tools.setPrompt(`${name} – ${n.toLocaleString()} objects, ${Object.keys(drawing.layers).length} layers. Pinch to zoom, tap to inspect.`);
        clearAutosave();
        engine.images = {};
        setTimeout(() => refsDialog(true), 500);
        // a DWG on disk already is the 'as opened' state; snapshotting a huge drawing would stall the UI
        if (type !== 'dwg') setTimeout(() => saveVersion('Opened'), 800);
    }

    async function openBuffer(buf, name, uri) {
        const lower = (name || '').toLowerCase();
        const sig = DxfParser.detectDwg(buf);
        const size = buf.byteLength;
        UI.loading(true, 'Opening ' + name + '…');
        await new Promise(r => setTimeout(r, 30));
        try {
            if (sig || lower.endsWith('.dwg')) {
                if (!sig) throw new Error('This file is not a valid DWG.');
                const ver = DxfParser.dwgVersionName(sig);
                if (!(await DwgLoader.isAvailable())) {
                    UI.loading(false);
                    UI.alert('DWG engine not installed', `<p>This build does not include the DWG decoder, so <b>${esc(name)}</b> (${esc(ver)}) can’t be opened directly.</p><p>Save it as DXF from AutoCAD / BricsCAD / an online converter and open the DXF here.</p>`);
                    return false;
                }
                // Instant reopen: decoded drawings are cached by file content hash
                const key = await contentKey(buf);
                let drawing = key ? await cacheGet(key) : null;
                if (drawing && !drawing.entities.length && !Object.keys(drawing.blocks || {}).length) drawing = null; // never reuse an empty decode
                if (drawing) { UI.loading(true, 'Opening from cache…'); drawing.header.dwgVersion = drawing.header.dwgVersion || ver; }
                else {
                    if (window.DwgPreview) DwgPreview.extract(buf).then(src => { if (src && document.querySelector('#loading.show')) UI.loadingPreview(src); }).catch(() => {});
                    drawing = await DwgLoader.load(buf.slice(0), (msg, pct) => UI.loading(true, msg, pct, () => DwgLoader.cancel()), size);
                    drawing.header.dwgVersion = drawing.header.dwgVersion || ver;
                    const empty = !drawing.entities.length && !Object.keys(drawing.blocks || {}).length;
                    if (empty) { UI.loading(false); await undecodableDwg(buf, name, ver); return false; }
                    if (key) cachePut(key, DwgLoader.lastBytes || drawing);
                }
                loadDrawing(drawing, name, 'dwg');
            } else {
                let drawing;
                try { UI.loading(true, 'Reading DXF…'); drawing = await DwgLoader.parseDxf(buf.slice(0)); }
                catch (e) { console.warn('DXF worker failed, parsing here', e); drawing = new DxfParser().parse(buf); }
                loadDrawing(drawing, name, 'dxf');
            }
            addRecent(name, uri, size);
            return true;
        } catch (err) {
            console.error(err);
            if (err && err.message === 'CANCELLED') { UI.toast('Opening cancelled'); return false; }
            UI.alert('Could not open file', `<p>${esc(name)}</p><p>${esc(err.message || String(err))}</p>`);
            return false;
        } finally { UI.loading(false); }
    }

    /** The decoder returned nothing: explain, show the DWG's built-in preview, and give options. */
    async function undecodableDwg(buf, name, ver) {
        const preview = await DwgPreview.extract(buf);
        const v = await UI.dialog({
            title: 'This DWG could not be fully read', wide: true,
            body: `${preview ? `<img src="${preview}" alt="" style="width:100%;max-height:45vh;object-fit:contain;background:#000;border-radius:10px;display:block;margin-bottom:10px">
                <div class="modal-text" style="font-size:12px;margin-bottom:8px">Preview picture stored inside the file (not zoomable).</div>` : ''}
                <div class="modal-text"><p><b>${esc(name)}</b> is saved in ${esc(ver)} format by a program whose file layout the built-in DWG reader cannot decode, so its drawing data could not be loaded.</p>
                <p>To open it here, save it once in a newer or exchange format, then open that file:</p>
                <p>• In AutoCAD / BricsCAD / ZWCAD / GstarCAD on a PC: <b>Save As → DWG 2013 or 2018</b>, or <b>DXF</b>.<br>
                • With the free <b>ODA File Converter</b> (PC): convert to DWG 2018 or DXF.<br>
                • In another phone CAD app that opens it: <b>Save as / Export → DXF</b>.</p></div>`,
            buttons: [{ text: 'Close', value: null }, { text: 'Open another file', value: 'open', primary: true }]
        });
        if (v === 'open') openFile();
    }

    async function openFile() {
        if (!(await confirmDiscard())) return;
        if (Bridge && Bridge.openFile) Bridge.openFile();
        else $('file-input').click();
    }

    $('file-input').addEventListener('change', async e => {
        const f = e.target.files[0];
        if (!f) return;
        const buf = await f.arrayBuffer();
        e.target.value = '';
        openBuffer(buf, f.name, null);
    });

    // Android → JS: a picked / shared file is ready to fetch from the local asset server
    window.onNativeFileReady = async (token, name, uri) => {
        try {
            UI.loading(true, 'Reading ' + name + '…');
            const r = await fetch('/__native__/file/' + encodeURIComponent(token));
            if (!r.ok) throw new Error('Read failed (' + r.status + ')');
            const buf = await r.arrayBuffer();
            state.pendingUri = uri || null;
            const ok = await openBuffer(buf, name, uri);
            if (!ok) backToHomeIfOpenedThere();
        } catch (err) { UI.loading(false); backToHomeIfOpenedThere(); UI.alert('Could not open file', esc(err.message)); }
        state.openFromHome = false;
    };
    window.onNativeFileError = (msg) => { UI.loading(false); backToHomeIfOpenedThere(); state.openFromHome = false; UI.toast(msg || 'Could not open the file', 'error'); };
    // A failed open started from the home screen (Recent) must leave the user on the home
    // screen – never reveal whatever drawing happened to be loaded behind it.
    function backToHomeIfOpenedThere() { if (state.openFromHome && state.started) showStart(); }
    window.onNativeSaved = (ok, name, inPlace) => {
        if (ok) { UI.toast('Saved ' + name, 'ok'); if (state.pendingCadSave) { state.pendingCadSave = false; tools.setDirty(false); clearAutosave(); }  if (inPlace) { tools.setDirty(false); clearAutosave(); saveVersion('Saved'); } }
        else if (inPlace) { UI.toast(name || 'Could not save in place', 'error'); state.uri = null; saveDxf(); }
        else { state.pendingCadSave = false; if (name) UI.toast(name, 'error'); }
    };

    async function newDrawing() {
        if (!(await confirmDiscard())) return;
        const r = await UI.form({ title: 'New drawing', fields: [{ key: 'u', label: 'Units', type: 'select', value: settings.lastUnits || 4, options: [{ value: 4, label: 'Millimeters' }, { value: 6, label: 'Meters' }, { value: 1, label: 'Inches' }, { value: 2, label: 'Feet' }] }] });
        if (!r) return;
        settings.lastUnits = +r.u; saveSettings();
        const d = Core.emptyDrawing();
        d.header.insunits = +r.u;
        d.layers['0'].color = '#FFFFFF';
        loadDrawing(d, 'Drawing1.dxf', 'dxf');
        const s = { 4: 10000, 6: 10, 1: 400, 2: 40 }[+r.u] || 1000;
        engine.zoomToBox(0, 0, s, s * 0.6);
        state.ribbonTab = 'Draw'; renderRibbon();
    }

    async function openSample() {
        try {
            const r = await fetch('sample_drawing.dxf');
            const buf = await r.arrayBuffer();
            loadDrawing(new DxfParser().parse(buf), 'FloorPlan_Sample.dxf', 'dxf');
        } catch (e) { UI.toast('Sample not available', 'error'); }
    }

    function baseName() { return state.fileName.replace(/\.(dwg|dxf)$/i, ''); }

    function toBase64(bytes) {
        let s = '';
        for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(s);
    }

    function deliver(name, mime, bytes, share) {
        if (Bridge && (share ? Bridge.shareFile : Bridge.saveFile)) {
            const b64 = toBase64(bytes);
            if (share) Bridge.shareFile(name, mime, b64); else Bridge.saveFile(name, mime, b64);
            return;
        }
        const blob = new Blob([bytes], { type: mime });
        if (share && navigator.canShare) {
            const file = new File([blob], name, { type: mime });
            if (navigator.canShare({ files: [file] })) { navigator.share({ files: [file], title: name }).catch(() => { }); return; }
        }
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob); a.download = name;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(a.href), 4000);
        UI.toast('Downloaded ' + name, 'ok');
    }

    function dxfBytes(format) {
        const fmt = format || settings.dxfFormat || '2000';
        const text = fmt === 'R12' ? new DxfWriter().generateDxf(engine.drawing) : new Dxf2000Writer().generateDxf(engine.drawing);
        return new TextEncoder().encode(text);
    }

    /** Save: overwrite the opened DXF in place when possible, otherwise "Save as". */
    async function quickSave() {
        if (layers && layers.exitFocus) layers.exitFocus();
        if (state.uri && state.sourceType === 'dxf' && Bridge && Bridge.writeUri) {
            try {
                UI.loading(true, 'Saving…');
                await new Promise(res => setTimeout(res, 20));
                const fmt = /^AC1009/.test(state.dxfVersion) ? 'R12' : '2000';
                if (!await compatibilityBeforeSave(fmt)) return;
                Bridge.writeUri(state.uri, toBase64(dxfBytes(fmt)));
            } catch (e) { UI.alert('Save failed', esc(e.message)); }
            finally { UI.loading(false); }
            return;
        }
        if (state.sourceType === 'dwg') UI.toast('DWG files can’t be written – saving a DXF copy', null, 3500);
        saveDxf();
    }

    // ── Version history (kept on the phone, last 10 per file) ────────────
    function versionKey() { return 'versions:' + (state.uri || state.fileName); }
    async function saveVersion(label) {
        try {
            const json = JSON.stringify({ e: engine.drawing.entities, l: engine.drawing.layers, b: engine.drawing.blocks, h: engine.drawing.header, lt: engine.drawing.linetypes, lay: engine.drawing.layouts, ph: engine.drawing.photos }, (k, v) => (k === '_wrap' ? undefined : v));
            const list = (await idbGet(versionKey())) || [];
            if (list.length && list[0].size === json.length && label === 'Opened') return;
            const id = 'ver:' + Date.now();
            await idbSet(id, json);
            list.unshift({ id, t: Date.now(), label, size: json.length, n: engine.drawing.entities.length });
            const keep = json.length > 20e6 ? 3 : 10;
            for (const old of list.slice(keep)) await idbDel(old.id);
            await idbSet(versionKey(), list.slice(0, keep));
        } catch (e) { /* storage full – versions are optional */ }
    }
    async function versionsDialog() {
        const list = (await idbGet(versionKey())) || [];
        if (!list.length) { UI.toast('No saved versions yet – versions are kept when you open and save'); return; }
        const v = await UI.dialog({
            title: 'Version history',
            body: '<div class="modal-text">Versions of this drawing kept on this phone. Restoring opens the version as unsaved changes.</div><div class="menu-list">' +
                list.map((x, i) => `<button class="menu-item" data-v="${i}">${I('clock')}<span>${esc(x.label)} · ${new Date(x.t).toLocaleString()}</span><small>${x.n} objects</small></button>`).join('') + '</div>',
            buttons: [{ text: 'Close', value: null }],
            onOpen: (root, close) => root.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => close(+b.dataset.v)))
        });
        if (v === null || v === undefined) return;
        const json = await idbGet(list[v].id);
        if (!json) { UI.toast('That version is no longer available', 'error'); return; }
        if (!(await confirmDiscard())) return;
        const o = JSON.parse(json);
        const d = Object.assign(Core.emptyDrawing(), { entities: o.e, layers: o.l, blocks: o.b || {}, header: o.h || {}, linetypes: o.lt || {}, layouts: o.lay || [], photos: o.ph || {} });
        const keepUri = state.uri, keepName = state.fileName, keepType = state.sourceType;
        state.pendingUri = keepUri;
        loadDrawing(d, keepName, keepType);
        tools.setDirty(true);
        UI.toast('Version restored – Save to keep it', 'ok');
    }

    async function saveDxf() {
        if (layers && layers.exitFocus) layers.exitFocus();
        const r = await UI.form({
            title: 'Save as DXF', okText: 'Save', fields: [
                { key: 'name', label: 'File name', value: baseName() + '.dxf' },
                { key: 'fmt', label: 'Format', type: 'select', value: settings.dxfFormat || '2000', options: [
                    { value: '2000', label: 'DXF 2000 – keeps layouts, hatch patterns, true colours (recommended)' },
                    { value: 'R12', label: 'DXF R12 – for very old CAD programs' }] }]
        });
        if (!r) return;
        if (!await compatibilityBeforeSave(r.fmt)) return;
        settings.dxfFormat = r.fmt; saveSettings();
        if (engine.drawing.entities.some(e => e.type === 'PHOTO')) UI.toast('Photos are not stored in DXF – use Markup report (PDF) to share them', null, 4500);
        const name = /\.dxf$/i.test(r.name) ? r.name : r.name + '.dxf';
        try {
            UI.loading(true, 'Writing DXF…');
            await new Promise(res => setTimeout(res, 20));
            const bytes = dxfBytes(r.fmt);
            state.pendingCadSave = !!Bridge; deliver(name, 'application/dxf', bytes, false);
            if (!Bridge) { tools.setDirty(false); clearAutosave(); }
            tools.setPrompt(r.fmt === 'R12' ? 'Saved as DXF R12 (single layout, hatch outlines only).' : 'Saved as DXF 2000 – opens in AutoCAD, BricsCAD, DraftSight, LibreCAD, QCAD…');
        } catch (e) { UI.alert('Save failed', esc(e.message)); }
        finally { UI.loading(false); }
    }

    /** Save as DWG: DXF 2000 from this drawing, converted to DWG in the background worker (acad-ts). */
    async function saveDwg() {
        const r = await UI.form({
            title: 'Save as DWG', okText: 'Save', fields: [
                { key: 'name', label: 'File name', value: baseName() + '.dwg' },
                { key: 'ver', label: 'DWG version', type: 'select', value: settings.dwgVersion || 'AC1018', options: [
                    { value: 'AC1018', label: 'AutoCAD 2004 – opens in almost every CAD program (recommended)' },
                    { value: 'AC1024', label: 'AutoCAD 2010' },
                    { value: 'AC1027', label: 'AutoCAD 2013' },
                    { value: 'AC1032', label: 'AutoCAD 2018' }] }]
        });
        if (!r) return;
        if (!await compatibilityBeforeSave('dwg')) return;
        settings.dwgVersion = r.ver; saveSettings();
        const name = /\.dwg$/i.test(r.name) ? r.name : r.name + '.dwg';
        try {
            UI.loading(true, 'Writing DWG…');
            await new Promise(res => setTimeout(res, 20));
            const dxf = dxfBytes('2000');
            const dwg = await DwgLoader.writeDwg(dxf, r.ver);
            state.pendingCadSave = !!Bridge; deliver(name, 'application/acad', dwg, false);
            if (!Bridge) { tools.setDirty(false); clearAutosave(); }
            tools.setPrompt('Saved as DWG (' + ({ AC1018: '2004', AC1024: '2010', AC1027: '2013', AC1032: '2018' }[r.ver]) + ').');
        } catch (e) { UI.alert('Could not write DWG', '<p>' + esc(e.message || String(e)) + '</p><p>Save as DXF instead – every CAD program opens it.</p>'); }
        finally { UI.loading(false); }
    }

    function shareDxf() { deliver(baseName() + '.dxf', 'application/dxf', dxfBytes(), true); }

    // ── Plot (PDF / print) with scale, pen tables and page setups ─────────
    let loadedCtb = null; // {name, pens}
    async function exportPdf(print) {
        const setups = settings.pageSetups || [];
        const last = settings.lastPlot || { paper: 'A3', orient: 'auto', area: 'extents', scale: 'fit', style: 'monochrome' };
        const styleOpts = [{ value: 'monochrome', label: 'Monochrome (all black)' }, { value: 'grayscale', label: 'Grayscale' }, { value: 'color', label: 'Colour' }];
        if (loadedCtb) styleOpts.push({ value: 'ctb', label: 'Pen table: ' + loadedCtb.name });
        styleOpts.push({ value: 'loadctb', label: 'Load AutoCAD pen table (.ctb)…' });
        const fields = [];
        if (setups.length) fields.push({ key: 'setup', label: 'Page setup', type: 'select', value: '', options: [{ value: '', label: '(current settings)' }].concat(setups.map((p, i) => ({ value: String(i), label: p.name }))) });
        fields.push(
            { key: 'paper', label: 'Paper size', type: 'select', value: last.paper, options: Object.keys(PdfWriter.PAPER) },
            { key: 'orient', label: 'Orientation', type: 'select', value: last.orient, options: [{ value: 'auto', label: 'Automatic' }, { value: 'landscape', label: 'Landscape' }, { value: 'portrait', label: 'Portrait' }] },
            { key: 'area', label: 'What to plot', type: 'select', value: last.area, options: [{ value: 'extents', label: 'Whole drawing (extents)' }, { value: 'view', label: 'Current screen view' }] },
            { key: 'scale', label: 'Scale', type: 'select', value: last.scale, options: PlotStyles.SCALES.map(x => ({ value: x.id, label: x.label || x.id })) },
            { key: 'style', label: 'Plot style (pens)', type: 'select', value: last.style === 'ctb' && !loadedCtb ? 'monochrome' : last.style, options: styleOpts },
            { key: 'saveas', label: 'Save these settings as a page setup named (optional)', value: '' });
        let r = await UI.form({ title: print ? 'Print' : 'Plot to PDF', fields, okText: print ? 'Print' : 'Create PDF' });
        if (!r) return;
        if (r.setup) r = Object.assign({}, r, setups[+r.setup]);
        if (r.style === 'loadctb') {
            const files = await pickFiles('.ctb', false);
            if (!files.length) return;
            try { loadedCtb = { name: files[0].name, pens: await PlotStyles.parseCtb(await files[0].arrayBuffer()) }; r.style = 'ctb'; UI.toast('Loaded ' + files[0].name, 'ok'); }
            catch (e) { UI.alert('Pen table', esc(e.message)); return; }
        }
        const cfg = { paper: r.paper, orient: r.orient, area: r.area, scale: r.scale, style: r.style };
        settings.lastPlot = cfg;
        if (r.saveas && r.saveas.trim()) { settings.pageSetups = setups.filter(p => p.name !== r.saveas.trim()).concat([Object.assign({ name: r.saveas.trim() }, cfg)]); UI.toast('Page setup saved'); }
        saveSettings();
        const sc = PlotStyles.SCALES.find(x => x.id === cfg.scale) || {};
        const pens = cfg.style === 'ctb' && loadedCtb ? PlotStyles.fromCtb(loadedCtb.pens) : PlotStyles.builtin(cfg.style);
        UI.loading(true, print ? 'Preparing print…' : 'Creating PDF…');
        await new Promise(res => setTimeout(res, 30));
        try {
            const bytes = PdfWriter.build(engine, { paper: cfg.paper, orientation: cfg.orient, area: cfg.area, scaleRatio: sc.r || null, scaleLabel: sc.r ? sc.id : '', pens, title: baseName() });
            if (print) printBytes(baseName(), bytes);
            else deliver(baseName() + '.pdf', 'application/pdf', bytes, false);
        } catch (e) { console.error(e); UI.alert('Plot failed', esc(e.message)); }
        finally { UI.loading(false); engine.renderNow(); }
    }

    async function markupReport() {
        const photos = engine.drawing.entities.filter(e => e.type === 'PHOTO');
        const notes = engine.drawing.entities.filter(e => e.layer === 'MARKUP').length;
        if (!photos.length && !notes) { UI.toast('No markups yet – use the Markup tab first'); return; }
        UI.loading(true, 'Creating markup report…');
        await new Promise(r => setTimeout(r, 30));
        try {
            const space = engine.space; if (space !== 'model') engine.setSpace('model');
            const list = photos.map(p => Object.assign({}, p, { image: (engine.drawing.photos || {})[p.photoId] }));
            const bytes = PdfWriter.buildReport(engine, { paper: settings.paper || 'A3', photos: list, title: baseName(), monochrome: false });
            if (space !== 'model') setSpace(space);
            deliver(baseName() + ' - markup report.pdf', 'application/pdf', bytes, false);
        } catch (e) { console.error(e); UI.alert('Report failed', esc(e.message)); }
        finally { UI.loading(false); engine.renderNow(); }
    }

    // ── External references (xrefs) and raster images ───────────────────
    function externalRefs() {
        const d = engine.drawing, xrefs = [], images = [], seen = new Set();
        for (const n in d.blocks) { const b = d.blocks[n]; if (b.xref) xrefs.push({ name: n, path: b.xrefPath || n, loaded: b.entities.length > 0 }); }
        const scan = list => list.forEach(e => {
            if (e.type !== 'IMAGE' || !e.file || e.embed) return;
            const k = CadEngine.fileKey(e.file);
            if (!seen.has(k)) { seen.add(k); images.push({ file: e.file, key: k, loaded: !!(engine.images && engine.images[k]) }); }
        });
        scan(d.entities); for (const n in d.blocks) scan(d.blocks[n].entities);
        return { xrefs, images };
    }

    async function refsDialog(auto) {
        const r = externalRefs();
        const missing = r.xrefs.filter(x => !x.loaded).length + r.images.filter(x => !x.loaded).length;
        if (auto && !missing) return;
        if (!r.xrefs.length && !r.images.length) { UI.toast('This drawing has no external references'); return; }
        const base = p => String(p).split(/[\\/]/).pop();
        const row = (icon, name, ok) => `<div class="ref-row">${I(icon, 18)}<span>${esc(name)}</span><b class="${ok ? 'ok' : 'miss'}">${ok ? 'Loaded' : 'Missing'}</b></div>`;
        const v = await UI.dialog({
            title: 'External references',
            body: `${auto ? '<div class="modal-text">This drawing uses other files that are not stored inside it. Attach them to see the complete drawing – they are matched by file name.</div>' : ''}
                <div class="ref-list">${r.xrefs.map(x => row('block', base(x.path), x.loaded)).join('')}${r.images.map(x => row('image', base(x.file), x.loaded)).join('')}</div>`,
            buttons: [{ text: auto ? 'Later' : 'Close', value: null }, { text: 'Attach files…', value: 'attach', primary: true }]
        });
        if (v === 'attach') attachRefs();
    }

    function pickFiles(accept, multiple) {
        return new Promise(resolve => {
            const inp = document.createElement('input');
            inp.type = 'file'; inp.accept = accept; inp.multiple = !!multiple; inp.style.display = 'none';
            document.body.appendChild(inp);
            inp.onchange = () => { const f = [...(inp.files || [])]; inp.remove(); resolve(f); };
            inp.addEventListener('cancel', () => { inp.remove(); resolve([]); });
            inp.click();
        });
    }

    /** Decode a DWG / DXF file into a drawing without showing it (Project BOQ reads a whole set of drawings). */
    async function decodeFile(file) {
        const buf = await file.arrayBuffer();
        if (DxfParser.detectDwg(buf)) {
            if (!(await DwgLoader.isAvailable())) throw new Error('the DWG engine is not installed in this build');
            const isEmpty = d => !d || (!d.entities.length && !Object.keys(d.blocks || {}).length);
            const key = await contentKey(buf);
            let drawing = key ? await cacheGet(key) : null;
            if (isEmpty(drawing)) {
                drawing = await DwgLoader.load(buf.slice(0), (msg, pct) => UI.loading(true, file.name + ' \u2013 ' + msg, pct, () => DwgLoader.cancel()), buf.byteLength);
                if (isEmpty(drawing)) throw new Error('this DWG version could not be read');
                if (key) cachePut(key, DwgLoader.lastBytes || drawing);
            }
            return { drawing, type: 'dwg' };
        }
        let drawing;
        try { drawing = await DwgLoader.parseDxf(buf.slice(0)); } catch (e) { drawing = new DxfParser().parse(buf); }
        if (!drawing || !drawing.entities || !drawing.entities.length) throw new Error('no drawing objects were found in this file');
        return { drawing, type: 'dxf' };
    }

    async function attachRefs() {
        const files = await pickFiles('.dwg,.dxf,image/*,.jpg,.jpeg,.png,.bmp,.gif,.webp,.tif,.tiff', true);
        if (!files.length) return;
        const r = externalRefs();
        let n = 0; const unmatched = [];
        UI.loading(true, 'Attaching…');
        for (const f of files) {
            const key = CadEngine.fileKey(f.name), ext = (f.name.split('.').pop() || '').toLowerCase();
            if (ext === 'dwg' || ext === 'dxf') {
                const x = r.xrefs.find(q => CadEngine.fileKey(q.path) === key || q.name.toLowerCase() === key);
                if (!x) { unmatched.push(f.name); continue; }
                try {
                    UI.loading(true, 'Loading ' + f.name + '…');
                    const buf = await f.arrayBuffer();
                    let dr;
                    if (DxfParser.detectDwg(buf)) {
                        const k = await contentKey(buf);
                        dr = k ? await cacheGet(k) : null;
                        if (!dr) { dr = await DwgLoader.load(buf.slice(0), (msg, pct) => UI.loading(true, msg, pct, () => DwgLoader.cancel()), buf.byteLength); if (k) cachePut(k, dr); }
                    } else dr = new DxfParser().parse(buf);
                    mergeXref(x.name, dr); n++;
                } catch (e) { unmatched.push(f.name + ' (' + e.message + ')'); }
            } else {
                const im = r.images.find(q => q.key === key);
                if (!im) { unmatched.push(f.name); continue; }
                const url = await new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(f); });
                if (!url) { unmatched.push(f.name); continue; }
                const img = new Image();
                await new Promise(res => { img.onload = res; img.onerror = res; img.src = url; });
                (engine.images || (engine.images = {}))[key] = img; n++;
                const embed = list => list.forEach(e => { if (e.type === 'IMAGE' && CadEngine.fileKey(e.file) === key) e.embed = url; });
                embed(engine.drawing.entities); Object.values(engine.drawing.blocks).forEach(b => embed(b.entities || []));
            }
        }
        UI.loading(false);
        engine.invalidate(); engine.renderNow(); layers.render();
        if (n) tools.saveState();
        UI.toast(`Attached ${n} file(s)` + (unmatched.length ? ` · not referenced by this drawing: ${unmatched.join(', ')}` : ''), n ? 'ok' : 'error', 5000);
    }

    /** Load an external drawing into its xref block, AutoCAD-style: layers and blocks become "xref|name". */
    function mergeXref(blockName, x) {
        const d = engine.drawing, pre = blockName + '|';
        const renLayer = l => (!l || l === '0') ? '0' : pre + l;
        for (const ln in x.layers) if (ln !== '0' && !d.layers[pre + ln]) d.layers[pre + ln] = Object.assign({}, x.layers[ln], { name: pre + ln });
        const renBlocks = {};
        for (const bn in x.blocks) if (!/^\*(model|paper)_space/i.test(bn)) renBlocks[bn] = pre + bn;
        const fix = e => {
            e.layer = renLayer(e.layer);
            if (e.type === 'INSERT' && renBlocks[e.name]) e.name = renBlocks[e.name];
            if (e.type === 'DIMENSION' && e.block && renBlocks[e.block]) e.block = renBlocks[e.block];
            (e.attribs || []).forEach(a => { a.layer = renLayer(a.layer); });
            delete e.space;
        };
        for (const bn in renBlocks) { const b = x.blocks[bn]; b.name = renBlocks[bn]; b.entities.forEach(fix); d.blocks[b.name] = b; }
        for (const ln in x.linetypes || {}) if (!d.linetypes[ln]) d.linetypes[ln] = x.linetypes[ln];
        d.blocks[blockName].entities = x.entities.filter(e => !e.space || e.space === 'model').map(e => { fix(e); return e; });
    }

    // ── Symbol library sheet ─────────────────────────────────────────────
    const thumbCache = {};
    let libCat = null;
    function openLibrary() {
        const el = $('lib-sheet');
        const cats = SymbolLibrary.categories();
        if (!libCat) libCat = cats[0];
        const render = () => {
            const items = SymbolLibrary.SYMBOLS.filter(s => s.cat === libCat);
            el.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div class="sheet-title">Symbols</div><button class="icon-btn" id="lib-x">${I('x')}</button></div>
                <div class="type-chips lib-cats">${cats.map(c => `<button class="chip ${c === libCat ? 'on' : ''}" data-cat="${esc(c)}">${esc(c)}</button>`).join('')}</div>
                <div class="lib-grid">${items.map(s => { thumbCache[s.id] = thumbCache[s.id] || SymbolLibrary.thumbnail(s, 96); return `<button class="lib-item" data-sym="${s.id}"><img src="${thumbCache[s.id]}" alt=""><span>${esc(s.name)}</span></button>`; }).join('')}</div>`;
            el.querySelector('#lib-x').addEventListener('click', () => UI.closePanel(el));
            el.querySelectorAll('[data-cat]').forEach(b => b.addEventListener('click', () => { libCat = b.dataset.cat; render(); }));
            el.querySelectorAll('[data-sym]').forEach(b => b.addEventListener('click', () => {
                const sym = SymbolLibrary.SYMBOLS.find(s => s.id === b.dataset.sym);
                UI.closePanel(el);
                tools.insertSymbol(sym);
            }));
        };
        render();
        UI.openPanel(el);
    }

    // ── Compare drawings ─────────────────────────────────────────────────
    let cmp = null; // {backup, view, result, idx, name}
    async function startCompare() {
        if (cmp) { UI.toast('Already comparing – exit first'); return; }
        const files = await pickFiles('.dwg,.dxf', false);
        if (!files.length) return;
        const f = files[0];
        UI.loading(true, 'Reading ' + f.name + '…');
        try {
            const buf = await f.arrayBuffer();
            let other;
            if (DxfParser.detectDwg(buf)) {
                const k = await contentKey(buf);
                other = k ? await cacheGet(k) : null;
                if (!other) { other = await DwgLoader.load(buf.slice(0), (msg, pct) => UI.loading(true, msg, pct, () => DwgLoader.cancel()), buf.byteLength); if (k) cachePut(k, other); }
            } else other = new DxfParser().parse(buf);
            const ext = engine.drawingExtents(true) || { minX: 0, minY: 0, maxX: 1, maxY: 1 };
            const which = await UI.dialog({ title: 'Compare', body: `<div class="modal-text">Which drawing is the newer version?</div>`, buttons: [{ text: f.name + ' is newer', value: 'other', primary: true }, { text: 'Current is newer', value: 'cur' }] });
            if (!which) return;
            UI.loading(true, 'Comparing…');
            await new Promise(r => setTimeout(r, 30));
            const cur = engine.drawing;
            const res = which === 'other' ? DrawingCompare.compare(cur, other, Math.max(ext.maxX - ext.minX, ext.maxY - ext.minY)) : DrawingCompare.compare(other, cur, Math.max(ext.maxX - ext.minX, ext.maxY - ext.minY));
            cmp = { backup: cur, view: { zoom: engine.zoom, panX: engine.panX, panY: engine.panY, space: engine.space }, result: res, idx: -1, name: f.name, dirty: tools.dirty };
            await tools.setTool('SELECT');
            engine.setDrawing(res.drawing);
            engine.compareStatus = res.status;
            engine.zoom = cmp.view.zoom; engine.panX = cmp.view.panX; engine.panY = cmp.view.panY; engine.renderNow();
            document.body.classList.add('comparing');
            renderCompareBar();
            if (!res.diffs.length) UI.toast('No differences found', 'ok');
        } catch (e) { console.error(e); UI.alert('Compare failed', esc(e.message)); }
        finally { UI.loading(false); }
    }

    function renderCompareBar() {
        const c = cmp.result.counts;
        let bar = $('cmp-bar');
        if (!bar) { bar = document.createElement('div'); bar.id = 'cmp-bar'; bar.className = 'cmp-bar'; $('viewport').appendChild(bar); }
        bar.innerHTML = `<div class="cmp-stats"><span class="cs added">+${c.added} added</span><span class="cs removed">−${c.removed} removed</span><span class="cs changed">~${c.changed} changed</span></div>
            <div class="cmp-actions"><button class="cbtn" id="cmp-prev">${I('chevronRight', 16)}<span>Prev</span></button><button class="cbtn primary" id="cmp-next"><span>Next difference</span>${I('chevronRight', 16)}</button><button class="cbtn" id="cmp-exit">${I('x', 16)}<span>Exit</span></button></div>`;
        bar.querySelector('#cmp-prev svg').style.transform = 'scaleX(-1)';
        bar.querySelector('#cmp-next').addEventListener('click', () => stepDiff(1));
        bar.querySelector('#cmp-prev').addEventListener('click', () => stepDiff(-1));
        bar.querySelector('#cmp-exit').addEventListener('click', exitCompare);
        if (!cmp.back) cmp.back = UI.pushBack(() => { cmp.back = null; exitCompare(); });
    }

    function stepDiff(dir) {
        const d = cmp.result.diffs;
        if (!d.length) { UI.toast('No differences'); return; }
        cmp.idx = (cmp.idx + dir + d.length) % d.length;
        const ent = engine.drawing.entities.find(e => e.id === d[cmp.idx]);
        if (ent) { engine.selectedEntities.clear(); engine.selectedEntities.add(ent.id); engine.zoomToEntity(ent); }
        const st = cmp.result.status.get(d[cmp.idx]);
        tools.setPrompt(`Difference ${cmp.idx + 1} of ${d.length}: ${st} ${ent ? ent.type.toLowerCase() : ''} on layer ${ent ? ent.layer : ''}`);
    }

    function exitCompare() {
        if (!cmp) return;
        if (cmp.back) { UI.removeBack(cmp.back); cmp.back = null; }
        engine.compareStatus = null;
        engine.setDrawing(cmp.backup);
        if (cmp.view.space !== 'model') engine.setSpace(cmp.view.space);
        engine.zoom = cmp.view.zoom; engine.panX = cmp.view.panX; engine.panY = cmp.view.panY;
        engine.selectedEntities.clear(); engine.renderNow();
        tools.setDirty(cmp.dirty);
        document.body.classList.remove('comparing');
        const bar = $('cmp-bar'); if (bar) bar.remove();
        cmp = null;
        tools.setPrompt('Compare closed.');
        updateSub();
    }

    // ── Named views & layer states ───────────────────────────────────────
    async function viewsDialog() {
        const d = engine.drawing;
        const views = d.namedViews || (d.namedViews = []);
        const v = await UI.dialog({
            title: 'Named views',
            body: (views.length ? '<div class="menu-list">' + views.map((x, i) => `<div class="ref-row"><button class="menu-item" style="flex:1" data-go="${i}">${I('zoomWindow')}<span>${esc(x.name)}</span><small>${x.layers ? 'view + layers' : 'view'}${x.space !== 'model' ? ' · ' + esc(x.spaceName || 'layout') : ''}</small></button><button class="tbtn" data-del="${i}">${I('trash', 18)}</button></div>`).join('') + '</div>' : '<div class="modal-text">No saved views yet. Save the current zoom (and optionally which layers are on) to come back to it with one tap.</div>'),
            buttons: [{ text: 'Close', value: null }, { text: 'Save current view…', value: 'save', primary: true }],
            onOpen: (root, close) => {
                root.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', () => close({ go: +b.dataset.go })));
                root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => close({ del: +b.dataset.del })));
            }
        });
        if (!v) return;
        if (v === 'save') {
            const r = await UI.form({ title: 'Save view', fields: [{ key: 'name', label: 'Name', value: 'View ' + (views.length + 1) }, { key: 'lay', label: '', type: 'checkbox', value: true, checkLabel: 'Also remember which layers are on, off and frozen' }] });
            if (!r || !r.name.trim()) return;
            const entry = { name: r.name.trim(), box: engine.visibleWorldBox(), space: engine.space, spaceName: engine.spaceName() };
            if (r.lay) { entry.layers = {}; for (const n in d.layers) entry.layers[n] = { visible: d.layers[n].visible !== false, frozen: !!d.layers[n].frozen }; }
            d.namedViews = views.filter(x => x.name !== entry.name).concat([entry]);
            tools.setDirty(true); UI.toast('View saved', 'ok');
        } else if (v.del !== undefined) { views.splice(v.del, 1); tools.setDirty(true); viewsDialog(); }
        else if (v.go !== undefined) {
            const x = views[v.go];
            if (x.space !== engine.space && (x.space === 'model' || engine.layoutList().some(l => l.space === x.space))) setSpace(x.space);
            if (x.layers) { for (const n in x.layers) if (d.layers[n]) { d.layers[n].visible = x.layers[n].visible; d.layers[n].frozen = x.layers[n].frozen; } engine.invalidate(); layers.render(); }
            engine.zoomToBox(x.box.minX, x.box.minY, x.box.maxX, x.box.maxY, 0);
            tools.setPrompt('View: ' + x.name);
        }
    }

    // ── Dimension & text style ───────────────────────────────────────────
    async function dimStyleDialog() {
        const h = engine.drawing.header;
        const r = await UI.form({
            title: 'Dimension & text style', fields: [
                { key: 'dimtxt', label: 'Dimension text height (0 = automatic)', type: 'number', value: h.dimtxtUser || 0, suffix: U.suffix() },
                { key: 'arrow', label: 'Dimension ends', type: 'select', value: h.dimArrow || 'tick', options: [{ value: 'tick', label: 'Architectural tick' }, { value: 'arrow', label: 'Filled arrow' }, { value: 'dot', label: 'Dot' }] },
                { key: 'prec', label: 'Dimension decimal places (empty = same as units)', type: 'text', value: h.dimPrec === undefined || h.dimPrec === null ? '' : String(h.dimPrec) },
                { key: 'suffix', label: 'Text after the measurement (e.g. " mm")', type: 'text', value: h.dimSuffix || '' },
                { key: 'txt', label: 'Default text height (0 = automatic)', type: 'number', value: h.textsizeUser || 0, suffix: U.suffix() },
                { key: 'all', label: '', type: 'checkbox', value: false, checkLabel: 'Apply the text height to all existing dimensions drawn in the app' }]
        });
        if (!r) return;
        h.dimtxtUser = r.dimtxt > 0 ? r.dimtxt : undefined; h.dimArrow = r.arrow; h.dimPrec = r.prec.trim() === '' ? undefined : Math.max(0, Math.min(8, parseInt(r.prec, 10) || 0)); h.dimSuffix = r.suffix;
        h.textsizeUser = r.txt > 0 ? r.txt : undefined;
        if (r.all && r.dimtxt > 0) engine.drawing.entities.forEach(e => { if (['DIMENSION', 'ALIGNED_DIM', 'RADIAL_DIM', 'DIAMETER_DIM', 'ANGULAR_DIM'].includes(e.type) && !e.block) e.textHeight = r.dimtxt; });
        tools.saveState(); engine.invalidate(); UI.toast('Style updated', 'ok');
    }

    // ── SVG / CSV export ─────────────────────────────────────────────────
    async function exportSvg() {
        const r = await UI.form({ title: 'Export SVG', fields: [{ key: 'area', label: 'Area', type: 'select', value: 'extents', options: [{ value: 'extents', label: 'Whole drawing' }, { value: 'view', label: 'Current view' }] }, { key: 'bg', label: 'Background', type: 'select', value: 'light', options: [{ value: 'light', label: 'White' }, { value: 'dark', label: 'Dark' }] }], okText: 'Export' });
        if (!r) return;
        UI.loading(true, 'Creating SVG…'); await new Promise(res => setTimeout(res, 30));
        try { deliver(baseName() + '.svg', 'image/svg+xml', new TextEncoder().encode(SvgWriter.build(engine, { area: r.area, theme: r.bg })), false); }
        catch (e) { UI.alert('SVG failed', esc(e.message)); } finally { UI.loading(false); engine.renderNow(); }
    }

    function exportCsv() {
        const sel = engine.getSelected();
        const rows = [['Type', 'Layer', 'X', 'Y', 'Name / text']];
        const q = v => '"' + String(v === undefined || v === null ? '' : v).replace(/"/g, '""') + '"';
        const add = (e, x, y, name) => rows.push([e.type, e.layer, +x.toFixed(6), +y.toFixed(6), name || '']);
        const src = sel.length ? sel : engine.drawing.entities.filter(e => engine.inSpace(e) && ['POINT', 'INSERT', 'TEXT', 'MTEXT', 'PHOTO'].includes(e.type));
        for (const e of src) {
            if (e.type === 'LINE') { add(e, e.x1, e.y1, 'start'); add(e, e.x2, e.y2, 'end'); }
            else if (e.points) e.points.forEach((p, i) => add(e, p.x, p.y, 'vertex ' + (i + 1)));
            else if (e.cx !== undefined) add(e, e.cx, e.cy, e.r ? 'center R=' + e.r : 'center');
            else if (e.x !== undefined) add(e, e.x, e.y, e.type === 'INSERT' ? e.name : (e.text || e.note || ''));
        }
        if (rows.length < 2) { UI.toast('Nothing to export – select objects, or add points / blocks'); return; }
        deliver(baseName() + ' - coordinates.csv', 'text/csv', new TextEncoder().encode(rows.map(r => r.map(q).join(',')).join('\r\n')), false);
        UI.toast(`Exported ${rows.length - 1} coordinates${sel.length ? ' from the selection' : ''}`, 'ok');
    }

    // ── File browser (Android folders) ───────────────────────────────────
    let fb = { folder: null, stack: [], items: [], filter: '' };
    function openFiles() {
        if (!Bridge || !Bridge.listFolder) { UI.toast('The file browser works in the Android app – opening the file picker'); openFile(); return; }
        renderFiles(); UI.openPanel($('files-sheet'));
    }
    function fmtSize(n) { return n > 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB'; }
    function listDir(uri, docId) { try { return JSON.parse(Bridge.listFolder(uri, docId || '')); } catch (e) { return []; } }
    function renderFiles() {
        const el = $('files-sheet');
        const folders = settings.folders || [], favs = settings.favFiles || [];
        const isCad = n => /\.(dwg|dxf)$/i.test(n);
        let body;
        if (!fb.folder) {
            body = `<div class="menu-label">Folders</div>${folders.map((f, i) => `<div class="ref-row"><button class="menu-item" style="flex:1" data-open="${i}">${I('folder')}<span>${esc(f.name)}</span></button><button class="tbtn" data-rmf="${i}">${I('x', 18)}</button></div>`).join('') || '<div class="modal-text">Add a folder (phone storage, SD card, Drive, OneDrive…) to browse its drawings here.</div>'}
                <button class="btn btn-primary" id="fb-add" style="margin:8px 0">${I('plus', 18)}<span>Add folder</span></button>
                <div class="menu-label">★ Favourites</div>${favs.map((f, i) => `<div class="ref-row"><button class="menu-item" style="flex:1" data-fav="${i}">${I('star')}<span>${esc(f.name)}</span></button><button class="tbtn" data-rmfav="${i}">${I('x', 18)}</button></div>`).join('') || '<div class="modal-text">Tap ☆ next to a file to add it here.</div>'}`;
        } else {
            const q = fb.filter.toLowerCase();
            const items = fb.items.filter(x => (x.dir || isCad(x.name)) && (!q || x.name.toLowerCase().includes(q)));
            body = `<div class="fb-path"><button class="chip" id="fb-up">${I('chevronRight', 14)} Back</button><span>${esc([fb.folder.name].concat(fb.stack.map(s => s.name)).join(' / '))}</span></div>
                <div class="find-row"><div class="search-box" style="flex:1">${I('search', 18)}<input id="fb-q" type="search" placeholder="Filter (DWG / DXF only)" value="${esc(fb.filter)}"></div><button class="btn btn-sm" id="fb-deep">Search subfolders</button></div>
                <div class="find-results">${items.map((x, i) => `<div class="ref-row"><button class="menu-item" style="flex:1" data-item="${fb.items.indexOf(x)}">${I(x.dir ? 'folder' : 'file')}<span>${esc(x.name)}</span><small>${x.dir ? '' : fmtSize(x.size) + ' · ' + new Date(x.mtime).toLocaleDateString()}</small></button>${x.dir ? '' : `<button class="tbtn" data-star="${fb.items.indexOf(x)}">${I('star', 18)}</button>`}</div>`).join('') || '<div class="empty">No drawings here.</div>'}</div>`;
        }
        el.innerHTML = `<div class="sheet-handle"></div><div class="sheet-head"><div class="sheet-title">Files</div><button class="icon-btn" id="fb-x">${I('x')}</button></div>${body}`;
        el.querySelector('#fb-x').addEventListener('click', () => UI.closePanel(el));
        const addBtn = el.querySelector('#fb-add'); if (addBtn) addBtn.addEventListener('click', () => Bridge.pickFolder());
        el.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => { const f = folders[+b.dataset.open]; fb = { folder: f, stack: [], items: listDir(f.uri, ''), filter: '' }; renderFiles(); }));
        el.querySelectorAll('[data-rmf]').forEach(b => b.addEventListener('click', () => { folders.splice(+b.dataset.rmf, 1); settings.folders = folders; saveSettings(); renderFiles(); }));
        el.querySelectorAll('[data-fav]').forEach(b => b.addEventListener('click', () => { const f = favs[+b.dataset.fav]; UI.closePanel(el); confirmDiscard().then(ok => { if (ok) { UI.loading(true, 'Opening ' + f.name + '…'); Bridge.openUri(f.uri, f.name); } }); }));
        el.querySelectorAll('[data-rmfav]').forEach(b => b.addEventListener('click', () => { favs.splice(+b.dataset.rmfav, 1); settings.favFiles = favs; saveSettings(); renderFiles(); }));
        const up = el.querySelector('#fb-up');
        if (up) up.addEventListener('click', () => { if (fb.stack.length) { fb.stack.pop(); const cur = fb.stack[fb.stack.length - 1]; fb.items = listDir(fb.folder.uri, cur ? cur.id : ''); } else fb.folder = null; fb.filter = ''; renderFiles(); });
        if (up) up.querySelector('svg').style.transform = 'scaleX(-1)';
        const qi = el.querySelector('#fb-q');
        if (qi) qi.addEventListener('input', () => { fb.filter = qi.value; const pos = qi.selectionStart; renderFiles(); const q2 = $('files-sheet').querySelector('#fb-q'); q2.focus(); try { q2.setSelectionRange(pos, pos); } catch (e) { } });
        const deep = el.querySelector('#fb-deep');
        if (deep) deep.addEventListener('click', () => {
            UI.loading(true, 'Searching subfolders…');
            setTimeout(() => {
                const found = [], queue = [{ id: fb.stack.length ? fb.stack[fb.stack.length - 1].id : '', depth: 0, path: '' }];
                let visited = 0;
                while (queue.length && visited < 400 && found.length < 1000) {
                    const d = queue.shift(); visited++;
                    for (const x of listDir(fb.folder.uri, d.id)) {
                        if (x.dir) { if (d.depth < 6) queue.push({ id: x.id, depth: d.depth + 1, path: d.path + x.name + '/' }); }
                        else if (isCad(x.name)) found.push(Object.assign({}, x, { name: d.path + x.name }));
                    }
                }
                UI.loading(false);
                fb.items = found; fb.stack.push({ id: '__search__', name: 'search results' }); renderFiles();
            }, 30);
        });
        el.querySelectorAll('[data-item]').forEach(b => b.addEventListener('click', () => {
            const x = fb.items[+b.dataset.item];
            if (x.dir) { fb.stack.push({ id: x.id, name: x.name }); fb.items = listDir(fb.folder.uri, x.id); fb.filter = ''; renderFiles(); return; }
            UI.closePanel(el);
            confirmDiscard().then(ok => { if (ok) { UI.loading(true, 'Opening ' + x.name + '…'); Bridge.openUri(x.uri, x.name.split('/').pop()); } });
        }));
        el.querySelectorAll('[data-star]').forEach(b => b.addEventListener('click', () => {
            const x = fb.items[+b.dataset.star];
            const list = settings.favFiles || [];
            if (!list.some(f => f.uri === x.uri)) { list.push({ uri: x.uri, name: x.name.split('/').pop() }); settings.favFiles = list; saveSettings(); UI.toast('Added to favourites', 'ok'); }
        }));
    }
    window.onFolderPicked = (uri, name) => {
        const list = settings.folders || [];
        if (!list.some(f => f.uri === uri)) list.push({ uri, name: name || 'Folder' });
        settings.folders = list; saveSettings();
        fb = { folder: { uri, name }, stack: [], items: listDir(uri, ''), filter: '' };
        renderFiles();
    };

    function printBytes(name, bytes) {
        if (Bridge && Bridge.printPdf) { Bridge.printPdf(name, toBase64(bytes)); return; }
        const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
        const f = document.createElement('iframe'); f.style.cssText = 'position:fixed;width:0;height:0;border:0'; f.src = url;
        f.onload = () => { try { f.contentWindow.focus(); f.contentWindow.print(); } catch (e) { window.open(url); } };
        document.body.appendChild(f); setTimeout(() => { f.remove(); URL.revokeObjectURL(url); }, 120000);
    }

    async function exportPng() {
        const r = await UI.form({ title: 'Export image', fields: [
            { key: 'area', label: 'Area', type: 'select', value: 'view', options: [{ value: 'view', label: 'Current view' }, { value: 'extents', label: 'Whole drawing' }] },
            { key: 'size', label: 'Width (pixels)', type: 'select', value: '3000', options: ['1600', '3000', '4000', '6000'] },
            { key: 'bg', label: 'Background', type: 'select', value: 'light', options: [{ value: 'light', label: 'White' }, { value: 'dark', label: 'Dark' }] }], okText: 'Export' });
        if (!r) return;
        UI.loading(true, 'Rendering image…');
        await new Promise(res => setTimeout(res, 30));
        try {
            const box = r.area === 'view' ? engine.visibleWorldBox() : (engine.drawingExtents(true) || engine.visibleWorldBox());
            const W = +r.size, H = Math.round(W * Math.max(0.2, Math.min(5, (box.maxY - box.minY) / Math.max(1e-9, box.maxX - box.minX))));
            const c = document.createElement('canvas'); c.width = W; c.height = Math.min(H, 8000);
            const pad = W * 0.02;
            const ctx = c.getContext('2d');
            ctx.fillStyle = r.bg === 'light' ? '#FFFFFF' : '#1B1D22'; ctx.fillRect(0, 0, W, c.height);
            ctx.translate(pad, pad);
            engine.renderToContext(ctx, W - pad * 2, c.height - pad * 2, box, { theme: r.bg, transparent: true });
            const blob = await new Promise(res => c.toBlob(res, 'image/png'));
            const bytes = new Uint8Array(await blob.arrayBuffer());
            deliver(baseName() + '.png', 'image/png', bytes, false);
        } catch (e) { UI.alert('Export failed', esc(e.message)); }
        finally { UI.loading(false); engine.renderNow(); }
    }

    // ── Full-screen viewer mode ──────────────────────────────────────────
    function setFullscreen(on) {
        document.body.classList.toggle('viewer', on);
        if (Bridge && Bridge.setImmersive) Bridge.setImmersive(!!on);
        else if (on && document.documentElement.requestFullscreen) document.documentElement.requestFullscreen().catch(() => { });
        else if (!on && document.fullscreenElement) document.exitFullscreen().catch(() => { });
        setTimeout(() => engine.resize(), 60);
        if (on) UI.toast('Full screen – press Back or ✕ to exit');
    }

    // ── Recent files ─────────────────────────────────────────────────────
    function thumbKey(name, uri) { return 'thumb:' + (uri || name); }
    function saveThumb(name, uri) {
        try {
            const c = document.createElement('canvas'); c.width = 144; c.height = 96;
            const box = engine.drawingExtents(true); if (!box) return;
            const ctx = c.getContext('2d'); ctx.fillStyle = '#1B1D22'; ctx.fillRect(0, 0, 144, 96);
            const pad = 6; ctx.translate(pad, pad);
            engine.renderToContext(ctx, 144 - pad * 2, 96 - pad * 2, box, { theme: 'dark', transparent: true });
            const thumbs = store.get('thumbs', {});
            thumbs[thumbKey(name, uri)] = c.toDataURL('image/jpeg', 0.6);
            const keep = new Set(store.get('recent', []).map(r => thumbKey(r.name, r.uri)));
            for (const k of Object.keys(thumbs)) if (!keep.has(k)) delete thumbs[k];
            store.set('thumbs', thumbs);
        } catch (e) { /* ignore */ }
        engine.renderNow();
    }

    function addRecent(name, uri, size) {
        let list = store.get('recent', []);
        list = list.filter(r => !(r.uri && r.uri === uri) && !(r.name === name && !uri));
        list.unshift({ name, uri: uri || null, size, t: Date.now() });
        store.set('recent', list.slice(0, 12));
        setTimeout(() => saveThumb(name, uri), 300);
    }

    function renderRecent() {
        const list = store.get('recent', []);
        const el = $('recent-list');
        if (!list.length) { el.innerHTML = '<div class="recent-empty">Files you open will appear here.</div>'; return; }
        const fmt = t => { const d = new Date(t); return d.toLocaleDateString() + ' ' + d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }); };
        const thumbs = store.get('thumbs', {});
        el.innerHTML = list.map((r, i) => `<button class="recent-item" data-i="${i}" ${r.uri && Bridge ? '' : 'data-nouri="1"'}>${thumbs[thumbKey(r.name, r.uri)] ? `<img class="thumb" src="${thumbs[thumbKey(r.name, r.uri)]}" alt="">` : `<span class="thumb ph">${I('file')}</span>`}<span class="ri"><b>${esc(r.name)}</b><small>${fmt(r.t)}${r.size ? ' · ' + (r.size / 1048576).toFixed(r.size > 1048576 ? 1 : 2) + ' MB' : ''}</small></span>${I('chevronRight', 18)}</button>`).join('');
        el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => {
            const r = list[+b.dataset.i];
            if (r.uri && Bridge && Bridge.openUri) { state.openFromHome = true; UI.loading(true, 'Opening ' + r.name + '…'); Bridge.openUri(r.uri, r.name); }
            else openFile();
        }));
    }

    $('start-open').addEventListener('click', () => openFile());
    // Building design from the start screen: choose the architectural drawing, and the design tools open on it
    if ($('start-design')) $('start-design').addEventListener('click', () => { state.afterOpen = { a: 'DESIGN', t: Date.now() }; openFile(); });
    if ($('start-boq')) $('start-boq').addEventListener('click', () => { if (window.FullBoqUI) FullBoqUI.quick(); });
    $('start-new').addEventListener('click', () => newDrawing());
    if ($('start-guide')) $('start-guide').addEventListener('click', () => { if (window.DrawingGuideUI) DrawingGuideUI.start(engine); });
    $('start-sample').addEventListener('click', () => openSample());

    // ── Autosave / recovery (IndexedDB) ──────────────────────────────────
    let autosaveT = 0;
    function idb() {
        return new Promise((res, rej) => {
            const r = indexedDB.open('fastcad', 1);
            r.onupgradeneeded = () => r.result.createObjectStore('kv');
            r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
        });
    }
    async function idbSet(k, v) { const db = await idb(); return new Promise((resolve, reject) => { const tx = db.transaction('kv', 'readwrite'); tx.objectStore('kv').put(v, k); tx.oncomplete = () => resolve(); tx.onabort = tx.onerror = () => reject(tx.error || new Error('Storage failed')); }); }
    // Decoded-DWG cache (keeps the 6 most recently opened files)
    async function contentKey(buf) {
        try { const h = await crypto.subtle.digest('SHA-256', buf); return 'dwg11:' + Array.from(new Uint8Array(h).slice(0, 16)).map(b => b.toString(16).padStart(2, '0')).join(''); }
        catch (e) { return null; }
    }
    async function cacheGet(key) {
        let d = await idbGet(key);
        // entries are UTF-8 JSON bytes (fast to store / read back); older entries are objects
        if (d instanceof ArrayBuffer) { try { d = JSON.parse(new TextDecoder().decode(d)); } catch (e) { d = null; } }
        if (d) { const idx = (await idbGet('dwgcache-index')) || []; idbSet('dwgcache-index', [key].concat(idx.filter(k => k !== key))); }
        return d || null;
    }
    async function cachePut(key, drawing) {
        try {
            await idbSet(key, drawing);
            const idx = [key].concat(((await idbGet('dwgcache-index')) || []).filter(k => k !== key));
            for (const old of idx.slice(6)) await idbDel(old);
            await idbSet('dwgcache-index', idx.slice(0, 6));
        } catch (e) { /* storage full – caching is optional */ }
    }
    async function idbDel(k) { try { const db = await idb(); db.transaction('kv', 'readwrite').objectStore('kv').delete(k); } catch (e) { /* ignore */ } }
    async function idbGet(k) { try { const db = await idb(); return await new Promise(res => { const r = db.transaction('kv').objectStore('kv').get(k); r.onsuccess = () => res(r.result); r.onerror = () => res(null); }); } catch (e) { return null; } }
    function scheduleAutosave() {
        clearTimeout(autosaveT);
        autosaveT = setTimeout(() => {
            if (!tools.dirty) return;
            const snapshot = { name: state.fileName, type: state.sourceType, t: Date.now(), drawing: JSON.stringify(engine.drawing, (k, v) => (k === '_wrap' ? undefined : v)) };
            idbSet('recovery:' + state.fileName, snapshot).then(() => idbSet('autosave', snapshot)).catch(() => UI.toast('Recovery could not be saved. Export a drawing or project backup now.', 'error', 7000));
        }, 4000);
    }
    function clearAutosave() { idbSet('autosave', null).catch(() => {}); }
    async function recoveryDialog() {
        const db = await idb();
        const entries = await new Promise((resolve, reject) => {
            const tx = db.transaction('kv', 'readonly'), entries = [], cursor = tx.objectStore('kv').openCursor();
            cursor.onsuccess = () => { const c = cursor.result; if (!c) return; if (String(c.key).startsWith('recovery:') && c.value && c.value.drawing) entries.push({ key:c.key, ...c.value }); c.continue(); };
            tx.oncomplete = () => resolve(entries); tx.onerror = () => reject(tx.error);
        });
        if (!entries.length) { UI.toast('No recovery snapshots yet. Unsaved drawings are captured after edits.'); return; }
        const r = await UI.form({title:'Recover a drawing',message:'Recovery opens a copy and keeps your original file unchanged.',fields:[{key:'key',label:'Drawing snapshot',type:'select',value:entries[0].key,options:entries.sort((a,b)=>b.t-a.t).map(x=>({value:x.key,label:x.name+' · '+new Date(x.t).toLocaleString()}))}]});
        if (!r || !await confirmDiscard()) return;
        const entry = entries.find(x=>x.key===r.key); loadDrawing(JSON.parse(entry.drawing),entry.name,entry.type); tools.setDirty(true);
    }
    async function checkRecovery() {
        const a = await idbGet('autosave');
        if (!a || !a.drawing) return false;
        const ok = await UI.confirm('Recover unsaved drawing?', `“${a.name}” has unsaved changes from ${new Date(a.t).toLocaleString()}.`, 'Recover');
        if (!ok) { clearAutosave(); return false; }
        try {
            loadDrawing(JSON.parse(a.drawing), a.name, a.type);
            tools.setDirty(true);
            return true;
        } catch (e) { clearAutosave(); return false; }
    }

    // ── Keyboard & back button ───────────────────────────────────────────
    document.addEventListener('keydown', e => {
        const tag = e.target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); tools.undo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); tools.redo(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); saveDxf(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); tools.copyToClipboard(); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); tools.setTool('PASTE'); }
        else if (e.key === 'F11') { e.preventDefault(); action('FULLSCREEN'); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a') { e.preventDefault(); action('SELECTALL'); }
        else if (e.key === 'Delete') { tools.deleteSelected(); }
        else if (e.key === 'Escape') { if (!UI.handleBack()) tools.cancel(); }
        else if (e.key === 'Enter') { cmd.repeatOrFinish(); }
        else if (e.key === 'F8') { e.preventDefault(); action('ORTHO'); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'o') { e.preventDefault(); action('OPEN'); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'p') { e.preventDefault(); action('PDF'); }
        else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); action('FIND'); }
        else if (e.key === 'F7') { e.preventDefault(); action('GRID'); }
        else if (e.key === 'F10') { e.preventDefault(); action('POLAR'); }
        else if (e.key === 'F2') { e.preventDefault(); cmd.toggle(); updateToggles(); }
        else if (e.key === 'Home') { e.preventDefault(); engine.zoomExtents(); }
        else if (e.key === '+' || e.key === '=') { if (!cmd.visible) { e.preventDefault(); engine.zoomBy(1.4); } }
        else if (e.key === '-') { if (!cmd.visible) { e.preventDefault(); engine.zoomBy(1 / 1.4); } }
        else if (e.key === 'F3') { e.preventDefault(); action('SNAP'); }
        else if (e.key.length === 1 && /[a-z0-9@]/i.test(e.key) && !e.ctrlKey && !e.metaKey && !e.altKey) { cmd.show(); updateToggles(); }
    });

    /** Called by the Android activity; returns true when the press was consumed. */
    window.onAndroidBack = () => {
        if (UI.handleBack()) return true;
        if (document.body.classList.contains('viewer')) { setFullscreen(false); return true; }
        if ($('measure-card').classList.contains('show')) { hideMeasure(); return true; }
        if (tools.cancel()) return true;
        if (state.started && $('start-screen').classList.contains('hidden')) {
            if (tools.dirty) { confirmDiscard().then(ok => { if (ok && Bridge && Bridge.exitApp) Bridge.exitApp(); }); return true; }
            showStart(); return true;
        }
        return false;
    };

    // ── Layout ───────────────────────────────────────────────────────────
    let resizeT = 0;
    const ro = new ResizeObserver(() => { clearTimeout(resizeT); resizeT = setTimeout(() => engine.resize(), 50); });
    ro.observe($('viewport'));
    window.addEventListener('beforeunload', e => { if (tools.dirty && !Bridge) { e.preventDefault(); e.returnValue = ''; } });

    // ── Boot ─────────────────────────────────────────────────────────────
    applySettings();
    configureUnits();
    renderRibbon();
    renderRecent();
    updateSub();
    engine.renderNow();
    (async () => {
        const launchedWithFile = Bridge && Bridge.hasPendingFile && Bridge.hasPendingFile();
        if (Bridge && Bridge.ready) Bridge.ready();
        if (!launchedWithFile) await checkRecovery();
    })();
    // ── Fonts: SHX / TTF the user adds (e.g. a copy of AutoCAD's Fonts folder) ──
    if (window.CadFonts) {
        CadFonts.onChange = () => { engine.invalidate(); engine.renderNow(); };
        CadFonts.init({ get: idbGet, set: idbSet, del: idbDel }).then(() => { if (CadFonts.shx.size || CadFonts.ttf.size) { engine.invalidate(); engine.renderNow(); } });
    }
    async function fontsDialog() {
        const F = window.CadFonts; if (!F) return;
        const list = await F.list();
        const used = {};
        for (const st of Object.values(engine.drawing.styles || {})) {
            for (const fn of [st.font, st.bigFont]) { if (!fn) continue; const k = F.base(fn); if (k) used[k] = used[k] || fn; }
        }
        const have = k => F.shx.has(k) || F.ttf.has(k);
        const usedRows = Object.keys(used).sort().map(k => '<div class="ref-row"><span>' + esc(used[k]) + '</span><b class="' + (have(k) ? 'ok' : 'warn') + '">' + (have(k) ? 'Installed' : 'Missing') + '</b></div>').join('');
        const instRows = list.map((x, i) => '<div class="ref-row"><span>' + esc(x.name) + ' <small>' + String(x.kind).toUpperCase() + ' · ' + Math.max(1, Math.round(x.size / 1024)) + ' KB</small></span><button class="btn btn-sm" data-del="' + i + '">Remove</button></div>').join('');
        const v = await UI.dialog({
            title: 'Fonts', wide: true,
            body: '<div class="modal-text">Drawings name their fonts (romans.shx, txt.shx, arial.ttf…). Add the font files – for example from the <b>Fonts</b> folder of AutoCAD on a PC – and text is drawn with the real shapes, offline. Missing fonts use the built-in font.</div>'
                + (usedRows ? '<div class="menu-label" style="margin-top:10px">Used by this drawing</div><div class="ref-list">' + usedRows + '</div>' : '')
                + '<div class="menu-label" style="margin-top:10px">Installed (' + list.length + ')</div><div class="ref-list">' + (instRows || '<div class="modal-text">No fonts added yet.</div>') + '</div>',
            buttons: [{ text: 'Close', value: null }, { text: 'Add fonts…', value: 'add', primary: true }],
            onOpen: (root, close) => root.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', async () => { await F.remove(list[+b.dataset.del].name); close('again'); }))
        });
        if (v === 'again') return fontsDialog();
        if (v !== 'add') return;
        const inp = document.createElement('input');
        inp.type = 'file'; inp.multiple = true;
        inp.addEventListener('change', async () => {
            const files = [...inp.files].filter(x => /\.(shx|ttf|otf)$/i.test(x.name));
            if (!files.length) { UI.toast('Choose .shx, .ttf or .otf font files'); return; }
            UI.loading(true, 'Adding ' + files.length + ' font(s)…');
            const r = await F.importFiles(files);
            UI.loading(false);
            UI.toast(r.added.length + ' font(s) added' + (r.failed.length ? ', ' + r.failed.length + ' could not be read' : ''), r.added.length ? 'ok' : 'error');
            fontsDialog();
        });
        inp.click();
    }

    // ── Phone / tablet integration ──
    function applyDevice() {
        try { if (Bridge && Bridge.keepScreenOn) Bridge.keepScreenOn(settings.keepScreenOn !== false); } catch (e) { /* ignore */ }
        try { if (Bridge && Bridge.setVolumeZoom) Bridge.setVolumeZoom(!!settings.volumeZoom); } catch (e) { /* ignore */ }
    }
    applyDevice();
    window.cadVolumeKey = (dir) => {
        const v3 = document.querySelector('#view3d.open');
        if (v3 && viewer3d) viewer3d.zoom(dir > 0 ? 1.4 : 1 / 1.4);
        else engine.zoomBy(dir > 0 ? 1.4 : 1 / 1.4);
    };

    { const ab = document.getElementById('start-about'); if (ab) ab.addEventListener('click', () => AboutUI.open()); }

    async function compatibilityBeforeSave(target) {
        const warnings = ProjectCore.health(engine.drawing, target);
        if (!warnings.length) return true;
        return UI.confirm('Check before export', warnings.map(w => '• ' + w.text).join('\n') + '\n\nKeep a project backup to preserve project-only data.', 'Export');
    }
    window.cadApp = { engine, tools, openBuffer, action, refreshLayers: () => layers.render(), load: loadDrawing, confirmDiscard, name: () => state.fileName, type: () => state.sourceType, started: () => state.started, isComparing: () => !!cmp, action, sample: openSample, pickFiles, decodeFile };
    ProjectUI.init(window.cadApp);
    // The old "task workspace" bar was merged into the ribbon (Project tab, View ▸ Outdoor).
    if (store.get('outdoor', false)) document.body.classList.add('outdoor');
    renderRibbon();

    // Compile the DWG decoder in the background while the user picks a file
    setTimeout(() => { if (window.DwgLoader) DwgLoader.warm(); }, 1200);
})();
