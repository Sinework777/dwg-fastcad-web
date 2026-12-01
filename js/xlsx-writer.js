/**
 * XlsxWriter – minimal Excel (.xlsx) writer: several sheets, text / numbers / formulas,
 * bold headers, number formats, column widths, merged title cells. No dependencies:
 * the workbook is a ZIP (stored, CRC-32) of SpreadsheetML parts. Opens in Excel, Google
 * Sheets, LibreOffice and WPS.
 *
 *   const wb = new XlsxWriter();
 *   const sh = wb.sheet('BOQ', [6, 60, 8, 12, 12, 16]);
 *   sh.row(['Item', 'Description', 'Unit', 'Qty', 'Rate', 'Amount'], 'head');
 *   sh.row(['2.3', 'RC C-25 in footing pads', 'm3', 12.5, 8500, { f: 'D3*E3' }]);
 *   const bytes = wb.build();   // Uint8Array
 */
(function (global) {
    'use strict';
    const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    const colName = (i) => { let s = ''; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
    // style ids (see styles.xml below)
    const ST = { normal: 0, head: 1, num: 2, int: 3, title: 4, total: 5, totalNum: 6, note: 7, money: 8 };

    class Sheet {
        constructor(name, widths) { this.name = name.slice(0, 31).replace(/[\\\/?*\[\]:]/g, ' '); this.widths = widths || []; this.rows = []; this.merges = []; }
        /** cells: values (string | number | null | {f: 'A1*B1', v?} | {v, s: style}); style: row style name */
        row(cells, style) { this.rows.push({ cells, style }); return this.rows.length; }   // 1-based row number
        merge(ref) { this.merges.push(ref); }
        xml() {
            const out = [];
            out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">');
            out.push('<sheetViews><sheetView workbookViewId="0"><pane ySplit="0" topLeftCell="A1" activePane="bottomLeft" state="split"/></sheetView></sheetViews>');
            if (this.widths.length) out.push('<cols>' + this.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('') + '</cols>');
            out.push('<sheetData>');
            this.rows.forEach((r, ri) => {
                const rn = ri + 1;
                out.push(`<row r="${rn}">`);
                r.cells.forEach((c, ci) => {
                    if (c === null || c === undefined || c === '') return;
                    const ref = colName(ci) + rn;
                    let style = r.style === 'head' ? ST.head : r.style === 'title' ? ST.title : r.style === 'total' ? ST.total : r.style === 'note' ? ST.note : ST.normal;
                    let v = c, f = null;
                    if (typeof c === 'object') { f = c.f || null; v = c.v; if (c.s) style = ST[c.s]; }
                    if (f) {
                        const s = c.s ? ST[c.s] : (r.style === 'total' ? ST.totalNum : ST.num);
                        out.push(`<c r="${ref}" s="${s}"><f>${esc(f)}</f>${v !== undefined && v !== null && isFinite(v) ? `<v>${v}</v>` : ''}</c>`);
                    } else if (typeof v === 'number' && isFinite(v)) {
                        const s = (typeof c === 'object' && c.s) ? ST[c.s] : (r.style === 'total' ? ST.totalNum : Number.isInteger(v) && Math.abs(v) < 1e6 && r.style !== 'num' ? ST.int : ST.num);
                        out.push(`<c r="${ref}" s="${s}"><v>${v}</v></c>`);
                    } else if (v !== undefined && v !== null) {
                        out.push(`<c r="${ref}" t="inlineStr" s="${style}"><is><t xml:space="preserve">${esc(v)}</t></is></c>`);
                    }
                });
                out.push('</row>');
            });
            out.push('</sheetData>');
            if (this.merges.length) out.push(`<mergeCells count="${this.merges.length}">` + this.merges.map(m => `<mergeCell ref="${m}"/>`).join('') + '</mergeCells>');
            out.push('<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/><pageSetup paperSize="9" orientation="portrait" fitToWidth="1" fitToHeight="0"/>');
            out.push('</worksheet>');
            return out.join('');
        }
    }

    class XlsxWriter {
        constructor() { this.sheets = []; this.props = {}; }
        sheet(name, widths) { const s = new Sheet(name, widths); this.sheets.push(s); return s; }
        build() {
            const files = [];
            const add = (name, text) => files.push({ name, data: new TextEncoder().encode(text) });
            add('[Content_Types].xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>'
                + this.sheets.map((s, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')
                + '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>');
            add('_rels/.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>');
            const now = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
            add('docProps/core.xml', `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance"><dc:title>${esc(this.props.title || 'Quantity take-off')}</dc:title><dc:creator>${esc(this.props.author || 'DWG FastCAD')}</dc:creator><dcterms:created xsi:type="dcterms:W3CDTF">${now}</dcterms:created></cp:coreProperties>`);
            add('xl/workbook.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><workbookPr/><bookViews><workbookView/></bookViews><sheets>'
                + this.sheets.map((s, i) => `<sheet name="${esc(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('') + '</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>');
            add('xl/_rels/workbook.xml.rels', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'
                + this.sheets.map((s, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')
                + `<Relationship Id="rId${this.sheets.length + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
            add('xl/styles.xml', '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">'
                + '<numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0.00 &quot;ETB&quot;"/></numFmts>'
                + '<fonts count="4"><font><sz val="10"/><name val="Arial"/></font><font><b/><sz val="10"/><name val="Arial"/></font><font><b/><sz val="13"/><name val="Arial"/></font><font><i/><sz val="9"/><color rgb="FF666666"/><name val="Arial"/></font></fonts>'
                + '<fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFD9E2F3"/><bgColor indexed="64"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF2CC"/><bgColor indexed="64"/></patternFill></fill></fills>'
                + '<borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBFBFBF"/></left><right style="thin"><color rgb="FFBFBFBF"/></right><top style="thin"><color rgb="FFBFBFBF"/></top><bottom style="thin"><color rgb="FFBFBFBF"/></bottom><diagonal/></border></borders>'
                + '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9">'
                + '<xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1"><alignment wrapText="1" vertical="top"/></xf>'
                + '<xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"><alignment wrapText="1" vertical="center" horizontal="center"/></xf>'
                + '<xf numFmtId="164" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'
                + '<xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'
                + '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/>'
                + '<xf numFmtId="0" fontId="1" fillId="3" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1"/>'
                + '<xf numFmtId="164" fontId="1" fillId="3" borderId="1" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1"/>'
                + '<xf numFmtId="0" fontId="3" fillId="0" borderId="0" xfId="0" applyFont="1"><alignment wrapText="1"/></xf>'
                + '<xf numFmtId="165" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1"/>'
                + '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>');
            this.sheets.forEach((s, i) => add(`xl/worksheets/sheet${i + 1}.xml`, s.xml()));
            return zipStore(files);
        }
    }

    // ── ZIP (store only) ─────────────────────────────────────────────────
    const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xEDB88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
    function crc32(b) { let c = 0xFFFFFFFF; for (let i = 0; i < b.length; i++) c = CRC[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
    function zipStore(files) {
        const enc = new TextEncoder(), parts = [], central = [];
        let offset = 0;
        const u16 = v => [v & 255, (v >>> 8) & 255], u32 = v => [v & 255, (v >>> 8) & 255, (v >>> 16) & 255, (v >>> 24) & 255];
        for (const f of files) {
            const name = enc.encode(f.name), crc = crc32(f.data), size = f.data.length;
            const local = new Uint8Array([0x50, 0x4B, 0x03, 0x04, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0)]);
            parts.push(local, name, f.data);
            central.push(new Uint8Array([0x50, 0x4B, 0x01, 0x02, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(size), ...u32(size), ...u16(name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(offset)]), name);
            offset += local.length + name.length + size;
        }
        const cdSize = central.reduce((s, p) => s + p.length, 0);
        const end = new Uint8Array([0x50, 0x4B, 0x05, 0x06, 0, 0, 0, 0, ...u16(files.length), ...u16(files.length), ...u32(cdSize), ...u32(offset), 0, 0]);
        const all = parts.concat(central, [end]);
        const out = new Uint8Array(all.reduce((s, p) => s + p.length, 0));
        let p = 0; for (const a of all) { out.set(a, p); p += a.length; }
        return out;
    }

    XlsxWriter.colName = colName;
    global.XlsxWriter = XlsxWriter;
    if (typeof module !== 'undefined' && module.exports) module.exports = XlsxWriter;
})(typeof window !== 'undefined' ? window : globalThis);
