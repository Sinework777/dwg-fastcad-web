/**
 * DWG decoding worker (ES module).
 *  1. LibreDWG (WebAssembly, ../lib/libredwg/) decodes the DWG and dwg-convert.js
 *     turns it into the app's drawing model. Fast; handles most files.
 *  2. If LibreDWG fails or returns an empty drawing (some R2007–R2012 files),
 *     acad-ts (../lib/acadts/, MIT, a port of ACadSharp) reads the DWG instead.
 *     Its document is written out as an in-memory DXF and loaded with the app's
 *     own DXF parser, so every entity type the parser knows comes through.
 */
import { LibreDwg, Dwg_File_Type } from '../lib/libredwg/dist/libredwg-web.js';

let libPromise = null;
let helpersLoaded = false;
let acadTs = null;

async function ensureHelpers() {
    if (helpersLoaded) return;
    await import('./cad-core.js?v=5.2');
    await import('./dwg-convert.js?v=5.3');
    await import('./dxf-parser.js?v=5.2');
    helpersLoaded = true;
}

async function ensureLibre() {
    if (!libPromise) {
        const wasmDir = new URL('../lib/libredwg/wasm', import.meta.url).href;
        libPromise = LibreDwg.create(wasmDir);
    }
    return libPromise;
}

const entityCount = (d) => {
    if (!d) return 0;
    let n = (d.entities || []).length;
    if (!n && d.blocks) for (const k in d.blocks) if (/^\*paper/i.test(k)) n += (d.blocks[k].entities || []).length;
    return n;
};

