// Focus X-Ray — baseline comparison and CI gate helpers (browser-safe).

import type { BaselineDiff, BaselineEntry, FocusReport, Issue } from './types';
import { isValidReport } from './analyze';

export function issuesToEntries(issues: Issue[]): BaselineEntry[] {
  return issues.map((i) => ({
    fingerprint: i.fingerprint || `${i.criterion}|${i.element.selector}|${i.code}`,
    criterion: i.criterion,
    severity: i.severity,
    selector: i.element.selector,
    name: i.element.name,
    stopIndex: i.stopIndex,
    code: i.code,
    value: i.value,
  }));
}

/** Compares the current report's issues against a baseline report (same fingerprint = same issue). */
export function compareToBaseline(current: FocusReport, baseline: FocusReport): BaselineDiff {
  const baseEntries = issuesToEntries(baseline.issues || []);
  const curEntries = issuesToEntries(current.issues || []);
  const baseMap = new Map<string, BaselineEntry>();
  for (const e of baseEntries) if (!baseMap.has(e.fingerprint)) baseMap.set(e.fingerprint, e);
  const curMap = new Map<string, BaselineEntry>();
  for (const e of curEntries) if (!curMap.has(e.fingerprint)) curMap.set(e.fingerprint, e);

  const fresh: BaselineEntry[] = [];
  const unchanged: BaselineEntry[] = [];
  for (const [fp, e] of curMap) {
    if (baseMap.has(fp)) unchanged.push({ ...baseMap.get(fp)!, stopIndex: e.stopIndex });
    else fresh.push(e);
  }
  const fixed: BaselineEntry[] = [];
  for (const [fp, e] of baseMap) if (!curMap.has(fp)) fixed.push(e);

  return {
    baselineTarget: baseline.target || baseline.page?.url || 'baseline',
    baselineGeneratedAt: baseline.generatedAt || '',
    baselineScore: baseline.summary?.score ?? 0,
    currentScore: current.summary.score,
    scoreDelta: current.summary.score - (baseline.summary?.score ?? 0),
    stopCountDelta: current.summary.stops - (baseline.summary?.stops ?? 0),
    new: fresh,
    fixed,
    unchanged,
    unchangedCount: unchanged.length,
  };
}

export function attachBaseline(current: FocusReport, baseline: FocusReport): FocusReport {
  return { ...current, baseline: compareToBaseline(current, baseline) };
}

export function parseReportJson(text: string): FocusReport {
  let parsed: any;
  try {
    parsed = JSON.parse(text);
  } catch (err: any) {
    throw new Error(`Not valid JSON: ${err && err.message ? err.message : err}`);
  }
  if (!isValidReport(parsed)) {
    throw new Error('Not a Focus X-Ray report (expected tool: "focusxray", stops[], summary).');
  }
  return parsed;
}

export type GateMode = 'any' | 'critical' | 'new' | 'none';

export interface GateResult {
  passed: boolean;
  mode: GateMode;
  message: string;
}

export function parseFailOn(value: string | null | undefined): GateMode {
  const v = String(value || '').trim().toLowerCase();
  if (!v) return 'none';
  if (v === 'any' || v === 'critical' || v === 'new') return v;
  if (v === 'none' || v === 'off' || v === 'false') return 'none';
  throw new Error(`Bad --fail-on "${value}". Use: any, critical, new, none`);
}

export function evaluateGate(report: FocusReport, mode: GateMode): GateResult {
  if (mode === 'none') return { passed: true, mode, message: 'no gate' };
  if (mode === 'any') {
    const fails = report.issues.filter((i) => i.severity === 'fail').length;
    return { passed: fails === 0, mode, message: fails ? `${fails} failure(s)` : 'no failures' };
  }
  if (mode === 'critical') {
    const critical = report.issues.filter(
      (i) => i.severity === 'fail' && (i.criterion === '2.4.7' || i.criterion === '2.4.11' || i.criterion === 'keyboard-trap')
    ).length;
    return { passed: critical === 0, mode, message: critical ? `${critical} critical failure(s) (2.4.7/2.4.11/trap)` : 'no critical failures' };
  }
  // new: requires a baseline; with no baseline, falls back to any failure.
  if (report.baseline) {
    const n = report.baseline.new.length;
    return { passed: n === 0, mode, message: n ? `${n} new issue(s) since baseline` : 'no new issues since baseline' };
  }
  const fails = report.issues.filter((i) => i.severity === 'fail').length;
  return { passed: fails === 0, mode, message: fails ? `${fails} failure(s) (no baseline loaded)` : 'no failures (no baseline loaded)' };
}

