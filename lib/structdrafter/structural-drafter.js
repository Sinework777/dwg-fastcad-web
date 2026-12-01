"use strict";
var StructDrafter = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/bundle-entry.ts
  var bundle_entry_exports = {};
  __export(bundle_entry_exports, {
    CATEGORY_TEXT: () => CATEGORY_TEXT,
    DEFAULT_PARAMS: () => DEFAULT_PARAMS,
    DELTA_C_DEV: () => DELTA_C_DEV,
    Drawing: () => Drawing,
    EXPOSURES: () => EXPOSURES,
    EXPOSURE_TEXT: () => EXPOSURE_TEXT,
    FACTORS: () => FACTORS,
    FYK_RANGE: () => FYK_RANGE,
    GAMMA_I: () => GAMMA_I,
    IMPORTANCE_TEXT: () => IMPORTANCE_TEXT,
    PAPERS: () => PAPERS,
    PSI: () => PSI,
    SHEET_LAYERS: () => LAYERS,
    ZONE_AG: () => ZONE_AG,
    applyCodes: () => applyCodes,
    arcPoints: () => arcPoints,
    barCount: () => barCount,
    bendDims: () => bendDims,
    compose: () => compose,
    cuttingList: () => cuttingList,
    fromDwgDatabase: () => fromDwgDatabase,
    generate: () => generate,
    generateFromLayout: () => generateFromLayout,
    guessLayers: () => guessLayers,
    interpret: () => interpret,
    nominalCover: () => nominalCover,
    nuDLR: () => nuDLR,
    parseDxf: () => parseDxf,
    peakWindPressure: () => peakWindPressure,
    phiE: () => phiE,
    psi0of: () => psi0of,
    psi2of: () => psi2of,
    psiEof: () => psiEof,
    sampleArchitecturalDxf: () => sampleArchitecturalDxf,
    sampleCurvedDxf: () => sampleCurvedDxf,
    sampleSkewDxf: () => sampleSkewDxf,
    sampleUpperDxf: () => sampleUpperDxf,
    seismicity: () => seismicity,
    setSheetInfo: () => setSheetInfo,
    toDxf: () => toDxf,
    toPdf: () => toPdf,
    toSvg: () => toSvg,
    toZip: () => toZip
  });

  // src/core/arch.ts
  var PATTERNS = [
    ["upper", /upper.?(floor|outline|slab)|setback|penthouse/i],
    ["boundary", /property|plot|site.?(boundary|limit)/i],
    ["retaining", /retain/i],
    ["tank", /tank|reservoir|cistern/i],
    ["column", /col|pillar|pilar/i],
    ["grid", /grid|axis|axes|centre.?line|center.?line/i],
    ["stair", /stair|step/i],
    ["opening", /void|open|shaft|lift|elev|duct/i],
    ["slab", /slab|outline|boundary|floor.?edge/i],
    ["shearwall", /shear|core|rc.?wall|concrete.?wall/i],
    ["wall", /wall|hcb|block|masonry|partition/i]
  ];
  function guessLayers(layers) {
    const map = { grid: [], column: [], wall: [], shearwall: [], slab: [], stair: [], opening: [], retaining: [], tank: [], boundary: [], upper: [] };
    for (const l of layers) {
      const hit = PATTERNS.find(([, re]) => re.test(l));
      if (hit) map[hit[0]].push(l);
    }
    return map;
  }
  function cluster(values, tol) {
    const s = [...values].sort((a, b) => a - b);
    const out = [];
    let grp = [];
    for (const v of s) {
      if (grp.length && v - grp[grp.length - 1] > tol) {
        out.push(grp.reduce((a, b) => a + b, 0) / grp.length);
        grp = [];
      }
      grp.push(v);
    }
    if (grp.length) out.push(grp.reduce((a, b) => a + b, 0) / grp.length);
    return out;
  }
  function drawingExtent(doc) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const e of doc.entities) for (const p of e.pts) {
      if (p.x < x0) x0 = p.x;
      if (p.x > x1) x1 = p.x;
      if (p.y < y0) y0 = p.y;
      if (p.y > y1) y1 = p.y;
    }
    return x1 >= x0 ? { w: x1 - x0, h: y1 - y0 } : { w: 0, h: 0 };
  }
  var polyArea = (p) => Math.abs(p.reduce((a, q, i) => a + q.x * p[(i + 1) % p.length].y - p[(i + 1) % p.length].x * q.y, 0)) / 2;
  function pointInPoly(pt, poly) {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i], b = poly[j];
      if (a.y > pt.y !== b.y > pt.y && pt.x < (b.x - a.x) * (pt.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
    }
    return inside;
  }
  function interpret(doc, map, unit = "auto") {
    var _a, _b, _c, _d, _e;
    const warnings = [];
    let k = unit === "mm" ? 1 : unit === "cm" ? 10 : unit === "m" ? 1e3 : 0;
    if (!k) {
      k = (_a = { 4: 1, 5: 10, 6: 1e3, 1: 25.4, 2: 304.8 }[doc.insUnits]) != null ? _a : 0;
      if (!k) {
        const ext = drawingExtent(doc).w;
        k = ext < 500 ? 1e3 : ext < 2e4 && ext > 5e3 ? 1 : ext < 5e3 ? 10 : 1;
        warnings.push(`Drawing units not declared in the DXF; assumed ${k === 1e3 ? "metres" : k === 10 ? "centimetres" : "millimetres"}.`);
      }
    }
    const on = (role) => {
      const set = new Set(map[role]);
      return doc.entities.filter((e) => set.has(e.layer));
    };
    const rawSegs = (role) => on(role).flatMap((e) => {
      if (e.type !== "LINE" && e.type !== "POLYLINE") return [];
      const out = [];
      for (let i = 0; i + 1 < e.pts.length; i++) out.push({ a: e.pts[i], b: e.pts[i + 1] });
      if (e.closed && e.pts.length > 2) out.push({ a: e.pts[e.pts.length - 1], b: e.pts[0] });
      return out;
    });
    const deg = 180 / Math.PI, fold = (a) => ((a + 90) % 180 + 180) % 180 - 90;
    let R = (p) => ({ x: p.x * k, y: p.y * k }), Gm = (p) => p;
    let grid = "ortho", rotation = 0, skewAngle, polar, toReal;
    let xs = [], ys = [], ring = false, ringX = 0;
    const arcs = on("grid").filter((e) => {
      var _a2;
      return (e.type === "ARC" || e.type === "CIRCLE") && ((_a2 = e.r) != null ? _a2 : 0) * k > 1500;
    });
    if (arcs.length) {
      const med = (v) => [...v].sort((a, b) => a - b)[Math.floor(v.length / 2)];
      const c = { x: med(arcs.map((a) => a.pts[0].x)) * k, y: med(arcs.map((a) => a.pts[0].y)) * k };
      const okArcs = arcs.filter((a) => Math.hypot(a.pts[0].x * k - c.x, a.pts[0].y * k - c.y) < 100);
      if (okArcs.length < arcs.length) warnings.push(`${arcs.length - okArcs.length} grid arc(s) do not share the common centre and were ignored.`);
      const radii = cluster(okArcs.map((a) => {
        var _a2;
        return ((_a2 = a.r) != null ? _a2 : 0) * k;
      }), 50), Rout = radii[radii.length - 1];
      const angs = [];
      let stray = 0;
      for (const sg of rawSegs("grid")) {
        const a = R(sg.a), b = R(sg.b), len = Math.hypot(b.x - a.x, b.y - a.y);
        if (len < 1e3) continue;
        if (Math.abs((b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x)) / len > Math.max(100, 0.01 * Rout)) {
          stray++;
          continue;
        }
        const far = Math.hypot(a.x - c.x, a.y - c.y) > Math.hypot(b.x - c.x, b.y - c.y) ? a : b;
        angs.push((Math.atan2(far.y - c.y, far.x - c.x) * deg % 360 + 360) % 360);
      }
      if (stray) warnings.push(`${stray} grid line(s) do not pass through the centre of the arcs and were ignored.`);
      if (radii.length < 2 || angs.length < 2) throw new Error("A curved grid needs at least two arcs with the same centre and two radial lines on the grid layer.");
      const sorted = [...angs].sort((a, b) => a - b);
      let start = sorted[0], gap = sorted[0] + 360 - sorted[sorted.length - 1];
      for (let i = 1; i < sorted.length; i++) if (sorted[i] - sorted[i - 1] > gap) {
        gap = sorted[i] - sorted[i - 1];
        start = sorted[i];
      }
      const tolDeg = 50 / Rout * deg, rel = cluster(angs.map((a) => {
        const r = (a - start + 360) % 360;
        return r > 360 - 5 * tolDeg ? r - 360 : r;
      }), tolDeg);
      ring = rel.length >= 3 && 360 - (rel[rel.length - 1] - rel[0]) <= 1.3 * Math.max(...rel.slice(1).map((a, i) => a - rel[i]));
      if (ring) rel.push(rel[0] + 360);
      const sector = rel[rel.length - 1] - rel[0], bays = rel.slice(1).map((a, i) => a - rel[i]), maxBay = Math.max(...bays);
      if (rel.length < 2) throw new Error("A curved grid needs at least two radial lines on the grid layer.");
      const a0 = start + rel[0], mid = sector / 2, X1 = Rout * sector / deg;
      Gm = (p) => {
        const r = Math.hypot(p.x - c.x, p.y - c.y), t = ((Math.atan2(p.y - c.y, p.x - c.x) * deg - a0) % 360 + 360) % 360;
        const tt = mid + ((t - mid + 180) % 360 + 360) % 360 - 180;
        return { x: Rout * (sector - tt) / deg, y: Rout - r };
      };
      xs = rel.map((a) => Rout * (sector - (a - rel[0])) / deg).sort((p, q) => p - q);
      ys = radii.map((r) => Rout - r).sort((p, q) => p - q);
      const shrink = ring ? 1 - 600 / X1 : 1;
      ringX = ring ? X1 : 0;
      toReal = (p) => {
        const t = Math.PI / 2 + (X1 / 2 - p.x) / Rout * shrink, r = Math.max(200, Rout - p.y);
        return { x: r * Math.cos(t), y: r * Math.sin(t) };
      };
      grid = "polar";
      polar = { Rout, Rin: radii[0], sector };
      if (ring) warnings.push(`The curved grid closes into a full ring. It is designed with a movement joint on one radial axis (shown as axis 1 and axis ${rel.length}, drawn with a small gap): the building is cut there through slabs and beams, with a column on each side of the joint at every arc. Each pair of columns at the joint shares one pad or one pile cap, designed for both; strip footings follow the arcs and stop at the joint, and a raft runs through under it. Or put the joint where it suits the building by redrawing the grid as a sector. A slab outline is not used for a ring: every bay with four columns is taken as slab.`);
      warnings.push(`Curved grid: ${radii.length} arcs (radius ${(radii[0] / 1e3).toFixed(2)} to ${(Rout / 1e3).toFixed(2)} m) and ${rel.length} radial axes over ${sector.toFixed(1)} degrees. It is designed unrolled: lengths along the curved axes are taken on the outer arc, so inner bays are really shorter than designed (the safe side for members; footings on inner axes are closer together than designed). Plans are drawn in the true curved shape, with the outer arc at the top.`);
      warnings.push(`Beams on curved axes are sized for bending as straight spans and then checked for the torsion of a beam curved in plan (fixed ends, on the true radius); torsion links and bars are added where needed.${maxBay > 30 ? ` The widest bay turns ${maxBay.toFixed(1)} degrees: with so much curvature the bending moments also change, so check those beams by hand.` : ""} The 3D analysis runs on the unrolled grid, so its lateral results are approximate.`);
    } else {
      const gsegs = rawSegs("grid").map((sg) => ({ ang: fold(Math.atan2(sg.b.y - sg.a.y, sg.b.x - sg.a.x) * deg), len: Math.hypot(sg.b.x - sg.a.x, sg.b.y - sg.a.y) * k })).filter((g) => g.len >= 2e3);
      const diff = (a, b) => Math.abs(fold(a - b));
      const family = (list) => {
        if (!list.length) return null;
        const best = list.reduce((bst, g) => {
          const w = list.reduce((s2, o) => s2 + (diff(o.ang, g.ang) < 1 ? o.len : 0), 0);
          return w > bst.w ? { w, ang: g.ang } : bst;
        }, { w: 0, ang: 0 });
        const near = list.filter((g) => diff(g.ang, best.ang) < 1), tot = near.reduce((s2, g) => s2 + g.len, 0);
        return { ang: best.ang + near.reduce((s2, g) => s2 + fold(g.ang - best.ang) * g.len, 0) / tot, w: tot };
      };
      const f1 = family(gsegs), f22 = f1 ? family(gsegs.filter((g) => diff(g.ang, f1.ang) > 10)) : null;
      if (f1 && f22 && Math.abs(diff(f1.ang, f22.ang) - 90) > 0.3) {
        const [e1, e2] = Math.abs(f1.ang) <= Math.abs(f22.ang) ? [f1, f22] : [f22, f1];
        let al = ((e2.ang - e1.ang) % 180 + 180) % 180;
        rotation = e1.ang;
        skewAngle = al;
        al /= deg;
        const cr = Math.cos(-rotation / deg), sr = Math.sin(-rotation / deg), ct = Math.cos(al) / Math.sin(al), sn = Math.sin(al), cs = Math.cos(al);
        R = (p) => ({ x: (p.x * cr - p.y * sr) * k, y: (p.x * sr + p.y * cr) * k });
        Gm = (p) => ({ x: p.x - p.y * ct, y: p.y / sn });
        toReal = (p) => ({ x: p.x + p.y * cs, y: p.y * sn });
        grid = "skew";
        const stray = gsegs.filter((g) => diff(g.ang, f1.ang) > 1 && diff(g.ang, f22.ang) > 1).length;
        if (stray) warnings.push(`${stray} grid line(s) are not parallel to either of the two main directions and were ignored.`);
        warnings.push(`Skewed grid: the two sets of axes meet at ${skewAngle.toFixed(1)} degrees. It is designed unrolled, with true lengths along the axes; each slab panel is designed as a rectangle with the same sides, which carries more load than the real panel (the safe side). Plans are drawn in the true shape${Math.abs(rotation) > 0.05 ? `, turned ${rotation.toFixed(1)} degrees so that one set of axes is horizontal` : ""}. The 3D analysis runs on the unrolled grid, so its lateral results are approximate.`);
        if (Math.abs(skewAngle - 90) > 30) warnings.push(`The skew is ${Math.abs(skewAngle - 90).toFixed(0)} degrees off square, beyond the 30 degrees for which rectangular-panel design is acceptable: the slab corners and the obtuse-corner reactions need a finite element check.`);
        else warnings.push("Skew slabs: extra top and bottom bars across the two obtuse corners of every panel are scheduled (see the note on the slab plan), because the load heads for those corners. Hold the acute corners down: anchor the slab bars fully into the beams there.");
        warnings.push(`Slab and raft bars are drawn parallel to the two sets of axes, so they are not square to the supports they span between: the steel of solid slabs, flat slabs and rafts was increased by ${Math.round((1 / Math.sin(al) ** 2 - 1) * 100)} % in both directions for this. Ribs, precast units and beams run along the axes with their true lengths and need no increase; pad footings are square to the numbered axes.`);
      } else {
        const dirLayers = new Set(map.grid.length ? map.grid : map.column);
        let sx = 0, sy = 0;
        for (const e of doc.entities) if (dirLayers.has(e.layer) && (e.type === "LINE" || e.type === "POLYLINE")) for (let i = 0; i + 1 < e.pts.length; i++) {
          const dx = e.pts[i + 1].x - e.pts[i].x, dy = e.pts[i + 1].y - e.pts[i].y, len = Math.hypot(dx, dy), a4 = 4 * Math.atan2(dy, dx);
          sx += len * Math.cos(a4);
          sy += len * Math.sin(a4);
        }
        const rot = Math.atan2(sy, sx) / 4 * deg;
        if (Math.abs(rot) > 0.05) {
          rotation = rot;
          const cr = Math.cos(-rot / deg), sr = Math.sin(-rot / deg);
          R = (p) => ({ x: (p.x * cr - p.y * sr) * k, y: (p.x * sr + p.y * cr) * k });
          warnings.push(`The layout is drawn at ${rot.toFixed(1)} degrees to the page: it was turned so that the grid runs along X and Y. The structural drawings are in that turned position.`);
        }
      }
    }
    const S = (p) => Gm(R(p));
    const segsOf = (role) => rawSegs(role).map((sg) => ({ a: S(sg.a), b: S(sg.b) }));
    const closedRaw = (role) => on(role).filter((e) => e.type === "POLYLINE" && e.pts.length >= 3 && (e.closed || Math.hypot(e.pts[0].x - e.pts[e.pts.length - 1].x, e.pts[0].y - e.pts[e.pts.length - 1].y) * k < 1)).map((e) => e.pts);
    const closedPolys = (role) => closedRaw(role).map((p) => p.map(S));
    const rectOf = (raw) => {
      const p = raw.map(R);
      if (p.length > 3 && Math.hypot(p[0].x - p[p.length - 1].x, p[0].y - p[p.length - 1].y) < 1) p.pop();
      if (p.length < 4) return null;
      let e = { x: 1, y: 0 }, best = 0;
      p.forEach((q, i) => {
        const n3 = p[(i + 1) % p.length], l = Math.hypot(n3.x - q.x, n3.y - q.y);
        if (l > best) {
          best = l;
          e = { x: (n3.x - q.x) / l, y: (n3.y - q.y) / l };
        }
      });
      const u = p.map((q) => q.x * e.x + q.y * e.y), v = p.map((q) => -q.x * e.y + q.y * e.x);
      const u0 = Math.min(...u), u1 = Math.max(...u), v0 = Math.min(...v), v1 = Math.max(...v), L = u1 - u0, W = v1 - v0;
      if (polyArea(p) < 0.9 * L * W) return null;
      const um = (u0 + u1) / 2, vm = (v0 + v1) / 2;
      return { c: { x: um * e.x - vm * e.y, y: um * e.y + vm * e.x }, L, W, e };
    };
    if (grid !== "polar") {
      const gx = [], gy = [];
      for (const s of segsOf("grid")) {
        const dx = Math.abs(s.b.x - s.a.x), dy = Math.abs(s.b.y - s.a.y), len = Math.hypot(dx, dy);
        if (len < 2e3) continue;
        if (dx < len * 2e-3) gx.push((s.a.x + s.b.x) / 2);
        else if (dy < len * 2e-3) gy.push((s.a.y + s.b.y) / 2);
      }
      xs = cluster(gx, 50);
      ys = cluster(gy, 50);
    }
    let columns = [];
    for (const raw of closedRaw("column")) {
      const r = rectOf(raw);
      if (!r) continue;
      const g0 = Gm(r.c), g1 = Gm({ x: r.c.x + r.e.x * 100, y: r.c.y + r.e.y * 100 }), alongX = Math.abs(g1.x - g0.x) >= Math.abs(g1.y - g0.y);
      const b = alongX ? r.L : r.W, h = alongX ? r.W : r.L;
      if (b < 150 || h < 150 || b > 2e3 || h > 2e3) continue;
      columns.push({ x: g0.x, y: g0.y, b, h, raw: { x: raw.reduce((t, q) => t + q.x, 0) / raw.length * k, y: raw.reduce((t, q) => t + q.y, 0) / raw.length * k } });
    }
    for (const e of on("column")) if (e.type === "CIRCLE" && e.r) {
      const d = e.r * 2 * k;
      if (d >= 150 && d <= 2e3) columns.push({ ...S(e.pts[0]), b: d, h: d, raw: { x: e.pts[0].x * k, y: e.pts[0].y * k } });
    }
    if (ring) columns = columns.flatMap((c) => c.x < 150 ? [{ ...c, x: 0 }, { ...c, x: ringX }] : c.x > ringX - 150 ? [{ ...c, x: ringX }, { ...c, x: 0 }] : [c]);
    columns = columns.filter((c, i) => !columns.slice(0, i).some((o) => Math.hypot(o.x - c.x, o.y - c.y) < 50));
    let gridFromColumns = false;
    if (xs.length < 2 || ys.length < 2) {
      if (columns.length >= 4) {
        xs = cluster(columns.map((c) => c.x), 150);
        ys = cluster(columns.map((c) => c.y), 150);
        gridFromColumns = true;
        warnings.push("No grid lines found on the grid layer(s); axes were derived from column centres.");
      }
    }
    if (xs.length < 2 || ys.length < 2)
      throw new Error('Could not find a structural grid. Map the layer that holds the axis lines to "Grid" (or the column layer to "Columns") and try again.');
    const slabs = closedPolys("slab").sort((a, b) => polyArea(b) - polyArea(a));
    const outline = ring ? null : (_b = slabs[0]) != null ? _b : null;
    if (!outline && !ring) warnings.push("No closed slab outline found; the slab is taken as every grid bay that has a column at all four corners.");
    let openings = closedPolys("opening");
    const stairs = closedPolys("stair");
    const walls = segsOf("wall").filter((s) => Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y) > 300);
    const shearWalls = [];
    let angled = 0;
    for (const raw of closedRaw("shearwall")) {
      const r = rectOf(raw);
      if (!r || r.L < 4 * r.W || r.W < 100) {
        warnings.push("A shape on the shear wall layer is not a rectangle at least 4 times longer than thick and was ignored (draw each wall leg as its own closed rectangle).");
        continue;
      }
      const A2 = Gm({ x: r.c.x - r.e.x * r.L / 2, y: r.c.y - r.e.y * r.L / 2 }), B = Gm({ x: r.c.x + r.e.x * r.L / 2, y: r.c.y + r.e.y * r.L / 2 });
      const dx = Math.abs(A2.x - B.x), dy = Math.abs(A2.y - B.y);
      if (Math.min(dx, dy) > 0.1 * Math.max(dx, dy)) {
        const cx = (A2.x + B.x) / 2, cy = (A2.y + B.y) / 2, len = Math.hypot(dx, dy), th = Math.atan2(B.y - A2.y, B.x - A2.x), fold2 = (t) => Math.atan(Math.tan(t));
        if (dx >= dy) shearWalls.push({ x0: cx - len / 2, x1: cx + len / 2, y0: cy - r.W / 2, y1: cy + r.W / 2, angle: fold2(th) });
        else shearWalls.push({ x0: cx - r.W / 2, x1: cx + r.W / 2, y0: cy - len / 2, y1: cy + len / 2, angle: fold2(th - Math.PI / 2) });
        angled++;
        continue;
      }
      if (dx >= dy) {
        const y = (A2.y + B.y) / 2;
        shearWalls.push({ x0: Math.min(A2.x, B.x), x1: Math.max(A2.x, B.x), y0: y - r.W / 2, y1: y + r.W / 2 });
      } else {
        const x = (A2.x + B.x) / 2;
        shearWalls.push({ x0: x - r.W / 2, x1: x + r.W / 2, y0: Math.min(A2.y, B.y), y1: Math.max(A2.y, B.y) });
      }
    }
    const bb = (o) => ({ x0: Math.min(...o.map((q) => q.x)), x1: Math.max(...o.map((q) => q.x)), y0: Math.min(...o.map((q) => q.y)), y1: Math.max(...o.map((q) => q.y)) });
    const inWall = (o) => shearWalls.findIndex((w) => !w.angle && (o.x0 + o.x1) / 2 > w.x0 - 50 && (o.x0 + o.x1) / 2 < w.x1 + 50 && (o.y0 + o.y1) / 2 > w.y0 - 50 && (o.y0 + o.y1) / 2 < w.y1 + 50 && (w.x1 - w.x0) * (w.y1 - w.y0) > 1.5 * (o.x1 - o.x0) * (o.y1 - o.y0));
    const doors = openings.map(bb).filter((o) => inWall(o) >= 0);
    let cut = 0;
    for (const o of doors) {
      const i = inWall(o);
      if (i < 0) continue;
      const w = shearWalls[i], alongX = w.x1 - w.x0 >= w.y1 - w.y0;
      const parts = alongX ? [{ ...w, x1: o.x0 }, { ...w, x0: o.x1 }] : [{ ...w, y1: o.y0 }, { ...w, y0: o.y1 }];
      shearWalls.splice(i, 1, ...parts.filter((q) => Math.max(q.x1 - q.x0, q.y1 - q.y0) >= 600));
      cut++;
    }
    if (cut) {
      warnings.push(`${cut} opening(s) drawn inside a shear wall: each wall was cut into two at its opening, and the two parts are coupled by the beam over it.`);
      openings = openings.filter((o) => {
        const q = bb(o);
        return !doors.some((dq) => Math.abs(dq.x0 - q.x0) < 1 && Math.abs(dq.y0 - q.y0) < 1 && Math.abs(dq.x1 - q.x1) < 1);
      });
    }
    const wallOpenings = [...on("opening"), ...on("shearwall")].flatMap((e) => {
      var _a2;
      const mt = e.type === "TEXT" ? ((_a2 = e.text) != null ? _a2 : "").match(/^\s*(?:H\s*=?\s*)?(\d+(?:\.\d+)?)\s*(?:mm|m)?\s*$/i) : null;
      if (!mt) return [];
      const v = parseFloat(mt[1]), h = v < 10 ? v * 1e3 : v;
      return h >= 1500 && h <= 6e3 ? [{ ...S(e.pts[0]), h }] : [];
    });
    if (angled) warnings.push(`${angled} shear wall(s) stand at an angle to the grid. In the 3D analysis each resists in its own direction; it is designed for bending in its own plane like any other wall. Its footing is drawn along the nearer grid direction: turn it to follow the wall.`);
    const ox = xs[0], oy = ys[0];
    const T = (p) => ({ x: p.x - ox, y: p.y - oy });
    return {
      xs: xs.map((x) => x - ox),
      ys: ys.map((y) => y - oy),
      columns: columns.map((c) => ({ ...c, x: c.x - ox, y: c.y - oy })),
      outline: outline ? outline.map(T) : null,
      upperOutline: ((_c = map.upper) != null ? _c : []).length ? (_e = (_d = closedPolys("upper").sort((p, q) => polyArea(q) - polyArea(p))[0]) == null ? void 0 : _d.map(T)) != null ? _e : null : null,
      openings: openings.map((o) => o.map(T)),
      wallOpenings: wallOpenings.map((o) => ({ ...T(o), h: o.h })),
      stairs: stairs.map((o) => o.map(T)),
      walls: walls.map((w) => ({ a: T(w.a), b: T(w.b) })),
      boundary: segsOf("boundary").map((w) => ({ a: T(w.a), b: T(w.b) })),
      retaining: segsOf("retaining").filter((sg) => Math.hypot(sg.b.x - sg.a.x, sg.b.y - sg.a.y) > 500).map((w) => ({ a: T(w.a), b: T(w.b) })),
      tanks: closedPolys("tank").map((p) => ({ x0: Math.min(...p.map((q) => q.x)) - ox, x1: Math.max(...p.map((q) => q.x)) - ox, y0: Math.min(...p.map((q) => q.y)) - oy, y1: Math.max(...p.map((q) => q.y)) - oy })),
      shearWalls: shearWalls.map((w) => ({ ...w, x0: w.x0 - ox, y0: w.y0 - oy, x1: w.x1 - ox, y1: w.y1 - oy })),
      unitScale: k,
      grid,
      ring,
      skewAngle,
      polar,
      toReal: toReal && ((p) => toReal({ x: p.x + ox, y: p.y + oy })),
      toGrid: S,
      origin: { x: ox, y: oy },
      rotation,
      gridFromColumns,
      warnings
    };
  }
  function shiftGrid(a, dx, dy) {
    if (a.grid === "polar") return a;
    const move = (axes, d) => {
      const to = axes.map((v, i) => Math.min(Math.max(v + (d[i] || 0), i > 0 ? axes[i - 1] + 1e3 : -Infinity), i < axes.length - 1 ? axes[i + 1] - 1e3 : Infinity));
      for (let i = 1; i < to.length; i++) to[i] = Math.max(to[i], to[i - 1] + 1e3);
      const at = (v) => {
        const i = axes.findIndex((q) => Math.abs(q - v) <= 400);
        return i < 0 ? v : v + to[i] - axes[i];
      };
      return { to, at };
    };
    const X = move(a.xs, dx), Y = move(a.ys, dy), ox = X.to[0], oy = Y.to[0];
    const T = (p) => ({ x: X.at(p.x) - ox, y: Y.at(p.y) - oy }), S = (p) => ({ x: p.x - ox, y: p.y - oy });
    return {
      ...a,
      xs: X.to.map((v) => v - ox),
      ys: Y.to.map((v) => v - oy),
      columns: a.columns.map((c) => ({ ...c, ...T(c) })),
      outline: a.outline ? a.outline.map(T) : null,
      upperOutline: a.upperOutline ? a.upperOutline.map(T) : a.upperOutline,
      openings: a.openings.map((o) => o.map(T)),
      stairs: a.stairs.map((o) => o.map(T)),
      walls: a.walls.map((w) => ({ a: T(w.a), b: T(w.b) })),
      shearWalls: a.shearWalls.map((w) => {
        const c = { x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2 }, t = T(c), mx = t.x - c.x, my = t.y - c.y;
        return { ...w, x0: w.x0 + mx, x1: w.x1 + mx, y0: w.y0 + my, y1: w.y1 + my };
      }),
      boundary: a.boundary.map((w) => ({ a: S(w.a), b: S(w.b) })),
      retaining: a.retaining.map((w) => ({ a: S(w.a), b: S(w.b) })),
      tanks: a.tanks.map((t) => ({ x0: t.x0 - ox, x1: t.x1 - ox, y0: t.y0 - oy, y1: t.y1 - oy })),
      origin: { x: a.origin.x + ox, y: a.origin.y + oy },
      toReal: a.toReal && ((p) => a.toReal({ x: p.x + ox, y: p.y + oy }))
    };
  }
  function splitMixedGrid(doc, map) {
    const grid = new Set(map.grid), on = doc.entities.filter((e) => grid.has(e.layer));
    const arcs = on.filter((e) => e.type === "ARC" || e.type === "CIRCLE"), box = drawingExtent(doc);
    const size = Math.max(box.w, box.h);
    if (!(size > 0)) return null;
    const ends = (e) => [e.pts[0], e.pts[e.pts.length - 1]];
    const lines = on.filter((e) => (e.type === "LINE" || e.type === "POLYLINE") && Math.hypot(ends(e)[1].x - ends(e)[0].x, ends(e)[1].y - ends(e)[0].y) > 0.03 * size);
    const curved = [];
    for (const a of arcs) {
      const g = curved.find((c) => {
        var _a;
        return Math.hypot(c.arcs[0].pts[0].x - a.pts[0].x, c.arcs[0].pts[0].y - a.pts[0].y) < 0.01 * Math.max((_a = a.r) != null ? _a : 0, 1);
      });
      if (g) g.arcs.push(a);
      else curved.push({ arcs: [a], lines: [] });
    }
    const free = [];
    for (const l of lines) {
      const [p, q] = ends(l), len = Math.hypot(q.x - p.x, q.y - p.y);
      const g = curved.find((c) => {
        const o = c.arcs[0].pts[0], R = Math.max(...c.arcs.map((e) => {
          var _a;
          return (_a = e.r) != null ? _a : 0;
        }));
        return Math.abs((q.x - p.x) * (o.y - p.y) - (q.y - p.y) * (o.x - p.x)) / len <= 0.01 * R;
      });
      if (g) g.lines.push(l);
      else free.push(l);
    }
    const cross = (a, b) => {
      const [p, q] = ends(a), [r, t] = ends(b), d1 = { x: q.x - p.x, y: q.y - p.y }, d2 = { x: t.x - r.x, y: t.y - r.y }, den = d1.x * d2.y - d1.y * d2.x;
      if (Math.abs(den) < 1e-9 * Math.hypot(d1.x, d1.y) * Math.hypot(d2.x, d2.y)) return false;
      const u = ((r.x - p.x) * d2.y - (r.y - p.y) * d2.x) / den, v = ((r.x - p.x) * d1.y - (r.y - p.y) * d1.x) / den;
      return u > -0.05 && u < 1.05 && v > -0.05 && v < 1.05;
    };
    const group = free.map((_, i) => i), find = (i) => group[i] === i ? i : group[i] = find(group[i]);
    free.forEach((a, i) => free.forEach((b, j) => {
      if (j > i && cross(a, b)) group[find(i)] = find(j);
    }));
    const straight = [...new Set(free.map((_, i) => find(i)))].map((g) => free.filter((_, i) => find(i) === g)).filter((g) => {
      const dirs = g.map((e) => {
        const [p, q] = ends(e);
        return (Math.atan2(q.y - p.y, q.x - p.x) * 180 / Math.PI + 180) % 180;
      });
      return g.length >= 4 && dirs.some((d) => dirs.some((o) => {
        const df = Math.abs(d - o);
        return Math.min(df, 180 - df) > 30;
      }));
    });
    const parts = [...curved.filter((c) => c.arcs.length >= 2 && c.lines.length >= 2).map((c) => /* @__PURE__ */ new Set([...c.arcs, ...c.lines])), ...straight.map((g) => new Set(g))];
    if (parts.length < 2) return null;
    const gridEnts = /* @__PURE__ */ new Set([...arcs, ...lines]);
    return parts.map((mine) => ({ ...doc, entities: doc.entities.filter((e) => !gridEnts.has(e) || mine.has(e)) }));
  }

  // src/core/design/setback.ts
  function readSetback(model, P) {
    var _a, _b, _c;
    const full = Math.round(P.setbackStorey), txt = ((_a = P.setbackExtent) != null ? _a : "").trim();
    const drawn = model.upperOutline && model.upperOutline.length > 2 ? model.upperOutline : null;
    if (!full && !txt && !drawn) return null;
    const fail = (why) => {
      model.warnings.push(`The setback was ignored: ${why}`);
      return null;
    };
    if (full < 1 || full >= P.storeys) return fail(`the number of full-size floors must be between 1 and ${P.storeys - 1}.`);
    if (!txt && !drawn) return fail('enter the part the upper floors cover as axis ranges, for example "2-4/A-C", or draw their outline on an upper floor layer.');
    const mt = txt.toUpperCase().match(/^([A-Z0-9]+)\s*-\s*([A-Z0-9]+)\s*[\/,; ]\s*([A-Z0-9]+)\s*-\s*([A-Z0-9]+)$/);
    if (txt && !mt) return fail('write the part the upper floors cover as axis ranges, for example "2-4/A-C".');
    const range = (a, b, labels) => {
      const i = labels.indexOf(a), j = labels.indexOf(b);
      return i >= 0 && j >= 0 && i !== j ? [Math.min(i, j), Math.max(i, j)] : null;
    };
    const span = (v, lo, hi) => {
      const idx = v.map((q, i) => q > lo - 300 && q < hi + 300 ? i : -1).filter((i) => i >= 0);
      return idx.length >= 2 ? [idx[0], idx[idx.length - 1]] : null;
    };
    const rx = mt ? (_b = range(mt[1], mt[2], model.xLabels)) != null ? _b : range(mt[3], mt[4], model.xLabels) : span(model.xs, Math.min(...drawn.map((q) => q.x)), Math.max(...drawn.map((q) => q.x)));
    const ry = mt ? (_c = range(mt[3], mt[4], model.yLabels)) != null ? _c : range(mt[1], mt[2], model.yLabels) : span(model.ys, Math.min(...drawn.map((q) => q.y)), Math.max(...drawn.map((q) => q.y)));
    if (!rx || !ry) return fail(!mt ? "the outline drawn for the upper floors does not cover at least two axes in each direction." : `"${txt}" does not name two different axes in each direction (axes are ${model.xLabels[0]}-${model.xLabels[model.xLabels.length - 1]} and ${model.yLabels[0]}-${model.yLabels[model.yLabels.length - 1]}).`);
    const x0 = model.xs[rx[0]], x1 = model.xs[rx[1]], y0 = model.ys[ry[0]], y1 = model.ys[ry[1]], tol = 50;
    const inPt = (x, y) => x > x0 - tol && x < x1 + tol && y > y0 - tol && y < y1 + tol;
    const inside = (c) => inPt(c.x, c.y);
    const pIn = (p) => inPt((p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2);
    const A2 = (p) => (p.x1 - p.x0) * (p.y1 - p.y0);
    const upper = model.panels.filter(pIn), aAll = model.panels.reduce((a, p) => a + A2(p), 0), aUp = upper.reduce((a, p) => a + A2(p), 0);
    if (!aUp || model.columns.filter(inside).length < 4) return fail("there is no slab with at least four columns inside that part.");
    if (aUp > 0.999 * aAll) return fail("that part is the whole floor.");
    const colFrac = (c) => {
      const near = model.panels.filter((p) => c.x > p.x0 - tol && c.x < p.x1 + tol && c.y > p.y0 - tol && c.y < p.y1 + tol), all = near.reduce((a, p) => a + A2(p), 0);
      return all ? near.filter(pIn).reduce((a, p) => a + A2(p), 0) / all : 1;
    };
    const beamFrac = (s) => {
      if (!inside(s.a) || !inside(s.b)) return 0;
      const mx = (s.a.x + s.b.x) / 2, my = (s.a.y + s.b.y) / 2, alongX = Math.abs(s.b.x - s.a.x) > Math.abs(s.b.y - s.a.y);
      const sides = [-300, 300].map((o) => ({ x: mx + (alongX ? 0 : o), y: my + (alongX ? o : 0) })).filter((q) => model.panels.some((p) => q.x > p.x0 && q.x < p.x1 && q.y > p.y0 && q.y < p.y1));
      return sides.length ? Math.max(0.5, sides.filter((q) => inPt(q.x, q.y)).length / sides.length) : 1;
    };
    const spans = model.beams.flatMap((l) => l.spans), len = spans.reduce((a, s) => a + s.L, 0);
    if (model.shearWalls.some((w) => !inPt(w.x, w.y))) model.warnings.push("A shear wall stands outside the part the upper floors cover: it is still taken to the full height. Stop it by hand or move it.");
    return {
      full,
      x0,
      y0,
      x1,
      y1,
      label: `${model.xLabels[rx[0]]}-${model.xLabels[rx[1]]} / ${model.yLabels[ry[0]]}-${model.yLabels[ry[1]]}`,
      areaFrac: aUp / aAll,
      beamLenFrac: len ? spans.filter((s) => beamFrac(s) > 0).reduce((a, s) => a + s.L, 0) / len : 1,
      cm: { x: upper.reduce((a, p) => a + (p.x0 + p.x1) / 2 * A2(p), 0) / aUp / 1e3, y: upper.reduce((a, p) => a + (p.y0 + p.y1) / 2 * A2(p), 0) / aUp / 1e3 },
      Lx: (x1 - x0) / 1e3,
      Ly: (y1 - y0) / 1e3,
      inside,
      colFrac,
      beamFrac
    };
  }

  // src/core/design/ec2.ts
  var DEFAULT_PARAMS = {
    project: "Untitled project",
    materials: "set",
    grouping: 0.1,
    sheetLimit: false,
    fck: 25,
    fyk: 500,
    alphaCc: 0.85,
    alphaCt: 0.85,
    exposure: "XC1",
    exposureFoundation: "XC2",
    blinding: true,
    category: "A",
    town: "Addis Ababa",
    importance: "II",
    bearingIncrease: 1,
    storeys: 4,
    storeyHeight: 3e3,
    finishes: 1.5,
    partitions: 1,
    qk: 2,
    wallLoadExt: 9,
    wallLoadInt: 6,
    coverSlab: 25,
    coverBeam: 30,
    coverCol: 30,
    beamWidth: 250,
    minColumn: 300,
    seismicDCM: true,
    soilBearing: 200,
    foundationDepth: 1500,
    coverFooting: 50,
    stairQk: 3,
    stairGoing: 280,
    ag: 0.1,
    groundType: "B",
    windPressure: 0.6,
    foundation: "auto",
    slabSystem: "solid",
    cantSlabMax: 1800,
    waterTableDepth: 0,
    tankType: "ground",
    tankShape: "rect",
    tankStaging: 6e3,
    septicUsers: 0,
    setbackStorey: 0,
    setbackExtent: "",
    changeStorey: 0,
    basementDepth: 0,
    retainingHeight: 0,
    surcharge: 10,
    soilDensity: 18,
    soilPhi: 30,
    tankL: 0,
    tankB: 0,
    tankDepth: 0,
    tankCover: true,
    rateConcrete: 0,
    rateSteel: 0,
    rateFormwork: 0,
    minSlabThickness: 0,
    minBeamDepth: 0,
    minFootingThickness: 0,
    flatPunching: "drops",
    reduceColumns: true,
    floorQk: "",
    seismicMethod: "modal",
    analysis: "3d",
    roofQk: 1,
    roofFinishes: 2,
    boundaryOffset: -1,
    edgeFooting: "strap",
    pileDia: 600,
    pileCapacity: 800,
    pileLength: 12e3,
    soilCu: 0,
    soilEs: 0,
    soilMv: 0,
    wallOpeningHeight: 2100,
    maxSlabSpan: 5500,
    balconyQk: 4,
    parapetLoad: 3
  };
  function material(p) {
    var _a;
    const fctm = p.fck <= 50 ? 0.3 * Math.pow(p.fck, 2 / 3) : 2.12 * Math.log(1 + (p.fck + 8) / 10);
    const fctd = ((_a = p.alphaCt) != null ? _a : 0.85) * 0.7 * fctm / 1.5;
    return {
      fck: p.fck,
      fyk: p.fyk,
      fcd: p.alphaCc * p.fck / 1.5,
      fyd: p.fyk / 1.15,
      fctm,
      fbd: 2.25 * fctd,
      fbdPoor: 2.25 * 0.7 * fctd
      // 8.4.2
    };
  }
  var barArea = (dia) => Math.PI * dia * dia / 4;
  var roundUp = (v, step) => Math.ceil(v / step - 1e-9) * step;
  function flexure(M, b, d, m) {
    const Md = Math.abs(M) * 1e6;
    const disc = d * d - 2 * Md / (m.fcd * b);
    if (disc < 0) return { As: Infinity, ok: false, xd: 1 };
    const s = d - Math.sqrt(disc);
    const xd = s / 0.8 / d;
    const z = Math.min(d - s / 2, 0.95 * d);
    return { As: Md / (m.fyd * z), ok: xd <= 0.45, xd };
  }
  var asMin = (b, d, m) => Math.max(0.26 * m.fctm / m.fyk, 13e-4) * b * d;
  function vRdc(b, d, As, m) {
    const k = Math.min(2, 1 + Math.sqrt(200 / d));
    const rho = Math.min(0.02, As / (b * d));
    const v = Math.max(0.12 * k * Math.cbrt(100 * rho * m.fck), 0.035 * Math.pow(k, 1.5) * Math.sqrt(m.fck));
    return v * b * d / 1e3;
  }
  function spanDepthLimit(rho, K, m) {
    const r0 = Math.sqrt(m.fck) / 1e3, sq = Math.sqrt(m.fck);
    rho = Math.max(rho, 1e-5);
    const base2 = rho <= r0 ? 11 + 1.5 * sq * r0 / rho + 3.2 * sq * Math.pow(r0 / rho - 1, 1.5) : 11 + 1.5 * sq * r0 / rho;
    return K * Math.min(base2, 40);
  }
  function anchorageReduced(dia, m, o = {}) {
    var _a, _b;
    const fb = o.goodBond === false ? m.fbdPoor : m.fbd, full = dia / 4 * (m.fyd / fb), rqd = full * Math.max(0, Math.min(1, (_a = o.ratio) != null ? _a : 1));
    const a2 = o.cd !== void 0 ? Math.max(0.7, Math.min(1, 1 - 0.15 * (o.cd - dia) / dia)) : 1;
    const p = (_b = o.lapped) != null ? _b : 1, a6 = p <= 0.25 ? 1 : p <= 0.33 ? 1.15 : p <= 0.5 ? 1.4 : 1.5;
    const lbd = roundUp(Math.max(a2 * rqd, 0.3 * full, 10 * dia, 100), 10);
    const lap = roundUp(Math.max(a2 * a6 * rqd, 0.3 * a6 * full, 15 * dia, 200), 50);
    return { lbd, lap };
  }
  function anchorage(dia, m, goodBond = true) {
    const lbd = roundUp(dia / 4 * (m.fyd / (goodBond ? m.fbd : m.fbdPoor)), 10);
    return { lbd, lap: roundUp(1.5 * lbd, 50) };
  }
  function punchingPerimeter(cx, cy, px, py, d) {
    const nearX = px < cx / 2 + 2 * d + 1, nearY = py < cy / 2 + 2 * d + 1, interior = 2 * (cx + cy) + 4 * Math.PI * d;
    const u = Math.min(interior, nearX && nearY ? cx / 2 + px + cy / 2 + py + Math.PI * d : nearX ? cy + 2 * (cx / 2 + px) + 2 * Math.PI * d : nearY ? cx + 2 * (cy / 2 + py) + 2 * Math.PI * d : interior);
    return { u, beta: nearX && nearY ? 1.5 : nearX || nearY ? 1.4 : 1.15, edge: nearX || nearY };
  }
  function vRdcPunch(d, rho, m) {
    const k = Math.min(2, 1 + Math.sqrt(200 / d));
    return Math.max(0.12 * k * Math.cbrt(100 * Math.min(0.02, rho) * m.fck), 0.035 * Math.pow(k, 1.5) * Math.sqrt(m.fck));
  }
  function crackWidth(M, b, h, d, As, dia, cover, m, T = 0) {
    const Es = 2e5, Ecm = 22e3 * Math.pow((m.fck + 8) / 10, 0.3), ae = 2 * Es / Ecm;
    const x = (-ae * As + Math.sqrt((ae * As) ** 2 + 2 * b * ae * As * d)) / b;
    const sigma = Math.abs(M) * 1e6 / (As * (d - x / 3)) + T * 1e3 / (2 * As);
    const rho = As / (b * Math.min(2.5 * (h - d), (h - x) / 3, h / 2));
    const strain = Math.max((sigma - 0.4 * m.fctm / rho * (1 + Es / Ecm * rho)) / Es, 0.6 * sigma / Es);
    return { wk: (3.4 * cover + 0.425 * 0.8 * 0.5 * dia / rho) * strain, sigma, x };
  }
  var storeyH = (P, k) => {
    const l = P.storeyHeights;
    const v = l && l.length ? l[Math.min(Math.max(k, 1), l.length) - 1] : 0;
    return v > 0 ? v : P.storeyHeight;
  };
  var levelOf = (P, k) => {
    let z = 0;
    for (let i = 1; i <= k; i++) z += storeyH(P, i);
    return z;
  };
  var totalHeight = (P) => levelOf(P, P.storeys);
  var tallestStorey = (P) => {
    let m = 0;
    for (let k = 1; k <= P.storeys; k++) m = Math.max(m, storeyH(P, k));
    return m;
  };
  var unevenStoreys = (P) => {
    for (let k = 2; k <= P.storeys; k++) if (Math.abs(storeyH(P, k) - storeyH(P, 1)) > 1) return true;
    return false;
  };
  var barMaxOf = (storeys) => storeys <= 3 ? 14 : storeys <= 9 ? 20 : 24;
  var BAR_MAX = 99;
  function setBarMax(v) {
    BAR_MAX = v && v >= 12 ? v : 99;
  }
  var barMax = () => BAR_MAX;
  var prefDias = (list) => {
    const a = list.filter((d) => d <= BAR_MAX);
    return a.length ? a : list;
  };
  function withAnyBar(f3) {
    const keep = BAR_MAX;
    BAR_MAX = 99;
    try {
      return f3();
    } finally {
      BAR_MAX = keep;
    }
  }

  // src/core/model.ts
  function wallLinks(sw, heights = []) {
    const joints = [], couplings = [], tol = 150;
    sw.forEach((wx, i) => sw.forEach((wy, j) => {
      if (wx.dir !== "X" || wy.dir !== "Y" || wx.angle || wy.angle) return;
      const x = wy.x, y = wx.y;
      if (x > wx.x0 - tol && x < wx.x1 + tol && y > wy.y0 - tol && y < wy.y1 + tol) joints.push({ a: i, b: j, x: Math.min(Math.max(x, wx.x0), wx.x1), y: Math.min(Math.max(y, wy.y0), wy.y1) });
    }));
    sw.forEach((p, i) => sw.forEach((q, j) => {
      if (i === j || p.dir !== q.dir || p.angle || q.angle) return;
      if (p.dir === "X" && Math.abs(p.y - q.y) < tol && q.x0 - p.x1 >= 500 && q.x0 - p.x1 <= 4e3 && !sw.some((o) => o.dir === "X" && Math.abs(o.y - p.y) < tol && o.x > p.x && o.x < q.x)) couplings.push({ a: i, b: j, dir: "X", ax: p.x1, ay: p.y, bx: q.x0, by: q.y, L: q.x0 - p.x1 });
      if (p.dir === "Y" && Math.abs(p.x - q.x) < tol && q.y0 - p.y1 >= 500 && q.y0 - p.y1 <= 4e3 && !sw.some((o) => o.dir === "Y" && Math.abs(o.x - p.x) < tol && o.y > p.y && o.y < q.y)) couplings.push({ a: i, b: j, dir: "Y", ax: p.x, ay: p.y1, bx: q.x, by: q.y0, L: q.y0 - p.y1 });
    }));
    for (const c of couplings) {
      const mx = (c.ax + c.bx) / 2, my = (c.ay + c.by) / 2, near = heights.filter((q) => Math.hypot(q.x - mx, q.y - my) < 1500).sort((p, q) => Math.hypot(p.x - mx, p.y - my) - Math.hypot(q.x - mx, q.y - my))[0];
      if (near) c.open = near.h;
    }
    return { joints, couplings };
  }
  var axisLetter = (i) => letters(i);
  var letters = (i) => {
    let s = "";
    i++;
    while (i > 0) {
      s = String.fromCharCode(65 + (i - 1) % 26) + s;
      i = Math.floor((i - 1) / 26);
    }
    return s;
  };
  function buildModel(a, defaultCol = 300, maxSlabSpan = Infinity, beamWidth = 250, cantSlabMax = Infinity) {
    var _a, _b;
    const { xs, ys } = a;
    const warnings = [...a.warnings];
    const nx = xs.length, ny = ys.length;
    const key = (i, j) => `${i},${j}`;
    const named = (l, n3, def) => Array.from({ length: n3 }, (_, i) => l && l.length === n3 && l[i] || def(i));
    const xLabels = named(a.xLabels, nx, (i) => String(i + 1)), yLabels = named(a.yLabels, ny, (j) => letters(j));
    const colAt = /* @__PURE__ */ new Map();
    let unmatched = 0, tooBig = 0;
    for (const c of a.columns) {
      const ix = nearest(xs, c.x), iy = nearest(ys, c.y);
      const tol = Math.max(c.b, c.h) / 2 + 250;
      if (Math.abs(xs[ix] - c.x) > tol || Math.abs(ys[iy] - c.y) > tol) {
        if (Math.max(c.b, c.h) > 900) tooBig++;
        else unmatched++;
        continue;
      }
      const prev = colAt.get(key(ix, iy));
      const d = Math.hypot(xs[ix] - c.x, ys[iy] - c.y);
      if (prev && Math.hypot(prev.x - prev.cx, prev.y - prev.cy) <= d) continue;
      colAt.set(key(ix, iy), { id: 0, ix, iy, x: xs[ix], y: ys[iy], cx: c.x, cy: c.y, b: c.b, h: c.h, pos: "interior", raw: c.raw, added: c.added });
    }
    if (unmatched) warnings.push(`${unmatched} column(s) are not on a grid intersection and were ignored.`);
    if (tooBig) warnings.push(`${tooBig} filled block(s) off the axes are over 900 mm long: taken as walls, ducts or planters, not columns. If one is a shear wall, draw it on the wall layer.`);
    const noCols = colAt.size === 0;
    if (noCols) warnings.push(`No columns found in the layout; ${defaultCol}x${defaultCol} columns were placed at every grid intersection of the slab.`);
    const inSlab = (i, j) => {
      const c = { x: (xs[i] + xs[i + 1]) / 2, y: (ys[j] + ys[j + 1]) / 2 };
      if ([...a.openings, ...a.stairs].some((o) => pointInPoly(c, o))) return false;
      if (a.outline) return pointInPoly(c, a.outline);
      return noCols || [[i, j], [i + 1, j], [i, j + 1], [i + 1, j + 1]].every(([p, q]) => colAt.has(key(p, q)));
    };
    const cell = /* @__PURE__ */ new Map();
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      if (!inSlab(i, j)) continue;
      const ax = xs[i + 1] - xs[i], ay = ys[j + 1] - ys[j];
      cell.set(key(i, j), {
        id: 0,
        ix: i,
        iy: j,
        x0: xs[i],
        y0: ys[j],
        x1: xs[i + 1],
        y1: ys[j + 1],
        lx: Math.min(ax, ay),
        ly: Math.max(ax, ay),
        shortDir: ax <= ay ? "X" : "Y",
        cont: { l: false, r: false, b: false, t: false }
      });
    }
    if (!cell.size) throw new Error("No slab bays were found inside the grid. Check the slab outline and column layers.");
    const regions = [];
    if (a.outline) for (const p of cell.values()) for (const side of ["l", "r", "b", "t"]) {
      if (cell.has(key(p.ix + (side === "l" ? -1 : side === "r" ? 1 : 0), p.iy + (side === "b" ? -1 : side === "t" ? 1 : 0)))) continue;
      const horiz = side === "b" || side === "t", sgn = side === "l" || side === "b" ? -1 : 1;
      const e = horiz ? { x0: p.x0, x1: p.x1, y0: side === "b" ? p.y0 : p.y1, y1: side === "b" ? p.y0 : p.y1 } : { y0: p.y0, y1: p.y1, x0: side === "l" ? p.x0 : p.x1, x1: side === "l" ? p.x0 : p.x1 };
      const reach = (f3) => {
        const o = { x: e.x0 + (e.x1 - e.x0) * f3, y: e.y0 + (e.y1 - e.y0) * f3 };
        let best = Infinity;
        a.outline.forEach((q, i) => {
          const r = a.outline[(i + 1) % a.outline.length];
          const [u0, v0, u1, v1, uo, vo] = horiz ? [q.x, q.y, r.x, r.y, o.x, o.y] : [q.y, q.x, r.y, r.x, o.y, o.x];
          if ((u0 - uo) * (u1 - uo) > 0 || Math.abs(u0 - u1) < 1) return;
          const d = (v0 + (v1 - v0) * (uo - u0) / (u1 - u0) - vo) * sgn;
          if (d > 1 && d < best) best = d;
        });
        return best;
      };
      const Lc = Math.round(Math.min(reach(0.25), reach(0.5), reach(0.75)));
      if (!(Lc > 400 && Lc <= 3e3)) continue;
      const mid = { x: (e.x0 + e.x1) / 2 + (horiz ? 0 : sgn * Lc / 2), y: (e.y0 + e.y1) / 2 + (horiz ? sgn * Lc / 2 : 0) };
      if ([...a.openings, ...a.stairs].some((o) => pointInPoly(mid, o)) || !pointInPoly(mid, a.outline)) continue;
      regions.push({ cell: p, side, ...e, Lc, byBeams: Lc > cantSlabMax });
    }
    const colList = [...colAt.values()];
    const held = (dir, g, k) => {
      if (noCols) return true;
      const on = colList.filter((c) => (dir === "X" ? c.iy : c.ix) === g).map((c) => dir === "X" ? c.ix : c.iy);
      if (on.some((v) => v <= k) && on.some((v) => v >= k + 1)) return true;
      const [u0, u1, at] = dir === "X" ? [xs[k], xs[k + 1], ys[g]] : [ys[k], ys[k + 1], xs[g]];
      return a.shearWalls.some((w) => dir === "X" ? Math.abs((w.y0 + w.y1) / 2 - at) < 300 && Math.min(w.x1, u1) - Math.max(w.x0, u0) > 0.5 * (u1 - u0) : Math.abs((w.x0 + w.x1) / 2 - at) < 300 && Math.min(w.y1, u1) - Math.max(w.y0, u0) > 0.5 * (u1 - u0));
    };
    const rectOf = (c, x0, y0, x1, y1) => ({ ...c, x0, y0, x1, y1, lx: Math.min(x1 - x0, y1 - y0), ly: Math.max(x1 - x0, y1 - y0), shortDir: x1 - x0 <= y1 - y0 ? "X" : "Y" });
    const strips = [];
    let through = 0;
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) {
      const c = cell.get(key(i, j));
      if (!c) continue;
      let i1 = i;
      while (cell.has(key(i1 + 1, j)) && !held("Y", i1 + 1, j)) {
        i1++;
        through++;
      }
      strips.push({ p: i1 === i ? c : rectOf(c, xs[i], ys[j], xs[i1 + 1], ys[j + 1]), i0: i, i1, j0: j, j1: j });
      i = i1;
    }
    const bays = [], taken = /* @__PURE__ */ new Set();
    for (const s of strips) {
      if (taken.has(s)) continue;
      let cur = s;
      for (; ; ) {
        const up = strips.find((t) => !taken.has(t) && t.j0 === cur.j1 + 1 && t.i0 === cur.i0 && t.i1 === cur.i1);
        if (!up) break;
        let free = true;
        for (let i = cur.i0; i <= cur.i1; i++) if (held("X", cur.j1 + 1, i)) free = false;
        if (!free) break;
        taken.add(up);
        through += cur.i1 - cur.i0 + 1;
        cur = { p: rectOf(cur.p, cur.p.x0, cur.p.y0, cur.p.x1, up.p.y1), i0: cur.i0, i1: cur.i1, j0: cur.j0, j1: up.j1 };
      }
      bays.push(cur.p);
    }
    if (through) warnings.push(`${through} bay edge(s) lie on an axis that has no beam there (no column on that axis to carry one): the slab spans through and those bays are designed as one panel. If a beam is intended, add its columns to the layout.`);
    const panels = [];
    const secLines = [];
    let wallBeams = 0;
    const wallCuts = (c, alongX) => {
      var _a2;
      const lo = alongX ? c.y0 : c.x0, hi = alongX ? c.y1 : c.x1, s0 = alongX ? c.x0 : c.y0, s1 = alongX ? c.x1 : c.y1, hits = [];
      for (const w of (_a2 = a.heavyWalls) != null ? _a2 : []) {
        const along = alongX ? [w.a.x, w.b.x] : [w.a.y, w.b.y], across = alongX ? [w.a.y, w.b.y] : [w.a.x, w.b.x];
        if (Math.abs(across[0] - across[1]) > 60) continue;
        const at = (across[0] + across[1]) / 2;
        if (at < lo + 800 || at > hi - 800) continue;
        const len = Math.max(0, Math.min(s1, Math.max(...along)) - Math.max(s0, Math.min(...along)));
        if (len > 0) hits.push({ at, len });
      }
      return cluster(hits.map((h) => h.at), 300).filter((at) => hits.filter((h) => Math.abs(h.at - at) <= 300).reduce((t, h) => t + h.len, 0) >= 0.7 * (s1 - s0));
    };
    for (const c of bays) {
      const ax = c.x1 - c.x0, ay = c.y1 - c.y0, n3 = c.lx > maxSlabSpan ? Math.max(2, Math.ceil(c.ly / maxSlabSpan)) : 1;
      const cx = n3 === 1 ? wallCuts(c, true) : [], cy = n3 === 1 && !cx.length ? wallCuts(c, false) : [];
      if (cx.length || cy.length) {
        const alongX = cx.length > 0, cuts = alongX ? cx : cy, edges = [alongX ? c.y0 : c.x0, ...cuts, alongX ? c.y1 : c.x1];
        for (let k = 0; k + 1 < edges.length; k++) {
          const r = alongX ? { x0: c.x0, x1: c.x1, y0: edges[k], y1: edges[k + 1] } : { y0: c.y0, y1: c.y1, x0: edges[k], x1: edges[k + 1] };
          const w = r.x1 - r.x0, h = r.y1 - r.y0;
          panels.push({ ...c, ...r, lx: Math.min(w, h), ly: Math.max(w, h), shortDir: w <= h ? "X" : "Y" });
          if (k > 0) {
            secLines.push(alongX ? { dir: "X", at: r.y0, from: c.x0, to: c.x1, wall: true } : { dir: "Y", at: r.x0, from: c.y0, to: c.y1, wall: true });
            wallBeams++;
          }
        }
        continue;
      }
      for (let k = 0; k < n3; k++) {
        const r = ay >= ax ? { x0: c.x0, x1: c.x1, y0: c.y0 + ay * k / n3, y1: c.y0 + ay * (k + 1) / n3 } : { y0: c.y0, y1: c.y1, x0: c.x0 + ax * k / n3, x1: c.x0 + ax * (k + 1) / n3 };
        const w = r.x1 - r.x0, h = r.y1 - r.y0;
        panels.push({ ...c, ...r, lx: Math.min(w, h), ly: Math.max(w, h), shortDir: w <= h ? "X" : "Y" });
        if (k > 0) secLines.push(ay >= ax ? { dir: "X", at: r.y0, from: c.x0, to: c.x1 } : { dir: "Y", at: r.x0, from: c.y0, to: c.y1 });
      }
    }
    if (wallBeams) warnings.push(`${wallBeams} secondary beam span(s) were placed under thick masonry walls that cross a bay off the axes. Where such a wall is a light partition, or does not continue on the floors above, switch "beams under walls" off or check that bay.`);
    for (const r of regions.filter((q) => q.byBeams)) {
      const b = r.side === "b" ? { x0: r.x0, x1: r.x1, y0: r.y0 - r.Lc, y1: r.y0 } : r.side === "t" ? { x0: r.x0, x1: r.x1, y0: r.y0, y1: r.y0 + r.Lc } : r.side === "l" ? { x0: r.x0 - r.Lc, x1: r.x0, y0: r.y0, y1: r.y1 } : { x0: r.x0, x1: r.x0 + r.Lc, y0: r.y0, y1: r.y1 };
      const w = b.x1 - b.x0, h = b.y1 - b.y0;
      panels.push({ ...r.cell, ...b, lx: Math.min(w, h), ly: Math.max(w, h), shortDir: w <= h ? "X" : "Y" });
    }
    const eq = (u, v) => Math.abs(u - v) < 1;
    const overlap = (a0, a1, b0, b1) => Math.max(0, Math.min(a1, b1) - Math.max(a0, b0));
    panels.forEach((p, n3) => {
      p.id = n3 + 1;
      const half = (f3, len) => panels.reduce((a2, o) => a2 + (o === p ? 0 : f3(o)), 0) >= 0.5 * len;
      p.cont = {
        l: half((o) => eq(o.x1, p.x0) ? overlap(o.y0, o.y1, p.y0, p.y1) : 0, p.y1 - p.y0),
        r: half((o) => eq(o.x0, p.x1) ? overlap(o.y0, o.y1, p.y0, p.y1) : 0, p.y1 - p.y0),
        b: half((o) => eq(o.y1, p.y0) ? overlap(o.x0, o.x1, p.x0, p.x1) : 0, p.x1 - p.x0),
        t: half((o) => eq(o.y0, p.y1) ? overlap(o.x0, o.x1, p.x0, p.x1) : 0, p.x1 - p.x0)
      };
    });
    const touching = (i, j) => [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].filter(([p, q]) => cell.has(key(p, q))).length;
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
      const n3 = touching(i, j);
      if (noCols && n3 > 0) colAt.set(key(i, j), { id: 0, ix: i, iy: j, x: xs[i], y: ys[j], cx: xs[i], cy: ys[j], b: defaultCol, h: defaultCol, pos: "interior" });
      const c = colAt.get(key(i, j));
      if (!c) {
        if (n3 > 0) warnings.push(`Slab corner at axis ${xLabels[i]}/${yLabels[j]} has no column: the beams there span to the next column. Check this bay by hand.`);
        continue;
      }
      const atStair = [[i - 1, j - 1], [i, j - 1], [i - 1, j], [i, j]].some(([p, q]) => p >= 0 && q >= 0 && p < nx - 1 && q < ny - 1 && a.stairs.some((o) => pointInPoly({ x: (xs[p] + xs[p + 1]) / 2, y: (ys[q] + ys[q + 1]) / 2 }, o)));
      if (n3 === 0 && !atStair) {
        colAt.delete(key(i, j));
        continue;
      }
      c.pos = n3 >= 4 ? "interior" : n3 <= 1 ? "corner" : "edge";
    }
    const columns = [...colAt.values()].sort((p, q) => p.iy - q.iy || p.ix - q.ix);
    columns.forEach((c, n3) => c.id = n3 + 1);
    const hasWallInfo = a.walls.length > 0;
    if (!hasWallInfo) warnings.push("No wall layer mapped: a wall load is applied on every beam.");
    const wallT = (dir, at, from, to) => {
      let cover = 0, sum = 0;
      for (const w of a.walls) {
        if (!w.t) continue;
        const along = dir === "X" ? [w.a.x, w.b.x] : [w.a.y, w.b.y], across = dir === "X" ? [w.a.y, w.b.y] : [w.a.x, w.b.x];
        if (Math.abs(across[0] - across[1]) > 50 || Math.abs((across[0] + across[1]) / 2 - at) > 400) continue;
        const c = Math.max(0, Math.min(to, Math.max(...along)) - Math.max(from, Math.min(...along)));
        cover += c;
        sum += c * w.t;
      }
      return cover > 0 ? Math.round(sum / cover) : void 0;
    };
    const wallOn = (dir, at, from, to) => {
      if (!hasWallInfo) return true;
      let cover = 0;
      for (const w of a.walls) {
        const along = dir === "X" ? [w.a.x, w.b.x] : [w.a.y, w.b.y], across = dir === "X" ? [w.a.y, w.b.y] : [w.a.x, w.b.x];
        if (Math.abs(across[0] - across[1]) > 50 || Math.abs((across[0] + across[1]) / 2 - at) > 400) continue;
        cover += Math.max(0, Math.min(to, Math.max(...along)) - Math.max(from, Math.min(...along)));
      }
      return cover >= 0.3 * (to - from);
    };
    const sidesOn = (dir, at, from, to) => {
      const sides = [];
      let c1 = 0, c2 = 0;
      for (const p of panels) {
        const len = dir === "X" ? overlap(p.x0, p.x1, from, to) : overlap(p.y0, p.y1, from, to);
        if (len < 1) continue;
        if (eq(dir === "X" ? p.y0 : p.x0, at)) {
          sides.push({ panel: p, len });
          c1 += len;
        } else if (eq(dir === "X" ? p.y1 : p.x1, at)) {
          sides.push({ panel: p, len });
          c2 += len;
        }
      }
      return { sides, perimeter: !(c1 >= to - from - 1 && c2 >= to - from - 1) };
    };
    const beams = [];
    const addRuns = (dir, g) => {
      const cols = columns.filter((c) => (dir === "X" ? c.iy : c.ix) === g).sort((p, q) => dir === "X" ? p.ix - q.ix : p.iy - q.iy);
      let run = [];
      const flush = () => {
        if (run.length) beams.push({ id: beams.length + 1, dir, axis: dir === "X" ? yLabels[g] : xLabels[g], spans: run });
        run = [];
      };
      for (let n3 = 0; n3 + 1 < cols.length; n3++) {
        const ca = cols[n3], cb = cols[n3 + 1];
        const [from, to] = dir === "X" ? [ca.x, cb.x] : [ca.y, cb.y];
        const { sides, perimeter } = sidesOn(dir, dir === "X" ? ys[g] : xs[g], from, to);
        if (!sides.length) {
          flush();
          continue;
        }
        run.push({ a: ca, b: cb, L: to - from, sides, perimeter, hasWall: wallOn(dir, dir === "X" ? ys[g] : xs[g], from, to), wallT: wallT(dir, dir === "X" ? ys[g] : xs[g], from, to) });
      }
      flush();
    };
    for (let j = 0; j < ny; j++) addRuns("X", j);
    for (let i = 0; i < nx; i++) addRuns("Y", i);
    const primary = [...beams];
    const carrier = (dir, x, y) => {
      for (const b of primary) if (b.dir !== dir) for (const sp of b.spans) {
        if (dir === "X" && eq(sp.a.x, x) && y > sp.a.y - 1 && y < sp.b.y + 1) return { span: sp, pos: y - sp.a.y };
        if (dir === "Y" && eq(sp.a.y, y) && x > sp.a.x - 1 && x < sp.b.x + 1) return { span: sp, pos: x - sp.a.x };
      }
      return null;
    };
    const band = (dir, at) => {
      const g = dir === "X" ? ys : xs, lab = dir === "X" ? yLabels : xLabels;
      const i = g.findIndex((v) => v > at);
      return `${lab[i - 1]}-${lab[i]}`;
    };
    let pseudo = 0;
    const node = (dir, at, v) => {
      const [x, y] = dir === "X" ? [v, at] : [at, v];
      return { id: --pseudo, ix: -1, iy: -1, x, y, cx: x, cy: y, b: beamWidth, h: beamWidth, pos: "interior" };
    };
    secLines.sort((p, q) => p.dir === q.dir ? p.at - q.at || p.from - q.from : p.dir < q.dir ? -1 : 1);
    for (let i = 0; i < secLines.length; ) {
      const first = secLines[i], spans = [];
      let nb = node(first.dir, first.at, first.from);
      const sup = [carrier(first.dir, nb.x, nb.y)];
      for (let prev = null; i < secLines.length && secLines[i].dir === first.dir && eq(secLines[i].at, first.at) && (!prev || eq(prev.to, secLines[i].from)); prev = secLines[i], i++) {
        const l = secLines[i], na = nb;
        nb = node(l.dir, l.at, l.to);
        spans.push({ a: na, b: nb, L: l.to - l.from, ...sidesOn(l.dir, l.at, l.from, l.to), hasWall: !!l.wall });
        sup.push(carrier(l.dir, nb.x, nb.y));
      }
      if (sup.some((v) => !v)) warnings.push(`A secondary beam between axes ${band(first.dir, first.at)} has no primary beam to sit on at one end: check that bay by hand.`);
      beams.push({ id: beams.length + 1, dir: first.dir, axis: `${band(first.dir, first.at)} (secondary)`, spans, secondary: true, supports: sup });
    }
    if (secLines.some((l) => l.dir === "X") && secLines.some((l) => l.dir === "Y")) warnings.push("Secondary beams run in both directions; where they cross they act as a grillage, which this tool designs as independent beams.");
    for (const r of regions.filter((q) => q.byBeams)) {
      const horiz = r.side === "b" || r.side === "t", low = r.side === "l" || r.side === "b", dir = horiz ? "Y" : "X";
      for (const v of horiz ? [r.x0, r.x1] : [r.y0, r.y1]) {
        const at = horiz ? r.y0 : r.x0;
        const line = primary.find((b) => b.dir === dir && (low ? dir === "Y" ? eq(b.spans[0].a.x, v) && eq(b.spans[0].a.y, at) : eq(b.spans[0].a.y, v) && eq(b.spans[0].a.x, at) : ((e) => dir === "Y" ? eq(e.x, v) && eq(e.y, at) : eq(e.y, v) && eq(e.x, at))(b.spans[b.spans.length - 1].b)));
        if (!line) {
          warnings.push("A balcony has no beam line to cantilever from at one of its ends: check that edge by hand.");
          continue;
        }
        const [from, to] = low ? [at - r.Lc, at] : [at, at + r.Lc];
        const cant = { L: r.Lc, sides: sidesOn(dir, v, from, to).sides, points: (_b = (_a = low ? line.cantStart : line.cantEnd) == null ? void 0 : _a.points) != null ? _b : [] };
        if (low) line.cantStart = cant;
        else line.cantEnd = cant;
      }
    }
    const tipOf = (dir, x, y) => {
      for (const b of primary) if (b.dir !== dir) {
        const a0 = b.spans[0].a, b1 = b.spans[b.spans.length - 1].b;
        if (b.cantStart && (b.dir === "Y" ? eq(a0.x, x) && eq(a0.y - b.cantStart.L, y) : eq(a0.y, y) && eq(a0.x - b.cantStart.L, x))) return { cant: b.cantStart };
        if (b.cantEnd && (b.dir === "Y" ? eq(b1.x, x) && eq(b1.y + b.cantEnd.L, y) : eq(b1.y, y) && eq(b1.x + b.cantEnd.L, x))) return { cant: b.cantEnd };
      }
      return null;
    };
    const tips = regions.filter((q) => q.byBeams).map((r) => {
      const horiz = r.side === "b" || r.side === "t", sgn = r.side === "l" || r.side === "b" ? -1 : 1;
      return horiz ? { dir: "X", at: r.y0 + sgn * r.Lc, from: r.x0, to: r.x1 } : { dir: "Y", at: r.x0 + sgn * r.Lc, from: r.y0, to: r.y1 };
    }).sort((p, q) => p.dir === q.dir ? p.at - q.at || p.from - q.from : p.dir < q.dir ? -1 : 1);
    for (let i = 0; i < tips.length; ) {
      const first = tips[i], spans = [];
      let nb = node(first.dir, first.at, first.from);
      const sup = [tipOf(first.dir, nb.x, nb.y)];
      for (let prev = null; i < tips.length && tips[i].dir === first.dir && eq(tips[i].at, first.at) && (!prev || eq(prev.to, tips[i].from)); prev = tips[i], i++) {
        const l = tips[i], na = nb;
        nb = node(l.dir, l.at, l.to);
        spans.push({ a: na, b: nb, L: l.to - l.from, ...sidesOn(l.dir, l.at, l.from, l.to), hasWall: false });
        sup.push(tipOf(l.dir, nb.x, nb.y));
      }
      beams.push({ id: beams.length + 1, dir: first.dir, axis: "balcony edge", spans, secondary: true, tip: true, supports: sup });
    }
    const cantilevers = [];
    for (const r of regions.filter((q) => !q.byBeams)) {
      const horiz = r.side === "b" || r.side === "t";
      const carry = primary.filter((b) => b.dir === (horiz ? "X" : "Y")).flatMap((b) => b.spans).map((sp) => ({ span: sp, overlap: horiz ? eq(sp.a.y, r.y0) ? overlap(sp.a.x, sp.b.x, r.x0, r.x1) : 0 : eq(sp.a.x, r.x0) ? overlap(sp.a.y, sp.b.y, r.y0, r.y1) : 0 })).filter((c) => c.overlap > 1);
      if (!carry.length) {
        warnings.push("A slab cantilever has no edge beam behind it and was not designed.");
        continue;
      }
      cantilevers.push({ id: cantilevers.length + 1, panel: r.cell, side: r.side, x0: r.x0, y0: r.y0, x1: r.x1, y1: r.y1, Lc: r.Lc, len: horiz ? r.x1 - r.x0 : r.y1 - r.y0, beams: carry });
    }
    const cornerBalconies = [];
    if (a.outline) for (const h of cantilevers) for (const v of cantilevers) {
      if (h.panel !== v.panel || !(h.side === "b" || h.side === "t") || !(v.side === "l" || v.side === "r")) continue;
      const sx = v.side === "l" ? -1 : 1, sy = h.side === "b" ? -1 : 1, x = sx < 0 ? h.panel.x0 : h.panel.x1, y = sy < 0 ? h.panel.y0 : h.panel.y1;
      if (pointInPoly({ x: x + sx * v.Lc / 2, y: y + sy * h.Lc / 2 }, a.outline)) cornerBalconies.push({ x, y, sx, sy, ax: v.Lc, ay: h.Lc, a: h, b: v });
    }
    return {
      xs,
      ys,
      xLabels,
      yLabels,
      grid: a.grid,
      wallOpenings: a.wallOpenings,
      ringJoint: a.ring,
      upperOutline: a.upperOutline,
      toReal: a.toReal,
      polar: a.polar,
      skewFactor: a.grid === "skew" && a.skewAngle ? 1 / Math.sin(a.skewAngle * Math.PI / 180) ** 2 : void 0,
      boundary: a.boundary,
      retaining: a.retaining,
      tanks: a.tanks,
      columns,
      panels,
      beams,
      cantilevers,
      cornerBalconies,
      outline: a.outline,
      openings: a.openings,
      stairs: a.stairs,
      stairInfo: a.stairInfo,
      walls: a.walls,
      warnings,
      shearWalls: a.shearWalls.map((w, i) => ({
        id: i + 1,
        dir: w.x1 - w.x0 >= w.y1 - w.y0 ? "X" : "Y",
        x: (w.x0 + w.x1) / 2,
        y: (w.y0 + w.y1) / 2,
        lw: Math.max(w.x1 - w.x0, w.y1 - w.y0),
        tw: Math.min(w.x1 - w.x0, w.y1 - w.y0),
        ...w
      }))
    };
  }
  function nearest(arr, v) {
    let best = 0;
    arr.forEach((a, i) => {
      if (Math.abs(a - v) < Math.abs(arr[best] - v)) best = i;
    });
    return best;
  }

  // src/core/design/frame3d.ts
  function localAxes(a, b, beta = 0) {
    const L = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), lx = [(b.x - a.x) / L, (b.y - a.y) / L, (b.z - a.z) / L];
    const ly = Math.abs(lx[2]) > 0.999 ? [Math.cos(beta), Math.sin(beta), 0] : [-lx[1], lx[0], 0], n3 = Math.hypot(ly[0], ly[1], ly[2]);
    const y = ly.map((v) => v / n3), z = [lx[1] * y[2] - lx[2] * y[1], lx[2] * y[0] - lx[0] * y[2], lx[0] * y[1] - lx[1] * y[0]];
    return { L, R: [lx, y, z] };
  }
  function kLocal(e, L) {
    const k = Array.from({ length: 12 }, () => new Array(12).fill(0));
    const set = (a, b, v) => {
      k[a][b] += v;
      if (a !== b) k[b][a] += v;
    };
    const EA = e.E * e.A / L, GJ = e.G * e.J / L, z = e.E * e.Iz / L ** 3, y = e.E * e.Iy / L ** 3;
    set(0, 0, EA);
    set(6, 6, EA);
    set(0, 6, -EA);
    set(3, 3, GJ);
    set(9, 9, GJ);
    set(3, 9, -GJ);
    set(1, 1, 12 * z);
    set(7, 7, 12 * z);
    set(1, 7, -12 * z);
    set(1, 5, 6 * L * z);
    set(1, 11, 6 * L * z);
    set(5, 7, -6 * L * z);
    set(7, 11, -6 * L * z);
    set(5, 5, 4 * L * L * z);
    set(11, 11, 4 * L * L * z);
    set(5, 11, 2 * L * L * z);
    set(2, 2, 12 * y);
    set(8, 8, 12 * y);
    set(2, 8, -12 * y);
    set(2, 4, -6 * L * y);
    set(2, 10, -6 * L * y);
    set(4, 8, 6 * L * y);
    set(8, 10, 6 * L * y);
    set(4, 4, 4 * L * L * y);
    set(10, 10, 4 * L * L * y);
    set(4, 10, 2 * L * L * y);
    return k;
  }
  function solveFrame(nodes, elems, masters, nCases, floorLoads) {
    const nf = masters.length, own = /* @__PURE__ */ new Map();
    nodes.forEach((nd, i) => {
      if (nd.floor > 0) own.set(i, 3 * nf + 3 * own.size);
    });
    const n3 = 3 * nf + 3 * own.size;
    const dofOf = (node, k) => {
      const nd = nodes[node];
      if (nd.floor === 0) return [];
      const m = 3 * (nd.floor - 1), o = own.get(node), c = masters[nd.floor - 1];
      return k === 0 ? [[m, 1], [m + 2, -(nd.y - c.y)]] : k === 1 ? [[m + 1, 1], [m + 2, nd.x - c.x]] : k === 5 ? [[m + 2, 1]] : [[o + k - 2, 1]];
    };
    const K = new Float64Array(n3 * n3), F = Array.from({ length: nCases }, () => new Float64Array(n3));
    const pre = elems.map((e) => {
      const { L, R } = localAxes(nodes[e.i], nodes[e.j], e.beta), k = kLocal(e, L);
      const T = (r, c) => Math.floor(r / 3) === Math.floor(c / 3) ? R[r % 3][c % 3] : 0;
      const kT = Array.from({ length: 12 }, (_, a) => Array.from({ length: 12 }, (_2, b) => {
        let s = 0;
        for (let q = 0; q < 12; q++) s += k[a][q] * T(q, b);
        return s;
      }));
      const map = Array.from({ length: 12 }, (_, a) => dofOf(a < 6 ? e.i : e.j, a % 6));
      for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) {
        let kg = 0;
        for (let q = 0; q < 12; q++) kg += T(q, a) * kT[q][b];
        if (kg !== 0) for (const [da, ca] of map[a]) for (const [db, cb] of map[b]) K[da * n3 + db] += ca * cb * kg;
      }
      const feq = (w) => [0, 0, -w * L / 2, 0, w * L * L / 12, 0, 0, 0, -w * L / 2, 0, -w * L * L / 12, 0];
      if (e.w) e.w.forEach((w, lc) => {
        if (!w) return;
        const f3 = feq(w);
        for (let a = 0; a < 12; a++) {
          let g = 0;
          for (let q = 0; q < 12; q++) g += T(q, a) * f3[q];
          for (const [da, ca] of map[a]) F[lc][da] += ca * g;
        }
      });
      return { L, k, T, map, feq };
    });
    floorLoads.forEach((fl, lc) => fl.forEach((f3, i) => {
      F[lc][3 * i] += f3[0];
      F[lc][3 * i + 1] += f3[1];
      F[lc][3 * i + 2] += f3[2];
    }));
    for (let j = 0; j < n3; j++) {
      let d = K[j * n3 + j];
      for (let p = 0; p < j; p++) d -= K[j * n3 + p] ** 2;
      if (!(d > 1e-9)) throw new Error("The structural model is unstable (a mechanism): check that every floor is connected to columns or walls.");
      const ljj = Math.sqrt(d);
      K[j * n3 + j] = ljj;
      for (let i = j + 1; i < n3; i++) {
        let s = K[i * n3 + j];
        for (let p = 0; p < j; p++) s -= K[i * n3 + p] * K[j * n3 + p];
        K[i * n3 + j] = s / ljj;
      }
    }
    const u = F.map((f3) => {
      const x = Float64Array.from(f3);
      for (let i = 0; i < n3; i++) {
        let s = x[i];
        for (let p = 0; p < i; p++) s -= K[i * n3 + p] * x[p];
        x[i] = s / K[i * n3 + i];
      }
      for (let i = n3 - 1; i >= 0; i--) {
        let s = x[i];
        for (let p = i + 1; p < n3; p++) s -= K[p * n3 + i] * x[p];
        x[i] = s / K[i * n3 + i];
      }
      return x;
    });
    const forces = elems.map((e, ei) => u.map((x, lc) => {
      var _a;
      const { k, T, map, feq } = pre[ei], ug = map.map((m) => m.reduce((a, [dof, c]) => a + c * x[dof], 0));
      const ul = Array.from({ length: 12 }, (_, a) => {
        let s = 0;
        for (let q = 0; q < 12; q++) s += T(a, q) * ug[q];
        return s;
      });
      const f0 = ((_a = e.w) == null ? void 0 : _a[lc]) ? feq(e.w[lc]) : null;
      return Array.from({ length: 12 }, (_, a) => {
        let s = 0;
        for (let q = 0; q < 12; q++) s += k[a][q] * ul[q];
        return s - (f0 ? f0[a] : 0);
      });
    }));
    return { u, forces, dofOf, n: n3 };
  }
  var CASES = ["G", "Q", "EX+", "EX-", "EY+", "EY-", "WX", "WY"];
  function jacobiEigen(A0) {
    const n3 = A0.length, A2 = A0.map((r) => [...r]), V = A2.map((_, i) => A2.map((_2, j) => Number(i === j)));
    for (let sweep = 0; sweep < 60; sweep++) {
      let off = 0;
      for (let i = 0; i < n3; i++) for (let j = i + 1; j < n3; j++) off += A2[i][j] ** 2;
      if (off < 1e-22) break;
      for (let p = 0; p < n3; p++) for (let q = p + 1; q < n3; q++) {
        if (Math.abs(A2[p][q]) < 1e-300) continue;
        const th = (A2[q][q] - A2[p][p]) / (2 * A2[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), sn = t * c;
        for (let k = 0; k < n3; k++) {
          const akp = A2[k][p], akq = A2[k][q];
          A2[k][p] = c * akp - sn * akq;
          A2[k][q] = sn * akp + c * akq;
        }
        for (let k = 0; k < n3; k++) {
          const apk = A2[p][k], aqk = A2[q][k];
          A2[p][k] = c * apk - sn * aqk;
          A2[q][k] = sn * apk + c * aqk;
        }
        for (let k = 0; k < n3; k++) {
          const vkp = V[k][p], vkq = V[k][q];
          V[k][p] = c * vkp - sn * vkq;
          V[k][q] = sn * vkp + c * vkq;
        }
      }
    }
    const order = A2.map((_, i) => i).sort((i, j) => A2[i][i] - A2[j][j]);
    return { values: order.map((i) => A2[i][i]), vectors: order.map((i) => V.map((r) => r[i])) };
  }
  function invert(M) {
    const n3 = M.length, A2 = M.map((r, i) => [...r, ...r.map((_, j) => i === j ? 1 : 0)]);
    for (let c = 0; c < n3; c++) {
      let p = c;
      for (let r = c + 1; r < n3; r++) if (Math.abs(A2[r][c]) > Math.abs(A2[p][c])) p = r;
      [A2[c], A2[p]] = [A2[p], A2[c]];
      const d = A2[c][c];
      for (let k = 0; k < 2 * n3; k++) A2[c][k] /= d;
      for (let r = 0; r < n3; r++) if (r !== c) {
        const f3 = A2[r][c];
        if (f3) for (let k = 0; k < 2 * n3; k++) A2[r][k] -= f3 * A2[c][k];
      }
    }
    return A2.map((r) => r.slice(n3));
  }
  function analyseFrame(model, beams, columns, inp, P, m) {
    var _a;
    return analyseBuilding([{ model, beams, columns, f0: 0, n: P.storeys, dx: 0, dy: 0, floorG: inp.floorG, floorQ: inp.floorQ, W: inp.seismic.W - ((_a = inp.topWeight) != null ? _a : 0), setback: inp.setback, wallT: inp.wallT }], inp, P, m)[0];
  }
  function analyseBuilding(parts, inp, P, m) {
    const { seismic } = inp;
    const n3 = Math.max(...parts.map((p) => p.f0 + p.n)), H = P.storeyHeight / 1e3, zAt = (f3) => levelOf(P, f3) / 1e3, hAt = (i) => storeyH(P, i + 1) / 1e3, E = 0.5 * 22e6 * Math.pow((m.fck + 8) / 10, 0.3), G = E / 2.4, nU = 3 * n3, nSolve = 2 + nU, SOFT = 1e-7;
    const toReal = parts[0].model.toReal;
    const at = (p, x, y) => {
      const q = { x: x + p.dx, y: y + p.dy }, r = toReal ? toReal(q) : q;
      return { x: r.x / 1e3, y: r.y / 1e3 };
    };
    const dirAt = (p, x, y, along) => {
      const a = at(p, x, y), b = along === "X" ? at(p, x + 100, y) : at(p, x, y + 100);
      return Math.atan2(b.y - a.y, b.x - a.x);
    };
    const nodes = [], elems = [], members = [];
    const mkStacks = () => {
      const list = [];
      return { list, get: (q) => {
        let st = list.find((o) => Math.hypot(o.x - q.x, o.y - q.y) < 0.1);
        if (!st) {
          st = { ...q, base: nodes.length, used: new Array(n3).fill(false) };
          for (let f3 = 0; f3 <= n3; f3++) nodes.push({ x: q.x, y: q.y, z: zAt(f3), floor: f3 });
          list.push(st);
        }
        return st;
      } };
    };
    const cstacks = mkStacks(), wstacks = mkStacks();
    const topOf = (p, c) => p.setback && !p.setback.inside(c.col) ? p.setback.full : p.n;
    const colElem = parts.map(() => /* @__PURE__ */ new Map()), colStack = parts.map(() => /* @__PURE__ */ new Map());
    parts.forEach((p, pi) => {
      for (const c of p.columns) {
        const st = cstacks.get(at(p, c.col.x, c.col.y)), b = c.b / 1e3, h = c.h / 1e3, beta = dirAt(p, c.col.x, c.col.y, "X"), list = [];
        for (let f3 = p.f0; f3 < p.f0 + topOf(p, c); f3++) {
          if (st.used[f3]) continue;
          st.used[f3] = true;
          list.push(elems.length);
          elems.push({ i: st.base + f3, j: st.base + f3 + 1, E, G, A: b * h, Iy: b * h ** 3 / 12, Iz: h * b ** 3 / 12, J: 0.2 * Math.min(b, h) ** 3 * Math.max(b, h) / 3, beta });
          members.push({ a: st.base + f3, b: st.base + f3 + 1, kind: "column" });
        }
        colElem[pi].set(c.col.id, list);
        colStack[pi].set(c.col.id, st);
      }
    });
    const wallElems = parts.map((p, pi) => p.model.shearWalls.map((w) => {
      var _a;
      const st = wstacks.get(at(p, w.x, w.y)), lw = w.lw / 1e3, t = p.wallT(w.lw, w.tw) / 1e3, strong = t * lw ** 3 / 12, weak = lw * t ** 3 / 12, list = [];
      const beta = (w.dir === "X" ? dirAt(p, w.x, w.y, "X") : dirAt(p, w.x, w.y, "Y") - Math.PI / 2) + ((_a = w.angle) != null ? _a : 0);
      for (let f3 = p.f0; f3 < p.f0 + p.n; f3++) {
        if (st.used[f3]) continue;
        st.used[f3] = true;
        list.push(elems.length);
        elems.push({ i: st.base + f3, j: st.base + f3 + 1, E, G, A: lw * t, Iz: w.dir === "X" ? strong : weak, Iy: w.dir === "X" ? weak : strong, J: lw * t ** 3 / 3 * 0.1, beta });
        members.push({ a: st.base + f3, b: st.base + f3 + 1, kind: "wall" });
      }
      return { dir: w.dir, list };
    }));
    const coupElems = parts.map((p, pi) => {
      const sw = p.model.shearWalls, links = wallLinks(sw, p.model.wallOpenings), stOf = (i) => wstacks.get(at(p, sw[i].x, sw[i].y));
      const arm2 = (i, j) => {
        if (i !== j && Math.hypot(nodes[i].x - nodes[j].x, nodes[i].y - nodes[j].y) > 0.02) elems.push({ i, j, E, G, A: 5, Iy: 5, Iz: 5, J: 5 });
      };
      const nodeAt = (q, F, ...cands) => {
        const hit = cands.find((c) => Math.hypot(nodes[c].x - q.x, nodes[c].y - q.y) < 0.05);
        if (hit !== void 0) return hit;
        nodes.push({ x: q.x, y: q.y, z: zAt(F), floor: F });
        return nodes.length - 1;
      };
      for (const j of links.joints) for (let F = p.f0 + 1; F <= p.f0 + p.n; F++) {
        const na = stOf(j.a).base + F, nb = stOf(j.b).base + F, nj = nodeAt(at(p, j.x, j.y), F, na, nb);
        arm2(na, nj);
        arm2(nb, nj);
      }
      return links.couplings.map((c) => {
        var _a;
        const list = [], bw = p.wallT(sw[c.a].lw, sw[c.a].tw) / 1e3, hh = Math.max(0.4, (P.storeyHeight - ((_a = c.open) != null ? _a : P.wallOpeningHeight)) / 1e3);
        for (let F = p.f0 + 1; F <= p.f0 + p.n; F++) {
          const na = stOf(c.a).base + F, nb = stOf(c.b).base + F, ea = nodeAt(at(p, c.ax, c.ay), F, na), eb = nodeAt(at(p, c.bx, c.by), F, nb);
          arm2(na, ea);
          arm2(nb, eb);
          list.push(elems.length);
          elems.push({ i: ea, j: eb, E, G, A: bw * hh, Iy: bw * hh ** 3 / 12, Iz: hh * bw ** 3 / 12, J: 0.1 * (bw ** 3 * hh) / 3 });
          members.push({ a: ea, b: eb, kind: "beam" });
        }
        return list;
      });
    });
    for (const st of [...cstacks.list, ...wstacks.list]) for (let f3 = 0; f3 < n3; f3++) if (!st.used[f3]) elems.push({ i: st.base + f3, j: st.base + f3 + 1, E: E * SOFT, G: G * SOFT, A: 0.09, Iy: 675e-6, Iz: 675e-6, J: 1e-3 });
    const splits = /* @__PURE__ */ new Map();
    parts.forEach((q, qi) => {
      var _a;
      if (q.f0 === 0) return;
      const below = parts.find((p) => p.f0 + p.n === q.f0);
      for (const c of q.columns) {
        const st = colStack[qi].get(c.col.id);
        if (st.used[q.f0 - 1] || !below) continue;
        const X = c.col.x + q.dx - below.dx, Y = c.col.y + q.dy - below.dy, node = st.base + q.f0;
        let best = null;
        for (const bd of below.beams) if (!bd.line.secondary) for (const s of bd.spans) {
          const a = s.span.a, b = s.span.b, ux = b.x - a.x, uy = b.y - a.y, t = ((X - a.x) * ux + (Y - a.y) * uy) / (ux * ux + uy * uy), dist = Math.hypot(X - a.x - t * ux, Y - a.y - t * uy);
          if (t > 0.02 && t < 0.98 && (!best || dist < best.dist)) best = { span: s.span, t, dist };
        }
        if (best) {
          const l = (_a = splits.get(best.span)) != null ? _a : [];
          l.push({ t: best.t, node });
          splits.set(best.span, l);
        } else {
          const near = [...below.columns].sort((u, v) => Math.hypot(u.col.x - X, u.col.y - Y) - Math.hypot(v.col.x - X, v.col.y - Y))[0], pi = parts.indexOf(below);
          elems.push({ i: colStack[pi].get(near.col.id).base + q.f0, j: node, E, G, A: 0.18, Iy: 0.3 * 0.6 ** 3 / 12, Iz: 0.6 * 0.3 ** 3 / 12, J: 3e-3 });
        }
      }
    });
    const beamElem = parts.map(() => /* @__PURE__ */ new Map());
    parts.forEach((p, pi) => {
      var _a, _b;
      for (const bd of p.beams) {
        if (bd.line.secondary) continue;
        const b = bd.b / 1e3, h = bd.h / 1e3;
        for (const s of bd.spans) {
          const sa = colStack[pi].get(s.span.a.id), sb = colStack[pi].get(s.span.b.id);
          if (!sa || !sb) continue;
          const list = [];
          for (let f3 = 1; f3 <= p.n; f3++) {
            const F = p.f0 + f3, fr = p.setback && f3 > p.setback.full ? p.setback.beamFrac(s.span) : 1, k = fr > 0 ? 1 : SOFT;
            const chain = [sa.base + F, ...f3 === p.n ? ((_a = splits.get(s.span)) != null ? _a : []).sort((u, v) => u.t - v.t).map((o) => o.node) : [], sb.base + F], first = elems.length;
            for (let c = 0; c + 1 < chain.length; c++) {
              const w = new Array(nSolve).fill(0);
              w[0] = s.gk * p.floorG[f3 - 1] * fr;
              w[1] = s.qk * p.floorQ[f3 - 1] * fr;
              const ts = f3 === p.n ? (_b = p.topSection) == null ? void 0 : _b.get(s.span) : void 0, bb = ts ? ts.b / 1e3 : b, hh = ts ? ts.h / 1e3 : h;
              elems.push({ i: chain[c], j: chain[c + 1], E: E * k, G: G * k, A: bb * hh, Iy: bb * hh ** 3 / 12, Iz: hh * bb ** 3 / 12, J: 0.1 * (bb ** 3 * hh) / 3, w });
              if (k === 1) members.push({ a: chain[c], b: chain[c + 1], kind: "beam" });
            }
            list.push({ first, last: elems.length - 1 });
          }
          beamElem[pi].set(s.span, list);
        }
      }
    });
    const partOf = (i) => {
      var _a;
      return (_a = parts.find((p) => i >= p.f0 && i < p.f0 + p.n)) != null ? _a : parts[parts.length - 1];
    };
    const geo = parts.map((p) => {
      const A2 = (q) => (q.x1 - q.x0) * (q.y1 - q.y0), area = p.model.panels.reduce((a, q) => a + A2(q), 0) || 1;
      const cs = p.model.panels.map((q) => ({ ...at(p, (q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2), a: A2(q) })), pts = p.columns.map((c) => at(p, c.col.x, c.col.y));
      const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
      return {
        cm: cs.length ? { x: cs.reduce((a, q) => a + q.x * q.a, 0) / area, y: cs.reduce((a, q) => a + q.y * q.a, 0) / area } : { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 },
        x0: Math.min(...xs),
        x1: Math.max(...xs),
        y0: Math.min(...ys),
        y1: Math.max(...ys)
      };
    });
    const gOf = (i) => geo[parts.indexOf(partOf(i))], up = (i) => {
      const p = partOf(i);
      return !!p.setback && i - p.f0 >= p.setback.full;
    };
    const box = { x0: Math.min(...geo.map((g) => g.x0)), x1: Math.max(...geo.map((g) => g.x1)), y0: Math.min(...geo.map((g) => g.y0)), y1: Math.max(...geo.map((g) => g.y1)) }, Lx = box.x1 - box.x0, Ly = box.y1 - box.y0;
    const sbCm = (p) => at(p, p.setback.cm.x * 1e3, p.setback.cm.y * 1e3);
    const masters = Array.from({ length: n3 }, (_, i) => up(i) ? sbCm(partOf(i)) : gOf(i).cm);
    const LxAt = (i) => up(i) ? partOf(i).setback.Lx : gOf(i).x1 - gOf(i).x0, LyAt = (i) => up(i) ? partOf(i).setback.Ly : gOf(i).y1 - gOf(i).y0;
    const mf0 = (i) => up(i) ? partOf(i).setback.areaFrac : 1, partSum = parts.map((p) => Array.from({ length: p.n }, (_, k) => mf0(p.f0 + k)).reduce((a, b) => a + b, 0));
    const mArr = Array.from({ length: n3 }, (_, i) => {
      var _a;
      const p = partOf(i);
      return p.W / 9.81 * mf0(i) / partSum[parts.indexOf(p)] + (i === n3 - 1 ? ((_a = inp.topWeight) != null ? _a : 0) / 9.81 : 0);
    });
    const mAt = (i) => mArr[i], Mtot = mArr.reduce((a, b) => a + b, 0);
    const unit = Array.from({ length: nSolve }, (_, lc) => Array.from({ length: n3 }, (_2, i) => [0, 1, 2].map((k) => Number(lc - 2 === 3 * i + k))));
    const res = solveFrame(nodes, elems, masters, nSolve, unit);
    const elemLin = (ei, v) => {
      const out = new Array(12).fill(0);
      for (let k = 0; k < nU; k++) if (v[k]) {
        const f3 = res.forces[ei][2 + k];
        for (let a = 0; a < 12; a++) out[a] += v[k] * f3[a];
      }
      return out;
    };
    const dispLin = (v) => {
      const out = new Array(nU).fill(0);
      for (let k = 0; k < nU; k++) if (v[k]) for (let a = 0; a < nU; a++) out[a] += v[k] * res.u[2 + k][a];
      return out;
    };
    const sumZ = mArr.reduce((a, mm, i) => a + zAt(i + 1) * mm, 0), fE = mArr.map((mm, i) => seismic.Fb * zAt(i + 1) * mm / sumZ);
    const fWx = Array.from({ length: n3 }, (_, i) => 1.3 * P.windPressure * (LyAt(i) + 0.3) * (i === n3 - 1 ? hAt(i) / 2 : (hAt(i) + hAt(i + 1)) / 2)), fWy = fWx.map((v, i) => v * (LxAt(i) + 0.3) / (LyAt(i) + 0.3));
    if (inp.topWind) {
      fWx[n3 - 1] += inp.topWind.x;
      fWy[n3 - 1] += inp.topWind.y;
    }
    const vec = (f3) => Array.from({ length: n3 }, (_, i) => f3(i)).flat();
    const torsX = vec((i) => [0, 0, fE[i] * 0.05 * Ly]), torsY = vec((i) => [0, 0, fE[i] * 0.05 * Lx]);
    const statX = vec((i) => [fE[i], 0, 0]), statY = vec((i) => [0, fE[i], 0]);
    const Md = vec((i) => [mAt(i), mAt(i), mAt(i) * (LxAt(i) ** 2 + LyAt(i) ** 2) / 12]);
    const flex = Array.from({ length: nU }, (_, a) => Array.from({ length: nU }, (_2, k) => res.u[2 + k][a]));
    const Kc = invert(flex), eig = jacobiEigen(Kc.map((r, a) => r.map((v, k) => v / Math.sqrt(Md[a] * Md[k]))));
    const modeList = eig.values.map((w2, i) => {
      const phi = eig.vectors[i].map((v, a) => v / Math.sqrt(Md[a])), T = 2 * Math.PI / Math.sqrt(Math.max(w2, 1e-12));
      const gen = phi.reduce((a, v, k) => a + Md[k] * v * v, 0), gx = phi.reduce((a, v, k) => a + (k % 3 === 0 ? Md[k] * v : 0), 0) / gen, gy = phi.reduce((a, v, k) => a + (k % 3 === 1 ? Md[k] * v : 0), 0) / gen;
      const Sa = inp.spectrum(T) * 9.81;
      return { T, phi, massX: gx * gx * gen / Mtot, massY: gy * gy * gen / Mtot, fx: phi.map((v, k) => gx * Sa * Md[k] * v), fy: phi.map((v, k) => gy * Sa * Md[k] * v) };
    });
    const rho = (Ti, Tj) => {
      const b = Tj / Ti, z = 0.05;
      return 8 * z * z * (1 + b) * Math.pow(b, 1.5) / ((1 - b * b) ** 2 + 4 * z * z * b * (1 + b) ** 2);
    };
    const cqc = (r) => r[0].map((_, a) => {
      let s = 0;
      for (let i = 0; i < r.length; i++) for (let j = 0; j < r.length; j++) s += rho(modeList[i].T, modeList[j].T) * r[i][a] * r[j][a];
      return Math.sqrt(Math.max(0, s));
    });
    const modal = P.seismicMethod === "modal";
    const quake = (lin, dir, sign) => {
      const tors = lin(dir === "x" ? torsX : torsY);
      if (!modal) {
        const st = lin(dir === "x" ? statX : statY);
        return st.map((v, a) => v + sign * tors[a]);
      }
      const c = cqc(modeList.map((md) => lin(dir === "x" ? md.fx : md.fy)));
      return c.map((v, a) => v + Math.abs(tors[a]));
    };
    const cases = (ei) => [
      res.forces[ei][0],
      res.forces[ei][1],
      quake((v) => elemLin(ei, v), "x", 1),
      quake((v) => elemLin(ei, v), "x", -1),
      quake((v) => elemLin(ei, v), "y", 1),
      quake((v) => elemLin(ei, v), "y", -1),
      elemLin(ei, vec((i) => [fWx[i], 0, 0])),
      elemLin(ei, vec((i) => [0, fWy[i], 0]))
    ];
    const dCases = [new Array(nU).fill(0), new Array(nU).fill(0), quake(dispLin, "x", 1), quake(dispLin, "x", -1), quake(dispLin, "y", 1), quake(dispLin, "y", -1), dispLin(vec((i) => [fWx[i], 0, 0])), dispLin(vec((i) => [0, fWy[i], 0]))];
    const floors = Array.from({ length: n3 }, (_, i) => ({ z: zAt(i + 1), ux: dCases.map((u) => u[3 * i]), uy: dCases.map((u) => u[3 * i + 1]), rz: dCases.map((u) => u[3 * i + 2]) }));
    const storey = (dir) => modal ? Array.from({ length: n3 }, (_, i) => cqc(modeList.map((md) => [(dir === "x" ? md.fx : md.fy)[3 * i + (dir === "x" ? 0 : 1)]]))[0]) : fE;
    const shearOf = (dir, from) => modal ? cqc(modeList.map((md) => [(dir === "x" ? md.fx : md.fy).reduce((a, v, k) => a + (k % 3 === (dir === "x" ? 0 : 1) && Math.floor(k / 3) >= from ? v : 0), 0)]))[0] : fE.slice(from).reduce((a, b) => a + b, 0);
    const arm = (i, dir) => dir === "x" ? Math.max(masters[i].y - box.y0, box.y1 - masters[i].y) : Math.max(masters[i].x - box.x0, box.x1 - masters[i].x);
    const corner = (i, lc, dir) => {
      const fl = floors[i];
      return dir === "x" ? Math.abs(fl.ux[lc]) + Math.abs(fl.rz[lc]) * arm(i, "x") : Math.abs(fl.uy[lc]) + Math.abs(fl.rz[lc]) * arm(i, "y");
    };
    const modalDrift = (dir, i) => cqc(modeList.map((md) => {
      const u = dispLin(dir === "x" ? md.fx : md.fy), k = dir === "x" ? 0 : 1;
      return [u[3 * i + k] - (i ? u[3 * (i - 1) + k] : 0) + Math.sign(u[3 * i + k] || 1) * Math.abs(u[3 * i + 2] - (i ? u[3 * (i - 1) + 2] : 0)) * arm(i, dir)];
    }))[0];
    const driftOf = (dir) => Array.from({ length: n3 }, (_, i) => 0.5 * seismic.q * (modal ? modalDrift(dir, i) : Math.max(...(dir === "x" ? [2, 3] : [4, 5]).map((lc) => Math.abs(corner(i, lc, dir) - (i ? corner(i - 1, lc, dir) : 0))))) / hAt(i));
    const drift = { x: driftOf("x"), y: driftOf("y") };
    const ray = (v, k) => {
      const u = dispLin(v), d = Array.from({ length: n3 }, (_, i) => Math.abs(u[3 * i + k]));
      const den = fE.reduce((a, f3, i) => a + f3 * d[i], 0);
      return den > 0 ? 2 * Math.PI * Math.sqrt(d.reduce((a, x, i) => a + mAt(i) * x * x, 0) / den) : 0;
    };
    const thetaOf = (d, dir) => d.map((v, i) => {
      const Ptot = 9.81 * mArr.slice(i).reduce((a, b) => a + b, 0), Vtot = shearOf(dir, i);
      return Vtot > 0 ? Ptot * (v / 0.5) * hAt(i) / (Vtot * hAt(i)) : 0;
    });
    const theta = { x: thetaOf(drift.x, "x"), y: thetaOf(drift.y, "y") }, sf = { x: storey("x"), y: storey("y") };
    const modes = modeList.map((md) => ({ T: md.T, massX: md.massX, massY: md.massY })).sort((a, b) => b.T - a.T), TRayleigh = { x: ray(statX, 0), y: ray(statY, 1) };
    return parts.map((p, pi) => {
      const colOut = /* @__PURE__ */ new Map();
      for (const c of p.columns) colOut.set(c.col.id, colElem[pi].get(c.col.id).map((ei) => {
        const f3 = cases(ei);
        return { N: f3.map((v) => v[0]), Mx: f3.map((v) => Math.abs(v[4]) >= Math.abs(v[10]) ? v[4] : v[10]), My: f3.map((v) => Math.abs(v[5]) >= Math.abs(v[11]) ? v[5] : v[11]) };
      }));
      const beamOut = /* @__PURE__ */ new Map();
      for (const [span, list] of beamElem[pi]) beamOut.set(span, list.map(({ first, last }) => {
        const fa = cases(first), fb = last === first ? fa : cases(last);
        return { hogA: fa.map((v, lc) => modal && lc >= 2 && lc <= 5 ? Math.abs(v[4]) : -v[4]), hogB: fb.map((v, lc) => modal && lc >= 2 && lc <= 5 ? Math.abs(v[10]) : v[10]) };
      }));
      const zero = () => new Array(CASES.length).fill(0);
      const walls = wallElems[pi].map((w) => {
        if (!w.list.length) return { V: zero(), M: zero(), N: zero() };
        const f3 = cases(w.list[0]);
        return { V: f3.map((v) => Math.abs(v[w.dir === "X" ? 1 : 2])), M: f3.map((v) => Math.abs(v[w.dir === "X" ? 5 : 4])), N: f3.map((v) => v[0]) };
      });
      const coupling = coupElems[pi].map((list) => list.map((ei) => {
        const f3 = cases(ei);
        return { V: f3.map((v) => Math.abs(v[2])), M: f3.map((v) => Math.max(Math.abs(v[4]), Math.abs(v[10]))) };
      }));
      const sl = (a) => a.slice(p.f0, p.f0 + p.n), base2 = { x: shearOf("x", p.f0), y: shearOf("y", p.f0) };
      const share = (dir, lc) => {
        const v = wallElems[pi].reduce((a, w, i) => a + (w.dir === dir ? walls[i].V[lc] : 0), 0), tot = dir === "X" ? base2.x : base2.y;
        return tot > 0 ? Math.min(1, v / tot) : 0;
      };
      return {
        cases: CASES,
        method: modal ? "modal" : "lateral",
        columns: colOut,
        beams: beamOut,
        walls,
        coupling,
        floors: sl(floors),
        storeyForce: { x: sl(sf.x), y: sl(sf.y), wx: sl(fWx), wy: sl(fWy) },
        modes,
        baseShear: base2,
        ...seismic,
        TRayleigh,
        drift: { x: sl(drift.x), y: sl(drift.y) },
        theta: { x: Math.max(...sl(theta.x)), y: Math.max(...sl(theta.y)) },
        wallShare: { x: share("X", 2), y: share("Y", 4) },
        nodes,
        members,
        dofs: res.n
      };
    });
  }

  // src/core/design/torsion.ts
  function curvedBeamActions(L, R, w, b, h) {
    const n3 = 12, th = L / R, E = 3e7, G = E / 2.4, bb = Math.min(b, h), hh = Math.max(b, h), J = (1 / 3 - 0.21 * (bb / hh) * (1 - bb ** 4 / (12 * hh ** 4))) * bb ** 3 * hh;
    const nodes = Array.from({ length: n3 + 1 }, (_, i) => {
      const a = -th / 2 + th * i / n3;
      return { x: R * Math.sin(a), y: R * Math.cos(a), z: 3, floor: i === 0 || i === n3 ? 0 : 1 };
    });
    const elems = Array.from({ length: n3 }, (_, i) => ({ i, j: i + 1, E, G, A: b * h, Iy: b * h ** 3 / 12, Iz: h * b ** 3 / 12, J, w: [w] }));
    const res = solveFrame(nodes, elems, [{ x: 0, y: R }], 1, [[[0, 0, 0]]]);
    let T = 0, M = 0;
    for (const f3 of res.forces) {
      T = Math.max(T, Math.abs(f3[0][3]), Math.abs(f3[0][9]));
      M = Math.max(M, Math.abs(f3[0][4]), Math.abs(f3[0][10]));
    }
    return { T, M };
  }
  var SPACINGS = [300, 250, 200, 175, 150, 125, 100, 75];
  function designCurvedBeams(model, beams, P, m) {
    const warnings = [];
    if (!model.polar) return warnings;
    const Rout = model.polar.Rout;
    for (const bd of beams) {
      if (bd.line.dir !== "X") continue;
      const R = (Rout - bd.line.spans[0].a.y) / 1e3, b = bd.b, h = bd.h, d = h - P.coverBeam - bd.linkDia - 10, z = 0.9 * d;
      const tef = Math.max(b * h / (2 * (b + h)), 2 * (P.coverBeam + bd.linkDia + 8)), Ak = (b - tef) * (h - tef), uk = 2 * (b + h - 2 * tef);
      const fctd = 0.7 * 0.3 * Math.pow(m.fck, 2 / 3) / 1.5, nu = 0.6 * (1 - m.fck / 250);
      const TRdc = 2 * Ak * tef * fctd / 1e6, TRdmax = nu * m.fcd * Ak * tef / 1e6, VRdmax = b * z * nu * m.fcd / 2 / 1e3;
      const checks = [];
      bd.spans.forEach((s, i) => {
        var _a, _b, _c;
        const Lt = s.span.L / 1e3 * R * 1e3 / ((_a = model.polar.Rdesign) != null ? _a : Rout), w = 1.35 * s.gk + 1.5 * s.qk, { T } = curvedBeamActions(Lt, R, w, b / 1e3, h / 1e3);
        const VRdc = Math.max(1, 0.12 * Math.min(2, 1 + Math.sqrt(200 / d)) * Math.cbrt(100 * Math.min(0.02, s.nBot * barArea((_b = s.dBot) != null ? _b : bd.botDia) / (b * d)) * m.fck) * b * d / 1e3);
        const links = T / TRdc + s.VEd / VRdc > 1, util = T / TRdmax + s.VEd / VRdmax;
        let asl = 0, sp = Math.min(s.sSupport, s.sSpan);
        if (links) {
          const perLeg = barArea(bd.linkDia) / s.sSupport + T * 1e6 / (2 * Ak * m.fyd);
          const extra = T * 1e6 / (2 * Ak * m.fyd) / (barArea(bd.linkDia) / s.sSupport);
          sp = (_c = SPACINGS.find((v) => v <= Math.min(extra < 0.1 ? s.sSupport : barArea(bd.linkDia) / perLeg, uk / 8))) != null ? _c : 0;
          asl = T * 1e6 * uk / (2 * Ak * m.fyd);
          if (sp) {
            s.sSupport = Math.min(s.sSupport, sp);
            s.sSpan = Math.min(s.sSpan, sp);
          }
        }
        checks.push({ span: i + 1, R, turn: Lt / R * 180 / Math.PI, T, TRdc, TRdmax, util, links, asl, s: sp });
        if (util > 1 || links && !sp) warnings.push(`Curved beam on axis ${bd.line.axis}, span ${i + 1}: torsion ${T.toFixed(1)} kNm with shear ${s.VEd.toFixed(0)} kN is more than the section can take (${(util * 100).toFixed(0)} %): widen the beam or build it straight between the columns.`);
      });
      bd.torsion = checks;
    }
    const hit = beams.filter((b) => {
      var _a;
      return (_a = b.torsion) == null ? void 0 : _a.some((c) => c.links);
    });
    if (hit.length) warnings.push(`Curved beams on axis ${[...new Set(hit.map((b) => b.line.axis))].join(", ")} need torsion steel: their links were closed up (closed links with 135 degree hooks are required) and longitudinal bars are to be added round the section as listed in the calculations.`);
    return warnings;
  }

  // src/core/design/basement.ts
  var options = [10, 12, 16, 20].flatMap((dia) => [200, 175, 150, 125, 100].map((spacing) => ({ dia, spacing, As: barArea(dia) * 1e3 / spacing }))).sort((a, b) => a.As - b.As);
  function designBasementWall(P, m, length) {
    const H = P.basementDepth, Hm = H / 1e3, K0 = 1 - Math.sin(P.soilPhi * Math.PI / 180), p0 = K0 * P.soilDensity * Hm, ps = K0 * P.surcharge, c = 40, warnings = [];
    const hw = P.waterTableDepth > 0 ? Math.max(0, H - P.waterTableDepth) : 0, pw = 10 * hw / 1e3, pt = p0 + pw, wkLimit = hw > 0 ? 0.2 : 0.3;
    if (hw > 0) warnings.push(`Ground water stands ${hw} mm above the basement floor: the basement must be fully tanked and founded on a raft designed for the water pressure.`);
    const serBase = pt * Hm * Hm / 15 + ps * Hm * Hm / 8, serSpan = 0.0642 * pt * Hm * Hm + ps * Hm * Hm / 8;
    const mBase = 1.35 * pt * Hm * Hm / 15 + 1.5 * ps * Hm * Hm / 8, mSpan = 1.35 * 0.0642 * pt * Hm * Hm + 1.5 * ps * Hm * Hm / 8, vBase = 1.35 * 0.4 * pt * Hm + 1.5 * 0.625 * ps * Hm;
    for (let t = Math.max(200, roundUp(H / 15, 25)); t <= 600; t += 25) {
      const d = t - c - 8, min = asMin(1e3, d, m), fO = flexure(mBase, 1e3, d, m), fI = flexure(mSpan, 1e3, d, m);
      const outer = options.find((o) => o.As >= Math.max(fO.As, min) && crackWidth(serBase, 1e3, t, d, o.As, o.dia, c, m).wk <= wkLimit);
      const inner = options.find((o) => o.As >= Math.max(fI.As, min) && crackWidth(serSpan, 1e3, t, d, o.As, o.dia, c, m).wk <= wkLimit);
      if (!fO.ok || !fI.ok || !outer || !inner || vBase > vRdc(1e3, d, outer.As, m)) continue;
      const horiz = options.find((o) => o.As >= Math.max(0.25 * outer.As, 1e-3 * t * 1e3));
      return { H, length, t, K0, p0, ps, mBase, mSpan, vBase, outer, inner, horiz, wkOuter: crackWidth(serBase, 1e3, t, d, outer.As, outer.dia, c, m).wk, wkInner: crackWidth(serSpan, 1e3, t, d, inner.As, inner.dia, c, m).wk, hw, wkLimit, flotation: null, ok: true, warnings };
    }
    const none = { dia: 0, spacing: 0, As: 0 };
    warnings.push(`A basement ${H} mm deep is too much for a wall spanning floor to floor up to 600 mm thick: add an intermediate floor or buttresses.`);
    return { H, length, t: 0, K0, p0, ps, mBase, mSpan, vBase, outer: none, inner: none, horiz: none, wkOuter: 0, wkInner: 0, hw, wkLimit, flotation: null, ok: false, warnings };
  }

  // src/core/design/es.ts
  var EXPOSURES = ["X0", "XC1", "XC2", "XC3", "XC4", "XD1", "XD2", "XD3"];
  var EXPOSURE_TEXT = {
    X0: "no risk of corrosion",
    XC1: "dry, or permanently wet (inside buildings)",
    XC2: "wet, rarely dry (foundations)",
    XC3: "moderate humidity (sheltered outside)",
    XC4: "cyclic wet and dry (exposed outside)",
    XD1: "chlorides, moderate humidity",
    XD2: "chlorides, wet, rarely dry",
    XD3: "chlorides, cyclic wet and dry"
  };
  var CMIN_DUR = [
    [10, 10, 10, 15, 20, 25, 30],
    [10, 10, 15, 20, 25, 30, 35],
    [10, 10, 20, 25, 30, 35, 40],
    [10, 15, 25, 30, 35, 40, 45],
    [15, 20, 30, 35, 40, 45, 50],
    [20, 25, 35, 40, 45, 50, 55]
  ];
  var COL = { X0: 0, XC1: 1, XC2: 2, XC3: 2, XC4: 3, XD1: 4, XD2: 5, XD3: 6 };
  var STRONG = { X0: 30, XC1: 30, XC2: 35, XC3: 35, XC4: 40, XD1: 40, XD2: 40, XD3: 45 };
  var DELTA_C_DEV = 10;
  function nominalCover(exp, member, dia, fck, blinding = true) {
    let sc = 4;
    if (member === "slab" || member === "wall") sc--;
    if (fck >= STRONG[exp]) sc--;
    const cminDur = CMIN_DUR[Math.max(1, sc) - 1][COL[exp]];
    const cmin = Math.max(dia, cminDur, 10);
    let cnom = Math.ceil((cmin + DELTA_C_DEV) / 5) * 5;
    if (member === "footing") cnom = Math.max(cnom, blinding ? 40 : 75);
    return { cnom, cmin, cminDur, structuralClass: `S${Math.max(1, sc)}` };
  }
  var FYK_RANGE = [400, 600];
  var FACTORS = { gammaG: 1.35, gammaGinf: 1, gammaQ: 1.5, xi: 0.85, gammaC: 1.5, gammaS: 1.15, gammaCacc: 1.2, gammaSacc: 1 };
  var PSI = {
    // psi0, psi1, psi2
    A: [0.7, 0.5, 0.3],
    B: [0.7, 0.5, 0.3],
    C: [0.7, 0.7, 0.6],
    D: [0.7, 0.7, 0.6],
    E: [1, 0.9, 0.8],
    H: [0, 0, 0],
    wind: [0.6, 0.2, 0]
  };
  var CATEGORY_TEXT = { A: "A \u2013 domestic and residential", B: "B \u2013 offices", C: "C \u2013 assembly", D: "D \u2013 shopping", E: "E \u2013 storage" };
  var GAMMA_I = { I: 0.8, II: 1, III: 1.2, IV: 1.4 };
  var IMPORTANCE_TEXT = {
    I: "I \u2013 minor buildings (agricultural)",
    II: "II \u2013 ordinary buildings",
    III: "III \u2013 schools, assembly halls, cultural",
    IV: "IV \u2013 hospitals, fire stations, power plants"
  };
  var ZONE_AG = [0, 0.04, 0.07, 0.1, 0.15, 0.2];
  var nuDLR = (imp) => imp === "III" || imp === "IV" ? 0.4 : 0.5;
  var phiE = (cat, roof) => roof || cat === "D" || cat === "E" ? 1 : 0.8;
  function seismicity(agEff) {
    if (agEff <= 0.04 + 1e-9) return "very low";
    if (agEff <= 0.08 + 1e-9) return "low";
    return "normal";
  }
  function psiEof(P) {
    var _a, _b;
    const cat = (_a = P.category) != null ? _a : "A", psi2 = ((_b = PSI[cat]) != null ? _b : PSI.A)[2], n3 = Math.max(1, P.storeys);
    return psi2 * (phiE(cat, false) * (n3 - 1) + phiE(cat, true)) / n3;
  }
  var psi2of = (P) => {
    var _a, _b;
    return ((_b = PSI[(_a = P.category) != null ? _a : "A"]) != null ? _b : PSI.A)[2];
  };
  var psi0of = (P) => {
    var _a, _b;
    return ((_b = PSI[(_a = P.category) != null ? _a : "A"]) != null ? _b : PSI.A)[0];
  };
  function peakWindPressure(vb, terrain, z) {
    var _a;
    const T = { "0": [3e-3, 1], I: [0.01, 1], II: [0.05, 2], III: [0.3, 5], IV: [1, 10] };
    const [z0, zmin] = (_a = T[terrain]) != null ? _a : T.II, ze = Math.max(z, zmin), kr = 0.19 * Math.pow(z0 / 0.05, 0.07), cr = kr * Math.log(ze / z0), Iv = 1 / Math.log(ze / z0), vm = cr * vb;
    return { qp: (1 + 7 * Iv) * 0.5 * 1.25 * vm * vm / 1e3, z0, ze, cr, Iv };
  }

  // src/core/design/beam.ts
  function analyseContinuous(L, w, M0 = 0, Mn = 0, pts) {
    const fromLeft = (i) => {
      var _a;
      return ((_a = pts == null ? void 0 : pts[i]) != null ? _a : []).reduce((t, q) => t + q.P * q.a * (L[i] ** 2 - q.a ** 2) / L[i], 0);
    }, fromRight = (i) => {
      var _a;
      return ((_a = pts == null ? void 0 : pts[i]) != null ? _a : []).reduce((t, q) => t + q.P * (L[i] - q.a) * (L[i] ** 2 - (L[i] - q.a) ** 2) / L[i], 0);
    };
    const n3 = L.length, M = new Array(n3 + 1).fill(0);
    M[0] = M0;
    M[n3] = Mn;
    if (n3 > 1) {
      const N = n3 - 1, a = new Array(N).fill(0), b = new Array(N).fill(0), c = new Array(N).fill(0), d = new Array(N).fill(0);
      for (let i = 0; i < N; i++) {
        a[i] = i > 0 ? L[i] : 0;
        b[i] = 2 * (L[i] + L[i + 1]);
        c[i] = i < N - 1 ? L[i + 1] : 0;
        d[i] = -(w[i] * L[i] ** 3 + w[i + 1] * L[i + 1] ** 3) / 4 - fromLeft(i) - fromRight(i + 1) - (i === 0 ? M0 * L[0] : 0) - (i === N - 1 ? Mn * L[N] : 0);
      }
      for (let i = 1; i < N; i++) {
        const f3 = a[i] / b[i - 1];
        b[i] -= f3 * c[i - 1];
        d[i] -= f3 * d[i - 1];
      }
      const x = new Array(N).fill(0);
      for (let i = N - 1; i >= 0; i--) x[i] = (d[i] - (i < N - 1 ? c[i] * x[i + 1] : 0)) / b[i];
      x.forEach((v, i) => M[i + 1] = v);
    }
    return L.map((l, i) => {
      var _a;
      const pl = (_a = pts == null ? void 0 : pts[i]) != null ? _a : [], VL = w[i] * l / 2 + pl.reduce((t, q) => t + q.P * (l - q.a) / l, 0) + (M[i + 1] - M[i]) / l, VR = w[i] * l + pl.reduce((t, q) => t + q.P, 0) - VL;
      if (!pl.length) {
        const x0 = Math.min(Math.max(VL / w[i], 0), l);
        return { ML: M[i], MR: M[i + 1], VL, VR, Msag: Math.max(0, M[i] + VL * x0 - w[i] * x0 * x0 / 2) };
      }
      const at = (x) => M[i] + VL * x - w[i] * x * x / 2 - pl.reduce((t, q) => t + (x > q.a ? q.P * (x - q.a) : 0), 0);
      let Msag = 0;
      for (const x of [...pl.map((q) => q.a), ...Array.from({ length: 81 }, (_, k) => l * k / 80)]) Msag = Math.max(Msag, at(x));
      return { ML: M[i], MR: M[i + 1], VL, VR, Msag };
    });
  }
  function envelope(L, wMax, wMin, ends = { max: [0, 0], min: [0, 0] }, pts) {
    const n3 = L.length, cases = [L.map(() => true)];
    if (n3 > 1) {
      cases.push(L.map((_, i) => i % 2 === 0), L.map((_, i) => i % 2 === 1));
      for (let s = 0; s + 1 < n3; s++) cases.push(L.map((_, i) => i === s || i === s + 1 || Math.abs(i - s) % 2 === 0 && i < s || (i - s - 1) % 2 === 0 && i > s + 1));
    }
    const spans = L.map(() => ({ Msag: 0, VL: 0, VR: 0 })), sup = new Array(n3 + 1).fill(0);
    let reactions = [];
    cases.forEach((cs, ci) => {
      const r = analyseContinuous(L, cs.map((on, i) => on ? wMax[i] : wMin[i]), -ends.max[0], -ends.max[1], pts);
      r.forEach((s, i) => {
        spans[i].Msag = Math.max(spans[i].Msag, s.Msag);
        spans[i].VL = Math.max(spans[i].VL, s.VL);
        spans[i].VR = Math.max(spans[i].VR, s.VR);
        sup[i] = Math.max(sup[i], -s.ML);
        sup[i + 1] = Math.max(sup[i + 1], -s.MR);
      });
      if (ci === 0) reactions = sup.map((_, i) => (i > 0 ? r[i - 1].VR : 0) + (i < n3 ? r[i].VL : 0));
    });
    if (ends.max[0] || ends.max[1]) analyseContinuous(L, wMax, -ends.min[0], -ends.min[1], pts).forEach((s, i) => {
      spans[i].Msag = Math.max(spans[i].Msag, s.Msag);
      spans[i].VL = Math.max(spans[i].VL, s.VL);
      spans[i].VR = Math.max(spans[i].VR, s.VR);
    });
    return { spans, sup, reactions };
  }
  function reactionsOf(L, w, c0 = { M: 0, V: 0 }, cn = { M: 0, V: 0 }, pts) {
    const r = analyseContinuous(L, w, -c0.M, -cn.M, pts);
    const out = [...r.map((s, i) => s.VL + (i > 0 ? r[i - 1].VR : 0)), r[r.length - 1].VR];
    out[0] += c0.V;
    out[out.length - 1] += cn.V;
    return out;
  }
  var LINK_SPACINGS = [300, 250, 200, 175, 150, 125, 100, 75];
  function tributaryWidth(p, edgeAlong, kind = "moment") {
    const lx = p.lx / 1e3, k = p.lx / p.ly, edgeIsShort = p.shortDir === edgeAlong;
    if (p.oneWay || p.ly / p.lx > 2) return edgeIsShort ? 0 : lx / 2;
    if (kind === "load") return edgeIsShort ? lx / 4 : lx / 2 * (1 - k / 2);
    return edgeIsShort ? lx / 3 : lx / 6 * (3 - k * k);
  }
  var beamDias = () => barMax() <= 14 ? [12, 14] : prefDias([14, 16, 20, 24]);
  var gapOf = (dia) => Math.max(dia, 25) + 10;
  var nMaxOf = (b, cover, link, dia) => Math.floor((b - 2 * (cover + link) + gapOf(dia)) / (dia + gapOf(dia)));
  function pickBars(As, b, cover, link, nMin, dias = beamDias()) {
    let best = null;
    for (const dia of dias) {
      const nMax = nMaxOf(b, cover, link, dia), n3 = Math.max(Math.min(nMin, nMax), Math.ceil(As / barArea(dia) - 1e-6));
      if (n3 > nMax) continue;
      const area = n3 * barArea(dia);
      if (!best || area < best.area - 1e-6 || Math.abs(area - best.area) < 1e-6 && n3 < best.n) best = { n: n3, dia, area };
    }
    return best;
  }
  function pickExtras(As, b, cover, link, nCont, dCont) {
    if (As <= 1e-6) return { n: 0, dia: dCont, area: 0, layers: 1 };
    let best = null;
    for (const dia of beamDias().filter((v) => v >= dCont)) {
      const n3 = Math.ceil(As / barArea(dia) - 1e-6), g = gapOf(dia), room = b - 2 * (cover + link);
      const one = nCont * dCont + n3 * dia + (nCont + n3 - 1) * g <= room, two = n3 <= nMaxOf(b, cover, link, dia);
      if (!one && !two) continue;
      const layers = one ? 1 : 2, n22 = layers === 2 ? Math.ceil(1.1 * As / barArea(dia) - 1e-6) : n3;
      if (layers === 2 && n22 > nMaxOf(b, cover, link, dia)) continue;
      const area = n22 * barArea(dia);
      if (!best || layers < best.layers || layers === best.layers && (area < best.area - 1e-6 || Math.abs(area - best.area) < 1e-6 && n22 < best.n)) best = { n: n22, dia, area, layers };
    }
    return best;
  }
  var beamTopArea = (bd, s) => {
    var _a, _b, _c;
    return ((_a = bd.nCont) != null ? _a : 2) * barArea(bd.topDia) + Math.max(0, s.nTop - ((_b = bd.nCont) != null ? _b : 2)) * barArea((_c = s.dTop) != null ? _c : bd.topDia);
  };
  var beamBotArea = (bd, s) => {
    var _a;
    return s.nBot * barArea((_a = s.dBot) != null ? _a : bd.botDia);
  };
  function topLayers(bd, s, P) {
    var _a, _b;
    const nC = (_a = bd.nCont) != null ? _a : 2, nE = Math.max(0, s.nTop - nC), dE = (_b = s.dTop) != null ? _b : bd.topDia;
    if (!nE) return 1;
    const gap = Math.max(bd.topDia, dE, 25) + 10, room = bd.b - 2 * (P.coverBeam + bd.linkDia);
    return nC * bd.topDia + nE * dE + (nC + nE - 1) * gap <= room ? 1 : 2;
  }
  function beamBottomAnchor(bd, s, P, m) {
    var _a;
    const dia = (_a = s.dBot) != null ? _a : bd.botDia, clear = s.nBot > 1 ? (bd.b - 2 * (P.coverBeam + bd.linkDia) - s.nBot * dia) / (s.nBot - 1) : bd.b;
    return anchorageReduced(dia, m, { ratio: s.asBot / beamBotArea(bd, s), cd: Math.min(clear / 2, P.coverBeam + bd.linkDia) }).lbd;
  }
  function beamBottomCurtail(bd, s, P, m) {
    var _a, _b;
    const i = bd.spans.indexOf(s), nC = Math.min(s.nBot, (_a = bd.nCont) != null ? _a : 2), nCut = s.nBot - nC;
    if (nCut <= 0 || i < 0) return null;
    const A2 = barArea((_b = s.dBot) != null ? _b : bd.botDia), cont = nC * A2;
    const atSup = (k) => {
      var _a2, _b2, _c;
      return (_c = (_b2 = (_a2 = bd.lateral) == null ? void 0 : _a2.botNeed) == null ? void 0 : _b2[k]) != null ? _c : P.seismicDCM ? 0.5 * beamTopArea(bd, bd.supports[k]) : 0;
    };
    if (cont < 0.25 * s.asBot || cont < atSup(i) || cont < atSup(i + 1)) return null;
    const rho = Math.min(1, cont / Math.max(s.asBot, 1e-6)), xc = (1 - Math.sqrt(1 - rho)) / 2 * s.span.L;
    const lbd = beamBottomAnchor(bd, s, P, m), start = Math.max(0, xc - 1.125 * bd.d - lbd), L = s.span.L - 2 * start;
    if (L > 0.9 * (s.span.L + 2 * lbd)) return null;
    return { nFull: nC, nCut, L: Math.ceil(L / 50) * 50, start };
  }
  function beamTopLap(bd, P, m) {
    var _a;
    const cont = ((_a = bd.nCont) != null ? _a : 2) * barArea(bd.topDia), need = Math.max(asMin(bd.b, bd.d, m), 0.25 * Math.max(...bd.supports.map((s) => s.asTop)));
    return anchorageReduced(bd.topDia, m, { ratio: need / cont, cd: P.coverBeam + bd.linkDia, goodBond: false }).lap;
  }
  function designBeamLine(line, slab2, P, m, hFloor = 0) {
    const pref = designBeamLine0(line, slab2, P, m, hFloor);
    if (barMax() >= 24) return pref;
    const free = withAnyBar(() => designBeamLine0(line, slab2, P, m, hFloor)), failed = (d) => d.warnings.some((w) => /could not be sized automatically/.test(w));
    if (!failed(pref) && pref.h <= free.h + 100 && pref.b <= free.b) return pref;
    if (failed(free) && !failed(pref)) return pref;
    free.anyBar = true;
    free.warnings.push(`Beam on axis ${line.axis}: bars larger than the preferred \xD8${barMax()} are used (\xD8${Math.max(free.botDia, free.topDia, ...free.spans.map((s) => {
      var _a;
      return (_a = s.dBot) != null ? _a : 0;
    }), ...free.supports.map((s) => {
      var _a;
      return (_a = s.dTop) != null ? _a : 0;
    }))}); with the preferred sizes it would have to be ${pref.b} x ${pref.h}.`);
    return free;
  }
  function designBeamLine0(line, slab2, P, m, hFloor = 0) {
    var _a, _b, _c, _d, _e, _f, _g;
    const Ls = line.spans.map((s) => s.L / 1e3);
    const maxL = Math.max(...line.spans.map((s) => s.L));
    const fixed = (_b = (_a = P.overrides) == null ? void 0 : _a.beams) == null ? void 0 : _b[`${line.dir}:${line.axis}`];
    let b = (_c = fixed == null ? void 0 : fixed.b) != null ? _c : P.beamWidth, last = null;
    const hMin = fixed ? Math.max(roundUp(fixed.h, 50), roundUp(hFloor, 50)) : Math.max(350, roundUp(hFloor, 50), roundUp(P.minBeamDepth, 50), slab2.h + 200, roundUp(maxL / 14, 50), roundUp(Math.max((_e = (_d = line.cantStart) == null ? void 0 : _d.L) != null ? _e : 0, (_g = (_f = line.cantEnd) == null ? void 0 : _f.L) != null ? _g : 0) / 6, 50));
    const hMax = line.spans.some((sp) => {
      var _a2;
      return (_a2 = sp.points) == null ? void 0 : _a2.some((pt) => pt.planted);
    }) ? 1800 : Math.max(900, roundUp(maxL / 10, 50));
    for (let iter = 0; iter < 40; iter++) {
      for (let h = hMin; h <= Math.max(hMax, hMin); h += 50) {
        const r = attempt(h);
        last = r.design;
        if (r.ok) {
          if (fixed && (r.design.b !== fixed.b || r.design.h !== roundUp(fixed.h, 50))) r.design.warnings.push(`Beam on axis ${line.axis}: the size you set (${fixed.b} x ${fixed.h}) does not work; ${r.design.b} x ${r.design.h} is used.`);
          return r.design;
        }
      }
      b += 50;
    }
    last.warnings.push(`Beam on axis ${line.axis} could not be sized automatically; check by hand.`);
    for (const sp of last.spans) {
      sp.sSupport || (sp.sSupport = 75);
      sp.sSpan || (sp.sSpan = 75);
    }
    return last;
    function attempt(h) {
      var _a2, _b2, _c2, _d2, _e2, _f2;
      const linkDia0 = 8, d = h - P.coverBeam - linkDia0 - 10;
      const loads = line.spans.map((s) => {
        var _a3, _b3, _c3;
        const wallKn = s.hasWall ? s.wallT && P.wallDensity ? (P.wallDensity * s.wallT / 1e3 + 0.8) * Math.max(0, (P.storeyHeight - h) / 1e3) : s.perimeter ? P.wallLoadExt : P.wallLoadInt : 0;
        const own = 25 * b * (h - slab2.h) / 1e6 + wallKn;
        const eg = (_a3 = s.extraG) != null ? _a3 : 0, eq = (_b3 = s.extraQ) != null ? _b3 : 0;
        let g = own + eg, q = eq, wReact = 1.35 * (own + eg) + 1.5 * eq, wSer = own + eg + eq;
        let gPt = 0;
        for (const pt of (_c3 = s.points) != null ? _c3 : []) gPt += 8 * pt.uls * pt.pos * (s.L - pt.pos) / s.L ** 3 * 1e3 / 1.35;
        for (const side of s.sides) {
          const t = tributaryWidth(side.panel, line.dir) * side.len / s.L;
          g += slab2.gk * t;
          q += slab2.qk * t;
          const tl = tributaryWidth(side.panel, line.dir, "load") * side.len / s.L;
          wReact += slab2.n * tl;
          wSer += (slab2.gk + slab2.qk) * tl;
        }
        return { g, q, wReact, wSer, own, gPt };
      });
      const ptsU = line.spans.map((s) => {
        var _a3;
        return ((_a3 = s.points) != null ? _a3 : []).map((pt) => ({ P: pt.uls, a: pt.pos / 1e3 }));
      }), ptsS = line.spans.map((s) => {
        var _a3;
        return ((_a3 = s.points) != null ? _a3 : []).map((pt) => ({ P: pt.ser, a: pt.pos / 1e3 }));
      });
      const hasPts = ptsU.some((q) => q.length);
      const cantLoad = (c) => {
        if (!c) return null;
        const Lc = c.L / 1e3, own = 25 * b * (h - slab2.h) / 1e6;
        let g = own, q = 0;
        for (const side of c.sides) {
          const t = tributaryWidth(side.panel, line.dir, "load") * side.len / c.L;
          g += slab2.gk * t;
          q += slab2.qk * t;
        }
        const Pu = c.points.reduce((a, p) => a + p.uls, 0), Ps = c.points.reduce((a, p) => a + p.ser, 0), wEd = 1.35 * g + 1.5 * q;
        return { Lc, wEd, Pu, own, M: wEd * Lc * Lc / 2 + Pu * Lc, V: wEd * Lc + Pu, Mmin: 1.35 * g * Lc * Lc / 2 + Math.min(Ps, Pu) * Lc, Mser: (g + q) * Lc * Lc / 2 + Ps * Lc, Vser: (g + q) * Lc + Ps };
      };
      const c0 = cantLoad(line.cantStart), cn = cantLoad(line.cantEnd);
      const env = envelope(Ls, loads.map((l) => 1.35 * l.g + 1.5 * l.q), loads.map((l) => 1.35 * l.g), { max: [(_a2 = c0 == null ? void 0 : c0.M) != null ? _a2 : 0, (_b2 = cn == null ? void 0 : cn.M) != null ? _b2 : 0], min: [(_c2 = c0 == null ? void 0 : c0.Mmin) != null ? _c2 : 0, (_d2 = cn == null ? void 0 : cn.Mmin) != null ? _d2 : 0] }, hasPts ? ptsU : void 0);
      const min = asMin(b, d, m) * (P.seismicDCM ? 0.5 / 0.26 : 1);
      let ok = true;
      const fSpan = env.spans.map((s) => flexure(s.Msag, b, d, m));
      const supM = env.sup.map((M, i) => {
        var _a3, _b3;
        return i === 0 ? (_a3 = c0 == null ? void 0 : c0.M) != null ? _a3 : 0.15 * env.spans[0].Msag : i === Ls.length ? (_b3 = cn == null ? void 0 : cn.M) != null ? _b3 : 0.15 * env.spans[Ls.length - 1].Msag : M;
      });
      const fSup = supM.map((M) => flexure(M, b, d, m));
      if ([...fSpan, ...fSup].some((f3) => !f3.ok)) ok = false;
      const asBot = fSpan.map((f3) => Math.max(f3.As, min)), asTop = fSup.map((f3) => Math.max(f3.As, min));
      const nCont = Math.max(2, Math.min(4, (_e2 = P.minBeamBars) != null ? _e2 : 2));
      const botPick = asBot.map((a) => pickBars(a, b, P.coverBeam, linkDia0, nCont));
      const contReq = Math.max(min, 0.25 * Math.max(...asTop)), Ltot = Ls.reduce((t, v) => t + v, 0) * 1e3;
      const exLen = (i) => 0.3 * ((i > 0 ? line.spans[i - 1].L : 0) + (i < Ls.length ? line.spans[i].L : 0)) || 0.3 * line.spans[0].L;
      let cont = null, extras = [], bestW = Infinity;
      for (const dc of beamDias()) {
        const cq = pickBars(contReq, b, P.coverBeam, linkDia0, nCont, [dc]);
        if (!cq) continue;
        const ex = asTop.map((a) => pickExtras(a - cq.n * barArea(dc), b, P.coverBeam, linkDia0, cq.n, dc));
        if (ex.some((q) => !q)) continue;
        const w = cq.area * Ltot + ex.reduce((t, q, i) => t + q.area * exLen(i) * (q.layers > 1 ? 1.15 : 1), 0);
        if (!cont || w < bestW - 1e-6) {
          cont = cq;
          extras = ex;
          bestW = w;
        }
      }
      const nC = cont ? Math.max(nCont, cont.n) : nCont, topDia = (_f2 = cont == null ? void 0 : cont.dia) != null ? _f2 : 24;
      if (!cont) extras = asTop.map(() => null);
      if (botPick.some((q) => !q) || !cont || extras.some((q) => !q)) ok = false;
      const dBot = botPick.map((q) => {
        var _a3;
        return (_a3 = q == null ? void 0 : q.dia) != null ? _a3 : 24;
      }), nBot = botPick.map((q, i) => {
        var _a3;
        return (_a3 = q == null ? void 0 : q.n) != null ? _a3 : Math.ceil(asBot[i] / barArea(24));
      }), botDia = Math.max(...dBot);
      const nTop = extras.map((q) => {
        var _a3;
        return nC + ((_a3 = q == null ? void 0 : q.n) != null ? _a3 : 0);
      }), dTop = extras.map((q) => {
        var _a3;
        return (_a3 = q == null ? void 0 : q.dia) != null ? _a3 : topDia;
      });
      const topArea = (i) => nC * barArea(topDia) + (nTop[i] - nC) * barArea(dTop[i]);
      const z = 0.9 * d, nu1 = 0.6 * (1 - m.fck / 250);
      let linkDia = linkDia0;
      const spacingFor = (V, As, dia) => {
        var _a3;
        const Asw = 2 * barArea(dia);
        let s = Math.min(0.75 * d, Asw / (0.08 * Math.sqrt(m.fck) / m.fyk * b));
        if (V > vRdc(b, d, As, m)) {
          const lim = b * z * nu1 * m.fcd / 1e3;
          if (V > lim / 2) return 0;
          const cot = V <= lim / 2.9 ? 2.5 : 1 / Math.tan(0.5 * Math.asin(2 * V / lim));
          s = Math.min(s, Asw * z * m.fyd * cot / (V * 1e3));
        }
        return (_a3 = LINK_SPACINGS.find((v) => v <= s)) != null ? _a3 : 0;
      };
      const design = (dia) => line.spans.map((s, i) => {
        var _a3, _b3;
        const VEd = Math.max(env.spans[i].VL, env.spans[i].VR), wEd = 1.35 * loads[i].g + 1.5 * loads[i].q, nearPt = ((_a3 = s.points) != null ? _a3 : []).length > 0;
        const As = nBot[i] * barArea(dBot[i]);
        const zone = roundUp(Math.max(1.5 * h, 0.2 * s.L), 50);
        let sSupport = spacingFor(VEd, As, dia);
        const sSpan = spacingFor(nearPt ? VEd : Math.max(0, VEd - wEd * zone / 1e3), As, dia);
        if (P.seismicDCM && sSupport)
          sSupport = (_b3 = LINK_SPACINGS.find((v) => v <= Math.min(sSupport, h / 4, 24 * dia, 225, 8 * Math.min(Math.min(...dBot), topDia)))) != null ? _b3 : 0;
        const K = Ls.length === 1 ? 1 : i === 0 || i === Ls.length - 1 ? 1.3 : 1.5;
        const ldLimit = spanDepthLimit(fSpan[i].As / (b * d), K, m) * Math.min(1.5, 500 / m.fyk * (As / fSpan[i].As)) * (s.L > 7e3 ? 7e3 / s.L : 1);
        return { span: s, gk: loads[i].g + loads[i].gPt, qk: loads[i].q, wEd, wReact: loads[i].wReact, ownG: loads[i].own, Msag: env.spans[i].Msag, VEd, asBot: asBot[i], nBot: nBot[i], dBot: dBot[i], zone, sSupport, sSpan, ld: s.L / d, ldLimit };
      });
      let spans = design(linkDia);
      if (spans.some((s) => !s.sSupport || !s.sSpan)) {
        linkDia = 10;
        spans = design(linkDia);
      }
      if (spans.some((s) => !s.sSupport || !s.sSpan || s.ld > s.ldLimit)) ok = false;
      const cantDesign = (c, i) => {
        var _a3;
        if (!c) return null;
        const As = topArea(i);
        let s = spacingFor(c.V, As, linkDia);
        if (P.seismicDCM && s) s = (_a3 = LINK_SPACINGS.find((v) => v <= Math.min(s, h / 4, 24 * linkDia, 225, 8 * Math.min(Math.min(...dBot), topDia)))) != null ? _a3 : 0;
        const ldLimit = spanDepthLimit(fSup[i].As / (b * d), 0.4, m) * Math.min(1.5, 500 / m.fyk * (As / fSup[i].As)), ld = c.Lc * 1e3 / d;
        if (!s || ld > ldLimit) ok = false;
        return { L: c.Lc * 1e3, wEd: c.wEd, P: c.Pu, M: c.M, V: c.V, s: s || 75, ld, ldLimit, ownUls: 1.35 * c.own * c.Lc };
      };
      const cants = [cantDesign(c0, 0), cantDesign(cn, Ls.length)];
      return {
        ok,
        design: {
          line,
          mark: "",
          b,
          h,
          d,
          botDia,
          topDia,
          linkDia,
          spans,
          cants,
          nCont: nC,
          supports: supM.map((M, i) => ({ M, asTop: asTop[i], nTop: nTop[i], dTop: dTop[i] })),
          reactions: reactionsOf(Ls, loads.map((l) => l.wReact), c0 != null ? c0 : void 0, cn != null ? cn : void 0, hasPts ? ptsU : void 0),
          reactionsSer: reactionsOf(Ls, loads.map((l) => l.wSer), c0 ? { M: c0.Mser, V: c0.Vser } : void 0, cn ? { M: cn.Mser, V: cn.Vser } : void 0, hasPts ? ptsS : void 0),
          warnings: []
        }
      };
    }
  }
  function linkSpacing(V, b, d, As, dia, m) {
    var _a;
    const Asw = 2 * barArea(dia), z = 0.9 * d;
    let s = Math.min(0.75 * d, Asw / (0.08 * Math.sqrt(m.fck) / m.fyk * b));
    if (V > vRdc(b, d, As, m)) {
      const lim = b * z * 0.6 * (1 - m.fck / 250) * m.fcd / 1e3;
      if (V > lim / 2) return 0;
      const cot = V <= lim / 2.9 ? 2.5 : 1 / Math.tan(0.5 * Math.asin(2 * V / lim));
      s = Math.min(s, Asw * z * m.fyd * cot / (V * 1e3));
    }
    return (_a = LINK_SPACINGS.find((v) => v <= s)) != null ? _a : 0;
  }
  function applyFrameMoments(bd, ends, P, m) {
    return bd.anyBar ? withAnyBar(() => applyFrameMoments0(bd, ends, P, m)) : applyFrameMoments0(bd, ends, P, m);
  }
  function applyFrameMoments0(bd, ends, P, m) {
    var _a;
    const n3 = bd.spans.length, Mtop = new Array(n3 + 1).fill(0), Mbot = new Array(n3 + 1).fill(0);
    const psi2 = psi2of(P), qW = 1.5 * psi0of(P);
    const worst = (h) => {
      const g = h[0] + psi2 * h[1], ex = Math.max(Math.abs(h[2]), Math.abs(h[3])), ey = Math.max(Math.abs(h[4]), Math.abs(h[5])), E = Math.max(ex + 0.3 * ey, ey + 0.3 * ex), W = 1.5 * Math.max(Math.abs(h[6]), Math.abs(h[7]));
      return { top: Math.max(g + E, 1.35 * h[0] + qW * h[1] + W, 1.35 * h[0] + 1.5 * h[1]), bot: Math.max(0, E - g, W - h[0]) };
    };
    bd.spans.forEach((s, i) => {
      var _a2;
      for (const fl of (_a2 = ends(s.span)) != null ? _a2 : []) {
        const a = worst(fl.hogA), b2 = worst(fl.hogB);
        Mtop[i] = Math.max(Mtop[i], a.top);
        Mbot[i] = Math.max(Mbot[i], a.bot);
        Mtop[i + 1] = Math.max(Mtop[i + 1], b2.top);
        Mbot[i + 1] = Math.max(Mbot[i + 1], b2.bot);
      }
    });
    const { b, d } = bd, nC = (_a = bd.nCont) != null ? _a : 2, cover = P.coverBeam;
    const nBotSup = new Array(n3 + 1).fill(2), botNeed = new Array(n3 + 1).fill(0);
    bd.supports.forEach((sup, i) => {
      if (Mtop[i] > sup.M) {
        const f3 = flexure(Mtop[i], b, d, m), ex = f3.ok ? pickExtras(f3.As - nC * barArea(bd.topDia), b, cover, bd.linkDia, nC, bd.topDia) : null;
        if (!f3.ok || !ex) bd.warnings.push(`Beam ${bd.mark || bd.line.axis}: the support moment with lateral load (${Mtop[i].toFixed(0)} kNm) is more than this section can carry; deepen the beam.`);
        else if (ex.layers > 1) bd.warnings.push(`Beam ${bd.mark || bd.line.axis}: ${nC + ex.n} top bars at a support need two layers.`);
        sup.M = Mtop[i];
        if (f3.ok && ex) {
          const have = beamTopArea(bd, sup);
          if (nC * barArea(bd.topDia) + ex.area > have) {
            sup.nTop = nC + ex.n;
            sup.dTop = ex.dia;
          }
          sup.asTop = Math.max(sup.asTop, f3.As);
        } else sup.nTop = Math.max(sup.nTop, 2 * nMaxOf(b, cover, bd.linkDia, bd.topDia));
      }
      const fb = flexure(Mbot[i], b, d, m);
      botNeed[i] = Math.max(fb.As, P.seismicDCM ? 0.5 * beamTopArea(bd, sup) : 0);
      nBotSup[i] = Math.ceil(botNeed[i] / barArea(bd.botDia) - 1e-6);
    });
    const shear = [];
    bd.spans.forEach((s, i) => {
      var _a2;
      const need = Math.max(botNeed[i], botNeed[i + 1]);
      if (need > beamBotArea(bd, s) + 1e-6) {
        const q = pickBars(need, b, cover, bd.linkDia, nC);
        if (q) {
          s.nBot = q.n;
          s.dBot = q.dia;
        } else {
          s.dBot = 24;
          s.nBot = Math.ceil(need / barArea(24));
        }
        s.asBot = Math.max(s.asBot, need);
      }
      const z = 0.9 * d, MR = (A2) => A2 * m.fyd * z / 1e6, Lcl = Math.max(1, (s.span.L - (s.span.a.b + s.span.b.b) / 2) / 1e3);
      const Vg = (s.gk + psi2of(P) * s.qk) * s.span.L / 2e3, Ab = beamBotArea(bd, s);
      const Vcap = P.seismicDCM ? Vg + Math.max(MR(beamTopArea(bd, bd.supports[i])) + MR(Ab), MR(beamTopArea(bd, bd.supports[i + 1])) + MR(Ab)) / Lcl : 0;
      shear.push(Vcap);
      if (Vcap > s.VEd) {
        let sp = linkSpacing(Vcap, b, d, Ab, bd.linkDia, m);
        if (P.seismicDCM && sp) sp = (_a2 = LINK_SPACINGS.find((v) => {
          var _a3;
          return v <= Math.min(sp, bd.h / 4, 24 * bd.linkDia, 225, 8 * Math.min((_a3 = s.dBot) != null ? _a3 : bd.botDia, bd.topDia));
        })) != null ? _a2 : 0;
        if (!sp) bd.warnings.push(`Beam ${bd.mark || bd.line.axis}: links cannot carry the capacity-design shear of ${Vcap.toFixed(0)} kN; deepen or widen the beam.`);
        else s.sSupport = Math.min(s.sSupport, sp);
        s.VEd = Vcap;
      }
    });
    bd.botDia = Math.max(...bd.spans.map((s) => {
      var _a2;
      return (_a2 = s.dBot) != null ? _a2 : bd.botDia;
    }));
    bd.lateral = { Mtop, Mbot, nBotSup, shear, botNeed };
  }

  // src/core/design/slab.ts
  var STOCK = 12e3;
  function topCurtailed(e, slabH) {
    return e.continuous && !e.cant && 2 * e.bar.spacing <= Math.min(3 * slabH, 400);
  }
  function bottomRuns(slab2) {
    const r50 = (v) => Math.ceil(v / 50) * 50, items = [];
    for (const p of slab2.panels) {
      const q = p.panel, xShort = q.shortDir === "X";
      items.push({ dir: "X", layer: xShort ? "B1" : "B2", bar: xShort ? p.botShort : p.botLong, panels: [p], a0: q.x0, a1: q.x1, c0: q.y0, c1: q.y1, pieces: [] });
      items.push({ dir: "Y", layer: xShort ? "B2" : "B1", bar: xShort ? p.botLong : p.botShort, panels: [p], a0: q.y0, a1: q.y1, c0: q.x0, c1: q.x1, pieces: [] });
    }
    items.sort((u, v) => u.dir === v.dir ? u.c0 - v.c0 || u.c1 - v.c1 || u.a0 - v.a0 : u.dir < v.dir ? -1 : 1);
    const runs = [];
    for (const it of items) {
      const last = runs[runs.length - 1];
      if (last && last.dir === it.dir && last.layer === it.layer && last.bar.dia === it.bar.dia && last.bar.spacing === it.bar.spacing && Math.abs(last.c0 - it.c0) < 1 && Math.abs(last.c1 - it.c1) < 1 && Math.abs(last.a1 - it.a0) < 1) {
        last.panels.push(it.panels[0]);
        last.a1 = it.a1;
      } else runs.push(it);
    }
    for (const r of runs) {
      const ext = 20 * r.bar.dia, spans = r.panels.map((p) => r.dir === "X" ? p.panel.x1 - p.panel.x0 : p.panel.y1 - p.panel.y0);
      let cur = 0;
      const lap = 50 * r.bar.dia;
      for (const s of spans) {
        if (cur && cur + s + ext > STOCK) {
          r.pieces.push(r50(cur + ext + (r.pieces.length ? lap : 0)));
          cur = 0;
        }
        cur += s;
      }
      r.pieces.push(r50(cur + ext + (r.pieces.length ? lap : 0)));
    }
    return runs;
  }
  var DIAS = [8, 10, 12, 16];
  var SPACINGS2 = [300, 250, 200, 175, 150, 125, 100];
  var officeMax = Infinity;
  var officeDia = 8;
  function setSlabMaxSpacing(v, minDia) {
    officeMax = v && v >= 100 ? v : Infinity;
    officeDia = minDia && minDia >= 8 ? minDia : 8;
  }
  function pickSlabBar(As, sMax) {
    let best = null;
    for (const dia of prefDias(DIAS.filter((v) => v >= officeDia))) for (const spacing of SPACINGS2) {
      if (spacing > sMax || spacing > officeMax || dia < officeDia) continue;
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= As && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best != null ? best : { dia: 16, spacing: 100, As: barArea(16) * 10 };
  }
  function twoWayCoefficients(ratio, shortCont, longCont) {
    const nd = 4 - shortCont - longCont;
    const by = (24 + 2 * nd + 1.5 * nd * nd) / 1e3;
    const b12 = (c) => c ? 4 / 3 * by : 0;
    const sumY = Math.sqrt(by + b12(shortCont >= 1 ? 1 : 0)) + Math.sqrt(by + b12(shortCont >= 2 ? 1 : 0));
    const gamma = 2 / 9 * (3 - Math.sqrt(18) / ratio * sumY);
    const k = longCont === 2 ? 2 * Math.sqrt(7 / 3) : longCont === 1 ? Math.sqrt(7 / 3) + 1 : 2;
    return { bx: gamma / (k * k), by };
  }
  function designSlab(model, P, m) {
    setSlabMaxSpacing(P.slabMaxSpacing, P.minSlabBar);
    const maxLx = Math.max(...model.panels.map((p) => p.lx));
    let res;
    for (let h = Math.max(120, P.minSlabThickness, roundUp(maxLx / 32, 10)); h <= 400; h += 10) {
      res = tryThickness(model, P, m, h);
      if (res.ok) break;
    }
    if (!res.ok) res.warnings.push("Slab does not satisfy deflection/shear at 400 mm thickness: add secondary beams or reduce spans.");
    return res;
  }
  function tryThickness(model, P, m, h) {
    const gk = 25 * h / 1e3 + P.finishes + P.partitions, qk = P.qk, n3 = 1.35 * gk + 1.5 * qk;
    const dShort = h - P.coverSlab - 5, dLong = dShort - 10;
    const sMain = Math.min(2 * h, 250), sSec = Math.min(3 * h, 400);
    const min = (d) => asMin(1e3, d, m);
    const edges = /* @__PURE__ */ new Map();
    const cuts = (vals) => [...new Set(vals.map((v) => Math.round(v)))].sort((a, b) => a - b);
    const xCuts = cuts(model.panels.flatMap((p) => [p.x0, p.x1])), yCuts = cuts(model.panels.flatMap((p) => [p.y0, p.y1]));
    const marks = /* @__PURE__ */ new Map();
    let ok = true;
    const panels = model.panels.map((p) => {
      var _a;
      const lx = p.lx / 1e3, ratio = p.ly / p.lx;
      const xIsShort = p.shortDir === "X";
      const longCont = xIsShort ? +p.cont.l + +p.cont.r : +p.cont.b + +p.cont.t;
      const shortCont = xIsShort ? +p.cont.b + +p.cont.t : +p.cont.l + +p.cont.r;
      const twoWay = ratio <= 2;
      let bx, by, supShort, supLong;
      if (twoWay) {
        ({ bx, by } = twoWayCoefficients(ratio, shortCont, longCont));
        supShort = longCont ? 4 / 3 * bx : 0;
        supLong = shortCont ? 4 / 3 * by : 0;
      } else {
        bx = [0.125, 0.086, 0.063][longCont];
        by = 0;
        supShort = longCont ? 0.086 : 0;
        supLong = 0;
      }
      const w = n3 * lx * lx;
      const fS = flexure(bx * w, 1e3, dShort, m);
      const kS = (_a = model.skewFactor) != null ? _a : 1, kShort = kS, kLong = kS;
      const asShort = Math.max(fS.As * kShort, min(dShort));
      const asLong = twoWay ? Math.max(flexure(by * w, 1e3, dLong, m).As * kLong, min(dLong)) : Math.max(0.2 * asShort, min(dLong));
      const botShort = pickSlabBar(asShort, sMain), botLong = pickSlabBar(asLong, twoWay ? sMain : sSec);
      const K = [1, 1.3, 1.5][longCont];
      const ldLimit = spanDepthLimit(fS.As / (1e3 * dShort), K, m) * Math.min(1.5, 500 / m.fyk * (botShort.As / fS.As));
      const ld = p.lx / dShort;
      const shearOk = 0.6 * n3 * lx <= vRdc(1e3, dShort, botShort.As, m);
      const deflOk = ld <= ldLimit;
      if (!deflOk || !shearOk || !fS.ok) ok = false;
      const ax = p.x1 - p.x0, ay = p.y1 - p.y0;
      const edge = (orient, c, cont, side) => {
        var _a2;
        const spanIsShort = orient === "V" === xIsShort;
        const d = spanIsShort ? dShort : dLong;
        const span = orient === "V" ? ax : ay;
        const as = cont ? Math.max(flexure((spanIsShort ? supShort : supLong) * w, 1e3, d, m).As * kS, min(d)) : Math.max(0.25 * (spanIsShort ? asShort : asLong), min(d));
        const ext = roundUp((cont ? 0.3 : 0.2) * span, 50);
        const [lo, hi, at] = orient === "V" ? [c[1], c[3], c[0]] : [c[0], c[2], c[1]], pts = (orient === "V" ? yCuts : xCuts).filter((v) => v > lo - 1 && v < hi + 1);
        for (let i = 0; i + 1 < pts.length; i++) {
          const id = `${orient}|${Math.round(at)}|${pts[i]}|${pts[i + 1]}`;
          const e = (_a2 = edges.get(id)) != null ? _a2 : orient === "V" ? { orient, x0: at, y0: pts[i], x1: at, y1: pts[i + 1], continuous: cont, asReq: 0, bar: botShort, extNeg: 0, extPos: 0 } : { orient, x0: pts[i], y0: at, x1: pts[i + 1], y1: at, continuous: cont, asReq: 0, bar: botShort, extNeg: 0, extPos: 0 };
          e.asReq = Math.max(e.asReq, as);
          e.continuous = e.continuous || cont;
          if (side === "neg") e.extNeg = ext;
          else e.extPos = ext;
          edges.set(id, e);
        }
      };
      edge("V", [p.x0, p.y0, p.x0, p.y1], p.cont.l, "pos");
      edge("V", [p.x1, p.y0, p.x1, p.y1], p.cont.r, "neg");
      edge("H", [p.x0, p.y0, p.x1, p.y0], p.cont.b, "pos");
      edge("H", [p.x0, p.y1, p.x1, p.y1], p.cont.t, "neg");
      const sig = `${Math.round(ax)}x${Math.round(ay)}|${botShort.dia}@${botShort.spacing}|${botLong.dia}@${botLong.spacing}`;
      if (!marks.has(sig)) marks.set(sig, `S${marks.size + 1}`);
      return {
        panel: p,
        mark: marks.get(sig),
        type: twoWay ? "two-way" : "one-way",
        bx,
        by,
        mShort: bx * w,
        mLong: by * w,
        supShort: supShort * w,
        supLong: supLong * w,
        asShort,
        asLong,
        botShort,
        botLong,
        ld,
        ldLimit,
        deflOk,
        shearOk
      };
    });
    const onSupport = (e) => {
      var _a;
      const mx = (e.x0 + e.x1) / 2, my = (e.y0 + e.y1) / 2;
      return model.beams.some((b) => b.spans.some((sp) => e.orient === "V" ? b.dir === "Y" && Math.abs(sp.a.x - mx) < 1 && my > Math.min(sp.a.y, sp.b.y) - 1 && my < Math.max(sp.a.y, sp.b.y) + 1 : b.dir === "X" && Math.abs(sp.a.y - my) < 1 && mx > Math.min(sp.a.x, sp.b.x) - 1 && mx < Math.max(sp.a.x, sp.b.x) + 1)) || ((_a = model.shearWalls) != null ? _a : []).some((w) => mx > w.x0 - 300 && mx < w.x1 + 300 && my > w.y0 - 300 && my < w.y1 + 300);
    };
    const edgeList = model.beams.length ? [...edges.values()].filter(onSupport) : [...edges.values()];
    for (const e of edgeList) e.bar = pickSlabBar(e.asReq, sMain);
    return { h, dShort, dLong, gk, qk, n: n3, panels, edges: edgeList, ok, warnings: [] };
  }

  // src/core/design/cantilever.ts
  function designCornerBalcony(c, A2, B, P, m) {
    const ax = c.ax / 1e3, ay = c.ay / 1e3, h = Math.max(A2.h, B.h), n3 = Math.max(A2.n, B.n);
    const W = n3 * ax * ay + 1.35 * P.parapetLoad * (ax + ay), Wser = (Math.max(A2.gk, B.gk) + Math.max(A2.qk, B.qk)) * ax * ay + P.parapetLoad * (ax + ay);
    let ok = true;
    const strip = (cd, proj, other) => {
      const width = Math.min(other, 1), M = cd.M + W / 2 * (proj / 2) / width, f3 = flexure(M, 1e3, cd.d, m), top2 = pickSlabBar(Math.max(f3.As, cd.asReq), Math.min(2 * cd.h, 250));
      if (!f3.ok || top2.As < f3.As) ok = false;
      if (!cd.corner || M > cd.corner.M) cd.corner = { width: width * 1e3, M, top: top2 };
      return top2;
    };
    const tA = strip(A2, ay, ax), tB = strip(B, ax, ay), top = tA.As >= tB.As ? tA : tB;
    return { corner: c, mark: "", h, W, Wser, top, bottom: A2.bottom.As >= B.bottom.As ? A2.bottom : B.bottom, ok: ok && A2.ok && B.ok && Math.max(c.ax, c.ay) <= 2e3 };
  }
  function designCantilever(c, slab2, P, m, backSpan) {
    const L = c.Lc / 1e3, qk = Math.max(P.qk, P.balconyQk);
    let res;
    for (let h = slab2.h; h <= 350; h = roundUp(h + 1, 25)) {
      const d = h - P.coverSlab - 5, gk = 25 * h / 1e3 + P.finishes, n3 = 1.35 * gk + 1.5 * qk;
      const M = n3 * L * L / 2 + 1.35 * P.parapetLoad * L, V = n3 * L + 1.35 * P.parapetLoad;
      const f3 = flexure(M, 1e3, d, m), min = asMin(1e3, d, m), asReq = Math.max(f3.As, min);
      const top = pickSlabBar(asReq, Math.min(2 * h, 250));
      const ldLimit = spanDepthLimit(f3.As / (1e3 * d), 0.4, m) * Math.min(1.5, 500 / m.fyk * (top.As / f3.As)), ld = c.Lc / d;
      const ok = f3.ok && ld <= ldLimit && V <= vRdc(1e3, d, top.As, m);
      res = {
        cant: c,
        mark: "",
        h,
        d,
        gk,
        qk,
        n: n3,
        M,
        V,
        asReq,
        top,
        dist: pickSlabBar(Math.max(0.2 * top.As, min), Math.min(3 * h, 400)),
        bottom: pickSlabBar(min, Math.min(3 * h, 400)),
        anchor: roundUp(Math.max(1.5 * c.Lc, 0.3 * backSpan), 50),
        ld,
        ldLimit,
        ok,
        lineG: gk * L + P.parapetLoad,
        lineQ: qk * L
      };
      if (ok) break;
    }
    return res;
  }

  // src/core/design/column.ts
  var N_BARS = [4, 6, 8, 10, 12, 16, 20];
  var DIAS2 = [12, 14, 16, 20, 24];
  function arrangement(n3, b, h) {
    switch (n3) {
      case 4:
        return [2, 0];
      case 6:
        return b >= h ? [3, 0] : [2, 1];
      case 8:
        return [3, 1];
      case 10:
        return b >= h ? [4, 1] : [3, 2];
      case 12:
        return [4, 2];
      case 16:
        return [5, 3];
      case 20:
        return [6, 4];
      default:
        return [4, 2];
    }
  }
  function sectionMRd(width, depth, layers, N, m) {
    const forces = (x) => {
      const a = Math.min(0.8 * x, depth), C = m.fcd * width * a;
      let F = C, M = C * (depth / 2 - a / 2);
      for (const [y, As] of layers) {
        const sig = Math.max(-m.fyd, Math.min(m.fyd, 2e5 * 35e-4 * (x - y) / x));
        F += sig * As;
        M += sig * As * (depth / 2 - y);
      }
      return { F, M };
    };
    let lo = 1, hi = 4 * depth;
    for (let i = 0; i < 60; i++) {
      const x = (lo + hi) / 2;
      if (forces(x).F > N) hi = x;
      else lo = x;
    }
    return forces((lo + hi) / 2).M;
  }
  function layersFor(b, h, nb, ns, dia, e, along) {
    const A2 = barArea(dia);
    if (along === "h") {
      const layers2 = [[e, nb * A2], [h - e, nb * A2]];
      for (let i = 1; i <= ns; i++) layers2.push([e + (h - 2 * e) * i / (ns + 1), 2 * A2]);
      return { width: b, depth: h, layers: layers2 };
    }
    const layers = [[e, (ns + 2) * A2], [b - e, (ns + 2) * A2]];
    for (let i = 1; i <= nb - 2; i++) layers.push([e + (b - 2 * e) * i / (nb - 1), 2 * A2]);
    return { width: h, depth: b, layers };
  }
  function designColumn(col, floorReaction, floorReactionSer, P, m, braced = true, ff, actions, minSize) {
    var _a, _b, _c, _d;
    const warnings = [];
    const factor = actions ? 1 : col.pos === "interior" ? 1.25 : col.pos === "edge" ? 1.5 : 2;
    const sigS = Math.min(m.fyd, 400);
    const l0f = braced ? 0.85 : 1.5;
    const above = (k) => ff ? ff.slice(k - 1).reduce((a, b2) => a + b2, 0) : P.storeys - k + 1;
    const storey = (b2, h2, k, below) => {
      var _a2, _b2, _c2;
      const floors = above(k), l0 = l0f * storeyH(P, k), hAbove = totalHeight(P) - levelOf(P, k - 1);
      const Ac = b2 * h2, NEd = floors * floorReaction + 1.35 * 25 * Ac * hAbove / 1e9 + ((_b2 = (_a2 = col.top) == null ? void 0 : _a2.uls) != null ? _b2 : 0);
      const combos = (_c2 = actions == null ? void 0 : actions(k)) != null ? _c2 : [{ name: "1.35G + 1.5Q", nFactor: 1, dN: 0, Mb: 0, Mh: 0 }];
      const Nmax = Math.max(...combos.map((c) => c.nFactor * NEd + c.dN), NEd);
      const asReq = Math.max((Nmax * factor * 1e3 - m.fcd * Ac) / (sigS - m.fcd), 0.1 * Nmax * 1e3 / m.fyd, (P.seismicDCM ? 0.01 : 2e-3) * Ac);
      if (asReq > 0.03 * Ac) return null;
      const hmin = Math.min(b2, h2), lambda = l0 / (hmin / Math.sqrt(12)), lambdaLim = 20 * 0.7 * 1.1 * 0.7 / Math.sqrt(NEd * 1e3 / (Ac * m.fcd));
      const fits = (n3, dia) => {
        const [nb, ns] = arrangement(n3, b2, h2), gap = Math.max(dia, 25), c = P.coverCol + 8;
        if (P.seismicDCM && ((b2 - 2 * c - dia) / (nb - 1) > 200 || (h2 - 2 * c - dia) / (ns + 1) > 200)) return false;
        return nb * dia + (nb - 1) * gap <= b2 - 2 * c && (ns + 2) * dia + (ns + 1) * gap <= h2 - 2 * c;
      };
      const opts = N_BARS.flatMap((n3) => DIAS2.map((dia) => ({ n: n3, dia, As: n3 * barArea(dia) }))).filter((o) => o.As >= asReq && fits(o.n, o.dia) && (P.seismicDCM ? o.n >= 8 : Math.max(b2, h2) < 450 || o.n >= 6)).filter((o) => o.As <= 0.04 * Ac).filter((o) => !below || o.n <= below.n && o.dia <= below.dia).sort((p, q) => Number(p.dia > barMax()) - Number(q.dia > barMax()) || p.As - q.As || p.n - q.n);
      for (const o of opts) {
        const [nb, ns] = arrangement(o.n, b2, h2), linkDia = Math.max(8, Math.ceil(o.dia / 4 / 2) * 2), e = P.coverCol + linkDia + o.dia / 2;
        const omega = o.As * m.fyd / (Ac * m.fcd), NRd = (m.fcd * Ac + o.As * m.fyd) / 1e3;
        const secB = layersFor(b2, h2, nb, ns, o.dia, e, "b"), secH = layersFor(b2, h2, nb, ns, o.dia, e, "h");
        const moment = (N, M0, depth) => {
          const lam = l0 / (depth / Math.sqrt(12)), nRel = Math.max(1e-6, N * 1e3 / (Ac * m.fcd)), lim = 20 * 0.7 * 1.1 * 0.7 / Math.sqrt(nRel);
          const Kr = Math.min(1, Math.max(0, (1 + omega - nRel) / (1 + omega - 0.4))), Kphi = Math.max(1, 1 + (0.35 + m.fck / 200 - lam / 150) * 2);
          const e2 = lam > lim ? Kr * Kphi * (m.fyd / 2e5) / (0.45 * (depth - e)) * (l0 * l0) / 10 : 0;
          return { M: Math.max(N * Math.max(depth / 30, 20) / 1e3, Math.abs(M0) + N * (l0 / 400 + e2) / 1e3), e2 };
        };
        let worst = { util: 0, combo: "", MEd: 0, MRd: 1, e2: 0 };
        for (const c of combos) {
          const N = Math.max(0, c.nFactor * NEd + c.dN);
          const offB = floorReaction * Math.abs(col.cx - col.x) / 2e3, offH = floorReaction * Math.abs(col.cy - col.y) / 2e3;
          const mb = moment(N, Math.abs(c.Mb) + offB, b2), mh = moment(N, Math.abs(c.Mh) + offH, h2);
          const Rb = sectionMRd(secB.width, secB.depth, secB.layers, N * 1e3, m) / 1e6, Rh = sectionMRd(secH.width, secH.depth, secH.layers, N * 1e3, m) / 1e6;
          let util, gov = mb.M / Rb >= mh.M / Rh ? { MEd: mb.M, MRd: Rb, e2: mb.e2 } : { MEd: mh.M, MRd: Rh, e2: mh.e2 };
          if (actions) {
            const r = N / NRd, a = r <= 0.1 ? 1 : r <= 0.7 ? 1 + 0.5 * (r - 0.1) / 0.6 : Math.min(2, 1.5 + 0.5 * (r - 0.7) / 0.3);
            util = Math.pow(Math.max(0, mb.M / Rb), a) + Math.pow(Math.max(0, mh.M / Rh), a);
          } else {
            const weak = b2 <= h2 ? { MEd: mb.M, MRd: Rb, e2: mb.e2 } : { MEd: mh.M, MRd: Rh, e2: mh.e2 };
            gov = weak;
            util = weak.MEd / weak.MRd;
          }
          if (!(Rb > 0) || !(Rh > 0)) util = 99;
          if (util > worst.util) worst = { util, combo: c.name, ...gov };
        }
        if (worst.util > 1) continue;
        const floor25 = (v) => Math.max(75, Math.floor(v / 25) * 25);
        const s = floor25(Math.min(20 * o.dia, hmin, 400));
        const b02 = hmin - 2 * P.coverCol - linkDia;
        const sCrit = floor25(P.seismicDCM ? Math.min(0.6 * s, b02 / 2, 175, 8 * o.dia) : 0.6 * s);
        let linkC = linkDia, sC = sCrit;
        if (P.seismicDCM && k === 1) {
          const c0 = P.coverCol + linkDia / 2, bb = b2 - 2 * c0, hh = h2 - 2 * c0, nu = NEd * 1e3 / (Ac * m.fcd), mu = 2 * (braced ? 3 : 3.9) - 1;
          const need = 30 * mu * nu * (m.fyd / 2e5) * (Math.max(b2, h2) / (Math.max(b2, h2) - 2 * c0)) - 0.035;
          const an = 1 - (2 * bb * bb / Math.max(1, nb - 1) + 2 * hh * hh / (ns + 1)) / (6 * bb * hh);
          const ok = (dia, sp) => {
            const w = barArea(dia) * (nb * hh + (ns + 2) * bb) / (bb * hh * sp) * (m.fyd / m.fcd);
            return w >= 0.08 && an * (1 - sp / (2 * bb)) * (1 - sp / (2 * hh)) * w >= need;
          };
          let found = false;
          search: for (const dia of [linkDia, 10, 12].filter((v) => v >= linkDia)) for (let sp = sCrit; sp >= 75; sp -= 25) if (ok(dia, sp)) {
            linkC = dia;
            sC = sp;
            found = true;
            break search;
          }
          if (!found) {
            linkC = 12;
            sC = 75;
            if (!warnings.some((w) => /confinement/.test(w))) warnings.push(`Column ${b2}x${h2}: the confinement steel required at the base by ES EN 1998-1 5.4.3.2.2 cannot be reached with \xD812 links at 75 mm (axial load ratio ${nu.toFixed(2)}): enlarge the column.`);
          }
        }
        return { ...o, b: b2, h: h2, nb, ns, linkDia: linkC, s, sCrit: sC, NEd, asReq, lambda, lambdaLim, ...worst };
      }
      return null;
    };
    const b0 = Math.max(col.b, P.minColumn), h0 = Math.max(col.h, P.minColumn);
    let b = Math.max(b0, (_a = minSize == null ? void 0 : minSize.b) != null ? _a : 0), h = Math.max(h0, (_b = minSize == null ? void 0 : minSize.h) != null ? _b : 0);
    const ratio = P.rateSteel > 0 && P.rateConcrete > 0 ? P.rateSteel * 7850 / P.rateConcrete : 90;
    for (let iter = 0; iter < 30; iter++, b += 50, h += 50) {
      let g = storey(b, h, 1);
      if (!g) continue;
      for (let up = 0; up < 2 && g.As > 0.02 * b * h; up++) {
        const t = storey(b + 50, h + 50, 1);
        if (!t || t.As * ratio + (b + 50) * (h + 50) >= g.As * ratio + b * h) break;
        b += 50;
        h += 50;
        g = t;
      }
      const lvl = (k, u) => ({ storey: k, b: u.b, h: u.h, NEd: u.NEd, n: u.n, dia: u.dia, As: u.As, nb: u.nb, ns: u.ns, linkDia: u.linkDia, s: u.s, sCrit: u.sCrit, MEd: u.MEd, MRd: u.MRd, util: u.util, combo: u.combo });
      const build = (reduce) => {
        var _a2, _b2, _c2;
        const levels2 = [lvl(1, g)];
        for (let k = 2; k <= P.storeys; k++) {
          const prev = levels2[levels2.length - 1];
          let u = null;
          if (reduce) for (let cut = Math.min(prev.b - b0, prev.h - h0); cut >= 50 && !u; cut -= 50) {
            const t = storey(prev.b - cut, prev.h - cut, k);
            if (t && t.As <= 0.025 * t.b * t.h && t.As <= prev.As + 1e-6) u = t;
          }
          u != null ? u : u = (_a2 = storey(prev.b, prev.h, k, prev)) != null ? _a2 : storey(prev.b, prev.h, k);
          levels2.push(u ? lvl(k, u) : { ...prev, storey: k, NEd: above(k) * floorReaction + 1.35 * 25 * prev.b * prev.h * (totalHeight(P) - levelOf(P, k - 1)) / 1e9 + ((_c2 = (_b2 = col.top) == null ? void 0 : _b2.uls) != null ? _c2 : 0) });
        }
        for (let k = levels2.length - 2; k >= 0; k--) if (levels2[k + 1].b === levels2[k].b && levels2[k + 1].As > levels2[k].As + 1e-6) levels2[k] = { ...levels2[k + 1], storey: levels2[k].storey, NEd: levels2[k].NEd };
        return levels2;
      };
      let levels = build(P.reduceColumns);
      if (levels.some((l, i) => i > 0 && l.As > levels[i - 1].As + 1e-6)) levels = build(false);
      const g1 = levels[0];
      const Nser = above(1) * floorReactionSer + 25 * b * h * totalHeight(P) / 1e9 + ((_d = (_c = col.top) == null ? void 0 : _c.ser) != null ? _d : 0);
      const lCrit = Math.ceil(Math.max(Math.max(b, h), tallestStorey(P) / 6, 450) / 50) * 50;
      return {
        col,
        mark: "",
        NEd: g.NEd,
        Nser,
        factor,
        b,
        h,
        n: g1.n,
        dia: g1.dia,
        As: g1.As,
        asReq: g.asReq,
        nb: g1.nb,
        ns: g1.ns,
        linkDia: g1.linkDia,
        s: g1.s,
        sCrit: g1.sCrit,
        lCrit,
        lambda: g.lambda,
        lambdaLim: g.lambdaLim,
        slender: g.lambda > g.lambdaLim,
        braced,
        MEd: g.MEd,
        MRd: g.MRd,
        e2: g.e2,
        util: g.util,
        combo: g.combo,
        analysed: !!actions,
        levels,
        warnings
      };
    }
    throw new Error("Column could not be sized: the axial load is beyond the range of this tool.");
  }
  function levelGroups(c) {
    const out = [];
    for (const l of c.levels) {
      const g = out[out.length - 1];
      if (g && g.level.b === l.b && g.level.h === l.h && g.level.n === l.n && g.level.dia === l.dia && g.level.s === l.s && g.level.sCrit === l.sCrit) g.to = l.storey;
      else out.push({ from: l.storey, to: l.storey, level: l });
    }
    return out;
  }

  // src/core/design/fbeam.ts
  var pick = (as) => {
    let best = null;
    for (const dia of prefDias([12, 14, 16, 20, 24])) for (const spacing of [250, 200, 175, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function soilBeam(L, loads) {
    const R = loads.reduce((a, l) => a + l.N, 0), xr = loads.reduce((a, l) => a + l.N * l.x, 0) / R;
    const k = 12 * R * (xr - L / 2) / L ** 3, w0 = R / L - k * L / 2;
    return {
      w: (x) => w0 + k * x,
      V: (x) => w0 * x + k * x * x / 2 - loads.reduce((a, l) => a + (l.x < x ? l.N : 0), 0),
      M: (x) => w0 * x * x / 2 + k * x ** 3 / 6 - loads.reduce((a, l) => a + (l.x < x ? l.N * (x - l.x) : 0), 0)
    };
  }
  function designFoundationBeam(kind, dir, axis, cols, P, m, endLimit = [Infinity, Infinity]) {
    const pos = (c) => (dir === "X" ? c.col.x : c.col.y) - (dir === "X" ? cols[0].col.x : cols[0].col.y);
    const cAlong = (c) => dir === "X" ? c.b : c.h, cAcross = (c) => dir === "X" ? c.h : c.b;
    const Lt = pos(cols[cols.length - 1]), Nser = cols.reduce((a, c) => a + c.Nser, 0), NEd = cols.reduce((a, c) => a + c.NEd, 0);
    const xbar = cols.reduce((a, c) => a + c.Nser * pos(c), 0) / Nser;
    const minEnd = kind === "combined" ? 500 : 600, maxEnd = kind === "combined" ? 2500 : 2e3, skew = Lt - 2 * xbar;
    const lim = (v, l) => l < v ? Math.max(150, Math.floor(l / 50) * 50) : roundUp(v, 50);
    const e1 = lim(Math.min(maxEnd, minEnd + Math.max(0, skew)), endLimit[0]), e2 = lim(Math.min(maxEnd, minEnd + Math.max(0, -skew)), endLimit[1]);
    const L = e1 + Lt + e2, ecc = Math.abs(e1 + xbar - L / 2), fac = 1 + 6 * ecc / L;
    const B = Math.max(kind === "combined" ? 1e3 : 800, roundUp(1.08 * Nser * fac / (P.soilBearing * (L / 1e3)) * 1e3, 100));
    const pSer = 1.08 * Nser * fac / (B / 1e3 * (L / 1e3));
    const sb = soilBeam(L / 1e3, cols.map((c) => ({ x: (e1 + pos(c)) / 1e3, N: c.NEd })));
    let res;
    for (let h = 400; h <= 1500; h += 50) {
      const d = h - P.coverFooting - 20;
      let Mbot = 0, Mtop = 0, Vd = 0;
      for (let x = 0; x <= L / 1e3 + 1e-9; x += 0.05) {
        const M = sb.M(x);
        Mbot = Math.max(Mbot, M);
        Mtop = Math.max(Mtop, -M);
      }
      for (const c of cols) for (const s of [-1, 1]) {
        const x = (e1 + pos(c) + s * (cAlong(c) / 2 + d)) / 1e3;
        if (x > 0 && x < L / 1e3) Vd = Math.max(Vd, Math.abs(sb.V(x)));
      }
      const fB = flexure(Mbot, B, d, m), fT = flexure(Mtop, B, d, m), min = asMin(1e3, d, m), Bm = B / 1e3;
      const pMax = Math.max(sb.w(0), sb.w(L / 1e3)) / Bm;
      const at = Math.max(...cols.map((c) => (B - cAcross(c)) / 2));
      const heavy = (As) => ({ dia: 25, spacing: 100, As: Math.max(As, barArea(25) * 10) });
      const pB = pick(Math.max(fB.As / Bm, min)), pT = pick(Math.max(fT.As / Bm, min)), pX = pick(Math.max(flexure(pMax * (at / 1e3) ** 2 / 2, 1e3, d - 20, m).As, min));
      const bottomL = pB != null ? pB : heavy(fB.As / Bm), topL = pT != null ? pT : heavy(fT.As / Bm), bottomT = pX != null ? pX : heavy(min), barsOk = !!pB && !!pT && !!pX;
      const shearRatio = Vd / vRdc(B, d, bottomL.As * Bm, m);
      const rho = Math.sqrt(bottomL.As / (1e3 * d) * (bottomT.As / (1e3 * d))), v = vRdcPunch(d, rho, m);
      let punchRatio = 0;
      for (const c of cols) {
        const u0 = 2 * (c.b + c.h);
        punchRatio = Math.max(punchRatio, 1.15 * c.NEd * 1e3 / (u0 * d) / (0.5 * 0.6 * (1 - m.fck / 250) * m.fcd));
        for (let t = 0.5; t <= 2.001; t += 0.25) {
          const av = t * d;
          if (av >= (B - cAcross(c)) / 2) break;
          const u = u0 + 2 * Math.PI * av, inside = (c.b * c.h + u0 * av + Math.PI * av * av) / 1e6;
          punchRatio = Math.max(punchRatio, 1.15 * (c.NEd - pMax * inside) * 1e3 / (u * d) / (v * 2 * d / av));
        }
      }
      let links = null, shearOk = shearRatio <= 1;
      if (!shearOk && Vd * 1e3 <= B * 0.9 * d * 0.6 * (1 - m.fck / 250) * m.fcd / 2.9) {
        const legs = Math.max(2, Math.ceil(B / 400)), Asw = legs * barArea(10);
        const s = [250, 200, 150, 125, 100].find((v2) => v2 <= Math.min(0.75 * d, Asw * 0.9 * d * m.fyd * 2.5 / (Vd * 1e3)));
        if (s) {
          links = { legs, dia: 10, s };
          shearOk = true;
        }
      }
      const ok = barsOk && fB.ok && fT.ok && shearOk && punchRatio <= 1;
      res = { kind, mark: "", dir, axis, cols, e1, e2, L, B, h, d, Nser, NEd, pSer, ecc, Mbot, Mtop, Vd, bottomL, topL, bottomT, shearRatio, punchRatio, ok, links };
      if (ok) break;
    }
    return res;
  }

  // src/core/design/flat.ts
  var pick2 = (as) => {
    let best = null;
    for (const dia of prefDias([10, 12, 16, 20])) for (const spacing of [250, 200, 175, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function designFlat(model, P, m) {
    var _a, _b;
    const lines = model.beams.filter((l) => !l.secondary), spans = lines.flatMap((l) => l.spans);
    const maxL = Math.max(...spans.map((s) => s.L));
    const perp = (s, dir) => s.sides.reduce((a, sd) => a + (dir === "X" ? sd.panel.y1 - sd.panel.y0 : sd.panel.x1 - sd.panel.x0) / 2 * sd.len, 0) / s.L / 1e3;
    const wall = (s) => s.hasWall ? s.perimeter ? P.wallLoadExt : P.wallLoadInt : 0;
    const ob = model.outline ? { x0: Math.min(...model.outline.map((p) => p.x)), x1: Math.max(...model.outline.map((p) => p.x)), y0: Math.min(...model.outline.map((p) => p.y)), y1: Math.max(...model.outline.map((p) => p.y)) } : { x0: -150, x1: model.xs[model.xs.length - 1] + 150, y0: -150, y1: model.ys[model.ys.length - 1] + 150 };
    let out;
    for (let h = Math.max(200, P.minSlabThickness, roundUp(maxL / 32, 10)); h <= 500; h += 10) {
      const gk = 25 * h / 1e3 + P.finishes + P.partitions, n3 = 1.35 * gk + 1.5 * P.qk;
      const dX = h - P.coverSlab - 6, dY = dX - 12;
      const peak = { X: { ct: 0, cb: 0, mt: 0, mb: 0, cs: Infinity }, Y: { ct: 0, cb: 0, mt: 0, mb: 0, cs: Infinity } };
      const slabR = /* @__PURE__ */ new Map(), lineR = /* @__PURE__ */ new Map();
      let wallWeight = 0;
      for (const l of lines) {
        const L = l.spans.map((s) => s.L / 1e3), wd = l.spans.map((s) => perp(s, l.dir));
        const lg = l.spans.map((s) => {
          var _a2;
          return wall(s) + ((_a2 = s.extraG) != null ? _a2 : 0);
        }), lq = l.spans.map((s) => {
          var _a2;
          return (_a2 = s.extraQ) != null ? _a2 : 0;
        });
        wallWeight += l.spans.reduce((a, s, i) => a + wall(s) * L[i], 0);
        const env = envelope(L, wd.map((w, i) => n3 * w + 1.35 * lg[i] + 1.5 * lq[i]), wd.map((w, i) => 1.35 * (gk * w + lg[i])));
        const p = peak[l.dir];
        l.spans.forEach((s, i) => {
          const panelW = s.perimeter ? 2 * wd[i] : wd[i], csFull = Math.min(s.L / 1e3, panelW) / 2, cs = csFull * wd[i] / panelW, ms = wd[i] - cs;
          const F = (n3 * wd[i] + 1.35 * lg[i] + 1.5 * lq[i]) * L[i];
          for (const M of [i === 0 ? 0.04 * F * L[i] : env.sup[i], i === l.spans.length - 1 ? 0.04 * F * L[i] : env.sup[i + 1]]) {
            p.ct = Math.max(p.ct, 0.75 * M / cs);
            p.mt = Math.max(p.mt, 0.25 * M / ms);
          }
          p.cb = Math.max(p.cb, 0.55 * env.spans[i].Msag / cs);
          p.mb = Math.max(p.mb, 0.45 * env.spans[i].Msag / ms);
          p.cs = Math.min(p.cs, csFull * 1e3);
        });
        const cols = [l.spans[0].a, ...l.spans.map((s) => s.b)];
        const rs = [reactionsOf(L, wd.map((w) => n3 * w)), reactionsOf(L, wd.map((w) => (gk + P.qk) * w))];
        const rl = [reactionsOf(L, lg.map((g, i) => 1.35 * g + 1.5 * lq[i])), reactionsOf(L, lg.map((g, i) => g + lq[i]))];
        cols.forEach((c, i) => {
          var _a2, _b2;
          const e = (_a2 = slabR.get(c.id)) != null ? _a2 : { x: [0, 0], y: [0, 0] };
          (l.dir === "X" ? e.x : e.y)[0] += rs[0][i];
          (l.dir === "X" ? e.x : e.y)[1] += rs[1][i];
          slabR.set(c.id, e);
          const q = (_b2 = lineR.get(c.id)) != null ? _b2 : [0, 0];
          q[0] += rl[0][i];
          q[1] += rl[1][i];
          lineR.set(c.id, q);
        });
      }
      const colReact = /* @__PURE__ */ new Map();
      for (const c of model.columns) {
        const e = (_a = slabR.get(c.id)) != null ? _a : { x: [0, 0], y: [0, 0] }, q = (_b = lineR.get(c.id)) != null ? _b : [0, 0], both = e.x[0] > 0 && e.y[0] > 0 ? 2 : 1;
        colReact.set(c.id, { uls: (e.x[0] + e.y[0]) / both + q[0], ser: (e.x[1] + e.y[1]) / both + q[1] });
      }
      const design = (dTop) => {
        var _a2, _b2;
        const one = (pk, d, dt, k = 1) => {
          const st = (M, dd) => {
            const f3 = flexure(M, 1e3, dd, m);
            return f3.ok ? pick2(Math.max(f3.As * k, asMin(1e3, dd, m))) : null;
          };
          const csTop = st(pk.ct, dt), csBot = st(pk.cb, d), msTop = st(pk.mt, d), msBot = st(pk.mb, d);
          return csTop && csBot && msTop && msBot ? { csTop, csBot, msTop, msBot, csWidth: pk.cs, mCsTop: pk.ct, mCsBot: pk.cb, mMsTop: pk.mt, mMsBot: pk.mb } : null;
        };
        return { X: one(peak.X, dX, dX + dTop, (_a2 = model.skewFactor) != null ? _a2 : 1), Y: one(peak.Y, dY, dY + dTop, (_b2 = model.skewFactor) != null ? _b2 : 1) };
      };
      const punchAt = (dAdd, X, Y, asColumn) => model.columns.map((c) => {
        const dd = (dX + dY) / 2 + dAdd, cx = asColumn != null ? asColumn : c.b, cy = asColumn != null ? asColumn : c.h, V = colReact.get(c.id).uls;
        const { u, beta, edge } = punchingPerimeter(cx, cy, Math.min(c.x - ob.x0, ob.x1 - c.x), Math.min(c.y - ob.y0, ob.y1 - c.y), dd);
        const rho = Math.sqrt(X.csTop.As / (1e3 * (dX + dAdd)) * (Y.csTop.As / (1e3 * (dY + dAdd))));
        const relief = n3 * (edge ? cx * cy : (cx + 4 * dd) * (cy + 4 * dd)) / 1e6;
        const face = asColumn ? 0 : beta * V * 1e3 / (2 * (cx + cy) * dd) / (0.5 * 0.6 * (1 - m.fck / 250) * m.fcd);
        const vEd = beta * (V - relief) * 1e3 / (u * dd), vRd = vRdcPunch(dd, rho, m);
        return { id: c.id, beta, V, ratio: Math.max(face, vEd / vRd), face, vEd, vRd, u, dd, col: c };
      });
      let bars2 = design(0), drop = null, punch = bars2.X && bars2.Y ? punchAt(0, bars2.X, bars2.Y) : null;
      let links = null;
      if (P.flatPunching === "links" && punch && punch.some((p) => p.ratio > 1) && punch.every((p) => p.face <= 1 && p.vEd <= 1.5 * p.vRd)) {
        const need = punch.filter((p) => p.ratio > 1), w = need.reduce((a, p) => p.vEd / p.vRd > a.vEd / a.vRd ? p : a);
        const sr = Math.max(75, Math.floor(0.75 * w.dd / 25) * 25), fy = Math.min(250 + 0.25 * w.dd, m.fyd);
        const Asw = (w.vEd - 0.75 * w.vRd) * w.u * sr / (1.5 * fy), legs = Math.max(8, 2 * Math.ceil(Asw / barArea(10) / 2));
        const uOut = w.beta * w.V * 1e3 / (w.vRd * w.dd), rOut = Math.max(0, (uOut - 2 * (w.col.b + w.col.h)) / (2 * Math.PI));
        links = { dia: 10, legs, perimeters: Math.max(2, Math.ceil((rOut - 2 * w.dd) / sr) + 1), sr, first: Math.round(0.5 * w.dd / 25) * 25, columns: need.length };
        punch = punch.map((p) => p.ratio > 1 ? { ...p, ratio: Math.max(p.face, p.vEd / (1.5 * p.vRd)) } : p);
      }
      if (bars2.X && bars2.Y && punch && punch.some((p) => p.ratio > 1)) {
        const size = roundUp(maxL / 3, 100);
        for (let add = 50; add <= Math.min(h, 250); add += 50) {
          const b2 = design(add);
          if (!b2.X || !b2.Y) continue;
          const atCol = punchAt(add, b2.X, b2.Y), atEdge = punchAt(0, b2.X, b2.Y, size);
          if (atCol.every((p) => p.ratio <= 1) && atEdge.every((p) => p.ratio <= 1)) {
            bars2 = b2;
            drop = { size, h: h + add };
            punch = atCol.map((p, i) => ({ ...p, ratio: Math.max(p.ratio, atEdge[i].ratio) }));
            break;
          }
        }
      }
      if (!bars2.X || !bars2.Y || !punch) continue;
      const dLong = lines.some((l) => l.dir === "X" && l.spans.some((s) => s.L === maxL)) ? dX : dY, pkL = dLong === dX ? peak.X : peak.Y, bl = dLong === dX ? bars2.X : bars2.Y;
      const asReq = flexure((pkL.cb + pkL.mb) / 2, 1e3, dLong, m).As, asProv = (bl.csBot.As + bl.msBot.As) / 2;
      const ldLimit = spanDepthLimit(asReq / (1e3 * dLong), 1.2, m) * Math.min(1.5, 500 / m.fyk * (asProv / asReq)) * (maxL > 8500 ? 8500 / maxL : 1);
      const ok = punch.every((p) => p.ratio <= 1) && maxL / dLong <= ldLimit;
      out = {
        slab: { h, dShort: dX, dLong: dY, gk, qk: P.qk, n: n3, panels: [], edges: [], ok, warnings: [] },
        flat: { h, dX, dY, drop, links, X: bars2.X, Y: bars2.Y, punch, ld: maxL / dLong, ldLimit, colReact, wallWeight }
      };
      if (ok) return out;
    }
    out.slab.warnings.push("The flat slab does not pass deflection and punching at 500 mm: use beams, or shear reinforcement and column heads.");
    return out;
  }
  function flatStrips(model, slab2, P) {
    const perp = (s, dir) => s.sides.reduce((a, sd) => a + (dir === "X" ? sd.panel.y1 - sd.panel.y0 : sd.panel.x1 - sd.panel.x0) / 2 * sd.len, 0) / s.L;
    return model.beams.filter((l) => !l.secondary).map((l) => {
      const widths = l.spans.map((s) => perp(s, l.dir)), mean = widths.reduce((a, b) => a + b, 0) / widths.length;
      return { line: l, b: 0.4 * mean, h: slab2.h, spans: l.spans.map((s, i) => {
        var _a, _b;
        return { span: s, gk: slab2.gk * widths[i] / 1e3 + (s.hasWall ? s.perimeter ? P.wallLoadExt : P.wallLoadInt : 0) + ((_a = s.extraG) != null ? _a : 0), qk: slab2.qk * widths[i] / 1e3 + ((_b = s.extraQ) != null ? _b : 0) };
      }) };
    });
  }

  // src/core/design/piles.ts
  function pileLayout(n3, s) {
    const g = (xs, ys) => ys.flatMap((y) => xs.map((x) => ({ x: x * s, y: y * s })));
    switch (n3) {
      case 1:
        return [{ x: 0, y: 0 }];
      case 2:
        return g([-0.5, 0.5], [0]);
      case 3:
        return [{ x: -s / 2, y: -s * Math.sqrt(3) / 6 }, { x: s / 2, y: -s * Math.sqrt(3) / 6 }, { x: 0, y: s * Math.sqrt(3) / 3 }];
      case 4:
        return g([-0.5, 0.5], [-0.5, 0.5]);
      case 5:
        return [...g([-Math.SQRT1_2, Math.SQRT1_2], [-Math.SQRT1_2, Math.SQRT1_2]), { x: 0, y: 0 }];
      case 6:
        return g([-1, 0, 1], [-0.5, 0.5]);
      case 8:
        return g([-1, 0, 1], [-1, 0, 1]).filter((p) => p.x !== 0 || p.y !== 0);
      default:
        return g([-1, 0, 1], [-1, 0, 1]);
    }
  }
  var SIZES = [1, 2, 3, 4, 5, 6, 8, 9];
  var pick3 = (as) => {
    let best = null;
    for (const dia of [12, 16, 20, 24]) for (const spacing of [200, 175, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function pileCapacityFromSoil(P) {
    const D = P.pileDia / 1e3, L = P.pileLength / 1e3, Ab = Math.PI * D * D / 4, per = Math.PI * D;
    if (P.soilCu > 0) {
      const shaft2 = 0.45 * P.soilCu * per * L, base3 = 9 * P.soilCu * Ab;
      return { shaft: shaft2, base: base3, safe: (shaft2 + base3) / 2.5 };
    }
    const phi = P.soilPhi * Math.PI / 180, zc = 15 * D, zw = P.waterTableDepth > 0 ? P.waterTableDepth / 1e3 : Infinity;
    const sig = (z) => {
      const zz = Math.min(z, zc);
      return P.soilDensity * Math.min(zz, zw) + (P.soilDensity - 10) * Math.max(0, zz - zw);
    };
    let shaft = 0;
    const n3 = 200;
    for (let i = 0; i < n3; i++) shaft += 0.7 * sig((i + 0.5) * L / n3) * Math.tan(phi) * per * (L / n3);
    const pb = phi - 3 * Math.PI / 180, Nq = Math.exp(Math.PI * Math.tan(pb)) * Math.tan(Math.PI / 4 + pb / 2) ** 2, base2 = Nq * sig(L) * Ab;
    return { shaft, base: base2, safe: (shaft + base2) / 2.5 };
  }
  function groupEfficiency(n3) {
    if (n3 <= 1) return 1;
    const rows = Math.max(1, Math.round(Math.sqrt(n3))), cols = Math.ceil(n3 / rows), t = Math.atan(1 / 3) / (Math.PI / 2);
    return 1 - t * ((cols - 1) * rows + (rows - 1) * cols) / (rows * cols);
  }
  function designPileCap(c, P, m) {
    const D = P.pileDia, s = 3 * D, edge = D / 2 + 150;
    let res;
    for (const n3 of SIZES) {
      const piles = pileLayout(n3, s);
      const Lx = roundUp(2 * Math.max(...piles.map((p) => Math.abs(p.x))) + 2 * edge, 50), Ly = roundUp(2 * Math.max(...piles.map((p) => Math.abs(p.y))) + 2 * edge, 50);
      for (let h = roundUp(Math.max(600, D <= 550 ? 2 * D + 100 : (8 * D - 600) / 3 / 1.5), 50); h <= 2500; h += 100) {
        const W = 25 * Lx * Ly * h / 1e9, pileSer = (c.Nser + W) / n3, pileEd = (c.NEd + 1.35 * W) / n3;
        if (pileSer > P.pileCapacity * groupEfficiency(n3)) break;
        const d = h - 75 - 75 - 20;
        const net = c.NEd / n3;
        const Mx = piles.reduce((a, p) => a + net * Math.max(0, Math.abs(p.x) - c.b / 2), 0) / 2 / 1e3, My = piles.reduce((a, p) => a + net * Math.max(0, Math.abs(p.y) - c.h / 2), 0) / 2 / 1e3;
        const fx = flexure(Mx, Ly, d, m), fy = flexure(My, Lx, d - 20, m);
        const barX = pick3(Math.max(fx.As / (Ly / 1e3), asMin(1e3, d, m))), barY = pick3(Math.max(fy.As / (Lx / 1e3), asMin(1e3, d, m)));
        if (!barX || !barY) continue;
        const shear = (axis, half, width, As) => {
          let worst = 0;
          for (const sign of [-1, 1]) {
            const beyond = piles.filter((p) => sign * p[axis] > half);
            if (!beyond.length) continue;
            const av = Math.max(0.5 * d, Math.min(...beyond.map((p) => sign * p[axis])) - half - 0.3 * D);
            worst = Math.max(worst, beyond.length * net * Math.min(1, av / (2 * d)) / vRdc(width, d, As, m), beyond.length * net * 1e3 / (0.5 * width * d * 0.6 * (1 - m.fck / 250) * m.fcd));
          }
          return worst;
        };
        const shearRatio = Math.max(shear("x", c.b / 2, Ly, barX.As * (Ly / 1e3)), shear("y", c.h / 2, Lx, barY.As * (Lx / 1e3)));
        const punchRatio = n3 === 1 ? 0 : 1.15 * c.NEd * 1e3 / (2 * (c.b + c.h) * d) / (0.5 * 0.6 * (1 - m.fck / 250) * m.fcd);
        const ok = fx.ok && fy.ok && shearRatio <= 1 && punchRatio <= 1;
        res = { col: c, mark: "", n: n3, piles, Lx, Ly, h, d, pileSer, pileEd, Mx, My, barX, barY, shearRatio, punchRatio, ok };
        if (ok) return res;
      }
    }
    if (!res) {
      const piles = pileLayout(9, s), L = roundUp(2 * s + 2 * edge, 50);
      res = { col: c, mark: "", n: 9, piles, Lx: L, Ly: L, h: 2500, d: 2330, pileSer: c.Nser / 9, pileEd: c.NEd / 9, Mx: 0, My: 0, barX: { dia: 24, spacing: 100, As: 4524 }, barY: { dia: 24, spacing: 100, As: 4524 }, shearRatio: 9, punchRatio: 9, ok: false };
    }
    return res;
  }
  function designPile(maxEd, count, P, m) {
    const D = P.pileDia, Ac = Math.PI * D * D / 4;
    const asMinPile = Ac <= 5e5 ? 5e-3 * Ac : Ac <= 1e6 ? 2500 : 25e-4 * Ac;
    let pick8 = { n: 12, dia: 24 };
    search: for (const dia of [12, 14, 16, 20, 24]) for (let n3 = 6; n3 <= 12; n3++) if (n3 * barArea(dia) >= asMinPile) {
      pick8 = { n: n3, dia };
      break search;
    }
    const stressLimit = m.fcd / 1.1;
    return { dia: D, length: P.pileLength, capacity: P.pileCapacity, nBars: pick8.n, barDia: pick8.dia, linkDia: 8, linkS: 150, stress: maxEd * 1e3 / Ac, stressLimit, count };
  }

  // src/core/design/footing.ts
  var DIAS3 = [12, 14, 16, 20];
  var SPACINGS3 = [250, 200, 175, 150, 125, 100];
  function designFooting(c, P, m, hMin = 0, minBar, fixed, mom) {
    var _a, _b, _c, _d, _e, _f;
    const need = 1.08 * Math.max(c.Nser, 1) / P.soilBearing * 1e6, e = (-(c.b + c.h) + Math.sqrt((c.b + c.h) ** 2 + 4 * (need - c.b * c.h))) / 4;
    let B = (_a = fixed == null ? void 0 : fixed.B) != null ? _a : Math.max(1e3, roundUp(c.b + 2 * e, 200)), By = (_b = fixed == null ? void 0 : fixed.By) != null ? _b : Math.max(1e3, roundUp(c.h + 2 * e, 200));
    const eff = (N, Mb, Mh) => {
      const ex = Math.abs(Mb) / Math.max(N, 1) * 1e3, ey = Math.abs(Mh) / Math.max(N, 1) * 1e3, bx = B - 2 * ex, by = By - 2 * ey;
      return bx > 0 && by > 0 ? N / (bx / 1e3 * (by / 1e3)) : Infinity;
    };
    const pressures = () => ({ ser: mom ? eff(1.08 * c.Nser, mom.serB, mom.serH) : 1.08 * c.Nser / (B / 1e3 * (By / 1e3)), seis: mom ? Math.max(eff(mom.seisNmax, mom.seisB, mom.seisH), eff(Math.max(mom.seisNmin, 0.1 * c.Nser), mom.seisB, mom.seisH)) : 0 });
    if (mom && !fixed) for (let i = 0; i < 40 && (pressures().ser > P.soilBearing || pressures().seis > ((_c = P.bearingIncrease) != null ? _c : 1) * P.soilBearing); i++) {
      B += 200;
      By += 200;
    }
    const pr = pressures(), pSer = pr.ser, pEd = mom ? Math.max(eff(c.NEd, mom.ulsB, mom.ulsH), pr.seis) : c.NEd / (B / 1e3 * (By / 1e3));
    const ax = (B - c.b) / 2, ay = (By - c.h) / 2, a = Math.max(ax, ay);
    let res, best = null, extra = 0;
    const ratio = P.rateSteel > 0 && P.rateConcrete > 0 ? P.rateSteel * 7850 / P.rateConcrete : 90;
    const cost = (q) => q.B * q.By * q.h / 1e9 + ratio * 2 * q.bar.As * (q.B / 1e3) * (q.By / 1e3) / 1e6;
    for (let h = Math.max(300, hMin, roundUp(P.minFootingThickness, 50), roundUp(a / 3, 50)); h <= 2e3; h += 50) {
      const d = h - P.coverFooting - 16;
      const M = pEd * (a / 1e3) ** 2 / 2;
      const f3 = flexure(M, 1e3, d, m);
      const asReq = Math.max(f3.As, asMin(1e3, d, m));
      let bar3 = null;
      for (const list of [prefDias(DIAS3), DIAS3]) {
        if (bar3) break;
        for (const dia of list) for (const spacing of SPACINGS3) {
          const As = barArea(dia) * 1e3 / spacing;
          if (As >= Math.max(asReq, (_d = minBar == null ? void 0 : minBar.As) != null ? _d : 0) && (!bar3 || As < bar3.As - 1e-6)) bar3 = { dia, spacing, As };
        }
      }
      bar3 != null ? bar3 : bar3 = { dia: 20, spacing: 100, As: barArea(20) * 10 };
      const shearRatio = pEd * Math.max(0, (a - d) / 1e3) / vRdc(1e3, d, bar3.As, m);
      const lbd = bar3.dia / 4 * (m.fyd * Math.min(1, asReq / bar3.As) / m.fbd), straight = a - P.coverFooting >= lbd + d / 2;
      const k = Math.min(2, 1 + Math.sqrt(200 / d)), rho = Math.min(0.02, bar3.As / (1e3 * d));
      const v = Math.max(0.12 * k * Math.cbrt(100 * rho * m.fck), 0.035 * Math.pow(k, 1.5) * Math.sqrt(m.fck));
      const u0 = 2 * (c.b + c.h), beta = 1.15;
      let punchRatio = beta * c.NEd * 1e3 / (u0 * d) / (0.5 * 0.6 * (1 - m.fck / 250) * m.fcd);
      for (let t = 0.5; t <= 2.001; t += 0.25) {
        const av = t * d;
        if (av >= Math.min(ax, ay)) break;
        const u = u0 + 2 * Math.PI * av, inside = (c.b * c.h + u0 * av + Math.PI * av * av) / 1e6;
        const vEd = beta * (c.NEd - pEd * inside) * 1e3 / (u * d);
        punchRatio = Math.max(punchRatio, vEd / (v * 2 * d / av));
      }
      const ok = f3.ok && shearRatio <= 1 && punchRatio <= 1 && bar3.As >= asReq;
      res = { col: c, mark: "", B, By, straight, Mx: (_e = mom == null ? void 0 : mom.serH) != null ? _e : 0, My: (_f = mom == null ? void 0 : mom.serB) != null ? _f : 0, pSeis: pr.seis, h, d, Nser: c.Nser, NEd: c.NEd, pSer, pEd, M, asReq, bar: bar3, shearRatio, punchRatio, ok };
      if (ok) {
        if (!best || cost(res) < cost(best) - 1e-9) best = res;
        if (++extra > 3) break;
      }
    }
    return best != null ? best : res;
  }

  // src/core/design/ribbed.ts
  var RIB = { spacing: 520, bw: 120, topping: 60, blockDensity: 12 };
  var WAFFLE = { spacing: 800, bw: 150, topping: 75 };
  var bars = (as, maxN = 2) => {
    let best = null;
    for (let n3 = 1; n3 <= maxN; n3++) for (const dia of prefDias([10, 12, 14, 16, 20])) {
      const a = n3 * barArea(dia);
      if (a >= as && (!best || a < best.As - 1e-6)) best = { n: n3, dia, As: a };
    }
    return best;
  };
  function designRibbed(model, P, m, waffle = false) {
    const { spacing: s, bw, topping: tp } = waffle ? WAFFLE : RIB;
    let out;
    for (const hb of [200, 250, 300, 350, 400, 450]) {
      const h = hb + tp, d = h - P.coverSlab - 6 - 7;
      const gk = (waffle ? 25 * (tp + hb * (1 - ((s - bw) / s) ** 2)) / 1e3 : 25 * (tp + bw * hb / s) / 1e3 + RIB.blockDensity * hb * (s - bw) / s / 1e3) + P.finishes + P.partitions, n3 = 1.35 * gk + 1.5 * P.qk;
      const marks = /* @__PURE__ */ new Map();
      let ok = true;
      const ribs = model.panels.map((p) => {
        var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
        const L = p.lx / 1e3, xShort = p.shortDir === "X", cont = xShort ? +p.cont.l + +p.cont.r : +p.cont.b + +p.cont.t;
        const twoWay = waffle && p.ly / p.lx <= 2, contL = xShort ? +p.cont.b + +p.cont.t : +p.cont.l + +p.cont.r;
        const co = twoWay ? twoWayCoefficients(p.ly / p.lx, contL, cont) : null;
        const w = n3 * s / 1e3, Msag = (co ? co.bx : [0.125, 0.086, 0.063][cont]) * w * L * L, Mhog = cont ? (co ? 4 / 3 * co.bx : 0.086) * w * L * L : 0, V = (twoWay ? 0.5 : 0.6) * w * L;
        const MsagL = co ? co.by * w * L * L : 0, MhogL = co && contL ? 4 / 3 * co.by * w * L * L : 0;
        let fS = flexure(Msag, s, d, m);
        if (0.8 * fS.xd * d > tp) fS = flexure(Msag, bw, d, m);
        const fH = flexure(Mhog, bw, d, m), min = asMin(bw, d, m);
        const bot = bars(Math.max(fS.As, min)), top = Mhog ? bars(Math.max(fH.As, min)) : { n: 1, dia: 10, As: barArea(10) };
        const dL = d - 14, fSL = flexure(MsagL, s, dL, m), fHL = flexure(MhogL, bw, dL, m);
        const botL = twoWay ? bars(Math.max(fSL.As, asMin(bw, dL, m))) : null, topL = twoWay ? MhogL ? bars(Math.max(fHL.As, asMin(bw, dL, m))) : { n: 1, dia: 10, As: barArea(10) } : null;
        if (twoWay && (!fSL.ok || !fHL.ok || !botL || !topL)) ok = false;
        const ldLimit = spanDepthLimit(fS.As / (s * d), [1, 1.3, 1.5][cont], m) * 0.8 * Math.min(1.5, 500 / m.fyk * (((_a = bot == null ? void 0 : bot.As) != null ? _a : 0) / fS.As));
        const linksNeeded = V > vRdc(bw, d, (_b = bot == null ? void 0 : bot.As) != null ? _b : 0, m), Asw = 2 * barArea(6);
        const linkS = linksNeeded ? (_c = [200, 150, 125, 100, 75].find((v) => v <= Math.min(0.75 * d, Asw * 0.9 * d * m.fyd * 2.5 / (V * 1e3)))) != null ? _c : 0 : 200;
        if (!fS.ok || !fH.ok || !bot || !top || !linkS || p.lx / d > ldLimit) ok = false;
        const sig = `${Math.round(p.lx)}|${cont}|${bot == null ? void 0 : bot.n}x${bot == null ? void 0 : bot.dia}|${top == null ? void 0 : top.n}x${top == null ? void 0 : top.dia}|${linkS}|${botL == null ? void 0 : botL.n}x${botL == null ? void 0 : botL.dia}|${topL == null ? void 0 : topL.n}x${topL == null ? void 0 : topL.dia}`;
        if (!marks.has(sig)) marks.set(sig, `R${marks.size + 1}`);
        return { panel: p, mark: marks.get(sig), dir: p.shortDir, span: p.lx, cont, w, Msag, Mhog, V, nBot: (_d = bot == null ? void 0 : bot.n) != null ? _d : 2, diaBot: (_e = bot == null ? void 0 : bot.dia) != null ? _e : 20, nTop: (_f = top == null ? void 0 : top.n) != null ? _f : 2, diaTop: (_g = top == null ? void 0 : top.dia) != null ? _g : 20, linkS: linkS || 75, linksNeeded, twoWay, nBotL: (_h = botL == null ? void 0 : botL.n) != null ? _h : 0, diaBotL: (_i = botL == null ? void 0 : botL.dia) != null ? _i : 0, nTopL: (_j = topL == null ? void 0 : topL.n) != null ? _j : 0, diaTopL: (_k = topL == null ? void 0 : topL.dia) != null ? _k : 0, MsagL, ld: p.lx / d, ldLimit };
      });
      out = { slab: { h, dShort: d, dLong: d, gk, qk: P.qk, n: n3, panels: [], edges: [], ok, warnings: [] }, ribbed: { waffle, spacing: s, bw, topping: tp, hb, h, d, ribs } };
      if (ok) return out;
    }
    out.slab.warnings.push(`The ${waffle ? "waffle" : "ribbed"} slab does not work even at 450 mm rib depth: reduce the spans with secondary beams.`);
    return out;
  }

  // src/core/design/lateral.ts
  var GROUND = {
    // S, TB, TC, TD
    A: [1, 0.15, 0.4, 2],
    B: [1.2, 0.15, 0.5, 2],
    C: [1.15, 0.2, 0.6, 2],
    D: [1.35, 0.2, 0.8, 2],
    E: [1.4, 0.15, 0.5, 2]
  };
  var groundS = (g) => {
    var _a, _b;
    return (_b = (_a = GROUND[g]) == null ? void 0 : _a[0]) != null ? _b : 1.2;
  };
  function designSpectrum(T, ag, ground, q) {
    var _a;
    const [S, TB, TC, TD] = (_a = GROUND[ground]) != null ? _a : GROUND.B;
    if (T < TB) return ag * S * (2 / 3 + T / TB * (2.5 / q - 2 / 3));
    if (T <= TC) return ag * S * 2.5 / q;
    if (T <= TD) return Math.max(ag * S * 2.5 * TC / (q * T), 0.2 * ag);
    return Math.max(ag * S * 2.5 * TC * TD / (q * T * T), 0.2 * ag);
  }
  function wallMRd(lw, tw, AsB, lc, rhoV, N, m) {
    const Es = 2e5, layers = [[lc / 2, AsB], [lw - lc / 2, AsB]], nWeb = 20, web = lw - 2 * lc;
    for (let i = 0; i < nWeb; i++) layers.push([lc + web * (i + 0.5) / nWeb, rhoV * tw * web / nWeb]);
    const forces = (x) => {
      const C = m.fcd * tw * Math.min(0.8 * x, lw);
      let F = C, M = C * (lw / 2 - Math.min(0.8 * x, lw) / 2);
      for (const [y, As] of layers) {
        const sig = Math.max(-m.fyd, Math.min(m.fyd, Es * 35e-4 * (x - y) / x));
        F += sig * As;
        M += sig * As * (lw / 2 - y);
      }
      return { F, M };
    };
    let lo = 1, hi = 3 * lw;
    for (let i = 0; i < 60; i++) {
      const x = (lo + hi) / 2;
      if (forces(x).F > N) hi = x;
      else lo = x;
    }
    return forces((lo + hi) / 2).M;
  }
  var wallThickness = (tw, slabH, P) => Math.max(tw, 200, roundUp((tallestStorey(P) - slabH) / 15, 10));
  function seismicBase(model, slab2, beams, columns, P, extraFloorWeight = 0) {
    var _a, _b;
    const sw = model.shearWalls, n3 = P.storeys, hs = totalHeight(P) / 1e3 / n3, H = totalHeight(P) / 1e3;
    const area = model.panels.reduce((a, p) => a + p.lx * p.ly / 1e6, 0);
    const psiE = psiEof(P);
    const floor = extraFloorWeight + slab2.gk * area + psiE * slab2.qk * area + beams.reduce((a, b) => a + b.spans.reduce((s, sp) => s + sp.ownG * sp.span.L / 1e3, 0), 0) + columns.reduce((a, c) => a + 25 * c.b * c.h * hs * 1e3 / 1e9, 0) + sw.reduce((a, w) => a + 25 * w.lw * wallThickness(w.tw, slab2.h, P) * hs * 1e3 / 1e9, 0);
    const W = floor * n3;
    const kw = sw.length ? Math.min(1, Math.max(0.5, (1 + sw.length * H * 1e3 / sw.reduce((a, w) => a + w.lw, 0)) / 3)) : 1;
    const q = sw.length ? Math.max(1.5, 3 * kw) : P.seismicDCM ? 3.9 : 1.5, T1 = (sw.length ? 0.05 : 0.075) * Math.pow(H, 0.75);
    const TC = (_b = (_a = GROUND[P.groundType]) == null ? void 0 : _a[2]) != null ? _b : 0.5, lambda = T1 <= 2 * TC && n3 > 2 ? 0.85 : 1;
    const Sd = designSpectrum(T1, P.ag, P.groundType, q), Fb = Sd * W * lambda;
    return { W, T1, q, Sd, Fb, lambda, H, area, psiE };
  }
  function designLateral(model, slab2, beams, columns, P, m, extraFloorWeight = 0, fromFrame, coup) {
    var _a, _b, _c;
    const sw = model.shearWalls;
    if (!sw.length) return null;
    const warnings = [], n3 = P.storeys;
    const t = (w) => wallThickness(w.tw, slab2.h, P);
    const { W, T1, q, Sd, Fb, lambda, H, area, psiE } = seismicBase(model, slab2, beams, columns, P, extraFloorWeight);
    const gammaI = (_b = GAMMA_I[(_a = P.importance) != null ? _a : "II"]) != null ? _b : 1, agD = P.ag, nu = nuDLR((_c = P.importance) != null ? _c : "II");
    const zs = Array.from({ length: n3 }, (_, i) => levelOf(P, i + 1) / 1e3), arm = zs.reduce((a, z) => a + z * z, 0) / zs.reduce((a, z) => a + z, 0);
    const k = sw.map((w) => t(w) * w.lw ** 3 / 12);
    const sum = (dir, f3) => sw.reduce((a, w, i) => a + (w.dir === dir ? f3(w, i) : 0), 0);
    const kX = sum("X", (_, i) => k[i]), kY = sum("Y", (_, i) => k[i]);
    const cm = { x: model.panels.reduce((a, p) => a + (p.x0 + p.x1) / 2 * p.lx * p.ly, 0) / (area * 1e6), y: model.panels.reduce((a, p) => a + (p.y0 + p.y1) / 2 * p.lx * p.ly, 0) / (area * 1e6) };
    const cr = { x: kY ? sum("Y", (w, i) => k[i] * w.x) / kY : cm.x, y: kX ? sum("X", (w, i) => k[i] * w.y) / kX : cm.y };
    const J = sum("X", (w, i) => k[i] * (w.y - cr.y) ** 2) + sum("Y", (w, i) => k[i] * (w.x - cr.x) ** 2);
    const Lx = model.xs[model.xs.length - 1], Ly = model.ys[model.ys.length - 1];
    if (!kX) warnings.push("No shear wall runs in the X direction: lateral load in X must be resisted by the frames, which this tool does not design for lateral load.");
    if (!kY) warnings.push("No shear wall runs in the Y direction: lateral load in Y must be resisted by the frames, which this tool does not design for lateral load.");
    if (J < 1e-6 * (kX + kY) * 1e6) warnings.push("The shear walls give no torsional restraint (all on one line): add walls on other lines.");
    const Ecm = 22e3 * Math.pow((m.fck + 8) / 10, 0.3);
    const dirRes = (dir) => {
      const kd = dir === "X" ? kX : kY, wind = 1.5 * 1.3 * P.windPressure * ((dir === "X" ? Ly : Lx) / 1e3 + 0.3) * H;
      const drift = kd ? q * nu * (Fb * 1e3 * (H * 1e3) ** 2) / (4 * 0.5 * Ecm * kd) : Infinity;
      return { nWalls: sw.filter((w) => w.dir === dir).length, seismic: Fb, wind, Mseismic: Fb * arm, Mwind: wind * H / 2, ecc: Math.abs(dir === "X" ? cm.y - cr.y : cm.x - cr.x), drift };
    };
    const X = dirRes("X"), Y = dirRes("Y");
    if (X.drift > 5e-3 && kX) warnings.push(`Storey drift in X is ${(X.drift * 100).toFixed(2)} % of storey height, above the 0.5 % damage limit: add or lengthen walls.`);
    if (Y.drift > 5e-3 && kY) warnings.push(`Storey drift in Y is ${(Y.drift * 100).toFixed(2)} % of storey height, above the 0.5 % damage limit: add or lengthen walls.`);
    const share = (i, load) => {
      const w = sw[i], kd = load === "X" ? kX : kY;
      if (!kd) return 0;
      const direct = w.dir === load ? k[i] / kd : 0;
      const lever = w.dir === "X" ? w.y - cr.y : w.x - cr.x;
      const e0 = load === "X" ? cm.y - cr.y : cm.x - cr.x, ea = 0.05 * (load === "X" ? Ly : Lx);
      const tors = J > 0 ? k[i] * lever / J : 0;
      return Math.max(...[e0 + ea, e0 - ea].map((e) => Math.abs(direct + (w.dir === load ? 1 : -1) * e * tors)));
    };
    const meanLx = model.panels.reduce((a, p) => a + p.lx, 0) / model.panels.length / 1e3;
    const walls = sw.map((w, i) => {
      const ww = [], tw = t(w), sX = share(i, "X"), sY = share(i, "Y");
      const fr = fromFrame == null ? void 0 : fromFrame[i], pk = (a, from, to) => Math.max(...a.slice(from, to + 1));
      const seis0 = Math.max(sX, sY) * Fb, wind0 = Math.max(sX * X.wind, sY * Y.wind);
      const seis = fr ? Math.max(pk(fr.V, 2, 5), 0.7 * seis0) : seis0, sM = fr ? Math.max(pk(fr.M, 2, 5), 0.7 * seis0 * arm) : seis * arm;
      const windV = fr ? Math.max(1.5 * pk(fr.V, 6, 7), 0.7 * wind0) : wind0, wM = fr ? Math.max(1.5 * pk(fr.M, 6, 7), 0.7 * wind0 * H / 2) : windV * H / 2;
      const governs = sM >= wM ? "seismic" : "wind";
      const M = Math.max(sM, wM), V = governs === "seismic" ? seis : windV;
      const VEd = Math.max(1.5 * seis, windV);
      const NE = (fr == null ? void 0 : fr.N) ? Math.max(...fr.N.slice(2, 6).map(Math.abs), 1.5 * Math.abs(fr.N[6]), 1.5 * Math.abs(fr.N[7])) : 0;
      const Nmin = 25 * w.lw * tw * totalHeight(P) / 1e9 - NE;
      const Nmax = Nmin + 2 * NE + n3 * (slab2.gk + 0.3 * slab2.qk) * (w.lw / 1e3) * meanLx;
      const nu2 = Nmax * 1e3 / (w.lw * tw * m.fcd);
      if (nu2 > 0.4) ww.push(`normalised axial load ${nu2.toFixed(2)} exceeds 0.4`);
      const squat = H * 1e3 / w.lw < 2;
      if (squat) ww.push("height/length below 2: a squat wall, to be checked by strut-and-tie");
      const face = (as, list = [8, 10, 12, 16]) => {
        for (const s of [250, 200, 150, 125, 100]) for (const dia of list) if (barArea(dia) * 1e3 / s >= as) return { dia, spacing: s, As: barArea(dia) * 1e3 / s };
        return { dia: 16, spacing: 100, As: barArea(16) * 10 };
      };
      const webV = face(1e-3 * tw * 1e3, [10, 12, 16]), z = 0.8 * w.lw;
      const webH = face(Math.max(0.25 * webV.As, 5e-4 * tw * 1e3, VEd * 1e6 / (z * m.fyd) / 2));
      const VRdMax = tw * z * 0.6 * (1 - m.fck / 250) * m.fcd / 2 / 1e3;
      if (VEd > VRdMax) ww.push(`shear ${VEd.toFixed(0)} kN exceeds the strut limit ${VRdMax.toFixed(0)} kN: thicken the wall`);
      const rhoV = 2 * webV.As / (tw * 1e3);
      const cover = P.coverCol, linkDia = 8;
      let pick8 = null;
      for (let f3 = 0.15; f3 <= 0.301 && !pick8; f3 += 0.05) {
        const lc = roundUp(Math.max(f3 * w.lw, 1.5 * tw), 50);
        const opts = [];
        for (const dia of [12, 14, 16, 20, 24]) {
          const e = cover + linkDia + dia / 2, nfMin = Math.max(2, Math.ceil((lc - 2 * e) / 200) + 1);
          for (let nf = nfMin; nf <= nfMin + 5; nf++) {
            if ((lc - 2 * e) / (nf - 1) < dia + Math.max(dia, 25)) break;
            opts.push({ nB: 2 * nf, diaB: dia, AsB: 2 * nf * barArea(dia) });
          }
        }
        for (const o of opts.filter((o2) => o2.AsB >= 5e-3 * lc * tw && o2.AsB <= 0.04 * lc * tw).sort((a, b) => a.AsB - b.AsB || a.nB - b.nB)) {
          const MRd = wallMRd(w.lw, tw, o.AsB, lc, rhoV, Nmin * 1e3, m) / 1e6;
          if (MRd >= M) {
            pick8 = { lc, ...o, MRd };
            break;
          }
        }
      }
      if (!pick8) {
        const lc = roundUp(Math.max(0.3 * w.lw, 1.5 * tw), 50), AsB = 12 * barArea(24);
        pick8 = { lc, nB: 12, diaB: 24, AsB, MRd: wallMRd(w.lw, tw, AsB, lc, rhoV, Nmin * 1e3, m) / 1e6 };
        ww.push(`bending ${M.toFixed(0)} kNm exceeds what the wall can carry (${pick8.MRd.toFixed(0)} kNm): lengthen or thicken the wall`);
      }
      const b0 = tw - 2 * cover - linkDia;
      const sLink = Math.max(75, Math.floor(Math.min(b0 / 2, 175, 8 * pick8.diaB) / 25) * 25);
      const hcr = roundUp(Math.min(Math.max(w.lw, H * 1e3 / 6), 2 * w.lw, n3 <= 6 ? storeyH(P, 1) - slab2.h : 2 * (storeyH(P, 1) - slab2.h)), 50);
      return { wall: w, mark: "", t: tw, lw: w.lw, V, M, VEd, governs, Nmin, Nmax, NE, nu: nu2, ...pick8, linkDia, sLink, hcr, webV, webH, VRdMax, squat, warnings: ww };
    });
    for (const w of walls) {
      const same = walls.filter((o) => o.lw === w.lw && o.t === w.t);
      const lead = same.reduce((a, o) => o.M > a.M ? o : a), shear = same.reduce((a, o) => o.webH.As > a.webH.As ? o : a);
      Object.assign(w, { lc: lead.lc, nB: lead.nB, diaB: lead.diaB, AsB: lead.AsB, MRd: lead.MRd, sLink: lead.sLink, webH: shear.webH });
    }
    const types = /* @__PURE__ */ new Map();
    for (const w of walls) {
      const sig = [w.lw, w.t, w.lc, w.nB, w.diaB, w.webV.dia, w.webV.spacing, w.webH.dia, w.webH.spacing, w.sLink].join("|");
      if (!types.has(sig)) types.set(sig, { design: w, count: 0 });
      types.get(sig).count++;
      w.mark = `SW${[...types.keys()].indexOf(sig) + 1}`;
    }
    for (const w of walls) for (const s of w.warnings) warnings.push(`Shear wall ${w.mark}: ${s}.`);
    const links = wallLinks(sw, model.wallOpenings);
    const coupling = links.couplings.map((c, ci) => {
      var _a2, _b2;
      const hb = Math.max(400, P.storeyHeight - ((_a2 = c.open) != null ? _a2 : P.wallOpeningHeight)), cw = [], b0 = t(sw[c.a]), d = hb - 60, L = c.L / 1e3, fl = (_b2 = coup == null ? void 0 : coup[ci]) != null ? _b2 : [];
      const V = Math.max(0, ...fl.map((f3) => Math.max(...f3.V.slice(2, 6), 1.5 * f3.V[6], 1.5 * f3.V[7]) + f3.V[0] + 0.3 * f3.V[1])), M = Math.max(V * L / 2, ...fl.map((f3) => Math.max(...f3.M.slice(2, 6), 1.5 * f3.M[6], 1.5 * f3.M[7]) + f3.M[0] + 0.3 * f3.M[1]));
      if (!fl.length) cw.push("not analysed (switch on the 3D frame analysis): the bars shown are the minimum");
      const fctd = 0.7 * 0.3 * Math.pow(m.fck, 2 / 3) / 1.5, VRdMax = 0.5 * 0.6 * (1 - m.fck / 250) * m.fcd * b0 * 0.8 * hb / 1e3;
      const diagonal = V > fctd * b0 * d / 1e3 && c.L / hb < 3;
      let nB = 2, dia = 16, linkDia = 8, linkS = 100, ok = V <= VRdMax;
      if (diagonal) {
        const alpha = Math.atan((hb - 200) / c.L), Asi = V * 1e3 / (2 * m.fyd * Math.sin(alpha));
        const pick8 = [16, 20, 24, 28].flatMap((dd) => [4, 6, 8].map((nn) => ({ nn, dd }))).filter((o) => o.nn * barArea(o.dd) >= Asi).sort((p, q2) => p.nn * p.dd ** 2 - q2.nn * q2.dd ** 2)[0];
        if (pick8) {
          nB = pick8.nn;
          dia = pick8.dd;
        } else {
          nB = 8;
          dia = 28;
          ok = false;
        }
      } else {
        const f3 = flexure(M, b0, d, m), As = Math.max(f3.As, 5e-3 * b0 * d);
        const pick8 = [16, 20, 24].flatMap((dd) => [2, 3, 4, 5, 6].map((nn) => ({ nn, dd }))).filter((o) => o.nn * barArea(o.dd) >= As).sort((p, q2) => p.nn * p.dd ** 2 - q2.nn * q2.dd ** 2)[0];
        if (pick8 && f3.ok) {
          nB = pick8.nn;
          dia = pick8.dd;
        } else {
          nB = 6;
          dia = 24;
          ok = false;
        }
        let sp = linkSpacing(V, b0, d, nB * barArea(dia), 8, m);
        if (!sp) {
          linkDia = 10;
          sp = linkSpacing(V, b0, d, nB * barArea(dia), 10, m);
        }
        linkS = Math.min(sp || 75, 150);
        if (!sp) ok = false;
      }
      if (!ok) cw.push(`shear ${V.toFixed(0)} kN is more than a ${b0} x ${hb} beam can carry: thicken the walls, raise the storey, or close the opening`);
      return { mark: `CB${ci + 1}`, a: walls[c.a].mark, b: walls[c.b].mark, L: c.L, b0, h: hb, V, M, diagonal, n: nB, dia, linkDia, linkS, ok, warnings: cw };
    });
    for (const c of coupling) for (const w of c.warnings) warnings.push(`Coupling beam ${c.mark}: ${w}.`);
    if (links.joints.length) warnings.push(`${links.joints.length} place(s) where shear walls meet at a corner: the walls there are joined into one section (L, T or C shape) in the 3D analysis, and each leg is designed for its bending plus the axial force that comes with it. Carry the horizontal bars of each leg round the corner and lap them in the other leg.`);
    if (coupling.length && coup) warnings.push(`${coupling.length} pair(s) of shear walls in one line with an opening between them are coupled by a beam over the opening at every floor, as deep as the storey height less the opening height (${P.wallOpeningHeight} mm unless a height is written beside the opening in the layout).`);
    return { W, T1, q, Sd, Fb, lambda, H, X, Y, walls, wallTypes: [...types.values()], joints: links.joints.length, coupling, warnings, gammaI, agD, psiE, nu };
  }

  // src/core/design/precast.ts
  var HOLLOW_CORE = [{ depth: 150, sw: 2.4, span: 6 }, { depth: 200, sw: 2.9, span: 8 }, { depth: 265, sw: 3.7, span: 10.5 }, { depth: 320, sw: 4.2, span: 12.5 }, { depth: 400, sw: 4.8, span: 15 }];
  function designPrecast(model, P) {
    var _a;
    const topping = 60, maxSpan = Math.max(...model.panels.map((p) => p.lx)) / 1e3, heavy = P.qk > 3 ? 0.85 : 1;
    const unit = (_a = HOLLOW_CORE.find((u) => maxSpan <= u.span * heavy && maxSpan * 1e3 / u.depth <= 40)) != null ? _a : HOLLOW_CORE[HOLLOW_CORE.length - 1];
    const warnings = unit.span * heavy < maxSpan ? [`A ${maxSpan.toFixed(1)} m span is beyond the usual range of hollow-core units: add beams.`] : [];
    const gk = unit.sw + 25 * topping / 1e3 + P.finishes + P.partitions, n3 = 1.35 * gk + 1.5 * P.qk, marks = /* @__PURE__ */ new Map();
    const panels = model.panels.map((p) => {
      const L = p.lx / 1e3, key = Math.round(p.lx);
      if (!marks.has(key)) marks.set(key, `P${marks.size + 1}`);
      return { panel: p, mark: marks.get(key), dir: p.shortDir, span: p.lx, M: n3 * L * L / 8, V: n3 * L / 2, super: gk - unit.sw + P.qk };
    });
    const h = unit.depth + topping;
    return { slab: { h, dShort: h - 30, dLong: h - 30, gk, qk: P.qk, n: n3, panels: [], edges: [], ok: warnings.length === 0, warnings }, precast: { depth: unit.depth, topping, selfWeight: unit.sw, panels } };
  }

  // src/core/design/quantities.ts
  var memberGroup = (member) => /^(Slab|Ribbed slab|Flat slab|Precast floor|Cantilever)/.test(member) ? "Slabs" : /^(Beam|Transfer beam)/.test(member) ? "Beams" : /^Column/.test(member) ? "Columns" : /^Shear wall/.test(member) ? "Shear walls" : /^Stair/.test(member) ? "Stairs" : /^(Retaining wall|Water tank|Basement wall)/.test(member) ? "Site works" : "Foundations";
  function quantities(model, d) {
    var _a, _b, _c, _d, _e, _f;
    const P = d.params, n3 = P.storeys, H = totalHeight(P) / P.storeys / 1e3, hs = d.slab.h / 1e3;
    const nS = d.setback ? d.setback.full + (n3 - d.setback.full) * d.setback.areaFrac : n3, nB = d.setback ? d.setback.full + (n3 - d.setback.full) * d.setback.beamLenFrac : n3;
    const rows = /* @__PURE__ */ new Map();
    const add = (group, concrete, formwork) => {
      var _a2;
      const r = (_a2 = rows.get(group)) != null ? _a2 : { group, concrete: 0, formwork: 0, steel: 0 };
      r.concrete += concrete;
      r.formwork += formwork;
      rows.set(group, r);
    };
    const area = model.panels.reduce((a, p) => a + p.lx * p.ly / 1e6, 0);
    const solid = d.ribbed ? (d.ribbed.topping + (d.ribbed.waffle ? d.ribbed.hb * (1 - ((d.ribbed.spacing - d.ribbed.bw) / d.ribbed.spacing) ** 2) : d.ribbed.bw * d.ribbed.hb / d.ribbed.spacing)) / 1e3 : hs;
    add("Slabs", nS * area * (d.precast ? d.precast.topping / 1e3 : solid) + (((_a = d.flat) == null ? void 0 : _a.drop) ? nS * d.columns.length * d.flat.drop.size ** 2 * (d.flat.drop.h - d.flat.h) / 1e9 : 0), nS * area);
    for (const c of d.cantilevers) add("Slabs", n3 * c.cant.Lc * c.cant.len * c.h / 1e9, n3 * c.cant.Lc * c.cant.len / 1e6);
    for (const b of d.beams) {
      const L = (b.line.spans.reduce((a, s) => a + s.L, 0) + b.cants.reduce((a, c) => {
        var _a2;
        return a + ((_a2 = c == null ? void 0 : c.L) != null ? _a2 : 0);
      }, 0)) / 1e3, web = Math.max(0, b.h / 1e3 - hs);
      add("Beams", nB * (b.b / 1e3) * web * L, nB * (2 * web + b.b / 1e3) * L);
    }
    for (const c of d.columns) for (const l of c.levels) add("Columns", l.b * l.h * H / 1e6, 2 * (l.b + l.h) * H / 1e3);
    for (const w of (_c = (_b = d.lateral) == null ? void 0 : _b.walls) != null ? _c : []) add("Shear walls", n3 * w.lw * w.t * H / 1e6, n3 * 2 * w.lw * H / 1e3);
    for (const s of d.stairs) {
      const slope = Math.hypot(s.F, (s.nf - 1) * s.R), flight = ((slope + s.La + s.Lb) * s.t + s.nf * s.R * s.G / 2) * s.width / 1e9;
      add("Stairs", n3 * 2 * flight + n3 * s.beam.b * s.beam.h * s.beam.span / 1e9, n3 * 2 * (slope + s.La + s.Lb) * s.width / 1e6);
    }
    const F = "Foundations";
    for (const f3 of d.footings) add(F, f3.B * f3.By * f3.h / 1e9, 2 * (f3.B + f3.By) * f3.h / 1e6);
    for (const b of d.foundationBeams) add(F, b.L * b.B * b.h / 1e9, 2 * (b.L + b.B) * b.h / 1e6);
    for (const s of d.straps) add(F, (s.L1 * s.W1 * s.h1 + (s.strap ? s.strap.b * s.strap.h * Math.max(0, s.S - s.L1 + s.a) : 0)) / 1e9, (2 * (s.L1 + s.W1) * s.h1 + (s.strap ? 2 * s.strap.h * s.S : 0)) / 1e6);
    for (const c of d.pileCaps) add(F, c.Lx * c.Ly * c.h / 1e9, 2 * (c.Lx + c.Ly) * c.h / 1e6);
    if (d.pile) add(F, d.pile.count * Math.PI * d.pile.dia ** 2 * d.pile.length / 4 / 1e9, 0);
    if (d.raft) add(F, (d.raft.x1 - d.raft.x0) * (d.raft.y1 - d.raft.y0) * d.raft.h / 1e9, 2 * (d.raft.x1 - d.raft.x0 + d.raft.y1 - d.raft.y0) * d.raft.h / 1e6);
    for (const w of d.wallFootings.filter((x) => x.feasible)) add(F, w.L * w.B * w.h / 1e9, 2 * (w.L + w.B) * w.h / 1e6);
    for (const t of d.tieBeams) add(F, t.b * t.h * t.span.L / 1e9, 2 * t.h * t.span.L / 1e6);
    if ((_d = d.basement) == null ? void 0 : _d.ok) add("Site works", d.basement.t * d.basement.H * d.basement.length / 1e9, 2 * d.basement.H * d.basement.length / 1e6);
    if ((_e = d.retaining) == null ? void 0 : _e.ok) {
      const r = d.retaining, Lm = Math.max(1, r.length / 1e3);
      add("Site works", (r.ts * r.H + r.B * r.tb) / 1e6 * Lm, (2 * r.H / 1e3 + 2 * r.tb / 1e3) * Lm);
    }
    for (const t of d.tanks.filter((x) => x.ok)) {
      const per = 2 * (t.L + t.B + 2 * t.t) / 1e3, plan = (t.L + 2 * t.t + 300) * (t.B + 2 * t.t + 300) / 1e6;
      add("Site works", per * (t.t / 1e3) * (t.height / 1e3) + plan * t.tBase / 1e3 + (t.cover ? plan * t.cover.h / 1e3 : 0), 2 * per * (t.height / 1e3) + (t.cover ? t.L * t.B / 1e6 : 0));
    }
    const groupOf = memberGroup;
    for (const r of d.bbs) {
      const g = groupOf(r.member), perFloor = g === "Slabs" ? nS : g === "Beams" && !/^Transfer/.test(r.member) ? nB : 1;
      const row = (_f = rows.get(g)) != null ? _f : { group: g, concrete: 0, formwork: 0, steel: 0 };
      row.steel += perFloor * r.members * r.perMember * r.length * r.dia * r.dia / 162 / 1e3;
      rows.set(g, row);
    }
    const order = ["Foundations", "Columns", "Shear walls", "Beams", "Slabs", "Stairs", "Site works"];
    return order.map((g) => rows.get(g)).filter((r) => !!r && (r.concrete > 0 || r.steel > 0));
  }

  // src/core/design/grouping.ts
  var A = (d) => Math.PI * d * d / 4;
  function beamSteel(b) {
    var _a;
    const nC = (_a = b.nCont) != null ? _a : 2, Ls = b.spans.map((s) => s.span.L), total = Ls.reduce((a, v2) => a + v2, 0) + b.cants.reduce((a, c) => {
      var _a2;
      return a + ((_a2 = c == null ? void 0 : c.L) != null ? _a2 : 0);
    }, 0);
    let v = nC * A(b.topDia) * total;
    b.spans.forEach((s) => {
      var _a2;
      v += s.nBot * A((_a2 = s.dBot) != null ? _a2 : b.botDia) * s.span.L;
    });
    b.supports.forEach((s, i) => {
      var _a2, _b, _c;
      v += Math.max(0, s.nTop - nC) * A((_a2 = s.dTop) != null ? _a2 : b.topDia) * 0.3 * (((_b = Ls[i - 1]) != null ? _b : 0) + ((_c = Ls[i]) != null ? _c : 0) || b.h);
    });
    const per = 2 * (b.b + b.h);
    b.spans.forEach((s) => {
      v += A(b.linkDia) * per * (2 * s.zone / s.sSupport + Math.max(0, s.span.L - 2 * s.zone) / s.sSpan);
    });
    b.cants.forEach((c) => {
      if (c) v += A(b.linkDia) * per * c.L / c.s;
    });
    return v;
  }
  var beamOutline = (b, uid) => {
    var _a, _b;
    return [
      b.b,
      b.h,
      b.linkDia,
      b.topDia,
      (_a = b.nCont) != null ? _a : 2,
      b.botDia,
      b.line.secondary ? "s" : "",
      b.transfer ? "t" : "",
      ((_b = b.torsion) != null ? _b : []).some((t) => t.asl > 0) ? `torsion${uid}` : "",
      ...b.spans.map((s) => `${Math.round(s.span.L / 50) * 50}:${Math.round(s.span.a.b)}`),
      Math.round(b.spans[b.spans.length - 1].span.b.b),
      ...b.cants.map((c) => c ? Math.round(c.L) : "-")
    ].join("|");
  };
  var barsOf = (b) => ({
    spans: b.spans.map((s) => {
      var _a;
      return { nBot: s.nBot, dBot: (_a = s.dBot) != null ? _a : b.botDia, zone: s.zone, sSupport: s.sSupport, sSpan: s.sSpan };
    }),
    supports: b.supports.map((s) => {
      var _a;
      return { nTop: s.nTop, dTop: (_a = s.dTop) != null ? _a : b.topDia };
    }),
    cants: b.cants.map((c) => c ? c.s : null)
  });
  var envelope2 = (p, q, nC) => ({
    spans: p.spans.map((s, i) => {
      const t = q.spans[i], pick8 = t.nBot * A(t.dBot) > s.nBot * A(s.dBot) ? t : s;
      return { nBot: pick8.nBot, dBot: pick8.dBot, zone: Math.max(s.zone, t.zone), sSupport: Math.min(s.sSupport, t.sSupport), sSpan: Math.min(s.sSpan, t.sSpan) };
    }),
    supports: p.supports.map((s, i) => {
      const t = q.supports[i], ex = (o) => Math.max(0, o.nTop - nC) * A(o.dTop);
      return ex(t) > ex(s) ? { ...t } : { ...s };
    }),
    cants: p.cants.map((c, i) => c === null || q.cants[i] === null ? c : Math.min(c, q.cants[i]))
  });
  var put = (b, e) => {
    b.spans.forEach((s, i) => {
      const o = e.spans[i];
      s.nBot = o.nBot;
      s.dBot = o.dBot;
      s.zone = o.zone;
      s.sSupport = o.sSupport;
      s.sSpan = o.sSpan;
    });
    b.supports.forEach((s, i) => {
      var _a;
      const o = e.supports[i];
      s.nTop = o.nTop;
      s.dTop = o.nTop > ((_a = b.nCont) != null ? _a : 2) ? o.dTop : s.dTop;
    });
    b.cants.forEach((c, i) => {
      if (c && e.cants[i] !== null) c.s = e.cants[i];
    });
  };
  function groupBeams(sets, tol) {
    var _a, _b;
    const all = sets.flat();
    for (const b of all) b.w0 = (_a = b.w0) != null ? _a : beamSteel(b);
    const byOutline = /* @__PURE__ */ new Map();
    all.forEach((b, i) => {
      var _a2;
      const k = beamOutline(b, i);
      byOutline.set(k, [...(_a2 = byOutline.get(k)) != null ? _a2 : [], b]);
    });
    for (const list of byOutline.values()) {
      if (list.length < 2) continue;
      const groups = [];
      for (const b of [...list].sort((p, q) => q.w0 - p.w0)) {
        const mine = barsOf(b), nC = (_b = b.nCont) != null ? _b : 2;
        let done = false;
        for (const g of groups) {
          const env = envelope2(g.bars, mine, nC), probe = { ...b, spans: b.spans.map((s) => ({ ...s })), supports: b.supports.map((s) => ({ ...s })), cants: b.cants.map((c) => c ? { ...c } : null) };
          put(probe, env);
          const w = beamSteel(probe);
          if ([...g.members, b].every((m) => w <= (1 + tol) * m.w0 + 1)) {
            g.members.push(b);
            g.bars = env;
            done = true;
            break;
          }
        }
        if (!done) groups.push({ members: [b], bars: mine });
      }
      for (const g of groups) if (g.members.length > 1) for (const m of g.members) put(m, g.bars);
    }
  }
  var beamSig = (b) => [
    b.b,
    b.h,
    b.botDia,
    b.topDia,
    b.linkDia,
    b.nCont,
    ...b.spans.map((s) => {
      var _a;
      return `${Math.round(s.span.L / 50) * 50}:${s.nBot}:${(_a = s.dBot) != null ? _a : b.botDia}:${s.sSupport}:${s.sSpan}:${Math.round(s.span.a.b)}`;
    }),
    ...b.supports.map((s) => {
      var _a, _b;
      return `${s.nTop}:${s.nTop > ((_a = b.nCont) != null ? _a : 2) ? (_b = s.dTop) != null ? _b : b.topDia : ""}`;
    }),
    ...b.cants.map((c) => c ? `${c.L}:${c.s}` : "")
  ].join("|");
  function markBeams(sets) {
    const marks = /* @__PURE__ */ new Map();
    return sets.map((beams) => {
      const types = [];
      for (const b of beams) {
        const sig = beamSig(b);
        if (!marks.has(sig)) {
          marks.set(sig, `B${marks.size + 1}`);
          types.push(b);
        }
        b.mark = marks.get(sig);
      }
      return types;
    });
  }
  var colSteel = (c) => c.levels.reduce((a, l) => a + l.n * A(l.dia), 0);
  function groupColumns(columns, tol) {
    var _a, _b;
    const byOutline = /* @__PURE__ */ new Map();
    for (const c of columns) {
      c.w0 = (_a = c.w0) != null ? _a : colSteel(c);
      const k = c.levels.map((l) => `${l.b}x${l.h}`).join("|");
      byOutline.set(k, [...(_b = byOutline.get(k)) != null ? _b : [], c]);
    }
    const lv = (c) => c.levels.map((l) => ({ n: l.n, dia: l.dia, As: l.As, nb: l.nb, ns: l.ns, linkDia: l.linkDia, s: l.s, sCrit: l.sCrit }));
    const env = (p, q) => p.map((a, i) => {
      const b = q[i], pick8 = b.n * A(b.dia) > a.n * A(a.dia) ? b : a;
      return { ...pick8, linkDia: Math.max(a.linkDia, b.linkDia), s: Math.min(a.s, b.s), sCrit: Math.min(a.sCrit, b.sCrit) };
    });
    for (const list of byOutline.values()) {
      if (list.length < 2) continue;
      const groups = [];
      for (const c of [...list].sort((p, q) => q.w0 - p.w0)) {
        let done = false;
        for (const g of groups) {
          const e = env(g.bars, lv(c)), w = e.reduce((a, l) => a + l.n * A(l.dia), 0);
          if ([...g.members, c].every((m) => w <= (1 + tol) * m.w0 + 1)) {
            g.members.push(c);
            g.bars = e;
            done = true;
            break;
          }
        }
        if (!done) groups.push({ members: [c], bars: lv(c) });
      }
      for (const g of groups) if (g.members.length > 1) for (const m of g.members) {
        m.levels.forEach((l, i) => Object.assign(l, g.bars[i]));
        const l0 = m.levels[0];
        Object.assign(m, { n: l0.n, dia: l0.dia, As: l0.As, nb: l0.nb, ns: l0.ns, linkDia: l0.linkDia, s: l0.s, sCrit: l0.sCrit });
      }
    }
  }
  function groupFootings(footings, tol) {
    const vol = (f3) => f3.B * f3.By * f3.h, limit = 1 + 2.5 * tol;
    const covers = (D, m) => D.B >= m.B && D.By >= m.By && D.h >= m.h && D.bar.As >= m.bar.As && D.NEd >= m.NEd && D.Nser >= m.Nser && Math.abs(D.Mx) >= Math.abs(m.Mx) && Math.abs(D.My) >= Math.abs(m.My) && D.col.b <= m.col.b && D.col.h <= m.col.h && D.ok;
    const clear = (m, B, By) => footings.every((o) => o === m || Math.abs(o.col.col.cx - m.col.col.cx) >= (o.B + B) / 2 + 50 || Math.abs(o.col.col.cy - m.col.col.cy) >= (o.By + By) / 2 + 50);
    const own = new Map(footings.map((f3) => [f3, vol(f3)]));
    for (const m of [...footings].sort((p, q) => vol(p) - vol(q))) {
      const cands = footings.filter((D2) => D2 !== m && (D2.B !== m.B || D2.By !== m.By || D2.h !== m.h || D2.bar.dia !== m.bar.dia || D2.bar.spacing !== m.bar.spacing) && covers(D2, m) && vol(D2) <= limit * own.get(m) && clear(m, D2.B, D2.By)).sort((p, q) => vol(p) - vol(q));
      const D = cands[0];
      if (!D) continue;
      const k = m.B * m.By / (D.B * D.By);
      Object.assign(m, { B: D.B, By: D.By, h: D.h, d: D.d, bar: D.bar, straight: D.straight, pSer: m.pSer * k, pEd: m.pEd * k, pSeis: m.pSeis * k });
    }
  }

  // src/core/design/raft.ts
  var pick4 = (as) => {
    let best = null;
    for (const dia of prefDias([12, 16, 20, 24])) for (const spacing of [250, 200, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function designRaft(model, columns, lateral, P, m, limit = { l: Infinity, r: Infinity, b: Infinity, t: Infinity }) {
    var _a, _b, _c, _d, _e, _f;
    const { xs, ys } = model, X1 = xs[xs.length - 1], Y1 = ys[ys.length - 1];
    const loads = [
      ...columns.map((c) => ({ x: c.col.x, y: c.col.y, ser: c.Nser, uls: c.NEd })),
      ...((_a = lateral == null ? void 0 : lateral.walls) != null ? _a : []).map((w) => ({ x: w.wall.x, y: w.wall.y, ser: w.Nmin, uls: 1.35 * w.Nmin }))
    ];
    const sumSer = loads.reduce((a, l) => a + l.ser, 0), sumUls = loads.reduce((a, l) => a + l.uls, 0);
    const cg = (k, tot) => ({ x: loads.reduce((a, l) => a + l[k] * l.x, 0) / tot, y: loads.reduce((a, l) => a + l[k] * l.y, 0) / tot });
    let res;
    for (let h = 400; h <= 1500; h += 50) for (let proj = 600; proj <= 2e3; proj += 200) {
      const warnings = [];
      const x0 = -Math.min(proj, limit.l), y0 = -Math.min(proj, limit.b), x1 = X1 + Math.min(proj, limit.r), y1 = Y1 + Math.min(proj, limit.t), xc = (x0 + x1) / 2, yc = (y0 + y1) / 2, Lr = (x1 - x0) / 1e3, Br = (y1 - y0) / 1e3, A2 = Lr * Br;
      const Wraft = 25 * A2 * (h / 1e3), N = sumSer + Wraft;
      const cs = cg("ser", sumSer), ex = (cs.x - xc) * sumSer / N, ey = (cs.y - yc) * sumSer / N;
      const fac = 6 * Math.abs(ex) / 1e3 / Lr + 6 * Math.abs(ey) / 1e3 / Br;
      const qMax = N / A2 * (1 + fac), qMin = N / A2 * (1 - fac);
      const cu = cg("uls", sumUls), qu = sumUls / A2 * (1 + 6 * Math.abs(cu.x - xc) / 1e3 / Lr + 6 * Math.abs(cu.y - yc) / 1e3 / Br);
      const bearingOk = qMax <= P.soilBearing;
      if (!bearingOk && proj < 2e3) continue;
      const dX = h - P.coverFooting - 12, dY = dX - 22;
      const strip = (spans) => {
        const L = spans.map((s) => s / 1e3), r = analyseContinuous(L, L.map(() => qu));
        const cant = qu * (proj / 1e3) ** 2 / 2;
        return { sup: Math.max(cant, ...r.map((s) => Math.max(-s.ML, -s.MR))), span: Math.max(...r.map((s) => s.Msag)) };
      };
      const sx = strip(xs.slice(1).map((v, i) => v - xs[i])), sy = strip(ys.slice(1).map((v, i) => v - ys[i]));
      const steel = (M, d2, k2 = 1) => {
        const f3 = flexure(M, 1e3, d2, m);
        return f3.ok ? pick4(Math.max(f3.As * k2, asMin(1e3, d2, m))) : null;
      };
      const kS = (_b = model.skewFactor) != null ? _b : 1, botX = steel(sx.sup, dX, kS), topX = steel(sx.span, dX, kS), botY = steel(sy.sup, dY, kS), topY = steel(sy.span, dY, kS);
      if (!botX || !topX || !botY || !topY) continue;
      const d = (dX + dY) / 2, k = Math.min(2, 1 + Math.sqrt(200 / d));
      const rho = Math.min(0.02, Math.sqrt(botX.As / (1e3 * dX) * (botY.As / (1e3 * dY))));
      const vRd = Math.max(0.12 * k * Math.cbrt(100 * rho * m.fck), 0.035 * Math.pow(k, 1.5) * Math.sqrt(m.fck));
      const punch = columns.map((c) => {
        const px = Math.min(c.col.x - x0, x1 - c.col.x), py = Math.min(c.col.y - y0, y1 - c.col.y);
        const nearX = px < c.b / 2 + 2 * d + 1, nearY = py < c.h / 2 + 2 * d + 1;
        const interior = 2 * (c.b + c.h) + 4 * Math.PI * d;
        const u = Math.min(interior, nearX && nearY ? c.b / 2 + px + c.h / 2 + py + Math.PI * d : nearX ? c.h + 2 * (c.b / 2 + px) + 2 * Math.PI * d : nearY ? c.b + 2 * (c.h / 2 + py) + 2 * Math.PI * d : interior);
        const beta = nearX && nearY ? 1.5 : nearX || nearY ? 1.4 : 1.15;
        const relief = nearX || nearY ? qu * c.b * c.h / 1e6 : qu * (c.b + 2 * d) * (c.h + 2 * d) / 1e6;
        const atFace = beta * c.NEd * 1e3 / (2 * (c.b + c.h) * d) / (0.5 * 0.6 * (1 - m.fck / 250) * m.fcd);
        return { col: c, u, beta, ratio: Math.max(atFace, beta * (c.NEd - relief) * 1e3 / (u * d) / vRd) };
      });
      const punchOk = punch.every((p) => p.ratio <= 1);
      let qSeis = null;
      const wallSteel = [];
      if (lateral) {
        const om = (w) => w.governs === "seismic" ? Math.min(lateral.q, Math.max(1, w.MRd / w.M)) : 1;
        const over = (dir) => lateral.walls.filter((w) => w.wall.dir === dir).reduce((a, w) => a + om(w) * (w.M + w.V * P.foundationDepth / 1e3), 0);
        qSeis = N / A2 * (1 + fac) + Math.max(over("X") / (Br * Lr * Lr / 6), over("Y") / (Lr * Br * Br / 6));
        if (qSeis > ((_c = P.bearingIncrease) != null ? _c : 1) * P.soilBearing) warnings.push(`Raft pressure with wall overturning is ${qSeis.toFixed(0)} kPa, above ${((_d = P.bearingIncrease) != null ? _d : 1) === 1 ? "" : ((_e = P.bearingIncrease) != null ? _e : 1) + " x "}the allowable pressure.`);
        for (const w of lateral.walls) {
          const g = w.wall.dir === "X" ? ys : xs, at = w.wall.dir === "X" ? w.wall.y : w.wall.x;
          const i = g.reduce((b, v, j) => Math.abs(v - at) < Math.abs(g[b] - at) ? j : b, 0);
          const width = ((i > 0 ? (g[i] - g[i - 1]) / 2 : proj) + (i < g.length - 1 ? (g[i + 1] - g[i]) / 2 : proj)) / 1e3;
          const MF = om(w) * w.M, dd = w.wall.dir === "X" ? dX : dY, f3 = flexure(MF / 2 / width, 1e3, dd, m);
          const add = pick4(f3.As), ext = w.lw / 2 + 1500, hw = width * 1e3 / 2;
          if (!f3.ok || !add) warnings.push(`The raft is too thin to take the base moment of shear wall ${w.mark} (${MF.toFixed(0)} kNm): thicken it locally under the wall.`);
          wallSteel.push({
            mark: w.mark,
            MF,
            width: width * 1e3,
            add: add != null ? add : { dia: 24, spacing: 100, As: barArea(24) * 10 },
            ok: f3.ok && !!add,
            ...w.wall.dir === "X" ? { x0: Math.max(x0, w.wall.x0 - ext), x1: Math.min(x1, w.wall.x1 + ext), y0: Math.max(y0, at - hw), y1: Math.min(y1, at + hw) } : { y0: Math.max(y0, w.wall.y0 - ext), y1: Math.min(y1, w.wall.y1 + ext), x0: Math.max(x0, at - hw), x1: Math.min(x1, at + hw) }
          });
        }
      }
      if (!bearingOk) warnings.push(`Raft bearing pressure ${qMax.toFixed(0)} kPa exceeds the allowable ${P.soilBearing} kPa even with a 2 m projection: the ground needs improvement or piles.`);
      if (qMin < 0) warnings.push("The raft load is so eccentric that part of the raft lifts: re-plan the raft outline.");
      res = {
        x0,
        y0,
        x1,
        y1,
        proj,
        h,
        d,
        N,
        Wraft,
        ex,
        ey,
        qMax,
        qMin,
        qu,
        qSeis,
        qSeisLimit: ((_f = P.bearingIncrease) != null ? _f : 1) * P.soilBearing,
        mSupX: sx.sup,
        mSpanX: sx.span,
        mSupY: sy.sup,
        mSpanY: sy.span,
        botX,
        botY,
        topX,
        topY,
        punch,
        wallSteel,
        ok: punchOk && bearingOk,
        warnings
      };
      if (punchOk) return res;
      break;
    }
    res.warnings.push("The raft could not be made to pass punching shear at 1500 mm: use column pedestals or shear reinforcement.");
    return res;
  }

  // src/core/design/retaining.ts
  var pick5 = (as) => {
    let best = null;
    for (const dia of [10, 12, 16, 20, 24]) for (const spacing of [250, 200, 175, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function designRetaining(P, m, length, fromLayout) {
    var _a;
    const assumedHeight = P.retainingHeight <= 0, H = assumedHeight ? 3e3 : P.retainingHeight, Hm = H / 1e3;
    const phi = P.soilPhi * Math.PI / 180, Ka = (1 - Math.sin(phi)) / (1 + Math.sin(phi)), mu = Math.tan(2 * phi / 3), g = P.soilDensity, q = P.surcharge;
    const cover = 40, warnings = [];
    let res;
    search: for (let ts = Math.max(200, roundUp(H / 12, 50)); ts <= 800; ts += 50) for (let tb = Math.max(300, roundUp(H / 10, 50), ts); tb <= ts + 200; tb += 100)
      for (let B = roundUp(0.5 * H, 100); B <= 1.2 * H + 600; B += 100) {
        const toe = roundUp(0.3 * B, 50), heel = B - toe - ts;
        if (heel < 300) continue;
        const Ht = Hm + tb / 1e3, Pa = 0.5 * Ka * g * Ht * Ht, Pq = Ka * q * Ht;
        const parts = [[25 * (ts / 1e3) * Hm, (toe + ts / 2) / 1e3], [25 * (B / 1e3) * (tb / 1e3), B / 2e3], [g * (heel / 1e3) * Hm, (toe + ts + heel / 2) / 1e3]];
        const W = parts.reduce((a, p) => a + p[0], 0), Mr = parts.reduce((a, p) => a + p[0] * p[1], 0), Mo = Pa * Ht / 3 + Pq * Ht / 2;
        const fsOverturn = Mr / Mo, e = B / 2e3 - (Mr - Mo) / W, Bm = B / 1e3;
        const slide = (dk) => (mu * W + 0.5 * (1 / Ka) * g * (dk / 1e3) ** 2) / (Pa + Pq);
        const key = (_a = [0, 300, 450, 600].find((dk) => slide(dk) >= 1.5)) != null ? _a : -1, fsSlide = slide(Math.max(0, key));
        if (key < 0) continue;
        const qToe = W / Bm * (1 + 6 * e / Bm), qHeel = W / Bm * (1 - 6 * e / Bm), qMax = Math.max(qToe, qHeel), qMin = Math.min(qToe, qHeel);
        if (fsOverturn < 2 || fsSlide < 1.5 || Math.abs(e) > Bm / 6 || qMax > P.soilBearing) continue;
        const d = ts - cover - 8, mStem = 1.35 * Ka * g * Hm ** 3 / 6 + 1.5 * Ka * q * Hm * Hm / 2, vStem = 1.35 * Ka * g * Hm * Hm / 2 + 1.5 * Ka * q * Hm;
        const fS = flexure(mStem, 1e3, d, m), min = asMin(1e3, d, m), stem = pick5(Math.max(fS.As, min));
        if (!fS.ok || !stem || vStem > vRdc(1e3, d, stem.As, m)) continue;
        const db = tb - 50 - 8, hl = heel / 1e3, tl = toe / 1e3, minB = asMin(1e3, db, m);
        const underHeel = Math.min(qHeel, qToe + (qHeel - qToe) * (toe + ts) / B);
        const mHeel = Math.max(0, (1.35 * (g * Hm + 25 * tb / 1e3) + 1.5 * q - underHeel) * hl * hl / 2);
        const mToe = Math.max(0, 1.4 * qToe * tl * tl / 2 - 1.35 * 25 * (tb / 1e3) * tl * tl / 2);
        const fH = flexure(mHeel, 1e3, db, m), fT = flexure(mToe, 1e3, db, m);
        const heelTop = pick5(Math.max(fH.As, minB)), toeBottom = pick5(Math.max(fT.As, minB));
        const horiz = pick5(Math.max(0.25 * stem.As, 1e-3 * ts * 1e3)), stemOuter = pick5(Math.max(min / 2, 1e-3 * ts * 1e3));
        if (!fH.ok || !fT.ok || !heelTop || !toeBottom || !horiz || !stemOuter) continue;
        res = { H, assumedHeight, length, ts, tb, B, toe, heel, Ka, mu, Pa, Pq, W, fsOverturn, fsSlide, key, e: e * 1e3, qMax, qMin, mStem, vStem, mHeel, mToe, stem, stemOuter, horiz, heelTop, toeBottom, ok: true, warnings };
        break search;
      }
    if (!res) {
      const none = { dia: 0, spacing: 0, As: 0 };
      res = { H, assumedHeight, length, ts: 0, tb: 0, B: 0, toe: 0, heel: 0, Ka, mu, Pa: 0, Pq: 0, W: 0, fsOverturn: 0, fsSlide: 0, key: 0, e: 0, qMax: 0, qMin: 0, mStem: 0, vStem: 0, mHeel: 0, mToe: 0, stem: none, stemOuter: none, horiz: none, heelTop: none, toeBottom: none, ok: false, warnings };
      warnings.push(`A ${H} mm cantilever retaining wall cannot be made stable on this ground within normal proportions: use a counterfort wall, a shear key or better ground.`);
    }
    if (assumedHeight && fromLayout) warnings.push("The layout shows a retaining wall but no retained height was entered: 3000 mm was assumed.");
    return res;
  }

  // src/core/design/tank.ts
  var options2 = [10, 12, 16, 20].flatMap((dia) => [200, 175, 150, 125, 100].map((spacing) => ({ dia, spacing, As: barArea(dia) * 1e3 / spacing }))).sort((a, b) => a.As - b.As);
  function designTank(rect, P, m, fromLayout) {
    const warnings = [], assumedDepth = P.tankDepth <= 0, depth = assumedDepth ? 2500 : P.tankDepth, height = depth + 300;
    const [a, b] = [rect.x1 - rect.x0, rect.y1 - rect.y0], L = Math.max(a, b), B = Math.min(a, b), Hd = depth / 1e3, gw = 10, c = 40;
    const mVertSer = gw * Hd ** 3 / 6;
    let mVertOut = 1.35 * mVertSer, vBaseOut = 1.35 * gw * Hd * Hd / 2;
    let res;
    for (let t = Math.max(200, roundUp(depth / 12, 25)); t <= 600; t += 25) {
      const eq = sloshing({ L, B, depth, height, t, shape: "rect" }, P), mVert = Math.max(1.35 * mVertSer, mVertSer + eq.dM), vBase = Math.max(1.35 * gw * Hd * Hd / 2, gw * Hd * Hd / 2 + eq.dV);
      const ratio = depth / t, wkLimit = ratio <= 5 ? 0.2 : ratio >= 35 ? 0.05 : 0.2 - 0.15 * (ratio - 5) / 30;
      const crackMin = m.fctm / m.fyk * t * 1e3 / 2;
      const d = t - c - 8;
      const fV = flexure(mVert, 1e3, d, m);
      const vert = options2.find((o) => o.As >= Math.max(fV.As, crackMin, asMin(1e3, d, m)) && crackWidth(mVertSer, 1e3, t, d, o.As, o.dia, c, m).wk <= wkLimit);
      if (!fV.ok || !vert || vBase > vRdc(1e3, d, vert.As, m)) continue;
      const hh = Math.max(Hd / 4, 1), p = gw * Math.max(0, Hd - hh), Lc = (L + t) / 1e3, Bc = (B + t) / 1e3;
      const mCorner = p * (Lc ** 3 + Bc ** 3) / (12 * (Lc + Bc)), mHoriz = Math.max(mCorner, p * Lc * Lc / 8 - mCorner), tHoriz = p * Bc / 2;
      const d2 = d - vert.dia, fH = flexure(1.35 * mHoriz, 1e3, d2, m);
      const horiz = options2.find((o) => o.As >= Math.max(fH.As + 1.35 * tHoriz * 1e3 / (2 * m.fyd), crackMin) && crackWidth(mHoriz, 1e3, t, d2, o.As, o.dia, c + vert.dia, m, tHoriz).wk <= wkLimit);
      if (!fH.ok || !horiz) continue;
      const vertOuter = options2.find((o) => o.As >= crackMin), tBase = Math.max(t, 250), base2 = options2.find((o) => o.As >= m.fctm / m.fyk * tBase * 1e3 / 2);
      let cover = null;
      if (P.tankCover) for (let h = Math.max(120, roundUp((B + t) / 32, 10)); h <= 300; h += 10) {
        const lx = Bc, r = Lc / Bc, n3 = 1.35 * (25 * h / 1e3 + 0.5) + 1.5 * 1.5, dc = h - 25 - 5;
        const co = r <= 2 ? twoWayCoefficients(r, 0, 0) : { bx: 0.125, by: 0 }, M = co.bx * n3 * lx * lx, f3 = flexure(M, 1e3, dc, m), min = asMin(1e3, dc, m);
        const bar3 = options2.find((o) => o.As >= Math.max(f3.As, min)), barLong = options2.find((o) => o.As >= Math.max(flexure(co.by * n3 * lx * lx, 1e3, dc - 10, m).As, min));
        if (!f3.ok || !bar3 || !barLong) continue;
        if (lx * 1e3 / dc > spanDepthLimit(f3.As / (1e3 * dc), 1, m) * Math.min(1.5, 500 / m.fyk * (bar3.As / f3.As))) continue;
        cover = { h, bar: bar3, barLong, M };
        break;
      }
      const plan = (L + 2 * t + 300) * (B + 2 * t + 300) / 1e6;
      const bearing = gw * Hd * L * B / 1e6 / plan + 25 * tBase / 1e3 + 25 * (t / 1e3) * (height / 1e3) * 2 * (Lc + Bc) / plan + (cover ? 25 * cover.h / 1e3 + 2 : 0);
      if (bearing > P.soilBearing) warnings.push(`The full tank puts ${bearing.toFixed(0)} kPa on the ground, above the allowable ${P.soilBearing} kPa.`);
      mVertOut = mVert;
      vBaseOut = vBase;
      res = {
        shape: "rect",
        type: "ground",
        hoop: 0,
        mEarth: 0,
        floatFs: null,
        staging: null,
        L,
        B,
        depth,
        height,
        assumedDepth,
        x0: rect.x0,
        y0: rect.y0,
        fromLayout,
        volume: L * B * depth / 1e9,
        t,
        tBase,
        wkLimit,
        mVert,
        mVertSer,
        vBase,
        vert,
        wkVert: crackWidth(mVertSer, 1e3, t, d, vert.As, vert.dia, c, m).wk,
        vertOuter,
        mHoriz,
        tHoriz,
        horiz,
        wkHoriz: crackWidth(mHoriz, 1e3, t, d2, horiz.As, horiz.dia, c + vert.dia, m, tHoriz).wk,
        base: base2,
        bearing,
        cover,
        ok: true,
        warnings
      };
      break;
    }
    if (!res) {
      const none = { dia: 0, spacing: 0, As: 0 };
      res = { shape: "rect", type: "ground", hoop: 0, mEarth: 0, floatFs: null, staging: null, L, B, depth, height, assumedDepth, x0: rect.x0, y0: rect.y0, fromLayout, volume: L * B * depth / 1e9, t: 0, tBase: 0, wkLimit: 0, mVert: mVertOut, mVertSer, vBase: vBaseOut, vert: none, wkVert: 0, vertOuter: none, mHoriz: 0, tHoriz: 0, horiz: none, wkHoriz: 0, base: none, bearing: 0, cover: null, ok: false, warnings };
      warnings.push(`A water depth of ${depth} mm is too much for cantilever walls up to 600 mm: use a tank with a roof that props the walls, or a circular tank.`);
    }
    if (assumedDepth && fromLayout) warnings.push("The layout shows a water tank but no water depth was entered: 2500 mm was assumed.");
    if (res.ok && P.tankShape === "circular") res = circular(res, rect, P, m);
    if (res.ok) {
      res.slosh = sloshing(res, P);
      siting(res, P, m);
    }
    if (m.fck < 30) warnings.push("Water-retaining concrete is normally at least C30/37 with a water-cement ratio of 0.5 or less: consider a higher grade for the tank.");
    return res;
  }
  function circular(rt, rect, P, m) {
    const D = Math.min(rect.x1 - rect.x0, rect.y1 - rect.y0), R = D / 2e3, Hd = rt.depth / 1e3, c = 40, nu = 0.2, Es = 2e5, Ecm = 22e3 * Math.pow((m.fck + 8) / 10, 0.3);
    const hoop = 10 * Hd * R;
    for (let t = Math.max(200, roundUp(rt.depth / 15, 25)); t <= 600; t += 25) {
      const ratio = rt.depth / t, wkLimit = ratio <= 5 ? 0.2 : ratio >= 35 ? 0.05 : 0.2 - 0.15 * (ratio - 5) / 30, crackMin = m.fctm / m.fyk * t * 1e3 / 2;
      const hoopBar = options2.find((o) => {
        if (o.As < Math.max(1.35 * hoop * 1e3 / (2 * m.fyd), crackMin)) return false;
        const sig = hoop * 1e3 / (2 * o.As), rho = 2 * o.As / (t * 1e3), strain = Math.max((sig - 0.4 * m.fctm / rho * (1 + Es / Ecm * rho)) / Es, 0.6 * sig / Es);
        return (3.4 * c + 0.425 * 0.8 * 1 * o.dia / rho) * strain <= wkLimit;
      });
      if (!hoopBar) continue;
      const beta = Math.pow(3 * (1 - nu * nu), 0.25) / Math.sqrt(R * (t / 1e3)), mSer = Math.max(0, 1 - 1 / (beta * Hd)) * 10 * Hd * R * (t / 1e3) / Math.sqrt(12 * (1 - nu * nu));
      const d = t - c - hoopBar.dia - 6, fV = flexure(1.35 * mSer, 1e3, d, m);
      const vert = options2.find((o) => o.As >= Math.max(fV.As, crackMin) && crackWidth(mSer, 1e3, t, d, o.As, o.dia, c + hoopBar.dia, m).wk <= wkLimit);
      if (!fV.ok || !vert) continue;
      const tBase = Math.max(t, 250), base2 = options2.find((o) => o.As >= m.fctm / m.fyk * tBase * 1e3 / 2);
      let cover = null;
      if (P.tankCover) for (let h = Math.max(120, roundUp(D / 32, 10)); h <= 300 && !cover; h += 10) {
        const n3 = 1.35 * (25 * h / 1e3 + 0.5) + 1.5 * 1.5, M = (3 + nu) * n3 * R * R / 16, dc = h - 30, f3 = flexure(M, 1e3, dc, m), bar3 = options2.find((o) => o.As >= Math.max(f3.As, asMin(1e3, dc, m)));
        if (f3.ok && bar3 && D / dc <= spanDepthLimit(f3.As / (1e3 * dc), 1, m) * Math.min(1.5, 500 / m.fyk * (bar3.As / f3.As))) cover = { h, bar: bar3, barLong: bar3, M };
      }
      const plan = Math.PI * (R + t / 1e3 + 0.15) ** 2, bearing = 10 * Hd * Math.PI * R * R / plan + 25 * tBase / 1e3 + 25 * (t / 1e3) * (rt.height / 1e3) * 2 * Math.PI * R / plan + (cover ? 25 * cover.h / 1e3 + 2 : 0);
      return {
        ...rt,
        shape: "circular",
        L: D,
        B: D,
        volume: Math.PI * R * R * Hd,
        t,
        tBase,
        wkLimit,
        hoop,
        mVertSer: mSer,
        mVert: 1.35 * mSer,
        vBase: 0,
        vert,
        wkVert: crackWidth(mSer, 1e3, t, d, vert.As, vert.dia, c + hoopBar.dia, m).wk,
        vertOuter: options2.find((o) => o.As >= crackMin),
        mHoriz: 0,
        tHoriz: hoop,
        horiz: hoopBar,
        wkHoriz: wkLimit,
        base: base2,
        bearing,
        cover
      };
    }
    rt.warnings.push("The circular tank could not be designed within a 600 mm wall: reduce the depth or the diameter.");
    return { ...rt, ok: false };
  }
  function sloshing(t, P) {
    const L = t.L / 1e3, H = t.depth / 1e3, circ = t.shape === "circular", g = 9.81;
    const W = 10 * H * (circ ? Math.PI * L * L / 4 : L * t.B / 1e3), r = L / H;
    const Wi = W * Math.tanh(0.866 * r) / (0.866 * r), Wc = W * (circ ? 0.23 * r * Math.tanh(3.68 / r) : 0.264 * r * Math.tanh(3.16 / r));
    const k = circ ? 3.68 : 3.16, Tc = 2 * Math.PI / Math.sqrt(k * g * Math.tanh(k / r) / L);
    const Sc = 1.35 * designSpectrum(Tc, P.ag, P.groundType, 1), Si = designSpectrum(0.1, P.ag, P.groundType, 1.5);
    const per = circ ? Math.PI * (L + t.t / 1e3) : 2 * (L + t.B / 1e3 + 2 * t.t / 1e3), shell = 25 * per * (t.t / 1e3) * (t.height / 1e3);
    const x = k / r, hc = H * (1 - (Math.cosh(x) - 1) / (x * Math.sinh(x))), wd = circ ? Math.PI * L / 4 : t.B / 1e3, own = Si * 25 * (t.t / 1e3) * (t.height / 1e3);
    const dM = Math.hypot(Si * Wi * 0.375 * H / (2 * wd) + own * t.height / 2e3, Sc * Wc * hc / (2 * wd)), dV = Math.hypot(Si * Wi / (2 * wd) + own, Sc * Wc / (2 * wd));
    return { Wi, Wc, Tc, wave: L / 2 * Sc * 1e3, freeboard: t.height - t.depth, F: Math.hypot(Si * (Wi + shell), Sc * Wc), dM, dV };
  }
  function siting(t, P, m) {
    var _a, _b;
    t.type = P.tankType;
    const Hm = t.height / 1e3, c = 40;
    if (t.slosh && t.slosh.wave > t.slosh.freeboard) t.warnings.push(`In the design earthquake the water surface rises about ${t.slosh.wave.toFixed(0)} mm at the wall, more than the ${t.slosh.freeboard.toFixed(0)} mm of freeboard: raise the walls, or design the roof and its fixing for the upward pressure.`);
    if (t.slosh && t.shape === "rect" && t.mVertSer + t.slosh.dM > 1.35 * t.mVertSer + 1e-9) t.warnings.push(`Earthquake governs the tank walls: still water plus the water's dynamic pressure gives ${(t.mVertSer + t.slosh.dM).toFixed(1)} kNm/m at the foot of the wall, against ${(1.35 * t.mVertSer).toFixed(1)} kNm/m for still water with its load factor. The wall steel is for the larger.`);
    if (t.slosh && t.shape === "circular") {
      const extra = 2 * t.slosh.F / (Math.PI * (t.depth / 1e3)), cap = 2 * t.horiz.As * m.fyd / 1e3;
      if (t.hoop + extra > cap) t.warnings.push(`In an earthquake the hoop tension rises to about ${(t.hoop + extra).toFixed(0)} kN per m height, more than the hoops can carry (${cap.toFixed(0)} kN): increase the horizontal bars.`);
    }
    if (P.tankType === "buried") {
      const phi = P.soilPhi * Math.PI / 180, Ka = (1 - Math.sin(phi)) / (1 + Math.sin(phi));
      const ser = Ka * P.soilDensity * Hm ** 3 / 6 + Ka * P.surcharge * Hm * Hm / 2;
      t.mEarth = 1.35 * Ka * P.soilDensity * Hm ** 3 / 6 + 1.5 * Ka * P.surcharge * Hm * Hm / 2;
      if (t.shape === "rect") {
        const d = t.t - c - 8, f3 = flexure(t.mEarth, 1e3, d, m), outer = options2.find((o) => o.As >= Math.max(f3.As, t.vertOuter.As) && crackWidth(ser, 1e3, t.t, d, o.As, o.dia, c, m).wk <= 0.3);
        if (!f3.ok || !outer) t.warnings.push("The wall is too thin for the earth pressure when the buried tank is empty: thicken it.");
        else t.vertOuter = outer;
      }
      const below = P.waterTableDepth > 0 ? Math.max(0, t.height + t.tBase - P.waterTableDepth) / 1e3 : 0;
      if (below > 0) {
        const plan = t.shape === "circular" ? Math.PI * (t.L / 2e3 + t.t / 1e3) ** 2 : (t.L + 2 * t.t) * (t.B + 2 * t.t) / 1e6, per = t.shape === "circular" ? Math.PI * (t.L + t.t) / 1e3 : 2 * (t.L + t.B + 2 * t.t) / 1e3;
        const weight = 25 * (plan * (t.tBase / 1e3) + per * (t.t / 1e3) * Hm + (t.cover ? plan * t.cover.h / 1e3 : 0));
        t.floatFs = 0.9 * weight / (10 * below * plan);
        if (t.floatFs < 1.1) t.warnings.push(`The empty buried tank would float (factor ${t.floatFs.toFixed(2)}): widen the base to pick up soil weight, or thicken the base.`);
      }
    }
    if (P.tankType === "elevated") {
      const plan = t.shape === "circular" ? Math.PI * (t.L / 2e3) ** 2 : t.L * t.B / 1e6, per = t.shape === "circular" ? Math.PI * t.L / 1e3 : 2 * (t.L + t.B) / 1e3;
      const lx = (t.B + t.t) / 1e3, ratio = (t.L + t.t) / (t.B + t.t);
      let floor = t.base, mFloor = 0, hf = t.tBase;
      for (; hf <= 500; hf += 25) {
        const n3 = 1.35 * (10 * (t.depth / 1e3) + 25 * hf / 1e3), co = t.shape === "circular" ? 0.2 : ratio <= 2 ? twoWayCoefficients(ratio, 0, 0).bx : 0.125;
        mFloor = t.shape === "circular" ? 0.2 * n3 * (t.L / 2e3) ** 2 : co * n3 * lx * lx;
        const d = hf - c - 8, f3 = flexure(mFloor, 1e3, d, m), b = options2.find((o) => o.As >= Math.max(f3.As, t.base.As));
        if (f3.ok && b) {
          floor = b;
          break;
        }
      }
      t.tBase = Math.min(hf, 500);
      t.base = floor;
      const W = 10 * (t.depth / 1e3) * plan + 25 * (plan * (t.tBase / 1e3) + per * (t.t / 1e3) * Hm + (t.cover ? plan * t.cover.h / 1e3 : 0));
      const Sq = designSpectrum(0.3, P.ag, P.groundType, 1.5), F = Math.max(Math.hypot(t.slosh.F + Sq * 25 * plan * ((t.tBase + ((_b = (_a = t.cover) == null ? void 0 : _a.h) != null ? _b : 0)) / 1e3), 0), 1.5 * 1.3 * P.windPressure * (t.L / 1e3) * Hm);
      const arm = (P.tankStaging + t.height / 2) / 1e3, sp = Math.max(1, (t.shape === "circular" ? t.L * 0.7 : Math.min(t.L, t.B)) / 1e3), dN = F * arm / (2 * sp);
      const N = Math.max(1.35 * W / 4, W / 4 + dN);
      const braces = Math.max(1, Math.ceil(P.tankStaging / 3e3) - 1), nl = braces + 1, hp = P.tankStaging / 1e3 / nl, E = 0.5 * 22e6 * Math.pow((m.fck + 8) / 10, 0.3), G = E / 2.4;
      const analyse = (col2, hb2) => {
        const cc = col2 / 1e3, corners = [[0, 0], [sp, 0], [sp, sp], [0, sp]];
        const nodes = corners.flatMap(([x, y]) => Array.from({ length: nl + 1 }, (_, l) => ({ x, y, z: l * hp, floor: l })));
        const elems = [], kind = [];
        corners.forEach((_, k) => {
          for (let l = 0; l < nl; l++) {
            elems.push({ i: k * (nl + 1) + l, j: k * (nl + 1) + l + 1, E, G, A: cc * cc, Iy: cc ** 4 / 12, Iz: cc ** 4 / 12, J: 0.14 * cc ** 4 });
            kind.push("col");
          }
        });
        for (let l = 1; l <= nl; l++) corners.forEach((_, k) => {
          const top = l === nl, bw = 0.25, hh = top ? 1.5 : hb2 / 1e3;
          elems.push({ i: k * (nl + 1) + l, j: (k + 1) % 4 * (nl + 1) + l, E, G, A: bw * hh, Iy: bw * hh ** 3 / 12, Iz: hh * bw ** 3 / 12, J: 0.1 * bw ** 3 * hh });
          kind.push(top ? "tank" : "brace");
        });
        const res = solveFrame(nodes, elems, Array.from({ length: nl }, () => ({ x: sp / 2, y: sp / 2 })), 1, [Array.from({ length: nl }, (_, l) => l === nl - 1 ? [F, 0, 0] : [0, 0, 0])]);
        let Mc2 = 0, Mb2 = 0;
        res.forces.forEach((f3, i) => {
          const v = f3[0];
          if (kind[i] === "col") Mc2 = Math.max(Mc2, Math.abs(v[4]), Math.abs(v[5]), Math.abs(v[10]), Math.abs(v[11]));
          else if (kind[i] === "brace") Mb2 = Math.max(Mb2, Math.abs(v[4]), Math.abs(v[10]));
        });
        return { Mc: Mc2, Mb: Mb2 };
      };
      let col = 300, barDia = 16, hb = 400, nBrace = 2, Mc = 0, Mb = 0, ok = false;
      size: for (; col <= 900; col += 50) {
        for (hb = 400; hb <= 700; hb += 100) {
          ({ Mc, Mb } = analyse(col, hb));
          const fb = flexure(Mb, 250, hb - 50, m);
          if (!fb.ok) continue;
          nBrace = Math.max(2, Math.ceil(fb.As / barArea(16)));
          if (nBrace > 4) continue;
          for (barDia of [16, 20, 24]) {
            const A2 = barArea(barDia), e = 40 + 8 + barDia / 2, layers = [[e, 3 * A2], [col / 2, 2 * A2], [col - e, 3 * A2]];
            if (8 * A2 < 0.01 * col * col || 0.8 * (m.fcd * col * col + 8 * A2 * m.fyd) / 1e3 < 1.35 * W / 4) continue;
            if ([W / 4 + dN, Math.max(0, W / 4 - dN)].every((Nc) => sectionMRd(col, col, layers, Nc * 1e3, m) / 1e6 >= 1.2 * Mc)) {
              ok = true;
              break size;
            }
          }
        }
      }
      if (!ok) {
        col = 900;
        t.warnings.push("The tank staging could not be made to work with columns up to 900 mm: lower the tank, add columns or use a shaft.");
      }
      t.staging = { height: P.tankStaging, col, nBars: 8, barDia, N, dN, braces, footing: roundUp(Math.sqrt(1.08 * (W / 4 + dN) / P.soilBearing) * 1e3, 100), floor, mFloor, F, M: Mc, brace: { b: 250, h: hb, n: nBrace, M: Mb } };
      if (W / 4 - dN < 0) t.warnings.push("The elevated tank can overturn in an earthquake when full: spread the columns further apart.");
      t.warnings.push(`Elevated tank: the staging was analysed as a braced space frame for a lateral force of ${F.toFixed(0)} kN at the tank (earthquake with the water's impulsive and sloshing masses, q = 1.5, or wind).`);
    }
  }

  // src/core/design/tiebeam.ts
  function designTieBeams(model, columns, P, m, extraM) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i;
    const colN = new Map(columns.map((c) => [c.col.id, c.NEd]));
    const zeta = (_a = { A: 0.3, B: 0.3, C: 0.4, D: 0.6, E: 0.6 }[P.groundType]) != null ? _a : 0.3;
    const out = [], cover = 40;
    for (const line of model.beams.filter((l) => !l.secondary)) for (const span of line.spans) {
      const N = zeta * P.ag * groundS(P.groundType) * (((_b = colN.get(span.a.id)) != null ? _b : 0) + ((_c = colN.get(span.b.id)) != null ? _c : 0)) / 2;
      let res;
      for (let h = 400, b = P.storeys >= 4 ? 300 : 250; h <= 900; h += 50) {
        const d = h - cover - 8 - 8, L = span.L / 1e3;
        const w = 1.35 * (25 * b * h / 1e6 + (span.hasWall ? span.perimeter ? P.wallLoadExt : P.wallLoadInt : 0));
        const M = w * L * L / 10 + ((_d = extraM == null ? void 0 : extraM.get(span)) != null ? _d : 0), V = 0.6 * w * L + ((_e = extraM == null ? void 0 : extraM.get(span)) != null ? _e : 0) / L, f3 = flexure(M, b, d, m);
        const asFace = Math.max(f3.As + N * 1e3 / (2 * m.fyd), 4e-3 * b * d);
        const fits = (list) => list.map((dia) => ({ dia, n: Math.max(2, Math.ceil(asFace / barArea(dia))) })).filter((o) => o.n * o.dia + (o.n - 1) * Math.max(o.dia, 25) <= b - 2 * (cover + 8)).sort((p, q) => p.n * barArea(p.dia) - q.n * barArea(q.dia) || p.n - q.n)[0];
        const fit = (_f = fits(prefDias([12, 14, 16, 20]))) != null ? _f : fits([12, 14, 16, 20]);
        const linkDia = 8, Asw = 2 * barArea(linkDia);
        let s = Math.min(0.75 * d, 200, Asw / (0.08 * Math.sqrt(m.fck) / m.fyk * b));
        if (fit && V > vRdc(b, d, fit.n * barArea(fit.dia), m)) s = Math.min(s, Asw * 0.9 * d * m.fyd * 2.5 / (V * 1e3));
        res = { span, dir: line.dir, mark: "", b, h, d, N, w, M, V, asFace, n: (_g = fit == null ? void 0 : fit.n) != null ? _g : 5, dia: (_h = fit == null ? void 0 : fit.dia) != null ? _h : 20, linkDia, s: (_i = [200, 175, 150, 125, 100, 75].find((v) => v <= s)) != null ? _i : 75 };
        if (fit && f3.ok) break;
      }
      out.push(res);
    }
    const marks = /* @__PURE__ */ new Map();
    for (const t of [...out].sort((a, b) => a.h - b.h || a.n * a.dia ** 2 - b.n * b.dia ** 2)) {
      const sig = [t.b, t.h, t.n, t.dia, t.s].join("|");
      if (!marks.has(sig)) marks.set(sig, `TB${marks.size + 1}`);
      t.mark = marks.get(sig);
    }
    return out;
  }

  // src/core/design/wallfooting.ts
  var pick6 = (as) => {
    let best = null;
    for (const dia of prefDias([12, 16, 20, 24])) for (const spacing of [250, 200, 150, 125, 100]) {
      const a = barArea(dia) * 1e3 / spacing;
      if (a >= as && (!best || a < best.As - 1e-6)) best = { dia, spacing, As: a };
    }
    return best;
  };
  function designWallFooting(w, model, q, P, m) {
    var _a;
    const omega = w.governs === "seismic" ? Math.min(q, Math.max(1, w.MRd / w.M)) : 1;
    const Df = P.foundationDepth / 1e3, lw = w.lw / 1e3, tw = w.t / 1e3;
    const VF = omega * w.V, MF = omega * w.M + VF * Df, qLimit = ((_a = P.bearingIncrease) != null ? _a : 1) * P.soilBearing;
    const maxL = (w.wall.dir === "X" ? model.xs[model.xs.length - 1] : model.ys[model.ys.length - 1]) / 1e3 + 2;
    let best = null, bestVol = Infinity;
    for (let L = Math.ceil((lw + 1) * 2) / 2; L <= maxL + 1e-9; L += 0.5) for (let B = Math.max(1.2, Math.ceil((tw + 0.8) * 10) / 10); B <= 4.51; B += 0.3)
      for (let h = 0.5; h <= Math.min(1.5, Df) + 1e-9; h += 0.1) {
        if (L * B * h >= bestVol || h < (L - lw) / 2 / 5) continue;
        const Wf = 25 * L * B * h + 18 * L * B * (Df - h), N = w.Nmax + Wf, e = MF / N;
        if (e > L / 3) continue;
        const qMax = N / (B * (L - 2 * e)), slide = VF / (0.4 * N);
        if (qMax > qLimit || slide > 1) continue;
        const qn = qMax - Wf / (L * B), a = (L - lw) / 2, at = (B - tw) / 2, d = h * 1e3 - P.coverFooting - 22;
        const fL = flexure(qn * B * a * a / 2, B * 1e3, d, m), min = asMin(1e3, d, m);
        const bottomL = pick6(Math.max(fL.As / B, min)), topL = pick6(Math.max(flexure(Wf / (L * B) * B * a * a / 2, B * 1e3, d, m).As / B, min));
        const bottomB = pick6(Math.max(flexure(qn * at * at / 2, 1e3, d - 20, m).As, min));
        if (!fL.ok || !bottomL || !topL || !bottomB) continue;
        if (qn * B * Math.max(0, a - d / 1e3) > vRdc(B * 1e3, d, bottomL.As * B, m)) continue;
        bestVol = L * B * h;
        best = { wall: w, mark: "", feasible: true, L: Math.round(L * 1e3), B: Math.round(B * 1e3), h: Math.round(h * 1e3), omega, MF, VF, N, e: e * 1e3, qMax, qLimit, slide, bottomL, topL, bottomB };
      }
    const none = { dia: 0, spacing: 0, As: 0 };
    return best != null ? best : { wall: w, mark: "", feasible: false, L: 0, B: 0, h: 0, omega, MF, VF, N: w.Nmax, e: MF / w.Nmax * 1e3, qMax: 0, qLimit, slide: 0, bottomL: none, topL: none, bottomB: none };
  }

  // src/core/design/stair.ts
  function designStair(model, well, index, P, m, opt = {}) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const warnings = [], { xs, ys } = model;
    const bx = [Math.min(...well.map((p) => p.x)), Math.max(...well.map((p) => p.x))], by = [Math.min(...well.map((p) => p.y)), Math.max(...well.map((p) => p.y))];
    const around = (g, lo, hi) => {
      let i0 = 0, i1 = g.length - 1;
      g.forEach((v, i) => {
        if (v <= lo + 400) i0 = i;
      });
      for (let i = g.length - 1; i >= 0; i--) if (g[i] >= hi - 400) i1 = i;
      return [i0, i1];
    };
    const [ix0, ix1] = around(xs, bx[0], bx[1]), [iy0, iy1] = around(ys, by[0], by[1]);
    const info = (_b = ((_a = model.stairInfo) != null ? _a : []).find((q) => q.cx > bx[0] - 50 && q.cx < bx[1] + 50 && q.cy > by[0] - 50 && q.cy < by[1] + 50)) != null ? _b : null;
    const dir = info ? info.dir : xs[ix1] - xs[ix0] >= ys[iy1] - ys[iy0] ? "X" : "Y";
    const L = dir === "X" ? xs[ix1] - xs[ix0] : ys[iy1] - ys[iy0];
    const lw = dir === "X" ? ys[iy1] - ys[iy0] : xs[ix1] - xs[ix0];
    const wellWidth = dir === "X" ? by[1] - by[0] : bx[1] - bx[0];
    const mark = `ST${index + 1}${opt.Hs ? ` (${Math.round(opt.Hs)} mm storey)` : ""}`, axes = `${model.xLabels[ix0]}-${model.xLabels[ix1]} / ${model.yLabels[iy0]}-${model.yLabels[iy1]}`;
    const beyondHigh = model.panels.some((p) => dir === "X" ? p.ix === ix1 && p.iy === iy0 : p.iy === iy1 && p.ix === ix0);
    const beyondLow = model.panels.some((p) => dir === "X" ? p.ix === ix0 - 1 && p.iy === iy0 : p.iy === iy0 - 1 && p.ix === ix0);
    const entryRead = !!info && (info.entry === "low" || info.entry === "high"), entryLow = entryRead ? info.entry === "low" : !(beyondHigh && !beyondLow);
    const Hs = (_c = opt.Hs) != null ? _c : tallestStorey(P), gap = 100;
    let storeysN = 0;
    for (let k = 1; k <= P.storeys; k++) if (Math.abs(storeyH(P, k) - Hs) < 1) storeysN++;
    let n3 = 2 * Math.ceil(Hs / (2 * 170)), G = P.stairGoing, width = Math.floor((wellWidth - gap) / 2 / 10) * 10, asDrawn = false, flights = 2;
    if (info) {
      if (info.going >= 220 && info.going <= 340) G = Math.round(info.going / 5) * 5;
      if (info.flights >= 2 && info.width >= 700 && info.width <= 2500) width = Math.round(info.width / 10) * 10;
      const nDrawn = 2 * info.risers, rDrawn = Hs / nDrawn;
      if (info.flights >= 2 && rDrawn >= 140 && rDrawn <= 195) {
        n3 = nDrawn;
        asDrawn = true;
      } else if (info.flights >= 2) warnings.push(`${mark}: the plan shows ${info.risers} risers in a flight, which on a ${Math.round(Hs)} mm storey would be a rise of ${Math.round(rDrawn)} mm; ${n3} risers are used instead. Check the storey height or the stair.`);
      else {
        const rOne = Hs / info.risers;
        if (rOne >= 140 && rOne <= 195 && (info.risers - 1) * G + 600 <= L) {
          n3 = info.risers;
          flights = 1;
          asDrawn = true;
          if (info.width >= 700 && info.width <= 2500) width = Math.round(info.width / 10) * 10;
        } else warnings.push(`${mark}: the plan shows one straight flight of ${info.risers} risers, which does not make the ${Math.round(Hs)} mm storey (rise ${Math.round(rOne)} mm) or does not fit the bay: a two-flight stair is designed in the same well instead. Check the arrangement with the architect.`);
      }
    }
    const nf = n3 / flights, R = Hs / n3, F = (nf - 1) * G;
    let La = Math.floor((L - F) / 2), landingsDrawn = false;
    if (info && asDrawn) {
      const B0 = dir === "X" ? xs[ix0] : ys[iy0], low = info.from - B0, high = B0 + L - info.to;
      if (low >= 300 && high >= 300 && Math.abs(L - low - high - F) <= 2.5 * G) {
        La = Math.round((entryLow ? low : high) / 10) * 10;
        landingsDrawn = true;
      }
    }
    const Lb = L - F - La;
    if (2 * R + G < 550 || 2 * R + G > 700) warnings.push(`${mark}: 2R + G = ${Math.round(2 * R + G)} mm is outside the comfortable 550-700 mm range.`);
    if (Lb < Math.min(width, 1e3)) warnings.push(`${mark}: the stair well is too short for ${nf} risers per flight: landings are only ${Math.round(Lb)} mm deep. Lengthen the well or use a steeper going.`);
    if (width < 900) warnings.push(`${mark}: flight width ${width} mm is below 900 mm.`);
    const sec = Math.hypot(R, G) / G, Lm = L / 1e3;
    let out, ok = false;
    for (let t = Math.max(130, roundUp(L / 28, 10)); t <= 350 && !ok; t += 10) {
      const d = t - P.coverSlab - 6;
      const gk = 25 * t * sec / 1e3 + 25 * R / 2e3 + P.finishes, w = 1.35 * gk + 1.5 * P.stairQk;
      const M = w * Lm * Lm / 8, V = w * Lm / 2, f3 = flexure(M, 1e3, d, m), min = asMin(1e3, d, m);
      const asReq = Math.max(f3.As, min), main = pickSlabBar(asReq, Math.min(2 * t, 250));
      const ldLimit = spanDepthLimit(f3.As / (1e3 * d), 1, m) * Math.min(1.5, 500 / m.fyk * (main.As / f3.As));
      ok = f3.ok && L / d <= ldLimit && V <= vRdc(1e3, d, main.As, m);
      out = { t, d, gk, w, M, V, asReq, main, dist: pickSlabBar(Math.max(0.2 * main.As, min), Math.min(3 * t, 400)), top: pickSlabBar(Math.max(0.25 * main.As, min), 250), ld: L / d, ldLimit };
    }
    if (!ok) warnings.push(`${mark}: a ${Math.round(L)} mm stair span cannot be made to work as a simple waist slab: add an intermediate support.`);
    const [iA, iB] = dir === "X" ? entryLow ? [ix0, ix1] : [ix1, ix0] : entryLow ? [iy0, iy1] : [iy1, iy0];
    const share = Math.min(1, flights * width / lw);
    const entrySpan = (_d = model.beams.filter((b2) => b2.dir !== dir).flatMap((b2) => b2.spans).find((s2) => dir === "X" ? s2.a.ix === iA && s2.a.iy <= iy0 && s2.b.iy >= iy1 : s2.a.iy === iA && s2.a.ix <= ix0 && s2.b.ix >= ix1)) != null ? _d : null;
    if (entrySpan && opt.noLoad) {
    } else if (entrySpan) {
      entrySpan.extraG = ((_e = entrySpan.extraG) != null ? _e : 0) + out.gk * Lm * share / 2;
      entrySpan.extraQ = ((_f = entrySpan.extraQ) != null ? _f : 0) + P.stairQk * Lm * share / 2;
    } else warnings.push(`${mark}: no floor beam found at the entry end of the stair well.`);
    const landingCols = model.columns.filter((c) => dir === "X" ? c.ix === iB && (c.iy === iy0 || c.iy === iy1) : c.iy === iB && (c.ix === ix0 || c.ix === ix1));
    if (landingCols.length < 2) warnings.push(`${mark}: the mid-landing beam needs a column at both ends; one is missing in the layout.`);
    const b = P.beamWidth, h = Math.max(300, roundUp(lw / 12, 50)), db = h - P.coverBeam - 8 - 8;
    const wEd = out.w * Lm * share / 2 + 1.35 * 25 * b * h / 1e6, lwm = lw / 1e3;
    const Mb = wEd * lwm * lwm / 8, Vb = wEd * lwm / 2;
    const asB = Math.max(flexure(Mb, b, db, m).As, asMin(b, db, m));
    const pick8 = (_g = [...prefDias([12, 14, 16, 20]).filter((v) => v >= Math.min(14, barMax())), 14, 16, 20].map((dia) => ({ dia, n: Math.max(2, Math.ceil(asB / barArea(dia))) })).find((o) => o.n <= 4)) != null ? _g : { dia: 20, n: Math.ceil(asB / barArea(20)) };
    const Asw = 2 * barArea(8);
    let s = Math.min(0.75 * db, Asw / (0.08 * Math.sqrt(m.fck) / m.fyk * b));
    if (Vb > vRdc(b, db, pick8.n * barArea(pick8.dia), m)) s = Math.min(s, Asw * 0.9 * db * m.fyd * 2.5 / (Vb * 1e3));
    const beam = { span: lw, b, h, wEd, M: Mb, V: Vb, nBot: pick8.n, botDia: pick8.dia, linkDia: 8, s: (_h = [300, 250, 200, 175, 150, 125, 100, 75].find((v) => v <= s)) != null ? _h : 75, level: flights === 1 ? Hs : Hs / 2 };
    return { mark, axes, dir, entryLow, entryRead, storeyH: Hs, storeysN: Math.max(1, storeysN), L, wellWidth, width, gap, n: n3, nf, R, G, flights, asDrawn, landingsDrawn, F, La, Lb, ...out, qk: P.stairQk, beam, entrySpan, landingCols, warnings };
  }
  function landingReaction(s) {
    const lwm = s.beam.span / 1e3, share = Math.min(1, s.flights * s.width / s.beam.span), own = 25 * s.beam.b * s.beam.h / 1e6;
    return [s.beam.wEd * lwm / 2, ((s.gk + s.qk) * s.L / 1e3 / 2 * share + own) * lwm / 2];
  }

  // src/core/design/strap.ts
  var pick7 = (as) => {
    let best = null;
    for (const dia of prefDias([12, 14, 16, 20, 24])) for (const spacing of [250, 200, 175, 150, 125, 100]) {
      const x = barArea(dia) * 1e3 / spacing;
      if (x >= as && (!best || x < best.As - 1e-6)) best = { dia, spacing, As: x };
    }
    return best;
  };
  function slab(p, proj, P, m) {
    for (let h = 300; h <= 1500; h += 50) {
      const d = h - P.coverFooting - 16, f3 = flexure(p * (proj / 1e3) ** 2 / 2, 1e3, d, m), min = asMin(1e3, d, m);
      const barT = pick7(Math.max(f3.As, min)), barL = pick7(min);
      if (f3.ok && barT && barL && p * Math.max(0, (proj - d) / 1e3) <= vRdc(1e3, d, barT.As, m)) return { h, barT, barL };
    }
    return null;
  }
  function designBoundaryFooting(kind, ext, inner, S, dir, sign, a, wMax, P, m) {
    const q = P.soilBearing, cAcross = dir === "X" ? ext.b : ext.h, cAlong = dir === "X" ? ext.h : ext.b;
    const fail = { kind, mark: "", dir, sign, ext, inner, S, a, L1: 0, W1: 0, h1: 0, e: 0, R1ser: 0, R1uls: 0, pSer: 0, uplift: 0, barT: { dia: 0, spacing: 0, As: 0 }, barL: { dia: 0, spacing: 0, As: 0 }, strap: null, Mtie: 0, ok: false };
    if (kind === "strap" && inner) {
      for (let L1 = roundUp(Math.max(1e3, 2 * a + 200), 100); L1 <= Math.min(4e3, 0.6 * S); L1 += 100) {
        const e = L1 / 2 - a, lever = S - e;
        const R1ser = ext.Nser * S / lever, R1uls = ext.NEd * S / lever, uplift = ext.Nser * e / lever;
        const W1 = roundUp(1.08 * R1ser / q / (L1 / 1e3) * 1e3, 100);
        if (W1 > 2 * L1 || W1 > wMax) continue;
        if (uplift > 0.5 * inner.Nser) break;
        const pEd = R1uls / (L1 / 1e3 * (W1 / 1e3));
        const b = Math.max(300, roundUp(cAlong, 50)), w = R1uls / (L1 / 1e3), am = a / 1e3, Lm = L1 / 1e3;
        const x0 = Math.min(Lm, ext.NEd / w), M = Math.max(Math.abs(w * x0 * x0 / 2 - ext.NEd * Math.max(0, x0 - am)), Math.abs(w * Lm * Lm / 2 - ext.NEd * (Lm - am)));
        const V = Math.max(ext.NEd - w * am, R1uls - ext.NEd);
        const s1 = slab(pEd, (W1 - b) / 2, P, m);
        if (!s1) continue;
        for (let h = Math.max(500, s1.h); h <= 1600; h += 50) {
          const d = h - P.coverFooting - 10 - 12, f3 = flexure(M, b, d, m), min = asMin(b, d, m);
          if (!f3.ok) continue;
          const top = [...prefDias([12, 14, 16, 20, 24]).filter((v) => v >= Math.min(16, barMax())), 16, 20, 24].map((dia) => ({ dia, n: Math.max(2, Math.ceil(Math.max(f3.As, min) / barArea(dia))) })).find((o) => o.n * o.dia + (o.n - 1) * Math.max(o.dia, 25) <= b - 2 * (P.coverFooting + 10));
          if (!top) continue;
          const lim = b * 0.9 * d * 0.6 * (1 - m.fck / 250) * m.fcd / 1e3;
          if (V > lim / 2.9) continue;
          const Asw = 2 * barArea(10);
          let s = Math.min(0.75 * d, Asw / (0.08 * Math.sqrt(m.fck) / m.fyk * b));
          if (V > vRdc(b, d, top.n * barArea(top.dia), m)) s = Math.min(s, Asw * 0.9 * d * m.fyd * 2.5 / (V * 1e3));
          const sp = [250, 200, 150, 125, 100, 75].find((v) => v <= s);
          if (!sp) continue;
          const dBot = barMax() < 16 ? 14 : 16, nBot = Math.max(2, Math.ceil(min / barArea(dBot)));
          return {
            ...fail,
            L1,
            W1,
            h1: s1.h,
            e,
            R1ser,
            R1uls,
            pSer: 1.08 * R1ser / (L1 / 1e3 * (W1 / 1e3)),
            uplift,
            barT: s1.barT,
            barL: s1.barL,
            strap: { b, h, M, V, nTop: top.n, diaTop: top.dia, nBot, diaBot: dBot, linkDia: 10, s: sp },
            ok: true
          };
        }
      }
      return fail;
    }
    let best = null;
    for (let L1 = roundUp(2 * a + 100, 100); L1 <= 3 * a + 1e-6; L1 += 100) {
      const e = L1 / 2 - a, fac = 1 + 6 * e / L1;
      const W1 = roundUp(1.08 * ext.Nser * fac / q / (L1 / 1e3) * 1e3, 100);
      if (W1 > wMax || W1 > 4 * L1) continue;
      const A2 = L1 / 1e3 * (W1 / 1e3), pEd = ext.NEd / A2 * fac;
      const s1 = slab(pEd, Math.max((W1 - cAlong) / 2, L1 - a - cAcross / 2), P, m);
      if (!s1) continue;
      const cand = { ...fail, L1, W1, h1: s1.h, e, R1ser: ext.Nser, R1uls: ext.NEd, pSer: 1.08 * ext.Nser / A2 * fac, barT: s1.barT, barL: s1.barT, Mtie: ext.NEd * e / 1e3, ok: true };
      if (!best || L1 * W1 * s1.h < best.L1 * best.W1 * best.h1) best = cand;
    }
    return best != null ? best : fail;
  }

  // src/core/design/index.ts
  var r10 = (v) => Math.round(v / 10) * 10;
  function bendDims(r) {
    if (r.dims && r.dims.length) return r.dims.map(r10);
    const L = r.length, d = r.dia;
    if (r.shape === "11") {
      const B = /starter/i.test(r.bar) ? 300 : r10(Math.max(12 * d, 150));
      return [L - B, B];
    }
    if (r.shape === "21") {
      const A2 = r10(Math.max(12 * d, 100));
      return [A2, L - 2 * A2, A2];
    }
    if (r.shape === "51") {
      const side = r10((L - 2 * Math.max(10 * d, 70)) / 4);
      return [side, side];
    }
    return [L];
  }
  var barCount = (r) => {
    var _a;
    return ((_a = r.floors) != null ? _a : 1) * r.members * r.perMember;
  };
  function cuttingList(rows, stock = 12e3) {
    var _a, _b, _c, _d, _e;
    const byDia = /* @__PURE__ */ new Map();
    for (const r of rows) {
      const n3 = Math.round(barCount(r));
      if (!(n3 > 0) || !(r.length > 0)) continue;
      const m = (_a = byDia.get(r.dia)) != null ? _a : /* @__PURE__ */ new Map();
      byDia.set(r.dia, m);
      const full = Math.floor(r.length / stock), rest = r.length - full * stock;
      if (full) m.set(stock, ((_b = m.get(stock)) != null ? _b : 0) + n3 * full);
      if (rest > 0) m.set(rest, ((_c = m.get(rest)) != null ? _c : 0) + n3);
    }
    const out = [];
    for (const [dia, m] of [...byDia.entries()].sort((a, b) => a[0] - b[0])) {
      const open = /* @__PURE__ */ new Map();
      let bars2 = 0, pieces = 0, net = 0;
      for (const [L, n0] of [...m.entries()].sort((a, b) => b[0] - a[0])) {
        let n3 = n0;
        pieces += n0;
        net += n0 * L;
        for (const rem of [...open.keys()].sort((a, b) => a - b)) {
          if (!n3) break;
          if (rem < L) continue;
          const per2 = Math.floor(rem / L), have = open.get(rem), use = Math.min(have, Math.ceil(n3 / per2));
          for (let k = 0; k < use && n3 > 0; k++) {
            const put2 = Math.min(per2, n3), left = rem - put2 * L;
            n3 -= put2;
            open.set(rem, open.get(rem) - 1);
            if (left > 0) open.set(left, ((_d = open.get(left)) != null ? _d : 0) + 1);
          }
          if (!open.get(rem)) open.delete(rem);
        }
        const per = Math.max(1, Math.floor(stock / L));
        while (n3 > 0) {
          const put2 = Math.min(per, n3), left = stock - put2 * L;
          n3 -= put2;
          bars2++;
          if (left > 0) open.set(left, ((_e = open.get(left)) != null ? _e : 0) + 1);
        }
      }
      const waste = bars2 * stock - net;
      out.push({ dia, pieces, netM: net / 1e3, bars: bars2, wasteM: waste / 1e3, wastePct: bars2 ? 100 * waste / (bars2 * stock) : 0 });
    }
    return out;
  }
  function shapeCode(member, bar3) {
    if (/spiral/i.test(bar3)) return "77";
    if (/link|binder/i.test(bar3)) return "51";
    if (/starter/i.test(bar3)) return "11";
    if (/^Slab top|^T1 |Top at support|Top continuous|Cantilever|Strap top|Top, along/.test(bar3) || /^Slab top/.test(member)) return /Top at support/.test(bar3) ? "00" : "21";
    if (/^(Footing|Combined|Strip|Pile cap|Wall footing|Strap|Eccentric|Raft)/.test(member) && /Bottom/.test(bar3)) return "21";
    if (/Stem vertical|water face|Heel|Toe|earth face/.test(bar3)) return "11";
    return "00";
  }
  var CUBE_OF = { 12: 15, 16: 20, 20: 25, 25: 30, 30: 37, 35: 45, 40: 50, 45: 55, 50: 60 };
  function applyCodes(P0) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m;
    const P = { ...DEFAULT_PARAMS, ...P0 }, notes = [], warnings = [];
    const gI = (_b = GAMMA_I[(_a = P.importance) != null ? _a : "II"]) != null ? _b : 1, agR = (_c = P.agR) != null ? _c : P.ag;
    const exp = (_d = P.exposure) != null ? _d : "XC1", expF = (_e = P.exposureFoundation) != null ? _e : "XC2";
    if (P.materials === "code") {
      const E1N = { X0: 12, XC1: 20, XC2: 25, XC3: 30, XC4: 30, XD1: 30, XD2: 30, XD3: 35, XS1: 30, XS2: 35, XS3: 35 };
      const fck = Math.max((_f = E1N[exp]) != null ? _f : 20, (_g = E1N[expF]) != null ? _g : 25), fyk = Math.max(500, Math.min(P.fyk, 600));
      if (fck !== P.fck || fyk !== P.fyk) notes.push(`Materials from the code: concrete C${fck}/${(_h = CUBE_OF[fck]) != null ? _h : Math.round(fck * 1.25)} for exposure ${exp} (superstructure) and ${expF} (foundations), the indicative classes of ES EN 1992-1-1 Table E.1N, one mix for the whole building; reinforcement B${fyk}, ductility class B or C (Annex C). Choose "as entered" in the settings to use other grades.`);
      P.fck = fck;
      P.fyk = fyk;
    }
    const need = {
      coverSlab: nominalCover(exp, "slab", 12, P.fck).cnom,
      coverBeam: nominalCover(exp, "beam", 20, P.fck).cnom,
      coverCol: nominalCover(exp, "column", 20, P.fck).cnom,
      coverFooting: nominalCover(expF, "footing", 16, P.fck, P.blinding !== false).cnom
    };
    for (const [k, v] of Object.entries(need)) {
      if (P[k] < v) {
        warnings.push(`Cover of ${{ coverSlab: "slabs", coverBeam: "beams", coverCol: "columns", coverFooting: "footings" }[k]} raised from ${P[k]} to ${v} mm: nominal cover for exposure ${k === "coverFooting" ? expF + (P.blinding !== false ? " on blinding" : " cast against soil") : exp} (ES EN 1992-1-1 4.4.1, Table 4.4N).`);
        P[k] = v;
      }
    }
    if (P.fyk < FYK_RANGE[0] || P.fyk > FYK_RANGE[1]) warnings.push(`Steel fyk = ${P.fyk} MPa is outside the 400\u2013600 MPa range covered by ES EN 1992-1-1 (3.2.2 (3)P): its rules may not apply.`);
    if (P.fck < 20) warnings.push(`Concrete C${P.fck} is below C20/25, the lowest class normally used for structural concrete under ES EN 1992-1-1 (Table 4.3N, XC1).`);
    if (P.seismicDCM && P.fck < 16) warnings.push("ES EN 1998-1 5.4.1.1 (1)P: DCM needs at least C16/20.");
    const agD = agR * gI, lvl = seismicity(agD);
    P.agR = agR;
    P.ag = agD;
    notes.push(`Seismic action: ${P.town ? P.town + ", " : ""}agR = ${agR} g x gamma_I ${gI} (class ${(_i = P.importance) != null ? _i : "II"}) = ag ${agD.toFixed(3)} g, ground type ${P.groundType} (ES EN 1998-1 Annex D, 4.2.5).`);
    if (lvl === "very low") warnings.push(`ag = ${agD.toFixed(2)} g is very low seismicity (ES EN 1998-1 3.2.1 (5)): the earthquake provisions need not be applied; seismic detailing is optional.`);
    else if (lvl === "low") notes.push(`ag = ${agD.toFixed(2)} g is low seismicity (3.2.1 (4)): ductility class low (DCL, q <= 1.5) would also be allowed.`);
    else if (!P.seismicDCM) warnings.push(`ag = ${agD.toFixed(2)} g is above the low-seismicity limit (ES EN 1998-1 3.2.1 (4)): seismic detailing (DCM) should be switched on.`);
    if (P.storeyHeights) {
      const l = P.storeyHeights.map((v) => +v).filter((v) => isFinite(v));
      P.storeyHeights = l.length && l.every((v) => v >= 2e3 && v <= 8e3) ? Array.from({ length: P.storeys }, (_, i) => {
        var _a2;
        return (_a2 = l[i]) != null ? _a2 : P.storeyHeight;
      }) : void 0;
      if (!P.storeyHeights && l.length) warnings.push("The storey heights entered are not all between 2.0 and 8.0 m: the typical storey height is used for every storey.");
    }
    if (unevenStoreys(P)) notes.push(`Storey heights, bottom first: ${Array.from({ length: P.storeys }, (_, i) => storeyH(P, i + 1)).join(", ")} mm. Each storey is analysed and its columns designed on its own height.`);
    if (((_j = P.windSpeed) != null ? _j : 0) > 0 && !P.windSet) {
      const H = totalHeight(P) / 1e3, w = peakWindPressure(P.windSpeed, (_k = P.terrain) != null ? _k : "III", H);
      P.windPressure = Math.round(w.qp * 100) / 100;
      P.windSet = true;
    }
    if (((_l = P.windSpeed) != null ? _l : 0) > 0) notes.push(`Wind: vb,0 = ${P.windSpeed} m/s, terrain category ${(_m = P.terrain) != null ? _m : "III"}: peak velocity pressure qp = ${P.windPressure} kN/m2 at roof level (EN 1991-1-4 4.3 to 4.5; ES EN 1991-1-4 was not among the codes read).`);
    return { P, notes, warnings };
  }
  function runDesign(model, Pin0, stack, seisScale = 1, frameGiven) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k, _l, _m, _n, _o, _p, _q, _r, _s, _t, _u, _v;
    const codes = applyCodes(Pin0), Pin = codes.P;
    model.warnings.push(...codes.warnings.filter((w) => !model.warnings.includes(w)));
    const qList = Pin.floorQk.split(/[,;\s]+/).map(Number).filter((v) => isFinite(v) && v > 0);
    const P = { ...Pin, qk: Math.max(Pin.qk, ...qList) };
    const mat = material(P);
    setBarMax(Number(P.maxBarDia) > 0 ? Number(P.maxBarDia) : barMaxOf(P.storeys + ((_a = stack == null ? void 0 : stack.storeysAbove) != null ? _a : 0)));
    const isFlat = P.slabSystem === "flat", isWaffle = P.slabSystem === "waffle", isRibbed = P.slabSystem === "ribbed" || isWaffle, isPrecast = P.slabSystem === "precast";
    if (isRibbed || isPrecast) model.panels.forEach((p) => p.oneWay = !isWaffle || p.ly / p.lx > 2);
    let ribbed = null, flat = null, precast = null;
    const slab2 = isPrecast ? ((r) => (precast = r.precast, r.slab))(designPrecast(model, P)) : isRibbed ? ((r) => (ribbed = r.ribbed, r.slab))(designRibbed(model, P, mat, isWaffle)) : isFlat ? designFlat(model, P, mat).slab : designSlab(model, P, mat);
    const stairs = model.stairs.map((w, i) => designStair(model, w, i, P, mat));
    const stairVariants = [];
    if (unevenStoreys(P)) {
      const tall = tallestStorey(P), others = [...new Set(Array.from({ length: P.storeys }, (_, i) => storeyH(P, i + 1)))].filter((h) => Math.abs(h - tall) > 1);
      model.stairs.forEach((w, i) => others.forEach((h) => stairVariants.push(designStair(model, w, i, P, mat, { Hs: h, noLoad: true }))));
    }
    const cMarks = /* @__PURE__ */ new Map();
    const cantilevers = model.cantilevers.map((c) => {
      var _a2, _b2;
      const horiz = c.side === "b" || c.side === "t", cd = designCantilever(c, slab2, P, mat, horiz ? c.panel.y1 - c.panel.y0 : c.panel.x1 - c.panel.x0);
      const sig = [c.Lc, cd.h, cd.top.dia, cd.top.spacing].join("|");
      if (!cMarks.has(sig)) cMarks.set(sig, `CS${cMarks.size + 1}`);
      cd.mark = cMarks.get(sig);
      for (const b of c.beams) {
        b.span.extraG = ((_a2 = b.span.extraG) != null ? _a2 : 0) + cd.lineG * b.overlap / b.span.L;
        b.span.extraQ = ((_b2 = b.span.extraQ) != null ? _b2 : 0) + cd.lineQ * b.overlap / b.span.L;
      }
      const outNeg = c.side === "l" || c.side === "b";
      for (const e of slab2.edges) {
        const on = horiz ? e.orient === "H" && Math.abs(e.y0 - c.y0) < 1 && e.x0 > c.x0 - 1 && e.x1 < c.x1 + 1 : e.orient === "V" && Math.abs(e.x0 - c.x0) < 1 && e.y0 > c.y0 - 1 && e.y1 < c.y1 + 1;
        if (!on) continue;
        e.asReq = Math.max(e.asReq, cd.asReq);
        e.bar = pickSlabBar(e.asReq, Math.min(2 * slab2.h, 250));
        e.continuous = true;
        e.cant = cd.mark;
        e.cantId = c.id;
        if (outNeg) {
          e.extNeg = c.Lc - 50;
          e.extPos = Math.max(e.extPos, cd.anchor);
        } else {
          e.extPos = c.Lc - 50;
          e.extNeg = Math.max(e.extNeg, cd.anchor);
        }
      }
      if (!cd.ok) slab2.warnings.push(`Cantilever slab ${cd.mark} (${c.Lc} mm) does not satisfy deflection or shear even at 350 mm: shorten it or add beams.`);
      else if (cd.h > slab2.h) slab2.warnings.push(`Cantilever slab ${cd.mark} needs ${cd.h} mm, thicker than the ${slab2.h} mm floor slab: the step is formed in the soffit.`);
      return cd;
    });
    if (isFlat) {
      const r = designFlat(model, P, mat);
      Object.assign(slab2, { ...r.slab, warnings: [...slab2.warnings, ...r.slab.warnings] });
      flat = r.flat;
      if (stairs.length) slab2.warnings.push("In a flat slab the stair bears on the slab edge at the floor landing: provide a trimmer beam or thickening there (not designed).");
      if (r.flat.drop) slab2.warnings.push(`Punching governs: drop panels ${r.flat.drop.size} x ${r.flat.drop.size} x ${r.flat.drop.h} mm deep were added at the columns.`);
    }
    const byLine = new Map(model.beams.filter((l) => l.secondary && !isFlat).map((l) => {
      if (l.tip) l.spans.forEach((sp) => sp.extraG = P.parapetLoad);
      const bd = designBeamLine(l, slab2, P, mat);
      bd.reactions.forEach((r, i) => {
        var _a2, _b2, _c2;
        const s = (_a2 = l.supports) == null ? void 0 : _a2[i];
        if (s && "cant" in s) s.cant.points.push({ uls: r, ser: bd.reactionsSer[i] });
        else if (s) ((_c2 = (_b2 = s.span).points) != null ? _c2 : _b2.points = []).push({ uls: r, ser: bd.reactionsSer[i], pos: s.pos });
      });
      return [l, bd];
    }));
    const beams = isFlat ? [] : model.beams.map((l) => {
      var _a2;
      return (_a2 = byLine.get(l)) != null ? _a2 : designBeamLine(l, slab2, P, mat);
    });
    for (const bd of beams) {
      if (bd.line.secondary || bd.line.tip) continue;
      const long = bd.spans.filter((s) => s.span.L > 7e3);
      if (long.length) model.warnings.push(`Beam on axis ${bd.line.axis}: ${long.length > 1 ? long.length + " spans of up to" : "a span of"} ${(Math.max(...long.map((s) => s.span.L)) / 1e3).toFixed(1)} m between columns, designed ${bd.b} x ${bd.h} mm. No wall crosses ${long.length > 1 ? "those bays" : "that bay"} to hide a column in; if the architecture allows one at mid-span, add it on the Layout step and the beam becomes about half as deep.`);
    }
    const transfers = [], planted = [];
    for (const c of model.columns) c.top = void 0;
    if (stack) {
      const addTop = (c, uls, ser, dNE = 0, dNW = 0) => {
        var _a2, _b2, _c2, _d2, _e2, _f2, _g2, _h2;
        return c.top = { uls: ((_b2 = (_a2 = c.top) == null ? void 0 : _a2.uls) != null ? _b2 : 0) + uls, ser: ((_d2 = (_c2 = c.top) == null ? void 0 : _c2.ser) != null ? _d2 : 0) + ser, dNE: ((_f2 = (_e2 = c.top) == null ? void 0 : _e2.dNE) != null ? _f2 : 0) + dNE, dNW: ((_h2 = (_g2 = c.top) == null ? void 0 : _g2.dNW) != null ? _h2 : 0) + dNW };
      };
      const lines = /* @__PURE__ */ new Set();
      const onLine = /* @__PURE__ */ new Map();
      for (const L of stack.loads) {
        const col = model.columns.find((c) => Math.hypot(c.x - L.x, c.y - L.y) <= 250);
        if (col) {
          addTop(col, L.uls, L.ser, L.dNE, L.dNW);
          planted.push({ ...L, on: "column" });
          continue;
        }
        let best = null;
        for (const bd of beams) if (!bd.line.secondary) for (const sp of bd.line.spans) {
          const dx = sp.b.x - sp.a.x, dy = sp.b.y - sp.a.y, t = Math.max(0, Math.min(1, ((L.x - sp.a.x) * dx + (L.y - sp.a.y) * dy) / (dx * dx + dy * dy)));
          const dist = Math.hypot(L.x - sp.a.x - t * dx, L.y - sp.a.y - t * dy);
          if (!best || dist < best.dist) best = { bd, span: sp, pos: t * sp.L, dist };
        }
        if (!best) {
          const near2 = [...model.columns].sort((p, q) => Math.hypot(p.x - L.x, p.y - L.y) - Math.hypot(q.x - L.x, q.y - L.y))[0];
          addTop(near2, L.uls, L.ser, L.dNE, L.dNW);
          planted.push({ ...L, on: "slab" });
          model.warnings.push(`Upper column ${L.label} has no column under it and this floor has no beams: its load (${L.uls.toFixed(0)} kN) was put on the nearest column for the columns and foundations, but the slab cannot carry it. Add a column or a transfer beam.`);
          continue;
        }
        ((_c = (_b = best.span).points) != null ? _c : _b.points = []).push({ uls: L.uls, ser: L.ser, pos: best.pos, planted: true });
        lines.add(best.bd);
        {
          const t = best.pos / best.span.L;
          addTop(best.span.a, 0, 0, ((_d = L.dNE) != null ? _d : 0) * (1 - t), ((_e = L.dNW) != null ? _e : 0) * (1 - t));
          addTop(best.span.b, 0, 0, ((_f = L.dNE) != null ? _f : 0) * t, ((_g = L.dNW) != null ? _g : 0) * t);
        }
        const pl = { ...L, on: best.dist <= 250 ? "beam" : "slab", beam: "" };
        planted.push(pl);
        onLine.set(pl, best.bd);
        if (best.dist > 250) model.warnings.push(`Upper column ${L.label} stands on the slab, ${(best.dist / 1e3).toFixed(2)} m from the nearest beam (axis ${best.bd.line.axis}): add a transfer beam under it. Its load (${L.uls.toFixed(0)} kN) was put on that beam.`);
      }
      for (const bd of lines) {
        const tb = designBeamLine(bd.line, slab2, P, mat);
        tb.mark = `TB${transfers.length + 1}`;
        tb.transfer = true;
        transfers.push(tb);
        tb.reactions.forEach((r, i) => addTop(i < bd.line.spans.length ? bd.line.spans[i].a : bd.line.spans[i - 1].b, r - bd.reactions[i], tb.reactionsSer[i] - bd.reactionsSer[i]));
        for (const sp of bd.line.spans) if (sp.points) sp.points = sp.points.filter((pt) => !pt.planted);
      }
      for (const [pl, bd] of onLine) pl.beam = (_i = (_h = transfers.find((t) => t.line === bd.line)) == null ? void 0 : _h.mark) != null ? _i : "";
      const nb = planted.filter((p) => p.on !== "column").length;
      model.warnings.push(`Floors above storey ${P.storeys} are built to the upper layout (${stack.storeysAbove} more storey(s)). ${planted.length - nb} of their columns stand on columns of this layout${nb ? ` and ${nb} on beams: ${transfers.length} transfer beam(s) TB1-TB${transfers.length} at floor ${P.storeys} carry them (see S-03 and the framing plan of that floor)` : ""}.`);
      if (frameGiven) model.warnings.push("The whole building, with all its layouts, was analysed as one 3D model: earthquake, wind and gravity pass from the upper layout to this one through the columns and the transfer beams. Each transfer beam is then designed with the upper column as a point load on it.");
      else model.warnings.push("The blocks are designed one on another. Brought down from the block above: its gravity load, its overturning under earthquake and wind (as axial forces in the columns under it), its wind shear and its seismic weight (at the top floor of this block). The transfer beams take the upper columns as pinned, and each block has its own 3D model: an engineer should confirm the whole building in one model before construction.");
    }
    const react = /* @__PURE__ */ new Map(), reactSer = /* @__PURE__ */ new Map();
    const put2 = (id, uls, ser) => {
      var _a2, _b2;
      react.set(id, ((_a2 = react.get(id)) != null ? _a2 : 0) + uls);
      reactSer.set(id, ((_b2 = reactSer.get(id)) != null ? _b2 : 0) + ser);
    };
    for (const b of beams) b.reactions.forEach((r, i) => {
      const col = i < b.line.spans.length ? b.line.spans[i].a : b.line.spans[i - 1].b;
      put2(col.id, r, b.reactionsSer[i]);
    });
    for (const [id, r] of (_j = flat == null ? void 0 : flat.colReact) != null ? _j : []) put2(id, r.uls, r.ser);
    for (const s of stairs) {
      const [u, k] = landingReaction(s);
      s.landingCols.forEach((c) => put2(c.id, u, k));
    }
    const cornerBalconies = model.cornerBalconies.flatMap((c, i) => {
      const A2 = cantilevers.find((q) => q.cant === c.a), B = cantilevers.find((q) => q.cant === c.b);
      if (!A2 || !B) return [];
      const cd = designCornerBalcony(c, A2, B, P, mat);
      cd.mark = `CC${i + 1}`;
      const col = model.columns.find((q) => Math.abs(q.x - c.x) < 1 && Math.abs(q.y - c.y) < 1);
      if (col) put2(col.id, cd.W, cd.Wser);
      if (!cd.ok) model.warnings.push(`Corner balcony ${cd.mark} (${c.ax} x ${c.ay} mm) is too large to hang on the two balconies beside it: put a beam under one of its edges, or a column at its outer corner.`);
      return [cd];
    });
    const braced = model.shearWalls.some((w) => w.dir === "X") && model.shearWalls.some((w) => w.dir === "Y");
    const roofG = stack ? 1 : (slab2.gk - P.finishes - P.partitions + P.roofFinishes) / slab2.gk, roofQ = stack ? 1 : P.roofQk / slab2.qk, roofFactor = (1.35 * slab2.gk * roofG + 1.5 * slab2.qk * roofQ) / slab2.n;
    const floorG = Array.from({ length: P.storeys }, (_, i) => i === P.storeys - 1 ? roofG : 1);
    const floorQ = Array.from({ length: P.storeys }, (_, i) => i === P.storeys - 1 ? roofQ : (qList.length ? qList[Math.min(i, qList.length - 1)] : P.qk) / P.qk);
    const ff = floorG.map((g, i) => (1.35 * slab2.gk * g + 1.5 * slab2.qk * floorQ[i]) / slab2.n);
    const setback = readSetback(model, P);
    const colP = (c) => setback && !setback.inside(c) ? { ...P, storeys: setback.full } : P;
    const colFF = (c) => !setback ? ff : setback.inside(c) ? ff.map((v, i) => i >= setback.full ? v * setback.colFrac(c) : v) : ff.slice(0, setback.full);
    if (setback) {
      model.warnings.push(`Setback: floors above storey ${setback.full} cover only axes ${setback.label} (${(setback.areaFrac * 100).toFixed(0)} % of the floor). Columns outside that part stop at floor ${setback.full}. The slab and beam drawings S-01 to S-03 are for the full floors; the floors above are designed again as their own floor (sheets R-01 onward). Treat floor ${setback.full} outside that part as a roof terrace.`);
      if (P.analysis !== "3d") model.warnings.push("With a setback, use the 3D frame analysis: the simplified method takes the full weight on every floor for the earthquake.");
      else if (setback.Lx < 0.8 * (model.xs[model.xs.length - 1] / 1e3) || setback.Ly < 0.8 * (model.ys[model.ys.length - 1] / 1e3)) model.warnings.push("The setback is more than 20 % of the plan size, so the building is irregular in elevation (ES EN 1998-1 4.2.3.3): the behaviour factor was reduced by 20 %.");
    }
    const colKey = (c) => `${model.xLabels[c.ix]}/${model.yLabels[c.iy]}`;
    let columns = model.columns.map((c) => {
      var _a2, _b2, _c2, _d2;
      return designColumn(c, (_a2 = react.get(c.id)) != null ? _a2 : 0, (_b2 = reactSer.get(c.id)) != null ? _b2 : 0, colP(c), mat, braced, colFF(c), void 0, (_d2 = (_c2 = P.overrides) == null ? void 0 : _c2.columns) == null ? void 0 : _d2[colKey(c)]);
    });
    for (const c of columns) {
      const o = (_l = (_k = P.overrides) == null ? void 0 : _k.columns) == null ? void 0 : _l[colKey(c.col)];
      if (o && (c.b > Math.max(o.b, c.col.b, P.minColumn) || c.h > Math.max(o.h, c.col.h, P.minColumn))) model.warnings.push(`Column ${colKey(c.col)}: the size you set (${o.b} x ${o.h}) does not work; ${c.b} x ${c.h} is used.`);
    }
    let frame = null, frameInput = null;
    const frameBeams = isFlat ? flatStrips(model, slab2, P) : beams;
    if (P.analysis === "3d" && frameBeams.length) try {
      const cantW0 = cantilevers.reduce((a, c) => a + (c.gk + psiEof(P) * c.qk) * c.cant.Lc * c.cant.len / 1e6 + P.parapetLoad * c.cant.len / 1e3, 0);
      const wallT = (_lw, tw) => wallThickness(tw, slab2.h, P);
      const run = () => {
        var _a2, _b2;
        const sb = seismicBase(model, slab2, beams, columns, P, cantW0 + ((_a2 = flat == null ? void 0 : flat.wallWeight) != null ? _a2 : 0));
        let own = sb.W;
        if (setback) {
          own *= (setback.full + (P.storeys - setback.full) * setback.areaFrac) / P.storeys;
          if (setback.Lx < 0.8 * (model.xs[model.xs.length - 1] / 1e3) || setback.Ly < 0.8 * (model.ys[model.ys.length - 1] / 1e3)) sb.q = Math.max(1.5, 0.8 * sb.q);
        }
        frameInput = { beams: frameBeams, floorG, floorQ, setback, W: own, q: sb.q, wallT };
        if (frameGiven) return frameGiven;
        sb.W = own + ((_b2 = stack == null ? void 0 : stack.W) != null ? _b2 : 0);
        if (stack) {
          sb.T1 = (model.shearWalls.length ? 0.05 : 0.075) * Math.pow((totalHeight(P) + stack.storeysAbove * P.storeyHeight) / 1e3, 0.75);
          sb.q = Math.max(1.5, 0.8 * sb.q);
        }
        sb.Sd = seisScale * designSpectrum(sb.T1, P.ag, P.groundType, sb.q);
        sb.Fb = sb.Sd * sb.W * sb.lambda;
        return analyseFrame(model, frameBeams, columns, { seismic: sb, spectrum: (T) => seisScale * designSpectrum(T, P.ag, P.groundType, sb.q), floorG, floorQ, wallT, setback, topWeight: stack == null ? void 0 : stack.W, topWind: stack == null ? void 0 : stack.wind }, P, mat);
      };
      const psi2 = psi2of(P), qW = 1.5 * psi0of(P);
      const fs = (slab2.gk + psi2 * slab2.qk) / slab2.n, fw2 = (1.35 * slab2.gk + qW * slab2.qk) / slab2.n;
      const redesign = (fa) => model.columns.map((c, i) => {
        var _a2, _b2;
        const cf = fa.columns.get(c.id);
        const actions = (k) => {
          var _a3, _b3, _c2, _d2, _e2, _f2;
          const f3 = cf[k - 1], ix = (name) => CASES.indexOf(name), abs = (arr, a, b2) => Math.max(Math.abs(arr[ix(a)]), Math.abs(arr[ix(b2)]));
          const E = (arr) => {
            const x = abs(arr, "EX+", "EX-"), y = abs(arr, "EY+", "EY-");
            return Math.max(x + 0.3 * y, y + 0.3 * x);
          };
          const W = (arr) => 1.5 * Math.max(Math.abs(arr[ix("WX")]), Math.abs(arr[ix("WY")]));
          const g = (arr, a, q2) => a * arr[0] + q2 * arr[1];
          return [
            { name: "1.35G + 1.5Q", nFactor: 1, dN: 0, Mb: g(cf[k - 1].My, 1.35, 1.5), Mh: g(f3.Mx, 1.35, 1.5) },
            { name: `G + ${psi2}Q + E (max N)`, nFactor: fs, dN: E(f3.N) + ((_b3 = (_a3 = c.top) == null ? void 0 : _a3.dNE) != null ? _b3 : 0), Mb: Math.abs(g(f3.My, 1, psi2)) + E(f3.My), Mh: Math.abs(g(f3.Mx, 1, psi2)) + E(f3.Mx) },
            { name: `G + ${psi2}Q + E (min N)`, nFactor: fs, dN: -E(f3.N) - ((_d2 = (_c2 = c.top) == null ? void 0 : _c2.dNE) != null ? _d2 : 0), Mb: Math.abs(g(f3.My, 1, psi2)) + E(f3.My), Mh: Math.abs(g(f3.Mx, 1, psi2)) + E(f3.Mx) },
            { name: `1.35G + ${qW.toFixed(2)}Q + 1.5W`, nFactor: fw2, dN: W(f3.N) + 1.5 * ((_f2 = (_e2 = c.top) == null ? void 0 : _e2.dNW) != null ? _f2 : 0), Mb: Math.abs(g(f3.My, 1.35, qW)) + W(f3.My), Mh: Math.abs(g(f3.Mx, 1.35, qW)) + W(f3.Mx) }
          ];
        };
        return designColumn(c, (_a2 = react.get(c.id)) != null ? _a2 : 0, (_b2 = reactSer.get(c.id)) != null ? _b2 : 0, colP(c), mat, braced, colFF(c), actions, { b: columns[i].b, h: columns[i].h });
      });
      frame = run();
      const sized = redesign(frame);
      if (sized.some((c, i) => c.b !== columns[i].b || c.h !== columns[i].h)) {
        columns = sized;
        frame = run();
        columns = redesign(frame);
      } else columns = sized;
      const tLines = new Set(transfers.map((t) => t.line));
      const frameEnds = (bd) => (sp) => {
        const fl = frame.beams.get(sp);
        return bd.transfer ? fl == null ? void 0 : fl.slice(-1) : tLines.has(bd.line) ? fl == null ? void 0 : fl.slice(0, -1) : fl;
      };
      for (const bd of [...beams, ...transfers]) if (!bd.line.secondary) applyFrameMoments(bd, frameEnds(bd), P, mat);
      const overloaded = /support moment with lateral load/;
      for (let round = 0; round < 5 && !isFlat; round++) {
        const bad = beams.map((bd, i) => ({ bd, i })).filter((o) => !o.bd.line.secondary && !o.bd.transfer && o.bd.warnings.some((w) => overloaded.test(w)));
        if (!bad.length) break;
        for (const { bd, i } of bad) beams[i] = designBeamLine(bd.line, slab2, P, mat, bd.h + 100);
        frame = run();
        columns = redesign(frame);
        for (const { i } of bad) applyFrameMoments(beams[i], frameEnds(beams[i]), P, mat);
      }
      for (let round = 0; round < 4; round++) {
        const dx = Math.max(...frame.drift.x), dy = Math.max(...frame.drift.y);
        if (dx <= 5e-3 && dy <= 5e-3) break;
        columns = columns.map((c) => ({ ...c, b: dx > 5e-3 ? c.b + 50 : c.b, h: dy > 5e-3 ? c.h + 50 : c.h }));
        frame = run();
        columns = redesign(frame);
        for (const bd of [...beams, ...transfers]) if (!bd.line.secondary) applyFrameMoments(bd, frameEnds(bd), P, mat);
      }
      const dmax = (d2) => Math.max(...d2);
      for (const [k, d2] of [["X", frame.drift.x], ["Y", frame.drift.y]]) if (dmax(d2) > 5e-3) model.warnings.push(`Storey drift in ${k} under the design earthquake is ${(dmax(d2) * 100).toFixed(2)} % of the storey height, above the 0.5 % damage limit: stiffen the structure (shear walls, or larger columns and beams).`);
      if (Math.max(frame.theta.x, frame.theta.y) > 0.1) model.warnings.push(`P-delta sensitivity is ${Math.max(frame.theta.x, frame.theta.y).toFixed(2)} (above 0.1): second-order sway effects must be included (ES EN 1998-1 4.4.2.2).`);
    } catch (e) {
      frame = null;
      model.warnings.push(`The 3D frame analysis could not be run (${e.message}); the simplified method was used instead.`);
    }
    model.warnings.push(...designCurvedBeams(model, [...beams.filter((b) => !b.line.secondary), ...transfers], P, mat));
    const tolG = Math.max(0, Number((_m = P.grouping) != null ? _m : 0) || 0);
    groupBeams([beams], tolG);
    const beamTypes = markBeams([beams])[0];
    beamTypes.push(...transfers);
    groupColumns(columns, tolG);
    const cTypes = /* @__PURE__ */ new Map();
    for (const c of [...columns].sort((p, q) => p.b * p.h - q.b * q.h || p.As - q.As)) {
      const sig = [c.b, c.h, ...levelGroups(c).map((g) => [g.to, g.level.b, g.level.h, g.level.n, g.level.dia, g.level.s, g.level.sCrit].join(":"))].join("|");
      if (!cTypes.has(sig)) cTypes.set(sig, { design: c, count: 0 });
      const t = cTypes.get(sig);
      t.count++;
      c.mark = `C${[...cTypes.keys()].indexOf(sig) + 1}`;
    }
    const nSlender = columns.filter((c) => c.slender).length;
    if (nSlender) model.warnings.push(`${nSlender} of ${columns.length} columns are slender: their second-order moments are included in the design (nominal curvature method).`);
    if (!braced) model.warnings.push("There are no shear walls in both directions, so the columns are designed as unbraced with an effective length of 1.5 x the storey height: an estimate that a frame analysis must confirm.");
    const baseMom = (c) => {
      var _a2, _b2, _c2, _d2, _e2;
      const f3 = (_a2 = frame == null ? void 0 : frame.columns.get(c.col.id)) == null ? void 0 : _a2[0];
      if (!f3) return void 0;
      const ab = (a, i, j) => Math.max(Math.abs(a[i]), Math.abs(a[j])), E = (a) => {
        const x = ab(a, 2, 3), y = ab(a, 4, 5);
        return Math.max(x + 0.3 * y, y + 0.3 * x);
      };
      const psi2 = psi2of(P), Ng = c.Nser * (slab2.gk + psi2 * slab2.qk) / (slab2.gk + slab2.qk);
      return {
        serB: Math.abs(f3.My[0] + f3.My[1]),
        serH: Math.abs(f3.Mx[0] + f3.Mx[1]),
        ulsB: Math.abs(1.35 * f3.My[0] + 1.5 * f3.My[1]),
        ulsH: Math.abs(1.35 * f3.Mx[0] + 1.5 * f3.Mx[1]),
        seisB: Math.abs(f3.My[0] + psi2 * f3.My[1]) + E(f3.My),
        seisH: Math.abs(f3.Mx[0] + psi2 * f3.Mx[1]) + E(f3.Mx),
        seisNmin: 1.08 * Ng - E(f3.N) - ((_c2 = (_b2 = c.col.top) == null ? void 0 : _b2.dNE) != null ? _c2 : 0),
        seisNmax: 1.08 * Ng + E(f3.N) + ((_e2 = (_d2 = c.col.top) == null ? void 0 : _d2.dNE) != null ? _e2 : 0)
      };
    };
    const near = (c, o) => {
      const dd = Math.hypot(c.x - o.x, c.y - o.y);
      if (!model.toReal || !dd) return 1;
      const a = model.toReal(c), b = model.toReal(o);
      return Math.min(1, Math.hypot(a.x - b.x, a.y - b.y) / dd);
    };
    {
      const up = columns.filter((c) => c.Nser <= 0);
      if (up.length) model.warnings.push(`${up.length} column(s) are lifted rather than loaded (a very short bay beside a long one): the beams there need holding down, or the axes need re-spacing.`);
    }
    let pileNote = "";
    let footings = columns.map((c) => designFooting(c, P, mat, 0, void 0, void 0, baseMom(c)));
    const size = (f3) => f3.B * 1e5 + f3.By;
    const group = (pick8) => {
      const g = /* @__PURE__ */ new Map();
      footings.forEach((f3) => {
        var _a2;
        return g.set(size(f3), Math.max((_a2 = g.get(size(f3))) != null ? _a2 : 0, pick8(f3)));
      });
      return g;
    };
    const hOf = group((f3) => f3.h);
    footings = columns.map((c, i) => designFooting(c, P, mat, hOf.get(size(footings[i])), void 0, void 0, baseMom(c)));
    const asOf = group((f3) => f3.bar.As);
    footings = columns.map((c, i) => {
      const f3 = footings[i], top = footings.find((o) => size(o) === size(f3) && o.bar.As === asOf.get(size(f3)));
      return designFooting(c, P, mat, f3.h, top.bar, void 0, baseMom(c));
    });
    const ringPairs = [];
    if (model.ringJoint && model.toReal) {
      const last = model.xs.length - 1;
      for (const c of columns.filter((q) => q.col.ix === 0)) {
        const o = columns.find((q) => q.col.ix === last && q.col.iy === c.col.iy);
        if (!o) continue;
        const pa = model.toReal(c.col), pb = model.toReal(o.col), gap = Math.hypot(pa.x - pb.x, pa.y - pb.y);
        const pair = { ...c, col: { ...c.col, x: c.col.x - 300 }, b: c.b + gap, Nser: c.Nser + o.Nser, NEd: c.NEd + o.NEd };
        ringPairs.push({ c, o, pair });
        footings = footings.filter((f3) => f3.col !== c && f3.col !== o);
        footings.push(designFooting(pair, P, mat));
      }
    }
    const Xmax = model.xs[model.xs.length - 1], Ymax = model.ys[model.ys.length - 1], bo = P.boundaryOffset;
    const boundary = model.boundary.length ? model.boundary : bo >= 0 ? [[-bo, -bo, Xmax + bo, -bo], [Xmax + bo, -bo, Xmax + bo, Ymax + bo], [Xmax + bo, Ymax + bo, -bo, Ymax + bo], [-bo, Ymax + bo, -bo, -bo]].map(([x0, y0, x1, y1]) => ({ a: { x: x0, y: y0 }, b: { x: x1, y: y1 } })) : [];
    if (boundary.some((s) => Math.abs(s.a.x - s.b.x) > 50 && Math.abs(s.a.y - s.b.y) > 50)) model.warnings.push("Property lines that are not parallel to the grid are ignored when placing foundations: check those edges by hand.");
    const clear = (x, y) => {
      const c = { l: Infinity, r: Infinity, b: Infinity, t: Infinity };
      for (const s of boundary) {
        if (Math.abs(s.a.x - s.b.x) <= 50 && y >= Math.min(s.a.y, s.b.y) - 1 && y <= Math.max(s.a.y, s.b.y) + 1) {
          const d2 = s.a.x - x;
          if (d2 < 0) c.l = Math.min(c.l, -d2);
          else c.r = Math.min(c.r, d2);
        }
        if (Math.abs(s.a.y - s.b.y) <= 50 && x >= Math.min(s.a.x, s.b.x) - 1 && x <= Math.max(s.a.x, s.b.x) + 1) {
          const d2 = s.a.y - y;
          if (d2 < 0) c.b = Math.min(c.b, -d2);
          else c.t = Math.min(c.t, d2);
        }
      }
      return c;
    };
    const straps = [], eccM = /* @__PURE__ */ new Map(), fwB = [];
    let foundationBeams = [], pileCaps = [], pile = null, stripDir = null;
    const letter = (j) => {
      var _a2;
      return (_a2 = model.yLabels[j]) != null ? _a2 : "?";
    }, colDesign = new Map(columns.map((c) => [c.col.id, c]));
    if (P.foundation === "strip") {
      const mean = (dir) => {
        const sp = model.beams.filter((l) => !l.secondary && l.dir === dir).flatMap((l) => l.spans);
        return sp.reduce((a, s) => a + s.L, 0) / Math.max(1, sp.length);
      };
      stripDir = model.ringJoint ? "X" : mean("X") <= mean("Y") ? "X" : "Y";
      const used = /* @__PURE__ */ new Set();
      for (const l of model.beams.filter((b) => !b.secondary && b.dir === stripDir)) {
        const cols = [l.spans[0].a, ...l.spans.map((s) => s.b)].map((c) => colDesign.get(c.id));
        cols.forEach((c) => used.add(c.col.id));
        const c0 = clear(cols[0].col.cx, cols[0].col.cy), c1 = clear(cols[cols.length - 1].col.cx, cols[cols.length - 1].col.cy);
        foundationBeams.push(designFoundationBeam("strip", stripDir, l.axis, cols, P, mat, stripDir === "X" ? [c0.l, c1.r] : [c0.b, c1.t]));
      }
      footings = footings.filter((f3) => !used.has(f3.col.col.id));
    } else if (P.foundation === "piles") {
      if (!(P.pileCapacity > 0)) {
        const pc = pileCapacityFromSoil(P);
        P.pileCapacity = Math.max(50, Math.floor(pc.safe / 10) * 10);
        pileNote = `Pile capacity was calculated from the soil data (${P.soilCu > 0 ? `clay, cu = ${P.soilCu} kPa` : `granular soil, friction angle ${P.soilPhi} degrees`}): shaft ${pc.shaft.toFixed(0)} kN + base ${pc.base.toFixed(0)} kN ultimate, ${P.pileCapacity} kN safe with a factor of 2.5. This is a first estimate from a static formula: confirm it with the soil report and pile load tests.`;
      }
      pileCaps = [...columns.filter((c) => !ringPairs.some((r) => r.c === c || r.o === c)), ...ringPairs.map((r) => r.pair)].map((c) => designPileCap(c, P, mat));
      const marks = /* @__PURE__ */ new Map();
      for (const c of [...pileCaps].sort((p, q) => p.n - q.n || p.h - q.h || p.barX.As - q.barX.As)) {
        const sig = [c.n, c.h, c.barX.dia, c.barX.spacing, c.barY.dia, c.barY.spacing].join("|");
        if (!marks.has(sig)) marks.set(sig, `PC${marks.size + 1}`);
        c.mark = marks.get(sig);
      }
      pile = designPile(Math.max(...pileCaps.map((c) => c.pileEd)), pileCaps.reduce((a, c) => a + c.n, 0), P, mat);
      footings = [];
    } else {
      const f100 = (v) => Math.floor(v / 100) * 100, gone = /* @__PURE__ */ new Set();
      footings = footings.map((f3) => {
        var _a2;
        const c = f3.col, lim = clear(c.col.cx, c.col.cy), ax = Math.min(lim.l, lim.r), ay = Math.min(lim.b, lim.t);
        if (f3.B / 2 <= ax && f3.By / 2 <= ay) return f3;
        const need = f3.B * f3.By, Bx = Math.min(f3.B, f100(2 * ax)), By = Math.min(f3.By, f100(2 * ay));
        const narrow = Bx < f3.B ? { B: Bx, By: Math.max(By, Math.ceil(need / Bx / 100) * 100) } : { B: Math.max(Bx, Math.ceil(need / By / 100) * 100), By };
        if (narrow.B >= c.b + 300 && narrow.By >= c.h + 300 && narrow.B <= 2 * ax && narrow.By <= 2 * ay && Math.max(narrow.B, narrow.By) <= 3 * Math.min(narrow.B, narrow.By)) {
          const nf = designFooting(c, P, mat, 0, void 0, narrow, baseMom(c));
          if (nf.ok && nf.pSer <= P.soilBearing + 1e-6) return nf;
        }
        const dir = ax - f3.B / 2 <= ay - f3.By / 2 ? "X" : "Y", sign = (dir === "X" ? lim.l <= lim.r : lim.b <= lim.t) ? 1 : -1, a = dir === "X" ? ax : ay;
        const inner = (_a2 = columns.filter((o) => dir === "X" ? o.col.iy === c.col.iy && sign * (o.col.x - c.col.x) > 0 : o.col.ix === c.col.ix && sign * (o.col.y - c.col.y) > 0).sort((p, q) => Math.abs(p.col.x - c.col.x) + Math.abs(p.col.y - c.col.y) - Math.abs(q.col.x - c.col.x) - Math.abs(q.col.y - c.col.y))[0]) != null ? _a2 : null;
        const S = inner ? Math.abs(inner.col.x - c.col.x) + Math.abs(inner.col.y - c.col.y) : 0, wMax = 2 * (dir === "X" ? ay : ax);
        let s = designBoundaryFooting(P.edgeFooting === "strap" && inner ? "strap" : "eccentric", c, inner, S, dir, sign, a, wMax, P, mat);
        if (!s.ok && s.kind === "strap") s = designBoundaryFooting("eccentric", c, inner, S, dir, sign, a, wMax, P, mat);
        else if (!s.ok && inner) s = designBoundaryFooting("strap", c, inner, S, dir, sign, a, wMax, P, mat);
        if (!s.ok) {
          fwB.push(`The footing of column ${model.xLabels[c.col.ix]}/${model.yLabels[c.col.iy]} cannot be kept inside the property line as a pad, strap or eccentric footing: use a combined footing with its neighbour, or a raft.`);
          return f3;
        }
        if (s.kind === "eccentric" && inner) {
          const sp = model.beams.flatMap((l) => l.spans).find((q) => q.a === c.col && q.b === inner.col || q.b === c.col && q.a === inner.col);
          if (sp) eccM.set(sp, s.Mtie);
        }
        straps.push(s);
        gone.add(f3);
        return f3;
      }).filter((f3) => !gone.has(f3));
      const sMarks = /* @__PURE__ */ new Map();
      for (const s of straps) {
        const sig = [s.kind, s.L1, s.W1, s.h1, s.barT.dia, s.barT.spacing, (_n = s.strap) == null ? void 0 : _n.h, (_o = s.strap) == null ? void 0 : _o.nTop, (_p = s.strap) == null ? void 0 : _p.diaTop, (_q = s.strap) == null ? void 0 : _q.s].join("|");
        if (!sMarks.has(sig)) sMarks.set(sig, `${s.kind === "strap" ? "SB" : "EF"}${sMarks.size + 1}`);
        s.mark = sMarks.get(sig);
      }
      const hit = (p, q) => {
        const k = near(p.col.col, q.col.col);
        if (k < 0.05) return false;
        return Math.abs(p.col.col.x - q.col.col.x) * k < (p.B + q.B) / 2 + 100 && Math.abs(p.col.col.y - q.col.col.y) * k < (p.By + q.By) / 2 + 100;
      };
      const paired = /* @__PURE__ */ new Set();
      for (const f3 of [...footings].sort((p, q) => q.B - p.B)) {
        if (paired.has(f3)) continue;
        const g = footings.filter((o) => o !== f3 && !paired.has(o) && hit(f3, o) && (o.col.col.ix === f3.col.col.ix || o.col.col.iy === f3.col.col.iy)).sort((p, q) => Math.hypot(p.col.col.x - f3.col.col.x, p.col.col.y - f3.col.col.y) - Math.hypot(q.col.col.x - f3.col.col.x, q.col.col.y - f3.col.col.y))[0];
        if (!g) continue;
        const dir = f3.col.col.iy === g.col.col.iy ? "X" : "Y";
        const cols = [f3.col, g.col].sort((p, q) => dir === "X" ? p.col.x - q.col.x : p.col.y - q.col.y);
        foundationBeams.push(designFoundationBeam("combined", dir, dir === "X" ? letter(f3.col.col.iy) : model.xLabels[f3.col.col.ix], cols, P, mat));
        paired.add(f3);
        paired.add(g);
      }
      footings = footings.filter((f3) => !paired.has(f3));
    }
    const fbMarks = /* @__PURE__ */ new Map();
    for (const b of foundationBeams) {
      const sig = [b.L, b.B, b.h, b.bottomL.dia, b.bottomL.spacing, b.topL.dia, b.topL.spacing].join("|"), pre = b.kind === "strip" ? "SF" : "CF";
      if (!fbMarks.has(sig)) fbMarks.set(sig, `${pre}${fbMarks.size + 1}`);
      b.mark = fbMarks.get(sig);
    }
    groupFootings(footings, tolG);
    const fTypes = /* @__PURE__ */ new Map();
    for (const f3 of [...footings].sort((p, q) => p.B - q.B || p.h - q.h || p.bar.As - q.bar.As)) {
      const sig = [f3.B, f3.By, f3.h, f3.bar.dia, f3.bar.spacing].join("|");
      if (!fTypes.has(sig)) fTypes.set(sig, { design: f3, count: 0 });
      fTypes.get(sig).count++;
      f3.mark = `F${[...fTypes.keys()].indexOf(sig) + 1}`;
    }
    const fw = [];
    if (footings.some((f3) => !f3.ok)) fw.push("Some pad footings could not be made to work: the bearing pressure is too low for isolated pads.");
    const clash = footings.filter((f3) => footings.some((o) => o !== f3 && near(o.col.col, f3.col.col) >= 0.05 && Math.abs(o.col.col.x - f3.col.col.x) * near(o.col.col, f3.col.col) < (o.B + f3.B) / 2 + 100 && Math.abs(o.col.col.y - f3.col.col.y) * near(o.col.col, f3.col.col) < (o.By + f3.By) / 2 + 100)).length;
    if (clash) fw.push(`${clash} pad footings overlap or nearly touch their neighbours: use combined or strip footings there.`);
    const area = footings.reduce((a, f3) => a + f3.B * f3.By, 0), plan = model.panels.reduce((a, p) => a + p.lx * p.ly, 0);
    if (area > 0.5 * plan) fw.push(`Footings cover ${Math.round(100 * area / plan)} % of the building footprint: a raft foundation is likely to be more economical.`);
    let tieBeams = designTieBeams(model, columns, P, mat, eccM).filter((t) => t.dir !== stripDir).filter((t) => !straps.some((s) => {
      var _a2, _b2;
      return s.strap && (t.span.a === s.ext.col && t.span.b === ((_a2 = s.inner) == null ? void 0 : _a2.col) || t.span.b === s.ext.col && t.span.a === ((_b2 = s.inner) == null ? void 0 : _b2.col));
    }));
    fw.push(...fwB);
    if (straps.some((s) => s.kind === "eccentric")) fw.push("Eccentric footings on the property line put a moment N x e into the tie beam behind them (included in the tie beam design) and into the column, which is NOT included: check those columns.");
    {
      const over = [
        ...pileCaps.filter((c) => {
          const l = clear(c.col.col.cx, c.col.col.cy);
          return c.Lx / 2 > Math.min(l.l, l.r) || c.Ly / 2 > Math.min(l.b, l.t);
        }).map(() => "pile cap"),
        ...foundationBeams.filter((b) => b.cols.some((c) => {
          const l = clear(c.col.cx, c.col.cy);
          return b.B / 2 > (b.dir === "X" ? Math.min(l.b, l.t) : Math.min(l.l, l.r));
        })).map(() => "strip or combined footing")
      ];
      if (over.length) fw.push(`${over.length} foundation(s) (${[...new Set(over)].join(", ")}) cross the property line: move them inward or change the foundation type.`);
    }
    if (foundationBeams.some((b) => b.kind === "combined" && b.B > b.L)) fw.push("A combined footing comes out wider than it is long: the ground is too weak for footings of this kind, use a raft.");
    if (foundationBeams.some((b) => !b.ok)) fw.push("A combined or strip footing could not be made to work at 1500 mm thickness: use a raft or piles.");
    if (pile && pileCaps.length) {
      const V = frame ? Math.max(frame.baseShear.x, frame.baseShear.y, 1.5 * frame.storeyForce.wx.reduce((a, b) => a + b, 0), 1.5 * frame.storeyForce.wy.reduce((a, b) => a + b, 0)) : 0;
      const Hp = V / pile.count, Lf = (P.soilCu > 0 && P.soilCu < 50 ? 7 : 5) * P.pileDia / 1e3, M = Hp * Lf / 2, Ds = P.pileDia - 2 * 75 - 2 * pile.linkDia - pile.barDia;
      const MRd = (nn, dia) => nn * Math.PI * dia * dia / 4 * mat.fyd * Ds / Math.PI / 1e6;
      let ok = MRd(pile.nBars, pile.barDia) >= M;
      if (!ok) {
        search: for (const dia of [16, 20, 24, 28, 32]) for (let nn = 6; nn <= 16; nn += 2) if (nn * dia * dia >= pile.nBars * pile.barDia ** 2 && MRd(nn, dia) >= M) {
          pile.nBars = nn;
          pile.barDia = dia;
          ok = true;
          break search;
        }
      }
      pile.lateral = { H: Hp, M, MRd: MRd(pile.nBars, pile.barDia), fixity: Lf * 1e3, ok };
      if (!ok) fw.push(`The piles cannot carry the lateral load in bending (${Hp.toFixed(0)} kN and ${M.toFixed(0)} kNm each): use larger piles, more piles or raking piles.`);
    }
    if (pileNote) fw.push(pileNote);
    if (pileCaps.length) fw.push("Pile groups: the load per pile is limited to the single-pile capacity times the group efficiency (Converse-Labarre, piles at 3 diameters). The lateral load is shared equally by all piles, which needs the caps tied together by the tie beams and the ground slab.");
    if (pileCaps.some((c) => !c.ok)) fw.push(`Some columns need more than 9 piles of ${P.pileCapacity} kN: use larger piles.`);
    if (pile && pile.stress > pile.stressLimit) fw.push(`Pile concrete stress ${pile.stress.toFixed(1)} MPa exceeds ${pile.stressLimit.toFixed(1)} MPa: use a larger pile or stronger concrete.`);
    if (stripDir) {
      const gap = Math.min(...(stripDir === "X" ? model.ys : model.xs).slice(1).map((v, i, a2) => v - (i ? a2[i - 1] : (stripDir === "X" ? model.ys : model.xs)[0]))), wide = Math.max(...foundationBeams.map((b) => b.B));
      if (wide > gap - 300) fw.push(`Strip footings ${wide} mm wide nearly fill the ${Math.round(gap)} mm between column lines: a raft is the better choice.`);
    }
    const cantW = cantilevers.reduce((a, c) => a + (c.gk + psiEof(P) * c.qk) * c.cant.Lc * c.cant.len / 1e6 + P.parapetLoad * c.cant.len / 1e3, (_r = flat == null ? void 0 : flat.wallWeight) != null ? _r : 0);
    const lateral = designLateral(model, slab2, beams, columns, P, mat, cantW, frame == null ? void 0 : frame.walls, frame == null ? void 0 : frame.coupling);
    if (!lateral) fw.push(frame ? "No shear walls in the layout: wind and earthquake are carried by the frame of beams and columns, as analysed in 3D (see the analysis sheet)." : "No shear walls in the layout: lateral loads (wind, earthquake) are not resisted by anything this tool has designed.");
    if (lateral && (P.foundation === "strip" || P.foundation === "piles")) fw.push(`Shear walls keep their own spread footings in a ${P.foundation === "strip" ? "strip" : "piled"} foundation: check them against the ${P.foundation === "strip" ? "strips" : "pile caps"} and combine where they meet.`);
    let wallFootings = ((_s = lateral == null ? void 0 : lateral.walls) != null ? _s : []).map((w) => designWallFooting(w, model, lateral.q, P, mat));
    const wfMarks = /* @__PURE__ */ new Map();
    for (const w of wallFootings) {
      const sig = w.feasible ? [w.L, w.B, w.h, w.bottomL.dia, w.bottomL.spacing].join("|") : "x";
      if (!wfMarks.has(sig)) wfMarks.set(sig, `WF${wfMarks.size + 1}`);
      w.mark = wfMarks.get(sig);
    }
    const wfBad = wallFootings.filter((w) => !w.feasible).length;
    const hits = (w) => {
      const [lx, ly] = w.wall.wall.dir === "X" ? [w.L, w.B] : [w.B, w.L];
      return footings.some((f3) => Math.abs(f3.col.col.cx - w.wall.wall.x) < (f3.B + lx) / 2 && Math.abs(f3.col.col.cy - w.wall.wall.y) < (f3.By + ly) / 2);
    };
    const wfClash = wallFootings.filter((w) => w.feasible && hits(w)).length;
    const reasons = [
      clash ? "pad footings overlap" : "",
      area > 0.5 * plan ? "pads cover over half the footprint" : "",
      footings.some((f3) => !f3.ok) ? "pads do not work on this soil" : "",
      wfBad ? "a shear wall cannot be held by an isolated footing" : "",
      wfClash ? "shear wall footings run into the column pads" : ""
    ].filter(Boolean);
    const useRaft = P.foundation === "raft" || P.foundation === "auto" && reasons.length > 0;
    let raft = null;
    if (useRaft) {
      const rl = { l: Infinity, r: Infinity, b: Infinity, t: Infinity };
      for (const c of columns) {
        const k = clear(c.col.cx, c.col.cy);
        rl.l = Math.min(rl.l, k.l + c.col.x - c.b / 2 - 100);
        rl.r = Math.min(rl.r, k.r + Xmax - c.col.x - c.b / 2 - 100);
        rl.b = Math.min(rl.b, k.b + c.col.y - c.h / 2 - 100);
        rl.t = Math.min(rl.t, k.t + Ymax - c.col.y - c.h / 2 - 100);
      }
      raft = designRaft(model, columns, lateral, P, mat, { l: Math.max(rl.l, 200), r: Math.max(rl.r, 200), b: Math.max(rl.b, 200), t: Math.max(rl.t, 200) });
      straps.length = 0;
      fw.length = 0;
      if (!lateral) fw.push(frame ? "No shear walls in the layout: wind and earthquake are carried by the frame of beams and columns, as analysed in 3D (see the analysis sheet)." : "No shear walls in the layout: lateral loads (wind, earthquake) are not resisted by anything this tool has designed.");
      if (P.foundation === "auto") fw.push(`A raft foundation was chosen because ${reasons.join(", ")}.`);
      if (model.panels.length < (model.xs.length - 1) * (model.ys.length - 1) - model.stairs.length - model.openings.length) fw.push("The raft is taken as the rectangle around the whole grid, although the building plan is not rectangular: adjust its outline.");
      fw.push(...raft.warnings);
      footings = [];
      fTypes.clear();
      tieBeams = [];
      wallFootings = [];
      foundationBeams = [];
    } else {
      const wfOut = wallFootings.filter((w) => {
        if (!w.feasible) return false;
        const ww = w.wall.wall, k = clear(ww.x, ww.y), [lx, ly] = ww.dir === "X" ? [w.L, w.B] : [w.B, w.L];
        return lx / 2 > Math.min(k.l, k.r) || ly / 2 > Math.min(k.b, k.t);
      }).length;
      if (wfOut) fw.push(`${wfOut} shear wall footing(s) cross the property line: move the wall inward, or use a raft.`);
      if (wfBad) fw.push(`${wfBad} shear wall(s) cannot be held by an isolated footing (overturning): use a raft, or tie the wall footing to the neighbouring columns.`);
      if (wfClash) fw.push(`${wfClash} shear wall footing(s) overlap column pad footings: combine them, or use a raft.`);
    }
    const retLen = model.retaining.reduce((a, s) => a + Math.hypot(s.b.x - s.a.x, s.b.y - s.a.y), 0);
    const retaining = retLen > 0 || P.retainingHeight > 0 ? designRetaining(P, mat, retLen, retLen > 0) : null;
    const tanks = model.tanks.length ? model.tanks.map((t) => designTank(t, P, mat, true)) : P.tankL > 0 && P.tankB > 0 ? [designTank({ x0: 0, y0: 0, x1: P.tankL, y1: P.tankB }, P, mat, false)] : [];
    const basement = P.basementDepth > 0 ? designBasementWall(P, mat, 2 * (Xmax + Ymax)) : null;
    if (basement && P.foundationDepth < P.basementDepth + 300) fw.push(`The founding depth (${P.foundationDepth} mm) is above the basement floor: set it to at least ${P.basementDepth + 500} mm so the foundations are below the basement.`);
    if (basement && basement.hw > 0) {
      const A2 = (Xmax + 600) * (Ymax + 600) / 1e6, uplift = 10 * basement.hw * A2 / 1e3;
      const resist = 0.9 * (columns.reduce((a, c) => a + c.Nser * slab2.gk / (slab2.gk + slab2.qk), 0) + (raft ? raft.Wraft : 0));
      basement.flotation = { uplift, resist, fs: resist / uplift };
      if (resist / uplift < 1.1) fw.push(`The building could float: uplift ${uplift.toFixed(0)} kN against ${resist.toFixed(0)} kN of dead weight (factor ${(resist / uplift).toFixed(2)}, 1.1 needed). Add weight, anchors or drainage.`);
      if (raft) fw.push("Ground water under the raft: the water and the soil together push up with the weight of the building, which is the pressure the raft is already designed for, so its bending steel is not changed. Use the 0.2 mm crack limit, water bars at every joint and a tanking membrane.");
      if (!raft) fw.push("With ground water above the basement floor, choose a raft foundation: separate footings leave the basement floor to resist the water pressure on its own.");
    }
    fw.push(...(_t = retaining == null ? void 0 : retaining.warnings) != null ? _t : [], ...tanks.flatMap((t) => t.warnings), ...(_u = basement == null ? void 0 : basement.warnings) != null ? _u : []);
    let settlement = null;
    if (P.soilEs > 0 || P.soilMv > 0) {
      const est = (q, B) => (P.soilEs > 0 ? q * (B / 1e3) * 0.91 * 0.82 / P.soilEs : 0) + (P.soilMv > 0 ? P.soilMv * 0.55 * q * 2 * (B / 1e3) : 0);
      const pads = footings.map((f3) => ({ col: f3.col.col, s: est(f3.Nser / (f3.B * f3.By / 1e6), Math.sqrt(f3.B * f3.By)) }));
      let worst = 0;
      for (const a of pads) for (const b of pads) if (a !== b && Math.abs(a.col.ix - b.col.ix) + Math.abs(a.col.iy - b.col.iy) === 1) worst = Math.max(worst, Math.abs(a.s - b.s) / Math.hypot(a.col.x - b.col.x, a.col.y - b.col.y));
      const raftS = raft ? est((raft.qMax + raft.qMin) / 2, Math.min(raft.x1 - raft.x0, raft.y1 - raft.y0)) : null;
      const groupS = pileCaps.length ? Math.max(...pileCaps.map((c) => {
        const Bx = c.Lx + P.pileLength / 3, By = c.Ly + P.pileLength / 3;
        return est(c.col.Nser / (Bx * By / 1e6), Math.sqrt(Bx * By));
      })) : null;
      settlement = { max: Math.max(0, ...pads.map((p) => p.s)), min: pads.length ? Math.min(...pads.map((p) => p.s)) : 0, distortion: worst, raft: raftS, piles: groupS };
      if (groupS !== null && groupS > 50) fw.push(`Estimated settlement of the pile groups reaches ${groupS.toFixed(0)} mm: lengthen the piles or found them in a stiffer layer.`);
      if (settlement.max > 50) fw.push(`Estimated settlement of the pad footings reaches ${settlement.max.toFixed(0)} mm, above the 50 mm usually accepted for isolated footings: enlarge them, use a raft or piles, or improve the ground.`);
      if (worst > 1 / 500) fw.push(`Estimated differential settlement between neighbouring footings is 1 in ${Math.round(1 / worst)}, more than the 1 in 500 a framed building tolerates: even out the bearing pressures or use a raft.`);
      if (raftS !== null && raftS > 100) fw.push(`Estimated settlement of the raft is ${raftS.toFixed(0)} mm: have a geotechnical engineer check it.`);
    }
    const warnings = [...model.warnings, ...stairs.flatMap((s) => s.warnings), ...stairVariants.flatMap((s) => s.warnings), ...fw, ...(_v = lateral == null ? void 0 : lateral.warnings) != null ? _v : [], ...slab2.warnings, ...[...beams, ...transfers].flatMap((b) => b.warnings), ...columns.flatMap((c) => c.warnings)];
    const d = { params: P, mat, slab: slab2, beams, columns, beamTypes, columnTypes: [...cTypes.values()], footings, footingTypes: [...fTypes.values()], stairs, stairVariants, cantilevers, cornerBalconies, ribbed, flat, precast, tieBeams, lateral, settlement, frameInput, stack: stack ? { storeysAbove: stack.storeysAbove, planted, transfers } : null, setback, frame, roofFactor, foundationBeams, pileCaps, pile, straps, boundary, retaining, tanks, basement, quantities: [], wallFootings, raft, bbs: [], warnings: [...new Set(warnings)], codeNotes: codes.notes };
    reschedule(model, d);
    return d;
  }
  var barWeight = (dia) => dia * dia / 162;
  function reschedule(model, d) {
    d.bbs = schedule(model, d);
    const nFl = d.setback ? d.setback.full : d.params.storeys;
    for (const r of d.bbs) {
      const g = memberGroup(r.member);
      r.floors = (g === "Slabs" || g === "Beams") && !/^Transfer/.test(r.member) ? nFl : 1;
    }
    d.quantities = quantities(model, d);
  }
  function groupBlocks(blocks) {
    var _a;
    const sets = blocks.map((b) => b.design.beams.filter((o) => !o.transfer));
    groupBeams(sets, Math.max(0, Number((_a = blocks[0].design.params.grouping) != null ? _a : 0) || 0));
    const types = markBeams(sets);
    blocks.forEach((b, i) => {
      var _a2, _b;
      b.design.beamTypes = [...types[i], ...(_b = (_a2 = b.design.stack) == null ? void 0 : _a2.transfers) != null ? _b : []];
      reschedule(b.model, b.design);
    });
  }
  function schedule(model, d) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
    const { params: P, mat, slab: slab2 } = d, rows = [];
    const add = (member, bar3, dia, members, perMember, length, dims) => {
      const r = rows.find((x) => x.member === member && x.bar === bar3 && x.dia === dia && x.length === length && x.perMember === perMember);
      if (r) {
        r.members += members;
        return;
      }
      const L = Math.round(length / 10) * 10, code = shapeCode(member, bar3), shape = dims && dims.length === 1 ? "00" : code;
      rows.push({ member, bar: bar3, dia, members, perMember, length: L, shape, dims: shape === "00" ? [L] : dims });
    };
    const linkDims = (b, h, c) => [b - 2 * c, h - 2 * c];
    const uDims = (len, leg) => [leg, len - 2 * leg, leg];
    const r50 = (v) => Math.ceil(v / 50) * 50;
    for (const r of bottomRuns(slab2)) {
      const marks = [...new Set(r.panels.map((p) => p.mark))], name = `Slab ${marks.length > 4 ? marks[0] + " to " + marks[marks.length - 1] : marks.join("+")}`;
      for (const L of r.pieces) add(name, `${r.layer} \xD8${r.bar.dia} c/c ${r.bar.spacing}${r.panels.length > 1 ? ", through " + r.panels.length + " panels" : ""}`, r.bar.dia, 1, Math.ceil((r.c1 - r.c0) / r.bar.spacing) + 1, L);
    }
    for (const c of d.cornerBalconies) {
      const name = `Cantilever corner ${c.mark}`, k = c.corner, lap = 40 * c.top.dia;
      add(name, `Top, along X \xD8${c.top.dia} c/c ${c.top.spacing}`, c.top.dia, 1, Math.ceil(k.ay / c.top.spacing) + 1, r50(k.ax + 1.5 * k.ax + lap));
      add(name, `Top, along Y \xD8${c.top.dia} c/c ${c.top.spacing}`, c.top.dia, 1, Math.ceil(k.ax / c.top.spacing) + 1, r50(k.ay + 1.5 * k.ay + lap));
      add(name, `Bottom mat \xD8${c.bottom.dia} c/c ${c.bottom.spacing}`, c.bottom.dia, 1, Math.ceil(k.ax / c.bottom.spacing) + Math.ceil(k.ay / c.bottom.spacing) + 2, r50(Math.max(k.ax, k.ay)));
      add(name, "Diagonal top bars at the corner column", 12, 1, 3, r50(1.5 * Math.hypot(k.ax, k.ay) + 2 * lap));
    }
    if (model.skewFactor) for (const p of slab2.panels) {
      const lx = p.panel.lx, nb = Math.ceil(0.2 * lx / p.botShort.spacing) + 1;
      add(`Slab ${p.mark}`, `Skew corner bars \xD8${p.botShort.dia} c/c ${p.botShort.spacing}, top and bottom`, p.botShort.dia, 1, 2 * 2 * nb, r50(0.4 * lx + 40 * p.botShort.dia));
    }
    {
      const topArea = slab2.edges.reduce((t, e) => t + Math.hypot(e.x1 - e.x0, e.y1 - e.y0) * (e.extNeg + e.extPos) / 1e6, 0);
      if (topArea > 0) add("Slab top", "Chairs \xD810 under the top bars, about 1 per m2", 10, 1, Math.ceil(topArea), r50(2 * (slab2.h - 2 * P.coverSlab) + 400));
    }
    for (const e of slab2.edges) {
      const len = Math.hypot(e.x1 - e.x0, e.y1 - e.y0), legs = 2 * (slab2.h - 2 * P.coverSlab);
      const nT = Math.ceil(len / e.bar.spacing) + 1, Lt = e.extNeg + e.extPos + (e.continuous ? 0 : P.beamWidth) + legs;
      if (topCurtailed(e, slab2.h)) {
        add("Slab top", `T1 \xD8${e.bar.dia} c/c ${e.bar.spacing}, alternate bars to 0.3 L`, e.bar.dia, 1, Math.ceil(nT / 2), r50(Lt), uDims(r50(Lt), legs / 2));
        add("Slab top", `T1 \xD8${e.bar.dia} c/c ${e.bar.spacing}, alternate bars to 0.15 L`, e.bar.dia, 1, Math.floor(nT / 2), r50((e.extNeg + e.extPos) / 2 + legs), uDims(r50((e.extNeg + e.extPos) / 2 + legs), legs / 2));
      } else add("Slab top", `T1 \xD8${e.bar.dia} c/c ${e.bar.spacing}`, e.bar.dia, 1, nT, r50(Lt), uDims(r50(Lt), legs / 2));
      add("Slab top", "Distribution \xD88 c/c 250 under the top bars", 8, 1, Math.ceil((e.extNeg + e.extPos) / 250) + 1, r50(len));
    }
    for (const b of [...d.beams, ...(_b = (_a = d.stack) == null ? void 0 : _a.transfers) != null ? _b : []]) {
      const name = `${b.transfer ? "Transfer beam" : "Beam"} ${b.mark}`, total = b.line.spans.reduce((a, s) => a + s.L, 0) + b.cants.reduce((a, c) => {
        var _a2;
        return a + ((_a2 = c == null ? void 0 : c.L) != null ? _a2 : 0);
      }, 0);
      for (const c of b.cants) if (c) add(name, "Links, cantilever", b.linkDia, 1, Math.ceil(c.L / c.s) + 1, r50(2 * (b.b - 2 * P.coverBeam) + 2 * (b.h - 2 * P.coverBeam) + 160), linkDims(b.b, b.h, P.coverBeam));
      b.spans.forEach((s) => {
        var _a2;
        const dB = (_a2 = s.dBot) != null ? _a2 : b.botDia, full = r50(s.span.L + 2 * beamBottomAnchor(b, s, P, mat)), cut = beamBottomCurtail(b, s, P, mat);
        if (cut) {
          add(name, "Bottom", dB, 1, cut.nFull, full);
          add(name, "Bottom, stopped short of the supports", dB, 1, cut.nCut, cut.L);
        } else add(name, "Bottom", dB, 1, s.nBot, full);
      });
      const asl = Math.max(0, ...((_c = b.torsion) != null ? _c : []).map((t) => t.asl));
      if (asl > 0) add(name, "Torsion bars round the section", 12, 1, Math.max(4, 2 * Math.ceil(asl / 113 / 2)), r50(total + 2 * anchorage(12, mat).lbd));
      const lapTop = beamTopLap(b, P, mat);
      {
        const Lc = r50(total + Math.floor(total / 12e3) * lapTop + 2 * 12 * b.topDia + 2 * (b.h - 2 * P.coverBeam));
        add(name, "Top continuous", b.topDia, 1, (_d = b.nCont) != null ? _d : 2, Lc, uDims(Lc, 12 * b.topDia + b.h - 2 * P.coverBeam));
      }
      b.supports.forEach((s, i) => {
        var _a2, _b2, _c2;
        if (s.nTop <= ((_a2 = b.nCont) != null ? _a2 : 2)) return;
        const left = i > 0 ? 0.3 * b.line.spans[i - 1].L : 0, right = i < b.line.spans.length ? 0.3 * b.line.spans[i].L : 0;
        if (topLayers(b, s, P) > 1) add(name, "Spacer bars \xD825 under the first layer, every 1.0 m", 25, 1, Math.ceil((left + right || b.h) / 1e3) + 1, r50(b.b - 2 * P.coverBeam));
        add(name, "Top at support", (_b2 = s.dTop) != null ? _b2 : b.topDia, 1, s.nTop - ((_c2 = b.nCont) != null ? _c2 : 2), r50(left + right + (left && right ? 0 : b.h)));
      });
      const hook = Math.max(10 * b.linkDia, 70);
      b.spans.forEach((s) => {
        const count = 2 * Math.ceil(s.zone / s.sSupport) + Math.max(0, Math.ceil((s.span.L - 2 * s.zone) / s.sSpan)) + 1;
        add(name, "Links", b.linkDia, 1, count, r50(2 * (b.b - 2 * P.coverBeam) + 2 * (b.h - 2 * P.coverBeam) + 2 * hook), linkDims(b.b, b.h, P.coverBeam));
      });
    }
    for (const c of d.columns) {
      const name = `Column ${c.mark}`, even = !unevenStoreys(P);
      for (const g of levelGroups(c)) {
        const l = g.level, many = c.levels.length > 1 && levelGroups(c).length > 1;
        const runs = [];
        for (let k = g.from; k <= g.to; k++) {
          const H = storeyH(P, k), last = runs[runs.length - 1];
          if (last && last.H === H) last.to = k;
          else runs.push({ from: k, to: k, H });
        }
        for (const r of runs) {
          const nSt = r.to - r.from + 1, tag = many || !even ? r.from === r.to ? ` (storey ${r.from})` : ` (storeys ${r.from}-${r.to})` : "";
          add(name, `Vertical${tag}`, l.dia, 1, l.n * nSt, r50(r.H + anchorage(l.dia, mat).lap));
          const links = 2 * Math.ceil(c.lCrit / l.sCrit) + Math.ceil(Math.max(0, r.H - 2 * c.lCrit) / l.s) + 1;
          add(name, `Links${tag}`, l.linkDia, 1, links * nSt, r50(2 * (l.b - 2 * P.coverCol) + 2 * (l.h - 2 * P.coverCol) + 2 * Math.max(10 * l.linkDia, 70)), linkDims(l.b, l.h, P.coverCol));
        }
      }
    }
    for (const f3 of d.footings) {
      const cv = 2 * P.coverFooting, bend = f3.straight ? 0 : 2 * 12 * f3.bar.dia;
      add(`Footing ${f3.mark}`, `Bottom, along X \xD8${f3.bar.dia} c/c ${f3.bar.spacing}`, f3.bar.dia, 1, Math.ceil((f3.By - cv) / f3.bar.spacing) + 1, r50(f3.B - cv + bend), f3.straight ? [r50(f3.B - cv)] : uDims(r50(f3.B - cv + bend), 12 * f3.bar.dia));
      add(`Footing ${f3.mark}`, `Bottom, along Y \xD8${f3.bar.dia} c/c ${f3.bar.spacing}`, f3.bar.dia, 1, Math.ceil((f3.B - cv) / f3.bar.spacing) + 1, r50(f3.By - cv + bend), f3.straight ? [r50(f3.By - cv)] : uDims(r50(f3.By - cv + bend), 12 * f3.bar.dia));
      add(`Footing ${f3.mark}`, "Column starters", f3.col.dia, 1, f3.col.n, r50(P.foundationDepth + anchorage(f3.col.dia, mat).lap + 300));
    }
    for (const b of d.foundationBeams) {
      const name = `${b.kind === "strip" ? "Strip" : "Combined"} footing ${b.mark}`, cv = 2 * P.coverFooting, stock = 12e3;
      const long = (tag, bar3) => {
        const lap = anchorage(bar3.dia, mat).lap, pieces = Math.ceil((b.L - cv) / (stock - lap));
        add(name, `${tag} \xD8${bar3.dia} c/c ${bar3.spacing}`, bar3.dia, 1, (Math.ceil((b.B - cv) / bar3.spacing) + 1) * pieces, r50(Math.min(stock, (b.L - cv) / pieces + lap)));
      };
      long("Bottom, along", b.bottomL);
      long("Top, along", b.topL);
      add(name, `Bottom, across \xD8${b.bottomT.dia} c/c ${b.bottomT.spacing}`, b.bottomT.dia, 1, Math.ceil((b.L - cv) / b.bottomT.spacing) + 1, r50(b.B - cv + 24 * b.bottomT.dia));
      if (b.links) add(name, `Links ${b.links.legs} legs \xD8${b.links.dia} c/c ${b.links.s}`, b.links.dia, 1, (Math.ceil(b.L / b.links.s) + 1) * Math.ceil(b.links.legs / 2), r50(2 * (b.B / Math.ceil(b.links.legs / 2) + b.h - 4 * P.coverFooting) + 200));
      for (const c of b.cols) add(name, "Column starters", c.dia, 1, c.n, r50(P.foundationDepth + anchorage(c.dia, mat).lap + 300));
    }
    for (const s of d.straps) {
      const name = `${s.kind === "strap" ? "Strap" : "Eccentric"} footing ${s.mark}`, cv = 2 * P.coverFooting;
      add(name, `Footing bottom, along boundary \xD8${s.barT.dia} c/c ${s.barT.spacing}`, s.barT.dia, 1, Math.ceil((s.L1 - cv) / s.barT.spacing) + 1, r50(s.W1 - cv + 24 * s.barT.dia));
      add(name, `Footing bottom, across \xD8${s.barL.dia} c/c ${s.barL.spacing}`, s.barL.dia, 1, Math.ceil((s.W1 - cv) / s.barL.spacing) + 1, r50(s.L1 - cv + 24 * s.barL.dia));
      add(name, "Column starters", s.ext.dia, 1, s.ext.n, r50(P.foundationDepth + anchorage(s.ext.dia, mat).lap + 300));
      if (s.strap) {
        const len = s.S + s.a + 2 * anchorage(s.strap.diaTop, mat).lbd;
        add(name, "Strap top", s.strap.diaTop, 1, s.strap.nTop, r50(len));
        add(name, "Strap bottom", s.strap.diaBot, 1, s.strap.nBot, r50(len));
        add(name, "Strap links", s.strap.linkDia, 1, Math.ceil(s.S / s.strap.s) + 1, r50(2 * (s.strap.b + s.strap.h - 4 * P.coverFooting) + 200));
      }
    }
    for (const c of d.pileCaps) {
      const name = `Pile cap ${c.mark}`;
      add(name, `Bottom X \xD8${c.barX.dia} c/c ${c.barX.spacing}`, c.barX.dia, 1, Math.ceil((c.Ly - 150) / c.barX.spacing) + 1, r50(c.Lx - 150 + 2 * (c.h - 250)));
      add(name, `Bottom Y \xD8${c.barY.dia} c/c ${c.barY.spacing}`, c.barY.dia, 1, Math.ceil((c.Lx - 150) / c.barY.spacing) + 1, r50(c.Ly - 150 + 2 * (c.h - 250)));
      add(name, "Top mesh and side binders \xD812 c/c 200", 12, 1, Math.ceil(c.Lx / 200) + Math.ceil(c.Ly / 200) + 2 * Math.ceil(c.h / 200), r50((c.Lx + c.Ly) / 2));
      add(name, "Column starters", c.col.dia, 1, c.col.n, r50(c.h + anchorage(c.col.dia, mat).lap + 300));
    }
    if (d.pile) {
      add("Piles", "Vertical", d.pile.barDia, d.pile.count, d.pile.nBars, r50(d.pile.length + 40 * d.pile.barDia));
      add("Piles", "Spiral / links \xD88 c/c 150", 8, d.pile.count, Math.ceil(d.pile.length / d.pile.linkS), r50(Math.PI * (d.pile.dia - 150) + 160));
    }
    if ((_e = d.retaining) == null ? void 0 : _e.ok) {
      const r = d.retaining, per = (b) => Math.ceil(1e3 / b.spacing), Lm = Math.max(1, Math.round(r.length / 1e3));
      add("Retaining wall", `Stem vertical, earth face \xD8${r.stem.dia} c/c ${r.stem.spacing}`, r.stem.dia, Lm, per(r.stem), r50(r.H + r.tb + r.toe));
      add("Retaining wall", `Stem vertical, outer face \xD8${r.stemOuter.dia} c/c ${r.stemOuter.spacing}`, r.stemOuter.dia, Lm, per(r.stemOuter), r50(r.H + r.tb / 2));
      add("Retaining wall", `Horizontal, each face \xD8${r.horiz.dia} c/c ${r.horiz.spacing}`, r.horiz.dia, Lm, 2 * Math.ceil(r.H / r.horiz.spacing), 1e3);
      add("Retaining wall", `Heel top \xD8${r.heelTop.dia} c/c ${r.heelTop.spacing}`, r.heelTop.dia, Lm, per(r.heelTop), r50(r.heel + r.ts + 500 + r.tb));
      add("Retaining wall", `Toe bottom \xD8${r.toeBottom.dia} c/c ${r.toeBottom.spacing}`, r.toeBottom.dia, Lm, per(r.toeBottom), r50(r.toe + r.ts + 600 + r.tb));
    }
    if ((_f = d.basement) == null ? void 0 : _f.ok) {
      const w = d.basement, Lm = Math.round(w.length / 1e3), per = (b) => Math.ceil(1e3 / b.spacing);
      add("Basement wall", `Vertical, earth face \xD8${w.outer.dia} c/c ${w.outer.spacing}`, w.outer.dia, Lm, per(w.outer), r50(w.H + 1200));
      add("Basement wall", `Vertical, inside face \xD8${w.inner.dia} c/c ${w.inner.spacing}`, w.inner.dia, Lm, per(w.inner), r50(w.H + 800));
      add("Basement wall", `Horizontal, each face \xD8${w.horiz.dia} c/c ${w.horiz.spacing}`, w.horiz.dia, Lm, 2 * Math.ceil(w.H / w.horiz.spacing), 1e3);
    }
    for (const t of d.tanks.filter((x) => x.ok)) {
      const per = 2 * (t.L + t.B + 2 * t.t), n3 = (len, b) => Math.ceil(len / b.spacing) + 1;
      add("Water tank", `Wall vertical, water face \xD8${t.vert.dia} c/c ${t.vert.spacing}`, t.vert.dia, 1, n3(per, t.vert), r50(t.height + 900));
      add("Water tank", `Wall vertical, outer face \xD8${t.vertOuter.dia} c/c ${t.vertOuter.spacing}`, t.vertOuter.dia, 1, n3(per, t.vertOuter), r50(t.height + t.tBase + 600));
      add("Water tank", `Wall horizontal, each face \xD8${t.horiz.dia} c/c ${t.horiz.spacing}`, t.horiz.dia, 1, 2 * n3(t.height, t.horiz) * Math.ceil(per / 11e3), r50(Math.min(12e3, per / Math.ceil(per / 11e3) + anchorage(t.horiz.dia, mat).lap)));
      add("Water tank", `Floor, each way, top and bottom \xD8${t.base.dia} c/c ${t.base.spacing}`, t.base.dia, 1, 2 * (n3(t.L, t.base) + n3(t.B, t.base)), r50((t.L + t.B) / 2 + 2 * t.t + 300));
      if (t.cover) add("Water tank", `Roof \xD8${t.cover.bar.dia} c/c ${t.cover.bar.spacing} / \xD8${t.cover.barLong.dia} c/c ${t.cover.barLong.spacing}`, t.cover.bar.dia, 1, n3(t.L, t.cover.bar) + n3(t.B, t.cover.barLong), r50((t.L + t.B) / 2 + 2 * t.t));
    }
    for (const w of d.wallFootings.filter((x) => x.feasible)) {
      const name = `Wall footing ${w.mark}`, cv = 2 * P.coverFooting;
      add(name, `Bottom, along wall \xD8${w.bottomL.dia} c/c ${w.bottomL.spacing}`, w.bottomL.dia, 1, Math.ceil((w.B - cv) / w.bottomL.spacing) + 1, r50(w.L - cv + 24 * w.bottomL.dia));
      add(name, `Top, along wall \xD8${w.topL.dia} c/c ${w.topL.spacing}`, w.topL.dia, 1, Math.ceil((w.B - cv) / w.topL.spacing) + 1, r50(w.L - cv + 24 * w.topL.dia));
      add(name, `Bottom, across \xD8${w.bottomB.dia} c/c ${w.bottomB.spacing}`, w.bottomB.dia, 1, Math.ceil((w.L - cv) / w.bottomB.spacing) + 1, r50(w.B - cv + 24 * w.bottomB.dia));
    }
    if (d.raft) {
      const r = d.raft, Lx = r.x1 - r.x0, Ly = r.y1 - r.y0, stock = 12e3;
      const mat1 = (name, b, len, across) => {
        const lap = anchorage(b.dia, mat).lap, pieces = Math.ceil(len / (stock - lap));
        add("Raft", `${name} \xD8${b.dia} c/c ${b.spacing}`, b.dia, 1, (Math.ceil(across / b.spacing) + 1) * pieces, r50(Math.min(stock, len / pieces + lap)));
      };
      mat1("Bottom X", r.botX, Lx, Ly);
      mat1("Bottom Y", r.botY, Ly, Lx);
      mat1("Top X", r.topX, Lx, Ly);
      mat1("Top Y", r.topY, Ly, Lx);
      for (const w of r.wallSteel) {
        const along = Math.max(w.x1 - w.x0, w.y1 - w.y0), across = Math.min(w.x1 - w.x0, w.y1 - w.y0);
        add("Raft", `Extra at wall ${w.mark}, top + bottom \xD8${w.add.dia} c/c ${w.add.spacing}`, w.add.dia, 1, 2 * (Math.ceil(across / w.add.spacing) + 1), r50(along));
      }
      for (const c of d.columns) add("Raft", "Column starters", c.dia, 1, c.n, r50(r.h + anchorage(c.dia, mat).lap + 300));
    }
    if (d.precast) for (const p of d.precast.panels) add(`Precast floor ${p.mark}`, "Topping mesh \xD86 c/c 200, both ways", 6, 1, Math.ceil(p.panel.ly / 200) + Math.ceil(p.panel.lx / 200) + 2, r50((p.panel.lx + p.panel.ly) / 2));
    if (d.ribbed) for (const r of d.ribbed.ribs) {
      const name = `Ribbed slab ${r.mark}`, nRibs = Math.max(1, Math.round(r.panel.ly / d.ribbed.spacing));
      add(name, "Rib bottom", r.diaBot, 1, nRibs * r.nBot, r50(r.span + 20 * r.diaBot));
      if (r.twoWay) {
        const nL = Math.max(1, Math.round(r.panel.lx / d.ribbed.spacing));
        add(name, "Rib bottom, long way", r.diaBotL, 1, nL * r.nBotL, r50(r.panel.ly + 20 * r.diaBotL));
        add(name, "Rib top at supports, long way", r.diaTopL, 1, 2 * nL * r.nTopL, r50(0.6 * r.panel.lx));
      }
      add(name, "Rib top at supports", r.diaTop, 1, nRibs * r.nTop * Math.max(1, r.cont), r50(0.6 * r.span));
      add(name, "Rib links \xD86", 6, 1, nRibs * (Math.ceil(r.span / r.linkS) + 1), r50(2 * (d.ribbed.bw + d.ribbed.h) - 160));
      add(name, "Topping mesh \xD86 c/c 200, both ways", 6, 1, Math.ceil(r.panel.ly / 200) + Math.ceil(r.panel.lx / 200) + 2, r50((r.panel.lx + r.panel.ly) / 2));
    }
    if (d.flat) {
      const Lx = model.xs[model.xs.length - 1], Ly = model.ys[model.ys.length - 1];
      const strips = (bars2, len, across, nLines, tag) => {
        const cs = bars2.csWidth * nLines, ms = Math.max(0, across - cs), n3 = (w, b) => Math.ceil(w / b.spacing) + nLines;
        add("Flat slab", `${tag} column strip bottom \xD8${bars2.csBot.dia} c/c ${bars2.csBot.spacing}`, bars2.csBot.dia, 1, n3(cs, bars2.csBot), r50(len));
        add("Flat slab", `${tag} middle strip bottom \xD8${bars2.msBot.dia} c/c ${bars2.msBot.spacing}`, bars2.msBot.dia, 1, n3(ms, bars2.msBot), r50(len));
        add("Flat slab", `${tag} column strip top \xD8${bars2.csTop.dia} c/c ${bars2.csTop.spacing}`, bars2.csTop.dia, 1, n3(cs, bars2.csTop), r50(0.6 * len));
        add("Flat slab", `${tag} middle strip top \xD8${bars2.msTop.dia} c/c ${bars2.msTop.spacing}`, bars2.msTop.dia, 1, n3(ms, bars2.msTop), r50(0.45 * len));
      };
      strips(d.flat.X, Lx, Ly, model.ys.length, "X");
      strips(d.flat.Y, Ly, Lx, model.xs.length, "Y");
    }
    for (const c of d.cantilevers) {
      const name = `Cantilever ${c.mark}`, len = c.cant.len;
      const covered = slab2.edges.filter((e) => e.cantId === c.cant.id).reduce((a, e) => a + Math.hypot(e.x1 - e.x0, e.y1 - e.y0), 0);
      if (covered < len - 1) add(name, `T1 main \xD8${c.top.dia} c/c ${c.top.spacing}`, c.top.dia, 1, Math.ceil((len - covered) / c.top.spacing) + 1, r50(c.cant.Lc - 50 + c.anchor + 2 * (c.h - 2 * P.coverSlab)));
      add(name, `Distribution, top \xD8${c.dist.dia} c/c ${c.dist.spacing}`, c.dist.dia, 1, Math.ceil(c.cant.Lc / c.dist.spacing) + 1, r50(len));
      add(name, `Bottom, both ways \xD8${c.bottom.dia} c/c ${c.bottom.spacing}`, c.bottom.dia, 1, Math.ceil(len / c.bottom.spacing) + 1, r50(c.cant.Lc + 200));
      add(name, `Bottom, both ways \xD8${c.bottom.dia} c/c ${c.bottom.spacing}`, c.bottom.dia, 1, Math.ceil(c.cant.Lc / c.bottom.spacing) + 1, r50(len));
    }
    for (const t of d.tieBeams) {
      const name = `Tie beam ${t.mark}`;
      add(name, "Top and bottom", t.dia, 1, 2 * t.n, r50(t.span.L + 2 * anchorageReduced(t.dia, mat, { ratio: t.asFace / (t.n * barArea(t.dia)), cd: 48 }).lbd));
      add(name, "Links", t.linkDia, 1, Math.ceil(t.span.L / t.s) + 1, r50(2 * (t.b + t.h - 4 * 40) + 160));
    }
    for (const c of (_h = (_g = d.lateral) == null ? void 0 : _g.coupling) != null ? _h : []) {
      const name = `Shear wall coupling beam ${c.mark}`, anch = anchorage(c.dia, mat).lbd * 1.5;
      if (c.diagonal) {
        add(name, "Diagonal bars (two crossing groups)", c.dia, P.storeys, 2 * c.n, r50(Math.hypot(c.L, c.h - 200) + 2 * anch));
        add(name, "Links round each diagonal group", 8, P.storeys, 2 * (Math.ceil(Math.hypot(c.L, c.h - 200) / 100) + 1), r50(4 * 150 + 160));
        add(name, "Side and face bars \xD810 c/c 150", 10, P.storeys, 2 * Math.ceil(c.h / 150), r50(c.L + 600));
      } else {
        add(name, "Top and bottom", c.dia, P.storeys, 2 * c.n, r50(c.L + 2 * anch));
        add(name, "Links", c.linkDia, P.storeys, Math.ceil(c.L / c.linkS) + 1, r50(2 * (c.b0 - 2 * P.coverBeam) + 2 * (c.h - 2 * P.coverBeam) + 160));
      }
    }
    for (const w of (_j = (_i = d.lateral) == null ? void 0 : _i.walls) != null ? _j : []) {
      const name = `Shear wall ${w.mark}`, H = Math.round(totalHeight(P) / P.storeys), Ht = totalHeight(P);
      add(name, "Boundary vertical", w.diaB, 1, 2 * w.nB * P.storeys, r50(H + anchorage(w.diaB, mat).lap));
      add(name, "Web vertical", w.webV.dia, 1, 2 * Math.max(1, Math.floor((w.lw - 2 * w.lc) / w.webV.spacing)) * P.storeys, r50(H + anchorage(w.webV.dia, mat).lap));
      add(name, "Web horizontal", w.webH.dia, 1, 2 * Math.ceil(Ht / w.webH.spacing), r50(w.lw + 2 * anchorage(w.webH.dia, mat).lbd));
      add(name, "Boundary links", w.linkDia, 1, 2 * (Math.ceil(w.hcr / w.sLink) + Math.ceil(Math.max(0, Ht - w.hcr) / 200)), r50(2 * (w.lc + w.t - 4 * P.coverCol) + 160));
    }
    for (const s of [...d.stairs, ...d.stairVariants]) {
      const slope = Math.hypot(s.F, (s.nf - 1) * s.R), flights = s.flights * (unevenStoreys(P) ? s.storeysN : P.storeys), lap = anchorage(s.main.dia, mat).lap;
      add(`Stair ${s.mark}`, `Main \xD8${s.main.dia} c/c ${s.main.spacing}`, s.main.dia, flights, Math.ceil(s.width / s.main.spacing) + 1, r50(s.La + slope + s.Lb + 2 * lap));
      add(`Stair ${s.mark}`, `Distribution \xD8${s.dist.dia} c/c ${s.dist.spacing}`, s.dist.dia, flights, Math.ceil((s.La + slope + s.Lb) / s.dist.spacing) + 1, r50(s.width));
      add(`Stair ${s.mark}`, `Top at supports \xD8${s.top.dia} c/c ${s.top.spacing}`, s.top.dia, flights, 2 * (Math.ceil(s.width / s.top.spacing) + 1), r50(0.3 * s.L));
      add(`Stair ${s.mark}`, "Landing beam bottom", s.beam.botDia, P.storeys, s.beam.nBot, r50(s.beam.span + 2 * anchorage(s.beam.botDia, mat).lbd));
      add(`Stair ${s.mark}`, "Landing beam top", 12, P.storeys, 2, r50(s.beam.span + 2 * anchorage(12, mat, false).lbd));
      add(`Stair ${s.mark}`, "Landing beam links", 8, P.storeys, Math.ceil(s.beam.span / s.beam.s) + 1, r50(2 * (s.beam.b + s.beam.h - 4 * P.coverBeam) + 160));
    }
    return rows;
  }

  // src/core/drawing.ts
  var LAYERS = {
    // Colours and line types as on the office's structural sheets: concrete red, main bars magenta, top bars blue,
    // bottom bars magenta and dashed, links blue, dimensions red, lettering green, axes grey chain lines, columns green.
    "S-GRID": { color: 8, ltype: "CENTER", lw: 0.13 },
    "S-COLS": { color: 3, ltype: "CONTINUOUS", lw: 0.5 },
    "S-BEAM": { color: 1, ltype: "CONTINUOUS", lw: 0.25 },
    "S-CONC": { color: 1, ltype: "CONTINUOUS", lw: 0.35 },
    "S-SLAB": { color: 1, ltype: "CONTINUOUS", lw: 0.35 },
    "S-OPEN": { color: 4, ltype: "CONTINUOUS", lw: 0.18 },
    "S-REBAR": { color: 6, ltype: "CONTINUOUS", lw: 0.5 },
    "S-REBAR-T": { color: 5, ltype: "CONTINUOUS", lw: 0.5 },
    "S-REBAR-B": { color: 6, ltype: "HIDDEN", lw: 0.5 },
    "S-LINK": { color: 5, ltype: "CONTINUOUS", lw: 0.25 },
    "S-TEXT": { color: 3, ltype: "CONTINUOUS", lw: 0.18 },
    "S-HEAD": { color: 4, ltype: "CONTINUOUS", lw: 0.25 },
    "S-DIM": { color: 1, ltype: "CONTINUOUS", lw: 0.13 },
    "S-TITLE": { color: 7, ltype: "CONTINUOUS", lw: 0.5 },
    "A-REF": { color: 9, ltype: "CONTINUOUS", lw: 0.13 },
    "S-SITE": { color: 1, ltype: "CENTER", lw: 0.35 },
    "S-FRAME": { color: 7, ltype: "CONTINUOUS", lw: 0.7 },
    "S-SHEET": { color: 9, ltype: "CONTINUOUS", lw: 0.13 }
  };
  var fmt = (v) => String(Math.round(v));
  var PAPERS = { A0: { w: 1189, h: 841 }, A1: { w: 841, h: 594 }, A2: { w: 594, h: 420 } };
  var NO_INFO = { paper: "A1", project: "", client: "", location: "", consultant: "", consultantAddress: "", projectNo: "", date: "", designedBy: "", drawnBy: "", checkedBy: "", approvedBy: "" };
  var INFO = { ...NO_INFO };
  function setSheetInfo(i) {
    INFO = { ...NO_INFO, ...Object.fromEntries(Object.entries(i).filter(([, v]) => v !== void 0 && v !== null)) };
  }
  var PLOT_SCALES = [1, 2, 5, 10, 20, 25, 50, 100, 200, 500, 1e3];
  var Drawing = class _Drawing {
    /** id e.g. "S-01", title, nominal plot scale (100 = 1:100). Geometry is in mm, true size. */
    constructor(id, title, scale) {
      this.id = id;
      this.title = title;
      this.scale = scale;
      this.ents = [];
      /** the sheet the content was framed on: paper size (mm), plot scale, paper origin in model units, and where the title block stands */
      this.sheet = null;
      this.warp = null;
    }
    /** Set the warp for a plan whose design coordinates run from (0,0) to (X1,Y1). */
    setWarp(toReal, linear, X1, Y1) {
      const m = 16 * this.th, zone = { minX: -m, minY: -m, maxX: X1 + m, maxY: Y1 + m };
      const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity }, N = 40;
      for (let i = 0; i <= N; i++) for (let j = 0; j <= N; j++) {
        if (i > 0 && i < N && j > 0 && j < N && linear) continue;
        const q = toReal({ x: zone.minX + (zone.maxX - zone.minX) * i / N, y: zone.minY + (zone.maxY - zone.minY) * j / N });
        b.minX = Math.min(b.minX, q.x);
        b.maxX = Math.max(b.maxX, q.x);
        b.minY = Math.min(b.minY, q.y);
        b.maxY = Math.max(b.maxY, q.y);
      }
      const tx = zone.minX - b.minX, ty = zone.minY - b.minY;
      this.warp = { map: (p) => {
        const q = toReal(p);
        return { x: q.x + tx, y: q.y + ty };
      }, linear, zone, dx: b.maxX + tx - zone.maxX, dy: b.maxY + ty - zone.maxY };
    }
    inZone(p) {
      const z = this.warp.zone;
      return p.x >= z.minX && p.x <= z.maxX && p.y >= z.minY && p.y <= z.maxY;
    }
    /** where an item outside the plan zone moves to */
    shift(p) {
      const w = this.warp;
      return { x: p.x + (p.x > w.zone.maxX ? w.dx : 0), y: p.y + (p.y > w.zone.maxY && p.x <= w.zone.maxX ? w.dy : 0) };
    }
    /** points of a path in drawing position: mapped (curved lines as short chords) if any point is in the plan zone */
    place(pts, closed) {
      const w = this.warp;
      if (!w) return pts.map((p) => ({ ...p }));
      if (!pts.some((p) => this.inZone(p))) {
        const s = this.shift(pts[0]), dx = s.x - pts[0].x, dy = s.y - pts[0].y;
        return pts.map((p) => ({ x: p.x + dx, y: p.y + dy }));
      }
      if (w.linear) return pts.map(w.map);
      const out = [];
      pts.forEach((p, i) => {
        out.push(w.map(p));
        if (i === pts.length - 1 && !closed) return;
        const q = pts[(i + 1) % pts.length], n3 = Math.min(64, Math.ceil(Math.hypot(q.x - p.x, q.y - p.y) / (4 * this.th)));
        for (let k = 1; k < n3; k++) out.push(w.map({ x: p.x + (q.x - p.x) * k / n3, y: p.y + (q.y - p.y) * k / n3 }));
      });
      return out;
    }
    /** A member-sized rectangle (column, footing, wall) keeps its true size and shape: it is moved to its true position and turned to the local grid direction. */
    rigid(x0, y0, x1, y1, angle = 0) {
      const w = this.warp, c = { x: (x0 + x1) / 2, y: (y0 + y1) / 2 }, warped = !!w && this.inZone(c) && Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) <= 6e3;
      if (!warped && !angle) return null;
      const a = warped ? w.map(c) : this.place([c], false)[0], b = warped ? w.map({ x: c.x + this.th, y: c.y }) : { x: a.x + 1, y: a.y }, t = Math.atan2(b.y - a.y, b.x - a.x) + angle, cs = Math.cos(t), sn = Math.sin(t);
      return [[x0, y0], [x1, y0], [x1, y1], [x0, y1]].map(([x, y]) => ({ x: a.x + (x - c.x) * cs - (y - c.y) * sn, y: a.y + (x - c.x) * sn + (y - c.y) * cs }));
    }
    /** run a block of drawing calls with no warp, moved as one piece with its anchor point */
    unwarped(x, y, draw) {
      const w = this.warp;
      if (!w) return draw(x, y);
      const s = this.inZone({ x, y }) ? { x, y } : this.shift({ x, y });
      this.warp = null;
      try {
        return draw(s.x, s.y);
      } finally {
        this.warp = w;
      }
    }
    /** Standard text height in model units (2.5 mm on paper). */
    get th() {
      return 2.5 * this.scale;
    }
    line(layer, x1, y1, x2, y2) {
      const p = this.place([{ x: x1, y: y1 }, { x: x2, y: y2 }], false);
      if (p.length === 2) this.ents.push({ t: "line", layer, a: p[0], b: p[1] });
      else this.ents.push({ t: "poly", layer, pts: p, closed: false });
    }
    poly(layer, pts, closed = false) {
      this.ents.push({ t: "poly", layer, pts: this.place(pts, closed), closed });
    }
    rect(layer, x0, y0, x1, y1) {
      const r = this.rigid(x0, y0, x1, y1);
      if (r) {
        this.ents.push({ t: "poly", layer, pts: r, closed: true });
        return;
      }
      this.poly(layer, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }], true);
    }
    /** `angle` (rad) turns the rectangle about its centre. */
    solidRect(layer, x0, y0, x1, y1, angle = 0) {
      var _a;
      const w = this.warp, pts = [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }, { x: x0, y: y1 }];
      this.ents.push({ t: "solid", layer, pts: (_a = this.rigid(x0, y0, x1, y1, angle)) != null ? _a : w && pts.some((p) => this.inZone(p)) ? pts.map(w.map) : this.place(pts, true).slice(0, 4) });
    }
    circle(layer, x, y, r, fill = false) {
      this.ents.push({ t: "circle", layer, c: this.place([{ x, y }], false)[0], r, fill });
    }
    text(layer, x, y, s, o = {}) {
      var _a, _b, _c, _d, _e;
      let rot = (_a = o.rot) != null ? _a : 0, p = { x, y };
      const w = this.warp;
      if (w && this.inZone(p)) {
        const c = Math.cos(rot * Math.PI / 180), sn = Math.sin(rot * Math.PI / 180), e = this.th, a = w.map(p), b = w.map({ x: x + c * e, y: y + sn * e });
        rot = Math.atan2(b.y - a.y, b.x - a.x) * 180 / Math.PI;
        if (rot > 90.5) rot -= 180;
        else if (rot < -89.5) rot += 180;
        p = a;
      } else if (w) p = this.shift(p);
      if (layer === "S-TEXT" && ((_b = o.h) != null ? _b : 0) >= 1.09 * this.th && s.length > 7 && s === s.toUpperCase() && /SECTION|ELEVATION|SCHEDULE|PLAN|DETAIL|STAIR|WALL|BEAM|FOOTING|RAFT|COLUMN|TANK|NOTES|SLAB|PILE/.test(s)) layer = "S-HEAD";
      this.ents.push({ t: "text", layer, p, h: Math.max((_c = o.h) != null ? _c : this.th, 0.72 * this.th), s, rot, ha: (_d = o.ha) != null ? _d : "l", va: (_e = o.va) != null ? _e : "b" });
    }
    /** Title of a view, under it: the name underlined, then the scale and anything else worth saying (level, slab depth). */
    viewTitle(xc, y, title, sub = "") {
      const h = this.th * 1.5, w = 0.62 * h * title.length;
      this.text("S-HEAD", xc, y, title, { ha: "c", h });
      this.line("S-HEAD", xc - w / 2, y - 0.35 * h, xc + w / 2, y - 0.35 * h);
      this.text("S-HEAD", xc, y - 0.35 * h - 1.5 * this.th, `SCALE 1:${this.scale}${sub ? "   " + sub : ""}`, { ha: "c", h: this.th });
    }
    /** Horizontal dimension with oblique ticks. */
    dimH(x1, x2, y, label) {
      const t = this.th * 0.4;
      this.line("S-DIM", x1, y, x2, y);
      for (const x of [x1, x2]) this.line("S-DIM", x - t, y - t, x + t, y + t);
      this.text("S-DIM", (x1 + x2) / 2, y + this.th * 0.35, label != null ? label : fmt(Math.abs(x2 - x1)), { ha: "c" });
    }
    /** Vertical dimension; text reads bottom-to-top on the left of the line. */
    dimV(y1, y2, x, label) {
      const t = this.th * 0.4;
      this.line("S-DIM", x, y1, x, y2);
      for (const y of [y1, y2]) this.line("S-DIM", x - t, y - t, x + t, y + t);
      this.text("S-DIM", x - this.th * 0.35, (y1 + y2) / 2, label != null ? label : fmt(Math.abs(y2 - y1)), { ha: "c", rot: 90 });
    }
    /** Simple ruled table. rows[0] is the header. Returns total height. */
    table(x0, y0, widths, rows, rowH = this.th * 2.2) {
      return this.unwarped(x0, y0, (x, y) => {
        const W = widths.reduce((a, b) => a + b, 0);
        const H = rowH * rows.length;
        this.rect("S-TITLE", x, y - H, x + W, y);
        rows.forEach((row, r) => {
          const yr = y - rowH * (r + 1);
          if (r > 0) this.line("S-TEXT", x, yr + rowH, x + W, yr + rowH);
          let xc2 = x;
          row.forEach((cell, c) => {
            this.text("S-TEXT", xc2 + this.th * 0.5, yr + rowH / 2, cell, { va: "m", h: this.th * (r === 0 ? 1 : 0.9) });
            xc2 += widths[c];
          });
        });
        let xc = x;
        for (const w of widths.slice(0, -1)) {
          xc += w;
          this.line("S-TEXT", xc, y, xc, y - H);
        }
        this.line("S-TITLE", x, y - rowH, x + W, y - rowH);
        return H;
      });
    }
    /** A block of note lines, top-left anchored. Returns height used. */
    notes(x0, y0, title, lines) {
      return this.unwarped(x0, y0, (x, y) => {
        this.text("S-TEXT", x, y, title, { h: this.th * 1.3, va: "t" });
        const out = [];
        for (const s of lines) {
          const lead = /^\s*/.exec(s)[0], words = s.trim().split(" ");
          let line = lead;
          for (const w of words) {
            if ((line + w).length > 84 && line.trim()) {
              out.push(line.trimEnd());
              line = lead + "   ";
            }
            line += w + " ";
          }
          out.push(line.trimEnd());
        }
        out.forEach((s, i) => this.text("S-TEXT", x, y - this.th * (2.6 + i * 1.7), s, { va: "t" }));
        return this.th * (2.6 + out.length * 1.7);
      });
    }
    /**
     * Lettering clear of lettering. Where two labels of the content sit on each other, the second of the same wording is
     * dropped (one size written for two pipes that run together), and any other is moved across its own direction, a line
     * at a time, to the nearest clear place. The larger lettering (titles) keeps its place. The architect's background is left.
     */
    declutter(upTo = this.ents.length) {
      const T = [];
      for (let i = 0; i < upTo; i++) {
        const e = this.ents[i];
        if (e.t === "text" && e.layer !== "A-REF" && e.s.trim()) T.push({ e, i });
      }
      if (T.length < 2 || T.length > 6e3) return this;
      const up = (e) => Math.abs((e.rot % 180 + 180) % 180 - 90) < 1;
      const boxOf = (e, dx = 0, dy = 0) => {
        const w = 0.6 * e.h * e.s.length, h = e.h, v = up(e);
        let x0 = e.p.x + dx, y0 = e.p.y + dy;
        if (!v) {
          x0 -= e.ha === "c" ? w / 2 : e.ha === "r" ? w : 0;
          y0 -= e.va === "m" ? h / 2 : e.va === "t" ? h : 0;
          return { x0, y0, x1: x0 + w, y1: y0 + h };
        }
        y0 -= e.ha === "c" ? w / 2 : e.ha === "r" ? w : 0;
        x0 -= e.va === "m" ? h / 2 : e.va === "t" ? 0 : h;
        return { x0, y0, x1: x0 + h, y1: y0 + w };
      };
      const hits = (a, b) => {
        const ox = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0), oy = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0);
        return ox > 0 && oy > 0 && ox * oy > 0.2 * Math.min((a.x1 - a.x0) * (a.y1 - a.y0), (b.x1 - b.x0) * (b.y1 - b.y0));
      };
      const cell = 12 * this.th, grid = /* @__PURE__ */ new Map();
      const cellsOf = (b) => {
        const out = [];
        for (let gx = Math.floor(b.x0 / cell); gx <= Math.floor(b.x1 / cell); gx++) for (let gy = Math.floor(b.y0 / cell); gy <= Math.floor(b.y1 / cell); gy++) out.push(gx + "," + gy);
        return out;
      };
      const near = (b) => {
        var _a;
        const seen = /* @__PURE__ */ new Set();
        for (const k of cellsOf(b)) for (const q of (_a = grid.get(k)) != null ? _a : []) seen.add(q);
        return [...seen];
      };
      const put2 = (b, s) => {
        const q = { b, s };
        for (const k of cellsOf(b)) {
          const l = grid.get(k);
          if (l) l.push(q);
          else grid.set(k, [q]);
        }
      };
      const drop = /* @__PURE__ */ new Set();
      for (const { e, i } of T.slice().sort((a, b) => b.e.h - a.e.h || a.i - b.i)) {
        let b = boxOf(e);
        const clash = near(b).filter((q) => hits(q.b, b));
        if (clash.length) {
          if (clash.some((q) => q.s === e.s)) {
            drop.add(i);
            continue;
          }
          const step = 1.3 * e.h, v = up(e);
          const tries = [];
          for (const k of [-1, 1, -2, 2, -3, 3, -4, 4]) tries.push(v ? [k * step, 0] : [0, k * step]);
          for (const k of [1, -1, 2, -2, 3, -3]) tries.push(v ? [0, k * step * 1.5] : [k * step * 1.5, 0]);
          for (const [dx, dy] of tries) {
            const nb = boxOf(e, dx, dy);
            if (!near(nb).some((q) => hits(q.b, nb))) {
              e.p = { x: e.p.x + dx, y: e.p.y + dy };
              b = nb;
              break;
            }
          }
        }
        put2(b, e.s);
      }
      if (drop.size) {
        const kept = this.ents.filter((_, i) => !drop.has(i));
        if (this.sheet) this.sheet.from -= [...drop].filter((i) => i < this.sheet.from).length;
        this.ents = kept;
      }
      return this;
    }
    /** Lettering of a framed sheet brought up to 1.8 mm on paper at the scale it plots at (not the architect's own lettering under it). */
    legible() {
      const sh = this.sheet;
      if (!sh) return this;
      const min = 1.8 * sh.S;
      let grown = false;
      for (let i = 0; i < sh.from; i++) {
        const e = this.ents[i];
        if (e.t === "text" && e.layer !== "A-REF" && e.h < min) {
          e.h = min;
          grown = true;
        }
      }
      if (grown) this.declutter(sh.from);
      return this;
    }
    bounds() {
      const b = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
      const add = (x, y) => {
        b.minX = Math.min(b.minX, x);
        b.maxX = Math.max(b.maxX, x);
        b.minY = Math.min(b.minY, y);
        b.maxY = Math.max(b.maxY, y);
      };
      for (const e of this.ents) {
        if (e.t === "line") {
          add(e.a.x, e.a.y);
          add(e.b.x, e.b.y);
        } else if (e.t === "poly" || e.t === "solid") e.pts.forEach((p) => add(p.x, p.y));
        else if (e.t === "circle") {
          add(e.c.x - e.r, e.c.y - e.r);
          add(e.c.x + e.r, e.c.y + e.r);
        } else {
          const w = e.s.length * e.h * 0.75;
          const x0 = e.ha === "l" ? 0 : e.ha === "c" ? -w / 2 : -w;
          const y0 = e.va === "b" ? 0 : e.va === "m" ? -e.h / 2 : -e.h;
          const cs = Math.cos(e.rot * Math.PI / 180), sn = Math.sin(e.rot * Math.PI / 180);
          for (const [dx, dy] of [[x0, y0], [x0 + w, y0], [x0, y0 + e.h], [x0 + w, y0 + e.h]])
            add(e.p.x + dx * cs - dy * sn, e.p.y + dx * sn + dy * cs);
        }
      }
      if (!isFinite(b.minX)) return { minX: 0, minY: 0, maxX: 1, maxY: 1 };
      return b;
    }
    /**
     * Put the content on a sheet of paper (A1 unless another size is set): border with a binding margin, and a
     * title block down the right side. The plot scale is the standard scale at which the content fits the sheet.
     * Call last. `stamp` can be called again afterwards when the sheet number or title changes.
     */
    /** Whether the content as drawn so far plots at its own scale once framed and laid out (notes may go to a continuation sheet). */
    fitsOwnScale() {
      var _a, _b, _c, _d, _e, _f;
      const t = new _Drawing(this.id, this.title, this.scale);
      t.ents = JSON.parse(JSON.stringify(this.ents.slice(0, (_b = (_a = this.sheet) == null ? void 0 : _a.from) != null ? _b : this.ents.length)));
      t.cells = this.cells;
      t.sideCut = this.sideCut;
      t.belowCut = this.belowCut;
      t.maxScale = this.maxScale;
      t.frame((_d = (_c = this.sheet) == null ? void 0 : _c.project) != null ? _d : "", (_f = (_e = this.sheet) == null ? void 0 : _e.subtitle) != null ? _f : "");
      return relayout(t).every((x) => {
        var _a2, _b2;
        return ((_b2 = (_a2 = x.sheet) == null ? void 0 : _a2.S) != null ? _b2 : 0) <= this.scale;
      });
    }
    frame(project, subtitle, fixed) {
      var _a;
      this.warp = null;
      this.declutter();
      const paper = PAPERS[INFO.paper] ? INFO.paper : "A1", { w: PW, h: PH } = PAPERS[paper];
      const b = this.bounds(), cw = b.maxX - b.minX, ch = b.maxY - b.minY;
      const ML = 20, M = 10, TB = paper === "A2" ? 120 : 150, pad = 8;
      const uw = PW - ML - M - TB - 2 * pad, uh = PH - 2 * M - 2 * pad;
      const want = Math.max(cw / uw, ch / uh, this.scale / 1.5);
      const S = (_a = fixed != null ? fixed : PLOT_SCALES.find((v) => v >= want - 1e-9)) != null ? _a : Math.ceil(want / 500) * 500;
      const cx = (b.minX + b.maxX) / 2, cy = (b.minY + b.maxY) / 2;
      const fx0 = cx - (uw / 2 + pad) * S, fx1 = cx + (uw / 2 + pad) * S, fy0 = cy - (uh / 2 + pad) * S, fy1 = cy + (uh / 2 + pad) * S;
      if (S !== this.scale) {
        const k = S / this.scale, fixScale = (_, pre, n3) => `${pre}1:${Math.round(Number(n3) * k)}`;
        for (const e of this.ents) if (e.t === "text") e.s = e.s.replace(/(SCALE |Scale |\(|, )1:(\d+)(?=\)|$|\s{2,}|,)/g, fixScale);
      }
      this.sheet = { paper, w: PW, h: PH, S, x0: fx0 - ML * S, y0: fy0 - M * S, tx: fx1, ty: fy0, tw: TB * S, th: fy1 - fy0, subtitle, project, from: this.ents.length };
      this.stamp();
    }
    /** Draw (or draw again) the border and the title block. n of N: the sheet's place in the set. */
    stamp(n3, N) {
      var _a, _b;
      const sh = this.sheet;
      if (!sh) return;
      this.warp = null;
      this.ents.length = sh.from;
      const S = sh.S, x0 = sh.tx, x1 = sh.tx + sh.tw, yTop = sh.ty + sh.th, yBot = sh.ty, W = sh.tw / S;
      const T = (x, y2, str, h, o = {}) => this.text("S-TITLE", x0 + x * S, y2, str, { h: h * S, ...o });
      const wrap = (str, h, width, maxLines) => {
        const per = Math.max(4, Math.floor(width / (0.72 * h))), words = str.split(/\s+/).filter(Boolean), lines2 = [];
        let cur = "";
        for (const w of words) {
          if (cur && (cur + " " + w).length > per) {
            lines2.push(cur);
            cur = w;
          } else cur = cur ? cur + " " + w : w;
        }
        if (cur) lines2.push(cur);
        if (lines2.length > maxLines) {
          lines2.length = maxLines;
          lines2[maxLines - 1] = lines2[maxLines - 1].slice(0, Math.max(1, per - 3)) + "...";
        }
        return lines2.map((l) => l.length > per ? l.slice(0, Math.max(1, per - 3)) + "..." : l);
      };
      this.rect("S-SHEET", sh.x0, sh.y0, sh.x0 + sh.w * S, sh.y0 + sh.h * S);
      this.rect("S-FRAME", sh.x0 + 20 * S, yBot, x1, yTop);
      this.line("S-FRAME", x0, yBot, x0, yTop);
      let y = yBot;
      const box = (h, label) => {
        const yb = y;
        y += h * S;
        this.line("S-TITLE", x0, y, x1, y);
        if (label) T(2, y - 3.6 * S, label, 1.8);
        return yb;
      };
      const lines = (yb, h, rows, size, top = 6.5) => rows.forEach((r, i) => T(3, yb + (h - top - i * size * 1.45) * S, r, size, { va: "t" }));
      {
        const h = 26, yb = box(h, ""), c1 = W * 0.52, c2 = W * 0.8;
        this.line("S-TITLE", x0 + c1 * S, yb, x0 + c1 * S, yb + h * S);
        this.line("S-TITLE", x0 + c2 * S, yb, x0 + c2 * S, yb + h * S);
        T(2, yb + (h - 3.6) * S, "DRAWING No.", 1.8);
        T(c1 / 2, yb + 8 * S, this.id, 9, { ha: "c" });
        T(c1 + 2, yb + (h - 3.6) * S, "SHEET", 1.8);
        T((c1 + c2) / 2, yb + 8.5 * S, n3 && N ? `${n3} / ${N}` : "-", 5, { ha: "c" });
        T(c2 + 2, yb + (h - 3.6) * S, "REV.", 1.8);
        T((c2 + W) / 2, yb + 8.5 * S, "0", 5, { ha: "c" });
      }
      {
        const h = 16, yb = box(h, ""), cs = [0, 0.25, 0.53, 0.72, 1].map((v) => v * W), lab = ["SCALE", "DATE", "PAPER", "PROJECT No."], val = [(_a = this.scaleNote) != null ? _a : `1 : ${S}`, INFO.date || "", sh.paper, INFO.projectNo || ""];
        for (let i = 0; i < 4; i++) {
          if (i) this.line("S-TITLE", x0 + cs[i] * S, yb, x0 + cs[i] * S, yb + h * S);
          T(cs[i] + 2, yb + (h - 3.6) * S, lab[i], 1.8);
          T((cs[i] + cs[i + 1]) / 2, yb + 4 * S, val[i], 3.5, { ha: "c" });
        }
      }
      {
        const rows = [["APPROVED", INFO.approvedBy], ["CHECKED", INFO.checkedBy], ["DRAWN", INFO.drawnBy], ["DESIGNED", INFO.designedBy]], rh = 9, cs = [0, 0.2, 0.58, 0.82, 1].map((v) => v * W), ys = y;
        for (const [role, who] of rows) {
          const yb2 = box(rh, "");
          T(2, yb2 + 3 * S, role, 2.2);
          T(cs[1] + 2, yb2 + 3 * S, (_b = wrap(who || "", 2.8, cs[2] - cs[1] - 3, 1)[0]) != null ? _b : "", 2.8);
        }
        const yb = box(5, "");
        ["", "NAME", "SIGNATURE", "DATE"].forEach((t, i) => t && T(cs[i] + 2, yb + 1.5 * S, t, 1.8));
        for (let i = 1; i < 4; i++) this.line("S-TITLE", x0 + cs[i] * S, ys, x0 + cs[i] * S, y);
      }
      {
        const h = 34, yb = box(h, "DRAWING TITLE");
        lines(yb, h, wrap(this.title, 4.2, W - 6, 4), 4.2, 7.5);
      }
      {
        const h = 14, yb = box(h, "LOCATION");
        lines(yb, h, wrap(INFO.location || "", 3.2, W - 6, 1), 3.2, 7);
      }
      {
        const h = 20, yb = box(h, "CLIENT");
        lines(yb, h, wrap(INFO.client || "", 3.5, W - 6, 2), 3.5, 7);
      }
      {
        const h = 32, yb = box(h, "PROJECT");
        lines(yb, h, wrap(INFO.project || sh.project || "", 4.2, W - 6, 3), 4.2, 7.5);
      }
      {
        const rh = 6, cs = [0, 0.12, 0.34, 0.86, 1].map((v) => v * W), ys = y;
        for (let i = 0; i < 3; i++) box(rh, "");
        const yb = box(rh, "");
        ["REV.", "DATE", "DESCRIPTION", "BY"].forEach((t, i) => T(cs[i] + 1.5, yb + 2 * S, t, 1.8));
        for (let i = 1; i < 4; i++) this.line("S-TITLE", x0 + cs[i] * S, ys, x0 + cs[i] * S, y);
      }
      const hc = Math.min(52, Math.max(30, (yTop - y) / S * 0.22)), yc = yTop - hc * S;
      T(2, yTop - 3.6 * S, "CONSULTANT", 1.8);
      wrap(INFO.consultant || "", 5, W - 6, 3).forEach((r, i) => T(W / 2, yTop - (10 + i * 7) * S, r, 5, { ha: "c", va: "t" }));
      wrap(INFO.consultantAddress || "", 2.5, W - 6, 2).forEach((r, i) => T(W / 2, yc + (8 - i * 3.8) * S, r, 2.5, { ha: "c" }));
      this.line("S-TITLE", x0, yc, x1, yc);
      T(2, yc - 3.6 * S, "NOTES", 1.8);
      const notes = [
        sh.subtitle,
        "All dimensions are in millimetres and levels in metres unless noted otherwise.",
        "Do not scale from this drawing: work to the figured dimensions.",
        "Read with the architectural, electrical and sanitary drawings and with the other structural sheets of this set.",
        "Any discrepancy is to be reported to the engineer before the work proceeds.",
        "Design basis: ES EN 1990, ES EN 1991, ES EN 1992-1-1, ES EN 1997-1 and ES EN 1998-1 : 2015.",
        "PRELIMINARY - generated by software from the architectural layout. To be checked, completed and approved by a licensed structural engineer before construction."
      ];
      let yn = yc - 8 * S;
      notes.forEach((nt, k) => {
        const ls = wrap(`${k + 1}. ${nt}`, 2.5, W - 7, 6);
        if (yn - ls.length * 3.8 * S < y + 2 * S) return;
        ls.forEach((r, i) => T(i ? 7 : 3, yn - i * 3.8 * S, r, 2.5, { va: "t" }));
        yn -= (ls.length * 3.8 + 1.6) * S;
      });
    }
  };
  var refOf = (e) => e.t === "text" ? e.p : e.t === "line" ? e.a : e.t === "circle" ? e.c : e.pts[0];
  var moved = (e, dx, dy) => {
    const m = (p) => ({ x: p.x + dx, y: p.y + dy });
    return e.t === "text" ? { ...e, p: m(e.p) } : e.t === "line" ? { ...e, a: m(e.a), b: m(e.b) } : e.t === "circle" ? { ...e, c: m(e.c) } : { ...e, pts: e.pts.map(m) };
  };
  function relayout(dr) {
    const sh = dr.sheet;
    if (!sh || sh.S <= dr.scale) return [dr];
    if (dr.maxScale && sh.S <= dr.maxScale) return [dr.legible()];
    const back = dr.scale / sh.S, unfix = (_, pre, n3) => `${pre}1:${Math.round(Number(n3) * back)}`;
    const content = dr.ents.slice(0, sh.from).map((e) => e.t === "text" ? { ...e, s: e.s.replace(/(SCALE |Scale |\(|, )1:(\d+)(?=\)|$|\s{2,}|,)/g, unfix) } : e), th = dr.th;
    const sheet = (id, title, ents) => {
      const d2 = new Drawing(id, title, dr.scale);
      d2.ents = ents.map((e) => ({ ...e }));
      d2.frame(sh.project, sh.subtitle);
      return d2.legible();
    };
    if (dr.cells) {
      const c = dr.cells, cellOf = (e) => {
        const p = refOf(e), col = Math.max(0, Math.floor((p.x + 2 * th) / c.w)), row = c.rowY.findIndex((_, i) => i === c.rowY.length - 1 || p.y > c.rowY[i + 1] + 3 * th);
        return row * 1e3 + col;
      };
      const keys = [...new Set(content.map(cellOf))].sort((a, b) => a - b), per = c.cols * c.rows, pages = [];
      content.forEach((e) => {
        var _a;
        const k = cellOf(e), n3 = keys.indexOf(k), pg = Math.floor(n3 / per), slot = n3 % per, col = k % 1e3, row = Math.floor(k / 1e3);
        (pages[pg] = (_a = pages[pg]) != null ? _a : []).push(moved(e, (slot % c.cols - col) * c.w, -Math.floor(slot / c.cols) * c.h - c.rowY[row]));
      });
      return pages.map((ents, i) => sheet(dr.id + (i ? String.fromCharCode(65 + i) : ""), dr.title + (pages.length > 1 ? ` (${i + 1} OF ${pages.length})` : ""), ents));
    }
    const side = dr.sideCut, below = dr.belowCut;
    if (side === void 0 && below === void 0) return [dr.legible()];
    const off = (e) => {
      const p = refOf(e);
      return side !== void 0 && p.x > side || below !== void 0 && p.y < below;
    };
    const main = content.filter((e) => !off(e)), rest = content.filter(off);
    if (!main.length || !rest.length) return [dr.legible()];
    const bm = boundsOf(main), br = boundsOf(rest), gap = 10 * th;
    const tries = [[bm.minX - br.minX, bm.minY - gap - br.maxY], [bm.maxX + gap - br.minX, bm.maxY - br.maxY]];
    for (const [dx, dy] of tries) {
      const one = sheet(dr.id, dr.title, [...main, ...rest.map((e) => moved(e, dx, dy))]);
      if (one.sheet && one.sheet.S <= dr.scale) return [one];
    }
    return [sheet(dr.id, dr.title, main), sheet(dr.id + "N", dr.title + " - NOTES AND SCHEDULES", rest)];
  }
  function boundsOf(ents) {
    const t = new Drawing("", "", 100);
    t.ents = ents;
    return t.bounds();
  }
  function combine(a, b, title) {
    const sa = a.sheet, sb = b.sheet;
    if (!sa || !sb || a.scale !== b.scale || sa.S > a.scale || sb.S > b.scale) return null;
    const ea = a.ents.slice(0, sa.from), eb = b.ents.slice(0, sb.from);
    if (!ea.length || !eb.length) return null;
    const ba = boundsOf(ea), bb = boundsOf(eb), gap = 16 * a.th;
    const tries = [[ba.maxX + gap - bb.minX, ba.maxY - bb.maxY], [ba.minX - bb.minX, ba.minY - gap - bb.maxY]];
    for (const [dx, dy] of tries) {
      const d2 = new Drawing(a.id, title, a.scale);
      d2.ents = [...ea, ...eb.map((e) => moved(e, dx, dy))];
      d2.frame(sa.project, sa.subtitle);
      if (d2.sheet && d2.sheet.S <= a.scale) return d2.legible();
    }
    return null;
  }
  var scaled = (e, f3) => {
    const m = (q) => ({ x: q.x * f3, y: q.y * f3 });
    return e.t === "text" ? { ...e, p: m(e.p), h: e.h * f3 } : e.t === "line" ? { ...e, a: m(e.a), b: m(e.b) } : e.t === "circle" ? { ...e, c: m(e.c), r: e.r * f3 } : { ...e, pts: e.pts.map(m) };
  };
  function compose(drs, opts = {}) {
    var _a, _b;
    const src = drs.filter((d) => d.sheet && d.sheet.from > 0);
    if (!src.length) return drs;
    const paper = PAPERS[INFO.paper] ? INFO.paper : "A1", { w: PW, h: PH } = PAPERS[paper], TB = paper === "A2" ? 120 : 150;
    const UW = PW - 20 - 10 - TB - 16 - 4, UH = PH - 20 - 16 - 4, GAP = 10, CAP = 9, H = 100;
    const seenNotes = /* @__PURE__ */ new Set();
    const views = src.flatMap((dr) => {
      var _a2;
      const sh = dr.sheet, all = dr.ents.slice(0, sh.from), s = Math.max(dr.scale, sh.S), side = dr.sideCut, below = dr.belowCut;
      const off = (e) => {
        const q = refOf(e);
        return side !== void 0 && q.x > side || below !== void 0 && q.y < below;
      };
      const main = all.filter((e) => !off(e)), rest = all.filter(off);
      let parts = side === void 0 && below === void 0 || !main.length || !rest.length ? [{ ents: all, tag: "" }] : [{ ents: main, tag: "" }, { ents: rest, tag: " - NOTES AND SCHEDULES" }];
      const c = dr.cells, cellular = !!c;
      if (c) {
        const th0 = dr.th, cellOf = (e) => {
          const q = refOf(e), col = Math.max(0, Math.floor((q.x + 2 * th0) / c.w)), row = c.rowY.findIndex((_, i) => i === c.rowY.length - 1 || q.y > c.rowY[i + 1] + 3 * th0);
          return row * 1e3 + col;
        };
        const by = /* @__PURE__ */ new Map();
        for (const e of all) {
          const k = cellOf(e);
          by.set(k, [...(_a2 = by.get(k)) != null ? _a2 : [], e]);
        }
        parts = [...by.entries()].sort((a, b) => a[0] - b[0]).map(([, ents]) => ({ ents, tag: "" }));
      }
      return parts.filter(({ ents, tag }) => {
        if (!tag) return true;
        const key = ents.filter((e) => e.t === "text").map((e) => e.s.replace(/\b[UVYZ](?=[A-Z]{1,3}\d)/g, "")).join("|");
        if (seenNotes.has(key)) return false;
        seenNotes.add(key);
        return true;
      }).map(({ ents, tag }) => {
        const t = new Drawing("", "", s);
        t.ents = ents;
        const b = t.bounds();
        return { dr, ents, s, b, w: Math.min(UW, (b.maxX - b.minX) / s), h: Math.min(UH - CAP, (b.maxY - b.minY) / s), x: 0, y: 0, tag, cap: cellular ? 0 : CAP };
      });
    });
    const pack = (list, together) => {
      const pages2 = [];
      for (const v of list) {
        const w = v.w + GAP, h = v.h + v.cap + GAP;
        let done = false;
        const home = together ? pages2.findIndex((pg) => pg.views.some((o) => o.dr === v.dr)) : -1;
        const seq = [...home >= 0 ? [home] : [], ...pages2.map((_, k) => k).filter((k) => k !== home), pages2.length];
        for (const k of seq) {
          if (done) break;
          if (k === pages2.length) pages2.push({ free: [{ x: 0, y: 0, w: UW + GAP, h: UH + GAP }], views: [] });
          const pg = pages2[k];
          let best = null, score = Infinity;
          for (const r of pg.free) if (r.w >= w - 1e-6 && r.h >= h - 1e-6) {
            const sc = Math.min(r.w - w, r.h - h) + 1e-3 * (r.y + r.x);
            if (sc < score) {
              score = sc;
              best = r;
            }
          }
          if (!best) continue;
          v.x = best.x;
          v.y = best.y;
          pg.views.push(v);
          done = true;
          const used = { x: best.x, y: best.y, w, h }, next = [];
          for (const r of pg.free) {
            if (used.x >= r.x + r.w - 1e-6 || used.x + used.w <= r.x + 1e-6 || used.y >= r.y + r.h - 1e-6 || used.y + used.h <= r.y + 1e-6) {
              next.push(r);
              continue;
            }
            if (used.x > r.x + 1e-6) next.push({ x: r.x, y: r.y, w: used.x - r.x, h: r.h });
            if (used.x + used.w < r.x + r.w - 1e-6) next.push({ x: used.x + used.w, y: r.y, w: r.x + r.w - used.x - used.w, h: r.h });
            if (used.y > r.y + 1e-6) next.push({ x: r.x, y: r.y, w: r.w, h: used.y - r.y });
            if (used.y + used.h < r.y + r.h - 1e-6) next.push({ x: r.x, y: used.y + used.h, w: r.w, h: r.y + r.h - used.y - used.h });
          }
          pg.free = next.filter((a, ia) => a.w > 15 && a.h > 15 && !next.some((b, ib) => ib !== ia && b.x <= a.x + 1e-6 && b.y <= a.y + 1e-6 && b.x + b.w >= a.x + a.w - 1e-6 && b.y + b.h >= a.y + a.h - 1e-6 && (ib < ia || b.w * b.h > a.w * a.h)));
        }
      }
      return pages2;
    };
    const orders = [(a, b) => b.w * b.h - a.w * a.h, (a, b) => b.h - a.h || b.w - a.w, (a, b) => b.w - a.w || b.h - a.h, (a, b) => Math.max(b.w, b.h) - Math.max(a.w, a.h)];
    let pages = [], bestXY = /* @__PURE__ */ new Map();
    const phase = (v) => v.cap === 0 ? 2 : v.tag ? 1 : 0;
    const keep = (got) => {
      pages = got;
      bestXY = new Map(views.map((v) => [v, { x: v.x, y: v.y }]));
    };
    for (const together of [true, false]) for (const cmp of orders) {
      const got = pack([...views].sort((p, q) => (together ? phase(p) - phase(q) : 0) || cmp(p, q)), together);
      if (!pages.length || got.length < pages.length) keep(got);
    }
    let ordered = false;
    if (opts.rank) {
      const rk = new Map(views.map((v) => [v, opts.rank(v.dr)])), allow = Math.max(pages.length, (_a = opts.maxSheets) != null ? _a : 0);
      let best = null;
      for (const cmp of orders) {
        const got = pack([...views].sort((p, q) => Number(phase(p) === 2) - Number(phase(q) === 2) || rk.get(p) - rk.get(q) || phase(p) - phase(q) || cmp(p, q)), true);
        if (got.length <= allow && (!best || got.length < best.length)) {
          best = got;
          keep(got);
        }
      }
      ordered = !!best;
    }
    for (const v of views) {
      const q = bestXY.get(v);
      v.x = q.x;
      v.y = q.y;
    }
    const order = new Map(src.map((d, i) => [d, opts.rank ? opts.rank(d) * 1e3 + i : i]));
    const lead = (pg) => Math.min(...(pg.views.some((v) => phase(v) === 0) ? pg.views.filter((v) => phase(v) === 0) : pg.views).map((v) => order.get(v.dr)));
    for (const pg of pages) pg.views.sort((a, b) => order.get(a.dr) - order.get(b.dr));
    pages.sort((a, b) => lead(a) - lead(b));
    const pre = (_b = opts.prefix) != null ? _b : "S", idOf = (i) => `${pre}-${String(i + 1).padStart(2, "0")}`;
    const where = /* @__PURE__ */ new Map();
    for (const first of [true, false]) pages.forEach((pg, i) => {
      for (const v of pg.views) {
        if (first !== !v.tag) continue;
        const base2 = v.dr.id.replace(/^([A-Z]+-\d\d).*$/, "$1");
        if (!where.has(base2)) where.set(base2, idOf(i));
        if (!where.has(v.dr.id)) where.set(v.dr.id, idOf(i));
      }
    });
    const refs = (t) => t.replace(/\b([A-Z]{1,2}-\d\d)[A-Z]?\b/g, (m0, base2) => {
      var _a2, _b2;
      return (_b2 = (_a2 = where.get(m0)) != null ? _a2 : where.get(base2)) != null ? _b2 : m0;
    });
    return pages.map((pg, i) => {
      var _a2;
      const out = new Drawing(idOf(i), "", H), th = out.th;
      for (const v of pg.views) {
        const f3 = H / v.s, dx = v.x * H - v.b.minX * f3, dy = -v.y * H - v.b.maxY * f3;
        for (const e of v.ents) {
          const q = moved(scaled(e, f3), dx, dy);
          out.ents.push(q.t === "text" ? { ...q, s: refs(q.s) } : q);
        }
        if (pg.views.length > 1 && v.cap) {
          const title = v.dr.title.replace(/ \(\d+ OF \d+\)/, "") + v.tag, x = v.x * H, y = -(v.y + v.h + 5.5) * H, wT = 0.62 * 1.3 * th * title.length;
          out.ents.push({ t: "text", layer: "S-HEAD", p: { x, y }, h: 1.3 * th, s: title, rot: 0, ha: "l", va: "b" });
          out.ents.push({ t: "line", layer: "S-HEAD", a: { x, y: y - 0.4 * th }, b: { x: x + Math.min(wT, v.w * H), y: y - 0.4 * th } });
          out.ents.push({ t: "text", layer: "S-HEAD", p: { x, y: y - 1.6 * th }, h: 0.9 * th, s: `SCALE 1:${v.s}`, rot: 0, ha: "l", va: "b" });
        }
      }
      const titles = [...new Set(pg.views.filter((v) => !v.tag || pg.views.every((o) => o.tag)).map((v) => v.dr.title.replace(/ \(\d+ OF \d+\)/, "").replace(/ - .*$/, "")))];
      out.title = titles.length <= 3 ? titles.join("; ") : `${titles.slice(0, 2).join("; ")} AND ${titles.length - 2} MORE`;
      const scales = [...new Set(pg.views.map((v) => v.s))];
      out.scaleNote = scales.length > 1 ? "AS SHOWN" : `1 : ${scales[0]}`;
      out.parts = pg.views.map((v) => `${v.dr.id}${v.tag ? "n" : ""} ${Math.round(v.w)}x${Math.round(v.h)}`);
      out.frame(pg.views[0].dr.sheet.project, (_a2 = opts.subtitle) != null ? _a2 : pg.views[0].dr.sheet.subtitle, H);
      return out;
    });
  }

  // src/core/draft/truss.ts
  function trussSheet(m, t, P) {
    const dr = new Drawing("S-14", "ROOF TRUSS DETAILS", 50), th = dr.th, steel = t.input.material === "rhs";
    const { span, rise, overhang, nodes, members } = t, pitch = t.input.pitch, tan = Math.tan(pitch * Math.PI / 180), cos = Math.cos(pitch * Math.PI / 180);
    const L = (a, b, c, d2, layer = "S-CONC") => dr.line(layer, a, b, c, d2);
    for (const mb of members) {
      const a = nodes[mb.a], b = nodes[mb.b];
      L(a.x, a.y, b.x, b.y, mb.kind === "top" || mb.kind === "bottom" ? "S-BEAM" : "S-LINK");
    }
    L(0, 0, -overhang, -overhang * tan, "S-BEAM");
    L(span, 0, span + overhang, -overhang * tan, "S-BEAM");
    for (const x of [0, span]) {
      dr.rect("S-CONC", x - P.beamWidth / 2, -400, x + P.beamWidth / 2, -50);
      dr.text("S-TEXT", x, -400 - 1.4 * th, "ROOF BEAM", { ha: "c", h: th * 0.8 });
    }
    for (const n3 of nodes) dr.circle("S-TEXT", n3.x, n3.y, 0.25 * th, true);
    const ps = t.purlin.spacing, slopeL = (span / 2 + overhang) / cos, off = 0.9 * th;
    for (let s = 0; s <= slopeL + 1; s += ps) for (const sgn of [-1, 1]) {
      const x = span / 2 + sgn * (span / 2 + overhang - s * cos), yy = (s * cos - overhang) * tan;
      dr.rect("S-REBAR", x - 0.35 * th, yy + 0.2 * th, x + 0.35 * th, yy + 0.2 * th + 0.7 * th);
    }
    L(-overhang, -overhang * tan + off + 0.4 * th, span / 2, rise + off + 0.4 * th, "S-TITLE");
    L(span + overhang, -overhang * tan + off + 0.4 * th, span / 2, rise + off + 0.4 * th, "S-TITLE");
    dr.text("S-TEXT", span * 0.27, rise * 0.54 + 4.4 * th, `${t.input.cover} on ${t.purlin.size} purlins c/c ${ps}`, { ha: "c", h: th * 0.9, rot: pitch });
    dr.text("S-TEXT", span * 0.25, rise * 0.5 + 1.6 * th, `RAFTER ${t.sizes.top}`, { ha: "c", h: th * 0.9, rot: pitch });
    dr.text("S-TEXT", span * 0.28, -1.6 * th, `TIE ${t.sizes.bottom}`, { ha: "c", h: th * 0.9 });
    dr.text("S-TEXT", span * 0.72, -1.6 * th, `VERTICALS AND DIAGONALS ${t.sizes.web}`, { ha: "c", h: th * 0.9 });
    dr.text("S-TEXT", span / 2 + th, rise + 2.2 * th, `PITCH ${pitch}\xB0`, { h: th * 0.9 });
    dr.dimH(0, span, -400 - 8 * th, `SPAN ${Math.round(span)} c/c of the roof beams`);
    for (let i = 0; i < t.panels; i++) dr.dimH(i * t.panel, (i + 1) * t.panel, -400 - 5 * th, String(Math.round(t.panel)));
    dr.dimH(-overhang, 0, -400 - 5 * th, String(overhang));
    dr.dimH(span, span + overhang, -400 - 5 * th, String(overhang));
    dr.dimV(0, rise, span + overhang + 3 * th, `RISE ${rise}`);
    dr.viewTitle(span / 2, -400 - 13 * th, "TYPICAL ROOF TRUSS", `${t.count * (t.supports.length - 1)} No. at ${t.input.spacing} mm centres`);
    const k = 0.5, alongX = t.along === "X", Lp = t.length, Wd = t.width, y0 = -400 - 24 * th - (alongX ? Lp : Wd + 2 * overhang) * k;
    const px = (u2, v) => (alongX ? u2 : v) * k, py = (u2, v) => y0 + (alongX ? v : u2) * k;
    const seg = (u0, v0, u1, v1, layer) => L(px(u0, v0), py(u0, v0), px(u1, v1), py(u1, v1), layer);
    dr.rect("S-CONC", Math.min(px(0, 0), px(Wd, Lp)), Math.min(py(0, 0), py(Wd, Lp)), Math.max(px(0, 0), px(Wd, Lp)), Math.max(py(0, 0), py(Wd, Lp)));
    for (let i = 0; i < t.count; i++) {
      const v = Math.min(Lp, i * t.input.spacing);
      seg(-overhang, v, Wd + overhang, v, "S-BEAM");
    }
    for (let q = -overhang; q <= Wd + overhang + 1; q += ps * cos) seg(q, -overhang, q, Lp + overhang, "S-LINK");
    for (let i = 0; i + 1 < t.supports.length; i++) seg((t.supports[i] + t.supports[i + 1]) / 2, -overhang, (t.supports[i] + t.supports[i + 1]) / 2, Lp + overhang, "S-TITLE");
    for (const q of t.supports) seg(q, 0, q, Lp, "S-CONC");
    const bay = Math.min(Lp, 2 * t.input.spacing);
    for (const v0 of [0, Math.max(0, Lp - bay)]) {
      seg(0, v0, span / 2, v0 + bay, "S-REBAR");
      seg(span / 2, v0, 0, v0 + bay, "S-REBAR");
      seg(span, v0, span / 2, v0 + bay, "S-REBAR");
      seg(span / 2, v0, span, v0 + bay, "S-REBAR");
    }
    const pw = (alongX ? Wd : Lp) * k, cxp = pw / 2, ybot = Math.min(py(0, 0), py(Wd, Lp)) - overhang * k;
    dr.text("S-TEXT", px(span / 2, Lp / 2) + th, py(span / 2, Lp / 2), "RIDGE", { h: th * 0.9, ...alongX ? { rot: 90 } : {} });
    dr.text("S-HEAD", cxp, ybot - 3.5 * th, "ROOF FRAMING PLAN", { ha: "c", h: th * 1.5 });
    dr.text("S-HEAD", cxp, ybot - 5.4 * th, "SCALE 1:100   trusses (heavy), purlins (light), wind bracing in the end bays (diagonals)", { ha: "c", h: th });
    const kk = 2.5, u = 0.5 * th, xd = Math.max(span + overhang, pw) + 24 * th;
    dr.sideCut = xd - 6 * th;
    const detail = (x, y, title, draw, notes) => {
      draw(x, y);
      dr.text("S-HEAD", x, y - 20 * th, title, { h: th * 1.1 });
      notes.forEach((s, i) => dr.text("S-TEXT", x, y - 22 * th - i * 1.5 * th, s, { h: th * 0.8 }));
    };
    const d = (steel ? 60 : 100) * kk;
    detail(xd, 0, "1  HEEL ON THE ROOF BEAM, SCALE 1:20", (x, y) => {
      dr.rect("S-CONC", x + 8 * u, y - 30 * u, x + 8 * u + P.beamWidth * kk, y - 14 * u);
      dr.rect("S-BEAM", x, y - 14 * u, x + 50 * u, y - 14 * u + d);
      dr.poly("S-BEAM", [{ x: x + 2 * u, y: y - 14 * u + d }, { x: x + 50 * u, y: y - 14 * u + d + 48 * u * tan }, { x: x + 50 * u, y: y - 14 * u + 2 * d + 48 * u * tan }, { x: x - 6 * u, y: y - 14 * u + d + d * 0.6 }], true);
      dr.poly("S-REBAR", [{ x: x + 12 * u, y: y - 26 * u }, { x: x + 12 * u, y: y - 14 * u + d + 3 * u }, { x: x + 20 * u, y: y - 14 * u + d + 3 * u }, { x: x + 20 * u, y: y - 26 * u }]);
    }, steel ? ["Tie and rafter welded all round (4 mm fillet) to a 6 mm gusset or directly, mitred.", "Bearing plate 150 x 150 x 6 with 2 \xD812 anchors cast 250 into the roof beam, or welded", "to a 150 x 150 x 6 plate cast in with 4 \xD810 lugs."] : ["Rafter notched 25 mm onto the tie; 1 \xD812 bolt with 50 x 50 x 3 washers and 4 mm nails.", "\xD812 bar or 30 x 3 strap cast 250 into the roof beam, bent over the tie and nailed,", "at every truss: it holds the roof down against wind."]);
    detail(xd + 50 * th, 0, "2  APEX, SCALE 1:20", (x, y) => {
      const xc = x + 25 * u, yt = y - 6 * u;
      dr.poly("S-BEAM", [{ x: xc, y: yt }, { x: xc - 25 * u, y: yt - 25 * u * tan }, { x: xc - 25 * u, y: yt - 25 * u * tan - d }, { x: xc, y: yt - d }], true);
      dr.poly("S-BEAM", [{ x: xc, y: yt }, { x: xc + 25 * u, y: yt - 25 * u * tan }, { x: xc + 25 * u, y: yt - 25 * u * tan - d }, { x: xc, y: yt - d }], true);
      dr.rect("S-BEAM", xc - d / 2, yt - d - 20 * u, xc + d / 2, yt - d);
      dr.poly("S-REBAR", [{ x: xc - 9 * u, y: yt - d * 0.4 }, { x: xc, y: yt - d * 0.4 + 9 * u * tan }, { x: xc + 9 * u, y: yt - d * 0.4 }]);
    }, steel ? ["Rafters mitred and welded all round; the king post welded to both.", "Ridge capping lapped 150 mm each side over the sheets."] : ["Rafters halved or butted and bolted (1 \xD812) through a 30 x 3 strap each side, nailed.", "King post nailed and strapped to both rafters. Ridge capping lapped 150 mm each side."]);
    detail(xd + 100 * th, 0, "3  PURLIN ON THE RAFTER, SCALE 1:20", (x, y) => {
      dr.rect("S-BEAM", x, y - 24 * u, x + 50 * u, y - 24 * u + d);
      const pb = (steel || t.input.purlin.material === "rhs" ? 40 : t.input.purlin.b || 50) * kk, ph = (steel || t.input.purlin.material === "rhs" ? 40 : t.input.purlin.h || 70) * kk;
      for (const xx of [x + 8 * u, x + 34 * u]) dr.rect("S-REBAR", xx, y - 24 * u + d, xx + pb, y - 24 * u + d + ph);
      L(x - 2 * u, y - 24 * u + d + ph + 1.2 * u, x + 52 * u, y - 24 * u + d + ph + 1.2 * u, "S-TITLE");
      dr.dimH(x + 8 * u + pb / 2, x + 34 * u + pb / 2, y - 30 * u, `c/c ${ps}`);
    }, steel ? ["Purlins welded to cleats on the rafter, or bolted (M10) through 50 x 50 x 4 angle cleats.", "Sheets fixed with self-drilling screws and sealing washers at every second crest."] : ["Purlins nailed to the rafter with two 100 mm nails and tied with 2 mm wire or a strap.", "Sheets fixed with roofing nails and sealing washers through every second crest."]);
    const groups = [["RAFTER (top chord)", ["top"], t.sizes.top], ["TIE (bottom chord)", ["bottom"], t.sizes.bottom], ["VERTICALS", ["vertical"], t.sizes.web], ["DIAGONALS", ["diagonal"], t.sizes.web]];
    const rows = [["MEMBER", "SIZE", "No. IN A TRUSS", "LONGEST (mm)", "FORCE, DOWN LOAD (kN)", "FORCE, WIND UPLIFT (kN)", "USED"]];
    for (const [name, kinds, size] of groups) {
      const ms = members.filter((q) => kinds.includes(q.kind));
      if (!ms.length) continue;
      const big = (f3) => {
        const v = ms.map(f3).reduce((a, b2) => Math.abs(b2) > Math.abs(a) ? b2 : a, 0);
        return Math.abs(v) < 0.05 ? "-" : `${Math.abs(v).toFixed(1)} ${v > 0 ? "T" : "C"}`;
      };
      rows.push([name, size, String(ms.length), String(Math.round(Math.max(...ms.map((q) => q.L)))), big((q) => q.N), big((q) => q.Nup), `${Math.round(100 * Math.max(...ms.map((q) => q.util)))} %`]);
    }
    rows.push(["PURLINS", t.purlin.size, `c/c ${ps}`, String(t.input.spacing), "-", "-", `${Math.round(100 * t.purlin.util)} %`]);
    const yT = -34 * th;
    dr.text("S-HEAD", xd, yT + 1.5 * th, "TRUSS MEMBER SCHEDULE (T tension, C compression)", { h: th * 1.3 });
    const hT = dr.table(xd, yT, [26, 26, 16, 16, 24, 24, 10].map((v) => v * th), rows);
    dr.text("S-HEAD", xd, yT - hT - 4.5 * th, "ROOF QUANTITIES", { h: th * 1.3 });
    const hQ = dr.table(xd, yT - hT - 6 * th, [44, 44, 44].map((v) => v * th), [["ITEM", "SIZE", "QUANTITY"], ...t.totals.map((q) => [q.item, q.size, q.qty])]);
    dr.notes(xd, yT - hT - 6 * th - hQ - 5 * th, "NOTES", [
      `Roof as the architectural drawings call it up: ${t.input.source.length ? t.input.source.slice(0, 4).join("; ") : "a sheeted roof on trusses"}.`,
      `Loads on plan: roof dead ${t.loads.gk.toFixed(2)} kN/m2 (covering, purlins, trusses, ceiling), imposed ${t.loads.qk.toFixed(1)} kN/m2 (ES EN 1991-1-1, roof not accessible), wind uplift ${t.loads.wk.toFixed(2)} kN/m2. Design load on a truss ${t.loads.wEd.toFixed(2)} kN/m.`,
      `Each truss bears ${t.reaction.toFixed(1)} kN on each roof beam${t.uplift > 0.05 ? ` and pulls up ${t.uplift.toFixed(1)} kN under wind: the holding-down bar or strap of detail 1 is needed at every truss` : "; the roof is held down by its own weight, and the bar or strap of detail 1 is still fixed at every truss"}.`,
      steel ? "Steel: hollow sections S235 (ES EN 1993-1-1), all joints welded all round with 4 mm fillet welds, cleaned and painted with one coat of red oxide primer and two finishing coats." : "Timber: sound, straight eucalyptus poles of the diameter given at the thin end, bark removed, seasoned, treated against termites and rot (ends and all cuts painted with used oil or a preservative). Designed to ES EN 1995-1-1 with the strengths of class C16.",
      "Truss joints are at the panel points shown; the purlins between panel points bend the rafter, which is sized for it.",
      "Wind bracing: diagonal members under the rafters in both end bays, and a line of runners along the ties at mid-span and at the ridge, fixed to every truss.",
      "A hipped or valley roof takes the same truss between the hips; hip and valley rafters and jack rafters are of the rafter size, set out from the architectural roof plan.",
      "The roof beams under the trusses are the beams of the top floor on the outer axes. Gutters, fascia and ceiling as the architectural drawings."
    ]);
    dr.frame(P.project, steel ? "Steel roof trusses to ES EN 1993-1-1" : "Timber roof trusses to ES EN 1995-1-1");
    return dr;
  }

  // src/core/design/truss.ts
  var TIMBER = { fm: 16, ft: 10, fc: 17, E: 8e3, E05: 5400, kmod: 0.8, gM: 1.3 };
  var POLES = [80, 100, 120, 140, 160];
  var RHS = [[40, 2.5], [50, 2.5], [60, 3], [80, 3], [100, 4], [120, 4]];
  var FY = 235;
  function solve(nodes, mem, load, fixed) {
    const n3 = 2 * nodes.length, K = Array.from({ length: n3 }, () => new Array(n3).fill(0));
    const geo = mem.map(([a, b]) => {
      const dx = nodes[b].x - nodes[a].x, dy = nodes[b].y - nodes[a].y, L = Math.hypot(dx, dy);
      return { c: dx / L, s: dy / L, L };
    });
    mem.forEach(([a, b], i) => {
      const { c, s, L } = geo[i], k = 1 / L, d = [2 * a, 2 * a + 1, 2 * b, 2 * b + 1], v = [-c, -s, c, s];
      for (let p = 0; p < 4; p++) for (let q = 0; q < 4; q++) K[d[p]][d[q]] += k * v[p] * v[q];
    });
    const F = load.slice();
    for (const f3 of fixed) {
      for (let j = 0; j < n3; j++) {
        K[f3][j] = 0;
        K[j][f3] = 0;
      }
      K[f3][f3] = 1;
      F[f3] = 0;
    }
    for (let i = 0; i < n3; i++) {
      let p = i;
      for (let r = i + 1; r < n3; r++) if (Math.abs(K[r][i]) > Math.abs(K[p][i])) p = r;
      [K[i], K[p]] = [K[p], K[i]];
      [F[i], F[p]] = [F[p], F[i]];
      const piv = K[i][i];
      if (Math.abs(piv) < 1e-12) continue;
      for (let r = i + 1; r < n3; r++) {
        const f3 = K[r][i] / piv;
        if (!f3) continue;
        for (let j = i; j < n3; j++) K[r][j] -= f3 * K[i][j];
        F[r] -= f3 * F[i];
      }
    }
    const u = new Array(n3).fill(0);
    for (let i = n3 - 1; i >= 0; i--) {
      let s = F[i];
      for (let j = i + 1; j < n3; j++) s -= K[i][j] * u[j];
      u[i] = Math.abs(K[i][i]) < 1e-12 ? 0 : s / K[i][i];
    }
    return mem.map(([a, b], i) => {
      const { c, s, L } = geo[i];
      return ((u[2 * b] - u[2 * a]) * c + (u[2 * b + 1] - u[2 * a + 1]) * s) / L;
    });
  }
  function poleUtil(dia, N, M, Lb) {
    const A2 = Math.PI * dia * dia / 4, W = Math.PI * dia ** 3 / 32, fmd = TIMBER.kmod * TIMBER.fm / TIMBER.gM, sm = M * 1e6 / W;
    if (N >= 0) return N * 1e3 / (0.8 * A2) / (TIMBER.kmod * TIMBER.ft / TIMBER.gM) + sm / fmd;
    const lam = Lb / (dia / 4), rel = lam / Math.PI * Math.sqrt(TIMBER.fc / TIMBER.E05), k = 0.5 * (1 + 0.2 * (rel - 0.3) + rel * rel), kc = Math.min(1, 1 / (k + Math.sqrt(Math.max(0, k * k - rel * rel))));
    return -N * 1e3 / A2 / (kc * (TIMBER.kmod * TIMBER.fc / TIMBER.gM)) + sm / fmd;
  }
  function rhsUtil(b, t, N, M, Lb) {
    const A2 = 4 * t * (b - t), I = (b ** 4 - (b - 2 * t) ** 4) / 12, i = Math.sqrt(I / A2), W = I / (b / 2), mU = M * 1e6 / (W * FY);
    if (N >= 0) return N * 1e3 / (A2 * FY) + mU;
    const lam = Lb / i / 93.9, phi = 0.5 * (1 + 0.49 * (lam - 0.2) + lam * lam), chi = Math.min(1, 1 / (phi + Math.sqrt(Math.max(0, phi * phi - lam * lam))));
    return -N * 1e3 / (chi * A2 * FY) + mU;
  }
  function designTruss(model, P, input) {
    var _a;
    const X1 = model.xs[model.xs.length - 1], Y1 = model.ys[model.ys.length - 1], along = X1 <= Y1 ? "X" : "Y";
    const width = Math.min(X1, Y1), length = Math.max(X1, Y1), overhang = 600, warnings = [];
    const axes = along === "X" ? model.xs : model.ys, parts = Math.max(1, Math.ceil(width / 12e3)), supports = [0];
    for (let i = 1; i < parts; i++) {
      const want = i * width / parts, ax = axes.reduce((a, v) => Math.abs(v - want) < Math.abs(a - want) ? v : a, axes[0]);
      if (ax > supports[supports.length - 1] + 2e3 && ax < width - 2e3) supports.push(ax);
    }
    supports.push(width);
    const span = Math.max(...supports.slice(1).map((v, i) => v - supports[i]));
    if (supports.length > 2) warnings.push(`Roof truss: the roof is ${(width / 1e3).toFixed(1)} m wide, so the trusses stand on the roof beams of ${supports.length} lines (${supports.length - 1} spans, the longest ${(span / 1e3).toFixed(1)} m), each with its own ridge and a valley gutter between: confirm with the architectural roof plan.`);
    const pitch = Math.max(8, Math.min(35, input.pitch || 15)), rise = Math.round(span / 2 * Math.tan(pitch * Math.PI / 180) / 10) * 10;
    const half = Math.max(2, Math.round(span / 2 / 1500)), panel = span / (2 * half), spacing = Math.max(600, Math.min(3e3, input.spacing || 1200));
    const count = Math.floor(length / spacing) + 1;
    const nodes = [];
    for (let i = 0; i <= 2 * half; i++) nodes.push({ x: i * panel, y: 0 });
    const T = (i) => 2 * half + i;
    for (let i = 1; i < 2 * half; i++) nodes.push({ x: i * panel, y: rise * (1 - Math.abs(i - half) / half) });
    const mem = [], kinds = [];
    const add = (a, b, k) => {
      mem.push([a, b]);
      kinds.push(k);
    };
    for (let i = 0; i < 2 * half; i++) add(i, i + 1, "bottom");
    add(0, T(1), "top");
    for (let i = 1; i < 2 * half - 1; i++) add(T(i), T(i + 1), "top");
    add(T(2 * half - 1), 2 * half, "top");
    for (let i = 1; i < 2 * half; i++) add(i, T(i), "vertical");
    for (let i = 1; i < half; i++) {
      add(i, T(i + 1), "diagonal");
      add(2 * half - i, T(2 * half - i - 1), "diagonal");
    }
    const tile = /tile/i.test(input.cover), steel = input.material === "rhs";
    const gk = (tile ? 0.6 : 0.08) + 0.05 + (steel ? 0.12 : 0.1) + 0.2;
    const qk = 0.4, wk = 0.9 * Math.max(0, P.windPressure || 0);
    const wEd = (1.35 * gk + 1.5 * qk) * (spacing / 1e3), wUp = (1 * gk - 1.5 * wk) * (spacing / 1e3);
    const load = new Array(2 * nodes.length).fill(0);
    for (let i = 1; i < 2 * half; i++) load[2 * T(i) + 1] = -(panel / 1e3);
    const unit = solve(nodes, mem, load, [0, 1, 2 * (2 * half) + 1]);
    const Mtop = wEd * (panel / 1e3) ** 2 / 10;
    const sizeOf = (grp) => {
      const idx = mem.map((_, i) => i).filter((i) => grp.includes(kinds[i]));
      const worst = (f3) => Math.max(...idx.flatMap((i) => {
        const [a, b] = mem[i], L = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].y - nodes[a].y), M = kinds[i] === "top" ? Mtop : 0;
        return [f3(i, unit[i] * wEd, M, L), ...wUp < 0 ? [f3(i, unit[i] * wUp, 0, L)] : []];
      }));
      if (steel) {
        for (const [b2, t2] of RHS) {
          const u = worst((_, N, M, L) => rhsUtil(b2, t2, N, M, L));
          if (u <= 1) return { name: `RHS ${b2}x${b2}x${t2}`, u, f: (N, M, L) => rhsUtil(b2, t2, N, M, L) };
        }
        const [b, t] = RHS[RHS.length - 1];
        return { name: `RHS ${b}x${b}x${t}`, u: worst((_, N, M, L) => rhsUtil(b, t, N, M, L)), f: (N, M, L) => rhsUtil(b, t, N, M, L) };
      }
      const list = POLES.filter((d2) => {
        var _a2;
        return d2 >= ((_a2 = input.memberDia) != null ? _a2 : 0) - 1;
      });
      for (const d2 of list.length ? list : POLES) {
        const u = worst((_, N, M, L) => poleUtil(d2, N, M, L));
        if (u <= 1) return { name: `\xD8${d2 / 10} cm eucalyptus`, u, f: (N, M, L) => poleUtil(d2, N, M, L) };
      }
      const d = POLES[POLES.length - 1];
      return { name: `\xD8${d / 10} cm eucalyptus`, u: worst((_, N, M, L) => poleUtil(d, N, M, L)), f: (N, M, L) => poleUtil(d, N, M, L) };
    };
    const sTop = sizeOf(["top"]), sBot = sizeOf(["bottom"]), sWeb = sizeOf(["vertical", "diagonal"]);
    const members = mem.map(([a, b], i) => {
      const L = Math.hypot(nodes[b].x - nodes[a].x, nodes[b].y - nodes[a].y), g = kinds[i] === "top" ? sTop : kinds[i] === "bottom" ? sBot : sWeb, N = unit[i] * wEd, Nup = wUp < 0 ? unit[i] * wUp : 0;
      return { kind: kinds[i], a, b, L, N, Nup, size: g.name, util: Math.max(g.f(N, kinds[i] === "top" ? Mtop : 0, L), wUp < 0 ? g.f(Nup, 0, L) : 0) };
    });
    if (Math.max(sTop.u, sBot.u, sWeb.u) > 1) warnings.push(`Roof truss: the largest ${steel ? "hollow section" : "eucalyptus pole"} in the list does not carry a ${(span / 1e3).toFixed(1)} m span at ${spacing} mm centres. Put the trusses closer, add an intermediate support, or use steel trusses.`);
    if (!steel && span > 9e3) warnings.push(`Roof truss: ${(span / 1e3).toFixed(1)} m is a long span for eucalyptus poles (they are rarely straight and sound beyond 9 m); consider steel hollow section trusses.`);
    const pIn = input.purlin, psp = Math.max(400, Math.min(1500, pIn.spacing || 900)), Ls = spacing;
    const wP = (1.35 * (tile ? 0.6 : 0.08) + 1.35 * 0.03 + 1.5 * qk) * (psp / 1e3), wS = ((tile ? 0.6 : 0.08) + 0.03 + qk) * (psp / 1e3);
    const Mp = wP * (Ls / 1e3) ** 2 / 8;
    const timberP = (b, h) => {
      const W = b * h * h / 6, I = b * h ** 3 / 12;
      return { size: `${b / 10} x ${h / 10} cm zigba`, util: Mp * 1e6 / W / (TIMBER.kmod * TIMBER.fm / TIMBER.gM), defl: 5 * wS * Ls ** 4 / (384 * TIMBER.E * I) };
    };
    const steelP = (b, t) => {
      const I = (b ** 4 - (b - 2 * t) ** 4) / 12, W = I / (b / 2);
      return { size: `RHS ${b}x${b}x${t}`, util: Mp * 1e6 / (W * FY), defl: 5 * wS * Ls ** 4 / (384 * 21e4 * I) };
    };
    const cands = pIn.material === "rhs" ? RHS.map(([b, t]) => steelP(b, t)) : [[pIn.b || 50, pIn.h || 70], [50, 70], [50, 100], [70, 100], [70, 150]].map(([b, h]) => timberP(b, h));
    const pick8 = (_a = cands.find((c) => c.util <= 1 && c.defl <= Ls / 200)) != null ? _a : cands[cands.length - 1];
    if (pick8.util > 1 || pick8.defl > Ls / 200) warnings.push("Roof purlins: no size in the list spans between the trusses at this spacing; put the trusses closer.");
    else if (pick8 !== cands[0]) warnings.push(`Roof purlins: ${cands[0].size} called up by the architect does not span ${Ls} mm between trusses at ${psp} mm centres (${cands[0].util > 1 ? "bending" : "deflection"}); ${pick8.size} is used.`);
    const reaction = wEd * span / 2e3 + wEd * (overhang / 1e3), uplift = wUp < 0 ? -wUp * span / 2e3 : 0;
    const len = (k) => members.filter((m) => k.includes(m.kind)).reduce((a, m) => a + m.L, 0) / 1e3;
    const slope = Math.hypot(span / 2 + overhang, rise + overhang * Math.tan(pitch * Math.PI / 180)) / 1e3, nPurl = 2 * (Math.ceil(slope * 1e3 / psp) + 1);
    const totals = [
      { item: "Trusses", size: `${(span / 1e3).toFixed(2)} m span, ${pitch} degrees`, qty: `${count * (supports.length - 1)} no. at ${spacing} mm` },
      { item: "Rafters (top chord, with eaves overhang)", size: sTop.name, qty: `${(count * 2 * slope).toFixed(0)} m` },
      { item: "Ties (bottom chord)", size: sBot.name, qty: `${(count * len(["bottom"])).toFixed(0)} m` },
      { item: "Verticals and diagonals", size: sWeb.name, qty: `${(count * len(["vertical", "diagonal"])).toFixed(0)} m` },
      { item: "Purlins", size: pick8.size, qty: `${(nPurl * (length + 2 * overhang) / 1e3).toFixed(0)} m (${nPurl} lines at ${psp} mm)` },
      { item: "Roof covering", size: input.cover, qty: `${(2 * slope * (length + 2 * overhang) / 1e3).toFixed(0)} m2` }
    ];
    return {
      input: { ...input, pitch, spacing, purlin: { ...pIn, spacing: psp } },
      span,
      width,
      supports,
      length,
      along,
      rise,
      overhang,
      panels: 2 * half,
      panel,
      count,
      nodes,
      members,
      sizes: { top: sTop.name, bottom: sBot.name, web: sWeb.name },
      purlin: { size: pick8.size, spacing: psp, util: pick8.util, defl: pick8.defl, deflLimit: Ls / 200 },
      loads: { gk, qk, wk, wEd },
      reaction,
      uplift,
      totals,
      ok: Math.max(sTop.u, sBot.u, sWeb.u) <= 1 && pick8.util <= 1,
      warnings
    };
  }

  // src/core/draft/details.ts
  var CUBE = { 20: 25, 25: 30, 30: 37, 35: 45, 40: 50, 45: 55, 50: 60 };
  var barsText = (g) => g.filter((q) => q.n > 0).map((q) => `${q.n}\xD8${q.dia}`).join(" + ");
  function beamSection(dr, x, yTop, k, b, d, top, bot, spacing, title) {
    const th = dr.th, c = d.params.coverBeam, hs = d.slab.h;
    const B = b.b * k, H = b.h * k, fl = 250 * k;
    dr.poly("S-CONC", [
      { x: x - fl, y: yTop - hs * k },
      { x, y: yTop - hs * k },
      { x, y: yTop - H },
      { x: x + B, y: yTop - H },
      { x: x + B, y: yTop - hs * k },
      { x: x + B + fl, y: yTop - hs * k }
    ]);
    dr.line("S-CONC", x - fl, yTop, x + B + fl, yTop);
    dr.rect("S-LINK", x + c * k, yTop - H + c * k, x + B - c * k, yTop - c * k);
    const room = B / k - 2 * (c + b.linkDia);
    const row = (g, top2) => {
      const list = g.filter((q) => q.n > 0), dMax = Math.max(...list.map((q) => q.dia)), gap = Math.max(dMax, 25) + 10;
      const all = list.flatMap((q) => Array(q.n).fill(q.dia)), oneLayer = all.reduce((t, v) => t + v, 0) + (all.length - 1) * gap <= room;
      const d0 = list[0].dia, y1 = top2 ? yTop - (c + b.linkDia + d0 / 2) * k : yTop - H + (c + b.linkDia + d0 / 2) * k;
      const spread = (dias, y, inset) => {
        const xa = x + (c + b.linkDia + inset) * k, xb = x + B - (c + b.linkDia + inset) * k;
        dias.forEach((dia, i) => dr.circle("S-REBAR", dias.length === 1 ? (xa + xb) / 2 : xa + (xb - xa) * i / (dias.length - 1), y, dia / 2 * k, true));
      };
      if (oneLayer || list.length < 2) {
        const first = Array(list[0].n).fill(list[0].dia), rest = list.slice(1).flatMap((q) => Array(q.n).fill(q.dia));
        const seq = first.length >= 2 ? [first[0], ...first.slice(2), ...rest, first[1]] : [...first, ...rest];
        spread(seq.length ? seq : first, y1, dMax / 2);
      } else {
        const first = list[0].n, xa = x + (c + b.linkDia + d0 / 2) * k, xb = x + B - (c + b.linkDia + d0 / 2) * k;
        const xs1 = Array.from({ length: first }, (_, i) => first === 1 ? (xa + xb) / 2 : xa + (xb - xa) * i / (first - 1));
        spread(Array(first).fill(d0), y1, d0 / 2);
        const rest = list.slice(1).flatMap((q) => Array(q.n).fill(q.dia)), dr2 = Math.max(...rest);
        const y2 = top2 ? y1 - (d0 / 2 + Math.max(25, dr2) + dr2 / 2) * k : y1 + (d0 / 2 + Math.max(25, dr2) + dr2 / 2) * k;
        const order = first >= 2 ? [0, first - 1, ...Array.from({ length: first - 2 }, (_, i) => i + 1)] : [0];
        const xsR = rest.length <= first ? rest.map((_, j) => xs1[order[j]]) : rest.map((_, j) => xa + (xb - xa) * j / (rest.length - 1));
        rest.forEach((dia, j) => dr.circle("S-REBAR", xsR[j], y2, dia / 2 * k, true));
        dr.line("S-LINK", xa, (y1 + y2) / 2, xb, (y1 + y2) / 2);
      }
      return y1;
    };
    const yT = row(top, true), yB = row(bot, false);
    const xt = x + B + fl + th;
    dr.text("S-TEXT", xt, yT, `${barsText(top)} T`, { va: "m" });
    dr.text("S-TEXT", xt, yTop - H / 2, `\xD8${b.linkDia} c/c ${spacing} links`, { va: "m" });
    dr.text("S-TEXT", xt, yB, `${barsText(bot)} B`, { va: "m" });
    dr.dimH(x, x + B, yTop - H - 2 * th, String(b.b));
    dr.dimV(yTop - H, yTop, x - fl - 1.5 * th, String(b.h));
    dr.text("S-TEXT", x + B / 2, yTop - H - 5 * th, title, { ha: "c", h: th * 1.1 });
  }
  var beamBlock = (h, th, long = false) => 350 + 9 * th + (long ? h + 27 * th + h * 2.5 + 7 * th : Math.max(h + 25 * th, h * 2.5 + 7 * th - 350)) + 6 * th;
  var isLong = (b) => b.line.spans.reduce((a, s) => a + s.L, 0) + b.cants.reduce((a, c) => {
    var _a;
    return a + ((_a = c == null ? void 0 : c.L) != null ? _a : 0);
  }, 0) + 500 + 11500 > 31500;
  var BEAM_MODE = "elevations";
  function setBeamMode(mode) {
    BEAM_MODE = mode;
  }
  function beamScheduleSheet(d0, owner) {
    var _a, _b, _c, _d, _e;
    const dr = new Drawing("S-03", "BEAM SCHEDULE", 100), th = dr.th, P = d0.params, designs = [...new Set(owner.values())];
    const rows = [["MARK", "SIZE b x h", "ON AXIS", "SPAN", "L c/c", "BOTTOM BARS", "TOP, LEFT SUPPORT", "TOP, THROUGH", "TOP, RIGHT SUPPORT", "LINKS AT SUPPORTS", "LINKS IN SPAN"]];
    for (const [b, d] of owner) {
      const nC = (_a = b.nCont) != null ? _a : 2, axes = [...new Set(designs.flatMap((x) => x.beams).filter((o) => o.mark === b.mark).map((o) => o.line.axis))].join(", ");
      const extra = (i) => {
        var _a2;
        const s = b.supports[i], ex = s ? s.nTop - nC : 0;
        return ex > 0 ? `+ ${ex}\xD8${(_a2 = s.dTop) != null ? _a2 : b.topDia}` : "-";
      };
      const lead = (k3) => k3 ? ["", "", ""] : [b.mark, `${b.b} x ${b.h}`, axes.length > 22 ? axes.slice(0, 20) + ".." : axes];
      let k2 = 0;
      const cant = (c, end) => {
        if (c) rows.push([...lead(k2++), "CANT.", String(Math.round(c.L)), "as the next span", extra(end), `${nC}\xD8${b.topDia}`, "-", `\xD8${b.linkDia} c/c ${c.s}`, "all along"]);
      };
      cant(b.cants[0], 0);
      b.spans.forEach((s, i) => {
        var _a2;
        const dB = (_a2 = s.dBot) != null ? _a2 : b.botDia, cut = beamBottomCurtail(b, s, d.params, d.mat);
        rows.push([
          ...lead(k2++),
          String(i + 1),
          String(Math.round(s.span.L)),
          cut ? `${cut.nFull}\xD8${dB} + ${cut.nCut}\xD8${dB} L=${cut.L}` : `${s.nBot}\xD8${dB}`,
          extra(i),
          `${nC}\xD8${b.topDia}`,
          extra(i + 1),
          `\xD8${b.linkDia} c/c ${s.sSupport} over ${Math.round(s.zone)}`,
          `\xD8${b.linkDia} c/c ${s.sSpan}`
        ]);
      });
      cant(b.cants[1], b.spans.length);
    }
    dr.text("S-HEAD", 0, 1.5 * th, "BEAM SCHEDULE - every beam of the building, span by span from the first axis", { h: th * 1.3 });
    const hT = dr.table(0, 0, [8, 13, 20, 7, 9, 24, 19, 13, 19, 24, 15].map((v) => v * th), rows);
    const y0 = -hT - 16 * th, L1 = 60 * th, L2 = 50 * th, cw = 5 * th, hb = 9 * th, xs = [0, L1, L1 + L2], Y = (v) => y0 + v;
    dr.text("S-HEAD", 0, Y(8 * th), "KEY TO THE SCHEDULE (not to scale)", { h: th * 1.3 });
    dr.line("S-CONC", -cw / 2, Y(0), xs[2] + cw / 2, Y(0));
    dr.line("S-CONC", -cw / 2, Y(-hb), xs[2] + cw / 2, Y(-hb));
    for (const x of xs) {
      dr.rect("S-CONC", x - cw / 2, Y(-hb - 6 * th), x + cw / 2, Y(-hb));
      dr.line("S-GRID", x, Y(3 * th), x, Y(-hb - 8 * th));
    }
    const yt = Y(-1.2 * th), ye = Y(-2.4 * th), ybm = Y(-hb + 1.2 * th);
    dr.line("S-REBAR", -cw / 2 + th, yt, xs[2] + cw / 2 - th, yt);
    dr.line("S-REBAR", xs[1] - 0.3 * L1, ye, xs[1] + 0.3 * L2, ye);
    dr.line("S-REBAR", -cw / 2 + th, ye, 0.3 * L1, ye);
    dr.line("S-REBAR", xs[2] - 0.3 * L2, ye, xs[2] + cw / 2 - th, ye);
    dr.line("S-REBAR", -cw / 2 + th, ybm, xs[1] + cw, ybm);
    dr.line("S-REBAR", xs[1] - cw, ybm - 0.8 * th, xs[2] + cw / 2 - th, ybm - 0.8 * th);
    for (const [a, b2] of [[xs[0], xs[1]], [xs[1], xs[2]]]) {
      const z = 0.2 * (b2 - a);
      for (let x = a + cw / 2 + th; x < a + cw / 2 + z; x += 1.2 * th) dr.line("S-LINK", x, Y(-0.6 * th), x, Y(-hb + 0.6 * th));
      for (let x = b2 - cw / 2 - th; x > b2 - cw / 2 - z; x -= 1.2 * th) dr.line("S-LINK", x, Y(-0.6 * th), x, Y(-hb + 0.6 * th));
      for (let x = a + cw / 2 + z + 2 * th; x < b2 - cw / 2 - z - th; x += 3 * th) dr.line("S-LINK", x, Y(-0.6 * th), x, Y(-hb + 0.6 * th));
      dr.dimH(a + cw / 2, a + cw / 2 + z, Y(-hb - 2.5 * th), "links at supports");
      dr.dimH(a + cw / 2 + z, b2 - cw / 2 - z, Y(-hb - 2.5 * th), "links in span");
      dr.dimH(a, b2, Y(-hb - 10.5 * th), a === xs[0] ? "SPAN 1: L c/c" : "SPAN 2: L c/c");
    }
    dr.dimH(xs[1] - 0.3 * L1, xs[1], Y(4.5 * th), "0.3 L (span 1)");
    dr.dimH(xs[1], xs[1] + 0.3 * L2, Y(4.5 * th), "0.3 L (span 2)");
    dr.dimH(0, 0.3 * L1, Y(4.5 * th), "0.3 L");
    const lab = (x, y, t) => dr.text("S-TEXT", x, y, t, { ha: "c", h: th * 0.9 });
    lab(0.6 * L1, Y(0.6 * th), "TOP, THROUGH (lapped at mid-span)");
    lab(xs[1], Y(2 * th), "TOP AT THE SUPPORT: right of span 1, left of span 2");
    lab(0.5 * L1, Y(-hb + 2.2 * th), "BOTTOM BARS of span 1, anchored past the column faces");
    lab(xs[1] + 0.5 * L2, Y(-hb + 2.6 * th), "BOTTOM BARS of span 2");
    const b0 = [...owner.keys()][0], dB0 = (_b = owner.get(b0)) != null ? _b : d0, k = 5, sp0 = b0.supports.reduce((p, q) => q.nTop > p.nTop ? q : p), spn = b0.spans[0], nC0 = (_c = b0.nCont) != null ? _c : 2;
    const xs0 = xs[2] + 26 * th, cont = { n: nC0, dia: b0.topDia }, bot = [{ n: spn.nBot, dia: (_d = spn.dBot) != null ? _d : b0.botDia }];
    beamSection(dr, xs0, Y(2 * th), k, b0, dB0, ((_e = sp0.dTop) != null ? _e : b0.topDia) === b0.topDia ? [{ n: sp0.nTop, dia: b0.topDia }] : [cont, { n: sp0.nTop - nC0, dia: sp0.dTop }], bot, spn.sSupport, `SECTION AT A SUPPORT (${b0.mark} shown), SCALE 1:20`);
    beamSection(dr, xs0 + b0.b * k + 500 * k + 26 * th, Y(2 * th), k, b0, dB0, [cont], bot, spn.sSpan, `SECTION AT MID-SPAN (${b0.mark} shown), SCALE 1:20`);
    dr.notes(0, Y(-hb - 16 * th), "NOTES", [
      `Nominal cover to links ${P.coverBeam} mm. Beam depth includes the ${d0.slab.h} mm slab. Bars and links of every beam are those of its line in the schedule; the sections show the arrangement.`,
      "A beam mark is the same beam on every floor it appears on. Spans are numbered from the first axis of the beam (left or bottom of the plan).",
      "TOP, THROUGH bars run the whole beam, lapped at mid-span, and turn down into the end columns. The bars at a support are extra to them and extend 0.3 x span each side of the support centre line.",
      "BOTTOM BARS run their span and are anchored a full anchorage length past the column face; a group given with L = stops short of the supports, centred in the span.",
      "Bars of a second layer are placed directly under bars of the first layer, the corner positions first, against the vertical legs of the links and tied to them; the layers are held apart by \xD825 spacer bars every 1.0 m (ES EN 1992-1-1 8.2 (2), (3)).",
      `Links: closed, 2 legs, 135 degree hooks with 10 dia extension. First link 50 mm from the column face; LINKS AT SUPPORTS over the length given from each face, LINKS IN SPAN between.${P.seismicDCM ? " Support-zone spacing complies with ES EN 1998-1 DCM critical regions." : ""}`
    ]);
    dr.frame(P.project, "Beams designed to ES EN 1992-1-1:2015");
    return dr;
  }
  function beamDetails(m, d, pool = []) {
    const th = 2.5 * 50, all = [d, ...pool], owner = /* @__PURE__ */ new Map();
    for (const x of all) for (const b of x.beamTypes) owner.set(b, x);
    if (BEAM_MODE === "schedule" && owner.size) return [beamScheduleSheet(d, owner)];
    const share = (room) => {
      const pages = [[]];
      let used = 0;
      for (const b of owner.keys()) {
        const hb = beamBlock(b.h, th, isLong(b));
        if (used + hb > room && pages[pages.length - 1].length) {
          pages.push([]);
          used = 0;
        }
        pages[pages.length - 1].push(b);
        used += hb;
      }
      return pages;
    };
    for (let room = 26e3; ; room -= 1500) {
      const pages = share(room), sheets = pages.map((list, i) => beamSheet(m, d, list, i, pages.length, owner));
      if (sheets.every((s) => s.fitsOwnScale()) || pages.every((p) => p.length === 1) || room <= 12500) return sheets;
    }
  }
  function beamSheet(m, d0, types, page, pages, owner) {
    var _a, _b, _c, _d, _e, _f;
    let d = d0;
    const designs = [...new Set(owner.values())], sizes = new Map(designs.map((x) => [x, new Map(x.columns.map((cd) => [cd.col.id, cd]))]));
    const dr = new Drawing("S-03" + (page ? String.fromCharCode(65 + page) : ""), "BEAM REINFORCEMENT DETAILS" + (pages > 1 ? ` (${page + 1} OF ${pages})` : ""), 50), th = dr.th, P = d.params, c = P.coverBeam;
    let y0 = 0;
    for (const b of types) {
      d = (_a = owner.get(b)) != null ? _a : d0;
      const colSize = (_b = sizes.get(d)) != null ? _b : /* @__PURE__ */ new Map();
      const { h } = b, spans = b.line.spans, stub = 350, k = 2.5;
      const axes = [...new Set(designs.flatMap((x) => x.beams).filter((o) => o.mark === b.mark).map((o) => o.line.axis))].join(", ");
      const sup = [0];
      spans.forEach((s) => sup.push(sup[sup.length - 1] + s.L));
      const cols = [spans[0].a, ...spans.map((s) => s.b)];
      const cw = cols.map((col) => {
        var _a2;
        const cd = (_a2 = colSize.get(col.id)) != null ? _a2 : col;
        return b.line.dir === "X" ? cd.b : cd.h;
      });
      const n3 = spans.length, [c0, cn] = b.cants;
      const xa = c0 ? -c0.L : -cw[0] / 2, xb = cn ? sup[n3] + cn.L : sup[n3] + cw[n3] / 2;
      const Y = (v) => y0 + v;
      dr.text("S-HEAD", xa, Y(stub + 6.5 * th), `BEAM ${b.mark} ON AXIS-${axes} (${b.b}X${b.h})`, { h: th * 1.5 });
      dr.line("S-CONC", xa, Y(0), xb, Y(0));
      for (let i = 0; i < n3; i++) dr.line("S-CONC", sup[i] + cw[i] / 2, Y(-h), sup[i + 1] - cw[i + 1] / 2, Y(-h));
      cols.forEach((col, i) => {
        for (const sx of [-1, 1]) {
          const x = sup[i] + sx * cw[i] / 2, outer = i === 0 && sx < 0 && !c0 || i === n3 && sx > 0 && !cn;
          if (outer) dr.line("S-CONC", x, Y(stub), x, Y(-h - stub));
          else {
            dr.line("S-CONC", x, Y(stub), x, Y(0));
            dr.line("S-CONC", x, Y(-h), x, Y(-h - stub));
          }
        }
        dr.line("S-GRID", sup[i], Y(stub + 2 * th), sup[i], Y(-h - 9 * th));
        const label = col.id < 0 ? null : b.line.dir === "X" ? m.xLabels[col.ix] : m.yLabels[col.iy];
        if (label === null) {
          dr.text("S-TEXT", sup[i], Y(-h - 10.6 * th), "on beam", { ha: "c", va: "m", h: th * 0.8 });
          return;
        }
        dr.circle("S-GRID", sup[i], Y(-h - 10.6 * th), 1.6 * th);
        dr.text("S-TEXT", sup[i], Y(-h - 10.6 * th), label, { ha: "c", va: "m", h: th * 1.2 });
      });
      for (const [cant, tip, face, sgn] of [[c0, xa, -cw[0] / 2, 1], [cn, xb, sup[n3] + cw[n3] / 2, -1]]) {
        if (!cant) continue;
        dr.line("S-CONC", tip, Y(-h), face, Y(-h));
        dr.line("S-CONC", tip, Y(0), tip, Y(-h));
        for (let x = face - sgn * 50; sgn > 0 ? x > tip + 50 : x < tip - 50; x -= sgn * cant.s) dr.line("S-LINK", x, Y(-h + c), x, Y(-c));
        dr.dimH(Math.min(tip, face), Math.max(tip, face), Y(-h - 4 * th), `\xD8${b.linkDia} c/c ${cant.s}`);
        dr.dimH(Math.min(tip, sup[sgn > 0 ? 0 : n3]), Math.max(tip, sup[sgn > 0 ? 0 : n3]), Y(-h - 7 * th));
        dr.text("S-TEXT", (tip + face) / 2, Y(2.5 * th), `CANTILEVER  M = ${cant.M.toFixed(0)} kNm`, { ha: "c", h: th * 0.9 });
        dr.text("S-TEXT", tip, Y(-h - 10.6 * th), "tip beam", { ha: "c", va: "m", h: th * 0.8 });
      }
      const yT = -c - b.linkDia - b.topDia / 2, yB = -h + c + b.linkDia + b.botDia / 2, bend = Math.min(h - 2 * c - 60, 300);
      dr.poly("S-REBAR", [{ x: xa + c, y: Y(yT - bend) }, { x: xa + c, y: Y(yT) }, { x: xb - c, y: Y(yT) }, { x: xb - c, y: Y(yT - bend) }]);
      dr.poly("S-REBAR", [{ x: xa + c + 40, y: Y(yB + bend * 0.6) }, { x: xa + c + 40, y: Y(yB) }, { x: xb - c - 40, y: Y(yB) }, { x: xb - c - 40, y: Y(yB + bend * 0.6) }]);
      b.supports.forEach((s, i) => {
        var _a2, _b2, _c2;
        if (s.nTop <= ((_a2 = b.nCont) != null ? _a2 : 2)) return;
        const L1 = i > 0 ? 0.3 * spans[i - 1].L : 0, L2 = i < n3 ? 0.3 * spans[i].L : 0, yE = Y(yT - 45);
        const x1 = i === 0 ? xa + c + 20 : sup[i] - L1, x2 = i === n3 ? xb - c - 20 : sup[i] + L2;
        dr.line("S-REBAR", x1, yE, x2, yE);
        const xl = i === n3 ? x1 : x2;
        const up = i % 2 ? 5.6 : 0.7;
        dr.line("S-TEXT", xl, yE, xl, Y((up - 0.2) * th));
        dr.text("S-TEXT", xl, Y(up * th), `+${s.nTop - ((_b2 = b.nCont) != null ? _b2 : 2)}\xD8${(_c2 = s.dTop) != null ? _c2 : b.topDia} T  L=${Math.round(x2 - x1)}`, { ha: i === n3 ? "r" : "l", h: th * 0.9 });
      });
      b.spans.forEach((s, i) => {
        var _a2, _b2;
        const f1 = sup[i] + cw[i] / 2 + 50, f22 = sup[i + 1] - cw[i + 1] / 2 - 50, zone = Math.min(s.zone, (f22 - f1) / 2);
        const link = (x) => dr.line("S-LINK", x, Y(-h + c), x, Y(-c));
        for (let x = f1; x <= f1 + zone + 1; x += s.sSupport) link(x);
        for (let x = f22; x >= f22 - zone - 1; x -= s.sSupport) link(x);
        for (let x = f1 + zone + s.sSpan; x < f22 - zone; x += s.sSpan) link(x);
        const xm = (sup[i] + sup[i + 1]) / 2;
        dr.line("S-TEXT", xm, Y(yT), xm, Y(2.3 * th));
        dr.text("S-TEXT", xm, Y(2.5 * th), `${(_a2 = b.nCont) != null ? _a2 : 2}\xD8${b.topDia} T (continuous)`, { ha: "c", h: th * 0.9 });
        const xl = xm + 0.12 * s.span.L;
        dr.line("S-TEXT", xl, Y(yB), xl, Y(-h - 0.4 * th));
        dr.text("S-TEXT", xl, Y(-h - 0.6 * th), `${s.nBot}\xD8${(_b2 = s.dBot) != null ? _b2 : b.botDia} B`, { ha: "c", va: "t", h: th * 0.9 });
        const yd = Y(-h - 4 * th), lk = (sp) => `\xD8${b.linkDia} c/c ${sp}`;
        dr.dimH(f1, f1 + zone, yd, lk(s.sSupport));
        dr.dimH(f1 + zone, f22 - zone, yd, lk(s.sSpan));
        dr.dimH(f22 - zone, f22, yd, lk(s.sSupport));
        dr.dimH(sup[i], sup[i + 1], Y(-h - 7 * th), `${Math.round(s.span.L)}  (clear ${Math.round(s.span.L - cw[i] / 2 - cw[i + 1] / 2)})`);
      });
      {
        const r50 = (v) => Math.ceil(v / 50) * 50, dot = (x, y) => dr.circle("S-REBAR", x, y, 0.16 * th, true);
        const out = (x1, x2, y, label, hook = 0) => {
          if (hook) dr.poly("S-REBAR", [{ x: x1, y: y - hook }, { x: x1, y }, { x: x2, y }, { x: x2, y: y - hook }]);
          else {
            dr.line("S-REBAR", x1, y, x2, y);
            dot(x1, y);
            dot(x2, y);
          }
          dr.text("S-TEXT", (x1 + x2) / 2, y + 0.3 * th, label, { ha: "c", h: th * 0.9 });
        };
        let yr = -h - 15 * th;
        out(xa + c, xb - c, Y(yr), `${(_c = b.nCont) != null ? _c : 2}\xD8${b.topDia} L=${r50(xb - xa - 2 * c + 2 * bend)} (T)`, 0.5 * th);
        yr -= 3 * th;
        let any = false;
        b.supports.forEach((s, i) => {
          var _a2, _b2, _c2;
          if (s.nTop <= ((_a2 = b.nCont) != null ? _a2 : 2)) return;
          const L1 = i > 0 ? 0.3 * spans[i - 1].L : 0, L2 = i < n3 ? 0.3 * spans[i].L : 0, x1 = i === 0 ? xa + c + 20 : sup[i] - L1, x2 = i === n3 ? xb - c - 20 : sup[i] + L2;
          out(x1, x2, Y(yr), `${s.nTop - ((_b2 = b.nCont) != null ? _b2 : 2)}\xD8${(_c2 = s.dTop) != null ? _c2 : b.topDia} L=${r50(x2 - x1)} (T)`);
          any = true;
        });
        if (any) yr -= 3 * th;
        b.spans.forEach((s, i) => {
          var _a2;
          const dB = (_a2 = s.dBot) != null ? _a2 : b.botDia, lbd = beamBottomAnchor(b, s, d.params, d.mat), cut = beamBottomCurtail(b, s, d.params, d.mat);
          const x1 = Math.max(xa + c, sup[i] - lbd), x2 = Math.min(xb - c, sup[i + 1] + lbd);
          out(x1, x2, Y(yr - i % 2 * 2.6 * th), `${cut ? cut.nFull : s.nBot}\xD8${dB} L=${r50(s.span.L + 2 * lbd)} (B)`);
          if (cut) out(sup[i] + cut.start, sup[i + 1] - cut.start, Y(yr - i % 2 * 2.6 * th - 1.3 * th), `${cut.nCut}\xD8${dB} L=${cut.L} (B)`);
        });
      }
      const topA = (s) => {
        var _a2, _b2, _c2;
        return ((_a2 = b.nCont) != null ? _a2 : 2) * b.topDia ** 2 + (s.nTop - ((_b2 = b.nCont) != null ? _b2 : 2)) * ((_c2 = s.dTop) != null ? _c2 : b.topDia) ** 2;
      }, botA = (s) => {
        var _a2;
        return s.nBot * ((_a2 = s.dBot) != null ? _a2 : b.botDia) ** 2;
      };
      const iSup = b.supports.reduce((best, s, i) => topA(s) > topA(b.supports[best]) ? i : best, 0);
      const iSpan = b.spans.reduce((best, s, i) => botA(s) > botA(b.spans[best]) ? i : best, 0);
      const long = isLong(b), xs0 = long ? xa + 250 * k + 4 * th : xb + 16 * th, ys0 = long ? Y(-h - 27 * th) : Y(stub);
      {
        const Ls = spans[Math.min(iSup, n3 - 1)].L, xc1 = iSup === n3 ? sup[n3] - cw[n3] / 2 - 0.1 * Ls : sup[iSup] + cw[iSup] / 2 + 0.1 * Ls, xc2 = (sup[iSpan] + sup[iSpan + 1]) / 2 - 0.12 * spans[iSpan].L;
        for (const [x, no] of [[xc1, "1"], [xc2, "2"]]) {
          dr.line("S-TITLE", x, Y(3.8 * th), x, Y(5 * th));
          dr.line("S-TITLE", x, Y(-h - 0.3 * th), x, Y(-h - 1.5 * th));
          dr.text("S-HEAD", x + 0.4 * th, Y(4 * th), no, { h: th * 0.9 });
          dr.text("S-HEAD", x + 0.4 * th, Y(-h - 1.5 * th), no, { h: th * 0.9 });
        }
      }
      const nC = (_d = b.nCont) != null ? _d : 2, sp0 = b.supports[iSup], spn = b.spans[iSpan], cont = { n: nC, dia: b.topDia }, botBars = [{ n: spn.nBot, dia: (_e = spn.dBot) != null ? _e : b.botDia }];
      beamSection(dr, xs0, ys0, k, b, d, ((_f = sp0.dTop) != null ? _f : b.topDia) === b.topDia ? [{ n: sp0.nTop, dia: b.topDia }] : [cont, { n: sp0.nTop - nC, dia: sp0.dTop }], botBars, spn.sSupport, "SECTION 1-1 AT SUPPORT, SCALE 1:20");
      beamSection(dr, xs0 + b.b * k + 500 * k + 26 * th, ys0, k, b, d, [cont], botBars, spn.sSpan, "SECTION 2-2 AT MID-SPAN, SCALE 1:20");
      y0 -= beamBlock(h, th, long);
    }
    d = d0;
    dr.notes(0, y0, "NOTES", [
      `Nominal cover to links ${c} mm. Beam depth includes the ${d.slab.h} mm slab.`,
      ...designs.length > 1 ? ["A beam mark is the same beam on every floor it appears on: the beams of all the floor layouts are on these sheets."] : [],
      "Bottom bars run the full span and are anchored a full anchorage length past the column face at end supports.",
      "Additional top bars extend 0.3 x span each side of the support centre line. Lap top bars at mid-span, bottom bars at supports.",
      "Bars of a second layer are placed directly under bars of the first layer, the corner positions first, against the vertical legs of the links and tied to them; the layers are held apart by \xD825 spacer bars every 1.0 m (ES EN 1992-1-1 8.2 (2), (3)).",
      `Links: closed, 2 legs, 135 degree hooks with 10 dia extension. First link 50 mm from the column face.${P.seismicDCM ? " Support-zone spacing complies with ES EN 1998-1 DCM critical regions." : ""}`
    ]);
    dr.frame(P.project, "Beams designed to ES EN 1992-1-1:2015");
    return dr;
  }
  function columnSection(dr, x, y, c, cover) {
    const { b, h, nb, ns, dia, linkDia } = c, e = cover + linkDia + dia / 2;
    dr.rect("S-CONC", x, y, x + b, y + h);
    dr.rect("S-LINK", x + cover, y + cover, x + b - cover, y + h - cover);
    const xs = Array.from({ length: nb }, (_, i) => x + e + (b - 2 * e) * i / (nb - 1));
    const ys = Array.from({ length: ns + 2 }, (_, j) => y + e + (h - 2 * e) * j / (ns + 1));
    for (const bx of xs) for (const by of [ys[0], ys[ys.length - 1]]) dr.circle("S-REBAR", bx, by, dia / 2, true);
    for (const by of ys.slice(1, -1)) {
      dr.circle("S-REBAR", xs[0], by, dia / 2, true);
      dr.circle("S-REBAR", xs[nb - 1], by, dia / 2, true);
      dr.line("S-LINK", x + cover, by, x + b - cover, by);
    }
    for (const bx of xs.slice(1, -1)) dr.line("S-LINK", bx, y + cover, bx, y + h - cover);
  }
  function columnSchedule(d) {
    var _a;
    const dr = new Drawing("S-04", "COLUMN SCHEDULE AND DETAILS", 20), th = dr.th, P = d.params;
    let x = 0, wide = 0, n3 = 0, y0 = 0;
    const rowH = Math.max(...d.columnTypes.map((t2) => t2.design.h)) + 15 * th;
    for (const { design: c, count } of d.columnTypes) {
      if (n3 && n3 % 5 === 0) {
        x = 0;
        y0 -= rowH;
      }
      n3++;
      columnSection(dr, x, y0, c, P.coverCol);
      dr.dimH(x, x + c.b, y0 - 2 * th, String(c.b));
      dr.dimV(y0, y0 + c.h, x - 2 * th, String(c.h));
      dr.text("S-HEAD", x + c.b / 2, y0 + c.h + 3.4 * th, `COLUMN TYPE (${c.mark}) (${count} Pcs.)`, { ha: "c", h: th * 1.2 });
      dr.text("S-TEXT", x + c.b / 2, y0 + c.h + 1.2 * th, `${c.n}\xD8${c.dia}, links \xD8${c.linkDia} c/c ${c.s}`, { ha: "c" });
      dr.text("S-HEAD", x + c.b / 2, y0 - 5.5 * th, "SCALE 1:20", { ha: "c", h: th * 0.9 });
      x += c.b + 22 * th;
      wide = Math.max(wide, x);
    }
    x = wide;
    const t = d.columnTypes[0].design, H = P.storeyHeight, beamH = Math.max(d.slab.h, ...d.beams.map((b) => b.h)), ex = x + 10 * th, ey = -H;
    dr.line("S-CONC", ex, ey - 600, ex, ey + H + 400);
    dr.line("S-CONC", ex + t.b, ey - 600, ex + t.b, ey + H + 400);
    for (const yy of [ey, ey + H]) {
      dr.line("S-CONC", ex - 800, yy, ex, yy);
      dr.line("S-CONC", ex + t.b, yy, ex + t.b + 800, yy);
      dr.line("S-CONC", ex - 800, yy - beamH, ex, yy - beamH);
      dr.line("S-CONC", ex + t.b, yy - beamH, ex + t.b + 800, yy - beamH);
    }
    const clear0 = ey, clear1 = ey + H - beamH, lc = Math.min(t.lCrit, (clear1 - clear0) / 2);
    const lk = (yy) => dr.line("S-LINK", ex + P.coverCol, yy, ex + t.b - P.coverCol, yy);
    for (let yy = clear0 + 50; yy <= clear0 + lc; yy += t.sCrit) lk(yy);
    for (let yy = clear1 - 50; yy >= clear1 - lc; yy -= t.sCrit) lk(yy);
    for (let yy = clear0 + lc + t.s; yy < clear1 - lc; yy += t.s) lk(yy);
    for (let yy = clear1 + t.sCrit; yy < ey + H; yy += t.sCrit) lk(yy);
    for (const bx of [ex + P.coverCol + 8 + t.dia / 2, ex + t.b - P.coverCol - 8 - t.dia / 2]) dr.line("S-REBAR", bx, ey - 600, bx, ey + H + 400);
    const xd = ex + t.b + 800 + 8 * th;
    const zones = [
      [clear0, clear0 + lc, `CRITICAL ZONE: \xD8${t.linkDia} c/c ${t.sCrit}`],
      [clear0 + lc, clear1 - lc, `\xD8${t.linkDia} c/c ${t.s}`],
      [clear1 - lc, clear1, `CRITICAL ZONE: \xD8${t.linkDia} c/c ${t.sCrit}`],
      [clear1, ey + H, `BEAM-COLUMN JOINT: \xD8${t.linkDia} c/c ${t.sCrit}`]
    ];
    for (const [ya, yb, label] of zones) {
      dr.dimV(ya, yb, xd);
      dr.text("S-TEXT", xd + 1.5 * th, (ya + yb) / 2, label, { va: "m" });
    }
    dr.dimV(ey, ey + H, xd - 3.5 * th, `STOREY ${H}`);
    dr.text("S-TEXT", ex + t.b / 2, ey - 600 - 3 * th, `TYPICAL COLUMN ELEVATION (SHOWN FOR ${t.mark}), SCALE 1:20`, { ha: "c", h: th * 1.2 });
    const u = th, rows = [["MARK", "SIZE b x h", "STOREYS", "VERTICAL BARS", "STEEL %", "LINKS", "LINKS IN CRITICAL ZONE", "CRITICAL LENGTH", "N,Ed (kN)", "M,Ed / M,Rd (kNm)", "NO. OFF"]];
    for (const { design: c, count } of d.columnTypes) {
      const same = d.columns.filter((o) => o.mark === c.mark);
      levelGroups(c).forEach((g, i) => {
        const l = g.level, worst = Math.max(...same.map((o) => o.levels[g.from - 1].NEd));
        rows.push([
          i ? "" : c.mark,
          `${l.b} x ${l.h}`,
          g.from === g.to ? String(g.from) : `${g.from} to ${g.to}`,
          `${l.n}\xD8${l.dia}`,
          (100 * l.As / (l.b * l.h)).toFixed(2),
          `\xD8${l.linkDia} c/c ${l.s}`,
          `\xD8${l.linkDia} c/c ${l.sCrit}`,
          String(c.lCrit),
          worst.toFixed(0),
          `${l.MEd.toFixed(0)} / ${l.MRd.toFixed(0)}`,
          i ? "" : String(count)
        ]);
      });
    }
    const yt = Math.min(-H - 600, y0 - 6 * th) - 9 * th;
    dr.belowCut = yt + 2 * th;
    const hT = dr.table(0, yt, [10, 16, 14, 20, 12, 18, 30, 22, 14, 26, 12].map((w) => w * u), rows);
    const lap = anchorage(t.dia, d.mat).lap;
    dr.notes(0, yt - hT - 3 * th, "NOTES", [
      `Nominal cover to links ${P.coverCol} mm. Column sizes apply to all the storeys listed${d.setback ? ` (columns outside axes ${d.setback.label} stop at storey ${d.setback.full})` : ` (${P.storeys})`}; storey 1 is the lowest. Section drawings show storey 1.`,
      `Slenderness is checked about the weak axis (effective length ${((_a = d.columns[0]) == null ? void 0 : _a.braced) ? "0.85" : "1.5"} x storey height); slender columns carry a second-order moment in M,Ed.`,
      `Lap length ${lap} mm for \xD8${t.dia}. Lap vertical bars in the middle half of the storey height where the bars can be handled, laps staggered; where they are lapped above the floor, use the critical-zone link spacing over the whole lap.`,
      "Cross-ties shown restrain every intermediate bar; hooks 135 degrees with 10 dia extension.",
      "Columns are designed for axial load with an allowance for frame moments (x1.25 interior, x1.5 edge, x2.0 corner).",
      "Lateral (wind and earthquake) frame analysis has NOT been carried out: the engineer must verify column moments and drift."
    ]);
    dr.frame(P.project, "Columns: preliminary design to ES EN 1992-1-1:2015");
    return dr;
  }
  function scheduleSheet(d) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const dr = new Drawing("S-05", "GENERAL NOTES AND QUANTITIES", 100), th = dr.th, P = d.params, X2 = 0;
    const byDia = /* @__PURE__ */ new Map();
    for (const r of d.bbs) byDia.set(r.dia, ((_a = byDia.get(r.dia)) != null ? _a : 0) + barCount(r) * r.length / 1e3 * barWeight(r.dia));
    const sum = [
      ["DIAMETER", "WEIGHT (kg)"],
      ...[...byDia.entries()].sort((a, b) => a[0] - b[0]).map(([dia, w]) => [`\xD8${dia}`, w.toFixed(0)]),
      ["TOTAL", [...byDia.values()].reduce((a, b) => a + b, 0).toFixed(0)]
    ];
    const tot = d.quantities.reduce((a, q) => ({ c: a.c + q.concrete, f: a.f + q.formwork, s: a.s + q.steel }), { c: 0, f: 0, s: 0 });
    const priced = P.rateConcrete > 0 || P.rateSteel > 0 || P.rateFormwork > 0, cost = (c, f22, s2) => c * P.rateConcrete + f22 * P.rateFormwork + s2 * P.rateSteel, money = (v) => Math.round(v).toLocaleString("en-US");
    const qRows = [
      ["MEMBERS", "CONCRETE (m3)", "FORMWORK (m2)", "STEEL (kg)", "STEEL (kg/m3)", ...priced ? ["COST (Birr)"] : []],
      ...d.quantities.map((q) => [q.group, q.concrete.toFixed(1), q.formwork.toFixed(0), q.steel.toFixed(0), q.concrete > 0 ? (q.steel / q.concrete).toFixed(0) : "-", ...priced ? [money(cost(q.concrete, q.formwork, q.steel))] : []]),
      ["TOTAL", tot.c.toFixed(1), tot.f.toFixed(0), tot.s.toFixed(0), tot.c > 0 ? (tot.s / tot.c).toFixed(0) : "-", ...priced ? [money(cost(tot.c, tot.f, tot.s))] : []]
    ];
    dr.text("S-TEXT", X2, 1.5 * th, `QUANTITIES FOR THE WHOLE BUILDING (${P.storeys + ((_b = d.stackedStoreys) != null ? _b : 0)} storeys)`, { h: th * 1.3 });
    const hQ = dr.table(X2, 0, (priced ? [24, 20, 20, 18, 18, 24] : [26, 22, 22, 20, 20]).map((v) => v * th), qRows);
    if (priced) dr.text("S-TEXT", X2, -hQ - 1.8 * th, `Rates entered: concrete ${P.rateConcrete} Birr/m3, steel ${P.rateSteel} Birr/kg, formwork ${P.rateFormwork} Birr/m2. Structure only: no finishes, masonry, excavation, overheads or tax.`, { h: th * 0.8 });
    dr.text("S-TEXT", X2, -hQ - 6 * th, "WEIGHT OF THE BARS, BY DIAMETER", { h: th * 1.3 });
    const hSum = dr.table(X2, -hQ - 7.5 * th, [16 * th, 18 * th], sum);
    const cut = cuttingList(d.bbs), cutTot = cut.reduce((a, c) => ({ bars: a.bars + c.bars, net: a.net + c.netM * barWeight(c.dia), waste: a.waste + c.wasteM * barWeight(c.dia) }), { bars: 0, net: 0, waste: 0 });
    const XC = X2 + 40 * th;
    dr.text("S-TEXT", XC, -hQ - 6 * th, "CUTTING LIST FROM 12 m BARS (longest cuts first, short bars from the ends of long ones)", { h: th * 1.3 });
    const hCut = dr.table(XC, -hQ - 7.5 * th, [10, 14, 16, 16, 16, 12].map((v) => v * th), [
      ["DIA", "CUT PIECES", "NET LENGTH (m)", "12 m BARS", "OFFCUTS (m)", "WASTE %"],
      ...cut.map((c) => [`\xD8${c.dia}`, String(c.pieces), c.netM.toFixed(0), String(c.bars), c.wasteM.toFixed(0), c.wastePct.toFixed(1)]),
      ["TOTAL", String(cut.reduce((a, c) => a + c.pieces, 0)), "", String(cutTot.bars), `${cutTot.waste.toFixed(0)} kg`, (cutTot.net + cutTot.waste > 0 ? 100 * cutTot.waste / (cutTot.net + cutTot.waste) : 0).toFixed(1)]
    ]);
    const yN = -hQ - 7.5 * th - Math.max(hSum, hCut) - 6 * th;
    const laps = [8, 10, 12, 14, 16, 20, 24].map((dia) => `\xD8${dia}: anchorage ${anchorage(dia, d.mat).lbd}, lap ${anchorage(dia, d.mat).lap} (top bars in beams: lap ${anchorage(dia, d.mat, false).lap})`);
    dr.notes(X2, yN, "GENERAL NOTES", [
      "Design basis: ES EN 1990:2015 (CES 141), ES EN 1991-1-1:2015, ES EN 1992-1-1:2015 (CES 149), ES EN 1997-1:2015 (CES 158), ES EN 1998-1:2015 (CES 160).",
      P.seismicDCM ? "Link spacing in critical regions follows ES EN 1998-1:2015, ductility class medium (DCM)." : "Seismic detailing has not been applied.",
      ...(_c = d.codeNotes) != null ? _c : [],
      `Concrete C${P.fck}/${(_d = CUBE[P.fck]) != null ? _d : Math.round(P.fck * 1.2)}. Reinforcement: ribbed bars, fyk = ${P.fyk} MPa, ductility class B or C (ES EN 1992-1-1 Annex C).`,
      `In the notation of EBCS 2-1995 used on older drawings this is concrete C-${(_e = CUBE[P.fck]) != null ? _e : Math.round(P.fck * 1.2)} and steel S-${P.fyk}.`,
      `Partial factors: concrete 1.5, steel 1.15, alpha_cc = ${P.alphaCc}, alpha_ct = ${(_f = P.alphaCt) != null ? _f : 0.85}. Loads: 1.35 Gk + 1.5 Qk (ES EN 1990 6.10, Table A1.2(B)).`,
      `NOMINAL COVER (ES EN 1992-1-1 4.4.1.1 (2)P): slab ${P.coverSlab}, beams ${P.coverBeam}, columns ${P.coverCol} mm for exposure ${(_g = P.exposure) != null ? _g : "XC1"}; footings ${P.coverFooting} mm, exposure ${(_h = P.exposureFoundation) != null ? _h : "XC2"}${P.blinding === false ? ", cast against soil" : ", on 50 mm blinding"}.`,
      "Maximum aggregate size 20 mm. Minimum clear bar spacing: largest of bar diameter, aggregate + 5 mm and 20 mm (8.2 (2)). Mandrel diameter 4\xD8 up to \xD816, 7\xD8 above (Table 8.1N).",
      "Minimum anchorage and lap lengths (mm), bars fully stressed:",
      ...laps.map((s) => "   " + s),
      "Quantities are net: add laps not scheduled, chairs, spacers and wastage (commonly 3 to 5 % on steel, 2 to 3 % on concrete).",
      "The bar bending schedule is a document of its own (sheets BBS-01 onward): shape codes of BS 8666, bending dimensions out to out, the whole building.",
      "Bar lengths and bending dimensions on the bending schedule are computed from this design: check them against the details and the site before cutting.",
      "Drawing conventions: plot scales of ISO 5455 (and 1:25), line widths of the ISO 128 series, sheets A1 to ISO 216 with the title block at the bottom right.",
      "NOT INCLUDED: wall foundations, frame analysis for lateral load, raft or strip footings.",
      "This drawing set is machine generated. It must be checked, completed and approved by a licensed structural engineer before use."
    ]);
    dr.notes(X2 + 64 * th, yN, "CONSTRUCTION NOTES", [
      "Typical details (S-10) apply throughout, whether or not a plan or section refers to them.",
      "Members are centred on the grid lines unless dimensioned otherwise. Work to written dimensions only; read with the architectural and services drawings and report any discrepancy before proceeding.",
      "No opening, sleeve, chase or cored hole in a structural member unless it is shown on these drawings or approved by the engineer. Sleeves and conduits are cast in; see typical details 4 and 13.",
      "Conduits in slabs: in the middle third of the depth, outside diameter not more than a quarter of the slab thickness, at least three diameters apart and clear of column heads.",
      "50 mm lean concrete (C8/10) under all footings, ground beams and slabs on fill.",
      "Starter bars from a footing or the floor below match the bars above them in number and size.",
      "Laps at points of low stress: top bars at mid-span, bottom bars over supports, staggered. Column bars lap in the middle half of the storey height where the bars can be handled; where they lap above the floor, links are at the critical-zone spacing over the whole lap.",
      "Construction joints (typical detail 14): in beams and slabs at one third of the span, square to the member, bars running through. No horizontal joint in a beam, slab or wall. The joint face is roughened, cleaned and wetted before the next pour.",
      "Reinforcement is fixed on chairs and spacers so that it cannot move during concreting; covers are checked before each pour.",
      "The concrete mix design is submitted for approval two weeks before the first pour; cubes are taken from every pour.",
      "Props under slabs and beams stay until the concrete has reached its design strength, and not less than 14 days; cantilevers 28 days.",
      "Block walls are tied to the frame and stiffened as typical detail 15; a 20 mm soft joint is left under beams and slabs.",
      "The contractor checks the bending schedule (BBS-01 onward) against the details and the dimensions on site before cutting, and orders from the cutting list on this sheet plus his own allowance."
    ]);
    dr.frame(P.project, "Quantities, cutting list and notes");
    return [dr];
  }
  function barShape(dr, code, cx, cy, w, h, letters2 = false) {
    const th = dr.th, x0 = cx - w / 2, x1 = cx + w / 2, y0 = cy - h / 2, y1 = cy + h / 2, L = "S-REBAR";
    const T = (x, y, t) => {
      if (letters2) dr.text("S-TEXT", x, y, t, { ha: "c", va: "m", h: th * 0.9 });
    };
    if (code === "11") {
      dr.poly(L, [{ x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }]);
      T(cx, y0 - th, "A");
      T(x1 + th, cy, "B");
    } else if (code === "21") {
      dr.poly(L, [{ x: x0, y: y1 }, { x: x0, y: y0 }, { x: x1, y: y0 }, { x: x1, y: y1 }]);
      T(x0 - th, cy, "A");
      T(cx, y0 - th, "B");
      T(x1 + th, cy, "C");
    } else if (code === "51") {
      const a = x0 + w * 0.2, b = x1 - w * 0.2, k = Math.min(h, w) * 0.3;
      dr.poly(L, [{ x: a, y: y0 }, { x: b, y: y0 }, { x: b, y: y1 }, { x: a, y: y1 }], true);
      dr.line(L, a, y1, a + k, y1 - k);
      dr.line(L, a, y1, a + k * 1.3, y1 - k * 0.5);
      T(cx, y0 - th, "A");
      T(b + th, cy, "B");
    } else if (code === "77") {
      const n3 = 6, pts = Array.from({ length: 2 * n3 + 1 }, (_, i) => ({ x: x0 + w * i / (2 * n3), y: i % 2 ? y1 : y0 }));
      dr.poly(L, pts);
      T(cx, y0 - th, "A");
    } else {
      dr.line(L, x0, cy, x1, cy);
      T(cx, cy - th, "A");
    }
  }
  function bbsSheets(d) {
    var _a, _b, _c;
    const th = 2.5 * 100, P = d.params, rowH = 2.2 * th, PER = 88, KEY = 14;
    const widths = [6, 16, 26, 5, 9, 7, 8, 5, 12, 7, 7, 7, 9].map((w) => w * th), TW = widths.reduce((a, b) => a + b, 0), X2 = TW + 4 * th;
    const head = ["MARK", "MEMBER", "BAR", "DIA", "NO.", "TOTAL", "LENGTH", "CODE", "SHAPE", "A", "B", "C", "kg"];
    const xShape = widths.slice(0, 8).reduce((a, b) => a + b, 0) + widths[8] / 2;
    const merged = /* @__PURE__ */ new Map();
    for (const r of d.bbs) {
      const k = [r.member, r.bar, r.dia, r.length, r.shape, r.members, r.perMember, ((_a = r.dims) != null ? _a : []).join("/")].join("|"), o = merged.get(k);
      if (o) o.floors = ((_b = o.floors) != null ? _b : 1) + ((_c = r.floors) != null ? _c : 1);
      else merged.set(k, { ...r });
    }
    const list = [...merged.values()].sort((a, b) => a.member.localeCompare(b.member, void 0, { numeric: true }));
    const cells = (r, i) => {
      var _a2, _b2, _c2, _d;
      const n3 = barCount(r), dm = bendDims(r), fl = (_a2 = r.floors) != null ? _a2 : 1;
      return [
        String(i + 1).padStart(3, "0"),
        r.member,
        r.bar.replace(/ Ø\d+ c\/c \d+/, (m) => m.replace(/Ø\d+ /, "")),
        `\xD8${r.dia}`,
        `${fl > 1 ? fl + "x" : ""}${r.members}x${r.perMember}`,
        String(Math.round(n3)),
        String(r.length),
        r.shape,
        "",
        r.shape === "00" ? "" : String((_b2 = dm[0]) != null ? _b2 : ""),
        String((_c2 = dm[1]) != null ? _c2 : ""),
        String((_d = dm[2]) != null ? _d : ""),
        (n3 * r.length / 1e3 * barWeight(r.dia)).toFixed(0)
      ];
    };
    const block = (dr, x0, y0, from, count) => {
      const part = list.slice(from, from + count);
      if (!part.length) return;
      dr.table(x0, y0, widths, [head, ...part.map((r, k) => cells(r, from + k))]);
      part.forEach((r, k) => barShape(dr, r.shape, x0 + xShape, y0 - rowH * (k + 1.5), 8 * th, 1.2 * th));
    };
    const sheets = [];
    for (let i = 0, pg = 0; i < list.length || !pg; pg++) {
      const dr = new Drawing(`BBS-${String(pg + 1).padStart(2, "0")}`, "", 100);
      dr.text("S-TEXT", 0, 1.5 * th, pg ? "BAR BENDING SCHEDULE (continued)" : "BAR BENDING SCHEDULE - the whole building", { h: th * 1.3 });
      block(dr, 0, 0, i, PER);
      i += PER;
      if (!pg) {
        dr.text("S-TEXT", X2, 1.5 * th, "SHAPE CODES (BS 8666) AND BENDING DIMENSIONS", { h: th * 1.3 });
        [["00", "straight"], ["11", "one bend"], ["21", "two bends"], ["51", "closed link"], ["77", "spiral"]].forEach(([code, name], k) => {
          const cx = X2 + (12 + 24 * k) * th, cy = -7 * th;
          barShape(dr, code, cx, cy, 12 * th, 5 * th, true);
          dr.text("S-TEXT", cx, cy - 6.5 * th, `${code}  ${name}`, { ha: "c", h: th });
        });
        dr.notes(X2, -17 * th, "READING THE SCHEDULE", [
          "NO. = floors x members x bars in each (floors only for slabs and beams). TOTAL = bars in the whole building. LENGTH = cutting length, mm.",
          "A, B, C: bending dimensions in mm, out to out of the bar. Links: A x B out to out, two 135 degree hooks of 10 dia (70 mm at least).",
          "Mandrel 4 dia up to \xD816 and 7 dia above. kg at d x d / 162 per metre. Stock bars and offcuts: the cutting list with the general notes of the drawings."
        ]);
        block(dr, X2, -KEY * rowH, i, PER - KEY);
        i += PER - KEY;
      } else {
        block(dr, X2, 0, i, PER);
        i += PER;
      }
      sheets.push(dr);
    }
    sheets.forEach((x, k) => {
      x.title = "BAR BENDING SCHEDULE" + (sheets.length > 1 ? ` (${k + 1} OF ${sheets.length})` : "");
      x.frame(P.project, "Bar shapes and bending dimensions to BS 8666");
    });
    return sheets;
  }

  // src/core/draft/analysis.ts
  function analysisSheet(m, d) {
    const dr = new Drawing("S-11", "3D FRAME ANALYSIS", 100), th = dr.th, P = d.params, f3 = d.frame;
    const iso = (x, y2, z) => ({ x: (x - y2) * 866, y: (x + y2) * 500 + z * 1e3 });
    const top = f3.floors[f3.floors.length - 1], amp = top && Math.abs(top.ux[2]) > 0 ? 1.5 / Math.abs(top.ux[2]) : 0;
    const moved2 = (i) => {
      const nd = f3.nodes[i], fl = nd.floor ? f3.floors[nd.floor - 1] : null;
      return iso(nd.x + (fl ? fl.ux[2] * amp : 0), nd.y + (fl ? fl.uy[2] * amp : 0), nd.z);
    };
    for (const e of f3.members) {
      const a = f3.nodes[e.a], b = f3.nodes[e.b], p = iso(a.x, a.y, a.z), q = iso(b.x, b.y, b.z);
      dr.line(e.kind === "beam" ? "S-BEAM" : e.kind === "wall" ? "S-SLAB" : "S-CONC", p.x, p.y, q.x, q.y);
      const p2 = moved2(e.a), q2 = moved2(e.b);
      dr.line("S-REBAR", p2.x, p2.y, q2.x, q2.y);
    }
    f3.nodes.filter((nd) => nd.floor === 0).forEach((nd) => {
      const p = iso(nd.x, nd.y, 0);
      dr.line("S-CONC", p.x - 250, p.y, p.x + 250, p.y);
    });
    const b0 = dr.bounds();
    dr.text("S-TEXT", b0.minX, b0.minY - 3 * th, `ANALYSIS MODEL: ${f3.nodes.length} nodes, ${f3.members.length} members, ${f3.dofs} degrees of freedom`, { h: th * 1.1 });
    dr.text("S-TEXT", b0.minX, b0.minY - 5 * th, "white: columns; green dashed: beams; blue: shear walls; red: shape under earthquake in X (enlarged)", { h: th * 0.85 });
    const xt = b0.maxX + 20 * th;
    let y = b0.maxY;
    dr.sideCut = xt - 2 * th;
    const pct = (v) => (v * 100).toFixed(2);
    const rows = [["STOREY", "LEVEL (m)", "EARTHQUAKE (kN)", "WIND X (kN)", "WIND Y (kN)", "SWAY X (mm)", "SWAY Y (mm)", "DRIFT X (%)", "DRIFT Y (%)"]];
    f3.floors.forEach((fl, i) => rows.push([
      String(i + 1),
      fl.z.toFixed(2),
      f3.storeyForce.x[i].toFixed(0),
      f3.storeyForce.wx[i].toFixed(0),
      f3.storeyForce.wy[i].toFixed(0),
      (Math.max(Math.abs(fl.ux[2]), Math.abs(fl.ux[3])) * f3.q * 1e3).toFixed(1),
      (Math.max(Math.abs(fl.uy[4]), Math.abs(fl.uy[5])) * f3.q * 1e3).toFixed(1),
      pct(f3.drift.x[i]),
      pct(f3.drift.y[i])
    ]));
    dr.text("S-TEXT", xt, y + 1.2 * th, "STOREY FORCES AND SWAY (sway = elastic displacement x q; drift limit 0.50 %)", { h: th * 1.3 });
    y -= dr.table(xt, y, [12, 14, 22, 16, 16, 18, 18, 16, 16].map((v) => v * th), rows) + 6 * th;
    const seen = /* @__PURE__ */ new Set(), rows2 = [["COLUMN", "SIZE", "STOREY", "BARS", "N,Ed (kN)", "GOVERNING COMBINATION", "M,Ed / M,Rd (kNm)", "BIAXIAL UTILISATION"]];
    for (const c of d.columns) {
      if (seen.has(c.mark)) continue;
      seen.add(c.mark);
      const l = c.levels.reduce((a, b) => b.util > a.util ? b : a);
      rows2.push([c.mark, `${c.b} x ${c.h}`, String(l.storey), `${l.n}\xD8${l.dia}`, l.NEd.toFixed(0), l.combo, `${l.MEd.toFixed(0)} / ${l.MRd.toFixed(0)}`, l.util.toFixed(2)]);
    }
    dr.text("S-TEXT", xt, y + 1.2 * th, "COLUMNS: WORST STOREY OF EACH TYPE", { h: th * 1.3 });
    y -= dr.table(xt, y, [12, 16, 12, 16, 16, 40, 28, 28].map((v) => v * th), rows2) + 4 * th;
    dr.notes(xt, y, "ANALYSIS NOTES", [
      "3D frame, direct stiffness method: columns, primary beams and shear walls as frame members; floors rigid in their own plane; bases fixed.",
      "Cracked stiffness 0.5 E I for all members (ES EN 1998-1 4.3.1 (7)). Beam loads are the uniform loads from the gravity design.",
      `Load cases: dead, imposed (each floor with its own load), earthquake in X and Y (with 5 % accidental eccentricity), wind in X and Y.`,
      f3.method === "modal" ? `Earthquake: modal response spectrum analysis, all ${f3.modes.length} modes, CQC combination; ag = ${P.ag} g, ground type ${P.groundType}, q = ${f3.q.toFixed(2)}; W = ${f3.W.toFixed(0)} kN. Base shear ${f3.baseShear.x.toFixed(0)} kN in X, ${f3.baseShear.y.toFixed(0)} kN in Y.` : `Earthquake: lateral force method, ag = ${P.ag} g, ground type ${P.groundType}, q = ${f3.q.toFixed(2)}; W = ${f3.W.toFixed(0)} kN, T1 = ${f3.T1.toFixed(2)} s (code formula), Sd = ${f3.Sd.toFixed(3)} g, base shear ${f3.Fb.toFixed(0)} kN.`,
      `Longest periods: ${f3.modes.slice(0, 3).map((md) => `${md.T.toFixed(2)} s (${(md.massX * 100).toFixed(0)} % of the mass in X, ${(md.massY * 100).toFixed(0)} % in Y)`).join("; ")}.`,
      `For comparison the lateral force method with the code period (${f3.T1.toFixed(2)} s) gives ${f3.Fb.toFixed(0)} kN. Periods use cracked stiffness and no infill walls, so they are on the long side.`,
      `Shear walls take ${(f3.wallShare.x * 100).toFixed(0)} % of the earthquake in X and ${(f3.wallShare.y * 100).toFixed(0)} % in Y at the base; the frames take the rest.`,
      `P-delta sensitivity: ${f3.theta.x.toFixed(2)} in X, ${f3.theta.y.toFixed(2)} in Y (second-order sway may be ignored up to 0.10).`,
      "Combinations: 1.35G + 1.5Q;  G + 0.3Q +/- E (100 % of one direction with 30 % of the other);  1.35G + 1.05Q + 1.5W.",
      `Roof: finishes ${P.roofFinishes} kN/m2 and imposed ${P.roofQk} kN/m2, which is ${(d.roofFactor * 100).toFixed(0)} % of a typical floor's design load.`,
      "Columns: biaxial bending with imperfection and second-order moments. Beams: support moments, reversal and capacity-design shear.",
      "Not in the analysis: pattern loading (kept in the separate gravity design of the beams), foundation flexibility, infill walls, vertical earthquake."
    ]);
    dr.frame(P.project, "3D analysis to ES EN 1990, ES EN 1991 and ES EN 1998-1:2015");
    return dr;
  }

  // src/core/draft/section.ts
  function buildingSection(m, d) {
    var _a, _b;
    const dr = new Drawing("S-12", "BUILDING SECTION", 100), th = dr.th, P = d.params, n3 = P.storeys, hs = d.slab.h, zOf = (f3) => levelOf(P, f3), Htop = totalHeight(P);
    const rows = m.ys.map((_, j2) => d.columns.filter((c) => c.col.iy === j2).sort((a, b) => a.col.x - b.col.x));
    const j = rows.reduce((best, r, i) => r.length > rows[best].length || r.length === rows[best].length && i > 0 && i < rows.length - 1 && (best === 0 || best === rows.length - 1) ? i : best, 0);
    const cols = rows[j], axis = m.yLabels[j], Df = P.foundationDepth;
    const x0 = cols[0].col.x - 3e3, x1 = cols[cols.length - 1].col.x + 3e3;
    dr.text("S-TEXT", x0, Htop + 9 * th, `SECTION ALONG AXIS ${axis}`, { h: th * 1.5 });
    dr.line("S-GRID", x0, 0, x1, 0);
    dr.text("S-TEXT", x0, 0.4 * th, "GROUND FLOOR  +0.000", { h: th * 0.8 });
    const line = d.beams.filter((b) => !b.line.secondary && b.line.dir === "X" && b.line.spans[0].a.iy === j);
    for (let f3 = 1; f3 <= n3; f3++) {
      const z = zOf(f3), fc = cols.filter((c) => c.levels.length >= f3);
      if (!fc.length) continue;
      dr.line("S-CONC", fc[0].col.x - (d.cantilevers.length ? 0 : 150), z, fc[fc.length - 1].col.x + 150, z);
      dr.text("S-TEXT", x1 + 0.5 * th, z, `${f3 === n3 ? "ROOF" : `FLOOR ${f3}`}${d.setback && f3 === d.setback.full ? " (and lower roof)" : ""}  +${(z / 1e3).toFixed(3)}`, { va: "m", h: th * 0.8 });
      dr.line("S-GRID", fc[fc.length - 1].col.x + 150, z, x1, z);
      for (const b of line) for (const s of b.spans) {
        if (!fc.some((c) => c.col === s.span.a) || !fc.some((c) => c.col === s.span.b)) continue;
        const ca = d.columns.find((c) => c.col === s.span.a), cb = d.columns.find((c) => c.col === s.span.b);
        const xa = s.span.a.x + (ca ? ca.b / 2 : 0), xb = s.span.b.x - (cb ? cb.b / 2 : 0);
        dr.line("S-CONC", xa, z - b.h, xb, z - b.h);
        if (f3 === 1) dr.text("S-TEXT", (xa + xb) / 2, z - b.h - 1.3 * th, `${b.mark} ${b.b}x${b.h}`, { ha: "c", h: th * 0.8 });
      }
      if (!line.length) dr.line("S-CONC", fc[0].col.x - 150, z - hs, fc[fc.length - 1].col.x + 150, z - hs);
      else dr.line("S-SLAB", fc[0].col.x - 150, z - hs, fc[fc.length - 1].col.x + 150, z - hs);
    }
    for (const c of cols) {
      const x = c.col.x, hb = c.b / 2;
      const zt = zOf(c.levels.length);
      dr.line("S-CONC", x - hb, -Df + 300, x - hb, zt);
      dr.line("S-CONC", x + hb, -Df + 300, x + hb, zt);
      dr.text("S-TEXT", x + hb + 0.3 * th, zOf(1) / 2, `${c.mark} ${c.b}x${c.h}`, { h: th * 0.8, rot: 90 });
      dr.line("S-GRID", x, -Df - 6 * th, x, Htop + 3 * th);
      dr.circle("S-GRID", x, -Df - 7.6 * th, 1.6 * th);
      dr.text("S-TEXT", x, -Df - 7.6 * th, m.xLabels[c.col.ix], { ha: "c", va: "m", h: th * 1.2 });
      const pad = d.footings.find((f3) => f3.col === c), cap = d.pileCaps.find((p) => p.col === c), strap = d.straps.find((s) => s.ext === c);
      if (pad) {
        dr.rect("S-CONC", x - pad.B / 2, -Df, x + pad.B / 2, -Df + pad.h);
        dr.text("S-TEXT", x, -Df - 1.5 * th, pad.mark, { ha: "c", h: th * 0.8 });
      } else if (strap) {
        const e0 = x - strap.sign * strap.a, e1 = e0 + strap.sign * strap.L1;
        dr.rect("S-CONC", Math.min(e0, e1), -Df, Math.max(e0, e1), -Df + strap.h1);
        dr.text("S-TEXT", (e0 + e1) / 2, -Df - 1.5 * th, strap.mark, { ha: "c", h: th * 0.8 });
      } else if (cap) {
        dr.rect("S-CONC", x - cap.Lx / 2, -Df, x + cap.Lx / 2, -Df + cap.h);
        for (const px of [...new Set(cap.piles.map((p) => Math.round(p.x)))]) {
          dr.line("S-CONC", x + px - P.pileDia / 2, -Df, x + px - P.pileDia / 2, -Df - 2500);
          dr.line("S-CONC", x + px + P.pileDia / 2, -Df, x + px + P.pileDia / 2, -Df - 2500);
        }
        dr.text("S-TEXT", x + cap.Lx / 2 + 0.3 * th, -Df + cap.h / 2, cap.mark, { va: "m", h: th * 0.8 });
      }
    }
    if (d.raft) {
      dr.rect("S-CONC", d.raft.x0, -Df, d.raft.x1, -Df + d.raft.h);
      dr.text("S-TEXT", (d.raft.x0 + d.raft.x1) / 2, -Df - 1.5 * th, `RAFT ${d.raft.h} THICK`, { ha: "c", h: th * 0.8 });
    }
    for (const b of d.foundationBeams.filter((q) => q.dir === "X" && q.cols.some((c) => cols.includes(c)))) {
      const xs = b.cols[0].col.x - b.e1;
      dr.rect("S-CONC", xs, -Df, xs + b.L, -Df + b.h);
      dr.text("S-TEXT", xs + b.L / 2, -Df - 1.5 * th, b.mark, { ha: "c", h: th * 0.8 });
    }
    for (const t of d.tieBeams.filter((q) => q.dir === "X" && cols.some((c) => c.col === q.span.a))) dr.rect("S-BEAM", t.span.a.x, -t.h, t.span.b.x, 0);
    for (const w of (_b = (_a = d.lateral) == null ? void 0 : _a.walls) != null ? _b : []) if (w.wall.dir === "X" && Math.abs(w.wall.y - m.ys[j]) < 300) {
      dr.rect("S-SLAB", w.wall.x0, -Df + 300, w.wall.x1, Htop);
      dr.line("S-SLAB", w.wall.x0, -Df + 300, w.wall.x1, Htop);
      dr.line("S-SLAB", w.wall.x0, Htop, w.wall.x1, -Df + 300);
      dr.text("S-TEXT", w.wall.x, Htop + 0.5 * th, w.mark, { ha: "c", h: th * 0.8 });
    }
    for (let f3 = 0; f3 < n3; f3++) dr.dimV(zOf(f3), zOf(f3 + 1), x0 - 2 * th);
    dr.dimV(-Df, 0, x0 - 2 * th);
    dr.dimV(-Df, Htop, x0 - 6 * th);
    cols.slice(1).forEach((c, i) => dr.dimH(cols[i].col.x, c.col.x, -Df - 3.5 * th));
    dr.notes(x1 + 34 * th, Htop, "NOTES", [
      `Section along axis ${axis}, to scale. Storey height ${P.storeyHeights && P.storeyHeights.length ? P.storeyHeights.join(" / ") + " mm, bottom first" : P.storeyHeight + " mm"}; ${n3} suspended floor(s) above the ground floor.`,
      `Slab ${hs} mm${d.flat ? " (flat slab, no beams)" : d.ribbed ? " overall (ribbed)" : ""}. Beam sizes are width x overall depth, including the slab.`,
      `Founding level ${Df} mm below ground floor. Foundation type: ${d.raft ? "raft" : d.pileCaps.length ? "pile caps on bored piles" : d.foundationBeams.some((b) => b.kind === "strip") ? "strip footings" : "pad footings with tie beams"}.`,
      ...d.setback ? [`Setback: above floor ${d.setback.full} the building covers only axes ${d.setback.label}.`] : [],
      ...d.stack ? [`Only the lower block is shown. Above floor ${P.storeys} the building continues for ${d.stack.storeysAbove} storey(s) on the upper layout (sheets U-01 onward).`] : [],
      "Tie beams are shown dashed at ground level. Shear walls are shown crossed.",
      "Column reinforcement by storey: see S-04. Beams: S-03. Foundations: S-06."
    ]);
    dr.frame(P.project, "General arrangement section");
    return dr;
  }

  // src/core/draft/plans.ts
  var PLAN_SCALE_MIN = 0;
  function setPlanScale(min) {
    PLAN_SCALE_MIN = min;
  }
  var scaleOf = (m) => {
    const L = Math.max(m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    return Math.max(PLAN_SCALE_MIN, L <= 2e4 ? 50 : L <= 45e3 ? 100 : 200);
  };
  function drawGrid(dr, m) {
    const th = dr.th, X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1];
    const ext = 6 * th, r = 1.6 * th, o = m.outline && !dr.warp ? m.outline : null;
    const sx0 = o ? Math.min(...o.map((p) => p.x)) : 0, sx1 = o ? Math.max(...o.map((p) => p.x)) : X1, sy0 = o ? Math.min(...o.map((p) => p.y)) : 0, sy1 = o ? Math.max(...o.map((p) => p.y)) : Y1;
    const past = 50, L = sx0 < -past, R = sx1 > X1 + past, B = sy0 < -past, T = sy1 > Y1 + past;
    const bx0 = Math.min(0, sx0), bx1 = Math.max(X1, sx1), by0 = Math.min(0, sy0), by1 = Math.max(Y1, sy1);
    m.xs.forEach((x, i) => {
      dr.line("S-GRID", x, by0 - ext, x, by1 + ext);
      dr.circle("S-GRID", x, by1 + ext + r, r);
      dr.text("S-TEXT", x, by1 + ext + r, m.xLabels[i], { ha: "c", va: "m", h: th * 1.2 });
    });
    m.ys.forEach((y, j) => {
      dr.line("S-GRID", bx0 - ext, y, bx1 + ext, y);
      dr.circle("S-GRID", bx0 - ext - r, y, r);
      dr.text("S-TEXT", bx0 - ext - r, y, m.yLabels[j], { ha: "c", va: "m", h: th * 1.2 });
    });
    const chainX = [...L ? [sx0] : [], ...m.xs, ...R ? [sx1] : []], yb = by0 - ext;
    for (let i = 0; i + 1 < chainX.length; i++) dr.dimH(chainX[i], chainX[i + 1], yb - 2 * th);
    let rowX = 2;
    if (m.xs.length > 2 || L || R) {
      rowX += 3;
      dr.dimH(0, X1, yb - rowX * th);
    }
    if (L || R) {
      rowX += 3;
      dr.dimH(sx0, sx1, yb - rowX * th);
    }
    const chainY = [...B ? [sy0] : [], ...m.ys, ...T ? [sy1] : []], xr = bx1 + ext;
    for (let j = 0; j + 1 < chainY.length; j++) dr.dimV(chainY[j], chainY[j + 1], xr + 3 * th);
    let rowY = 3;
    if (m.ys.length > 2 || B || T) {
      rowY += 3;
      dr.dimV(0, Y1, xr + rowY * th);
    }
    if (B || T) {
      rowY += 3;
      dr.dimV(sy0, sy1, xr + rowY * th);
    }
    if (!dr.warp) dr.sideCut = xr + (rowY + 3) * th;
    return yb - rowX * th;
  }
  var besidePlan = (dr, X1) => {
    var _a;
    return Math.max(X1 + 22 * dr.th, ((_a = dr.sideCut) != null ? _a : -Infinity) + 4 * dr.th);
  };
  function base(dr, m, d, opts) {
    var _a, _b, _c, _d;
    const th = dr.th;
    const dimBottom = drawGrid(dr, m);
    if (opts.walls) for (const w of m.walls) dr.line("A-REF", w.a.x, w.a.y, w.b.x, w.b.y);
    if (m.outline) dr.poly("S-SLAB", m.outline, true);
    for (const o of [...m.openings, ...m.stairs]) {
      const label = m.stairs.includes(o) ? "STAIR (S-07)" : "VOID";
      dr.poly("S-OPEN", o, true);
      const xs = o.map((p) => p.x), ys = o.map((p) => p.y);
      const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      dr.line("S-OPEN", x0, y0, x1, y1);
      dr.line("S-OPEN", x0, y1, x1, y0);
      dr.text("S-TEXT", (x0 + x1) / 2, (y0 + y1) / 2 + th, label, { ha: "c" });
      if (!dr.warp) {
        const ax = (_a = [...m.xs].reverse().find((v) => v <= x0 + 1)) != null ? _a : m.xs[0], ay = (_b = [...m.ys].reverse().find((v) => v <= y0 + 1)) != null ? _b : m.ys[0];
        const yd = y0 + 1.6 * th, xd = x0 + 1.6 * th;
        if (x0 - ax > 50) dr.dimH(ax, x0, yd);
        dr.dimH(x0, x1, yd);
        if (y0 - ay > 50) dr.dimV(ay, y0, xd);
        dr.dimV(y0, y1, xd);
      }
    }
    for (const b of d.beams) {
      const w = b.b / 2, a0 = b.line.spans[0].a, b1 = b.line.spans[b.line.spans.length - 1].b;
      for (const [cant, o, sgn] of [[b.cants[0], a0, -1], [b.cants[1], b1, 1]]) {
        if (!cant) continue;
        if (b.line.dir === "X") for (const s of [-w, w]) dr.line("S-BEAM", o.x, o.y + s, o.x + sgn * cant.L, o.y + s);
        else for (const s of [-w, w]) dr.line("S-BEAM", o.x + s, o.y, o.x + s, o.y + sgn * cant.L);
      }
    }
    for (const b of d.beams) b.line.spans.forEach((s, i) => {
      const w = b.b / 2, label = i === 0 ? `${b.mark} ${b.b}x${b.h}` : b.mark;
      if (b.line.dir === "X") {
        dr.line("S-BEAM", s.a.x, s.a.y - w, s.b.x, s.b.y - w);
        dr.line("S-BEAM", s.a.x, s.a.y + w, s.b.x, s.b.y + w);
        if (opts.beamLabels) dr.text("S-TEXT", (s.a.x + s.b.x) / 2, s.a.y + w + 0.3 * th, label, { ha: "c" });
      } else {
        dr.line("S-BEAM", s.a.x - w, s.a.y, s.b.x - w, s.b.y);
        dr.line("S-BEAM", s.a.x + w, s.a.y, s.b.x + w, s.b.y);
        if (opts.beamLabels) dr.text("S-TEXT", s.a.x - w - 0.3 * th, (s.a.y + s.b.y) / 2, label, { ha: "c", rot: 90 });
      }
    });
    for (const w of (_d = (_c = d.lateral) == null ? void 0 : _c.walls) != null ? _d : []) {
      dr.solidRect("S-COLS", w.wall.x0, w.wall.y0, w.wall.x1, w.wall.y1, w.wall.angle);
      if (opts.colMarks) dr.text("S-TEXT", w.wall.x, w.wall.y + (w.wall.dir === "X" ? -w.wall.tw / 2 - 1.3 * th : 0), w.mark, { ha: "c", h: th * 0.9, ...w.wall.dir === "Y" ? { rot: 90, va: "t" } : {} });
    }
    if (!dr.warp) for (const c of d.cantilevers) {
      const k = c.cant, horiz = k.side === "b" || k.side === "t", sgn = k.side === "l" || k.side === "b" ? -1 : 1, at = horiz ? k.y0 : k.x0;
      if (horiz) {
        const x = k.x0 + Math.min(0.85 * (k.x1 - k.x0), Math.max(0.15 * (k.x1 - k.x0), 600));
        dr.dimV(Math.min(at, at + sgn * k.Lc), Math.max(at, at + sgn * k.Lc), x);
      } else {
        const y = k.y0 + Math.min(0.85 * (k.y1 - k.y0), Math.max(0.15 * (k.y1 - k.y0), 600));
        dr.dimH(Math.min(at, at + sgn * k.Lc), Math.max(at, at + sgn * k.Lc), y);
      }
    }
    for (const c of d.columns) {
      const { cx, cy } = c.col, hb = c.b / 2, hh = c.h / 2;
      if (!dr.warp && Math.abs(cx - c.col.x) > 25) dr.dimH(Math.min(cx, c.col.x), Math.max(cx, c.col.x), cy + hh + 1.4 * th);
      if (!dr.warp && Math.abs(cy - c.col.y) > 25) dr.dimV(Math.min(cy, c.col.y), Math.max(cy, c.col.y), cx + hb + 1.4 * th);
      dr.solidRect("S-COLS", cx - hb, cy - hh, cx + hb, cy + hh);
      dr.rect("S-COLS", cx - hb, cy - hh, cx + hb, cy + hh);
      if (opts.colMarks) dr.text("S-TEXT", cx + hb + 0.3 * th, cy - hh - 1.2 * th, c.mark, { h: th * 0.9 });
    }
    return dimBottom;
  }
  function framingPlan(m, d, roof = false) {
    const dr = roof ? new Drawing("S-13", d.stack ? `FLOOR ${d.params.storeys} FRAMING PLAN (UNDER THE UPPER LAYOUT)` : "ROOF FRAMING PLAN", scaleOf(m)) : new Drawing("S-01", "FLOOR FRAMING PLAN", scaleOf(m)), th = dr.th;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    const yt = Math.min(-17.5 * th, base(dr, m, d, { walls: true, beamLabels: true, colMarks: true }) - 5 * th);
    dr.viewTitle(m.xs[m.xs.length - 1] / 2, yt, `${roof && !d.stack ? "ROOF" : "FLOOR"} BEAM LAYOUT`, `SLAB DEPTH = ${d.slab.h}mm`);
    for (const p of d.slab.panels) {
      const cx = (p.panel.x0 + p.panel.x1) / 2, cy = (p.panel.y0 + p.panel.y1) / 2;
      dr.text("S-TEXT", cx, cy + 0.3 * th, p.mark, { ha: "c", h: th * 1.4 });
      const narrow = p.panel.x1 - p.panel.x0 < 3500;
      dr.text("S-TEXT", cx, cy - 1.4 * th, narrow ? `h=${d.slab.h}` : `h = ${d.slab.h}  (${p.type})`, { ha: "c", h: th * 0.9 });
    }
    if (d.ribbed) for (const r of d.ribbed.ribs) {
      const cx = (r.panel.x0 + r.panel.x1) / 2, cy = (r.panel.y0 + r.panel.y1) / 2, a = 0.3 * r.span, t = th * 0.5;
      dr.text("S-TEXT", cx, cy + 1.2 * th, r.mark, { ha: "c", h: th * 1.4 });
      dr.text("S-TEXT", cx, cy - 2.6 * th, `${d.ribbed.waffle ? "waffle" : "ribbed"} ${d.ribbed.topping}+${d.ribbed.hb}`, { ha: "c", h: th * 0.85 });
      if (r.dir === "X") dr.poly("S-TEXT", [{ x: cx - a + t, y: cy + t }, { x: cx - a, y: cy }, { x: cx - a + t, y: cy - t }, { x: cx - a, y: cy }, { x: cx + a, y: cy }, { x: cx + a - t, y: cy + t }, { x: cx + a, y: cy }, { x: cx + a - t, y: cy - t }]);
      else dr.poly("S-TEXT", [{ x: cx - t, y: cy - a + t }, { x: cx, y: cy - a }, { x: cx + t, y: cy - a + t }, { x: cx, y: cy - a }, { x: cx, y: cy + a }, { x: cx - t, y: cy + a - t }, { x: cx, y: cy + a }, { x: cx + t, y: cy + a - t }]);
    }
    if (d.precast) for (const p of d.precast.panels) dr.text("S-TEXT", (p.panel.x0 + p.panel.x1) / 2, (p.panel.y0 + p.panel.y1) / 2, `${p.mark}  HC${d.precast.depth}+${d.precast.topping}`, { ha: "c", va: "m", h: th * 0.9 });
    if (d.flat) {
      for (const p of m.panels) dr.text("S-TEXT", (p.x0 + p.x1) / 2, (p.y0 + p.y1) / 2, `FLAT SLAB h=${d.flat.h}`, { ha: "c", va: "m", h: th * 0.9 });
      if (d.flat.drop) for (const c of d.columns) dr.rect("S-BEAM", c.col.x - d.flat.drop.size / 2, c.col.y - d.flat.drop.size / 2, c.col.x + d.flat.drop.size / 2, c.col.y + d.flat.drop.size / 2);
    }
    for (const c of d.cantilevers) {
      const { x, y, horiz } = cantCentre(c.cant);
      dr.text("S-TEXT", x, y, `${c.mark} h=${c.h}`, { ha: "c", va: "m", h: th * 0.9, ...horiz ? {} : { rot: 90 } });
    }
    for (const c of d.cornerBalconies) {
      const k = c.corner, cx = k.x + k.sx * k.ax / 2, cy = k.y + k.sy * k.ay / 2;
      dr.text("S-TEXT", cx, cy + 0.6 * th, c.mark, { ha: "c", va: "m", h: th * 0.9 });
      dr.text("S-TEXT", cx, cy - 0.8 * th, `T \xD8${c.top.dia} c/c ${c.top.spacing} B.W.`, { ha: "c", va: "m", h: th * 0.6 });
    }
    if (roof && d.stack) {
      for (const pl of d.stack.planted) if (pl.on !== "column") {
        dr.rect("S-REBAR", pl.x - pl.b / 2, pl.y - pl.h / 2, pl.x + pl.b / 2, pl.y + pl.h / 2);
        dr.line("S-REBAR", pl.x - pl.b / 2, pl.y - pl.h / 2, pl.x + pl.b / 2, pl.y + pl.h / 2);
        dr.text("S-TEXT", pl.x + pl.b / 2 + 0.3 * th, pl.y + pl.h / 2 + 0.3 * th, `UC ${pl.label}${pl.beam ? ` ON ${pl.beam}` : ""}`, { h: th * 0.75 });
      }
    }
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1], P = d.params;
    if (d.setback) {
      const sb = d.setback;
      dr.rect("S-SITE", sb.x0 - 350, sb.y0 - 350, sb.x1 + 350, sb.y1 + 350);
      dr.text("S-TEXT", sb.x0 + 300, sb.y1 + 950, `FLOORS ABOVE STOREY ${sb.full}: INSIDE THIS LINE ONLY`, { h: th * 0.85 });
    }
    dr.notes(besidePlan(dr, X1), Y1, "NOTES", [
      "All dimensions in millimetres.",
      ...d.setback ? [`Setback: floors 1 to ${d.setback.full} are as drawn. The floors above cover only axes ${d.setback.label}; columns outside stop at floor ${d.setback.full}, whose slab there is a roof terrace (falls, waterproofing, parapet).`] : [],
      d.flat ? `Flat slab ${d.flat.h} mm thick, no beams.${d.flat.drop ? ` Dashed squares are drop panels, ${d.flat.drop.h} mm deep overall.` : ""}` : d.ribbed ? `Ribbed slab, total depth ${d.ribbed.h} mm; arrows show the direction the ribs span. Beam sizes are width x overall depth.` : `Slab thickness ${d.slab.h} mm throughout. Beam sizes are width x overall depth.`,
      d.flat ? "Columns shown solid." : "Beams are shown dashed (below slab). Columns shown solid.",
      `Typical floor of ${P.storeys} suspended floor(s); storey height ${P.storeyHeights && P.storeyHeights.length ? P.storeyHeights.join(" / ") + " mm, bottom first" : P.storeyHeight + " mm"}.`,
      `Loads: finishes ${P.finishes} + partitions ${P.partitions} kN/m2 dead, ${P.qk} kN/m2 imposed.`,
      `Wall load on beams: ${P.wallLoadExt} kN/m (perimeter), ${P.wallLoadInt} kN/m (interior).`,
      ...d.cornerBalconies.length ? [`Corner balconies ${d.cornerBalconies.map((c) => c.mark).join(", ")}: top bars both ways (B.W.) as shown, run 1.5 x the projection into the balconies beside them; the end strip of each of those balconies (${Math.round(Math.max(...d.cantilevers.map((c) => {
        var _a, _b;
        return (_b = (_a = c.corner) == null ? void 0 : _a.width) != null ? _b : 0;
      })))} mm wide) takes the same top bars; add 3\xD812 diagonal top bars over the corner column; bottom mat as the balconies.`] : [],
      ...roof && d.stack ? [`This floor carries the upper layout (${d.stack.storeysAbove} more storey(s)): see sheets U-01 onward. Red crossed squares are columns of the upper layout that stand on beams; those beams are transfer beams (${d.stack.transfers.map((t) => t.mark).join(", ") || "none"}), detailed on S-03 and used at this floor only.`, "Upper columns that stand over a column of this layout continue from it: cast starter bars to suit the upper column schedule (U-04)."] : [],
      ...roof && !d.stack ? [
        `ROOF: finishes ${P.roofFinishes} kN/m2 (screed to falls and waterproofing) and imposed load ${P.roofQk} kN/m2 replace the floor values.`,
        "Members and reinforcement as the typical floor unless the schedules say otherwise; top-storey columns as S-04.",
        "Form a 150 x 150 concrete upstand at the slab edge under the parapet; fall the screed 1:80 to outlets. No stair above this level."
      ] : [],
      "See S-02 slab reinforcement, S-03 beams, S-04 columns, S-05 notes and quantities, S-06 foundations, S-07 stairs, S-08 shear walls; the bar bending schedule is a separate document."
    ]);
    dr.frame(P.project, "Structural drafting generated from the architectural layout");
    return dr;
  }
  function slabPlan(m, d) {
    var _a, _b;
    const dr = new Drawing("S-02", "SLAB REINFORCEMENT PLAN", scaleOf(m)), th = dr.th, t = th * 0.9, tick = th * 0.7;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    const yt = Math.min(-17.5 * th, base(dr, m, d, { walls: false, beamLabels: false, colMarks: false }) - 5 * th);
    dr.viewTitle(m.xs[m.xs.length - 1] / 2, yt, "SLAB REINFORCEMENT LAYOUT", `SLAB DEPTH = ${d.slab.h}mm`);
    const r50 = (v) => Math.ceil(v / 50) * 50, P0 = d.params;
    const lab = (b, layer, L) => `\xD8${b.dia} c/c ${b.spacing} ${layer}${L ? " L=" + r50(L) : ""}`;
    for (const p of d.slab.panels) {
      const { x0, y0, x1, y1 } = p.panel;
      dr.text("S-TEXT", x0 + 0.6 * (x1 - x0), y0 + 0.56 * (y1 - y0), p.mark, { ha: "c", h: th * 1.3 });
    }
    for (const r of bottomRuns(d.slab)) {
      const e = 150, at = r.c0 + 0.42 * (r.c1 - r.c0), a0 = r.a0 + e, a1 = r.a1 - e;
      const big = r.panels.reduce((u, v) => (r.dir === "X" ? v.panel.x1 - v.panel.x0 : v.panel.y1 - v.panel.y0) > (r.dir === "X" ? u.panel.x1 - u.panel.x0 : u.panel.y1 - u.panel.y0) ? v : u).panel;
      const [p0, p1] = r.dir === "X" ? [big.x0, big.x1] : [big.y0, big.y1], room = p1 - p0 > 34 * t;
      const txt = `\xD8${r.bar.dia} c/c ${r.bar.spacing} ${r.layer}` + (room ? " L=" + r.pieces.join(" + ") : "");
      if (r.dir === "X") {
        dr.line("S-REBAR-B", a0, at, a1, at);
        for (const x of [a0, a1]) dr.line("S-REBAR-B", x - 0.5 * tick, at - 0.5 * tick, x + 0.5 * tick, at + 0.5 * tick);
        dr.text("S-TEXT", p0 + (room ? 0.66 : 0.71) * (p1 - p0), at + 0.3 * th, txt, { ha: "c", h: t });
      } else {
        dr.line("S-REBAR-B", at, a0, at, a1);
        for (const y of [a0, a1]) dr.line("S-REBAR-B", at - 0.5 * tick, y - 0.5 * tick, at + 0.5 * tick, y + 0.5 * tick);
        dr.text("S-TEXT", at - 0.3 * th, p0 + (room ? 0.66 : 0.71) * (p1 - p0), txt, { ha: "c", rot: 90, h: t });
      }
    }
    for (const e of d.slab.edges) {
      if (e.cant) continue;
      if (e.orient === "V") {
        const y = e.y0 + 0.86 * (e.y1 - e.y0), xa = e.x0 - (e.extNeg || 100), xb = e.x0 + (e.extPos || 100);
        dr.poly("S-REBAR-T", [{ x: xa, y: y - tick }, { x: xa, y }, { x: xb, y }, { x: xb, y: y - tick }]);
        dr.text("S-TEXT", (xa + xb) / 2, y + 0.3 * th, lab(e.bar, "T1"), { ha: "c", h: t });
      } else {
        const x = e.x0 + 0.62 * (e.x1 - e.x0), ya = e.y0 - (e.extNeg || 100), yb = e.y0 + (e.extPos || 100);
        dr.poly("S-REBAR-T", [{ x: x + tick, y: ya }, { x, y: ya }, { x, y: yb }, { x: x + tick, y: yb }]);
        dr.text("S-TEXT", x - 0.3 * th, (ya + yb) / 2, lab(e.bar, "T1"), { ha: "c", rot: 90, h: t });
      }
    }
    for (const c of d.cantilevers) {
      const k = c.cant, horiz = k.side === "b" || k.side === "t", out = k.side === "l" || k.side === "b" ? -1 : 1;
      const at = horiz ? k.y0 : k.x0, s0 = horiz ? k.x0 : k.y0, s1 = horiz ? k.x1 : k.y1;
      const tip = at + out * (k.Lc - 50), inner = at - out * c.anchor, pos = s0 + (out < 0 ? 0.76 : 0.24) * (s1 - s0), mid = at + out * 0.5 * k.Lc;
      const L = r50(k.Lc - 50 + c.anchor + 2 * (c.h - 2 * P0.coverSlab)), main = `${c.mark} \xD8${c.top.dia} c/c ${c.top.spacing} T1 L=${L}`, dist = `\xD8${c.dist.dia} c/c ${c.dist.spacing} T2`;
      if (horiz) {
        dr.poly("S-REBAR-T", [{ x: pos + tick, y: inner }, { x: pos, y: inner }, { x: pos, y: tip }, { x: pos + tick, y: tip }, { x: pos + tick, y: tip - out * 1.6 * tick }]);
        dr.text("S-TEXT", pos - 0.3 * th, (tip + inner) / 2, main, { ha: "c", rot: 90, h: t });
        dr.poly("S-REBAR-T", [{ x: s0 + 150, y: mid - tick }, { x: s0 + 150, y: mid }, { x: s1 - 150, y: mid }, { x: s1 - 150, y: mid - tick }]);
        dr.text("S-TEXT", s0 + (out < 0 ? 0.3 : 0.78) * (s1 - s0), mid + 0.3 * th, dist, { ha: "c", h: t * 0.9 });
      } else {
        dr.poly("S-REBAR-T", [{ x: inner, y: pos - tick }, { x: inner, y: pos }, { x: tip, y: pos }, { x: tip, y: pos - tick }, { x: tip - out * 1.6 * tick, y: pos - tick }]);
        dr.text("S-TEXT", (tip + inner) / 2, pos + 0.3 * th, main, { ha: "c", h: t });
        dr.poly("S-REBAR-T", [{ x: mid + tick, y: s0 + 150 }, { x: mid, y: s0 + 150 }, { x: mid, y: s1 - 150 }, { x: mid + tick, y: s1 - 150 }]);
        dr.text("S-TEXT", mid - 0.3 * th, s0 + (out < 0 ? 0.3 : 0.78) * (s1 - s0), dist, { ha: "c", rot: 90, h: t * 0.9 });
      }
    }
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1], P = d.params;
    const hNotes = dr.notes(besidePlan(dr, X1), Y1, "NOTES", [
      `Slab thickness ${d.slab.h} mm. Nominal cover ${P.coverSlab} mm.`,
      "B1 = bottom outer layer (short span), B2 = bottom second layer. Bottom bars are drawn dashed, top bars full.",
      "A bottom bar drawn through several panels is one bar, from stop mark to stop mark: it is not cut or lapped at the beams it crosses. L = cutting length in mm, as in the bar schedule; where two lengths are given the bar is lapped over a support.",
      "Bottom bars run 10 diameters past the centre line of their end supports; at least half of them reach every support (ES EN 1992-1-1 9.3.1.2).",
      "Over a continuous edge every second T1 bar stops at 0.15 x span from the beam centre line; the others run to the length drawn (ES EN 1992-1-1 9.3.1.1 (3), 9.3.1.2).",
      "T1 = top bars over the beams, ends turned down. They extend 0.3 x span into each panel from the beam centre line at continuous edges and 0.2 x span at slab edges (drawn to scale). There are no top bars where no beam runs.",
      ...d.cantilevers.length ? ["Cantilever slabs (CS): the T1 bars are the main steel, hooked down at the free edge and carried into the back span by the length drawn; T2 = distribution bars under them, along the edge; bottom mat as on the section. Keep the top bars up on chairs; do not strike props before 28 days."] : [],
      "Each bar symbol represents bars at the stated spacing over the whole panel or edge.",
      "Provide \xD88 c/c 250 distribution bars under all top bars.",
      ...m.skewFactor ? [`SKEWED GRID: the bar areas shown already include ${Math.round((m.skewFactor - 1) * 100)} % for bars not being square to their supports.`, "At the two obtuse corners of every panel add bars across the corner (at right angles to the line that halves it), top and bottom, at the size and spacing of the short-span bars, over 0.2 x the short span each way.", "At the acute corners anchor all slab bars fully into the beams to hold the corner down."] : [],
      "Provide torsion steel at external corners: top and bottom mats, 0.75 of span steel, over 0.2 x short span.",
      "Trim openings with 2\xD812 each face, extended one lap length beyond the opening.",
      `Design ultimate load ${d.slab.n.toFixed(2)} kN/m2 (1.35 x ${d.slab.gk.toFixed(2)} + 1.5 x ${d.slab.qk.toFixed(2)}).`
    ]);
    const seen = /* @__PURE__ */ new Set();
    let sx = besidePlan(dr, X1), yTop = Y1 - hNotes - 14 * th, inCol = 0;
    for (const c of d.cantilevers) {
      if (seen.has(c.mark)) continue;
      seen.add(c.mark);
      const k = dr.scale / 25, Lc = c.cant.Lc * k, hc = c.h * k, hs = d.slab.h * k, bw = P.beamWidth * k, cov = P.coverSlab * k;
      const hb = ((_b = (_a = d.beams.find((b) => c.cant.beams.some((o) => b.line.spans.includes(o.span)))) == null ? void 0 : _a.h) != null ? _b : d.flat ? d.slab.h : 400) * k, back = 1100 * k;
      const xb = sx + Lc + bw / 2, y0 = yTop;
      dr.poly("S-CONC", [{ x: xb + bw / 2 + back, y: y0 }, { x: sx, y: y0 }, { x: sx, y: y0 - hc }, { x: xb - bw / 2, y: y0 - hc }, { x: xb - bw / 2, y: y0 - hb }, { x: xb + bw / 2, y: y0 - hb }, { x: xb + bw / 2, y: y0 - hs }, { x: xb + bw / 2 + back, y: y0 - hs }]);
      dr.rect("S-CONC", sx, y0, sx + 150 * k, y0 + 300 * k);
      dr.text("S-TEXT", sx + 180 * k, y0 + 200 * k, "parapet", { h: th * 0.8 });
      const yt2 = y0 - cov - 5 * k;
      dr.poly("S-REBAR", [{ x: sx + cov, y: y0 - hc + cov }, { x: sx + cov, y: yt2 }, { x: xb + bw / 2 + back, y: yt2 }]);
      for (let x = sx + cov + 60 * k; x < xb - bw / 2; x += c.dist.spacing * k) dr.circle("S-REBAR", x, yt2 - 9 * k, 4 * k, true);
      dr.line("S-REBAR", sx + cov + 20 * k, y0 - hc + cov + 5 * k, xb, y0 - hc + cov + 5 * k);
      dr.line("S-TEXT", sx + Lc / 2, yt2, sx + Lc / 2 + 2 * th, y0 + 3.4 * th);
      dr.text("S-TEXT", sx + Lc / 2 + 2.3 * th, y0 + 3.4 * th, `\xD8${c.top.dia} c/c ${c.top.spacing} TOP, ${c.anchor} into the back span`, { va: "m" });
      dr.text("S-TEXT", sx, y0 - hb - 1.6 * th, `\xD8${c.dist.dia} c/c ${c.dist.spacing} distribution (top); \xD8${c.bottom.dia} c/c ${c.bottom.spacing} bottom, both ways`, { h: th * 0.8 });
      dr.dimH(sx, xb, y0 - hb - 4.5 * th, String(c.cant.Lc));
      dr.dimV(y0 - hc, y0, sx - 2 * th, String(c.h));
      dr.text("S-TEXT", sx, y0 - hb - 8 * th, `CANTILEVER SLAB ${c.mark} (1:25)  M = ${c.M.toFixed(1)} kNm/m`, { h: th * 1.1 });
      if (++inCol < 3) yTop -= 300 * k + hb + 18 * th;
      else {
        inCol = 0;
        yTop = Y1 - hNotes - 14 * th;
        sx += Lc + bw + back + 30 * th;
      }
    }
    dr.frame(P.project, "Slab designed to ES EN 1992-1-1:2015");
    return dr;
  }
  function cantCentre(c) {
    const horiz = c.side === "b" || c.side === "t", sgn = c.side === "l" || c.side === "b" ? -1 : 1;
    return { horiz, x: (c.x0 + c.x1) / 2 + (horiz ? 0 : sgn * c.Lc / 2), y: (c.y0 + c.y1) / 2 + (horiz ? sgn * c.Lc / 2 : 0) };
  }
  function recognisedLayout(m, d) {
    const dr = new Drawing("S-00", "LAYOUT AS RECOGNISED", scaleOf(m)), th = dr.th;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    drawGrid(dr, m);
    for (const w of m.walls) dr.line("A-REF", w.a.x, w.a.y, w.b.x, w.b.y);
    if (m.outline) dr.poly("S-SLAB", m.outline, true);
    for (const o of m.openings) dr.poly("S-OPEN", o, true);
    for (const o of m.stairs) {
      dr.poly("S-LINK", o, true);
      dr.text("S-TEXT", (Math.min(...o.map((p) => p.x)) + Math.max(...o.map((p) => p.x))) / 2, (Math.min(...o.map((p) => p.y)) + Math.max(...o.map((p) => p.y))) / 2, "STAIR", { ha: "c", va: "m", h: th * 0.8 });
    }
    for (const c of m.columns) {
      dr.rect("S-COLS", c.cx - c.b / 2, c.cy - c.h / 2, c.cx + c.b / 2, c.cy + c.h / 2);
      if (c.added) dr.circle("S-SITE", c.cx, c.cy, Math.max(c.b, c.h) * 0.75 + 1.2 * th);
    }
    for (const w of m.shearWalls) dr.solidRect("S-COLS", w.x0, w.y0, w.x1, w.y1, w.angle);
    for (const c of m.cantilevers) dr.text("S-TEXT", (c.x0 + c.x1) / 2, (c.y0 + c.y1) / 2 + (c.side === "b" ? -c.Lc / 2 : c.side === "t" ? c.Lc / 2 : 0), `balcony ${c.Lc}`, { ha: "c", va: "m", h: th * 0.8 });
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1], clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    for (const sg of d.boundary) dr.line("S-SITE", clip(sg.a.x, -8 * th, X1 + 8 * th), clip(sg.a.y, -8 * th, Y1 + 8 * th), clip(sg.b.x, -8 * th, X1 + 8 * th), clip(sg.b.y, -8 * th, Y1 + 8 * th));
    dr.notes(besidePlan(dr, X1), Y1, "WHAT WAS READ FROM THE LAYOUT", [
      `Grid: ${m.xs.length} axes across (1 to ${m.xs.length}) and ${m.ys.length} up (A to ${m.yLabels[m.yLabels.length - 1]}).`,
      `Columns: ${m.columns.length} (outlined), sizes ${[...new Set(m.columns.map((c) => `${Math.round(c.b)}x${Math.round(c.h)}`))].join(", ")}.`,
      ...m.columns.some((c) => c.added) ? [`${m.columns.filter((c) => c.added).length} of them (ringed) are not in the architectural plan: they were added where walls meet at a corner of the slab, or to keep beams to about 6 m. Confirm them with the architect.`] : [],
      `Slab edge: ${m.outline ? "found (blue)" : "NOT found: every bay with four columns is taken as slab"}. Slab bays: ${m.panels.length}.`,
      `Stair wells: ${m.stairs.length} (yellow). Other voids: ${m.openings.length}. Balconies beyond the outer axes: ${m.cantilevers.length}.`,
      `Masonry wall lines: ${m.walls.length} (grey)${m.walls.length ? "" : ": none found, so a wall load is put on every beam"}. RC shear walls: ${m.shearWalls.length} (solid).`,
      `Property line segments: ${d.boundary.length} (red). Retaining wall lines: ${m.retaining.length}. Water tanks: ${m.tanks.length}.`,
      "If any of these is wrong, correct the layer assignment in the side panel (or the drawing) and generate again.",
      "Only grids parallel to X and Y are read; skewed or curved axes are ignored."
    ]);
    dr.frame(d.params.project, "Check this sheet first: everything else follows from it");
    return dr;
  }

  // src/core/draft/foundation.ts
  function foundationPlan(m, d) {
    var _a, _b, _c, _d, _e, _f, _g, _h;
    const dr = new Drawing("S-06", "FOUNDATION PLAN AND FOOTING DETAILS", 100), th = dr.th, P = d.params;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    drawGrid(dr, m);
    for (const t of d.tieBeams) {
      const { a, b } = t.span, w = t.b / 2, first = d.tieBeams.find((o) => o.mark === t.mark && o.dir === t.dir) === t;
      if (t.dir === "X") {
        dr.line("S-BEAM", a.x, a.y - w, b.x, b.y - w);
        dr.line("S-BEAM", a.x, a.y + w, b.x, b.y + w);
        dr.text("S-TEXT", (a.x + b.x) / 2, a.y + w + 0.3 * th, first ? `${t.mark} ${t.b}x${t.h}` : t.mark, { ha: "c", h: th * 0.8 });
      } else {
        dr.line("S-BEAM", a.x - w, a.y, b.x - w, b.y);
        dr.line("S-BEAM", a.x + w, a.y, b.x + w, b.y);
        dr.text("S-TEXT", a.x - w - 0.3 * th, (a.y + b.y) / 2, first ? `${t.mark} ${t.b}x${t.h}` : t.mark, { ha: "c", rot: 90, h: th * 0.8 });
      }
    }
    for (const w of (_b = (_a = d.lateral) == null ? void 0 : _a.walls) != null ? _b : []) {
      dr.solidRect("S-COLS", w.wall.x0, w.wall.y0, w.wall.x1, w.wall.y1, w.wall.angle);
    }
    for (const w of d.wallFootings.filter((x) => x.feasible)) {
      const ww = w.wall.wall, [lx, ly] = ww.dir === "X" ? [w.L, w.B] : [w.B, w.L];
      dr.rect("S-CONC", ww.x - lx / 2, ww.y - ly / 2, ww.x + lx / 2, ww.y + ly / 2);
      dr.text("S-TEXT", ww.x - lx / 2 + 0.3 * th, ww.y + ly / 2 - 0.3 * th, w.mark, { va: "t", h: th * 1.1 });
    }
    const rectAlong = (b) => {
      const o = b.cols[0].col;
      return b.dir === "X" ? [o.x - b.e1, o.y - b.B / 2, o.x - b.e1 + b.L, o.y + b.B / 2] : [o.x - b.B / 2, o.y - b.e1, o.x + b.B / 2, o.y - b.e1 + b.L];
    };
    const gx0 = -8 * th, gx1 = m.xs[m.xs.length - 1] + 8 * th, gy0 = -8 * th, gy1 = m.ys[m.ys.length - 1] + 8 * th, clip = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    d.boundary.forEach((sg, i) => {
      dr.line("S-SITE", clip(sg.a.x, gx0, gx1), clip(sg.a.y, gy0, gy1), clip(sg.b.x, gx0, gx1), clip(sg.b.y, gy0, gy1));
      if (!i) dr.text("S-TEXT", clip(sg.a.x, gx0, gx1) - 0.4 * th, clip((sg.a.y + sg.b.y) / 2, gy0, gy1), "PROPERTY LINE", { ha: "c", rot: 90, h: th * 0.8 });
    });
    for (const sf of d.straps) {
      const c2 = sf.ext.col, X = sf.dir === "X", edge = (X ? c2.cx : c2.cy) - sf.sign * sf.a, far = edge + sf.sign * sf.L1;
      const [x0, x1, y0, y1] = X ? [Math.min(edge, far), Math.max(edge, far), c2.cy - sf.W1 / 2, c2.cy + sf.W1 / 2] : [c2.cx - sf.W1 / 2, c2.cx + sf.W1 / 2, Math.min(edge, far), Math.max(edge, far)];
      dr.rect("S-CONC", x0, y0, x1, y1);
      dr.text("S-TEXT", x0 + 0.2 * th, y1 + 0.2 * th, sf.mark, { h: th * 0.9 });
      if (sf.strap && sf.inner) {
        const w = sf.strap.b / 2, o = sf.inner.col;
        if (X) {
          dr.line("S-CONC", c2.cx, c2.cy - w, o.cx, o.cy - w);
          dr.line("S-CONC", c2.cx, c2.cy + w, o.cx, o.cy + w);
        } else {
          dr.line("S-CONC", c2.cx - w, c2.cy, o.cx - w, o.cy);
          dr.line("S-CONC", c2.cx + w, c2.cy, o.cx + w, o.cy);
        }
      }
      dr.solidRect("S-COLS", c2.cx - sf.ext.b / 2, c2.cy - sf.ext.h / 2, c2.cx + sf.ext.b / 2, c2.cy + sf.ext.h / 2);
    }
    for (const b of d.foundationBeams) {
      const [x0, y0, x1, y1] = rectAlong(b);
      dr.rect("S-CONC", x0, y0, x1, y1);
      dr.text("S-TEXT", x0 + 0.3 * th, y1 - 0.3 * th, b.mark, { va: "t", h: th * 1.1 });
      for (const c2 of b.cols) dr.solidRect("S-COLS", c2.col.cx - c2.b / 2, c2.col.cy - c2.h / 2, c2.col.cx + c2.b / 2, c2.col.cy + c2.h / 2);
    }
    for (const pc of d.pileCaps) {
      const { cx, cy } = pc.col.col;
      dr.rect("S-CONC", cx - pc.Lx / 2, cy - pc.Ly / 2, cx + pc.Lx / 2, cy + pc.Ly / 2);
      for (const q of pc.piles) dr.circle("S-OPEN", cx + q.x, cy + q.y, P.pileDia / 2);
      dr.solidRect("S-COLS", cx - pc.col.b / 2, cy - pc.col.h / 2, cx + pc.col.b / 2, cy + pc.col.h / 2);
      dr.text("S-TEXT", cx - pc.Lx / 2 + 0.2 * th, cy + pc.Ly / 2 + 0.2 * th, pc.mark, { h: th * 0.9 });
    }
    for (const f4 of d.footings) {
      const { cx, cy } = f4.col.col, hb = f4.B / 2, hy = f4.By / 2;
      dr.rect("S-CONC", cx - hb, cy - hy, cx + hb, cy + hy);
      dr.solidRect("S-COLS", cx - f4.col.b / 2, cy - f4.col.h / 2, cx + f4.col.b / 2, cy + f4.col.h / 2);
      dr.text("S-TEXT", cx - hb + 0.3 * th, cy + hy - 0.3 * th, f4.mark, { va: "t", h: th * 1.1 });
      dr.text("S-TEXT", cx + hb - 0.3 * th, cy - hy + 0.3 * th, f4.col.mark, { ha: "r", h: th * 0.8 });
    }
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1], k = 2.5;
    const xt = besidePlan(dr, X1), f3 = d.footingTypes.length ? d.footingTypes[d.footingTypes.length - 1].design : null, c = (_c = f3 == null ? void 0 : f3.col) != null ? _c : d.columns[d.columns.length - 1];
    let yt = Y1, H = 0;
    if (f3) {
      const cov = P.coverFooting * k;
      const B = f3.B * k, h = f3.h * k, Df = P.foundationDepth * k, cb = c.b * k, x0 = xt + 12 * th + B / 2, yg = Y1 - 6 * th, yb = yg - Df;
      dr.line("S-GRID", x0 - B / 2 - 6 * th, yg, x0 - cb / 2, yg);
      dr.line("S-GRID", x0 + cb / 2, yg, x0 + B / 2 + 6 * th, yg);
      dr.text("S-TEXT", x0 - B / 2 - 6 * th, yg + 0.3 * th, "GROUND LEVEL", { h: th * 0.8 });
      dr.poly("S-CONC", [
        { x: x0 - cb / 2, y: yg + 300 * k },
        { x: x0 - cb / 2, y: yb + h },
        { x: x0 - B / 2, y: yb + h },
        { x: x0 - B / 2, y: yb },
        { x: x0 + B / 2, y: yb },
        { x: x0 + B / 2, y: yb + h },
        { x: x0 + cb / 2, y: yb + h },
        { x: x0 + cb / 2, y: yg + 300 * k }
      ]);
      dr.rect("S-OPEN", x0 - B / 2 - 100 * k, yb - 50 * k, x0 + B / 2 + 100 * k, yb);
      dr.text("S-TEXT", x0 + B / 2 + 100 * k + th, yb - 25 * k, "50 LEAN CONCRETE", { va: "m", h: th * 0.8 });
      const ym = yb + cov + f3.bar.dia / 2 * k, up = 12 * f3.bar.dia * k;
      dr.poly("S-REBAR", [{ x: x0 - B / 2 + cov, y: ym + up }, { x: x0 - B / 2 + cov, y: ym }, { x: x0 + B / 2 - cov, y: ym }, { x: x0 + B / 2 - cov, y: ym + up }]);
      for (let x = x0 - B / 2 + cov + f3.bar.dia * k; x <= x0 + B / 2 - cov - f3.bar.dia * k + 1; x += f3.bar.spacing * k) dr.circle("S-REBAR", x, ym + f3.bar.dia * k, f3.bar.dia / 2 * k, true);
      dr.line("S-TEXT", x0 + B / 4, ym, x0 + B / 2 + 4 * th, ym + 3 * th);
      dr.text("S-TEXT", x0 + B / 2 + 4.3 * th, ym + 3 * th, `\xD8${f3.bar.dia} c/c ${f3.bar.spacing} BOTTOM, EACH WAY`, { va: "m" });
      dr.text("S-TEXT", x0 + B / 2 + 4.3 * th, ym + 1.4 * th, `ends turned up 12 dia`, { va: "m", h: th * 0.8 });
      const xi = cb / 2 - (P.coverCol + c.linkDia + c.dia / 2) * k, ys = ym + 2 * f3.bar.dia * k, foot = 300 * k;
      for (const sx of [-1, 1]) dr.poly("S-REBAR", [{ x: x0 + sx * (xi + foot), y: ys }, { x: x0 + sx * xi, y: ys }, { x: x0 + sx * xi, y: yg + 300 * k }]);
      for (let y = yb + h - 250 * k; y < yg + 300 * k; y += (y < yb + h ? 250 : c.sCrit) * k) dr.line("S-LINK", x0 - cb / 2 + P.coverCol * k, y, x0 + cb / 2 - P.coverCol * k, y);
      dr.line("S-TEXT", x0 + xi, yb + h + 2 * th, x0 + B / 2 + 4 * th, yb + h + 4 * th);
      dr.text("S-TEXT", x0 + B / 2 + 4.3 * th, yb + h + 4 * th, `STARTERS = COLUMN BARS, 300 FEET ON THE MAT`, { va: "m" });
      dr.text("S-TEXT", x0 + B / 2 + 4.3 * th, yb + h + 2.4 * th, `links \xD8${c.linkDia} c/c ${c.sCrit} in the neck, 2 links inside the footing`, { va: "m", h: th * 0.8 });
      dr.dimH(x0 - B / 2, x0 + B / 2, yb - 50 * k - 3 * th, "B");
      dr.dimV(yb, yb + h, x0 - B / 2 - 100 * k - 2 * th, "h");
      dr.dimV(yb, yg, x0 - B / 2 - 100 * k - 5.5 * th, `Df = ${P.foundationDepth}`);
      dr.text("S-TEXT", x0, yb - 50 * k - 7 * th, `FOOTING TYPE (${f3.mark}) (${d.footings.filter((o) => o.mark === f3.mark).length} Pcs.) - SECTION, SCALE 1:40`, { ha: "c", h: th * 1.1 });
      const By = f3.By * k, px = x0 + B / 2 + 95 * th, py = yb + h / 2 - By / 2 + 4 * th, ch = c.h * k;
      dr.rect("S-CONC", px, py, px + B, py + By);
      dr.solidRect("S-COLS", px + B / 2 - cb / 2, py + By / 2 - ch / 2, px + B / 2 + cb / 2, py + By / 2 + ch / 2);
      for (let y = py + cov + 40 * k; y < py + By - cov; y += f3.bar.spacing * k) dr.line("S-REBAR", px + cov, y, px + B - cov, y);
      for (let x = px + cov + 40 * k; x < px + B - cov; x += f3.bar.spacing * k) dr.line("S-LINK", x, py + cov, x, py + By - cov);
      dr.dimH(px, px + B, py - 2.5 * th, `Bx = ${f3.B}`);
      dr.dimV(py, py + By, px - 2 * th, `By = ${f3.By}`);
      dr.text("S-TEXT", px + B / 2, py + By + 1.2 * th, `PLAN: \xD8${f3.bar.dia} c/c ${f3.bar.spacing} each way${f3.straight ? ", straight" : ", ends bent up"}`, { ha: "c", h: th * 0.9 });
      dr.text("S-TEXT", px + B / 2, py - 6 * th, "bars along X (red) are the bottom layer", { ha: "c", h: th * 0.8 });
      const rows = [["MARK", "SIZE Bx x By", "THICKNESS h", "BOTTOM BARS EACH WAY", "COLUMN", "N,ser MAX (kN)", "N,Ed MAX (kN)", "PRESSURE (kPa)", "NO. OFF"]];
      for (const { design: t, count } of d.footingTypes) {
        const same = d.footings.filter((o) => o.mark === t.mark);
        rows.push([
          t.mark,
          `${t.B} x ${t.By}`,
          String(t.h),
          `\xD8${t.bar.dia} c/c ${t.bar.spacing}`,
          [...new Set(same.map((o) => o.col.mark))].join(", "),
          Math.max(...same.map((o) => o.Nser)).toFixed(0),
          Math.max(...same.map((o) => o.NEd)).toFixed(0),
          Math.max(...same.map((o) => o.pSer)).toFixed(0),
          String(count)
        ]);
      }
      yt = yb - 50 * k - 12 * th;
      H = dr.table(xt, yt, [9, 16, 16, 28, 12, 19, 19, 19, 11].map((w) => w * th), rows);
    }
    const hn = dr.notes(xt, yt - H - 3 * th, "NOTES", [
      `Allowable bearing pressure assumed: ${P.soilBearing} kPa at ${P.foundationDepth} mm below ground. CONFIRM BY SOIL INVESTIGATION.`,
      "Plan size from characteristic loads (Gk + Qk) plus 8 % for footing and backfill; steel and thickness from 1.35Gk + 1.5Qk.",
      `Concrete cover ${P.coverFooting} mm on 50 mm lean concrete. Pad footings are centred on the columns and project equally beyond every face,`,
      "   so a rectangular column has a rectangular footing. In a rectangular footing space the short bars closer under the column.",
      `Column starter bars: lap ${anchorage(c.dia, d.mat).lap} mm above the footing for \xD8${c.dia}.`,
      d.foundationBeams.some((b) => b.kind === "strip") ? "Tie beams (dashed) join the strip footings across their length: see the tie beam schedule below." : "Tie beams (dashed) join the footings in both directions: see the tie beam schedule below.",
      ...d.lateral ? ["Shear walls are shown solid with their footings (WF): see the shear wall footing schedule below."] : [],
      "Footings carry axial load only: column base moments and sliding have not been checked."
    ]);
    const tTypes = [...new Map(d.tieBeams.map((t) => [t.mark, t])).values()].sort((p, q) => p.mark.localeCompare(q.mark, void 0, { numeric: true }));
    if (tTypes.length) {
      const y2 = yt - H - 3 * th - hn - 5 * th, rows2 = [["MARK", "SIZE b x h", "TOP BARS", "BOTTOM BARS", "LINKS", "AXIAL N MAX (kN)", "M MAX (kNm)", "NO. OFF"]];
      for (const t2 of tTypes) {
        const same = d.tieBeams.filter((o) => o.mark === t2.mark);
        rows2.push([t2.mark, `${t2.b} x ${t2.h}`, `${t2.n}\xD8${t2.dia}`, `${t2.n}\xD8${t2.dia}`, `\xD8${t2.linkDia} c/c ${t2.s}`, Math.max(...same.map((o) => o.N)).toFixed(0), Math.max(...same.map((o) => o.M)).toFixed(0), String(same.length)]);
      }
      dr.text("S-TEXT", xt, y2 + 1.2 * th, "TIE BEAM SCHEDULE", { h: th * 1.3 });
      const H2 = dr.table(xt, y2, [10, 16, 15, 17, 18, 22, 18, 12].map((v) => v * th), rows2);
      const t = tTypes[tTypes.length - 1], k2 = 5, bx = xt + 150 * th, by = y2 - t.h * k2, cv = 40 * k2;
      dr.rect("S-CONC", bx, by, bx + t.b * k2, by + t.h * k2);
      dr.rect("S-LINK", bx + cv, by + cv, bx + t.b * k2 - cv, by + t.h * k2 - cv);
      const eb = (40 + t.linkDia + t.dia / 2) * k2;
      for (let i = 0; i < t.n; i++) for (const yy of [by + eb, by + t.h * k2 - eb]) dr.circle("S-REBAR", bx + eb + (t.b * k2 - 2 * eb) * i / (t.n - 1), yy, t.dia / 2 * k2, true);
      dr.dimH(bx, bx + t.b * k2, by - 2 * th, String(t.b));
      dr.dimV(by, by + t.h * k2, bx - 2 * th, String(t.h));
      dr.text("S-TEXT", bx + t.b * k2 + th, by + t.h * k2 - eb, `${t.n}\xD8${t.dia} T`, { va: "m" });
      dr.text("S-TEXT", bx + t.b * k2 + th, by + t.h * k2 / 2, `\xD8${t.linkDia} c/c ${t.s}`, { va: "m" });
      dr.text("S-TEXT", bx + t.b * k2 + th, by + eb, `${t.n}\xD8${t.dia} B`, { va: "m" });
      dr.text("S-TEXT", bx + t.b * k2 / 2, by - 5 * th, `TIE BEAM ${t.mark} (1:20)`, { ha: "c", h: th * 1.1 });
      const hn2 = dr.notes(xt, y2 - H2 - 3 * th, "TIE BEAM NOTES", [
        `Designed to ES EN 1998-5 5.4.1.2 for an axial force (tension or compression) from ag = ${P.ag} g on ground type ${P.groundType},`,
        "   plus bending from self-weight and the ground-floor wall above. At least 0.4 % steel in each of the top and bottom faces.",
        "Top of tie beam at ground floor level. Bars continuous through the column, lapped at mid-span (top) and at columns (bottom).",
        "Cover 40 mm, cast on 50 mm lean concrete. Links closed, first link 50 mm from the column face."
      ]);
      if (d.wallFootings.length) {
        const y3 = y2 - H2 - 3 * th - hn2 - 5 * th, rows3 = [["MARK", "WALL", "L x B x h", "N (kN)", "M (kNm)", "e (mm) / LIMIT", "q (kPa) / LIMIT", "BOTTOM ALONG", "TOP ALONG", "BOTTOM ACROSS"]];
        const bar4 = (b) => `\xD8${b.dia} c/c ${b.spacing}`;
        for (const w of d.wallFootings) rows3.push(w.feasible ? [w.mark, w.wall.mark, `${w.L} x ${w.B} x ${w.h}`, w.N.toFixed(0), w.MF.toFixed(0), `${w.e.toFixed(0)} / ${(w.L / 3).toFixed(0)}`, `${w.qMax.toFixed(0)} / ${w.qLimit.toFixed(0)}`, bar4(w.bottomL), bar4(w.topL), bar4(w.bottomB)] : [w.mark, w.wall.mark, "NOT FEASIBLE", w.N.toFixed(0), w.MF.toFixed(0), `${w.e.toFixed(0)} / -`, "-", "use a raft", "-", "-"]);
        dr.text("S-TEXT", xt, y3 + 1.2 * th, "SHEAR WALL FOOTING SCHEDULE", { h: th * 1.3 });
        const H3 = dr.table(xt, y3, [9, 9, 27, 13, 14, 22, 22, 20, 20, 21].map((v) => v * th), rows3);
        dr.notes(xt, y3 - H3 - 3 * th, "SHEAR WALL FOOTING NOTES", [
          "Centred on the wall, L along the wall. Designed for the wall base moment and shear x overstrength (ES EN 1998-1 4.4.2.6).",
          "Thickness at least 1/5 of the projection beyond the wall end. Resultant kept within the middle two-thirds; bearing on the effective length up to the allowable pressure x the earthquake bearing factor; sliding with friction 0.4.",
          "Bottom and top bars along the wall run the full length; wall vertical bars start from the footing with 300 mm feet.",
          "Where a wall footing meets a column pad, cast them as one footing of the larger thickness."
        ]);
      }
    }
    const bar3 = (b) => `\xD8${b.dia} c/c ${b.spacing}`;
    let yc = dr.bounds().minY - 6 * th;
    if (d.foundationBeams.length) {
      const rows4 = [["MARK", "TYPE", "AXIS", "L x B x h", "ENDS e1 / e2", "N,ser (kN)", "q (kPa)", "BOTTOM ALONG", "TOP ALONG", "BOTTOM ACROSS", "LINKS", "M bot / top (kNm)"]];
      for (const b2 of d.foundationBeams) rows4.push([b2.mark, b2.kind, b2.axis, `${b2.L} x ${b2.B} x ${b2.h}`, `${b2.e1} / ${b2.e2}`, b2.Nser.toFixed(0), b2.pSer.toFixed(0), bar3(b2.bottomL), bar3(b2.topL), bar3(b2.bottomT), b2.links ? `${b2.links.legs} legs \xD8${b2.links.dia} c/c ${b2.links.s}` : "none", `${b2.Mbot.toFixed(0)} / ${b2.Mtop.toFixed(0)}`]);
      dr.text("S-TEXT", xt, yc + 1.2 * th, "COMBINED AND STRIP FOOTING SCHEDULE", { h: th * 1.3 });
      yc -= dr.table(xt, yc, [9, 13, 9, 30, 19, 15, 12, 20, 20, 21, 26, 24].map((v) => v * th), rows4) + 3 * th;
      const b = d.foundationBeams.reduce((a, o) => o.B > a.B ? o : a), k3 = 2.5, col = b.cols[0], cw = (b.dir === "X" ? col.h : col.b) * k3, Bk = b.B * k3, hk = b.h * k3, cv = P.coverFooting * k3;
      const sx = xt + Bk / 2 + 6 * th, sy = yc - 500 * k3 - hk;
      dr.poly("S-CONC", [{ x: sx - cw / 2, y: sy + hk + 500 * k3 }, { x: sx - cw / 2, y: sy + hk }, { x: sx - Bk / 2, y: sy + hk }, { x: sx - Bk / 2, y: sy }, { x: sx + Bk / 2, y: sy }, { x: sx + Bk / 2, y: sy + hk }, { x: sx + cw / 2, y: sy + hk }, { x: sx + cw / 2, y: sy + hk + 500 * k3 }]);
      dr.rect("S-OPEN", sx - Bk / 2 - 100 * k3, sy - 50 * k3, sx + Bk / 2 + 100 * k3, sy);
      dr.poly("S-REBAR", [{ x: sx - Bk / 2 + cv, y: sy + cv + 200 * k3 }, { x: sx - Bk / 2 + cv, y: sy + cv }, { x: sx + Bk / 2 - cv, y: sy + cv }, { x: sx + Bk / 2 - cv, y: sy + cv + 200 * k3 }]);
      for (let x = sx - Bk / 2 + cv + 30 * k3; x < sx + Bk / 2 - cv; x += b.bottomL.spacing * k3) dr.circle("S-REBAR", x, sy + cv + 20 * k3, 9 * k3, true);
      for (let x = sx - Bk / 2 + cv + 30 * k3; x < sx + Bk / 2 - cv; x += b.topL.spacing * k3) dr.circle("S-REBAR", x, sy + hk - cv - 10 * k3, 9 * k3, true);
      const tx = sx + Bk / 2 + 100 * k3 + th;
      dr.text("S-TEXT", tx, sy + hk - cv, `${bar3(b.topL)} TOP, ALONG (between the columns)`, { va: "m" });
      dr.text("S-TEXT", tx, sy + hk / 2, `${bar3(b.bottomT)} BOTTOM, ACROSS`, { va: "m" });
      dr.text("S-TEXT", tx, sy + cv, `${bar3(b.bottomL)} BOTTOM, ALONG`, { va: "m" });
      dr.dimH(sx - Bk / 2, sx + Bk / 2, sy - 50 * k3 - 3 * th, String(b.B));
      dr.dimV(sy, sy + hk, sx - Bk / 2 - 100 * k3 - 2 * th, String(b.h));
      dr.text("S-TEXT", sx, sy - 50 * k3 - 7 * th, `SECTION ACROSS ${b.mark} (1:40)`, { ha: "c", h: th * 1.1 });
      yc = sy - 50 * k3 - 12 * th;
      {
        const k5 = 1.5, Lk = b.L * k5, hk5 = b.h * k5, ex = xt, ey = yc - 600 * k5 - hk5, cv5 = P.coverFooting * k5;
        const along = (c2) => b.dir === "X" ? c2.col.x - b.cols[0].col.x : c2.col.y - b.cols[0].col.y, cwA = (c2) => (b.dir === "X" ? c2.b : c2.h) * k5;
        dr.rect("S-CONC", ex, ey, ex + Lk, ey + hk5);
        dr.rect("S-OPEN", ex - 100 * k5, ey - 50 * k5, ex + Lk + 100 * k5, ey);
        const xsC = b.cols.map((c2) => ex + (b.e1 + along(c2)) * k5);
        b.cols.forEach((c2, i) => {
          dr.line("S-CONC", xsC[i] - cwA(c2) / 2, ey + hk5, xsC[i] - cwA(c2) / 2, ey + hk5 + 600 * k5);
          dr.line("S-CONC", xsC[i] + cwA(c2) / 2, ey + hk5, xsC[i] + cwA(c2) / 2, ey + hk5 + 600 * k5);
          dr.text("S-TEXT", xsC[i], ey + hk5 + 600 * k5 + 0.5 * th, `${c2.mark}  ${c2.NEd.toFixed(0)} kN`, { ha: "c", h: th * 0.8 });
        });
        dr.poly("S-REBAR", [{ x: ex + cv5, y: ey + hk5 * 0.6 }, { x: ex + cv5, y: ey + cv5 }, { x: ex + Lk - cv5, y: ey + cv5 }, { x: ex + Lk - cv5, y: ey + hk5 * 0.6 }]);
        dr.poly("S-REBAR", [{ x: ex + cv5 + 30, y: ey + hk5 * 0.4 }, { x: ex + cv5 + 30, y: ey + hk5 - cv5 }, { x: ex + Lk - cv5 - 30, y: ey + hk5 - cv5 }, { x: ex + Lk - cv5 - 30, y: ey + hk5 * 0.4 }]);
        if (b.links) for (let x = ex + cv5 + 60; x < ex + Lk - cv5; x += b.links.s * k5) dr.line("S-LINK", x, ey + cv5, x, ey + hk5 - cv5);
        const mid = (xsC[0] + xsC[1]) / 2;
        dr.line("S-TEXT", mid, ey + hk5 - cv5, mid, ey + hk5 + 2.2 * th);
        dr.text("S-TEXT", mid, ey + hk5 + 2.4 * th, `${bar3(b.topL)} TOP: tension between the columns`, { ha: "c", h: th * 0.85 });
        dr.line("S-TEXT", xsC[0] + 300, ey + cv5, xsC[0] + 300, ey - 50 * k5 - 1.5 * th);
        dr.text("S-TEXT", xsC[0] + 300, ey - 50 * k5 - 1.7 * th, `${bar3(b.bottomL)} BOTTOM: tension under the columns and in the end projections`, { va: "t", h: th * 0.85 });
        const yd = ey - 50 * k5 - 6 * th;
        dr.dimH(ex, xsC[0], yd, String(b.e1));
        xsC.slice(1).forEach((x, i) => dr.dimH(xsC[i], x, yd, String(Math.round((x - xsC[i]) / k5))));
        dr.dimH(xsC[xsC.length - 1], ex + Lk, yd, String(b.e2));
        dr.dimH(ex, ex + Lk, yd - 3.5 * th, String(b.L));
        dr.dimV(ey, ey + hk5, ex - 100 * k5 - 2 * th, String(b.h));
        dr.text("S-TEXT", ex, yd - 7.5 * th, `ELEVATION ALONG ${b.mark} (axis ${b.axis})${b.links ? `  -  links ${b.links.legs} legs \xD8${b.links.dia} c/c ${b.links.s}` : ""}`, { h: th * 1.1 });
        yc = yd - 11 * th;
      }
      yc -= dr.notes(xt, yc, "COMBINED AND STRIP FOOTING NOTES", [
        "One footing under two or more columns in a line. The end projections e1 / e2 put the footing under the resultant of the column loads.",
        "Designed as a beam on a linearly varying soil pressure: bottom bars under the columns and in the projections, top bars between columns.",
        "Top and bottom bars along the footing run its full length; lap top bars under the columns and bottom bars between them.",
        "Where links are scheduled they are closed links over the full length, enclosing the top and bottom bars along the footing.",
        "Support the top bars on chairs. Column starters stand on the bottom mat with 300 mm feet."
      ]) + 6 * th;
    }
    if (d.pileCaps.length && d.pile) {
      const pl = d.pile, seen = /* @__PURE__ */ new Set(), rows5 = [["MARK", "PILES", "CAP Lx x Ly x h", "BOTTOM BARS X", "BOTTOM BARS Y", "PILE LOAD ser / ULS (kN)", "COLUMNS", "NO. OFF"]];
      for (const c3 of [...d.pileCaps].sort((p, q) => p.mark.localeCompare(q.mark, void 0, { numeric: true }))) {
        if (seen.has(c3.mark)) continue;
        seen.add(c3.mark);
        const same = d.pileCaps.filter((o) => o.mark === c3.mark);
        rows5.push([c3.mark, String(c3.n), `${c3.Lx} x ${c3.Ly} x ${c3.h}`, bar3(c3.barX), bar3(c3.barY), `${Math.max(...same.map((o) => o.pileSer)).toFixed(0)} / ${Math.max(...same.map((o) => o.pileEd)).toFixed(0)}`, [...new Set(same.map((o) => o.col.mark))].join(", "), String(same.length)]);
      }
      dr.text("S-TEXT", xt, yc + 1.2 * th, "PILE CAP SCHEDULE", { h: th * 1.3 });
      yc -= dr.table(xt, yc, [9, 9, 30, 22, 22, 32, 16, 11].map((v) => v * th), rows5) + 3 * th;
      const c2 = d.pileCaps.reduce((a, o) => o.n > a.n || o.n === a.n && o.h > a.h ? o : a), k4 = 2.5, D = pl.dia * k4, Lk = c2.Lx * k4, hk = c2.h * k4;
      const sx = xt + Lk / 2 + 6 * th, sy = yc - 500 * k4 - hk, cw = c2.col.b * k4;
      dr.poly("S-CONC", [{ x: sx - cw / 2, y: sy + hk + 500 * k4 }, { x: sx - cw / 2, y: sy + hk }, { x: sx - Lk / 2, y: sy + hk }, { x: sx - Lk / 2, y: sy }, { x: sx + Lk / 2, y: sy }, { x: sx + Lk / 2, y: sy + hk }, { x: sx + cw / 2, y: sy + hk }, { x: sx + cw / 2, y: sy + hk + 500 * k4 }]);
      for (const px of [...new Set(c2.piles.map((q) => Math.round(q.x)))]) {
        dr.line("S-CONC", sx + px * k4 - D / 2, sy + 75 * k4, sx + px * k4 - D / 2, sy - 900 * k4);
        dr.line("S-CONC", sx + px * k4 + D / 2, sy + 75 * k4, sx + px * k4 + D / 2, sy - 900 * k4);
        dr.line("S-CONC", sx + px * k4 - D / 2, sy + 75 * k4, sx + px * k4 + D / 2, sy + 75 * k4);
        for (const o of [-1, 1]) dr.line("S-REBAR", sx + px * k4 + o * (D / 2 - 75 * k4), sy - 900 * k4, sx + px * k4 + o * (D / 2 - 75 * k4), sy + Math.min(hk - 100 * k4, 40 * pl.barDia * k4));
      }
      const yb2 = sy + 150 * k4;
      dr.poly("S-REBAR", [{ x: sx - Lk / 2 + 75 * k4, y: sy + hk - 100 * k4 }, { x: sx - Lk / 2 + 75 * k4, y: yb2 }, { x: sx + Lk / 2 - 75 * k4, y: yb2 }, { x: sx + Lk / 2 - 75 * k4, y: sy + hk - 100 * k4 }]);
      dr.line("S-REBAR", sx - Lk / 2 + 75 * k4, sy + hk - 75 * k4, sx + Lk / 2 - 75 * k4, sy + hk - 75 * k4);
      const tx = sx + Lk / 2 + 2 * th;
      dr.text("S-TEXT", tx, sy + hk - 75 * k4, "\xD812 c/c 200 top mesh; \xD812 c/c 200 binders round the sides", { va: "m" });
      dr.text("S-TEXT", tx, yb2, `${bar3(c2.barX)} BOTTOM (X), ${bar3(c2.barY)} (Y), bent up the sides`, { va: "m" });
      dr.text("S-TEXT", tx, sy - 300 * k4, `\xD8${pl.dia} BORED PILE: ${pl.nBars}\xD8${pl.barDia}, \xD8${pl.linkDia} spiral c/c ${pl.linkS}, cover 75`, { va: "m" });
      dr.text("S-TEXT", tx, sy - 300 * k4 - 1.8 * th, `pile bars project 40 dia into the cap; pile head 75 mm inside the cap`, { va: "m", h: th * 0.8 });
      dr.dimH(sx - Lk / 2, sx + Lk / 2, sy - 900 * k4 - 3 * th, String(c2.Lx));
      dr.dimV(sy, sy + hk, sx - Lk / 2 - 2 * th, String(c2.h));
      dr.text("S-TEXT", sx, sy - 900 * k4 - 7 * th, `SECTION THROUGH PILE CAP ${c2.mark} (1:40)`, { ha: "c", h: th * 1.1 });
      yc = sy - 900 * k4 - 10 * th;
      dr.notes(xt, yc, "PILE NOTES", [
        `${pl.count} bored cast-in-place piles \xD8${pl.dia}, ${pl.length} mm long, at 3 diameters centre to centre (shown as circles on the plan).`,
        `Safe working load ${pl.capacity} kN per pile and the pile length are ASSUMED: both must come from the soil investigation and be proved by load test.`,
        `Pile concrete stress at ULS ${pl.stress.toFixed(1)} MPa (limit ${pl.stressLimit.toFixed(1)} MPa). Reinforcement is the EN 1536 minimum for axial load; full-length cages.`,
        "Caps designed by bending at the column face and shear with short-span enhancement (EC2 6.2.2 (6)). Three-pile caps are drawn as rectangles.",
        "Single-pile and two-pile caps rely on the tie beams for stability: do not omit them. Pile position tolerance 75 mm.",
        "Lateral load on piles, pile group effects, settlement and negative skin friction are not checked."
      ]);
    }
    if (d.straps.length) {
      yc = dr.bounds().minY - 6 * th;
      const rows6 = [["MARK", "TYPE", "COLUMN", "TO BOUNDARY", "FOOTING L x W x h", "OFFSET e", "q (kPa)", "BARS ALONG BOUNDARY", "BARS ACROSS", "STRAP b x h", "STRAP TOP / BOTTOM", "STRAP LINKS", "M (kNm)"]];
      const seenS = /* @__PURE__ */ new Set();
      for (const sf2 of d.straps) {
        if (seenS.has(sf2.mark)) continue;
        seenS.add(sf2.mark);
        rows6.push([
          sf2.mark,
          sf2.kind,
          d.straps.filter((o) => o.mark === sf2.mark).map((o) => `${m.xLabels[o.ext.col.ix]}/${m.yLabels[o.ext.col.iy]}`).join(", "),
          String(Math.round(sf2.a)),
          `${sf2.L1} x ${sf2.W1} x ${sf2.h1}`,
          String(Math.round(sf2.e)),
          sf2.pSer.toFixed(0),
          bar3(sf2.barT),
          bar3(sf2.barL),
          sf2.strap ? `${sf2.strap.b} x ${sf2.strap.h}` : "-",
          sf2.strap ? `${sf2.strap.nTop}\xD8${sf2.strap.diaTop} / ${sf2.strap.nBot}\xD8${sf2.strap.diaBot}` : "-",
          sf2.strap ? `\xD8${sf2.strap.linkDia} c/c ${sf2.strap.s}` : "-",
          (sf2.strap ? sf2.strap.M : sf2.Mtie).toFixed(0)
        ]);
      }
      dr.text("S-TEXT", xt, yc + 1.2 * th, "STRAP AND ECCENTRIC FOOTING SCHEDULE (columns on the property line)", { h: th * 1.3 });
      yc -= dr.table(xt, yc, [9, 13, 22, 16, 28, 12, 10, 26, 18, 16, 24, 18, 12].map((v) => v * th), rows6) + 4 * th;
      const sf = d.straps.reduce((a2, o) => {
        var _a2, _b2, _c2, _d2;
        return ((_b2 = (_a2 = o.strap) == null ? void 0 : _a2.M) != null ? _b2 : o.Mtie) > ((_d2 = (_c2 = a2.strap) == null ? void 0 : _c2.M) != null ? _d2 : a2.Mtie) ? o : a2;
      }), k6 = 2, ex = xt + 8 * th, ey = yc - 900 * k6 - ((_e = (_d = sf.strap) == null ? void 0 : _d.h) != null ? _e : sf.h1) * k6;
      const cwE = (sf.dir === "X" ? sf.ext.b : sf.ext.h) * k6, hF = sf.h1 * k6, a6 = sf.a * k6, L6 = sf.L1 * k6, hS = ((_g = (_f = sf.strap) == null ? void 0 : _f.h) != null ? _g : sf.h1) * k6, S6 = sf.S * k6, cv6 = P.coverFooting * k6;
      dr.line("S-SITE", ex, ey - 3 * th, ex, ey + hS + 900 * k6 + 3 * th);
      dr.text("S-TEXT", ex - 0.4 * th, ey + hS + 500 * k6, "PROPERTY LINE", { ha: "c", rot: 90, h: th * 0.8 });
      dr.rect("S-CONC", ex, ey, ex + L6, ey + hF);
      dr.line("S-CONC", ex + a6 - cwE / 2, ey + hS, ex + a6 - cwE / 2, ey + hS + 900 * k6);
      dr.line("S-CONC", ex + a6 + cwE / 2, ey + hS, ex + a6 + cwE / 2, ey + hS + 900 * k6);
      dr.poly("S-REBAR", [{ x: ex + cv6, y: ey + hF * 0.7 }, { x: ex + cv6, y: ey + cv6 }, { x: ex + L6 - cv6, y: ey + cv6 }, { x: ex + L6 - cv6, y: ey + hF * 0.7 }]);
      if (sf.strap && sf.inner) {
        const xi = ex + a6 + S6, cwI = (sf.dir === "X" ? sf.inner.b : sf.inner.h) * k6, inF = d.footings.find((f4) => f4.col === sf.inner), bI = (inF ? sf.dir === "X" ? inF.B : inF.By : 1500) * k6, hI = ((_h = inF == null ? void 0 : inF.h) != null ? _h : 400) * k6;
        dr.poly("S-CONC", [{ x: ex, y: ey + hF }, { x: ex, y: ey + hS }, { x: xi + cwI / 2, y: ey + hS }]);
        dr.line("S-CONC", ex + L6, ey + Math.max(0, hS - sf.strap.h * k6) + (hS === sf.strap.h * k6 ? 0 : 0), xi - bI / 2, ey + Math.max(0, hS - sf.strap.h * k6));
        dr.rect("S-CONC", xi - bI / 2, ey, xi + bI / 2, ey + hI);
        dr.line("S-CONC", xi - cwI / 2, ey + hS, xi - cwI / 2, ey + hS + 900 * k6);
        dr.line("S-CONC", xi + cwI / 2, ey + hS, xi + cwI / 2, ey + hS + 900 * k6);
        dr.poly("S-REBAR", [{ x: ex + cv6, y: ey + hS * 0.5 }, { x: ex + cv6, y: ey + hS - cv6 }, { x: xi + cwI / 2 - cv6, y: ey + hS - cv6 }, { x: xi + cwI / 2 - cv6, y: ey + hS * 0.5 }]);
        dr.line("S-REBAR", ex + cv6 + 40, ey + cv6 + 60, xi + cwI / 2 - cv6, ey + cv6 + 60);
        for (let x = ex + cv6 + 80; x < xi - cwI / 2; x += sf.strap.s * k6) dr.line("S-LINK", x, ey + cv6 + 40, x, ey + hS - cv6 + 10);
        const xm = ex + L6 + (xi - bI / 2 - ex - L6) / 2;
        dr.line("S-TEXT", xm, ey + hS - cv6, xm, ey + hS + 2.2 * th);
        dr.text("S-TEXT", xm, ey + hS + 2.4 * th, `STRAP ${sf.strap.b} x ${sf.strap.h}: ${sf.strap.nTop}\xD8${sf.strap.diaTop} TOP, ${sf.strap.nBot}\xD8${sf.strap.diaBot} BOTTOM, links \xD8${sf.strap.linkDia} c/c ${sf.strap.s}`, { ha: "c", h: th * 0.85 });
        dr.text("S-TEXT", xm, ey - 1.6 * th, "strap clear of the ground: 50 mm compressible board under it", { ha: "c", h: th * 0.8 });
        dr.dimH(ex + a6, xi, ey - 5 * th, String(Math.round(sf.S)));
      }
      dr.text("S-TEXT", ex + L6 / 2, ey + cv6 + 1.2 * th, `${bar3(sf.barT)} (along the boundary)`, { ha: "c", h: th * 0.8 });
      dr.dimH(ex, ex + a6, ey - 5 * th, String(Math.round(sf.a)));
      dr.dimH(ex, ex + L6, ey - 8.5 * th, String(sf.L1));
      dr.dimV(ey, ey + hF, ex - 3 * th, String(sf.h1));
      dr.text("S-TEXT", ex, ey - 12.5 * th, `ELEVATION OF ${sf.kind.toUpperCase()} FOOTING ${sf.mark} (1:50)`, { h: th * 1.1 });
      yc = ey - 16 * th;
      dr.notes(xt, yc, "STRAP AND ECCENTRIC FOOTING NOTES", [
        "These footings are set flush with the property line because a centred footing would cross it.",
        "Strap footing: the strap beam ties the boundary footing to the next column inward and keeps the soil pressure under the footing uniform.",
        "   The strap must not bear on the ground. Its top bars are the main steel: they run from the boundary to past the inner column.",
        "   The strap replaces the tie beam on that line. The inner footing is designed for its full load, without relief from the strap.",
        "Eccentric footing: stands alone with a pressure that varies across it; the tie beam behind it is designed for the moment N x e.",
        "Bars along the boundary are the footing main steel; cast the footing and the strap in one pour."
      ]);
    }
    dr.frame(P.project, "Foundations designed to ES EN 1992-1-1:2015; bearing and pile capacity as assumed inputs");
    return dr;
  }

  // src/core/draft/raft.ts
  function raftPlan(m, d) {
    var _a, _b;
    const dr = new Drawing("S-06", "RAFT FOUNDATION PLAN AND DETAILS", 100), th = dr.th, P = d.params, r = d.raft;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1];
    drawGrid(dr, m);
    dr.rect("S-CONC", r.x0, r.y0, r.x1, r.y1);
    for (const sg of d.boundary) {
      const cl = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
      dr.line("S-SITE", cl(sg.a.x, -8 * th, X1 + 8 * th), cl(sg.a.y, -8 * th, Y1 + 8 * th), cl(sg.b.x, -8 * th, X1 + 8 * th), cl(sg.b.y, -8 * th, Y1 + 8 * th));
    }
    for (const w of (_b = (_a = d.lateral) == null ? void 0 : _a.walls) != null ? _b : []) dr.solidRect("S-COLS", w.wall.x0, w.wall.y0, w.wall.x1, w.wall.y1, w.wall.angle);
    for (const c2 of d.columns) {
      dr.solidRect("S-COLS", c2.col.cx - c2.b / 2, c2.col.cy - c2.h / 2, c2.col.cx + c2.b / 2, c2.col.cy + c2.h / 2);
      dr.text("S-TEXT", c2.col.cx + c2.b / 2 + 0.3 * th, c2.col.cy - c2.h / 2 - 1.2 * th, c2.mark, { h: th * 0.8 });
    }
    for (const z of r.wallSteel) {
      dr.rect("S-OPEN", z.x0, z.y0, z.x1, z.y1);
      const horiz = z.x1 - z.x0 >= z.y1 - z.y0;
      dr.text("S-TEXT", horiz ? (z.x0 + z.x1) / 2 : z.x1 - 0.4 * th, horiz ? z.y1 - 1.5 * th : (z.y0 + z.y1) / 2, `EXTRA \xD8${z.add.dia} c/c ${z.add.spacing} T+B (${z.mark})`, { ha: "c", h: th * 0.8, ...horiz ? {} : { rot: 90 } });
    }
    const e = 150, t = th * 0.7, ix = m.xs.length > 2 ? 1 : 0, iy = m.ys.length > 2 ? 1 : 0;
    const bx = (f3) => m.xs[ix] + f3 * (m.xs[ix + 1] - m.xs[ix]), by = (f3) => m.ys[iy] + f3 * (m.ys[iy + 1] - m.ys[iy]), xm = (r.x0 + r.x1) / 2 + 12 * th;
    const lab = (b, s) => `\xD8${b.dia} c/c ${b.spacing} ${s}`;
    dr.line("S-REBAR", r.x0 + e, by(0.3), r.x1 - e, by(0.3));
    dr.text("S-TEXT", xm, by(0.3) + 0.3 * th, lab(r.botX, "B1 (bottom, X)"), { ha: "c" });
    dr.poly("S-REBAR", [{ x: r.x0 + e, y: by(0.62) - t }, { x: r.x0 + e, y: by(0.62) }, { x: r.x1 - e, y: by(0.62) }, { x: r.x1 - e, y: by(0.62) - t }]);
    dr.text("S-TEXT", xm, by(0.62) + 0.3 * th, lab(r.topX, "T1 (top, X)"), { ha: "c" });
    dr.line("S-REBAR", bx(0.3), r.y0 + e, bx(0.3), r.y1 - e);
    dr.text("S-TEXT", bx(0.3) - 0.3 * th, by(-0.5), lab(r.botY, "B2 (bottom, Y)"), { ha: "c", rot: 90 });
    dr.poly("S-REBAR", [{ x: bx(0.62) + t, y: r.y0 + e }, { x: bx(0.62), y: r.y0 + e }, { x: bx(0.62), y: r.y1 - e }, { x: bx(0.62) + t, y: r.y1 - e }]);
    dr.text("S-TEXT", bx(0.62) - 0.3 * th, by(-0.5), lab(r.topY, "T2 (top, Y)"), { ha: "c", rot: 90 });
    dr.text("S-TEXT", r.x0, -15 * th, `RAFT ${Math.round(r.x1 - r.x0)} x ${Math.round(r.y1 - r.y0)}, ${r.h} THICK`, { h: th * 1.2 });
    const k = 2.5, c = d.columnTypes[d.columnTypes.length - 1].design, cov = P.coverFooting * k, h = r.h * k;
    const xe = X1 + r.proj + 34 * th, xc = xe + r.proj * k, xr = xc + 1600 * k, yb = Y1 - 16 * th - h, yt = yb + h, cb = c.b * k;
    dr.poly("S-CONC", [{ x: xr, y: yb }, { x: xe, y: yb }, { x: xe, y: yt }, { x: xc - cb / 2, y: yt }, { x: xc - cb / 2, y: yt + 1100 * k }]);
    dr.poly("S-CONC", [{ x: xc + cb / 2, y: yt + 1100 * k }, { x: xc + cb / 2, y: yt }, { x: xr, y: yt }]);
    dr.rect("S-OPEN", xe - 100 * k, yb - 50 * k, xr, yb);
    const yB = yb + cov + 8 * k, yT = yt - cov - 8 * k;
    dr.poly("S-REBAR", [{ x: xr, y: yB }, { x: xe + cov, y: yB }, { x: xe + cov, y: yT }, { x: xr, y: yT }]);
    for (let x = xe + cov + 60 * k; x < xr; x += r.botY.spacing * k) dr.circle("S-REBAR", x, yB + 18 * k, 8 * k, true);
    for (let x = xe + cov + 60 * k; x < xr; x += r.topY.spacing * k) dr.circle("S-REBAR", x, yT - 18 * k, 8 * k, true);
    const xi = cb / 2 - (P.coverCol + 8 + c.dia / 2) * k;
    for (const sx of [-1, 1]) dr.poly("S-REBAR", [{ x: xc + sx * (xi + 300 * k), y: yB + 36 * k }, { x: xc + sx * xi, y: yB + 36 * k }, { x: xc + sx * xi, y: yt + 1100 * k }]);
    for (let y = yt - 250 * k; y < yt + 1100 * k; y += (y < yt ? 250 : c.sCrit) * k) dr.line("S-LINK", xc - cb / 2 + P.coverCol * k, y, xc + cb / 2 - P.coverCol * k, y);
    dr.text("S-TEXT", xr + th, yT, `${lab(r.topX, "T1")} / ${lab(r.topY, "T2")}`, { va: "m" });
    dr.text("S-TEXT", xr + th, yB, `${lab(r.botX, "B1")} / ${lab(r.botY, "B2")}`, { va: "m" });
    dr.text("S-TEXT", xr + th, (yB + yT) / 2, "U-bars close the raft edge; chairs support the top mat", { va: "m", h: th * 0.8 });
    dr.text("S-TEXT", xr + th, yb - 25 * k - 1.6 * th, "50 LEAN CONCRETE ON COMPACTED FILL", { va: "m", h: th * 0.8 });
    dr.dimH(xe, xc, yb - 50 * k - 3 * th, String(r.proj));
    dr.dimV(yb, yt, xe - 100 * k - 2 * th, String(r.h));
    dr.text("S-TEXT", (xe + xr) / 2, yb - 50 * k - 7 * th, "RAFT EDGE SECTION (1:40)", { ha: "c", h: th * 1.1 });
    const worst = r.punch.reduce((a, p) => p.ratio > a.ratio ? p : a), f1 = (v) => v.toFixed(1);
    const rows = [
      ["CHECK", "VALUE", "LIMIT"],
      ["Bearing pressure, service (max / min)", `${r.qMax.toFixed(0)} / ${r.qMin.toFixed(0)} kPa`, `${P.soilBearing} kPa`],
      ...r.qSeis !== null ? [["Bearing with wall overturning", `${r.qSeis.toFixed(0)} kPa`, `${r.qSeisLimit.toFixed(0)} kPa`]] : [],
      ["Load eccentricity ex / ey", `${r.ex.toFixed(0)} / ${r.ey.toFixed(0)} mm`, "-"],
      ["Net design pressure (ULS)", `${r.qu.toFixed(0)} kPa`, "-"],
      ["Moment under columns X / Y", `${f1(r.mSupX)} / ${f1(r.mSupY)} kNm/m`, "bottom mats B1 / B2"],
      ["Moment between columns X / Y", `${f1(r.mSpanX)} / ${f1(r.mSpanY)} kNm/m`, "top mats T1 / T2"],
      [`Punching, worst column (${m.xLabels[worst.col.col.ix]}/${m.yLabels[worst.col.col.iy]})`, worst.ratio.toFixed(2), "1.00"]
    ];
    const xt = X1 + r.proj + 22 * th, ty = yb - 50 * k - 12 * th;
    const H = dr.table(xt, ty, [50, 40, 34].map((v) => v * th), rows);
    dr.notes(xt, ty - H - 3 * th, "NOTES", [
      `Allowable bearing pressure assumed: ${P.soilBearing} kPa. CONFIRM BY SOIL INVESTIGATION, including settlement.`,
      `Raft projects ${r.proj} mm beyond the outer column lines. Underside ${P.foundationDepth} mm below ground unless a basement governs.`,
      "Designed by the conventional rigid method: strips along the column lines as continuous beams under the peak net pressure.",
      `Each mat is one bar arrangement over the whole raft. Laps ${anchorage(r.botX.dia, d.mat).lap} mm (\xD8${r.botX.dia}), staggered; bottom bars lap between columns, top bars at columns.`,
      `Cover ${P.coverFooting} mm. No punching shear reinforcement is needed at this thickness.`,
      ...r.wallSteel.length ? ["Boxed zones: extra bars top and bottom under each shear wall, along the wall, for its base moment (capacity design)."] : [],
      "A raft ties the columns together: separate tie beams are not required.",
      "Not checked: soil-structure interaction, differential settlement, uplift from ground water."
    ]);
    dr.frame(P.project, "Raft designed to ES EN 1992-1-1:2015; bearing by presumed allowable pressure");
    return dr;
  }

  // src/core/draft/slabtypes.ts
  var bar = (b) => `\xD8${b.dia} c/c ${b.spacing}`;
  function ribbedPlan(m, d) {
    const dr = new Drawing("S-02", d.ribbed.waffle ? "WAFFLE SLAB PLAN AND DETAILS" : "RIBBED SLAB PLAN AND DETAILS", 100), th = dr.th, P = d.params, R = d.ribbed;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    base(dr, m, d, { walls: false, beamLabels: false, colMarks: false });
    for (const r of R.ribs) {
      const { x0, y0, x1, y1 } = r.panel, e = P.beamWidth / 2 + 150, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
      if (r.dir === "X") for (let y = y0 + e + R.spacing / 2; y < y1 - e; y += R.spacing) dr.line("S-OPEN", x0 + e, y, x1 - e, y);
      else for (let x = x0 + e + R.spacing / 2; x < x1 - e; x += R.spacing) dr.line("S-OPEN", x, y0 + e, x, y1 - e);
      if (r.twoWay) {
        if (r.dir === "X") for (let x = x0 + e + R.spacing / 2; x < x1 - e; x += R.spacing) dr.line("S-OPEN", x, y0 + e, x, y1 - e);
        else for (let y = y0 + e + R.spacing / 2; y < y1 - e; y += R.spacing) dr.line("S-OPEN", x0 + e, y, x1 - e, y);
        dr.text("S-TEXT", cx, cy - 2.9 * th, `long way: ${r.nBotL}\xD8${r.diaBotL} B  ${r.nTopL}\xD8${r.diaTopL} T`, { ha: "c", h: th * 0.85 });
      }
      dr.text("S-TEXT", cx, cy + 0.4 * th, r.mark, { ha: "c", h: th * 1.4 });
      dr.text("S-TEXT", cx, cy - 1.3 * th, `${r.nBot}\xD8${r.diaBot} B  ${r.nTop}\xD8${r.diaTop} T`, { ha: "c", h: th * 0.85 });
    }
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1];
    const hn = dr.notes(besidePlan(dr, X1), Y1, "NOTES", [
      R.waffle ? `Waffle slab: ${R.topping} mm topping on ribs ${R.bw} mm wide, ${R.hb} mm deep, at ${R.spacing} mm centres BOTH ways, formed with removable moulds. Total depth ${R.h} mm.` : `Ribbed slab: ${R.topping} mm topping on ${R.hb} mm hollow concrete blocks, total depth ${R.h} mm. Ribs ${R.bw} mm wide at ${R.spacing} mm centres.`,
      R.waffle ? "Thin lines are the ribs. The first line of bars is for the ribs in the short direction (lower layer), the second for the long direction." : "Thin lines are the ribs; they span onto the beams at their ends. B = bottom bars in each rib, T = top bars over the supporting beam.",
      "Top bars extend 0.3 x span each side of a continuous support, 0.15 x span at an end support.",
      "Topping mesh \xD86 c/c 200 both ways throughout, lapped 300 mm.",
      R.waffle ? "Make the slab solid for 500 mm from the face of every beam (omit the moulds), and for the full width of the column strip at columns." : "Make the slab solid for 500 mm from the face of every supporting beam (omit the blocks).",
      ...R.waffle ? [] : ["Where the rib span exceeds 4 m, cast one transverse rib at mid-span, same size, with 2\xD812."],
      `Nominal cover to rib bars ${P.coverSlab} mm. Design ultimate load ${d.slab.n.toFixed(2)} kN/m2 (1.35 x ${d.slab.gk.toFixed(2)} + 1.5 x ${d.slab.qk.toFixed(2)}).`
    ]);
    const k = 5, t = d.ribbed.ribs.reduce((a, r) => r.nBot * r.diaBot > a.nBot * a.diaBot ? r : a), sx = besidePlan(dr, X1) + 4 * th, yt = Y1 - hn - 8 * th;
    const s = R.spacing * k, bw = R.bw * k, tp = R.topping * k, hb = R.hb * k, n3 = 3, c = P.coverSlab * k;
    dr.line("S-CONC", sx, yt, sx + n3 * s, yt);
    for (let i = 0; i < n3; i++) {
      const xr = sx + i * s + (s - bw) / 2;
      dr.rect("S-OPEN", sx + i * s - (i ? (s - bw) / 2 : 0), yt - tp - hb, xr, yt - tp);
      if (i === n3 - 1) dr.rect("S-OPEN", xr + bw, yt - tp - hb, sx + n3 * s, yt - tp);
      dr.poly("S-CONC", [{ x: xr, y: yt - tp }, { x: xr, y: yt - tp - hb }, { x: xr + bw, y: yt - tp - hb }, { x: xr + bw, y: yt - tp }]);
      dr.rect("S-LINK", xr + c, yt - tp - hb + c, xr + bw - c, yt - c);
      for (let j = 0; j < t.nBot; j++) dr.circle("S-REBAR", t.nBot === 1 ? xr + bw / 2 : xr + c + 13 * k + (bw - 2 * c - 26 * k) * j, yt - tp - hb + c + 13 * k, t.diaBot / 2 * k, true);
      dr.circle("S-REBAR", xr + bw / 2, yt - c - 11 * k, t.diaTop / 2 * k, true);
    }
    dr.line("S-REBAR", sx + 0.2 * th, yt - tp / 2, sx + n3 * s - 0.2 * th, yt - tp / 2);
    const xt = sx + n3 * s + th;
    dr.text("S-TEXT", xt, yt - tp / 2, "mesh \xD86 c/c 200 both ways", { va: "m" });
    dr.text("S-TEXT", xt, yt - tp - hb / 2, `links \xD86 c/c ${t.linkS}${t.linksNeeded ? "" : " (bar holders)"}`, { va: "m" });
    dr.text("S-TEXT", xt, yt - tp - hb + c, `${t.nBot}\xD8${t.diaBot} bottom (type ${t.mark})`, { va: "m" });
    dr.dimH(sx + (s - bw) / 2 + bw / 2, sx + s + (s - bw) / 2 + bw / 2, yt - tp - hb - 2.5 * th, String(R.spacing));
    dr.dimV(yt - tp - hb, yt, sx - 2 * th, String(R.h));
    dr.dimV(yt - tp, yt, sx - 5 * th, String(R.topping));
    dr.text("S-TEXT", sx, yt - tp - hb - 6 * th, "SECTION ACROSS THE RIBS (1:20)", { h: th * 1.1 });
    const seen = /* @__PURE__ */ new Set(), rows = [["MARK", "SPAN (mm)", "ENDS CONTINUOUS", "BOTTOM", "TOP AT SUPPORT", "LINKS \xD86", "M span / support (kNm)", "l/d / LIMIT"]];
    for (const r of R.ribs) if (!seen.has(r.mark)) {
      seen.add(r.mark);
      rows.push([r.mark, String(Math.round(r.span)), String(r.cont), `${r.nBot}\xD8${r.diaBot}`, `${r.nTop}\xD8${r.diaTop}`, `c/c ${r.linkS}`, `${r.Msag.toFixed(1)} / ${r.Mhog.toFixed(1)}`, `${r.ld.toFixed(1)} / ${r.ldLimit.toFixed(1)}`]);
    }
    dr.table(besidePlan(dr, X1), yt - tp - hb - 10 * th, [10, 15, 22, 13, 20, 14, 30, 20].map((v) => v * th), rows);
    dr.frame(P.project, "Ribbed slab designed to ES EN 1992-1-1:2015");
    return dr;
  }
  function flatPlan(m, d) {
    const dr = new Drawing("S-02", "FLAT SLAB REINFORCEMENT PLAN", 100), th = dr.th, P = d.params, F = d.flat, tick = th * 0.7;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    base(dr, m, d, { walls: false, beamLabels: false, colMarks: false });
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1];
    for (const y of m.ys) for (const s of [-1, 1]) dr.line("S-BEAM", 0, y + s * F.X.csWidth / 2, X1, y + s * F.X.csWidth / 2);
    for (const x of m.xs) for (const s of [-1, 1]) dr.line("S-BEAM", x + s * F.Y.csWidth / 2, 0, x + s * F.Y.csWidth / 2, Y1);
    if (F.drop) for (const c of d.columns) dr.rect("S-CONC", c.col.x - F.drop.size / 2, c.col.y - F.drop.size / 2, c.col.x + F.drop.size / 2, c.col.y + F.drop.size / 2);
    const ix = m.xs.length > 2 ? 1 : 0, iy = m.ys.length > 2 ? 1 : 0, xa = m.xs[ix], xb = m.xs[ix + 1], ya = m.ys[iy], yb = m.ys[iy + 1], Lx = xb - xa, Ly = yb - ya;
    const h = th * 0.8;
    const symX = (y, x0, x1, top, label) => {
      dr.poly("S-REBAR", top ? [{ x: x0, y: y - tick }, { x: x0, y }, { x: x1, y }, { x: x1, y: y - tick }] : [{ x: x0, y }, { x: x1, y }]);
      dr.text("S-TEXT", (x0 + x1) / 2, y + 0.3 * th, label, { ha: "c", h });
    };
    const symY = (x, y0, y1, top, label) => {
      dr.poly("S-REBAR", top ? [{ x: x + tick, y: y0 }, { x, y: y0 }, { x, y: y1 }, { x: x + tick, y: y1 }] : [{ x, y: y0 }, { x, y: y1 }]);
      dr.text("S-TEXT", x - 0.3 * th, (y0 + y1) / 2, label, { ha: "c", rot: 90, h });
    };
    symX(ya + 0.12 * F.X.csWidth, xa + 150, xb - 150, false, `${bar(F.X.csBot)} B (col. strip)`);
    symX(ya + 0.5 * Ly, xa + 150, xb - 150, false, `${bar(F.X.msBot)} B (mid. strip)`);
    symX(ya - 0.22 * F.X.csWidth, xb - 0.3 * Lx, xb + 0.3 * Lx, true, `${bar(F.X.csTop)} T (col. strip)`);
    symX(ya + 0.62 * Ly, xb - 0.25 * Lx, xb + 0.25 * Lx, true, `${bar(F.X.msTop)} T (mid. strip)`);
    symY(xa + 0.12 * F.Y.csWidth, ya + 150, yb - 150, false, `${bar(F.Y.csBot)} B (col. strip)`);
    symY(xa + 0.42 * Lx, ya + 150, yb - 150, false, `${bar(F.Y.msBot)} B (mid. strip)`);
    symY(xa - 0.22 * F.Y.csWidth, yb - 0.3 * Ly, yb + 0.3 * Ly, true, `${bar(F.Y.csTop)} T (col. strip)`);
    symY(xa + 0.3 * Lx, yb - 0.25 * Ly, yb + 0.25 * Ly, true, `${bar(F.Y.msTop)} T (mid. strip)`);
    const worst = F.punch.reduce((a, p) => p.ratio > a.ratio ? p : a), wc = d.columns.find((c) => c.col.id === worst.id);
    const rows = [
      ["STRIP", "LAYER", "X DIRECTION", "M (kNm/m)", "Y DIRECTION", "M (kNm/m)"],
      ["Column strip", "Top, at columns", bar(F.X.csTop), F.X.mCsTop.toFixed(1), bar(F.Y.csTop), F.Y.mCsTop.toFixed(1)],
      ["Column strip", "Bottom, in span", bar(F.X.csBot), F.X.mCsBot.toFixed(1), bar(F.Y.csBot), F.Y.mCsBot.toFixed(1)],
      ["Middle strip", "Top, on column lines", bar(F.X.msTop), F.X.mMsTop.toFixed(1), bar(F.Y.msTop), F.Y.mMsTop.toFixed(1)],
      ["Middle strip", "Bottom, in span", bar(F.X.msBot), F.X.mMsBot.toFixed(1), bar(F.Y.msBot), F.Y.mMsBot.toFixed(1)]
    ];
    const xt = besidePlan(dr, X1), H = dr.table(xt, Y1, [20, 30, 22, 16, 22, 16].map((v) => v * th), rows);
    dr.notes(xt, Y1 - H - 3 * th, "NOTES", [
      ...F.links ? [`PUNCHING LINKS at ${F.links.columns} column(s): closed links \xD8${F.links.dia}, ${F.links.legs} legs on each of ${F.links.perimeters} perimeters, first ${F.links.first} mm from the column face, then at ${F.links.sr} mm; legs no more than 1.5 d apart round each perimeter.`] : [],
      `Flat slab ${F.h} mm thick, no beams.${F.drop ? ` Drop panels ${F.drop.size} x ${F.drop.size}, ${F.drop.h} mm deep overall, at every column (shown as squares).` : " No drop panels are needed."}`,
      `Column strips (between dashed lines) are ${Math.round(F.X.csWidth)} mm wide in X and ${Math.round(F.Y.csWidth)} mm in Y, centred on the column lines; middle strips lie between them.`,
      "Each bar symbol stands for that layer over the whole floor: the same arrangement in every bay.",
      "Top bars extend 0.3 x span each side of the column line. Place half of the column-strip top bars within a quarter of the strip width each side of the column.",
      "Bottom bars are continuous; lap them at the column lines. At least 2 bottom bars each way must pass through every column (EC2 9.4.1).",
      "Provide U-bars along all free edges, and top bars at edge columns anchored into the slab edge.",
      `Punching: worst column ${m.xLabels[wc.col.ix]}/${m.yLabels[wc.col.iy]}, ratio ${worst.ratio.toFixed(2)} (V = ${worst.V.toFixed(0)} kN, beta = ${worst.beta}). No shear reinforcement.`,
      `Span/depth ${F.ld.toFixed(1)} against limit ${F.ldLimit.toFixed(1)}. Nominal cover ${P.coverSlab} mm.`,
      `Design ultimate load ${d.slab.n.toFixed(2)} kN/m2 (1.35 x ${d.slab.gk.toFixed(2)} + 1.5 x ${d.slab.qk.toFixed(2)}). Method: EC2 Annex I equivalent frame.`,
      "Masonry walls bear directly on the slab: their line loads are included on the column lines only."
    ]);
    dr.frame(P.project, "Flat slab designed to ES EN 1992-1-1:2015");
    return dr;
  }
  function precastPlan(m, d) {
    const dr = new Drawing("S-02", "PRECAST FLOOR LAYOUT", 100), th = dr.th, P = d.params, pc = d.precast;
    if (m.toReal) dr.setWarp(m.toReal, m.grid === "skew", m.xs[m.xs.length - 1], m.ys[m.ys.length - 1]);
    base(dr, m, d, { walls: false, beamLabels: false, colMarks: false });
    for (const p of pc.panels) {
      const { x0, y0, x1, y1 } = p.panel, e = P.beamWidth / 2, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, a = 0.3 * p.span, t = th * 0.5;
      if (p.dir === "X") for (let y = y0 + e + 1200; y < y1 - e; y += 1200) dr.line("S-OPEN", x0 + e, y, x1 - e, y);
      else for (let x = x0 + e + 1200; x < x1 - e; x += 1200) dr.line("S-OPEN", x, y0 + e, x, y1 - e);
      if (p.dir === "X") dr.poly("S-TEXT", [{ x: cx - a + t, y: cy + t }, { x: cx - a, y: cy }, { x: cx - a + t, y: cy - t }, { x: cx - a, y: cy }, { x: cx + a, y: cy }, { x: cx + a - t, y: cy + t }, { x: cx + a, y: cy }, { x: cx + a - t, y: cy - t }]);
      else dr.poly("S-TEXT", [{ x: cx - t, y: cy - a + t }, { x: cx, y: cy - a }, { x: cx + t, y: cy - a + t }, { x: cx, y: cy - a }, { x: cx, y: cy + a }, { x: cx - t, y: cy + a - t }, { x: cx, y: cy + a }, { x: cx + t, y: cy + a - t }]);
      dr.text("S-TEXT", cx, cy + 1.2 * th, `${p.mark}  HC${pc.depth}`, { ha: "c", h: th * 1.2 });
    }
    const X1 = m.xs[m.xs.length - 1], Y1 = m.ys[m.ys.length - 1], seen = /* @__PURE__ */ new Set();
    const rows = [["MARK", "UNIT", "SPAN (mm)", "LOAD BESIDES SELF-WEIGHT (kN/m2)", "M,Ed (kNm per m)", "V,Ed (kN per m)", "BAYS"]];
    for (const p of pc.panels) if (!seen.has(p.mark)) {
      seen.add(p.mark);
      rows.push([p.mark, `HC${pc.depth} + ${pc.topping} topping`, String(Math.round(p.span)), p.super.toFixed(2), p.M.toFixed(1), p.V.toFixed(1), String(pc.panels.filter((q) => q.mark === p.mark).length)]);
    }
    const H = dr.table(besidePlan(dr, X1), Y1, [10, 30, 16, 44, 24, 22, 10].map((v) => v * th), rows);
    dr.notes(besidePlan(dr, X1), Y1 - H - 3 * th, "NOTES", [
      `Precast prestressed hollow-core units ${pc.depth} mm deep, 1200 mm wide, with ${pc.topping} mm structural topping (mesh \xD86 c/c 200). Arrows show the span.`,
      "The unit depth is chosen from typical span ranges. THE SUPPLIER MUST CONFIRM the units for the moment, shear and load in the table, and for fire and deflection.",
      `Self-weight taken as ${pc.selfWeight} kN/m2 for the units; total dead load ${d.slab.gk.toFixed(2)} kN/m2, design load ${d.slab.n.toFixed(2)} kN/m2.`,
      "Bearing: at least 75 mm on concrete beams, on a mortar bed or neoprene strip. Units bear on the beams at the ends of their span only.",
      "Tie the floor together: bars in the joints and topping lapped to the perimeter beams, and the topping mesh continuous over the supporting beams.",
      "Openings and cut units need trimmer angles designed by the supplier. Prop the units during topping if the supplier requires it."
    ]);
    dr.frame(P.project, "Precast floor: unit selection for confirmation by the supplier");
    return dr;
  }

  // src/core/draft/siteworks.ts
  var bar2 = (b) => `\xD8${b.dia} c/c ${b.spacing}`;
  function siteWorks(m, d) {
    const dr = new Drawing("S-09", "RETAINING WALL, BASEMENT WALL AND WATER TANK", 50), th = dr.th, P = d.params;
    let x0 = 0;
    const lead = (x, y, dx, dy, text) => {
      dr.line("S-TEXT", x, y, x + dx, y + dy);
      dr.text("S-TEXT", x + dx + (dx >= 0 ? 0.3 : -0.3) * th, y + dy, text, { va: "m", ha: dx >= 0 ? "l" : "r" });
    };
    const r = d.retaining;
    if (r && r.ok) {
      const c = 40, yt = r.H, xs = r.toe, xe = r.toe + r.ts;
      dr.text("S-TEXT", 0, yt + 9 * th, `CANTILEVER RETAINING WALL  -  retained height ${r.H} mm${r.length ? `, length ${(r.length / 1e3).toFixed(1)} m` : ""}`, { h: th * 1.5 });
      dr.poly("S-CONC", [{ x: 0, y: 0 }, { x: xs, y: 0 }, { x: xs, y: yt }, { x: xe, y: yt }, { x: xe, y: 0 }, { x: r.B, y: 0 }, { x: r.B, y: -r.tb }, { x: 0, y: -r.tb }], true);
      dr.rect("S-OPEN", -100, -r.tb - 50, r.B + 100, -r.tb);
      if (r.key) {
        dr.rect("S-CONC", xs, -r.tb - r.key, xe + 100, -r.tb);
        dr.poly("S-REBAR", [{ x: xs + 50, y: -r.tb + 100 }, { x: xs + 50, y: -r.tb - r.key + 50 }, { x: xe + 50, y: -r.tb - r.key + 50 }, { x: xe + 50, y: -r.tb + 100 }]);
        dr.text("S-TEXT", xe + 160, -r.tb - r.key / 2, `SHEAR KEY ${r.key} deep, \xD812 c/c 200 U-bars`, { va: "m", h: th * 0.8 });
      }
      dr.line("S-GRID", xe, yt, r.B + 1500, yt);
      dr.text("S-TEXT", xe + 300, yt + 0.4 * th, `RETAINED GROUND, surcharge ${P.surcharge} kPa`, { h: th * 0.8 });
      dr.line("S-GRID", -1200, 300, xs, 300);
      dr.text("S-TEXT", -1200, 300 + 0.4 * th, "GROUND", { h: th * 0.8 });
      const xm = xe - c - r.stem.dia / 2, xo = xs + c + 5, yb = -r.tb + 50 + 10;
      dr.poly("S-REBAR", [{ x: xm, y: yt - c }, { x: xm, y: yb }, { x: 60, y: yb }]);
      dr.poly("S-REBAR", [{ x: xo, y: yt - c }, { x: xo, y: -r.tb / 2 }]);
      for (let y = 150; y < yt - c; y += r.horiz.spacing) {
        dr.circle("S-REBAR", xm - 16, y, 5, true);
        dr.circle("S-REBAR", xo + 14, y, 5, true);
      }
      dr.poly("S-REBAR", [{ x: r.B - 60, y: -r.tb + 250 }, { x: r.B - 60, y: -60 }, { x: Math.max(60, xs - 500), y: -60 }]);
      dr.poly("S-REBAR", [{ x: 60, y: -r.tb + 250 }, { x: 60, y: yb + 25 }, { x: Math.min(r.B - 60, xe + 600), y: yb + 25 }]);
      for (let x = 150; x < r.B - 100; x += 200) {
        dr.circle("S-REBAR", x, -76, 5, true);
        dr.circle("S-REBAR", x, yb + 45, 5, true);
      }
      lead(xm, yt * 0.55, 6 * th, 2 * th, `${bar2(r.stem)} VERTICAL, EARTH FACE (main)`);
      lead(xm - 16, yt * 0.35, 6 * th, 0, `${bar2(r.horiz)} HORIZONTAL, EACH FACE`);
      lead(xo, yt * 0.75, -5 * th, 2 * th, `${bar2(r.stemOuter)} VERTICAL, OUTER FACE`);
      lead(r.B - r.heel / 2, -60, 6 * th, -5 * th - r.tb, `${bar2(r.heelTop)} HEEL, TOP`);
      lead(r.toe / 2, yb + 25, -5 * th, -4 * th, `${bar2(r.toeBottom)} TOE, BOTTOM`);
      dr.line("S-OPEN", xs, 450, xe, 500);
      dr.line("S-OPEN", xs, 500, xe, 550);
      lead(xe + 80, 520, 8 * th, -2.5 * th, "\xD8100 weep holes at 2 m; 300 free-draining fill behind");
      dr.dimH(0, xs, -r.tb - 50 - 3 * th);
      dr.dimH(xs, xe, -r.tb - 50 - 3 * th);
      dr.dimH(xe, r.B, -r.tb - 50 - 3 * th);
      dr.dimH(0, r.B, -r.tb - 50 - 6.5 * th);
      dr.dimV(0, yt, -1200 - 3 * th);
      dr.dimV(-r.tb, 0, -1200 - 3 * th);
      const rows = [
        ["CHECK", "VALUE", "REQUIRED"],
        ["Overturning, factor of safety", r.fsOverturn.toFixed(2), "2.00 or more"],
        ["Sliding, factor of safety", r.fsSlide.toFixed(2), "1.50 or more"],
        ["Eccentricity of the base reaction", `${r.e.toFixed(0)} mm`, `${(r.B / 6).toFixed(0)} mm or less`],
        ["Bearing pressure max / min", `${r.qMax.toFixed(0)} / ${r.qMin.toFixed(0)} kPa`, `${P.soilBearing} kPa or less`],
        ["Stem moment / shear (ULS)", `${r.mStem.toFixed(1)} kNm/m, ${r.vStem.toFixed(1)} kN/m`, "-"],
        ["Heel / toe moment (ULS)", `${r.mHeel.toFixed(1)} / ${r.mToe.toFixed(1)} kNm/m`, "-"]
      ];
      const yT = -r.tb - 50 - 11 * th, H = dr.table(-1200 - 3 * th, yT, [44, 40, 26].map((v) => v * th), rows);
      dr.notes(-1200 - 3 * th, yT - H - 3 * th, "RETAINING WALL NOTES", [
        `Backfill: unit weight ${P.soilDensity} kN/m3, angle of shearing resistance ${P.soilPhi} degrees (Ka = ${r.Ka.toFixed(2)}), base friction ${r.mu.toFixed(2)}. ALL ASSUMED.`,
        "Drained backfill: no water pressure is allowed for. The drainage shown is essential.",
        r.key ? `Sliding is resisted by base friction and a ${r.key} mm shear key cast against undisturbed ground; soil in front of the toe is ignored.` : "Sliding is resisted by base friction alone; soil in front of the toe is ignored.",
        "Cover 40 mm (earth faces 50 mm on the base).",
        "Lap the main stem bars above the kicker; alternate bars may stop at mid-height plus an anchorage length.",
        "Movement joints at 10 m, contraction joints at 5 m. Backfill only after 28 days, in 300 mm layers."
      ]);
      x0 = Math.max(r.B + 1500, 110 * th) + 45 * th;
    }
    const bw = d.basement;
    if (bw && bw.ok) {
      const c = 40, t = bw.t, H = bw.H, hs = d.slab.h;
      dr.text("S-TEXT", x0, H + hs + 9 * th, `BASEMENT WALL  -  ${H} mm of retained soil, wall ${t} mm thick`, { h: th * 1.5 });
      dr.poly("S-CONC", [{ x: x0, y: -400 }, { x: x0, y: H + hs }, { x: x0 + t + 1500, y: H + hs }]);
      dr.poly("S-CONC", [{ x: x0 + t + 1500, y: H }, { x: x0 + t, y: H }, { x: x0 + t, y: 0 }, { x: x0 + t + 1500, y: 0 }]);
      dr.line("S-CONC", x0 - 300, -400, x0 + t + 1500, -400);
      dr.line("S-CONC", x0 - 300, -400, x0 - 300, 0);
      dr.line("S-CONC", x0 - 300, 0, x0, 0);
      dr.line("S-GRID", x0 - 1800, H + hs, x0, H + hs);
      dr.text("S-TEXT", x0 - 1800, H + hs + 0.4 * th, `GROUND, surcharge ${P.surcharge} kPa`, { h: th * 0.8 });
      dr.text("S-TEXT", x0 + t + 300, H + hs / 2, "GROUND FLOOR SLAB (props the wall)", { va: "m", h: th * 0.8 });
      dr.text("S-TEXT", x0 + t + 300, -200, "BASEMENT FLOOR / RAFT", { va: "m", h: th * 0.8 });
      const xo = x0 + c + bw.outer.dia / 2, xi = x0 + t - c - bw.inner.dia / 2;
      dr.poly("S-REBAR", [{ x: xo + 900, y: -340 }, { x: xo, y: -340 }, { x: xo, y: H + hs - c }, { x: xo + 700, y: H + hs - c }]);
      dr.poly("S-REBAR", [{ x: xi + 600, y: -60 }, { x: xi, y: -60 }, { x: xi, y: H + hs - 80 }]);
      for (let y = 200; y < H; y += bw.horiz.spacing) {
        dr.circle("S-REBAR", xo + 15, y, 5, true);
        dr.circle("S-REBAR", xi - 15, y, 5, true);
      }
      lead(xo, H * 0.25, -5 * th, 2 * th, `${bar2(bw.outer)} VERTICAL, EARTH FACE`);
      lead(xi, H * 0.55, 6 * th, 2 * th, `${bar2(bw.inner)} VERTICAL, INSIDE FACE`);
      lead(xi - 15, H * 0.4, 6 * th, 0, `${bar2(bw.horiz)} HORIZONTAL, EACH FACE`);
      dr.dimV(0, H, x0 - 1800 - 3 * th);
      dr.dimH(x0, x0 + t, -400 - 3 * th);
      const rowsB = [
        ["ITEM", "VALUE", "LIMIT"],
        ["Earth pressure at the base / surcharge pressure", `${bw.p0.toFixed(1)} / ${bw.ps.toFixed(1)} kPa (K0 = ${bw.K0.toFixed(2)})`, "-"],
        ["Moment at the base / in the span (ULS)", `${bw.mBase.toFixed(1)} / ${bw.mSpan.toFixed(1)} kNm/m`, "-"],
        ["Shear at the base (ULS)", `${bw.vBase.toFixed(1)} kN/m`, "no links needed"],
        ["Crack width, earth face / inside face", `${bw.wkOuter.toFixed(2)} / ${bw.wkInner.toFixed(2)} mm`, "0.30 mm"]
      ];
      const yT = -400 - 8 * th, Hh = dr.table(x0 - 1800 - 3 * th, yT, [50, 46, 22].map((v) => v * th), rowsB);
      dr.notes(x0 - 1800 - 3 * th, yT - Hh - 3 * th, "BASEMENT WALL NOTES", [
        "The wall spans from the basement floor to the ground floor slab: do NOT backfill until that slab is cast and cured.",
        "At-rest earth pressure on drained backfill. No ground water pressure: if the water table can rise above the basement floor, the wall and floor need redesign.",
        "Tank the earth face (membrane and protection board) and drain the backfill to an outlet. Water bar in every construction joint.",
        "Cover 40 mm. Lap vertical bars above a 150 mm kicker. Columns in the wall line are cast with it.",
        `The wall runs round the building: about ${(bw.length / 1e3).toFixed(0)} m. The basement floor is the foundation raft, or a ground slab between footings.`
      ]);
      x0 += Math.max(t + 1500, 118 * th) + 45 * th;
    }
    for (const t of d.tanks.filter((q) => q.ok)) {
      const c = 40, w = t.B, ti = t.t, yt = t.height, xa = x0 + ti, xb = xa + w;
      const what = `${t.type === "buried" ? "BURIED " : t.type === "elevated" ? "ELEVATED " : ""}${t.shape === "circular" ? "CIRCULAR " : ""}WATER TANK  ${t.shape === "circular" ? `${t.L} diameter` : `${t.L} x ${t.B}`} internal, water depth ${t.depth} mm, ${t.volume.toFixed(1)} m3`;
      dr.text("S-TEXT", x0 - 150, yt + (t.cover ? t.cover.h : 0) + 9 * th, `${what}  -  SECTION ACROSS`, { h: th * 1.5 });
      if (t.type === "buried") {
        dr.line("S-GRID", x0 - 2500, yt, x0, yt);
        dr.line("S-GRID", xb + ti, yt, xb + ti + 2500, yt);
        dr.text("S-TEXT", x0 - 2500, yt + 0.4 * th, "GROUND", { h: th * 0.8 });
      }
      if (t.staging) {
        const sg = t.staging, yb = -t.tBase, yg = yb - sg.height;
        for (const xc of [x0 + sg.col / 2, xb + ti - sg.col / 2]) {
          dr.rect("S-CONC", xc - sg.col / 2, yg, xc + sg.col / 2, yb - 50);
          dr.rect("S-CONC", xc - sg.footing / 2, yg - 500, xc + sg.footing / 2, yg);
        }
        for (let i = 1; i <= sg.braces; i++) {
          const y = yg + sg.height * i / (sg.braces + 1);
          dr.rect("S-BEAM", x0 + sg.col, y - 200, xb + ti - sg.col, y + 200);
        }
        dr.line("S-GRID", x0 - 2e3, yg, xb + ti + 2e3, yg);
        dr.text("S-TEXT", xb + ti + 300, yg + sg.height / 2, `STAGING ${sg.height} high: 4 columns ${sg.col} x ${sg.col}, ${sg.nBars}\xD8${sg.barDia}, links \xD88 c/c 150`, { va: "m", h: th * 0.85 });
        dr.text("S-TEXT", xb + ti + 300, yg + sg.height / 2 - 1.8 * th, `brace beams ${sg.brace.b} x ${sg.brace.h} both ways at ${sg.braces} level(s), ${sg.brace.n}\xD816 top and bottom, links \xD88 c/c 150; pad footings ${sg.footing} x ${sg.footing} x 500`, { va: "m", h: th * 0.85 });
        dr.text("S-TEXT", xb + ti + 300, yg + sg.height / 2 - 3.6 * th, `lateral force ${sg.F.toFixed(0)} kN: column ${sg.N.toFixed(0)} kN (${sg.dN.toFixed(0)} kN from overturning) with ${sg.M.toFixed(0)} kNm; brace ${sg.brace.M.toFixed(0)} kNm`, { va: "m", h: th * 0.85 });
      }
      dr.poly("S-CONC", [{ x: x0 - 150, y: -t.tBase }, { x: x0 - 150, y: 0 }, { x: x0, y: 0 }, { x: x0, y: yt }, { x: xa, y: yt }, { x: xa, y: 150 }, { x: xa + 150, y: 0 }, { x: xb - 150, y: 0 }, { x: xb, y: 150 }, { x: xb, y: yt }, { x: xb + ti, y: yt }, { x: xb + ti, y: 0 }, { x: xb + ti + 150, y: 0 }, { x: xb + ti + 150, y: -t.tBase }], true);
      dr.rect("S-OPEN", x0 - 250, -t.tBase - 50, xb + ti + 250, -t.tBase);
      dr.line("S-SLAB", xa, t.depth, xb, t.depth);
      dr.text("S-TEXT", (xa + xb) / 2, t.depth + 0.4 * th, "TOP WATER LEVEL", { ha: "c", h: th * 0.8 });
      if (t.cover) {
        dr.rect("S-CONC", x0, yt, xb + ti, yt + t.cover.h);
        dr.line("S-REBAR", x0 + 30, yt + 30, xb + ti - 30, yt + 30);
        lead((xa + xb) / 2, yt + 30, 4 * th, t.cover.h + 3 * th, `ROOF ${t.cover.h} THICK: ${bar2(t.cover.bar)} short way, ${bar2(t.cover.barLong)} long way, bottom`);
      }
      for (const [xw, sgn] of [[xa, 1], [xb, -1]]) {
        const xi = xw - sgn * (c + t.vert.dia / 2), xo = xw - sgn * (ti - c - 5);
        dr.poly("S-REBAR", [{ x: xi, y: yt - c }, { x: xi, y: -c - 10 }, { x: xi + sgn * 900, y: -c - 10 }]);
        dr.poly("S-REBAR", [{ x: xo, y: yt - c }, { x: xo, y: -t.tBase + 60 }, { x: xo + sgn * 600, y: -t.tBase + 60 }]);
        for (let y = 250; y < yt - c; y += t.horiz.spacing) {
          dr.circle("S-REBAR", xi - sgn * 15, y, 5, true);
          dr.circle("S-REBAR", xo + sgn * 15, y, 5, true);
        }
      }
      dr.line("S-REBAR", x0 - 100, -c - 25, xb + ti + 100, -c - 25);
      dr.line("S-REBAR", x0 - 100, -t.tBase + 45, xb + ti + 100, -t.tBase + 45);
      lead(xa + c, yt * 0.5, 5 * th, 3 * th, `${bar2(t.vert)} VERTICAL, WATER FACE`);
      lead(xa + c - 15, yt * 0.3, 5 * th, 0, `${bar2(t.horiz)} HORIZONTAL, EACH FACE`);
      lead(x0 + c, yt * 0.7, -5 * th, 2 * th, `${bar2(t.vertOuter)} VERTICAL, OUTER FACE`);
      lead((xa + xb) / 2, -c - 25, 3 * th, -t.tBase - 5 * th, `FLOOR ${t.tBase} THICK: ${bar2(t.base)} each way, top and bottom`);
      lead(xa + 75, 75, 4 * th, 4 * th, "150 x 150 splay");
      dr.dimH(x0, xa, -t.tBase - 50 - 3 * th);
      dr.dimH(xa, xb, -t.tBase - 50 - 3 * th);
      dr.dimH(xb, xb + ti, -t.tBase - 50 - 3 * th);
      dr.dimV(0, t.depth, x0 - 150 - 3 * th);
      dr.dimV(0, yt, x0 - 150 - 6.5 * th);
      dr.dimV(-t.tBase, 0, x0 - 150 - 3 * th);
      const rows = [
        ["ITEM", "VALUE", "LIMIT"],
        ["Wall / floor thickness", `${t.t} / ${t.tBase} mm`, "-"],
        ["Wall moment at the base, ULS / service", `${t.mVert.toFixed(1)} / ${t.mVertSer.toFixed(1)} kNm/m`, "-"],
        ["Crack width, vertical bars", `${t.wkVert.toFixed(3)} mm`, `${t.wkLimit.toFixed(3)} mm`],
        ["Horizontal moment / tension, service", `${t.mHoriz.toFixed(1)} kNm/m, ${t.tHoriz.toFixed(1)} kN/m`, "-"],
        ["Crack width, horizontal bars", `${t.wkHoriz.toFixed(3)} mm`, `${t.wkLimit.toFixed(3)} mm`],
        ["Shear at the base of the wall", `${t.vBase.toFixed(1)} kN/m`, "no links needed"],
        ...t.shape === "circular" ? [["Hoop tension at the base (service)", `${t.hoop.toFixed(1)} kN per m height`, "horizontal bars are the hoops"]] : [],
        ...t.type === "buried" ? [["Wall moment from earth, tank empty (ULS)", `${t.mEarth.toFixed(1)} kNm/m`, t.shape === "circular" ? "ring compression" : "outer face bars"], ...t.floatFs !== null ? [["Flotation, tank empty", t.floatFs.toFixed(2), "1.10 or more"]] : []] : [],
        ...t.staging ? [["Floor slab moment (ULS)", `${t.staging.mFloor.toFixed(1)} kNm/m`, `floor ${t.tBase} thick`]] : [],
        ["Ground pressure, tank full", `${t.bearing.toFixed(0)} kPa`, t.staging ? "on the staging footings" : `${P.soilBearing} kPa`]
      ];
      const yT = -t.tBase - 50 - 8 * th - (t.staging ? t.staging.height + 500 + 4 * th : 0), H = dr.table(x0 - 150 - 6.5 * th, yT, [46, 42, 22].map((v) => v * th), rows);
      dr.notes(x0 - 150 - 6.5 * th, yT - H - 3 * th, "WATER TANK NOTES", [
        t.type === "buried" ? "Buried tank: designed full with no soil support, and empty with earth pressure and surcharge outside. Backfill evenly all round." : t.type === "elevated" ? "Elevated tank: the walls span as deep beams between the four columns; add 3\xD816 extra bottom bars in each wall over its full length." : "Tank stands on the ground with no soil against the walls.",
        ...t.shape === "circular" ? ["Circular wall: the horizontal bars are continuous hoops; lap them 60 diameters and stagger the laps round the tank."] : [],
        "Designed to ES EN 1992-3, tightness class 1. Cover 40 mm. Use C30/37 or better with a water-cement ratio of 0.5 or less.",
        "Walls are cantilevers from the floor: cast a 150 mm kicker with the floor and fit a PVC water bar in every construction joint.",
        "Horizontal bars are continuous round the corners: lap them away from the corners, and add L-bars at each corner on both faces.",
        "No movement joints. Cure for 14 days and test for water tightness before any finishes or backfill.",
        `Plan location${t.fromLayout ? " as shown on the architectural layout" : " to be fixed by the architect"}.`
      ]);
      x0 = xb + ti + 150 + 80 * th;
    }
    dr.frame(P.project, "Retaining wall to ES EN 1992-1-1 and ES EN 1997-1 practice; tank to ES EN 1992-3");
    return dr;
  }
  function typicalDetails(d) {
    var _a, _b, _c, _d;
    const dr = new Drawing("S-10", "TYPICAL DETAILS", 20), th = dr.th, P = d.params, mat = d.mat;
    const lbd = (dia) => Math.ceil(dia / 4 * (mat.fyd / mat.fbd) / 10) * 10, lap = (dia) => Math.ceil(1.5 * lbd(dia) / 50) * 50;
    const W = 62 * th, title = (i, s) => dr.text("S-TEXT", i * W, 0, s, { h: th * 1.3 });
    const note = (i, y, lines) => lines.forEach((s, k) => dr.text("S-TEXT", i * W, y - k * 1.7 * th, s, { h: th * 0.85 }));
    const cDia = (_b = (_a = d.columnTypes[d.columnTypes.length - 1]) == null ? void 0 : _a.design.dia) != null ? _b : 16, bDia = (_d = (_c = d.beamTypes[0]) == null ? void 0 : _c.topDia) != null ? _d : 16;
    title(0, "1. LINKS, HOOKS AND BENDS");
    {
      const x = 200, y = -700, b = 300, h = 450;
      dr.rect("S-LINK", x, y - h, x + b, y);
      dr.line("S-LINK", x + b, y, x + b - 90, y - 90);
      dr.line("S-LINK", x + b - 40, y, x + b - 130, y - 90);
      dr.text("S-TEXT", x + b + 60, y - 60, "135\xB0 hooks, 10\xD8 (min 70) straight", { h: th * 0.85 });
      dr.text("S-TEXT", x + b + 60, y - 60 - 1.7 * th, "alternate the hook corner along the member", { h: th * 0.85 });
      dr.poly("S-REBAR", [{ x, y: y - h - 500 }, { x: x + 600, y: y - h - 500 }, { x: x + 600, y: y - h - 250 }]);
      dr.text("S-TEXT", x + 680, y - h - 400, "90\xB0 bend: 12\xD8 straight after the bend", { h: th * 0.85 });
      dr.poly("S-LINK", [{ x: x + 60, y: y - h - 800 }, { x, y: y - h - 860 }, { x: x + 600, y: y - h - 860 }, { x: x + 540, y: y - h - 800 }]);
      dr.text("S-TEXT", x + 680, y - h - 860, "cross-tie: 135\xB0 one end, 90\xB0 the other, alternated", { h: th * 0.85 });
      note(0, y - h - 1150, ["Inside bend diameter: 4\xD8 for bars up to \xD816, 7\xD8 above.", "Links and ties: 4\xD8.", `Nominal covers: slab ${P.coverSlab}, beam ${P.coverBeam}, column ${P.coverCol}, footing ${P.coverFooting} mm.`]);
    }
    title(1, "2. BEAM TO EDGE COLUMN");
    {
      const x = W + 300, y = -500, cw = 400, bh = 500, c = 40;
      dr.line("S-CONC", x, y, x, y - 1700);
      dr.line("S-CONC", x + cw, y, x + cw, y - 500);
      dr.line("S-CONC", x + cw, y - 500 - bh, x + cw, y - 1700);
      dr.line("S-CONC", x + cw, y - 500, x + 1800, y - 500);
      dr.line("S-CONC", x + cw, y - 500 - bh, x + 1800, y - 500 - bh);
      dr.poly("S-REBAR", [{ x: x + 1800, y: y - 500 - c }, { x: x + c + 30, y: y - 500 - c }, { x: x + c + 30, y: y - 500 - bh + 120 }]);
      dr.poly("S-REBAR", [{ x: x + 1800, y: y - 500 - bh + c }, { x: x + c + 60, y: y - 500 - bh + c }, { x: x + c + 60, y: y - 500 - 130 }]);
      for (const xx of [x + c, x + cw - c]) dr.line("S-REBAR", xx, y, xx, y - 1700);
      for (let yy = y - 80; yy > y - 1700; yy -= 110) dr.line("S-LINK", x + c - 10, yy, x + cw - c + 10, yy);
      note(1, y - 1900, [
        `Beam top bars: full anchorage ${lbd(bDia)} mm (\xD8${bDia}) measured from the column face,`,
        "   taken to the far face and bent down. Bottom bars bent up the same way.",
        "Column links continue through the joint at the critical-zone spacing.",
        "Beam bars pass inside the column bars; do not crank them in the joint."
      ]);
    }
    title(2, "3. COLUMN BAR LAP");
    {
      const x = 2 * W + 400, y = -400, cw = 400, c = 40, L = lap(cDia);
      dr.line("S-CONC", x, y, x, y - 2300);
      dr.line("S-CONC", x + cw, y, x + cw, y - 2300);
      dr.line("S-CONC", x - 700, y - 1500, x, y - 1500);
      dr.line("S-CONC", x + cw, y - 1500, x + cw + 700, y - 1500);
      dr.line("S-CONC", x - 700, y - 1650, x, y - 1650);
      dr.line("S-CONC", x + cw, y - 1650, x + cw + 700, y - 1650);
      for (const s of [0, 1]) {
        const xo = s ? x + cw - c : x + c, xi = s ? xo - 30 : xo + 30;
        dr.poly("S-REBAR", [{ x: xo, y: y - 2300 }, { x: xo, y: y - 1750 }, { x: xi, y: y - 1500 }, { x: xi, y: y - 1500 + L }]);
        dr.line("S-REBAR", xo, y - 1500, xo, y);
      }
      for (let yy = y - 1480; yy < y - 1500 + L; yy += 90) dr.line("S-LINK", x + c - 10, yy, x + cw - c + 10, yy);
      dr.dimV(y - 1500, y - 1500 + L, x + cw + 900, `lap ${L}`);
      note(2, y - 2500, [`Lap ${L} mm for \xD8${cDia}; other sizes as the table on S-05.`, "Lower bars cranked 1 in 10 below the floor to pass inside the upper bars.", "Links at the critical-zone spacing over the whole lap.", "Lap no more than half the bars at one level where the steel exceeds 2 %."]);
    }
    title(3, "4. OPENING IN A SLAB");
    {
      const x = 3 * W + 700, y = -900, a = 800, b = 600, e = 500;
      dr.rect("S-OPEN", x, y - b, x + a, y);
      dr.line("S-OPEN", x, y, x + a, y - b);
      dr.line("S-OPEN", x, y - b, x + a, y);
      for (const o of [-60, -110]) {
        dr.line("S-REBAR", x - e, y - o - 170 + 60, x + a + e, y - o - 170 + 60);
        dr.line("S-REBAR", x - e, y - b + o + 110, x + a + e, y - b + o + 110);
        dr.line("S-REBAR", x + o + 110 - 170, y + e, x + o + 110 - 170, y - b - e);
        dr.line("S-REBAR", x + a - o - 110 + 170 - 110, y + e, x + a - o - 110 + 170 - 110, y - b - e);
      }
      for (const [cx, cy, sx, sy] of [[x, y, -1, 1], [x + a, y, 1, 1], [x, y - b, -1, -1], [x + a, y - b, 1, -1]]) dr.line("S-REBAR", cx + sx * 80 - sx * 250, cy + sy * 80 + sy * 250, cx + sx * 80 + sx * 250, cy + sy * 80 - sy * 250);
      note(3, y - b - e - 300, ["Openings up to 150 mm: move the bars aside, do not cut them.", "Up to 1000 mm: 2\xD812 each side, top and bottom, extended one lap length", "   past the opening, plus 1\xD812 across each corner, top and bottom.", "Replace at least the area of the bars cut. Larger openings need trimmer beams."]);
    }
    title(4, "5. BAR CURTAILMENT (CONTINUOUS BEAMS AND SLABS)");
    {
      const x = 4 * W + 100, y = -900, L = 1500;
      dr.line("S-CONC", x, y, x + 2 * L, y);
      dr.line("S-CONC", x, y - 250, x + 2 * L, y - 250);
      for (const sx of [x, x + L, x + 2 * L]) {
        dr.line("S-CONC", sx - 60, y - 250, sx - 60, y - 550);
        dr.line("S-CONC", sx + 60, y - 250, sx + 60, y - 550);
      }
      dr.line("S-REBAR", x + 20, y - 210, x + 2 * L - 20, y - 210);
      dr.line("S-REBAR", x + L - 0.3 * L, y - 40, x + L + 0.3 * L, y - 40);
      dr.poly("S-REBAR", [{ x: x + 20, y: y - 160 }, { x: x + 20, y: y - 40 }, { x: x + 0.2 * L, y: y - 40 }]);
      dr.poly("S-REBAR", [{ x: x + 2 * L - 20, y: y - 160 }, { x: x + 2 * L - 20, y: y - 40 }, { x: x + 2 * L - 0.2 * L, y: y - 40 }]);
      dr.dimH(x + L - 0.3 * L, x + L, y + 2 * th, "0.3 L");
      dr.dimH(x + L, x + L + 0.3 * L, y + 2 * th, "0.3 L");
      dr.dimH(x, x + 0.2 * L, y + 2 * th, "0.2 L");
      dr.dimH(x, x + L, y - 550 - 2 * th, "L");
      note(4, y - 550 - 5 * th, [
        "Top bars over an interior support: 0.3 L each side, L being the longer adjacent span.",
        "Top bars at an end support: 0.2 L, anchored into the support.",
        "Bottom bars run the full span and at least 10\xD8 past the face of every support.",
        "Lap top bars near mid-span and bottom bars near supports; stagger laps.",
        "Construction joints in beams and slabs: within the middle third of the span."
      ]);
    }
    const Y2 = -72 * th, title2 = (i, t2) => dr.text("S-TEXT", i * W, Y2, t2, { h: th * 1.3 });
    const note2 = (i, y, lines) => lines.forEach((t2, k) => dr.text("S-TEXT", i * W, y - k * 1.7 * th, t2, { h: th * 0.85 }));
    title2(0, "6. SECONDARY BEAM ON A PRIMARY BEAM");
    {
      const x = 300, y = Y2 - 500, pw = 300, ph = 550, sh = 400;
      dr.rect("S-CONC", x + 700, y - ph, x + 700 + pw, y);
      dr.line("S-CONC", x, y, x + 700, y);
      dr.line("S-CONC", x, y - sh, x + 700, y - sh);
      dr.line("S-CONC", x + 700 + pw, y, x + 1700, y);
      dr.line("S-CONC", x + 700 + pw, y - sh, x + 1700, y - sh);
      dr.line("S-REBAR", x, y - 45, x + 1700, y - 45);
      dr.poly("S-REBAR", [{ x, y: y - sh + 45 }, { x: x + 700 + pw - 50, y: y - sh + 45 }]);
      dr.poly("S-REBAR", [{ x: x + 1700, y: y - sh + 45 }, { x: x + 750, y: y - sh + 45 }]);
      for (const xx of [x + 560, x + 630, x + 700 + pw + 70, x + 700 + pw + 140]) dr.line("S-LINK", xx, y - 40, xx, y - sh + 40);
      dr.rect("S-LINK", x + 740, y - ph + 40, x + 700 + pw - 40, y - 40);
      note2(0, y - ph - 250, [
        "Secondary beam bottom bars sit ABOVE the primary beam bottom bars and run",
        "   through, or are anchored a full anchorage length into, the primary beam.",
        "Hanger links: two extra closed links each side of the junction, in both beams,",
        "   to carry the secondary beam reaction up into the primary beam.",
        "Top bars of the secondary beam pass over the primary beam top bars."
      ]);
    }
    title2(1, "7. SLAB ON AN INTERIOR AND AN EDGE BEAM");
    {
      const x = W + 200, y = Y2 - 600, hs = 150, bw = 250, bh = 450;
      dr.poly("S-CONC", [{ x, y }, { x: x + 2600, y }, { x: x + 2600, y: y - bh }, { x: x + 2600 - bw, y: y - bh }, { x: x + 2600 - bw, y: y - hs }, { x: x + 1300 + bw / 2, y: y - hs }, { x: x + 1300 + bw / 2, y: y - bh }, { x: x + 1300 - bw / 2, y: y - bh }, { x: x + 1300 - bw / 2, y: y - hs }, { x, y: y - hs }]);
      dr.line("S-REBAR", x, y - hs + 30, x + 2570, y - hs + 30);
      dr.poly("S-REBAR", [{ x: x + 1300 - 700, y: y - 30 - 70 }, { x: x + 1300 - 700, y: y - 30 }, { x: x + 1300 + 700, y: y - 30 }, { x: x + 1300 + 700, y: y - 30 - 70 }]);
      dr.poly("S-REBAR", [{ x: x + 2600 - 600, y: y - 30 - 70 }, { x: x + 2600 - 600, y: y - 30 }, { x: x + 2570, y: y - 30 }, { x: x + 2570, y: y - bh + 80 }]);
      dr.dimH(x + 1300, x + 2e3, y + 2 * th, "0.3 L");
      dr.dimH(x + 2e3, x + 2600, y + 2 * th, "0.2 L");
      note2(1, y - bh - 250, [
        "Bottom bars: at least half continue into the support, lapped over interior beams.",
        "Top bars over an interior beam extend 0.3 L each side, ends turned down onto chairs.",
        "At an edge beam the top bars are bent down into the beam for a full anchorage.",
        `Distribution bars under all top bars. Slab cover ${P.coverSlab} mm top and bottom.`
      ]);
    }
    title2(2, "8. GROUND FLOOR SLAB ON FILL");
    {
      const x = 2 * W + 200, y = Y2 - 700;
      dr.rect("S-CONC", x, y - 120, x + 1400, y);
      dr.line("S-REBAR", x + 30, y - 50, x + 1370, y - 50);
      dr.rect("S-OPEN", x, y - 170, x + 1400, y - 120);
      dr.rect("S-OPEN", x, y - 420, x + 1400, y - 170);
      dr.line("S-CONC", x + 700, y, x + 700, y - 40);
      dr.text("S-TEXT", x + 1450, y - 60, "120 slab, \xD88 c/c 200 both ways, 40 top cover", { va: "m", h: th * 0.85 });
      dr.text("S-TEXT", x + 1450, y - 145, "50 blinding + polythene sheet", { va: "m", h: th * 0.85 });
      dr.text("S-TEXT", x + 1450, y - 300, "250 compacted hardcore on compacted fill", { va: "m", h: th * 0.85 });
      note2(2, y - 600, [
        "Not a structural slab: it bears on the fill and is separate from the frame.",
        "Sawn joints 40 mm deep at 4.5 m each way, within 24 hours of casting.",
        "Isolate it from columns and walls with 10 mm compressible board.",
        "Under heavy storage or vehicles the slab needs its own design."
      ]);
    }
    title2(3, "9. COLUMN STARTERS IN A FOOTING");
    {
      const x = 3 * W + 300, y = Y2 - 500, cw = 300, fw = 1800, fh = 450;
      dr.poly("S-CONC", [{ x: x + fw / 2 - cw / 2, y }, { x: x + fw / 2 - cw / 2, y: y - 900 }, { x, y: y - 900 }, { x, y: y - 900 - fh }, { x: x + fw, y: y - 900 - fh }, { x: x + fw, y: y - 900 }, { x: x + fw / 2 + cw / 2, y: y - 900 }, { x: x + fw / 2 + cw / 2, y }]);
      dr.poly("S-REBAR", [{ x: x + 50, y: y - 900 - fh + 250 }, { x: x + 50, y: y - 900 - fh + 60 }, { x: x + fw - 50, y: y - 900 - fh + 60 }, { x: x + fw - 50, y: y - 900 - fh + 250 }]);
      for (const sgn of [-1, 1]) dr.poly("S-REBAR", [{ x: x + fw / 2 + sgn * (cw / 2 - 45) + sgn * 300, y: y - 900 - fh + 85 }, { x: x + fw / 2 + sgn * (cw / 2 - 45), y: y - 900 - fh + 85 }, { x: x + fw / 2 + sgn * (cw / 2 - 45), y }]);
      for (let yy = y - 100; yy > y - 900 - 250; yy -= 110) dr.line("S-LINK", x + fw / 2 - cw / 2 + 40, yy, x + fw / 2 + cw / 2 - 40, yy);
      dr.dimV(y - 900, y - 900 + lap(cDia), x + fw / 2 + cw / 2 + 500, `lap ${lap(cDia)}`);
      note2(3, y - 900 - fh - 250, [
        "Starters match the column bars in number and size and stand on the bottom mat",
        "   with 300 mm feet, tied in place with at least two links inside the footing.",
        `Starters project one lap length (${lap(cDia)} mm for \xD8${cDia}) above the footing or tie beam.`,
        `Footing cover ${P.coverFooting} mm on 50 mm lean concrete; never cast against bare soil.`
      ]);
    }
    title2(4, "10. LINTELS OVER OPENINGS IN BLOCK WALLS");
    {
      const x = 4 * W + 100, y = Y2 - 400, wall = P.wallLoadExt / Math.max(2, (P.storeyHeight - 500) / 1e3), bw = 200;
      const rowsL = [["OPENING", "b x h", "BOTTOM", "TOP", "LINKS", "BEARING", "M,Ed kNm"]];
      for (const L of [900, 1200, 1500, 1800, 2400, 3e3]) {
        const span = (L + 200) / 1e3;
        for (let h = 150; h <= 400; h += 50) {
          const d2 = h - 25 - 6 - 6, W1 = wall * span * (0.866 * span) / 2, M = 1.35 * (W1 * span / 6 + 25 * bw * h / 1e6 * span * span / 8), f3 = flexure(M, bw, d2, mat);
          const As = Math.max(f3.As, asMin(bw, d2, mat)), pick8 = [10, 12, 14, 16].map((dia) => ({ dia, n: Math.max(2, Math.ceil(As / barArea(dia))) })).find((o) => o.n <= 3);
          if (!f3.ok || !pick8 || (L + 200) / d2 > 20) continue;
          rowsL.push([`up to ${L}`, `${bw} x ${h}`, `${pick8.n}\xD8${pick8.dia}`, "2\xD88", "\xD86 c/c 150", L <= 1800 ? "200 each end" : "300 each end", M.toFixed(1)]);
          break;
        }
      }
      dr.table(x, y, [9, 8, 6, 5, 9, 10, 7].map((v) => v * th), rowsL);
      note2(4, y - rowsL.length * 2.2 * th - 2 * th, ["For 200 mm block walls with at least one opening width of wall above the lintel.", "Load: the 60 degree triangle of wall above, and the lintel itself.", "Where a floor or beam bears within that triangle, or the wall above is shorter,", "   design the lintel as a beam for the actual load."]);
    }
    const Y3 = -140 * th, title3 = (i, t3) => dr.text("S-TEXT", i * W, Y3, t3, { h: th * 1.3 });
    const wrap3 = (s) => {
      const out = [];
      let line = "";
      for (const w of s.split(" ")) {
        if ((line + w).length > 86 && line.trim()) {
          out.push(line.trimEnd());
          line = "   ";
        }
        line += w + " ";
      }
      out.push(line.trimEnd());
      return out;
    };
    const note3 = (i, y, lines) => lines.flatMap(wrap3).forEach((t3, k) => dr.text("S-TEXT", i * W, y - k * 1.7 * th, t3, { h: th * 0.85 }));
    title3(0, "11. MANHOLE / INSPECTION CHAMBER");
    {
      const x = 300, y = Y3 - 500, wi = 1e3, tw = 150, dp = 1500;
      dr.poly("S-CONC", [{ x, y }, { x, y: y - dp - 150 }, { x: x + wi + 2 * tw, y: y - dp - 150 }, { x: x + wi + 2 * tw, y }, { x: x + wi + tw, y }, { x: x + wi + tw, y: y - dp }, { x: x + tw, y: y - dp }, { x: x + tw, y }], true);
      dr.rect("S-CONC", x - 100, y, x + 400, y + 150);
      dr.rect("S-CONC", x + wi + 2 * tw - 400, y, x + wi + 2 * tw + 100, y + 150);
      dr.poly("S-REBAR", [{ x: x + 75, y: y - 40 }, { x: x + 75, y: y - dp - 110 }, { x: x + wi + 2 * tw - 75, y: y - dp - 110 }, { x: x + wi + 2 * tw - 75, y: y - 40 }]);
      dr.dimH(x + tw, x + wi + tw, y - dp - 150 - 2.5 * th, "1000 x 1000");
      dr.dimV(y - dp, y, x - 3 * th, "up to 1500");
      note3(0, y - dp - 150 - 6 * th, ["Walls and base 150 mm, C25/30: \xD810 c/c 200 both ways in the middle of the wall, bent into the base.", "Cover slab 150 mm with \xD812 c/c 150 both ways bottom, 2\xD812 trimmers round a 600 x 600 opening;", "   heavy-duty cover and frame where vehicles pass.", "Deeper than 1500 mm, or in a road: 200 mm walls with \xD812 c/c 200 each face, and step irons at 300 mm.", "Benching in mass concrete to half the pipe diameter, falling 1 in 12 to the channel."]);
    }
    if (P.septicUsers > 0) {
      const vol = (180 * P.septicUsers + 2e3) / 1e3, dpt = 1.5, wd = Math.max(0.9, Math.ceil(Math.sqrt(vol / dpt / 3) * 10) / 10), len = Math.ceil(vol / dpt / wd * 10) / 10;
      title3(2, "12. SEPTIC TANK");
      const x = 2 * W + 300, y = Y3 - 500, k = 0.5, Lk = len * 1e3 * k, Dk = (dpt + 0.3) * 1e3 * k, tw = 200 * k;
      dr.rect("S-CONC", x, y - Dk - tw, x + Lk + 2 * tw, y + tw * 0.75);
      dr.rect("S-CONC", x + tw, y - Dk, x + Lk + tw, y);
      dr.line("S-CONC", x + tw + Lk * 2 / 3, y - Dk, x + tw + Lk * 2 / 3, y - 150 * k);
      dr.line("S-SLAB", x + tw, y - 300 * k, x + Lk + tw, y - 300 * k);
      dr.text("S-TEXT", x + tw + Lk / 3, y - Dk / 2, "CHAMBER 1", { ha: "c", h: th * 0.8 });
      dr.text("S-TEXT", x + tw + Lk * 5 / 6, y - Dk / 2, "CHAMBER 2", { ha: "c", h: th * 0.8 });
      dr.dimH(x + tw, x + Lk + tw, y - Dk - tw - 2.5 * th, `${Math.round(len * 1e3)} (width ${Math.round(wd * 1e3)})`);
      dr.dimV(y - Dk, y - 300 * k, x - 3 * th, `liquid ${dpt * 1e3}`);
      note3(2, y - Dk - tw - 6 * th, [
        `For ${P.septicUsers} people: capacity ${vol.toFixed(1)} m3 (180 litres a person + 2000). Internal ${Math.round(len * 1e3)} x ${Math.round(wd * 1e3)} mm, liquid depth ${dpt * 1e3} mm, 300 mm air space.`,
        "Two chambers, two-thirds and one-third of the length, joined by slots at mid-depth. T-pipes at inlet and outlet; outlet 75 mm below inlet.",
        "Walls and base 200 mm reinforced concrete, \xD810 c/c 150 each face both ways; cover slab 150 mm with \xD812 c/c 150 and an access cover over each chamber.",
        'Structurally this is a buried tank: design it with the water tank option set to "buried" if it is deeper than 2 m or under traffic.',
        "At least 15 m from wells and 3 m from buildings. Soakaway or drain field sized from a percolation test."
      ]);
    }
    title3(1, "13. PIPE SLEEVE THROUGH A BEAM");
    {
      const x = W + 200, y = Y3 - 700, L = 2400, h = 500, sx = x + L / 2, sy = y - h / 2, dia = 150;
      dr.rect("S-CONC", x, y - h, x + L, y);
      dr.circle("S-OPEN", sx, sy, dia / 2);
      dr.line("S-REBAR", x + 40, y - 45, x + L - 40, y - 45);
      dr.line("S-REBAR", x + 40, y - h + 45, x + L - 40, y - h + 45);
      for (const sgn of [-1, 1]) for (let i = 0; i < 3; i++) {
        const lx = sx + sgn * (dia / 2 + 50 + i * 50);
        dr.line("S-LINK", lx, y - 30, lx, y - h + 30);
      }
      dr.dimV(y - h, y, x - 2 * th, "h");
      dr.dimH(sx - dia / 2, sx + dia / 2, y - h - 2 * th, "d");
      dr.text("S-TEXT", sx + dia / 2 + 260, y - h / 2, "sleeve d not more than h/3", { va: "m", h: th * 0.85 });
      note3(1, y - h - 6 * th, [
        "Sleeves only where shown or approved by the engineer: cast in, never cored afterwards.",
        "Diameter not more than one third of the beam depth, centred in the middle third of the depth.",
        "Clear of each support by at least the beam depth, and of the next sleeve by three diameters.",
        "3 extra closed links \xD810 at 50 on each side of the sleeve. Main bars are neither cut nor moved."
      ]);
    }
    title3(3, "14. CONSTRUCTION JOINT IN A BEAM OR SLAB");
    {
      const x = 3 * W + 200, y = Y3 - 800, L = 2600, h = 400, jx = x + L / 3;
      dr.rect("S-CONC", x, y - h, x + L, y);
      dr.poly("S-TITLE", [{ x: jx, y: y + 80 }, { x: jx, y: y - h * 0.35 }, { x: jx + 60, y: y - h * 0.5 }, { x: jx, y: y - h * 0.65 }, { x: jx, y: y - h - 80 }]);
      dr.line("S-REBAR", x + 40, y - 45, x + L - 40, y - 45);
      dr.line("S-REBAR", x + 40, y - h + 45, x + L - 40, y - h + 45);
      dr.dimH(x, jx, y - h - 3 * th, "L/3");
      dr.dimH(x, x + L, y - h - 6 * th, "span L");
      dr.text("S-TEXT", jx + 120, y + 1.2 * th, "joint with a shear key, square to the member", { h: th * 0.85 });
      note3(3, y - h - 10 * th, [
        "At one third of the span, never in a critical zone beside a column.",
        "All bars run through the joint; laps only where the drawings show them.",
        "Face roughened to 3 mm amplitude, cleaned of laitance and wetted before the next pour.",
        "No horizontal joint in a beam, slab or wall. Columns: joints at the floor and under the beam soffit only."
      ]);
    }
    title3(4, "15. BLOCK WALL TIED TO THE FRAME");
    {
      const x = 4 * W + 300, y = Y3 - 600, cw = 300, wl = 1800, wt = 200;
      dr.rect("S-CONC", x, y - cw, x + cw, y);
      dr.rect("S-SLAB", x + cw, y - cw / 2 - wt / 2, x + cw + wl, y - cw / 2 + wt / 2);
      for (const dy of [-40, 40]) dr.line("S-REBAR", x + cw - 120, y - cw / 2 + dy, x + cw + 600, y - cw / 2 + dy);
      dr.text("S-TEXT", x + cw + 650, y - cw / 2 + 2.2 * th, "2\xD88 ties, 600 long, every 3rd course", { h: th * 0.85 });
      dr.text("S-TEXT", x, y + 1.2 * th, "PLAN AT A COLUMN", { h: th * 0.85 });
      const ey = y - cw - 900;
      dr.rect("S-CONC", x, ey, x + 1700, ey + 250);
      dr.rect("S-SLAB", x + 150, ey - 700, x + 1550, ey - 30);
      dr.text("S-TEXT", x + 1750, ey - 15, "20 mm soft joint under beam", { va: "m", h: th * 0.85 });
      dr.text("S-TEXT", x, ey + 250 + 1.2 * th, "ELEVATION UNDER A BEAM", { h: th * 0.85 });
      note3(4, ey - 700 - 4 * th, [
        "Ties are cast into the column, or galvanised frame ties are fixed to it, at 600 mm vertical centres.",
        "A wall longer than 4.0 m or higher than 3.0 m has a 200 x 200 stiffener column (4\xD812, links \xD88 c/c 200)",
        "   at 4.0 m centres and a 200 mm band beam (4\xD810) at lintel level.",
        "The soft joint is filled with compressible board and pointed with sealant, so that the frame does not bear on the wall."
      ]);
    }
    dr.cells = { w: W, rowY: [0, Y2, Y3], h: 72 * th, cols: 4, rows: 3 };
    dr.maxScale = 25;
    dr.frame(P.project, "Standard details to ES EN 1992-1-1:2015 section 8 and 9");
    return dr;
  }

  // src/core/draft/stairs.ts
  function stairDetails(m, d) {
    var _a, _b, _c;
    const dr = new Drawing("S-07", "STAIR DETAILS", 25), th = dr.th, P = d.params, c = P.coverSlab, bw = P.beamWidth;
    let y0 = 0;
    for (const st of [...d.stairs, ...(_a = d.stairVariants) != null ? _a : []]) {
      const { L, La, F, Lb, R, G, nf, t } = st, H2 = nf * R, sec = Math.hypot(R, G) / G;
      const hbA = (_c = (_b = d.beams.find((b) => st.entrySpan && b.line.spans.includes(st.entrySpan))) == null ? void 0 : _b.h) != null ? _c : d.flat ? d.slab.h : 400, hbB = st.beam.h;
      const Y = (z) => y0 + z, off = (tt) => tt * (sec - 1) * G / R;
      const soffit = (s, tt = t) => (s - La) * R / G - tt * sec;
      const lap = anchorage(st.main.dia, d.mat).lap;
      dr.text("S-TEXT", -bw / 2, Y(H2 + 9 * th), `STAIR ${st.mark}  -  between axes ${st.axes}  -  SECTION THROUGH A FLIGHT, SCALE 1:${dr.scale}`, { h: th * 1.5 });
      const top = [{ x: -bw / 2 - 700, y: Y(0) }, { x: La, y: Y(0) }];
      for (let i = 1; i <= nf; i++) {
        top.push({ x: La + (i - 1) * G, y: Y(i * R) });
        top.push({ x: i < nf ? La + i * G : L + bw / 2, y: Y(i * R) });
      }
      dr.poly("S-CONC", top);
      const k1 = La + off(t), k2 = Math.min(La + nf * G + off(t), L - bw / 2);
      dr.poly("S-CONC", [
        { x: -bw / 2 - 700, y: Y(-d.slab.h) },
        { x: -bw / 2, y: Y(-d.slab.h) },
        { x: -bw / 2, y: Y(-hbA) },
        { x: bw / 2, y: Y(-hbA) },
        { x: bw / 2, y: Y(-t) },
        { x: k1, y: Y(-t) },
        { x: k2, y: Y(H2 - t) },
        { x: L - bw / 2, y: Y(H2 - t) },
        { x: L - bw / 2, y: Y(H2 - hbB) },
        { x: L + bw / 2, y: Y(H2 - hbB) },
        { x: L + bw / 2, y: Y(H2) }
      ]);
      dr.text("S-TEXT", 0, Y(-hbA - 1.5 * th), "FLOOR BEAM", { ha: "c", h: th * 0.8 });
      dr.text("S-TEXT", L, Y(H2 - hbB - 1.5 * th), `LANDING BEAM ${st.beam.b}x${st.beam.h}`, { ha: "c", h: th * 0.8 });
      const tb = t - c - st.main.dia / 2, kb1 = La + off(tb);
      const sTop = Math.min(La + (H2 - c + tb * sec) * G / R, L - 2 * c), kb2 = La + nf * G + off(tb);
      dr.poly("S-REBAR", [
        { x: -bw / 2 + c, y: Y(-tb + 150) },
        { x: -bw / 2 + c, y: Y(-tb) },
        { x: kb1, y: Y(-tb) },
        { x: sTop, y: Y(soffit(sTop, tb)) },
        { x: L + bw / 2 - c, y: Y(soffit(sTop, tb)) },
        { x: L + bw / 2 - c, y: Y(soffit(sTop, tb) - 150) }
      ]);
      dr.poly("S-REBAR", [{ x: kb2 - lap, y: Y(H2 - tb) }, { x: L + bw / 2 - c - 30, y: Y(H2 - tb) }, { x: L + bw / 2 - c - 30, y: Y(H2 - tb + 100) }]);
      const topLen = Math.min(0.3 * L, La - 50);
      dr.poly("S-REBAR", [{ x: -bw / 2 + c + 30, y: Y(-c - 150) }, { x: -bw / 2 + c + 30, y: Y(-c - st.top.dia / 2) }, { x: topLen, y: Y(-c - st.top.dia / 2) }]);
      const dot = (s, z) => dr.circle("S-REBAR", s, Y(z), st.dist.dia / 2, true), up = (st.main.dia + st.dist.dia) / 2;
      for (let s = bw / 2 + 50; s < kb1; s += st.dist.spacing) dot(s, -tb + up);
      for (let s = kb1 + 80; s < kb2 - 80; s += st.dist.spacing / sec) dot(s, soffit(s, tb) + up * sec);
      for (let s = kb2 + 50; s < L - bw / 2; s += st.dist.spacing) dot(s, H2 - tb + up);
      const sm = La + 0.45 * F, lead = (s, z, dx, dz, text) => {
        dr.line("S-TEXT", s, Y(z), s + dx, Y(z + dz));
        dr.text("S-TEXT", s + dx + (dx >= 0 ? 0.3 : -0.3) * th, Y(z + dz), text, { va: "m", ha: dx >= 0 ? "l" : "r" });
      };
      lead(sm, soffit(sm, tb), 6 * th, -5 * th, `\xD8${st.main.dia} c/c ${st.main.spacing} MAIN BARS (bottom)`);
      lead(sm - 500, soffit(sm - 500, tb) + up * sec, 9 * th, -9.5 * th, `\xD8${st.dist.dia} c/c ${st.dist.spacing} DISTRIBUTION`);
      lead(topLen * 0.6, -c, -1 * th, 5 * th, `\xD8${st.top.dia} c/c ${st.top.spacing} TOP, L = ${Math.round(topLen + bw / 2)}`);
      lead(sTop + 150, soffit(sTop, tb), -2 * th, 4.5 * th, "main bars carried into the top of the landing");
      lead(kb2 - lap / 2, H2 - tb, 5 * th, -6 * th, `landing bars \xD8${st.main.dia} c/c ${st.main.spacing}, lap ${lap}`);
      lead(La + 0.2 * F, soffit(La + 0.2 * F), -4 * th, -6 * th, `WAIST ${t}`);
      const yd = -Math.max(hbA, t) - 5 * th;
      dr.dimH(0, La, Y(yd));
      dr.dimH(La, La + F, Y(yd), `${nf - 1} x ${G} = ${Math.round(F)}`);
      dr.dimH(La + F, L, Y(yd));
      dr.dimH(0, L, Y(yd - 3.5 * th));
      dr.dimV(Y(0), Y(H2), L + bw / 2 + 18 * th, `${nf} x ${R.toFixed(1)} = ${Math.round(H2)}`);
      const W = st.wellWidth, yp = y0 + yd - 12 * th - W;
      dr.text("S-TEXT", 0, yp + W + 2 * th, `PLAN  (flight width ${st.width}, ${st.n} risers of ${R.toFixed(1)} per storey, going ${G})`, { h: th * 1.2 });
      dr.rect("S-CONC", 0, yp, L, yp + W);
      const f22 = W - st.width, one = st.flights === 1;
      if (!one) dr.rect("S-OPEN", La, yp + st.width, La + F, yp + f22);
      else dr.line("S-CONC", La, yp + st.width, La + F, yp + st.width);
      for (let i = 0; i < nf; i++) {
        const s = La + i * G;
        dr.line("S-CONC", s, yp, s, yp + st.width);
        if (!one) dr.line("S-CONC", s, yp + f22, s, yp + W);
      }
      const arrow = (xa, xb, y, label) => {
        const sgn = xb > xa ? 1 : -1, a = th;
        dr.line("S-TEXT", xa, y, xb, y);
        dr.poly("S-TEXT", [{ x: xb - sgn * a, y: y + a / 2 }, { x: xb, y }, { x: xb - sgn * a, y: y - a / 2 }]);
        dr.text("S-TEXT", xa - sgn * 0.5 * th, y, label, { va: "m", ha: sgn > 0 ? "r" : "l" });
      };
      arrow(La - 300, La + F + 300, yp + st.width / 2, "UP");
      if (!one) arrow(La + F + 300, La - 300, yp + f22 + st.width / 2, "UP");
      dr.text("S-TEXT", La / 2, yp + W / 2, "FLOOR", { ha: "c", va: "m" });
      dr.text("S-TEXT", La / 2, yp + W / 2 - 1.6 * th, "LANDING", { ha: "c", va: "m" });
      dr.text("S-TEXT", L - Lb / 2, yp + W / 2, one ? "UPPER" : "MID", { ha: "c", va: "m" });
      dr.text("S-TEXT", L - Lb / 2, yp + W / 2 - 1.6 * th, "LANDING", { ha: "c", va: "m" });
      dr.dimV(yp, yp + st.width, -3 * th);
      if (!one) dr.dimV(yp + f22, yp + W, -3 * th);
      dr.dimH(0, La, yp - 3 * th);
      dr.dimH(La, La + F, yp - 3 * th);
      dr.dimH(La + F, L, yp - 3 * th);
      const endAxis = (low) => {
        const i = st.dir === "X" ? st.axes.split(" / ")[0] : st.axes.split(" / ")[1];
        return i.split("-")[low ? 0 : 1];
      };
      const used = dr.notes(L + bw / 2 + 22 * th, Y(H2 + 4 * th), `${st.mark} DATA`, [
        `Floor landing at axis ${endAxis(st.entryLow)}, ${st.flights === 1 ? "upper floor" : "mid landing"} at axis ${endAxis(!st.entryLow)} (${st.entryRead ? "from the UP mark of the architectural plan" : "assumed: confirm with the architect"}).`,
        d.stairVariants && d.stairVariants.length ? `This design is for the storey(s) ${Math.round(st.storeyH)} mm high (${st.storeysN} of them).` : "",
        st.asDrawn ? `Flights as drawn on the architectural plan: ${st.nf} risers each, going ${st.G} mm, width ${st.width} mm. Landings ${Math.round(st.La)} and ${Math.round(st.Lb)} mm${st.landingsDrawn ? ", as drawn" : ": shared equally in the bay, because the drawn flights do not reach its beams"}.` : `Flights set out by the app (${st.nf} risers each, going ${st.G} mm): the plan did not give them, or they did not fit this storey height.`,
        `Span ${Math.round(L)} mm between the floor beam and the mid-landing beam. Waist and landings ${t} mm.`,
        `Load: gk ${st.gk.toFixed(2)} + qk ${st.qk.toFixed(2)} kN/m2, design ${st.w.toFixed(2)} kN/m2. M = ${st.M.toFixed(1)} kNm/m, V = ${st.V.toFixed(1)} kN/m.`,
        `Span/depth ${st.ld.toFixed(1)} against limit ${st.ldLimit.toFixed(1)}.`,
        "",
        st.flights === 1 ? `One straight flight from floor to floor. TOP BEAM at the upper floor, ${st.beam.b} x ${st.beam.h}, span ${Math.round(st.beam.span)} (take the larger of this and the floor beam there):` : `LANDING BEAM at mid-storey (+${Math.round(st.beam.level)} above each floor), ${st.beam.b} x ${st.beam.h}, span ${Math.round(st.beam.span)}:`,
        `   ${st.beam.nBot}\xD8${st.beam.botDia} bottom, 2\xD812 top, links \xD8${st.beam.linkDia} c/c ${st.beam.s}.  M = ${st.beam.M.toFixed(1)} kNm, V = ${st.beam.V.toFixed(1)} kN.`,
        "   It spans between the two columns at the mid-landing end and is cast with them.",
        "",
        st.flights === 1 ? `Nominal cover ${c} mm.` : `Nominal cover ${c} mm. Both flights are reinforced the same.`,
        "At the upper kink the bars must cross as drawn: never bend one bar round the inside of the corner.",
        "Steps are plain concrete cast with the waist; finishes by the architect."
      ]);
      y0 = yp - 16 * th - H2;
    }
    dr.frame(P.project, "Stairs designed to ES EN 1992-1-1:2015");
    return dr;
  }

  // src/core/draft/walls.ts
  function wallDetails(m, d) {
    const dr = new Drawing("S-08", "SHEAR WALL DETAILS", 20), th = dr.th, P = d.params, L = d.lateral, c = P.coverCol;
    let y0 = 0;
    for (const { design: w } of L.wallTypes) {
      const { lw, t, lc } = w, where = L.walls.filter((o) => o.mark === w.mark).map((o) => o.wall.dir === "X" ? `axis ${m.yLabels[nearest2(m.ys, o.wall.y)]}` : `axis ${m.xLabels[nearest2(m.xs, o.wall.x)]}`);
      dr.text("S-TEXT", 0, y0 + t + 9 * th, `SHEAR WALL ${w.mark}   ${lw} x ${t}   -   ${[...new Set(where)].join(", ")}   -   HORIZONTAL SECTION, SCALE 1:${dr.scale}`, { h: th * 1.5 });
      dr.rect("S-CONC", 0, y0, lw, y0 + t);
      const yh = c + w.webH.dia / 2;
      dr.poly("S-REBAR", [{ x: c, y: y0 + yh }, { x: lw - c, y: y0 + yh }, { x: lw - c, y: y0 + t - yh }, { x: c, y: y0 + t - yh }], true);
      const e = c + w.webH.dia + w.diaB / 2 + 4, nf = w.nB / 2;
      for (const end of [0, 1]) {
        const X = (v) => end ? lw - v : v;
        dr.rect("S-LINK", X(c + w.webH.dia), y0 + c + w.webH.dia, X(lc), y0 + t - c - w.webH.dia);
        for (let i = 0; i < nf; i++) {
          const x = X(e + (lc - 2 * e + c) * i / (nf - 1));
          dr.circle("S-REBAR", x, y0 + e, w.diaB / 2, true);
          dr.circle("S-REBAR", x, y0 + t - e, w.diaB / 2, true);
          if (i > 0 && i < nf - 1) dr.line("S-LINK", x, y0 + c + w.webH.dia, x, y0 + t - c - w.webH.dia);
        }
        dr.line("S-GRID", X(lc), y0 - 2 * th, X(lc), y0 + t + 2 * th);
        dr.dimH(Math.min(X(0), X(lc)), Math.max(X(0), X(lc)), y0 - 4 * th);
        dr.text("S-TEXT", X(lc / 2), y0 + t + 4.6 * th, `${w.nB}\xD8${w.diaB}`, { ha: "c" });
        dr.text("S-TEXT", X(lc / 2), y0 + t + 2.6 * th, `links \xD8${w.linkDia} c/c ${w.sLink}`, { ha: "c", h: th * 0.85 });
      }
      const ev = c + w.webH.dia + w.webV.dia / 2, nw = Math.max(1, Math.floor((lw - 2 * lc) / w.webV.spacing));
      for (let i = 1; i <= nw; i++) {
        const x = lc + (lw - 2 * lc) * i / (nw + 1);
        dr.circle("S-REBAR", x, y0 + ev, w.webV.dia / 2, true);
        dr.circle("S-REBAR", x, y0 + t - ev, w.webV.dia / 2, true);
      }
      dr.dimH(lc, lw - lc, y0 - 4 * th);
      dr.dimH(0, lw, y0 - 7.5 * th);
      dr.dimV(y0, y0 + t, -3 * th);
      dr.text("S-TEXT", lw / 2, y0 + t + 4.6 * th, `WEB: \xD8${w.webV.dia} c/c ${w.webV.spacing} vertical, each face`, { ha: "c" });
      dr.text("S-TEXT", lw / 2, y0 + t + 2.6 * th, `\xD8${w.webH.dia} c/c ${w.webH.spacing} horizontal, each face, outside the vertical bars`, { ha: "c", h: th * 0.85 });
      dr.text("S-TEXT", lc / 2, y0 - 2.2 * th, "BOUNDARY", { ha: "c", h: th * 0.8 });
      dr.text("S-TEXT", lw - lc / 2, y0 - 2.2 * th, "BOUNDARY", { ha: "c", h: th * 0.8 });
      y0 -= t + 24 * th;
    }
    const rows = [["MARK", "LENGTH x THK", "NO.", "GOVERNS", "V,Ed (kN)", "M,Ed (kNm)", "M,Rd (kNm)", "N (kN) min / max", "BOUNDARY", "BOUNDARY BARS", "BOUNDARY LINKS", "WEB VERT. (E.F.)", "WEB HORIZ. (E.F.)", "CRITICAL HT"]];
    for (const { design: w, count } of L.wallTypes) {
      const same = L.walls.filter((o) => o.mark === w.mark), mx = (f3) => Math.max(...same.map(f3));
      rows.push([
        w.mark,
        `${w.lw} x ${w.t}`,
        String(count),
        w.governs,
        mx((o) => o.VEd).toFixed(0),
        mx((o) => o.M).toFixed(0),
        w.MRd.toFixed(0),
        `${w.Nmin.toFixed(0)} / ${mx((o) => o.Nmax).toFixed(0)}`,
        String(w.lc),
        `${w.nB}\xD8${w.diaB}`,
        `\xD8${w.linkDia} c/c ${w.sLink}`,
        `\xD8${w.webV.dia} c/c ${w.webV.spacing}`,
        `\xD8${w.webH.dia} c/c ${w.webH.spacing}`,
        String(w.hcr)
      ]);
    }
    const H = dr.table(0, y0, [9, 17, 7, 13, 13, 15, 15, 21, 13, 18, 19, 20, 21, 15].map((v) => v * th), rows);
    const dirLine = (n3, r) => `Direction ${n3}: ${r.nWalls} wall(s); earthquake ${r.seismic.toFixed(0)} kN / ${r.Mseismic.toFixed(0)} kNm, wind (x1.5) ${r.wind.toFixed(0)} kN / ${r.Mwind.toFixed(0)} kNm; eccentricity ${r.ecc.toFixed(0)} mm; drift ${isFinite(r.drift) ? (r.drift * 100).toFixed(2) + " % (limit 0.50 %)" : "not resisted"}.`;
    let yN = y0 - H - 3 * th;
    if (L.coupling.length) {
      dr.text("S-TEXT", 0, yN, "COUPLING BEAMS OVER OPENINGS BETWEEN WALLS", { h: th * 1.3 });
      const hc = dr.table(0, yN - 1.5 * th, [10, 16, 26, 14, 14, 70].map((v) => v * th), [
        ["MARK", "WALLS", "SPAN x WIDTH x DEPTH", "V,Ed (kN)", "M,Ed (kNm)", "REINFORCEMENT"],
        ...L.coupling.map((c2) => [c2.mark, `${c2.a} - ${c2.b}`, `${c2.L} x ${c2.b0} x ${c2.h}`, c2.V.toFixed(0), c2.M.toFixed(0), c2.diagonal ? `DIAGONAL: ${c2.n}\xD8${c2.dia} each way, crossing; \xD88 links c/c 100 round each group; \xD810 c/c 150 face bars` : `${c2.n}\xD8${c2.dia} top and bottom; links \xD8${c2.linkDia} c/c ${c2.linkS}`])
      ]);
      yN -= hc + 5 * th;
    }
    dr.notes(0, yN, "LATERAL LOADS AND NOTES", [
      ...L.joints ? ["Walls that meet at a corner are one section: carry the horizontal bars of each leg round the corner, lap them in the other leg, and tie the corner boundary bars with closed links."] : [],
      ...L.coupling.length ? ["Coupling beam bars are anchored 1.5 x the anchorage length into the walls. Diagonal groups cross at mid-span and are each held by closed links."] : [],
      `Earthquake: ES EN 1998-1 lateral force method. ag = ${P.ag} g, ground type ${P.groundType}, behaviour factor q = ${L.q.toFixed(2)} (DCM uncoupled walls).`,
      `Seismic weight W = ${L.W.toFixed(0)} kN, T1 = ${L.T1.toFixed(2)} s, Sd = ${L.Sd.toFixed(3)} g, base shear Fb = ${L.Fb.toFixed(0)} kN (lambda = ${L.lambda}).`,
      `Wind: peak pressure ${P.windPressure} kN/m2 uniform over the height, force coefficient 1.3, partial factor 1.5.`,
      dirLine("X", L.X),
      dirLine("Y", L.Y),
      d.frame ? "Wall forces are from the 3D frame analysis (walls, columns and beams together), but not less than 70 % of what each wall would take with the frames ignored. N min / max include the axial force a joined or coupled wall gets from the earthquake." : "All lateral load is taken by the walls (frames ignored), shared by stiffness on a rigid floor, with 5 % accidental eccentricity.",
      "Seismic shear is the analysis value x 1.5. Bending is checked at the base with the minimum axial load (wall self-weight).",
      `Boundary links at the stated spacing over the critical height above the foundation; above it \xD8${L.walls[0].linkDia} c/c 200.`,
      "Vertical bars lapped above each floor; laps staggered. Horizontal bars closed round the wall ends with U-bars.",
      `Nominal cover ${c} mm. Walls keep the same section for the full height (${P.storeys} storeys).`,
      "Wall foundations: see S-06. NOT DESIGNED HERE: confinement steel of the wall boundaries by calculation, openings within a wall leg,",
      "   and the diaphragm connection. The engineer must also verify the frames for the drift imposed by the walls."
    ]);
    dr.frame(P.project, "Shear walls to ES EN 1992-1-1 and ES EN 1998-1 (DCM)");
    return dr;
  }
  function nearest2(arr, v) {
    let b = 0;
    arr.forEach((a, i) => {
      if (Math.abs(a - v) < Math.abs(arr[b] - v)) b = i;
    });
    return b;
  }

  // src/core/dxf/reader.ts
  function arcPoints(e, stepDeg = 5) {
    const [c, a, b] = e.pts, r = Math.hypot(a.x - c.x, a.y - c.y), t0 = Math.atan2(a.y - c.y, a.x - c.x);
    let sweep = Math.atan2(b.y - c.y, b.x - c.x) - t0;
    while (sweep <= 1e-9) sweep += 2 * Math.PI;
    const n3 = Math.max(2, Math.ceil(sweep * 180 / Math.PI / stepDeg));
    return Array.from({ length: n3 + 1 }, (_, i) => ({ x: c.x + r * Math.cos(t0 + sweep * i / n3), y: c.y + r * Math.sin(t0 + sweep * i / n3) }));
  }
  function flattenBulges(pts, bulge, closed) {
    if (!bulge.some((b) => Math.abs(b) > 1e-9)) return pts;
    const out = [];
    pts.forEach((p, i) => {
      var _a;
      out.push(p);
      const b = (_a = bulge[i]) != null ? _a : 0, q = pts[(i + 1) % pts.length];
      if (Math.abs(b) < 1e-9 || i === pts.length - 1 && !closed) return;
      const ang = 4 * Math.atan(b), ch = Math.hypot(q.x - p.x, q.y - p.y);
      if (ch < 1e-9) return;
      const r = ch / (2 * Math.sin(Math.abs(ang) / 2)), h = r * Math.cos(Math.abs(ang) / 2) * Math.sign(b);
      const cx = (p.x + q.x) / 2 - h * (q.y - p.y) / ch, cy = (p.y + q.y) / 2 + h * (q.x - p.x) / ch, t0 = Math.atan2(p.y - cy, p.x - cx);
      const n3 = Math.max(1, Math.ceil(Math.abs(ang) * 180 / Math.PI / 5));
      for (let k = 1; k < n3; k++) out.push({ x: cx + r * Math.cos(t0 + ang * k / n3), y: cy + r * Math.sin(t0 + ang * k / n3) });
    });
    return out;
  }
  function parseDxf(text) {
    var _a, _b, _c, _d, _e;
    if (text.startsWith("AC10") && text.includes("\0"))
      throw new Error("This is a binary DWG file. Export it as DXF (AutoCAD: SAVEAS > DXF) and load the DXF.");
    const lines = text.split(/\r?\n/);
    const recs = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const code = parseInt(lines[i].trim(), 10);
      if (isNaN(code)) continue;
      const val = lines[i + 1].trim();
      if (code === 0) recs.push({ type: val.toUpperCase(), codes: [] });
      else if (recs.length) recs[recs.length - 1].codes.push([code, val]);
    }
    if (!recs.some((r) => r.type === "SECTION")) throw new Error("Not a valid ASCII DXF file.");
    const get = (r, c) => {
      var _a2;
      return (_a2 = r.codes.find((k) => k[0] === c)) == null ? void 0 : _a2[1];
    };
    const num = (r, c, d = 0) => {
      var _a2;
      const v = parseFloat((_a2 = get(r, c)) != null ? _a2 : "");
      return isNaN(v) ? d : v;
    };
    let section = "", insUnits = 0;
    const top = [];
    const blocks = /* @__PURE__ */ new Map();
    let block = null;
    let pl = null, plBulge = [];
    const emit = (e) => (block ? block.ents : top).push(e);
    for (const r of recs) {
      if (r.type === "SECTION") {
        section = ((_a = get(r, 2)) != null ? _a : "").toUpperCase();
        if (section === "HEADER") {
          const i = r.codes.findIndex((k) => k[0] === 9 && k[1].toUpperCase() === "$INSUNITS");
          if (i >= 0 && r.codes[i + 1]) insUnits = parseInt(r.codes[i + 1][1], 10) || 0;
        }
        continue;
      }
      if (r.type === "ENDSEC") {
        section = "";
        continue;
      }
      if (section === "BLOCKS") {
        if (r.type === "BLOCK") {
          block = { base: { x: num(r, 10), y: num(r, 20) }, ents: [] };
          blocks.set(((_b = get(r, 2)) != null ? _b : "").toUpperCase(), block);
          continue;
        }
        if (r.type === "ENDBLK") {
          block = null;
          continue;
        }
      } else if (section !== "ENTITIES") continue;
      if (num(r, 67) === 1) continue;
      const layer = (_c = get(r, 8)) != null ? _c : "0";
      switch (r.type) {
        case "LINE":
          emit({ type: "LINE", layer, pts: [{ x: num(r, 10), y: num(r, 20) }, { x: num(r, 11), y: num(r, 21) }] });
          break;
        case "LWPOLYLINE": {
          const pts = [], bl = [], closed = (num(r, 70) & 1) === 1;
          for (const [c, v] of r.codes) {
            if (c === 10) {
              pts.push({ x: parseFloat(v), y: 0 });
              bl.push(0);
            } else if (c === 20 && pts.length) pts[pts.length - 1].y = parseFloat(v);
            else if (c === 42 && pts.length) bl[bl.length - 1] = parseFloat(v) || 0;
          }
          emit({ type: "POLYLINE", layer, pts: flattenBulges(pts, bl, closed), closed });
          break;
        }
        case "POLYLINE":
          pl = { type: "POLYLINE", layer, pts: [], closed: (num(r, 70) & 1) === 1 };
          plBulge = [];
          break;
        case "VERTEX":
          if (pl) {
            pl.pts.push({ x: num(r, 10), y: num(r, 20) });
            plBulge.push(num(r, 42));
          }
          break;
        case "SEQEND":
          if (pl) {
            pl.pts = flattenBulges(pl.pts, plBulge, !!pl.closed);
            emit(pl);
            pl = null;
          }
          break;
        case "ARC": {
          const c = { x: num(r, 10), y: num(r, 20) }, rad = num(r, 40), at = (deg) => ({ x: c.x + rad * Math.cos(deg * Math.PI / 180), y: c.y + rad * Math.sin(deg * Math.PI / 180) });
          emit({ type: "ARC", layer, pts: [c, at(num(r, 50)), at(num(r, 51))], r: rad });
          break;
        }
        case "CIRCLE":
          emit({ type: "CIRCLE", layer, pts: [{ x: num(r, 10), y: num(r, 20) }], r: num(r, 40) });
          break;
        case "TEXT":
        case "MTEXT":
          emit({ type: "TEXT", layer, pts: [{ x: num(r, 10), y: num(r, 20) }], text: (_d = get(r, 1)) != null ? _d : "" });
          break;
        case "INSERT":
          emit({
            type: "TEXT",
            layer,
            pts: [{ x: num(r, 10), y: num(r, 20) }],
            insert: { name: ((_e = get(r, 2)) != null ? _e : "").toUpperCase(), sx: num(r, 41, 1), sy: num(r, 42, 1), rot: num(r, 50) }
          });
          break;
      }
    }
    const entities = [];
    const expand = (e, depth, tf, scale, parentLayer) => {
      const layer = e.layer === "0" && parentLayer ? parentLayer : e.layer;
      if (e.insert) {
        const b = blocks.get(e.insert.name);
        if (!b || depth > 4) return;
        const { sx, sy, rot } = e.insert, o = e.pts[0];
        const cs = Math.cos(rot * Math.PI / 180), sn = Math.sin(rot * Math.PI / 180);
        const tf2 = (p) => {
          const x = (p.x - b.base.x) * sx, y = (p.y - b.base.y) * sy;
          return tf({ x: o.x + x * cs - y * sn, y: o.y + x * sn + y * cs });
        };
        for (const c of b.ents) expand(c, depth + 1, tf2, scale * Math.abs(sx), layer);
        return;
      }
      entities.push({ type: e.type, layer, pts: e.pts.map(tf), closed: e.closed, r: e.r === void 0 ? void 0 : e.r * scale, text: e.text });
    };
    for (const e of top) expand(e, 0, (p) => p, 1);
    return { insUnits, entities, layers: [...new Set(entities.map((e) => e.layer))].sort() };
  }

  // src/core/dxf/writer.ts
  var LTYPE_PATTERNS = {
    CONTINUOUS: [],
    CENTER: [1250, -250, 250, -250],
    DASHED: [300, -150],
    HIDDEN: [150, -75]
  };
  var n = (v) => (Math.round(v * 1e3) / 1e3).toString();
  function toDxf(sheets, extraLayers = {}, arrange = true) {
    const out = [];
    const p = (code, v) => {
      out.push(String(code), typeof v === "number" ? n(v) : v);
    };
    const layers = { ...LAYERS, ...extraLayers };
    for (const s of sheets) for (const e of s.ents)
      if (!layers[e.layer]) layers[e.layer] = { color: 7, ltype: "CONTINUOUS", lw: 0.25 };
    p(0, "SECTION");
    p(2, "HEADER");
    p(9, "$ACADVER");
    p(1, "AC1009");
    p(0, "ENDSEC");
    p(0, "SECTION");
    p(2, "TABLES");
    const lts = Object.keys(LTYPE_PATTERNS);
    p(0, "TABLE");
    p(2, "LTYPE");
    p(70, lts.length);
    for (const lt of lts) {
      const pat = LTYPE_PATTERNS[lt];
      p(0, "LTYPE");
      p(2, lt);
      p(70, 0);
      p(3, lt.toLowerCase());
      p(72, 65);
      p(73, pat.length);
      p(40, pat.reduce((a, b) => a + Math.abs(b), 0));
      for (const d of pat) p(49, d);
    }
    p(0, "ENDTAB");
    p(0, "TABLE");
    p(2, "LAYER");
    p(70, Object.keys(layers).length);
    for (const [name, l] of Object.entries(layers)) {
      p(0, "LAYER");
      p(2, name);
      p(70, 0);
      p(62, l.color);
      p(6, l.ltype);
    }
    p(0, "ENDTAB");
    p(0, "TABLE");
    p(2, "STYLE");
    p(70, 1);
    p(0, "STYLE");
    p(2, "STANDARD");
    p(70, 0);
    p(40, 0);
    p(41, 1);
    p(50, 0);
    p(71, 0);
    p(42, 2.5);
    p(3, "arial.ttf");
    p(4, "");
    p(0, "ENDTAB");
    p(0, "ENDSEC");
    p(0, "SECTION");
    p(2, "ENTITIES");
    let cursor = 0;
    for (const s of sheets) {
      const b = s.bounds();
      const dx = arrange ? cursor - b.minX : 0, dy = arrange ? -b.minY : 0;
      cursor += (b.maxX - b.minX) * 1.05 + 2e3;
      for (const e of s.ents) {
        if (e.t === "line") {
          p(0, "LINE");
          p(8, e.layer);
          p(10, e.a.x + dx);
          p(20, e.a.y + dy);
          p(11, e.b.x + dx);
          p(21, e.b.y + dy);
        } else if (e.t === "poly") {
          p(0, "POLYLINE");
          p(8, e.layer);
          p(66, 1);
          p(70, e.closed ? 1 : 0);
          for (const v of e.pts) {
            p(0, "VERTEX");
            p(8, e.layer);
            p(10, v.x + dx);
            p(20, v.y + dy);
          }
          p(0, "SEQEND");
          p(8, e.layer);
        } else if (e.t === "circle") {
          p(0, "CIRCLE");
          p(8, e.layer);
          p(10, e.c.x + dx);
          p(20, e.c.y + dy);
          p(40, e.r);
        } else if (e.t === "solid") {
          const q = e.pts.length === 3 ? [e.pts[0], e.pts[1], e.pts[2], e.pts[2]] : [e.pts[0], e.pts[1], e.pts[3], e.pts[2]];
          p(0, "SOLID");
          p(8, e.layer);
          q.forEach((v, i) => {
            p(10 + i, v.x + dx);
            p(20 + i, v.y + dy);
          });
        } else {
          const ha = { l: 0, c: 1, r: 2 }[e.ha], va = { b: 0, m: 2, t: 3 }[e.va];
          p(0, "TEXT");
          p(8, e.layer);
          p(10, e.p.x + dx);
          p(20, e.p.y + dy);
          p(40, e.h);
          p(1, e.s.replace(/Ø/g, "%%c"));
          p(50, e.rot);
          p(7, "STANDARD");
          if (ha || va) {
            p(72, ha);
            p(73, va);
            p(11, e.p.x + dx);
            p(21, e.p.y + dy);
          }
        }
      }
    }
    p(0, "ENDSEC");
    p(0, "EOF");
    return out.join("\n") + "\n";
  }

  // src/core/report.ts
  var f = (v, n3 = 1) => v.toFixed(n3);
  function report(m, d) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j, _k;
    const P = d.params, s = d.slab, o = [];
    o.push(
      `# Structural calculation summary: ${P.project}`,
      "",
      "> Machine-generated preliminary design. Gravity loads only. To be checked and approved by a licensed structural engineer.",
      "",
      "## Basis",
      "",
      "- Codes: ES EN 1990:2015 (CES 141), ES EN 1991-1-1:2015, ES EN 1992-1-1:2015 (CES 149), ES EN 1997-1:2015 (CES 158), ES EN 1998-1:2015 (CES 160)" + (P.seismicDCM ? "; DCM detailing" : ""),
      "- The Ethiopian texts have no separate National Annex: the recommended values of the notes are used; alpha_cc = alpha_ct = 0.85 as the Ethiopian notes to 3.1.6 recommend.",
      `- Concrete fck = ${P.fck} MPa (fcd = ${f(d.mat.fcd, 2)} MPa with alpha_cc = ${P.alphaCc}; fbd = ${f(d.mat.fbd, 2)} MPa with alpha_ct = ${(_a = P.alphaCt) != null ? _a : 0.85}); steel fyk = ${P.fyk} MPa (fyd = ${f(d.mat.fyd, 0)} MPa)`,
      `- Exposure ${(_b = P.exposure) != null ? _b : "XC1"} (superstructure) / ${(_c = P.exposureFoundation) != null ? _c : "XC2"} (foundation), structural class S4: nominal covers slab ${P.coverSlab}, beam ${P.coverBeam}, column ${P.coverCol}, footing ${P.coverFooting} mm (4.4.1, Table 4.4N)`,
      ...((_d = d.codeNotes) != null ? _d : []).map((s2) => "- " + s2),
      ...d.lateral ? [`- Seismic mass: Gk + psi_E Qk, psi_E = ${f(d.lateral.psiE, 3)} (phi 0.8 floors, 1.0 roof, psi2 of category ${(_e = P.category) != null ? _e : "A"}); damage limitation nu = ${d.lateral.nu}`] : [],
      `- Loads: slab self-weight ${f(25 * s.h / 1e3, 2)} + finishes ${P.finishes} + partitions ${P.partitions} = gk ${f(s.gk, 2)} kN/m2; qk = ${P.qk} kN/m2; n = 1.35gk + 1.5qk = ${f(s.n, 2)} kN/m2`,
      `- Wall loads on beams: ${P.wallLoadExt} kN/m perimeter, ${P.wallLoadInt} kN/m interior (only where the layout shows a wall)`,
      ...d.setback ? [`- Setback: floors above storey ${d.setback.full} cover only axes ${d.setback.label} (${f(d.setback.areaFrac * 100, 0)} % of the floor area); columns outside stop at storey ${d.setback.full}. Column loads, floor masses, wind and quantities follow this; slab and beam reinforcement is that of the full floor`] : [],
      ...d.stack ? [`- This is the lower block. ${d.stack.storeysAbove} more storey(s) above are built to the upper layout: their ${d.stack.planted.length} columns bring ${f(d.stack.planted.reduce((a, p) => a + p.uls, 0), 0)} kN (ULS) down, ${d.stack.planted.filter((p) => p.on === "column").length} onto columns and ${d.stack.planted.filter((p) => p.on !== "column").length} onto transfer beams (${d.stack.transfers.map((t) => `${t.mark} ${t.b}x${t.h}`).join(", ") || "none"})`] : [],
      `- ${P.storeys} suspended floor(s), storey height ${P.storeyHeights && P.storeyHeights.length ? P.storeyHeights.join(" / ") + " mm (bottom first)" : P.storeyHeight + " mm"}; every floor (including roof) taken with the typical floor load`,
      `- Grid: ${m.xs.length} x ${m.ys.length} axes, ${m.panels.length} slab panels, ${m.beams.length} beam lines, ${m.columns.length} columns`,
      "",
      "## Method",
      "",
      "- Slabs: two-way panels with restrained corners, moment coefficients from the BS 8110 Table 3.14 equations (as used with EC2 in the IStructE manual); one-way panels when ly/lx > 2. Deflection by span/depth, EC2 7.4.2.",
      "- Ribbed slab (when chosen): one-way ribs with hollow blocks spanning the short way of each bay, T-section in span and rectangular at supports, one-way coefficients 0.125 / 0.086 / 0.063; the beams along the rib ends carry the floor.",
      "- Flat slab (when chosen): EC2 Annex I equivalent frame on each column line with pattern loading; supports 75 / 25 % and spans 55 / 45 % between column and middle strips; punching at 2d with beta 1.15 / 1.4 / 1.5; drop panels added if a plain plate fails; column loads from the strip reactions.",
      "- Cantilever slabs: fixed at the edge beam, balcony imposed load and a parapet line load at the tip, deflection with K = 0.4; their load goes onto the edge beam and their top steel runs 1.5 x the projection into the back span.",
      "- Cantilever beams: where a balcony projects further than the set limit, the beam lines that meet it are extended as cantilevers and a tip beam runs along the free edge; the balcony slab is then an ordinary panel. The cantilever root moment is a known end moment in the continuous-beam analysis; deflection uses K = 0.4.",
      "- Secondary beams: added where a bay is wider than the set limit; designed as beams resting on the primary beams, which take their reactions as point loads (converted to the uniform load with the same span moment).",
      "- Beams: continuous over knife-edge supports, three-moment equation, envelope of EC2 5.1.3 load arrangements, no redistribution. Slab loads by 45 degree tributary areas as equivalent UDL. Rectangular section (flange ignored). Shear by the variable strut method, 6.2.3.",
      "- Footings: square pads sized on characteristic load / allowable pressure (+8 % self-weight); bending at the column face, beam shear at d, punching on perimeters up to 2d (EC2 6.4.4).",
      "- Stairs: dog-leg, each flight and its landings a simply supported slab between the floor beam and a mid-storey landing beam; the stair load is carried into those beams and the columns.",
      "- Columns on a property line: a pad that would cross the line is first narrowed and lengthened along the line (still centred); if that needs more than 3:1, a strap footing is designed (footing flush with the line, reaction R = N S / (S - e) from statics, strap beam for the resulting moment and shear), or an eccentric footing on request (pressure N/A (1 + 6e/L) with e <= L/6, moment N e into the tie beam).",
      "- Combined footings (two pads that collide) and strip footings (when chosen, along the direction of the closer columns): rigid method with a linear soil pressure in equilibrium with the column loads; the footing is a beam with bottom steel under the columns and top steel between them; beam shear at d and punching at each column.",
      "- Piles (when chosen): number of piles from the service load and the safe working load per pile entered; caps by bending at the column face and enhanced shear; piles with EN 1536 minimum steel and a concrete stress check.",
      "- Retaining wall (when present): cantilever wall per metre run, Rankine active pressure on drained backfill plus surcharge; factors of safety 2.0 on overturning and 1.5 on sliding, resultant in the middle third, bearing within the allowable; reinforcement at ULS (1.35 earth, 1.5 surcharge).",
      "- Water tank (when present): rectangular, on the ground; walls as cantilevers for full water pressure, horizontal steel for the closed-frame corner moment and direct tension; crack widths to EC2 7.3.4 against the ES EN 1992-3 class 1 limit; minimum steel of 7.3.2 both ways, both faces.",
      "- Shear wall footings: capacity-design actions (wall moment and shear x overstrength); resultant within the middle two-thirds, bearing on the effective length up to the allowable pressure x the earthquake bearing factor, sliding with friction 0.4; lightest footing that passes.",
      "- Raft (when chosen): conventional rigid method; linear bearing pressure from load eccentricity; strips on the column lines as continuous beams under the peak net pressure; punching at 2d at every column; extra steel under shear walls for their base moment.",
      "- Tie beams: axial force zeta x (ag/g) x S x N,Ed (ES EN 1998-5 5.4.1.2) with bending wL2/10 from self-weight and ground-floor walls; 0.4 % minimum steel top and bottom.",
      "- Shear walls: ES EN 1998-1 lateral force method (Type 1 spectrum, DCM uncoupled walls) and a uniform wind pressure; all lateral load to the walls by stiffness with real + 5 % accidental eccentricity; base bending by plane-section analysis with boundary elements, shear with cot(theta) = 1 on 1.5 x the seismic shear.",
      "- 3D frame analysis (default): direct stiffness method with rigid floor diaphragms; cases G, Q, earthquake X / Y with accidental torsion, wind X / Y. Columns are then checked in biaxial bending (EC2 5.8.9) for each combination, with no load multiplier; beam supports are raised for lateral moments, reversal and capacity-design shear.",
      "- Columns (simplified method, when the 3D analysis is off or there are no beams): axial load = beam reactions x floors above + self-weight, multiplied by 1.25 / 1.5 / 2.0 (interior / edge / corner) to allow for frame moments; then bending about the weak axis from the minimum eccentricity, imperfection and (if slender) the second-order moment by nominal curvature, checked against the N-M resistance of the section. Each storey is designed for its own load with the ground-storey size.",
      "",
      d.flat ? `## Flat slab: h = ${s.h} mm` : d.precast ? `## Precast floor: ${s.h} mm overall` : d.ribbed ? `## Ribbed slab: ${d.ribbed.topping} mm topping + ${d.ribbed.hb} mm blocks = ${s.h} mm` : `## Slab: h = ${s.h} mm (d = ${s.dShort} / ${s.dLong} mm)`,
      ""
    );
    if (d.flat) {
      const F = d.flat, worst = F.punch.reduce((a, p) => p.ratio > a.ratio ? p : a);
      o.push(
        `- EC2 Annex I equivalent frame; column strip ${f(F.X.csWidth, 0)} mm (X) / ${f(F.Y.csWidth, 0)} mm (Y); span/depth ${f(F.ld)} against ${f(F.ldLimit)}`,
        F.drop ? `- Drop panels ${F.drop.size} x ${F.drop.size} mm, ${F.drop.h} mm deep overall` : F.links ? `- Punching shear links at ${F.links.columns} column(s): \xD8${F.links.dia}, ${F.links.legs} legs per perimeter, ${F.links.perimeters} perimeters at ${F.links.sr} mm, first at ${F.links.first} mm` : "- No drop panels or punching links needed",
        `- Punching: worst ratio ${f(worst.ratio, 2)} (V = ${f(worst.V, 0)} kN per floor, beta ${worst.beta})`,
        "",
        "| Strip | Layer | X: M (kNm/m) | X: bars | Y: M (kNm/m) | Y: bars |",
        "|---|---|---|---|---|---|",
        `| Column | top | ${f(F.X.mCsTop)} | \xD8${F.X.csTop.dia}@${F.X.csTop.spacing} | ${f(F.Y.mCsTop)} | \xD8${F.Y.csTop.dia}@${F.Y.csTop.spacing} |`,
        `| Column | bottom | ${f(F.X.mCsBot)} | \xD8${F.X.csBot.dia}@${F.X.csBot.spacing} | ${f(F.Y.mCsBot)} | \xD8${F.Y.csBot.dia}@${F.Y.csBot.spacing} |`,
        `| Middle | top | ${f(F.X.mMsTop)} | \xD8${F.X.msTop.dia}@${F.X.msTop.spacing} | ${f(F.Y.mMsTop)} | \xD8${F.Y.msTop.dia}@${F.Y.msTop.spacing} |`,
        `| Middle | bottom | ${f(F.X.mMsBot)} | \xD8${F.X.msBot.dia}@${F.X.msBot.spacing} | ${f(F.Y.mMsBot)} | \xD8${F.Y.msBot.dia}@${F.Y.msBot.spacing} |`
      );
    } else if (d.precast) {
      o.push(
        `Hollow-core units ${d.precast.depth} mm with ${d.precast.topping} mm topping (unit self-weight ${d.precast.selfWeight} kN/m2); selection from typical span ranges, to be confirmed by the supplier.`,
        "",
        "| Mark | Span (m) | M,Ed (kNm/m) | V,Ed (kN/m) |",
        "|---|---|---|---|",
        ...[...new Map(d.precast.panels.map((p) => [p.mark, p])).values()].map((p) => `| ${p.mark} | ${f(p.span / 1e3, 2)} | ${f(p.M)} | ${f(p.V)} |`)
      );
    } else if (d.ribbed) {
      o.push(
        `Ribs ${d.ribbed.bw} mm at ${d.ribbed.spacing} mm centres, d = ${d.ribbed.d} mm.`,
        "",
        "| Panel | Mark | Rib span (m) | Ends continuous | w per rib (kN/m) | M span (kNm) | M support | V (kN) | Bottom | Top | Links \xD86 | l/d | limit |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|"
      );
      for (const r of d.ribbed.ribs) o.push(`| ${m.xLabels[r.panel.ix]}-${m.xLabels[r.panel.ix + 1]} / ${m.yLabels[r.panel.iy]}-${m.yLabels[r.panel.iy + 1]} | ${r.mark} | ${f(r.span / 1e3, 2)} | ${r.cont} | ${f(r.w, 2)} | ${f(r.Msag)} | ${f(r.Mhog)} | ${f(r.V)} | ${r.nBot}\xD8${r.diaBot} | ${r.nTop}\xD8${r.diaTop} | @${r.linkS}${r.linksNeeded ? "" : " (holders)"} | ${f(r.ld)} | ${f(r.ldLimit)} |`);
    } else {
      o.push(
        "| Panel | Mark | lx x ly (m) | Type | m,short (kNm/m) | m,long | As,req short (mm2/m) | Bottom short | Bottom long | l/d | limit |",
        "|---|---|---|---|---|---|---|---|---|---|---|"
      );
    }
    for (const p of s.panels) o.push(`| ${m.xLabels[p.panel.ix]}-${m.xLabels[p.panel.ix + 1]} / ${m.yLabels[p.panel.iy]}-${m.yLabels[p.panel.iy + 1]} | ${p.mark} | ${f(p.panel.lx / 1e3, 2)} x ${f(p.panel.ly / 1e3, 2)} | ${p.type} | ${f(p.mShort)} | ${f(p.mLong)} | ${f(p.asShort, 0)} | \xD8${p.botShort.dia}@${p.botShort.spacing} | \xD8${p.botLong.dia}@${p.botLong.spacing} | ${f(p.ld)} | ${f(p.ldLimit)} |`);
    if (d.cantilevers.length) {
      o.push("", "## Cantilever slabs", "", "| Mark | Projection (mm) | Length (m) | h (mm) | gk / qk (kN/m2) | Parapet (kN/m) | M (kNm/m) | As,req (mm2/m) | Top bars | Into back span (mm) | l/d | limit | Load on edge beam g / q (kN/m) |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|");
      for (const c of d.cantilevers) o.push(`| ${c.mark} | ${c.cant.Lc} | ${f(c.cant.len / 1e3, 2)} | ${c.h} | ${f(c.gk, 2)} / ${f(c.qk, 2)} | ${P.parapetLoad} | ${f(c.M)} | ${f(c.asReq, 0)} | \xD8${c.top.dia}@${c.top.spacing} | ${c.anchor} | ${f(c.ld)} | ${f(c.ldLimit)} | ${f(c.lineG)} / ${f(c.lineQ)} |`);
    }
    if (d.cornerBalconies.length) {
      o.push(
        "",
        "## Corner balconies",
        "",
        "The corner square hangs on the ends of the two balconies beside it, half its load on each; an end strip of each balcony and the corner itself get the top bars below, both ways.",
        "",
        "| Mark | Projection x by y (mm) | h (mm) | Load (kN, ULS) | Top bars both ways | Bottom mat | |",
        "|---|---|---|---|---|---|---|"
      );
      for (const c of d.cornerBalconies) o.push(`| ${c.mark} | ${c.corner.ax} x ${c.corner.ay} | ${c.h} | ${f(c.W)} | \xD8${c.top.dia} c/c ${c.top.spacing} | \xD8${c.bottom.dia} c/c ${c.bottom.spacing} | ${c.ok ? "OK" : "TOO LARGE: add a beam or a column"} |`);
    }
    o.push(
      "",
      "## Beams",
      "",
      "| Beam | Axis | Size | Span (m) | gk (kN/m) | qk | M,span (kNm) | Bottom | M,sup left / right | Top left / right | V,Ed (kN) | Links support / span | l/d | limit |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"
    );
    for (const b of d.beams) b.spans.forEach((sp, i) => o.push(`| ${b.mark} | ${b.line.axis} | ${b.b}x${b.h} | ${f(sp.span.L / 1e3, 2)} | ${f(sp.gk)} | ${f(sp.qk)} | ${f(sp.Msag)} | ${sp.nBot}\xD8${b.botDia} | ${f(b.supports[i].M)} / ${f(b.supports[i + 1].M)} | ${b.supports[i].nTop}\xD8${b.topDia} / ${b.supports[i + 1].nTop}\xD8${b.topDia} | ${f(sp.VEd)} | \xD8${b.linkDia}@${sp.sSupport} / @${sp.sSpan} | ${f(sp.ld)} | ${f(sp.ldLimit)} |`));
    const cb = d.beams.flatMap((b) => b.cants.map((c) => ({ b, c }))).filter((x) => x.c);
    if (cb.length) {
      o.push("", "## Cantilever beams", "", "| Beam | Axis | Length (m) | w (kN/m) | Tip load (kN) | M at root (kNm) | V (kN) | Links | l/d | limit |", "|---|---|---|---|---|---|---|---|---|---|");
      for (const { b, c } of cb) o.push(`| ${b.mark} | ${b.line.axis} | ${f(c.L / 1e3, 2)} | ${f(c.wEd)} | ${f(c.P)} | ${f(c.M)} | ${f(c.V)} | \xD8${b.linkDia}@${c.s} | ${f(c.ld)} | ${f(c.ldLimit)} |`);
    }
    const curved = [...d.beams, ...(_g = (_f = d.stack) == null ? void 0 : _f.transfers) != null ? _g : []].filter((b) => b.torsion);
    if (curved.length) {
      o.push(
        "",
        "## Curved beams: torsion (ES EN 1992-1-1 6.3)",
        "",
        'Each span as a beam curved in plan with fixed ends, on its true radius. "Links" is the link spacing used over the whole span where torsion steel is needed.',
        "",
        "| Beam | Axis | Span | Radius (m) | Turn (deg) | T,Ed (kNm) | T,Rd,c (kNm) | T + V / maximum | Torsion steel | Links | Bars round the section |",
        "|---|---|---|---|---|---|---|---|---|---|---|"
      );
      for (const b of curved) for (const t of b.torsion) o.push(`| ${b.mark} | ${b.line.axis} | ${t.span} | ${f(t.R, 2)} | ${f(t.turn)} | ${f(t.T)} | ${f(t.TRdc)} | ${f(t.util, 2)} | ${t.links ? "yes" : "no (concrete alone)"} | ${t.links ? `\xD8${b.linkDia} c/c ${t.s}` : "-"} | ${t.links ? `${Math.max(4, 2 * Math.ceil(t.asl / 113 / 2))}\xD812 (${f(t.asl, 0)} mm2)` : "-"} |`);
    }
    if (d.frame) {
      const fa = d.frame, pc = (v) => f(v * 100, 2);
      o.push(
        "",
        "## 3D frame analysis",
        "",
        `- Model: ${fa.nodes.length} nodes, ${fa.members.length} members, ${fa.dofs} degrees of freedom; rigid floor diaphragms, fixed bases, cracked stiffness 0.5 EI`,
        `- Earthquake by ${fa.method === "modal" ? `modal response spectrum analysis (${fa.modes.length} modes, CQC)` : "the lateral force method"}: W = ${f(fa.W, 0)} kN, q = ${f(fa.q, 2)}; base shear ${f(fa.baseShear.x, 0)} kN (X), ${f(fa.baseShear.y, 0)} kN (Y); lateral force method with the code period ${f(fa.T1, 2)} s would give ${f(fa.Fb, 0)} kN`,
        `- Periods: ${fa.modes.slice(0, 4).map((md) => `${f(md.T, 2)} s (${f(md.massX * 100, 0)} % X, ${f(md.massY * 100, 0)} % Y)`).join("; ")}`,
        `- Shear walls take ${f(fa.wallShare.x * 100, 0)} % (X) and ${f(fa.wallShare.y * 100, 0)} % (Y) of the base shear; P-delta sensitivity ${f(fa.theta.x, 2)} / ${f(fa.theta.y, 2)}`,
        `- Roof load is ${f(d.roofFactor * 100, 0)} % of a typical floor (finishes ${P.roofFinishes}, imposed ${P.roofQk} kN/m2)`,
        "",
        "| Storey | Level (m) | Earthquake force (kN) | Wind X / Y (kN) | Drift X (%) | Drift Y (%) |",
        "|---|---|---|---|---|---|",
        ...fa.floors.map((fl, i) => `| ${i + 1} | ${f(fl.z, 2)} | ${f(fa.storeyForce.x[i], 0)} | ${f(fa.storeyForce.wx[i], 0)} / ${f(fa.storeyForce.wy[i], 0)} | ${pc(fa.drift.x[i])} | ${pc(fa.drift.y[i])} |`),
        "",
        "Drift is the design interstorey drift x 0.5, to compare with 0.50 % (ES EN 1998-1 4.4.3.2, brittle partitions)."
      );
      const lat = d.beams.filter((b) => b.lateral);
      if (lat.length) {
        o.push("", "### Beam supports with lateral load", "", "| Beam | Axis | Top moment at supports (kNm) | Reversed (bottom) moment (kNm) | Top bars | Bottom bars at supports | Capacity shear (kN) |", "|---|---|---|---|---|---|---|");
        for (const b of lat) o.push(`| ${b.mark} | ${b.line.axis} | ${b.lateral.Mtop.map((v) => f(v, 0)).join(" / ")} | ${b.lateral.Mbot.map((v) => f(v, 0)).join(" / ")} | ${b.supports.map((s2) => s2.nTop).join(" / ")} \xD8${b.topDia} | ${b.lateral.nBotSup.join(" / ")} \xD8${b.botDia} | ${b.lateral.shear.map((v) => f(v, 0)).join(" / ")} |`);
      }
    }
    o.push(
      "",
      "## Columns (ground storey)",
      "",
      "| Column | Axis | Position | N,Ed (kN) | Moment factor | Size | As,req (mm2) | Bars | As,prov | Links / critical | Slenderness / limit | e2 (mm) | M,Ed / M,Rd (kNm) | Utilisation | Governing combination |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"
    );
    for (const c of d.columns) o.push(`| ${c.mark} | ${m.xLabels[c.col.ix]}/${m.yLabels[c.col.iy]} | ${c.col.pos} | ${f(c.NEd, 0)} | ${c.factor} | ${c.b}x${c.h} | ${f(c.asReq, 0)} | ${c.n}\xD8${c.dia} | ${f(c.As, 0)} | \xD8${c.linkDia}@${c.s} / @${c.sCrit} | ${f(c.lambda, 0)} / ${f(c.lambdaLim, 0)} | ${f(c.e2, 0)} | ${f(c.MEd, 0)} / ${f(c.MRd, 0)} | ${f(c.util, 2)} | ${c.combo} |`);
    if (P.storeys > 1) {
      o.push("", "### Column reinforcement by storey (1 = lowest)", "", "| Type | Size | Storeys | N,Ed max (kN) | Bars | Links / critical |", "|---|---|---|---|---|---|");
      for (const { design: c } of d.columnTypes) for (const g of levelGroups(c))
        o.push(`| ${c.mark} | ${g.level.b}x${g.level.h} | ${g.from === g.to ? g.from : `${g.from}-${g.to}`} | ${f(Math.max(...d.columns.filter((x) => x.mark === c.mark).map((x) => x.levels[g.from - 1].NEd)), 0)} | ${g.level.n}\xD8${g.level.dia} | \xD8${g.level.linkDia}@${g.level.s} / @${g.level.sCrit} |`);
    }
    if (!d.raft) {
      o.push(
        "",
        `## Pad footings (allowable bearing ${P.soilBearing} kPa)`,
        "",
        "| Footing | Axis | N,ser (kN) | N,Ed (kN) | Bx x By (mm) | h (mm) | Pressure (kPa) | M,face (kNm/m) | As,req (mm2/m) | Bars each way | Beam shear ratio | Punching ratio |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|"
      );
      for (const t of d.footings) o.push(`| ${t.mark} | ${m.xLabels[t.col.col.ix]}/${m.yLabels[t.col.col.iy]} | ${f(t.Nser, 0)} | ${f(t.NEd, 0)} | ${t.B} x ${t.By} | ${t.h} | ${f(t.pSer, 0)} | ${f(t.M)} | ${f(t.asReq, 0)} | \xD8${t.bar.dia}@${t.bar.spacing} | ${f(t.shearRatio, 2)} | ${f(t.punchRatio, 2)} |`);
      if (d.straps.length) {
        o.push("", "## Strap and eccentric footings (columns on the property line)", "", "| Mark | Type | Column | Inner column | To boundary a (mm) | Spacing S (mm) | Footing L x W x h (mm) | e (mm) | Reaction ser / ULS (kN) | q max (kPa) | Relief on inner column (kN) | Bars along boundary | Strap b x h | Strap M (kNm) | Strap V (kN) | Strap top | Links | Tie beam M (kNm) |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
        for (const t of d.straps) o.push(`| ${t.mark} | ${t.kind} | ${m.xLabels[t.ext.col.ix]}/${m.yLabels[t.ext.col.iy]} | ${t.inner ? `${m.xLabels[t.inner.col.ix]}/${m.yLabels[t.inner.col.iy]}` : "-"} | ${f(t.a, 0)} | ${f(t.S, 0)} | ${t.L1} x ${t.W1} x ${t.h1} | ${f(t.e, 0)} | ${f(t.R1ser, 0)} / ${f(t.R1uls, 0)} | ${f(t.pSer, 0)} | ${f(t.uplift, 0)} | \xD8${t.barT.dia}@${t.barT.spacing} | ${t.strap ? `${t.strap.b}x${t.strap.h}` : "-"} | ${t.strap ? f(t.strap.M, 0) : "-"} | ${t.strap ? f(t.strap.V, 0) : "-"} | ${t.strap ? `${t.strap.nTop}\xD8${t.strap.diaTop}` : "-"} | ${t.strap ? `\xD8${t.strap.linkDia}@${t.strap.s}` : "-"} | ${t.kind === "eccentric" ? f(t.Mtie, 0) : "-"} |`);
      }
      if (d.foundationBeams.length) {
        o.push("", "## Combined and strip footings", "", "| Mark | Type | Axis | Columns | N,ser (kN) | N,Ed (kN) | L x B x h (mm) | e1 / e2 (mm) | Eccentricity (mm) | q max (kPa) | M bottom / top (kNm) | V at d (kN) | Bottom along | Top along | Bottom across | Shear ratio (no links) | Links | Punching ratio |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
        for (const b of d.foundationBeams) o.push(`| ${b.mark} | ${b.kind} | ${b.axis} | ${b.cols.length} | ${f(b.Nser, 0)} | ${f(b.NEd, 0)} | ${b.L} x ${b.B} x ${b.h} | ${b.e1} / ${b.e2} | ${f(b.ecc, 0)} | ${f(b.pSer, 0)} | ${f(b.Mbot, 0)} / ${f(b.Mtop, 0)} | ${f(b.Vd, 0)} | \xD8${b.bottomL.dia}@${b.bottomL.spacing} | \xD8${b.topL.dia}@${b.topL.spacing} | \xD8${b.bottomT.dia}@${b.bottomT.spacing} | ${f(b.shearRatio, 2)} | ${b.links ? `${b.links.legs} legs \xD8${b.links.dia}@${b.links.s}` : "none"} | ${f(b.punchRatio, 2)} |`);
      }
      if (d.pileCaps.length && d.pile) {
        const pl = d.pile;
        o.push(
          "",
          `## Piles and pile caps (\xD8${pl.dia} bored piles, ${pl.capacity} kN safe working load each)`,
          "",
          `- ${pl.count} piles, ${pl.length} mm long; reinforcement ${pl.nBars}\xD8${pl.barDia} with \xD8${pl.linkDia} spiral at ${pl.linkS}; concrete stress ${f(pl.stress)} MPa against ${f(pl.stressLimit)} MPa`,
          "",
          "| Cap | Axis | N,ser (kN) | N,Ed (kN) | Piles | Pile load ser / ULS (kN) | Cap Lx x Ly x h (mm) | M x / y (kNm) | Bottom X | Bottom Y | Shear ratio | Column face ratio |",
          "|---|---|---|---|---|---|---|---|---|---|---|---|"
        );
        for (const c of d.pileCaps) o.push(`| ${c.mark} | ${m.xLabels[c.col.col.ix]}/${m.yLabels[c.col.col.iy]} | ${f(c.col.Nser, 0)} | ${f(c.col.NEd, 0)} | ${c.n} | ${f(c.pileSer, 0)} / ${f(c.pileEd, 0)} | ${c.Lx} x ${c.Ly} x ${c.h} | ${f(c.Mx, 0)} / ${f(c.My, 0)} | \xD8${c.barX.dia}@${c.barX.spacing} | \xD8${c.barY.dia}@${c.barY.spacing} | ${f(c.shearRatio, 2)} | ${f(c.punchRatio, 2)} |`);
        if (pl.lateral) o.push("", `Lateral load per pile ${f(pl.lateral.H)} kN; fixed in the ground at ${f(pl.lateral.fixity, 0)} mm, moment ${f(pl.lateral.M)} kNm against ${f(pl.lateral.MRd)} kNm with ${pl.nBars}\xD8${pl.barDia}${pl.lateral.ok ? "" : " (NOT ENOUGH)"}.`);
      }
      if (d.wallFootings.length) {
        o.push("", "## Shear wall footings", "", "| Mark | Wall | Omega | N (kN) | M at base (kNm) | V (kN) | L x B x h (mm) | e (mm) | L/3 | q max (kPa) | limit | Sliding ratio | Bottom along | Top along | Bottom across |", "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|");
        for (const w of d.wallFootings) o.push(w.feasible ? `| ${w.mark} | ${w.wall.mark} | ${f(w.omega, 2)} | ${f(w.N, 0)} | ${f(w.MF, 0)} | ${f(w.VF, 0)} | ${w.L} x ${w.B} x ${w.h} | ${f(w.e, 0)} | ${f(w.L / 3, 0)} | ${f(w.qMax, 0)} | ${f(w.qLimit, 0)} | ${f(w.slide, 2)} | \xD8${w.bottomL.dia}@${w.bottomL.spacing} | \xD8${w.topL.dia}@${w.topL.spacing} | \xD8${w.bottomB.dia}@${w.bottomB.spacing} |` : `| ${w.mark} | ${w.wall.mark} | ${f(w.omega, 2)} | ${f(w.N, 0)} | ${f(w.MF, 0)} | ${f(w.VF, 0)} | not feasible as an isolated footing | ${f(w.e, 0)} | - | - | - | - | - | - | - |`);
      }
    } else {
      const r = d.raft, worst = r.punch.reduce((a, p) => p.ratio > a.ratio ? p : a);
      o.push(
        "",
        `## Raft foundation (allowable bearing ${P.soilBearing} kPa)`,
        "",
        `- Plan ${f((r.x1 - r.x0) / 1e3, 2)} x ${f((r.y1 - r.y0) / 1e3, 2)} m (projection ${r.proj} mm), thickness ${r.h} mm`,
        `- Service load ${f(r.N, 0)} kN including raft weight ${f(r.Wraft, 0)} kN; eccentricity ex = ${f(r.ex, 0)} mm, ey = ${f(r.ey, 0)} mm`,
        `- Bearing pressure max / min = ${f(r.qMax, 0)} / ${f(r.qMin, 0)} kPa (limit ${P.soilBearing})` + (r.qSeis !== null ? `; with wall overturning ${f(r.qSeis, 0)} kPa (limit ${f(r.qSeisLimit, 0)})` : ""),
        `- Net ULS pressure ${f(r.qu, 0)} kPa; moments under columns X / Y = ${f(r.mSupX)} / ${f(r.mSupY)} kNm/m, between columns ${f(r.mSpanX)} / ${f(r.mSpanY)} kNm/m`,
        `- Bottom X \xD8${r.botX.dia}@${r.botX.spacing}, bottom Y \xD8${r.botY.dia}@${r.botY.spacing}, top X \xD8${r.topX.dia}@${r.topX.spacing}, top Y \xD8${r.topY.dia}@${r.topY.spacing}`,
        `- Punching: worst ratio ${f(worst.ratio, 2)} at column ${m.xLabels[worst.col.col.ix]}/${m.yLabels[worst.col.col.iy]} (beta ${worst.beta}, perimeter ${f(worst.u, 0)} mm)`,
        ...r.wallSteel.map((w) => `- Under wall ${w.mark}: base moment ${f(w.MF, 0)} kNm over a ${f(w.width, 0)} mm strip, extra \xD8${w.add.dia}@${w.add.spacing} top and bottom`)
      );
    }
    if (d.stairs.length) o.push(
      "",
      "## Stairs",
      "",
      "| Stair | Axes | Span (m) | Risers x rise | Going | Waist (mm) | gk / qk (kN/m2) | M (kNm/m) | As,req (mm2/m) | Main | Distribution | l/d | limit | Landing beam |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"
    );
    for (const t of d.stairs) o.push(`| ${t.mark} | ${t.axes} | ${f(t.L / 1e3, 2)} | ${t.n} x ${f(t.R)} | ${t.G} | ${t.t} | ${f(t.gk, 2)} / ${f(t.qk, 2)} | ${f(t.M)} | ${f(t.asReq, 0)} | \xD8${t.main.dia}@${t.main.spacing} | \xD8${t.dist.dia}@${t.dist.spacing} | ${f(t.ld)} | ${f(t.ldLimit)} | ${t.beam.b}x${t.beam.h}, ${t.beam.nBot}\xD8${t.beam.botDia} |`);
    const tb = [...new Map(d.tieBeams.map((t) => [t.mark, t])).values()];
    if (tb.length) o.push("", `## Tie beams (ag = ${P.ag} g, ground type ${P.groundType})`, "", "| Mark | Size | No. | N max (kN) | w (kN/m) max | M max (kNm) | As each face req (mm2) | Top = bottom | Links |", "|---|---|---|---|---|---|---|---|---|");
    for (const t of tb) {
      const same = d.tieBeams.filter((x) => x.mark === t.mark), mx = (g) => Math.max(...same.map(g));
      o.push(`| ${t.mark} | ${t.b}x${t.h} | ${same.length} | ${f(mx((x) => x.N), 0)} | ${f(mx((x) => x.w))} | ${f(mx((x) => x.M))} | ${f(mx((x) => x.asFace), 0)} | ${t.n}\xD8${t.dia} | \xD8${t.linkDia}@${t.s} |`);
    }
    const L = d.lateral;
    if (L) {
      o.push(
        "",
        "## Lateral loads and shear walls",
        "",
        `- Seismic weight W = ${f(L.W, 0)} kN; T1 = ${f(L.T1, 2)} s; q = ${f(L.q, 2)}; Sd(T1) = ${f(L.Sd, 3)} g; base shear Fb = ${f(L.Fb, 0)} kN (${f(100 * L.Fb / L.W)} % of W)`,
        ...["X", "Y"].map((k) => `- Direction ${k}: ${L[k].nWalls} wall(s); earthquake ${f(L[k].seismic, 0)} kN, M = ${f(L[k].Mseismic, 0)} kNm; wind x1.5 = ${f(L[k].wind, 0)} kN, M = ${f(L[k].Mwind, 0)} kNm; eccentricity ${f(L[k].ecc, 0)} mm; drift ${isFinite(L[k].drift) ? f(L[k].drift * 100, 2) + " %" : "n/a"} (limit 0.50 %)`),
        "",
        "| Wall | Dir | Length x thk | Governs | V (kN) | V,Ed (kN) | V,Rd,max | M,Ed (kNm) | M,Rd | N min / max (kN) | nu | Boundary | Web vertical | Web horizontal |",
        "|---|---|---|---|---|---|---|---|---|---|---|---|---|---|"
      );
      for (const w of L.walls) o.push(`| ${w.mark} | ${w.wall.dir} | ${w.lw} x ${w.t} | ${w.governs} | ${f(w.V, 0)} | ${f(w.VEd, 0)} | ${f(w.VRdMax, 0)} | ${f(w.M, 0)} | ${f(w.MRd, 0)} | ${f(w.Nmin, 0)} / ${f(w.Nmax, 0)} | ${f(w.nu, 2)} | ${w.lc} mm, ${w.nB}\xD8${w.diaB}, links \xD8${w.linkDia}@${w.sLink} | \xD8${w.webV.dia}@${w.webV.spacing} EF | \xD8${w.webH.dia}@${w.webH.spacing} EF |`);
    }
    if ((_h = d.lateral) == null ? void 0 : _h.coupling.length) {
      o.push("", "## Coupling beams between shear walls", "", "| Beam | Walls | Clear span x width x depth (mm) | V,Ed (kN) | M,Ed (kNm) | Reinforcement |", "|---|---|---|---|---|---|");
      for (const c of d.lateral.coupling) o.push(`| ${c.mark} | ${c.a} - ${c.b} | ${c.L} x ${c.b0} x ${c.h} | ${f(c.V, 0)} | ${f(c.M, 0)} | ${c.diagonal ? `diagonal: ${c.n}\xD8${c.dia} in each of two crossing groups, each group in \xD88 links at 100` : `${c.n}\xD8${c.dia} top and bottom, links \xD8${c.linkDia} c/c ${c.linkS}`}${c.ok ? "" : " (NOT ADEQUATE)"} |`);
    }
    if ((_i = d.retaining) == null ? void 0 : _i.ok) {
      const r = d.retaining;
      o.push(
        "",
        `## Retaining wall (retained height ${r.H} mm${r.assumedHeight ? ", assumed" : ""})`,
        "",
        `- Backfill ${P.soilDensity} kN/m3, phi ${P.soilPhi} degrees, Ka = ${f(r.Ka, 3)}, surcharge ${P.surcharge} kPa, base friction ${f(r.mu, 2)}`,
        `- Stem ${r.ts} mm, base ${r.B} x ${r.tb} mm (toe ${r.toe}, heel ${r.heel})`,
        `- Per metre run: earth thrust ${f(r.Pa)} kN, surcharge thrust ${f(r.Pq)} kN, vertical load ${f(r.W)} kN`,
        `- Overturning FS ${f(r.fsOverturn, 2)} (2.0 required); sliding FS ${f(r.fsSlide, 2)} (1.5 required); eccentricity ${f(r.e, 0)} mm (B/6 = ${f(r.B / 6, 0)}); bearing ${f(r.qMax, 0)} / ${f(r.qMin, 0)} kPa (allowable ${P.soilBearing})`,
        `- Stem: M = ${f(r.mStem)} kNm/m, V = ${f(r.vStem)} kN/m, \xD8${r.stem.dia}@${r.stem.spacing} earth face, \xD8${r.stemOuter.dia}@${r.stemOuter.spacing} outer face, \xD8${r.horiz.dia}@${r.horiz.spacing} horizontal each face`,
        `- Heel: M = ${f(r.mHeel)} kNm/m, top \xD8${r.heelTop.dia}@${r.heelTop.spacing}; toe: M = ${f(r.mToe)} kNm/m, bottom \xD8${r.toeBottom.dia}@${r.toeBottom.spacing}`
      );
    }
    if ((_j = d.basement) == null ? void 0 : _j.ok) {
      const w = d.basement;
      o.push(
        "",
        `## Basement wall (${w.H} mm of soil, ${w.t} mm thick)`,
        "",
        `- At-rest pressure K0 = ${f(w.K0, 2)}: ${f(w.p0)} kPa at the base, surcharge ${f(w.ps)} kPa; propped at the ground floor slab, fixed at the base`,
        `- Base moment ${f(w.mBase)} kNm/m (earth face \xD8${w.outer.dia}@${w.outer.spacing}, crack ${f(w.wkOuter, 2)} mm); span moment ${f(w.mSpan)} kNm/m (inside face \xD8${w.inner.dia}@${w.inner.spacing}, crack ${f(w.wkInner, 2)} mm); shear ${f(w.vBase)} kN/m`,
        `- Horizontal \xD8${w.horiz.dia}@${w.horiz.spacing} each face`,
        ...w.hw > 0 ? [`- Ground water ${w.hw} mm above the basement floor (crack limit ${w.wkLimit} mm)` + (w.flotation ? `; uplift ${f(w.flotation.uplift, 0)} kN against ${f(w.flotation.resist, 0)} kN of dead weight, factor ${f(w.flotation.fs, 2)}` : "")] : []
      );
    }
    for (const t of d.tanks.filter((x) => x.ok)) o.push(
      "",
      `## Water tank ${t.L} x ${t.B} mm, water depth ${t.depth} mm${t.assumedDepth ? " (assumed)" : ""}, ${f(t.volume)} m3`,
      "",
      `- Wall ${t.t} mm, floor ${t.tBase} mm; crack width limit ${f(t.wkLimit, 3)} mm (ES EN 1992-3, tightness class 1)`,
      `- Wall as a cantilever: M = ${f(t.mVert)} kNm/m (ULS), ${f(t.mVertSer)} (service); V = ${f(t.vBase)} kN/m; vertical water face \xD8${t.vert.dia}@${t.vert.spacing}, crack width ${f(t.wkVert, 3)} mm`,
      `- Horizontal: M = ${f(t.mHoriz)} kNm/m with tension ${f(t.tHoriz)} kN/m (service); \xD8${t.horiz.dia}@${t.horiz.spacing} each face, crack width ${f(t.wkHoriz, 3)} mm`,
      `- Outer face vertical \xD8${t.vertOuter.dia}@${t.vertOuter.spacing}; floor \xD8${t.base.dia}@${t.base.spacing} each way, top and bottom` + (t.cover ? `; roof ${t.cover.h} mm, \xD8${t.cover.bar.dia}@${t.cover.bar.spacing}` : ""),
      `- Ground pressure with the tank full ${f(t.bearing, 0)} kPa (allowable ${P.soilBearing})`,
      ...t.slosh ? [`- Earthquake: ${f(t.slosh.Wi, 0)} kN of the water moves with the tank and ${f(t.slosh.Wc, 0)} kN sloshes with a period of ${f(t.slosh.Tc, 2)} s; wave height at the wall ${f(t.slosh.wave, 0)} mm (freeboard ${f(t.slosh.freeboard, 0)} mm); horizontal force ${f(t.slosh.F, 0)} kN`] : [],
      ...t.shape === "circular" ? [`- Circular: hoop tension ${f(t.hoop)} kN per m height at the base; horizontal bars are hoops`] : [],
      ...t.type === "buried" ? [`- Buried: wall moment from earth with the tank empty ${f(t.mEarth)} kNm/m` + (t.floatFs !== null ? `; flotation factor ${f(t.floatFs, 2)}` : "")] : [],
      ...t.staging ? [`- Elevated on a ${t.staging.height} mm staging: 4 columns ${t.staging.col}x${t.staging.col} with ${t.staging.nBars}\xD8${t.staging.barDia}, column load ${f(t.staging.N, 0)} kN (lateral part ${f(t.staging.dN, 0)} kN), footings ${t.staging.footing} mm square; braced-frame analysis for ${f(t.staging.F, 0)} kN lateral: column moment ${f(t.staging.M)} kNm, braces ${t.staging.brace.b}x${t.staging.brace.h} with ${t.staging.brace.n}\xD816 top and bottom (${f(t.staging.brace.M)} kNm); floor slab ${t.tBase} mm, M = ${f(t.staging.mFloor)} kNm/m`] : []
    );
    const qt = d.quantities.reduce((a, q) => ({ c: a.c + q.concrete, f: a.f + q.formwork, s: a.s + q.steel }), { c: 0, f: 0, s: 0 });
    o.push(
      "",
      `## Quantities for the whole building (${P.storeys + ((_k = d.stackedStoreys) != null ? _k : 0)} storeys)`,
      "",
      "| Members | Concrete (m3) | Formwork (m2) | Steel (kg) | Steel (kg/m3) |",
      "|---|---|---|---|---|",
      ...d.quantities.map((q) => `| ${q.group} | ${f(q.concrete)} | ${f(q.formwork, 0)} | ${f(q.steel, 0)} | ${q.concrete > 0 ? f(q.steel / q.concrete, 0) : "-"} |`),
      `| **Total** | ${f(qt.c)} | ${f(qt.f, 0)} | ${f(qt.s, 0)} | ${qt.c > 0 ? f(qt.s / qt.c, 0) : "-"} |`,
      "",
      "Net quantities: add wastage, chairs and spacers. Foundation concrete excludes lean concrete."
    );
    if (P.rateConcrete > 0 || P.rateSteel > 0 || P.rateFormwork > 0) {
      const cost = (c, fw, st) => c * P.rateConcrete + fw * P.rateFormwork + st * P.rateSteel, money = (v) => Math.round(v).toLocaleString("en-US");
      o.push(
        "",
        "### Cost estimate (structure only)",
        "",
        `Rates: concrete ${P.rateConcrete} Birr/m3, steel ${P.rateSteel} Birr/kg, formwork ${P.rateFormwork} Birr/m2.`,
        "",
        "| Members | Cost (Birr) |",
        "|---|---|",
        ...d.quantities.map((q) => `| ${q.group} | ${money(cost(q.concrete, q.formwork, q.steel))} |`),
        `| **Total** | ${money(cost(qt.c, qt.f, qt.s))} |`,
        "",
        "Excludes finishes, masonry, excavation, wastage, overheads and tax."
      );
    }
    if (d.settlement) {
      const st = d.settlement;
      o.push(
        "",
        "## Settlement estimate",
        "",
        `${P.soilEs > 0 ? `Immediate settlement of a rigid footing on a uniform elastic soil, s = q B (1 - v2) I / Es with Es = ${P.soilEs} MPa, v = 0.3 and I = 0.82. ` : ""}${P.soilMv > 0 ? `Consolidation of clay: mv = ${P.soilMv} m2/MN x an average stress increase of 0.55 q x a compressible depth of 2 B.` : "No clay consolidation (no mv entered)."}`,
        "",
        ...st.piles !== null ? [`- Pile groups (equivalent raft at two-thirds of the pile length): up to ${f(st.piles)} mm`] : [],
        ...d.footings.length ? [`- Pad footings: ${f(st.min)} to ${f(st.max)} mm; worst slope between neighbours 1 in ${st.distortion > 0 ? Math.round(1 / st.distortion) : "very large"} (limit 1 in 500)`] : [],
        ...st.raft !== null ? [`- Raft, average: ${f(st.raft)} mm`] : []
      );
    }
    o.push("", "## Warnings and items to check", "");
    for (const w of d.warnings) o.push(`- ${w}`);
    o.push(
      d.frame ? "- The 3D analysis assumes rigid floor diaphragms, fixed bases and linear behaviour; analysed periods use cracked stiffness without infill walls. Shear walls take the analysis forces, but not less than 70 % of the whole lateral load." : d.lateral ? "- Lateral load is given entirely to the shear walls by a simplified method; frames are not checked for lateral load or imposed drift." : "- Lateral loads (wind, earthquake to ES EN 1998-1) are not analysed: the layout has no shear walls.",
      "- Foundations use an assumed allowable bearing pressure; column base moments, settlement and soil-structure interaction are not checked.",
      "- Corner balconies and non-rectangular bays are outside the scope of this version.",
      "- Columns keep the ground-storey size for the full height; reinforcement reduces upward where the load allows."
    );
    return o.join("\n") + "\n";
  }

  // src/core/pdf.ts
  var INK = { 1: [0.75, 0, 0], 2: [0.48, 0.36, 0], 3: [0.1, 0.48, 0.1], 4: [0, 0.44, 0.54], 5: [0.12, 0.25, 0.75], 6: [0.54, 0.12, 0.54], 7: [0, 0, 0], 8: [0.33, 0.33, 0.33], 9: [0.53, 0.53, 0.53] };
  var f2 = (v) => (Math.round(v * 100) / 100).toString();
  var adv = (ch) => ch === " " || "iljI.,:;'|!".includes(ch) ? 0.26 : "mwMW@%".includes(ch) ? 0.85 : /[A-Z]/.test(ch) ? 0.67 : /[0-9]/.test(ch) ? 0.556 : 0.5;
  var pdfText = (s) => [...s].map((ch) => {
    var _a;
    const c = ch.charCodeAt(0);
    const o = c < 256 ? ch : (_a = { "\u2013": "-", "\u2014": "-", "\u2264": "<=", "\u2265": ">=", "\u2019": "'", "\u201C": '"', "\u201D": '"', "\u2192": "->", "\u2022": "-" }[ch]) != null ? _a : "?";
    return o.replace(/[\\()]/g, (m) => "\\" + m);
  }).join("");
  function toPdf(sheets, extraLayers = {}) {
    var _a, _b;
    const M = 24, MM = 72 / 25.4, layers = { ...LAYERS, ...extraLayers };
    const objs = ["", "", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>"], kids = [];
    for (const d of sheets) {
      const sh = d.sheet, W = sh ? sh.w * MM : 1190.55, H = sh ? sh.h * MM : 841.89;
      const b = d.bounds(), pad = d.th * 2, x0 = sh ? sh.x0 : b.minX - pad, y0 = sh ? sh.y0 : b.minY - pad, w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
      const s = sh ? MM / sh.S : Math.min((W - 2 * M) / w, (H - 2 * M) / h), ox = sh ? 0 : (W - w * s) / 2, oy = sh ? 0 : (H - h * s) / 2, X = (x) => f2(ox + (x - x0) * s), Y = (y) => f2(oy + (y - y0) * s);
      const ops = ["1 J 1 j"];
      let cur = "";
      for (const e of d.ents) {
        const l = (_a = layers[e.layer]) != null ? _a : { color: 7, ltype: "CONTINUOUS", lw: 0.25 }, [r, g, bl] = (_b = INK[l.color]) != null ? _b : [0, 0, 0];
        const dash = LTYPE_PATTERNS[l.ltype].map((v) => f2(Math.max(0.3, Math.abs(v) * (d.scale / 100) * s))).join(" ");
        const st = `${f2(r)} ${f2(g)} ${f2(bl)} RG ${f2(r)} ${f2(g)} ${f2(bl)} rg ${f2(Math.max(0.15, l.lw * d.scale * s))} w [${dash}] 0 d`;
        if (st !== cur) {
          ops.push(st);
          cur = st;
        }
        if (e.t === "line") ops.push(`${X(e.a.x)} ${Y(e.a.y)} m ${X(e.b.x)} ${Y(e.b.y)} l S`);
        else if (e.t === "poly" || e.t === "solid") ops.push(e.pts.map((p, i) => `${X(p.x)} ${Y(p.y)} ${i ? "l" : "m"}`).join(" ") + (e.t === "solid" ? " h f" : e.closed ? " h S" : " S"));
        else if (e.t === "circle") {
          const k = 0.5523 * e.r, c = e.c, r2 = e.r;
          ops.push(`${X(c.x + r2)} ${Y(c.y)} m ${X(c.x + r2)} ${Y(c.y + k)} ${X(c.x + k)} ${Y(c.y + r2)} ${X(c.x)} ${Y(c.y + r2)} c ${X(c.x - k)} ${Y(c.y + r2)} ${X(c.x - r2)} ${Y(c.y + k)} ${X(c.x - r2)} ${Y(c.y)} c ${X(c.x - r2)} ${Y(c.y - k)} ${X(c.x - k)} ${Y(c.y - r2)} ${X(c.x)} ${Y(c.y - r2)} c ${X(c.x + k)} ${Y(c.y - r2)} ${X(c.x + r2)} ${Y(c.y - k)} ${X(c.x + r2)} ${Y(c.y)} c ${e.fill ? "f" : "S"}`);
        } else {
          const size = e.h * 1.25 * s, a = e.rot * Math.PI / 180, cs = Math.cos(a), sn = Math.sin(a), wd = [...e.s].reduce((t, ch) => t + adv(ch), 0) * size;
          const dx = e.ha === "l" ? 0 : e.ha === "c" ? -wd / 2 : -wd, dy = e.va === "b" ? 0 : e.va === "m" ? -0.35 * size : -0.72 * size;
          const px = ox + (e.p.x - x0) * s + dx * cs - dy * sn, py = oy + (e.p.y - y0) * s + dx * sn + dy * cs;
          if (size > 0.4) ops.push(`BT /F1 ${f2(size)} Tf ${f2(cs)} ${f2(sn)} ${f2(-sn)} ${f2(cs)} ${f2(px)} ${f2(py)} Tm (${pdfText(e.s)}) Tj ET`);
        }
      }
      const stream = ops.join("\n");
      kids.push(objs.length + 1);
      objs.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${f2(W)} ${f2(H)}] /Resources << /Font << /F1 3 0 R >> >> /Contents ${objs.length + 2} 0 R >>`, `<< /Length ${stream.length} >>
stream
${stream}
endstream`);
    }
    objs[0] = "<< /Type /Catalog /Pages 2 0 R >>";
    objs[1] = `<< /Type /Pages /Kids [${kids.map((k) => `${k} 0 R`).join(" ")}] /Count ${kids.length} >>`;
    let out = "%PDF-1.4\n%\xE2\xE3\xCF\xD3\n";
    const offs = [];
    objs.forEach((o, i) => {
      offs.push(out.length);
      out += `${i + 1} 0 obj
${o}
endobj
`;
    });
    const xref = out.length;
    out += `xref
0 ${objs.length + 1}
0000000000 65535 f 
` + offs.map((o) => `${String(o).padStart(10, "0")} 00000 n 
`).join("") + `trailer
<< /Size ${objs.length + 1} /Root 1 0 R >>
startxref
${xref}
%%EOF
`;
    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 255;
    return bytes;
  }
  function toZip(files) {
    const enc = new TextEncoder(), table = new Uint32Array(256).map((_, n3) => {
      let c = n3;
      for (let k = 0; k < 8; k++) c = c & 1 ? 3988292384 ^ c >>> 1 : c >>> 1;
      return c >>> 0;
    });
    const crc = (d) => {
      let c = 4294967295;
      for (let i = 0; i < d.length; i++) c = table[(c ^ d[i]) & 255] ^ c >>> 8;
      return (c ^ 4294967295) >>> 0;
    };
    const parts = [], central = [];
    let offset = 0;
    const head = (sig, extra, name, c, size, tail = []) => {
      const b = new Uint8Array(4 + extra.length * 0 + (sig === 67324752 ? 26 : 42) + name.length), v2 = new DataView(b.buffer);
      let p2 = 0;
      const u16 = (x) => {
        v2.setUint16(p2, x, true);
        p2 += 2;
      }, u32 = (x) => {
        v2.setUint32(p2, x, true);
        p2 += 4;
      };
      u32(sig);
      if (sig !== 67324752) u16(20);
      u16(20);
      u16(2048);
      u16(0);
      u16(0);
      u16(33);
      u32(c);
      u32(size);
      u32(size);
      u16(name.length);
      u16(0);
      for (const t of tail) t < 0 ? u32(-t - 1) : u16(t);
      b.set(name, p2);
      return b;
    };
    for (const fl of files) {
      const name = enc.encode(fl.name), data = typeof fl.data === "string" ? enc.encode(fl.data) : fl.data, c = crc(data);
      const local = head(67324752, [], name, c, data.length);
      central.push(head(33639248, [], name, c, data.length, [0, 0, 0, -1, -(offset + 1)]));
      parts.push(local, data);
      offset += local.length + data.length;
    }
    const cdSize = central.reduce((a, b) => a + b.length, 0), end = new Uint8Array(22), v = new DataView(end.buffer);
    v.setUint32(0, 101010256, true);
    v.setUint16(8, files.length, true);
    v.setUint16(10, files.length, true);
    v.setUint32(12, cdSize, true);
    v.setUint32(16, offset, true);
    const all = [...parts, ...central, end], out = new Uint8Array(all.reduce((a, b) => a + b.length, 0));
    let p = 0;
    for (const b of all) {
      out.set(b, p);
      p += b.length;
    }
    return out;
  }

  // src/core/dxf/dwg.ts
  function fromDwgDatabase(db) {
    var _a, _b, _c, _d, _e, _f;
    const records = (_c = (_b = (_a = db == null ? void 0 : db.tables) == null ? void 0 : _a.BLOCK_RECORD) == null ? void 0 : _b.entries) != null ? _c : [];
    const model = records.find((r) => {
      var _a2;
      return /^\*model_space$/i.test((_a2 = r.name) != null ? _a2 : "");
    });
    const blocks = new Map(records.map((r) => {
      var _a2;
      return [String((_a2 = r.name) != null ? _a2 : "").toUpperCase(), r];
    }));
    const top = ((_d = model == null ? void 0 : model.entities) == null ? void 0 : _d.length) ? model.entities : ((_e = db == null ? void 0 : db.entities) != null ? _e : []).filter((e) => !model || e.ownerBlockRecordSoftId === model.handle);
    const out = [];
    const P = (p) => ({ x: Number(p == null ? void 0 : p.x) || 0, y: Number(p == null ? void 0 : p.y) || 0 });
    const walk = (e, depth, tf, scale, rot, parentLayer) => {
      var _a2, _b2, _c2, _d2, _e2, _f2;
      const layer = (e.layer === "0" || !e.layer) && parentLayer ? parentLayer : String((_a2 = e.layer) != null ? _a2 : "0");
      const push = (ent) => out.push({ layer, ...ent });
      switch (e.type) {
        case "LINE":
          push({ type: "LINE", pts: [tf(P(e.startPoint)), tf(P(e.endPoint))] });
          break;
        case "LWPOLYLINE":
        case "POLYLINE2D":
        case "POLYLINE3D":
        case "POLYLINE": {
          const vs = (_b2 = e.vertices) != null ? _b2 : [], closed = (Number(e.flag) & 1) === 1 || e.isClosed === true;
          if (vs.length > 1) push({ type: "POLYLINE", pts: flattenBulges(vs.map(P), vs.map((v) => Number(v.bulge) || 0), closed).map(tf), closed });
          break;
        }
        case "CIRCLE":
          push({ type: "CIRCLE", pts: [tf(P(e.center))], r: (Number(e.radius) || 0) * scale });
          break;
        case "ARC": {
          const c = P(e.center), r = Number(e.radius) || 0, at = (a) => ({ x: c.x + r * Math.cos(a), y: c.y + r * Math.sin(a) });
          push({ type: "ARC", pts: [tf(c), tf(at(Number(e.startAngle) || 0)), tf(at(Number(e.endAngle) || 0))], r: r * scale });
          break;
        }
        case "TEXT":
          push({ type: "TEXT", pts: [tf(P(e.startPoint))], text: String((_c2 = e.text) != null ? _c2 : "") });
          break;
        case "MTEXT":
          push({ type: "TEXT", pts: [tf(P(e.insertionPoint))], text: String((_d2 = e.text) != null ? _d2 : "").replace(/\\[A-Za-z][^;]*;|[{}]/g, "").replace(/\\P/g, " ") });
          break;
        case "INSERT": {
          const b = blocks.get(String((_e2 = e.name) != null ? _e2 : "").toUpperCase());
          if (!b || depth > 4) break;
          const o = P(e.insertionPoint), base2 = P(b.basePoint), sx = Number(e.xScale) || 1, sy = Number(e.yScale) || 1, a = Number(e.rotation) || 0, cs = Math.cos(a), sn = Math.sin(a);
          const tf2 = (p) => {
            const x = (p.x - base2.x) * sx, y = (p.y - base2.y) * sy;
            return tf({ x: o.x + x * cs - y * sn, y: o.y + x * sn + y * cs });
          };
          for (const c of (_f2 = b.entities) != null ? _f2 : []) walk(c, depth + 1, tf2, scale * Math.abs(sx), rot + a, layer);
          break;
        }
      }
    };
    for (const e of top) walk(e, 0, (p) => p, 1, 0);
    return { insUnits: Number((_f = db == null ? void 0 : db.header) == null ? void 0 : _f.INSUNITS) || 0, entities: out, layers: [...new Set(out.map((e) => e.layer))].sort() };
  }

  // src/core/sample.ts
  function sampleArchitecturalDxf() {
    const xs = [0, 5e3, 1e4, 14500, 19500], ys = [0, 4500, 9e3, 13e3];
    const d = new Drawing("A-01", "ARCHITECTURAL LAYOUT", 100);
    const X1 = xs[xs.length - 1], Y1 = ys[ys.length - 1];
    for (const x of xs) d.line("A-GRID", x, -1500, x, Y1 + 1500);
    for (const y of ys) d.line("A-GRID", -1500, y, X1 + 1500, y);
    for (const x of xs) for (const y of ys) {
      const b = 300, h = x === 0 || x === X1 ? 300 : 400;
      d.rect("A-COLUMN", x - b / 2, y - h / 2, x + b / 2, y + h / 2);
    }
    d.poly("A-SLAB-OUTLINE", [{ x: -150, y: -1500 }, { x: xs[1], y: -1500 }, { x: xs[1], y: -150 }, { x: X1 + 150, y: -150 }, { x: X1 + 150, y: Y1 + 150 }, { x: -150, y: Y1 + 150 }], true);
    d.rect("A-STAIR-WELL", xs[2] + 125, ys[1] + 125, xs[3] - 125, ys[2] - 125);
    const wall = (x0, y0, x1, y1, t = 200) => {
      if (y0 === y1) {
        d.line("A-WALL", x0, y0 - t / 2, x1, y0 - t / 2);
        d.line("A-WALL", x0, y0 + t / 2, x1, y0 + t / 2);
      } else {
        d.line("A-WALL", x0 - t / 2, y0, x0 - t / 2, y1);
        d.line("A-WALL", x0 + t / 2, y0, x0 + t / 2, y1);
      }
    };
    wall(0, 0, X1, 0);
    wall(0, Y1, X1, Y1);
    wall(0, 0, 0, Y1);
    wall(X1, 0, X1, Y1);
    wall(xs[2], 0, xs[2], ys[2], 150);
    wall(0, ys[1], xs[2], ys[1], 150);
    wall(xs[2], ys[2], X1, ys[2], 150);
    wall(xs[3], ys[1], xs[3], ys[2], 150);
    d.rect("A-SHEAR-WALL", 6e3, -100, 9e3, 100);
    d.rect("A-SHEAR-WALL", 6e3, Y1 - 100, 9e3, Y1 + 100);
    d.rect("A-SHEAR-WALL", -100, 5250, 100, 8250);
    d.rect("A-SHEAR-WALL", X1 - 100, 5250, X1 + 100, 8250);
    d.line("A-RETAINING-WALL", 0, Y1 + 5e3, X1, Y1 + 5e3);
    d.rect("A-WATER-TANK", X1 + 4e3, 1e3, X1 + 8e3, 4e3);
    d.line("A-PROPERTY-LINE", -400, -4e3, -400, Y1 + 7e3);
    d.text("A-TEXT", 2500, 2250, "OFFICE", { ha: "c" });
    d.text("A-TEXT", 12250, 6750, "STAIR", { ha: "c" });
    const layers = {
      "A-GRID": { color: 8, ltype: "CENTER", lw: 0.13 },
      "A-COLUMN": { color: 2, ltype: "CONTINUOUS", lw: 0.5 },
      "A-WALL": { color: 7, ltype: "CONTINUOUS", lw: 0.35 },
      "A-SLAB-OUTLINE": { color: 4, ltype: "CONTINUOUS", lw: 0.25 },
      "A-STAIR-WELL": { color: 6, ltype: "CONTINUOUS", lw: 0.25 },
      "A-SHEAR-WALL": { color: 1, ltype: "CONTINUOUS", lw: 0.5 },
      "A-RETAINING-WALL": { color: 3, ltype: "CONTINUOUS", lw: 0.5 },
      "A-WATER-TANK": { color: 5, ltype: "CONTINUOUS", lw: 0.35 },
      "A-PROPERTY-LINE": { color: 1, ltype: "CENTER", lw: 0.35 },
      "A-TEXT": { color: 7, ltype: "CONTINUOUS", lw: 0.18 }
    };
    return toDxf([d], layers, false);
  }
  var A_LAYERS = {
    "A-GRID": { color: 8, ltype: "CENTER", lw: 0.13 },
    "A-COLUMN": { color: 2, ltype: "CONTINUOUS", lw: 0.5 },
    "A-SLAB-OUTLINE": { color: 4, ltype: "CONTINUOUS", lw: 0.25 },
    "A-STAIR-WELL": { color: 6, ltype: "CONTINUOUS", lw: 0.25 },
    "A-SHEAR-WALL": { color: 1, ltype: "CONTINUOUS", lw: 0.5 },
    "A-WALL": { color: 7, ltype: "CONTINUOUS", lw: 0.35 }
  };
  function sampleSkewDxf(angle = 70) {
    const us = [0, 5e3, 1e4, 15e3], vs = [0, 4500, 9e3], al = angle * Math.PI / 180, c = Math.cos(al), sn = Math.sin(al);
    const P = (u, v) => ({ x: u + v * c, y: v * sn }), U1 = us[us.length - 1], V1 = vs[vs.length - 1];
    const d = new Drawing("A-01", "ARCHITECTURAL LAYOUT", 100);
    const ln = (layer, a, b) => d.line(layer, a.x, a.y, b.x, b.y);
    for (const u of us) ln("A-GRID", P(u, -1500), P(u, V1 + 1500));
    for (const v of vs) ln("A-GRID", P(-1500, v), P(U1 + 1500, v));
    for (const u of us) for (const v of vs) {
      const q = P(u, v);
      d.rect("A-COLUMN", q.x - 175, q.y - 150, q.x + 175, q.y + 150);
    }
    d.poly("A-SLAB-OUTLINE", [P(-150, -150), P(U1 + 150, -150), P(U1 + 150, V1 + 150), P(-150, V1 + 150)], true);
    d.rect("A-SHEAR-WALL", 6e3, -100, 9e3, 100);
    {
      const a = P(6e3, V1), b = P(9e3, V1);
      d.rect("A-SHEAR-WALL", a.x, a.y - 100, b.x, b.y + 100);
    }
    return toDxf([d], A_LAYERS, false);
  }
  function sampleCurvedDxf() {
    const radii = [12e3, 17e3, 22e3], angs = [60, 75, 90, 105, 120], rad = Math.PI / 180;
    const P = (r, a) => ({ x: r * Math.cos(a * rad), y: r * Math.sin(a * rad) });
    const d = new Drawing("A-01", "ARCHITECTURAL LAYOUT", 100);
    for (const a of angs) {
      const p = P(radii[0] - 1500, a), q = P(radii[2] + 1500, a);
      d.line("A-GRID", p.x, p.y, q.x, q.y);
    }
    for (const r of radii) for (const a of angs) {
      const t = a * rad, o = P(r, a), e = { x: -Math.sin(t), y: Math.cos(t) }, n3 = { x: Math.cos(t), y: Math.sin(t) }, h = 175;
      d.poly("A-COLUMN", [[-h, -h], [h, -h], [h, h], [-h, h]].map(([i, j]) => ({ x: o.x + i * e.x + j * n3.x, y: o.y + i * e.y + j * n3.y })), true);
    }
    const arc = (r, a0, a1) => Array.from({ length: 41 }, (_, i) => P(r, a0 + (a1 - a0) * i / 40));
    d.poly("A-SLAB-OUTLINE", [...arc(radii[2] + 150, 59.6, 120.4), ...arc(radii[0] - 150, 120.4, 59.6)], true);
    const out = toDxf([d], A_LAYERS, false), arcs = radii.map((r) => `0
ARC
8
A-GRID
10
0
20
0
40
${r}
50
56
51
124
`).join("");
    const at = out.lastIndexOf("0\nENDSEC");
    return out.slice(0, at) + arcs + out.slice(at);
  }
  function sampleUpperDxf() {
    const xs = [0, 5e3, 1e4, 14500], ys = [0, 6500, 13e3], X1 = xs[xs.length - 1], Y1 = ys[ys.length - 1];
    const d = new Drawing("A-02", "ARCHITECTURAL LAYOUT, UPPER FLOORS", 100);
    for (const x of xs) d.line("A-GRID", x, -1500, x, Y1 + 1500);
    for (const y of ys) d.line("A-GRID", -1500, y, X1 + 1500, y);
    for (const x of xs) for (const y of ys) d.rect("A-COLUMN", x - 150, y - 200, x + 150, y + 200);
    d.rect("A-SLAB-OUTLINE", -150, -150, X1 + 150, Y1 + 150);
    d.rect("A-SHEAR-WALL", 6e3, -100, 9e3, 100);
    d.rect("A-SHEAR-WALL", 6e3, Y1 - 100, 9e3, Y1 + 100);
    return toDxf([d], A_LAYERS, false);
  }

  // src/core/index.ts
  var UPPER_GROUPS = ["Slabs", "Beams", "Columns", "Shear walls", "Stairs"];
  var isLayout = (d) => Array.isArray(d.xs);
  var whole = (a) => {
    var _a, _b, _c, _d, _e, _f, _g;
    return { ...a, boundary: (_a = a.boundary) != null ? _a : [], retaining: (_b = a.retaining) != null ? _b : [], tanks: (_c = a.tanks) != null ? _c : [], grid: (_d = a.grid) != null ? _d : "ortho", rotation: (_e = a.rotation) != null ? _e : 0, origin: (_f = a.origin) != null ? _f : { x: 0, y: 0 }, toGrid: (_g = a.toGrid) != null ? _g : (q) => q };
  };
  function generateFromLayout(layout, params, upper) {
    return generate(layout, guessLayers([]), params, "mm", upper);
  }
  function generate(doc, layers, params0, unit = "auto", upper) {
    var _a, _b, _c, _d, _e, _f, _g, _h, _i, _j;
    const params = applyCodes(params0).P;
    if (!(Number(params.maxBarDia) > 0)) params.maxBarDia = barMaxOf(params.storeys);
    setSheetInfo({
      paper: params.paper,
      project: params.project,
      client: params.client,
      location: params.location,
      consultant: params.consultant,
      consultantAddress: params.consultantAddress,
      projectNo: params.projectNo,
      date: (_a = params.date) != null ? _a : (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
      designedBy: params.designedBy,
      drawnBy: params.drawnBy,
      checkedBy: params.checkedBy,
      approvedBy: params.approvedBy
    });
    const mk = (a0, p) => buildModel(p.beamsUnderWalls === false || p.slabSystem === "flat" ? { ...a0, heavyWalls: [] } : a0, p.minColumn, p.slabSystem === "flat" ? Infinity : p.maxSlabSpan, p.beamWidth, p.slabSystem === "flat" ? Infinity : p.cantSlabMax);
    const n3 = params.storeys, list = Array.isArray(upper) ? upper : upper ? [upper] : [];
    const ups = list.map((u) => {
      var _a2;
      return { ...u, from: Math.round((_a2 = u.from) != null ? _a2 : list.length === 1 ? params.changeStorey : NaN) };
    }).sort((a, b) => a.from - b.from);
    if (ups.length > 4) throw new Error("At most four upper layouts are supported.");
    if (ups.some((u, i) => !(u.from >= 1 && u.from < n3) || i > 0 && u.from <= ups[i - 1].from))
      throw new Error(`With ${ups.length > 1 ? "upper layouts" : "an upper layout"}, enter how many floors are built to the main layout${ups.length > 1 ? " and to each layout below the top one, as increasing numbers" : ""}: from 1 to ${n3 - 1} (the building has ${n3} suspended floors).`);
    const split = isLayout(doc) ? null : splitMixedGrid(doc, layers);
    if (split && split.length > 5) throw new Error("The grid layer holds more than five separate grids: design the parts as separate files.");
    const partLayers = split ? { ...layers, slab: [] } : layers;
    const read = (d) => {
      const a = isLayout(d) ? whole(d) : interpret(d, partLayers, unit), g = params.gridShift;
      if (split) {
        const X1 = a.xs[a.xs.length - 1], Y1 = a.ys[a.ys.length - 1];
        a.shearWalls = a.shearWalls.filter((w) => {
          const x = (w.x0 + w.x1) / 2, y = (w.y0 + w.y1) / 2;
          return x > -500 && x < X1 + 500 && y > -500 && y < Y1 + 500;
        });
      }
      return g && a.grid !== "polar" ? shiftGrid(a, a.xs.map((_, i) => {
        var _a2, _b2;
        return (_b2 = (_a2 = g.x) == null ? void 0 : _a2[String(i + 1)]) != null ? _b2 : 0;
      }), a.ys.map((_, j) => {
        var _a2, _b2;
        return (_b2 = (_a2 = g.y) == null ? void 0 : _a2[axisLetter(j)]) != null ? _b2 : 0;
      })) : a;
    };
    const arch = read(split ? split[0] : doc), archs = [arch], sideBySide = [];
    for (const u of ups) {
      const a = isLayout(u.doc) ? whole(u.doc) : interpret(u.doc, (_b = u.layers) != null ? _b : guessLayers(u.doc.layers), (_c = u.unit) != null ? _c : unit), probe = 1e4 / arch.unitScale;
      const apart = a.origin.x > arch.origin.x + arch.xs[arch.xs.length - 1] || a.origin.x + a.xs[a.xs.length - 1] < arch.origin.x || a.origin.y > arch.origin.y + arch.ys[arch.ys.length - 1] || a.origin.y + a.ys[a.ys.length - 1] < arch.origin.y;
      if (u.alignOrigins || apart && a.unitScale === arch.unitScale) {
        if (!u.alignOrigins) sideBySide.push(ups.indexOf(u) + 1);
        a.origin = { ...arch.origin };
        a.tanks = [];
        a.retaining = [];
        a.boundary = [];
        archs.push(a);
        continue;
      }
      for (const q2 of [{ x: 0, y: 0 }, { x: probe, y: 0 }, { x: 0, y: probe }]) {
        const g0 = arch.toGrid(q2), g1 = a.toGrid(q2);
        if (a.unitScale !== arch.unitScale || Math.hypot(g0.x - g1.x, g0.y - g1.y) > 5) throw new Error("The upper layout does not line up with the main layout. Both must be drawn in the same position, in the same units and with the same grid directions (for a curved grid: the same centre, outer arc and first radial axis).");
      }
      a.tanks = [];
      a.retaining = [];
      a.boundary = [];
      archs.push(a);
    }
    const bounds = [0, ...ups.map((u) => u.from), n3], nb = archs.length;
    const qs = params.floorQk.split(/[,;\s]+/).filter((v) => v.trim());
    const colBump = archs.map(() => 0);
    const Pof = (i) => {
      const P0 = Pof0(i);
      return colBump[i] ? { ...P0, minColumn: P0.minColumn + colBump[i] } : P0;
    };
    const Pof0 = (i) => {
      const hsAll = params.storeyHeights, q2 = qs.slice(bounds[i], bounds[i + 1]), base2 = { ...params, storeys: bounds[i + 1] - bounds[i], floorQk: (q2.length ? q2 : qs.slice(-1)).join(","), storeyHeights: hsAll && hsAll.length ? hsAll.slice(bounds[i], bounds[i + 1]) : void 0 };
      return i === 0 ? nb > 1 ? base2 : params : { ...base2, foundation: "pads", soilBearing: Math.max(params.soilBearing, 2e3), basementDepth: 0, waterTableDepth: 0, retainingHeight: 0, tankL: 0, tankB: 0, setbackStorey: 0, setbackExtent: "", changeStorey: 0, boundaryOffset: -1, overrides: void 0 };
    };
    const offsetColumns = (m) => {
      var _a2;
      for (const [key, d] of Object.entries((_a2 = params.columnShift) != null ? _a2 : {})) {
        const c = m.columns.find((q2) => `${m.xLabels[q2.ix]}/${m.yLabels[q2.iy]}` === key);
        if (!c || m.toReal) continue;
        const lim = Math.max(c.b, c.h) / 2 + 250, cl = (v) => Math.max(-lim, Math.min(lim, v));
        c.cx = c.x + cl(d.dx);
        c.cy = c.y + cl(d.dy);
        if (Math.abs(d.dx) > lim || Math.abs(d.dy) > lim) m.warnings.push(`Column ${key} can be set at most ${Math.round(lim)} mm off its axes (it must stay on its beams): it was put at that limit. To move it further, move its axis.`);
        else if (Math.hypot(c.cx - c.x, c.cy - c.y) > 1) m.warnings.push(`Column ${key} is set ${Math.round(c.cx - c.x)} / ${Math.round(c.cy - c.y)} mm off its axes: its footing is centred on it, and the off-centre beam loads are added to its bending. Widen or offset the beams so that they still land on the column.`);
      }
    };
    const designAll = (scale2, given) => {
      var _a2, _b2;
      const out = [];
      let stack;
      for (let i = nb - 1; i >= 0; i--) {
        const P = Pof(i), model2 = mk(archs[i], P);
        if (i === 0) offsetColumns(model2);
        const design2 = runDesign(model2, P, stack, scale2[i], given && rekey(given[i], model2));
        out[i] = { model: model2, design: design2 };
        if (i === 0) break;
        const dx = archs[i].origin.x - archs[i - 1].origin.x, dy = archs[i].origin.y - archs[i - 1].origin.y, fr = design2.frame;
        const env = (N) => {
          const x = Math.max(Math.abs(N[2]), Math.abs(N[3])), y = Math.max(Math.abs(N[4]), Math.abs(N[5]));
          return Math.max(x + 0.3 * y, y + 0.3 * x);
        };
        stack = {
          storeysAbove: n3 - bounds[i],
          W: (_b2 = fr == null ? void 0 : fr.W) != null ? _b2 : design2.columns.reduce((a, c) => a + 0.85 * c.Nser, 0) + ((_a2 = stack == null ? void 0 : stack.W) != null ? _a2 : 0),
          wind: fr ? { x: fr.storeyForce.wx.reduce((a, b) => a + b, 0), y: fr.storeyForce.wy.reduce((a, b) => a + b, 0) } : void 0,
          loads: design2.columns.map((c) => {
            var _a3, _b3, _c2, _d2, _e2, _f2;
            const N = (_b3 = (_a3 = fr == null ? void 0 : fr.columns.get(c.col.id)) == null ? void 0 : _a3[0]) == null ? void 0 : _b3.N;
            return {
              x: c.col.x + dx,
              y: c.col.y + dy,
              uls: c.levels[0].NEd,
              ser: c.Nser,
              b: c.b,
              h: c.h,
              label: `${model2.xLabels[c.col.ix]}/${model2.yLabels[c.col.iy]}`,
              dNE: given ? 0 : (N ? env(N) : 0) + ((_d2 = (_c2 = c.col.top) == null ? void 0 : _c2.dNE) != null ? _d2 : 0),
              dNW: given ? 0 : (N ? Math.max(Math.abs(N[6]), Math.abs(N[7])) : 0) + ((_f2 = (_e2 = c.col.top) == null ? void 0 : _e2.dNW) != null ? _f2 : 0)
            };
          })
        };
        if (given) stack.wind = void 0;
      }
      return out;
    };
    let given0 = [], oneModelError = "";
    const rekey = (fa, fresh) => {
      var _a2;
      const src = (_a2 = given0.find((g) => g.fa === fa)) == null ? void 0 : _a2.model;
      if (!src || src === fresh) return fa;
      const beams = new Map(fa.beams);
      src.beams.forEach((l, li) => l.spans.forEach((sp, si) => {
        var _a3;
        const v = fa.beams.get(sp), to = (_a3 = fresh.beams[li]) == null ? void 0 : _a3.spans[si];
        if (v && to) beams.set(to, v);
      }));
      return { ...fa, beams };
    };
    const scale = archs.map(() => 1);
    let blocks = designAll(scale);
    let oneModel = false;
    if (nb > 1 && blocks.every((b) => b.design.frame && b.design.frameInput)) try {
      for (let iter = 0; iter < 5; iter++) {
        if (iter >= 2) {
          const over = blocks.map((b) => {
            const f3 = b.design.frame;
            return !!f3 && Math.max(...f3.drift.x, ...f3.drift.y) > 5e-3;
          });
          if (!over.some(Boolean)) break;
          over.forEach((o, i) => {
            if (o) colBump[i] += 50;
          });
        }
        const f0 = blocks[0].design.frame, parts = blocks.map((b, i) => {
          var _a2, _b2;
          const fi = b.design.frameInput;
          return {
            model: b.model,
            beams: fi.beams,
            columns: b.design.columns,
            f0: bounds[i],
            n: bounds[i + 1] - bounds[i],
            dx: archs[i].origin.x - archs[0].origin.x,
            dy: archs[i].origin.y - archs[0].origin.y,
            floorG: fi.floorG,
            floorQ: fi.floorQ,
            W: fi.W,
            setback: fi.setback,
            wallT: fi.wallT,
            topSection: new Map(((_b2 = (_a2 = b.design.stack) == null ? void 0 : _a2.transfers) != null ? _b2 : []).flatMap((tb) => tb.line.spans.map((sp) => [sp, { b: tb.b, h: tb.h }])))
          };
        });
        const W = parts.reduce((a, p) => a + p.W, 0), q2 = Math.max(1.5, 0.8 * Math.min(...blocks.map((b) => b.design.frameInput.q)));
        const Sd = designSpectrum(f0.T1, params.ag, params.groundType, q2), lambda = f0.Sd > 0 && f0.W > 0 ? Math.min(1, Math.max(0.85, f0.Fb / (f0.Sd * f0.W))) : 1;
        const all = analyseBuilding(parts, { seismic: { W, Fb: Sd * W * lambda, q: q2, T1: f0.T1, Sd }, spectrum: (T) => designSpectrum(T, params.ag, params.groundType, q2) }, params, material(params));
        given0 = all.map((fa, i) => ({ fa, model: blocks[i].model }));
        blocks = designAll(scale, all);
      }
      oneModel = true;
    } catch (e) {
      oneModelError = e.message;
      blocks = designAll(scale);
      if (blocks.every((b) => b.design.frame)) {
        const W = blocks.map((b) => b.design.frame.W), own = W.map((w, i) => {
          var _a2;
          return (w - ((_a2 = W[i + 1]) != null ? _a2 : 0)) / (bounds[i + 1] - bounds[i]);
        });
        const zw = (i) => {
          let t = 0;
          for (let f3 = bounds[i] + 1; f3 <= bounds[i + 1]; f3++) t += f3 * own[i];
          return t;
        }, all = archs.reduce((a, _, i) => a + zw(i), 0);
        for (let i = 1; i < nb; i++) {
          let above = 0;
          for (let j = i; j < nb; j++) above += zw(j);
          scale[i] = Math.max(1, blocks[0].design.frame.Fb * above / all / blocks[i].design.frame.Fb);
        }
        if (scale.some((k) => k > 1.02)) blocks = designAll(scale);
      }
    }
    if (blocks.length > 1) groupBlocks(blocks);
    const { model, design } = blocks[0];
    if (params.roofTruss) {
      design.truss = designTruss(blocks[blocks.length - 1].model, params, params.roofTruss);
      design.warnings.push(...design.truss.warnings);
      design.warnings.push("The architect shows a sheeted roof on trusses (sheet S-14). The top floor is still designed with its concrete slab, which is on the safe side for the beams, columns and footings. Where there is no slab under the trusses, the top-floor beams become roof beams only: leave the slab reinforcement of that floor out and check with the engineer.");
    }
    if (unevenStoreys(params) && !design.codeNotes.some((t) => /^Storey heights, bottom first/.test(t))) design.codeNotes.push(`Storey heights, bottom first: ${Array.from({ length: n3 }, (_, i) => storeyH(params, i + 1)).join(", ")} mm. Each storey is analysed and its columns designed on its own height.`);
    const uppers = blocks.slice(1).map((b, k) => {
      var _a2, _b2;
      const prefix = "UVYZ"[k], dU = b.design;
      Object.assign(dU, { footings: [], footingTypes: [], tieBeams: [], foundationBeams: [], straps: [], pileCaps: [], pile: null, raft: null, wallFootings: [] });
      const U = (o) => o.mark = `${prefix}${o.mark}`;
      (_a2 = dU.stack) == null ? void 0 : _a2.transfers.forEach(U);
      dU.columns.forEach(U);
      dU.slab.panels.forEach(U);
      dU.cantilevers.forEach(U);
      dU.stairs.forEach(U);
      (_b2 = dU.lateral) == null ? void 0 : _b2.walls.forEach(U);
      dU.bbs = dU.bbs.filter((r) => UPPER_GROUPS.includes(memberGroup(r.member))).map((r) => ({ ...r, member: /^Beam /.test(r.member) ? r.member : / [A-Z]+\d+/.test(r.member) ? r.member.replace(/ ([A-Z]+\d+)/, ` ${prefix}$1`) : `${r.member} (layout ${prefix})` }));
      dU.quantities = dU.quantities.filter((q2) => UPPER_GROUPS.includes(q2.group));
      return { model: b.model, design: dU, fromStorey: bounds[k + 1] + 1, toStorey: bounds[k + 2], prefix, seismicScale: oneModel ? 1 : scale[k + 1] };
    });
    for (const up of uppers) {
      design.bbs.push(...up.design.bbs);
      for (const q2 of up.design.quantities) {
        const r = design.quantities.find((x) => x.group === q2.group);
        if (r) {
          r.concrete += q2.concrete;
          r.formwork += q2.formwork;
          r.steel += q2.steel;
        } else design.quantities.push({ ...q2 });
      }
      const tag = uppers.length > 1 ? `Storeys ${up.fromStorey}-${up.toStorey}` : "Upper floors";
      if (!oneModel && up.seismicScale > 1.02) design.warnings.push(`${tag}: the earthquake forces were multiplied by ${up.seismicScale.toFixed(2)}, so that this block takes its share of the whole building's base shear (lateral force method).`);
      design.warnings.push(...up.design.warnings.filter((w) => !/footing|foundation|raft|pile|bearing pressure/i.test(w)).map((w) => `${tag}: ${w}`));
    }
    if (uppers.length) design.stackedStoreys = n3 - bounds[1];
    if (sideBySide.length) design.warnings.push(`Upper layout ${sideBySide.join(", ")} is drawn beside the main plan, not over it: it was placed with its first grid intersection (axis 1/A) on the main plan's. If the two plans line up at another point, move one of them in the drawing so that they overlap as built.`);
    if (oneModelError) design.warnings.push(`The layouts could not be analysed together in one 3D model (${oneModelError}); each block was analysed on its own and linked by loads instead.`);
    let setbackBlock;
    if (design.setback) try {
      const sb = design.setback, P0 = Pof(0), a0 = archs[0], tol = 50, inX = (x) => x > sb.x0 - tol && x < sb.x1 + tol, inY = (y) => y > sb.y0 - tol && y < sb.y1 + tol;
      const T = (p) => ({ x: p.x - sb.x0, y: p.y - sb.y0 }), inside = (p, m = 300) => p.x > sb.x0 - m && p.x < sb.x1 + m && p.y > sb.y0 - m && p.y < sb.y1 + m;
      const mid = (o) => ({ x: o.reduce((s2, p) => s2 + p.x, 0) / o.length, y: o.reduce((s2, p) => s2 + p.y, 0) / o.length });
      const aU = {
        ...a0,
        xs: a0.xs.filter(inX).map((x) => x - sb.x0),
        ys: a0.ys.filter(inY).map((y) => y - sb.y0),
        xLabels: model.xLabels.filter((_, i) => inX(model.xs[i])),
        yLabels: model.yLabels.filter((_, j) => inY(model.ys[j])),
        columns: a0.columns.filter((c) => inside(c)).map((c) => ({ ...c, ...T(c) })),
        outline: [{ x: -150, y: -150 }, { x: sb.x1 - sb.x0 + 150, y: -150 }, { x: sb.x1 - sb.x0 + 150, y: sb.y1 - sb.y0 + 150 }, { x: -150, y: sb.y1 - sb.y0 + 150 }],
        openings: a0.openings.filter((o) => inside(mid(o), 0)).map((o) => o.map(T)),
        stairs: a0.stairs.filter((o) => inside(mid(o), 0)).map((o) => o.map(T)),
        walls: a0.walls.filter((w) => inside(w.a) && inside(w.b)).map((w) => ({ a: T(w.a), b: T(w.b) })),
        shearWalls: a0.shearWalls.filter((w) => inside({ x: (w.x0 + w.x1) / 2, y: (w.y0 + w.y1) / 2 })).map((w) => ({ x0: w.x0 - sb.x0, x1: w.x1 - sb.x0, y0: w.y0 - sb.y0, y1: w.y1 - sb.y0 })),
        boundary: [],
        retaining: [],
        tanks: [],
        warnings: [],
        upperOutline: null,
        toReal: a0.toReal && ((p) => a0.toReal({ x: p.x + sb.x0, y: p.y + sb.y0 })),
        polar: a0.polar && { ...a0.polar, Rout: a0.polar.Rout - sb.y0, Rdesign: (_d = a0.polar.Rdesign) != null ? _d : a0.polar.Rout }
      };
      const PT = { ...P0, storeys: P0.storeys - sb.full, floorQk: "", foundation: "pads", soilBearing: Math.max(P0.soilBearing, 2e3), basementDepth: 0, waterTableDepth: 0, retainingHeight: 0, tankL: 0, tankB: 0, setbackStorey: 0, setbackExtent: "", boundaryOffset: -1, overrides: void 0 };
      const mT = mk(aU, PT), dT = runDesign(mT, PT);
      const U = (o) => o.mark = `R${o.mark}`;
      dT.beams.forEach(U);
      dT.slab.panels.forEach(U);
      dT.cantilevers.forEach(U);
      design.bbs.push(...dT.bbs.filter((r) => ["Slabs", "Beams"].includes(memberGroup(r.member))).map((r) => ({ ...r, member: / [A-Z]+\d+/.test(r.member) ? r.member.replace(/ ([A-Z]+\d+)/, " R$1") : `${r.member} (above the setback)` })));
      design.warnings.push(...dT.slab.warnings.map((w) => `Floors above the setback: ${w}`));
      const missing = model.columns.filter((c) => sb.inside(c)).length - mT.columns.length;
      if (missing > 0) design.warnings.push(`Floors above the setback: ${missing} column(s) beside a stair well or void at the edge of the reduced floor are not shown on R-01. They continue as on S-04; frame that bay as on S-01.`);
      setbackBlock = { model: mT, design: dT };
    } catch (e) {
      design.warnings.push(`The floors above the setback could not be designed as a floor of their own (${e.message}): build them as the same members of the full floor, and check their edge beams by hand.`);
    }
    const wings = [];
    for (const [k, part] of (split != null ? split : []).slice(1).entries()) {
      const prefix = "WXKL"[k], aW = read(part);
      aW.tanks = [];
      aW.retaining = [];
      aW.boundary = [];
      const PW = { ...params, setbackStorey: 0, setbackExtent: "", changeStorey: 0, basementDepth: 0, waterTableDepth: 0, retainingHeight: 0, tankL: 0, tankB: 0, septicUsers: 0, boundaryOffset: -1, overrides: void 0, gridShift: void 0 };
      const mW = mk(aW, PW), dW = runDesign(mW, PW);
      wings.push({ model: mW, design: dW, prefix });
      let sharedPads = 0, doubled = 0;
      for (const cw of dW.columns) {
        const cm = [design, ...wings.slice(0, -1).map((w) => w.design)].flatMap((d0) => d0.columns.map((c) => ({ c, d0 }))).find((o) => o.c.col.raw && cw.col.raw && Math.hypot(o.c.col.raw.x - cw.col.raw.x, o.c.col.raw.y - cw.col.raw.y) < 400);
        if (!cm) continue;
        doubled++;
        const fm = cm.d0.footings.findIndex((f3) => f3.col === cm.c), fw = dW.footings.findIndex((f3) => f3.col === cw);
        if (fm < 0 || fw < 0) continue;
        const pair = { ...cm.c, b: cm.c.b + cw.b + 50, Nser: cm.c.Nser + cw.Nser, NEd: cm.c.NEd + cw.NEd };
        const old = cm.d0.footings[fm], nf = { ...designFooting(pair, cm.d0.params, cm.d0.mat), mark: `${old.mark}J` }, ty = cm.d0.footingTypes.find((t) => t.design.mark === old.mark);
        if (ty) ty.count--;
        cm.d0.footingTypes = [...cm.d0.footingTypes.filter((t) => t.count > 0), { design: nf, count: 1 }];
        cm.d0.footings[fm] = nf;
        dW.footings.splice(fw, 1);
        sharedPads++;
      }
      const U = (o) => o.mark = `${prefix}${o.mark}`;
      [dW.beams, (_f = (_e = dW.stack) == null ? void 0 : _e.transfers) != null ? _f : [], dW.columns, dW.slab.panels, dW.cantilevers, dW.cornerBalconies, dW.stairs, (_h = (_g = dW.lateral) == null ? void 0 : _g.walls) != null ? _h : [], (_j = (_i = dW.lateral) == null ? void 0 : _i.coupling) != null ? _j : [], dW.footings, dW.foundationBeams, dW.straps, dW.pileCaps, dW.tieBeams, dW.wallFootings].forEach((l) => l.forEach(U));
      design.bbs.push(...dW.bbs.map((r) => ({ ...r, member: / [A-Z]+\d+/.test(r.member) ? r.member.replace(/ ([A-Z]+\d+)/, ` ${prefix}$1`) : `${r.member} (part ${prefix})` })));
      for (const q2 of dW.quantities) {
        const r = design.quantities.find((x) => x.group === q2.group);
        if (r) {
          r.concrete += q2.concrete;
          r.formwork += q2.formwork;
          r.steel += q2.steel;
        } else design.quantities.push({ ...q2 });
      }
      if (doubled) design.warnings.push(`Part ${prefix}: ${doubled} column(s) stand on its grid and on another part's grid as well. Each part has its own column there, side by side across the movement joint${sharedPads ? `; ${sharedPads} pair(s) share one pad footing (mark ending in J), designed for both columns` : "; give each pair one shared foundation"}.`);
      design.warnings.push(...dW.warnings.map((w) => `Part ${prefix}: ${w}`));
    }
    if (wings.length) design.warnings.unshift(`The grid layer holds ${wings.length + 1} separate grids. They are designed as ${wings.length + 1} separate structures with movement joints between them: the first on sheets S-01 onward, the other${wings.length > 1 ? "s" : ""} on sheets ${wings.map((w) => `${w.prefix}-01`).join(", ")} onward. The slab outline is not used: every bay with four columns is slab.${ups.length ? " The upper layouts apply to the first part only." : ""}`);
    const fn = params.floorNames && params.floorNames.length === n3 ? params.floorNames.map((v) => String(v).toUpperCase()) : null;
    const span = (lo, hi) => {
      var _a2;
      const l = fn.slice(lo, hi), roof = l.length > 1 && /ROOF/.test(l[l.length - 1]), m = roof ? l.slice(0, -1) : l;
      const body = m.length <= 1 ? (_a2 = m[0]) != null ? _a2 : "" : m.length === 2 ? roof ? `${m[0]}, ${m[1]}` : `${m[0]} AND ${m[1]}` : `${m[0]} TO ${m[m.length - 1]}`;
      return roof ? `${body} AND ROOF` : body;
    };
    const named = (dr, lo, hi) => {
      if (!fn) return;
      const num = dr.id.replace(/^.*-(\d\d)[A-Z]?$/, "$1"), one = hi - lo === 1, top = hi === n3;
      if (num === "13") dr.title = `${fn[hi - 1]} FRAMING PLAN${top ? "" : " (CARRIES THE LAYOUT ABOVE)"}`;
      else if (num === "01") dr.title = soloPlan.has(dr) ? `${span(lo, hi)} FRAMING PLAN${top ? "" : " (CARRIES THE LAYOUT ABOVE)"}` : one ? `${fn[lo]} FRAMING PLAN (AS A TYPICAL FLOOR, FOR REFERENCE)` : `${span(lo, hi - 1)} FRAMING PLAN`;
      else if (num === "03" && pool.length) return;
      else if (["00", "02", "03"].includes(num)) dr.title = `${dr.title} - ${span(lo, hi)}`;
      else if (num === "04" && lo > 0) dr.title = `${dr.title} - ${span(lo, hi)} (storey 1 here = ${fn[lo]})`;
      else if (lo > 0) dr.title = `${dr.title} - ${span(lo, hi)}`;
    };
    const slabSheet = (m, d) => d.flat ? flatPlan(m, d) : d.precast ? precastPlan(m, d) : d.ribbed ? ribbedPlan(m, d) : slabPlan(m, d);
    const soloPlan = /* @__PURE__ */ new WeakSet();
    const framing = (m, d) => {
      if (!d.stack) {
        const a = framingPlan(m, d);
        a.title = "FLOOR AND ROOF FRAMING PLAN";
        soloPlan.add(a);
        return [a];
      }
      if (d.params.storeys === 1) {
        const a = framingPlan(m, d, true);
        a.id = "S-01";
        soloPlan.add(a);
        return [a];
      }
      return [framingPlan(m, d), framingPlan(m, d, true)];
    };
    const pool = uppers.map((u) => u.design);
    const sheetSet = (m, d) => {
      var _a2, _b2;
      return [
        recognisedLayout(m, d),
        ...framing(m, d),
        slabSheet(m, d),
        ...d.beams.length || d === design && pool.some((x) => x.beams.length) ? beamDetails(m, d, d === design ? pool : []) : [],
        columnSchedule(d),
        ...scheduleSheet(d),
        d.raft ? raftPlan(m, d) : foundationPlan(m, d),
        ...d.stairs.length ? [stairDetails(m, d)] : [],
        ...d.lateral ? [wallDetails(m, d)] : [],
        ...((_a2 = d.retaining) == null ? void 0 : _a2.ok) || d.tanks.some((t) => t.ok) || ((_b2 = d.basement) == null ? void 0 : _b2.ok) ? [siteWorks(m, d)] : [],
        typicalDetails(d),
        ...d.frame ? [analysisSheet(m, d)] : [],
        buildingSection(m, d),
        ...d === design && design.truss ? [trussSheet(blocks[blocks.length - 1].model, design.truss, params)] : []
      ];
    };
    const budget = n3 + 1 + 2, limited = params.sheetLimit === true || params.sheetLimit === "yes";
    const buildSet = () => {
      const sheets2 = sheetSet(model, design);
      const content = (dr) => {
        var _a2, _b2;
        return JSON.stringify(dr.ents.slice(0, (_b2 = (_a2 = dr.sheet) == null ? void 0 : _a2.from) != null ? _b2 : dr.ents.length).map((e) => e.t === "text" ? { ...e, s: e.s.replace(/\b[UVYZ](?=[A-Z]{1,3}\d)/g, "") } : e));
      };
      for (const dr of sheets2) named(dr, 0, bounds[1]);
      const retitle = (us, prefix, suffix) => {
        for (const dr of us) {
          const old = `${dr.id}  ${dr.title}`;
          dr.id = dr.id.replace("S-", `${prefix}-`);
          dr.title = `${dr.title} - ${suffix(dr.id)}`;
          for (const e of dr.ents) if (e.t === "text") e.s = e.s === old ? `${dr.id}  ${dr.title}` : e.s.replace(/\bS-(0[0-3]|13)\b/g, `${prefix}-$1`);
        }
        return us;
      };
      if (setbackBlock) {
        const { model: mT, design: dT } = setbackBlock, sb = design.setback;
        sheets2.push(...retitle([framingPlan(mT, dT), slabSheet(mT, dT), ...dT.beams.length ? beamDetails(mT, dT) : [], framingPlan(mT, dT, true)], "R", () => `FLOORS ABOVE THE SETBACK, STOREYS ${sb.full + 1} TO ${Pof(0).storeys} (columns: see S-04)`));
      }
      let rep2 = report(model, design);
      for (const wg of wings) {
        const ws = sheetSet(wg.model, wg.design).filter((dr) => !["S-09", "S-10"].includes(dr.id));
        for (const dr of ws) {
          const old = `${dr.id}  ${dr.title}`;
          dr.id = dr.id.replace("S-", `${wg.prefix}-`);
          dr.title = `${dr.title} - PART ${wg.prefix}`;
          for (const e of dr.ents) if (e.t === "text") e.s = e.s === old ? `${dr.id}  ${dr.title}` : e.s.replace(/\bS-(0[0-8]|1[1-3])\b/g, `${wg.prefix}-$1`);
        }
        sheets2.push(...ws);
        rep2 += `

---

# PART ${wg.prefix} (separate structure beyond a movement joint)

` + report(wg.model, wg.design);
      }
      for (const up of uppers) {
        const { model: mU, design: dU, prefix } = up, range = `STOREYS ${up.fromStorey} TO ${up.toStorey}`;
        const stairU = dU.stairs.length ? stairDetails(mU, dU) : null, stair0 = sheets2.find((x) => x.id === "S-07");
        const sameStair = !!stairU && !!stair0 && content(stairU) === content(stair0);
        const us = [
          recognisedLayout(mU, dU),
          ...framing(mU, dU),
          slabSheet(mU, dU),
          columnSchedule(dU),
          ...stairU && !sameStair ? [stairU] : [],
          ...dU.lateral ? [wallDetails(mU, dU)] : [],
          ...dU.frame && !oneModel ? [analysisSheet(mU, dU)] : []
        ];
        const own = new RegExp(`\\bS-(0[0-24]|${sameStair ? "" : "07|"}08|11|13)\\b`, "g");
        for (const dr of us) {
          const old = `${dr.id}  ${dr.title}`;
          dr.id = dr.id.replace("S-", `${prefix}-`);
          if (fn) named(dr, up.fromStorey - 1, up.toStorey);
          else dr.title = `${dr.title} - UPPER LAYOUT, ${range}${dr.id.endsWith("-04") ? ` (storey 1 here = storey ${up.fromStorey})` : ""}`;
          for (const e of dr.ents) if (e.t === "text") e.s = e.s === old ? `${dr.id}  ${dr.title}` : e.s.replace(own, `${prefix}-$1`);
        }
        sheets2.push(...us);
        rep2 += `

---

# UPPER LAYOUT: storeys ${up.fromStorey} to ${up.toStorey}

Storey numbers, loads and marks below are those of this block on its own (its storey 1 is storey ${up.fromStorey} of the building). Its columns stand on the block below; it has no foundations of its own.

` + report(mU, dU);
      }
      const bbs2 = bbsSheets(design).flatMap(relayout);
      bbs2.forEach((dr, i) => dr.stamp(i + 1, bbs2.length));
      sheets2.splice(0, sheets2.length, ...sheets2.flatMap(relayout));
      const isCheck = (dr) => /-(00|11)[A-Z]?$/.test(dr.id), checks2 = [];
      if (limited) {
        checks2.push(...compose(sheets2.filter(isCheck), { prefix: "CHK" }));
        checks2.forEach((dr, i) => dr.stamp(i + 1, checks2.length));
        const rank = (dr) => {
          const m = /^([A-Z]+)-(\d\d)/.exec(dr.id), num = m ? m[2] : "99", blk = m ? Math.max(0, "SUVYZ".indexOf(m[1])) : 0;
          return num === "06" ? 0 : num === "04" ? blk ? 10 + blk + 0.5 : 1 : ["01", "02", "13"].includes(num) ? 10 + blk + (num === "13" ? 0.4 : 0) : num === "03" ? 25 : num === "14" ? 30 : num === "07" ? 40 + blk * 0.1 : num === "08" ? 42 + blk * 0.1 : num === "09" ? 44 : num === "12" ? 46 : num === "05" ? 48 : num === "10" ? 50 : 60;
        };
        sheets2.splice(0, sheets2.length, ...compose(sheets2.filter((dr) => !isCheck(dr)), { rank, maxSheets: budget }));
      }
      const join = (ia, ib) => {
        for (const a of [...sheets2]) {
          if (!a.id.endsWith("-" + ia)) continue;
          const b = sheets2.find((x) => x.id === a.id.slice(0, -ia.length) + ib);
          if (!b || !sheets2.includes(a)) continue;
          const c = combine(a, b, `${a.title} AND ${b.title}`);
          if (c) {
            sheets2[sheets2.indexOf(a)] = c;
            sheets2.splice(sheets2.indexOf(b), 1);
          }
        }
      };
      if (!limited) {
        join("01", "13");
        join("00", "12");
      }
      sheets2.forEach((dr, i) => dr.stamp(i + 1, sheets2.length));
      return { sheets: sheets2, rep: rep2, bbs: bbs2, checks: checks2 };
    };
    const steps = !limited ? [["elevations", 0]] : [["elevations", 0], ["schedule", 0], ["schedule", 100], ["schedule", 200]];
    let set = null;
    for (const [mode, planScale] of steps) {
      setBeamMode(mode);
      setPlanScale(planScale);
      const got = buildSet();
      if (!set || got.sheets.length < set.sheets.length) set = got;
      if (set.sheets.length <= budget) break;
    }
    setBeamMode("elevations");
    setPlanScale(0);
    if (!set) throw new Error("No drawings were made.");
    const { sheets, rep, bbs, checks } = set;
    if (limited && sheets.length > budget) design.warnings.push(`The drawings take ${sheets.length} sheets, more than the ${budget} allowed for ${n3} floor(s) and the foundation (floors + 1 + 2).`);
    const q = (t) => /[",]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t;
    const bbsCsv = [
      "Member,Bar,Dia (mm),Shape code,Members,Bars each,Length (mm),Total length (m),Floors,Total bars,A (mm),B (mm),C (mm),Weight (kg)",
      ...design.bbs.map((r) => {
        var _a2, _b2, _c2, _d2;
        const dm = bendDims(r), n4 = barCount(r);
        return [
          q(r.member),
          q(r.bar.replace(/Ø/g, "dia ")),
          r.dia,
          r.shape,
          r.members,
          r.perMember,
          r.length,
          (r.members * r.perMember * r.length / 1e3).toFixed(1),
          (_a2 = r.floors) != null ? _a2 : 1,
          Math.round(n4),
          (_b2 = dm[0]) != null ? _b2 : "",
          (_c2 = dm[1]) != null ? _c2 : "",
          (_d2 = dm[2]) != null ? _d2 : "",
          (n4 * r.length / 1e3 * barWeight(r.dia)).toFixed(1)
        ].join(",");
      }),
      "",
      "Cutting list from 12 m bars",
      "Dia (mm),Cut pieces,Net length (m),12 m bars,Offcuts (m),Waste %",
      ...cuttingList(design.bbs).map((c) => [c.dia, c.pieces, c.netM.toFixed(1), c.bars, c.wasteM.toFixed(1), c.wastePct.toFixed(1)].join(","))
    ].join("\n") + "\n";
    const quantitiesCsv = ["Members,Concrete (m3),Formwork (m2),Steel (kg)", ...design.quantities.map((q2) => [q2.group, q2.concrete.toFixed(2), q2.formwork.toFixed(1), q2.steel.toFixed(0)].join(","))].join("\n") + "\n";
    return { model, design, sheets, dxf: toDxf(sheets), bbsSheets: bbs, bbsDxf: toDxf(bbs), checkSheets: checks, sheetBudget: budget, report: rep, bbsCsv, quantitiesCsv, upper: uppers[0], uppers, oneModel, wing: wings[0], wings };
  }

  // src/core/svg.ts
  var ACI = { 1: "#ff5a52", 2: "#f2d13d", 3: "#5fd35f", 4: "#4fd6e6", 5: "#5b8cff", 6: "#e86be8", 7: "#f2f2f2", 8: "#8a8f98", 9: "#5d6470" };
  var esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  var n2 = (v) => (Math.round(v * 10) / 10).toString();
  var PAPER = { 1: "#c00000", 2: "#7a5c00", 3: "#1a7a1a", 4: "#006f8a", 5: "#1f3fbf", 6: "#8a1f8a", 7: "#000000", 8: "#555555", 9: "#888888" };
  function toSvg(d, extraLayers = {}, theme = "screen") {
    var _a, _b, _c;
    const b = d.bounds(), pad = d.th * 3;
    const x0 = b.minX - pad, y0 = -(b.maxY + pad), w = b.maxX - b.minX + 2 * pad, h = b.maxY - b.minY + 2 * pad;
    const layers = { ...LAYERS, ...extraLayers };
    const groups = /* @__PURE__ */ new Map();
    for (const e of d.ents) {
      const g = (_a = groups.get(e.layer)) != null ? _a : [];
      groups.set(e.layer, g);
      if (e.t === "line") g.push(`<line x1="${n2(e.a.x)}" y1="${n2(-e.a.y)}" x2="${n2(e.b.x)}" y2="${n2(-e.b.y)}"/>`);
      else if (e.t === "poly") g.push(`<${e.closed ? "polygon" : "polyline"} fill="none" points="${e.pts.map((p) => `${n2(p.x)},${n2(-p.y)}`).join(" ")}"/>`);
      else if (e.t === "solid") g.push(`<polygon class="f" points="${e.pts.map((p) => `${n2(p.x)},${n2(-p.y)}`).join(" ")}"/>`);
      else if (e.t === "circle") g.push(`<circle cx="${n2(e.c.x)}" cy="${n2(-e.c.y)}" r="${n2(e.r)}"${e.fill ? ' class="f"' : ' fill="none"'}/>`);
      else g.push(`<text class="t" font-size="${n2(e.h * 1.25)}" text-anchor="${{ l: "start", c: "middle", r: "end" }[e.ha]}" dominant-baseline="${{ b: "alphabetic", m: "central", t: "hanging" }[e.va]}" transform="translate(${n2(e.p.x)} ${n2(-e.p.y)})${e.rot ? ` rotate(${-e.rot})` : ""}">${esc(e.s)}</text>`);
    }
    let body = "";
    for (const [name, items] of groups) {
      const l = (_b = layers[name]) != null ? _b : { color: 7, ltype: "CONTINUOUS", lw: 0.25 }, col = (_c = (theme === "paper" ? PAPER : ACI)[l.color]) != null ? _c : theme === "paper" ? "#000" : "#f2f2f2";
      const dash = LTYPE_PATTERNS[l.ltype].map((v) => Math.abs(v) * (d.scale / 100)).join(" ");
      body += `<g data-layer="${name}" stroke="${col}" fill="${col}" stroke-width="${n2(l.lw * d.scale)}"${dash ? ` stroke-dasharray="${dash}"` : ""}>${items.join("")}</g>`;
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n2(x0)} ${n2(y0)} ${n2(w)} ${n2(h)}" preserveAspectRatio="xMidYMid meet"><style>.f{stroke:none}.t{stroke:none;font-family:"Century Gothic",Arial,"Segoe UI",sans-serif}g{fill-opacity:1}polygon:not(.f),polyline,line,circle:not(.f){fill:none}</style>${body}</svg>`;
  }
  return __toCommonJS(bundle_entry_exports);
})();
