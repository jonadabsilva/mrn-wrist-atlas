#!/usr/bin/env python3
"""Bring the edits of a QA review (a file exported from the atlas opened with ?qa) into the source data, then rebuild.

    python3 tools/qa_import.py EDITS.json SOURCE [--master DIR] [--dry-run]

EDITS.json  the file the reviewer exported (format mrn-wrist-atlas-qa, version 1)
SOURCE      the folder build_public.py reads (index.json and one folder per examination)
--master    folder with the 3D label maps (<code>_master.npy, 0.5 mm) and their grids (<code>_iso_affine.npy, voxel to scanner mm):
            coronal and sagittal edits, and axial edits made on all sequences, are also written into the 3D map (the slab of the slice:
            +-0.5 mm for the reformats, +-1.25 mm for the axial slices), so that the 3D surfaces can be rebuilt with them
--dry-run   report what would change, write nothing

What it does, per examination (public names are turned back into internal codes with tools/private_case_map.json):
  axial edit on one sequence      -> labels_<SEQ>.png (fine grid, factor 2)
  axial edit on all sequences     -> every labels_<SEQ>.png, and labels.png (the pixel that holds the centre of the fine pixel)
  coronal or sagittal edit        -> cor_labels.png or sag_labels.png (and the 3D map with --master)
  slice statuses and notes        -> qa_review.json beside the data (not published)
  audit trail                     -> qa_log.json beside the data: file, reviewer, dates, pixels per map, and whether the median nerve of the
                                     T2-FS-TSE map changed (the areas of the article are read on it: re-measure the levels if so)
An edit sets a pixel to a structure (or to none); importing the same file twice gives the same result. Keep every imported file: after any
automatic rebuild of the label maps, import them again, oldest first, so that the reviewer's corrections stay on top.
"""
import argparse, base64, datetime, io, json, os, shutil, sys
import numpy as np
from PIL import Image

HERE = os.path.dirname(os.path.abspath(__file__))
SEQS = ['T1', 'T2FS', 'PD', 'STIR', 'PSIF']
NERVE = 50


def die(m):
    sys.exit('qa_import: ' + m)


