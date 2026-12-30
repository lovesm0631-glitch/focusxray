# Focus X-Ray

**Before you ship, X-ray. — axe says 0 violations. Now press Tab.**

Focus X-Ray opens your page in a real headless Chromium browser, presses **Tab** one stop at a time, diffs the pixels before and after focus, and grades the things automated rule engines cannot see: **WCAG 2.4.7 (Focus Visible)**, **2.4.11 (Focus Not Obscured)**, **2.4.13 (Focus Appearance)** and **1.4.11 (Non-text Contrast)** — plus tab order and keyboard traps. Every stop leaves evidence: a before | pixel-diff | focus image, a labelled filmstrip, JSON, Markdown for PR comments and a self-contained HTML report.

- 🌐 **Web + Report Studio (100% local in your tab):** https://focusxray.vercel.app · 한국어: https://focusxray.vercel.app/ko · Studio: https://focusxray.vercel.app/studio
- 📦 **CLI (runs straight from GitHub — not published on npm yet):** `npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000`
- 🐙 **Source:** https://github.com/lovesm0631-glitch/focusxray
- 🧹 **Sibling tool — dead CSS:** [CSS X-Ray](https://cssxray.vercel.app) (https://github.com/lovesm0631-glitch/cssxray) finds the CSS rules you can actually delete in a real browser.

---

## What axe cannot see

| Criterion | Level | What Focus X-Ray measures |
| --- | --- | --- |
| **2.4.7 Focus Visible** | A | Real Tab press → did computed focus styles and/or the pixels around the element change? No change = fail. |
| **2.4.11 Focus Not Obscured (Minimum)** | AA | After focus, a 7 × 5 grid of `document.elementFromPoint` hit-tests on the element finds sticky headers, fixed bars, modals or overlays covering it. 100% covered = fail; partial cover = warning (also matters for 2.4.12 AAA). |
| **2.4.13 Focus Appearance** | AAA | Changed-pixel area ÷ element perimeter = effective indicator thickness (needs **≥ 2 CSS px**). Before/after pixel contrast and computed outline/box-shadow/border colors need **≥ 3:1**. |
| **1.4.11 Non-text Contrast** | AA | Focus indicator color vs adjacent backgrounds (computed styles + sampled pixels): below **3:1** = fail. |
| **Tab order** | best practice | Positive `tabindex` values and backwards jumps in DOM order. |
| **Keyboard trap** | A | Tab repeatedly stays on the same element → trap reported, traversal stops, CI fails. |

Axe-core's own maintainers note that axe has **no rules for visible focus indicators** (issue `dequelabs/axe-core#4262`); Lighthouse and pa11y do not test them either, and axe DevTools Pro IGT is a paid product. Focus X-Ray does this one job with real key presses and real pixels.

### Compared with nearby tools

- **telerik/keylens** (2★) tabs through a page in a real browser and reports keyboard traps, but has no before/after pixel diff, no 2.4.11 overlay hit-testing, no 3:1 indicator contrast measurement, no filmstrip and no baseline diff.
- **A11y-Pulse/audits** (22★, ~540 weekly downloads per package) ships separate AST/DOM checks; Focus X-Ray adds pixel-level evidence, named covering elements, a labelled filmstrip, one JSON/Markdown/HTML report and new/fixed/unchanged baseline comparison in one CLI.
- **axe-core / pa11y / Lighthouse** remain great for the 100+ other WCAG rules — keep them, and add Focus X-Ray for keyboard focus.

## Quick start

Focus X-Ray is **not published on npm yet** (`npx focusxray` will 404), so the CLI is installed straight from GitHub (Node 20+). The first run builds `lib/` through the package `prepare` script.

```bash
# A local dev server
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000

# A local folder or HTML file (served on a temporary localhost port)
npx --yes github:lovesm0631-glitch/focusxray ./dist
npx --yes github:lovesm0631-glitch/focusxray ./index.html

# Mobile viewport, Korean report
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --viewport 390x844 --lang ko

# Save a baseline, then gate only NEW issues in CI
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --save-baseline focusxray-baseline.json
npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000 --baseline focusxray-baseline.json --fail-on new
```

Working on the repo instead? `git clone https://github.com/lovesm0631-glitch/focusxray.git && cd focusxray && npm install` builds `lib/` locally — then `npx focusxray http://localhost:3000` (or `node lib/cli/index.js …`) works inside that folder.

### Browser for the CLI

`playwright-core` does not download a browser on its own. Run `npx playwright install chromium`, or point `FOCUSXRAY_CHROME` at a Chromium/Chrome executable. A cached Playwright Chromium under `~/.cache/ms-playwright` is found automatically.

## What the CLI produces (`--out`, default `./focusxray-out`)

| File | Contents |
| --- | --- |
| `focusxray.json` | Full machine-readable report: every stop, computed styles before/after, style changes, pixel measurements, occluded elements, criteria verdicts, issues, tab info, baseline diff. Evidence composites are embedded as data URLs by default (`--no-embed` keeps relative paths). |
| `focusxray.md` | PR comment / GitHub Job Summary Markdown. |
| `focusxray-report.html` | Self-contained HTML report (no scripts, no external resources) — print to PDF from any browser. |
| `filmstrip.png` | Labelled filmstrip of every Tab stop (status, element, failing criteria). |
| `stops/stop-01.png` | Before \| magenta pixel diff \| focus composite for each stop. |
| `stops/stop-01-before.png` `-focus.png` `-diff.png` | Full-resolution crops for the same stop. |

Terminal summary example from the bundled fixture:

```
Focus X-Ray 0.1.0 · tests/fixtures/site · 1280×800
  Score 88/100 (FAIL) · 13 tab stops · 5 failures · 2 warnings · 9 passing stops
  2.4.7 Focus Visible: 1 fail · 0 warn · 12 pass · 0 n/a
  2.4.11 Focus Not Obscured (Minimum): 1 fail · 1 warn · 11 pass · 0 n/a
  2.4.13 Focus Appearance: 2 fail · 1 warn · 9 pass · 1 n/a
  1.4.11 Non-text Contrast: 1 fail · 0 warn · 11 pass · 1 n/a
  ✗ #06 2.4.7 #no-ring — No visible focus change was detected …
  ✗ #11 2.4.11 #under-header — Focused element is entirely hidden by header.site-header (sticky) …
```

### CLI options

```
--out <dir>             Output directory (default: ./focusxray-out)
--max-stops <n>         Maximum Tab presses to trace (default: 30)
--viewport <WxH>        Viewport to test (default: 1280x800, e.g. 390x844 for mobile)
--baseline <file>       Compare with a previous focusxray.json (new / fixed / unchanged)
--save-baseline <file>  Also write this run's focusxray.json to a baseline file
--fail-on <mode>        CI gate: any | critical (2.4.7 / 2.4.11 / keyboard trap) | new (needs baseline) | none
--lang <en|ko>          Report language (default: en)
--json                  Print the full report JSON to stdout
--quiet                 Less console output
--no-embed              Do not embed evidence images as data URLs in focusxray.json
--timeout <ms>          Page navigation timeout (default: 30000)
--wait <ms>             Extra wait after load before the first Tab (default: 300)
```

Exit codes: `0` ok · `1` error · `2` CI gate failed.

`--fail-on any` fails on **violations (fail)** only; warnings (partial occlusion, incomplete measurement when an indicator is partly hidden, positive `tabindex`, DOM order jumps) do not fail CI. `--fail-on critical` checks 2.4.7, 2.4.11 and keyboard traps.

## GitHub Action

`action.yml` is a composite action: it installs Chromium + Focus X-Ray from GitHub, runs the CLI, writes the Markdown to the job summary, comments on the pull request (when `comment: true`), uploads the whole output directory as an artifact, and then applies the CLI exit code so the job fails on your gate.

```yaml
permissions:
  contents: read
  pull-requests: write

jobs:
  focus:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4
      - uses: lovesm0631-glitch/focusxray@main
        with:
          url: https://preview.example.com
          baseline: focusxray-baseline.json
          fail-on: new
          language: ko
```

Inputs: `url` (required), `out`, `max-stops`, `viewport`, `baseline`, `save-baseline`, `fail-on`, `language`, `comment`. A fuller two-job example (desktop + mobile) is in [`docs/github-action-example.yml`](docs/github-action-example.yml).

## Baseline workflow

- Same selector + same criterion code = the same issue fingerprint.
- `--baseline old.json` adds `baseline: { new, fixed, unchanged, scoreDelta, stopCountDelta }` to the JSON and a comparison section to the HTML/Markdown report.
- `--fail-on new` passes when every current issue existed in the baseline, and fails when a new issue appears.
- `--save-baseline file.json` writes this run's report as the next baseline.

On the bundled sample (current page vs previous page): **4 new, 6 fixed, 3 unchanged, score 85 → 88 (+3)**.

## Report Studio (web, 100% local)

Open https://focusxray.vercel.app (or `/ko`) → **Open Report Studio** (`/studio`, `/ko/studio`). It loads a built-in sample produced by the CLI on the bundled fixture, or load your own `focusxray.json` / baseline via the file picker or paste.

- Score, KPI cards and WCAG criteria cards; findings list with jump-to-stop.
- Stop-by-stop evidence (before | diff | focus), filter by violation / warning / passing / criterion, measurements, style changes and HTML snippet.
- **Baseline compare** tab: new / fixed / unchanged and score delta.
- **White-label export** tab: agency name, client, preparer, date, cover note, accent color, attribution toggle, findings-only option. Preview in an iframe, download a self-contained **HTML** report, open a print window for **Print / Save as PDF**, download a **comparison HTML**, or download the current JSON.
- **Pro activation** box: calls `/api/verify-license` (fail-closed). Pro ($9 once, checkout opening soon) removes the attribution line and remembers agency details in this browser. Report Studio is fully usable now without a key.
- Files never leave the tab; there are no analytics or tracking scripts on the site.

`/api/verify-license` is a Vercel Node function: without `GUMROAD_PRODUCT_ID` and `PRO_COOKIE_SECRET` it answers `GET { configured: false }` and `POST 422 not_configured`; with them it verifies via Gumroad, rejects refunded/chargebacked/ended purchases, caps a key at 3 devices and sets a signed http-only `fx_pro` cookie (never the key). Test key hooks are disabled when `VERCEL_ENV=production`.

## Free vs Pro

| | Free | Pro — $9 once (checkout opening soon) |
| --- | --- | --- |
| CLI + GitHub Action (Tab traversal, pixel diff, baseline diff, JSON/Markdown/HTML/filmstrip) | ✅ MIT license | ✅ |
| Report Studio: view, baseline compare, HTML export, print-to-PDF | ✅ in this tab | ✅ in this tab |
| Remove the “Generated with Focus X-Ray” line from client exports | — | ✅ |
| Remember agency / preparer details in this browser | — | ✅ |
| License | MIT CLI + free studio | one seat, commercial use included |

No Gumroad product is linked yet — the Pro checkout is opened in a separate step; no payment is taken on this site.

## How it works

1. **Launch** — headless Chromium through `playwright-core` at the chosen viewport (default 1280×800, devicePixelRatio 1). Before the first Tab it snapshots every focusable candidate's unfocused computed styles and DOM order.
2. **Press Tab once per stop** — real `page.keyboard.press('Tab')`, never `element.focus()` to move between stops. For each stop it captures the focused screenshot, reads the active element (tag, accessible name, unique CSS selector, bounding box, DOM order, `tabindex`, computed styles after focus), and hit-tests a 7 × 5 grid over the element for occlusion.
3. **Capture the unfocused state at the same scroll position** — it briefly blurs the focused element, takes the second screenshot, then refocuses it without scrolling and continues with the next real Tab. That avoids scroll-induced false diffs and isolates only this element's focus change.
4. **Pixel diff** — crop = element box + 16 px (clamped to the viewport). Pixels whose channel delta exceeds 24 become the indicator mask; changed pixels ÷ perimeter = effective thickness; contrast between before/after pixels gives the pixel contrast; computed outline / box-shadow / border / background / color changes give the style contrast. The reported contrast is the larger of the two.
5. **Verdicts** — deterministic rules in `src/core/analyze.ts` produce pass / warn / fail / n/a per stop, a 0–100 weighted score (pass = 1, warn = 0.5, fail = 0, n/a excluded), issue fingerprints and the baseline diff.
6. **Evidence** — before | magenta diff | focus composites per stop, a labelled filmstrip rendered by the same Chromium, Markdown and a self-contained HTML report.

## Privacy & security

- **CLI:** runs on your machine only, makes no network requests on its own, and writes only to `--out`. Your page HTML is not uploaded anywhere.
- **Report Studio:** JSON is read with the browser `File` API and rendered in this tab. No uploads, no account, no analytics or tracking scripts.
- **License endpoint:** fail-closed, http-only signed cookie, key never stored. Reports never reach the server.
- **Report output:** the HTML report contains no scripts, no external stylesheets and only inline data-URL images; every captured field is HTML-escaped.

## Honest limitations

- **An assistant, not a certification.** Only the captured viewport and the Tab path are tested. Manual testing (screen readers, zoom, unusual inputs) is still required.
- **2.4.11 vs 2.4.12.** 2.4.11 (AA) fails only when the focused component is entirely hidden; partial occlusion is reported as a warning because it matters for 2.4.12 (AAA). Viewport clipping is reported separately from author-created occlusion.
- **Focus visible heuristics.** The CLI relies on `document.activeElement` and `:focus-visible` matching; iframes, shadow DOM internals, browser chrome and content inside canvas/video are not traced. When Tab enters an iframe the run stops with a warning.
- **Before-state capture.** To capture the unfocused pixels at the same scroll position, Focus X-Ray blurs and refocuses the active element. On pages with JavaScript `blur`/`focus` handlers that destroy or hide the control, the stop may be incomplete or traversal may stop early with a warning.
- **Contrast approximation.** Computed solid backgrounds, translucent colors, gradients and background images are approximated from computed styles and sampled pixels. Pixel contrast uses the median contrast of changed pixels.
- **2.4.13 thickness.** Effective thickness = changed area ÷ element perimeter; outlines wider than 2 px, inset box-shadows and full background changes pass; an indicator that is fragmented or has gaps may measure differently from a strict perimeter-area calculation. Partly obscured indicators become a warning because the measured area is incomplete.
- **Transitions and animations** can add noise if they are still running 100 ms after Tab; pages with long focus transitions may need `--wait`.
- **Scores are guidance.** Use them for trend and baseline comparison, not as a formal conformance statement.

## Development

```bash
npm install          # playwright-core, pngjs (+ esbuild, typescript)
npm run build        # lib/ (core + CLI) + dist/ (8 pages, assets, API function)
npm run sample       # regenerate src/web/sample-report.json + sample-baseline.json from the fixture
npm test             # build + core unit tests + SEO tests + license tests
npm run test:cli     # 12 real CLI runs against tests/fixtures/site (headless Chromium)
npm run e2e          # Playwright E2E: desktop 1280 + mobile 360/390/412, local server
npm run typecheck    # tsc --noEmit
npm run images       # regenerate og.png, og-en.png, favicon.ico (needs Pillow + CJK font)
```

Bundled fixture pages: `tests/fixtures/site/index.html` (good ring, missing ring, thin low-contrast ring, box-shadow ring, sticky-header occlusion), `legacy.html` (baseline with two older bugs), `trap.html`, `order.html`, `good.html`.

## License

MIT © lovesm0631-glitch. The CLI and GitHub Action are free and open source; Report Studio runs locally in your browser.
