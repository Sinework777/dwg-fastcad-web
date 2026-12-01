/**
 * viewer-extensions.js – Advanced CAD Viewer Extensions:
 *  1. Smart Object Search (text, blocks, attributes, layers, types, nested blocks)
 *  2. Sheet Browser with visual thumbnail previews & instant jump
 *  3. Named View Bookmarks gallery with layer state capture & thumbnails
 *  4. Layer Presets (Architectural, Structural, MEP, Annotations, Custom) & Focus Mode
 *  5. Overlapping Geometry Disambiguation & Enhanced Block Inspection
 *  6. Drawing Minimap with interactive viewfinder navigation
 *  7. Clean Read-Only Presentation Mode with Glowing Laser Pointer
 *  8. DWG Display Fidelity & Unsupported Objects Analysis
 */
(function (global) {
    'use strict';
    const Core = global.CadCore || {};
    const esc = s => Core.escapeHtml ? Core.escapeHtml(s) : String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

    // ─────────────────────────────────────────────────────────────────────────
    // 1. SMART OBJECT SEARCH
    // ─────────────────────────────────────────────────────────────────────────
    const CadSearch = {
        /**
         * Comprehensive search across:
         *  - Text & MText
         *  - Block reference names
         *  - Attribute tags and values (e.g. tag: "DOOR_NO", value: "D01")
         *  - Layer names
         *  - Entity types (LINE, DIMENSION, HATCH, INSERT, CIRCLE, ARC, LWPOLYLINE, etc.)
         *  - Nested block contents (scans inside block definitions)
         */
        search(drawing, space, rawQuery, options = {}) {
            if (!drawing || !drawing.entities) return [];
            const q = String(rawQuery || '').trim();
            if (!q) return [];

            const category = options.category || 'all'; // 'all'|'text'|'block'|'attrib'|'layer'|'type'|'dim'
            const includeNested = options.includeNested !== false;
            const maxHits = options.maxHits || 200;
            const inSpace = e => !e.space || e.space === (space || 'model');

            const lower = q.toLowerCase();
            let typePrefix = null, layerPrefix = null, blockPrefix = null;
            if (lower.startsWith('type:')) typePrefix = lower.slice(5).trim();
            else if (lower.startsWith('layer:')) layerPrefix = lower.slice(6).trim();
            else if (lower.startsWith('block:')) blockPrefix = lower.slice(6).trim();

            const hits = [];
            const seen = new Set();

            const addHit = (ent, matchType, matchField, matchValue, nestedPath = null) => {
                if (!ent || !ent.id) return;
                const hitKey = ent.id + '|' + matchType + '|' + matchField + '|' + matchValue;
                if (seen.has(hitKey)) return;
                seen.add(hitKey);
                hits.push({
                    ent,
                    matchType, // 'TEXT' | 'BLOCK' | 'ATTRIB' | 'LAYER' | 'TYPE' | 'DIM'
                    matchField,
                    matchValue: String(matchValue),
                    layer: ent.layer || '0',
                    type: ent.type,
                    nestedPath
                });
            };

            for (const ent of drawing.entities) {
                if (!inSpace(ent)) continue;
                if (hits.length >= maxHits) break;

                // 1. Specific prefix filters
                if (typePrefix) {
                    if (ent.type.toLowerCase().includes(typePrefix)) {
                        addHit(ent, 'TYPE', 'type', ent.type);
                    }
                    continue;
                }
                if (layerPrefix) {
                    if (ent.layer && ent.layer.toLowerCase().includes(layerPrefix)) {
                        addHit(ent, 'LAYER', 'layer', ent.layer);
                    }
                    continue;
                }
                if (blockPrefix) {
                    if (ent.type === 'INSERT' && ent.name && ent.name.toLowerCase().includes(blockPrefix)) {
                        addHit(ent, 'BLOCK', 'name', ent.name);
                    }
                    continue;
                }

                // 2. Text and MText
                if (category === 'all' || category === 'text') {
                    if (ent.text && String(ent.text).toLowerCase().includes(lower)) {
                        addHit(ent, 'TEXT', 'text', ent.text);
                    }
                }

                // 3. Dimensions
                if (category === 'all' || category === 'dim') {
                    if (ent.type && ent.type.includes('DIM')) {
                        if (ent.text && String(ent.text).toLowerCase().includes(lower)) {
                            addHit(ent, 'DIM', 'text', ent.text);
                        } else if (ent.measurement !== undefined && String(ent.measurement).includes(lower)) {
                            addHit(ent, 'DIM', 'measurement', String(ent.measurement));
                        }
                    }
                }

                // 4. Block references
                if (category === 'all' || category === 'block') {
                    if (ent.type === 'INSERT' && ent.name && ent.name.toLowerCase().includes(lower)) {
                        addHit(ent, 'BLOCK', 'name', ent.name);
                    }
                }

                // 5. Block attributes
                if (category === 'all' || category === 'attrib') {
                    if (ent.attribs && Array.isArray(ent.attribs)) {
                        for (const a of ent.attribs) {
                            const tagMatch = a.tag && a.tag.toLowerCase().includes(lower);
                            const valMatch = a.text && String(a.text).toLowerCase().includes(lower);
                            if (tagMatch || valMatch) {
                                addHit(ent, 'ATTRIB', a.tag || 'attrib', (a.tag ? a.tag + ': ' : '') + (a.text || ''));
                            }
                        }
                    }
                }

                // 6. Layer matches
                if (category === 'all' || category === 'layer') {
                    if (ent.layer && ent.layer.toLowerCase().includes(lower)) {
                        addHit(ent, 'LAYER', 'layer', ent.layer);
                    }
                }

                // 7. Entity type matches
                if (category === 'all' || category === 'type') {
                    if (ent.type && ent.type.toLowerCase() === lower) {
                        addHit(ent, 'TYPE', 'type', ent.type);
                    }
                }

                // 8. Nested block contents
                if (includeNested && ent.type === 'INSERT' && ent.name && drawing.blocks && drawing.blocks[ent.name]) {
                    const blk = drawing.blocks[ent.name];
                    const visitBlock = (b, path, depth) => {
                        if (!b || depth > 4 || !b.entities) return;
                        for (const child of b.entities) {
                            if (child.text && String(child.text).toLowerCase().includes(lower)) {
                                addHit(ent, 'TEXT', 'nested:text', child.text, [...path, b.name]);
                            }
                            if (child.type === 'INSERT' && child.name) {
                                if (child.name.toLowerCase().includes(lower)) {
                                    addHit(ent, 'BLOCK', 'nested:block', child.name, [...path, b.name]);
                                }
                                if (drawing.blocks[child.name]) {
                                    visitBlock(drawing.blocks[child.name], [...path, b.name], depth + 1);
                                }
                            }
                            if (child.attribs) {
                                for (const ca of child.attribs) {
                                    if ((ca.tag && ca.tag.toLowerCase().includes(lower)) || (ca.text && String(ca.text).toLowerCase().includes(lower))) {
                                        addHit(ent, 'ATTRIB', 'nested:attrib', (ca.tag ? ca.tag + ': ' : '') + (ca.text || ''), [...path, b.name]);
                                    }
                                }
                            }
                        }
                    };
                    visitBlock(blk, [ent.name], 1);
                }
            }

            return hits;
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    // 2. LAYER PRESETS & FOCUS MODE
    // ─────────────────────────────────────────────────────────────────────────
    const LayerPresets = {
        DISCIPLINES: {
            ARCH: {
                name: 'Architectural',
                icon: 'layers',
                match: /^(a[-_]|arch|wall|door|wind|room|furn|floor|stair|glaz|finish|ceiling|column|col|partition|balcony|roof|space)/i
            },
            STRUCT: {
                name: 'Structural',
                icon: 'grid',
                match: /^(s[-_]|str|struct|col|beam|slab|found|foot|rebar|steel|framing|grid|axis|pile|retaining|truss|reinforc)/i
            },
            MEP: {
                name: 'MEP / Services',
                icon: 'magnet',
                match: /^(e[-_]|m[-_]|p[-_]|elec|power|light|wire|panel|circ|mep|hvac|plumb|duct|pipe|sanitary|drain|vent|fire|sprinkler|telecom)/i
            },
            ANNO: {
                name: 'Annotations',
                icon: 'text',
                match: /^(dim|text|note|tag|ann|sym|title|border|viewport|cloud|rev|stamp|legend)/i
            }
        },

        classifyLayer(name) {
            for (const [key, def] of Object.entries(this.DISCIPLINES)) {
                if (def.match.test(name)) return key;
            }
            return 'OTHER';
        },

        applyDiscipline(engine, discKey) {
            if (!engine || !engine.drawing || !engine.drawing.layers) return 0;
            const layers = engine.drawing.layers;
            const def = this.DISCIPLINES[discKey];
            if (!def) return 0;

            let count = 0;
            for (const [name, L] of Object.entries(layers)) {
                if (name === '0') {
                    L.visible = true;
                    continue;
                }
                const match = def.match.test(name);
                L.visible = match;
                if (match) count++;
            }
            engine.invalidate();
            engine.render();
            return count;
        },

        allOn(engine) {
            if (!engine || !engine.drawing || !engine.drawing.layers) return;
            for (const L of Object.values(engine.drawing.layers)) {
                L.visible = true;
                L.frozen = false;
            }
            engine.invalidate();
            engine.render();
        },

        invert(engine) {
            if (!engine || !engine.drawing || !engine.drawing.layers) return;
            for (const [name, L] of Object.entries(engine.drawing.layers)) {
                if (name === '0') continue;
                L.visible = !L.visible;
            }
            engine.invalidate();
            engine.render();
        },

        savePreset(engine, presetName) {
            if (!engine || !engine.drawing || !presetName) return;
            const d = engine.drawing;
            const presets = d.layerPresets || (d.layerPresets = {});
            const snap = {};
            for (const [name, L] of Object.entries(d.layers)) {
                snap[name] = { visible: L.visible !== false, frozen: !!L.frozen };
            }
            presets[presetName] = snap;
            return presets[presetName];
        },

        restorePreset(engine, presetName) {
            if (!engine || !engine.drawing) return false;
            const presets = engine.drawing.layerPresets || {};
            const snap = presets[presetName];
            if (!snap) return false;

            for (const [name, s] of Object.entries(snap)) {
                if (engine.drawing.layers[name]) {
                    engine.drawing.layers[name].visible = s.visible;
                    engine.drawing.layers[name].frozen = s.frozen;
                }
            }
            engine.invalidate();
            engine.render();
            return true;
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    // 3. DISPLAY FIDELITY & HEALTH ANALYSIS
    // ─────────────────────────────────────────────────────────────────────────
    const CadFidelity = {
        SUPPORTED_TYPES: new Set([
            'LINE', 'CIRCLE', 'ARC', 'ELLIPSE', 'LWPOLYLINE', 'POLYLINE', 'SPLINE',
            'TEXT', 'MTEXT', 'POINT', 'SOLID', 'TRACE', '3DFACE', 'HATCH',
            'DIMENSION', 'ALIGNED_DIM', 'RADIAL_DIM', 'DIAMETER_DIM', 'ANGULAR_DIM',
            'ARCLEN_DIM', 'LEADER', 'MLEADER', 'XLINE', 'RAY', 'WIPEOUT', 'IMAGE',
            'VIEWPORT', 'INSERT', 'TABLE', 'PHOTO'
        ]),

        UNSUPPORTED_EXPLANATIONS: {
            '3DSOLID': 'ACIS 3D boundary solid. Complex NURBS/B-rep solids require a specialized 3D ACIS kernel not present on mobile.',
            'REGION': '2D enclosed ACIS planar surface. Boundary loops are often partially rendered as wireframe lines.',
            'BODY': 'Generic ACIS topological body or mesh shell.',
            'SURFACE': 'Parametric NURBS surface.',
            'PROXY_ENTITY': 'Third-party custom object (e.g. AutoCAD Civil 3D, Architecture, or Electrical custom ARX objects).',
            'ACAD_PROXY_OBJECT': 'Non-graphical AutoCAD custom object definition from third-party plugins.',
            'OLE2FRAME': 'Embedded Windows OLE document (e.g. Excel spreadsheet). Converted to outline placeholder.'
        },

        analyze(drawing) {
            if (!drawing) return null;
            const entities = drawing.entities || [];
            const blocks = drawing.blocks || {};
            const layers = drawing.layers || {};

            const typeCounts = {};
            const unsupported = {};
            let total = 0, supported = 0;

            const scan = (e) => {
                total++;
                const t = e.type || 'UNKNOWN';
                typeCounts[t] = (typeCounts[t] || 0) + 1;
                if (this.SUPPORTED_TYPES.has(t)) {
                    supported++;
                } else {
                    unsupported[t] = (unsupported[t] || 0) + 1;
                }
            };

            entities.forEach(scan);
            Object.values(blocks).forEach(b => (b.entities || []).forEach(scan));

            // Check missing blocks
            const missingBlocks = new Set();
            entities.forEach(e => {
                if (e.type === 'INSERT' && !blocks[e.name]) {
                    missingBlocks.add(e.name);
                }
            });

            // Check missing images
            const missingImages = [];
            entities.forEach(e => {
                if (e.type === 'IMAGE' && !e.embed && e.file) {
                    missingImages.push(e.file);
                }
            });

            const score = total > 0 ? Math.round((supported / total) * 100) : 100;

            return {
                totalEntities: total,
                supportedEntities: supported,
                unsupportedCounts: unsupported,
                typeCounts,
                missingBlocks: [...missingBlocks],
                missingImages,
                fidelityScore: score,
                explanations: this.UNSUPPORTED_EXPLANATIONS
            };
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    // 4. SHEET BROWSER MODAL (Thumbnails & Search)
    // ─────────────────────────────────────────────────────────────────────────
    class SheetBrowser {
        constructor(engine, onSelectSheet) {
            this.engine = engine;
            this.onSelectSheet = onSelectSheet;
            this.thumbCache = new Map();
        }

        renderThumbnail(space, width = 160, height = 110) {
            const cacheKey = space + '|' + (this.engine.drawing.entities.length || 0);
            if (this.thumbCache.has(cacheKey)) {
                return this.thumbCache.get(cacheKey);
            }

            const canvas = document.createElement('canvas');
            canvas.width = width;
            canvas.height = height;
            const ctx = canvas.getContext('2d');
            if (!ctx) return '';

            // Calculate bounding box for space
            const ents = (this.engine.drawing.entities || []).filter(e => (e.space || 'model') === space);
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const e of ents) {
                const b = this.engine.getEntityBBox ? this.engine.getEntityBBox(e) : null;
                if (!b || b.infinite) continue;
                if (b.minX < minX) minX = b.minX;
                if (b.minY < minY) minY = b.minY;
                if (b.maxX > maxX) maxX = b.maxX;
                if (b.maxY > maxY) maxY = b.maxY;
            }

            if (!isFinite(minX)) {
                minX = -10; minY = -10; maxX = 10; maxY = 10;
            }

            // Temporarily switch space if needed
            const origSpace = this.engine.space;
            this.engine.space = space;
            try {
                this.engine.renderToContext(ctx, width, height, { minX, minY, maxX, maxY }, {
                    theme: space === 'model' ? 'dark' : 'light',
                    transparent: false
                });
            } catch (err) {
                ctx.fillStyle = '#222';
                ctx.fillRect(0, 0, width, height);
            } finally {
                this.engine.space = origSpace;
            }

            const dataUrl = canvas.toDataURL('image/jpeg', 0.75);
            this.thumbCache.set(cacheKey, dataUrl);
            return dataUrl;
        }

        open() {
            const UI = global.UI;
            const lays = this.engine.layoutList();
            const sheets = [{ name: 'Model', space: 'model', isModel: true }].concat(lays);

            let filterText = '';

            const dialogHtml = `
                <div class="sheet-browser-modal" id="sheet-browser-container">
                    <div class="sheet-browser-search-wrap">
                        <div class="search-box">
                            ${UI.icon('search', 18)}
                            <input type="search" id="sheet-filter" placeholder="Search ${sheets.length} sheets / layouts...">
                        </div>
                    </div>
                    <div class="sheet-grid" id="sheet-cards-list"></div>
                </div>
            `;

            const renderCards = (container) => {
                const filtered = sheets.filter(s => !filterText || s.name.toLowerCase().includes(filterText.toLowerCase()));
                if (!filtered.length) {
                    container.innerHTML = '<div class="empty">No sheets match your search.</div>';
                    return;
                }
                container.innerHTML = filtered.map(s => {
                    const count = (this.engine.drawing.entities || []).filter(e => (e.space || 'model') === s.space).length;
                    const isActive = s.space === this.engine.space;
                    const thumbUrl = this.renderThumbnail(s.space);
                    return `
                        <button class="sheet-card ${isActive ? 'active' : ''}" data-space="${esc(s.space)}">
                            <div class="sheet-card-preview">
                                <img src="${thumbUrl}" alt="${esc(s.name)}">
                                ${isActive ? '<span class="sheet-badge-active">Active</span>' : ''}
                            </div>
                            <div class="sheet-card-info">
                                <span class="sheet-card-name">${esc(s.name)}</span>
                                <small class="sheet-card-meta">${s.isModel ? 'Model space' : 'Paper layout'} · ${count} objects</small>
                            </div>
                        </button>
                    `;
                }).join('');
            };

            UI.dialog({
                title: 'Sheet Browser',
                wide: true,
                body: dialogHtml,
                buttons: [{ text: 'Close', value: null }],
                onOpen: (root, close) => {
                    const cardsContainer = root.querySelector('#sheet-cards-list');
                    const searchInput = root.querySelector('#sheet-filter');

                    renderCards(cardsContainer);

                    searchInput.addEventListener('input', () => {
                        filterText = searchInput.value.trim();
                        renderCards(cardsContainer);
                    });

                    cardsContainer.addEventListener('click', (e) => {
                        const card = e.target.closest('[data-space]');
                        if (card) {
                            const space = card.dataset.space;
                            if (this.onSelectSheet) this.onSelectSheet(space);
                            close(null);
                        }
                    });
                }
            });
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 5. NAMED VIEW BOOKMARKS GALLERY
    // ─────────────────────────────────────────────────────────────────────────
    class BookmarksManager {
        constructor(engine, tools, layerManager) {
            this.engine = engine;
            this.tools = tools;
            this.layers = layerManager;
        }

        captureCurrentView(name) {
            const d = this.engine.drawing;
            const views = d.namedViews || (d.namedViews = []);
            const box = this.engine.visibleWorldBox();

            // Layer states
            const layerState = {};
            for (const [k, L] of Object.entries(d.layers)) {
                layerState[k] = { visible: L.visible !== false, frozen: !!L.frozen };
            }

            // Render miniature thumbnail of the current view
            let thumb = '';
            try {
                const canvas = document.createElement('canvas');
                canvas.width = 160;
                canvas.height = 100;
                const ctx = canvas.getContext('2d');
                this.engine.renderToContext(ctx, 160, 100, box, { theme: 'dark' });
                thumb = canvas.toDataURL('image/jpeg', 0.7);
            } catch (e) { }

            const entry = {
                id: 'bm_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                name: (name || 'View ' + (views.length + 1)).trim(),
                box,
                zoom: this.engine.zoom,
                panX: this.engine.panX,
                panY: this.engine.panY,
                space: this.engine.space,
                spaceName: this.engine.spaceName(),
                layers: layerState,
                thumb,
                timestamp: Date.now()
            };

            d.namedViews = views.filter(v => v.name !== entry.name).concat([entry]);
            if (this.tools) this.tools.setDirty(true);
            return entry;
        }

        applyBookmark(bm) {
            if (!bm) return;
            const d = this.engine.drawing;

            // Space change
            if (bm.space && bm.space !== this.engine.space) {
                if (bm.space === 'model' || this.engine.layoutList().some(l => l.space === bm.space)) {
                    this.engine.setSpace(bm.space);
                }
            }

            // Layers restore
            if (bm.layers) {
                for (const [n, s] of Object.entries(bm.layers)) {
                    if (d.layers[n]) {
                        d.layers[n].visible = s.visible;
                        d.layers[n].frozen = s.frozen;
                    }
                }
                this.engine.invalidate();
                if (this.layers) this.layers.render();
            }

            // Zoom / Pan
            if (bm.box) {
                this.engine.zoomToBox(bm.box.minX, bm.box.minY, bm.box.maxX, bm.box.maxY, 0);
            } else if (bm.zoom) {
                this.engine.zoom = bm.zoom;
                this.engine.panX = bm.panX;
                this.engine.panY = bm.panY;
                this.engine.renderNow();
            }

            if (this.tools) this.tools.setPrompt('View: ' + bm.name);
        }

        open() {
            const UI = global.UI;
            const d = this.engine.drawing;
            const views = d.namedViews || (d.namedViews = []);

            let searchVal = '';

            const bodyHtml = `
                <div class="bookmarks-modal-body">
                    <div class="bookmarks-toolbar">
                        <div class="search-box" style="flex:1">
                            ${UI.icon('search', 18)}
                            <input type="search" id="bm-search" placeholder="Search ${views.length} bookmarks...">
                        </div>
                        <button class="btn btn-primary btn-sm" id="bm-add">${UI.icon('plus', 16)}<span>Save View</span></button>
                    </div>
                    <div class="bookmarks-grid" id="bm-list"></div>
                </div>
            `;

            const renderBookmarks = (container, close) => {
                const list = (d.namedViews || []).filter(v => !searchVal || v.name.toLowerCase().includes(searchVal.toLowerCase()));
                if (!list.length) {
                    container.innerHTML = '<div class="empty">No saved view bookmarks yet. Tap "Save View" to bookmark the current view & layers.</div>';
                    return;
                }
                container.innerHTML = list.map((v, i) => `
                    <div class="bookmark-card" data-idx="${i}">
                        <div class="bookmark-preview">
                            ${v.thumb ? `<img src="${v.thumb}" alt="">` : `<div class="bm-ph">${UI.icon('zoomWindow', 32)}</div>`}
                        </div>
                        <div class="bookmark-content">
                            <span class="bm-name">${esc(v.name)}</span>
                            <small class="bm-meta">${esc(v.spaceName || v.space || 'model')}${v.layers ? ' · view + layers' : ''}</small>
                        </div>
                        <div class="bookmark-actions">
                            <button class="icon-btn-sm" data-act="go" title="Jump to view">${UI.icon('chevronRight', 16)}</button>
                            <button class="icon-btn-sm danger" data-act="del" title="Delete">${UI.icon('trash', 16)}</button>
                        </div>
                    </div>
                `).join('');
            };

            UI.dialog({
                title: 'Named View Bookmarks',
                wide: true,
                body: bodyHtml,
                buttons: [{ text: 'Close', value: null }],
                onOpen: (root, close) => {
                    const listContainer = root.querySelector('#bm-list');
                    const searchInput = root.querySelector('#bm-search');
                    const addBtn = root.querySelector('#bm-add');

                    renderBookmarks(listContainer, close);

                    searchInput.addEventListener('input', () => {
                        searchVal = searchInput.value.trim();
                        renderBookmarks(listContainer, close);
                    });

                    addBtn.addEventListener('click', async () => {
                        const name = await UI.prompt('Save View Bookmark', 'Bookmark name (e.g. Ground Floor, Detail A)', 'View ' + ((d.namedViews || []).length + 1));
                        if (!name || !name.trim()) return;
                        this.captureCurrentView(name.trim());
                        UI.toast('Bookmark saved: ' + name.trim(), 'ok');
                        renderBookmarks(listContainer, close);
                    });

                    listContainer.addEventListener('click', (e) => {
                        const card = e.target.closest('.bookmark-card');
                        if (!card) return;
                        const idx = +card.dataset.idx;
                        const v = (d.namedViews || [])[idx];
                        if (!v) return;

                        const act = e.target.closest('[data-act]');
                        if (act && act.dataset.act === 'del') {
                            (d.namedViews || []).splice(idx, 1);
                            if (this.tools) this.tools.setDirty(true);
                            renderBookmarks(listContainer, close);
                            return;
                        }

                        // Default click on card or go button: Apply view!
                        this.applyBookmark(v);
                        close(null);
                    });
                }
            });
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 6. OBJECT INSPECTION DISAMBIGUATION PICKER
    // ─────────────────────────────────────────────────────────────────────────
    const DisambiguationPicker = {
        show(sx, sy, candidates, onSelect) {
            const existing = document.getElementById('cad-disambiguation-popup');
            if (existing) existing.remove();

            if (!candidates || candidates.length <= 1) {
                if (candidates && candidates.length === 1) onSelect(candidates[0].ent);
                return;
            }

            const pop = document.createElement('div');
            pop.id = 'cad-disambiguation-popup';
            pop.className = 'disambiguation-popup';

            const itemsHtml = candidates.map((c, i) => {
                let title = c.type;
                if (c.type === 'INSERT') title = 'Block: ' + (c.ent.name || '');
                else if (c.ent.text) title = 'Text: ' + String(c.ent.text).slice(0, 18);
                else if (c.type === 'LINE') title = 'Line';
                else if (c.type === 'LWPOLYLINE') title = c.ent.isClosed ? 'Closed Polyline' : 'Polyline';
                else if (c.type.includes('DIM')) title = 'Dimension';

                return `
                    <button class="disambig-item" data-idx="${i}">
                        <span class="disambig-swatch" style="background:${esc(c.color || '#fff')}"></span>
                        <div class="disambig-text">
                            <span class="disambig-title">${esc(title)}</span>
                            <small class="disambig-sub">Layer: ${esc(c.layer)} · dist: ${c.distance.toFixed(2)}</small>
                        </div>
                    </button>
                `;
            }).join('');

            pop.innerHTML = `
                <div class="disambig-head"><span>Select overlapping object</span><button class="disambig-close">×</button></div>
                <div class="disambig-list">${itemsHtml}</div>
            `;

            // Position popup near tap, keeping on screen
            const pad = 12;
            const px = Math.max(pad, Math.min(window.innerWidth - 240 - pad, sx - 120));
            const py = Math.max(pad, Math.min(window.innerHeight - 200 - pad, sy + 20));
            pop.style.left = px + 'px';
            pop.style.top = py + 'px';

            document.body.appendChild(pop);

            const dismiss = () => {
                pop.remove();
                document.removeEventListener('pointerdown', checkOutside);
            };

            const checkOutside = (e) => {
                if (!pop.contains(e.target)) dismiss();
            };
            setTimeout(() => document.addEventListener('pointerdown', checkOutside), 50);

            pop.querySelector('.disambig-close').addEventListener('click', dismiss);
            pop.querySelectorAll('.disambig-item').forEach(b => {
                b.addEventListener('click', () => {
                    const idx = +b.dataset.idx;
                    const choice = candidates[idx];
                    dismiss();
                    if (choice && onSelect) onSelect(choice.ent);
                });
            });
        }
    };

    // ─────────────────────────────────────────────────────────────────────────
    // 7. CLEAN PRESENTATION MODE (Laser Pointer & Meeting Display)
    // ─────────────────────────────────────────────────────────────────────────
    class PresentationMode {
        constructor(engine) {
            this.engine = engine;
            this.active = false;
            this.pointerActive = false;
            this.laserCanvas = null;
            this.laserCtx = null;
            this.trail = [];
            this.raf = null;
        }

        initUI() {
            if (document.getElementById('presentation-hud')) return;

            const hud = document.createElement('div');
            hud.id = 'presentation-hud';
            hud.className = 'presentation-hud';
            hud.hidden = true;
            hud.innerHTML = `
                <button class="pres-btn ${this.pointerActive ? 'on' : ''}" id="pres-pointer">
                    <span class="pres-dot"></span><span>Laser Pointer</span>
                </button>
                <button class="pres-btn" id="pres-minimap"><span>Minimap</span></button>
                <button class="pres-btn exit" id="pres-exit"><span>Exit</span></button>
            `;
            document.body.appendChild(hud);

            const canvas = document.createElement('canvas');
            canvas.id = 'laser-canvas';
            canvas.className = 'laser-canvas';
            canvas.hidden = true;
            document.body.appendChild(canvas);
            this.laserCanvas = canvas;
            this.laserCtx = canvas.getContext('2d');

            hud.querySelector('#pres-exit').addEventListener('click', () => this.exit());
            hud.querySelector('#pres-pointer').addEventListener('click', () => {
                this.pointerActive = !this.pointerActive;
                hud.querySelector('#pres-pointer').classList.toggle('on', this.pointerActive);
                this.laserCanvas.style.pointerEvents = this.pointerActive ? 'auto' : 'none';
                if (!this.pointerActive) this.clearTrail();
            });
            hud.querySelector('#pres-minimap').addEventListener('click', () => {
                const mm = document.getElementById('cad-minimap');
                if (mm) mm.hidden = !mm.hidden;
            });

            this.bindPointerEvents();
        }

        bindPointerEvents() {
            const canvas = this.laserCanvas;
            let drawing = false;

            const addPoint = (x, y) => {
                this.trail.push({ x, y, t: performance.now() });
                if (!this.raf) this.animateLaser();
            };

            canvas.addEventListener('pointerdown', (e) => {
                if (!this.pointerActive) return;
                drawing = true;
                addPoint(e.clientX, e.clientY);
            });
            canvas.addEventListener('pointermove', (e) => {
                if (!drawing || !this.pointerActive) return;
                addPoint(e.clientX, e.clientY);
            });
            window.addEventListener('pointerup', () => { drawing = false; });
            window.addEventListener('pointercancel', () => { drawing = false; });
        }

        animateLaser() {
            const ctx = this.laserCtx;
            if (!ctx || !this.laserCanvas) return;
            const now = performance.now();

            ctx.clearRect(0, 0, this.laserCanvas.width, this.laserCanvas.height);

            // Filter out old points (> 900ms)
            this.trail = this.trail.filter(p => now - p.t < 900);

            if (this.trail.length > 1) {
                for (let i = 1; i < this.trail.length; i++) {
                    const p1 = this.trail[i - 1], p2 = this.trail[i];
                    const age = now - p2.t;
                    const alpha = Math.max(0, 1 - age / 900);

                    ctx.strokeStyle = `rgba(255, 45, 85, ${alpha * 0.85})`;
                    ctx.lineWidth = Math.max(2, 6 * alpha);
                    ctx.lineCap = 'round';
                    ctx.beginPath();
                    ctx.moveTo(p1.x, p1.y);
                    ctx.lineTo(p2.x, p2.y);
                    ctx.stroke();
                }

                // Bright glowing dot at newest point
                const head = this.trail[this.trail.length - 1];
                ctx.fillStyle = '#FF2D55';
                ctx.shadowColor = '#FF3B30';
                ctx.shadowBlur = 12;
                ctx.beginPath();
                ctx.arc(head.x, head.y, 6, 0, Math.PI * 2);
                ctx.fill();
                ctx.shadowBlur = 0;
            }

            if (this.trail.length) {
                this.raf = requestAnimationFrame(() => this.animateLaser());
            } else {
                this.raf = null;
            }
        }

        clearTrail() {
            this.trail = [];
            if (this.laserCtx && this.laserCanvas) {
                this.laserCtx.clearRect(0, 0, this.laserCanvas.width, this.laserCanvas.height);
            }
        }

        resize() {
            if (this.laserCanvas) {
                this.laserCanvas.width = window.innerWidth;
                this.laserCanvas.height = window.innerHeight;
            }
        }

        enter() {
            this.initUI();
            this.active = true;
            document.body.classList.add('presentation-mode');
            document.getElementById('presentation-hud').hidden = false;
            this.laserCanvas.hidden = false;
            this.resize();
            this.pointerActive = true;
            document.getElementById('pres-pointer').classList.add('on');
            this.laserCanvas.style.pointerEvents = 'auto';
            if (global.UI && global.UI.toast) global.UI.toast('Entered Read-Only Presentation Mode', 'ok');
        }

        exit() {
            this.active = false;
            this.pointerActive = false;
            document.body.classList.remove('presentation-mode');
            const hud = document.getElementById('presentation-hud');
            if (hud) hud.hidden = true;
            if (this.laserCanvas) this.laserCanvas.hidden = true;
            this.clearTrail();
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // 8. INTERACTIVE DRAWING MINIMAP
    // ─────────────────────────────────────────────────────────────────────────
    class DrawingMinimap {
        constructor(engine) {
            this.engine = engine;
            this.el = null;
            this.canvas = null;
            this.rectEl = null;
            this.extents = null;
        }

        init(containerEl) {
            this.el = containerEl;
            this.canvas = containerEl.querySelector('canvas');
            this.rectEl = containerEl.querySelector('.minimap-viewport');

            containerEl.querySelector('#minimap-close').addEventListener('click', () => {
                containerEl.hidden = true;
            });

            // Tap on minimap to jump
            const handleJump = (e) => {
                if (!this.extents) return;
                const rect = this.canvas.getBoundingClientRect();
                const mx = e.clientX - rect.left, my = e.clientY - rect.top;
                const rx = mx / rect.width, ry = my / rect.height;

                const ex = this.extents;
                const ew = ex.maxX - ex.minX, eh = ex.maxY - ex.minY;
                const wx = ex.minX + rx * ew;
                const wy = ex.maxY - ry * eh; // Y is inverted

                this.engine.panX = this.engine.width / 2 - wx * this.engine.zoom;
                this.engine.panY = this.engine.height / 2 + wy * this.engine.zoom;
                this.engine.viewChanged();
                this.engine.renderNow();
            };

            this.canvas.addEventListener('pointerdown', handleJump);
        }

        update() {
            if (!this.el || this.el.hidden) return;
            const d = this.engine.drawing;
            if (!d || !d.entities || !d.entities.length) return;

            const w = this.canvas.width, h = this.canvas.height;
            const ctx = this.canvas.getContext('2d');
            if (!ctx) return;

            // Compute overall space extents
            const ents = d.entities.filter(e => (e.space || 'model') === this.engine.space);
            let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
            for (const e of ents) {
                const b = this.engine.getEntityBBox ? this.engine.getEntityBBox(e) : null;
                if (!b || b.infinite) continue;
                if (b.minX < minX) minX = b.minX;
                if (b.minY < minY) minY = b.minY;
                if (b.maxX > maxX) maxX = b.maxX;
                if (b.maxY > maxY) maxY = b.maxY;
            }

            if (!isFinite(minX)) return;
            this.extents = { minX, minY, maxX, maxY };

            // Render simplified thumbnail
            try {
                this.engine.renderToContext(ctx, w, h, this.extents, {
                    theme: this.engine.isLight() ? 'light' : 'dark',
                    transparent: false
                });
            } catch (err) { }

            // Position viewfinder rectangle
            const curBox = this.engine.visibleWorldBox();
            const ew = Math.max(1e-9, maxX - minX), eh = Math.max(1e-9, maxY - minY);

            const rx = Math.max(0, Math.min(1, (curBox.minX - minX) / ew));
            const ry = Math.max(0, Math.min(1, (maxY - curBox.maxY) / eh));
            const rw = Math.max(0.04, Math.min(1, (curBox.maxX - curBox.minX) / ew));
            const rh = Math.max(0.04, Math.min(1, (curBox.maxY - curBox.minY) / eh));

            this.rectEl.style.left = (rx * 100) + '%';
            this.rectEl.style.top = (ry * 100) + '%';
            this.rectEl.style.width = (rw * 100) + '%';
            this.rectEl.style.height = (rh * 100) + '%';
        }
    }

    // ─────────────────────────────────────────────────────────────────────────
    // EXPORT
    // ─────────────────────────────────────────────────────────────────────────
    const ViewerExtensions = {
        Search: CadSearch,
        Presets: LayerPresets,
        Fidelity: CadFidelity,
        SheetBrowser,
        BookmarksManager,
        DisambiguationPicker,
        PresentationMode,
        DrawingMinimap
    };

    global.ViewerExtensions = ViewerExtensions;
    if (typeof module !== 'undefined' && module.exports) module.exports = ViewerExtensions;
})(typeof window !== 'undefined' ? window : globalThis);