def runs(r):
    for j in range(0, len(r), 2):
        yield from range(r[j], r[j] + r[j + 1])


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('edits'); ap.add_argument('source'); ap.add_argument('--master'); ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    d = json.load(open(a.edits))
    if d.get('format') != 'mrn-wrist-atlas-qa' or d.get('version') != 1:
        die('not a QA file of the atlas (format mrn-wrist-atlas-qa, version 1)')
    cmap = json.load(open(os.path.join(HERE, 'private_case_map.json')))['cases']
    code = {v['public_id']: k for k, v in cmap.items()}
    by_case = {}
    for e in d.get('edits', []):
        if e['case'] not in code:
            die('examination %r is not in tools/private_case_map.json (built from another source?)' % e['case'])
        by_case.setdefault(code[e['case']], []).append(e)
    stamp = datetime.datetime.now().isoformat(timespec='seconds'); summary = {}
    for w, edits in sorted(by_case.items()):
        P = os.path.join(a.source, w); M = json.load(open(os.path.join(P, 'meta.json'))); t = M['tile']; C = t['cols']
        names = {int(k) for k in M['labels']['names']}
        imgs = {}

        def img(name):
            if name not in imgs:
                f = os.path.join(P, name)
                if not os.path.exists(f): die('%s: %s is missing' % (w, name))
                imgs[name] = np.array(Image.open(f))
            return imgs[name]
        nerve0 = (img('labels_T2FS.png') == NERVE).copy() if os.path.exists(os.path.join(P, 'labels_T2FS.png')) else None
        mpr = json.load(open(os.path.join(P, 'mpr.json'))) if os.path.exists(os.path.join(P, 'mpr.json')) else None
        count = {}; vox = []
        for e in edits:
            v = int(e['label'])
            if v and v not in names: die('%s: structure id %d is not in this examination' % (w, v))
            n = int(e['slice']); idx = np.fromiter(runs(e['pixels']), np.int64)
            if e['plane'] == 'ax':
                f = int(e.get('factor') or 2); W = t['w'] * f; x, y = idx % W, idx // W
                maps = SEQS if e['map'] == 'all' else [e['map']]
                for s in maps:
                    nm = 'labels_%s.png' % s
                    if not os.path.exists(os.path.join(P, nm)): continue
                    L = img(nm); L[(n // C) * t['h'] * f + y, (n % C) * t['w'] * f + x] = v; count[nm] = count.get(nm, 0) + len(idx)
                if e['map'] == 'all':
                    odd = (x % 2 == 1) & (y % 2 == 1); L = img('labels.png'); L[(n // C) * t['h'] + (y[odd] - 1) // 2, (n % C) * t['w'] + (x[odd] - 1) // 2] = v
                    count['labels.png'] = count.get('labels.png', 0) + int(odd.sum())
                    if mpr: vox.append(('ax', n, (x + 0.5) / f, (y + 0.5) / f, v))
            else:
                if not mpr: die('%s: a %s edit, but no reformats in the source' % (w, e['plane']))
                pl = mpr['planes'][e['plane']]; f = int(mpr['labels_factor']); W = pl['w'] * f; x, y = idx % W, idx // W; cols = mpr['cols']
                nm = '%s_labels.png' % e['plane']; L = img(nm); L[(n // cols) * pl['h'] * f + y, (n % cols) * pl['w'] * f + x] = v; count[nm] = count.get(nm, 0) + len(idx)
                vox.append((e['plane'], n, (x + 0.5) / f, (y + 0.5) / f, v))
        nerve_changed = int(((img('labels_T2FS.png') == NERVE) != nerve0).sum()) if nerve0 is not None else 0
        master_changed = 0
        if a.master and vox:
            mp = os.path.join(a.master, '%s_master.npy' % w); A3 = np.load(mp)
            aff = os.path.join(a.master, '%s_iso_affine.npy' % w)
            if not os.path.exists(aff): die('%s: %s is missing (the grid of the 3D map)' % (w, aff))
            Ai = np.load(aff)
            cen = np.array(json.load(open(os.path.join(P, 'meshes.json')))['centre']); Mi = np.linalg.inv(Ai); G = np.array(mpr['axial_to_scene'])
            ax = {k: np.array(v) for k, v in mpr['axes'].items()}; o = mpr['origin']; px, st = mpr['px_mm'], mpr['step_mm']
            for plane, n, u, vv, lab in vox:
                if plane == 'ax':
                    P0 = (G @ np.stack([u - 0.5, vv - 0.5, np.full_like(u, n), np.ones_like(u)])).T; nrm = G[:, 2] / np.linalg.norm(G[:, 2]); offs = np.arange(-1.25, 1.26, 0.5)
                elif plane == 'cor':
                    P0 = np.outer(o[0] + (u - 0.5) * px, ax['ux']) + np.outer(o[2] - (vv - 0.5) * px, ax['uz']) + (o[1] + n * st) * ax['uy']; nrm = ax['uy']; offs = np.array([-0.5, 0, 0.5])
                else:
                    P0 = np.outer(o[1] + (u - 0.5) * px, ax['uy']) + np.outer(o[2] - (vv - 0.5) * px, ax['uz']) + (o[0] + n * st) * ax['ux']; nrm = ax['ux']; offs = np.array([-0.5, 0, 0.5])
                for of in offs:
                    q = np.rint((P0 + of * nrm + cen) @ Mi[:3, :3].T + Mi[:3, 3]).astype(int); ok = np.all((q >= 0) & (q < np.array(A3.shape)), 1)
                    q = q[ok]; ch = A3[tuple(q.T)] != lab; master_changed += int(ch.sum()); A3[tuple(q[ch].T)] = lab
            if not a.dry_run: np.save(mp, A3)
        rec = {'file': os.path.basename(a.edits), 'reviewer': d.get('reviewer'), 'exported': d.get('exported'), 'imported': stamp, 'pixels': count,
               't2fs_median_nerve_pixels_changed': nerve_changed, 'master_voxels_changed': master_changed if a.master else None}
        summary[w] = rec
        if a.dry_run: continue
        for nm, L in imgs.items():
            Image.fromarray(L.astype(np.uint8)).save(os.path.join(P, nm), optimize=True)
        lp = os.path.join(P, 'qa_log.json'); log = json.load(open(lp)) if os.path.exists(lp) else []
        log.append(rec); json.dump(log, open(lp, 'w'), indent=1)
    # statuses and notes, per examination
    pub = {}
    for k, v in list((d.get('status') or {}).items()) + list((d.get('notes') or {}).items()):
        pub.setdefault(k.split('|')[0], None)
    if not a.dry_run:
        for pid in pub:
            if pid not in code: continue
            w = code[pid]; rp = os.path.join(a.source, w, 'qa_review.json'); R = json.load(open(rp)) if os.path.exists(rp) else {'status': {}, 'notes': {}}
            for k, v in (d.get('status') or {}).items():
                if k.startswith(pid + '|'): R['status'][k.split('|', 1)[1]] = v
            for k, v in (d.get('notes') or {}).items():
                if k.startswith(pid + '|'): R['notes'][k.split('|', 1)[1]] = v
            json.dump(R, open(rp, 'w'), indent=1)
        keep = os.path.join(a.source, '..', 'qa_applied'); os.makedirs(keep, exist_ok=True)
        shutil.copy(a.edits, os.path.join(keep, stamp.replace(':', '') + '_' + os.path.basename(a.edits)))
    for w, r in summary.items():
        print('%s  %s%s%s' % (w, ', '.join('%s %d px' % kv for kv in r['pixels'].items()) or 'no pixels',
                              ('  | 3D map: %d voxels' % r['master_voxels_changed']) if r['master_voxels_changed'] is not None else '',
                              ('  | MEDIAN NERVE OF T2-FS-TSE CHANGED (%d px): re-measure the levels (levels7.py) and check the article' % r['t2fs_median_nerve_pixels_changed']) if r['t2fs_median_nerve_pixels_changed'] else ''))
    print('statuses: %d, notes: %d%s' % (len(d.get('status') or {}), len(d.get('notes') or {}), ' (dry run: nothing written)' if a.dry_run else ''))
    if summary and not a.dry_run:
        print('next: rebuild the 3D surfaces of the examinations whose 3D map changed (meshes9.py), then python3 tools/build_public.py SOURCE, test and publish')


if __name__ == '__main__':
    main()
