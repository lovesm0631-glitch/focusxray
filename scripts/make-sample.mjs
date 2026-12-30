// Regenerates the built-in Report Studio sample from the real CLI on tests/fixtures/site.
//   npm run sample
// Outputs: src/web/sample-report.json, src/web/sample-baseline.json, src/web/sample-assets/*.png
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const CLI = path.join(ROOT, 'lib/cli/index.js');
const FIXTURE_DIR = path.join(ROOT, 'tests/fixtures/site');
const OUT = path.join(ROOT, 'test-out', 'sample-gen');
const WEB = path.join(ROOT, 'src/web');
const ASSETS = path.join(WEB, 'sample-assets');

function run(args) {
  const env = { ...process.env };
  const libDirs = ['/workspace/work/debs/libs/usr/lib/x86_64-linux-gnu'];
  env.LD_LIBRARY_PATH = [env.LD_LIBRARY_PATH, ...libDirs].filter(Boolean).join(':');
  execFileSync(process.execPath, [CLI, ...args], { cwd: ROOT, env, stdio: 'inherit' });
}

function label(report, { target, title, url }) {
  report.target = target;
  report.page = { url, title };
  if (report.baseline) {
    report.baseline.baselineTarget = 'Built-in sample — Northwind checkout (previous)';
  }
  return report;
}

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(OUT, { recursive: true });
fs.mkdirSync(ASSETS, { recursive: true });

// Current page → sample report
run([path.join(FIXTURE_DIR, 'index.html'), '--out', path.join(OUT, 'current'), '--quiet']);
const current = JSON.parse(fs.readFileSync(path.join(OUT, 'current/focusxray.json'), 'utf8'));
label(current, {
  target: 'Built-in sample — Northwind checkout (current)',
  title: 'Northwind checkout — focus fixture (current)',
  url: 'fixture://northwind/checkout/current',
});
fs.writeFileSync(path.join(WEB, 'sample-report.json'), JSON.stringify(current, null, 2) + '\n');
fs.copyFileSync(path.join(OUT, 'current/filmstrip.png'), path.join(ASSETS, 'sample-filmstrip.png'));
for (const stop of current.stops) {
  fs.copyFileSync(path.join(OUT, 'current/stops', `stop-${String(stop.index).padStart(2, '0')}.png`), path.join(ASSETS, `stop-${String(stop.index).padStart(2, '0')}.png`));
}

// Legacy page → sample baseline
run([path.join(FIXTURE_DIR, 'legacy.html'), '--out', path.join(OUT, 'baseline'), '--quiet']);
const baseline = JSON.parse(fs.readFileSync(path.join(OUT, 'baseline/focusxray.json'), 'utf8'));
label(baseline, {
  target: 'Built-in sample — Northwind checkout (previous)',
  title: 'Northwind checkout — focus fixture (previous)',
  url: 'fixture://northwind/checkout/previous',
});
fs.writeFileSync(path.join(WEB, 'sample-baseline.json'), JSON.stringify(baseline, null, 2) + '\n');

console.log(
  `sample generated: current ${current.summary.stops} stops · ${current.summary.failures} failures · ${current.summary.warnings} warnings · score ${current.summary.score} / baseline score ${baseline.summary.score}`
);
