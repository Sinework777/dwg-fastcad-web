/**
 * OleExtract – pull the picture out of an embedded OLE object (AutoCAD OLE2FRAME).
 * AutoCAD stores a short header followed by a Windows compound document (CFB). Inside are
 * streams such as "\x01Ole10Native" (the embedded file), "CONTENTS" or "\x02OlePres000"
 * (a presentation bitmap). We read the CFB, find a PNG / JPEG / GIF / BMP or a raw DIB, and
 * return it as image bytes with its MIME type. Works in workers, pages and Node.
 */
(function (root) {
    'use strict';
    const sig = (u, i, arr) => arr.every((b, k) => u[i + k] === b);
    const find = (u, arr, from = 0, to = u.length) => {
        const end = Math.min(to, u.length) - arr.length;
        for (let i = from; i <= end; i++) if (u[i] === arr[0] && sig(u, i, arr)) return i;
        return -1;
    };

    function readCfb(u) {
        const start = find(u, [0xD0, 0xCF, 0x11, 0xE0, 0xA1, 0xB1, 0x1A, 0xE1], 0, 4096);
        if (start < 0) return null;
        const dv = new DataView(u.buffer, u.byteOffset + start, u.length - start);
        const len = u.length - start;
        const shift = dv.getUint16(0x1E, true), miniShift = dv.getUint16(0x20, true);
        const ss = 1 << shift, ms = 1 << miniShift;
        const nFat = dv.getUint32(0x2C, true), dirStart = dv.getUint32(0x30, true), cutoff = dv.getUint32(0x38, true) || 4096;
        const miniFatStart = dv.getUint32(0x3C, true), difatStart = dv.getUint32(0x44, true), nDifat = dv.getUint32(0x48, true);
        const off = (sid) => (sid + 1) * ss;
        const u32 = (o) => (o + 4 <= len ? dv.getUint32(o, true) : 0xFFFFFFFF);
        // FAT sector list from the header DIFAT (+ DIFAT chain)
        const fatSecs = [];
        for (let i = 0; i < 109 && fatSecs.length < nFat; i++) { const s = u32(0x4C + i * 4); if (s < 0xFFFFFFFA) fatSecs.push(s); }
        let d = difatStart, guard = 0;
        while (d < 0xFFFFFFFA && fatSecs.length < nFat && guard++ < 10000) {
            const per = ss / 4 - 1;
            for (let i = 0; i < per && fatSecs.length < nFat; i++) { const s = u32(off(d) + i * 4); if (s < 0xFFFFFFFA) fatSecs.push(s); }
            d = u32(off(d) + per * 4);
        }
        const per = ss / 4;
        const fat = new Uint32Array(fatSecs.length * per);
        fatSecs.forEach((s, k) => { const o = off(s); for (let i = 0; i < per; i++) fat[k * per + i] = u32(o + i * 4); });
        const chain = (s0, table) => { const out = []; let s = s0, g = 0; while (s < 0xFFFFFFFA && s < table.length && g++ < 2000000) { out.push(s); s = table[s]; } return out; };
        const readChain = (s0, size) => {
            const secs = chain(s0, fat), outLen = size !== undefined ? size : secs.length * ss;
            const out = new Uint8Array(Math.min(outLen, secs.length * ss));
            let p = 0;
            for (const s of secs) { const o = start + off(s); const n = Math.min(ss, out.length - p); if (n <= 0) break; out.set(u.subarray(o, o + n), p); p += n; }
            return out;
        };
        // directory
        const dir = readChain(dirStart);
        const ddv = new DataView(dir.buffer, dir.byteOffset, dir.length);
        const entries = [];
        for (let o = 0; o + 128 <= dir.length; o += 128) {
            const nl = ddv.getUint16(o + 64, true), type = dir[o + 66];
            if (!type) continue;
            let name = ''; for (let i = 0; i < Math.max(0, nl / 2 - 1); i++) name += String.fromCharCode(ddv.getUint16(o + i * 2, true));
            entries.push({ name, type, start: ddv.getUint32(o + 116, true), size: ddv.getUint32(o + 120, true) });
        }
        const rootE = entries.find(e => e.type === 5);
        let miniStream = null, miniFat = null;
        const streams = [];
        for (const e of entries) {
            if (e.type !== 2) continue;
            let data;
            if (e.size < cutoff && rootE) {
                if (!miniStream) {
                    miniStream = readChain(rootE.start, rootE.size);
                    const mf = readChain(miniFatStart); miniFat = new Uint32Array(mf.buffer, mf.byteOffset, mf.length >> 2);
                }
                const secs = chain(e.start, miniFat); data = new Uint8Array(e.size); let p = 0;
                for (const s of secs) { const n = Math.min(ms, e.size - p); if (n <= 0) break; data.set(miniStream.subarray(s * ms, s * ms + n), p); p += n; }
            } else data = readChain(e.start, e.size);
            streams.push({ name: e.name, data });
        }
        return streams;
    }

    /** First recognisable image inside a byte block: { bytes, mime } or null. */
    function imageIn(u) {
        const tests = [
            [[0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A], 'image/png'],
            [[0xFF, 0xD8, 0xFF], 'image/jpeg'],
            [[0x47, 0x49, 0x46, 0x38], 'image/gif']
        ];
        for (const [s, mime] of tests) { const i = find(u, s, 0, Math.min(u.length, 1 << 16)); if (i >= 0) return { bytes: u.subarray(i), mime }; }
        // BMP file
        for (let i = find(u, [0x42, 0x4D], 0, 4096); i >= 0 && i < 4096; i = find(u, [0x42, 0x4D], i + 1, 4096)) {
            const size = u[i + 2] | (u[i + 3] << 8) | (u[i + 4] << 16) | (u[i + 5] << 24) >>> 0;
            const hdr = u[i + 14] | (u[i + 15] << 8);
            if (hdr === 40 || hdr === 108 || hdr === 124) return { bytes: u.subarray(i, size > 54 && i + size <= u.length ? i + size : u.length), mime: 'image/bmp' };
        }
        // raw DIB (BITMAPINFOHEADER) → wrap into a BMP file
        for (let i = 0; i < Math.min(u.length - 40, 4096); i++) {
            if (u[i] !== 40 || u[i + 1] || u[i + 2] || u[i + 3]) continue;
            const dv = new DataView(u.buffer, u.byteOffset + i, 40);
            const w = dv.getInt32(4, true), h = dv.getInt32(8, true), planes = dv.getUint16(12, true), bpp = dv.getUint16(14, true);
            if (planes !== 1 || ![1, 4, 8, 16, 24, 32].includes(bpp) || w <= 0 || w > 30000 || !h || Math.abs(h) > 30000) continue;
            const clr = dv.getUint32(32, true), pal = bpp <= 8 ? (clr || (1 << bpp)) * 4 : 0;
            const dib = u.subarray(i);
            const out = new Uint8Array(14 + dib.length);
            const o = new DataView(out.buffer);
            out[0] = 0x42; out[1] = 0x4D; o.setUint32(2, out.length, true); o.setUint32(10, 14 + 40 + pal, true);
            out.set(dib, 14);
            return { bytes: out, mime: 'image/bmp' };
        }
        return null;
    }

    function extract(bytes) {
        const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
        let streams = null;
        try { streams = readCfb(u); } catch (e) { streams = null; }
        if (streams && streams.length) {
            const rank = (n) => /Ole10Native/i.test(n) ? 0 : /^CONTENTS$/i.test(n) ? 1 : /Package/i.test(n) ? 2 : /OlePres/i.test(n) ? 3 : 4;
            streams.sort((a, b) => rank(a.name) - rank(b.name) || b.data.length - a.data.length);
            for (const s of streams) { const img = imageIn(s.data); if (img) return Object.assign(img, { stream: s.name }); }
        }
        const img = imageIn(u);
        return img ? Object.assign(img, { stream: 'raw' }) : null;
    }

    const api = { extract, readCfb, imageIn };
    root.OleExtract = api;
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof self !== 'undefined' ? self : globalThis);
