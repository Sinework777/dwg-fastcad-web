/* DWG FastCAD inside AutoCAD.
 *
 * The AutoCAD plugin opens this app in its own window with ?acad=<token>. Then:
 *   - the drawing that is open in AutoCAD is loaded here, as it stands (saved or not);
 *   - every file this app would download goes to AutoCAD instead: drawings are opened there, schedules, bills and
 *     PDFs are saved in the output folder beside the drawing.
 * Without ?acad this file does nothing.
 */
(function () {
    'use strict';
    const q = new URLSearchParams(location.search), token = q.get('acad');
    if (!token) return;
    const base = '/host/' + encodeURIComponent(token) + '/';
    const host = window.AcadHost = { token, folder: null, name: null, saved: [] };
    document.documentElement.classList.add('acad-host');

    const toast = (msg, kind) => { try { if (window.UI && UI.toast) UI.toast(msg, kind || 'ok'); } catch (e) { /* not ready yet */ } };

    async function send(blob, name) {
        const r = await fetch(base + 'save?name=' + encodeURIComponent(name), { method: 'POST', body: blob });
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || ('AutoCAD answered ' + r.status));
        host.saved.push(j.path);
        toast(j.opened ? name + ' is open in AutoCAD' : name + ' saved in ' + j.folder, 'ok');
        return j;
    }
    host.send = send;
    host.reveal = () => fetch(base + 'reveal', { method: 'POST' }).catch(() => { });

    // Every "download" of the app ends in a click on a link to a blob: that is the one place to take the file from.
    const click = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () {
        const href = this.href || '', name = this.getAttribute('download');
        if (name && /^(blob:|data:)/.test(href)) {
            const a = this;
            fetch(href).then(r => r.blob()).then(b => send(b, name)).catch(err => {
                toast('AutoCAD did not take ' + name + ' (' + err.message + '); it is downloaded instead.', 'error');
                try { const b = document.createElement('a'); b.href = href; b.download = name; click.call(b); } catch (e) { void a; }
            });
            return;
        }
        return click.call(this);
    };

    async function load() {
        for (let i = 0; i < 400 && !(window.cadApp && cadApp.openBuffer); i++) await new Promise(r => setTimeout(r, 50));
        if (!(window.cadApp && cadApp.openBuffer)) throw new Error('the app did not start');
        const ir = await fetch(base + 'info');
        const info = await ir.json().catch(() => ({}));
        if (!ir.ok) throw new Error(info.error || 'not connected');
        host.folder = info.folder; host.name = info.name;
        document.title = 'DWG FastCAD - ' + info.name.replace(/\.dxf$/i, '');
        const dr = await fetch(base + 'drawing');
        if (!dr.ok) throw new Error('the drawing could not be read from AutoCAD');
        const ok = await cadApp.openBuffer(await dr.arrayBuffer(), info.name, null);
        const tool = q.get('tool');
        if (ok !== false && tool && cadApp.action) setTimeout(() => { try { cadApp.action(tool); } catch (e) { toast(e.message, 'error'); } }, 500);
    }
    host.reload = load;
    window.addEventListener('load', () => load().catch(err => {
        const show = () => { try { UI.alert('AutoCAD drawing not loaded', String(err.message || err)); } catch (e) { alert('AutoCAD drawing not loaded: ' + (err.message || err)); } };
        setTimeout(show, 300);
    }));
})();
