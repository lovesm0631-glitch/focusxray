// Focus X-Ray — self-contained HTML report builder (used by the CLI and Report Studio).
// No scripts, no external stylesheets or images: every evidence image is an inline data URL.

import type { AnalyzedStop, CriterionId, FocusReport, Issue } from './types';
import { CRITERION_META } from './types';
import { compareToBaseline } from './baseline';
import {
  CRITERION_COPY,
  REPORT_COPY,
  STATUS_LABEL,
  criterionDetail,
  criterionLabel,
  issueDetail,
  verdictText,
  wcagUrl,
  type Lang,
} from './i18n';

export interface HtmlReportOptions {
  lang?: Lang;
  /** Agency / report brand shown at the top. Defaults to "Focus X-Ray". */
  brandName?: string;
  clientName?: string;
  preparedBy?: string;
  reportDate?: string;
  accent?: string;
  /** false hides the "Generated with Focus X-Ray" attribution line (Pro white-label). */
  includeAttribution?: boolean;
  filmstripDataUrl?: string | null;
  baseline?: FocusReport | null;
  onlyIssues?: boolean;
  customNote?: string;
  reportTitle?: string;
}

export function escapeHtml(s: any): string {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function fmtDate(iso: string | undefined, lang: Lang): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  try {
    return d.toLocaleDateString(lang === 'ko' ? 'ko-KR' : 'en-US', { year: 'numeric', month: 'short', day: 'numeric' });
  } catch {
    return iso.slice(0, 10);
  }
}

function safeColor(c: string | undefined): string {
  return c && /^#[0-9a-fA-F]{3,8}$/.test(c) ? c : '#4338CA';
}

function statusClass(s: string): string {
  return s === 'fail' ? 'is-fail' : s === 'warn' ? 'is-warn' : s === 'pass' ? 'is-pass' : 'is-na';
}

function stopImage(stop: AnalyzedStop, lang: Lang): string {
  const src = stop.images?.composite;
  if (src) {
    const alt = lang === 'ko'
      ? `${stop.tag} ${stop.name || stop.selector} 포커스 전/후/차이 비교 이미지`
      : `Before / diff / focus comparison for ${stop.tag} ${stop.name || stop.selector}`;
    return `<img class="evidence-img" src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy">`;
  }
  return schematic(stop, lang);
}

function schematic(stop: AnalyzedStop, lang: Lang): string {
  const col = stop.status === 'fail' ? '#C42B1C' : stop.status === 'warn' ? '#8A5300' : '#0E700E';
  const soft = stop.status === 'fail' ? '#FDE7E9' : stop.status === 'warn' ? '#FFF4CE' : '#E8F5E8';
  const label = lang === 'ko' ? '이미지 없음 · 기하 도식' : 'No image in this JSON · geometric diagram';
  const thick = Math.max(1, Math.min(8, Math.round((stop.pixels?.thickness || 1) * 2)));
  return `<div class="schematic" role="img" aria-label="${escapeHtml(label)}">
    <div class="sch-box" style="border:${thick}px solid ${col};background:${soft}">
      <span>&lt;${escapeHtml(stop.tag)}&gt;</span>
    </div>
    <span class="sch-note">${escapeHtml(label)}</span>
  </div>`;
}

function criteriaChips(stop: AnalyzedStop, lang: Lang): string {
  const ids: CriterionId[] = ['2.4.7', '2.4.11', '2.4.13', '1.4.11'];
  return ids
    .map((id) => {
      const c = stop.criteria[id];
      const lab = STATUS_LABEL[lang][c.status] || c.status;
      const name = lang === 'ko' ? CRITERION_COPY.ko[id].name : CRITERION_COPY.en[id].name;
      return `<span class="chip ${statusClass(c.status)}" title="${escapeHtml(criterionDetail(c, stop, lang))}"><b>${id}</b> ${escapeHtml(name)} · ${escapeHtml(lab)}</span>`;
    })
    .join('');
}

