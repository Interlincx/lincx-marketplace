import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const pluginRoot = resolve(here, '..');

// report_query's real input schema (strict — anything else is rejected by the MCP).
// This MCP has no active network: every business tool requires network_id.
const ALLOWED = new Set(['network_id', 'dimensionSetId', 'startDate', 'endDate', 'groupBy', 'filter', 'timezone', 'raw', 'testMode']);
const REQUIRED = ['network_id', 'dimensionSetId', 'startDate', 'endDate'];

function* walk(dir) {
  for (const name of readdirSync(dir)) {
    const full = join(dir, name);
    if (statSync(full).isDirectory()) yield* walk(full);
    else if (name.endsWith('.md')) yield full;
  }
}

const docs = [...walk(join(pluginRoot, 'skills')), ...walk(join(pluginRoot, 'tests', 'golden'))];

/** Body of every `report_query({ ... })` in `src`, braces balanced. */
function calls(src, tool = 'report_query') {
  const out = [];
  let i = src.indexOf(`${tool}({`);
  while (i !== -1) {
    const start = i + `${tool}(`.length;
    let depth = 0;
    let j = start;
    for (; j < src.length; j++) {
      if (src[j] === '{' || src[j] === '[') depth++;
      else if (src[j] === '}' || src[j] === ']') depth--;
      if (depth === 0) break;
    }
    out.push(src.slice(start + 1, j));
    i = src.indexOf(`${tool}({`, j);
  }
  return out;
}

/** Top-level keys of an object-literal body: drop nested {…}/[…] and strings, split on commas. */
function topLevelKeys(body) {
  let flat = body.replace(/"[^"]*"/g, '""');
  let prev;
  do { prev = flat; flat = flat.replace(/\{[^{}]*\}|\[[^[\]]*\]/g, ''); } while (flat !== prev);
  return flat.split(',').map((p) => p.split(':')[0].trim()).filter(Boolean);
}

test('topLevelKeys ignores nested object/array contents', () => {
  assert.deepEqual(
    topLevelKeys(' dimensionSetId, groupBy: ["date", "x"], filter: { zone: "a, b" }, timezone: "America/Denver" '),
    ['dimensionSetId', 'groupBy', 'filter', 'timezone'],
  );
});

test('every report_query call in skills/goldens uses only real parameters', () => {
  const offenders = [];
  let seen = 0;
  for (const file of docs) {
    for (const body of calls(readFileSync(file, 'utf8'))) {
      seen++;
      const keys = topLevelKeys(body);
      const bad = keys.filter((k) => !ALLOWED.has(k));
      const missing = REQUIRED.filter((k) => !keys.includes(k));
      if (bad.length || missing.length) {
        offenders.push(`${relative(pluginRoot, file)}: report_query({${body}}) — unknown [${bad}] missing [${missing}]`);
      }
    }
  }
  assert.ok(seen > 0, 'expected at least one report_query call in the docs');
  assert.equal(offenders.length, 0, offenders.join('\n'));
});

const NETWORK_SCOPED = ['list_dimension_sets', 'get_dimension_set', 'get_zone_report', 'get_event_stats_keys'];

test('every network-scoped tool call passes network_id', () => {
  const offenders = [];
  let seen = 0;
  for (const file of docs) {
    const src = readFileSync(file, 'utf8');
    for (const tool of NETWORK_SCOPED) {
      // Zero-arg form (`tool()`) can't carry network_id at all — the schema requires it.
      if (new RegExp(`\\b${tool}\\(\\s*\\)`).test(src)) offenders.push(`${relative(pluginRoot, file)}: ${tool}() — network_id is required`);
      for (const body of calls(src, tool)) {
        seen++;
        if (!topLevelKeys(body).includes('network_id')) offenders.push(`${relative(pluginRoot, file)}: ${tool}({${body}})`);
      }
    }
  }
  assert.ok(seen > 0, 'expected at least one network-scoped tool call in the docs');
  assert.equal(offenders.length, 0, offenders.join('\n'));
});

test('every skill that calls report_query points at the dimension check', () => {
  const offenders = [];
  for (const file of walk(join(pluginRoot, 'skills'))) {
    if (file.includes(`${join('skills', '_shared')}`)) continue;
    const src = readFileSync(file, 'utf8');
    if (src.includes('report_query({') && !src.includes('_shared/dimension-discovery.md')) {
      offenders.push(relative(pluginRoot, file));
    }
  }
  assert.equal(offenders.length, 0, `missing dimension-check reference:\n${offenders.join('\n')}`);
});

test('a revenue grand total queries with no groupBy, never a placeholder entity', () => {
  const src = readFileSync(join(pluginRoot, 'skills', 'lincx-revenue-summary', 'SKILL.md'), 'utf8');
  assert.ok(calls(src).some((body) => !/groupBy/.test(body)), 'a report_query call without groupBy');
  assert.doesNotMatch(src, /groupBy: \[""\]/);
});

