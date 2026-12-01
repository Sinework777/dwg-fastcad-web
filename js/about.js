/**
 * App information, About screen, privacy policy, third-party legal notices and the Free / Pro editions.
 *
 * Pro framework: every Pro feature is listed in Pro.FEATURES and checked with Pro.allow(id).
 * While Pro.ENFORCED is false (development / testing) everything is unlocked and nothing is
 * blocked; the About screen still shows which features belong to which edition. At release,
 * set ENFORCED = true and connect Google Play Billing (AndroidBridge.purchasePro / restore).
 */
(function (global) {
    'use strict';

    const AppInfo = {
        name: 'DWG FastCAD',
        version: '3.0.0-beta.1',
        build: 4,
        developer: 'Ethio Builders S.C',
        // Fill in before publishing (shown only when set):
        email: '',
        website: '',
        privacyUrl: '',
        playUrl: 'https://play.google.com/store/apps/details?id=com.cad.dwgeditor'
    };

    // Feature → edition. Tool / action ids are the ones used by the ribbon and menus.
    const PRO_FEATURES = [
        { id: 'save-dwg', name: 'Save as DWG (2004–2018)', ids: ['SAVEDWG'] },
        { id: 'edit', name: 'Full editing: trim, extend, fillet, chamfer, offset, array, stretch, align, break, join, explode, blocks, groups',
          ids: ['TRIM', 'EXTEND', 'FILLET', 'CHAMFER', 'OFFSET', 'ARRAY_RECT', 'ARRAY_POLAR', 'STRETCH', 'ALIGN', 'BREAK', 'LENGTHEN', 'JOIN', 'EXPLODE', 'BLOCK', 'GROUP', 'UNGROUP', 'MATCHPROP', 'HATCH', 'SPLINE', 'ELLIPSE', 'POLYGON', 'INSERT', '@OVERKILL', '@PURGE'] },
        { id: 'dims', name: 'All dimensions: aligned, angular, radius, diameter, arc length, continue, baseline, styles',
          ids: ['ALIGNED_DIM', 'ANGULAR_DIM', 'ANGULAR3_DIM', 'RADIAL_DIM', 'DIAMETER_DIM', 'ARCLEN_DIM', 'DIM_CONTINUE', 'DIM_BASELINE', '@DIMSTYLE', 'DIMSTYLE'] },
        { id: 'measure', name: 'Advanced measuring: quick, path, perpendicular, object length, radius, calibration',
          ids: ['MEASURE_QUICK', 'MEASURE_PATH', 'MEASURE_GAP', 'MEASURE_LENGTH', 'MEASURE_RADIUS', 'MEASURE_CALIBRATE'] },
        { id: 'plot', name: 'Professional PDF plotting: scales, pen tables (CTB), page setups, markup reports',
          ids: ['REPORT', '@REPORT'] },
        { id: 'export', name: 'Export SVG, coordinates (CSV) and 3D pictures', ids: ['SVG', 'CSV', '@CSV'] },
        { id: 'compare', name: 'Compare drawings and version history', ids: ['COMPARE', '@COMPARE', 'VERSIONS'] },
        { id: 'library', name: 'Symbol library and external references', ids: ['@LIBRARY', 'LIBRARY', 'XREFS'] },
        { id: 'takeoff', name: 'Quantity take-off: bar bending schedule, concrete, earthwork, architectural finishes (block work, doors, windows, plaster, tiles, paint) and BOQ export to Excel', ids: ['TAKEOFF_EXPORT'] }
    ];
    const FREE_FEATURES = [
        'Open DWG (AutoCAD R13 – 2018, incl. 2007–2012) and DXF, offline',
        'Layers, layouts, viewports, fonts (SHX / TTF) and embedded pictures',
        'Fast zoom & pan, Find text, 3D view',
        'Measure distance, angle, area and coordinates',
        'Markup: clouds, pen, notes, text, photos',
        'Basic drawing: line, polyline, circle, arc, rectangle, text, linear dimension',
        'Move, copy, rotate, scale, mirror, erase, undo / redo',
        'Save and share DXF, plot to PDF, print'
    ];

    const byId = new Map();
    PRO_FEATURES.forEach(f => f.ids.forEach(id => byId.set(id, f)));

    const Pro = {
        ENFORCED: false,            // ← true at release, after Google Play Billing is connected
        FEATURES: PRO_FEATURES,
        FREE: FREE_FEATURES,
        isPro() { try { return localStorage.getItem('fc.pro') === '1'; } catch (e) { return false; } },
        /** Feature behind a tool / action id, or null when it is free. */
        featureOf(id) { return byId.get(id) || byId.get('@' + id) || null; },
        /** True if the user may use it now; otherwise shows the upgrade screen and returns false. */
        allow(id) {
            const f = this.featureOf(id);
            if (!f || !this.ENFORCED || this.isPro()) return true;
            this.showUpgrade(f);
            return false;
        },
        badge(id) { return this.ENFORCED && !this.isPro() && this.featureOf(id) ? '<i class="pro-badge">PRO</i>' : ''; },
        setPro(on) { try { localStorage.setItem('fc.pro', on ? '1' : '0'); } catch (e) { /* ignore */ } },
        async showUpgrade(feature) {
            const UI = global.UI, esc = UI.esc;
            const v = await UI.dialog({
                title: 'DWG FastCAD Pro', wide: true,
                body: (feature ? `<div class="modal-text"><b>${esc(feature.name)}</b> is part of <b>Pro</b>.</div>` : '')
                    + editionsHtml()
                    + '<div class="modal-text" style="font-size:12px;opacity:.75">Pro is a one-time / subscription purchase through Google Play. Purchases are linked to your Google account and can be restored on a new phone.</div>',
                buttons: [{ text: 'Not now', value: null }, { text: 'Restore purchase', value: 'restore' }, { text: 'Get Pro', value: 'buy', primary: true }]
            });
            const B = global.AndroidBridge;
            if (v === 'buy') { if (B && B.purchasePro) B.purchasePro(); else UI.toast('Purchases open when the app is published on Google Play'); }
            if (v === 'restore') { if (B && B.restorePurchases) B.restorePurchases(); else UI.toast('Purchases open when the app is published on Google Play'); }
        }
    };

    function editionsHtml() {
        const esc = global.UI.esc;
        return `<div class="ed-grid">
            <div class="ed-col"><div class="ed-h">Free</div><ul>${FREE_FEATURES.map(f => `<li>${esc(f)}</li>`).join('')}</ul></div>
            <div class="ed-col pro"><div class="ed-h">Pro <span>everything in Free, plus</span></div><ul>${PRO_FEATURES.map(f => `<li>${esc(f.name)}</li>`).join('')}</ul></div>
        </div>`;
    }

    const LICENSES = [
        ['PDF.js 4.10.38', 'Apache License 2.0', 'Offline PDF rendering and extraction; licence bundled in lib/pdfjs/LICENSE'],
        ['LibreDWG', 'GNU GPL v3.0 or later', 'DWG decoding (WebAssembly build @mlightcad/libredwg-web)'],
        ['acad-ts (port of ACadSharp)', 'MIT', 'DWG / DXF reading and DWG writing'],
        ['Hershey fonts / hersheytext', 'Public-domain font data, MIT JSON port', 'Built-in CAD stroke fonts']
    ];

    const PRIVACY = [
        'DWG FastCAD works offline. Drawings are opened from your device or from apps you choose (Files, Drive, email, chat) and are processed only on your phone or tablet.',
        'Projects are stored on this device. If you configure a sync server and tap Sync, the complete project, including drawings, photos, issue assignees and comments, is sent to that server. No account is required for offline work. No analytics, contacts or location are collected.',
        'Recently opened files, settings, autosaved work and decoded copies of drawings (to reopen them faster) are stored privately on your device. Uninstalling the app or clearing its data removes them.',
        'Photos you attach to markups are taken with the camera app you choose and stay in your drawings and reports.',
        'If Pro is purchased, the payment is handled by Google Play; the app only receives whether Pro is active.',
        'Contact the developer, ' + AppInfo.developer + ', with any privacy question.'
    ];

    const AboutUI = {
        async open() {
            const UI = global.UI, esc = UI.esc, I = (n, z) => UI.icon(n, z || 18);
            const pro = Pro.isPro(), tier = pro ? 'Pro' : (Pro.ENFORCED ? 'Free' : 'Preview');
            const tierNote = pro ? 'All professional tools active' : (Pro.ENFORCED ? 'Upgrade for the full toolset' : 'All features unlocked during preview');
            const row = (ic, label, value, act) => `<button class="about-row" data-act="${act}"><span class="ar-ic">${I(ic)}</span><span class="ar-txt"><b>${esc(label)}</b>${value ? `<small>${esc(value)}</small>` : ''}</span>${I('chevronRight', 16)}</button>`;
            const v = await UI.dialog({
                title: '', wide: true,
                body: `<div class="about-hero">
                        <img src="icons/icon-192.png" alt="">
                        <h2>${esc(AppInfo.name)}</h2>
                        <p class="about-tag">Professional DWG &amp; DXF drawings &mdash; view, measure, edit and take off quantities on site.</p>
                        <div class="about-meta"><span class="about-tier ${pro ? 'pro' : ''}">${esc(tier)}</span><span>Version ${esc(AppInfo.version)} &middot; Build ${AppInfo.build}</span></div>
                    </div>
                    <div class="about-card">
                        ${row('star', 'Edition & features', tierNote, 'editions')}
                        ${row('share', 'Share ' + AppInfo.name, 'Recommend it to your team', 'share')}
                    </div>
                    <div class="about-card">
                        ${row('lock', 'Privacy', 'Your drawings stay on your device', 'privacy')}
                        ${AppInfo.email ? row('info', 'Support', AppInfo.email, 'mail') : ''}
                        ${AppInfo.website ? row('eye', 'Website', AppInfo.website.replace(/^https?:\/\//, ''), 'web') : ''}
                    </div>
                    <div class="about-dev">Crafted by <b>${esc(AppInfo.developer)}</b></div>
                    <div class="about-foot">&copy; ${new Date().getFullYear()} ${esc(AppInfo.developer)}. All rights reserved.<br>AutoCAD and DWG are trademarks of Autodesk, Inc. ${esc(AppInfo.name)} is not affiliated with Autodesk.<br><button class="link-btn" data-act="licenses">Legal notices</button></div>`,
                buttons: [{ text: 'Close', value: null }],
                onOpen: (root, close) => root.querySelectorAll('[data-act]').forEach(b => b.addEventListener('click', () => close(b.dataset.act)))
            });
            if (v === 'editions') { await Pro.showUpgrade(null); return this.open(); }
            if (v === 'privacy') { await UI.dialog({ title: 'Privacy policy', wide: true, body: PRIVACY.map(p => `<p class="modal-text">${esc(p)}</p>`).join('') + (AppInfo.privacyUrl ? `<p class="modal-text">Full policy: ${esc(AppInfo.privacyUrl)}</p>` : '') }); return this.open(); }
            if (v === 'licenses') {
                await UI.dialog({ title: 'Legal notices', wide: true, body: '<div class="modal-text">' + esc(AppInfo.name) + ' includes the following third-party software, used under the licences listed.</div>'
                    + LICENSES.map(([n, l, w]) => `<div class="lic-row"><b>${esc(n)}</b><span>${esc(l)}</span><small>${esc(w)}</small></div>`).join('')
                    + '<div class="modal-text" style="font-size:12px;opacity:.75">Licence texts are included with the app. Source code for the components licensed under the GNU GPL, and for this app\'s use of them, is available from ' + esc(AppInfo.developer) + ' on request.</div>' });
                return this.open();
            }
            if (v === 'mail' && AppInfo.email) global.location.href = 'mailto:' + AppInfo.email;
            if (v === 'web' && AppInfo.website) global.open(AppInfo.website, '_blank');
            if (v === 'share') {
                const text = AppInfo.name + ' – view and edit DWG / DXF drawings on Android. ' + AppInfo.playUrl;
                if (navigator.share) navigator.share({ title: AppInfo.name, text }).catch(() => {});
                else { try { await navigator.clipboard.writeText(text); UI.toast('Link copied', 'ok'); } catch (e) { UI.toast(text); } }
            }
        }
    };

    global.AppInfo = AppInfo;
    global.Pro = Pro;
    global.AboutUI = AboutUI;
})(window);
