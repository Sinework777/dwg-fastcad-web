/**
 * Plot styles (AutoCAD pen tables) and plot scales.
 *  - Built-in: Monochrome, Grayscale, Colour (as displayed)
 *  - Load an AutoCAD .ctb file: per colour-index output colour and lineweight
 */
(function (global) {
    'use strict';
    const Core = global.CadCore;

    const DEFAULT_LW = [0, 0.05, 0.09, 0.10, 0.13, 0.15, 0.18, 0.20, 0.25, 0.30, 0.35, 0.40, 0.45, 0.50, 0.53, 0.60, 0.65, 0.70, 0.80, 0.90, 1.00, 1.06, 1.20, 1.40, 1.58, 2.00, 2.11];

    const SCALES = [
        { id: 'fit', label: 'Fit to paper' },
        { id: '1:1', r: 1 }, { id: '1:2', r: 2 }, { id: '1:5', r: 5 }, { id: '1:10', r: 10 }, { id: '1:20', r: 20 }, { id: '1:25', r: 25 },
        { id: '1:50', r: 50 }, { id: '1:75', r: 75 }, { id: '1:100', r: 100 }, { id: '1:125', r: 125 }, { id: '1:200', r: 200 }, { id: '1:250', r: 250 },
        { id: '1:500', r: 500 }, { id: '1:1000', r: 1000 }, { id: '1:2000', r: 2000 }, { id: '1:5000', r: 5000 },
        { id: '1/16"=1\'-0"', r: 192 }, { id: '3/32"=1\'-0"', r: 128 }, { id: '1/8"=1\'-0"', r: 96 }, { id: '3/16"=1\'-0"', r: 64 }, { id: '1/4"=1\'-0"', r: 48 },
        { id: '3/8"=1\'-0"', r: 32 }, { id: '1/2"=1\'-0"', r: 24 }, { id: '3/4"=1\'-0"', r: 16 }, { id: '1"=1\'-0"', r: 12 }, { id: '1-1/2"=1\'-0"', r: 8 }, { id: '3"=1\'-0"', r: 4 },
        { id: '1"=10\'', r: 120 }, { id: '1"=20\'', r: 240 }, { id: '1"=30\'', r: 360 }, { id: '1"=40\'', r: 480 }, { id: '1"=50\'', r: 600 }, { id: '1"=100\'', r: 1200 }
    ];

    /** mm per drawing unit */
    function unitMM(ins) { return { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 7: 1e6, 10: 914.4, 14: 100 }[ins] || 1; }

    function luminance(hex) { const { r, g, b } = Core.hexToRgb(hex); return 0.299 * r + 0.587 * g + 0.114 * b; }
    function gray(hex) { const v = Math.round(luminance(hex)); const h = Math.min(v, 200).toString(16).padStart(2, '0'); return '#' + h + h + h; }

    /** Returns a pen function (color hex, lineweight mm|null) → {color, lw} */
    function builtin(name) {
        if (name === 'monochrome') return (c, lw) => ({ color: '#000000', lw });
        if (name === 'grayscale') return (c, lw) => ({ color: c && c.toUpperCase && (c.toUpperCase() === '#FFFFFF' || c.toUpperCase() === '#000000') ? '#000000' : gray(c || '#000000'), lw });
        return (c, lw) => ({ color: c && c.toUpperCase && c.toUpperCase() === '#FFFFFF' ? '#000000' : c, lw });
    }

    /** Parse an AutoCAD .ctb (zlib-compressed text) into a pen table. */
    async function parseCtb(buffer) {
        const bytes = new Uint8Array(buffer);
        const head = new TextDecoder('latin1').decode(bytes.subarray(0, 48));
        if (!head.startsWith('PIAFILEVERSION')) throw new Error('Not an AutoCAD plot style (.ctb) file');
        if (!/CTBVER/.test(head)) throw new Error('Only colour-dependent (.ctb) tables are supported, not named (.stb) tables');
        const ds = new DecompressionStream('deflate');
        const out = new Response(new Blob([bytes.subarray(60)]).stream().pipeThrough(ds));
        const text = await out.text();
        const lwTable = DEFAULT_LW.slice();
        const lwSec = text.match(/custom_lineweight_table\{([\s\S]*?)\}/);
        if (lwSec) for (const m of lwSec[1].matchAll(/(\d+)=([\d.]+)/g)) lwTable[+m[1]] = parseFloat(m[2]);
        const pens = {};
        const ps = text.indexOf('plot_style{');
        if (ps < 0) throw new Error('No plot styles found in this file');
        const body = text.slice(ps + 11);
        const re = /\n\s*(\d+)\{([\s\S]*?)\n\s*\}/g;
        let m;
        while ((m = re.exec(body))) {
            const idx = +m[1] + 1; // style 0 = ACI 1
            if (idx > 255) break;
            const blk = m[2];
            const color = parseInt((blk.match(/\n\s*color=(-?\d+)/) || [])[1], 10);
            const lw = parseInt((blk.match(/\n\s*lineweight=(\d+)/) || [])[1], 10);
            const policy = parseInt((blk.match(/\n\s*color_policy=(\d+)/) || [])[1] || '0', 10);
            const pen = {};
            if (!isNaN(color) && (color >>> 24) === 0xC2) pen.color = Core.rgbIntToHex(color & 0xFFFFFF);
            if (policy & 2) pen.grayscale = true;
            if (!isNaN(lw) && lw < lwTable.length && lw !== 255) pen.lw = lwTable[lw];
            pens[idx] = pen;
        }
        return pens;
    }

    function fromCtb(pens) {
        return (c, lw) => {
            const aci = Core.hexToAci(c || '#FFFFFF');
            const pen = pens[aci] || {};
            let color = pen.color || c;
            if (pen.grayscale) color = gray(color);
            if (color && color.toUpperCase && color.toUpperCase() === '#FFFFFF') color = '#000000';
            return { color, lw: pen.lw !== undefined ? (pen.lw || null) : lw };
        };
    }

    global.PlotStyles = { SCALES, unitMM, builtin, parseCtb, fromCtb };
})(window);
