// Focus X-Ray — core unit/regression tests (no browser needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  analyzeFocus,
  analyzeStop,
  attachBaseline,
  buildComparisonHtml,
  buildHtmlReport,
  buildMarkdownReport,
  compareToBaseline,
  contrastBetween,
  contrastOver,
  colorsInShadow,
  evaluateGate,
  parseColor,
  parseFailOn,
  parseReportJson,
  isValidReport,
  issueDetail,
  criterionDetail,
  STATUS_LABEL,
  TOOL_VERSION,
} from '../lib/core/index.js';

function makeStop(over = {}) {
  const pixels = {
    crop: { x: 0, y: 0, width: 200, height: 100 },
    cropPixels: { width: 200, height: 100 },
    changedPixels: 600,
    totalPixels: 20000,
    changedPercent: 3,
    diffBBox: { x: 48, y: 38, width: 106, height: 46 },
    indicatorArea: 600,
    perimeter: 300,
    thickness: 2,
    pixelContrast: 7.2,
    pixelContrastP90: 7.2,
    styleContrast: 7.2,
    contrast: 7.2,
    indicatorType: 'outline',
    indicatorColor: 'rgb(67, 56, 202)',
    indicatorWidth: 2,
    effectiveBg: 'rgb(255, 255, 255)',
    ...(over.pixels || {}),
  };
  const obscured = {
    occludedPercent: 0,
    coveredPoints: 0,
    totalPoints: 35,
    viewportClippedPercent: 0,
    inViewport: true,
    occludedBy: [],
    ...(over.obscured || {}),
  };
  return {
    index: over.index ?? 1,
    tag: over.tag ?? 'a',
    role: over.role ?? null,
    name: over.name ?? 'Save changes',
    selector: over.selector ?? '#save',
    html: over.html ?? '<a id="save" href="#">Save changes</a>',
    rect: over.rect ?? { x: 40, y: 30, width: 120, height: 40 },
    viewport: { width: 1280, height: 800 },
    scroll: { x: 0, y: 0 },
    domOrder: over.domOrder ?? 0,
    tabindex: over.tabindex ?? null,
    computedAfter: over.computedAfter ?? { outlineStyle: 'solid', outlineColor: 'rgb(67, 56, 202)', outlineWidth: '2px' },
    computedBefore: over.computedBefore ?? { outlineStyle: 'none', outlineColor: 'rgb(23, 22, 26)', outlineWidth: '3px' },
    styleChanges: over.styleChanges ?? [{ property: 'outlineStyle', before: 'none', after: 'solid' }],
    ancestorChanges: over.ancestorChanges ?? [],
    pixels,
    obscured,
    focusVisible: over.focusVisible ?? true,
    focusVisiblePseudo: over.focusVisiblePseudo ?? true,
    images: over.images,
    notes: [],
  };
}

function makeObs(stops, tabOver = {}) {
  return {
    version: 1,
    meta: {
      url: 'http://127.0.0.1:4000/index.html',
      title: 'Fixture',
      generatedAt: '2026-12-30T05:00:00.000Z',
      viewport: { id: '1280x800', width: 1280, height: 800 },
      devicePixelRatio: 1,
      maxStops: 30,
    },
    stops,
    tab: {
      totalStops: stops.length,
      truncated: false,
      keyboardTrap: false,
      trapAt: null,
      endReason: 'end-of-document',
      ...tabOver,
    },
  };
}

/* ------------------------------- color/math -------------------------------- */

test('parseColor handles rgb, rgba, hex and named colors', () => {
  assert.deepEqual(parseColor('rgb(67, 56, 202)'), { r: 67, g: 56, b: 202, a: 1 });
  assert.deepEqual(parseColor('rgba(0, 0, 0, 0.5)'), { r: 0, g: 0, b: 0, a: 0.5 });
  assert.deepEqual(parseColor('#fff'), { r: 255, g: 255, b: 255, a: 1 });
  assert.equal(parseColor('not-a-color'), null);
});

