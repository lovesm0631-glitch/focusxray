// Focus X-Ray — pure analysis engine. Turns a raw browser capture (stops + pixel diff stats)
// into deterministic WCAG 2.4.7 / 2.4.11 / 2.4.13 / 1.4.11 verdicts, tab-order findings and issues.

import type {
  AnalyzedStop,
  CheckStatus,
  CriterionId,
  CriterionResult,
  CriterionTotals,
  FocusObservation,
  FocusReport,
  Issue,
  RawStop,
  SummaryTotals,
} from './types';
import { CRITERIA, CRITERION_META } from './types';

export const TOOL_VERSION = '0.1.0';

const EMPTY_TOTALS = (): CriterionTotals => ({ fail: 0, warn: 0, pass: 0, na: 0 });

function issueId(code: string, stopIndex: number): string {
  return `${code}-${stopIndex}`;
}

function round(n: number, digits = 2): number {
  const p = Math.pow(10, digits);
  return Math.round(n * p) / p;
}

export function fingerprintFor(criterion: CriterionId, selector: string, code: string): string {
  return `${criterion}|${selector}|${code}`;
}

function issueFor(
  stop: RawStop,
  criterion: CriterionId,
  severity: 'fail' | 'warn',
  code: string,
  detail: string,
  value?: number
): Issue {
  return {
    id: issueId(code, stop.index),
    fingerprint: fingerprintFor(criterion, stop.selector, code),
    stopIndex: stop.index,
    criterion,
    severity,
    code,
    element: { tag: stop.tag, name: stop.name, selector: stop.selector },
    ...(value !== undefined ? { value: round(value, 2) } : {}),
    detail,
  };
}

function evaluate2_4_7(stop: RawStop, visible: boolean): CriterionResult {
  const id = '2.4.7';
  if (visible) {
    return {
      id,
      status: 'pass',
      code: 'visible-focus',
      detail: `Focus change detected: ${stop.styleChanges.length} style change(s), ${stop.pixels.changedPixels} changed pixel(s).`,
    };
  }
  return {
    id,
    status: 'fail',
    code: 'no-visible-change',
    detail: 'No visible focus change was detected: computed focus styles did not change and the pixels around the element stayed the same after Tab.',
  };
}

function evaluate2_4_11(stop: RawStop): CriterionResult {
  const id = '2.4.11';
  const occ = stop.obscured.occludedPercent;
  const by = stop.obscured.occludedBy.length ? ` by ${stop.obscured.occludedBy.join(', ')}` : '';
  if (occ >= 99) {
    return {
      id,
      status: 'fail',
      code: 'fully-obscured',
      value: occ,
      detail: `Focused element is entirely hidden${by} (${occ}% of its sampled area is covered).`,
    };
  }
  if (occ >= 10) {
    return {
      id,
      status: 'warn',
      code: 'partially-obscured',
      value: occ,
      detail: `Focused element is partially covered${by} (${occ}% of its area). 2.4.11 (AA) fails only when entirely hidden; 2.4.12 (AAA) requires no partial obstruction.`,
    };
  }
  if (occ > 0) {
    return {
      id,
      status: 'pass',
      code: 'minor-overlap',
      value: occ,
      detail: `Focused element is almost fully visible (${occ}% overlap${by}).`,
    };
  }
  if (stop.obscured.viewportClippedPercent >= 50) {
    return {
      id,
      status: 'warn',
      code: 'clipped-by-viewport',
      value: stop.obscured.viewportClippedPercent,
      detail: `${stop.obscured.viewportClippedPercent}% of the focused element is outside the viewport (not author-created occlusion).`,
    };
  }
  return { id, status: 'pass', code: 'not-obscured', value: 0, detail: 'Focused element is not covered by other content.' };
}

