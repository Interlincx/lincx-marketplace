import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const skill = readFileSync(resolve(here, '..', 'skills', 'creative-editor', 'SKILL.md'), 'utf8');
// a missing heading fails loudly instead of slicing the wrong text; no `to` = to the end of the file
const section = (from, to) => {
  const a = skill.indexOf(from);
  const b = to === undefined ? skill.length : skill.indexOf(to);
  assert.ok(a > -1 && b > a, `section ${from} → ${to ?? 'end'}`);
  return skill.slice(a, b);
};

test('create: advertiser, CAG read, duplicate check, then confirmation', () => {
  const create = section('## Create checklist', '## Update checklist');
  const at = (s) => create.indexOf(s);
  assert.ok(at('get_advertiser') > -1, 'resolves the advertiser');
  assert.ok(at('get_creative_asset_group') > at('get_advertiser'), 'reads the CAG fields');
  assert.ok(at('list_creatives') > at('get_creative_asset_group'), 'duplicate check');
  assert.ok(at('explicit confirmation') > at('list_creatives'), 'confirmation after the reads');
});

test('update: read, count the ads using it, then confirmation', () => {
  const update = section('## Update checklist', '## Reading the result');
  const at = (s) => update.indexOf(s);
  assert.ok(at('get_creative`') > -1, 'reads the creative');
  assert.ok(at('list_ads') > at('get_creative`'), 'counts the ads that show it');
  assert.ok(at('explicit confirmation') > at('list_ads'), 'confirmation after the count');
});

test('copy and URLs come from the user, never made up', () => {
  assert.match(section('## What a creative holds', '## Create checklist'), /never make it up/);
  assert.match(section('## What you never do'), /Make up ad copy, a click URL or an image URL/);
  assert.match(skill, /already hosted/);
});

test('the ad count leaves archived ads out', () => {
  const update = section('## Update checklist', '## Reading the result');
  assert.match(update, /'archived'/);
  assert.match(update, /\*\*non-archived\*\* ads/);
});

test('enum is a list of allowed values, not a type', () => {
  const holds = section('## What a creative holds', '## Create checklist');
  assert.match(holds, /a field with an `enum` array takes exactly one of those values/);
  assert.doesNotMatch(holds, /one of a fixed list \(`enum`\)/);
});

test('every refusal text the tools return is mapped', () => {
  const results = section('## Reading the result', '## What you never do');
  for (const text of ['MAY have been created/applied', 'most likely applied', 'field problem(s)', 'url must be an http(s) URL', 'url has an unbalanced {{macro}}', 'did not apply', 'belongs to network', 'is not in network', 'is archived', 'not found', 'Forbidden', 'Nothing to change']) assert.ok(results.includes(text), text);
});

test('update: counts ads network-wide, test creatives included, and re-reads on the confirming turn', () => {
  const update = section('## Update checklist', '## Reading the result');
  assert.match(update, /\*\*whole network\*\*/);
  assert.match(update, /'testCreatives'/);
  assert.doesNotMatch(update, /list_ads\(\{ network_id, advertiserId/);
  assert.ok(update.indexOf('On the confirming turn, re-read') > update.indexOf('explicit confirmation'), 're-read after the confirmation, before the write');
});

test('the new tool results are mapped', () => {
  const results = section('## Reading the result', '## What you never do');
  for (const text of ['changed since it was read', "doesn't pass `{{clickId}}`"]) assert.ok(results.includes(text), text);
});

test('a field the CAG lacks is named per the CAG fields reference', () => {
  const holds = section('## What a creative holds', '## Create checklist');
  assert.match(holds, /lincx-core itself allows a rename or removal only while no creative uses the CAG/);
  assert.match(holds, /\$\{CLAUDE_PLUGIN_ROOT\}\/references\/cag-fields\.md/);
  assert.match(holds, /never rename an existing field/);
});

test('cag-fields reference: reuse the network\'s names before the conventions, never rename', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  const reuse = ref.indexOf('## 1. Reuse a name the network already has');
  const fresh = ref.indexOf('## 2. A name nothing on the network has yet');
  assert.ok(reuse > -1 && fresh > reuse, 'reuse comes before the conventions');
  assert.ok(ref.indexOf("list_creative_asset_groups({ network_id, fields: ['fields.properties'] })") > reuse, 'reads the network first');
  assert.match(ref, /\*\*Never rename an existing field\.\*\*/);
  assert.match(ref, /Not yet a sweep of production networks/, 'says what the names table is built from');
});

test('cag-fields reference: a template\'s name wins, and a name taken on the target CAG is not reused', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  const reuse = ref.slice(ref.indexOf('## 1.'), ref.indexOf('## 2.'));
  assert.match(reuse, /use the exact name the template renders/);
  assert.ok(reuse.indexOf('A template already decides it') < reuse.indexOf('list_creative_asset_groups'), 'template rule before the network sweep');
  assert.match(reuse, /target CAG's own `fields\.properties`/);
  assert.match(reuse, /a name it already uses is taken/);
});

test('cag-fields reference: names come from fields.properties, not fieldsOrder alone', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  assert.doesNotMatch(ref, /fields: \['fieldsOrder'\]/);
  assert.match(ref, /never take the names from it alone/);
});

