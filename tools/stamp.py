#!/usr/bin/env python3
"""Cache-busting: stamp every local module import (and the page's main.js) with ?v=<version>.

Browsers (and GitHub Pages' ~10 minute cache) otherwise keep running old copies of the
game's JS modules after an update. Run this before committing a change:

    python3 tools/stamp.py
"""
import pathlib, re, time

root = pathlib.Path(__file__).resolve().parent.parent
ver = time.strftime('%Y%m%d%H%M')

# local modules: from './x.js' or './x.js?v=old'  ->  './x.js?v=ver'  (lib/three stays unversioned)
pat = re.compile(r"""(from\s+'\./[\w-]+\.js)(\?v=\w+)?'""")
for f in sorted((root / 'js').glob('*.js')):
    s = f.read_text()
    s2 = pat.sub(lambda m: f"{m.group(1)}?v={ver}'", s)
    s2 = re.sub(r"export const VERSION = '[^']*';", f"export const VERSION = '{ver}';", s2)
    if s2 != s:
        f.write_text(s2)

html = root / 'index.html'
s = html.read_text()
s = re.sub(r'src="js/main\.js(\?v=\w+)?"', f'src="js/main.js?v={ver}"', s)
html.write_text(s)
print('stamped version', ver)