function metricsList(stop: AnalyzedStop, lang: Lang): string {
  const C = REPORT_COPY[lang];
  const p = stop.pixels;
  const contrast = p.contrast == null ? '—' : `${p.contrast}:1`;
  const rows: [string, string][] = [
    [C.metricThickness, `${p.thickness} px (≥ 2)`],
    [C.metricContrast, contrast],
    [C.metricObscured, `${stop.obscured.occludedPercent}%`],
    [C.metricChanged, `${p.changedPixels} px (${p.changedPercent}%)`],
    [C.metricPerim, `${p.perimeter} px`],
    [C.metricPixelContrast, p.pixelContrast == null ? '—' : `${p.pixelContrast}:1`],
    [C.metricStyleContrast, p.styleContrast == null ? '—' : `${p.styleContrast}:1`],
  ];
  return `<dl class="metrics-grid">${rows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>`;
}

function styleChangesTable(stop: AnalyzedStop, lang: Lang): string {
  const C = REPORT_COPY[lang];
  if (!stop.styleChanges.length && !stop.ancestorChanges.length) return `<p class="muted">${escapeHtml(C.none)}</p>`;
  const rows = [...stop.styleChanges, ...stop.ancestorChanges.map((c) => ({ ...c, property: `ancestor ${c.property}` }))]
    .map((c) => `<tr><td><code>${escapeHtml(c.property)}</code></td><td><code>${escapeHtml(c.before || '—')}</code></td><td><code>${escapeHtml(c.after || '—')}</code></td></tr>`)
    .join('');
  return `<table class="cmp"><thead><tr><th>${lang === 'ko' ? '속성' : 'Property'}</th><th>${lang === 'ko' ? '전' : 'Before'}</th><th>${lang === 'ko' ? '후' : 'After'}</th></tr></thead><tbody>${rows}</tbody></table>`;
}

function issueCard(issue: Issue, stop: AnalyzedStop | undefined, lang: Lang): string {
  const C = REPORT_COPY[lang];
  const sev = STATUS_LABEL[lang][issue.severity];
  const value =
    issue.value === undefined
      ? ''
      : issue.criterion === '2.4.11' || issue.criterion === 'tab-order' && issue.code === 'dom-order-jump'
        ? ''
        : ` <span class="value">${escapeHtml(String(issue.value))}${issue.criterion === '1.4.11' || issue.criterion === '2.4.13' ? ':1' : ''}</span>`;
  return `<article class="finding ${statusClass(issue.severity)}">
    <div class="finding-head">
      <span class="badge ${statusClass(issue.severity)}">${escapeHtml(sev)}</span>
      <h3><a href="${escapeHtml(wcagUrl(issue.criterion))}">${escapeHtml(criterionLabel(issue.criterion, lang))}</a> <span class="level">${escapeHtml(CRITERION_META[issue.criterion]?.level || '')}</span></h3>
      <span class="stop-ref">#${String(issue.stopIndex).padStart(2, '0')}</span>
    </div>
    <p class="finding-element"><code>&lt;${escapeHtml(issue.element.tag)}&gt;</code> ${escapeHtml(issue.element.name || '')} <code class="sel">${escapeHtml(issue.element.selector)}</code></p>
    <p class="finding-detail">${escapeHtml(issueDetail(issue, stop, lang))}${value}</p>
  </article>`;
}

function criteriaCards(report: FocusReport, lang: Lang): string {
  const ids: CriterionId[] = ['2.4.7', '2.4.11', '2.4.13', '1.4.11', 'tab-order', 'keyboard-trap'];
  return ids
    .map((id) => {
      const t = report.summary.byCriterion[id];
      const meta = CRITERION_COPY[lang][id];
      const issuesCount = t.fail + t.warn;
      const tone = t.fail > 0 ? 'is-fail' : t.warn > 0 ? 'is-warn' : issuesCount === 0 ? 'is-pass' : 'is-na';
      return `<div class="crit-card ${tone}">
        <div class="crit-top"><b>${id}</b><span class="level">${escapeHtml(meta.level)}</span></div>
        <h3>${escapeHtml(meta.name)}</h3>
        <p>${escapeHtml(meta.short)}</p>
        <div class="crit-nums"><span class="n-fail">${t.fail} ${escapeHtml(STATUS_LABEL[lang].fail)}</span><span class="n-warn">${t.warn} ${escapeHtml(STATUS_LABEL[lang].warn)}</span><span class="n-pass">${t.pass} ${escapeHtml(STATUS_LABEL[lang].pass)}</span>${t.na ? `<span class="n-na">${t.na} N/A</span>` : ''}</div>
      </div>`;
    })
    .join('');
}

