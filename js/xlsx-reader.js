/**
 * Minimal .xlsx reader (values only) – used to import unit rates from a priced BOQ.
 *   const sheets = await XlsxReader.read(arrayBuffer);   // [{ name, rows: [[cell, …], …] }]
 * Cells are strings or numbers; empty cells are undefined. Formulas give their cached value.
 */
(function (global) {
    'use strict';
    const dec = new TextDecoder('utf-8');
    const unesc = s => s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#(\d+);/g, (m, n) => String.fromCharCode(+n)).replace(/&#x([0-9a-f]+);/gi, (m, n) => String.fromCharCode(parseInt(n, 16))).replace(/&amp;/g, '&');

    async function inflate(bytes) {
        if (typeof DecompressionStream === 'undefined') throw new Error('This device cannot read Excel files (no decompression support)');
        const ds = new DecompressionStream('deflate-raw');
        const w = ds.writable.getWriter(); w.write(bytes); w.close();
        return new Uint8Array(await new Response(ds.readable).arrayBuffer());
    }

    /** Zip directory → { name: () => Promise<Uint8Array> } */
    function unzip(buf) {
        const u8 = new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
        let eo = -1;
        for (let i = u8.length - 22; i >= Math.max(0, u8.length - 70000); i--) if (dv.getUint32(i, true) === 0x06054b50) { eo = i; break; }
        if (eo < 0) throw new Error('Not an Excel (.xlsx) file');
        const n = dv.getUint16(eo + 10, true); let p = dv.getUint32(eo + 16, true);
        const files = {};
        for (let i = 0; i < n && p + 46 <= u8.length; i++) {
            if (dv.getUint32(p, true) !== 0x02014b50) break;
            const method = dv.getUint16(p + 10, true), csize = dv.getUint32(p + 20, true), nl = dv.getUint16(p + 28, true), el = dv.getUint16(p + 30, true), cl = dv.getUint16(p + 32, true), lo = dv.getUint32(p + 42, true);
            const name = dec.decode(u8.subarray(p + 46, p + 46 + nl));
            files[name] = async () => {
                const ln = dv.getUint16(lo + 26, true), le = dv.getUint16(lo + 28, true), start = lo + 30 + ln + le;
                const data = u8.subarray(start, start + csize);
                return method === 0 ? data : inflate(data);
            };
            p += 46 + nl + el + cl;
        }
        return files;
    }

    const colIndex = ref => { let c = 0; for (let i = 0; i < ref.length; i++) { const k = ref.charCodeAt(i); if (k < 65 || k > 90) break; c = c * 26 + (k - 64); } return c - 1; };

    async function read(buf, opts) {
        opts = opts || {};
        const files = unzip(buf);
        const text = async n => files[n] ? dec.decode(await files[n]()) : '';
        const shared = [];
        const ss = await text('xl/sharedStrings.xml');
        if (ss) for (const m of ss.matchAll(/<si>([\s\S]*?)<\/si>/g)) { let s = ''; for (const t of m[1].replace(/<rPh[\s\S]*?<\/rPh>/g, '').matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) s += t[1]; shared.push(unesc(s)); }
        const wb = await text('xl/workbook.xml'), rels = await text('xl/_rels/workbook.xml.rels');
        const target = {};
        for (const m of rels.matchAll(/<Relationship\b[^>]*>/g)) { const id = /Id="([^"]+)"/.exec(m[0]), t = /Target="([^"]+)"/.exec(m[0]); if (id && t) target[id[1]] = t[1].replace(/^\/?(xl\/)?/, 'xl/'); }
        const out = [];
        for (const m of wb.matchAll(/<sheet\b[^>]*>/g)) {
            const name = unesc((/name="([^"]*)"/.exec(m[0]) || [])[1] || ''), rid = (/r:id="([^"]+)"/.exec(m[0]) || [])[1];
            const path = target[rid]; if (!path || !files[path]) continue;
            if (opts.maxSheets && out.length >= opts.maxSheets) break;
            const xml = await text(path), rows = [];
            for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
                const row = [];
                for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
                    const ref = (/r="([A-Z]+)\d+"/.exec(c[1]) || [])[1], t = (/t="([^"]+)"/.exec(c[1]) || [])[1], body = c[2] || '';
                    const ci = ref ? colIndex(ref) : row.length;
                    let v;
                    if (t === 'inlineStr') { v = ''; for (const q of body.matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)) v += unesc(q[1]); }
                    else { const mv = /<v>([\s\S]*?)<\/v>/.exec(body); if (!mv) continue; v = t === 's' ? shared[+mv[1]] : (t === 'str' || t === 'e') ? unesc(mv[1]) : t === 'b' ? +mv[1] : +mv[1]; }
                    if (v === '' || v === undefined || (typeof v === 'number' && isNaN(v))) continue;
                    row[ci] = v;
                }
                rows.push(row);
            }
            out.push({ name, rows });
        }
        return out;
    }

    const XlsxReader = { read };
    global.XlsxReader = XlsxReader;
    if (typeof module !== 'undefined' && module.exports) module.exports = XlsxReader;
})(typeof window !== 'undefined' ? window : globalThis);
