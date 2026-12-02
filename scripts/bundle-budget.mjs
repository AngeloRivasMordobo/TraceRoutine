/**
 * TR-78 performance budget: what each platform's JavaScript and assets weigh, read from an
 * `expo export`, as CI runs it (.github/workflows/ci.yml):
 *
 *   EXPO_NO_TELEMETRY=1 npx expo export --platform android --platform ios --output-dir dist
 *   node scripts/bundle-budget.mjs dist
 *
 * Fails when a platform's bundle (Hermes bytecode) is over 8 MB or its assets (fonts, images)
 * over 2 MB, or when the export lacks Android or iOS. 1 MB is 1,000,000 bytes, as `expo export`
 * prints it. The measurements and how to raise a limit on purpose: docs/performance.md.
 * src/release/bundleSize.test.ts tests `measure` and `overBudget`.
 */
import { readFileSync, realpathSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MB = 1_000_000;
export const BUDGET = { bundle: 8 * MB, assets: 2 * MB };
export const PLATFORMS = ['android', 'ios'];

/**
 * Bytes per platform, from the export's metadata.json and a function that sizes a file by its
 * path inside the export.
 * @param {{ fileMetadata?: Record<string, { bundle: string; assets?: { path: string }[] }> }} metadata
 * @param {(path: string) => number} sizeOf
 * @returns {{ platform: string; missing?: true; bundle?: number; assets?: number; assetCount?: number }[]}
 */
export function measure(metadata, sizeOf) {
  const files = metadata?.fileMetadata ?? {};
  return PLATFORMS.map((platform) => {
    const entry = files[platform];
    if (!entry?.bundle) return { platform, missing: true };
    const assets = entry.assets ?? [];
    return {
      platform,
      bundle: sizeOf(entry.bundle),
      assets: assets.reduce((sum, asset) => sum + sizeOf(asset.path), 0),
      assetCount: assets.length,
    };
  });
}

/**
 * One message per broken limit; empty when every platform is within budget.
 * @param {ReturnType<typeof measure>} rows
 * @param {{ bundle: number; assets: number }} [budget]
 * @returns {string[]}
 */
export function overBudget(rows, budget = BUDGET) {
  const problems = [];
  for (const row of rows) {
    if (row.missing) {
      problems.push(`${row.platform}: not in the export (run expo export with --platform ${row.platform})`);
      continue;
    }
    if (row.bundle > budget.bundle) problems.push(`${row.platform}: bundle ${mb(row.bundle)} is over the ${mb(budget.bundle)} budget`);
    if (row.assets > budget.assets) problems.push(`${row.platform}: assets ${mb(row.assets)} are over the ${mb(budget.assets)} budget`);
  }
  return problems;
}

/** @param {number} bytes */
export function mb(bytes) {
  return `${(bytes / MB).toFixed(2)} MB`;
}

function main(dir) {
  let metadata;
  try {
    metadata = JSON.parse(readFileSync(join(dir, 'metadata.json'), 'utf8'));
  } catch (error) {
    console.error(`No readable metadata.json in ${dir} (${error.code ?? error.message}). Run expo export for android and ios first.`);
    process.exitCode = 1;
    return;
  }
  const rows = measure(metadata, (path) => statSync(join(dir, path)).size);
  for (const row of rows) {
    if (row.missing) continue;
    console.log(`${row.platform}: bundle ${mb(row.bundle)} (budget ${mb(BUDGET.bundle)}), ${row.assetCount} assets ${mb(row.assets)} (budget ${mb(BUDGET.assets)})`);
  }
  const problems = overBudget(rows);
  if (problems.length) {
    console.error(`Over the performance budget (TR-78, docs/performance.md):\n- ${problems.join('\n- ')}`);
    process.exitCode = 1;
  }
}

/** Run as a command, not when a test imports it. */
function isMain() {
  try {
    return realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
  } catch {
    return false;
  }
}

if (isMain()) main(resolve(process.argv[2] ?? 'dist'));
