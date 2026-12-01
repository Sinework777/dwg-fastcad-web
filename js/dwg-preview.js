/**
 * Extracts the preview picture that AutoCAD stores inside DWG files (R13+).
 * Used as a fallback when the full drawing cannot be decoded.
 */
(function (global) {
    'use strict';

    /** Returns a Promise of a data: URL (PNG/BMP) or null. */
    function extract(buffer) {
        try {
            const b = new Uint8Array(buffer), dv = new DataView(buffer);
            if (b.length < 0x20) return Promise.resolve(null);
            const pa = dv.getUint32(0x0D, true);
            if (!pa || pa + 25 > b.length) return Promise.resolve(null);
            let o = pa + 16 + 4;               // sentinel + overall size
            const n = b[o]; o += 1;
            for (let i = 0; i < n && o + 9 <= b.length; i++, o += 9) {
                const type = b[o], start = dv.getUint32(o + 1, true), size = dv.getUint32(o + 5, true);
                if (start + size > b.length || !size) continue;
                const data = b.subarray(start, start + size);
                if (type === 6) return Promise.resolve(toDataUrl(new Blob([data], { type: 'image/png' })));
                if (type === 2) return Promise.resolve(bmpFromDib(data));
            }
        } catch (e) { /* no preview */ }
        return Promise.resolve(null);
    }

    function toDataUrl(blob) {
        return new Promise(res => { const fr = new FileReader(); fr.onload = () => res(fr.result); fr.onerror = () => res(null); fr.readAsDataURL(blob); });
    }

    // A DWG stores a bare DIB (BITMAPINFOHEADER + palette + pixels); add the 14-byte file header.
    function bmpFromDib(dib) {
        const dv = new DataView(dib.buffer, dib.byteOffset, dib.byteLength);
        const hdr = dv.getUint32(0, true), bpp = dv.getUint16(14, true), used = dv.getUint32(32, true);
        const palette = bpp <= 8 ? (used || (1 << bpp)) * 4 : 0;
        const file = new Uint8Array(14 + dib.length), fv = new DataView(file.buffer);
        file[0] = 0x42; file[1] = 0x4D;
        fv.setUint32(2, file.length, true);
        fv.setUint32(10, 14 + hdr + palette, true);
        file.set(dib, 14);
        return toDataUrl(new Blob([file], { type: 'image/bmp' }));
    }

    global.DwgPreview = { extract };
})(window);
