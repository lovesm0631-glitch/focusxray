// Focus X-Ray — shared types (browser-safe: imported by the core, CLI and Report Studio).

export type CriterionId = '2.4.7' | '2.4.11' | '2.4.13' | '1.4.11' | 'tab-order' | 'keyboard-trap';

export type CheckStatus = 'pass' | 'warn' | 'fail' | 'na';

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface ViewportSpec {
  id: string;
  width: number;
  height: number;
}

export interface StyleChange {
  property: string;
  before: string;
  after: string;
}

export interface FocusPixelStats {
  /** CSS-pixel crop used for the diff (clamped to the viewport). */
  crop: Rect;
  /** Screenshot pixel dimensions of the crop (device pixels). */
  cropPixels: { width: number; height: number };
  changedPixels: number;
  totalPixels: number;
  changedPercent: number;
  /** Bounding box of changed pixels, in page (viewport) CSS px. */
  diffBBox: Rect | null;
  /** Changed area in CSS px² (device px count / dpr²). */
  indicatorArea: number;
  /** Perimeter of the focused element in CSS px: 2 × (w + h). */
  perimeter: number;
  /** indicatorArea / perimeter — effective indicator thickness in CSS px. */
  thickness: number;
  /** Contrast between focused and unfocused pixels on changed pixels (median). */
  pixelContrast: number | null;
  /** 90th percentile of the same contrast. */
  pixelContrastP90: number | null;
  /** Best contrast computed from the element's computed focus styles. */
  styleContrast: number | null;
  /** Contrast used for 1.4.11 / 2.4.13: max(pixelContrast, styleContrast). */
  contrast: number | null;
  indicatorType: string | null;
  indicatorColor: string | null;
  indicatorWidth: number | null;
  effectiveBg: string | null;
}

export interface ObscuredInfo {
  /** Percentage (0–100) of sampled points on the focused element covered by other content. */
  occludedPercent: number;
  coveredPoints: number;
  totalPoints: number;
  /** Percentage of the element clipped outside the viewport (not author occlusion). */
  viewportClippedPercent: number;
  inViewport: boolean;
  /** Short descriptors of what covered the element (e.g. "header.site-header (sticky)"). */
  occludedBy: string[];
}

export interface RawStop {
  /** 1-based tab stop order. */
  index: number;
  tag: string;
  role: string | null;
  /** Approximate accessible name (aria-label, label, text, alt, title, placeholder). */
  name: string;
  selector: string;
  html: string;
  rect: Rect;
  viewport: { width: number; height: number };
  scroll: { x: number; y: number };
  /** Index among focusable candidates in DOM order (null if unknown). */
  domOrder: number | null;
  tabindex: number | null;
  /** Computed styles after focus. */
  computedAfter: Record<string, string>;
  /** Computed styles before focus (captured before Tab). Empty when not observed. */
  computedBefore: Record<string, string>;
  styleChanges: StyleChange[];
  ancestorChanges: StyleChange[];
  pixels: FocusPixelStats;
  obscured: ObscuredInfo;
  /** True when the focused element (or an ancestor) visibly changed style AND/OR pixels changed. */
  focusVisible: boolean;
  /** Whether :focus-visible matched in the browser at capture time. */
  focusVisiblePseudo: boolean;
  images?: {
    composite?: string;
    before?: string;
    focus?: string;
    diff?: string;
  };
  notes?: string[];
}

export interface FocusObservation {
  version: 1;
  meta: {
    url: string;
    title: string;
    generatedAt: string;
    viewport: ViewportSpec;
    devicePixelRatio: number;
    maxStops: number;
    userAgent?: string;
  };
  stops: RawStop[];
  tab: {
    totalStops: number;
    truncated: boolean;
    keyboardTrap: boolean;
    trapAt: number | null;
    /** How the traversal ended. */
    endReason: 'end-of-document' | 'cycle' | 'max-stops' | 'trap' | 'no-focusable';
  };
}

export interface CriterionResult {
  id: CriterionId;
  status: CheckStatus;
  /** Machine-readable code for localization/tests (e.g. "no-visible-change"). */
  code: string;
  /** Numeric value measured (contrast, occluded %, thickness…) when relevant. */
  value?: number;
  /** English detail sentence (JSON/report default). */
  detail: string;
}

