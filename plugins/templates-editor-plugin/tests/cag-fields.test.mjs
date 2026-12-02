import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { run } from '../scripts/restyle.mjs';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => readFileSync(resolve(root, p), 'utf8');
const REF = '${CLAUDE_PLUGIN_ROOT}/references/cag-fields.md';

test('the CAG fields reference is the same file as lincx-advertising\'s', () => {
  // each plugin installs alone, so it carries its own copy; this keeps them from drifting
  assert.equal(read('references/cag-fields.md'), read('../lincx-advertising/references/cag-fields.md'));
});

test('full build names fields per the reference before asking to extend or create a CAG', () => {
  const build = read('skills/lincx-template-playbook/full-build.md');
  assert.ok(build.indexOf(REF) > -1, 'names the reference');
  assert.ok(build.indexOf(REF) < build.indexOf('ask before extending or creating a CAG'), 'reference before the ask');
});

test('the other places a CAG field gets named point at the reference', () => {
  for (const p of ['skills/editing-lincx-templates/SKILL.md', 'skills/lincx-template-playbook/baselines.md']) assert.ok(read(p).includes(REF), p);
});

test('a field missing for a baseline keeps the exact cag.json name', () => {
  const b = read('skills/lincx-template-playbook/baselines.md');
  assert.match(b, /added to the CAG \(a separate CAG change, as above\) under the exact name in `cag\.json`/);
  assert.match(b, /A field the template needs \(`missing`\) has to be added/, 'only a needed field must be added');
  assert.match(b, /an optional one \(`missingOptional`\) may stay absent/);
  assert.ok(b.indexOf('exact name in `cag.json`') < b.indexOf(REF), 'exact name first; the conventions only for a custom template');
});

test('the names table matches a recount of its 11 sources', () => {
  // Sandbox CAG 9w2nke's fields.properties keys (MCP Sandbox, read 2026-12-01); not in the repo, so pinned here.
  const sandbox = ['offer_headline', 'src', 'videoSrc', 'offer_text', 'offer_tag', 'bullets', 'offer_deal', 'cta_text'];
  const cag = (type) => Object.keys(JSON.parse(read(`skills/lincx-template-playbook/references/baselines/${type}/cag.json`)).fields.properties);
  // every Mustache token, spaces and {{{ }}} / sections included
  const tokens = (html) => [...html.matchAll(/\{\{\{?\s*[#^/]?\s*([A-Za-z_][A-Za-z0-9_]*)/g)].map((m) => m[1]);
  const examples = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => tokens(read(`references/patterns/example-${n}/template.html`)));
  const sources = [sandbox, cag('offer-wall'), cag('listicle'), ...examples].map((names) => new Set(names));
  assert.equal(sources.length, 11);
  const count = (name) => sources.filter((s) => s.has(name)).length;

  const ref = read('references/cag-fields.md');
  const table = ref.slice(ref.indexOf('| Role |'));
  const rows = [...table.matchAll(/`([A-Za-z_][A-Za-z0-9_]*)` \((\d+)/g)];
  assert.ok(rows.length > 20, 'table parsed');
  for (const [, name, n] of rows) assert.equal(Number(n), count(name), name);

  // every field name in the sources is in the table, except template-level tokens the reference excludes
  const listed = new Set(rows.map((r) => r[1]));
  const skip = new Set(['href', 'ads', 'adId', 'groupOffer', '_index']);
  const reserved = ref.slice(ref.indexOf('- **No field for what the ad already carries:**')).split('\n')[0];
  for (const name of [...skip, 'adGroupId', 'clickId', 'adverseClickId', 'properties', 'zoneId', 'templateId', 'forced', 'disallowedPositions']) assert.ok(reserved.includes(`\`${name}\``), `${name} not in the reserved-names line`);
  for (const name of new Set(sources.flatMap((s) => [...s]))) if (!skip.has(name)) assert.ok(listed.has(name), `${name} missing from the table`);
});

test('an optional baseline field under another name is called out, not passed as harmless', () => {
  const b = read('skills/lincx-template-playbook/baselines.md');
  assert.doesNotMatch(b, /extra fields are harmless/);
  assert.match(b, /`extra` field holding the same content as a `missingOptional` one/);
  assert.match(b, /this playbook doesn't change CAGs/, 'no CAG write offered');
  assert.doesNotMatch(b, /offer to add the field/);
  const ref = read('references/cag-fields.md');
  assert.match(ref, /a missing optional field \(`missingOptional`/);
  assert.doesNotMatch(ref, /leaves the template's token empty and fails `restyle\.mjs cag-check`/);
});

test('cag-check: an optional baseline field under another name passes, reported as missingOptional + extra', () => {
  // the case baselines.md tells the model to catch: listicle's optional videoSrc held as video_url
  const cag = JSON.parse(read('skills/lincx-template-playbook/references/baselines/listicle/cag.json'));
  const { videoSrc, ...rest } = cag.fields.properties;
  const client = { fieldsOrder: cag.fieldsOrder.map((n) => (n === 'videoSrc' ? 'video_url' : n)), fields: { ...cag.fields, properties: { ...rest, video_url: videoSrc } } };
  const file = join(mkdtempSync(join(tmpdir(), 'cag-alias-')), 'client.json');
  writeFileSync(file, JSON.stringify(client));
  const out = run(['cag-check', '--type', 'listicle', '--cag', file]);
  assert.equal(out.ok, true);
  assert.deepEqual(out.missing, []);
  assert.deepEqual(out.missingOptional, ['videoSrc']);
  assert.deepEqual(out.extra, ['video_url']);
});

test('no stale claim that the CAG tools are missing', () => {
  const b = read('skills/lincx-template-playbook/baselines.md');
  assert.doesNotMatch(b, /not shipped yet/);
  assert.doesNotMatch(b, /lincx-mcp#89/);
  assert.match(b, /a separate CAG change this playbook doesn't make/);
});
