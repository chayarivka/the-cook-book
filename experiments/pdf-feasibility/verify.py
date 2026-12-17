"""Generate the six local proofs. Pass an external output directory."""
import base64
import hashlib
import shutil
import sys
import time
from collections import Counter
from pathlib import Path

import pymupdf as pdf
from fontTools.ttLib import TTFont
from playwright.sync_api import sync_playwright

here = Path(__file__).resolve().parent
frontend = here.parents[1] / 'frontend'
out = Path(sys.argv[1]).resolve()
out.mkdir(parents=True, exist_ok=True)
font = here / 'Heebo-Regular.ttf'
assert hashlib.sha256(font.read_bytes()).hexdigest() == 'e9dc1958e6a5aec129ee79f01e9cfb442680b73bf6c72964137daa581a3afd62'
cmap = TTFont(font).getBestCmap()
photo = (frontend / 'public/images/landing/crepe.webp').read_bytes()
html = f'''<!doctype html><html lang="he" dir="rtl"><meta charset="utf-8">
<header dir="ltr">THE COOK BOOK</header>
<img alt="קרפים" src="data:image/webp;base64,{base64.b64encode(photo).decode()}">'''


def inspect(path, text, elapsed):
    doc = pdf.open(path)
    print(path.name, len(doc), 'pages', path.stat().st_size, 'bytes', round(elapsed), 'ms')
    assert (len(doc) > 1) == ('long' in path.name)
    assert bool(doc[0].get_images()) == ('long' not in path.name)
    if 'long' not in path.name:
        assert 'Davidovits' in doc[0].get_text() and 'CC BY 4.0' in doc[0].get_text()
    if 'mixed' in path.name:
        # Check physical glyph positions, independent of viewer copy/paste heuristics.
        rows = {}
        for span in doc[0].get_texttrace():
            for code, _, (x, y), _ in span['chars']:
                rows.setdefault(round(y), []).append((x, chr(code)))
        visual = '\n'.join(''.join(c for _, c in sorted(row)) for row in rows.values())
        tokens = ['Dark Chocolate', 'Vanilla Extract', '180°C', '1.5', '70%', '1½', '12–15', '200 g']
        failed = [token for token in tokens if token not in visual]
        print('  LTR tokens failing visual order:', failed)
        # Characterize the blocker. An improvement also requires a fresh review.
        assert failed == (['1½', '12–15', '200 g'] if 'jspdf' in path.name else [])
    extracted = ''
    for page in doc:
        assert abs(page.rect.width - 595) < 2 and abs(page.rect.height - 842) < 2
        assert any('Heebo' in f[3] and doc.extract_font(f[0])[3] for f in page.get_fonts())
        assert len(page.get_text().strip()) > 30
        extracted += page.get_text()
        for span in page.get_texttrace():
            for _, glyph, _, box in span['chars']:
                assert glyph and pdf.Rect(box) in page.rect, box
        for block in page.get_text('blocks'):
            assert pdf.Rect(block[:4]) in page.rect, block
        page.get_pixmap(matrix=pdf.Matrix(1.5, 1.5)).save(out / f'{path.stem}-{page.number+1}.png')
    assert '\ufffd' not in extracted
    # Character counts catch dropped Hebrew content independently of bidi extraction order.
    hebrew = lambda s: Counter(c for c in s if 'א' <= c <= 'ת')
    assert hebrew(text) == hebrew(extracted), (hebrew(text)-hebrew(extracted),hebrew(extracted)-hebrew(text))
    assert all(ord(c) in cmap for c in text if not c.isspace())


with sync_playwright() as pw:
    browser = pw.chromium.launch(executable_path=shutil.which('chromium'))
    print('Chromium', browser.version)
    for name in ('short', 'mixed', 'long'):
        page = browser.new_page()
        page.route('**/*', lambda r: r.abort())
        page.set_content(html)
        page.emulate_media(media='print')
        for file in (frontend/'src/styles/tokens.css', frontend/'src/styles/typography.css', here/'print.css'):
            css = file.read_text(encoding='utf8')
            for woff in (frontend/'public/fonts').glob('*/*.woff2'):
                css = css.replace('/fonts/' + woff.parent.name + '/' + woff.name,
                                  'data:font/woff2;base64,' + base64.b64encode(woff.read_bytes()).decode())
            page.add_style_tag(content=css)
        page.add_script_tag(path=here/'node_modules/jspdf/dist/jspdf.umd.min.js')
        page.add_script_tag(path=here/'samples.js')
        result = page.evaluate('args=>render(...args)', [name, base64.b64encode(font.read_bytes()).decode()])
        js = out/f'{name}-jspdf.pdf'
        js.write_bytes(base64.b64decode(result['data']))
        ref = out/f'{name}-print.pdf'
        start = time.perf_counter()
        page.pdf(path=ref, prefer_css_page_size=True)
        elapsed = (time.perf_counter()-start)*1000
        inspect(js, result['text'], result['ms'])
        inspect(ref, result['text'], elapsed)
        page.close()
