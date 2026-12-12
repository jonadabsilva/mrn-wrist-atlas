#!/usr/bin/env python3
"""Build the public data of the atlas (docs/data) from the internal quality-check data.

    python3 tools/build_public.py SOURCE            packed build (AES-256-GCM, the key ships in docs/key.js)
    python3 tools/build_public.py SOURCE --plain    unpacked build (ordinary .jpg, .png and .json files)
    python3 tools/build_public.py SOURCE --check    only check the built docs/ folder for private content
    python3 tools/build_public.py SOURCE --plain --docs OUT/docs    unpacked build into another copy of the viewer
                                                    (used by tools/make_plain.py)

SOURCE is the folder that holds index.json and one folder per examination (meta.json, meshes.json,
labels.png and one tiled JPEG per sequence). Needs Python 3.9+, numpy, Pillow and cryptography.

What the build does
  * gives every examination a public name ("Patient 1, right wrist, examination 2") and folder name; the
    table from internal code to public name is written to tools/private_case_map.json (not in the repository);
  * copies only the fields the viewer needs (a list of allowed fields, not a list of removed ones), so that
    participant codes, review notes, registration and inventory tables never reach docs/;
  * removes metadata segments from the JPEG files and re-encodes the label image without metadata;
  * leaves out the outline of the median nerve where the internal review set it aside, and removes the
    "median nerve" label on those slices (option --keep-unconfirmed keeps them);
  * computes the landmarks of each examination (distal radioulnar joint, extent of the flexor retinaculum)
    from the labels, and the transform from slice pixels to the coordinates of the 3D surfaces;
  * checks every public text for internal codes, participant codes and date-like strings;
  * packs every data file (gzip for text, then AES-256-GCM) unless --plain is given.
The key of the packed files ships with the viewer: this deters casual copying, hot-linking and indexing of the
images, it is not access control.

Private settings (tools/private_build.json, never committed), all optional:
    {"skip": ["<internal code>", ...],
     "article": {"<internal code>": {"patient": 1, "figures": "Figures 1 to 3"}, ...}}
"skip" leaves examinations out; "article" marks the examinations shown in the article and makes their patients
Patient 1 and Patient 2. Without this file the patients are numbered in the order of their internal codes.
"""
import argparse, base64, gzip, hashlib, io, json, os, re, secrets, shutil, sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
DOCS = os.path.join(ROOT, 'docs')
MAGIC = b'MNA1'
PAYLOAD_KEYS = {'pos', 'idx', 'tube', 'attr'}          # base64 binary payloads: not text
SEQ_KEYS = ['T1', 'T2FS', 'PD', 'STIR', 'PSIF', 'b800', 'FA', 'MD']
LEVEL_KEYS = ['area', 'long', 'short', 'flattening', 'FA', 'MD', 'T2', 'STIR', 'PSIF', 'b800']
MEDIAN = 'median nerve (outlines)'
FIBRE_NAMES = {'radial division': 'radial division of the median nerve',
               'common digital nerve 2': 'common palmar digital nerve 2',
               'common digital nerve 3': 'common palmar digital nerve 3'}
TMB_NAMES = ['thenar motor branch: streamlines of the trunk that continue into it',
             'thenar motor branch: course drawn from anatomy, not tracked']


def die(msg):
    sys.exit('build_public: ' + msg)


# ------------------------------------------------------------------ images
def strip_jpeg(b):
    """Return the JPEG without application (except JFIF) and comment segments; the image data are untouched."""
    if b[:2] != b'\xff\xd8':
        raise ValueError('not a JPEG')
    out = bytearray(b'\xff\xd8'); i = 2; dropped = 0
    while i < len(b):
        if b[i] != 0xFF:
            raise ValueError('JPEG structure not understood')
        while b[i + 1] == 0xFF:
            i += 1
        m = b[i + 1]
        if m == 0xDA:                      # start of scan: the rest is image data
            out += b[i:]; break
        if m == 0x01 or 0xD0 <= m <= 0xD8:
            out += b[i:i + 2]; i += 2; continue
        n = int.from_bytes(b[i + 2:i + 4], 'big'); seg = b[i:i + 2 + n]
        if (0xE1 <= m <= 0xEF) or m == 0xFE or (m == 0xE0 and seg[4:9] != b'JFIF\x00'):
            dropped += 1
        else:
            out += seg
        i += 2 + n
    return bytes(out), dropped


