// Focus X-Ray — report copy in English and Korean (browser-safe).

import type { CriterionId, CriterionResult, FocusReport } from './types';
import { CRITERION_META } from './types';

export type Lang = 'en' | 'ko';

export interface CriterionCopy {
  id: CriterionId;
  level: string;
  name: string;
  short: string;
}

export const CRITERION_COPY: Record<Lang, Record<CriterionId, CriterionCopy>> = {
  en: {
    '2.4.7': {
      id: '2.4.7',
      level: 'A',
      name: 'Focus Visible',
      short: 'Does pressing Tab produce any visible focus change at all?',
    },
    '2.4.11': {
      id: '2.4.11',
      level: 'AA',
      name: 'Focus Not Obscured (Minimum)',
      short: 'Is the focused control hidden behind a sticky header, footer, modal or overlay?',
    },
    '2.4.13': {
      id: '2.4.13',
      level: 'AAA',
      name: 'Focus Appearance',
      short: 'Is the indicator at least 2 CSS px thick around the perimeter with 3:1 change contrast?',
    },
    '1.4.11': {
      id: '1.4.11',
      level: 'AA',
      name: 'Non-text Contrast',
      short: 'Does the focus indicator reach 3:1 against adjacent colors?',
    },
    'tab-order': {
      id: 'tab-order',
      level: 'Best practice',
      name: 'Tab order',
      short: 'Positive tabindex or backwards jumps in DOM order.',
    },
    'keyboard-trap': {
      id: 'keyboard-trap',
      level: 'A',
      name: 'Keyboard trap',
      short: 'Tab repeatedly stays on the same element and cannot move on.',
    },
  },
  ko: {
    '2.4.7': {
      id: '2.4.7',
      level: 'A',
      name: '포커스 표시',
      short: 'Tab을 눌렀을 때 포커스 변화가 눈에 보이는가?',
    },
    '2.4.11': {
      id: '2.4.11',
      level: 'AA',
      name: '포커스 가려짐 (최소)',
      short: '포커스된 컨트롤이 스티키 헤더·푸터·모달·오버레이에 가려지는가?',
    },
    '2.4.13': {
      id: '2.4.13',
      level: 'AAA',
      name: '포커스 표현',
      short: '표시가 둘레 2 CSS px 이상이고 변화 대비가 3:1 이상인가?',
    },
    '1.4.11': {
      id: '1.4.11',
      level: 'AA',
      name: '비텍스트 명도 대비',
      short: '포커스 표시가 인접 색과 3:1 이상 대비되는가?',
    },
    'tab-order': {
      id: 'tab-order',
      level: '권장',
      name: '탭 순서',
      short: '양수 tabindex 또는 DOM 읽기 순서를 거스르는 이동.',
    },
    'keyboard-trap': {
      id: 'keyboard-trap',
      level: 'A',
      name: '키보드 트랩',
      short: 'Tab을 반복해도 같은 요소에 머물러 빠져나오지 못함.',
    },
  },
};

export const STATUS_LABEL: Record<Lang, Record<string, string>> = {
  en: { fail: 'Violation', warn: 'Warning', pass: 'Pass', na: 'N/A', 'pass-verdict': 'PASS', 'warn-verdict': 'WARN', 'fail-verdict': 'FAIL' },
  ko: { fail: '위반', warn: '주의', pass: '통과', na: '해당 없음', 'pass-verdict': '통과', 'warn-verdict': '주의', 'fail-verdict': '위반' },
};

export function criterionName(id: CriterionId, lang: Lang): string {
  return CRITERION_COPY[lang][id].name;
}

export function criterionLabel(id: CriterionId, lang: Lang): string {
  return `${id} ${CRITERION_COPY[lang][id].name}`;
}

