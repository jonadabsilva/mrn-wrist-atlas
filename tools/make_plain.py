#!/usr/bin/env python3
"""Make the unpacked variant of the atlas for a private preview.

    python3 tools/make_plain.py OUT [--source /path/to/source/data]

Copies the viewer (docs/ without data/ and vendor/) to OUT/docs, removes the Content-Security-Policy of
index.html, loads three.js r128 and its OrbitControls from public CDNs instead of docs/vendor, and runs the
unpacked data build (build_public.py --plain) into OUT/docs/data, with its privacy check. OUT/docs is replaced;
nothing else in OUT is touched. The packed site in docs/ is not changed. Do not publish the result: the data
in it are ordinary images.
"""
import argparse, os, re, shutil, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
DOCS = os.path.join(os.path.dirname(HERE), 'docs')
CDN = {'vendor/three.min.js': 'https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js',
       'vendor/OrbitControls.js': 'https://cdn.jsdelivr.net/npm/three@0.128.0/examples/js/controls/OrbitControls.js'}

ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
ap.add_argument('out', help='folder of the unpacked variant (OUT/docs is written)')
ap.add_argument('--source', default='/home/claude/qc/data', help='source data of the build (default: %(default)s)')
a = ap.parse_args()
out = os.path.join(os.path.abspath(a.out), 'docs')
if os.path.abspath(out) == os.path.abspath(DOCS):
    sys.exit('make_plain: OUT must not be the folder of the packed site')
shutil.rmtree(out, ignore_errors=True)
shutil.copytree(DOCS, out, ignore=lambda d, names: [n for n in names if d == DOCS and n in ('data', 'vendor', 'data.building', 'key.js')])
p = os.path.join(out, 'index.html'); html = open(p, encoding='utf-8').read()
html, n_csp = re.subn(r'<meta http-equiv="Content-Security-Policy"[^>]*>\n', '', html)
n_cdn = 0
for local, url in CDN.items():
    if '<script src="%s"></script>' % local in html:
        html = html.replace('<script src="%s"></script>' % local, '<script src="%s"></script>' % url); n_cdn += 1
if n_csp != 1 or n_cdn != 2:
    sys.exit('make_plain: index.html is not as expected (policy removed: %d, scripts moved to the CDN: %d)' % (n_csp, n_cdn))
open(p, 'w', encoding='utf-8').write(html)
print('make_plain: viewer copied to %s (no Content-Security-Policy, three.js from the CDN)' % out)
r = subprocess.run([sys.executable, os.path.join(HERE, 'build_public.py'), a.source, '--plain', '--docs', out])
sys.exit(r.returncode)