def png_chunks(b):
    i = 8; out = []
    while i < len(b):
        n = int.from_bytes(b[i:i + 4], 'big'); out.append(b[i + 4:i + 8].decode('latin1')); i += 12 + n
    return out


def jpeg_meta_segments(b):
    i = 2; n = 0
    while i < len(b) and b[i] == 0xFF:
        m = b[i + 1]
        if m == 0xDA:
            break
        if m == 0x01 or 0xD0 <= m <= 0xD8:
            i += 2; continue
        ln = int.from_bytes(b[i + 2:i + 4], 'big')
        if (0xE1 <= m <= 0xEF) or m == 0xFE or (m == 0xE0 and b[i + 4:i + 9] != b'JFIF\x00'):
            n += 1
        i += 2 + ln
    return n


# ------------------------------------------------------------------ packing
def pack(key, rel, data, gz):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    body = gzip.compress(data, 9, mtime=0) if gz else data
    nonce = hashlib.sha256(b'nonce|' + key + b'|' + rel.encode() + b'|' + hashlib.sha256(body).digest()).digest()[:12]
    return MAGIC + bytes([1 if gz else 0]) + nonce + AESGCM(key).encrypt(nonce, body, rel.encode())


def unpack(key, rel, blob):
    from cryptography.hazmat.primitives.ciphers.aead import AESGCM
    if blob[:4] != MAGIC:
        raise ValueError('not a packed file')
    body = AESGCM(key).decrypt(blob[5:17], blob[17:], rel.encode())
    return gzip.decompress(body) if blob[4] & 1 else body


def read_key():
    p = os.path.join(DOCS, 'key.js')
    if not os.path.exists(p):
        return None
    m = re.search(r'"key"\s*:\s*"([A-Za-z0-9+/=]+)"', open(p).read())
    return base64.b64decode(m.group(1)) if m else None


def write_key(key, kept=None):
    with open(os.path.join(DOCS, 'key.js'), 'w') as f:
        if key is None:
            f.write('// Unpacked build: the data files are ordinary images and JSON.\nwindow.ATLAS_PACK = null;\n')
            if kept:
                f.write('// Key of the last packed build, kept so that the next packed build reuses it: {"key": "%s"}\n' % base64.b64encode(kept).decode())
        else:
            f.write('// The data files of this atlas are packed (AES-256-GCM) so that the images are not opened, indexed or\n'
                    '// hot-linked outside the viewer. The key is here, with the viewer: a deterrent, not access control.\n'
                    'window.ATLAS_PACK = {"v": 1, "cipher": "AES-256-GCM", "key": "%s"};\n' % base64.b64encode(key).decode())


# ------------------------------------------------------------------ privacy check
DATE_PATTERNS = [
    r'(?<!\d)(?:19|20)\d{2}[-/.](?:0?[1-9]|1[0-2])[-/.](?:0?[1-9]|[12]\d|3[01])(?!\d)',
    r'(?<!\d)(?:0?[1-9]|[12]\d|3[01])[-/.](?:0?[1-9]|1[0-2])[-/.](?:19|20)\d{2}(?!\d)',
    r'(?<!\d)(?:19|20)\d{2}(?:0[1-9]|1[0-2])(?:0[1-9]|[12]\d|3[01])(?!\d)',
    r'(?i)\b(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+\d{1,2},?\s+(?:19|20)\d{2}\b',
    r'(?i)\b\d{1,2}\s+(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\.?\s+(?:19|20)\d{2}\b',
    r'(?<!\d)(?:[01]?\d|2[0-3]):[0-5]\d:[0-5]\d(?!\d)',
]
CODE_PATTERNS = [r'sub-[A-Za-z0-9]{2,}', r'ses-\d{6,}', r'(?i)\bparticipant\b', r'(?i)\bwrist_sessions\b', r'(?i)dicom', r'(?i)\bclaude\b(?!\.ai)']