function evaluate2_4_13(stop: RawStop, visible: boolean): CriterionResult {
  const id = '2.4.13';
  if (!visible) {
    return {
      id,
      status: 'fail',
      code: 'no-focus-indicator',
      value: 0,
      detail: 'No focus indicator to measure (also fails 2.4.7).',
    };
  }
  const t = stop.pixels.thickness;
  const c = stop.pixels.contrast;
  const occ = stop.obscured.occludedPercent;
  if (occ >= 99) {
    return {
      id,
      status: 'na',
      code: 'obscured',
      value: occ,
      detail: `Not measured: the focused element is entirely hidden by other content (see 2.4.11, ${occ}% covered).`,
    };
  }
  const finalize = (res: CriterionResult): CriterionResult => {
    if (occ >= 10 && res.status === 'fail') {
      return {
        id,
        status: 'warn',
        code: 'partially-obscured',
        value: res.value,
        detail: `Part of the focus indicator is hidden (${occ}% of the element is covered), so the measured area (${round(t, 2)} CSS px effective thickness) may be incomplete.`,
      };
    }
    return res;
  };
  const areaOk = t >= 1.9;
  if (c == null) {
    return finalize({
      id,
      status: 'warn',
      code: 'contrast-unknown',
      value: t,
      detail: `Indicator area is ${round(t, 2)} CSS px thick (2 px required); contrast could not be measured.`,
    });
  }
  const contrastOk = c >= 3;
  if (areaOk && contrastOk) {
    return {
      id,
      status: 'pass',
      code: 'meets-area-and-contrast',
      value: t,
      detail: `Indicator is ${round(t, 2)} CSS px thick (≥ 2 px) with ${c}:1 contrast (≥ 3:1).`,
    };
  }
  if (!areaOk && !contrastOk) {
    return finalize({
      id,
      status: 'fail',
      code: 'area-and-contrast-too-low',
      value: t,
      detail: `Indicator is only ${round(t, 2)} CSS px thick (needs 2 px / 2× perimeter area) and contrast is ${c}:1 (needs 3:1).`,
    });
  }
  if (!areaOk) {
    return finalize({
      id,
      status: 'fail',
      code: 'area-too-small',
      value: t,
      detail: `Focus indicator area is too small: ${round(t, 2)} CSS px effective thickness (needs at least 2 CSS px around the perimeter).`,
    });
  }
  return finalize({
    id,
    status: 'fail',
    code: 'contrast-too-low',
    value: c,
    detail: `Focus indicator contrast is ${c}:1 (needs at least 3:1 against adjacent colors).`,
  });
}

function evaluate1_4_11(stop: RawStop, visible: boolean): CriterionResult {
  const id = '1.4.11';
  if (!visible) {
    return {
      id,
      status: 'na',
      code: 'no-indicator',
      detail: 'No focus indicator to measure (not applicable; see 2.4.7).',
    };
  }
  const c = stop.pixels.contrast;
  if (c == null) {
    return { id, status: 'warn', code: 'contrast-unknown', detail: 'Focus indicator contrast could not be measured.' };
  }
  if (c >= 3) {
    return {
      id,
      status: 'pass',
      code: 'contrast-ok',
      value: c,
      detail: `Focus indicator contrast is ${c}:1 (≥ 3:1).`,
    };
  }
  return {
    id,
    status: 'fail',
    code: 'low-contrast',
    value: c,
    detail: `Focus indicator contrast is only ${c}:1 against adjacent colors (needs at least 3:1).`,
  };
}

function statusFromCriteria(c: Record<'2.4.7' | '2.4.11' | '2.4.13' | '1.4.11', CriterionResult>): 'pass' | 'warn' | 'fail' {
  const vals = Object.values(c).map((x) => x.status);
  if (vals.includes('fail')) return 'fail';
  if (vals.includes('warn')) return 'warn';
  return 'pass';
}

function addCriterion(totals: CriterionTotals, status: CheckStatus): void {
  if (status === 'pass') totals.pass += 1;
  else if (status === 'warn') totals.warn += 1;
  else if (status === 'fail') totals.fail += 1;
  else totals.na += 1;
}

