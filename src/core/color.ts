// Color parsing and WCAG contrast helpers (browser-safe).

export interface RGBA {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED: Record<string, string> = {
  transparent: 'rgba(0,0,0,0)',
  white: 'rgb(255,255,255)',
  black: 'rgb(0,0,0)',
  red: 'rgb(255,0,0)',
  blue: 'rgb(0,0,255)',
  green: 'rgb(0,128,0)',
};

export function parseColor(input: string | null | undefined): RGBA | null {
  if (!input) return null;
  let s = String(input).trim().toLowerCase();
  if (!s) return null;
  if (NAMED[s]) s = NAMED[s];
  if (s.startsWith('#')) {
    let h = s.slice(1);
    if (h.length === 3) h = h.split('').map((c) => c + c).join('');
    if (h.length === 4) h = h.split('').map((c) => c + c).join('');
    if (h.length !== 6 && h.length !== 8) return null;
    const r = parseInt(h.slice(0, 2), 16);
    const g = parseInt(h.slice(2, 4), 16);
    const b = parseInt(h.slice(4, 6), 16);
    const a = h.length === 8 ? parseInt(h.slice(6, 8), 16) / 255 : 1;
    if ([r, g, b, a].some((n) => Number.isNaN(n))) return null;
    return { r, g, b, a };
  }
  const m = s.match(/^rgba?\(([^)]+)\)$/);
  if (!m) return null;
  const parts = m[1].split(/[\s,/]+/).filter(Boolean).map((p) => (p.endsWith('%') ? (parseFloat(p) / 100) * 255 : parseFloat(p)));
  if (parts.length < 3 || parts.some((n) => Number.isNaN(n))) return null;
  const a = parts.length >= 4 ? (parts[3] > 1 ? parts[3] / 255 : parts[3]) : 1;
  return { r: parts[0], g: parts[1], b: parts[2], a: Math.max(0, Math.min(1, a)) };
}

export function composite(fg: RGBA, bg: RGBA): RGBA {
  const a = fg.a + bg.a * (1 - fg.a);
  if (a <= 0) return { r: 255, g: 255, b: 255, a: 0 };
  return {
    r: (fg.r * fg.a + bg.r * bg.a * (1 - fg.a)) / a,
    g: (fg.g * fg.a + bg.g * bg.a * (1 - fg.a)) / a,
    b: (fg.b * fg.a + bg.b * bg.a * (1 - fg.a)) / a,
    a,
  };
}

export function relativeLuminance(c: RGBA): number {
  const ch = [c.r, c.g, c.b].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  });
  return 0.2126 * ch[0] + 0.7152 * ch[1] + 0.0722 * ch[2];
}

export function contrastRatio(a: RGBA, b: RGBA): number {
  const l1 = relativeLuminance(a);
  const l2 = relativeLuminance(b);
  const hi = Math.max(l1, l2);
  const lo = Math.min(l1, l2);
  return (hi + 0.05) / (lo + 0.05);
}

/** Contrast of a (possibly translucent) foreground color over an opaque background. */
export function contrastOver(fg: string | null | undefined, bg: string | null | undefined): number | null {
  const f = parseColor(fg);
  const b = parseColor(bg);
  if (!f || !b) return null;
  const bgOpaque = b.a < 1 ? composite(b, { r: 255, g: 255, b: 255, a: 1 }) : b;
  const out = f.a < 1 ? composite(f, bgOpaque) : f;
  return round2(contrastRatio(out, bgOpaque));
}

/** Contrast between two opaque-ish colors (alpha composited over white). */
export function contrastBetween(a: string | null | undefined, b: string | null | undefined): number | null {
  const ca = parseColor(a);
  const cb = parseColor(b);
  if (!ca || !cb) return null;
  const white: RGBA = { r: 255, g: 255, b: 255, a: 1 };
  const oa = ca.a < 1 ? composite(ca, white) : ca;
  const ob = cb.a < 1 ? composite(cb, white) : cb;
  return round2(contrastRatio(oa, ob));
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatRgb(c: RGBA): string {
  const r = Math.round(c.r);
  const g = Math.round(c.g);
  const b = Math.round(c.b);
  return c.a < 1 ? `rgba(${r}, ${g}, ${b}, ${round2(c.a)})` : `rgb(${r}, ${g}, ${b})`;
}

/** Pulls every rgb()/rgba() color out of a computed box-shadow value. */
export function colorsInShadow(shadow: string | null | undefined): string[] {
  if (!shadow || shadow === 'none') return [];
  const out: string[] = [];
  const re = /rgba?\([^)]+\)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(shadow))) out.push(m[0]);
  return out;
}

export function parsePx(value: string | null | undefined): number {
  if (!value) return 0;
  const n = parseFloat(String(value));
  return Number.isFinite(n) ? n : 0;
}