def strings_of(o, path=''):
    """All keys and string values of a JSON object, except the base64 payloads."""
    if isinstance(o, dict):
        for k, v in o.items():
            yield path + '/' + k, k
            if k in PAYLOAD_KEYS and isinstance(v, str):
                continue
            yield from strings_of(v, path + '/' + k)
    elif isinstance(o, list):
        for v in o:
            yield from strings_of(v, path)
    elif isinstance(o, str):
        yield path, o


def scan_text(where, text, private_tokens, hits, allow_dates=False):
    for pat in CODE_PATTERNS:
        for m in re.finditer(pat, text):
            hits.append((where, 'internal code or private word', m.group(0)))
    if not allow_dates:
        for pat in DATE_PATTERNS:
            for m in re.finditer(pat, text):
                hits.append((where, 'date-like string', m.group(0)))
    for kind, toks in private_tokens.items():
        for tok in toks:
            if re.search(r'(?<![A-Za-z0-9])' + re.escape(tok) + r'(?![A-Za-z0-9])', text):
                hits.append((where, kind, tok if kind == 'internal examination code' else '<not shown>'))


def private_tokens_of(src):
    """The private names of the source: the codes of the examinations and of the participants (never printed)."""
    toks = set(); codes = set()
    if not src or not os.path.exists(os.path.join(src, 'index.json')):
        return {'internal examination code': codes, 'participant code': toks}
    for r in json.load(open(os.path.join(src, 'index.json'))):
        codes.add(str(r['wrist']))
        for k in ('participant',):
            if r.get(k):
                toks.add(str(r[k]))
        p = os.path.join(src, r['wrist'], 'meta.json')
        if os.path.exists(p):
            M = json.load(open(p))
            for k in ('participant',):
                if M.get(k):
                    toks.add(str(M[k]))
            for s in (M.get('wrist_sessions') or []):
                toks.add(str(s))
    return {'internal examination code': {c for c in codes if len(c) >= 3}, 'participant code': {t for t in toks if len(t) >= 3}}


def check_docs(src, quiet=False):
    """Search the built docs/ folder (packed files are unpacked in memory) for private content."""
    toks = private_tokens_of(src); key = read_key(); hits = []; n = {'files': 0, 'packed': 0, 'json': 0, 'jpeg': 0, 'png': 0, 'text': 0}
    pm = os.path.join(HERE, 'private_case_map.json')
    if os.path.exists(pm):
        toks['internal examination code'] |= set(json.load(open(pm)).get('cases', {}).keys())
    for base, dirs, files in os.walk(DOCS):
        dirs.sort()
        for fn in sorted(files):
            p = os.path.join(base, fn); rel = os.path.relpath(p, DOCS); n['files'] += 1
            scan_text('name of ' + rel, rel.replace(os.sep, ' / '), toks, hits)
            b = open(p, 'rb').read()
            if b[:4] == MAGIC:
                if key is None:
                    hits.append((rel, 'packed file but no key', '')); continue
                n['packed'] += 1
                b = unpack(key, os.path.splitext(os.path.relpath(p, os.path.join(DOCS, 'data')))[0].replace(os.sep, '/'), b)
            if b[:2] == b'\xff\xd8':
                n['jpeg'] += 1
                if jpeg_meta_segments(b):
                    hits.append((rel, 'JPEG metadata segment', ''))
            elif b[:8] == b'\x89PNG\r\n\x1a\n':
                n['png'] += 1
                extra = [c for c in png_chunks(b) if c not in ('IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND')]
                if extra:
                    hits.append((rel, 'PNG metadata chunk', ','.join(sorted(set(extra)))))
            elif rel.startswith('vendor' + os.sep):
                n['text'] += 1                      # third-party code: not ours to scan for dates
            else:
                try:
                    t = b.decode('utf-8')
                except UnicodeDecodeError:
                    hits.append((rel, 'file of unknown type', '')); continue
                is_data = rel.startswith('data' + os.sep)
                if is_data or fn.endswith('.json'):
                    try:
                        o = json.loads(t)
                    except ValueError:
                        o = None
                    if o is not None:
                        n['json'] += 1
                        for where, s in strings_of(o):
                            scan_text(rel + where, s, toks, hits)
                        continue
                n['text'] += 1
                scan_text(rel, t, toks, hits)
    if not quiet:
        print('privacy check of docs/: %(files)d files (%(packed)d packed and opened with the key, %(json)d JSON, %(jpeg)d JPEG, %(png)d PNG, %(text)d other text)' % n)
        print('  searched for: %d internal examination codes, %d participant codes of the source (values never shown), sub-/ses- names,' % (len(toks['internal examination code']), len(toks['participant code'])))
        print('  private field names, date-like strings, metadata in JPEG and PNG files')
        if hits:
            agg = {}
            for w, kind, v in hits:
                agg.setdefault((kind, v), []).append(w)
            for (kind, v), ws in sorted(agg.items()):
                print('  FOUND %s %r in %d place(s), e.g. %s' % (kind, v, len(ws), ws[0]))
        else:
            print('  found: nothing')
    return hits


