// Focus X-Ray — real CLI runs against local fixture pages (Chromium via playwright-core).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI = path.join(ROOT, 'lib/cli/index.js');
const FIXTURE = path.join(ROOT, 'tests/fixtures/site');
const TMP = fs.mkdtempSync(path.join(ROOT, 'test-out', 'cli-'));
fs.mkdirSync(path.join(ROOT, 'test-out'), { recursive: true });

function baseEnv(extra = {}) {
  const env = { ...process.env, ...extra };
  const libDirs = ['/workspace/work/debs/libs/usr/lib/x86_64-linux-gnu'];
  env.LD_LIBRARY_PATH = [env.LD_LIBRARY_PATH, ...libDirs].filter(Boolean).join(':');
  return env;
}

function runCli(args, env = {}) {
  return new Promise((resolve) => {
    execFile(
      process.execPath,
      [CLI, ...args],
      { cwd: ROOT, env: baseEnv(env), timeout: 180000, maxBuffer: 64 * 1024 * 1024 },
      (err, stdout, stderr) => {
        resolve({ code: err && typeof err.code === 'number' ? err.code : err ? 1 : 0, stdout: String(stdout), stderr: String(stderr) });
      }
    );
  });
}

const fixture = (name) => path.join(FIXTURE, name);
let mainOut = '';
let mainJson = null;

test('CLI: --help prints usage and exits 0', async () => {
  const r = await runCli(['--help']);
  assert.equal(r.code, 0);
  assert.ok(r.stdout.includes('Usage'));
  assert.ok(r.stdout.includes('--fail-on'));
  assert.ok(r.stdout.includes('github:lovesm0631-glitch/focusxray'));
  assert.ok(!r.stdout.includes('npx --yes focusxray '), 'help must not suggest installing the unpublished npm name');
  assert.ok(!r.stdout.includes('npm install -g focusxray'), 'package is not published on npm');
});

test('CLI: invoked through a bin symlink (.bin/focusxray) still runs', async () => {
  const binDir = path.join(TMP, 'bin');
  fs.mkdirSync(binDir, { recursive: true });
  const link = path.join(binDir, 'focusxray');
  try { fs.unlinkSync(link); } catch {}
  fs.symlinkSync(CLI, link);
  const r = await new Promise((resolve) => {
    execFile(link, ['--help'], { cwd: ROOT, env: baseEnv(), timeout: 60000 }, (err, stdout, stderr) => {
      resolve({ code: err ? 1 : 0, stdout: String(stdout), stderr: String(stderr) });
    });
  });
  assert.equal(r.code, 0, r.stderr);
  assert.ok(r.stdout.includes('Usage'), `expected usage text, got: ${r.stdout}${r.stderr}`);
});

test('CLI: --version prints the version', async () => {
  const r = await runCli(['--version']);
  assert.equal(r.code, 0);
  assert.equal(r.stdout.trim(), '0.1.0');
});

test('CLI: no target or missing target exits 1 with a clear error', async () => {
  const r1 = await runCli([]);
  assert.equal(r1.code, 1);
  assert.ok(r1.stderr.includes('No target given'));
  const r2 = await runCli([path.join(TMP, 'does-not-exist')]);
  assert.equal(r2.code, 1);
  assert.ok(r2.stderr.includes('Target not found'));
});