test('the single-zone shortcut skips named reports, and get_zone_report has its own footer', () => {
  for (const f of [['_shared', 'dimension-discovery.md'], ['lincx-creative-anomalies', 'SKILL.md']]) {
    const src = readFileSync(join(pluginRoot, 'skills', ...f), 'utf8');
    assert.match(src, /get_zone_report[\s\S]*named[\s\S]*report/, `${f.join('/')}: shortcut limited to requests naming no report`);
    assert.match(src, /the user named no report/, `${f.join('/')}: shortcut condition`);
  }
  assert.match(readFileSync(join(pluginRoot, 'skills', '_shared', 'output-template.md'), 'utf8'), /^`Source: get_zone_report zone <zoneId>/m);
});

test('a named single-zone comparison: both calls use the named report and the zone filter', () => {
  const src = readFileSync(join(pluginRoot, 'tests', 'golden', 'creative-anomalies.md'), 'utf8');
  const golden = src.slice(src.indexOf('(one zone, named report)'));
  assert.doesNotMatch(golden.slice(0, golden.indexOf('**Reviewer checklist')), /get_zone_report\(/);
  const qs = calls(golden);
  assert.equal(qs.length, 2, 'two report_query calls');
  for (const q of qs) {
    assert.match(q, /dimensionSetId: "<Zones Daily id>"/);
    assert.match(q, /filter: \{ zone: "NewSeniorDeals\.com" \}/);
  }
  assert.match(readFileSync(join(pluginRoot, 'skills', 'lincx-creative-anomalies', 'SKILL.md'), 'utf8'), /Both calls also carry `filter:/);
});

test('revenue date-only rows render with a date column', () => {
  const src = readFileSync(join(pluginRoot, 'skills', 'lincx-revenue-summary', 'SKILL.md'), 'utf8');
  assert.match(src, /Grand-total series: `date \| revenue \| impressions \| fill_rate \| rpm`/);
});

test('revenue: a single grand total has no totals row, and only the other shapes add one', () => {
  const src = readFileSync(join(pluginRoot, 'skills', 'lincx-revenue-summary', 'SKILL.md'), 'utf8');
  const render = src.slice(src.indexOf('6. **Render**'), src.indexOf('Apply `_shared/mcp-call-patterns.md`'));
  assert.match(render, /Grand total: one row[^\n]*no totals row/);
  assert.doesNotMatch(render, /^\s*Plus a \*\*totals row\*\*/m, 'an unscoped totals-row rule contradicts the grand total');
  assert.match(render, /Breakdown and grand-total series only: a \*\*totals row\*\*/);
});

test('the 31-day event-key check applies only to ranges that reach the last 31 days', () => {
  const src = readFileSync(join(pluginRoot, 'skills', '_shared', 'dimension-discovery.md'), 'utf8');
  const s = src.slice(src.indexOf('## Verifying filter values exist'));
  assert.match(s, /requested range reaches into the last 31 days/);
  assert.match(s, /ends more than 31 days ago skips this check/);
});

test('share vs. floor: current floors, the zone in the filter, and a configured entry with no row', () => {
  const src = readFileSync(join(pluginRoot, 'skills', 'lincx-creative-anomalies', 'SKILL.md'), 'utf8');
  const mode = src.slice(src.indexOf('## Mode C'), src.indexOf('## Edge cases'));
  assert.ok(mode.indexOf('list_ads(') > -1 && mode.indexOf('list_ads(') < mode.indexOf('report_query('), 'floors are read from config before the report');
  assert.match(mode, /\*\*as they are now\*\*/);
  assert.match(mode, /give no verdict against the floors/);
  assert.match(mode, /add it to the same `filter` in both forms/);
  assert.match(mode, /A configured entry with no row had no reported impressions/);
  assert.match(mode, /with `groupsTruncated` set, a missing row proves nothing/);
  assert.match(mode, /If the rows sum to zero/);
  assert.match(mode, /Filter by `zoneId` when the set has it/);
  assert.match(mode, /give no verdict for the one zone/);
  assert.ok(mode.indexOf('date-range.md') > -1 && mode.indexOf('date-range.md') < mode.indexOf('list_ads('), 'date range resolved before any read');
  assert.match(mode, /If `testCreativesStatus` is `off`, say the test is off/);
  assert.match(mode, /a disabled or archived ad holds no floor/);
  assert.match(mode, /Keep every row in the table, configured or not/);
  assert.match(mode, /name a change inside the range only when the user confirms it/);
  assert.match(mode, /wherever it is a candidate/);
  assert.match(src, /one of three reports/);
  assert.match(src, /across all three modes/);
});