export interface Issue {
  id: string;
  fingerprint: string;
  stopIndex: number;
  criterion: CriterionId;
  severity: 'fail' | 'warn';
  code: string;
  element: { tag: string; name: string; selector: string };
  value?: number;
  detail: string;
}

export interface AnalyzedStop extends RawStop {
  status: 'pass' | 'warn' | 'fail';
  criteria: Record<'2.4.7' | '2.4.11' | '2.4.13' | '1.4.11', CriterionResult>;
  issues: Issue[];
}

export interface CriterionTotals {
  fail: number;
  warn: number;
  pass: number;
  na: number;
}

export interface SummaryTotals {
  stops: number;
  failedStops: number;
  warnedStops: number;
  passedStops: number;
  /** 0–100 weighted score (pass = 1, warn = 0.5, fail = 0, na excluded). */
  score: number;
  verdict: 'pass' | 'warn' | 'fail';
  byCriterion: Record<CriterionId, CriterionTotals>;
  issues: number;
  failures: number;
  warnings: number;
}

export interface BaselineEntry {
  fingerprint: string;
  criterion: CriterionId;
  severity: 'fail' | 'warn';
  selector: string;
  name: string;
  stopIndex: number;
  code: string;
  value?: number;
}

export interface BaselineDiff {
  baselineTarget: string;
  baselineGeneratedAt: string;
  baselineScore: number;
  currentScore: number;
  scoreDelta: number;
  stopCountDelta: number;
  new: BaselineEntry[];
  fixed: BaselineEntry[];
  unchanged: BaselineEntry[];
  /** Issues present in baseline that cannot be resolved to a single selector. */
  unchangedCount: number;
}

export interface FocusReport {
  tool: 'focusxray';
  version: string;
  target: string;
  generatedAt: string;
  page: { url: string; title: string };
  viewport: ViewportSpec;
  devicePixelRatio: number;
  summary: SummaryTotals;
  stops: AnalyzedStop[];
  issues: Issue[];
  tab: {
    totalStops: number;
    truncated: boolean;
    keyboardTrap: boolean;
    trapAt: number | null;
    endReason: FocusObservation['tab']['endReason'];
    positiveTabindex: number[];
    orderJumps: number[];
  };
  baseline: BaselineDiff | null;
  warnings: string[];
  meta: {
    maxStops: number;
    userAgent?: string;
    /** Version of the report schema. */
    schema: 1;
  };
}

export interface BaselineSnapshot {
  tool: 'focusxray';
  version: string;
  target: string;
  generatedAt: string;
  summary: SummaryTotals;
  issues: Issue[];
  baseline: BaselineDiff | null;
  tab?: FocusReport['tab'];
}

export const CRITERIA: CriterionId[] = ['2.4.7', '2.4.11', '2.4.13', '1.4.11', 'tab-order', 'keyboard-trap'];

export const CRITERION_META: Record<
  CriterionId,
  { level: 'A' | 'AA' | 'AAA' | 'best-practice'; name: string; nameKo: string; url: string }
> = {
  '2.4.7': {
    level: 'A',
    name: 'Focus Visible',
    nameKo: '포커스 표시',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html',
  },
  '2.4.11': {
    level: 'AA',
    name: 'Focus Not Obscured (Minimum)',
    nameKo: '포커스 가려짐 (최소)',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html',
  },
  '2.4.13': {
    level: 'AAA',
    name: 'Focus Appearance',
    nameKo: '포커스 표현',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-appearance.html',
  },
  '1.4.11': {
    level: 'AA',
    name: 'Non-text Contrast',
    nameKo: '비텍스트 명도 대비',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html',
  },
  'tab-order': {
    level: 'best-practice',
    name: 'Tab order',
    nameKo: '탭 순서',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/focus-order.html',
  },
  'keyboard-trap': {
    level: 'A',
    name: 'Keyboard trap',
    nameKo: '키보드 트랩',
    url: 'https://www.w3.org/WAI/WCAG22/Understanding/no-keyboard-trap.html',
  },
};