test('CLI: fixture page produces verdicts, evidence images, filmstrip, JSON, Markdown and HTML', async () => {
  mainOut = path.join(TMP, 'main');
  const r = await runCli([FIXTURE, '--out', mainOut, '--lang', 'en']);
  assert.equal(r.code, 0, r.stderr);
  for (const f of ['focusxray.json', 'focusxray.md', 'focusxray-report.html', 'filmstrip.png', 'stops/stop-01.png', 'stops/stop-06-before.png', 'stops/stop-06-focus.png', 'stops/stop-06-diff.png']) {
    assert.ok(fs.existsSync(path.join(mainOut, f)), `missing ${f}`);
  }
  mainJson = JSON.parse(fs.readFileSync(path.join(mainOut, 'focusxray.json'), 'utf8'));
  assert.equal(mainJson.tool, 'focusxray');
  assert.equal(mainJson.viewport.width, 1280);
  assert.equal(mainJson.viewport.height, 800);
  assert.equal(mainJson.summary.stops, 13);
  assert.equal(mainJson.summary.failures, 5);
  assert.equal(mainJson.summary.warnings, 2);
  assert.equal(mainJson.summary.verdict, 'fail');
  assert.ok(mainJson.summary.score >= 80 && mainJson.summary.score <= 95, `score=${mainJson.summary.score}`);

  const bySel = Object.fromEntries(mainJson.stops.map((s) => [s.selector, s]));
  // good ring passes all four
  assert.equal(bySel['#good-btn'].criteria['2.4.7'].status, 'pass');
  assert.equal(bySel['#good-btn'].criteria['2.4.13'].status, 'pass');
  assert.equal(bySel['#good-btn'].criteria['1.4.11'].status, 'pass');
  assert.ok(bySel['#good-btn'].pixels.thickness >= 1.9);
  assert.ok(bySel['#good-btn'].pixels.contrast >= 3);
  // box-shadow ring passes
  assert.equal(bySel['#boxshadow-btn'].criteria['2.4.13'].status, 'pass');
  assert.equal(bySel['#boxshadow-btn'].pixels.indicatorType, 'box-shadow');
  // missing ring
  assert.equal(bySel['#no-ring'].criteria['2.4.7'].status, 'fail');
  assert.equal(bySel['#no-ring'].criteria['2.4.7'].code, 'no-visible-change');
  assert.equal(bySel['#no-ring'].criteria['2.4.13'].status, 'fail');
  assert.equal(bySel['#no-ring'].criteria['1.4.11'].status, 'na');
  assert.equal(bySel['#no-ring'].pixels.changedPixels, 0);
  // thin low-contrast ring
  assert.equal(bySel['#thin-ring'].criteria['2.4.7'].status, 'pass');
  assert.equal(bySel['#thin-ring'].criteria['2.4.13'].status, 'fail');
  assert.equal(bySel['#thin-ring'].criteria['1.4.11'].status, 'fail');
  assert.equal(bySel['#thin-ring'].criteria['1.4.11'].code, 'low-contrast');
  assert.ok(bySel['#thin-ring'].pixels.contrast < 3);
  // sticky header occlusion
  assert.equal(bySel['#under-header'].criteria['2.4.11'].status, 'fail');
  assert.equal(bySel['#under-header'].criteria['2.4.11'].code, 'fully-obscured');
  assert.ok(bySel['#under-header'].obscured.occludedPercent >= 99);
  assert.ok(bySel['#under-header'].obscured.occludedBy.some((x) => x.includes('sticky')));
  assert.equal(bySel['#under-header'].criteria['2.4.13'].status, 'na');
  assert.equal(bySel['#partly-under'].criteria['2.4.11'].status, 'warn');
  assert.equal(bySel['#partly-under'].criteria['2.4.11'].code, 'partially-obscured');
  // 13 stops — disabled and tabindex=-1 are skipped
  assert.ok(!mainJson.stops.some((s) => s.tag === 'div' && s.selector.includes('tabindex')));
  assert.ok(!mainJson.stops.some((s) => s.name.includes('Disabled')));

  // Evidence embedded in JSON and saved on disk
  assert.ok(mainJson.stops[0].images.composite.startsWith('data:image/png;base64,'));
  const compBuf = fs.readFileSync(path.join(mainOut, 'stops/stop-01.png'));
  assert.equal(compBuf.subarray(1, 4).toString(), 'PNG');
  assert.ok(compBuf.length > 500);
  const filmBuf = fs.readFileSync(path.join(mainOut, 'filmstrip.png'));
  assert.equal(filmBuf.subarray(1, 4).toString(), 'PNG');
  assert.ok(filmBuf.length > 5000);

  // HTML report self-contained, no external resources, has evidence & findings
  const html = fs.readFileSync(path.join(mainOut, 'focusxray-report.html'), 'utf8');
  assert.ok(html.includes('Keyboard Focus Accessibility Audit'));
  assert.ok(html.includes('2.4.7'));
  assert.ok(html.includes('data:image/png;base64,'));
  assert.ok(html.includes('@media print'));
  assert.ok(!/<script/i.test(html));
  assert.ok(!/<link[^>]+rel=/i.test(html));
  assert.ok(!/<img[^>]+src="https?:/i.test(html));

  // Markdown for PR comments
  const md = fs.readFileSync(path.join(mainOut, 'focusxray.md'), 'utf8');
  assert.ok(md.includes('Focus X-Ray audit'));
  assert.ok(md.includes('| 2.4.7 |'));
  assert.ok(md.includes('#no-ring'));
  assert.ok(md.includes('#under-header'));
});

test('CLI: --json prints a parseable report to stdout and --quiet prints nothing', async () => {
  const out = path.join(TMP, 'json');
  const r = await runCli([fixture('good.html'), '--out', out, '--json']);
  assert.equal(r.code, 0, r.stderr);
  const data = JSON.parse(r.stdout);
  assert.equal(data.tool, 'focusxray');
  assert.equal(data.summary.failures, 0);
  assert.equal(data.summary.verdict, 'pass');
  const q = await runCli([fixture('good.html'), '--out', path.join(TMP, 'quiet'), '--quiet']);
  assert.equal(q.code, 0, q.stderr);
  assert.equal(q.stdout.trim(), '');
});

test('CLI: --fail-on any exits 2 on failures; critical ignores warnings; clean page exits 0', async () => {
  const bad = await runCli([FIXTURE, '--out', path.join(TMP, 'gate-any'), '--fail-on', 'any', '--quiet']);
  assert.equal(bad.code, 2);
  const crit = await runCli([fixture('order.html'), '--out', path.join(TMP, 'gate-order'), '--fail-on', 'critical', '--quiet']);
  assert.equal(crit.code, 0); // tab-order issues are warnings only
  const clean = await runCli([fixture('good.html'), '--out', path.join(TMP, 'gate-good'), '--fail-on', 'any', '--quiet']);
  assert.equal(clean.code, 0);
});

test('CLI: keyboard trap is detected and fails the gate', async () => {
  const out = path.join(TMP, 'trap');
  const r = await runCli([fixture('trap.html'), '--out', out, '--max-stops', '6', '--fail-on', 'any', '--quiet']);
  assert.equal(r.code, 2);
  const j = JSON.parse(fs.readFileSync(path.join(out, 'focusxray.json'), 'utf8'));
  assert.equal(j.tab.keyboardTrap, true);
  assert.equal(j.tab.endReason, 'trap');
  assert.equal(j.tab.trapAt, 2);
  assert.equal(j.summary.stops, 2);
  const issue = j.issues.find((i) => i.criterion === 'keyboard-trap');
  assert.ok(issue);
  assert.equal(issue.severity, 'fail');
  assert.equal(j.stops[1].status, 'fail');
});

test('CLI: positive tabindex is reported as tab-order warnings', async () => {
  const out = path.join(TMP, 'order');
  const r = await runCli([fixture('order.html'), '--out', out, '--quiet']);
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(out, 'focusxray.json'), 'utf8'));
  assert.equal(j.summary.failures, 0);
  assert.equal(j.summary.warnings, 2);
  assert.deepEqual(j.tab.positiveTabindex, [1, 2]);
  assert.ok(j.issues.every((i) => i.criterion === 'tab-order' && i.code === 'positive-tabindex'));
});

