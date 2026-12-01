/**
 * Viewer3D – WebGL 3D view of model space (AutoCAD 3DORBIT-style).
 *  • Uses Z data kept by the readers: line end heights, polyline elevation, 3D polylines,
 *    3D faces / polyface meshes, insert heights and thickness (extruded walls).
 *  • Touch: 1 finger orbit, 2 fingers pan + pinch zoom, double-tap = zoom extents.
 *    Mouse: left drag orbit, right / middle drag pan, wheel zoom.
 *  • Preset views (Top, Front, Right, four isometrics), wireframe / shaded / shaded + edges,
 *    perspective or parallel projection, and optional "tilt to look" with the gyroscope.
 */
(function (global) {
    'use strict';
    const Core = global.CadCore, M = Core.M;

    const VS_LINE = 'attribute vec3 p; attribute vec4 c; uniform mat4 mvp; varying vec4 vc; varying vec3 wp; void main(){ gl_Position = mvp * vec4(p,1.0); vc = c; wp = p; }';
    const FS_LINE = 'precision mediump float; varying vec4 vc; varying vec3 wp; uniform vec4 clipPlane; uniform int useClip; void main(){ if (useClip == 1 && dot(vec4(wp, 1.0), clipPlane) < 0.0) discard; gl_FragColor = vc; }';
    const VS_TRI = 'attribute vec3 p; attribute vec3 n; attribute vec4 c; uniform mat4 mvp; uniform vec3 L; varying vec4 vc; varying vec3 wp; void main(){ gl_Position = mvp * vec4(p,1.0); float d = abs(dot(normalize(n), L)); vc = vec4(c.rgb * (0.35 + 0.65*d), c.a); wp = p; }';
    const FS_TRI = 'precision mediump float; varying vec4 vc; varying vec3 wp; uniform vec4 clipPlane; uniform int useClip; uniform float alpha; void main(){ if (useClip == 1 && dot(vec4(wp, 1.0), clipPlane) < 0.0) discard; gl_FragColor = vec4(vc.rgb, vc.a * alpha); }';

    const hexRgb = (h) => { const v = parseInt(String(h || '#FFFFFF').slice(1), 16); return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; };

    // 4×4 column-major helpers
    const m4 = {
        persp(fov, a, n, f) { const t = 1 / Math.tan(fov / 2); return [t / a, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]; },
        ortho(w, h, n, f) { return [2 / w, 0, 0, 0, 0, 2 / h, 0, 0, 0, 0, -2 / (f - n), 0, 0, 0, -(f + n) / (f - n), 1]; },
        mul(a, b) { const o = new Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
        lookAt(e, t, u) {
            let zx = e[0] - t[0], zy = e[1] - t[1], zz = e[2] - t[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
            let xx = u[1] * zz - u[2] * zy, xy = u[2] * zx - u[0] * zz, xz = u[0] * zy - u[1] * zx; l = Math.hypot(xx, xy, xz) || 1; xx /= l; xy /= l; xz /= l;
            const yx = zy * xz - zz * xy, yy = zz * xx - zx * xz, yz = zx * xy - zy * xx;
            return [xx, yx, zx, 0, xy, yy, zy, 0, xz, yz, zz, 0, -(xx * e[0] + xy * e[1] + xz * e[2]), -(yx * e[0] + yy * e[1] + yz * e[2]), -(zx * e[0] + zy * e[1] + zz * e[2]), 1];
        }
    };

    class Viewer3D {
        constructor(engine) {
            this.engine = engine;
            this.el = null; this.gl = null;
            this.style = 'shaded-edges'; this.persp = false; this.zs = 1;
            this.cam = { yaw: -Math.PI / 4, pitch: Math.PI / 5, dist: 100, tx: 0, ty: 0, tz: 0 };
            this.tilt = false;
            this.clipActive = false;
            this.clipZ = 0.5;
            this.transparency = false;
            this.isolatedLayer = null;
        }

        // ── Scene ───────────────────────────────────────────────────────
        build() {
            const eng = this.engine, d = eng.drawing;
            const L = [], LC = [], T = [], TN = [], TC = [];
            const MAXL = 6e6, MAXT = 3e6;
            let minX = Infinity, minY = Infinity, minZ = Infinity, maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity, has3d = false;
            const grow = (x, y, z) => { if (x < minX) minX = x; if (y < minY) minY = y; if (z < minZ) minZ = z; if (x > maxX) maxX = x; if (y > maxY) maxY = y; if (z > maxZ) maxZ = z; };
            const light = !eng.isLight() ? null : true;
            const col = (hex) => { let c = hexRgb(eng.adjustColor(hex)); if (light && c[0] > 235 && c[1] > 235 && c[2] > 235) c = [20, 20, 20]; return c; };
            const seg = (a, b, c) => { if (L.length > MAXL) return; L.push(a[0], a[1], a[2], b[0], b[1], b[2]); LC.push(c[0], c[1], c[2], 255, c[0], c[1], c[2], 255); grow(a[0], a[1], a[2]); grow(b[0], b[1], b[2]); };
            const tri = (a, b, c, k) => {
                if (T.length > MAXT) return;
                const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
                let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz); if (!l) return; nx /= l; ny /= l; nz /= l;
                T.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
                for (let i = 0; i < 3; i++) { TN.push(nx, ny, nz); TC.push(k[0], k[1], k[2], 255); }
                grow(a[0], a[1], a[2]); grow(b[0], b[1], b[2]); grow(c[0], c[1], c[2]);
            };
            const P = (m, zt, x, y, z) => { const q = M.apply(m, x, y); return [q.x, q.y, zt.o + zt.s * (z || 0)]; };

            const visit = (ent, m, zt, rc, depth) => {
                if (ent.isAttdef || ent.type === 'VIEWPORT' || ent.type === 'TEXT' || ent.type === 'MTEXT' || ent.type === 'DIMENSION' || ent.type === 'PHOTO' || ent.type === 'IMAGE' || ent.type === 'WIPEOUT') return;
                if (depth === 0 && ent.space && ent.space !== 'model') return;
                const st = eng.resolveStyle(ent, rc);
                if (this.isolatedLayer && st.layer !== this.isolatedLayer) return;
                if (!eng.isLayerOn(st.layer)) return;
                const c = col(st.color);
                if (ent.type === 'INSERT') {
                    const blk = d.blocks[ent.name]; if (!blk || depth > 8) return;
                    const child = { layer: st.layer, color: st.color, lt: st.lt, lw: st.lw };
                    const zs = zt.s * (ent.sz || 1), zo = zt.o + zt.s * (ent.z || 0);
                    for (let r = 0; r < (ent.rows || 1); r++) for (let cc = 0; cc < (ent.cols || 1); cc++) {
                        const bm = M.mul(m, eng.insertCellMatrix(ent, blk, cc, r));
                        for (const e of blk.entities) visit(e, bm, { s: zs, o: zo }, child, depth + 1);
                    }
                    return;
                }
                const th = ent.thick || 0;
                // explicit 3D points (3D polylines, faces, meshes)
                const pts3 = ent.type === 'LWPOLYLINE' && ent.points && ent.points.some(p => p.z) ? ent.points : null;
                if (ent.face3d && ent.points && ent.points.length >= 3) {
                    has3d = true;
                    const q = ent.points.map(p => P(m, zt, p.x, p.y, p.z));
                    const uniq = q.filter((p, i) => i === 0 || p[0] !== q[i - 1][0] || p[1] !== q[i - 1][1] || p[2] !== q[i - 1][2]);
                    for (let i = 1; i < uniq.length - 1; i++) tri(uniq[0], uniq[i], uniq[i + 1], c);
                    for (let i = 0; i < uniq.length; i++) seg(uniq[i], uniq[(i + 1) % uniq.length], c);
                    return;
                }
                if (pts3) {
                    has3d = true;
                    const q = pts3.map(p => P(m, zt, p.x, p.y, p.z));
                    for (let i = 0; i < q.length - 1; i++) seg(q[i], q[i + 1], c);
                    if (ent.isClosed && q.length > 2) seg(q[q.length - 1], q[0], c);
                    return;
                }
                if (ent.type === 'LINE') {
                    const a = P(m, zt, ent.x1, ent.y1, ent.z1 || 0), b = P(m, zt, ent.x2, ent.y2, ent.z2 || 0);
                    if (ent.z1 || ent.z2) has3d = true;
                    seg(a, b, c);
                    if (th) { has3d = true; const a2 = [a[0], a[1], a[2] + th * zt.s], b2 = [b[0], b[1], b[2] + th * zt.s]; seg(a2, b2, c); seg(a, a2, c); seg(b, b2, c); tri(a, b, b2, c); tri(a, b2, a2, c); }
                    return;
                }
                if (ent.type === 'SOLID' && ent.pts && ent.pts.length >= 3) {
                    const z = ent.z || 0, q = ent.pts.map(p => P(m, zt, p.x, p.y, z));
                    tri(q[0], q[1], q[2], c); if (q[3]) tri(q[1], q[3], q[2], c);
                    return;
                }
                const z = ent.elev !== undefined ? ent.elev : (ent.z || 0);
                if (z) has3d = true;
                let pls;
                try { pls = eng.entityPolylines(ent); } catch (e) { pls = []; }
                for (const pl of pls) {
                    const q = pl.map(p => P(m, zt, p.x, p.y, z));
                    for (let i = 0; i < q.length - 1; i++) seg(q[i], q[i + 1], c);
                    if (th && q.length > 1) {
                        has3d = true;
                        const up = q.map(p => [p[0], p[1], p[2] + th * zt.s]);
                        for (let i = 0; i < up.length - 1; i++) { seg(up[i], up[i + 1], c); tri(q[i], q[i + 1], up[i + 1], c); tri(q[i], up[i + 1], up[i], c); }
                        const step = Math.max(1, Math.floor(q.length / 24));
                        for (let i = 0; i < q.length; i += step) seg(q[i], up[i], c);
                    }
                }
            };
            const id = M.identity();
            for (const ent of d.entities) visit(ent, id, { s: 1, o: 0 }, null, 0);
            if (minX === Infinity) { minX = minY = minZ = 0; maxX = maxY = maxZ = 1; }
            // Main cluster: drawings often hold separate groups far apart (site plan, stray objects).
            // Bin the XY positions on a coarse grid and fit the camera to the densest connected group.
            const nv = (L.length + T.length) / 3;
            const vx = (i) => i * 3 < L.length ? L[i * 3] : T[i * 3 - L.length], vy = (i) => i * 3 < L.length ? L[i * 3 + 1] : T[i * 3 + 1 - L.length], vz = (i) => i * 3 < L.length ? L[i * 3 + 2] : T[i * 3 + 2 - L.length];
            this.fullBox = [minX, minY, minZ, maxX, maxY, maxZ];
            if (nv > 60 && (maxX - minX > 0 || maxY - minY > 0)) {
                const G = 48, step = Math.max(1, Math.floor(nv / 200000));
                const gw = (maxX - minX) / G || 1, gh = (maxY - minY) / G || 1;
                const cell = (i) => Math.min(G - 1, Math.floor((vx(i) - minX) / gw)) + G * Math.min(G - 1, Math.floor((vy(i) - minY) / gh));
                const cnt = new Uint32Array(G * G);
                for (let i = 0; i < nv; i += step) cnt[cell(i)]++;
                let best = 0; for (let k = 1; k < cnt.length; k++) if (cnt[k] > cnt[best]) best = k;
                const keep = new Uint8Array(G * G), stack = [best]; keep[best] = 1;
                while (stack.length) {
                    const k = stack.pop(), cx0 = k % G, cy0 = (k / G) | 0;
                    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                        const x = cx0 + dx, y = cy0 + dy; if (x < 0 || y < 0 || x >= G || y >= G) continue;
                        const kk = x + y * G; if (!keep[kk] && cnt[kk] > 0) { keep[kk] = 1; stack.push(kk); }
                    }
                }
                let a0 = Infinity, a1 = Infinity, a2 = Infinity, b0 = -Infinity, b1 = -Infinity, b2 = -Infinity;
                const zsamp = [];
                for (let i = 0; i < nv; i += step) {
                    if (!keep[cell(i)]) continue;
                    const x = vx(i), y = vy(i), z = vz(i);
                    zsamp.push(z);
                    if (x < a0) a0 = x; if (y < a1) a1 = y; if (z < a2) a2 = z; if (x > b0) b0 = x; if (y > b1) b1 = y; if (z > b2) b2 = z;
                }
                if (isFinite(a0)) {
                    minX = a0; minY = a1; minZ = a2; maxX = b0; maxY = b1; maxZ = b2;
                    // stray heights (e.g. a line ending kilometres up) should not flatten the view
                    zsamp.sort((p, q) => p - q);
                    const zl = zsamp[Math.floor(zsamp.length * 0.02)], zh = zsamp[Math.min(zsamp.length - 1, Math.floor(zsamp.length * 0.98))];
                    const zspan = Math.max(zh - zl, Math.max(maxX - minX, maxY - minY) * 0.02);
                    minZ = Math.max(minZ, zl - zspan); maxZ = Math.min(maxZ, zh + zspan);
                }
            }
            const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, cz = (minZ + maxZ) / 2;
            const rel = (arr) => { const f = new Float32Array(arr.length); for (let i = 0; i < arr.length; i += 3) { f[i] = arr[i] - cx; f[i + 1] = arr[i + 1] - cy; f[i + 2] = arr[i + 2] - cz; } return f; };
            this.scene = {
                lines: rel(L), lineCol: new Uint8Array(LC), tris: rel(T), triN: new Float32Array(TN), triCol: new Uint8Array(TC),
                size: Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-6), ext: [maxX - minX, maxY - minY, maxZ - minZ], has3d, capped: L.length > MAXL || T.length > MAXT
            };
        }

        // ── GL ──────────────────────────────────────────────────────────
        initGL() {
            const gl = this.canvas.getContext('webgl', { antialias: true, alpha: false, preserveDrawingBuffer: true });
            if (!gl) throw new Error('WebGL is not available on this device');
            this.gl = gl;
            const prog = (vs, fs) => {
                const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(o)); return o; };
                const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, vs)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, fs)); gl.linkProgram(p); return p;
            };
            this.pl = prog(VS_LINE, FS_LINE); this.pt = prog(VS_TRI, FS_TRI);
        }

        upload() {
            const gl = this.gl, s = this.scene;
            const buf = (data) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW); return b; };
            (this.bufs || []).forEach(b => gl.deleteBuffer(b));
            this.b = { lp: buf(s.lines), lc: buf(s.lineCol), tp: buf(s.tris), tn: buf(s.triN), tc: buf(s.triCol) };
            this.bufs = Object.values(this.b);
        }

        draw() {
            const gl = this.gl; if (!gl) return;
            const w = this.canvas.width, h = this.canvas.height;
            gl.viewport(0, 0, w, h);
            const bg = hexRgb(this.engine.bgColor());
            gl.clearColor(bg[0] / 255, bg[1] / 255, bg[2] / 255, 1);
            gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
            gl.enable(gl.DEPTH_TEST);
            const c = this.cam, s = this.scene;
            const eye = [c.tx + c.dist * Math.cos(c.pitch) * Math.cos(c.yaw), c.ty + c.dist * Math.cos(c.pitch) * Math.sin(c.yaw), c.tz + c.dist * Math.sin(c.pitch)];
            const up = Math.abs(Math.cos(c.pitch)) < 1e-4 ? [-Math.cos(c.yaw), -Math.sin(c.yaw), 0] : [0, 0, 1];
            const view = m4.lookAt(eye, [c.tx, c.ty, c.tz], up);
            const near = Math.max(c.dist / 1000, s.size / 1e6), far = c.dist + s.size * 4;
            const proj = this.persp ? m4.persp(Math.PI / 4, w / h, near, far) : m4.ortho(c.dist * 0.83 * w / h, c.dist * 0.83, -far, far);
            const zsc = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, this.zs || 1e-4, 0, 0, 0, 0, 1];
            const mvp = m4.mul(proj, m4.mul(view, zsc));
            const L = [eye[0] - c.tx, eye[1] - c.ty, eye[2] - c.tz]; const ll = Math.hypot(L[0], L[1], L[2]) || 1;
            const attr = (p, name, b, size, type, norm) => { const loc = gl.getAttribLocation(p, name); if (loc < 0) return; gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, size, type, !!norm, 0, 0); };
            const cutZ = (this.scene.ext[2] > 0) ? (this.clipZ - 0.5) * this.scene.ext[2] : 0;
            const useClip = this.clipActive ? 1 : 0;
            const clipPlane = [0, 0, -1, cutZ];
            const alphaVal = this.transparency ? 0.45 : 1.0;

            if (this.transparency) {
                gl.enable(gl.BLEND);
                gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
            } else {
                gl.disable(gl.BLEND);
            }

            if (this.style !== 'wire' && s.tris.length) {
                gl.useProgram(this.pt);
                gl.uniformMatrix4fv(gl.getUniformLocation(this.pt, 'mvp'), false, new Float32Array(mvp));
                gl.uniform3f(gl.getUniformLocation(this.pt, 'L'), L[0] / ll, L[1] / ll, L[2] / ll);
                gl.uniform1i(gl.getUniformLocation(this.pt, 'useClip'), useClip);
                gl.uniform4fv(gl.getUniformLocation(this.pt, 'clipPlane'), new Float32Array(clipPlane));
                gl.uniform1f(gl.getUniformLocation(this.pt, 'alpha'), alphaVal);
                attr(this.pt, 'p', this.b.tp, 3, gl.FLOAT); attr(this.pt, 'n', this.b.tn, 3, gl.FLOAT); attr(this.pt, 'c', this.b.tc, 4, gl.UNSIGNED_BYTE, true);
                gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1, 1);
                gl.drawArrays(gl.TRIANGLES, 0, s.tris.length / 3);
                gl.disable(gl.POLYGON_OFFSET_FILL);
            }
            if (this.style !== 'shaded' || !s.tris.length) {
                gl.useProgram(this.pl);
                gl.uniformMatrix4fv(gl.getUniformLocation(this.pl, 'mvp'), false, new Float32Array(mvp));
                gl.uniform1i(gl.getUniformLocation(this.pl, 'useClip'), useClip);
                gl.uniform4fv(gl.getUniformLocation(this.pl, 'clipPlane'), new Float32Array(clipPlane));
                attr(this.pl, 'p', this.b.lp, 3, gl.FLOAT); attr(this.pl, 'c', this.b.lc, 4, gl.UNSIGNED_BYTE, true);
                gl.drawArrays(gl.LINES, 0, s.lines.length / 3);
            }
        }

        frame() {
            if (this._raf) return;
            const run = () => { if (!this._raf) return; cancelAnimationFrame(this._raf); clearTimeout(this._to); this._raf = 0; this.draw(); };
            this._raf = requestAnimationFrame(run);
            this._to = setTimeout(run, 120); // background / throttled windows
        }

        // ── Camera ──────────────────────────────────────────────────────
        setView(name) {
            const V = { top: [-Math.PI / 2, Math.PI / 2 - 1e-5], bottom: [-Math.PI / 2, -Math.PI / 2 + 1e-5], front: [-Math.PI / 2, 0], right: [0, 0], back: [Math.PI / 2, 0], left: [Math.PI, 0],
                swiso: [-3 * Math.PI / 4, Math.PI / 5], seiso: [-Math.PI / 4, Math.PI / 5], neiso: [Math.PI / 4, Math.PI / 5], nwiso: [3 * Math.PI / 4, Math.PI / 5] };
            const v = V[name] || V.seiso;
            this.cam.yaw = v[0]; this.cam.pitch = v[1];
            this.zoomExtents();
        }
        /** Fit the main part of the model as seen from the current direction. */
        zoomExtents() {
            const c = this.cam, e = this.scene.ext, hx = e[0] / 2, hy = e[1] / 2, hz = e[2] / 2 * (this.zs || 0);
            c.tx = c.ty = c.tz = 0;
            const ex = Math.cos(c.pitch) * Math.cos(c.yaw), ey = Math.cos(c.pitch) * Math.sin(c.yaw), ez = Math.sin(c.pitch);
            const rx = -Math.sin(c.yaw), ry = Math.cos(c.yaw), ux = -ez * ry, uy = ez * rx, uz = ex * ry - ey * rx;
            let w = 0, h = 0, dpt = 0;
            for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
                const x = sx * hx, y = sy * hy, z = sz * hz;
                w = Math.max(w, Math.abs(x * rx + y * ry)); h = Math.max(h, Math.abs(x * ux + y * uy + z * uz)); dpt = Math.max(dpt, Math.abs(x * ex + y * ey + z * ez));
            }
            const asp = this.canvas.width / Math.max(1, this.canvas.height);
            const need = Math.max(h, w / asp) * 2 * 1.12 || this.scene.size;
            c.dist = this.persp ? need / (2 * Math.tan(Math.PI / 8)) + dpt : need / 0.83;
            this.frame();
        }
        orbit(dx, dy) { const c = this.cam; c.yaw -= dx * 0.008; c.pitch = Math.max(-Math.PI / 2 + 1e-4, Math.min(Math.PI / 2 - 1e-5, c.pitch + dy * 0.008)); this.frame(); }
        pan(dx, dy) {
            const c = this.cam, k = c.dist * 0.8 / Math.max(this.canvas.clientHeight, 1);
            const ex = Math.cos(c.pitch) * Math.cos(c.yaw), ey = Math.cos(c.pitch) * Math.sin(c.yaw), ez = Math.sin(c.pitch);
            const rx = -Math.sin(c.yaw), ry = Math.cos(c.yaw);                 // camera right
            const ux = -ez * ry, uy = ez * rx, uz = ex * ry - ey * rx;         // camera up
            c.tx += (-rx * dx + ux * dy) * k; c.ty += (-ry * dx + uy * dy) * k; c.tz += (uz * dy) * k;
            this.frame();
        }
        zoom(f) { this.cam.dist = Math.max(this.scene.size * 1e-5, Math.min(this.scene.size * 50, this.cam.dist / f)); this.frame(); }

        // ── UI ──────────────────────────────────────────────────────────
        open() {
            const UI = global.UI;
            UI.loading(true, 'Building 3D view…');
            setTimeout(() => {
                try {
                    this.build();
                    if (!this.el) this.createUI();
                    this.el.classList.add('open');
                    this.resize();
                    if (!this.gl) this.initGL();
                    this.upload();
                    this.setView(this.scene.has3d ? 'seiso' : 'seiso');
                    this.backFn = UI.pushBack(() => this.close());
                    this.updateInfo();
                } catch (e) { console.error(e); UI.alert('3D view', '<p>' + UI.esc(e.message || String(e)) + '</p>'); this.close(); }
                finally { UI.loading(false); }
            }, 30);
        }
        close() {
            if (!this.el) return;
            this.el.classList.remove('open');
            this.setTilt(false);
            if (this.backFn) { global.UI.removeBack(this.backFn); this.backFn = null; }
            if (this.gl) { (this.bufs || []).forEach(b => this.gl.deleteBuffer(b)); this.bufs = []; }
            this.scene = null;
        }
        updateInfo() {
            const s = this.scene, U = Core.Units;
            const info = this.el.querySelector('.v3-info');
            info.textContent = (s.has3d ? '' : 'This drawing is flat (2D) – objects lie at Z = 0. ') + 'Size ' + U.length(s.ext[0]) + ' × ' + U.length(s.ext[1]) + ' × ' + U.length(s.ext[2]) + (s.capped ? ' · very large: part of the drawing shown' : '');
        }
        resize() {
            const dpr = Math.min(global.devicePixelRatio || 1, 2);
            const r = this.canvas.getBoundingClientRect();
            this.canvas.width = Math.max(1, Math.round(r.width * dpr)); this.canvas.height = Math.max(1, Math.round(r.height * dpr));
            this.frame();
        }
        createUI() {
            const I = (n) => global.UI.icon(n, 18);
            const el = document.createElement('div'); el.className = 'v3'; el.id = 'view3d';
            el.innerHTML = `<canvas class="v3-canvas"></canvas>
                <div class="v3-top">
                    <button class="icon-btn v3-close" aria-label="Close 3D view">${I('x')}</button>
                    <div class="v3-title">3D view</div>
                    <button class="v3-chip" data-act="persp">Parallel</button>
                    <button class="v3-chip" data-act="zs">Z ×1</button>
                    <button class="v3-chip" data-act="style">Shaded + edges</button>
                    <button class="v3-chip" data-act="xray">X-Ray</button>
                    <button class="v3-chip" data-act="clip">Section</button>
                    <button class="v3-chip" data-act="isolate">Isolate</button>
                </div>
                <div class="v3-views">
                    ${[['top', 'Top'], ['bottom', 'Bottom'], ['front', 'Front'], ['right', 'Right'], ['left', 'Left'], ['back', 'Back'], ['swiso', 'SW iso'], ['seiso', 'SE iso'], ['neiso', 'NE iso'], ['nwiso', 'NW iso']].map(([k, t]) => `<button class="v3-chip" data-view="${k}">${t}</button>`).join('')}
                </div>
                <div class="v3-fabs">
                    <button class="fab" data-act="fit" aria-label="Zoom extents">${I('fit')}</button>
                    <button class="fab" data-act="in" aria-label="Zoom in">${I('zoomIn')}</button>
                    <button class="fab" data-act="out" aria-label="Zoom out">${I('zoomOut')}</button>
                    <button class="fab" data-act="tilt" aria-label="Tilt to look">${I('rotate')}</button>
                    <button class="fab" data-act="shot" aria-label="Save picture">${I('image')}</button>
                </div>
                <div class="v3-info"></div>
                <div class="v3-hint">1 finger: orbit · 2 fingers: pan & zoom · double-tap: fit</div>`;
            document.body.appendChild(el);
            this.el = el; this.canvas = el.querySelector('canvas');
            el.querySelector('.v3-close').addEventListener('click', () => this.close());
            el.addEventListener('click', (e) => {
                const v = e.target.closest('[data-view]'); if (v) { this.setView(v.dataset.view); this.haptic(); return; }
                const a = e.target.closest('[data-act]'); if (!a) return;
                this.haptic();
                switch (a.dataset.act) {
                    case 'fit': this.zoomExtents(); break;
                    case 'in': this.zoom(1.5); break;
                    case 'out': this.zoom(1 / 1.5); break;
                    case 'persp': this.persp = !this.persp; a.textContent = this.persp ? 'Perspective' : 'Parallel'; this.zoomExtents(); break;
                    case 'style': {
                        const order = ['shaded-edges', 'shaded', 'wire'], names = { 'shaded-edges': 'Shaded + edges', shaded: 'Shaded', wire: 'Wireframe' };
                        this.style = order[(order.indexOf(this.style) + 1) % 3]; a.textContent = names[this.style]; this.frame(); break;
                    }
                    case 'zs': {
                        const order = [1, 2, 5, 0.2, 0], names = ['Z ×1', 'Z ×2', 'Z ×5', 'Z ×0.2', 'Flat'];
                        const i = (order.indexOf(this.zs) + 1) % order.length; this.zs = order[i]; a.textContent = names[i]; this.zoomExtents(); break;
                    }
                    case 'tilt': this.setTilt(!this.tilt); a.classList.toggle('on', this.tilt); break;
                    case 'shot': this.saveImage(); break;
                    case 'xray':
                        this.transparency = !this.transparency;
                        a.textContent = this.transparency ? 'X-Ray: On' : 'X-Ray';
                        a.classList.toggle('on', this.transparency);
                        this.frame();
                        break;
                    case 'clip': {
                        const cuts = [false, 0.25, 0.5, 0.75];
                        const labels = ['Section', 'Cut 25%', 'Cut 50%', 'Cut 75%'];
                        const curIdx = !this.clipActive ? 0 : cuts.indexOf(this.clipZ);
                        const nextIdx = (curIdx + 1) % cuts.length;
                        if (cuts[nextIdx] === false) {
                            this.clipActive = false;
                        } else {
                            this.clipActive = true;
                            this.clipZ = cuts[nextIdx];
                        }
                        a.textContent = labels[nextIdx];
                        a.classList.toggle('on', this.clipActive);
                        this.frame();
                        break;
                    }
                    case 'isolate': {
                        const layers = Object.keys(this.engine.drawing.layers).filter(n => n !== '__grip_hidden__').sort();
                        global.UI.dialog({
                            title: 'Isolate 3D Layer',
                            body: `<div class="menu-list">
                                <button class="menu-item" data-lay=""><b>All layers</b></button>
                                ${layers.map(l => `<button class="menu-item" data-lay="${esc(l)}"><span>${esc(l)}</span></button>`).join('')}
                            </div>`,
                            buttons: [{ text: 'Cancel', value: null }],
                            onOpen: (root, close) => {
                                root.querySelectorAll('[data-lay]').forEach(b => b.addEventListener('click', () => close(b.dataset.lay)));
                            }
                        }).then(lay => {
                            if (lay === null || lay === undefined) return;
                            this.isolatedLayer = lay || null;
                            a.textContent = this.isolatedLayer ? 'Layer: ' + this.isolatedLayer : 'Isolate';
                            a.classList.toggle('on', !!this.isolatedLayer);
                            this.build();
                            this.upload();
                            this.frame();
                        });
                        break;
                    }
                }
            });
            // gestures
            const pts = new Map(); let last = null, lastTap = 0;
            const cv = this.canvas;
            cv.addEventListener('pointerdown', (e) => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY, b: e.button }); last = null;
                if (pts.size === 1) { const now = Date.now(); if (now - lastTap < 300) this.zoomExtents(); lastTap = now; } });
            cv.addEventListener('pointermove', (e) => {
                const p = pts.get(e.pointerId); if (!p) return;
                const dx = e.clientX - p.x, dy = e.clientY - p.y;
                if (pts.size === 1) { if (p.b === 1 || p.b === 2 || e.shiftKey) this.pan(dx, dy); else this.orbit(dx, dy); p.x = e.clientX; p.y = e.clientY; return; }
                p.x = e.clientX; p.y = e.clientY;
                const [a, b] = [...pts.values()];
                const cx = (a.x + b.x) / 2, cy = (a.y + b.y) / 2, dist = Math.hypot(a.x - b.x, a.y - b.y);
                if (last) { this.pan(cx - last.cx, cy - last.cy); if (last.dist > 0) this.zoom(dist / last.dist); }
                last = { cx, cy, dist };
            });
            const up = (e) => { pts.delete(e.pointerId); last = null; };
            cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
            cv.addEventListener('contextmenu', (e) => e.preventDefault());
            cv.addEventListener('wheel', (e) => { e.preventDefault(); this.zoom(Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
            global.addEventListener('resize', () => { if (this.el.classList.contains('open')) this.resize(); });
            cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.gl = null; });
            cv.addEventListener('webglcontextrestored', () => { this.initGL(); if (this.scene) { this.upload(); this.frame(); } });
        }

        /** Gyroscope: tilt / turn the device to look around the model. */
        setTilt(on) {
            this.tilt = on;
            if (this._ori) { global.removeEventListener('deviceorientation', this._ori); this._ori = null; }
            if (!on) return;
            let base = null;
            this._ori = (e) => {
                if (e.beta === null || e.gamma === null) return;
                if (!base) { base = { b: e.beta, g: e.gamma, yaw: this.cam.yaw, pitch: this.cam.pitch }; return; }
                this.cam.yaw = base.yaw - (e.gamma - base.g) * Math.PI / 180;
                this.cam.pitch = Math.max(-Math.PI / 2 + 1e-3, Math.min(Math.PI / 2 - 1e-3, base.pitch + (e.beta - base.b) * Math.PI / 180));
                this.frame();
            };
            global.addEventListener('deviceorientation', this._ori);
            global.UI.toast('Tilt and turn the device to look around · tap again to stop');
        }

        haptic() { try { if (global.AndroidBridge && global.AndroidBridge.haptic) global.AndroidBridge.haptic(1); else if (navigator.vibrate) navigator.vibrate(8); } catch (e) { /* ignore */ } }

        saveImage() {
            this.draw();
            this.canvas.toBlob((blob) => { if (blob && this.onSaveImage) blob.arrayBuffer().then(ab => this.onSaveImage(new Uint8Array(ab))); }, 'image/png');
        }
    }

    global.Viewer3D = Viewer3D;
})(window);
