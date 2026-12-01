/**
 * AutoCAD-style command line: aliases (L, PL, C, TR, …), coordinates (x,y · @dx,dy ·
 * @dist<angle), direct distance entry, history (↑/↓) and tap-able suggestions.
 */
(function (global) {
    'use strict';
    const esc = s => global.CadCore.escapeHtml(s);

    const ALIASES = {
        L: 'LINE', LINE: 'LINE', PL: 'POLYLINE', PLINE: 'POLYLINE', POLYLINE: 'POLYLINE', C: 'CIRCLE', CIRCLE: 'CIRCLE', A: 'ARC', ARC: 'ARC',
        REC: 'RECT', RECTANG: 'RECT', RECTANGLE: 'RECT', EL: 'ELLIPSE', ELLIPSE: 'ELLIPSE', POL: 'POLYGON', POLYGON: 'POLYGON',
        SPL: 'SPLINE', SPLINE: 'SPLINE', XL: 'XLINE', XLINE: 'XLINE', PO: 'POINT', POINT: 'POINT', H: 'HATCH', BH: 'HATCH', HATCH: 'HATCH',
        T: 'TEXT', DT: 'TEXT', TEXT: 'TEXT', MT: 'TEXT', MTEXT: 'TEXT',
        DLI: 'DIMENSION', DIM: 'DIMENSION', DIMLINEAR: 'DIMENSION', DAL: 'ALIGNED_DIM', DIMALIGNED: 'ALIGNED_DIM', DAN: 'ANGULAR_DIM', DIMANGULAR: 'ANGULAR_DIM',
        DRA: 'RADIAL_DIM', DIMRADIUS: 'RADIAL_DIM', DDI: 'DIAMETER_DIM', DIMDIAMETER: 'DIAMETER_DIM', LE: 'LEADER', LEADER: 'LEADER', QLEADER: 'LEADER', MLD: 'LEADER',
        M: 'MOVE', MOVE: 'MOVE', CO: 'COPY', CP: 'COPY', COPY: 'COPY', RO: 'ROTATE', ROTATE: 'ROTATE', SC: 'SCALE', SCALE: 'SCALE', MI: 'MIRROR', MIRROR: 'MIRROR',
        O: 'OFFSET', OFFSET: 'OFFSET', TR: 'TRIM', TRIM: 'TRIM', EX: 'EXTEND', EXTEND: 'EXTEND', F: 'FILLET', FILLET: 'FILLET', CHA: 'CHAMFER', CHAMFER: 'CHAMFER',
        AR: 'ARRAY_RECT', ARRAY: 'ARRAY_RECT', ARRAYRECT: 'ARRAY_RECT', ARRAYPOLAR: 'ARRAY_POLAR', X: 'EXPLODE', EXPLODE: 'EXPLODE', J: 'JOIN', JOIN: 'JOIN',
        E: 'ERASE', ERASE: 'ERASE', DEL: 'ERASE', BR: 'BREAK', BREAK: 'BREAK', MA: 'MATCHPROP', MATCHPROP: 'MATCHPROP',
        DI: 'MEASURE_DIST', DIST: 'MEASURE_DIST', MEA: 'MEASURE_DIST', AA: 'MEASURE_AREA', AREA: 'MEASURE_AREA', ID: 'ID',
        ZW: 'ZOOM_WINDOW', S: 'STRETCH', STRETCH: 'STRETCH', SELECT: 'SELECT', I: 'INSERT', INSERT: 'INSERT', B: 'BLOCK', BLOCK: 'BLOCK', REVCLOUD: 'REVCLOUD', RC: 'REVCLOUD', SKETCH: 'SKETCH', SK: 'SKETCH', P: 'PAN', PAN: 'PAN',
        // app actions
        U: '@UNDO', UNDO: '@UNDO', REDO: '@REDO', Z: '@ZOOM_EXTENTS', ZE: '@ZOOM_EXTENTS', ZOOM: '@ZOOM_EXTENTS', ZP: '@ZOOM_PREV',
        LA: '@LAYERS', LAYER: '@LAYERS', PR: '@PROPERTIES', PROPERTIES: '@PROPERTIES', CH: '@PROPERTIES',
        FIND: '@FIND', SAVE: '@SAVE', QSAVE: '@SAVE', SAVEAS: '@SAVE', OPEN: '@OPEN', NEW: '@NEW', PLOT: '@PRINT', PRINT: '@PRINT', EXPORTPDF: '@PDF', PNGOUT: '@PNG',
        LIST: '@LIST', LI: '@LIST', REGEN: '@REGEN', RE: '@REGEN', GRID: '@GRID', SNAP: '@SNAP', OS: '@OSNAP', OSNAP: '@OSNAP', ORTHO: '@ORTHO', LWT: '@LWT',
        UNITS: '@UNITS', UN: '@UNITS', SELECTALL: '@SELECTALL', AI_SELALL: '@SELECTALL', HELP: '@HELP', SELECTSIMILAR: '@SIMILAR', PURGE: '@PURGE', TAKEOFF: '@TAKEOFF', DESIGN: '@DESIGN', DESIGNHUB: '@DESIGN', ELDESIGN: '@MEPDESIGN_EL', SNDESIGN: '@MEPDESIGN_SN', MVDESIGN: '@MEPDESIGN_MV', VENTILATION: '@MEPDESIGN_MV', ARCHTAKEOFF: '@TAKEOFF_AR', STRUCTDESIGN: '@STRUCTDRAFT', ESCODES: '@ESCODES', CODES: '@ESCODES', ESEN: '@ESCODES', SDESIGN: '@STRUCTDRAFT', DRAFTST: '@STRUCTDRAFT', ATO: '@TAKEOFF_AR', FINISHES: '@TAKEOFF_AR', BOQ: '@TAKEOFF', QTO: '@TAKEOFF', BBS: '@TAKEOFF', '3D': '@VIEW3D', '3DORBIT': '@VIEW3D', '3DO': '@VIEW3D', ORBIT: '@VIEW3D', VIEW3D: '@VIEW3D', VSCURRENT: '@VIEW3D', SAVEDWG: '@SAVEDWG', DWGOUT: '@SAVEDWG', SAVEASDWG: '@SAVEDWG', MEA: 'MEASURE_QUICK', QUICK: 'MEASURE_QUICK', MEASUREGEOM: 'MEASURE_QUICK', PATH: 'MEASURE_PATH', PERP: 'MEASURE_GAP', LEN: 'MEASURE_LENGTH', TLEN: 'MEASURE_LENGTH', RAD: 'MEASURE_RADIUS', DCO: 'DIM_CONTINUE', DIMCONTINUE: 'DIM_CONTINUE', DBA: 'DIM_BASELINE', DIMBASELINE: 'DIM_BASELINE', COL: '@COLOR', COLOR: '@COLOR', COLOUR: '@COLOR', DAR: 'ARCLEN_DIM', DIMARC: 'ARCLEN_DIM', DAN3: 'ANGULAR3_DIM', D: '@DIMSTYLE', DIMSTYLE: '@DIMSTYLE', ST: '@DIMSTYLE', STYLE: '@DIMSTYLE', SVG: '@SVG', EXPORTSVG: '@SVG', CSV: '@CSV', FILES: '@FILES', AL: 'ALIGN', ALIGN: 'ALIGN', LEN: 'LENGTHEN', LENGTHEN: 'LENGTHEN', DIV: 'DIVIDE', DIVIDE: 'DIVIDE', ME: 'MEASURE_ALONG', MEASURE: 'MEASURE_ALONG', G: 'GROUP', GROUP: 'GROUP', UNGROUP: 'UNGROUP', OVERKILL: '@OVERKILL', OV: '@OVERKILL', V: '@VIEWS', VIEW: '@VIEWS', LIBRARY: '@LIBRARY', SYMBOLS: '@LIBRARY', TP: '@LIBRARY', TOOLPALETTES: '@LIBRARY', XREF: '@XREFS', XR: '@XREFS', IMAGE: '@XREFS', PU: '@PURGE', POLAR: '@POLAR', DS: '@OSNAP', MODEL: '@MODEL', LAYOUT: '@LAYOUT'
    };
    const DESCRIPTIONS = Object.assign({}, global.CadTools ? global.CadTools.TOOL_NAMES : {}, {
        '@UNDO': 'Undo', '@REDO': 'Redo', '@ZOOM_EXTENTS': 'Zoom extents', '@ZOOM_PREV': 'Zoom previous', '@LAYERS': 'Layers', '@PROPERTIES': 'Properties',
        '@FIND': 'Find text', '@SAVE': 'Save DXF', '@OPEN': 'Open drawing', '@NEW': 'New drawing', '@PDF': 'Plot to PDF', '@PRINT': 'Print', '@PNG': 'Export image', '@LIST': 'List selected',
        '@REGEN': 'Regenerate', '@GRID': 'Toggle grid', '@SNAP': 'Toggle object snap', '@OSNAP': 'Object snap settings', '@ORTHO': 'Toggle ortho', '@LWT': 'Toggle lineweights',
        '@UNITS': 'Units & precision', '@SIMILAR': 'Select similar', '@PURGE': 'Purge unused', '@DIMSTYLE': 'Dimension & text style', '@SVG': 'Export SVG', '@CSV': 'Export coordinates', '@FILES': 'File browser', '@OVERKILL': 'Remove duplicates', '@VIEWS': 'Named views', '@LIBRARY': 'Symbol library', '@XREFS': 'External references', '@POLAR': 'Toggle polar tracking', '@SELECTALL': 'Select all', '@HELP': 'Help', '@MODEL': 'Model space', '@LAYOUT': 'Paper space'
    });

    class CommandBar {
        constructor(engine, tools) {
            this.engine = engine; this.tools = tools;
            this.history = []; this.hIdx = -1; this.visible = false;
            this.onAction = null;
        }

        init(el) {
            this.el = el;
            el.innerHTML = `<div class="cmd-suggest" id="cmd-suggest"></div>
                <div class="cmd-row"><span class="cmd-label">Command</span>
                <input id="cmd-input" class="cmd-input" placeholder="Type a command (L, C, TR…) or 100,50 · @200<45" autocomplete="off" autocorrect="off" autocapitalize="characters" spellcheck="false">
                <button class="icon-btn" id="cmd-close" aria-label="Close command line">${UI.icon('x')}</button></div>`;
            this.input = el.querySelector('#cmd-input');
            this.sugg = el.querySelector('#cmd-suggest');
            this.input.addEventListener('keydown', e => this.onKey(e));
            this.input.addEventListener('input', () => this.suggest());
            el.querySelector('#cmd-close').addEventListener('click', () => this.hide());
        }

        show() { this.visible = true; this.el.classList.add('open'); this.input.focus(); this.suggest(); if (!this._back) this._back = UI.pushBack(() => { this._back = null; this.hide(); }); }
        hide() { this.visible = false; this.el.classList.remove('open'); this.input.blur(); if (this._back) { UI.removeBack(this._back); this._back = null; } }
        toggle() { if (this.visible) this.hide(); else this.show(); }

        suggest() {
            const q = this.input.value.trim().toUpperCase();
            if (!q || /^[@\d\-.]/.test(q)) { this.sugg.innerHTML = ''; return; }
            const seen = new Set(), items = [];
            for (const k of Object.keys(ALIASES)) {
                if (!k.startsWith(q)) continue;
                const v = ALIASES[k];
                if (seen.has(v)) continue; seen.add(v);
                items.push([k, v]);
                if (items.length >= 8) break;
            }
            this.sugg.innerHTML = items.map(([k, v]) => `<button class="chip" data-k="${esc(k)}"><b>${esc(k)}</b>&nbsp;${esc(DESCRIPTIONS[v] || v)}</button>`).join('');
            this.sugg.querySelectorAll('[data-k]').forEach(b => b.addEventListener('click', () => { this.run(b.dataset.k); this.input.value = ''; this.suggest(); }));
        }

        onKey(e) {
            if (e.key === 'Enter' || (e.key === ' ' && !this.input.value.includes(' ') && this.input.value && !/[,<@]/.test(this.input.value))) {
                e.preventDefault();
                const raw = this.input.value.trim();
                if (!raw) { this.repeatOrFinish(); return; }
                this.history.push(raw); this.hIdx = this.history.length;
                this.input.value = '';
                this.run(raw);
                this.suggest();
            } else if (e.key === 'ArrowUp') { e.preventDefault(); if (this.hIdx > 0) this.input.value = this.history[--this.hIdx]; }
            else if (e.key === 'ArrowDown') { e.preventDefault(); if (this.hIdx < this.history.length - 1) this.input.value = this.history[++this.hIdx]; else { this.hIdx = this.history.length; this.input.value = ''; } }
            else if (e.key === 'Escape') { this.tools.cancel(); this.input.value = ''; }
        }

        repeatOrFinish() {
            const t = this.tools;
            const acts = t.contextActions();
            const done = acts.find(a => a.id === 'done' || a.id === 'continue' || a.id === 'calc');
            if (done) { t.runContextAction(done.id); return; }
            if (t.currentTool === 'SELECT' && this.last) this.run(this.last);
        }

        run(raw) {
            const t = this.tools;
            const num = '(-?\\d*\\.?\\d+(?:e-?\\d+)?)';
            let m;
            if ((m = raw.match(new RegExp('^' + num + '\\s*,\\s*' + num + '$')))) { t.click({ x: +m[1], y: +m[2] }, true); return; }
            const last = t.lastPt();
            if ((m = raw.match(new RegExp('^@' + num + '\\s*,\\s*' + num + '$')))) {
                if (!last) { UI.toast('No previous point'); return; }
                t.click({ x: last.x + +m[1], y: last.y + +m[2] }, true); return;
            }
            if ((m = raw.match(new RegExp('^@?' + num + '\\s*<\\s*' + num + '$')))) {
                if (!last) { UI.toast('No previous point'); return; }
                const a = +m[2] * Math.PI / 180; t.click({ x: last.x + +m[1] * Math.cos(a), y: last.y + +m[1] * Math.sin(a) }, true); return;
            }
            if ((m = raw.match(new RegExp('^' + num + '$')))) {
                if (!t.typedNumber(+m[1])) UI.toast('A number needs a command waiting for a distance');
                return;
            }
            const key = raw.toUpperCase().replace(/^[_.\-]+/, '').replace(/\s+/g, '');
            const cmd = ALIASES[key];
            if (!cmd) { t.setPrompt(`Unknown command “${raw}”.`); UI.toast(`Unknown command “${raw}”`); return; }
            this.last = key;
            if (cmd.startsWith('@')) { if (this.onAction) this.onAction(cmd.slice(1)); }
            else t.setTool(cmd);
        }
    }

    CommandBar.ALIASES = ALIASES;
    global.CommandBar = CommandBar;
})(window);