/** Localized sentence for a criterion result. */
export function criterionDetail(c: CriterionResult, stop: any, lang: Lang): string {
  if (lang === 'en') return c.detail;
  const by = stop?.obscured?.occludedBy?.length ? ` (${stop.obscured.occludedBy.join(', ')})` : '';
  const v = c.value;
  switch (c.id) {
    case '2.4.7':
      if (c.code === 'visible-focus') return `포커스 변화 감지: 스타일 변경 ${stop.styleChanges?.length || 0}건, 변경 픽셀 ${stop.pixels?.changedPixels ?? 0}개.`;
      return '포커스 변화가 눈에 보이지 않음: Tab 이후 계산 스타일이 바뀌지 않았고 요소 주변 픽셀도 그대로였습니다.';
    case '2.4.11':
      if (c.code === 'fully-obscured') return `포커스된 요소가 다른 콘텐츠에 완전히 가려짐${by} — 샘플 영역의 ${v}%가 덮여 있음.`;
      if (c.code === 'partially-obscured') return `포커스된 요소가 부분적으로 가려짐${by} (${v}%). 2.4.11(AA)은 완전히 가려질 때만 위반, 2.4.12(AAA)는 부분 가려짐도 불허.`;
      if (c.code === 'minor-overlap') return `거의 다 보임 (${v}%만 겹침${by}).`;
      if (c.code === 'clipped-by-viewport') return `포커스된 요소의 ${v}%가 뷰포트 밖에 있음(작성자 콘텐츠에 의한 가려짐은 아님).`;
      return '포커스된 요소가 다른 콘텐츠에 가려지지 않음.';
    case '2.4.13':
      if (c.code === 'no-focus-indicator') return '측정할 포커스 표시가 없음 (2.4.7도 위반).';
      if (c.code === 'contrast-unknown') return `표시 두께 ${v} CSS px(2 px 이상 필요), 대비는 측정하지 못함.`;
      if (c.code === 'meets-area-and-contrast') return `표시 두께 ${v} CSS px(≥ 2 px), 대비 ${stop.pixels?.contrast}:1(≥ 3:1).`;
      if (c.code === 'area-and-contrast-too-low') return `두께 ${v} CSS px(2 px 필요)이고 대비도 ${stop.pixels?.contrast}:1(3:1 필요)로 모두 부족.`;
      if (c.code === 'area-too-small') return `포커스 표시 면적이 부족: 유효 두께 ${v} CSS px (둘레 기준 최소 2 CSS px 필요).`;
      if (c.code === 'contrast-too-low') return `포커스 표시 대비가 ${v}:1 (인접 색 대비 최소 3:1 필요).`;
      return c.detail;
    case '1.4.11':
      if (c.code === 'no-indicator') return '측정할 포커스 표시가 없음 (해당 없음, 2.4.7 참고).';
      if (c.code === 'contrast-unknown') return '포커스 표시 대비를 측정하지 못함.';
      if (c.code === 'contrast-ok') return `포커스 표시 대비 ${v}:1 (≥ 3:1).`;
      if (c.code === 'low-contrast') return `포커스 표시 대비가 ${v}:1에 불과 (인접 색 대비 최소 3:1 필요).`;
      return c.detail;
    default:
      return c.detail;
  }
}

export function issueDetailKo(issue: any, stop: any): string {
  const c: CriterionResult = { id: issue.criterion, status: issue.severity, code: issue.code, value: issue.value, detail: issue.detail };
  if (issue.criterion === 'tab-order') {
    if (issue.code === 'positive-tabindex') return `tabindex="${issue.value}" 사용 — 양수 tabindex는 자연스러운 DOM 순서를 덮어써 키보드 포커스가 페이지를 튀게 만듭니다.`;
    if (issue.code === 'dom-order-jump') return 'Tab 이동이 DOM 순서를 뒤로 거슬러 이동했습니다 — 키보드 포커스 순서가 읽기 순서와 다릅니다.';
  }
  if (issue.criterion === 'keyboard-trap') return '키보드 트랩: Tab을 반복해도 포커스가 이 요소에 머물러 다음 컨트롤로 이동하지 못했습니다.';
  const stopLike = stop || { obscured: { occludedBy: [] }, styleChanges: [], pixels: {} };
  return criterionDetail(c, stopLike, 'ko');
}

