#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { scanUrl } from './api.js';
import { analyzeImages } from './analyze.js';

const HELP = `imagedimensions — audit the images on any web page from the command line.

Usage:
  imagedimensions <url> [<url> ...] [options]

Options:
  --threshold <n>      Count an image oversized ABOVE this area-overshoot ratio. Default 4,
                       which is exactly 2x per side, so correct retina serving is not counted.
  --max-oversized <n>  Exit with code 1 if any URL has more than n oversized images. Default: never fail.
  --top <n>            Show at most n oversized images per URL in human output. Default 10.
  --json               Output machine-readable JSON instead of a text report.
  --api-base <url>     Override the scan API base. Default https://imagedimensions.com
                       (or the IMAGEDIMENSIONS_API_BASE env var).
  -h, --help           Show this help.

Examples:
  imagedimensions https://example.com
  imagedimensions https://example.com --threshold 2 --json
  imagedimensions https://example.com --max-oversized 0   # fail CI on ANY oversized image

Exit codes:
  0  success (and gate, if set, passed)
  1  --max-oversized gate exceeded
  2  a scan failed or arguments were invalid
`;

function parse(argv) {
  const { values, positionals } = parseArgs({
    args: argv,
    allowPositionals: true,
    options: {
      threshold: { type: 'string' },
      'max-oversized': { type: 'string' },
      top: { type: 'string' },
      json: { type: 'boolean', default: false },
      'api-base': { type: 'string' },
      help: { type: 'boolean', short: 'h', default: false },
    },
  });
  return { values, positionals };
}

function num(v, fallback) {
  if (v === undefined) return fallback;
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

async function main() {
  let parsed;
  try {
    parsed = parse(process.argv.slice(2));
  } catch (err) {
    process.stderr.write(`Error: ${err.message}\n\n${HELP}`);
    process.exit(2);
  }
  const { values, positionals } = parsed;

  if (values.help || positionals.length === 0) {
    process.stdout.write(HELP);
    process.exit(values.help ? 0 : 2);
  }

  const threshold = num(values.threshold, 4);
  const maxOversized = values['max-oversized'] !== undefined ? num(values['max-oversized'], 0) : null;
  const top = num(values.top, 10);
  const base = values['api-base'];

  const reports = [];
  let hadError = false;

  for (const url of positionals) {
    try {
      const scan = await scanUrl(url, base ? { base } : {});
      const analysis = analyzeImages(scan.images, { oversizedThreshold: threshold });
      reports.push({ url: scan.url, reportUrl: scan.reportUrl, ...analysis });
    } catch (err) {
      hadError = true;
      reports.push({ url, error: err instanceof Error ? err.message : String(err) });
    }
  }

  if (values.json) {
    process.stdout.write(JSON.stringify({ threshold, reports }, null, 2) + '\n');
  } else {
    for (const r of reports) {
      process.stdout.write('\n');
      if (r.error) {
        process.stdout.write(`✗ ${r.url}\n  scan failed: ${r.error}\n`);
        continue;
      }
      process.stdout.write(`${r.oversizedCount > 0 ? '⚠' : '✓'} ${r.url}\n`);
      process.stdout.write(
        `  ${r.totalImages} images (${r.visibleImages} visible) · ${r.modernFormatShare}% WebP/AVIF · ` +
          `${r.oversizedCount}/${r.measurableImages} oversized (≥${threshold}× area)\n`
      );
      for (const o of r.oversized.slice(0, top)) {
        process.stdout.write(`    ${String(o.overshoot).padStart(6)}×  ${o.natural} → ${o.rendered}  [${o.format}]  ${o.src}\n`);
      }
      if (r.oversized.length > top) {
        process.stdout.write(`    …and ${r.oversized.length - top} more\n`);
      }
      process.stdout.write(`  report: ${r.reportUrl}\n`);
    }
    process.stdout.write('\n');
  }

  // Exit-code policy.
  if (hadError) process.exit(2);
  if (maxOversized !== null) {
    const worst = Math.max(0, ...reports.map((r) => r.oversizedCount || 0));
    if (worst > maxOversized) {
      if (!values.json) {
        process.stderr.write(
          `Gate failed: ${worst} oversized image(s) exceed --max-oversized ${maxOversized}.\n`
        );
      }
      process.exit(1);
    }
  }
  process.exit(0);
}

main().catch((err) => {
  process.stderr.write(`Unexpected error: ${err?.message || err}\n`);
  process.exit(2);
});
