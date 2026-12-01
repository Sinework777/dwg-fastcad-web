/**
 * DwgConvert – maps the DwgDatabase produced by LibreDWG (libredwg-web) to the
 * app's internal drawing model (see cad-core.js). Runs inside the DWG worker.
 * Note: LibreDWG reports angles in radians.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;
    const R2D = 180 / Math.PI;

    function colorOf(e) {
        if (typeof e.color === 'number' && e.color >= 0 && e.colorIndex !== 256 && e.colorIndex !== 0) return Core.rgbIntToHex(e.color);
        const ci = e.colorIndex;
        if (ci === undefined || ci === null || ci === 256) return null;
        if (ci === 0) return 'BYBLOCK';
        if (ci > 0 && ci < 256) return Core.aciToHex(ci);
        return null;
    }

    function ltOf(name) {
        if (!name) return null;
        const u = String(name).toUpperCase();
        if (u === 'BYLAYER') return null;
        return u;
    }

    function common(e, type) {
        const ent = { id: Core.newId(type), type, layer: e.layer || '0', color: colorOf(e), linetype: ltOf(e.lineType) };
        if (e.handle) ent.handle = e.handle;
        if (typeof e.lineweight === 'number' && e.lineweight >= 0 && e.lineweight < 300) ent.lineweight = e.lineweight / 100;
        if (typeof e.lineTypeScale === 'number' && e.lineTypeScale > 0 && e.lineTypeScale !== 1) ent.ltscale = e.lineTypeScale;
        if (e.thickness) ent.thick = e.thickness; // 3D: extrusion height
        return ent;
    }
    const Z = (p) => (p && p.z) || 0;

    const neg = e => e.extrusionDirection && e.extrusionDirection.z < 0;
    const P = p => ({ x: (p && p.x) || 0, y: (p && p.y) || 0 });

    function textFrom(tb, base) {
        const t = Object.assign(base, {});
        const h = tb.halign || 0, v = tb.valign || 0;
        const useSecond = (h !== 0 || v !== 0) && h !== 3 && h !== 5 && tb.endPoint;
        const p = useSecond ? tb.endPoint : tb.startPoint;
        Object.assign(t, {
            x: (p && p.x) || 0, y: (p && p.y) || 0, height: tb.textHeight || 2.5, rotation: (tb.rotation || 0) * R2D,
            widthFactor: tb.xScale || 1, halign: (h === 3 || h === 5) ? 0 : h, valign: v, text: Core.decodeSpecial(tb.text || '')
        });
        if (tb.styleName) t.style = tb.styleName;
        if ((h === 3 || h === 5) && tb.endPoint && tb.startPoint) {
            t.fitWidth = Math.hypot(tb.endPoint.x - tb.startPoint.x, tb.endPoint.y - tb.startPoint.y);
        }
        if (neg(tb)) { t.x = -t.x; t.rotation = 180 - t.rotation; }
        return t;
    }

    function hatchLoops(paths) {
        const loops = [];
        for (const bp of paths || []) {
            const loop = [];
            if (bp.vertices) {
                bp.vertices.forEach(v => { const p = { x: v.x, y: v.y }; if (v.bulge) p.b = v.bulge; loop.push(p); });
            } else if (bp.edges) {
                for (const ed of bp.edges) {
                    if (ed.type === 1) {
                        const last = loop[loop.length - 1];
                        if (!last || Math.hypot(last.x - ed.start.x, last.y - ed.start.y) > 1e-9) loop.push(P(ed.start));
                        loop.push(P(ed.end));
                    } else if (ed.type === 2) {
                        let pts = Core.arcPoints(ed.center.x, ed.center.y, ed.radius, ed.startAngle * R2D, ed.endAngle * R2D, 72);
                        if (ed.isCCW === false) pts = pts.map(p => ({ x: p.x, y: 2 * ed.center.y - p.y }));
                        pts.forEach(p => loop.push(p));
                    } else if (ed.type === 3) {
                        const rx = Math.hypot(ed.end.x, ed.end.y);
                        const ccw = ed.isCCW !== false;
                        let pts = Core.ellipsePoints({
                            cx: ed.center.x, cy: ed.center.y, rx, ry: rx * (ed.lengthOfMinorAxis || 1), rotation: Math.atan2(ed.end.y, ed.end.x) * R2D,
                            startParam: ccw ? ed.startAngle : -ed.endAngle, endParam: ccw ? ed.endAngle : -ed.startAngle
                        }, 72);
                        if (!ccw) pts = pts.reverse();
                        pts.forEach(p => loop.push(p));
                    } else if (ed.type === 4) {
                        const ctrl = (ed.controlPoints || []).map(P);
                        const w = (ed.controlPoints || []).map(c => c.weight || 1);
                        const pts = ctrl.length >= 2 ? Core.nurbsPoints(ctrl, ed.degree || 3, ed.knots, w, Math.max(16, ctrl.length * 6)) : (ed.fitDatum || []).map(P);
                        pts.forEach(p => loop.push(p));
                    }
                }
            }
            if (loop.length >= 2) loops.push(loop);
        }
        return loops;
    }

    function convert(e) {
        if (e.isVisible === false) return null;
        let ent;
        switch (e.type) {
            case 'LINE':
                ent = common(e, 'LINE');
                Object.assign(ent, { x1: e.startPoint.x, y1: e.startPoint.y, x2: e.endPoint.x, y2: e.endPoint.y });
                if (Z(e.startPoint) || Z(e.endPoint)) { ent.z1 = Z(e.startPoint); ent.z2 = Z(e.endPoint); }
                return ent;
            case 'CIRCLE':
                ent = common(e, 'CIRCLE');
                Object.assign(ent, { cx: e.center.x, cy: e.center.y, r: e.radius });
                if (Z(e.center)) ent.z = Z(e.center);
                if (neg(e)) ent.cx = -ent.cx;
                return ent;
            case 'ARC':
                ent = common(e, 'ARC');
                Object.assign(ent, { cx: e.center.x, cy: e.center.y, r: e.radius, startAngle: e.startAngle * R2D, endAngle: e.endAngle * R2D });
                if (Z(e.center)) ent.z = Z(e.center);
                if (neg(e)) { ent.cx = -ent.cx; const s = 180 - ent.endAngle, en = 180 - ent.startAngle; ent.startAngle = s; ent.endAngle = en; }
                return ent;
            case 'ELLIPSE': {
                ent = common(e, 'ELLIPSE');
                const m = e.majorAxisEndPoint, rx = Math.hypot(m.x, m.y);
                let sp = e.startAngle || 0, ep = e.endAngle === undefined ? Math.PI * 2 : e.endAngle;
                if (neg(e)) { const t = sp; sp = -ep; ep = -t; }
                Object.assign(ent, { cx: e.center.x, cy: e.center.y, rx, ry: rx * e.axisRatio, rotation: Math.atan2(m.y, m.x) * R2D, startParam: sp, endParam: ep });
                return ent;
            }
            case 'LWPOLYLINE': {
                ent = common(e, 'LWPOLYLINE');
                if (e.elevation) ent.elev = e.elevation;
                const flip = neg(e);
                ent.points = (e.vertices || []).map(v => { const p = { x: flip ? -v.x : v.x, y: v.y }; if (v.bulge) p.b = flip ? -v.bulge : v.bulge; return p; });
                ent.isClosed = !!(e.flag & 512);
                if (e.constantWidth) ent.width = e.constantWidth;
                return ent.points.length ? ent : null;
            }
            case 'POLYLINE2D': case 'POLYLINE3D': {
                ent = common(e, 'LWPOLYLINE');
                const flip = e.type === 'POLYLINE2D' && neg(e);
                ent.points = (e.vertices || []).filter(v => !(v.flag & 16)).map(v => { const p = { x: flip ? -v.x : v.x, y: v.y }; if (v.bulge) p.b = flip ? -v.bulge : v.bulge; if (e.type === 'POLYLINE3D' && v.z) p.z = v.z; return p; });
                if (e.type === 'POLYLINE2D' && e.elevation) ent.elev = e.elevation;
                ent.isClosed = !!(e.flag & 1);
                if (e.startWidth && e.startWidth === e.endWidth) ent.width = e.startWidth;
                return ent.points.length ? ent : null;
            }
            case 'SPLINE': {
                ent = common(e, 'SPLINE');
                Object.assign(ent, {
                    degree: e.degree || 3, controlPoints: (e.controlPoints || []).map(P), fitPoints: (e.fitPoints || []).map(P),
                    knots: e.knots || [], weights: e.weights && e.weights.length ? e.weights : undefined, flags: e.flag
                });
                return ent;
            }
            case 'TEXT':
                return textFrom(e, common(e, 'TEXT'));
            case 'MTEXT': {
                ent = common(e, 'MTEXT');
                let rot = (e.rotation || 0) * R2D;
                if (e.direction && (e.direction.x || e.direction.y)) rot = Math.atan2(e.direction.y, e.direction.x) * R2D;
                Object.assign(ent, {
                    x: e.insertionPoint.x, y: e.insertionPoint.y, height: e.textHeight || 2.5, width: e.rectWidth || 0,
                    attach: e.attachmentPoint || 1, rotation: rot, text: Core.stripMText(e.text || ''), lineSpacing: e.lineSpacing || 1
                });
                if (e.styleName) ent.style = e.styleName;
                if (Core.hasMTextFormat(e.text)) ent.rich = e.text;
                return ent;
            }
            case 'POINT':
                ent = common(e, 'POINT');
                Object.assign(ent, { x: e.position.x, y: e.position.y });
                if (Z(e.position)) ent.z = Z(e.position);
                return ent;
            case 'SOLID': case 'TRACE': {
                ent = common(e, 'SOLID');
                const c4 = e.corner4 || e.corner3;
                ent.pts = [P(e.corner1), P(e.corner2), P(c4), P(e.corner3)];
                if (neg(e)) ent.pts.forEach(p => { p.x = -p.x; });
                return ent;
            }
            case '3DFACE':
                ent = common(e, 'LWPOLYLINE');
                ent.points = [e.corner1, e.corner2, e.corner3, e.corner4 || e.corner3].map(c => { const p = P(c); if (Z(c)) p.z = Z(c); return p; });
                ent.isClosed = true; ent.face3d = true;
                return ent;
            case 'INSERT': {
                ent = common(e, 'INSERT');
                Object.assign(ent, {
                    name: e.name, x: e.insertionPoint.x, y: e.insertionPoint.y, sx: e.xScale === undefined ? 1 : e.xScale, sy: e.yScale === undefined ? 1 : e.yScale,
                    rotation: (e.rotation || 0) * R2D, cols: e.columnCount || 1, rows: e.rowCount || 1, colSpacing: e.columnSpacing || 0, rowSpacing: e.rowSpacing || 0
                });
                if (Z(e.insertionPoint)) ent.z = Z(e.insertionPoint);
                if (e.zScale && e.zScale !== 1) ent.sz = e.zScale;
                if (neg(e)) { ent.x = -ent.x; ent.rotation = -ent.rotation; ent.sx = -ent.sx; }
                ent.attribs = (e.attribs || []).filter(a => !(a.flags & 1) && a.isVisible !== false && a.text).map(a => {
                    const t = textFrom(a.text, common(a, 'TEXT'));
                    t.tag = a.tag;
                    return t;
                });
                return ent;
            }
            case 'DIMENSION': {
                ent = common(e, 'DIMENSION');
                const p1 = e.subDefinitionPoint1 || e.centerPoint || e.definitionPoint, p2 = e.subDefinitionPoint2 || e.definitionPoint;
                let txt = e.text || '';
                if (txt === '<>') txt = '';
                Object.assign(ent, {
                    block: e.name || null, dimType: (e.dimensionType || 0) & 7, measurement: e.measurement,
                    defX: e.definitionPoint.x, defY: e.definitionPoint.y, tx: e.textPoint ? e.textPoint.x : 0, ty: e.textPoint ? e.textPoint.y : 0,
                    x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y, rotation: (e.rotationAngle || 0) * R2D, text: Core.stripMText(txt)
                });
                return ent;
            }
            case 'LEADER':
                ent = common(e, 'LEADER');
                ent.points = (e.vertices || []).map(P); ent.arrow = e.isArrowheadEnabled !== false; ent.text = '';
                return ent.points.length >= 2 ? ent : null;
            case 'MULTILEADER': {
                const out = [];
                for (const sec of e.leaderSections || []) {
                    for (const ll of sec.leaderLines || []) {
                        const pts = (ll.vertices || []).map(P);
                        if (sec.lastLeaderLinePoint) pts.push(P(sec.lastLeaderLinePoint));
                        if (pts.length >= 2) { const l = common(e, 'LEADER'); l.points = pts; l.arrow = true; l.text = ''; out.push(l); }
                    }
                }
                if (e.textContent && e.textAnchor) {
                    const t = common(e, 'MTEXT');
                    Object.assign(t, { x: e.textAnchor.x, y: e.textAnchor.y, height: e.textHeight || 2.5, width: e.textWidth || 0, attach: e.textAttachmentPoint || 1, rotation: (e.textRotation || 0) * R2D, text: Core.stripMText(e.textContent) });
                    if (typeof e.textColor === 'number' && e.textColor >= 0 && e.textColor < 0xFFFFFF && t.color === null) { /* keep ByLayer */ }
                    out.push(t);
                }
                return out;
            }
            case 'XLINE': case 'RAY':
                ent = common(e, e.type);
                Object.assign(ent, { x1: e.firstPoint.x, y1: e.firstPoint.y, x2: e.firstPoint.x + e.unitDirection.x, y2: e.firstPoint.y + e.unitDirection.y });
                return ent;
            case 'HATCH': {
                ent = common(e, 'HATCH');
                ent.loops = hatchLoops(e.boundaryPaths);
                if (!ent.loops.length) return null;
                if (neg(e)) ent.loops.forEach(l => l.forEach(p => { p.x = -p.x; if (p.b) p.b = -p.b; }));
                ent.solid = e.solidFill === 1;
                ent.pattern = e.patternName || '';
                ent.patternAngle = (e.patternAngle || 0) * R2D;
                ent.patternScale = e.patternScale || 1;
                if (e.definitionLines && e.definitionLines.length) {
                    ent.patternLines = e.definitionLines.map(d => ({
                        angle: (d.angle || 0) * R2D, bx: d.base ? d.base.x : 0, by: d.base ? d.base.y : 0, ox: d.offset ? d.offset.x : 0, oy: d.offset ? d.offset.y : 0,
                        dashes: d.dashLengths || []
                    }));
                }
                return ent;
            }
            case 'WIPEOUT': case 'IMAGE': {
                const ins = e.position, u = e.uPixel, v = e.vPixel, w = (e.imageSize && e.imageSize.x) || 1, h = (e.imageSize && e.imageSize.y) || 1;
                const map = (px, py) => ({ x: ins.x + u.x * (px + 0.5) + v.x * (h - 0.5 - py), y: ins.y + u.y * (px + 0.5) + v.y * (h - 0.5 - py) });
                const clip = e.clippingBoundaryPath || [];
                let poly;
                if (e.type === 'WIPEOUT' && clip.length > 2) poly = clip.map(p => map(p.x, p.y));
                else if (e.type === 'WIPEOUT' && clip.length === 2) poly = [map(clip[0].x, clip[0].y), map(clip[1].x, clip[0].y), map(clip[1].x, clip[1].y), map(clip[0].x, clip[1].y)];
                else poly = [P(ins), { x: ins.x + u.x * w, y: ins.y + u.y * w }, { x: ins.x + u.x * w + v.x * h, y: ins.y + u.y * w + v.y * h }, { x: ins.x + v.x * h, y: ins.y + v.y * h }];
                if (e.type === 'WIPEOUT') { ent = common(e, 'WIPEOUT'); ent.pts = poly; }
                else { ent = common(e, 'IMAGE'); ent.pts = poly; ent.pxW = w; ent.pxH = h; ent.file = IMAGEDEFS[e.imageDefHandle] || ''; }
                return ent;
            }
            case 'OLE2FRAME': {
                const ul = e.leftUpPoint, lr = e.rightDownPoint;
                if (!ul || !lr) return null;
                ent = common(e, 'IMAGE');
                ent.pts = [{ x: ul.x, y: lr.y }, { x: lr.x, y: lr.y }, { x: lr.x, y: ul.y }, { x: ul.x, y: ul.y }];
                ent.file = ''; ent.ole = true;
                if (e.oleBytes && e.oleBytes.length) ent._oleBytes = e.oleBytes;
                return ent;
            }
            case 'VIEWPORT': {
                if (e.viewportId === 1 || (e.statusBitFlags & 131072)) return null;
                ent = common(e, 'VIEWPORT');
                Object.assign(ent, {
                    cx: e.viewportCenter.x, cy: e.viewportCenter.y, w: e.width, h: e.height,
                    viewX: e.displayCenter ? e.displayCenter.x : 0, viewY: e.displayCenter ? e.displayCenter.y : 0,
                    viewHeight: e.viewHeight || 1, twist: (e.viewTwistAngle || 0) * R2D, vpId: e.viewportId
                });
                if (e.targetPoint) { ent.viewX += e.targetPoint.x || 0; ent.viewY += e.targetPoint.y || 0; }
                if (!(Math.abs(ent.twist) <= 360)) ent.twist = 0;
                return ent;
            }
            case 'ACAD_TABLE': {
                // Tables carry a pre-drawn graphics block; keep the grid data as a fallback
                ent = common(e, 'INSERT');
                const dir = e.directionVector || { x: 1, y: 0 };
                Object.assign(ent, { name: e.name || '', x: e.startPoint.x, y: e.startPoint.y, sx: 1, sy: 1, rotation: Math.atan2(dir.y, dir.x) * R2D, attribs: [], isTable: true });
                ent._table = { rows: e.rowHeightArr || [], cols: e.columnWidthArr || [], cells: (e.cells || []).map(c => ({ t: Core.stripMText(c.text || c.attrText || ''), h: c.textHeight || 0 })) };
                return ent;
            }
            case 'MLINE': {
                ent = common(e, 'LWPOLYLINE');
                ent.points = (e.vertices || []).map(v => P(v.vertex));
                ent.isClosed = !!(e.flags & 2);
                return ent.points.length >= 2 ? ent : null;
            }
            default:
                return null;
        }
    }

    function tableGrid(t, tb) {
        const out = [], r = (t.rotation || 0) * Math.PI / 180, c = Math.cos(r), s = Math.sin(r);
        const P = (lx, ly) => ({ x: t.x + lx * c - ly * s, y: t.y + lx * s + ly * c });
        const W = tb.cols.reduce((a, b) => a + b, 0), H = tb.rows.reduce((a, b) => a + b, 0);
        const base = { layer: t.layer, color: t.color, linetype: null };
        const line = (a, b) => out.push(Object.assign({ id: Core.newId('line'), type: 'LINE', x1: a.x, y1: a.y, x2: b.x, y2: b.y }, base));
        let y = 0; for (let i = 0; i <= tb.rows.length; i++) { line(P(0, -y), P(W, -y)); y += tb.rows[i] || 0; }
        let x = 0; for (let j = 0; j <= tb.cols.length; j++) { line(P(x, 0), P(x, -H)); x += tb.cols[j] || 0; }
        let k = 0, yy = 0;
        for (let i = 0; i < tb.rows.length; i++) {
            let xx = 0;
            for (let j = 0; j < tb.cols.length; j++, k++) {
                const cell = tb.cells[k];
                if (cell && cell.t) {
                    const p = P(xx + tb.cols[j] / 2, -(yy + tb.rows[i] / 2));
                    out.push(Object.assign({ id: Core.newId('mtext'), type: 'MTEXT', x: p.x, y: p.y, height: cell.h || tb.rows[i] * 0.3, width: tb.cols[j] * 0.95, attach: 5, rotation: t.rotation || 0, text: cell.t }, base));
                }
                xx += tb.cols[j];
            }
            yy += tb.rows[i];
        }
        return out;
    }

    function convertList(list) {
        const out = [];
        for (const e of list || []) {
            if (!e || e.type === 'ATTRIB') continue;
            if (e.type === 'ATTDEF') {
                // keep attribute definitions (hidden) so new block inserts get their attributes
                if (e.text && typeof e.text === 'object') {
                    try { const t = textFrom(e.text, common(e, 'TEXT')); t.isAttdef = true; t.tag = e.tag; t.defaultText = t.text; t.text = e.tag || ''; out.push(t); } catch (err) { /* ignore */ }
                }
                continue;
            }
            let r = null;
            try { r = convert(e); } catch (err) { r = null; }
            if (!r) continue;
            if (Array.isArray(r)) r.forEach(x => out.push(x)); else out.push(r);
        }
        return out;
    }

    let IMAGEDEFS = {};
    function toDrawing(db) {
        IMAGEDEFS = {};
        for (const o of (db.objects && db.objects.IMAGEDEF) || []) IMAGEDEFS[o.handle] = o.fileName;
        const d = Core.emptyDrawing();
        d.styles = {};
        const h = db.header || {};
        d.header.insunits = h.INSUNITS !== undefined ? h.INSUNITS : 0;
        d.header.ltscale = h.LTSCALE || 1;
        d.header.pdmode = h.PDMODE || 0;
        d.header.pdsize = h.PDSIZE || 0;
        d.header.dimscale = h.DIMSCALE || 1;
        d.header.textsize = h.TEXTSIZE || 2.5;
        if (h.EXTMIN) { d.header.extMinX = h.EXTMIN.x; d.header.extMinY = h.EXTMIN.y; }
        if (h.EXTMAX) { d.header.extMaxX = h.EXTMAX.x; d.header.extMaxY = h.EXTMAX.y; }

        const T = db.tables || {};
        for (const L of (T.LAYER && T.LAYER.entries) || []) {
            const ci = L.colorIndex;
            let color = (ci > 0 && ci < 256) ? Core.aciToHex(ci) : (typeof L.color === 'number' && L.color >= 0 ? Core.rgbIntToHex(L.color) : '#FFFFFF');
            if (ci < 0) color = Core.aciToHex(-ci);
            d.layers[L.name] = {
                name: L.name, color, visible: !L.off && !(ci < 0), frozen: !!L.frozen, locked: !!L.locked,
                linetype: L.lineType || 'CONTINUOUS', lineweight: L.lineweight >= 0 ? L.lineweight / 100 : null, plot: L.plotFlag !== 0
            };
        }
        for (const lt of (T.LTYPE && T.LTYPE.entries) || []) {
            const pattern = (lt.pattern || []).map(p => p.elementLength);
            d.linetypes[String(lt.name).toUpperCase()] = { name: lt.name, description: lt.description || '', pattern };
        }
        // saved view: the main *ACTIVE viewport (plan view only)
        {
            let best = null, bestA = -1;
            for (const vp of (T.VPORT && T.VPORT.entries) || []) {
                if (String(vp.name || '').toUpperCase() !== '*ACTIVE' || !(vp.viewHeight > 0) || !vp.center) continue;
                const dir = vp.viewDirectionFromTarget; if (dir && (Math.abs(dir.x || 0) > 1e-6 || Math.abs(dir.y || 0) > 1e-6)) continue;
                const ll = vp.lowerLeftCorner || { x: 0, y: 0 }, ur = vp.upperRightCorner || { x: 1, y: 1 };
                const a = (ur.x - ll.x) * (ur.y - ll.y);
                if (a > bestA) { bestA = a; best = vp; }
            }
            if (best) {
                const t = best.viewTarget || { x: 0, y: 0 };
                d.header.view = { cx: best.center.x + (t.x || 0), cy: best.center.y + (t.y || 0), h: best.viewHeight, aspect: best.aspectRatio || 0 };
            }
        }
        for (const st of (T.STYLE && T.STYLE.entries) || []) {
            d.styles[String(st.name).toUpperCase()] = { name: st.name, font: st.font, bigFont: st.bigFont || '', width: st.widthFactor || 1, height: st.fixedTextHeight || 0 };
        }
        let model = [], paper = [];
        const others = [];
        const layoutByBr = {};
        for (const L of (db.objects && db.objects.LAYOUT) || []) if (L.paperSpaceTableId) layoutByBr[L.paperSpaceTableId] = L;
        d.layouts = [];
        // The first viewport of every layout is the sheet itself (the paper space view), not a window on the model.
        // Only the current layout has it numbered 1; on the others it is the lowest number.
        const sheetView = br => {
            const vps = (br.entities || []).filter(x => x && x.type === 'VIEWPORT');
            if (!vps.length || vps.some(x => x.viewportId === 1)) return;
            let first = vps[0];
            for (const v of vps) if (v.viewportId > 0 && (!(first.viewportId > 0) || v.viewportId < first.viewportId)) first = v;
            first.viewportId = 1;
        };
        for (const br of (T.BLOCK_RECORD && T.BLOCK_RECORD.entries) || []) {
            const nm = br.name || '';
            const up = nm.toUpperCase();
            if (up === '*MODEL_SPACE') { model = convertList(br.entities); continue; }
            const lay = layoutByBr[br.handle];
            if (up.startsWith('*PAPER_SPACE')) sheetView(br);
            if (up === '*PAPER_SPACE') { paper = convertList(br.entities); d.layouts.push({ name: lay ? lay.layoutName : 'Layout', space: 'paper', tab: lay ? lay.tabOrder : 1 }); continue; }
            if (up.startsWith('*PAPER_SPACE')) {
                const sp = 'paper:' + nm, ents = convertList(br.entities);
                ents.forEach(e => { e.space = sp; others.push(e); });
                d.layouts.push({ name: lay ? lay.layoutName : nm, space: sp, tab: lay ? lay.tabOrder : 99 });
                continue;
            }
            d.blocks[nm] = { name: nm, baseX: br.basePoint ? br.basePoint.x : 0, baseY: br.basePoint ? br.basePoint.y : 0, flags: br.flags || 0, entities: convertList(br.entities) };
            if ((br.flags || 0) & 4) { d.blocks[nm].xref = true; d.blocks[nm].xrefPath = nm; }
        }
        if (!model.length && !paper.length && db.entities) {
            // Fallback: use the flat entity list
            model = convertList(db.entities.filter(e => !e.isInPaperSpace));
            paper = convertList(db.entities.filter(e => e.isInPaperSpace));
        }
        paper.forEach(e => { e.space = 'paper'; });
        // Tables whose graphics block is missing: rebuild grid lines and cell text
        const fixTables = list => {
            for (let i = 0; i < list.length; i++) {
                const t = list[i];
                if (!t._table) continue;
                const tb = t._table; delete t._table;
                if (t.name && d.blocks[t.name]) continue;
                const parts = tableGrid(t, tb);
                list.splice(i, 1, ...parts); i += parts.length - 1;
            }
        };
        fixTables(model); fixTables(paper); fixTables(others);
        for (const k in d.blocks) fixTables(d.blocks[k].entities);
        d.entities = model.concat(paper, others);
        d.layouts.sort((a, b) => a.tab - b.tab);
        const ensure = list => list.forEach(e => {
            if (e.layer && !d.layers[e.layer]) d.layers[e.layer] = { name: e.layer, color: '#FFFFFF', visible: true, frozen: false, locked: false, linetype: 'CONTINUOUS' };
        });
        ensure(d.entities);
        for (const k in d.blocks) ensure(d.blocks[k].entities);
        return d;
    }

    global.DwgConvert = { toDrawing };
})(typeof window !== 'undefined' ? window : globalThis);
