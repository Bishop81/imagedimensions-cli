// Offline smoke test: analysis logic + CLI exit-code behavior (no network).
// Run: node src/smoke.js          (offline)
//      node src/smoke.js <url>    (also runs a live scan via the bin)
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { analyzeImages, formatFromSrc, overshoot } from './analyze.js';

const __dir = dirname(fileURLToPath(import.meta.url));
const BIN = join(__dir, 'index.js');
let failures = 0;
const check = (name, cond) => {
  console.log(`  ${cond ? 'ok  ' : 'FAIL'} ${name}`);
  if (!cond) failures++;
};

console.log('analysis:');
check('jpeg->jpg', formatFromSrc('https://x.com/p.jpeg') === 'jpg');
check('overshoot 100x', overshoot({ natural_width: 4000, natural_height: 3000, rendered_width: 400, rendered_height: 300 }) === 100);
const a = analyzeImages([
  { src: 'https://x.com/hero.jpg', natural_width: 4000, natural_height: 3000, rendered_width: 400, rendered_height: 300, image_type: 'html', visible: 1 },
  { src: 'https://x.com/ok.webp', natural_width: 800, natural_height: 600, rendered_width: 800, rendered_height: 600, image_type: 'html', visible: 1 },
]);
check('oversized 1', a.oversizedCount === 1);
check('modern 50%', a.modernFormatShare === 50);

console.log('CLI exit codes:');
const noArgs = spawnSync('node', [BIN], { encoding: 'utf8' });
check('no args -> exit 2', noArgs.status === 2);
const help = spawnSync('node', [BIN, '--help'], { encoding: 'utf8' });
check('--help -> exit 0', help.status === 0);
check('--help prints usage', /Usage:/.test(help.stdout));
const badUrl = spawnSync('node', [BIN, 'not a url', '--api-base', 'http://127.0.0.1:9'], { encoding: 'utf8' });
check('unreachable scan -> exit 2', badUrl.status === 2);

if (failures) {
  console.error(`\n${failures} check(s) failed.`);
  process.exit(1);
}
console.log('\nAll offline checks passed.');

const url = process.argv[2];
if (url) {
  console.log(`\nLive run: ${url}`);
  const live = spawnSync('node', [BIN, url], { encoding: 'utf8', stdio: 'inherit' });
  process.exit(live.status ?? 0);
}