test('contrast helpers: black/white 21:1, indigo on white > 7:1, translucent composites', () => {
  assert.equal(contrastBetween('rgb(0,0,0)', 'rgb(255,255,255)'), 21);
  assert.ok(contrastOver('rgb(67, 56, 202)', 'rgb(255, 255, 255)') > 7);
  assert.ok(contrastOver('rgba(0,0,0,0.5)', 'rgb(255,255,255)') > 3.9);
  assert.deepEqual(colorsInShadow('rgba(14, 116, 144, 0.5) 0px 0px 0px 3px, rgb(0, 0, 0) 0 1px 2px'), [
    'rgba(14, 116, 144, 0.5)',
    'rgb(0, 0, 0)',
  ]);
  assert.deepEqual(colorsInShadow('none'), []);
});

/* ------------------------------ criteria logic ----------------------------- */

test('a 2px high-contrast ring passes 2.4.7, 2.4.11, 2.4.13 and 1.4.11', () => {
  const stop = analyzeStop(makeStop());
  assert.equal(stop.criteria['2.4.7'].status, 'pass');
  assert.equal(stop.criteria['2.4.11'].status, 'pass');
  assert.equal(stop.criteria['2.4.13'].status, 'pass');
  assert.equal(stop.criteria['1.4.11'].status, 'pass');
  assert.equal(stop.status, 'pass');
  assert.equal(stop.issues.length, 0);
});

test('no visible change fails 2.4.7 and 2.4.13; 1.4.11 is N/A', () => {
  const stop = analyzeStop(
    makeStop({
      focusVisible: false,
      focusVisiblePseudo: false,
      styleChanges: [],
      computedAfter: { outlineStyle: 'none', outlineColor: 'rgb(23,22,26)', outlineWidth: '3px' },
      pixels: { changedPixels: 0, changedPercent: 0, diffBBox: null, indicatorArea: 0, thickness: 0, pixelContrast: null, pixelContrastP90: null, styleContrast: null, contrast: null, indicatorType: null, indicatorColor: null, indicatorWidth: null },
    })
  );
  assert.equal(stop.criteria['2.4.7'].status, 'fail');
  assert.equal(stop.criteria['2.4.7'].code, 'no-visible-change');
  assert.equal(stop.criteria['2.4.13'].status, 'fail');
  assert.equal(stop.criteria['1.4.11'].status, 'na');
  assert.equal(stop.status, 'fail');
  assert.equal(stop.issues.filter((i) => i.severity === 'fail').length, 2);
});

test('1px low-contrast ring is visible (2.4.7 pass) but fails 2.4.13 and 1.4.11', () => {
  const stop = analyzeStop(
    makeStop({
      selector: '#thin',
      pixels: { thickness: 0.97, indicatorArea: 448, pixelContrast: 1.64, pixelContrastP90: 1.7, styleContrast: 1.64, contrast: 1.64 },
    })
  );
  assert.equal(stop.criteria['2.4.7'].status, 'pass');
  assert.equal(stop.criteria['2.4.13'].status, 'fail');
  assert.equal(stop.criteria['2.4.13'].code, 'area-and-contrast-too-low');
  assert.equal(stop.criteria['1.4.11'].status, 'fail');
  assert.equal(stop.criteria['1.4.11'].code, 'low-contrast');
  assert.equal(stop.criteria['1.4.11'].value, 1.64);
});

test('2px ring with low contrast fails 1.4.11 and 2.4.13 contrast', () => {
  const stop = analyzeStop(makeStop({ pixels: { thickness: 2.1, contrast: 2.2, pixelContrast: 2.2, styleContrast: 2.2 } }));
  assert.equal(stop.criteria['2.4.7'].status, 'pass');
  assert.equal(stop.criteria['2.4.13'].status, 'fail');
  assert.equal(stop.criteria['2.4.13'].code, 'contrast-too-low');
  assert.equal(stop.criteria['1.4.11'].status, 'fail');
});

