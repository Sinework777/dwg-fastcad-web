/**
 * UI kit – SVG icons, toasts, dialogs, form prompts, bottom sheets, loading overlay,
 * and a back-button stack used by the Android hardware back key.
 */
(function (global) {
    'use strict';
    const esc = s => global.CadCore.escapeHtml(s);

    // 24×24 stroke icons (stroke = currentColor)
    const P = {
        menu: 'M4 6h16M4 12h16M4 18h16',
        undo: 'M9 14L4 9l5-5M4 9h10.5a5.5 5.5 0 010 11H11',
        redo: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 000 11H13',
        layers: 'M12 3l9 5-9 5-9-5 9-5zM3 13l9 5 9-5M3 17.5l9 5 9-5',
        more: 'M12 5.5v.01M12 12v.01M12 18.5v.01',
        folder: 'M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V7z',
        save: 'M5 3h11l5 5v11a2 2 0 01-2 2H5a2 2 0 01-2-2V5a2 2 0 012-2zM7 3v5h8V3M7 21v-7h10v7',
        filePlus: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M12 12v6M9 15h6',
        share: 'M18 8a3 3 0 100-6 3 3 0 000 6zM6 15a3 3 0 100-6 3 3 0 000 6zM18 22a3 3 0 100-6 3 3 0 000 6zM8.6 13.5l6.8 4M15.4 6.5l-6.8 4',
        image: 'M4 5h16v14H4zM4 16l5-5 4 4 2-2 5 5M15.5 9.5v.01',
        pdf: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6M8 13h2a1.5 1.5 0 010 3H8v-3zm0 3v2M13 13v5h1.5a2.5 2.5 0 000-5H13z',
        search: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4',
        settings: 'M12 15a3 3 0 100-6 3 3 0 000 6zM19.4 15a1.7 1.7 0 00.3 1.8l.1.1a2 2 0 11-2.8 2.8l-.1-.1a1.7 1.7 0 00-1.8-.3 1.7 1.7 0 00-1 1.5V21a2 2 0 11-4 0v-.1a1.7 1.7 0 00-1.1-1.5 1.7 1.7 0 00-1.8.3l-.1.1a2 2 0 11-2.8-2.8l.1-.1a1.7 1.7 0 00.3-1.8 1.7 1.7 0 00-1.5-1H3a2 2 0 110-4h.1a1.7 1.7 0 001.5-1.1 1.7 1.7 0 00-.3-1.8l-.1-.1a2 2 0 112.8-2.8l.1.1a1.7 1.7 0 001.8.3H9a1.7 1.7 0 001-1.5V3a2 2 0 114 0v.1a1.7 1.7 0 001 1.5 1.7 1.7 0 001.8-.3l.1-.1a2 2 0 112.8 2.8l-.1.1a1.7 1.7 0 00-.3 1.8V9a1.7 1.7 0 001.5 1H21a2 2 0 110 4h-.1a1.7 1.7 0 00-1.5 1z',
        help: 'M12 21a9 9 0 100-18 9 9 0 000 18zM9.5 9a2.5 2.5 0 015 .5c0 1.7-2.5 2-2.5 3.5M12 17v.01',
        x: 'M6 6l12 12M18 6L6 18',
        check: 'M5 12.5l4.5 4.5L19 7',
        chevronRight: 'M9 6l6 6-6 6',
        chevronDown: 'M6 9l6 6 6-6',
        fit: 'M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5M9 9h6v6H9z',
        zoomIn: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4M11 8v6M8 11h6',
        zoomOut: 'M11 18a7 7 0 100-14 7 7 0 000 14zM20 20l-4-4M8 11h6',
        zoomWindow: 'M3 3h7M3 3v7M21 21h-7M21 21v-7M8 8h8v8H8z',
        zoomPrev: 'M3 12a9 9 0 109-9 9.7 9.7 0 00-6.7 2.8L3 8M3 3v5h5',
        pan: 'M18 11V6a2 2 0 00-4 0M14 10V4a2 2 0 00-4 0v2M10 10.5V6a2 2 0 00-4 0v8M18 8a2 2 0 014 0v6a8 8 0 01-8 8h-2c-2.8 0-4.5-.9-5.9-2.3l-3.6-3.6a2 2 0 012.8-2.8L7 15',
        select: 'M5 3l14 8-6 2-2 6-6-16z',
        line: 'M5 19L19 5M5 19v.01M19 5v.01',
        polyline: 'M4 18l5-9 5 6 6-10',
        circle: 'M12 20a8 8 0 100-16 8 8 0 000 16zM12 12v.01',
        arc: 'M4 18A10 10 0 0120 10',
        rect: 'M4 6h16v12H4z',
        ellipse: 'M12 18c4.4 0 8-2.7 8-6s-3.6-6-8-6-8 2.7-8 6 3.6 6 8 6z',
        polygon: 'M12 3l8 5v8l-8 5-8-5V8z',
        spline: 'M3 17c3-8 6-8 9-3s6 5 9-3',
        xline: 'M2 20L22 4M10 13.6v.01',
        point: 'M12 12v.01M7 12h10M12 7v10',
        hatch: 'M4 4h16v16H4zM4 12l8-8M4 20L20 4M12 20l8-8',
        text: 'M5 6V4h14v2M12 4v16M9 20h6',
        dimLinear: 'M4 4v8M20 4v8M4 9h16M7 7l-3 2 3 2M17 7l3 2-3 2M8 17h8',
        dimAligned: 'M3 14L14 3M10 21L21 10M5.5 16.5L16.5 5.5',
        dimAngular: 'M4 20h16M4 20L16 6M11 20a7 7 0 00-2-5',
        dimRadius: 'M12 20a8 8 0 100-16 8 8 0 000 16zM12 12l5.5-5.5',
        dimDiameter: 'M12 20a8 8 0 100-16 8 8 0 000 16zM6.3 17.7L17.7 6.3',
        leader: 'M4 20l7-7h9M4 20l1-4 3 3z',
        move: 'M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3',
        copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
        rotate: 'M20 12a8 8 0 11-2.3-5.7L20 8.6M20 3v5.6h-5.6',
        scale: 'M4 20h7v-7H4zM14 4h6v6M20 4l-8 8',
        mirror: 'M12 3v18M8 7L3 17h5zM16 7l5 10h-5z',
        offset: 'M4 18L18 4M8 20L20 8',
        trim: 'M6 9a3 3 0 100-6 3 3 0 000 6zM6 21a3 3 0 100-6 3 3 0 000 6zM20 4L8.1 15.9M14.5 14.5L20 20M8.1 8.1L12 12',
        extend: 'M3 12h12M15 8l4 4-4 4M21 4v16',
        fillet: 'M4 20V12a8 8 0 018-8h8',
        chamfer: 'M4 20v-9l7-7h9',
        array: 'M4 4h5v5H4zM15 4h5v5h-5zM4 15h5v5H4zM15 15h5v5h-5z',
        arrayPolar: 'M12 12m-2 0a2 2 0 104 0 2 2 0 10-4 0M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M5.6 18.4l2.1-2.1M16.3 7.7l2.1-2.1',
        explode: 'M12 2v5M12 17v5M2 12h5M17 12h5M5 5l3 3M16 16l3 3M5 19l3-3M16 8l3-3',
        join: 'M4 17l5-5M15 12l5-5M9 12h6',
        erase: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
        properties: 'M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0M16 4v4M10 10v4M16 16v4',
        ruler: 'M3 17L17 3l4 4L7 21zM7 13l2 2M10 10l2 2M13 7l2 2',
        cube: 'M12 2l9 5v10l-9 5-9-5V7l9-5zM3 7l9 5 9-5M12 12v10',
        quick: 'M12 3v4M12 17v4M3 12h4M17 12h4M12 3l-2 2M12 3l2 2M12 21l-2-2M12 21l2-2M3 12l2-2M3 12l2 2M21 12l-2-2M21 12l-2 2',
        path: 'M4 19l5-9 5 5 6-10M4 19v.01M9 10v.01M14 15v.01M20 5v.01',
        perp: 'M4 20h16M12 20V5M12 16h4v4M8 5h8',
        measureLen: 'M3 15c3-6 6-6 9 0s6 6 9 0M3 6v4M21 6v4M3 8h18',
        dimContinue: 'M3 6v8M12 6v8M21 6v8M3 10h18M6 8l-3 2 3 2M9 8l3 2-3 2M15 8l-3 2 3 2M18 8l3 2-3 2',
        dimBaseline: 'M3 4v16M13 10v10M21 4v16M3 15h10M3 8h18M6 13l-3 2 3 2M10 13l3 2-3 2M6 6l-3 2 3 2M18 6l3 2-3 2',
        area: 'M4 7l7-4 9 6-3 11H6z',
        locate: 'M12 21s-7-6.5-7-12a7 7 0 1114 0c0 5.5-7 12-7 12zM12 11.5a2.5 2.5 0 100-5 2.5 2.5 0 000 5z',
        list: 'M9 6h11M9 12h11M9 18h11M4.5 6v.01M4.5 12v.01M4.5 18v.01',
        keyboard: 'M3 6h18v12H3zM7 10v.01M11 10v.01M15 10v.01M7 14h10',
        sun: 'M12 17a5 5 0 100-10 5 5 0 000 10zM12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4',
        moon: 'M21 12.8A9 9 0 1111.2 3a7 7 0 009.8 9.8z',
        eye: 'M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12zM12 15a3 3 0 100-6 3 3 0 000 6z',
        eyeOff: 'M3 3l18 18M10.6 5.1A10 10 0 0112 5c6.5 0 10 7 10 7a17 17 0 01-3.2 4.1M6.6 6.6A17 17 0 002 12s3.5 7 10 7a9.8 9.8 0 005.4-1.6M9.9 9.9a3 3 0 004.2 4.2',
        lock: 'M5 11h14v10H5zM8 11V7a4 4 0 018 0v4',
        unlock: 'M5 11h14v10H5zM8 11V7a4 4 0 017.9-.9',
        freeze: 'M12 2v20M4.9 7l14.2 10M4.9 17L19.1 7M9 4l3 2 3-2M9 20l3-2 3 2',
        plus: 'M12 5v14M5 12h14',
        trash: 'M4 7h16M10 11v6M14 11v6M5 7l1 13h12l1-13M9 7V4h6v3',
        magnet: 'M6 3v8a6 6 0 0012 0V3M6 7h4M14 7h4M10 3v8a2 2 0 004 0V3',
        ortho: 'M4 4v16h16M4 14h6v6',
        grid: 'M4 4h16v16H4zM4 9.3h16M4 14.7h16M9.3 4v16M14.7 4v16',
        lineweight: 'M4 6h16M4 12h16M4 18h16',
        block: 'M12 3l8 4.5v9L12 21l-8-4.5v-9zM12 12l8-4.5M12 12v9M12 12L4 7.5',
        star: 'M12 3l2.8 5.8 6.2.9-4.5 4.4 1 6.2L12 17.4l-5.5 2.9 1-6.2L3 9.7l6.2-.9z',
        file: 'M14 3H6a2 2 0 00-2 2v14a2 2 0 002 2h12a2 2 0 002-2V9l-6-6zM14 3v6h6',
        clock: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 7v5l3 3',
        info: 'M12 21a9 9 0 100-18 9 9 0 000 18zM12 11v6M12 7.5v.01',
        layout: 'M3 4h18v16H3zM3 9h18M9 9v11',
        model: 'M12 3l9 5v8l-9 5-9-5V8zM3 8l9 5 9-5M12 13v8',
        undoPoint: 'M3 7v6h6M3 13a9 9 0 0115-6.7L21 9',
        close: 'M4 4h16v16H4zM8 12h8',
        done: 'M5 12.5l4.5 4.5L19 7',
        building: 'M4 21V7l8-4 8 4v14M9 21v-5h6v5M8 10h2M14 10h2M8 13h2M14 13h2',
        frame: 'M4 21V5h16v16M4 13h16M12 5v16M2 21h20',
        bolt: 'M13 2L5 14h6l-1 8 8-12h-6z',
        drop: 'M12 3s6 6.5 6 11a6 6 0 01-12 0c0-4.500 6-11 6-11z',
        fan: 'M12 10a2 2 0 100 4 2 2 0 000-4zM12 10V5a3 3 0 016 0c0 2-2 3-4 4M14 12h5a3 3 0 010 6c-2 0-3-2-4-4M12 14v5a3 3 0 01-6 0c0-2 2-3 4-4M10 12H5a3 3 0 010-6c2 0 3 2 4 4'
    };

    function icon(name, size) {
        const d = P[name] || P.info;
        const s = size || 22;
        return `<svg class="ic" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${d}"/></svg>`;
    }

    // ── Back stack (Android back button) ────────────────────────────────
    const backStack = [];
    function pushBack(fn) { backStack.push(fn); return fn; }
    function removeBack(fn) { const i = backStack.lastIndexOf(fn); if (i >= 0) backStack.splice(i, 1); }
    function handleBack() {
        const fn = backStack.pop();
        if (fn) { try { fn(); } catch (e) { console.warn(e); } return true; }
        return false;
    }

    // ── Toast ───────────────────────────────────────────────────────────
    let toastTimer = 0;
    function toast(msg, kind, ms) {
        let el = document.getElementById('toast');
        if (!el) { el = document.createElement('div'); el.id = 'toast'; document.body.appendChild(el); }
        el.className = 'toast show ' + (kind || '');
        el.innerHTML = esc(msg);
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => { el.className = 'toast'; }, ms || 2600);
    }

    // ── Dialogs ─────────────────────────────────────────────────────────
    function dialog({ title, body, buttons, wide, onOpen, dismissable = true }) {
        return new Promise(resolve => {
            const root = document.createElement('div');
            root.className = 'modal-root';
            root.innerHTML = `
                <div class="modal-scrim"></div>
                <div class="modal ${wide ? 'wide' : ''}" role="dialog" aria-modal="true">
                    ${title ? `<div class="modal-title">${esc(title)}</div>` : ''}
                    <div class="modal-body">${body || ''}</div>
                    <div class="modal-actions">${(buttons || [{ text: 'OK', value: true, primary: true }]).map((b, i) =>
                        `<button class="btn ${b.primary ? 'btn-primary' : ''} ${b.danger ? 'btn-danger' : ''}" data-i="${i}">${esc(b.text)}</button>`).join('')}</div>
                </div>`;
            document.body.appendChild(root);
            requestAnimationFrame(() => root.classList.add('open'));
            const btns = buttons || [{ text: 'OK', value: true, primary: true }];
            let done = false;
            const close = (val) => {
                if (done) return; done = true;
                removeBack(backFn);
                root.classList.remove('open');
                setTimeout(() => root.remove(), 160);
                resolve(val);
            };
            const backFn = pushBack(() => { done = false; close(null); });
            root.querySelectorAll('.modal-actions .btn').forEach(b => b.addEventListener('click', () => {
                const btn = btns[+b.dataset.i];
                const val = typeof btn.value === 'function' ? btn.value(root) : btn.value;
                if (val === undefined && btn.keepOpen) return;
                close(val);
            }));
            if (dismissable) root.querySelector('.modal-scrim').addEventListener('click', () => close(null));
            root._close = close;
            if (onOpen) onOpen(root, close);
        });
    }

    function alert(title, html) { return dialog({ title, body: `<div class="modal-text">${html}</div>` }); }

    function confirm(title, msg, okText, danger) {
        return dialog({
            title, body: `<div class="modal-text">${esc(msg)}</div>`,
            buttons: [{ text: 'Cancel', value: false }, { text: okText || 'OK', value: true, primary: !danger, danger }]
        }).then(v => !!v);
    }

    /** fields: [{key,label,type:'number'|'text'|'select'|'color'|'textarea'|'checkbox',value,options,step,min,suffix}] */
    function form({ title, fields, okText, message }) {
        const rows = fields.map(f => {
            const id = 'f_' + f.key;
            let input;
            if (f.type === 'select') input = `<select id="${id}" class="input">${f.options.map(o => { const v = typeof o === 'object' ? o.value : o, l = typeof o === 'object' ? o.label : o; return `<option value="${esc(v)}" ${String(v) === String(f.value) ? 'selected' : ''}>${esc(l)}</option>`; }).join('')}</select>`;
            else if (f.type === 'textarea') input = `<textarea id="${id}" class="input" rows="${f.rows || 3}">${esc(f.value || '')}</textarea>`;
            else if (f.type === 'checkbox') input = `<label class="check"><input id="${id}" type="checkbox" ${f.value ? 'checked' : ''}><span>${esc(f.checkLabel || '')}</span></label>`;
            else input = `<input id="${id}" class="input" type="${f.type || 'text'}" inputmode="${f.type === 'number' ? 'decimal' : 'text'}" value="${esc(f.value === undefined ? '' : f.value)}" ${f.step ? `step="${f.step}"` : ''} ${f.min !== undefined ? `min="${f.min}"` : ''} autocomplete="off">`;
            return `<label class="field" for="${id}"><span class="field-label">${esc(f.label)}</span><span class="field-input">${input}${f.suffix ? `<span class="suffix">${esc(f.suffix)}</span>` : ''}</span></label>`;
        }).join('');
        return dialog({
            title,
            body: (message ? `<div class="modal-text">${esc(message)}</div>` : '') + `<form class="form" onsubmit="return false">${rows}</form>`,
            buttons: [{ text: 'Cancel', value: null }, {
                text: okText || 'OK', primary: true, value: (root) => {
                    const out = {};
                    for (const f of fields) {
                        const el = root.querySelector('#f_' + f.key);
                        if (f.type === 'number') { const n = parseFloat(String(el.value).replace(',', '.')); out[f.key] = isNaN(n) ? f.value : n; }
                        else if (f.type === 'checkbox') out[f.key] = el.checked;
                        else out[f.key] = el.value;
                    }
                    return out;
                }
            }],
            onOpen: (root, close) => {
                const first = root.querySelector('input,textarea,select');
                if (first && fields[0] && fields[0].type !== 'select') setTimeout(() => { first.focus(); if (first.select) first.select(); }, 80);
                root.querySelectorAll('input').forEach(inp => inp.addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); root.querySelector('.btn-primary').click(); } }));
            }
        });
    }

    function prompt(title, label, value, type) {
        return form({ title, fields: [{ key: 'v', label, value, type: type || 'text' }] }).then(r => r ? r.v : null);
    }

    // ── Bottom sheets & drawers ─────────────────────────────────────────
    function openPanel(el, onClose) {
        if (el.classList.contains('open')) return;
        el.classList.add('open');
        const fn = () => closePanel(el);
        el._backFn = pushBack(fn);
        el._onClose = onClose;
        let scrim = document.querySelector('.panel-scrim[data-for="' + el.id + '"]');
        if (!scrim && el.dataset.scrim !== 'false') {
            scrim = document.createElement('div');
            scrim.className = 'panel-scrim'; scrim.dataset.for = el.id;
            scrim.addEventListener('click', fn);
            el.parentNode.insertBefore(scrim, el);
        }
        if (scrim) requestAnimationFrame(() => scrim.classList.add('open'));
    }

    function closePanel(el) {
        if (!el.classList.contains('open')) return;
        el.classList.remove('open');
        if (el._backFn) { removeBack(el._backFn); el._backFn = null; }
        const scrim = document.querySelector('.panel-scrim[data-for="' + el.id + '"]');
        if (scrim) { scrim.classList.remove('open'); setTimeout(() => scrim.remove(), 200); }
        if (el._onClose) { const f = el._onClose; el._onClose = null; f(); }
    }

    function togglePanel(el, onClose) { if (el.classList.contains('open')) closePanel(el); else openPanel(el, onClose); }

    // ── Loading overlay ─────────────────────────────────────────────────
    /** Loading overlay. pct (0–100) shows a progress ring; onCancel shows a cancel button. */
    function loading(show, msg, pct, onCancel) {
        let el = document.getElementById('loading');
        if (!el) {
            el = document.createElement('div'); el.id = 'loading'; el.className = 'loading';
            el.innerHTML = `<div class="spinner"></div>
                <div class="ring" hidden><svg viewBox="0 0 120 120"><circle cx="60" cy="60" r="52" class="ring-bg"/><circle cx="60" cy="60" r="52" class="ring-fg"/></svg><div class="ring-pct">0%</div></div>
                <div class="loading-msg"></div><button class="btn loading-cancel" hidden>${icon('x', 18)}<span>Cancel</span></button>`;
            document.body.appendChild(el);
        }
        el.querySelector('.loading-msg').textContent = msg || 'Loading…';
        const ring = el.querySelector('.ring'), spin = el.querySelector('.spinner');
        const hasPct = typeof pct === 'number' && show;
        ring.hidden = !hasPct; spin.hidden = hasPct;
        if (hasPct) {
            const c = 2 * Math.PI * 52;
            const fg = el.querySelector('.ring-fg');
            fg.style.strokeDasharray = c; fg.style.strokeDashoffset = c * (1 - Math.max(0, Math.min(100, pct)) / 100);
            el.querySelector('.ring-pct').textContent = Math.round(pct) + '%';
        }
        const cb = el.querySelector('.loading-cancel');
        if (show && onCancel) { cb.hidden = false; cb.onclick = onCancel; }
        else if (!show || onCancel === null) { cb.hidden = true; cb.onclick = null; }
        el.classList.toggle('show', !!show);
        if (!show) loadingPreview(null);
    }

    /** Show a picture (e.g. the DWG's built-in preview) on the loading screen while the file decodes. */
    function loadingPreview(src) {
        const el = document.getElementById('loading'); if (!el) return;
        let img = el.querySelector('.loading-preview');
        if (!src) { if (img) img.remove(); return; }
        if (!img) { img = document.createElement('img'); img.className = 'loading-preview'; img.alt = ''; el.insertBefore(img, el.firstChild); }
        img.src = src;
    }

    global.UI = { icon, toast, dialog, alert, confirm, form, prompt, openPanel, closePanel, togglePanel, loading, loadingPreview, pushBack, removeBack, handleBack, esc };
})(window);
