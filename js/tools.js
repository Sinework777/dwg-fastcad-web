/**
 * CadTools – all drawing, annotation, modify and measure commands.
 * Each command is a small state machine driven by canvas taps; previews are drawn
 * live and context actions (Done, Close, Undo point, Enter value…) are exposed to
 * the UI so everything is usable with one thumb on a phone.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore, M = Core.M, U = Core.Units;

    /** Measurement units: optional calibration factor (reference length) applied to measurements only. */
    const UM = { k: 1, length(v) { return U.length(v * this.k); }, area(v) { return U.area(v * this.k * this.k); } };
    const NEEDS_SELECTION = ['MOVE', 'COPY', 'ROTATE', 'SCALE', 'MIRROR', 'ARRAY_RECT', 'ARRAY_POLAR', 'EXPLODE', 'JOIN', 'ERASE', 'BLOCK', 'ALIGN', 'GROUP', 'UNGROUP'];
    const TOOL_NAMES = {
        SELECT: 'Select', PAN: 'Pan', LINE: 'Line', POLYLINE: 'Polyline', CIRCLE: 'Circle', ARC: 'Arc', RECT: 'Rectangle', ELLIPSE: 'Ellipse',
        POLYGON: 'Polygon', SPLINE: 'Spline', XLINE: 'Construction line', POINT: 'Point', HATCH: 'Hatch', TEXT: 'Text',
        DIMENSION: 'Linear dimension', ALIGNED_DIM: 'Aligned dimension', ANGULAR_DIM: 'Angular dimension', RADIAL_DIM: 'Radius dimension',
        DIAMETER_DIM: 'Diameter dimension', LEADER: 'Leader', MOVE: 'Move', COPY: 'Copy', ROTATE: 'Rotate', SCALE: 'Scale', MIRROR: 'Mirror',
        OFFSET: 'Offset', TRIM: 'Trim', EXTEND: 'Extend', FILLET: 'Fillet', CHAMFER: 'Chamfer', ARRAY_RECT: 'Rectangular array',
        ARRAY_POLAR: 'Polar array', EXPLODE: 'Explode', JOIN: 'Join', ERASE: 'Erase', MATCHPROP: 'Match properties', BREAK: 'Break at point',
        MEASURE_DIST: 'Measure distance', MEASURE_AREA: 'Measure area', ID: 'Point coordinates', ZOOM_WINDOW: 'Zoom window', TAKEOFF_AREA: 'Take-off areas', BBS_PLACE: 'Place BBS table',
        INSERT: 'Insert block', BLOCK: 'Create block', STRETCH: 'Stretch', REVCLOUD: 'Revision cloud', SKETCH: 'Freehand sketch', MEASURE_ANGLE: 'Measure angle', PASTE: 'Paste', PHOTO: 'Photo pin', ARCLEN_DIM: 'Arc length dimension', ANGULAR3_DIM: 'Three-point angle', ALIGN: 'Align', LENGTHEN: 'Lengthen', DIVIDE: 'Divide', MEASURE_ALONG: 'Measure along', GROUP: 'Group', UNGROUP: 'Ungroup', MEASURE_QUICK: 'Quick measure', MEASURE_PATH: 'Path length', MEASURE_GAP: 'Perpendicular distance', MEASURE_LENGTH: 'Object length', MEASURE_RADIUS: 'Measure radius', MEASURE_CALIBRATE: 'Calibrate', DIM_CONTINUE: 'Continue dimension', DIM_BASELINE: 'Baseline dimension'
    };

    class CadTools {
        constructor(engine) {
            this.engine = engine;
            this.currentTool = 'SELECT';
            this.pts = [];
            this.state = 0;
            this.params = {};
            this.work = [];
            this.cursor = null;
            this.activeLayer = '0';
            this.activeColor = null;
            this.history = []; this.historyIndex = -1; this.historyBytes = 0;
            this.dirty = false;
            this.measureOverlay = null;
            this.picking = false;
            this.onPromptChange = null; this.onSelectionChange = null; this.onToolChange = null;
            this.onContextChange = null; this.onMeasure = null; this.onDirtyChange = null;
            this.resetHistory();
        }

        // ── Prompt / context ─────────────────────────────────────────────
        setPrompt(msg) { this.prompt = msg; if (this.onPromptChange) this.onPromptChange(msg); }
        toolName(t) { return TOOL_NAMES[t || this.currentTool] || t; }
        isSelectLike() { return this.currentTool === 'SELECT' || this.picking; }
        get additiveSelect() { return this.picking; }
        emitContext() { if (this.onContextChange) this.onContextChange(this.contextActions()); }

        // ── History ──────────────────────────────────────────────────────
        snapshot() { return JSON.stringify({ e: this.engine.drawing.entities, l: this.engine.drawing.layers }); }

        resetHistory() {
            const s = this.snapshot();
            this.history = [s]; this.historyIndex = 0; this.historyBytes = s.length;
            this.setDirty(false);
        }

        saveState() {
            const dropped = this.history.splice(this.historyIndex + 1);
            dropped.forEach(s => { this.historyBytes -= s.length; });
            const s = this.snapshot();
            this.history.push(s); this.historyIndex++; this.historyBytes += s.length;
            while (this.history.length > 5 && (this.historyBytes > 60e6 || this.history.length > 60)) {
                this.historyBytes -= this.history.shift().length; this.historyIndex--;
            }
            this.engine.invalidate();
            this.setDirty(true);
        }

        restore(s) {
            const o = JSON.parse(s);
            this.engine.drawing.entities = o.e;
            if (o.l) this.engine.drawing.layers = o.l;
            this.engine.selectedEntities.clear();
            this.engine.invalidate();
            this.notifySelection();
        }

        undo() {
            if (this.currentTool !== 'SELECT' && this.pts.length) { this.undoPoint(); return; }
            if (this.historyIndex > 0) { this.historyIndex--; this.restore(this.history[this.historyIndex]); this.setPrompt('Undo'); this.setDirty(true); }
            else this.setPrompt('Nothing to undo');
        }

        redo() {
            if (this.historyIndex < this.history.length - 1) { this.historyIndex++; this.restore(this.history[this.historyIndex]); this.setPrompt('Redo'); this.setDirty(true); }
            else this.setPrompt('Nothing to redo');
        }

        setDirty(v) { if (this.dirty !== v) { this.dirty = v; if (this.onDirtyChange) this.onDirtyChange(v); } }

        // ── Helpers ──────────────────────────────────────────────────────
        get drawing() { return this.engine.drawing; }

        niceSize(px) {
            const v = px / this.engine.zoom;
            const p = Math.pow(10, Math.floor(Math.log10(v)));
            const n = v / p;
            return (n < 1.5 ? 1 : n < 3.5 ? 2.5 : n < 7.5 ? 5 : 10) * p;
        }

        textHeight() { return this.drawing.header.textsizeUser || this.niceSize(16); }
        dimTextHeight() {
            const h = this.drawing.header;
            if (h.dimtxtUser) return h.dimtxtUser;
            return this.niceSize(13);
        }

        /** Markup mode: everything drawn goes on a red MARKUP layer, kept apart from the design. */
        setMarkup(on) {
            this.markup = !!on;
            if (on && !this.drawing.layers.MARKUP) this.drawing.layers.MARKUP = { name: 'MARKUP', color: '#FF3B30', visible: true, frozen: false, locked: false, linetype: 'CONTINUOUS', plot: true };
            if (on) { const L = this.drawing.layers.MARKUP; L.visible = true; L.frozen = false; }
        }

        newEntity(type, props) {
            const layer = this.markup ? 'MARKUP' : this.activeLayer, color = this.markup ? null : this.activeColor;
            return Object.assign({ id: Core.newId(type), type, layer, color, linetype: null }, props);
        }

        addEntity(ent, noSave) {
            this.drawing.entities.push(ent);
            if (this.engine.space !== 'model') ent.space = this.engine.space;
            if (!noSave) this.saveState();
            return ent;
        }

        isLocked(ent) { const L = this.drawing.layers[ent.layer]; return !!(L && L.locked); }

        selected() { return this.engine.getSelected(); }

        editable(list) { return list.filter(e => !this.isLocked(e)); }

        ortho(pt, base) {
            if (!base) return pt;
            if (this.engine.orthoEnabled) return Math.abs(pt.x - base.x) > Math.abs(pt.y - base.y) ? { x: pt.x, y: base.y } : { x: base.x, y: pt.y };
            // Polar tracking: lock to the nearest angle increment when within 4°, unless an object snap is active
            if (this.engine.polarEnabled && !this.engine.activeSnapPoint) {
                const inc = this.engine.polarAngle || 15;
                const dx = pt.x - base.x, dy = pt.y - base.y, d = Math.hypot(dx, dy);
                if (d > 0) {
                    const a = Math.atan2(dy, dx) * 180 / Math.PI, snapA = Math.round(a / inc) * inc;
                    if (Math.abs(a - snapA) < 4) { const r = snapA * Math.PI / 180, proj = d * Math.cos((a - snapA) * Math.PI / 180); this.polarHit = snapA; return { x: base.x + proj * Math.cos(r), y: base.y + proj * Math.sin(r) }; }
                }
            }
            this.polarHit = null;
            return pt;
        }

        lastPt() { return this.pts[this.pts.length - 1] || this.params.base || null; }

        notifySelection() {
            const sel = this.selected();
            if (this.onSelectionChange) this.onSelectionChange(sel);
            if (this.picking) this.setPrompt(`${this.toolName()}: ${sel.length} selected. Tap objects (long-press + drag for a window), then tap “Continue”.`);
            this.emitContext();
        }

        // ── Tool switching ───────────────────────────────────────────────
        async setTool(tool) {
            this.finishPending();
            this.currentTool = tool;
            this.pts = []; this.state = 0; this.params = {}; this.work = []; this.picking = false;
            this.engine.snapFrom = null;
            if (!/^MEASURE_|^ID$/.test(tool)) this.measureOverlay = null;
            if (tool !== 'SELECT' && !NEEDS_SELECTION.includes(tool) && tool !== 'MATCHPROP') {
                this.engine.selectedEntities.clear();
                if (this.onSelectionChange) this.onSelectionChange([]);
            }
            if (this.onToolChange) this.onToolChange(tool);
            const ok = await this.initTool(tool);
            if (ok === false && this.currentTool === tool) { this.currentTool = 'SELECT'; if (this.onToolChange) this.onToolChange('SELECT'); this.setPrompt('Cancelled.'); }
            this.emitContext();
            this.engine.render();
        }

        cancel() {
            if (this.currentTool === 'SELECT') {
                if (this.engine.selectedEntities.size) { this.engine.selectedEntities.clear(); this.notifySelection(); this.engine.render(); return true; }
                if (this.measureOverlay) { this.measureOverlay = null; this.engine.render(); return true; }
                return false;
            }
            this.setTool('SELECT');
            return true;
        }

        finishPending() {
            // Commit multi-point commands that are in progress (polyline / spline / line chain)
            const t = this.currentTool;
            if (t === 'POLYLINE' && this.pts.length >= 2) this.finishPolyline(false, true);
            if (t === 'SPLINE' && this.pts.length >= 2) this.finishSpline(true);
        }

        async initTool(tool) {
            const sel = this.editable(this.selected());
            const U2 = U;
            switch (tool) {
                case 'SELECT': this.setPrompt('Tap to select · long-press + drag for window · drag to pan · pinch to zoom'); break;
                case 'PAN': this.setPrompt('Drag to pan · pinch to zoom · double-tap to zoom in'); break;
                case 'LINE': this.setPrompt('Line: tap the start point (drag to aim with the magnifier).'); break;
                case 'POLYLINE': this.setPrompt('Polyline: tap the first vertex.'); break;
                case 'CIRCLE': this.setPrompt('Circle: tap the center point.'); break;
                case 'ARC': this.setPrompt('Arc: tap the start point.'); break;
                case 'RECT': this.setPrompt('Rectangle: tap the first corner.'); break;
                case 'ELLIPSE': this.setPrompt('Ellipse: tap the center.'); break;
                case 'POLYGON': {
                    const r = await UI.form({ title: 'Polygon', fields: [{ key: 'sides', label: 'Number of sides', type: 'number', value: this.lastSides || 6, min: 3 }, { key: 'mode', label: 'Radius type', type: 'select', value: 'I', options: [{ value: 'I', label: 'Inscribed in circle' }, { value: 'C', label: 'Circumscribed about circle' }] }] });
                    if (!r) return false;
                    this.params.sides = Math.max(3, Math.round(r.sides)); this.lastSides = this.params.sides; this.params.mode = r.mode;
                    this.setPrompt(`Polygon (${this.params.sides} sides): tap the center.`);
                    break;
                }
                case 'SPLINE': this.setPrompt('Spline: tap fit points, then tap Done.'); break;
                case 'XLINE': this.setPrompt('Construction line: tap a point it passes through.'); break;
                case 'POINT': this.setPrompt('Point: tap to place points.'); break;
                case 'HATCH': {
                    const r = await UI.form({
                        title: 'Hatch', fields: [
                            { key: 'pattern', label: 'Pattern', type: 'select', value: this.lastHatch || 'SOLID', options: ['SOLID', 'ANSI31', 'ANSI37', 'LINE', 'NET', 'DOTS'] },
                            { key: 'scale', label: 'Pattern spacing', type: 'number', value: this.lastHatchScale || +this.niceSize(10).toPrecision(3) },
                            { key: 'angle', label: 'Angle', type: 'number', value: 0, suffix: '°' }]
                    });
                    if (!r) return false;
                    Object.assign(this.params, r); this.lastHatch = r.pattern; this.lastHatchScale = r.scale;
                    this.setPrompt('Hatch: tap inside (or on) a closed shape – polyline, circle, ellipse.');
                    break;
                }
                case 'TEXT': this.setPrompt('Text: tap the insertion point.'); break;
                case 'DIMENSION': this.setPrompt('Linear dimension: tap the first point.'); break;
                case 'ALIGNED_DIM': this.setPrompt('Aligned dimension: tap the first point.'); break;
                case 'ANGULAR_DIM': this.setPrompt('Angular dimension: tap the first line.'); break;
                case 'RADIAL_DIM': this.setPrompt('Radius dimension: tap a circle or arc.'); break;
                case 'DIAMETER_DIM': this.setPrompt('Diameter dimension: tap a circle or arc.'); break;
                case 'LEADER': this.setPrompt('Leader: tap the arrow point.'); break;
                case 'MATCHPROP': this.setPrompt('Match properties: tap the source object.'); break;
                case 'BREAK': this.setPrompt('Break: tap a line, arc or polyline at the break point.'); break;
                case 'OFFSET': {
                    const r = await UI.form({ title: 'Offset', fields: [{ key: 'd', label: 'Offset distance', type: 'number', value: this.lastOffset || +this.niceSize(40).toPrecision(3), suffix: U2.suffix() }] });
                    if (!r || !(r.d > 0)) return false;
                    this.params.d = r.d; this.lastOffset = r.d;
                    this.setPrompt(`Offset ${U.length(r.d)}: tap the object to offset.`);
                    break;
                }
                case 'TRIM': this.setPrompt('Trim: tap the part of a line / arc / circle to cut away (boundaries = everything visible).'); break;
                case 'EXTEND': this.setPrompt('Extend: tap near the end of a line to extend it to the next boundary.'); break;
                case 'FILLET': {
                    const r = await UI.form({ title: 'Fillet', fields: [{ key: 'r', label: 'Radius (0 = sharp corner)', type: 'number', value: this.lastFillet !== undefined ? this.lastFillet : 0, suffix: U2.suffix() }] });
                    if (!r) return false;
                    this.params.r = Math.max(0, r.r); this.lastFillet = this.params.r;
                    this.setPrompt(`Fillet R=${U.length(this.params.r)}: tap the first line (on the side to keep).`);
                    break;
                }
                case 'CHAMFER': {
                    const r = await UI.form({ title: 'Chamfer', fields: [{ key: 'd1', label: 'First distance', type: 'number', value: this.lastCh1 || +this.niceSize(20).toPrecision(3) }, { key: 'd2', label: 'Second distance', type: 'number', value: this.lastCh2 || this.lastCh1 || +this.niceSize(20).toPrecision(3) }] });
                    if (!r) return false;
                    this.params.d1 = r.d1; this.params.d2 = r.d2; this.lastCh1 = r.d1; this.lastCh2 = r.d2;
                    this.setPrompt('Chamfer: tap the first line (on the side to keep).');
                    break;
                }
                case 'MEASURE_DIST': this.setPrompt('Measure: tap the first point.'); break;
                case 'MEASURE_ANGLE': this.setPrompt('Angle: tap the vertex (corner) point.'); break;
                case 'MEASURE_QUICK': this.setPrompt('Quick measure: tap inside a space – shows the clear distances to the nearest lines left/right and up/down.'); break;
                case 'MEASURE_PATH': this.params.segs = []; this.setPrompt('Path length: tap points along the route. The running total updates with every tap.'); break;
                case 'MEASURE_GAP': this.setPrompt('Perpendicular: tap a line (or polyline side), then a second line or any point.'); break;
                case 'MEASURE_LENGTH': this.params.total = 0; this.params.count = 0; this.params.picked = []; this.setPrompt('Length: tap lines, arcs, circles, polylines or splines. Lengths are added up.'); break;
                case 'MEASURE_RADIUS': this.setPrompt('Radius: tap a circle or arc.'); break;
                case 'MEASURE_CALIBRATE': this.setPrompt('Calibrate: tap the two ends of a distance whose real length you know (e.g. a dimensioned wall).' + (UM.k !== 1 ? ' Current scale ×' + +UM.k.toPrecision(6) + '.' : '')); break;
                case 'DIM_CONTINUE': case 'DIM_BASELINE':
                    if (!this.lastDim || !this.drawing.entities.includes(this.lastDim)) { this.lastDim = null; this.setPrompt((tool === 'DIM_CONTINUE' ? 'Continue' : 'Baseline') + ': tap an existing linear or aligned dimension to start from.'); }
                    else this.setPrompt((tool === 'DIM_CONTINUE' ? 'Continue' : 'Baseline') + ': tap the next point to dimension.');
                    break;
                case 'PASTE': {
                    const clip = CadTools.readClipboard();
                    if (!clip || !clip.entities.length) { UI.toast('Clipboard is empty – select objects and use Copy clip first'); return false; }
                    this.params.clip = clip;
                    this.setPrompt(`Paste ${clip.entities.length} object(s): tap the insertion point (repeat to paste again).`);
                    break;
                }
                case 'MEASURE_AREA': this.params.mode = 'inside'; this.params.sign = 1; this.params.total = 0; this.params.count = 0; this.setPrompt('Area: tap inside a room or closed space. Other modes: Corners, Object. Use +/− to add or subtract areas.'); break;
                case 'ID': this.setPrompt('ID: tap a point to read its coordinates.'); break;
                case 'ZOOM_WINDOW': this.setPrompt('Zoom window: tap the first corner.'); break;
                case 'BBS_PLACE': this.setPrompt('Bar bending schedule: tap the top-left corner of the table.'); break;
                case 'TAKEOFF_AREA': this.setPrompt('Take-off: tap two corners around a detail (pan / zoom between taps). Repeat for every detail, then tap Done.'); break;
                case 'STRETCH': this.setPrompt('Stretch: tap two corners of a crossing window around the points to move.'); break;
                case 'REVCLOUD': this.setPrompt('Revision cloud: tap two opposite corners.'); break;
                case 'PHOTO': this.setPrompt('Photo: tap the spot to pin a photo to.'); break;
                case 'ARCLEN_DIM': this.setPrompt('Arc length: tap an arc (or a curved polyline segment).'); break;
                case 'ANGULAR3_DIM': this.setPrompt('Three-point angle: tap the vertex (corner).'); break;
                case 'LENGTHEN': {
                    const r = await UI.form({ title: 'Lengthen', fields: [{ key: 'mode', label: 'Mode', type: 'select', value: this.lastLenMode || 'delta', options: [{ value: 'delta', label: 'Add / remove length (Delta)' }, { value: 'total', label: 'Set total length' }, { value: 'percent', label: 'Percent of current length' }] }, { key: 'v', label: 'Value (negative shortens)', type: 'number', value: this.lastLenVal || +this.niceSize(40).toPrecision(3) }] });
                    if (!r) return false;
                    this.params.mode = r.mode; this.params.v = r.v; this.lastLenMode = r.mode; this.lastLenVal = r.v;
                    this.setPrompt('Lengthen: tap near the end of a line or arc to change.');
                    break;
                }
                case 'DIVIDE': case 'MEASURE_ALONG': this.setPrompt(`${tool === 'DIVIDE' ? 'Divide' : 'Measure along'}: tap a line, arc, circle, polyline or spline.`); break;
                case 'SKETCH': this.setPrompt('Sketch: drag a finger to draw freehand. Each stroke becomes a polyline.'); break;
                case 'INSERT': {
                    if (this.pendingInsert) {
                        Object.assign(this.params, this.pendingInsert); this.pendingInsert = null;
                        this.setPrompt(`Insert “${this.params.label || this.params.block}”: tap to place. Use Rotate / Flip before placing.`);
                        break;
                    }
                    const names = Object.keys(this.drawing.blocks).filter(n => !n.startsWith('*') && !n.startsWith('_')).sort();
                    if (!names.length) { UI.toast('This drawing has no blocks yet – use Create block first'); return false; }
                    const r = await UI.form({ title: 'Insert block', fields: [
                        { key: 'name', label: `Block (${names.length})`, type: 'select', value: this.lastBlock && names.includes(this.lastBlock) ? this.lastBlock : names[0], options: names },
                        { key: 's', label: 'Scale', type: 'number', value: 1 }, { key: 'rot', label: 'Rotation', type: 'number', value: 0, suffix: '°' }] });
                    if (!r) return false;
                    this.params.block = r.name; this.params.scale = r.s || 1; this.params.rot = r.rot || 0; this.lastBlock = r.name;
                    this.setPrompt(`Insert “${r.name}”: tap to place (repeat to place more).`);
                    break;
                }
            }
            if (NEEDS_SELECTION.includes(tool)) {
                if (!sel.length) {
                    this.picking = true;
                    this.setPrompt(`${this.toolName(tool)}: select objects (tap, or long-press + drag for a window), then tap “Continue”.`);
                    return true;
                }
                return this.startWithSelection(tool, sel);
            }
            return true;
        }

        async startWithSelection(tool, sel) {
            this.picking = false;
            this.work = sel;
            switch (tool) {
                case 'ERASE': this.deleteSelected(); this.setTool('SELECT'); return true;
                case 'GROUP': {
                    const gid = Core.newId('grp');
                    sel.forEach(e => { e.group = gid; });
                    this.saveState(); this.setPrompt(`Grouped ${sel.length} objects – tapping one selects the whole group.`); this.setTool('SELECT'); return true;
                }
                case 'UNGROUP': { let n = 0; sel.forEach(e => { if (e.group) { delete e.group; n++; } }); this.saveState(); this.setPrompt(n ? `Ungrouped ${n} objects.` : 'No groups in the selection.'); this.setTool('SELECT'); return true; }
                case 'ALIGN': this.setPrompt('Align: tap the 1st source point.'); this.state = 0; break;
                case 'BLOCK': {
                    const r = await UI.form({ title: 'Create block', fields: [{ key: 'name', label: 'Block name', value: 'BLOCK' + (Object.keys(this.drawing.blocks).length + 1) }, { key: 'keep', label: '', type: 'checkbox', value: true, checkLabel: 'Replace selection with the block' }] });
                    if (!r || !r.name.trim()) return false;
                    if (this.drawing.blocks[r.name] && !(await UI.confirm('Block exists', `Redefine “${r.name}”?`, 'Redefine', true))) return false;
                    this.params.blockName = r.name.trim(); this.params.replace = r.keep;
                    this.setPrompt(`Create block “${this.params.blockName}”: tap the base (insertion) point.`);
                    break;
                }
                case 'EXPLODE': this.explode(sel); this.setTool('SELECT'); return true;
                case 'JOIN': this.join(sel); this.setTool('SELECT'); return true;
                case 'MOVE': case 'COPY': this.setPrompt(`${this.toolName(tool)} ${sel.length} object(s): tap the base point.`); break;
                case 'ROTATE': this.setPrompt(`Rotate ${sel.length} object(s): tap the rotation center.`); break;
                case 'SCALE': this.setPrompt(`Scale ${sel.length} object(s): tap the base point.`); break;
                case 'MIRROR': this.setPrompt(`Mirror ${sel.length} object(s): tap the first point of the mirror line.`); break;
                case 'ARRAY_RECT': {
                    const b = this.engine.getEntityBBox(sel[0]);
                    const gap = b ? +(Math.max(b.maxX - b.minX, b.maxY - b.minY) * 1.5 || 10).toPrecision(3) : 10;
                    const r = await UI.form({ title: 'Rectangular array', fields: [
                        { key: 'rows', label: 'Rows', type: 'number', value: 3 }, { key: 'cols', label: 'Columns', type: 'number', value: 3 },
                        { key: 'dy', label: 'Row spacing', type: 'number', value: gap }, { key: 'dx', label: 'Column spacing', type: 'number', value: gap }] });
                    if (!r) return false;
                    this.arrayRect(sel, Math.max(1, Math.round(r.rows)), Math.max(1, Math.round(r.cols)), r.dy, r.dx);
                    this.setTool('SELECT');
                    return true;
                }
                case 'ARRAY_POLAR': {
                    const r = await UI.form({ title: 'Polar array', fields: [{ key: 'n', label: 'Number of items', type: 'number', value: 6 }, { key: 'a', label: 'Angle to fill', type: 'number', value: 360, suffix: '°' }, { key: 'rot', label: 'Rotate items', type: 'checkbox', value: true, checkLabel: 'Rotate items as copied' }] });
                    if (!r) return false;
                    this.params.n = Math.max(2, Math.round(r.n)); this.params.a = r.a; this.params.rot = r.rot;
                    this.setPrompt('Polar array: tap the center point.');
                    break;
                }
            }
            this.emitContext();
            return true;
        }

        // ── Context actions (floating chips) ─────────────────────────────
        contextActions() {
            const t = this.currentTool, n = this.pts.length, a = [];
            if (t === 'SELECT') return a;
            if (this.picking) {
                a.push({ id: 'continue', label: 'Continue', icon: 'check', primary: true, disabled: !this.engine.selectedEntities.size });
                a.push({ id: 'cancel', label: 'Cancel', icon: 'x' });
                return a;
            }
            const valueLabel = {
                LINE: n ? 'Length…' : 'Coordinates…', POLYLINE: n ? 'Length…' : 'Coordinates…', CIRCLE: n ? 'Radius…' : 'Coordinates…', RECT: n ? 'Size…' : 'Coordinates…',
                MOVE: this.state === 1 ? 'Distance…' : null, COPY: this.state === 1 ? 'Distance…' : null, ROTATE: this.state === 1 ? 'Angle…' : null,
                SCALE: this.state === 1 ? 'Factor…' : null, POLYGON: n ? 'Radius…' : 'Coordinates…', XLINE: n ? 'Angle…' : null
            }[t];
            if (['LINE', 'POLYLINE', 'SPLINE', 'LEADER', 'MEASURE_AREA', 'MEASURE_PATH'].includes(t) && n) a.push({ id: 'undoPoint', label: 'Undo point', icon: 'undoPoint' });
            if (t === 'MEASURE_PATH' && n >= 2) a.push({ id: 'pathNew', label: 'New path', icon: 'path', primary: true });
            if (t === 'MEASURE_CALIBRATE' && UM.k !== 1) a.push({ id: 'calReset', label: 'Reset scale', icon: 'undoPoint' });
            if (t === 'MEASURE_LENGTH' && this.params.count) a.push({ id: 'lenReset', label: 'Reset total', icon: 'undoPoint' });
            if ((t === 'DIM_CONTINUE' || t === 'DIM_BASELINE') && this.lastDim) a.push({ id: 'dimPick', label: 'Pick other dim', icon: 'select' });
            if (valueLabel) a.push({ id: 'value', label: valueLabel, icon: 'keyboard' });
            if ((t === 'LINE' || t === 'POLYLINE') && n >= 3) a.push({ id: 'close', label: 'Close', icon: 'close' });
            if (t === 'INSERT') { a.push({ id: 'rot90', label: 'Rotate 90°', icon: 'rotate' }); a.push({ id: 'flip', label: 'Flip', icon: 'mirror' }); }
            if (t === 'MEASURE_AREA') {
                const m = this.params.mode;
                if (!n) {
                    if (m !== 'inside') a.push({ id: 'areaInside', label: 'Tap inside', icon: 'area' });
                    if (m !== 'corners') a.push({ id: 'areaCorners', label: 'Corners', icon: 'polygon' });
                    if (m !== 'object') a.push({ id: 'pickObject', label: 'Object', icon: 'select' });
                }
                a.push({ id: 'areaSign', label: this.params.sign < 0 ? '− Subtract' : '+ Add', icon: 'plus' });
                if (this.params.count) a.push({ id: 'areaReset', label: 'Reset total', icon: 'undoPoint' });
            }
            if (t === 'MEASURE_AREA' && n >= 3) a.push({ id: 'calc', label: 'Calculate', icon: 'check', primary: true });
            if ((t === 'POLYLINE' || t === 'SPLINE') && n >= 2) a.push({ id: 'done', label: 'Done', icon: 'check', primary: true });
            if (t === 'LEADER' && n >= 2) a.push({ id: 'done', label: 'Add text', icon: 'text', primary: true });
            if (t === 'LINE' && n) a.push({ id: 'done', label: 'Done', icon: 'check', primary: true });
            if (t === 'COPY' && this.state === 1) a.push({ id: 'done', label: 'Done', icon: 'check', primary: true });
            a.push({ id: 'cancel', label: n || this.state ? 'Cancel' : 'Exit', icon: 'x' });
            return a;
        }

        async runContextAction(id) {
            const t = this.currentTool;
            switch (id) {
                case 'cancel': this.setTool('SELECT'); return;
                case 'continue': {
                    const sel = this.editable(this.selected());
                    if (!sel.length) { UI.toast('Select at least one object (unlocked layers).'); return; }
                    const ok = await this.startWithSelection(t, sel);
                    if (ok === false) this.setTool('SELECT');
                    this.engine.render();
                    return;
                }
                case 'undoPoint': this.undoPoint(); return;
                case 'close':
                    if (t === 'POLYLINE') this.finishPolyline(true);
                    else if (t === 'LINE' && this.pts.length >= 3) { this.click(this.pts[0]); this.pts = []; this.setPrompt('Line: closed. Tap a new start point.'); this.emitContext(); }
                    return;
                case 'done':
                    if (t === 'POLYLINE') this.finishPolyline(false);
                    else if (t === 'SPLINE') this.finishSpline();
                    else if (t === 'LEADER') await this.finishLeader();
                    else if (t === 'LINE') { this.pts = []; this.setPrompt('Line: tap a new start point.'); }
                    else if (t === 'COPY') this.setTool('SELECT');
                    this.emitContext(); this.engine.render();
                    return;
                case 'calc': this.calcArea(this.pts); return;
                case 'pickObject': this.params.mode = 'object'; this.pts = []; this.setPrompt('Area: tap a closed object (polyline, circle, ellipse, hatch).'); this.emitContext(); return;
                case 'areaInside': this.params.mode = 'inside'; this.pts = []; this.setPrompt('Area: tap inside a closed space.'); this.emitContext(); return;
                case 'areaCorners': this.params.mode = 'corners'; this.setPrompt('Area: tap the corners, then “Calculate”.'); this.emitContext(); return;
                case 'areaSign': this.params.sign = -(this.params.sign || 1); this.setPrompt(this.params.sign < 0 ? 'Next areas will be SUBTRACTED from the total.' : 'Next areas will be ADDED to the total.'); this.emitContext(); return;
                case 'rot90': this.params.rot = ((this.params.rot || 0) + 90) % 360; this.engine.render(); return;
                case 'flip': this.params.flip = !this.params.flip; this.engine.render(); return;
                case 'calReset': UM.k = 1; UI.toast('Measurement scale reset to drawing units', 'ok'); this.setTool('SELECT'); return;
                case 'pathNew': this.pts = []; this.params.segs = []; this.setPrompt('Path length: tap the first point of a new path.'); this.emitContext(); this.engine.render(); return;
                case 'lenReset': this.params.total = 0; this.params.count = 0; this.params.picked = []; this.measureOverlay = null; this.setPrompt('Length total reset. Tap objects to measure.'); this.emitContext(); this.engine.render(); return;
                case 'dimPick': this.lastDim = null; this.setPrompt('Tap an existing linear or aligned dimension.'); this.emitContext(); return;
                case 'areaReset': this.params.total = 0; this.params.count = 0; this.measureOverlay = null; this.setPrompt('Total reset.'); this.emitContext(); this.engine.render(); return;
                case 'value': await this.enterValue(); return;
            }
        }

        undoPoint() {
            if (!this.pts.length) return;
            this.pts.pop();
            if (this.currentTool === 'LINE' && this.params.chain && this.params.chain.length) {
                const last = this.params.chain.pop();
                const i = this.drawing.entities.indexOf(last);
                if (i >= 0) { this.drawing.entities.splice(i, 1); this.saveState(); }
            }
            this.setPrompt(`${this.toolName()}: point removed.`);
            this.emitContext(); this.engine.render();
        }

        async enterValue() {
            const t = this.currentTool, last = this.lastPt();
            const cur = this.cursor || last || { x: 0, y: 0 };
            const curAngle = last ? Math.atan2(cur.y - last.y, cur.x - last.x) * 180 / Math.PI : 0;
            const sfx = U.suffix();
            if (!this.pts.length && ['LINE', 'POLYLINE', 'CIRCLE', 'RECT', 'POLYGON'].includes(t)) {
                const r = await UI.form({ title: 'Point coordinates', fields: [{ key: 'x', label: 'X', type: 'number', value: +(cur.x || 0).toFixed(4) }, { key: 'y', label: 'Y', type: 'number', value: +(cur.y || 0).toFixed(4) }] });
                if (r) this.click({ x: r.x, y: r.y });
                return;
            }
            switch (t) {
                case 'LINE': case 'POLYLINE': {
                    const r = await UI.form({ title: 'Next point', fields: [{ key: 'len', label: 'Length', type: 'number', value: last ? +Math.hypot(cur.x - last.x, cur.y - last.y).toFixed(4) : 0, suffix: sfx }, { key: 'ang', label: 'Angle (0° = east, CCW)', type: 'number', value: +curAngle.toFixed(2), suffix: '°' }] });
                    if (r) { const a = r.ang * Math.PI / 180; this.click({ x: last.x + r.len * Math.cos(a), y: last.y + r.len * Math.sin(a) }, true); }
                    break;
                }
                case 'CIRCLE': case 'POLYGON': {
                    const r = await UI.form({ title: t === 'CIRCLE' ? 'Circle size' : 'Polygon radius', fields: [{ key: 'r', label: 'Radius', type: 'number', value: +Math.hypot(cur.x - last.x, cur.y - last.y).toFixed(4), suffix: sfx }] });
                    if (r && r.r > 0) this.click({ x: last.x + r.r, y: last.y }, true);
                    break;
                }
                case 'RECT': {
                    const r = await UI.form({ title: 'Rectangle size', fields: [{ key: 'w', label: 'Width (X)', type: 'number', value: +(cur.x - last.x).toFixed(4), suffix: sfx }, { key: 'h', label: 'Height (Y)', type: 'number', value: +(cur.y - last.y).toFixed(4), suffix: sfx }] });
                    if (r) this.click({ x: last.x + r.w, y: last.y + r.h }, true);
                    break;
                }
                case 'MOVE': case 'COPY': {
                    const r = await UI.form({ title: 'Displacement', fields: [{ key: 'dx', label: 'ΔX', type: 'number', value: +(cur.x - last.x).toFixed(4), suffix: sfx }, { key: 'dy', label: 'ΔY', type: 'number', value: +(cur.y - last.y).toFixed(4), suffix: sfx }] });
                    if (r) this.click({ x: last.x + r.dx, y: last.y + r.dy }, true);
                    break;
                }
                case 'ROTATE': {
                    const r = await UI.form({ title: 'Rotation angle', fields: [{ key: 'a', label: 'Angle (CCW positive)', type: 'number', value: 90, suffix: '°' }] });
                    if (r) { const a = r.a * Math.PI / 180; this.click({ x: last.x + Math.cos(a), y: last.y + Math.sin(a) }, true); }
                    break;
                }
                case 'SCALE': {
                    const r = await UI.form({ title: 'Scale factor', fields: [{ key: 'k', label: 'Factor (2 = double, 0.5 = half)', type: 'number', value: 2 }] });
                    if (r && r.k > 0) { this.params.factor = r.k; this.click(last, true); }
                    break;
                }
                case 'XLINE': {
                    const r = await UI.form({ title: 'Direction', fields: [{ key: 'a', label: 'Angle', type: 'number', value: 0, suffix: '°' }] });
                    if (r) { const a = r.a * Math.PI / 180; this.click({ x: last.x + Math.cos(a), y: last.y + Math.sin(a) }, true); }
                    break;
                }
            }
        }

        /** Typed number from the command line (direct distance entry). */
        typedNumber(v) {
            const t = this.currentTool, last = this.lastPt();
            if (!last) return false;
            const cur = this.cursor || { x: last.x + 1, y: last.y };
            let dx = cur.x - last.x, dy = cur.y - last.y; const L = Math.hypot(dx, dy) || 1; dx /= L; dy /= L;
            if (['LINE', 'POLYLINE', 'MOVE', 'COPY', 'MEASURE_DIST', 'DIMENSION', 'ALIGNED_DIM'].includes(t)) { this.click({ x: last.x + dx * v, y: last.y + dy * v }, true); return true; }
            if (t === 'CIRCLE' || t === 'POLYGON') { this.click({ x: last.x + v, y: last.y }, true); return true; }
            if (t === 'ROTATE' && this.state === 1) { const a = v * Math.PI / 180; this.click({ x: last.x + Math.cos(a), y: last.y + Math.sin(a) }, true); return true; }
            if (t === 'SCALE' && this.state === 1) { this.params.factor = v; this.click(last, true); return true; }
            return false;
        }

        // ── Canvas events ────────────────────────────────────────────────
        onCanvasMove(pt, meta) {
            const base = this.lastPt();
            this.cursor = (base && this.currentTool !== 'SELECT' && this.currentTool !== 'SKETCH') ? this.ortho(pt, base) : pt;
            if (this.currentTool === 'SKETCH' && meta && meta.dragging) {
                const s = this.params.stroke || (this.params.stroke = []);
                const last = s[s.length - 1], tol = 3 / this.engine.zoom;
                if (!last || Math.hypot(pt.x - last.x, pt.y - last.y) > tol) s.push({ x: pt.x, y: pt.y });
            }
        }

        /** Double-tap on an object: edit text in place, otherwise open its properties. */
        async onDoubleTap(ent) {
            if (ent.type === 'PHOTO') { this.viewPhoto(ent); return; }
            if (this.isLocked(ent)) { UI.toast('That object is on a locked layer'); return; }
            if (ent.type === 'TEXT' || ent.type === 'MTEXT' || (ent.type === 'DIMENSION' && !ent.block) || ent.type.endsWith('_DIM') || (ent.type === 'LEADER' && ent.text)) {
                const r = await UI.form({ title: 'Edit text', fields: [{ key: 't', label: ent.type.includes('DIM') ? 'Dimension text (empty = measured value)' : 'Text', type: 'textarea', value: ent.text || '' }] });
                if (!r) return;
                ent.text = ent.type === 'TEXT' ? r.t.replace(/\n/g, ' ') : r.t;
                delete ent._wrap; this.engine.invalidate(ent); this.saveState();
                return;
            }
            if (ent.type === 'INSERT' && ent.attribs && ent.attribs.length) {
                // bar bending schedule row: friendly labels, computed cells are not asked
                const bbs = !!(global.Bbs && /^BBS_R_/.test(ent.name));
                const LBL = { MARK: 'Bar mark', DIA: 'Diameter Ø (mm)', CODE: 'Shape code (00 straight, 11 L, 12 hook, 21 U, 26 crank, 51 link, 77 hoop)', A: 'A (mm)', B: 'B (mm)', C: 'C (mm)', D: 'D (mm)', E: 'E (mm)', NMEM: 'No. of members', NPER: 'Bars per member', CUT: 'Cut length (mm) – empty = from the shape', REMARK: 'Remarks' };
                const list = ent.attribs.map((a, i) => [a, i]).filter(([a]) => !bbs || !['TOTAL', 'LENGTH', 'KG'].includes(a.tag));
                const r = await UI.form({ title: bbs ? 'Edit bar ' + ((ent.attribs.find(a => a.tag === 'MARK') || {}).text || '') : `Edit attributes – ${ent.name}`, message: bbs ? 'Total, length, weight, subtotals and the shape sketch update by themselves.' : undefined, fields: list.map(([a, i]) => ({ key: 'a' + i, label: (bbs && LBL[a.tag]) || a.tag || 'ATTR' + i, value: a.text })) });
                if (!r) return;
                list.forEach(([a, i]) => { a.text = r['a' + i]; delete a._wrap; });
                if (bbs) {
                    const out = global.Bbs.onEdit(this.drawing, ent);
                    if (out && global.TakeoffUI && global.TakeoffUI.syncFromTable) global.TakeoffUI.syncFromTable(out);
                    this.engine.invalidate();
                } else this.engine.invalidate(ent);
                this.saveState();
                return;
            }
            this.engine.selectedEntities.clear(); this.engine.selectedEntities.add(ent.id);
            this.notifySelection();
            if (this.onOpenProperties) this.onOpenProperties([ent]);
        }

        selectSimilar() {
            const sel = this.selected();
            if (!sel.length) { UI.toast('Select an example object first'); return; }
            const keys = new Set(sel.map(e => e.type + '|' + e.layer + '|' + (e.type === 'INSERT' ? e.name : '')));
            for (const e of this.drawing.entities) if (this.engine.inSpace(e) && this.engine.isLayerOn(e.layer) && keys.has(e.type + '|' + e.layer + '|' + (e.type === 'INSERT' ? e.name : ''))) this.engine.selectedEntities.add(e.id);
            this.notifySelection(); this.engine.render();
            this.setPrompt(`Selected ${this.engine.selectedEntities.size} similar objects (same type and layer).`);
        }

        async purge() {
            const d = this.drawing, used = new Set();
            const walk = (list, depth) => list.forEach(e => {
                const n = e.type === 'INSERT' ? e.name : e.type === 'DIMENSION' ? e.block : null;
                if (n && !used.has(n)) { used.add(n); if (d.blocks[n] && depth < 20) walk(d.blocks[n].entities, depth + 1); }
            });
            walk(d.entities, 0);
            const blocks = Object.keys(d.blocks).filter(n => !used.has(n) && !/^\*(model|paper)_space/i.test(n));
            const usedLayers = new Set(['0', this.activeLayer]);
            const scan = list => list.forEach(e => { usedLayers.add(e.layer); (e.attribs || []).forEach(a => usedLayers.add(a.layer)); });
            scan(d.entities); used.forEach(n => d.blocks[n] && scan(d.blocks[n].entities));
            const layers = Object.keys(d.layers).filter(n => !usedLayers.has(n));
            if (!blocks.length && !layers.length) { UI.toast('Nothing to purge'); return; }
            if (!(await UI.confirm('Purge', `Remove ${blocks.length} unused block definition(s) and ${layers.length} empty layer(s)?`, 'Purge'))) return;
            blocks.forEach(n => delete d.blocks[n]);
            layers.forEach(n => delete d.layers[n]);
            this.saveState();
            UI.toast(`Purged ${blocks.length} blocks, ${layers.length} layers`, 'ok');
        }

        onCanvasClick(pt, meta) {
            if (this.isSelectLike()) { this.handleSelect(meta.screenX, meta.screenY, meta.shiftKey || this.picking); return; }
            const base = this.lastPt();
            const p = base ? this.ortho(pt, base) : pt;
            this.click(p, false, meta);
        }

        click(p, exact, meta) {
            meta = meta || (() => { const s = this.engine.worldToScreen(p.x, p.y); return { screenX: s.x, screenY: s.y }; })();
            const t = this.currentTool;
            const fn = this['t_' + t];
            if (fn) fn.call(this, p, meta, exact);
            this.engine.snapFrom = this.lastPt();
            this.emitContext();
            this.engine.render();
        }

        handleSelect(sx, sy, additive) {
            const hits = this.engine.findAllEntitiesAt ? this.engine.findAllEntitiesAt(sx, sy) : [];
            if (hits.length > 1 && !additive && window.ViewerExtensions && window.ViewerExtensions.DisambiguationPicker) {
                window.ViewerExtensions.DisambiguationPicker.show(sx, sy, hits, (chosenEnt) => {
                    this.engine.selectedEntities.clear();
                    const members = chosenEnt.group ? this.drawing.entities.filter(e => e.group === chosenEnt.group) : [chosenEnt];
                    members.forEach(e => this.engine.selectedEntities.add(e.id));
                    this.notifySelection();
                    this.engine.render();
                });
                return;
            }
            const ent = hits.length ? hits[0].ent : this.engine.findEntityAt(sx, sy);
            if (!additive) this.engine.selectedEntities.clear();
            if (ent) {
                const members = ent.group ? this.drawing.entities.filter(e => e.group === ent.group) : [ent];
                if (this.engine.selectedEntities.has(ent.id) && additive) members.forEach(e => this.engine.selectedEntities.delete(e.id));
                else members.forEach(e => this.engine.selectedEntities.add(e.id));
            }
            this.notifySelection();
            this.engine.render();
        }

        // ── Draw tools ───────────────────────────────────────────────────
        t_LINE(p) {
            if (!this.params.chain) this.params.chain = [];
            if (this.pts.length) {
                const a = this.pts[this.pts.length - 1];
                if (Math.hypot(p.x - a.x, p.y - a.y) < 1e-9) return;
                const ent = this.addEntity(this.newEntity('LINE', { x1: a.x, y1: a.y, x2: p.x, y2: p.y }));
                this.params.chain.push(ent);
                this.setPrompt(`Line ${U.length(Math.hypot(p.x - a.x, p.y - a.y))}. Tap the next point, or Done.`);
            } else this.setPrompt('Line: tap the next point.');
            this.pts.push(p);
        }

        t_POLYLINE(p) {
            this.pts.push(p);
            this.setPrompt(`Polyline: ${this.pts.length} vertices. Tap the next point, Close, or Done.`);
        }

        finishPolyline(close, silent) {
            if (this.pts.length >= 2) {
                this.addEntity(this.newEntity('LWPOLYLINE', { points: this.pts.map(p => ({ x: p.x, y: p.y })), isClosed: !!close }));
                if (!silent) this.setPrompt(`Polyline created (${this.pts.length} vertices). Tap a new first point.`);
            }
            this.pts = [];
            this.emitContext();
        }

        t_CIRCLE(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Circle: tap a point on the circle (or Radius…).'); return; }
            const c = this.pts[0], r = Math.hypot(p.x - c.x, p.y - c.y);
            if (r <= 0) return;
            this.addEntity(this.newEntity('CIRCLE', { cx: c.x, cy: c.y, r }));
            this.pts = [];
            this.setPrompt(`Circle R ${U.length(r)}. Tap the next center.`);
        }

        t_ARC(p) {
            this.pts.push(p);
            if (this.pts.length === 1) this.setPrompt('Arc: tap a second point on the arc.');
            else if (this.pts.length === 2) this.setPrompt('Arc: tap the end point.');
            else {
                const arc = this.arcFrom3(this.pts[0], this.pts[1], this.pts[2]);
                if (arc) { this.addEntity(this.newEntity('ARC', arc)); this.setPrompt(`Arc R ${U.length(arc.r)}. Tap the next start point.`); }
                else this.setPrompt('The three points are in a line – try again.');
                this.pts = [];
            }
        }

        arcFrom3(p1, p2, p3) {
            const d = 2 * (p1.x * (p2.y - p3.y) + p2.x * (p3.y - p1.y) + p3.x * (p1.y - p2.y));
            if (Math.abs(d) < 1e-12) return null;
            const s1 = p1.x * p1.x + p1.y * p1.y, s2 = p2.x * p2.x + p2.y * p2.y, s3 = p3.x * p3.x + p3.y * p3.y;
            const cx = (s1 * (p2.y - p3.y) + s2 * (p3.y - p1.y) + s3 * (p1.y - p2.y)) / d;
            const cy = (s1 * (p3.x - p2.x) + s2 * (p1.x - p3.x) + s3 * (p2.x - p1.x)) / d;
            const r = Math.hypot(p1.x - cx, p1.y - cy);
            let a1 = Math.atan2(p1.y - cy, p1.x - cx) * 180 / Math.PI, a3 = Math.atan2(p3.y - cy, p3.x - cx) * 180 / Math.PI;
            const ccw = (p2.x - p1.x) * (p3.y - p1.y) - (p2.y - p1.y) * (p3.x - p1.x) > 0;
            return ccw ? { cx, cy, r, startAngle: a1, endAngle: a3 } : { cx, cy, r, startAngle: a3, endAngle: a1 };
        }

        t_RECT(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Rectangle: tap the opposite corner (or Size…).'); return; }
            const a = this.pts[0];
            if (Math.abs(p.x - a.x) < 1e-12 || Math.abs(p.y - a.y) < 1e-12) return;
            this.addEntity(this.newEntity('LWPOLYLINE', { points: [{ x: a.x, y: a.y }, { x: p.x, y: a.y }, { x: p.x, y: p.y }, { x: a.x, y: p.y }], isClosed: true }));
            this.setPrompt(`Rectangle ${U.length(Math.abs(p.x - a.x))} × ${U.length(Math.abs(p.y - a.y))}. Tap the next first corner.`);
            this.pts = [];
        }

        t_ELLIPSE(p) {
            this.pts.push(p);
            if (this.pts.length === 1) this.setPrompt('Ellipse: tap the end of the first axis.');
            else if (this.pts.length === 2) this.setPrompt('Ellipse: tap to set the other axis length.');
            else {
                const e = this.ellipseFrom(this.pts);
                if (e) this.addEntity(this.newEntity('ELLIPSE', e));
                this.pts = [];
                this.setPrompt('Ellipse created. Tap the next center.');
            }
        }

        ellipseFrom(pts) {
            const [c, a, b] = pts;
            const rx = Math.hypot(a.x - c.x, a.y - c.y);
            if (!rx) return null;
            const rot = Math.atan2(a.y - c.y, a.x - c.x);
            const ly = -(b.x - c.x) * Math.sin(rot) + (b.y - c.y) * Math.cos(rot);
            const ry = Math.abs(ly) || rx / 2;
            return { cx: c.x, cy: c.y, rx, ry, rotation: rot * 180 / Math.PI, startParam: 0, endParam: Math.PI * 2 };
        }

        polygonPoints(c, p) {
            const n = this.params.sides || 6;
            let r = Math.hypot(p.x - c.x, p.y - c.y);
            let a0 = Math.atan2(p.y - c.y, p.x - c.x);
            if (this.params.mode === 'C') { r = r / Math.cos(Math.PI / n); a0 += Math.PI / n; }
            const pts = [];
            for (let i = 0; i < n; i++) { const a = a0 + i * 2 * Math.PI / n; pts.push({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) }); }
            return pts;
        }

        t_POLYGON(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Polygon: tap to set the radius / first corner.'); return; }
            const c = this.pts[0];
            if (Math.hypot(p.x - c.x, p.y - c.y) <= 0) return;
            this.addEntity(this.newEntity('LWPOLYLINE', { points: this.polygonPoints(c, p), isClosed: true }));
            this.pts = [];
            this.setPrompt('Polygon created. Tap the next center.');
        }

        t_SPLINE(p) { this.pts.push(p); this.setPrompt(`Spline: ${this.pts.length} points. Tap more, then Done.`); }

        finishSpline(silent) {
            if (this.pts.length >= 2) {
                const sp = this.newEntity('SPLINE', { degree: 3, fitPoints: this.pts.map(q => ({ x: q.x, y: q.y })), controlPoints: [], knots: [] });
                sp.renderPoints = Core.splineRenderPoints(sp);
                this.addEntity(sp);
                if (!silent) this.setPrompt('Spline created. Tap the first point of the next one.');
            }
            this.pts = [];
        }

        t_XLINE(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Construction line: tap a second point (direction).'); return; }
            const a = this.pts[0];
            if (Math.hypot(p.x - a.x, p.y - a.y) < 1e-12) return;
            this.addEntity(this.newEntity('XLINE', { x1: a.x, y1: a.y, x2: p.x, y2: p.y }));
            this.setPrompt('Construction line created. Tap another direction, or Exit.');
        }

        t_POINT(p) { this.addEntity(this.newEntity('POINT', { x: p.x, y: p.y })); this.setPrompt(`Point at ${U.length(p.x)}, ${U.length(p.y)}.`); }

        t_HATCH(p, meta) {
            let boundary = this.findClosedBoundary(p, meta);
            if (!boundary) { try { boundary = this.boundaryAt(p); } catch (e) { boundary = null; } }
            if (!boundary) { this.setPrompt('Hatch: no closed area around that point – check for gaps in the lines.'); return; }
            const loop = boundary;
            const h = this.newEntity('HATCH', { loops: [loop], pattern: this.params.pattern, solid: this.params.pattern === 'SOLID', patternScale: this.params.scale, patternAngle: this.params.angle });
            if (!h.solid) h.patternLines = this.patternLines(this.params.pattern, this.params.scale, this.params.angle);
            // keep hatches behind other geometry
            this.drawing.entities.unshift(h);
            if (this.engine.space !== 'model') h.space = this.engine.space;
            this.saveState();
            this.setPrompt('Hatch added. Tap another area, or Exit.');
        }

        patternLines(name, s, angDeg) {
            const L = (a, sp, ox = 0, dashes = []) => {
                const r = (a + angDeg) * Math.PI / 180;
                return { angle: a + angDeg, bx: 0, by: 0, ox: -Math.sin(r) * sp + Math.cos(r) * ox, oy: Math.cos(r) * sp + Math.sin(r) * ox, dashes };
            };
            switch (name) {
                case 'ANSI31': return [L(45, s)];
                case 'ANSI37': return [L(45, s), L(135, s)];
                case 'LINE': return [L(0, s)];
                case 'NET': return [L(0, s), L(90, s)];
                case 'DOTS': return [L(0, s, s / 2, [0, -s])];
                default: return [L(45, s)];
            }
        }

        findClosedBoundary(p, meta) {
            const eng = this.engine;
            let best = null, bestArea = Infinity;
            for (const ent of this.drawing.entities) {
                if (!eng.inSpace(ent) || !eng.isLayerOn(ent.layer)) continue;
                let loop = null;
                if (ent.type === 'LWPOLYLINE' && (ent.isClosed || (ent.points.length > 2 && Math.hypot(ent.points[0].x - ent.points[ent.points.length - 1].x, ent.points[0].y - ent.points[ent.points.length - 1].y) < 1e-6))) loop = ent.points.map(q => ({ ...q }));
                else if (ent.type === 'CIRCLE') loop = Core.arcPoints(ent.cx, ent.cy, ent.r, 0, 360, 96).slice(0, -1);
                else if (ent.type === 'ELLIPSE' && Core.isFullEllipse(ent)) loop = Core.ellipsePoints(ent, 96).slice(0, -1);
                else if (ent.type === 'SPLINE' && Core.splinePts(ent).length > 3) {
                    const rp = Core.splinePts(ent);
                    if (Math.hypot(rp[0].x - rp[rp.length - 1].x, rp[0].y - rp[rp.length - 1].y) < 1e-6) loop = rp.map(q => ({ x: q.x, y: q.y }));
                }
                if (!loop) continue;
                const tess = Core.polylinePoints({ points: loop, isClosed: true }, 48);
                const inside = Core.pointInPolygon(p.x, p.y, tess);
                const onEdge = eng.distanceToEntity(ent, p.x, p.y, 0, 0) < 12 / eng.zoom;
                if (!inside && !onEdge) continue;
                const area = Math.abs(Core.polygonArea(tess));
                if (area < bestArea) { bestArea = area; best = loop; }
            }
            return best;
        }

        async t_TEXT(p) {
            const r = await UI.form({
                title: 'Add text', fields: [
                    { key: 'text', label: 'Text (new line = multi-line text)', type: 'textarea', value: this.lastText || '' },
                    { key: 'h', label: 'Height', type: 'number', value: +this.textHeight().toPrecision(3), suffix: U.suffix() },
                    { key: 'rot', label: 'Rotation', type: 'number', value: 0, suffix: '°' },
                    { key: 'just', label: 'Justify', type: 'select', value: 'L', options: [{ value: 'L', label: 'Left' }, { value: 'C', label: 'Center' }, { value: 'R', label: 'Right' }, { value: 'M', label: 'Middle' }] }]
            });
            if (!r || !String(r.text).trim()) return;
            this.lastText = r.text;
            this.drawing.header.textsizeUser = r.h;
            const multi = r.text.includes('\n');
            if (multi) {
                const attach = { L: 1, C: 2, R: 3, M: 5 }[r.just];
                this.addEntity(this.newEntity('MTEXT', { x: p.x, y: p.y, text: r.text, height: r.h, rotation: r.rot, attach, width: 0 }));
            } else {
                const halign = { L: 0, C: 1, R: 2, M: 4 }[r.just];
                this.addEntity(this.newEntity('TEXT', { x: p.x, y: p.y, text: r.text, height: r.h, rotation: r.rot, halign, valign: 0 }));
            }
            this.setPrompt('Text added. Tap to place more text.');
            this.engine.render();
        }

        // ── Annotation ───────────────────────────────────────────────────
        dimFrom(p1, p2, place, aligned) {
            let l1, l2;
            if (aligned) {
                const dx = p2.x - p1.x, dy = p2.y - p1.y, L = Math.hypot(dx, dy) || 1;
                const nx = -dy / L, ny = dx / L;
                const off = (place.x - p1.x) * nx + (place.y - p1.y) * ny;
                l1 = { x: p1.x + nx * off, y: p1.y + ny * off }; l2 = { x: p2.x + nx * off, y: p2.y + ny * off };
            } else {
                const minX = Math.min(p1.x, p2.x), maxX = Math.max(p1.x, p2.x), minY = Math.min(p1.y, p2.y), maxY = Math.max(p1.y, p2.y);
                const horizontal = !(place.x < minX || place.x > maxX) || (place.y > maxY || place.y < minY) && Math.abs(place.y - (minY + maxY) / 2) > Math.abs(place.x - (minX + maxX) / 2);
                if (horizontal) { l1 = { x: p1.x, y: place.y }; l2 = { x: p2.x, y: place.y }; }
                else { l1 = { x: place.x, y: p1.y }; l2 = { x: place.x, y: p2.y }; }
            }
            return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, lx1: l1.x, ly1: l1.y, lx2: l2.x, ly2: l2.y, dimType: aligned ? 1 : 0, textHeight: this.dimTextHeight(), text: '' };
        }

        t_DIMENSION(p) { this.dimClick(p, false); }
        t_ALIGNED_DIM(p) { this.dimClick(p, true); }

        dimClick(p, aligned) {
            this.pts.push(p);
            if (this.pts.length === 1) this.setPrompt('Dimension: tap the second point.');
            else if (this.pts.length === 2) this.setPrompt('Dimension: tap where to place the dimension line.');
            else {
                const d = this.dimFrom(this.pts[0], this.pts[1], this.pts[2], aligned);
                const len = Math.hypot(d.lx2 - d.lx1, d.ly2 - d.ly1);
                const de = this.newEntity('DIMENSION', d); this.addEntity(de); this.lastDim = de;
                this.setPrompt(`Dimension ${U.length(len)}. Tap the next first point (or use Continue / Baseline).`);
                this.pts = [];
            }
        }

        pickEntity(meta, types) {
            const ent = this.engine.findEntityAt(meta.screenX, meta.screenY);
            if (!ent || (types && !types.includes(ent.type))) return null;
            return ent;
        }

        t_ANGULAR_DIM(p, meta) {
            const ent = this.pickEntity(meta, ['LINE']);
            if (!ent) { this.setPrompt('Angular dimension: tap a LINE.'); return; }
            if (!this.params.l1) { this.params.l1 = ent; this.params.p1 = p; this.setPrompt('Angular dimension: tap the second line.'); return; }
            const l1 = this.params.l1, l2 = ent;
            const I = this.lineIntersection(l1, l2);
            if (!I) { this.setPrompt('Lines are parallel.'); this.params = {}; return; }
            const dirTo = (l, pick) => { const d1 = Math.hypot(l.x1 - I.x, l.y1 - I.y), d2 = Math.hypot(l.x2 - I.x, l.y2 - I.y); const far = (Math.hypot(pick.x - l.x1, pick.y - l.y1) < Math.hypot(pick.x - l.x2, pick.y - l.y2)) ? { x: l.x1, y: l.y1 } : { x: l.x2, y: l.y2 }; if (Math.hypot(far.x - I.x, far.y - I.y) < 1e-9) return d1 > d2 ? { x: l.x1, y: l.y1 } : { x: l.x2, y: l.y2 }; return far; };
            const a = dirTo(l1, this.params.p1), b = dirTo(l2, p);
            let a1 = Math.atan2(a.y - I.y, a.x - I.x) * 180 / Math.PI, a2 = Math.atan2(b.y - I.y, b.x - I.x) * 180 / Math.PI;
            let sweep = Core.arcSweep(a1, a2);
            if (sweep > 180) { const t = a1; a1 = a2; a2 = t; sweep = 360 - sweep; }
            const r = Math.min(Math.hypot(a.x - I.x, a.y - I.y), Math.hypot(b.x - I.x, b.y - I.y)) * 0.6;
            this.addEntity(this.newEntity('ANGULAR_DIM', { cx: I.x, cy: I.y, radius: r, startAngle: a1, endAngle: a1 + sweep, angle: sweep, text: U.angle(sweep), textHeight: this.dimTextHeight() }));
            this.params = {};
            this.setPrompt(`Angle ${U.angle(sweep)}. Tap the next first line.`);
        }

        t_RADIAL_DIM(p, meta) {
            const ent = this.pickEntity(meta, ['CIRCLE', 'ARC']);
            if (!ent) { this.setPrompt('Radius dimension: tap a circle or arc.'); return; }
            const a = Math.atan2(p.y - ent.cy, p.x - ent.cx);
            this.addEntity(this.newEntity('RADIAL_DIM', { cx: ent.cx, cy: ent.cy, ex: ent.cx + ent.r * Math.cos(a), ey: ent.cy + ent.r * Math.sin(a), radius: ent.r, text: 'R' + U.length(ent.r).replace(/ \w+$/, ''), textHeight: this.dimTextHeight() }));
            this.setPrompt(`Radius ${U.length(ent.r)}.`);
        }

        t_DIAMETER_DIM(p, meta) {
            const ent = this.pickEntity(meta, ['CIRCLE', 'ARC']);
            if (!ent) { this.setPrompt('Diameter dimension: tap a circle or arc.'); return; }
            const a = Math.atan2(p.y - ent.cy, p.x - ent.cx) * 180 / Math.PI;
            this.addEntity(this.newEntity('DIAMETER_DIM', { cx: ent.cx, cy: ent.cy, radius: ent.r, angle: a, text: '⌀' + U.length(ent.r * 2).replace(/ \w+$/, ''), textHeight: this.dimTextHeight() }));
            this.setPrompt(`Diameter ${U.length(ent.r * 2)}.`);
        }

        t_LEADER(p) {
            this.pts.push(p);
            this.setPrompt(this.pts.length === 1 ? 'Leader: tap the next point.' : 'Leader: tap more points, or “Add text”.');
        }

        async finishLeader() {
            if (this.pts.length < 2) return;
            const r = await UI.form({ title: 'Leader text', fields: [{ key: 't', label: 'Note', type: 'textarea', value: '' }] });
            const pts = this.pts.map(q => ({ x: q.x, y: q.y }));
            const th = this.textHeight();
            this.addEntity(this.newEntity('LEADER', { points: pts, arrow: true, text: '', arrowSize: th }), true);
            if (r && r.t && r.t.trim()) {
                const last = pts[pts.length - 1], prev = pts[pts.length - 2];
                const right = last.x >= prev.x;
                this.addEntity(this.newEntity('MTEXT', { x: last.x + (right ? th * 0.5 : -th * 0.5), y: last.y, text: r.t, height: th, attach: right ? 4 : 6, rotation: 0, width: 0 }), true);
            }
            this.saveState();
            this.pts = [];
            this.setPrompt('Leader added. Tap the next arrow point.');
            this.engine.render();
        }

        // ── Modify tools ─────────────────────────────────────────────────
        transformWork(m, copy) {
            const out = [];
            for (const e of this.work) {
                const tgt = copy ? Core.cloneEntity(e) : e;
                Core.transformEntity(tgt, m);
                if (tgt.type === 'SPLINE') tgt.renderPoints = Core.splineRenderPoints(tgt);
                if (copy) { this.drawing.entities.push(tgt); out.push(tgt); }
                this.engine.invalidate(tgt);
            }
            this.saveState();
            return out;
        }

        t_MOVE(p, meta, exact) { this.moveCopy(p, false); }
        t_COPY(p, meta, exact) { this.moveCopy(p, true); }

        moveCopy(p, copy) {
            if (this.state === 0) { this.params.base = p; this.state = 1; this.setPrompt(`${copy ? 'Copy' : 'Move'}: tap the destination point (or Distance…).`); return; }
            const b = this.params.base;
            this.transformWork(M.translate(p.x - b.x, p.y - b.y), copy);
            if (copy) { this.setPrompt(`Copied ${this.work.length} object(s). Tap another destination, or Done.`); }
            else { this.setPrompt(`Moved ${this.work.length} object(s).`); this.setTool('SELECT'); }
        }

        t_ROTATE(p) {
            if (this.state === 0) { this.params.base = p; this.state = 1; this.setPrompt('Rotate: tap to set the angle (or Angle…).'); return; }
            const b = this.params.base, a = Math.atan2(p.y - b.y, p.x - b.x);
            const m = M.mul(M.translate(b.x, b.y), M.mul(M.rotate(a), M.translate(-b.x, -b.y)));
            this.transformWork(m, false);
            this.setPrompt(`Rotated ${U.angle(a * 180 / Math.PI)}.`);
            this.setTool('SELECT');
        }

        t_SCALE(p) {
            if (this.state === 0) { this.params.base = p; this.state = 1; this.params.ref = this.niceSize(80); this.setPrompt('Scale: tap to set size (distance from base), or Factor…'); return; }
            const b = this.params.base;
            const k = this.params.factor || (Math.hypot(p.x - b.x, p.y - b.y) / this.params.ref);
            if (!(k > 0)) return;
            const m = M.mul(M.translate(b.x, b.y), M.mul(M.scale(k), M.translate(-b.x, -b.y)));
            this.transformWork(m, false);
            this.setPrompt(`Scaled by ${k.toFixed(4).replace(/\.?0+$/, '')}.`);
            this.setTool('SELECT');
        }

        async t_MIRROR(p) {
            if (this.state === 0) { this.params.base = p; this.state = 1; this.setPrompt('Mirror: tap the second point of the mirror line.'); return; }
            const b = this.params.base;
            if (Math.hypot(p.x - b.x, p.y - b.y) < 1e-12) return;
            const keep = await UI.dialog({ title: 'Mirror', body: '<div class="modal-text">Keep the original objects?</div>', buttons: [{ text: 'Delete originals', value: 'del' }, { text: 'Keep', value: 'keep', primary: true }] });
            if (!keep) return;
            const copies = this.transformWork(M.mirror(b, p), true);
            if (keep === 'del') {
                const ids = new Set(this.work.map(e => e.id));
                this.drawing.entities = this.drawing.entities.filter(e => !ids.has(e.id));
                this.saveState();
            }
            this.setPrompt(`Mirrored ${copies.length} object(s).`);
            this.setTool('SELECT');
        }

        t_ARRAY_POLAR(p) {
            const n = this.params.n, total = this.params.a || 360;
            const step = (Math.abs(total) >= 360 ? total / n : total / (n - 1)) * Math.PI / 180;
            for (let i = 1; i < n; i++) {
                const a = step * i;
                let m = M.mul(M.translate(p.x, p.y), M.mul(M.rotate(a), M.translate(-p.x, -p.y)));
                for (const e of this.work) {
                    const c = Core.cloneEntity(e);
                    if (this.params.rot) Core.transformEntity(c, m);
                    else {
                        const b = this.engine.getEntityBBox(e); const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
                        const np = M.apply(m, cx, cy); Core.transformEntity(c, M.translate(np.x - cx, np.y - cy));
                    }
                    if (c.type === 'SPLINE') c.renderPoints = Core.splineRenderPoints(c);
                    this.drawing.entities.push(c);
                }
            }
            this.saveState();
            this.setPrompt(`Polar array: ${n} items.`);
            this.setTool('SELECT');
        }

        arrayRect(sel, rows, cols, dy, dx) {
            let n = 0;
            for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
                if (!r && !c) continue;
                for (const e of sel) { const k = Core.cloneEntity(e); Core.transformEntity(k, M.translate(c * dx, r * dy)); if (k.type === 'SPLINE') k.renderPoints = Core.splineRenderPoints(k); this.drawing.entities.push(k); n++; }
            }
            this.saveState();
            this.setPrompt(`Array: ${rows} × ${cols} (${n} new objects).`);
        }

        t_OFFSET(p, meta) {
            if (this.state === 0) {
                const ent = this.pickEntity(meta, ['LINE', 'CIRCLE', 'ARC', 'LWPOLYLINE', 'ELLIPSE']);
                if (!ent) { this.setPrompt('Offset: tap a line, circle, arc or polyline.'); return; }
                this.params.src = ent; this.state = 1;
                this.engine.selectedEntities.clear(); this.engine.selectedEntities.add(ent.id);
                this.setPrompt('Offset: tap on the side to offset toward.');
                return;
            }
            const res = this.offsetEntity(this.params.src, p, this.params.d);
            if (res) { this.addEntity(res); this.setPrompt('Offset created. Tap the next object to offset.'); }
            else this.setPrompt('Could not offset that object to this side.');
            this.state = 0; this.engine.selectedEntities.clear();
        }

        offsetEntity(src, side, d) {
            const c = Core.cloneEntity(src);
            switch (src.type) {
                case 'LINE': {
                    const dx = src.x2 - src.x1, dy = src.y2 - src.y1, L = Math.hypot(dx, dy); if (!L) return null;
                    let nx = -dy / L, ny = dx / L;
                    if ((side.x - src.x1) * nx + (side.y - src.y1) * ny < 0) { nx = -nx; ny = -ny; }
                    c.x1 += nx * d; c.y1 += ny * d; c.x2 += nx * d; c.y2 += ny * d; return c;
                }
                case 'CIRCLE': case 'ARC': {
                    const out = Math.hypot(side.x - src.cx, side.y - src.cy) > src.r;
                    c.r = out ? src.r + d : src.r - d; return c.r > 0 ? c : null;
                }
                case 'ELLIPSE': {
                    const out = !Core.pointInPolygon(side.x, side.y, Core.ellipsePoints(src, 64));
                    c.rx = src.rx + (out ? d : -d); c.ry = src.ry + (out ? d : -d);
                    return c.rx > 0 && c.ry > 0 ? c : null;
                }
                case 'LWPOLYLINE': {
                    const pts = src.points, n = pts.length; if (n < 2) return null;
                    const segN = src.isClosed ? n : n - 1;
                    // decide side using the nearest segment
                    let best = 0, bd = Infinity;
                    for (let i = 0; i < segN; i++) { const a = pts[i], b = pts[(i + 1) % n]; const dd = Core.distToSeg(side.x, side.y, a.x, a.y, b.x, b.y); if (dd < bd) { bd = dd; best = i; } }
                    const a0 = pts[best], b0 = pts[(best + 1) % n];
                    const sgn = ((b0.x - a0.x) * (side.y - a0.y) - (b0.y - a0.y) * (side.x - a0.x)) > 0 ? 1 : -1; // left = +
                    const lines = [];
                    for (let i = 0; i < segN; i++) {
                        const a = pts[i], b = pts[(i + 1) % n], dx = b.x - a.x, dy = b.y - a.y, L = Math.hypot(dx, dy) || 1;
                        const nx = -dy / L * d * sgn, ny = dx / L * d * sgn;
                        lines.push([{ x: a.x + nx, y: a.y + ny }, { x: b.x + nx, y: b.y + ny }]);
                    }
                    const isect = (l1, l2) => {
                        const r = this.lineIntersection({ x1: l1[0].x, y1: l1[0].y, x2: l1[1].x, y2: l1[1].y }, { x1: l2[0].x, y1: l2[0].y, x2: l2[1].x, y2: l2[1].y });
                        return r || { x: l1[1].x, y: l1[1].y };
                    };
                    const out = [];
                    for (let i = 0; i < n; i++) {
                        let q;
                        if (src.isClosed) q = isect(lines[(i - 1 + segN) % segN], lines[i % segN]);
                        else if (i === 0) q = lines[0][0];
                        else if (i === n - 1) q = lines[segN - 1][1];
                        else q = isect(lines[i - 1], lines[i]);
                        const np = { x: q.x, y: q.y }; if (pts[i].b) np.b = pts[i].b;
                        out.push(np);
                    }
                    c.points = out; return c;
                }
            }
            return null;
        }

        lineIntersection(l1, l2) {
            const d = (l1.x1 - l1.x2) * (l2.y1 - l2.y2) - (l1.y1 - l1.y2) * (l2.x1 - l2.x2);
            if (Math.abs(d) < 1e-12) return null;
            const t = ((l1.x1 - l2.x1) * (l2.y1 - l2.y2) - (l1.y1 - l2.y1) * (l2.x1 - l2.x2)) / d;
            return { x: l1.x1 + t * (l1.x2 - l1.x1), y: l1.y1 + t * (l1.y2 - l1.y1) };
        }

        /** Segments of all visible geometry in the current view (for trim / extend). */
        boundarySegments(exclude) {
            const eng = this.engine, segs = [];
            const tl = eng.screenToWorld(0, 0), br = eng.screenToWorld(eng.width, eng.height);
            const v = { minX: Math.min(tl.x, br.x), maxX: Math.max(tl.x, br.x), minY: Math.min(tl.y, br.y), maxY: Math.max(tl.y, br.y) };
            const addPl = (pl) => { for (let i = 0; i < pl.length - 1; i++) segs.push([pl[i], pl[i + 1]]); };
            const visit = (ent, m, depth) => {
                if (ent === exclude || ent.type === 'TEXT' || ent.type === 'MTEXT' || ent.type === 'POINT') return;
                if (ent.type === 'INSERT') {
                    const blk = this.drawing.blocks[ent.name]; if (!blk || depth > 3) return;
                    const bm = M.mul(m, eng.insertCellMatrix(ent, blk, 0, 0));
                    blk.entities.forEach(e => visit(e, bm, depth + 1)); return;
                }
                if (ent.type === 'XLINE' || ent.type === 'RAY') {
                    const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1, L = Math.hypot(dx, dy) || 1, far = 1e7;
                    const a = M.apply(m, ent.x1 - (ent.type === 'RAY' ? 0 : dx / L * far), ent.y1 - (ent.type === 'RAY' ? 0 : dy / L * far)), b = M.apply(m, ent.x1 + dx / L * far, ent.y1 + dy / L * far);
                    segs.push([a, b]); return;
                }
                for (const pl of eng.entityPolylines(ent)) addPl(pl.map(q => M.apply(m, q.x, q.y)));
            };
            for (const ent of this.drawing.entities) {
                if (!eng.inSpace(ent) || !eng.isLayerOn(ent.layer)) continue;
                const b = eng.getEntityBBox(ent);
                if (!b || (!b.infinite && (b.maxX < v.minX || b.minX > v.maxX || b.maxY < v.minY || b.minY > v.maxY))) continue;
                visit(ent, M.identity(), 0);
            }
            return segs;
        }

        t_TRIM(p, meta) {
            const ent = this.pickEntity(meta, ['LINE', 'ARC', 'CIRCLE']);
            if (!ent) { this.setPrompt('Trim: tap a line, arc or circle segment to remove.'); return; }
            if (this.isLocked(ent)) { this.setPrompt('That object is on a locked layer.'); return; }
            const segs = this.boundarySegments(ent);
            if (ent.type === 'LINE') {
                const a = { x: ent.x1, y: ent.y1 }, b = { x: ent.x2, y: ent.y2 };
                const ts = [];
                for (const [c, d] of segs) { const ip = Core.segIntersect(a, b, c, d); if (ip && ip.t > 1e-6 && ip.t < 1 - 1e-6) ts.push(ip.t); }
                const L2 = (b.x - a.x) ** 2 + (b.y - a.y) ** 2;
                const tc = ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / (L2 || 1);
                let lo = 0, hi = 1;
                for (const t of ts) { if (t < tc && t > lo) lo = t; if (t > tc && t < hi) hi = t; }
                if (lo === 0 && hi === 1) { this.removeEntity(ent); this.setPrompt('No cutting edge – object erased.'); return; }
                const P = t => ({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t });
                if (lo > 0 && hi < 1) {
                    const q1 = P(lo), q2 = P(hi);
                    const c2 = Core.cloneEntity(ent); c2.x1 = q2.x; c2.y1 = q2.y;
                    ent.x2 = q1.x; ent.y2 = q1.y;
                    this.drawing.entities.push(c2);
                } else if (lo > 0) { const q = P(lo); ent.x2 = q.x; ent.y2 = q.y; }
                else { const q = P(hi); ent.x1 = q.x; ent.y1 = q.y; }
                this.saveState(); this.setPrompt('Trimmed. Tap the next segment.');
                return;
            }
            // ARC / CIRCLE: intersections → angles
            const angs = [];
            const pl = this.engine.entityPolylines(ent)[0];
            for (let i = 0; i < pl.length - 1; i++) for (const [c, d] of segs) {
                const ip = Core.segIntersect(pl[i], pl[i + 1], c, d);
                if (ip) angs.push(Math.atan2(ip.y - ent.cy, ip.x - ent.cx) * 180 / Math.PI);
            }
            const pa = Math.atan2(p.y - ent.cy, p.x - ent.cx) * 180 / Math.PI;
            const start = ent.type === 'ARC' ? ent.startAngle : pa;
            const rel = a => Core.arcSweep(start, a) % 360;
            const span = ent.type === 'ARC' ? Core.arcSweep(ent.startAngle, ent.endAngle) : 360;
            const inside = angs.map(rel).filter(r => r > 1e-4 && r < span - 1e-4).sort((x, y) => x - y);
            if (!inside.length) { this.removeEntity(ent); this.setPrompt('No cutting edge – object erased.'); return; }
            if (ent.type === 'CIRCLE') {
                if (inside.length < 2) { this.setPrompt('A circle needs two cutting points to trim.'); return; }
                // pa is at rel 0; remove the span around pa: keep from first cut after pa to last cut before pa
                const keepStart = start + inside[0], keepEnd = start + inside[inside.length - 1];
                Object.assign(ent, { type: 'ARC', startAngle: keepStart, endAngle: keepEnd });
            } else {
                const rp = rel(pa);
                let lo = 0, hi = span;
                for (const r of inside) { if (r < rp && r > lo) lo = r; if (r > rp && r < hi) hi = r; }
                if (lo > 0 && hi < span) {
                    const c2 = Core.cloneEntity(ent); c2.startAngle = ent.startAngle + hi;
                    ent.endAngle = ent.startAngle + lo;
                    this.drawing.entities.push(c2);
                } else if (lo > 0) ent.endAngle = ent.startAngle + lo;
                else ent.startAngle = ent.startAngle + hi;
            }
            this.engine.invalidate(ent);
            this.saveState(); this.setPrompt('Trimmed. Tap the next segment.');
        }

        removeEntity(ent) {
            const i = this.drawing.entities.indexOf(ent);
            if (i >= 0) { this.drawing.entities.splice(i, 1); this.engine.selectedEntities.delete(ent.id); this.saveState(); }
        }

        t_EXTEND(p, meta) {
            const ent = this.pickEntity(meta, ['LINE']);
            if (!ent) { this.setPrompt('Extend: tap near the end of a LINE.'); return; }
            const atStart = Math.hypot(p.x - ent.x1, p.y - ent.y1) < Math.hypot(p.x - ent.x2, p.y - ent.y2);
            const from = atStart ? { x: ent.x2, y: ent.y2 } : { x: ent.x1, y: ent.y1 };
            const to = atStart ? { x: ent.x1, y: ent.y1 } : { x: ent.x2, y: ent.y2 };
            const dx = to.x - from.x, dy = to.y - from.y, L = Math.hypot(dx, dy) || 1;
            const far = { x: to.x + dx / L * 1e7, y: to.y + dy / L * 1e7 };
            let best = null, bd = Infinity;
            for (const [c, d] of this.boundarySegments(ent)) {
                const ip = Core.segIntersect(to, far, c, d);
                if (ip && ip.t > 1e-12) { const dd = Math.hypot(ip.x - to.x, ip.y - to.y); if (dd > 1e-9 && dd < bd) { bd = dd; best = ip; } }
            }
            if (!best) { this.setPrompt('No boundary found in that direction (boundaries must be visible on screen).'); return; }
            if (atStart) { ent.x1 = best.x; ent.y1 = best.y; } else { ent.x2 = best.x; ent.y2 = best.y; }
            this.saveState(); this.setPrompt(`Extended by ${U.length(bd)}.`);
        }

        cornerData(l1, p1, l2, p2) {
            const I = this.lineIntersection(l1, l2);
            if (!I) return null;
            const keepDir = (l, pick) => {
                const t = (pick.x - I.x) * (l.x2 - l.x1) + (pick.y - I.y) * (l.y2 - l.y1);
                const dx = (l.x2 - l.x1) * Math.sign(t || 1), dy = (l.y2 - l.y1) * Math.sign(t || 1), L = Math.hypot(dx, dy) || 1;
                return { x: dx / L, y: dy / L };
            };
            return { I, u1: keepDir(l1, p1), u2: keepDir(l2, p2) };
        }

        setLineEndNear(l, I, u, newPt) {
            // keep the endpoint that lies in direction u from I; move the other one to newPt
            const d1 = (l.x1 - I.x) * u.x + (l.y1 - I.y) * u.y, d2 = (l.x2 - I.x) * u.x + (l.y2 - I.y) * u.y;
            if (d1 > d2) { l.x2 = newPt.x; l.y2 = newPt.y; } else { l.x1 = newPt.x; l.y1 = newPt.y; }
        }

        t_FILLET(p, meta) { this.cornerTool(p, meta, 'FILLET'); }
        t_CHAMFER(p, meta) { this.cornerTool(p, meta, 'CHAMFER'); }

        cornerTool(p, meta, kind) {
            const ent = this.pickEntity(meta, ['LINE']);
            if (!ent) { this.setPrompt(`${this.toolName()}: tap a LINE.`); return; }
            if (!this.params.l1) { this.params.l1 = ent; this.params.p1 = p; this.engine.selectedEntities.add(ent.id); this.setPrompt(`${this.toolName()}: tap the second line.`); return; }
            const l1 = this.params.l1, l2 = ent;
            this.engine.selectedEntities.clear();
            if (l1 === l2) { this.setPrompt('Pick two different lines.'); this.params.l1 = null; return; }
            const cd = this.cornerData(l1, this.params.p1, l2, p);
            this.params.l1 = null;
            if (!cd) { this.setPrompt('The lines are parallel.'); return; }
            const { I, u1, u2 } = cd;
            if (kind === 'FILLET') {
                const r = this.params.r;
                if (!r) { this.setLineEndNear(l1, I, u1, I); this.setLineEndNear(l2, I, u2, I); this.saveState(); this.setPrompt('Corner created. Tap the next first line.'); return; }
                const cos = u1.x * u2.x + u1.y * u2.y, theta = Math.acos(Math.max(-1, Math.min(1, cos)));
                if (theta < 1e-6 || Math.abs(theta - Math.PI) < 1e-6) { this.setPrompt('Cannot fillet these lines.'); return; }
                const t = r / Math.tan(theta / 2);
                const T1 = { x: I.x + u1.x * t, y: I.y + u1.y * t }, T2 = { x: I.x + u2.x * t, y: I.y + u2.y * t };
                const bx = u1.x + u2.x, by = u1.y + u2.y, bl = Math.hypot(bx, by);
                const dc = r / Math.sin(theta / 2);
                const C = { x: I.x + bx / bl * dc, y: I.y + by / bl * dc };
                let a1 = Math.atan2(T1.y - C.y, T1.x - C.x) * 180 / Math.PI, a2 = Math.atan2(T2.y - C.y, T2.x - C.x) * 180 / Math.PI;
                if (Core.arcSweep(a1, a2) > 180) { const tmp = a1; a1 = a2; a2 = tmp; }
                this.setLineEndNear(l1, I, u1, T1); this.setLineEndNear(l2, I, u2, T2);
                this.drawing.entities.push(Object.assign(this.newEntity('ARC', { cx: C.x, cy: C.y, r, startAngle: a1, endAngle: a2 }), { layer: l1.layer, color: l1.color }));
                this.saveState(); this.setPrompt(`Fillet R ${U.length(r)}. Tap the next first line.`);
            } else {
                const P1 = { x: I.x + u1.x * this.params.d1, y: I.y + u1.y * this.params.d1 }, P2 = { x: I.x + u2.x * this.params.d2, y: I.y + u2.y * this.params.d2 };
                this.setLineEndNear(l1, I, u1, P1); this.setLineEndNear(l2, I, u2, P2);
                this.drawing.entities.push(Object.assign(this.newEntity('LINE', { x1: P1.x, y1: P1.y, x2: P2.x, y2: P2.y }), { layer: l1.layer, color: l1.color }));
                this.saveState(); this.setPrompt('Chamfer created. Tap the next first line.');
            }
        }

        t_BREAK(p, meta) {
            const ent = this.pickEntity(meta, ['LINE', 'ARC', 'LWPOLYLINE']);
            if (!ent) { this.setPrompt('Break: tap a line, arc or polyline.'); return; }
            if (ent.type === 'LINE') {
                const dx = ent.x2 - ent.x1, dy = ent.y2 - ent.y1, l2 = dx * dx + dy * dy;
                const t = Math.max(0, Math.min(1, ((p.x - ent.x1) * dx + (p.y - ent.y1) * dy) / (l2 || 1)));
                if (t <= 0 || t >= 1) return;
                const q = { x: ent.x1 + dx * t, y: ent.y1 + dy * t };
                const c = Core.cloneEntity(ent); c.x1 = q.x; c.y1 = q.y; ent.x2 = q.x; ent.y2 = q.y;
                this.drawing.entities.push(c);
            } else if (ent.type === 'ARC') {
                const a = Math.atan2(p.y - ent.cy, p.x - ent.cx) * 180 / Math.PI;
                const c = Core.cloneEntity(ent); c.startAngle = a; ent.endAngle = a;
                this.drawing.entities.push(c);
            } else {
                const pts = ent.points; let bi = 0, bd = Infinity;
                const segN = ent.isClosed ? pts.length : pts.length - 1;
                for (let i = 0; i < segN; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; const d = Core.distToSeg(p.x, p.y, a.x, a.y, b.x, b.y); if (d < bd) { bd = d; bi = i; } }
                const a = pts[bi], b = pts[(bi + 1) % pts.length];
                const dx = b.x - a.x, dy = b.y - a.y, t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / ((dx * dx + dy * dy) || 1)));
                const q = { x: a.x + dx * t, y: a.y + dy * t };
                if (ent.isClosed) { ent.points = pts.slice(bi + 1).concat(pts.slice(0, bi + 1)).map(v => ({ ...v })); ent.points.unshift({ ...q }); ent.points.push({ ...q }); ent.isClosed = false; }
                else {
                    const first = pts.slice(0, bi + 1).map(v => ({ ...v })); first.push({ ...q });
                    const second = [{ ...q }].concat(pts.slice(bi + 1).map(v => ({ ...v })));
                    first[first.length - 2] && delete first[first.length - 2].b;
                    ent.points = first;
                    const c = Core.cloneEntity(ent); c.points = second; this.drawing.entities.push(c);
                }
            }
            this.saveState(); this.setPrompt('Broken at point. Tap another object, or Exit.');
        }

        t_MATCHPROP(p, meta) {
            const ent = this.engine.findEntityAt(meta.screenX, meta.screenY);
            if (!ent) return;
            if (!this.params.src) { this.params.src = ent; this.setPrompt(`Match properties from ${ent.type} (layer ${ent.layer}). Tap target objects.`); return; }
            const s = this.params.src;
            ent.layer = s.layer; ent.color = s.color; ent.linetype = s.linetype; ent.lineweight = s.lineweight;
            if ((ent.type === 'TEXT' || ent.type === 'MTEXT') && (s.type === 'TEXT' || s.type === 'MTEXT')) ent.height = s.height;
            this.saveState(); this.setPrompt('Properties applied. Tap more targets, or Exit.');
        }

        explode(sel) {
            let n = 0;
            const remove = new Set();
            const add = [];
            for (const e of sel) {
                const parts = this.explodeOne(e);
                if (parts && parts.length) { remove.add(e.id); parts.forEach(x => add.push(x)); n++; }
            }
            if (!n) { this.setPrompt('Nothing to explode (select blocks, polylines, dimensions, hatches or multiline text).'); return; }
            const idx = this.drawing.entities.findIndex(e => remove.has(e.id));
            this.drawing.entities = this.drawing.entities.filter(e => !remove.has(e.id));
            this.drawing.entities.splice(Math.max(0, idx), 0, ...add);
            this.engine.selectedEntities.clear();
            add.forEach(e => this.engine.selectedEntities.add(e.id));
            this.saveState(); this.notifySelection();
            this.setPrompt(`Exploded ${n} object(s) into ${add.length} parts.`);
        }

        explodeOne(e) {
            const base = { layer: e.layer, color: e.color, linetype: e.linetype, lineweight: e.lineweight, space: e.space };
            const mk = (type, props) => Object.assign({ id: Core.newId(type), type }, base, props);
            switch (e.type) {
                case 'LWPOLYLINE': {
                    const out = [], pts = e.points, n = e.isClosed ? pts.length : pts.length - 1;
                    for (let i = 0; i < n; i++) {
                        const a = pts[i], b = pts[(i + 1) % pts.length];
                        if (a.b) { const arc = Core.bulgeArc(a, b, a.b); if (arc) { let s = arc.a1 * 180 / Math.PI, en = (arc.a1 + arc.sweep) * 180 / Math.PI; if (arc.sweep < 0) { const t = s; s = en; en = t; } out.push(mk('ARC', { cx: arc.cx, cy: arc.cy, r: arc.r, startAngle: s, endAngle: en })); continue; } }
                        out.push(mk('LINE', { x1: a.x, y1: a.y, x2: b.x, y2: b.y }));
                    }
                    return out;
                }
                case 'INSERT': case 'DIMENSION': {
                    const blk = this.drawing.blocks[e.type === 'INSERT' ? e.name : e.block];
                    if (!blk) return null;
                    const m = e.type === 'INSERT' ? this.engine.insertCellMatrix(e, blk, 0, 0) : M.identity();
                    const out = [];
                    for (const be of blk.entities) {
                        if (be.isAttdef) continue;
                        const c = Core.cloneEntity(be);
                        Core.transformEntity(c, m);
                        if (c.type === 'SPLINE') c.renderPoints = Core.splineRenderPoints(c);
                        if (c.layer === '0') c.layer = e.layer;
                        if (c.color === 'BYBLOCK') c.color = e.color;
                        if (c.linetype === 'BYBLOCK') c.linetype = e.linetype;
                        if (e.space) c.space = e.space;
                        out.push(c);
                    }
                    (e.attribs || []).forEach(a => { const c = Core.cloneEntity(a); out.push(c); });
                    return out;
                }
                case 'HATCH': return (e.loops || []).map(l => mk('LWPOLYLINE', { points: l.map(q => ({ ...q })), isClosed: true }));
                case 'MTEXT': {
                    const lines = this.engine.mtextLines(e), h = e.height, sp = h * 1.667 * (e.lineSpacing || 1);
                    const r = (e.rotation || 0) * Math.PI / 180;
                    const a = e.attach || 1, col = (a - 1) % 3, row = Math.floor((a - 1) / 3);
                    const totalH = h + (lines.length - 1) * sp;
                    const top = row === 0 ? 0 : row === 1 ? totalH / 2 : totalH;
                    return lines.map((t, i) => { const ly = top - h - i * sp; return mk('TEXT', { x: e.x - ly * Math.sin(r), y: e.y + ly * Math.cos(r), text: t, height: h, rotation: e.rotation || 0, halign: col, valign: 0 }); });
                }
            }
            return null;
        }

        join(sel) {
            const segs = [];
            const tol = 1e-6 * Math.max(1, ...sel.map(e => { const b = this.engine.getEntityBBox(e); return b ? Math.max(Math.abs(b.maxX), Math.abs(b.maxY)) : 1; }));
            for (const e of sel) {
                if (e.type === 'LINE') segs.push({ pts: [{ x: e.x1, y: e.y1 }, { x: e.x2, y: e.y2 }], src: e });
                else if (e.type === 'ARC') {
                    const sa = e.startAngle * Math.PI / 180, ea = e.endAngle * Math.PI / 180, sw = Core.arcSweep(e.startAngle, e.endAngle) * Math.PI / 180;
                    segs.push({ pts: [{ x: e.cx + e.r * Math.cos(sa), y: e.cy + e.r * Math.sin(sa), b: Math.tan(sw / 4) }, { x: e.cx + e.r * Math.cos(ea), y: e.cy + e.r * Math.sin(ea) }], src: e });
                } else if (e.type === 'LWPOLYLINE' && !e.isClosed) segs.push({ pts: e.points.map(q => ({ ...q })), src: e });
            }
            if (segs.length < 2) { this.setPrompt('Join: select at least two connected lines, arcs or open polylines.'); return; }
            const rev = s => { const p = s.pts.slice().reverse().map(q => ({ x: q.x, y: q.y })); for (let i = 0; i < s.pts.length - 1; i++) { const b = s.pts[i].b; if (b) p[s.pts.length - 2 - i].b = -b; } return p; };
            const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y) <= Math.max(tol, 1e-9) * 1000;
            let chain = segs[0].pts.map(q => ({ ...q }));
            const used = new Set([0]);
            let grown = true;
            while (grown) {
                grown = false;
                for (let i = 0; i < segs.length; i++) {
                    if (used.has(i)) continue;
                    const s = segs[i], first = chain[0], last = chain[chain.length - 1];
                    const sf = s.pts[0], sl = s.pts[s.pts.length - 1];
                    if (near(last, sf)) { chain.pop(); chain = chain.concat(s.pts.map(q => ({ ...q }))); }
                    else if (near(last, sl)) { chain.pop(); chain = chain.concat(rev(s)); }
                    else if (near(first, sl)) { chain = s.pts.map(q => ({ ...q })).slice(0, -1).concat(chain); }
                    else if (near(first, sf)) { chain = rev(s).slice(0, -1).concat(chain); }
                    else continue;
                    used.add(i); grown = true;
                }
            }
            if (used.size < 2) { this.setPrompt('Join: the selected objects do not touch end-to-end.'); return; }
            let closed = false;
            if (chain.length > 2 && near(chain[0], chain[chain.length - 1])) { closed = true; const last = chain.pop(); if (last.b) chain[chain.length - 1].b = chain[chain.length - 1].b; }
            const src = segs[0].src;
            const ids = new Set([...used].map(i => segs[i].src.id));
            this.drawing.entities = this.drawing.entities.filter(e => !ids.has(e.id));
            const pl = Object.assign(this.newEntity('LWPOLYLINE', { points: chain, isClosed: closed }), { layer: src.layer, color: src.color, linetype: src.linetype });
            this.drawing.entities.push(pl);
            this.engine.selectedEntities.clear(); this.engine.selectedEntities.add(pl.id);
            this.saveState(); this.notifySelection();
            this.setPrompt(`Joined ${used.size} objects into one polyline${closed ? ' (closed)' : ''}.`);
        }

        deleteSelected() {
            const sel = this.editable(this.selected());
            if (!sel.length) { this.setPrompt('Nothing selected (or only locked layers).'); return; }
            const ids = new Set(sel.map(e => e.id));
            this.drawing.entities = this.drawing.entities.filter(e => !ids.has(e.id));
            this.engine.selectedEntities.clear();
            this.saveState();
            this.notifySelection();
            this.setPrompt(`Erased ${sel.length} object(s).`);
        }

        // ── Measure ──────────────────────────────────────────────────────
        t_MEASURE_DIST(p) {
            if (!this.pts.length) { this.pts.push(p); this.measureOverlay = null; this.setPrompt('Measure: tap the second point.'); return; }
            const a = this.pts[0], dx = p.x - a.x, dy = p.y - a.y, d = Math.hypot(dx, dy);
            const ang = Math.atan2(dy, dx) * 180 / Math.PI;
            this.measureOverlay = { type: 'dist', a, b: p, label: UM.length(d) };
            if (this.onMeasure) this.onMeasure({ title: 'Distance', main: UM.length(d), measurement: {value:d*UM.k,dimension:1,insunits:U.insunits,calibration:UM.k,points:[a,p]}, rows: [['ΔX', UM.length(Math.abs(dx))], ['ΔY', UM.length(Math.abs(dy))], ['Angle', U.angle((ang + 360) % 360)], ['From', `${U.length(a.x)}, ${U.length(a.y)}`], ['To', `${U.length(p.x)}, ${U.length(p.y)}`]] });
            this.setPrompt(`Distance ${UM.length(d)}. Tap a new first point.`);
            this.pts = [];
        }

        /** Smallest closed region around p formed by visible geometry (AutoCAD BOUNDARY). */
        boundaryAt(p) {
            const segs = this.boundarySegments(null);
            if (segs.length > 60000) { UI.toast('Too much geometry on screen – zoom in closer to the area'); return null; }
            return Boundary.find(segs, p);
        }

        t_MEASURE_AREA(p, meta) {
            const mode = this.params.mode || 'inside';
            if (mode === 'object') {
                const ent = this.engine.findEntityAt(meta.screenX, meta.screenY);
                const pts = ent ? this.closedOutline(ent) : null;
                if (!pts) { this.setPrompt('Area: tap a closed polyline, circle, ellipse or hatch.'); return; }
                this.calcArea(pts, ent.type === 'HATCH' ? 'Hatch area' : ent.type === 'CIRCLE' ? 'Circle area' : 'Object area');
                return;
            }
            if (mode === 'inside') {
                UI.loading(true, 'Finding boundary…');
                setTimeout(() => {
                    let poly = null;
                    try { poly = this.boundaryAt(p); } catch (e) { console.warn(e); }
                    UI.loading(false);
                    if (!poly) { this.setPrompt('No closed boundary around that point (check for gaps such as door openings, or zoom so the whole room is on screen).'); UI.toast('No closed boundary found here'); return; }
                    this.calcArea(poly, 'Area (boundary)');
                    this.engine.render();
                }, 30);
                return;
            }
            this.pts.push(p);
            this.setPrompt(`Area: ${this.pts.length} corners. Tap more, then “Calculate”.`);
        }

        closedOutline(ent) {
            if (ent.type === 'LWPOLYLINE') return Core.polylinePoints({ points: ent.points, isClosed: true }, 96).slice(0, -1);
            if (ent.type === 'CIRCLE') return Core.arcPoints(ent.cx, ent.cy, ent.r, 0, 360, 180).slice(0, -1);
            if (ent.type === 'ELLIPSE') return Core.ellipsePoints(ent, 180).slice(0, -1);
            if (ent.type === 'HATCH' && ent.loops && ent.loops.length) return Core.polylinePoints({ points: ent.loops[0], isClosed: true }, 96).slice(0, -1);
            if (ent.type === 'SPLINE') return Core.splinePts(ent).slice();
            return null;
        }

        calcArea(pts, title) {
            if (pts.length < 3) { UI.toast('Tap at least 3 points.'); return; }
            const A = Math.abs(Core.polygonArea(pts)), L = Core.polylineLength(pts, true);
            const sign = this.params.sign || 1;
            this.params.total = (this.params.total || 0) + sign * A; this.params.count = (this.params.count || 0) + 1;
            const prev = this.measureOverlay && this.measureOverlay.type === 'area' && this.params.count > 1 ? (this.measureOverlay.extra || []).concat([{ pts: this.measureOverlay.pts, neg: this.measureOverlay.neg }]) : [];
            this.measureOverlay = { type: 'area', pts: pts.map(q => ({ x: q.x, y: q.y })), label: (sign < 0 ? '−' : '') + UM.area(A), neg: sign < 0, extra: prev };
            const rows = [['Perimeter', UM.length(L)]];
            if (this.params.count > 1) rows.push(['Running total (' + this.params.count + ')', UM.area(this.params.total)]);
            if (this.onMeasure) this.onMeasure({ title: (title || 'Area') + (sign < 0 ? ' (subtracted)' : ''), main: UM.area(A), measurement: {value:Math.abs(this.params.total)*UM.k*UM.k,dimension:2,insunits:U.insunits,calibration:UM.k,points:pts}, rows });
            this.setPrompt(`Area ${UM.area(A)}${this.params.count > 1 ? ' · total ' + UM.area(this.params.total) : ''}. Tap again to measure more.`);
            this.pts = [];
            this.emitContext();
        }

        // ── AutoCAD-style MEASUREGEOM family ─────────────────────────────
        /** Distances from p to the nearest geometry in the four axis directions (MEASUREGEOM Quick). */
        async t_MEASURE_CALIBRATE(p) {
            this.pts.push(p);
            if (this.pts.length < 2) { this.setPrompt('Calibrate: tap the second end of the reference distance.'); return; }
            const [a, b] = this.pts; this.pts = [];
            const d = Math.hypot(b.x - a.x, b.y - a.y);
            if (!(d > 0)) { this.setPrompt('The two points are the same – tap two different points.'); return; }
            this.measureOverlay = { type: 'dist', a, b, label: U.length(d) };
            this.engine.render();
            const r = await UI.form({ title: 'Calibrate measurements', message: 'Measured in the drawing: ' + U.length(d) + '. Enter what this distance really is. All measurements (distance, area, path…) are then scaled; the drawing itself is not changed.', fields: [
                { key: 'real', label: 'Real length', type: 'number', value: +(d * UM.k).toPrecision(6), suffix: U.suffix() }] });
            if (!r || !(r.real > 0)) { this.setPrompt('Calibration cancelled.'); return; }
            UM.k = r.real / d;
            this.measureOverlay = { type: 'dist', a, b, label: UM.length(d) };
            UI.toast('Measurements scaled ×' + +UM.k.toPrecision(6), 'ok');
            this.setPrompt('Calibrated: scale ×' + +UM.k.toPrecision(6) + '. Use any Measure tool now.');
            this.emitContext(); this.engine.render();
        }

        t_MEASURE_QUICK(p, meta) {
            // use the raw finger position: a snapped point sits on a line and would read 0
            if (meta && meta.screenX !== undefined) p = this.engine.screenToWorld(meta.screenX, meta.screenY);
            const segs = this.boundarySegments(null), eps = 0.5 / Math.max(this.engine.zoom, 1e-12);
            const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]], hits = [];
            for (const [dx, dy] of dirs) {
                let best = Infinity;
                for (const [a, b] of segs) {
                    const ex = b.x - a.x, ey = b.y - a.y, den = dx * ey - dy * ex;
                    if (Math.abs(den) < 1e-12) continue;
                    const wx = a.x - p.x, wy = a.y - p.y;
                    const t = (wx * ey - wy * ex) / den, u = (wx * dy - wy * dx) / den;
                    if (t > eps && u >= -1e-9 && u <= 1 + 1e-9 && t < best) best = t;
                }
                hits.push(best);
            }
            const lines = [], fmt = v => isFinite(v) ? UM.length(v) : '–';
            dirs.forEach(([dx, dy], i) => { if (isFinite(hits[i])) lines.push({ a: p, b: { x: p.x + dx * hits[i], y: p.y + dy * hits[i] }, label: UM.length(hits[i]) }); });
            const w = hits[0] + hits[1], h = hits[2] + hits[3];
            this.measureOverlay = { type: 'multi', lines, pts: [p], ticks: true };
            if (!lines.length) { this.setPrompt('Nothing found around that point on screen – zoom out a little.'); return; }
            this.onMeasure && this.onMeasure({ title: 'Quick measure', main: (isFinite(w) ? UM.length(w) : '–') + ' × ' + (isFinite(h) ? UM.length(h) : '–'), rows: [['Clear width (left + right)', fmt(w)], ['Clear height (down + up)', fmt(h)], ['Left / Right', fmt(hits[1]) + ' / ' + fmt(hits[0])], ['Down / Up', fmt(hits[3]) + ' / ' + fmt(hits[2])]] });
            this.setPrompt('Width ' + fmt(w) + ' × height ' + fmt(h) + '. Tap another spot.');
        }

        /** Cumulative length along tapped points. */
        t_MEASURE_PATH(p) {
            this.pts.push(p);
            const pts = this.pts;
            if (pts.length < 2) { this.measureOverlay = { type: 'multi', path: pts.slice(), pts: [p] }; this.setPrompt('Path length: tap the next point.'); return; }
            let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
            const last = Math.hypot(p.x - pts[pts.length - 2].x, p.y - pts[pts.length - 2].y);
            const closing = Math.hypot(p.x - pts[0].x, p.y - pts[0].y);
            this.measureOverlay = { type: 'multi', path: pts.slice(), pts: pts.slice(), label: UM.length(total), labelAt: p };
            this.onMeasure && this.onMeasure({ title: 'Path length', main: UM.length(total), measurement: {value:total*UM.k,dimension:1,insunits:U.insunits,calibration:UM.k,points:pts}, rows: [['Segments', String(pts.length - 1)], ['Last segment', UM.length(last)], ['Start → end (straight)', UM.length(closing)], ['Closed perimeter', UM.length(total + closing)]] });
            this.setPrompt('Total ' + UM.length(total) + ' (' + (pts.length - 1) + ' segments). Keep tapping, or “New path”.');
        }

        /** The straight segment of a LINE / polyline side nearest to p. */
        segmentAt(ent, p) {
            if (!ent) return null;
            if (ent.type === 'LINE' || ent.type === 'XLINE' || ent.type === 'RAY') return [{ x: ent.x1, y: ent.y1 }, { x: ent.x2, y: ent.y2 }];
            if (ent.type === 'LWPOLYLINE' && ent.points && ent.points.length > 1) {
                const P = ent.points, n = ent.isClosed ? P.length : P.length - 1;
                let best = null, bd = Infinity;
                for (let i = 0; i < n; i++) {
                    const a = P[i], b = P[(i + 1) % P.length];
                    const d = CadTools.distToSeg(p, a, b);
                    if (d < bd) { bd = d; best = [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]; }
                }
                return best;
            }
            return null;
        }
        static distToSeg(p, a, b) {
            const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy;
            const t = L2 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2)) : 0;
            return Math.hypot(p.x - a.x - t * dx, p.y - a.y - t * dy);
        }
        static footOnLine(p, a, b) {
            const dx = b.x - a.x, dy = b.y - a.y, L2 = dx * dx + dy * dy || 1;
            const t = ((p.x - a.x) * dx + (p.y - a.y) * dy) / L2;
            return { x: a.x + t * dx, y: a.y + t * dy };
        }

        /** Perpendicular distance between two lines, or from a line to a point; also the angle between lines. */
        t_MEASURE_GAP(p, meta) {
            const ent = this.engine.findEntityAt(meta.screenX, meta.screenY);
            const seg = this.segmentAt(ent, p);
            if (!this.params.s1) {
                if (!seg) { this.setPrompt('Perpendicular: tap a LINE or a polyline side first.'); return; }
                this.params.s1 = seg;
                this.measureOverlay = { type: 'multi', lines: [{ a: seg[0], b: seg[1] }], pts: [] };
                this.setPrompt('Perpendicular: now tap a second line, or any point (snaps work).');
                return;
            }
            const [a, b] = this.params.s1; this.params = {};
            const ang1 = Math.atan2(b.y - a.y, b.x - a.x);
            if (seg && ent && (seg[0].x !== a.x || seg[0].y !== a.y || seg[1].x !== b.x || seg[1].y !== b.y)) {
                const ang2 = Math.atan2(seg[1].y - seg[0].y, seg[1].x - seg[0].x);
                let between = Math.abs(ang2 - ang1) * 180 / Math.PI % 180; if (between > 90) between = 180 - between;
                const q = CadTools.footOnLine(p, seg[0], seg[1]), f = CadTools.footOnLine(q, a, b), d = Math.hypot(q.x - f.x, q.y - f.y);
                if (between < 0.5) {
                    this.measureOverlay = { type: 'multi', lines: [{ a: seg[0], b: seg[1] }, { a, b }, { a: f, b: q, label: UM.length(d) }], pts: [f, q], ticks: true };
                    this.onMeasure && this.onMeasure({ title: 'Distance between parallel lines', main: UM.length(d), rows: [['Angle between', U.angle(between)], ['Line direction', U.angle(((ang1 * 180 / Math.PI) + 360) % 180)]] });
                    this.setPrompt('Parallel lines ' + UM.length(d) + ' apart. Tap the next first line.');
                } else {
                    this.measureOverlay = { type: 'multi', lines: [{ a: seg[0], b: seg[1] }, { a, b }, { a: f, b: q, label: UM.length(d) }], pts: [f, q], ticks: true };
                    this.onMeasure && this.onMeasure({ title: 'Angle between lines', main: U.angle(between), rows: [['Supplementary', U.angle(180 - between)], ['Perpendicular from tap', UM.length(d)]] });
                    this.setPrompt('Lines meet at ' + U.angle(between) + '. Tap the next first line.');
                }
                return;
            }
            const f = CadTools.footOnLine(p, a, b), d = Math.hypot(p.x - f.x, p.y - f.y);
            const onSeg = CadTools.distToSeg(f, a, b) < 1e-9 * Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
            this.measureOverlay = { type: 'multi', lines: [{ a, b }, { a: f, b: p, label: UM.length(d) }], pts: [f, p], ticks: true, ext: onSeg ? null : [a, b, f] };
            this.onMeasure && this.onMeasure({ title: 'Perpendicular distance', main: UM.length(d), rows: [['Foot of perpendicular', U.length(f.x) + ', ' + U.length(f.y)], ['Foot lies on the line', onSeg ? 'yes' : 'no (on its extension)']] });
            this.setPrompt('Perpendicular ' + UM.length(d) + '. Tap the next first line.');
        }

        entityLength(ent) {
            switch (ent.type) {
                case 'LINE': return Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1);
                case 'CIRCLE': return 2 * Math.PI * ent.r;
                case 'ARC': return ent.r * Core.arcSweep(ent.startAngle, ent.endAngle) * Math.PI / 180;
                case 'TEXT': case 'MTEXT': case 'INSERT': case 'HATCH': case 'POINT': case 'DIMENSION': return null;
            }
            let L = 0, any = false;
            for (const pl of this.engine.entityPolylines(ent)) { any = true; for (let i = 1; i < pl.length; i++) L += Math.hypot(pl[i].x - pl[i - 1].x, pl[i].y - pl[i - 1].y); }
            return any ? L : null;
        }

        t_MEASURE_LENGTH(p, meta) {
            const ent = this.engine.findEntityAt(meta.screenX, meta.screenY);
            const L = ent ? this.entityLength(ent) : null;
            if (L === null) { this.setPrompt('Length: tap a line, arc, circle, polyline, ellipse or spline.'); return; }
            if (this.params.picked.includes(ent)) { this.setPrompt('Already counted. Tap another object.'); return; }
            this.params.picked.push(ent); this.params.total += L; this.params.count++;
            this.engine.selectedEntities.add(ent.id);
            this.measureOverlay = { type: 'multi', lines: [], pts: [], label: UM.length(L), labelAt: p };
            const names = { LINE: 'Line', ARC: 'Arc', CIRCLE: 'Circle (circumference)', LWPOLYLINE: 'Polyline', SPLINE: 'Spline', ELLIPSE: 'Ellipse' };
            this.onMeasure && this.onMeasure({ title: names[ent.type] || ent.type, main: UM.length(L), rows: [['Total of ' + this.params.count + ' object(s)', UM.length(this.params.total)], ['Layer', ent.layer || '0']] });
            this.setPrompt('Length ' + UM.length(L) + ' · total ' + UM.length(this.params.total) + ' (' + this.params.count + '). Tap more objects.');
        }

        t_MEASURE_RADIUS(p, meta) {
            const ent = this.pickEntity(meta, ['CIRCLE', 'ARC']);
            if (!ent) { this.setPrompt('Radius: tap a circle or arc.'); return; }
            const c = { x: ent.cx, y: ent.cy }, r = ent.r;
            const ang = Math.atan2(p.y - c.y, p.x - c.x), edge = { x: c.x + Math.cos(ang) * r, y: c.y + Math.sin(ang) * r };
            this.measureOverlay = { type: 'multi', lines: [{ a: c, b: edge, label: 'R ' + UM.length(r) }], pts: [c], circle: { c, r } };
            const rows = [['Diameter', UM.length(r * 2)], ['Centre', U.length(c.x) + ', ' + U.length(c.y)]];
            if (ent.type === 'ARC') {
                const sw = Core.arcSweep(ent.startAngle, ent.endAngle);
                rows.push(['Arc length', UM.length(r * sw * Math.PI / 180)], ['Included angle', U.angle(sw)], ['Chord', UM.length(2 * r * Math.sin(sw * Math.PI / 360))]);
            } else rows.push(['Circumference', UM.length(2 * Math.PI * r)], ['Area', UM.area(Math.PI * r * r)]);
            this.onMeasure && this.onMeasure({ title: ent.type === 'ARC' ? 'Arc' : 'Circle', main: 'R ' + UM.length(r), rows });
            this.setPrompt('Radius ' + UM.length(r) + ', diameter ' + UM.length(2 * r) + '. Tap another circle or arc.');
        }

        // ── Continue / Baseline dimensions (DIMCONTINUE / DIMBASELINE) ───
        t_DIM_CONTINUE(p, meta) { this.dimChain(p, meta, false); }
        t_DIM_BASELINE(p, meta) { this.dimChain(p, meta, true); }
        dimChain(p, meta, baseline) {
            if (!this.lastDim || !this.drawing.entities.includes(this.lastDim)) {
                const ent = this.pickEntity(meta, ['DIMENSION']);
                if (!ent || ent.lx1 === undefined || (ent.dimType !== 0 && ent.dimType !== 1 && ent.dimType !== undefined)) { this.setPrompt('Tap a linear or aligned dimension first.'); return; }
                this.lastDim = ent; this.baseDim = ent;
                this.setPrompt((baseline ? 'Baseline' : 'Continue') + ': tap the next point to dimension.'); this.emitContext();
                return;
            }
            const L = this.lastDim;
            const ux0 = L.lx2 - L.lx1, uy0 = L.ly2 - L.ly1, ul = Math.hypot(ux0, uy0) || 1, ux = ux0 / ul, uy = uy0 / ul;
            const origin = baseline ? { x: L.x1, y: L.y1 } : { x: L.x2, y: L.y2 };
            const proj = (q, ox, oy) => { const t = (q.x - ox) * ux + (q.y - oy) * uy; return { x: ox + ux * t, y: oy + uy * t }; };
            let ox = L.lx1, oy = L.ly1;
            if (baseline) {
                // next dimension line one step further away from the measured points
                const f = proj({ x: L.x1, y: L.y1 }, L.lx1, L.ly1);
                let nx = f.x - L.x1, ny = f.y - L.y1; const nl = Math.hypot(nx, ny);
                if (nl > 1e-9) { nx /= nl; ny /= nl; } else { nx = -uy; ny = ux; }
                const step = (L.textHeight || this.dimTextHeight()) * 2.2;
                ox += nx * step; oy += ny * step;
            }
            const l1 = proj(origin, ox, oy), l2 = proj(p, ox, oy);
            if (Math.hypot(l2.x - l1.x, l2.y - l1.y) < 1e-9) { this.setPrompt('That point lines up with the last one – tap another point.'); return; }
            const d = { x1: origin.x, y1: origin.y, x2: p.x, y2: p.y, lx1: l1.x, ly1: l1.y, lx2: l2.x, ly2: l2.y, dimType: L.dimType || 0, textHeight: L.textHeight || this.dimTextHeight(), text: '' };
            const de = this.newEntity('DIMENSION', d); this.addEntity(de);
            this.lastDim = de;
            this.setPrompt(U.length(Math.hypot(l2.x - l1.x, l2.y - l1.y)) + ' added. Tap the next point.');
        }

        t_MEASURE_ANGLE(p) {
            this.pts.push(p);
            if (this.pts.length === 1) { this.measureOverlay = null; this.setPrompt('Angle: tap a point on the first side.'); return; }
            if (this.pts.length === 2) { this.setPrompt('Angle: tap a point on the second side.'); return; }
            const [v, a, b] = this.pts;
            const a1 = Math.atan2(a.y - v.y, a.x - v.x) * 180 / Math.PI, a2 = Math.atan2(b.y - v.y, b.x - v.x) * 180 / Math.PI;
            let ang = Math.abs(a2 - a1) % 360; if (ang > 180) ang = 360 - ang;
            this.measureOverlay = { type: 'area', pts: [a, v, b], label: U.angle(ang) };
            if (this.onMeasure) this.onMeasure({ title: 'Angle', main: U.angle(ang), rows: [['Reflex', U.angle(360 - ang)], ['Side 1', U.length(Math.hypot(a.x - v.x, a.y - v.y))], ['Side 2', U.length(Math.hypot(b.x - v.x, b.y - v.y))]] });
            this.setPrompt(`Angle ${U.angle(ang)}. Tap a new vertex.`);
            this.pts = [];
        }

        // ── Clipboard (works across drawings) ───────────────────────────
        copyToClipboard() {
            const sel = this.selected();
            if (!sel.length) { UI.toast('Select objects first'); return; }
            let b = null;
            sel.forEach(e => { const bb = this.engine.getEntityBBox(e); if (bb && !bb.infinite) b = b ? { minX: Math.min(b.minX, bb.minX), minY: Math.min(b.minY, bb.minY) } : { minX: bb.minX, minY: bb.minY }; });
            const blocks = {}, layers = {};
            const addBlock = (n, depth) => { if (!n || blocks[n] || depth > 20) return; const bl = this.drawing.blocks[n]; if (!bl) return; blocks[n] = bl; bl.entities.forEach(e => { addBlock(e.type === 'INSERT' ? e.name : e.block, depth + 1); layers[e.layer] = this.drawing.layers[e.layer]; }); };
            sel.forEach(e => { layers[e.layer] = this.drawing.layers[e.layer]; addBlock(e.type === 'INSERT' ? e.name : e.block, 0); });
            const data = JSON.stringify({ base: b || { minX: 0, minY: 0 }, entities: sel, blocks, layers }, (k, v) => (k === '_wrap' ? undefined : v));
            try { localStorage.setItem('fc.clipboard', data); }
            catch (e) { UI.toast('Selection is too large for the clipboard', 'error'); return; }
            UI.toast(`Copied ${sel.length} object(s) – use Paste in this or another drawing`, 'ok');
        }

        static readClipboard() { try { return JSON.parse(localStorage.getItem('fc.clipboard') || 'null'); } catch (e) { return null; } }

        t_PASTE(p) {
            const clip = this.params.clip, d = this.drawing;
            for (const n in clip.blocks) if (!d.blocks[n]) d.blocks[n] = JSON.parse(JSON.stringify(clip.blocks[n]));
            for (const n in clip.layers) if (clip.layers[n] && !d.layers[n]) d.layers[n] = Object.assign({}, clip.layers[n]);
            const m = M.translate(p.x - clip.base.minX, p.y - clip.base.minY);
            this.engine.selectedEntities.clear();
            for (const e of clip.entities) {
                const c = Core.cloneEntity(e);
                delete c.space; if (this.engine.space !== 'model') c.space = this.engine.space;
                Core.transformEntity(c, m);
                if (c.type === 'SPLINE') c.renderPoints = Core.splineRenderPoints(c);
                d.entities.push(c); this.engine.selectedEntities.add(c.id);
            }
            this.saveState();
            this.setPrompt(`Pasted ${clip.entities.length} object(s). Tap to paste again, or Exit.`);
        }

        t_ID(p) {
            this.measureOverlay = { type: 'id', a: p };
            if (this.onMeasure) this.onMeasure({ title: 'Point', main: `X ${U.length(p.x)}`, rows: [['Y', U.length(p.y)], ['Snap', this.engine.activeSnapPoint ? this.engine.activeSnapPoint.type.toLowerCase() : 'none']] });
            this.setPrompt(`X ${U.length(p.x)}  Y ${U.length(p.y)}`);
        }

        t_INSERT(p) {
            const ins = this.newEntity('INSERT', { name: this.params.block, x: p.x, y: p.y, sx: this.params.scale * (this.params.flip ? -1 : 1), sy: this.params.scale, rotation: this.params.rot || 0, attribs: [] });
            const blk = this.drawing.blocks[this.params.block];
            // Turn attribute definitions into attributes with their default values
            const m = this.engine.insertCellMatrix(ins, blk, 0, 0);
            (blk.entities || []).filter(e => e.isAttdef).forEach(ad => {
                const a = Core.cloneEntity(ad); delete a.isAttdef; a.text = ad.defaultText || ad.tag || ''; Core.transformEntity(a, m); ins.attribs.push(a);
            });
            this.addEntity(ins);
            this.setPrompt(`Inserted “${ins.name}”. Tap to place another, or Exit.`);
        }

        /** Start placing a library symbol. */
        insertSymbol(sym) {
            const name = SymbolLibrary.ensureBlock(this.drawing, sym);
            this.pendingInsert = { block: name, scale: SymbolLibrary.unitScale(this.drawing, sym), rot: 0, flip: false, label: sym.name };
            this.setTool('INSERT');
        }

        t_BLOCK(p) {
            const name = this.params.blockName;
            const ents = this.work.map(e => { const c = JSON.parse(JSON.stringify(e)); delete c.space; return c; });
            this.drawing.blocks[name] = { name, baseX: p.x, baseY: p.y, flags: 0, entities: ents };
            if (this.params.replace) {
                const ids = new Set(this.work.map(e => e.id));
                const idx = this.drawing.entities.findIndex(e => ids.has(e.id));
                this.drawing.entities = this.drawing.entities.filter(e => !ids.has(e.id));
                const ins = this.newEntity('INSERT', { name, x: p.x, y: p.y, sx: 1, sy: 1, rotation: 0, attribs: [] });
                if (this.engine.space !== 'model') ins.space = this.engine.space;
                this.drawing.entities.splice(Math.max(0, idx), 0, ins);
            }
            this.engine.selectedEntities.clear();
            this.saveState();
            UI.toast(`Block “${name}” created (${ents.length} objects)`, 'ok');
            this.setTool('SELECT');
        }

        t_STRETCH(p) {
            if (this.state === 0) {
                this.pts.push(p);
                if (this.pts.length < 2) { this.setPrompt('Stretch: tap the opposite corner of the window.'); return; }
                const [a, b] = this.pts;
                this.params.win = { minX: Math.min(a.x, b.x), maxX: Math.max(a.x, b.x), minY: Math.min(a.y, b.y), maxY: Math.max(a.y, b.y) };
                const s1 = this.engine.worldToScreen(a.x, a.y), s2 = this.engine.worldToScreen(b.x, b.y);
                this.work = this.editable(this.engine.entitiesInRect({ x1: s2.x, y1: s1.y, x2: s1.x, y2: s2.y }, false));
                if (!this.work.length) { this.pts = []; this.setPrompt('Stretch: nothing in that window. Tap the first corner again.'); return; }
                this.engine.selectedEntities.clear(); this.work.forEach(e => this.engine.selectedEntities.add(e.id));
                this.pts = []; this.state = 1;
                this.setPrompt(`Stretch ${this.work.length} object(s): tap the base point.`);
                return;
            }
            if (this.state === 1) { this.params.base = p; this.state = 2; this.setPrompt('Stretch: tap the destination point.'); return; }
            const dx = p.x - this.params.base.x, dy = p.y - this.params.base.y;
            this.work.forEach(e => this.stretchEntity(e, this.params.win, dx, dy));
            this.engine.selectedEntities.clear();
            this.saveState();
            this.setPrompt('Stretched.');
            this.setTool('SELECT');
        }

        stretchEntity(e, w, dx, dy) {
            const inW = (x, y) => x >= w.minX && x <= w.maxX && y >= w.minY && y <= w.maxY;
            const mv = (o, kx, ky) => { if (inW(o[kx], o[ky])) { o[kx] += dx; o[ky] += dy; } };
            const b = this.engine.getEntityBBox(e);
            if (b && b.minX >= w.minX && b.maxX <= w.maxX && b.minY >= w.minY && b.maxY <= w.maxY) { Core.transformEntity(e, M.translate(dx, dy)); if (e.type === 'SPLINE') e.renderPoints = Core.splineRenderPoints(e); return; }
            switch (e.type) {
                case 'LINE': case 'XLINE': case 'RAY': mv(e, 'x1', 'y1'); mv(e, 'x2', 'y2'); break;
                case 'DIMENSION': case 'ALIGNED_DIM':
                    if (e.block) break;
                    { const in1 = inW(e.x1, e.y1), in2 = inW(e.x2, e.y2); mv(e, 'x1', 'y1'); mv(e, 'x2', 'y2');
                      if (e.lx1 !== undefined) { if (in1) { e.lx1 += dx; e.ly1 += dy; } if (in2) { e.lx2 += dx; e.ly2 += dy; } } }
                    break;
                case 'LWPOLYLINE': case 'LEADER': (e.points || []).forEach(q => mv(q, 'x', 'y')); break;
                case 'SPLINE': (e.fitPoints || []).forEach(q => mv(q, 'x', 'y')); (e.controlPoints || []).forEach(q => mv(q, 'x', 'y')); e.renderPoints = Core.splineRenderPoints(e); break;
                case 'SOLID': case 'WIPEOUT': (e.pts || []).forEach(q => mv(q, 'x', 'y')); break;
                case 'HATCH': (e.loops || []).forEach(l => l.forEach(q => mv(q, 'x', 'y'))); break;
                case 'CIRCLE': case 'ARC': case 'ELLIPSE': if (inW(e.cx, e.cy)) Core.transformEntity(e, M.translate(dx, dy)); break;
                case 'TEXT': case 'MTEXT': case 'INSERT': case 'POINT': if (inW(e.x, e.y)) Core.transformEntity(e, M.translate(dx, dy)); break;
            }
            this.engine.invalidate(e);
        }

        revcloudPoints(a, b) {
            const pts = [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }];
            if (Core.polygonArea(pts) < 0) pts.reverse();
            const arc = Math.max(this.niceSize(26), Math.min(Math.abs(b.x - a.x), Math.abs(b.y - a.y)) / 40);
            const out = [];
            for (let i = 0; i < 4; i++) {
                const p = pts[i], q = pts[(i + 1) % 4], L = Math.hypot(q.x - p.x, q.y - p.y), n = Math.max(1, Math.round(L / arc));
                for (let k = 0; k < n; k++) out.push({ x: p.x + (q.x - p.x) * k / n, y: p.y + (q.y - p.y) * k / n, b: 0.45 });
            }
            return out;
        }

        t_REVCLOUD(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Revision cloud: tap the opposite corner.'); return; }
            const a = this.pts[0];
            if (Math.abs(p.x - a.x) < 1e-9 || Math.abs(p.y - a.y) < 1e-9) return;
            this.addEntity(this.newEntity('LWPOLYLINE', { points: this.revcloudPoints(a, p), isClosed: true }));
            this.pts = [];
            this.setPrompt('Revision cloud added. Tap the next first corner.');
        }

        /** Pick or take a photo (resized to ≤1600 px JPEG). Resolves to {data, w, h} or null. */
        static pickPhoto() {
            return new Promise(resolve => {
                const inp = document.createElement('input');
                inp.type = 'file'; inp.accept = 'image/*'; inp.setAttribute('capture', 'environment');
                inp.style.display = 'none'; document.body.appendChild(inp);
                inp.onchange = () => {
                    const f = inp.files && inp.files[0]; inp.remove();
                    if (!f) { resolve(null); return; }
                    const url = URL.createObjectURL(f), img = new Image();
                    img.onload = () => {
                        const k = Math.min(1, 1600 / Math.max(img.naturalWidth, img.naturalHeight));
                        const c = document.createElement('canvas'); c.width = Math.round(img.naturalWidth * k); c.height = Math.round(img.naturalHeight * k);
                        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
                        URL.revokeObjectURL(url);
                        resolve({ data: c.toDataURL('image/jpeg', 0.82), w: c.width, h: c.height });
                    };
                    img.onerror = () => { URL.revokeObjectURL(url); resolve(null); };
                    img.src = url;
                };
                inp.click();
            });
        }

        renumberPhotos() { let n = 0; this.drawing.entities.forEach(e => { if (e.type === 'PHOTO') e.num = ++n; }); }

        async t_PHOTO(p) {
            const ph = await CadTools.pickPhoto();
            if (!ph) { this.setPrompt('Photo: no photo chosen. Tap a spot to try again.'); return; }
            const r = await UI.form({ title: 'Photo note', fields: [{ key: 'note', label: 'Note (optional)', type: 'textarea', value: '' }], okText: 'Add' });
            const id = Core.newId('photo');
            (this.drawing.photos || (this.drawing.photos = {}))[id] = ph;
            this.addEntity(this.newEntity('PHOTO', { x: p.x, y: p.y, photoId: id, note: r ? r.note : '', time: Date.now() }), true);
            this.renumberPhotos();
            this.saveState();
            this.setPrompt('Photo pinned. Double-tap a pin to view it. Tap another spot to add more.');
        }

        async viewPhoto(ent) {
            const ph = (this.drawing.photos || {})[ent.photoId];
            const r = await UI.dialog({
                title: `Photo ${ent.num || ''}`, wide: true,
                body: `${ph ? `<img src="${ph.data}" style="width:100%;border-radius:10px;display:block;margin-bottom:10px" alt="">` : '<div class="modal-text">Photo data is not available.</div>'}
                    <label class="field"><span class="field-label">Note</span><textarea id="ph-note" class="input" rows="2">${UI.esc(ent.note || '')}</textarea></label>
                    <div class="modal-text" style="margin-top:6px;font-size:12px">${ent.time ? new Date(ent.time).toLocaleString() : ''} · X ${U.length(ent.x)} · Y ${U.length(ent.y)}</div>`,
                buttons: [{ text: 'Delete', value: 'del', danger: true }, { text: 'Close', value: root => ({ note: root.querySelector('#ph-note').value }), primary: true }]
            });
            if (r === 'del') { this.removeEntity(ent); this.renumberPhotos(); this.engine.render(); return; }
            if (r && r.note !== (ent.note || '')) { ent.note = r.note; this.saveState(); }
        }

        t_SKETCH(p, meta) {
            const s = this.params.stroke || [];
            this.params.stroke = null;
            if (s.length < 2) { this.setPrompt('Sketch: drag (don’t tap) to draw.'); return; }
            s.push({ x: p.x, y: p.y });
            this.addEntity(this.newEntity('LWPOLYLINE', { points: s, isClosed: false }));
            this.setPrompt('Stroke added. Keep drawing, or Exit.');
        }

        // ── Align: two source/destination point pairs (move + rotate, optional scale) ──
        async t_ALIGN(p) {
            this.pts.push(p);
            const n = this.pts.length;
            if (n === 1) { this.setPrompt('Align: tap the 1st destination point.'); return; }
            if (n === 2) { this.setPrompt('Align: tap the 2nd source point.'); return; }
            if (n === 3) { this.setPrompt('Align: tap the 2nd destination point.'); return; }
            const [s1, d1, s2, d2] = this.pts;
            const a = Math.atan2(d2.y - d1.y, d2.x - d1.x) - Math.atan2(s2.y - s1.y, s2.x - s1.x);
            const ls = Math.hypot(s2.x - s1.x, s2.y - s1.y), ld = Math.hypot(d2.x - d1.x, d2.y - d1.y);
            let k = 1;
            if (ls > 0 && Math.abs(ld / ls - 1) > 1e-6) {
                const r = await UI.dialog({ title: 'Align', body: '<div class="modal-text">Scale the objects so the source points match the destination points?</div>', buttons: [{ text: 'No', value: 'no' }, { text: 'Scale to fit', value: 'yes', primary: true }] });
                if (r === 'yes') k = ld / ls;
            }
            let m = M.translate(d1.x, d1.y);
            m = M.mul(m, M.rotate(a)); m = M.mul(m, M.scale(k)); m = M.mul(m, M.translate(-s1.x, -s1.y));
            this.transformWork(m, false);
            this.setPrompt('Aligned.'); this.setTool('SELECT');
        }

        // ── Lengthen ──
        t_LENGTHEN(p, meta) {
            const ent = this.pickEntity(meta, ['LINE', 'ARC']);
            if (!ent) { this.setPrompt('Lengthen: tap a LINE or ARC near the end to change.'); return; }
            const mode = this.params.mode, v = this.params.v;
            if (ent.type === 'LINE') {
                const L = Math.hypot(ent.x2 - ent.x1, ent.y2 - ent.y1); if (!L) return;
                const nl = mode === 'total' ? v : mode === 'percent' ? L * v / 100 : L + v;
                if (nl <= 0) { this.setPrompt('Resulting length would be zero or negative.'); return; }
                const atStart = Math.hypot(p.x - ent.x1, p.y - ent.y1) < Math.hypot(p.x - ent.x2, p.y - ent.y2);
                const ux = (ent.x2 - ent.x1) / L, uy = (ent.y2 - ent.y1) / L;
                if (atStart) { ent.x1 = ent.x2 - ux * nl; ent.y1 = ent.y2 - uy * nl; } else { ent.x2 = ent.x1 + ux * nl; ent.y2 = ent.y1 + uy * nl; }
                this.saveState(); this.setPrompt(`Length now ${U.length(nl)}. Tap another object.`);
            } else {
                const sw = Core.arcSweep(ent.startAngle, ent.endAngle), L = ent.r * sw * Math.PI / 180;
                const nl = mode === 'total' ? v : mode === 'percent' ? L * v / 100 : L + v;
                const nsw = nl / ent.r * 180 / Math.PI;
                if (nsw <= 0 || nsw >= 360) { this.setPrompt('Arc length out of range.'); return; }
                const pa = Math.atan2(p.y - ent.cy, p.x - ent.cx) * 180 / Math.PI;
                const nearStart = Core.arcSweep(ent.startAngle, pa) < sw / 2;
                if (nearStart) ent.startAngle = ent.endAngle - nsw; else ent.endAngle = ent.startAngle + nsw;
                this.engine.invalidate(ent); this.saveState(); this.setPrompt(`Arc length now ${U.length(nl)}.`);
            }
        }

        // ── Divide / Measure along: points at equal parts or every distance ──
        async t_DIVIDE(p, meta) { await this.pointsAlong(meta, 'divide'); }
        async t_MEASURE_ALONG(p, meta) { await this.pointsAlong(meta, 'measure'); }

        async pointsAlong(meta, kind) {
            const ent = this.pickEntity(meta, ['LINE', 'ARC', 'CIRCLE', 'ELLIPSE', 'LWPOLYLINE', 'SPLINE']);
            if (!ent) { this.setPrompt('Tap a line, arc, circle, polyline or spline.'); return; }
            const path = this.engine.entityPolylines(ent)[0];
            const total = Core.polylineLength(path, false);
            const r = await UI.form({ title: kind === 'divide' ? 'Divide' : 'Measure along', message: 'Length ' + U.length(total), fields: [kind === 'divide' ? { key: 'v', label: 'Number of segments', type: 'number', value: this.lastDivide || 4 } : { key: 'v', label: 'Distance between points', type: 'number', value: this.lastMeasure || +this.niceSize(60).toPrecision(3) }] });
            if (!r || !(r.v > 0)) return;
            const stops = [];
            const closed = ent.type === 'CIRCLE' || (ent.type === 'LWPOLYLINE' && ent.isClosed) || (ent.type === 'ELLIPSE' && Core.isFullEllipse(ent));
            if (kind === 'divide') { const nseg = Math.max(2, Math.round(r.v)); this.lastDivide = nseg; for (let i = closed ? 0 : 1; i < nseg; i++) stops.push(total * i / nseg); }
            else { this.lastMeasure = r.v; for (let d = r.v; d < total - 1e-9; d += r.v) stops.push(d); }
            if (stops.length > 5000) { UI.toast('Too many points'); return; }
            let acc = 0, k = 0;
            for (let i = 0; i < path.length - 1 && k < stops.length; i++) {
                const a = path[i], b = path[i + 1], sl = Math.hypot(b.x - a.x, b.y - a.y);
                while (k < stops.length && stops[k] <= acc + sl) {
                    const t = sl ? (stops[k] - acc) / sl : 0;
                    this.drawing.entities.push(this.newEntity('POINT', { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t, layer: ent.layer }));
                    k++;
                }
                acc += sl;
            }
            if (!this.drawing.header.pdmode) this.drawing.header.pdmode = 3;
            this.saveState();
            this.setPrompt(`Placed ${k} points on the ${ent.type.toLowerCase()}.`);
        }

        /** Remove duplicate objects and zero-length lines (AutoCAD OVERKILL). */
        overkill(list) {
            const ents = list && list.length ? list : this.drawing.entities.filter(e => this.engine.inSpace(e));
            const seen = new Set(), remove = new Set();
            const key = e => JSON.stringify(e, (k, v) => (k === 'id' || k === 'handle' || k === '_wrap' || k === 'group') ? undefined : (typeof v === 'number' ? Math.round(v * 1e6) / 1e6 : v));
            for (const e of ents) {
                if (this.isLocked(e)) continue;
                if (e.type === 'LINE' && Math.hypot(e.x2 - e.x1, e.y2 - e.y1) < 1e-9) { remove.add(e.id); continue; }
                let k = key(e);
                if (e.type === 'LINE') { const r = Object.assign({}, e, { x1: e.x2, y1: e.y2, x2: e.x1, y2: e.y1 }); const k2 = key(r); if (seen.has(k2)) { remove.add(e.id); continue; } }
                if (seen.has(k)) remove.add(e.id); else seen.add(k);
            }
            if (!remove.size) { UI.toast('No duplicate objects found', 'ok'); return; }
            this.drawing.entities = this.drawing.entities.filter(e => !remove.has(e.id));
            this.engine.selectedEntities.clear();
            this.saveState(); this.notifySelection();
            UI.toast(`Removed ${remove.size} duplicate / zero-length object(s)`, 'ok');
        }

        // ── Arc length dimension ──
        t_ARCLEN_DIM(p, meta) {
            if (!this.params.arc) {
                const ent = this.pickEntity(meta, ['ARC', 'LWPOLYLINE']);
                let arc = null;
                if (ent && ent.type === 'ARC') arc = { cx: ent.cx, cy: ent.cy, r: ent.r, sa: ent.startAngle, ea: ent.endAngle };
                else if (ent) { // nearest bulged segment of a polyline
                    const pts = ent.points, n = ent.isClosed ? pts.length : pts.length - 1;
                    let best = null, bd = Infinity;
                    for (let i = 0; i < n; i++) {
                        const a = pts[i], b = pts[(i + 1) % pts.length]; if (!a.b) continue;
                        const ba = Core.bulgeArc(a, b, a.b); if (!ba) continue;
                        const d = Math.abs(Math.hypot(p.x - ba.cx, p.y - ba.cy) - ba.r);
                        if (d < bd) { bd = d; let s = ba.a1 * 180 / Math.PI, e = (ba.a1 + ba.sweep) * 180 / Math.PI; if (ba.sweep < 0) { const t = s; s = e; e = t; } best = { cx: ba.cx, cy: ba.cy, r: ba.r, sa: s, ea: e }; }
                    }
                    arc = best;
                }
                if (!arc) { this.setPrompt('Arc length: tap an ARC or a curved polyline segment.'); return; }
                this.params.arc = arc; this.setPrompt('Arc length: tap where to place the dimension (inside or outside the arc).');
                return;
            }
            const a = this.params.arc, r = Math.max(1e-9, Math.hypot(p.x - a.cx, p.y - a.cy));
            const len = a.r * Core.arcSweep(a.sa, a.ea) * Math.PI / 180;
            this.addEntity(this.newEntity('ARCLEN_DIM', { cx: a.cx, cy: a.cy, ro: a.r, radius: r, startAngle: a.sa, endAngle: a.ea, length: len, text: '⌒' + U.length(len).replace(/ \w+$/, ''), textHeight: this.dimTextHeight() }));
            this.params.arc = null;
            this.setPrompt(`Arc length ${U.length(len)}. Tap the next arc.`);
        }

        // ── Three-point angular dimension (vertex, two points, placement) ──
        t_ANGULAR3_DIM(p) {
            this.pts.push(p);
            const n = this.pts.length;
            if (n === 1) { this.setPrompt('Three-point angle: tap a point on the first side.'); return; }
            if (n === 2) { this.setPrompt('Three-point angle: tap a point on the second side.'); return; }
            if (n === 3) { this.setPrompt('Three-point angle: tap where to place the dimension arc.'); return; }
            const [v, a, b, q] = this.pts;
            let a1 = Math.atan2(a.y - v.y, a.x - v.x) * 180 / Math.PI, a2 = Math.atan2(b.y - v.y, b.x - v.x) * 180 / Math.PI;
            const aq = Math.atan2(q.y - v.y, q.x - v.x) * 180 / Math.PI;
            // use the sweep (inner or outer) that contains the placement point – like AutoCAD
            if (Core.arcSweep(a1, aq) > Core.arcSweep(a1, a2)) { const t = a1; a1 = a2; a2 = t; }
            const sweep = Core.arcSweep(a1, a2);
            this.addEntity(this.newEntity('ANGULAR_DIM', { cx: v.x, cy: v.y, radius: Math.hypot(q.x - v.x, q.y - v.y), startAngle: a1, endAngle: a1 + sweep, angle: sweep, text: U.angle(sweep), textHeight: this.dimTextHeight() }));
            this.pts = [];
            this.setPrompt(`Angle ${U.angle(sweep)}. Tap the next vertex.`);
        }

        /** Quantity take-off: collect rectangles around the details to measure (Model-space drawings). */
        t_TAKEOFF_AREA(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Take-off: tap the opposite corner.'); return; }
            const a = this.pts[0];
            const r = { minX: Math.min(a.x, p.x), minY: Math.min(a.y, p.y), maxX: Math.max(a.x, p.x), maxY: Math.max(a.y, p.y) };
            this.pts = [];
            (this.takeoffRects = this.takeoffRects || []).push(r);
            if (this.onTakeoffRect) this.onTakeoffRect(this.takeoffRects);
            this.setPrompt('Take-off: ' + this.takeoffRects.length + ' area(s) picked. Tap two corners for the next detail, or tap Done.');
        }

        /** Place the bar bending schedule table (top-left corner). */
        t_BBS_PLACE(p) {
            const cb = this.onBbsPlace; this.onBbsPlace = null; this.bbsPlaceSize = null;
            this.setTool('SELECT');
            if (cb) cb(p);
        }

        t_ZOOM_WINDOW(p) {
            if (!this.pts.length) { this.pts.push(p); this.setPrompt('Zoom window: tap the opposite corner.'); return; }
            const a = this.pts[0];
            this.engine.zoomToBox(Math.min(a.x, p.x), Math.min(a.y, p.y), Math.max(a.x, p.x), Math.max(a.y, p.y), 0.02);
            this.setTool('SELECT');
        }

        // ── Previews ─────────────────────────────────────────────────────
        drawPreview(engine, ctx) {
            const vm = engine.viewMatrix();
            const rc = { highlight: true, color: '#FFB224' };
            const show = (ent) => { engine.batch = { key: null, open: false }; engine.drawEntity(ent, vm, rc, null, 0); engine.flush(); };
            const W = (x, y) => engine.worldToScreen(x, y);
            // measurement overlay
            const mo = this.measureOverlay;
            if (mo) {
                ctx.strokeStyle = '#22D3EE'; ctx.fillStyle = 'rgba(34,211,238,0.15)'; ctx.lineWidth = 2;
                if (mo.type === 'dist') {
                    const a = W(mo.a.x, mo.a.y), b = W(mo.b.x, mo.b.y);
                    ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                    [a, b].forEach(q => { ctx.beginPath(); ctx.arc(q.x, q.y, 4, 0, Math.PI * 2); ctx.fillStyle = '#22D3EE'; ctx.fill(); });
                    this.label(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2 - 14, mo.label, '#22D3EE');
                } else if (mo.type === 'area') {
                    for (const ex of mo.extra || []) {
                        ctx.fillStyle = ex.neg ? 'rgba(229,72,77,0.18)' : 'rgba(34,211,238,0.10)';
                        ctx.beginPath(); ex.pts.forEach((q, i) => { const s = W(q.x, q.y); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }); ctx.closePath(); ctx.fill(); ctx.stroke();
                    }
                    ctx.fillStyle = mo.neg ? 'rgba(229,72,77,0.22)' : 'rgba(34,211,238,0.15)';
                    ctx.beginPath(); mo.pts.forEach((q, i) => { const s = W(q.x, q.y); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }); ctx.closePath();
                    ctx.fill(); ctx.stroke();
                    const c = mo.pts.reduce((s, q) => ({ x: s.x + q.x / mo.pts.length, y: s.y + q.y / mo.pts.length }), { x: 0, y: 0 });
                    const cs = W(c.x, c.y); this.label(ctx, cs.x, cs.y, mo.label, '#22D3EE');
                } else if (mo.type === 'multi') {
                    ctx.fillStyle = '#22D3EE';
                    if (mo.circle) { const c = W(mo.circle.c.x, mo.circle.c.y); ctx.beginPath(); ctx.arc(c.x, c.y, mo.circle.r * engine.zoom, 0, Math.PI * 2); ctx.stroke(); }
                    if (mo.ext) { const [ea, eb, ef] = mo.ext; const s1 = W(ea.x, ea.y), s2 = W(eb.x, eb.y), s3 = W(ef.x, ef.y); const near = Math.hypot(s1.x - s3.x, s1.y - s3.y) < Math.hypot(s2.x - s3.x, s2.y - s3.y) ? s1 : s2; ctx.setLineDash([5, 4]); ctx.beginPath(); ctx.moveTo(near.x, near.y); ctx.lineTo(s3.x, s3.y); ctx.stroke(); ctx.setLineDash([]); }
                    if (mo.path && mo.path.length > 1) { ctx.beginPath(); mo.path.forEach((q, i) => { const s = W(q.x, q.y); if (i) ctx.lineTo(s.x, s.y); else ctx.moveTo(s.x, s.y); }); ctx.stroke(); }
                    for (const ln of mo.lines || []) {
                        const a = W(ln.a.x, ln.a.y), b = W(ln.b.x, ln.b.y);
                        ctx.lineWidth = ln.label ? 2 : 3; ctx.strokeStyle = ln.label ? '#22D3EE' : 'rgba(34,211,238,0.55)';
                        ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke();
                        if (ln.label && mo.ticks) { const ang = Math.atan2(b.y - a.y, b.x - a.x) + Math.PI / 2; [b].forEach(q => { ctx.beginPath(); ctx.moveTo(q.x - Math.cos(ang) * 6, q.y - Math.sin(ang) * 6); ctx.lineTo(q.x + Math.cos(ang) * 6, q.y + Math.sin(ang) * 6); ctx.stroke(); }); }
                        if (ln.label) this.label(ctx, (a.x + b.x) / 2, (a.y + b.y) / 2 - 12, ln.label, '#22D3EE');
                    }
                    ctx.strokeStyle = '#22D3EE'; ctx.lineWidth = 2;
                    for (const q of mo.pts || []) { const s = W(q.x, q.y); ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, Math.PI * 2); ctx.fill(); }
                    if (mo.label && mo.labelAt) { const s = W(mo.labelAt.x, mo.labelAt.y); this.label(ctx, s.x, s.y - 18, mo.label, '#22D3EE'); }
                } else if (mo.type === 'id') {
                    const a = W(mo.a.x, mo.a.y); ctx.beginPath(); ctx.arc(a.x, a.y, 5, 0, Math.PI * 2); ctx.stroke();
                }
            }
            const t = this.currentTool;
            if (t === 'TAKEOFF_AREA' && this.takeoffRects) {
                ctx.lineWidth = 2; ctx.strokeStyle = '#3ECF8E'; ctx.fillStyle = 'rgba(62,207,142,0.10)';
                this.takeoffRects.forEach((r, i) => { const a = W(r.minX, r.maxY), b = W(r.maxX, r.minY); ctx.fillRect(a.x, a.y, b.x - a.x, b.y - a.y); ctx.strokeRect(a.x, a.y, b.x - a.x, b.y - a.y); this.label(ctx, a.x + 18, a.y + 14, String(i + 1), '#3ECF8E'); });
            }
            if (t === 'BBS_PLACE' && this.bbsPlaceSize && this.cursor) {
                const c = this.cursor, z = this.bbsPlaceSize, a = W(c.x, c.y), b2 = W(c.x + z.w, c.y - z.h);
                ctx.lineWidth = 1.5; ctx.strokeStyle = '#3ECF8E'; ctx.setLineDash([6, 4]); ctx.strokeRect(a.x, a.y, b2.x - a.x, b2.y - a.y); ctx.setLineDash([]);
                this.label(ctx, a.x + 60, a.y + 14, 'BBS table', '#3ECF8E');
            }
            if (t === 'SELECT' || this.picking) return;
            const pts = this.pts, cur = this.cursor;
            // placed points
            ctx.fillStyle = '#FFB224';
            for (const q of pts) { const s = W(q.x, q.y); ctx.fillRect(s.x - 3, s.y - 3, 6, 6); }
            if (!cur) return;
            const last = this.lastPt();
            const mk = (type, props) => Object.assign({ type, layer: this.activeLayer, color: null }, props);
            let ghost = null;
            switch (t) {
                case 'LINE': case 'MEASURE_DIST': case 'MEASURE_PATH': if (last) ghost = mk('LINE', { x1: last.x, y1: last.y, x2: cur.x, y2: cur.y }); break;
                case 'POLYLINE': case 'LEADER': case 'MEASURE_AREA': if (pts.length) ghost = mk('LWPOLYLINE', { points: pts.concat([cur]), isClosed: t === 'MEASURE_AREA' }); break;
                case 'SPLINE': if (pts.length) { const s = mk('SPLINE', { fitPoints: pts.concat([cur]) }); s.renderPoints = Core.splineRenderPoints(s); ghost = s; } break;
                case 'CIRCLE': if (pts.length) ghost = mk('CIRCLE', { cx: pts[0].x, cy: pts[0].y, r: Math.hypot(cur.x - pts[0].x, cur.y - pts[0].y) }); break;
                case 'ARC': if (pts.length === 1) ghost = mk('LINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y }); else if (pts.length === 2) { const a = this.arcFrom3(pts[0], pts[1], cur); if (a) ghost = mk('ARC', a); } break;
                case 'RECT': case 'ZOOM_WINDOW': case 'TAKEOFF_AREA': if (pts.length) { const a = pts[0]; ghost = mk('LWPOLYLINE', { points: [{ x: a.x, y: a.y }, { x: cur.x, y: a.y }, { x: cur.x, y: cur.y }, { x: a.x, y: cur.y }], isClosed: true }); } break;
                case 'ELLIPSE': if (pts.length === 1) ghost = mk('LINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y }); else if (pts.length === 2) { const e = this.ellipseFrom([pts[0], pts[1], cur]); if (e) ghost = mk('ELLIPSE', e); } break;
                case 'POLYGON': if (pts.length) ghost = mk('LWPOLYLINE', { points: this.polygonPoints(pts[0], cur), isClosed: true }); break;
                case 'XLINE': if (pts.length) ghost = mk('XLINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y }); break;
                case 'REVCLOUD': if (pts.length && Math.abs(cur.x - pts[0].x) > 1e-9 && Math.abs(cur.y - pts[0].y) > 1e-9) ghost = mk('LWPOLYLINE', { points: this.revcloudPoints(pts[0], cur), isClosed: true }); break;
                case 'STRETCH':
                    if (this.state === 0 && pts.length) { const a = pts[0]; ghost = mk('LWPOLYLINE', { points: [{ x: a.x, y: a.y }, { x: cur.x, y: a.y }, { x: cur.x, y: cur.y }, { x: a.x, y: cur.y }], isClosed: true }); }
                    else if (this.state === 2) { const b = this.params.base, s1 = W(b.x, b.y), s2 = W(cur.x, cur.y); ctx.setLineDash([5, 4]); ctx.strokeStyle = '#FFB224'; ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke(); ctx.setLineDash([]); }
                    break;
                case 'SKETCH': if (this.params.stroke && this.params.stroke.length > 1) ghost = mk('LWPOLYLINE', { points: this.params.stroke, isClosed: false }); break;
                case 'ALIGN': if (pts.length % 2 === 1) ghost = mk('LINE', { x1: pts[pts.length - 1].x, y1: pts[pts.length - 1].y, x2: cur.x, y2: cur.y }); break;
                case 'ANGULAR3_DIM':
                    if (pts.length === 1 || pts.length === 2) ghost = mk('LINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y });
                    else if (pts.length === 3) { const [v, a, b] = pts; let a1 = Math.atan2(a.y - v.y, a.x - v.x) * 180 / Math.PI, a2 = Math.atan2(b.y - v.y, b.x - v.x) * 180 / Math.PI; const aq = Math.atan2(cur.y - v.y, cur.x - v.x) * 180 / Math.PI; if (Core.arcSweep(a1, aq) > Core.arcSweep(a1, a2)) { const t = a1; a1 = a2; a2 = t; } const sw = Core.arcSweep(a1, a2); ghost = mk('ANGULAR_DIM', { cx: v.x, cy: v.y, radius: Math.hypot(cur.x - v.x, cur.y - v.y), startAngle: a1, endAngle: a1 + sw, text: U.angle(sw), textHeight: this.dimTextHeight() }); }
                    break;
                case 'ARCLEN_DIM': if (this.params.arc) { const a = this.params.arc; const len = a.r * Core.arcSweep(a.sa, a.ea) * Math.PI / 180; ghost = mk('ARCLEN_DIM', { cx: a.cx, cy: a.cy, ro: a.r, radius: Math.hypot(cur.x - a.cx, cur.y - a.cy), startAngle: a.sa, endAngle: a.ea, text: '⌒' + U.length(len).replace(/ \w+$/, ''), textHeight: this.dimTextHeight() }); } break;
                case 'MEASURE_ANGLE': if (pts.length === 1) ghost = mk('LINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y }); else if (pts.length === 2) ghost = mk('LWPOLYLINE', { points: [pts[1], pts[0], cur], isClosed: false }); break;
                case 'PASTE': if (this.params.clip) {
                    const clip = this.params.clip, mm = M.mul(vm, M.translate(cur.x - clip.base.minX, cur.y - clip.base.minY));
                    const saved = {}; for (const n in clip.blocks) if (!this.drawing.blocks[n]) { saved[n] = true; this.drawing.blocks[n] = clip.blocks[n]; }
                    engine.batch = { key: null, open: false }; let k = 0;
                    for (const e of clip.entities) { if (++k > 400) break; engine.drawEntity(e, mm, rc, null, 0); }
                    engine.flush();
                    for (const n in saved) delete this.drawing.blocks[n];
                } break;
                case 'INSERT': if (this.drawing.blocks[this.params.block]) ghost = mk('INSERT', { name: this.params.block, x: cur.x, y: cur.y, sx: this.params.scale * (this.params.flip ? -1 : 1), sy: this.params.scale, rotation: this.params.rot || 0, attribs: [] }); break;
                case 'DIMENSION': case 'ALIGNED_DIM':
                    if (pts.length === 1) ghost = mk('LINE', { x1: pts[0].x, y1: pts[0].y, x2: cur.x, y2: cur.y });
                    else if (pts.length === 2) ghost = mk('DIMENSION', this.dimFrom(pts[0], pts[1], cur, t === 'ALIGNED_DIM'));
                    break;
                case 'MOVE': case 'COPY': case 'ROTATE': case 'SCALE': case 'MIRROR':
                    if (this.state === 1 && this.params.base) {
                        const b = this.params.base;
                        let m;
                        if (t === 'MOVE' || t === 'COPY') m = M.translate(cur.x - b.x, cur.y - b.y);
                        else if (t === 'ROTATE') { const a = Math.atan2(cur.y - b.y, cur.x - b.x); m = M.mul(M.translate(b.x, b.y), M.mul(M.rotate(a), M.translate(-b.x, -b.y))); }
                        else if (t === 'SCALE') { const k = Math.max(1e-6, Math.hypot(cur.x - b.x, cur.y - b.y) / this.params.ref); m = M.mul(M.translate(b.x, b.y), M.mul(M.scale(k), M.translate(-b.x, -b.y))); }
                        else if (Math.hypot(cur.x - b.x, cur.y - b.y) > 1e-9) m = M.mirror(b, cur);
                        if (m) {
                            const mm = M.mul(vm, m);
                            engine.batch = { key: null, open: false };
                            let k = 0;
                            for (const e of this.work) { if (++k > 400) break; engine.drawEntity(e, mm, rc, null, 0); }
                            engine.flush();
                        }
                        const s1 = W(b.x, b.y), s2 = W(cur.x, cur.y);
                        ctx.setLineDash([5, 4]); ctx.strokeStyle = '#FFB224'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(s1.x, s1.y); ctx.lineTo(s2.x, s2.y); ctx.stroke(); ctx.setLineDash([]);
                        if (t === 'ROTATE') this.label(ctx, s2.x + 14, s2.y - 14, U.angle(((Math.atan2(cur.y - b.y, cur.x - b.x) * 180 / Math.PI) + 360) % 360), '#FFB224');
                        if (t === 'SCALE') this.label(ctx, s2.x + 14, s2.y - 14, '×' + (Math.hypot(cur.x - b.x, cur.y - b.y) / this.params.ref).toFixed(3), '#FFB224');
                    }
                    break;
            }
            if (ghost) show(ghost);
            // dynamic input tooltip
            if (this.polarHit !== null && this.polarHit !== undefined && last && !this.engine.activeSnapPoint) {
                // polar tracking guide line
                const a = this.polarHit * Math.PI / 180, s = W(last.x, last.y), far = (engine.width + engine.height) * 2;
                ctx.setLineDash([2, 5]); ctx.strokeStyle = '#30A46C'; ctx.lineWidth = 1;
                ctx.beginPath(); ctx.moveTo(s.x, s.y); ctx.lineTo(s.x + Math.cos(a) * far, s.y - Math.sin(a) * far); ctx.stroke(); ctx.setLineDash([]);
            }
            if (last && ['LINE', 'POLYLINE', 'MEASURE_DIST', 'MOVE', 'COPY', 'DIMENSION', 'ALIGNED_DIM', 'CIRCLE', 'RECT'].includes(t)) {
                const s = W(cur.x, cur.y);
                let txt;
                if (t === 'CIRCLE') txt = 'R ' + U.length(Math.hypot(cur.x - last.x, cur.y - last.y));
                else if (t === 'RECT') txt = `${U.length(Math.abs(cur.x - last.x))} × ${U.length(Math.abs(cur.y - last.y))}`;
                else txt = `${U.length(Math.hypot(cur.x - last.x, cur.y - last.y))}  ∠${U.angle(((Math.atan2(cur.y - last.y, cur.x - last.x) * 180 / Math.PI) + 360) % 360)}`;
                this.label(ctx, s.x + 16, s.y + 30, txt, '#FFB224');
            }
        }

        label(ctx, x, y, txt, color) {
            ctx.font = '600 12px system-ui, sans-serif';
            const w = ctx.measureText(txt).width + 12;
            ctx.fillStyle = 'rgba(17,19,24,0.88)';
            ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(x - w / 2, y - 11, w, 22, 6); else ctx.rect(x - w / 2, y - 11, w, 22); ctx.fill();
            ctx.fillStyle = color; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(txt, x, y + 0.5);
            ctx.textAlign = 'left'; ctx.textBaseline = 'alphabetic';
        }
    }

    CadTools.TOOL_NAMES = TOOL_NAMES;
    CadTools.UM = UM;
    global.CadTools = CadTools;
    if (typeof module !== 'undefined' && module.exports) module.exports = CadTools;
})(typeof window !== 'undefined' ? window : globalThis);