function readVersion(bytes) {
    let s = '';
    for (let i = 0; i < 6 && i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    return s;
}

function decodeWithLibre(lib, buffer, T) {
    let t = performance.now();
    const dwg = lib.dwg_read_data(buffer, Dwg_File_Type.DWG);
    T.read = performance.now() - t; t = performance.now();
    if (!dwg) throw new Error('This DWG could not be decoded.');
    let version = '';
    try { const v = lib.dwg_get_version_type(dwg); version = typeof v === 'string' ? v : (v && typeof v.name === 'string' ? v.name : ''); } catch (e) { /* ignore */ }
    const db = lib.convert(dwg);
    try { lib.dwg_free(dwg); } catch (e) { /* ignore */ }
    T.extract = performance.now() - t; t = performance.now();
    const drawing = self.DwgConvert.toDrawing(db);
    T.convert = performance.now() - t;
    drawing.header.dwgVersion = version;
    return drawing;
}

/** Embedded OLE pictures → small PNG data URLs on their IMAGE placeholders (entity.embed). */
async function attachOlePictures(drawing, byHandle, post) {
    const list = [];
    const scan = (arr) => { for (const e of arr || []) if (e.type === 'IMAGE' && e.ole) list.push(e); };
    scan(drawing.entities); for (const k in drawing.blocks || {}) scan(drawing.blocks[k].entities);
    if (!list.length) return;
    await import('./ole-extract.js?v=5.2');
    post('Reading embedded pictures…');
    for (const e of list) {
        const bytes = e._oleBytes || (byHandle && e.handle && byHandle.get(String(e.handle).toUpperCase()));
        delete e._oleBytes;
        if (!bytes) continue;
        try {
            const img = self.OleExtract.extract(bytes);
            if (!img) continue;
            const bmp = await createImageBitmap(new Blob([img.bytes], { type: img.mime }));
            const max = 1024, k = Math.min(1, max / Math.max(bmp.width, bmp.height));
            const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
            const cv = new OffscreenCanvas(w, h), cx = cv.getContext('2d');
            cx.imageSmoothingQuality = 'high';
            cx.drawImage(bmp, 0, 0, w, h);
            const blob = await cv.convertToBlob({ type: 'image/png' });
            const u = new Uint8Array(await blob.arrayBuffer());
            let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
            e.embed = 'data:image/png;base64,' + btoa(s);
            e.pxW = w; e.pxH = h;
        } catch (err) { /* unreadable picture – leave the frame */ }
    }
}

async function decodeWithAcadTs(buffer, post) {
    if (!acadTs) acadTs = await import('../lib/acadts/dist/index.js');
    const { DwgReader, DxfWriter } = acadTs;
    post('Decoding DWG (compatibility mode)…');
    const doc = DwgReader.readFromStream(buffer, () => { /* notifications ignored */ });
    // embedded OLE pictures, by handle (the DXF route drops binary data)
    const oleByHandle = new Map();
    try {
        for (const br of doc.blockRecords) for (const en of br.entities) {
            if (en && en.binaryData && /Ole/i.test(en.constructor.name)) oleByHandle.set(BigInt(en.handle).toString(16).toUpperCase(), en.binaryData);
        }
    } catch (e) { /* ignore */ }
    post('Building drawing…');
    // Stream the document as ASCII DXF into memory. Binary blobs (group 310: proxy
    // graphics, ACIS solids, ACDS data) are dropped – the viewer cannot show them
    // and they can be most of the size.
    const parts = [];
    let skip = false;
    const sink = {
        write(s) {
            if (skip) { skip = false; return; }
            if (s.length < 8 && s.trim() === '310') { skip = true; return; }
            parts.push(s);
        }
    };
    const writer = new DxfWriter(sink, doc, false);
    writer._writeACDSData = () => { /* skip ACDS section */ };
    writer.write();
    const dxf = parts.join('');
    parts.length = 0;
    const drawing = new self.DxfParser().parse(dxf);
    drawing.header = drawing.header || {};
    await attachOlePictures(drawing, oleByHandle, post);
    return drawing;
}

self.onmessage = async (ev) => {
    const { id, buffer, warm, toDwg, version } = ev.data || {};
    if (toDwg) {
        // Save as DWG: the app's DXF 2000 output → acad-ts document → DWG bytes
        try {
            if (!acadTs) acadTs = await import('../lib/acadts/dist/index.js');
            const A = acadTs;
            const doc = A.DxfReader.readFromStream(new Uint8Array(toDwg), () => {});
            doc.header.version = A.ACadVersion[version] || A.ACadVersion.AC1018;
            const out = A.DwgWriter.writeToBuffer(doc);
            const ab = out.buffer.slice(out.byteOffset, out.byteOffset + out.length);
            self.postMessage({ id, ok: true, dwgOut: ab }, [ab]);
        } catch (err) { self.postMessage({ id, ok: false, error: (err && err.message) || String(err) }); }
        return;
    }
    if (warm) { try { await ensureHelpers(); await ensureLibre(); } catch (e) { /* reported on first real open */ } return; }
    const T = {}; let t0 = performance.now();
    const post = (msg) => self.postMessage({ id, progress: msg });
    const fileVersion = readVersion(new Uint8Array(buffer, 0, Math.min(6, buffer.byteLength)));
    // LibreDWG may consume or detach its input, so keep a private copy for the fallback.
    const backup = buffer.slice(0);
    let drawing = null, firstError = null;
    try {
        post('Loading DWG engine…');
        await ensureHelpers();
        const lib = await ensureLibre();
        T.engine = performance.now() - t0;
        post('Decoding DWG…');
        drawing = decodeWithLibre(lib, buffer, T);
        post('Building drawing…');
        await attachOlePictures(drawing, null, post);
    } catch (err) {
        firstError = err;
        drawing = null;
    }
    if (entityCount(drawing) === 0) {
        try {
            await ensureHelpers();
            const ta = performance.now();
            const alt = await decodeWithAcadTs(backup, post);
            T.compat = performance.now() - ta;
            if (entityCount(alt) > 0 || !drawing) {
                alt.header.dwgVersion = '';
                alt.header.decoder = 'acad-ts';
                drawing = alt;
            }
        } catch (err2) {
            if (!drawing) {
                const m1 = firstError && firstError.message, m2 = err2 && err2.message;
                self.postMessage({ id, ok: false, error: m1 || m2 || 'This DWG could not be decoded.' });
                return;
            }
        }
    }
    // Hand over as UTF-8 JSON in a transferable buffer: far cheaper for the UI thread than a
    // structured clone of hundreds of thousands of small objects, and reusable as the cache entry.
    const tj = performance.now();
    const bytes = new TextEncoder().encode(JSON.stringify(drawing));
    T.pack = performance.now() - tj;
    T.worker = performance.now() - t0;
    self.postMessage({ id, ok: true, bytes: bytes.buffer, timing: T }, [bytes.buffer]);
};
