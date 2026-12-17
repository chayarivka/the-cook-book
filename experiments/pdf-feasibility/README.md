# T13 · Hebrew PDF feasibility

Run only in this directory. This standalone experiment loads the pinned jsPDF browser
build in Playwright. It uses no Angular imports, routes, user data or external requests
during generation. See [results](../../docs/PDF-FEASIBILITY.md). These are diagnostic
samples with synthetic data. Do not use the mixed jsPDF quantities or times.

## Reproduce

Use Node 24 with npm, Python 3.12 and Chromium. Tested Python packages were
Playwright 1.62.0, PyMuPDF 1.26.6 and fontTools 4.61.1. Use an external output
directory. Existing samples with the same names there will be replaced.
Run Python with assertions enabled.

On the cloud machine with these tools preinstalled, from the repository root:

```sh
cd experiments/pdf-feasibility
npm ci --omit=optional --ignore-scripts
npm audit --omit=optional
python verify.py /tmp/t13-review
```

Windows PowerShell from the repository root, using a separate temporary Python environment:

```powershell
Set-Location experiments/pdf-feasibility
npm.cmd ci --omit=optional --ignore-scripts
npm.cmd audit --omit=optional
py -3.12 -m venv "$env:TEMP\t13-tools"
$python = "$env:TEMP\t13-tools\Scripts\python.exe"
& $python -m pip install playwright==1.62.0 pymupdf==1.26.6 fonttools==4.61.1
& $python -m playwright install chromium
& $python verify.py "$env:TEMP\t13-review"
```

The runner uses chromium on PATH if present, otherwise Playwright's installed browser.
Python and npm packages are local tooling only. The Python versions above describe
the tested environment, not a Windows compatibility guarantee. If a pinned tool is
unavailable on your package index, record any version difference before comparing.
No local web server or backend is required.

Inspect the six PDFs and their page PNGs. Check the ingredient rows and step 4 in
both mixed files at 150% zoom. Inspect step 10 across the page boundaries in both
long files. Try copying the Hebrew and numbers into a plain-text editor.
The runner reports known jsPDF failures and asserts the observed failing set.
A successful run means the experiment reproduced, not that jsPDF passed.
Optional independent inspection on systems with Poppler:

```sh
pdffonts /tmp/t13-review/mixed-jspdf.pdf
pdftotext /tmp/t13-review/mixed-print.pdf -
```

For application regression checks from frontend, run npm run typecheck, npm test,
and npm run build. Compare two clean production browser output directories from
the same checkout and toolchain with git diff --no-index.

## Assets and rights

- [Heebo Regular](https://github.com/OdedEzer/heebo/blob/76c7d538568d3e6d7f052a12c5675c84430df25f/fonts/ttf/Heebo-Regular.ttf)
  acquired 2026-12-17, unmodified static TrueType. Copyright 2014 The Heebo
  Project Authors. [Upstream license](https://github.com/OdedEzer/heebo/blob/76c7d538568d3e6d7f052a12c5675c84430df25f/OFL.txt)
  included as OFL.txt (SIL OFL 1.1, whitespace normalized). SHA-256
  e9dc1958e6a5aec129ee79f01e9cfb442680b73bf6c72964137daa581a3afd62.
  Embedding is permitted. OS/2 fsType is zero.
- Print uses existing Heebo and Frank Ruhl Libre WOFF2 subsets under their
  accompanying OFL licenses in frontend/public/fonts. No Georgia file is supplied.
- [Crêpes photo and credit](../../frontend/public/images/landing/LICENSES.md)
  by Ralph Davidovits (Silomia), CC BY 4.0. The samples with a photo carry
  attribution, source, license link and a conversion notice inside the PDF.
- [jsPDF 4.2.1 MIT license](https://github.com/parallax/jsPDF/blob/v4.2.1/LICENSE).
  Use the npm distribution with its notices. No library bundle is committed.
