# T13 · PDF feasibility results

[Reproduction, licensing and fixture runner](../experiments/pdf-feasibility/README.md)
at base fe69c43b00e52abb2c6222a370aead37a75e5b76.

## T13 status and architectural decisions

T13 is approved as a feasibility experiment. Independent visual review passed
for all six pages of the three browser print PDFs: `short-print.pdf` (one page),
`mixed-print.pdf` (one page) and `long-print.pdf` (four pages). The reviewer
verified Hebrew readability, mixed-language measurements, image presentation,
pagination and page numbering. This review covered only the browser print
samples. Production export remains unresolved.

- **Direct PDF download remains mandatory** under [SPEC.md](SPEC.md).
  A user-operated Save as PDF dialog cannot satisfy this requirement.
- The current native jsPDF approach is **not approved for production**.
  Mixed-direction rendering changed the order of fractions, ranges and units.
- Browser print CSS with isolated measurement tokens remains a validated
  fallback candidate for the tested Chromium scenarios only.
- **Final PDF technology selection and visual refinement are deferred to T28.** Any additional PDF
  library or architectural approach requires separate approval before evaluation
  or adoption.
- Preserve logical Unicode text. Avoid manual string reversal and unnecessary
  abstractions.

## Experiment

Both paths consumed the same three synthetic fixtures in samples.js. A4 portrait,
18 mm side margins, light background, olive headings, gold rule and chocolate text
use existing design tokens. The short and mixed samples have a centered 110 mm
photo. The long sample has no photo, 30 ingredient rows and 20 instructions.
Step 10 has 54 explicit lines and spans pages. Other paragraphs wrap naturally.

jsPDF used a static combined Hebrew/Latin Heebo TTF with native logical RTL
input, visual LTR output, symmetric punctuation swapping, right alignment
and splitTextToSize before drawing each line. Basic Hebrew and embedded English
were readable. The ordinary web WOFF2 subsets were not used as TTFs.
The wordmark used standard Times. Chromium used the site font CSS, including
Frank Ruhl Libre, and substituted Liberation Serif for the brand on Linux.

Plain RTL paragraphs alone misordered some numeric tokens in both paths.
The browser reference isolates four measurement patterns using HTML bdi
with dir=ltr. This is a limited fixture demonstration, not general text parsing.
No source strings were reversed. Native jsPDF failed these three checks:

| Logical input | Physical order from left to right in jsPDF | Browser with isolation |
|---|---|---|
| `1½` | `½1` | `1½` |
| `12–15` | `15–12` | `12–15` |
| `200 g` | `g 200` | `200 g` |

## Measurements

One local Chromium 156.0.8078.79 run. Sizes are bytes. Times are milliseconds.

| Sample | Pages each | jsPDF bytes | jsPDF ms | Print bytes | Print ms |
|---|---:|---:|---:|---:|---:|
| Short | 1 | 124893 | 94 | 139356 | 60 |
| Mixed | 1 | 125426 | 75 | 140865 | 48 |
| Long | 4 | 18659 | 80 | 41928 | 68 |

jsPDF timing covers document construction through data URI serialization.
Print timing covers the Playwright PDF call and write after DOM construction.
Neither includes browser startup or shared photo preparation. These are indicative
measurements with different boundaries, not a throughput comparison.
Direct WebP input yielded 547984 and 1230688 bytes for the short document,
respectively. Canvas JPEG quality 0.85 retained 899 × 619 pixels (about 208 ppi)
and reduced both sizes. No visible distortion at review scale.

## Verification

- Automated checks on six PDFs covered A4, page counts, embedded Heebo,
  font coverage, glyph bounds, Hebrew letter counts, image presence and
  credit text. Physical glyph positions passed 5/8 mixed tokens for jsPDF
  and 8/8 for print. The other five tokens were Dark Chocolate, Vanilla Extract,
  180°C, 1.5 and 70%. Matching letter counts alone cannot establish reading order.
- Visual review of rasterized pages found readable Hebrew, intact English phrases,
  no obvious clipping, no blank trailing pages and continuous long instructions.
  jsPDF repeated the brand on continuation pages. Print used CSS page counters.
  The mixed sample explicitly warns against relying on its measurements.
- Poppler extraction confirmed that logical copy order cannot be inferred from
  appearance. In particular the jsPDF extraction showed displaced parentheses.
  Selectable text does not guarantee accessible structure.
- Frontend typecheck, 43 tests and production build passed. Recursive comparison
  with the pre-experiment production browser directory found identical bytes.
  The standalone minified UMD file measured 420165 bytes (132556 gzip) plus
  81684 bytes for the TTF. These are not Angular chunk estimates.
  No production dependency, manifest or lockfile changed.
- Before installation, npm latest and upstream MIT terms were checked for
  4.2.1. GitHub's advisory query for that exact npm version returned no entries.
  The isolated lockfile audit and installed audit with optional dependencies
  omitted reported zero known vulnerabilities. Recheck before reuse.

## Limits

Chromium page.pdf is automation. A frontend cannot assume access to this API,
silent downloads, fixed print margins, background colors, filenames or page
counters through window.print. Windows instructions, other browsers, real print
dialogs, physical output, screen readers, tagged PDF, arbitrary Unicode including
vowel marks, extreme unbroken strings, corrupt images, private uploads and
production performance remain unverified. No servings calculation was tested.

## T28 · Canvas export

T28 resolves the earlier direct-download decision. Chromium shapes Hebrew on one reusable 1680 × 2376 canvas (about 203 dpi on A4, 15.2 MiB RGBA). Directional isolates protect measurements. Wrapping uses measured lines and splits oversized words at grapheme boundaries. Steps can continue across pages. jsPDF 4.2.1 (MIT) packages JPEG pages without laying out text. The frontend audit reported zero known vulnerabilities at evaluation. Optional HTML/SVG conversion modules are unused.

The UTF-8 synthetic probe produced a 272 kB mixed page and a 1.55 MB four-page long recipe. Sampled JS heap after long serialization was about 12.3 MB, excluding native graphics and browser overhead. These samples are not peak-memory guarantees. The service limits retained JPEG payload to 12 MiB and offers explicit print recovery on failure. Raster pages lose selection and document semantics. Browser print remains available for text. Chromium viewport tests and Poppler raster inspection do not establish physical printer or native mobile compatibility.