test('a CAG change is separate, not refused as impossible', () => {
  const holds = section('## What a creative holds', '## Create checklist');
  assert.match(holds, /That is a separate CAG change/);
  assert.doesNotMatch(holds, /in the Lincx UI; this skill doesn't change CAGs/);
  assert.doesNotMatch(section('## What you never do'), /what the tools can't: the CAG/);
});

test('cag-fields reference: the rename effect and the serve-time names are spelled out', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  assert.match(ref, /refuses any CAG change other than adding fields .* while any creative uses the CAG/);
  assert.match(ref, /With no creatives on it the rename goes through/);
  assert.doesNotMatch(ref, /must NOT have additional properties/);
  for (const name of ['adId', 'adGroupId', 'clickId', 'adverseClickId', 'properties', 'zoneId', 'templateId', '_index', 'href', 'forced', 'disallowedPositions', 'groupOffer']) assert.ok(ref.includes(`\`${name}\``), name);
});

test('cag-fields reference: the main image stays `src` — lincx-core\'s built-in templates render {{ src }}', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  const media = ref.split('\n').find((l) => l.startsWith('- **Media named by type:**'));
  assert.match(media, /\*\*Exception: the main image is `src`\.\*\*/);
  assert.match(media, /server\/ad-renderer\/modes\/templates/);
  assert.ok(media.indexOf('Exception') < media.indexOf('not a bare `src`'), 'exception before the bare-src rule');
  assert.doesNotMatch(ref, /`image_url` is for a network that has no image field yet/);
});

test('tier: read, count ads, check override zones, then confirmation; the list is sent whole', () => {
  const tier = section('## Tier checklist', '## Reading the result');
  const at = (s) => tier.indexOf(s);
  assert.ok(at('get_creative`') > -1, 'reads the creative');
  assert.ok(at('Count the ads') > at('get_creative`'), 'counts the ads');
  assert.ok(at('get_zone') > at('Count the ads'), 'checks each override zone');
  assert.ok(at('explicit confirmation') > at('get_zone'), 'confirmation after the reads');
  assert.match(tier, /`groupOverrides` is sent \*\*whole\*\*/);
  assert.match(section('## What you never do'), /Send a partial `groupOverrides` list/);
  assert.doesNotMatch(section('## What you never do'), /group offers/);
});

test('tier: overrides held to the UI rules; nesting only warns', () => {
  const tier = section('## Tier checklist', '## Reading the result');
  assert.match(tier, /one entry per zone/);
  assert.match(tier, /a zone with no CAG fails this/);
  assert.match(tier, /still counts the creative in its tier/);
  assert.doesNotMatch(tier, /counted as default/);
});

test('a refused override zone is "not on the creative\'s CAG", which covers a zone with no CAG', () => {
  assert.match(section('## Reading the result'), /isn't on the creative's CAG, so the tool refuses the entry/);
  assert.doesNotMatch(skill, /never serves this creative/);
});