test('CLI: baseline save/compare reports new, fixed, unchanged and gates on new only', async () => {
  const baseFile = path.join(TMP, 'legacy-baseline.json');
  const baseOut = path.join(TMP, 'legacy');
  const r0 = await runCli([fixture('legacy.html'), '--out', baseOut, '--save-baseline', baseFile, '--quiet']);
  assert.equal(r0.code, 0, r0.stderr);
  assert.ok(fs.existsSync(baseFile));
  const curOut = path.join(TMP, 'baseline-cur');
  const r1 = await runCli([FIXTURE, '--out', curOut, '--baseline', baseFile, '--fail-on', 'new', '--quiet']);
  assert.equal(r1.code, 2);
  const j = JSON.parse(fs.readFileSync(path.join(curOut, 'focusxray.json'), 'utf8'));
  assert.ok(j.baseline);
  assert.equal(j.baseline.new.length, 4); // #no-ring 2 + #thin-ring 2
  assert.equal(j.baseline.fixed.length, 6); // #legacy-no-ring 2 + #legacy-extra 2 + #legacy-thin 2
  assert.ok(j.baseline.unchanged.length >= 3);
  assert.ok(j.baseline.new.some((i) => i.selector === '#no-ring'));
  assert.ok(j.baseline.fixed.some((i) => i.selector === '#legacy-no-ring'));
  assert.ok(j.baseline.fixed.some((i) => i.selector === '#legacy-extra'));
  assert.ok(j.baseline.unchanged.some((i) => i.selector === '#under-header'));

  // A page that fixes everything: no new issues, gate passes.
  const goodOut = path.join(TMP, 'baseline-good');
  const r2 = await runCli([fixture('good.html'), '--out', goodOut, '--baseline', baseFile, '--fail-on', 'new', '--quiet']);
  assert.equal(r2.code, 0, r2.stderr);
  const j2 = JSON.parse(fs.readFileSync(path.join(goodOut, 'focusxray.json'), 'utf8'));
  assert.equal(j2.baseline.new.length, 0);
  assert.ok(j2.baseline.fixed.length >= 4);
  const html = fs.readFileSync(path.join(goodOut, 'focusxray-report.html'), 'utf8');
  assert.ok(html.includes('Baseline comparison'));
  const md = fs.readFileSync(path.join(goodOut, 'focusxray.md'), 'utf8');
  assert.ok(md.includes('Baseline diff'));
});

test('CLI: --no-embed writes relative image paths instead of data URLs; --lang ko localizes the report', async () => {
  const out = path.join(TMP, 'noembed');
  const r = await runCli([fixture('good.html'), '--out', out, '--no-embed', '--lang', 'ko']);
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(out, 'focusxray.json'), 'utf8'));
  assert.equal(j.stops[0].images.composite, 'stops/stop-01.png');
  assert.ok(fs.existsSync(path.join(out, 'stops/stop-01-before.png')));
  const html = fs.readFileSync(path.join(out, 'focusxray-report.html'), 'utf8');
  assert.ok(html.includes('lang="ko"'));
  assert.ok(html.includes('키보드 포커스 접근성 감사 리포트'));
  assert.ok(html.includes('위반') || html.includes('통과'));
});

test('CLI: custom viewport is respected', async () => {
  const out = path.join(TMP, 'mobile');
  const r = await runCli([fixture('good.html'), '--out', out, '--viewport', '390x844', '--quiet']);
  assert.equal(r.code, 0, r.stderr);
  const j = JSON.parse(fs.readFileSync(path.join(out, 'focusxray.json'), 'utf8'));
  assert.equal(j.viewport.width, 390);
  assert.equal(j.viewport.height, 844);
  assert.ok(j.stops.length >= 3);
});