# ------------------------------------------------------------------ one examination
def public_meshes(m, M, warn):
    out = {'unit': m['unit'], 'centre': m['centre'], 'palmar': m['palmar'], 'distal': m['distal'], 'radial': m['radial'], 'length_mm': m['length_mm']}
    out['structures'] = [{'id': s['id'], 'name': s['name'], 'group': s['group'], 'colour': s['colour'], 'opacity': s.get('opacity', 1),
                          'show': s.get('show', True), 'wide': bool(s.get('wide')), 'pos': s['pos'], 'idx': s['idx'], **({'attr': s['attr']} if s.get('attr') else {}),
                          **({'shape': s['shape']} if s.get('shape') else {})} for s in m.get('structures') or []]   # shape: a muscle drawn in two shapes (idealised, label)
    if m.get('note3d'): out['note3d'] = m['note3d']                                                            # one line for the 3D legend of this examination
    if m.get('look'): out['look'] = {k: m['look'][k] for k in ('note', 'attr_bytes') if k in m['look']}   # attr_bytes: the viewer's stride for the per-vertex attributes
    n = m['nerve']
    out['nerve'] = {'pos': n['pos'], 'idx': n['idx'], 'fa': n['fa'], 'accepted': n['accepted'], 'slices': [M['slices'].index(s) for s in n['slices']], 'ring': n['ring']}

    def lines(t, names):
        return {'pos': t['pos'], 'start': t['start'], 'tube': t.get('tube'), 'shown': t.get('shown'), 'of': t.get('of'), 'names': names}
    if m.get('fibres'):
        out['fibres'] = lines(m['fibres'], [FIBRE_NAMES.get(x, x) for x in m['fibres'].get('names') or ['median nerve trunk']])
    if m.get('tmb'):
        nm = m['tmb'].get('names') or []
        if len(nm) > len(TMB_NAMES):
            warn('thenar motor branch with %d line groups; the extra ones keep the second public name' % len(nm))
        out['tmb'] = lines(m['tmb'], [TMB_NAMES[min(i, 1)] for i in range(max(len(nm), 1))])
    if m.get('ufibres'):
        out['ufibres'] = lines(m['ufibres'], m['ufibres'].get('names') or ['ulnar nerve'])
    if m.get('ofibres'):
        out['ofibres'] = lines(m['ofibres'], m['ofibres'].get('names') or [])
    return out