function baselineSection(report: FocusReport, lang: Lang): string {
  const b = report.baseline;
  if (!b) return '';
  const C = REPORT_COPY[lang];
  const list = (items: typeof b.new, cls: string) =>
    items.length
      ? `<ul class="diff-list ${cls}">${items.map((i) => `<li><b>${escapeHtml(i.criterion)}</b> <code>${escapeHtml(i.selector)}</code> ${escapeHtml(i.name || '')} <span class="muted">(${escapeHtml(i.code)}${i.value !== undefined ? ` · ${i.value}` : ''})</span></li>`).join('')}</ul>`
      : `<p class="muted">${escapeHtml(C.none)}</p>`;
  return `<section class="section" id="baseline">
    <h2>${escapeHtml(C.baselineHead)}</h2>
    <div class="baseline-grid">
      <div class="base-stat"><span>${escapeHtml(C.scoreDelta)}</span><b class="${b.scoreDelta >= 0 ? 'up' : 'down'}">${b.scoreDelta >= 0 ? '+' : ''}${b.scoreDelta}</b><small>${b.baselineScore} → ${b.currentScore}</small></div>
      <div class="base-stat is-fail"><span>${escapeHtml(C.newIssues)}</span><b>${b.new.length}</b></div>
      <div class="base-stat is-pass"><span>${escapeHtml(C.fixedIssues)}</span><b>${b.fixed.length}</b></div>
      <div class="base-stat"><span>${escapeHtml(C.unchangedIssues)}</span><b>${b.unchanged.length}</b></div>
    </div>
    <p class="muted small">${lang === 'ko' ? '베이스라인:' : 'Baseline:'} ${escapeHtml(b.baselineTarget)} · ${escapeHtml(fmtDate(b.baselineGeneratedAt, lang))}</p>
    <div class="diff-cols">
      <div><h3>${escapeHtml(C.newIssues)}</h3>${list(b.new, 'is-new')}</div>
      <div><h3>${escapeHtml(C.fixedIssues)}</h3>${list(b.fixed, 'is-fixed')}</div>
      <div><h3>${escapeHtml(C.unchangedIssues)}</h3>${list(b.unchanged, 'is-same')}</div>
    </div>
  </section>`;
}

