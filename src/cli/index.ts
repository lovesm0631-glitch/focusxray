#!/usr/bin/env node
// Focus X-Ray CLI — `npx --yes github:lovesm0631-glitch/focusxray http://localhost:3000`
// Opens the page in real headless Chromium, presses Tab one stop at a time, diffs the pixels
// before/after focus and grades WCAG 2.4.7 / 2.4.11 / 2.4.13 / 1.4.11 with evidence images.
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';
import {
  analyzeFocus,
  attachBaseline,
  buildHtmlReport,
  buildMarkdownReport,
  contrastBetween,
  contrastOver,
  colorsInShadow,
  evaluateGate,
  parseFailOn,
  parsePx,
  parseReportJson,
  terminalSummary,
  type FocusObservation,
  type FocusReport,
  type RawStop,
  type Rect,
  type StyleChange,
  type ViewportSpec,
  type Lang,
} from '../core/index';
import { VERSION, findChromeExecutable } from './cli-core';

export { VERSION, findChromeExecutable };

/* ------------------------------- arg parsing ------------------------------- */

export interface CliArgs {
  target: string;
  out: string;
  maxStops: number;
  viewport: ViewportSpec;
  baseline: string | null;
  saveBaseline: string | null;
  failOn: string;
  lang: Lang;
  json: boolean;
  quiet: boolean;
  embed: boolean;
  timeout: number;
  wait: number;
  help: boolean;
  version: boolean;
}

