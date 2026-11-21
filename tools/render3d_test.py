#!/usr/bin/env python3
"""Browser test of the atlas in headless Chrome (WebGL through SwiftShader).

    python3 -m http.server 8791 --directory docs &
    python3 tools/render3d_test.py --port 8791 --shots shots

Runs every feature once, on a computer screen and on a phone (390 x 844 and 844 x 390), prints one line per check
(ok or FAIL) and writes at most 20 small JPEG screenshots.
Needs: pip install playwright, and Google Chrome at /usr/bin/google-chrome (or --chrome PATH).
"""
import argparse, json, os, sys
from playwright.sync_api import sync_playwright

ap = argparse.ArgumentParser()
ap.add_argument('--port', default='8791'); ap.add_argument('--shots', default='shots'); ap.add_argument('--chrome', default='/usr/bin/google-chrome')
ap.add_argument('--only', default='', help='comma-separated names of the parts to run (default: all)')
a = ap.parse_args()
os.makedirs(a.shots, exist_ok=True)
URL = 'http://localhost:%s/index.html' % a.port
only = set(x for x in a.only.split(',') if x)
results = []; errs = []; reqs = []
MEDIAN = 'median nerve (outlines)'


def check(name, ok, info=''):
    results.append((name, bool(ok))); print(('ok   ' if ok else 'FAIL ') + name + (': ' + str(info) if info != '' else '')); sys.stdout.flush()


def want(part):
    return not only or part in only