/** A compact PR-comment / job-summary Markdown report. */
export function buildMarkdownReport(report: FocusReport, opts: { lang?: 'en' | 'ko' } = {}): string {
  const ko = opts.lang === 'ko';
  const s = report.summary;
  const lines: string[] = [];
  const badge = s.verdict === 'pass' ? (ko ? '통과' : 'PASS') : s.verdict === 'warn' ? (ko ? '주의' : 'WARN') : (ko ? '위반' : 'FAIL');
  lines.push(`## ${ko ? '🔦 Focus X-Ray 감사 결과' : '🔦 Focus X-Ray audit'} — ${badge} · ${s.score}/100`);
  lines.push('');
  lines.push(ko ? `**대상:** ${report.target}` : `**Target:** ${report.target}`);
  lines.push(ko ? `**뷰포트:** ${report.viewport.width}×${report.viewport.height} · **탭 스톱:** ${s.stops} · **실패:** ${s.failures} · **주의:** ${s.warnings}` : `**Viewport:** ${report.viewport.width}×${report.viewport.height} · **Tab stops:** ${s.stops} · **Failures:** ${s.failures} · **Warnings:** ${s.warnings}`);
  lines.push('');
  lines.push(`| ${ko ? '기준' : 'Criterion'} | ${ko ? '실패' : 'Fail'} | ${ko ? '주의' : 'Warn'} | ${ko ? '통과' : 'Pass'} | N/A |`);
  lines.push('| --- | ---: | ---: | ---: | ---: |');
  for (const id of ['2.4.7', '2.4.11', '2.4.13', '1.4.11', 'tab-order', 'keyboard-trap'] as const) {
    const c = s.byCriterion[id];
    lines.push(`| ${id} | ${c.fail} | ${c.warn} | ${c.pass} | ${c.na} |`);
  }
  lines.push('');
  if (report.baseline) {
    const b = report.baseline;
    lines.push(
      ko
        ? `**베이스라인 비교:** 신규 ${b.new.length} · 해결 ${b.fixed.length} · 유지 ${b.unchanged.length} · 점수 ${b.scoreDelta >= 0 ? '+' : ''}${b.scoreDelta}`
        : `**Baseline diff:** ${b.new.length} new · ${b.fixed.length} fixed · ${b.unchanged.length} unchanged · score ${b.scoreDelta >= 0 ? '+' : ''}${b.scoreDelta}`
    );
    lines.push('');
  }
  if (!report.issues.length) {
    lines.push(ko ? '모든 탭 스톱에서 포커스 표시가 보였고 가려짐·대비 문제가 없었습니다. 🎉' : 'Every tab stop showed a visible, unobscured focus indicator with sufficient contrast. 🎉');
    lines.push('');
  } else {
    lines.push(`| # | ${ko ? '요소' : 'Element'} | ${ko ? '기준' : 'Criterion'} | ${ko ? '판정' : 'Result'} | ${ko ? '측정값' : 'Measured'} |`);
    lines.push('| ---: | --- | --- | --- | --- |');
    for (const i of report.issues.slice(0, 40)) {
      const icon = i.severity === 'fail' ? '❌' : '⚠️';
      const val =
        i.criterion === '1.4.11' || i.criterion === '2.4.13'
          ? i.value !== undefined
            ? `${i.value}`
            : ''
          : i.value !== undefined
            ? `${i.value}%`
            : '';
      lines.push(`| ${i.stopIndex} | \`${escapeMd(i.element.selector)}\` ${escapeMd(i.element.name).slice(0, 40)} | ${i.criterion} | ${icon} ${i.severity} | ${val} |`);
    }
    if (report.issues.length > 40) lines.push(ko ? `\n… 외 ${report.issues.length - 40}건 (전체는 HTML/JSON 리포트)` : `\n…and ${report.issues.length - 40} more (see the HTML/JSON report)`);
    lines.push('');
  }
  if (report.tab.keyboardTrap) lines.push(ko ? `> ⛔ **키보드 트랩:** ${report.tab.trapAt}번째 탭 스톱에서 Tab 키가 빠져나오지 못했습니다.` : `> ⛔ **Keyboard trap:** Tab did not leave stop #${report.tab.trapAt}.`);
  lines.push('');
  lines.push(ko ? `<sub>Focus X-Ray ${report.version} · 실제 Chromium Tab 이동 + 포커스 전/후 픽셀 비교 · 증거 이미지는 아티팩트 참고</sub>` : `<sub>Focus X-Ray ${report.version} · real Chromium Tab traversal + before/after pixel diff · evidence images in the uploaded artifact</sub>`);
  return lines.join('\n') + '\n';
}

function escapeMd(s: string): string {
  return String(s || '').replace(/\|/g, '\\|').replace(/\n/g, ' ');
}