export function parseCliArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    target: '',
    out: 'focusxray-out',
    maxStops: 30,
    viewport: { id: '1280x800', width: 1280, height: 800 },
    baseline: null,
    saveBaseline: null,
    failOn: 'none',
    lang: 'en',
    json: false,
    quiet: false,
    embed: true,
    timeout: 30000,
    wait: 300,
    help: false,
    version: false,
  };
  const valueFlags = new Set(['--out', '--max-stops', '--viewport', '--baseline', '--save-baseline', '--fail-on', '--lang', '--timeout', '--wait']);
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') args.help = true;
    else if (a === '--version' || a === '-v') args.version = true;
    else if (a === '--json') args.json = true;
    else if (a === '--quiet' || a === '-q') args.quiet = true;
    else if (a === '--no-embed') args.embed = false;
    else if (valueFlags.has(a)) {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${a}`);
      if (a === '--out') args.out = v;
      else if (a === '--max-stops') {
        const n = parseInt(v, 10);
        if (!Number.isFinite(n) || n < 1) throw new Error(`--max-stops must be a positive integer (got "${v}")`);
        args.maxStops = Math.min(500, n);
      } else if (a === '--viewport') {
        const m = v.match(/^(\d+)(?:x(\d+))?$/i);
        if (!m) throw new Error(`Bad --viewport "${v}" (use 1280x800 or 390x844)`);
        const width = Number(m[1]);
        const height = m[2] ? Number(m[2]) : width >= 1000 ? 800 : 844;
        if (width < 200 || height < 200 || width > 4000 || height > 4000) throw new Error(`--viewport out of range: ${v}`);
        args.viewport = { id: `${width}x${height}`, width, height };
      } else if (a === '--baseline') args.baseline = v;
      else if (a === '--save-baseline') args.saveBaseline = v;
      else if (a === '--fail-on') args.failOn = v;
      else if (a === '--lang') args.lang = v === 'ko' ? 'ko' : 'en';
      else if (a === '--timeout') args.timeout = Math.max(1000, parseInt(v, 10) || 30000);
      else if (a === '--wait') args.wait = Math.max(0, parseInt(v, 10) || 0);
    } else if (a.startsWith('-')) {
      throw new Error(`Unknown option: ${a}`);
    } else if (!args.target) {
      args.target = a;
    } else {
      throw new Error(`Unexpected argument: ${a}`);
    }
  }
  return args;
}

const HELP = `Focus X-Ray ${VERSION} — Before you ship, X-ray. axe says 0 violations. Now press Tab.

Usage
  npx --yes github:lovesm0631-glitch/focusxray <URL | file.html | directory> [options]
  In a cloned repo (after npm install): npx focusxray <URL | file.html | directory> [options]

Options
  --out <dir>             Output directory (default: ./focusxray-out)
  --max-stops <n>         Maximum Tab presses to trace (default: 30)
  --viewport <WxH>        Viewport to test (default: 1280x800, e.g. 390x844 for mobile)
  --baseline <file>       Compare with a previous focusxray.json (new / fixed / unchanged)
  --save-baseline <file>  Also write this run's focusxray.json to a baseline file
  --fail-on <mode>        CI gate: any | critical (2.4.7/2.4.11/trap) | new (needs baseline) | none
  --lang <en|ko>          Report language (default: en)
  --json                  Print the full report JSON to stdout
  --quiet                 Less console output
  --no-embed              Do not embed evidence images as data URLs in focusxray.json
  --timeout <ms>          Page navigation timeout (default: 30000)
  --wait <ms>             Extra wait after load before the first Tab (default: 300)

Outputs (in --out)
  focusxray.json          machine-readable report (stops, verdicts, measurements, baseline)
  focusxray.md            PR-comment / job-summary Markdown
  focusxray-report.html   self-contained HTML report (print to PDF from any browser)
  filmstrip.png           labelled filmstrip of every Tab stop
  stops/stop-01.png       before | pixel diff | focus evidence per stop (+ -before/-focus/-diff PNG)

Exit codes: 0 ok · 1 error · 2 CI gate failed

Environment
  FOCUSXRAY_CHROME       Chromium / Chrome executable path (auto-detected from Playwright cache)
`;

/* ------------------------------ local server ------------------------------- */

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
};

async function startStaticServer(rootDir: string): Promise<{ server: http.Server; port: number }> {
  const server = http.createServer((req, res) => {
    try {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      let rel = decodeURIComponent(u.pathname);
      if (rel.endsWith('/')) rel += 'index.html';
      const file = path.resolve(rootDir, `.${rel}`);
      if (!file.startsWith(path.resolve(rootDir))) {
        res.writeHead(403);
        res.end('forbidden');
        return;
      }
      fs.readFile(file, (err, data) => {
        if (err) {
          res.writeHead(404, { 'Content-Type': 'text/plain' });
          res.end('not found');
          return;
        }
        res.writeHead(200, { 'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' });
        res.end(data);
      });
    } catch {
      res.writeHead(500);
      res.end('error');
    }
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', () => resolve()));
  const addr = server.address();
  const port = typeof addr === 'object' && addr ? addr.port : 0;
  return { server, port };
}

function resolveTarget(target: string): { kind: 'url' | 'server'; baseUrl?: string; root?: string; entry?: string; missing?: boolean } {
  if (/^https?:\/\//i.test(target)) return { kind: 'url', baseUrl: target };
  const abs = path.resolve(target);
  if (!fs.existsSync(abs)) return { kind: 'server', missing: true };
  const st = fs.statSync(abs);
  if (st.isDirectory()) {
    let entry = 'index.html';
    if (!fs.existsSync(path.join(abs, entry))) {
      const htmls = fs.readdirSync(abs).filter((f) => /\.html?$/i.test(f)).sort();
      if (!htmls.length) return { kind: 'server', missing: true };
      entry = htmls[0];
    }
    return { kind: 'server', root: abs, entry };
  }
  return { kind: 'server', root: path.dirname(abs), entry: path.basename(abs) };
}

/* ------------------------------ pixel utilities ---------------------------- */

const STYLE_PROPS = [
  'outlineStyle',
  'outlineWidth',
  'outlineColor',
  'outlineOffset',
  'boxShadow',
  'borderTopStyle',
  'borderTopWidth',
  'borderTopColor',
  'borderRightStyle',
  'borderRightWidth',
  'borderRightColor',
  'borderBottomStyle',
  'borderBottomWidth',
  'borderBottomColor',
  'borderLeftStyle',
  'borderLeftWidth',
  'borderLeftColor',
  'backgroundColor',
  'color',
  'textDecorationLine',
  'textDecorationColor',
  'textDecorationThickness',
  'textUnderlineOffset',
  'transform',
  'filter',
  'opacity',
];

function round(n: number, d = 2): number {
  const p = Math.pow(10, d);
  return Math.round(n * p) / p;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function diffStyles(before: Record<string, string> | undefined, after: Record<string, string>): StyleChange[] {
  if (!before || !Object.keys(before).length) return [];
  const out: StyleChange[] = [];
  for (const p of STYLE_PROPS) {
    const b = before[p] ?? '';
    const a = after[p] ?? '';
    if (b !== a) out.push({ property: p, before: b, after: a });
  }
  return out;
}

function cropPng(src: PNG, x: number, y: number, w: number, h: number): PNG {
  const out = new PNG({ width: w, height: h });
  for (let row = 0; row < h; row++) {
    const srcStart = ((y + row) * src.width + x) * 4;
    const dstStart = row * w * 4;
    src.data.copy(out.data, dstStart, srcStart, srcStart + w * 4);
  }
  return out;
}

function resizeFit(src: PNG, maxW: number, maxH: number): PNG {
  const scale = Math.min(1, maxW / src.width, maxH / src.height);
  if (scale >= 1) return src;
  const w = Math.max(1, Math.round(src.width * scale));
  const h = Math.max(1, Math.round(src.height * scale));
  const out = new PNG({ width: w, height: h });
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = Math.min(src.width - 1, Math.floor((x / w) * src.width));
      const sy = Math.min(src.height - 1, Math.floor((y / h) * src.height));
      const si = (sy * src.width + sx) * 4;
      const di = (y * w + x) * 4;
      out.data[di] = src.data[si];
      out.data[di + 1] = src.data[si + 1];
      out.data[di + 2] = src.data[si + 2];
      out.data[di + 3] = 255;
    }
  }
  return out;
}

function compositePanels(panels: PNG[], gap = 8, bg = [226, 224, 232]): PNG {
  const maxH = Math.max(...panels.map((p) => p.height));
  const width = panels.reduce((n, p) => n + p.width, 0) + gap * (panels.length + 1);
  const height = maxH + gap * 2;
  const out = new PNG({ width, height });
  for (let i = 0; i < out.data.length; i += 4) {
    out.data[i] = bg[0];
    out.data[i + 1] = bg[1];
    out.data[i + 2] = bg[2];
    out.data[i + 3] = 255;
  }
  let x = gap;
  for (const p of panels) {
    const y = gap + Math.floor((maxH - p.height) / 2);
    for (let row = 0; row < p.height; row++) {
      const srcStart = row * p.width * 4;
      const dstStart = ((y + row) * width + x) * 4;
      p.data.copy(out.data, dstStart, srcStart, srcStart + p.width * 4);
    }
    x += p.width + gap;
  }
  return out;
}

interface CropAnalysis {
  pixels: RawStop['pixels'];
  mask: Uint8Array;
  crop: { x: number; y: number; w: number; h: number };
  cropPx: { x: number; y: number; w: number; h: number };
  scale: number;
}

function analyzePixels(
  pre: PNG,
  post: PNG,
  rect: Rect,
  prevRect: Rect | null,
  viewport: { width: number; height: number }
): CropAnalysis {
  const scale = pre.width / viewport.width || 1;
  const pad = 16;
  // Clamp crop to viewport.
  let cx1 = clamp(Math.floor(rect.x - pad), 0, viewport.width);
  let cy1 = clamp(Math.floor(rect.y - pad), 0, viewport.height);
  let cx2 = clamp(Math.ceil(rect.x + rect.width + pad), 0, viewport.width);
  let cy2 = clamp(Math.ceil(rect.y + rect.height + pad), 0, viewport.height);
  if (rect.width <= 0 || rect.height <= 0 || cx2 - cx1 < 8 || cy2 - cy1 < 8) {
    // Off-screen / zero-size element: sample a small band near the viewport center.
    const midX = clamp(Math.round(rect.x + rect.width / 2), 0, viewport.width);
    const midY = clamp(Math.round(rect.y + rect.height / 2), 0, viewport.height);
    cx1 = clamp(midX - 80, 0, viewport.width);
    cx2 = clamp(midX + 80, 0, viewport.width);
    cy1 = clamp(midY - 40, 0, viewport.height);
    cy2 = clamp(midY + 40, 0, viewport.height);
  }
  const crop = { x: cx1, y: cy1, w: Math.max(1, cx2 - cx1), h: Math.max(1, cy2 - cy1) };
  const sx = Math.round(crop.x * scale);
  const sy = Math.round(crop.y * scale);
  const wPx = Math.min(pre.width - sx, Math.round(crop.w * scale));
  const hPx = Math.min(pre.height - sy, Math.round(crop.h * scale));
  const mask = new Uint8Array(wPx * hPx);
  const ratios: number[] = [];
  let changed = 0;
  let total = 0;
  let minX = wPx;
  let minY = hPx;
  let maxX = -1;
  let maxY = -1;
  const prevExpand = prevRect ? 6 : 0;
  for (let y = 0; y < hPx; y++) {
    const py = sy + y;
    const pageY = py / scale;
    for (let x = 0; x < wPx; x++) {
      const px = sx + x;
      const pageX = px / scale;
      // Skip pixels that belong only to the previously focused element (its ring disappearing).
      if (
        prevRect &&
        pageX >= prevRect.x - prevExpand &&
        pageX <= prevRect.x + prevRect.width + prevExpand &&
        pageY >= prevRect.y - prevExpand &&
        pageY <= prevRect.y + prevRect.height + prevExpand &&
        !(pageX >= rect.x && pageX <= rect.x + rect.width && pageY >= rect.y && pageY <= rect.y + rect.height)
      ) {
        continue;
      }
      total++;
      const i = (py * pre.width + px) * 4;
      const dr = Math.abs(pre.data[i] - post.data[i]);
      const dg = Math.abs(pre.data[i + 1] - post.data[i + 1]);
      const db = Math.abs(pre.data[i + 2] - post.data[i + 2]);
      if (Math.max(dr, dg, db) > 24) {
        changed++;
        mask[y * wPx + x] = 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
        const c1 = { r: pre.data[i], g: pre.data[i + 1], b: pre.data[i + 2], a: 1 };
        const c2 = { r: post.data[i], g: post.data[i + 1], b: post.data[i + 2], a: 1 };
        ratios.push(contrastBetweenRgba(c1, c2));
      }
    }
  }
  ratios.sort((a, b) => a - b);
  const pick = (q: number) => (ratios.length ? ratios[Math.min(ratios.length - 1, Math.max(0, Math.floor(q * (ratios.length - 1))))] : null);
  const pixelContrast = ratios.length ? round(pick(0.5)!, 2) : null;
  const pixelContrastP90 = ratios.length ? round(pick(0.9)!, 2) : null;
  const perim = 2 * (rect.width + rect.height);
  const area = changed / (scale * scale);
  const thickness = perim > 0 ? round(area / perim, 2) : 0;
  const diffBBox =
    maxX >= 0
      ? {
          x: round(crop.x + minX / scale, 1),
          y: round(crop.y + minY / scale, 1),
          width: round((maxX - minX + 1) / scale, 1),
          height: round((maxY - minY + 1) / scale, 1),
        }
      : null;
  return {
    crop: { x: crop.x, y: crop.y, w: crop.w, h: crop.h },
    cropPx: { x: sx, y: sy, w: wPx, h: hPx },
    scale,
    mask,
    pixels: {
      crop: { x: crop.x, y: crop.y, width: crop.w, height: crop.h },
      cropPixels: { width: wPx, height: hPx },
      changedPixels: changed,
      totalPixels: total,
      changedPercent: total ? round((changed / total) * 100, 2) : 0,
      diffBBox,
      indicatorArea: round(area, 1),
      perimeter: round(perim, 1),
      thickness,
      pixelContrast,
      pixelContrastP90,
      styleContrast: null,
      contrast: pixelContrast,
      indicatorType: null,
      indicatorColor: null,
      indicatorWidth: null,
      effectiveBg: null,
    },
  };
}

function contrastBetweenRgba(a: { r: number; g: number; b: number; a: number }, b: { r: number; g: number; b: number; a: number }): number {
  const lum = (c: { r: number; g: number; b: number }) => {
    const f = (v: number) => {
      const s = v / 255;
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const l1 = lum(a);
  const l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

function diffHeatmap(cropPre: PNG, mask: Uint8Array, wPx: number, hPx: number): PNG {
  const out = new PNG({ width: wPx, height: hPx });
  for (let y = 0; y < hPx; y++) {
    for (let x = 0; x < wPx; x++) {
      const i = (y * wPx + x) * 4;
      if (mask[y * wPx + x]) {
        out.data[i] = 255;
        out.data[i + 1] = 0;
        out.data[i + 2] = 200;
        out.data[i + 3] = 255;
      } else {
        const g = Math.round((cropPre.data[i] + cropPre.data[i + 1] + cropPre.data[i + 2]) / 3);
        const v = Math.round(180 + g * 0.25);
        out.data[i] = v;
        out.data[i + 1] = v;
        out.data[i + 2] = v;
        out.data[i + 3] = 255;
      }
    }
  }
  return out;
}

function computeStyleContrast(info: any): { styleContrast: number | null; indicatorType: string | null; indicatorColor: string | null; indicatorWidth: number | null; effectiveBg: string | null } {
  const before: Record<string, string> = info.before || {};
  const after: Record<string, string> = info.after || {};
  const hasBefore = Object.keys(before).length > 0;
  const bgSelf = info.bgSelf || 'rgb(255, 255, 255)';
  const bgParent = info.bgParent || bgSelf;
  const changed = (p: string) => !hasBefore || (before[p] ?? '') !== (after[p] ?? '');
  const maxOver = (color: string | null | undefined): number => {
    if (!color) return 0;
    return Math.max(contrastOver(color, bgSelf) || 0, contrastOver(color, bgParent) || 0);
  };
  const candidates: { type: string; color: string | null; width: number | null; contrast: number }[] = [];

  if (after.outlineStyle && after.outlineStyle !== 'none' && parsePx(after.outlineWidth) > 0 && (changed('outlineStyle') || changed('outlineWidth') || changed('outlineColor'))) {
    const c = maxOver(after.outlineColor);
    candidates.push({ type: 'outline', color: after.outlineColor || null, width: parsePx(after.outlineWidth), contrast: c });
  }
  if (after.boxShadow && after.boxShadow !== 'none' && changed('boxShadow')) {
    for (const col of colorsInShadow(after.boxShadow)) {
      candidates.push({ type: 'box-shadow', color: col, width: null, contrast: maxOver(col) });
    }
  }
  for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
    const wKey = `border${side}Width`;
    const sKey = `border${side}Style`;
    const cKey = `border${side}Color`;
    if (after[sKey] && after[sKey] !== 'none' && parsePx(after[wKey]) > 0 && (changed(wKey) || changed(sKey) || changed(cKey))) {
      const c = Math.max(maxOver(after[cKey]), contrastBetween(before[cKey], after[cKey]) || 0);
      candidates.push({ type: 'border', color: after[cKey] || null, width: parsePx(after[wKey]), contrast: c });
    }
  }
  if (changed('backgroundColor')) {
    const c = contrastBetween(before.backgroundColor, after.backgroundColor);
    if (c != null) candidates.push({ type: 'background-color', color: after.backgroundColor || null, width: null, contrast: c });
  }
  if (changed('color')) {
    const c = contrastBetween(before.color, after.color);
    if (c != null) candidates.push({ type: 'color', color: after.color || null, width: null, contrast: c });
  }
  if (changed('textDecorationLine') || changed('textDecorationColor') || changed('textDecorationThickness')) {
    const c = contrastBetween(before.textDecorationColor || before.color, after.textDecorationColor || after.color);
    if (c != null) candidates.push({ type: 'text-decoration', color: after.textDecorationColor || after.color || null, width: parsePx(after.textDecorationThickness), contrast: c });
  }
  const best = candidates.sort((a, b) => b.contrast - a.contrast)[0];
  return {
    styleContrast: best ? round(best.contrast, 2) : null,
    indicatorType: best ? best.type : null,
    indicatorColor: best ? best.color : null,
    indicatorWidth: best ? best.width : null,
    effectiveBg: bgParent,
  };
}

/* -------------------------------- captions --------------------------------- */

function filmstripHtml(report: FocusReport, dataUrls: Map<number, string>, lang: Lang): string {
  const ko = lang === 'ko';
  const colorFor = (s: string) => (s === 'fail' ? '#C42B1C' : s === 'warn' ? '#8A5300' : '#0E700E');
  const softFor = (s: string) => (s === 'fail' ? '#FDE7E9' : s === 'warn' ? '#FFF4CE' : '#E8F5E8');
  const cells = report.stops
    .map((s) => {
      const img = dataUrls.get(s.index);
      if (!img) return '';
      const label = `${ko ? '위반' : 'FAIL'}`;
      const st = s.status === 'fail' ? label : s.status === 'warn' ? (ko ? '주의' : 'WARN') : ko ? '통과' : 'PASS';
      const bits: string[] = [];
      if (s.criteria['2.4.7'].status === 'fail') bits.push('2.4.7');
      if (s.criteria['2.4.11'].status !== 'pass') bits.push('2.4.11');
      if (s.criteria['1.4.11'].status === 'fail') bits.push('1.4.11');
      if (s.criteria['2.4.13'].status === 'fail') bits.push('2.4.13');
      return `<figure class="cell" style="border-color:${colorFor(s.status)}">
        <img src="${img}" alt="">
        <figcaption><b>#${String(s.index).padStart(2, '0')}</b> <span class="tag">&lt;${escapeHtmlCli(s.tag)}&gt;</span> <span class="nm">${escapeHtmlCli((s.name || s.selector).slice(0, 38))}</span><span class="st" style="background:${softFor(s.status)};color:${colorFor(s.status)}">${st}${bits.length ? ' · ' + bits.join(' ') : ''}</span></figcaption>
      </figure>`;
    })
    .join('');
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>
    *{box-sizing:border-box}body{margin:0;padding:18px;background:#f6f5f9;font-family:'Segoe UI',Pretendard,-apple-system,'Apple SD Gothic Neo',sans-serif;color:#17161a}
    .head{display:flex;justify-content:space-between;align-items:baseline;gap:12px;margin:0 0 12px}
    .head h1{font-size:17px;margin:0;letter-spacing:-.02em}.head span{font-size:12px;color:#6c6b75;font-weight:700}
    .grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
    .cell{margin:0;background:#fff;border:1px solid #e2e0e8;border-top:4px solid;border-radius:9px;overflow:hidden}
    .cell img{display:block;width:100%;height:auto;background:#fff}
    figcaption{display:flex;flex-wrap:wrap;align-items:center;gap:4px 6px;padding:6px 8px;font-size:10.5px;border-top:1px solid #eceaf0;line-height:1.25}
    .cell b{font-variant-numeric:tabular-nums}.tag{font-family:Consolas,monospace;color:#4b4a52}.nm{flex:1;min-width:0;color:#4b4a52;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .st{padding:1px 6px;border-radius:999px;font-weight:800;font-size:9.5px;white-space:nowrap}
    </style></head><body>
    <div class="head"><h1>Focus X-Ray — ${ko ? '탭 스톱 필름스트립' : 'Tab-stop filmstrip'}</h1><span>${escapeHtmlCli(report.viewport.width + '×' + report.viewport.height)} · ${report.summary.score}/100</span></div>
    <div class="grid">${cells}</div></body></html>`;
}

