/**
 * DXF parsing worker (classic worker). Parses off the UI thread so large DXF files
 * don't freeze the screen, and returns the drawing as UTF-8 JSON in a transferable buffer.
 */
/* global importScripts, DxfParser */
importScripts('cad-core.js?v=5.2', 'dxf-parser.js?v=5.2');

self.onmessage = (ev) => {
    const { id, buffer } = ev.data || {};
    try {
        const drawing = new DxfParser().parse(buffer);
        const bytes = new TextEncoder().encode(JSON.stringify(drawing));
        self.postMessage({ id, ok: true, bytes: bytes.buffer }, [bytes.buffer]);
    } catch (err) {
        self.postMessage({ id, ok: false, error: (err && err.message) || String(err) });
    }
};