with sync_playwright() as p:
    b = p.chromium.launch(executable_path=a.chrome, args=['--no-sandbox', '--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'])
    # the page forbids eval (Content-Security-Policy); the test harness needs it to poll, so the policy is bypassed here only
    pg = b.new_context(viewport={'width': 1280, 'height': 720}, bypass_csp=True).new_page()
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
    pg.on('request', lambda r: reqs.append(r.url))
    ev = pg.evaluate
    shot = lambda name, page=None: (page or pg).screenshot(path=os.path.join(a.shots, name + '.jpg'), type='jpeg', quality=60)

    def ready(need3d=True, timeout=180000):
        pg.wait_for_function("window.Atlas && Atlas.S.cur && Atlas.S.cur.lab && Atlas.S.cur.sliceInfo(Atlas.S.n) && !Object.values(Atlas.S.cur.imgState).some(v => v === 1)", timeout=timeout)
        if need3d and ev("Atlas.visibleVps().some(i => Atlas.S.vps[i] === '3d')"):
            pg.wait_for_function("Atlas.T3.built === Atlas.S.cur", timeout=timeout)
        pg.wait_for_timeout(400)

    def anchor(name, vp=0):
        """page coordinates of an inner point of a structure in a viewport"""
        return ev("""([name, i]) => { const A = Atlas, v = A.VP[i], C = A.caseOf(v.side()), I = C.sliceInfo(A.sliceOf(C)), s = I.byName[name]; if (!s) return null;
            const X = v.xf(C), r = v.root.getBoundingClientRect(); return [r.left + X.ox + s.ax * X.s, r.top + X.oy + s.ay * X.s]; }""", [name, vp])

    pg.goto(URL + '#p1-r-e1')
    pg.wait_for_selector('#modal:not([hidden])', timeout=120000)
    check('welcome notice is shown at start', 'not for diagnosis' in pg.inner_text('#modalbody').lower())
    pg.click('#w-start'); ready()
    st = ev("({n: Atlas.S.index.length, label: Atlas.S.cur.meta.label, layout: Atlas.S.layout, vps: Atlas.visibleVps().map(i => Atlas.S.vps[i]), packed: !!Atlas.PACK, slice: Atlas.S.n, pis: Atlas.S.cur.meta.landmarks.pisiform, sync: Atlas.S.sync})")
    check('start: 18 examinations, packed data, four sequences side by side (2 x 2), synchronized', st['n'] == 18 and st['packed'] and st['layout'] == '2x2' and st['vps'] == ['T1', 'T2FS', 'PD', 'STIR'] and st['sync'] and st['slice'] == st['pis'], st)
    shot('01_start')

    if want('layouts'):
        for lay, n in (('1x1', 1), ('1x2', 2), ('1x3', 3), ('2x2', 4), ('2x3', 6)):
            pg.click('[data-layout="%s"]' % lay); ready()
            vis = ev("Atlas.VP.filter(v => !v.root.hidden).map(v => [v.kind(), v.root.clientWidth, v.root.clientHeight])")
            ink = ev("""() => { const v = Atlas.VP[0], g = v.cv.getContext('2d'), d = g.getImageData(0, 0, v.cv.width, v.cv.height).data; let s = 0; for (let i = 0; i < d.length; i += 16) s += d[i] > 40 ? 1 : 0; return s; }""")
            check('layout ' + lay, len(vis) == n and all(v[1] > 100 and v[2] > 100 for v in vis) and ink > 500, '%d viewports, first %dx%d' % (len(vis), vis[0][1], vis[0][2]))
            if lay == '2x3':
                shot('02_layout_2x3')
        pg.click('[data-layout="2x2"]'); ready()

    if want('viewer'):
        ev("Atlas.setActive(3)"); pg.click('.ser[data-kind="3d"]'); pg.drag_and_drop('.ser[data-kind="map"]', '.vp[data-i="2"]'); ready(); ev("Atlas.setActive(0)")
        sb = ev("({vps: Atlas.S.vps.slice(0, 4), shown: [...document.querySelectorAll('.ser.shown')].map(b => b.dataset.kind), pressed: [...document.querySelectorAll('.ser[aria-pressed=true]')].map(b => b.dataset.kind)})")
        check('series bar: a click loads 3D into the active viewport, a series dragged onto a viewport loads there', sb['vps'] == ['T1', 'T2FS', 'map', '3d'] and sb['shown'] == ['T1', 'T2FS', 'map', '3d'] and sb['pressed'] == ['T1'], sb)
        n0 = ev("Atlas.S.n"); box = pg.locator('.vp[data-i="0"]').bounding_box(); cx, cy = box['x'] + box['width'] / 2, box['y'] + box['height'] / 2
        pg.mouse.move(cx, cy); pg.mouse.wheel(0, 120); pg.wait_for_timeout(250)
        check('mouse wheel changes the slice in every viewport', ev("Atlas.S.n") == n0 + 1)
        pg.keyboard.press('ArrowDown'); pg.wait_for_timeout(150)
        check('arrow key changes the slice', ev("Atlas.S.n") == n0)
        pg.locator('#slider').fill(str(n0 + 3)); pg.wait_for_timeout(150)
        check('slider changes the slice', ev("Atlas.S.n") == n0 + 3 and str(n0 + 4) in pg.inner_text('#slicelabel'), pg.inner_text('#slicelabel'))
        ev("Atlas.setSlice(%d)" % n0)
        pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 60, cy - 40, steps=4); pg.mouse.up(); pg.wait_for_timeout(200)
        wl = ev("Atlas.wl('T1')"); check('dragging changes window and level', wl['w'] != 255 and wl['c'] != 127.5, wl)
        pg.click('#b-reset'); w1 = ev("Atlas.wl('T1')"); check('reset restores the window', w1['c'] == 127.5 and w1['w'] == 255 and not w1['inv'])
        pg.mouse.move(cx, cy); pg.keyboard.down('Control'); pg.mouse.wheel(0, -300); pg.keyboard.up('Control'); pg.wait_for_timeout(200)
        z = ev("Atlas.S.view.z"); check('ctrl + wheel zooms all viewports', z > 1.3, round(z, 2))
        pg.click('[data-tool="pan"]'); pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx + 40, cy + 20, steps=3); pg.mouse.up()
        check('pan tool moves the image', abs(ev("Atlas.S.view.dx")) > 1); pg.click('[data-tool="window"]'); pg.keyboard.press('r')
        check('R resets zoom and pan', ev("Atlas.S.view.z") == 1 and ev("Atlas.S.view.dx") == 0)
        pg.click('[data-tool="scroll"]'); pg.mouse.move(cx, cy); pg.mouse.down(); pg.mouse.move(cx, cy + 40, steps=5); pg.mouse.up(); pg.wait_for_timeout(200)
        check('scroll tool (the touch default): dragging changes the slice', ev("Atlas.S.n") > n0, ev("Atlas.S.n") - n0); pg.click('[data-tool="window"]'); ev("Atlas.setSlice(%d)" % n0)
        # pointing and clicking
        pt = anchor(MEDIAN); pg.mouse.move(pt[0], pt[1]); pg.wait_for_timeout(250)
        tip = pg.inner_text('#tip'); cur = ev("Atlas.S.cursor && Atlas.S.cursor.src")
        check('pointing names the structure', tip == 'Median nerve', tip)
        check('linked cursor is set for the other viewports and 3D', cur == 0 and ev("Atlas.T3.cursor.visible"))
        pg.mouse.click(pt[0], pt[1]); pg.wait_for_timeout(400)
        sel = ev("({sel: Atlas.S.sel, hl: Atlas.T3.hl.children.length, panel: document.querySelector('#p-structure h2') && document.querySelector('#p-structure h2').textContent})")
        check('click selects: highlighted in 3D and described in the panel', sel['sel'] == MEDIAN and sel['hl'] > 0 and sel['panel'] == 'Median nerve', sel)
        check('panel gives group, description and signal on each sequence', all(t in pg.inner_text('#p-structure') for t in ('Nerves', 'carpal tunnel', 'T1-TSE', '3D DW-PSIF')))
        shot('03_selected_structure')
        pg.mouse.dblclick(pt[0], pt[1]); pg.wait_for_timeout(300); check('double click enlarges the viewport', ev("Atlas.S.enlarged") == 0 and ev("Atlas.VP.filter(v => !v.root.hidden).length") == 1)
        pg.mouse.dblclick(640, 400); pg.wait_for_timeout(300); check('double click returns to the layout', ev("Atlas.S.enlarged") == -1); ready()
        prevented = ev("""() => { const e = new MouseEvent('contextmenu', {bubbles: true, cancelable: true}); document.querySelector('.vp[data-i="0"] canvas').dispatchEvent(e); const f = new MouseEvent('contextmenu', {bubbles: true, cancelable: true}); Atlas.T3.canvas.dispatchEvent(f); return [e.defaultPrevented, f.defaultPrevented]; }""")
        check('context menu is switched off on images and 3D', prevented == [True, True])
        # labels
        pg.click('[data-labels="fill"]'); pg.wait_for_timeout(300); shot('04_labels_filled')
        check('filled labels with opacity slider', ev("Atlas.S.labels") == 'fill' and not ev("document.getElementById('opacity').disabled"))
        pg.click('[data-labels="line"]'); pg.wait_for_timeout(200); check('outline labels', ev("Atlas.S.labels") == 'line' and ev("document.getElementById('opacity').disabled"))
        pg.click('[data-labels="off"]')
        # structures list
        pg.click('.tab[data-tab="list"]'); pg.fill('#search', 'pollicis longus'); pg.wait_for_timeout(200)
        items = ev("[...document.querySelectorAll('#groups .item .nm')].map(e => e.textContent)")
        check('searchable list of structures', 0 < len(items) < 8 and any('Flexor pollicis longus tendon' == t for t in items), items)
        pg.fill('#search', ''); pg.wait_for_timeout(150); ng = ev("document.querySelectorAll('#groups .grp').length"); ni = ev("document.querySelectorAll('#groups .item').length")
        pg.click('#groups [data-g="muscle"]'); pg.wait_for_timeout(200)
        hidden = ev("Atlas.T3.objs.filter(o => o.userData.group === 'muscle').every(o => !o.visible)")
        check('list by group with show and hide for 3D', ng >= 10 and ni > 95 and hidden, '%d groups, %d structures' % (ng, ni))
        pg.click('#all3d')
        pg.click('#groups .item[data-n="hamate"]'); pg.wait_for_timeout(300)
        check('choosing a structure in the list goes to a slice that holds it', ev("Atlas.S.sel") == 'hamate' and ev("Atlas.S.cur.area('hamate', Atlas.S.n)") > 0)
        # 3D click
        ev("Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform); Atlas.select(null)")
        tb = ev("""() => { const A = Atlas, T = A.T3, C = A.S.cur, o = T.objs.find(o => o.userData.sname === 'metacarpal 3'); o.geometry.computeBoundingBox(); const c = new THREE.Vector3(); o.geometry.boundingBox.getCenter(c);
            const n = C.fromScene([c.x, c.y, c.z])[2]; c.project(T.cam); const r = T.canvas.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height, n]; }""")
        ev("Atlas.T3.view('dorsal')"); pg.wait_for_timeout(200)
        tb = ev("""() => { const A = Atlas, T = A.T3, C = A.S.cur, o = T.objs.find(o => o.userData.sname === 'metacarpal 3'); const c = new THREE.Vector3(); o.geometry.boundingBox.getCenter(c);
            const n = C.fromScene([c.x, c.y, c.z])[2]; c.project(T.cam); const r = T.canvas.getBoundingClientRect(); return [r.left + (c.x + 1) / 2 * r.width, r.top + (1 - c.y) / 2 * r.height, n]; }""")
        pg.mouse.move(tb[0], tb[1]); pg.wait_for_timeout(200); tip3 = pg.inner_text('#tip')
        pg.mouse.click(tb[0], tb[1]); pg.wait_for_timeout(400)
        r3 = ev("({sel: Atlas.S.sel, n: Atlas.S.n, planeZ: Atlas.S.cur.fromScene(Array.from(Atlas.T3.plane.frame.geometry.attributes.position.array.slice(0, 3)))[2]})")
        check('3D: pointing names, click selects and brings the slices to that level', r3['sel'] is not None and tip3 != '' and abs(r3['n'] - ev("Atlas.S.cur.meta.landmarks.pisiform")) > 2, {'tip': tip3, **r3})
        check('3D: the plane of the slice follows the slice', abs(r3['planeZ'] - r3['n']) < 0.01)
        shot('05_3d_click'); ev("Atlas.T3.view('palmar'); Atlas.select(null); Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform)")
        # chart
        pg.click('.tab[data-tab="nerve"]'); pg.wait_for_timeout(300); cb = pg.locator('#chart').bounding_box()
        pg.mouse.click(cb['x'] + cb['width'] * 0.25, cb['y'] + 60); pg.wait_for_timeout(250); n1 = ev("Atlas.S.n")
        pg.mouse.click(cb['x'] + cb['width'] * 0.85, cb['y'] + 60); pg.wait_for_timeout(250); n2 = ev("Atlas.S.n")
        check('chart of area, flattening, FA and MD: a click goes to that level', n1 < n2 and 'Cross-sectional area' in pg.inner_text('#levelvals'), [n1, n2])
        ev("Atlas.setSlice(Atlas.S.cur.meta.landmarks.hamate)"); pg.wait_for_timeout(250); shot('06_nerve_chart')
        pg.click('.tab[data-tab="structure"]')

    if want('workstation'):
        ev("Atlas.setLabels('off'); Atlas.select(null); Atlas.S.vps = ['T1', 'T2FS', 'PD', 'STIR', 'PSIF', 'map']; Atlas.setLayout('2x2'); Atlas.setActive(0); Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform)"); ready()
        ov = ev("({pos: Atlas.posText(Atlas.S.cur, Atlas.S.n), ex: Atlas.examText(Atlas.S.cur, 1), short: Atlas.examText(Atlas.S.cur, 2), tl: Atlas.VP[1].sel.selectedOptions[0].textContent})")
        ink = ev("""() => { const v = Atlas.VP[1], g = v.cv.getContext('2d'), d = Math.min(devicePixelRatio || 1, 2), W = v.w, H = v.h;
            const box = (x0, y0, x1, y1) => { const p = g.getImageData(x0 * d, y0 * d, (x1 - x0) * d, (y1 - y0) * d).data; let n = 0; for (let i = 0; i < p.length; i += 4) if (p[i] > 200 && p[i + 1] > 200) n++; return n; };
            return [box(W - 130, 0, W, 26), box(0, H - 38, 120, H), box(W - 110, H - 38, W, H)]; }""")
        check('overlay: series at the top left, examination, image number with position, W/L and zoom in the corners', ov['pos'] == '+0.0 mm, pisiform' and ov['ex'] == 'Patient 1, right wrist, exam 1' and ov['short'] == 'Pt 1 \u00b7 R \u00b7 ex 1' and ov['tl'] == 'T2-FS-TSE' and all(k > 15 for k in ink), {**ov, 'ink': ink})
        frame = ev("getComputedStyle(document.querySelector('.vp.active'), '::after').borderTopColor")
        check('the active viewport has a thin coloured frame', frame not in ('rgba(0, 0, 0, 0)', 'transparent'), frame)
        box = lambda i: pg.locator('.vp[data-i="%d"]' % i).bounding_box()
        # sync off: one viewport scrolls and zooms alone; sync on again: all follow the active one
        pg.click('#b-sync'); b1 = box(1); pg.mouse.move(b1['x'] + b1['width'] / 2, b1['y'] + b1['height'] / 2); pg.mouse.wheel(0, 120); pg.wait_for_timeout(150); pg.mouse.wheel(0, 120); pg.wait_for_timeout(150)
        pg.keyboard.down('Control'); pg.mouse.wheel(0, -240); pg.keyboard.up('Control'); pg.wait_for_timeout(150)
        off = ev("({n: [0, 1, 2, 3].map(i => Atlas.vpSlice(i)), z: [0, 1, 2, 3].map(i => +Atlas.viewOf(i).z.toFixed(2)), sync: Atlas.S.sync})")
        pg.click('#b-sync'); pg.wait_for_timeout(150)
        on = ev("({n: [0, 1, 2, 3].map(i => Atlas.vpSlice(i)), z: [0, 1, 2, 3].map(i => +Atlas.viewOf(i).z.toFixed(2)), sync: Atlas.S.sync, pressed: document.getElementById('b-sync').getAttribute('aria-pressed')})")
        check('Sync off: each viewport scrolls and zooms on its own; Sync on: all linked again', not off['sync'] and off['n'][1] == off['n'][0] + 2 and off['n'][0] == off['n'][2] and off['z'][1] > 1.2 and off['z'][0] == 1 and on['sync'] and len(set(on['n'])) == 1 and len(set(on['z'])) == 1 and on['pressed'] == 'true', [off, on])
        # window and level: right drag and ctrl drag window whatever the tool; sliders, presets and invert act on the active viewport's sequence
        pg.click('[data-tool="pan"]'); b1 = box(1); cx, cy = b1['x'] + b1['width'] / 2, b1['y'] + b1['height'] / 2
        pg.mouse.move(cx, cy); pg.mouse.down(button='right'); pg.mouse.move(cx + 50, cy - 30, steps=4); pg.mouse.up(button='right')
        b2 = box(2); cx, cy = b2['x'] + b2['width'] / 2, b2['y'] + b2['height'] / 2
        pg.mouse.move(cx, cy); pg.keyboard.down('Control'); pg.mouse.down(); pg.mouse.move(cx - 40, cy + 30, steps=4); pg.mouse.up(); pg.keyboard.up('Control')
        w = ev("({T2FS: Atlas.wl('T2FS'), PD: Atlas.wl('PD'), T1: Atlas.wl('T1'), view: Atlas.S.view, active: Atlas.S.active})")
        check('W/L: right drag and Ctrl + drag change window (horizontal) and level (vertical) with any tool', w['T2FS']['w'] > 255 and w['T2FS']['c'] < 127.5 and w['PD']['w'] < 255 and w['PD']['c'] > 127.5 and w['T1']['w'] == 255 and w['view']['dx'] == 0 and w['active'] == 2, w)
        pg.locator('#bright').fill('30'); pg.locator('#contrast').fill('50'); pd = ev("Atlas.wl('PD')")
        pg.click('[data-wl="narrow"]'); nar = ev("Atlas.wl('PD')"); pg.click('[data-wl="wide"]'); wid = ev("Atlas.wl('PD')")
        mean = "(() => { const v = Atlas.VP[2], g = v.cv.getContext('2d'), d = Math.min(devicePixelRatio || 1, 2), p = g.getImageData(v.w * 0.3 * d, v.h * 0.3 * d, v.w * 0.4 * d, v.h * 0.4 * d).data; let s = 0; for (let i = 0; i < p.length; i += 4) s += p[i]; return s / (p.length / 4); })()"
        pg.click('[data-wl="default"]'); pg.wait_for_timeout(250); m0 = ev(mean); pg.click('#b-invert'); pg.wait_for_timeout(250); m1 = ev(mean); inv = ev("Atlas.wl('PD').inv"); pg.click('#b-invert')
        check('W/L: Brightness and Contrast sliders, presets Default, Narrow, Wide, and Invert', abs(pd['c'] - (127.5 - 30 * 1.275)) < 0.01 and abs(pd['w'] - 127.5) < 0.01 and (nar['w'], nar['c']) == (140, 90) and (wid['w'], wid['c']) == (360, 140) and inv and m1 > m0 + 60,
              {'sliders': pd, 'narrow': nar, 'wide': wid, 'mean before and after invert': [round(m0), round(m1)]})
        pg.click('[data-tool="window"]')
        # distance: two clicks on a slice, the length in mm
        pg.click('[data-tool="measure"]'); b0 = box(0); X = ev("(() => { const v = Atlas.VP[0], X = v.xf(Atlas.S.cur); return [X.ox, X.oy, X.s]; })()")
        p1 = (100.0, 120.0); p2 = (160.0, 150.0)
        for q in (p1, p2):
            pg.mouse.click(b0['x'] + X[0] + q[0] * X[2], b0['y'] + X[1] + q[1] * X[2]); pg.wait_for_timeout(120)
        ms = ev("Atlas.S.rulers.map(r => +Atlas.rulerLength(Atlas.S.cur, r).toFixed(2))"); want_mm = ((p2[0] - p1[0]) ** 2 + (p2[1] - p1[1]) ** 2) ** 0.5 * ev("Atlas.S.cur.meta.grid.vx")
        check('Measure: two clicks give the distance in mm', len(ms) == 1 and abs(ms[0] - want_mm) < 0.1, [ms, round(want_mm, 2)])
        shot('15_sync_wl_measure'); pg.keyboard.press('r'); pg.click('[data-tool="window"]')
        check('Reset removes the measurements', ev("Atlas.S.rulers.length") == 0)
        # cine
        n1 = ev("Atlas.S.n"); pg.click('#b-cine'); pg.wait_for_timeout(1000); n2 = ev("Atlas.S.n"); pg.click('#b-cine'); pg.wait_for_timeout(400); n3 = ev("Atlas.S.n"); pg.wait_for_timeout(500); n4 = ev("Atlas.S.n")
        check('Cine plays through the slices and stops', n2 != n1 and n3 == n4 and not ev("Atlas.S.cine"), [n1, n2, n3, n4])
        ev("Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform)")
        # smooth labels
        sm = ev("""() => { const A = Atlas, C = A.S.cur, g = document.createElement('canvas').getContext('2d'), w = C.t.w; let lost = 0, total = 0, structs = 0, moved = [], miss = [], slices = 0;
            for (let n = 0; n < C.nz; n += 3) { const I = C.sliceInfo(n); if (!I) continue; slices++; const loops = A.contours(I.ids, w, C.t.h), kept = A.despeckle(I.ids, w, C.t.h);
              for (const s of I.items) { structs++;
                for (let y = s.y0; y <= s.y1; y++) for (let x = s.x0; x <= s.x1; x++) if (I.ids[y * w + x] === s.id && kept[y * w + x] === s.id) { total++; if (!g.isPointInPath(s.path, x + 0.5, y + 0.5, 'evenodd')) lost++; }
                if (C.idAt(n, s.ax, s.ay) !== s.id) miss.push(s.name);
                /* not shifted: the area is kept, and every point of the outline lies within one pixel of the structure's own pixel centres */
                let a = 0, far = 0; const own = (x, y) => x >= 0 && y >= 0 && x < w && y < C.t.h && kept[y * w + x] === s.id;
                for (const L of loops.get(s.id)) { const p = L.p, k = L.hard.length; for (let i = 0; i < k; i++) { const j = (i + 1) % k; a += p[2 * i] * p[2 * j + 1] - p[2 * j] * p[2 * i + 1];
                  const x0 = Math.floor(p[2 * i] - 0.5), y0 = Math.floor(p[2 * i + 1] - 0.5); if (!(own(x0, y0) || own(x0 + 1, y0) || own(x0, y0 + 1) || own(x0 + 1, y0 + 1))) far++; } }
                const area = Math.abs(a / 2); if ((s.n >= 60 && Math.abs(area - s.n) / s.n > 0.15) || far) moved.push([s.name, n, +(area / s.n).toFixed(2), far]); } }
            return {slices, structs, total, lost, miss: miss.slice(0, 5), nmiss: miss.length, moved: moved.slice(0, 5), nmoved: moved.length}; }""")
        check('smooth labels: every pixel centre of every structure stays inside its smooth outline (no structure lost)', sm['lost'] == 0 and sm['total'] > 10000, sm)
        check('smooth labels: not shifted (area kept, outline within one pixel of its pixels), the name under the pointer is the structure drawn there', sm['nmoved'] == 0 and sm['nmiss'] == 0, sm)
        pg.click('[data-labels="line"]'); ev("Atlas.setLayout('1x2'); Atlas.S.view = {z: 2.6, dx: -10, dy: 0}; Atlas.redraw()"); pg.wait_for_timeout(500); shot('16_smooth_outlines_zoom')
        pg.click('[data-labels="off"]'); ev("Atlas.resetView(); Atlas.setLayout('2x2')"); ready()

    if want('demand'):
        ev("Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform)"); pg.click('[data-mode="demand"]'); pg.wait_for_timeout(300)
        pt = anchor('pisiform'); pg.mouse.move(pt[0], pt[1]); pg.wait_for_timeout(120); early = pg.inner_text('#tip'); pg.wait_for_timeout(500); late = pg.inner_text('#tip')
        check('labels on demand: nothing shown, the name comes after holding still', ev("Atlas.S.labels") == 'off' and ev("Atlas.S.revealed.size") == 0 and early == '' and late == 'Pisiform', [early, late])
        pg.mouse.click(pt[0], pt[1]); pg.wait_for_timeout(300)
        check('labels on demand: a click reveals the structure', ev("[...Atlas.S.revealed]") == ['pisiform'] and '1 revealed' in pg.inner_text('#teach'))
        shot('07_labels_on_demand'); pg.click('[data-mode="explore"]')

    if want('test'):
        pg.click('[data-mode="test"]'); pg.wait_for_function("Atlas.S.quiz && Atlas.S.quiz.q", timeout=60000); pg.wait_for_timeout(300)
        ev("document.getElementById('q-kind').value = 'name'; document.getElementById('q-kind').onchange({target: document.getElementById('q-kind')})"); pg.wait_for_timeout(300)
        q = ev("Atlas.S.quiz.q"); fair = ev("Atlas.S.cur.area(Atlas.S.quiz.q.name, Atlas.S.n)")
        check('test (a): a structure is outlined and four names are offered', q['type'] == 'name' and len(q['options']) == 4 and q['name'] in q['options'] and fair >= 2.5 and ev("Atlas.secret()"), {'area mm2': round(fair, 1)})
        check('test: labels, names and the map are hidden while the question is open', ev("Atlas.S.sel") is None and 'Hidden' in pg.inner_text('#p-structure'))
        shot('08_test_name_it')
        pg.click('.q-opts .btn[data-n="%s"]' % q['name']); pg.wait_for_timeout(300)
        s1 = ev("({r: Atlas.S.quiz.right, t: Atlas.S.quiz.total, sel: Atlas.S.sel, hl: Atlas.T3.built ? Atlas.T3.hl.children.length : -1})")
        check('test (a): immediate feedback, structure revealed, score kept', s1['r'] == 1 and s1['t'] == 1 and s1['sel'] == q['name'] and 'Correct' in pg.inner_text('#teach'), s1)
        pg.keyboard.press('Space'); pg.wait_for_timeout(300); q2 = ev("Atlas.S.quiz.q")
        wrong = [o for o in q2['options'] if o != q2['name']][0]; pg.click('.q-opts .btn[data-n="%s"]' % wrong); pg.wait_for_timeout(250)
        check('test (a): a wrong answer is corrected', ev("Atlas.S.quiz.right") == 1 and ev("Atlas.S.quiz.total") == 2 and 'Not quite' in pg.inner_text('#teach'))
        ev("document.getElementById('q-kind').value = 'find'; document.getElementById('q-kind').onchange({target: document.getElementById('q-kind')})"); pg.wait_for_timeout(400)
        q3 = ev("Atlas.S.quiz.q"); pt = anchor(q3['name']); txt = pg.inner_text('#teach')
        pg.mouse.click(pt[0], pt[1]); pg.wait_for_timeout(300)
        check('test (b): the atlas names a structure and the reader clicks it', q3['type'] == 'find' and 'Click on' in txt and ev("Atlas.S.quiz.q.correct") and ev("Atlas.S.quiz.right") == 2, q3['name'])
        shot('09_test_find_it')
        pg.click('#q-next'); pg.wait_for_timeout(300); box = pg.locator('.vp[data-i="0"]').bounding_box(); pg.mouse.click(box['x'] + 12, box['y'] + box['height'] - 30); pg.wait_for_timeout(250)
        check('test (b): a wrong click is corrected and the structure revealed', ev("Atlas.S.quiz.q.answered && !Atlas.S.quiz.q.correct") and ev("Atlas.S.sel") == ev("Atlas.S.quiz.q.name"))
        scopes = ev("Atlas.S.content.scopes.map(s => [s.name, Atlas.quiz.scopeNames(Atlas.S.cur, s.id).length])"); check('test: six scopes', len(scopes) == 6 and all(s[1] >= 4 for s in scopes), scopes)
        check('test: the score is not stored', ev("Object.keys(localStorage).length + Object.keys(sessionStorage).length + document.cookie.length") == 0)
        pg.click('#q-end')

    if want('tours'):
        tours = ev("Atlas.S.content.tours.map(t => [t.id, t.steps.length])"); n = 0
        for tid, steps in tours:
            pg.click('[data-mode="tour"]'); pg.click('[data-t="%s"]' % tid); bad = []
            for i in range(steps):
                pg.wait_for_function("Atlas.S.tour && Atlas.S.tour.i === %d" % i, timeout=120000); ready()
                t = pg.inner_text('#t-text'); stt = ev("({n: Atlas.S.n, layout: Atlas.S.layout, sel: Atlas.S.sel, vis: Atlas.visibleVps().map(i => Atlas.S.vps[i])})")
                if '{' in t or 'not measured' in t or len(t) < 80: bad.append((i, t[:80]))
                if tid == 'big5' and i == 3:
                    n += 1; shot('10_tour_big5_thenar_motor_branch')
                if i < steps - 1: pg.click('#t-next')
            check('tour "%s": %d steps from first to last' % (tid, steps), not bad and ev("Atlas.S.cur.meta.article && Atlas.S.cur.meta.article.patient") == 1, bad or stt)
            pg.click('#t-end')

    if want('cases'):
        pg.click('[data-layout="2x2"]'); ev("Atlas.S.vps = ['T1', 'T2FS', 'map', '3d', 'PD', 'STIR']; Atlas.setLabels('off')")
        for cid in ('p3-l-e1', 'p8-r-e1', 'p2-r-e2'):
            ev("Atlas.openCase('%s')" % cid); pg.wait_for_function("Atlas.S.cur && Atlas.S.cur.id === '%s'" % cid, timeout=60000); ready()
            c = ev("({label: Atlas.S.cur.meta.label, mir: Atlas.S.cur.meta.mirrored, seq: Atlas.S.cur.meta.sequences.length, objs: Atlas.T3.objs.length, items: Atlas.S.cur.sliceInfo(Atlas.S.n).items.length, art: Atlas.S.cur.meta.article})")
            check('case ' + cid, c['objs'] > 80 and c['items'] > 25, c)
            if cid == 'p3-l-e1': shot('11_case_left_wrist')
        pg.click('#casebtn'); pg.wait_for_timeout(200); txt = pg.inner_text('#p-cases').lower()
        check('case list: patients, side, examination, months, article figures', all(t in txt for t in ('patient 1', 'patient 8', 'right wrist, examination 1', 'months later', 'figures 1 to 3', 'figure 4a')) and 'control' not in txt)
        pg.click('[data-cmp]'); pg.wait_for_function("Atlas.S.cmp && Atlas.S.cmp.lab", timeout=60000); ready(False); pg.wait_for_timeout(500)
        check('two examinations of one wrist side by side at the same level', ev("Atlas.S.cmp.meta.patient === Atlas.S.cur.meta.patient && Atlas.S.cmp.mm(Atlas.sliceOf(Atlas.S.cmp)) === Atlas.S.cur.mm(Atlas.S.n)"))
        shot('12_compare_examinations'); pg.click('#c-end'); ev("Atlas.openCase('p1-r-e1')"); pg.wait_for_function("Atlas.S.cur.id === 'p1-r-e1'"); ready()

    if want('reference'):
        pages = ev("Atlas.S.content.reference.map(p => p.id)"); short = []
        for pid in pages:
            ev("Atlas.reference('%s')" % pid); pg.wait_for_timeout(120)
            if len(pg.inner_text('#modalbody article')) < 150: short.append(pid)
        check('reference pages: %s' % ', '.join(pages), not short and len(pages) == 9, short)
        ev("Atlas.reference('methods')"); t = pg.inner_text('#modalbody article')
        check('limits page: counts from the data, no healthy wrist, not for diagnosis', all(x in t for x in ('18 MR neurography examinations of 10 wrists of 8 patients', 'no examination of a healthy wrist', 'must not be used for diagnosis')))
        pg.click('#modalclose'); pg.keyboard.press('?'); pg.wait_for_timeout(150)
        check('help panel lists the keyboard shortcuts', 'keyboard' in pg.inner_text('#modalbody').lower() and 'page up' in pg.inner_text('#modalbody').lower()); pg.keyboard.press('Escape')

    if want('look'):
        look = ev("""() => { const bad = [], fam = new Set(); for (const e of document.querySelectorAll('body *')) { const s = getComputedStyle(e); if (s.fontStyle !== 'normal') bad.push(e.tagName); fam.add(s.fontFamily.split(',')[0].replace(/"/g, '').trim()); }
            return {italic: bad, families: [...fam], downloads: document.querySelectorAll('a[download], [id*=download], [id*=export]').length, links: [...document.querySelectorAll('a[href]')].map(a => a.href)}; }""")
        check('Arial everywhere, no italics, no download or export controls', look['italic'] == [] and look['families'] == ['Arial'] and look['downloads'] == 0, look)
        outside = sorted(set(u for u in reqs if not u.startswith('http://localhost:%s/' % a.port) and not u.startswith('blob:') and not u.startswith('data:')))
        check('no network request except to its own files', not outside, outside[:5]); check('data files requested are packed (.bin)', not [u for u in reqs if '/data/' in u and not u.endswith('.bin')])
        pg.set_viewport_size({'width': 820, 'height': 900}); pg.wait_for_timeout(600); ready()
        nar = ev("({side: document.getElementById('side').getBoundingClientRect().top > 300, vp: Atlas.VP[0].root.clientWidth, over: document.documentElement.scrollWidth > window.innerWidth})")
        check('narrow window: the panel moves below the images', nar['side'] and nar['vp'] > 250 and not nar['over'], nar); shot('14_narrow_window')
        pg.set_viewport_size({'width': 1024, 'height': 768}); pg.wait_for_timeout(500); ready()
        t = ev("({w: Atlas.VP[0].root.clientWidth, h: Atlas.VP[0].root.clientHeight, over: document.documentElement.scrollWidth > window.innerWidth || document.documentElement.scrollHeight > window.innerHeight})")
        check('tablet size 1024 x 768', t['w'] > 250 and t['h'] > 200 and not t['over'], t)
    if want('touch'):
        tp = b.new_context(viewport={'width': 1024, 'height': 768}, has_touch=True, bypass_csp=True).new_page(); tp.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)))
        tp.goto(URL + '?quiet#p1-r-e1'); tp.wait_for_function("window.Atlas && Atlas.S.cur && Atlas.S.cur.lab && Atlas.S.cur.sliceInfo(Atlas.S.n) && Atlas.S.cur.img.T1", timeout=120000); tp.wait_for_timeout(500)
        pt = tp.evaluate("(() => { const A = Atlas, v = A.VP[0], C = A.S.cur, s = C.sliceInfo(A.S.n).byName['capitate'], X = v.xf(C), r = v.root.getBoundingClientRect(); return [r.left + X.ox + s.ax * X.s, r.top + X.oy + s.ay * X.s]; })()")
        tp.touchscreen.tap(pt[0], pt[1]); tp.wait_for_timeout(400)
        check('tablet: a tap selects a structure', tp.evaluate("Atlas.S.sel") == 'capitate', tp.evaluate("Atlas.S.sel")); tp.close()
    if want('phone'):
        ph = b.new_context(viewport={'width': 390, 'height': 844}, has_touch=True, is_mobile=True, device_scale_factor=2, bypass_csp=True).new_page()
        ph.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e))); ph.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
        pe = ph.evaluate
        ph.goto(URL + '?quiet#p1-r-e1'); ph.wait_for_function("window.Atlas && Atlas.S.cur && Atlas.S.cur.lab && Atlas.S.cur.sliceInfo(Atlas.S.n) && ['T1', 'T2FS', 'PD', 'STIR'].every(k => Atlas.S.cur.img[k])", timeout=180000); ph.wait_for_timeout(600)
        lay = pe("""() => { const vis = (e) => e.offsetParent !== null, tb = [...document.querySelectorAll('#toolbar > *')].filter(vis).map(e => e.getBoundingClientRect());
            return {compact: document.body.classList.contains('compact'), rows: Math.max(...tb.map(r => r.top)) - Math.min(...tb.map(r => r.top)) < 8 ? 1 : 2, right: Math.max(...tb.map(r => r.right)), ox: document.documentElement.scrollWidth > innerWidth, oy: document.documentElement.scrollHeight > innerHeight,
              bars: Math.round(document.getElementById('bars').getBoundingClientRect().height), vps: Atlas.visibleVps().map(i => [Atlas.S.vps[i], Atlas.VP[i].root.clientWidth, Atlas.VP[i].root.clientHeight]), drawer: !document.body.classList.contains('noside'), tool: Atlas.S.tool}; }""")
        check('phone: toolbar in one compact row, nothing scrolls sideways, four sequences in 2 x 2 fill the screen, panel closed', lay['compact'] and lay['rows'] == 1 and lay['right'] <= 390 and not lay['ox'] and not lay['oy'] and lay['bars'] < 100
              and [v[0] for v in lay['vps']] == ['T1', 'T2FS', 'PD', 'STIR'] and all(v[1] >= 350 and v[2] >= 140 for v in lay['vps']) and not lay['drawer'] and lay['tool'] == 'scroll', lay)
        shot('17_phone_start', ph)
        tdrag = """([i, dx, dy]) => { const r = Atlas.VP[i].root, b = r.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2, o = (t, k) => new PointerEvent(t, {bubbles: true, pointerId: 7, pointerType: 'touch', isPrimary: true, button: 0, buttons: t === 'pointerup' ? 0 : 1, clientX: x + dx * k, clientY: y + dy * k});
            r.dispatchEvent(o('pointerdown', 0)); for (let k = 1; k <= 8; k++) r.dispatchEvent(o('pointermove', k / 8)); r.dispatchEvent(o('pointerup', 1)); }"""
        n0 = pe("Atlas.S.n"); pe(tdrag, [0, 0, 70]); n1 = pe("Atlas.S.n")
        check('phone: one-finger drag scrolls through the slices', n1 > n0, [n0, n1])
        ph.tap('[data-tool="window"]'); ph.wait_for_timeout(200); strip = pe("document.getElementById('wlbar').getBoundingClientRect().height")
        pe(tdrag, [0, 60, 0]); w0 = pe("Atlas.wl('T1')"); ph.locator('#bright').fill('20'); w1 = pe("Atlas.wl('T1')")
        check('phone: W/L tool with Brightness and Contrast sliders and presets below the images; a drag changes the window', strip > 40 and w0['w'] > 255 and w0['c'] == 127.5 and abs(w1['c'] - (127.5 - 20 * 1.275)) < 0.01 and pe("Atlas.S.n") == n1, [strip, w0, w1])
        shot('18_phone_wl', ph); ph.tap('[data-wl="default"]'); ph.tap('[data-tool="scroll"]'); ph.wait_for_timeout(200)
        mk = pe("[...document.querySelectorAll('#marks button')].map(b => { const r = b.getBoundingClientRect(); return [b.textContent, r.left, r.right, r.top, r.bottom]; })")
        clash = [(p[0], q[0]) for i, p in enumerate(mk) for q in mk[i + 1:] if p[1] < q[2] and q[1] < p[2] and p[3] < q[4] and q[3] < p[4]]
        check('phone: landmark names under the slider do not overlap', len(mk) >= 3 and not clash, mk)
        pe("Atlas.setSlice(Atlas.S.cur.meta.landmarks.pisiform)"); ph.wait_for_timeout(300)
        pt = pe("(() => { const v = Atlas.VP[0], C = Atlas.S.cur, s = C.sliceInfo(Atlas.S.n).byName['capitate'], X = v.xf(C), r = v.root.getBoundingClientRect(); return [r.left + X.ox + s.ax * X.s, r.top + X.oy + s.ay * X.s]; })()")
        ph.touchscreen.tap(pt[0], pt[1]); ph.wait_for_timeout(500)
        d0 = pe("({sel: Atlas.S.sel, btn: document.getElementById('b-drawer').textContent, open: !document.body.classList.contains('noside')})")
        ph.tap('#b-drawer'); ph.wait_for_timeout(300); d1 = pe("({open: !document.body.classList.contains('noside'), h: document.getElementById('side').getBoundingClientRect().height, text: document.getElementById('p-structure').innerText.slice(0, 40), grid: document.getElementById('grid').getBoundingClientRect().height})")
        shot('19_phone_drawer', ph); ph.tap('#b-sideclose'); ph.wait_for_timeout(300); d2 = pe("!document.body.classList.contains('noside')")
        check('phone: a tap names a structure; the panel is a drawer that slides up and closes', d0['sel'] == 'capitate' and d0['btn'] == 'Capitate' and not d0['open'] and d1['open'] and d1['h'] > 250 and d1['grid'] > 250 and 'Capitate' in d1['text'] and not d2, [d0, d1, d2])
        ph.tap('#b-more'); ph.wait_for_timeout(200)
        more = pe("(() => { const m = document.getElementById('more'), r = m.getBoundingClientRect(); return {open: !m.hidden, inside: ['casebtn', 'modes', 't-measure', 'b-reset', 'labelmodes', 'b-side', 'b-ref', 'b-help'].filter(id => m.contains(document.getElementById(id))), fits: r.right <= innerWidth && r.bottom <= innerHeight}; })()")
        ph.tap('#b-help'); ph.wait_for_timeout(300); hp = pe("({open: !document.getElementById('modal').hidden, key: document.getElementById('modalbody').innerText.indexOf('P, D, R, U') >= 0})"); ph.tap('#modalclose')
        check('phone: a More menu holds the rest: examination, ways of working, measure, reset, labels, panel, reference, help', more['open'] and len(more['inside']) == 8 and more['fits'] and hp['open'] and hp['key'], [more, hp])
        pe("Atlas.setActive(3)"); ph.tap('.ser[data-kind="3d"]'); ph.wait_for_function("Atlas.T3.built === Atlas.S.cur", timeout=180000); ph.wait_for_timeout(600)
        r3 = pe("""(() => { const v = Atlas.VP[3], items = [v.kindw, ...v.extra.children].map(e => e.getBoundingClientRect()), box = v.root.getBoundingClientRect();
            return {spread: Math.max(...items.map(r => r.top)) - Math.min(...items.map(r => r.top)), right: Math.max(...items.map(r => r.right)) <= box.right + 0.5, caption: getComputedStyle(v.note).display, canvas: Atlas.T3.canvas.clientHeight}; })()""")
        check('phone: 3D viewport with its controls in one row, the caption hidden, the model in view', r3['spread'] < 8 and r3['right'] and r3['caption'] == 'none' and r3['canvas'] > 120, r3)     # (four rows on an upright phone since 2026-11-20: a shorter 3D viewport; double tap enlarges it)
        shot('20_phone_3d', ph)
        b0 = ph.locator('.vp[data-i="0"]').bounding_box(); x, y = b0['x'] + 30, b0['y'] + b0['height'] - 60
        ph.touchscreen.tap(x, y); ph.touchscreen.tap(x, y); ph.wait_for_timeout(400); e1 = pe("Atlas.S.enlarged")
        ph.touchscreen.tap(x, y); ph.touchscreen.tap(x, y); ph.wait_for_timeout(400); e2 = pe("Atlas.S.enlarged")
        check('phone: double tap enlarges a viewport, and returns', e1 == 0 and e2 == -1, [e1, e2])
        ph.set_viewport_size({'width': 844, 'height': 390}); ph.wait_for_timeout(900)
        ls = pe("""() => { const tb = document.getElementById('toolbar').getBoundingClientRect(), sb = document.getElementById('seriesbar').getBoundingClientRect();
            return {one: Math.abs(tb.top - sb.top) < 2, ox: document.documentElement.scrollWidth > innerWidth, oy: document.documentElement.scrollHeight > innerHeight, vps: Atlas.visibleVps().map(i => [Atlas.VP[i].root.clientWidth, Atlas.VP[i].root.clientHeight])}; }""")
        check('phone in landscape: toolbar and series bar in one row, nothing scrolls, four viewports', ls['one'] and not ls['ox'] and not ls['oy'] and len(ls['vps']) == 4 and all(v[0] > 300 and v[1] > 100 for v in ls['vps']), ls)
        shot('21_phone_landscape', ph)
        ph.close()
    real = [e for e in errs if 'favicon' not in e]
    check('no console errors', not real, real[:6])
    b.close()
bad = [n for n, ok in results if not ok]
print('\n%d checks, %d failed%s' % (len(results), len(bad), (': ' + '; '.join(bad)) if bad else ''))
sys.exit(1 if bad else 0)