export function analyzeStop(stop: RawStop): AnalyzedStop {
  const visible = !!(stop.focusVisible || (stop.styleChanges.length > 0 && stop.pixels.changedPixels > 0) || stop.pixels.changedPixels >= 8);
  const criteria = {
    '2.4.7': evaluate2_4_7(stop, visible),
    '2.4.11': evaluate2_4_11(stop),
    '2.4.13': evaluate2_4_13(stop, visible),
    '1.4.11': evaluate1_4_11(stop, visible),
  };
  const issues: Issue[] = [];
  for (const c of Object.values(criteria)) {
    if (c.status === 'fail' || c.status === 'warn') {
      issues.push(issueFor(stop, c.id, c.status, c.code, c.detail, c.value));
    }
  }
  return { ...stop, focusVisible: visible, criteria, issues, status: statusFromCriteria(criteria) };
}

export function analyzeFocus(observation: FocusObservation, opts: { version?: string; target?: string } = {}): FocusReport {
  const version = opts.version || TOOL_VERSION;
  const stops: AnalyzedStop[] = observation.stops.map((s) => analyzeStop(s));
  const allIssues: Issue[] = [];
  const byCriterion: Record<CriterionId, CriterionTotals> = {
    '2.4.7': EMPTY_TOTALS(),
    '2.4.11': EMPTY_TOTALS(),
    '2.4.13': EMPTY_TOTALS(),
    '1.4.11': EMPTY_TOTALS(),
    'tab-order': EMPTY_TOTALS(),
    'keyboard-trap': EMPTY_TOTALS(),
  };

  for (const s of stops) {
    addCriterion(byCriterion['2.4.7'], s.criteria['2.4.7'].status);
    addCriterion(byCriterion['2.4.11'], s.criteria['2.4.11'].status);
    addCriterion(byCriterion['2.4.13'], s.criteria['2.4.13'].status);
    addCriterion(byCriterion['1.4.11'], s.criteria['1.4.11'].status);
    allIssues.push(...s.issues);
  }

  // Tab order: positive tabindex values and backwards DOM jumps.
  const positiveTabindex: number[] = [];
  const orderJumps: number[] = [];
  let prevOrder: number | null = null;
  for (const s of stops) {
    const hasPositive = s.tabindex != null && s.tabindex > 0;
    if (hasPositive) {
      positiveTabindex.push(s.index);
      const issue = issueFor(
        s,
        'tab-order',
        'warn',
        'positive-tabindex',
        `Element uses tabindex="${s.tabindex}". Positive tabindex values override the natural DOM order and often make keyboard focus jump around the page.`,
        s.tabindex
      );
      s.issues.push(issue);
      allIssues.push(issue);
      addCriterion(byCriterion['tab-order'], 'warn');
    }
    if (s.domOrder != null) {
      if (prevOrder != null && s.domOrder < prevOrder && !hasPositive) {
        orderJumps.push(s.index);
        const issue = issueFor(
          s,
          'tab-order',
          'warn',
          'dom-order-jump',
          `Tab moved backwards in DOM order (from position ${prevOrder} to ${s.domOrder}); keyboard focus order no longer follows the reading order.`
        );
        s.issues.push(issue);
        allIssues.push(issue);
        addCriterion(byCriterion['tab-order'], 'warn');
      }
      prevOrder = s.domOrder;
    }
    if (s.issues.length) s.status = statusFromCriteria(s.criteria);
    if (s.issues.some((i) => i.severity === 'fail')) s.status = 'fail';
    else if (s.issues.some((i) => i.severity === 'warn')) s.status = s.status === 'fail' ? 'fail' : 'warn';
  }

  // Keyboard trap.
  if (observation.tab.keyboardTrap) {
    const at = observation.tab.trapAt || stops.length;
    const stop = stops.find((s) => s.index === at) || stops[stops.length - 1];
    if (stop) {
      const issue = issueFor(
        stop,
        'keyboard-trap',
        'fail',
        'keyboard-trap',
        'Keyboard focus is trapped: pressing Tab repeatedly kept focus on this element and did not move to the next control.'
      );
      stop.issues.push(issue);
      stop.status = 'fail';
      allIssues.push(issue);
      addCriterion(byCriterion['keyboard-trap'], 'fail');
    } else {
      addCriterion(byCriterion['keyboard-trap'], 'fail');
    }
  } else {
    addCriterion(byCriterion['keyboard-trap'], 'pass');
  }

  // Compute weighted score.
  let weighted = 0;
  let total = 0;
  const weight = (st: CheckStatus): [number, number] => (st === 'na' ? [0, 0] : st === 'pass' ? [1, 1] : st === 'warn' ? [0.5, 1] : [0, 1]);
  for (const s of stops) {
    for (const c of ['2.4.7', '2.4.11', '2.4.13', '1.4.11'] as const) {
      const [w, t] = weight(s.criteria[c].status);
      weighted += w;
      total += t;
    }
  }
  const tabTotals = byCriterion['tab-order'];
  total += tabTotals.fail + tabTotals.warn;
  weighted += tabTotals.warn * 0.5;
  total += 1;
  weighted += observation.tab.keyboardTrap ? 0 : 1;
  const score = total > 0 ? Math.round((weighted / total) * 100) : 100;

  const failures = allIssues.filter((i) => i.severity === 'fail').length;
  const warnings = allIssues.filter((i) => i.severity === 'warn').length;
  const failedStopSet = new Set(stops.filter((s) => s.status === 'fail').map((s) => s.index));
  const warnedStopSet = new Set(stops.filter((s) => s.status === 'warn').map((s) => s.index));
  const summary: SummaryTotals = {
    stops: stops.length,
    failedStops: failedStopSet.size,
    warnedStops: warnedStopSet.size,
    passedStops: stops.filter((s) => s.status === 'pass').length,
    score,
    verdict: failures > 0 ? 'fail' : warnings > 0 ? 'warn' : 'pass',
    byCriterion,
    issues: allIssues.length,
    failures,
    warnings,
  };

  allIssues.sort((a, b) => a.stopIndex - b.stopIndex || severityRank(b.severity) - severityRank(a.severity));

  const report: FocusReport = {
    tool: 'focusxray',
    version,
    target: opts.target || observation.meta.url,
    generatedAt: observation.meta.generatedAt || new Date().toISOString(),
    page: { url: observation.meta.url, title: observation.meta.title },
    viewport: observation.meta.viewport,
    devicePixelRatio: observation.meta.devicePixelRatio,
    summary,
    stops,
    issues: allIssues,
    tab: {
      totalStops: observation.tab.totalStops,
      truncated: observation.tab.truncated,
      keyboardTrap: observation.tab.keyboardTrap,
      trapAt: observation.tab.trapAt,
      endReason: observation.tab.endReason,
      positiveTabindex,
      orderJumps,
    },
    baseline: null,
    warnings: [],
    meta: {
      maxStops: observation.meta.maxStops,
      userAgent: observation.meta.userAgent,
      schema: 1,
    },
  };
  return report;
}

function severityRank(s: 'fail' | 'warn'): number {
  return s === 'fail' ? 2 : 1;
}

/** Returns a validated baseline snapshot object from any parsed JSON. */
export function toBaselineSnapshot(input: any): FocusReport | null {
  if (!input || typeof input !== 'object') return null;
  if (input.tool !== 'focusxray') return null;
  if (!Array.isArray(input.issues) || !input.summary) return null;
  return input as FocusReport;
}

export function isValidReport(input: any): input is FocusReport {
  return !!(
    input &&
    typeof input === 'object' &&
    input.tool === 'focusxray' &&
    Array.isArray(input.stops) &&
    input.summary &&
    typeof input.summary.score === 'number'
  );
}

export { CRITERIA, CRITERION_META };