function reportCss(accent: string): string {
  return `
:root{--accent:${accent};--ink:#17161a;--ink2:#4b4a52;--muted:#6c6b75;--line:#e2e0e8;--bg:#f6f5f9;--surface:#fff;--soft:#f3f2f7;--bad:#b42318;--bad-soft:#fdecea;--warn:#8a5300;--warn-soft:#fff4ce;--ok:#0e700e;--ok-soft:#e8f5e8;--font:'Segoe UI',Pretendard,-apple-system,BlinkMacSystemFont,'Apple SD Gothic Neo','Malgun Gothic',system-ui,sans-serif;--mono:'Cascadia Code',Consolas,'SFMono-Regular',Menlo,monospace}
*{box-sizing:border-box}html{-webkit-text-size-adjust:100%}body{margin:0;background:var(--bg);color:var(--ink);font-family:var(--font);font-size:14.5px;line-height:1.6}
a{color:var(--accent);text-underline-offset:2px}:focus-visible{outline:3px solid var(--accent);outline-offset:3px;border-radius:4px}
.wrap{max-width:1040px;margin:0 auto;padding:0 24px}
.cover{background:linear-gradient(180deg,#fff 0%,#faf9fd 100%);border-bottom:1px solid var(--line);padding:34px 0 28px}
.brandbar{display:flex;align-items:center;gap:9px;font-weight:800;letter-spacing:-.01em;color:var(--ink);margin-bottom:18px}
.mark{display:inline-grid;place-items:center;width:28px;height:28px;border-radius:8px;background:var(--accent);color:#fff;font-size:15px}
.kicker{font-weight:700;font-size:12px;letter-spacing:.08em;text-transform:uppercase;color:var(--accent);margin:0 0 6px}
h1{font-size:34px;line-height:1.15;letter-spacing:-.025em;margin:0 0 8px}
.lead{font-size:16px;color:var(--ink2);margin:0 0 20px}
.meta{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px 18px;margin:0;padding:16px;border:1px solid var(--line);border-radius:12px;background:var(--surface)}
.meta div{min-width:0}.meta dt{font-size:11px;font-weight:700;letter-spacing:.04em;text-transform:uppercase;color:var(--muted)}
.meta dd{margin:0;font-size:13.5px;color:var(--ink);overflow-wrap:anywhere}
main{padding:26px 0 10px}
.section{margin:0 0 26px;padding:20px;border:1px solid var(--line);border-radius:14px;background:var(--surface);box-shadow:0 1px 2px rgba(0,0,0,.04)}
.section>h2{font-size:21px;letter-spacing:-.02em;margin:0 0 10px}
.section>h3{font-size:16px;margin:14px 0 8px}
.hero-grid{display:grid;grid-template-columns:280px 1fr;gap:18px;margin-bottom:26px}
.score-card{border:1px solid var(--line);border-radius:16px;background:var(--surface);padding:20px;display:flex;flex-direction:column;gap:2px;box-shadow:0 1px 2px rgba(0,0,0,.04);border-top:6px solid var(--accent)}
.score-card.is-fail{border-top-color:var(--bad)}.score-card.is-warn{border-top-color:#b56b00}.score-card.is-pass{border-top-color:var(--ok)}
.score-card span{font-size:12px;font-weight:700;text-transform:uppercase;letter-spacing:.05em;color:var(--muted)}
.score-card strong{font-size:58px;line-height:1;letter-spacing:-.04em;color:var(--ink);font-variant-numeric:tabular-nums}
.score-card .of{font-size:14px;color:var(--muted);margin-left:4px}
.verdict-pill{display:inline-block;align-self:flex-start;margin-top:8px;padding:5px 11px;border-radius:999px;font-size:12px;font-weight:800;letter-spacing:.04em}
.is-fail .verdict-pill,.badge.is-fail,.chip.is-fail{background:var(--bad-soft);color:var(--bad);border:1px solid #f1bbbb}
.is-warn .verdict-pill,.badge.is-warn,.chip.is-warn{background:var(--warn-soft);color:var(--warn);border:1px solid #efc75e}
.is-pass .verdict-pill,.badge.is-pass,.chip.is-pass{background:var(--ok-soft);color:var(--ok);border:1px solid #a7d8a7}
.is-na .verdict-pill,.badge.is-na,.chip.is-na{background:var(--soft);color:var(--ink2);border:1px solid var(--line)}
.kpis{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px}
.kpis li{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:14px;display:flex;flex-direction:column;justify-content:center}
.kpis b{font-size:26px;line-height:1.1;letter-spacing:-.02em;font-variant-numeric:tabular-nums}
.kpis span{font-size:12px;color:var(--muted);margin-top:2px}
.crit-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px}
.crit-card{border:1px solid var(--line);border-radius:12px;padding:12px;background:var(--surface);border-left:4px solid var(--line)}
.crit-card.is-fail{border-left-color:var(--bad)}.crit-card.is-warn{border-left-color:#b56b00}.crit-card.is-pass{border-left-color:var(--ok)}
.crit-top{display:flex;justify-content:space-between;align-items:center;gap:6px}.crit-top b{font-size:14px}
.level{font-size:10.5px;font-weight:800;letter-spacing:.05em;text-transform:uppercase;color:var(--muted);border:1px solid var(--line);border-radius:999px;padding:2px 6px;white-space:nowrap}
.crit-card h3{font-size:14.5px;margin:6px 0 3px}.crit-card p{font-size:12px;color:var(--muted);margin:0 0 8px;line-height:1.4}
.crit-nums{display:flex;flex-wrap:wrap;gap:5px;font-size:11px;font-weight:700}.crit-nums span{padding:2px 6px;border-radius:6px;background:var(--soft);color:var(--ink2)}
.crit-nums .n-fail{background:var(--bad-soft);color:var(--bad)}.crit-nums .n-warn{background:var(--warn-soft);color:var(--warn)}.crit-nums .n-pass{background:var(--ok-soft);color:var(--ok)}
.findings{display:grid;gap:10px}
.finding{border:1px solid var(--line);border-left:4px solid var(--line);border-radius:12px;padding:12px 14px;background:var(--surface)}
.finding.is-fail{border-left-color:var(--bad);background:#fffafa}.finding.is-warn{border-left-color:#b56b00;background:#fffdf5}
.finding-head{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.finding-head h3{font-size:15px;margin:0;flex:1;min-width:180px}
.finding-head h3 a{text-decoration:none}.finding-head h3 a:hover{text-decoration:underline}
.stop-ref{margin-left:auto;font-size:12px;font-weight:800;color:var(--muted);font-variant-numeric:tabular-nums}
.badge{display:inline-block;padding:3px 8px;border-radius:999px;font-size:11px;font-weight:800;letter-spacing:.03em;text-transform:uppercase}
.finding-element{margin:7px 0 4px;font-size:13px;overflow-wrap:anywhere}.finding-detail{margin:4px 0 0;color:var(--ink2);font-size:13.5px}
code{font-family:var(--mono);font-size:.9em;background:var(--soft);padding:1px 4px;border-radius:4px;overflow-wrap:anywhere}
.sel{color:var(--accent)}
.value{font-weight:800;font-variant-numeric:tabular-nums}
.filmstrip-wrap{margin:0 0 16px}.filmstrip-wrap img{display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:10px}
.strip-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:10px;margin-bottom:16px}
.strip-cell{border:1px solid var(--line);border-radius:10px;overflow:hidden;background:var(--surface)}
.strip-cell img{display:block;width:100%;height:auto}.strip-cap{display:flex;justify-content:space-between;gap:6px;padding:6px 8px;font-size:11px;font-weight:700;color:var(--ink2);border-top:1px solid var(--line)}
.stop-card{border:1px solid var(--line);border-radius:12px;padding:14px;margin:0 0 12px;background:var(--surface);page-break-inside:avoid;break-inside:avoid}
.stop-head{display:flex;align-items:flex-start;gap:10px;flex-wrap:wrap;margin-bottom:10px}
.stop-num{font-weight:800;font-size:12px;color:#fff;background:var(--accent);border-radius:7px;padding:3px 7px;font-variant-numeric:tabular-nums}
.stop-head h3{font-size:15px;margin:0;flex:1;min-width:200px;overflow-wrap:anywhere}
.stop-head .sel{display:block;font-size:12px;margin-top:2px}
.stop-body{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:14px;align-items:start}
.evidence-img{display:block;width:100%;height:auto;border:1px solid var(--line);border-radius:8px;background:#fff}
.schematic{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px;min-height:140px;padding:16px;border:1px dashed var(--line);border-radius:8px;background:var(--soft)}
.sch-box{padding:14px 26px;border-radius:8px;font-family:var(--mono);font-size:13px}.sch-note{font-size:11px;color:var(--muted)}
.chips{display:flex;flex-wrap:wrap;gap:5px;margin:0 0 10px}.chip{display:inline-flex;gap:4px;align-items:center;padding:3px 7px;border-radius:999px;font-size:11px;font-weight:600}
.metrics-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:6px;margin:0 0 10px}
.metrics-grid div{background:var(--soft);border-radius:7px;padding:6px 8px;min-width:0}.metrics-grid dt{font-size:10.5px;color:var(--muted);font-weight:700}.metrics-grid dd{margin:0;font-size:13px;font-weight:700;font-variant-numeric:tabular-nums}
details{margin-top:6px}summary{cursor:pointer;font-weight:700;font-size:12.5px;color:var(--ink2)}
.cmp{width:100%;border-collapse:collapse;margin-top:6px;font-size:11.5px}.cmp th,.cmp td{text-align:left;padding:5px 6px;border-bottom:1px solid var(--line);vertical-align:top;overflow-wrap:anywhere}
.baseline-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;margin-bottom:10px}
.base-stat{background:var(--soft);border-radius:10px;padding:10px 12px;display:flex;flex-direction:column}.base-stat span{font-size:11px;font-weight:700;color:var(--muted)}.base-stat b{font-size:24px;line-height:1.2}.base-stat small{font-size:11px;color:var(--muted)}
.base-stat.is-fail b{color:var(--bad)}.base-stat.is-pass b{color:var(--ok)}.base-stat b.up{color:var(--ok)}.base-stat b.down{color:var(--bad)}
.diff-cols{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}.diff-cols h3{font-size:13px;margin:10px 0 6px}
.diff-list{margin:0;padding-left:18px;font-size:12.5px;overflow-wrap:anywhere}.diff-list.is-new li::marker{color:var(--bad)}.diff-list.is-fixed li::marker{color:var(--ok)}
.muted{color:var(--muted)}.small{font-size:12px}
.method ol{padding-left:20px;margin:0 0 10px}.method li{margin-bottom:5px;color:var(--ink2);font-size:13px}
.method p.limits{background:var(--warn-soft);border:1px solid #efc75e;border-radius:8px;padding:10px 12px;font-size:12.5px;color:#5b3800;margin:8px 0 0}
.note-box{background:var(--soft);border-left:3px solid var(--accent);border-radius:0 8px 8px 0;padding:10px 12px;font-size:13px;margin-bottom:14px}
footer{padding:18px 24px 30px;color:var(--muted);font-size:11.5px;text-align:center}
footer p{margin:2px 0}
@media(max-width:780px){.hero-grid{grid-template-columns:1fr}.crit-grid,.diff-cols{grid-template-columns:1fr 1fr}.stop-body{grid-template-columns:1fr}.meta{grid-template-columns:1fr 1fr}.kpis{grid-template-columns:1fr 1fr}.baseline-grid{grid-template-columns:1fr 1fr}}
@media(max-width:520px){.wrap{padding:0 14px}h1{font-size:26px}.crit-grid,.diff-cols,.meta{grid-template-columns:1fr}.score-card strong{font-size:46px}}
@page{size:A4;margin:13mm}
@media print{body{background:#fff;font-size:11pt}.cover{padding:0 0 14px;background:#fff}.wrap{max-width:none;padding:0}.section{box-shadow:none;border-radius:8px;break-inside:avoid}.section.big{break-inside:auto}.stop-card{break-inside:avoid;box-shadow:none}.hero-grid{grid-template-columns:220px 1fr}.crit-grid{grid-template-columns:repeat(3,1fr)}.finding{break-inside:avoid}a{color:inherit;text-decoration:none}details{display:block}details>summary{display:none}details:not([open])>*{display:block}.filmstrip-wrap{break-inside:avoid}body{-webkit-print-color-adjust:exact;print-color-adjust:exact}.no-print{display:none!important}}
`;
}