test('fully obscured focus fails 2.4.11 and skips 2.4.13 measurement', () => {
  const stop = analyzeStop(
    makeStop({
      selector: '#under-header',
      obscured: { occludedPercent: 100, coveredPoints: 35, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header.site-header (sticky)'] },
      pixels: { changedPixels: 0, thickness: 0, contrast: 7.9, pixelContrast: null, styleContrast: 7.9 },
    })
  );
  assert.equal(stop.criteria['2.4.11'].status, 'fail');
  assert.equal(stop.criteria['2.4.11'].code, 'fully-obscured');
  assert.equal(stop.criteria['2.4.13'].status, 'na');
  assert.equal(stop.criteria['2.4.13'].code, 'obscured');
  assert.equal(stop.status, 'fail');
});

test('partially obscured focus warns on 2.4.11 and turns a failing 2.4.13 into a warning', () => {
  const stop = analyzeStop(
    makeStop({
      selector: '#partly',
      obscured: { occludedPercent: 40, coveredPoints: 14, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header.site-header (sticky)'] },
      pixels: { thickness: 1.05, contrast: 7.9 },
    })
  );
  assert.equal(stop.criteria['2.4.11'].status, 'warn');
  assert.equal(stop.criteria['2.4.11'].code, 'partially-obscured');
  assert.equal(stop.criteria['2.4.13'].status, 'warn');
  assert.equal(stop.criteria['2.4.13'].code, 'partially-obscured');
  assert.equal(stop.status, 'warn');
});

test('minor overlap (<10%) passes 2.4.11; viewport clipping warns at >=50%', () => {
  const a = analyzeStop(makeStop({ obscured: { occludedPercent: 5, coveredPoints: 2, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['x'] } }));
  assert.equal(a.criteria['2.4.11'].status, 'pass');
  assert.equal(a.criteria['2.4.11'].code, 'minor-overlap');
  const b = analyzeStop(makeStop({ obscured: { occludedPercent: 0, coveredPoints: 0, totalPoints: 35, viewportClippedPercent: 60, inViewport: false, occludedBy: [] } }));
  assert.equal(b.criteria['2.4.11'].status, 'warn');
  assert.equal(b.criteria['2.4.11'].code, 'clipped-by-viewport');
});

/* ------------------------------ tab / analysis ----------------------------- */

test('positive tabindex is flagged as a tab-order warning; backwards DOM jumps are flagged once', () => {
  const p1 = analyzeStop(makeStop({ index: 1, selector: '#tab-one', tabindex: 1, domOrder: 1 }));
  const p2 = analyzeStop(makeStop({ index: 2, selector: '#tab-two', tabindex: 2, domOrder: 0 }));
  const j3 = analyzeStop(makeStop({ index: 3, selector: '#jump', domOrder: 2 }));
  const j4 = analyzeStop(makeStop({ index: 4, selector: '#back', domOrder: 0 }));
  const report = analyzeFocus(makeObs([p1, p2, j3, j4]));
  assert.deepEqual(report.tab.positiveTabindex, [1, 2]);
  assert.deepEqual(report.tab.orderJumps, [4]);
  const pos = report.issues.filter((i) => i.criterion === 'tab-order' && i.code === 'positive-tabindex');
  assert.equal(pos.length, 2);
  const jump = report.issues.filter((i) => i.code === 'dom-order-jump');
  assert.equal(jump.length, 1);
  assert.equal(jump[0].stopIndex, 4);
  assert.equal(report.summary.verdict, 'warn');
});

test('keyboard trap adds a critical failure at the trapped stop and lowers the score', () => {
  const s1 = analyzeStop(makeStop({ index: 1, selector: '#first' }));
  const s2 = analyzeStop(makeStop({ index: 2, selector: '#trap' }));
  const report = analyzeFocus(makeObs([s1, s2], { keyboardTrap: true, trapAt: 2, endReason: 'trap' }));
  assert.equal(report.tab.keyboardTrap, true);
  assert.equal(report.tab.trapAt, 2);
  const trap = report.issues.find((i) => i.criterion === 'keyboard-trap');
  assert.ok(trap);
  assert.equal(trap.severity, 'fail');
  assert.equal(trap.stopIndex, 2);
  assert.equal(report.stops[1].status, 'fail');
  assert.ok(report.summary.score < 100);
  assert.equal(evaluateGate(report, 'critical').passed, false);
  assert.equal(evaluateGate(report, 'any').passed, false);
});

test('score and verdict reflect passes, warnings and failures', () => {
  const good = analyzeStop(makeStop({ index: 1, selector: '#a' }));
  const warn = analyzeStop(makeStop({ index: 2, selector: '#b', obscured: { occludedPercent: 20, coveredPoints: 7, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header (sticky)'] } }));
  const bad = analyzeStop(makeStop({ index: 3, selector: '#c', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null, pixelContrast: null, styleContrast: null }, focusVisiblePseudo: false }));
  const report = analyzeFocus(makeObs([good, warn, bad]));
  assert.equal(report.summary.verdict, 'fail');
  assert.equal(report.summary.failedStops, 1);
  assert.equal(report.summary.warnedStops, 1);
  assert.equal(report.summary.passedStops, 1);
  assert.equal(report.summary.byCriterion['2.4.7'].fail, 1);
  assert.equal(report.summary.byCriterion['2.4.7'].pass, 2);
  assert.ok(report.summary.score > 0 && report.summary.score < 100);
});

/* --------------------------------- baseline -------------------------------- */

test('baseline comparison separates new, fixed and unchanged issues by fingerprint', () => {
  const base = analyzeFocus(
    makeObs([
      analyzeStop(makeStop({ index: 1, selector: '#old-bad', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false })),
      analyzeStop(makeStop({ index: 2, selector: '#kept', obscured: { occludedPercent: 100, coveredPoints: 35, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header (sticky)'] } })),
    ])
  );
  const cur = analyzeFocus(
    makeObs([
      analyzeStop(makeStop({ index: 1, selector: '#new-bad', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false })),
      analyzeStop(makeStop({ index: 2, selector: '#kept', obscured: { occludedPercent: 100, coveredPoints: 35, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header (sticky)'] } })),
    ])
  );
  const diff = compareToBaseline(cur, base);
  assert.equal(diff.new.length, 2); // 2.4.7 + 2.4.13 for #new-bad
  assert.equal(diff.fixed.length, 2); // 2.4.7 + 2.4.13 for #old-bad
  assert.equal(diff.unchanged.length, 1); // 2.4.11 for #kept
  const withBase = attachBaseline(cur, base);
  assert.equal(withBase.baseline.new.length, 2);
  assert.equal(evaluateGate(withBase, 'new').passed, false);
  assert.equal(evaluateGate(attachBaseline(base, base), 'new').passed, true);
});

test('parseFailOn accepts modes and rejects unknown values', () => {
  assert.equal(parseFailOn(''), 'none');
  assert.equal(parseFailOn('any'), 'any');
  assert.equal(parseFailOn('critical'), 'critical');
  assert.equal(parseFailOn('new'), 'new');
  assert.equal(parseFailOn('none'), 'none');
  assert.throws(() => parseFailOn('sometimes'), /Bad --fail-on/);
});

test('parseReportJson validates the report shape', () => {
  const report = analyzeFocus(makeObs([analyzeStop(makeStop())]));
  assert.equal(isValidReport(report), true);
  const round = parseReportJson(JSON.stringify(report));
  assert.equal(round.tool, 'focusxray');
  assert.throws(() => parseReportJson('{bad'), /Not valid JSON/);
  assert.throws(() => parseReportJson('{"tool":"cssxray"}'), /Not a Focus X-Ray report/);
});

/* ------------------------------ report builders ---------------------------- */

test('Markdown report contains heading, criteria table, issues, baseline diff and no unescaped pipes', () => {
  const bad = analyzeStop(makeStop({ index: 1, selector: '#a|b', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false }));
  const report = analyzeFocus(makeObs([bad]));
  const md = buildMarkdownReport(report, { lang: 'en' });
  assert.ok(md.startsWith('## 🔦 Focus X-Ray audit'));
  assert.ok(md.includes('| 2.4.7 |'));
  assert.ok(md.includes('`#a\\|b`'));
  assert.ok(md.includes('2.4.7'));
  const mdKo = buildMarkdownReport(report, { lang: 'ko' });
  assert.ok(mdKo.includes('Focus X-Ray 감사 결과'));
});

test('HTML report is self-contained (no scripts, no external resource loads) and escapes every field', () => {
  const bad = analyzeStop(makeStop({ index: 1, selector: '#x"><script>alert(1)</script>', name: '<img src=x onerror=alert(1)>', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false }));
  const report = analyzeFocus(makeObs([bad]));
  const html = buildHtmlReport(report, { lang: 'en', brandName: 'Acme QA', clientName: 'Northwind <b>Co</b>', preparedBy: 'A. Tester', customNote: 'Note <script>x</script>' });
  assert.ok(html.startsWith('<!doctype html>'));
  assert.ok(html.includes('lang="en"'));
  assert.ok(!/<script/i.test(html), 'report must not contain scripts');
  assert.ok(!/<link[^>]+rel=/i.test(html), 'report must not load external stylesheets');
  assert.ok(!/<img[^>]+src="https?:/i.test(html), 'report images must not be remote');
  assert.ok(html.includes('Acme QA'));
  assert.ok(html.includes('Northwind &lt;b&gt;Co&lt;/b&gt;'));
  assert.ok(html.includes('Note &lt;script&gt;x&lt;/script&gt;'));
  assert.ok(html.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(!html.includes('<img src=x onerror=alert(1)>'));
  assert.ok(html.includes('@media print'));
  assert.ok(html.includes('Generated with Focus X-Ray'));
});

test('HTML report: white-label option hides attribution, Korean report is localized, baseline section renders', () => {
  const base = analyzeFocus(makeObs([analyzeStop(makeStop({ index: 1, selector: '#old', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false }))]));
  const cur = analyzeFocus(makeObs([analyzeStop(makeStop({ index: 1, selector: '#new', focusVisible: false, styleChanges: [], pixels: { changedPixels: 0, thickness: 0, contrast: null }, focusVisiblePseudo: false }))]));
  const html = buildComparisonHtml(cur, base, { lang: 'ko', brandName: '테스트 에이전시', includeAttribution: false, accent: '#0e7490' });
  assert.ok(html.includes('lang="ko"'));
  assert.ok(html.includes('베이스라인 비교'));
  assert.ok(html.includes('테스트 에이전시'));
  assert.ok(!html.includes('Generated with Focus X-Ray'));
  assert.ok(html.includes('--accent:#0e7490'));
  const badColor = buildHtmlReport(cur, { accent: 'red;}</style><script>alert(1)</script>' });
  assert.ok(!badColor.includes('<script>alert(1)</script>'));
  assert.ok(badColor.includes('--accent:#4338CA'));
});

test('Korean localization renders sentence for every criterion code', () => {
  const stop = makeStop({ obscured: { occludedPercent: 100, coveredPoints: 35, totalPoints: 35, viewportClippedPercent: 0, inViewport: true, occludedBy: ['header (sticky)'] } });
  const codes = [
    ['2.4.27', 'visible-focus'],
    ['2.4.7', 'no-visible-change'],
    ['2.4.11', 'fully-obscured'],
    ['2.4.11', 'partially-obscured'],
    ['2.4.11', 'minor-overlap'],
    ['2.4.11', 'clipped-by-viewport'],
    ['2.4.13', 'no-focus-indicator'],
    ['2.4.13', 'contrast-unknown'],
    ['2.4.13', 'meets-area-and-contrast'],
    ['2.4.13', 'area-too-small'],
    ['2.4.13', 'contrast-too-low'],
    ['1.4.11', 'no-indicator'],
    ['1.4.11', 'contrast-ok'],
    ['1.4.11', 'low-contrast'],
  ];
  for (const [id, code] of codes) {
    const c = { id: id === '2.4.27' ? '2.4.7' : id, status: 'warn', code, value: 2, detail: 'x' };
    const text = criterionDetail(c, stop, 'ko');
    assert.ok(text && text !== 'x', `${id}/${code} should be localized`);
  }
  const issue = { criterion: 'tab-order', severity: 'warn', code: 'positive-tabindex', value: 2, detail: 'x', stopIndex: 1 };
  assert.ok(issueDetail(issue, stop, 'ko').includes('tabindex'));
  assert.equal(STATUS_LABEL.ko.fail, '위반');
  assert.equal(TOOL_VERSION, '0.1.0');
});