export function issueDetail(issue: any, stop: any, lang: Lang): string {
  if (lang === 'ko') return issueDetailKo(issue, stop);
  return issue.detail;
}

export function verdictText(verdict: FocusReport['summary']['verdict'], lang: Lang): string {
  return STATUS_LABEL[lang][`${verdict}-verdict`];
}

export function endReasonText(reason: string, lang: Lang): string {
  const map: Record<string, { en: string; ko: string }> = {
    'end-of-document': { en: 'Tab left the document', ko: '문서 끝에 도달' },
    cycle: { en: 'Tab order cycled back to the first control', ko: '첫 컨트롤로 순환' },
    'max-stops': { en: 'Stopped at the --max-stops limit', ko: '--max-stops 한도에서 중지' },
    trap: { en: 'Stopped on a keyboard trap', ko: '키보드 트랩에서 중지' },
    'no-focusable': { en: 'No focusable controls found', ko: '포커스 가능한 컨트롤 없음' },
  };
  return (map[reason] || { en: reason, ko: reason })[lang];
}

export const REPORT_COPY = {
  en: {
    reportTitle: 'Keyboard Focus Accessibility Audit',
    subtitle: 'Real Chromium Tab traversal + before/after pixel evidence',
    preparedFor: 'Prepared for',
    preparedBy: 'Prepared by',
    date: 'Date',
    target: 'Target',
    viewport: 'Viewport',
    score: 'Focus score',
    stops: 'Tab stops',
    failures: 'Violations',
    warnings: 'Warnings',
    passedStops: 'Passing stops',
    criteriaHead: 'WCAG criteria at a glance',
    findingsHead: 'Priority findings',
    noFindings: 'No focus issues found in this run.',
    evidenceHead: 'Stop-by-stop evidence (filmstrip)',
    evidenceSub: 'Each cell is one Tab press. Magenta pixels are what changed when focus landed; the outline shows the element box.',
    stop: 'Stop',
    element: 'Element',
    metrics: 'Measurements',
    styleChanges: 'Style changes (before → after)',
    none: 'None',
    baselineHead: 'Baseline comparison',
    newIssues: 'New since baseline',
    fixedIssues: 'Fixed since baseline',
    unchangedIssues: 'Unchanged',
    scoreDelta: 'Score change',
    methodHead: 'Method & how to read this report',
    method: [
      'A real headless Chromium opens the target URL at the stated viewport and presses Tab once per stop (no synthetic focus() calls).',
      'Before and after each Tab press we take a viewport screenshot. Pixels are compared around the focused element; changed pixels become the focus-indicator area and their before/after contrast is measured.',
      '2.4.7 fails when neither computed styles nor pixels change. 2.4.11 hit-tests a grid of points on the element with document.elementFromPoint to find overlays. 2.4.13 needs ≥ 2 CSS px effective thickness (area ÷ perimeter) and ≥ 3:1 contrast. 1.4.11 checks the indicator contrast against adjacent colors (≥ 3:1).',
      '2.4.11 (AA) fails when the component is entirely hidden; partial obstruction is reported as a warning that also matters for 2.4.12 (AAA).',
    ],
    limits:
      'Limits: this is an assistant, not a certification. Only the captured viewport and Tab path are tested; iframes, shadow DOM internals, screen-reader semantics, hover/mouse-only states, canvas and video are out of scope. Gradient/background-image contrast is approximated from computed solid colors and sampled pixels. Check unusual pages manually.',
    attribution: 'Generated with Focus X-Ray — real Chromium Tab traversal + before/after pixel diff.',
    footerNote: '100% local analysis · no page HTML or screenshots uploaded by the CLI · focusxray.vercel.app',
    metricThickness: 'Indicator thickness',
    metricContrast: 'Indicator contrast',
    metricChanged: 'Changed pixels',
    metricObscured: 'Obscured area',
    metricPerim: 'Perimeter',
    metricStyleContrast: 'Style contrast',
    metricPixelContrast: 'Pixel contrast',
    status: 'Status',
    allStops: 'All stops',
    issuesOnly: 'Findings only',
    yes: 'Yes',
    no: 'No',
  },
  ko: {
    reportTitle: '키보드 포커스 접근성 감사 리포트',
    subtitle: '실제 Chromium Tab 이동 + 포커스 전/후 픽셀 증거',
    preparedFor: '제출 대상',
    preparedBy: '작성',
    date: '날짜',
    target: '대상 URL',
    viewport: '뷰포트',
    score: '포커스 점수',
    stops: '탭 스톱',
    failures: '위반',
    warnings: '주의',
    passedStops: '통과 스톱',
    criteriaHead: 'WCAG 기준 한눈에 보기',
    findingsHead: '우선 조치 항목',
    noFindings: '이번 실행에서 포커스 문제가 발견되지 않았습니다.',
    evidenceHead: '스톱별 증거 (필름스트립)',
    evidenceSub: '각 칸이 Tab 한 번입니다. 자홍색 픽셀이 포커스가 올 때 바뀐 부분이고, 테두리는 요소의 박스입니다.',
    stop: '스톱',
    element: '요소',
    metrics: '측정값',
    styleChanges: '스타일 변화 (전 → 후)',
    none: '없음',
    baselineHead: '베이스라인 비교',
    newIssues: '베이스라인 이후 신규',
    fixedIssues: '베이스라인 이후 해결',
    unchangedIssues: '그대로',
    scoreDelta: '점수 변화',
    methodHead: '측정 방법과 읽는 법',
    method: [
      '헤드리스 Chromium이 지정한 뷰포트로 대상 URL을 열고 스톱마다 Tab 키를 한 번씩 누릅니다(합성 focus() 호출이 아님).',
      'Tab을 누르기 전과 후에 뷰포트 스크린샷을 찍어 포커스된 요소 주변 픽셀을 비교합니다. 바뀐 픽셀이 포커스 표시 면적이 되고, 전/후 대비를 측정합니다.',
      '2.4.7은 계산 스타일과 픽셀 모두 변하지 않으면 위반입니다. 2.4.11은 요소 위 샘플 격자에 document.elementFromPoint 히트 테스트로 오버레이를 찾습니다. 2.4.13은 유효 두께(면적 ÷ 둘레) 2 CSS px 이상과 대비 3:1 이상을 요구합니다. 1.4.11은 표시 색과 인접 색의 대비(≥ 3:1)를 확인합니다.',
      '2.4.11(AA)은 컴포넌트가 완전히 가려질 때 위반이며, 부분 가려짐은 주의로 보고하지만 2.4.12(AAA)에서는 문제가 됩니다.',
    ],
    limits:
      '한계: 이 리포트는 보조 자료이지 인증이 아닙니다. 캡처한 뷰포트와 Tab 경로만 검사하며 iframe, shadow DOM 내부, 스크린리더 의미 구조, 호버·마우스 전용 상태, 캔버스·비디오는 범위 밖입니다. 그라데이션·배경 이미지와의 대비는 계산된 단색과 샘플링 픽셀로 근사합니다. 특이한 페이지는 직접 확인하세요.',
    attribution: 'Focus X-Ray로 생성 — 실제 Chromium Tab 이동 + 포커스 전/후 픽셀 비교.',
    footerNote: '100% 로컬 분석 · CLI가 페이지 HTML이나 스크린샷을 업로드하지 않음 · focusxray.vercel.app',
    metricThickness: '표시 두께',
    metricContrast: '표시 대비',
    metricChanged: '변경 픽셀',
    metricObscured: '가려진 비율',
    metricPerim: '둘레',
    metricStyleContrast: '스타일 대비',
    metricPixelContrast: '픽셀 대비',
    status: '판정',
    allStops: '모든 스톱',
    issuesOnly: '발견 항목만',
    yes: '예',
    no: '아니요',
  },
};

export function criterionShort(id: CriterionId, lang: Lang): string {
  return CRITERION_COPY[lang][id].short;
}

export function wcagUrl(id: CriterionId): string {
  return CRITERION_META[id].url;
}