export function buildHtmlReport(report: FocusReport, options: HtmlReportOptions = {}): string {
  const lang: Lang = options.lang || 'en';
  const C = REPORT_COPY[lang];
  const s = report.summary;
  const accent = safeColor(options.accent);
  const brandName = options.brandName || 'Focus X-Ray';
  const reportData: FocusReport = options.baseline ? { ...report, baseline: compareToBaseline(report, options.baseline) } : report;
  const hasBaseline = !!reportData.baseline;
  const stops = options.onlyIssues ? reportData.stops.filter((x) => x.status !== 'pass') : reportData.stops;
  const title = options.reportTitle || `${C.reportTitle} — ${brandName}`;
  const dateText = options.reportDate || fmtDate(reportData.generatedAt, lang);
  const metaRows: [string, string][] = [];
  if (options.clientName) metaRows.push([C.preparedFor, options.clientName]);
  if (options.preparedBy) metaRows.push([C.preparedBy, options.preparedBy]);
  metaRows.push([C.date, dateText]);
  metaRows.push([C.target, reportData.target || reportData.page.url]);
  metaRows.push([C.viewport, `${reportData.viewport.width} × ${reportData.viewport.height}`]);
  if (reportData.page.title) metaRows.push([lang === 'ko' ? '페이지 제목' : 'Page title', reportData.page.title]);

  const filmstrip = options.filmstripDataUrl
    ? `<div class="filmstrip-wrap"><img src="${escapeHtml(options.filmstripDataUrl)}" alt="${escapeHtml(C.evidenceHead)}"></div>`
    : null;

  const stripGrid = stops
    .filter((x) => x.images?.composite)
    .map(
      (x) => `<div class="strip-cell"><img src="${escapeHtml(x.images?.composite || '')}" alt="#${x.index} ${escapeHtml(x.name || x.selector)}"><div class="strip-cap"><span>#${String(x.index).padStart(2, '0')} &lt;${escapeHtml(x.tag)}&gt; ${escapeHtml((x.name || x.selector).slice(0, 32))}</span><span>${escapeHtml(STATUS_LABEL[lang][x.status] || x.status)}</span></div></div>`
    )
    .join('');

  const stopCards = stops.length
    ? stops
        .map((stop) => {
          const stLabel = STATUS_LABEL[lang][stop.status] || stop.status;
          return `<article class="stop-card ${statusClass(stop.status)}" id="stop-${stop.index}">
            <div class="stop-head">
              <span class="stop-num">#${String(stop.index).padStart(2, '0')}</span>
              <h3>&lt;${escapeHtml(stop.tag)}&gt; ${escapeHtml(stop.name || '')}<code class="sel">${escapeHtml(stop.selector)}</code></h3>
              <span class="badge ${statusClass(stop.status)}">${escapeHtml(stLabel)}</span>
            </div>
            <div class="chips">${criteriaChips(stop, lang)}</div>
            <div class="stop-body">
              <figure style="margin:0">${stopImage(stop, lang)}</figure>
              <div>
                ${metricsList(stop, lang)}
                <details><summary>${escapeHtml(C.styleChanges)}</summary>${styleChangesTable(stop, lang)}</details>
                <p class="muted small" style="margin:8px 0 0">${lang === 'ko' ? '요소 박스' : 'Element box'}: x ${stop.rect.x}, y ${stop.rect.y}, ${stop.rect.width}×${stop.rect.height} px · DOM #${stop.domOrder ?? '—'}${stop.obscured.occludedBy.length ? ` · ${lang === 'ko' ? '가림' : 'covered by'}: ${escapeHtml(stop.obscured.occludedBy.join(', '))}` : ''}</p>
              </div>
            </div>
          </article>`;
        })
        .join('\n')
    : `<p class="muted">${escapeHtml(C.noFindings)}</p>`;

  const findings = reportData.issues.length
    ? reportData.issues
        .map((i) => issueCard(i, reportData.stops.find((x) => x.index === i.stopIndex), lang))
        .join('\n')
    : `<p class="muted">${escapeHtml(C.noFindings)}</p>`;

  const customNote = options.customNote ? `<div class="note-box">${escapeHtml(options.customNote)}</div>` : '';
  const attribution = options.includeAttribution === false ? '' : `<p>${escapeHtml(C.attribution)}</p>`;

  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="generator" content="Focus X-Ray ${escapeHtml(reportData.version)}">
<title>${escapeHtml(title)}</title>
<style>${reportCss(accent)}</style>
</head>
<body>
<header class="cover">
  <div class="wrap">
    <div class="brandbar"><span class="mark" aria-hidden="true">◎</span><span>${escapeHtml(brandName)}</span></div>
    <p class="kicker">Focus X-Ray · WCAG 2.2 · ${escapeHtml(title.includes('Baseline') ? 'Baseline comparison' : 'Focus audit')}</p>
    <h1>${escapeHtml(options.reportTitle || C.reportTitle)}</h1>
    <p class="lead">${escapeHtml(C.subtitle)}</p>
    <dl class="meta">${metaRows.map(([k, v]) => `<div><dt>${escapeHtml(k)}</dt><dd>${escapeHtml(v)}</dd></div>`).join('')}</dl>
  </div>
</header>
<main class="wrap">
  ${customNote}
  <div class="hero-grid">
    <div class="score-card ${statusClass(s.verdict)}">
      <span>${escapeHtml(C.score)}</span>
      <div><strong>${s.score}</strong><span class="of">/ 100</span></div>
      <span class="verdict-pill">${escapeHtml(verdictText(s.verdict, lang))}</span>
    </div>
    <ul class="kpis">
      <li><b>${s.stops}</b><span>${escapeHtml(C.stops)}</span></li>
      <li><b>${s.failures}</b><span>${escapeHtml(C.failures)}</span></li>
      <li><b>${s.warnings}</b><span>${escapeHtml(C.warnings)}</span></li>
      <li><b>${s.passedStops}</b><span>${escapeHtml(C.passedStops)}</span></li>
    </ul>
  </div>

  <section class="section" id="criteria">
    <h2>${escapeHtml(C.criteriaHead)}</h2>
    <div class="crit-grid">${criteriaCards(reportData, lang)}</div>
  </section>

  <section class="section" id="findings">
    <h2>${escapeHtml(C.findingsHead)}</h2>
    <div class="findings">${findings}</div>
  </section>

  ${hasBaseline ? baselineSection(reportData, lang) : ''}

  <section class="section big" id="evidence">
    <h2>${escapeHtml(C.evidenceHead)}</h2>
    <p class="muted small">${escapeHtml(C.evidenceSub)}</p>
    ${filmstrip || ''}
    ${!filmstrip && stripGrid ? `<div class="strip-grid">${stripGrid}</div>` : ''}
    ${stopCards}
  </section>

  <section class="section method" id="method">
    <h2>${escapeHtml(C.methodHead)}</h2>
    <ol>${C.method.map((m) => `<li>${escapeHtml(m)}</li>`).join('')}</ol>
    <p class="limits">${escapeHtml(C.limits)}</p>
    <p class="muted small" style="margin-top:10px">Focus X-Ray ${escapeHtml(reportData.version)} · ${escapeHtml(reportData.tab.endReason)} · ${reportData.tab.totalStops} ${escapeHtml(C.stops)}${reportData.tab.truncated ? ' (truncated)' : ''}</p>
  </section>
</main>
<footer>
  ${attribution}
  <p>${escapeHtml(C.footerNote)}</p>
</footer>
</body>
</html>`;
}

/** Comparison HTML: current report + baseline diff in one deliverable. */
export function buildComparisonHtml(current: FocusReport, baseline: FocusReport, options: HtmlReportOptions = {}): string {
  const lang = options.lang || 'en';
  const langTitle = lang === 'ko' ? '베이스라인 비교 리포트' : 'Baseline comparison report';
  return buildHtmlReport(current, {
    ...options,
    baseline,
    reportTitle: options.reportTitle || langTitle,
  });
}

/** Plain-text terminal summary lines. */
export function terminalSummary(report: FocusReport, lang: Lang = 'en'): string[] {
  const ko = lang === 'ko';
  const s = report.summary;
  const lines: string[] = [];
  lines.push(`Focus X-Ray ${report.version} · ${report.target} · ${report.viewport.width}×${report.viewport.height}`);
  lines.push(
    ko
      ? `  점수 ${s.score}/100 (${verdictText(s.verdict, lang)}) · 탭 스톱 ${s.stops} · 위반 ${s.failures} · 주의 ${s.warnings} · 통과 스톱 ${s.passedStops}`
      : `  Score ${s.score}/100 (${verdictText(s.verdict, lang)}) · ${s.stops} tab stops · ${s.failures} failures · ${s.warnings} warnings · ${s.passedStops} passing stops`
  );
  for (const id of ['2.4.7', '2.4.11', '2.4.13', '1.4.11'] as const) {
    const c = s.byCriterion[id];
    lines.push(`  ${id} ${criterionLabel(id, lang)}: ${c.fail} fail · ${c.warn} warn · ${c.pass} pass · ${c.na} n/a`);
  }
  for (const i of report.issues) {
    const stop = report.stops.find((x) => x.index === i.stopIndex);
    lines.push(`  ${i.severity === 'fail' ? '✗' : '!'} #${String(i.stopIndex).padStart(2, '0')} ${i.criterion} ${i.element.selector} — ${issueDetail(i, stop, lang)}`);
  }
  if (report.baseline) {
    const b = report.baseline;
    lines.push(
      ko
        ? `  베이스라인: 신규 ${b.new.length} · 해결 ${b.fixed.length} · 유지 ${b.unchanged.length} · 점수 ${b.scoreDelta >= 0 ? '+' : ''}${b.scoreDelta}`
        : `  Baseline: ${b.new.length} new · ${b.fixed.length} fixed · ${b.unchanged.length} unchanged · score ${b.scoreDelta >= 0 ? '+' : ''}${b.scoreDelta}`
    );
  }
  return lines;
}