function escapeHtmlCli(s: any): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/* ----------------------------------- main ---------------------------------- */

export interface RunResult {
  exitCode: number;
  report?: FocusReport;
  outDir?: string;
  files?: string[];
  gate?: { passed: boolean; mode: string; message: string } | null;
}

export async function runCli(argv: string[], log: (s: string) => void = console.log): Promise<RunResult> {
  const args = parseCliArgs(argv);
  if (args.help) {
    log(HELP);
    return { exitCode: 0 };
  }
  if (args.version) {
    log(VERSION);
    return { exitCode: 0 };
  }
  if (!args.target) throw new Error('No target given. Usage: npx --yes github:lovesm0631-glitch/focusxray <URL | file.html | directory> [options] (see --help)');
  const gateMode = parseFailOn(args.failOn);

  const resolved = resolveTarget(args.target);
  if (resolved.missing) throw new Error(`Target not found: ${args.target}`);
  let server: http.Server | null = null;
  let baseUrl = resolved.baseUrl || '';
  if (resolved.kind === 'server') {
    const s = await startStaticServer(resolved.root!);
    server = s.server;
    baseUrl = `http://127.0.0.1:${s.port}/${encodeURIComponent(resolved.entry || 'index.html').replace(/%2F/g, '/')}`;
  }

  const execPath = findChromeExecutable();
  if (!execPath) throw new Error('Chromium was not found. Run `npx playwright install chromium` or set FOCUSXRAY_CHROME to a Chromium/Chrome executable path.');
  const { chromium } = await import('playwright-core');
  const browser = await chromium.launch({
    headless: true,
    executablePath: execPath,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });

  const warnings: string[] = [];
  const stops: RawStop[] = [];
  const evidence = new Map<
    number,
    { compositeDataUrl: string; compositeBuf: Buffer; beforeBuf: Buffer; focusBuf: Buffer; diffBuf: Buffer }
  >();

  try {
    const context = await browser.newContext({
      viewport: { width: args.viewport.width, height: args.viewport.height },
      deviceScaleFactor: 1,
      locale: 'en-US',
    });
    const page = await context.newPage();
    page.setDefaultTimeout(args.timeout);
    page.on('pageerror', (e: any) => warnings.push(`Page script error: ${e && e.message ? e.message : e}`));

    await page.goto(baseUrl, { waitUntil: 'load', timeout: args.timeout });
    try {
      await page.waitForLoadState('networkidle', { timeout: 3000 });
    } catch {
      /* long-polling pages never go idle */
    }
    await page.waitForTimeout(args.wait);
    const pageTitle: string = await page.title().catch(() => '');
    const userAgent: string = await page.evaluate(() => navigator.userAgent).catch(() => '');
    const dpr: number = await page.evaluate(() => window.devicePixelRatio || 1).catch(() => 1);

    // Snapshot every focusable candidate before any Tab press (unfocused computed styles + DOM order).
    await page.evaluate((props: string[]) => {
      const SEL = 'a[href], area[href], button, input:not([type="hidden"]), select, textarea, iframe, summary, [tabindex], [contenteditable="true"], audio[controls], video[controls]';
      const snap = (el: Element) => {
        const cs = getComputedStyle(el);
        const o: Record<string, string> = {};
        for (const p of props) o[p] = String((cs as any)[p] ?? '');
        return o;
      };
      const list: Element[] = [];
      for (const el of Array.from(document.querySelectorAll(SEL))) {
        if ((el as HTMLButtonElement).disabled) continue;
        if (el.hasAttribute('inert')) continue;
        const ti = el.getAttribute('tabindex');
        if (ti !== null) {
          const n = parseInt(ti, 10);
          if (Number.isFinite(n) && n < 0) continue;
        }
        const cs = getComputedStyle(el);
        if (cs.display === 'none' || cs.visibility === 'hidden') continue;
        list.push(el);
      }
      const wm = new WeakMap<Element, Record<string, string>>();
      const order = new WeakMap<Element, number>();
      const anc = new WeakMap<Element, Record<string, string>[]>();
      list.forEach((el, i) => {
        wm.set(el, snap(el));
        order.set(el, i);
        const arr: Record<string, string>[] = [];
        let n: Element | null = el.parentElement;
        for (let k = 0; k < 3 && n; k++, n = n.parentElement) arr.push(snap(n));
        anc.set(el, arr);
      });
      (window as any).__fxProbe = { wm, order, anc, snap, count: list.length };
    }, STYLE_PROPS);

    const describeActive = () =>
      page.evaluate((props: string[]) => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el === document.documentElement) return { end: true } as any;
        if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') return { iframe: true } as any;
        const probe: any = (window as any).__fxProbe || {};
        const snap = (node: Element) => {
          const cs = getComputedStyle(node);
          const o: Record<string, string> = {};
          for (const p of props) o[p] = String((cs as any)[p] ?? '');
          return o;
        };
        const cssEscape = (s: string) => (window as any).CSS && (window as any).CSS.escape ? (window as any).CSS.escape(s) : s.replace(/[^a-zA-Z0-9_-]/g, '\\$&');
        const cssPath = (node: Element): string => {
          if (node.id && document.querySelectorAll('#' + cssEscape(node.id)).length === 1) return '#' + cssEscape(node.id);
          const parts: string[] = [];
          let n: Element | null = node;
          while (n && n.nodeType === 1 && n !== document.documentElement) {
            if (n.id && document.querySelectorAll('#' + cssEscape(n.id)).length === 1) {
              parts.unshift('#' + cssEscape(n.id));
              break;
            }
            let sel = n.tagName.toLowerCase();
            if (n.classList && n.classList.length) {
              sel += '.' + Array.from(n.classList).slice(0, 2).map(cssEscape).join('.');
            }
            const parent = n.parentElement;
            if (parent) {
              const sibs = Array.from(parent.children).filter((c) => c.tagName === n!.tagName);
              if (sibs.length > 1) sel += `:nth-of-type(${sibs.indexOf(n) + 1})`;
            }
            parts.unshift(sel);
            n = n.parentElement;
          }
          const out = parts.join(' > ') || node.tagName.toLowerCase();
          try {
            if (document.querySelectorAll(out).length === 1) return out;
          } catch {
            /* ignore */
          }
          return out;
        };
        const accName = (node: HTMLElement): string => {
          const aria = node.getAttribute('aria-label');
          if (aria && aria.trim()) return aria.trim().slice(0, 100);
          const lb = node.getAttribute('aria-labelledby');
          if (lb) {
            const t = lb.split(/\s+/).map((id) => (document.getElementById(id)?.textContent || '').trim()).join(' ').trim();
            if (t) return t.slice(0, 100);
          }
          const labels = (node as any).labels;
          if (labels && labels.length) {
            const t = Array.from(labels as any[]).map((l) => (l.textContent || '').trim()).join(' / ');
            if (t) return t.slice(0, 100);
          }
          const txt = (node.innerText || node.textContent || '').replace(/\s+/g, ' ').trim();
          if (txt) return txt.slice(0, 100);
          return (node.getAttribute('alt') || node.getAttribute('title') || node.getAttribute('placeholder') || node.getAttribute('value') || '').slice(0, 100);
        };
        const r = el.getBoundingClientRect();
        (window as any).__fxActiveEl = el;
        const rect = { x: Math.round(r.left * 100) / 100, y: Math.round(r.top * 100) / 100, width: Math.round(r.width * 100) / 100, height: Math.round(r.height * 100) / 100 };
        const after = snap(el);
        const before = probe.wm ? probe.wm.get(el) || {} : {};
        const beforeAnc: Record<string, string>[] = probe.anc ? probe.anc.get(el) || [] : [];
        const ancestorPairs: { before: Record<string, string>; after: Record<string, string> }[] = [];
        let n: Element | null = el.parentElement;
        for (let k = 0; k < 3 && n; k++, n = n.parentElement) ancestorPairs.push({ before: beforeAnc[k] || {}, after: snap(n) });

        // Effective background colors (composite translucent layers over white).
        const parse = (s: string) => {
          const m = String(s || '').toLowerCase().match(/^rgba?\(([^)]+)\)$/);
          if (!m) return null;
          const p = m[1].split(/[\s,/]+/).filter(Boolean).map(Number);
          if (p.length < 3 || p.some((x) => Number.isNaN(x))) return null;
          return { r: p[0], g: p[1], b: p[2], a: p.length >= 4 ? p[3] : 1 };
        };
        const effBg = (start: Element | null): string => {
          const layers: { r: number; g: number; b: number; a: number }[] = [];
          let node: Element | null = start;
          while (node && node.nodeType === 1) {
            const c = parse(getComputedStyle(node).backgroundColor);
            if (c && c.a > 0) {
              layers.push(c);
              if (c.a >= 0.999) break;
            }
            node = node.parentElement;
          }
          let base = { r: 255, g: 255, b: 255 };
          for (let i = layers.length - 1; i >= 0; i--) {
            const f = layers[i];
            base = { r: f.r * f.a + base.r * (1 - f.a), g: f.g * f.a + base.g * (1 - f.a), b: f.b * f.a + base.b * (1 - f.a) };
          }
          return `rgb(${Math.round(base.r)}, ${Math.round(base.g)}, ${Math.round(base.b)})`;
        };

        // Obscured hit-testing on a 7 × 5 grid inside the element.
        const vw = window.innerWidth;
        const vh = window.innerHeight;
        const cols = 7;
        const rows = 5;
        let covered = 0;
        let visible = 0;
        let outside = 0;
        const bySet = new Set<string>();
        const describeTop = (top: Element): string => {
          const tag = top.tagName.toLowerCase();
          const id = top.id ? '#' + top.id : '';
          const cls = top.classList && top.classList.length ? '.' + Array.from(top.classList).slice(0, 2).join('.') : '';
          let pos = '';
          let nn: Element | null = top;
          for (let k = 0; k < 6 && nn; k++, nn = nn.parentElement) {
            const cs = getComputedStyle(nn);
            if (cs.position === 'sticky') { pos = ' (sticky)'; break; }
            if (cs.position === 'fixed') { pos = ' (fixed)'; break; }
            if (nn.getAttribute('role') === 'dialog' || nn.getAttribute('aria-modal') === 'true') { pos = ' (overlay)'; break; }
          }
          return tag + id + cls + pos;
        };
        if (rect.width > 0 && rect.height > 0) {
          for (let ry = 0; ry < rows; ry++) {
            for (let cx = 0; cx < cols; cx++) {
              const x = r.left + (r.width * (cx + 0.5)) / cols;
              const y = r.top + (r.height * (ry + 0.5)) / rows;
              if (x < 0 || x >= vw || y < 0 || y >= vh) {
                outside++;
                continue;
              }
              const top = document.elementFromPoint(x, y);
              if (!top || top === document.body || top === document.documentElement || top === el || el.contains(top) || top.contains(el)) {
                visible++;
              } else {
                covered++;
                bySet.add(describeTop(top));
              }
            }
          }
        }
        const sampled = covered + visible;
        const occludedPercent = sampled > 0 ? Math.round((covered / sampled) * 1000) / 10 : 0;
        const viewportClippedPercent = cols * rows > 0 ? Math.round((outside / (cols * rows)) * 1000) / 10 : 0;
        const obscured = {
          occludedPercent,
          coveredPoints: covered,
          totalPoints: cols * rows,
          viewportClippedPercent,
          inViewport: outside === 0,
          occludedBy: Array.from(bySet).slice(0, 4),
        };

        let focusVisiblePseudo = false;
        try {
          focusVisiblePseudo = el.matches(':focus-visible');
        } catch {
          /* older engines */
        }
        const tiAttr = el.getAttribute('tabindex');
        const tabindex = tiAttr !== null && Number.isFinite(parseInt(tiAttr, 10)) ? parseInt(tiAttr, 10) : null;
        const domOrder = probe.order && probe.order.has(el) ? probe.order.get(el) : null;
        return {
          ok: true,
          tag: el.tagName.toLowerCase(),
          role: el.getAttribute('role'),
          name: accName(el),
          selector: cssPath(el),
          html: (el.outerHTML || '').replace(/\s+/g, ' ').slice(0, 180),
          rect,
          viewport: { width: vw, height: vh },
          scroll: { x: Math.round(window.scrollX), y: Math.round(window.scrollY) },
          domOrder,
          tabindex,
          after,
          before,
          ancestorPairs,
          focusVisiblePseudo,
          obscured,
          bgSelf: effBg(el),
          bgParent: effBg(el.parentElement || el),
        };
      }, STYLE_PROPS);

    let endReason: FocusObservation['tab']['endReason'] = 'max-stops';
    let keyboardTrap = false;
    let trapAt: number | null = null;
    let firstSig = '';
    let prevSig = '';
    let truncated = false;
    let noFocusable = false;
    let step = 0;

    // No initial screenshot is needed: for every stop we capture the focused screenshot, then
    // blur the same element to capture the exact unfocused state at the same scroll position,
    // and refocus it so the next real Tab press continues from here.
    while (step < args.maxStops) {
      await page.keyboard.press('Tab');
      await page.waitForTimeout(100);
      const info: any = await describeActive();
      if (info.end) {
        endReason = 'end-of-document';
        if (stops.length === 0) noFocusable = true;
        break;
      }
      if (info.iframe) {
        warnings.push('Tab moved into an iframe; Focus X-Ray does not trace focus inside frames.');
        endReason = 'end-of-document';
        break;
      }
      const sig = `${info.selector}|${info.tag}|${info.name}`;
      if (stops.length > 0 && sig === firstSig) {
        endReason = 'cycle';
        break;
      }
      if (stops.length > 0 && sig === prevSig) {
        keyboardTrap = true;
        trapAt = stops.length;
        endReason = 'trap';
        break;
      }
      step++;
      const index = stops.length + 1;
      const postBuf = await page.screenshot({ type: 'png', caret: 'hide' });
      const postPng = PNG.sync.read(postBuf);

      // Unfocused state at the same scroll position: blur, screenshot, then refocus without scrolling.
      await page.evaluate(() => {
        const el: any = (window as any).__fxActiveEl;
        if (el && typeof el.blur === 'function') el.blur();
      });
      await page.waitForTimeout(40);
      await page.evaluate((scroll: { x: number; y: number }) => {
        if (window.scrollX !== scroll.x || window.scrollY !== scroll.y) {
          window.scrollTo({ left: scroll.x, top: scroll.y, behavior: 'instant' as any });
        }
      }, info.scroll || { x: 0, y: 0 });
      const beforeBufFull = await page.screenshot({ type: 'png', caret: 'hide' });
      const beforePng = PNG.sync.read(beforeBufFull);
      const refocused: boolean = await page.evaluate(() => {
        const el: any = (window as any).__fxActiveEl;
        try {
          if (el && typeof el.focus === 'function') el.focus({ preventScroll: true });
        } catch {
          /* ignore */
        }
        return document.activeElement === el;
      });
      await page.waitForTimeout(20);

      const prevRect: Rect | null = null; // before state is captured after blur, so the previous element has no ring in either shot
      const analysis = analyzePixels(beforePng, postPng, info.rect, prevRect, info.viewport);
      const styleChanges = diffStyles(info.before, info.after);
      const ancestorChanges: StyleChange[] = [];
      for (const pair of info.ancestorPairs || []) {
        const d = diffStyles(pair.before, pair.after);
        if (d.length) ancestorChanges.push(...d);
      }
      const sc = computeStyleContrast({ before: info.before, after: info.after, bgSelf: info.bgSelf, bgParent: info.bgParent });
      const pixels = analysis.pixels;
      pixels.styleContrast = sc.styleContrast;
      pixels.contrast = Math.max(pixels.pixelContrast || 0, sc.styleContrast || 0) || null;
      pixels.indicatorType = sc.indicatorType;
      pixels.indicatorColor = sc.indicatorColor;
      pixels.indicatorWidth = sc.indicatorWidth;
      pixels.effectiveBg = sc.effectiveBg;

      const styleChanged = styleChanges.length > 0 || ancestorChanges.length > 0;
      const focusVisible =
        (styleChanged && (pixels.changedPixels >= 1 || sc.styleContrast != null)) ||
        pixels.changedPixels >= 8 ||
        (info.focusVisiblePseudo && (styleChanged || pixels.changedPixels > 0));

      // Evidence crops
      const { x: sx, y: sy, w: wPx, h: hPx } = analysis.cropPx;
      const cropPre = cropPng(beforePng, sx, sy, wPx, hPx);
      const cropPost = cropPng(postPng, sx, sy, wPx, hPx);
      const heat = diffHeatmap(cropPre, analysis.mask, wPx, hPx);
      const composite = compositePanels([resizeFit(cropPre, 320, 160), resizeFit(heat, 320, 160), resizeFit(cropPost, 320, 160)]);
      const beforeBuf = PNG.sync.write(cropPre);
      const focusBuf = PNG.sync.write(cropPost);
      const diffBuf = PNG.sync.write(heat);
      const compositeBuf = PNG.sync.write(composite);
      const compositeDataUrl = 'data:image/png;base64,' + compositeBuf.toString('base64');
      evidence.set(index, { compositeDataUrl, compositeBuf, beforeBuf, focusBuf, diffBuf });

      const stop: RawStop = {
        index,
        tag: info.tag,
        role: info.role || null,
        name: info.name || '',
        selector: info.selector,
        html: info.html || '',
        rect: info.rect,
        viewport: info.viewport,
        scroll: info.scroll,
        domOrder: info.domOrder,
        tabindex: info.tabindex,
        computedAfter: info.after,
        computedBefore: info.before || {},
        styleChanges,
        ancestorChanges,
        pixels,
        obscured: info.obscured,
        focusVisible,
        focusVisiblePseudo: !!info.focusVisiblePseudo,
        images: { composite: args.embed ? compositeDataUrl : `stops/stop-${String(index).padStart(2, '0')}.png` },
        notes: [],
      };
      stops.push(stop);
      prevSig = sig;
      if (!firstSig) firstSig = sig;
      if (stops.length >= args.maxStops) {
        endReason = 'max-stops';
        truncated = true;
        break;
      }
      if (!refocused) {
        warnings.push(`Could not refocus stop #${index} after capturing its unfocused state; traversal stopped early.`);
        endReason = 'end-of-document';
        break;
      }
    }

    if (noFocusable) {
      endReason = 'no-focusable';
      warnings.push('No focusable controls were reached by Tab.');
    }

    const generatedAt = new Date().toISOString();
    const observation: FocusObservation = {
      version: 1,
      meta: {
        url: baseUrl,
        title: pageTitle,
        generatedAt,
        viewport: args.viewport,
        devicePixelRatio: dpr,
        maxStops: args.maxStops,
        userAgent,
      },
      stops,
      tab: {
        totalStops: stops.length,
        truncated,
        keyboardTrap,
        trapAt,
        endReason,
      },
    };

    let report: FocusReport = analyzeFocus(observation, { version: VERSION, target: args.target });
    report.warnings = warnings;

    // Baseline comparison
    if (args.baseline) {
      const bpath = path.resolve(args.baseline);
      if (!fs.existsSync(bpath)) throw new Error(`Baseline file not found: ${args.baseline}`);
      const baselineReport = parseReportJson(fs.readFileSync(bpath, 'utf8'));
      report = attachBaseline(report, baselineReport);
    }

    // Filmstrip (labelled PNG rendered by the same Chromium).
    let filmstripDataUrl: string | null = null;
    let filmBuf: Buffer | null = null;
    if (stops.length) {
      const dataUrls = new Map<number, string>();
      for (const [i, e] of evidence) dataUrls.set(i, e.compositeDataUrl);
      try {
        const stripCtx = await browser.newContext({ viewport: { width: 1200, height: 600 }, deviceScaleFactor: 1 });
        const stripPage = await stripCtx.newPage();
        await stripPage.setContent(filmstripHtml(report, dataUrls, args.lang), { waitUntil: 'load' });
        filmBuf = await stripPage.screenshot({ fullPage: true, type: 'png' });
        filmstripDataUrl = 'data:image/png;base64,' + filmBuf.toString('base64');
        await stripCtx.close();
      } catch (err: any) {
        warnings.push(`Filmstrip rendering skipped: ${err && err.message ? err.message : err}`);
      }
    }

    // Write outputs
    const outDir = path.resolve(args.out);
    const stopsDir = path.join(outDir, 'stops');
    fs.mkdirSync(stopsDir, { recursive: true });
    const files: string[] = [];
    for (const stop of stops) {
      const ev = evidence.get(stop.index)!;
      const base = `stop-${String(stop.index).padStart(2, '0')}`;
      if (!args.embed) {
        stop.images = {
          composite: `stops/${base}.png`,
          before: `stops/${base}-before.png`,
          focus: `stops/${base}-focus.png`,
          diff: `stops/${base}-diff.png`,
        };
        fs.writeFileSync(path.join(stopsDir, `${base}.png`), ev.compositeBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-before.png`), ev.beforeBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-focus.png`), ev.focusBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-diff.png`), ev.diffBuf);
        files.push(path.join(stopsDir, `${base}.png`), path.join(stopsDir, `${base}-before.png`), path.join(stopsDir, `${base}-focus.png`), path.join(stopsDir, `${base}-diff.png`));
      } else {
        // Still keep the full-res per-stop files on disk for inspection; JSON embeds the composite only.
        fs.writeFileSync(path.join(stopsDir, `${base}.png`), ev.compositeBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-before.png`), ev.beforeBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-focus.png`), ev.focusBuf);
        fs.writeFileSync(path.join(stopsDir, `${base}-diff.png`), ev.diffBuf);
        files.push(path.join(stopsDir, `${base}.png`));
      }
    }
    if (filmBuf) {
      fs.writeFileSync(path.join(outDir, 'filmstrip.png'), filmBuf);
      files.push(path.join(outDir, 'filmstrip.png'));
    }

    const htmlReport = buildHtmlReport(report, {
      lang: args.lang,
      filmstripDataUrl,
    });
    const htmlPath = path.join(outDir, 'focusxray-report.html');
    fs.writeFileSync(htmlPath, htmlReport);
    files.push(htmlPath);

    const md = buildMarkdownReport(report, { lang: args.lang });
    const mdPath = path.join(outDir, 'focusxray.md');
    fs.writeFileSync(mdPath, md);
    files.push(mdPath);

    const jsonPath = path.join(outDir, 'focusxray.json');
    const jsonPayload = JSON.stringify(report, null, 2) + '\n';
    fs.writeFileSync(jsonPath, jsonPayload);
    files.push(jsonPath);

    if (args.saveBaseline) {
      const savePath = path.resolve(args.saveBaseline);
      fs.mkdirSync(path.dirname(savePath), { recursive: true });
      fs.writeFileSync(savePath, jsonPayload);
      files.push(savePath);
    }

    // If baseline was loaded, report.baseline was set before writing (attachBaseline already ran).
    const gate = evaluateGate(report, gateMode);

    if (args.json) {
      log(jsonPayload.trimEnd());
    } else if (!args.quiet) {
      for (const line of terminalSummary(report, args.lang)) log(line);
      for (const f of files) log(`  wrote ${path.relative(process.cwd(), f)}`);
      if (report.tab.keyboardTrap) log(`  KEYBOARD TRAP at stop #${report.tab.trapAt}`);
      if (!gate.passed) log(`  GATE FAILED (${gate.mode}): ${gate.message}`);
    }

    const exitCode = gate.passed ? 0 : 2;
    return { exitCode, report, outDir, files, gate };
  } finally {
    await browser.close().catch(() => undefined);
    if (server) await new Promise<void>((resolve) => server!.close(() => resolve()));
  }
}

export async function main(argv: string[] = process.argv.slice(2)): Promise<number> {
  try {
    const res = await runCli(argv);
    return res.exitCode;
  } catch (err: any) {
    console.error(`focusxray: ${err && err.message ? err.message : err}`);
    return 1;
  }
}

function isMainEntry(): boolean {
  if (!process.argv[1]) return false;
  const self = fileURLToPath(import.meta.url);
  try {
    return fs.realpathSync(process.argv[1]) === fs.realpathSync(self);
  } catch {
    return path.resolve(process.argv[1]) === path.resolve(self);
  }
}

if (isMainEntry()) {
  main().then((code) => process.exit(code));
}