def build_case(src, code, pub, keep_unconfirmed, warn):
    import numpy as np
    from PIL import Image
    d = os.path.join(src, code)
    M = json.load(open(os.path.join(d, 'meta.json'))); t = M['tile']; g = M['grid']; nz = len(M['slices'])
    files = {}
    # ---- labels
    lab = np.array(Image.open(os.path.join(d, M['labels']['file'])))
    if lab.ndim != 2 or lab.dtype != np.uint8 or M['labels'].get('encoding') != 'id':
        die('%s: label image is not an 8-bit image of structure ids' % pub['id'])
    names = {int(k): v for k, v in M['labels']['names'].items()}; by_name = {v: k for k, v in names.items()}

    def tile(k):
        x = (k % t['cols']) * t['w']; y = (k // t['cols']) * t['h']
        return lab[y:y + t['h'], x:x + t['w']]
    # ---- levels of the median nerve
    levels = []; unconfirmed = []
    for L in M['levels']:
        k = M['slices'].index(L['slice'])
        if L.get('review') == 'excluded' and not keep_unconfirmed:
            unconfirmed.append(k)
            if MEDIAN in by_name:
                tl = tile(k); tl[tl == by_name[MEDIAN]] = 0
            continue
        o = {'slice': k, 'mm': round((L['slice'] - M['pisiform_slice']) * g['dz'], 2), 'outline': [[round(p[0], 2), round(p[1], 2)] for p in L['outline']]}
        for q in LEVEL_KEYS:
            o[q] = L.get(q)
        levels.append(o)
    # ---- landmarks from the labels
    px = g['vx'] ** 2
    area = lambda nm: np.array([(tile(k) == by_name[nm]).sum() * px for k in range(nz)]) if nm in by_name else np.zeros(nz)
    carp = area('lunate') + area('scaphoid') + area('triquetrum'); uln = area('ulna')
    c0 = next((k for k in range(nz) if carp[k] > 5), nz)
    druj = int(np.argmax(uln[:c0])) if c0 > 0 and uln[:c0].max() > 20 else None
    ret = np.nonzero(area('flexor retinaculum (transverse carpal ligament)') > 1)[0]
    landmarks = {'druj': druj, 'pisiform': M['slices'].index(M['pisiform_slice']), 'hamate': M['slices'].index(M['hamate_slice']),
                 'retinaculum': [int(ret.min()), int(ret.max())] if len(ret) else None}
    # ---- boxes of the anatomy (for the starting view)
    def box(ks):
        b = None
        for k in ks:
            ys, xs = np.nonzero(tile(k))
            if len(xs):
                c = [int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1]
                b = c if b is None else [min(b[0], c[0]), min(b[1], c[1]), max(b[2], c[2]), max(b[3], c[3])]
        return b or [0, 0, t['w'], t['h']]
    lo = max(0, (druj if druj is not None else landmarks['pisiform'] - 5) - 1)
    hi = min(nz - 1, (landmarks['retinaculum'][1] if landmarks['retinaculum'] else landmarks['hamate'] + 3) + 1)
    used = sorted(int(v) for v in np.unique(lab) if v)
    unknown = [v for v in used if v not in names]
    if unknown:
        die('%s: label ids without a name: %s' % (pub['id'], unknown))
    buf = io.BytesIO(); Image.fromarray(lab, 'L').save(buf, 'PNG', optimize=True); files['labels'] = ('png', buf.getvalue())
    # ---- one label map per sequence (round 7): fitted to that sequence, at 2x resolution with smooth borders; same ids
    seqlab = {}
    for key in ('T1', 'T2FS', 'PD', 'STIR', 'PSIF'):
        f = os.path.join(d, 'labels_%s.png' % key)
        if not os.path.exists(f): continue
        sl = np.array(Image.open(f)); fct = sl.shape[0] // lab.shape[0]
        if sl.ndim != 2 or sl.dtype != np.uint8 or fct < 1 or sl.shape != (lab.shape[0] * fct, lab.shape[1] * fct):
            die('%s: %s has the wrong size or type' % (pub['id'], os.path.basename(f)))
        for k in unconfirmed:                                         # the nerve is left out where the review set its outline aside
            x = (k % t['cols']) * t['w'] * fct; y = (k // t['cols']) * t['h'] * fct; tl2 = sl[y:y + t['h'] * fct, x:x + t['w'] * fct]
            if MEDIAN in by_name: tl2[tl2 == by_name[MEDIAN]] = 0
        bad = [int(v) for v in np.unique(sl) if v and v not in names]
        if bad: die('%s: %s has ids without a name: %s' % (pub['id'], os.path.basename(f), bad))
        buf = io.BytesIO(); Image.fromarray(sl, 'L').save(buf, 'PNG', optimize=True); files['labels_' + key] = ('png', buf.getvalue()); seqlab[key] = fct
    # ---- sequence images
    seqs = []
    for s in M['sequences']:
        if s['key'] not in SEQ_KEYS:
            warn('%s: sequence %r is not known to the atlas and is left out' % (pub['id'], s['key'])); continue
        b, dropped = strip_jpeg(open(os.path.join(d, s['file']), 'rb').read())
        im = Image.open(io.BytesIO(b))
        if im.size != (t['w'] * t['cols'], t['h'] * -(-nz // t['cols'])):
            die('%s: %s does not have the size of the slice grid' % (pub['id'], s['key']))
        files[s['key']] = ('jpg', b); seqs.append({'key': s['key']})
    # ---- coronal and sagittal reformats of the 3D sequences (round 9), with the 3D label map
    mpr = None; mf = os.path.join(d, 'mpr.json')
    if os.path.exists(mf):
        mp = json.load(open(mf)); have = []
        for key in ('T1', 'T2FS', 'PD', 'STIR', 'PSIF'):
            if all(os.path.exists(os.path.join(d, '%s_%s.jpg' % (pl, key))) for pl in ('cor', 'sag')): have.append(key)
        if have:
            for pl in ('cor', 'sag'):
                P = mp['planes'][pl]; rows = -(-P['n'] // mp['cols']); f = mp['labels_factor']
                for key in have:
                    b, dropped = strip_jpeg(open(os.path.join(d, '%s_%s.jpg' % (pl, key)), 'rb').read())
                    if Image.open(io.BytesIO(b)).size != (P['w'] * mp['cols'], P['h'] * rows):
                        die('%s: %s_%s.jpg does not have the size of its grid' % (pub['id'], pl, key))
                    files['%s_%s' % (pl, key)] = ('jpg', b)
                sl = np.array(Image.open(os.path.join(d, '%s_labels.png' % pl)))
                if sl.ndim != 2 or sl.dtype != np.uint8 or sl.shape != (P['h'] * rows * f, P['w'] * mp['cols'] * f):
                    die('%s: %s_labels.png has the wrong size or type' % (pub['id'], pl))
                bad = [int(v) for v in np.unique(sl) if v and v not in names]
                if bad: die('%s: %s_labels.png has ids without a name: %s' % (pub['id'], pl, bad))
                for v in np.unique(sl):
                    if v and int(v) not in used: used.append(int(v))
                buf = io.BytesIO(); Image.fromarray(sl, 'L').save(buf, 'PNG', optimize=True); files[pl + '_labels'] = ('png', buf.getvalue())
            used.sort()
            mpr = {k: mp[k] for k in ('step_mm', 'px_mm', 'labels_factor', 'cols', 'axes', 'origin', 'planes', 'axial_to_scene')}; mpr['sequences'] = have
    # ---- surfaces and the transform from slice pixels to their coordinates
    m = json.load(open(os.path.join(d, 'meshes.json'))); pm = public_meshes(m, M, warn)
    ex, ey, ez = -np.array(m['radial']), -np.array(m['palmar']), np.array(m['distal'])
    P = np.frombuffer(base64.b64decode(m['nerve']['pos']), '<i2').astype(float).reshape(-1, 3) * m['unit']; R = m['nerve']['ring']; offs = []
    for i, s in enumerate(m['nerve']['slices']):
        L = [l for l in M['levels'] if l['slice'] == s]
        if L:
            c = np.array(L[0]['outline']).mean(0)
            offs.append(P[i * R:(i + 1) * R].mean(0) - ((c[0] + 0.5) * g['vx'] * ex + (c[1] + 0.5) * g['vx'] * ey + M['slices'].index(s) * g['dz'] * ez))
    if not offs:
        die('%s: no outline to place the slices in the 3D scene' % pub['id'])
    offs = np.array(offs); O = np.median(offs, 0); resid = float(np.linalg.norm(offs - O, axis=1).max())
    if resid > 1.0:
        warn('%s: slices and 3D surfaces disagree by up to %.1f mm' % (pub['id'], resid))
    if not keep_unconfirmed:
        pm['nerve']['accepted'] = [bool(a) and (k not in unconfirmed) for a, k in zip(pm['nerve']['accepted'], pm['nerve']['slices'])]
    meta = dict(pub)
    meta.update({'mirrored': bool(M.get('mirrored')), 'orient': M['orient'], 'grid': {'vx': g['vx'], 'dz': g['dz']}, 'tile': {'w': t['w'], 'h': t['h'], 'cols': t['cols']},
                 'slices': nz, 'landmarks': landmarks, 'fit': box(range(lo, hi + 1)), 'box': box(range(nz)), 'sequences': seqs,
                 'labels': {'per_sequence': seqlab, 'names': {str(k): names[k] for k in used}, 'groups': {str(k): M['labels']['groups'][str(k)] for k in used},
                            'colours': {str(k): M['labels']['colours'][str(k)] for k in used}},
                 'levels': levels, 'unconfirmed': unconfirmed,
                 'geo': {'o': [round(float(v), 3) for v in O], 'ex': [round(float(v), 5) for v in ex], 'ey': [round(float(v), 5) for v in ey], 'ez': [round(float(v), 5) for v in ez]},
                 'has3d': {'fibres': 'fibres' in pm, 'tmb': 'tmb' in pm}})
    if mpr: meta['mpr'] = mpr
    files['meta'] = ('json', json.dumps(meta, separators=(',', ':')).encode())
    files['meshes'] = ('json', json.dumps(pm, separators=(',', ':')).encode())
    return meta, files, {'unconfirmed': len(unconfirmed), 'levels': len(levels), 'structures': len(used), 'resid': resid}


# ------------------------------------------------------------------ main
def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('source', help='folder with index.json and one folder per examination')
    ap.add_argument('--plain', action='store_true', help='write unpacked data (ordinary images and JSON)')
    ap.add_argument('--new-key', action='store_true', help='make a new key instead of keeping the one in docs/key.js')
    ap.add_argument('--keep-unconfirmed', action='store_true', help='keep outlines and nerve labels that the internal review set aside')
    ap.add_argument('--check', action='store_true', help='only check docs/ for private content')
    ap.add_argument('--docs', help='folder of the viewer to build into (default: docs/ beside tools/); the private settings stay in tools/')
    a = ap.parse_args()
    if a.docs:
        global DOCS
        DOCS = os.path.abspath(a.docs)
    src = os.path.abspath(a.source)
    if a.check:
        sys.exit(1 if check_docs(src) else 0)
    try:
        import numpy, PIL, cryptography  # noqa: F401
    except ImportError as e:
        die('missing Python package (%s). Install with: pip install numpy pillow cryptography' % e.name)
    if not os.path.exists(os.path.join(src, 'index.json')):
        die('no index.json in ' + src)
    cfgp = os.path.join(HERE, 'private_build.json'); cfg = json.load(open(cfgp)) if os.path.exists(cfgp) else {}
    if not cfg:
        print('note: tools/private_build.json not found: the examinations shown in the article are not marked')
    skip = set(cfg.get('skip', [])); article = cfg.get('article', {})
    warnings = []; warn = lambda s: (warnings.append(s), print('  warning: ' + s))
    rows = [r for r in json.load(open(os.path.join(src, 'index.json'))) if r['wrist'] not in skip and os.path.exists(os.path.join(src, r['wrist'], 'meta.json'))]
    rows.sort(key=lambda r: r['wrist'])
    metas = {r['wrist']: json.load(open(os.path.join(src, r['wrist'], 'meta.json'))) for r in rows}
    for w in [w for w, M in metas.items() if not M.get('levels') or not M.get('participant')]:
        print('  left out: one entry of the source without outlines of the nerve (not an examination)'); del metas[w]
    # ---- public names: patients numbered as in the article, then in the order of their first internal code
    part = {w: str(M['participant']) for w, M in metas.items()}       # used for grouping only; never written or shown
    order = []
    for w in sorted(article, key=lambda w: article[w].get('patient', 99)):
        if w in part and part[w] not in order:
            order.append(part[w])
    for w in sorted(part):
        if part[w] not in order:
            order.append(part[w])
    pubs = {}; seen = set()
    for w, M in metas.items():
        pn = order.index(part[w]) + 1; side = 'R' if M['side'] == 'R' else 'L'; ex = int(M['examination']); mo = int(float(M.get('months') or 0))
        pid = 'p%d-%s-e%d' % (pn, side.lower(), ex)
        if pid in seen:
            die('two examinations would get the public name ' + pid)
        seen.add(pid)
        postop = any(part[v] == part[w] and metas[v]['side'] == M['side'] and int(metas[v]['examination']) < ex for v in metas)   # a later examination of the same wrist was after carpal tunnel release
        label = 'Patient %d, %s wrist, examination %d' % (pn, 'right' if side == 'R' else 'left', ex) + (' (%d months later)' % mo if mo else '') + (', after carpal tunnel release' if postop else '')
        pubs[w] = {'id': pid, 'label': label, 'patient': pn, 'side': side, 'examination': ex, 'months': mo, 'group': M.get('group') or 'CTS', 'postop': postop,
                   'article': ({'patient': article[w].get('patient'), 'figures': article[w].get('figures')} if w in article else None)}
    codes = sorted(pubs, key=lambda w: (pubs[w]['patient'], pubs[w]['side'] != 'R', pubs[w]['examination']))
    key = None; kept = None if a.new_key else read_key()
    if not a.plain:
        key = kept or secrets.token_bytes(32)
    out = os.path.join(DOCS, 'data'); tmp = out + '.building'
    shutil.rmtree(tmp, ignore_errors=True); os.makedirs(tmp)
    ext = {'jpg': '.jpg', 'png': '.png', 'json': '.json'}

    def put(rel, kind, data):
        p = os.path.join(tmp, rel + ('.bin' if key else ext[kind])); os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, 'wb') as f:
            f.write(pack(key, rel, data, kind == 'json') if key else data)
        return os.path.getsize(p)
    index = []; total = 0; stats = {}
    for w in codes:
        meta, files, st = build_case(src, w, pubs[w], a.keep_unconfirmed, warn)
        size = sum(put(pubs[w]['id'] + '/' + name, kind, data) for name, (kind, data) in files.items()); total += size; stats[w] = st
        e = dict(pubs[w]); e.update({'sequences': [s['key'] for s in meta['sequences']], 'levels': st['levels'], 'has3d': meta['has3d'], 'bytes': size})
        index.append(e)
        print('  %-10s %-52s %5.1f MB, %d structures, %d levels%s' % (pubs[w]['id'], pubs[w]['label'], size / 1e6, st['structures'], st['levels'],
                                                                 (', %d outlines not confirmed and left out' % st['unconfirmed']) if st['unconfirmed'] else ''))
    total += put('cases', 'json', json.dumps({'format': 1, 'packed': bool(key), 'cases': index}, separators=(',', ':')).encode())
    shutil.rmtree(out, ignore_errors=True); os.rename(tmp, out); write_key(key, kept)
    open(os.path.join(DOCS, '.nojekyll'), 'a').close()
    with open(os.path.join(HERE, 'private_case_map.json'), 'w') as f:
        json.dump({'note': 'PRIVATE. Internal examination code to public name. Never commit or publish this file.',
                   'cases': {w: {'public_id': pubs[w]['id'], 'public_name': pubs[w]['label']} for w in sorted(pubs)}}, f, indent=1)
    # names without teaching text
    cp = os.path.join(DOCS, 'content.json')
    if os.path.exists(cp):
        known = set(json.load(open(cp)).get('structures', {}))
        missing = sorted({n for w in codes for n in json.load(open(os.path.join(src, w, 'meta.json')))['labels']['names'].values()} - known)
        if missing:
            warn('structures without an entry in docs/content.json (they are shown with their name only): ' + '; '.join(missing))
    print('built %d examinations of %d wrists of %d patients, %.1f MB, %s' % (len(index), len({(e['patient'], e['side']) for e in index}), len(order), total / 1e6,
                                                                       'packed (AES-256-GCM)' if key else 'unpacked'))
    print('outlines not confirmed and left out: %d of %d levels' % (sum(s['unconfirmed'] for s in stats.values()), sum(s['unconfirmed'] + s['levels'] for s in stats.values())))
    hits = check_docs(src)
    if hits:
        die('the privacy check found private content: see above. The build is in docs/data, do not publish it.')
    if warnings:
        print('%d warning(s), see above' % len(warnings))


if __name__ == '__main__':
    main()
