import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const dir = resolve(here, '..', 'skills', 'zone-tier-review');
const skill = readFileSync(resolve(dir, 'SKILL.md'), 'utf8');
const ref = readFileSync(resolve(dir, 'references', 'how-tiering-runs.md'), 'utf8');

test('the review only reads: no write tool is called from it', () => {
  const flow = skill.slice(skill.indexOf('## Flow'), skill.indexOf('## Findings to check'));
  assert.doesNotMatch(flow, /`(update|create|add)_[a-z_]+`/);
  assert.match(skill, /\*\*This skill only reads\.\*\*/);
});

test('flow reads zone, then template flag and full html, then the served feed', () => {
  const flow = skill.slice(skill.indexOf('## Flow'), skill.indexOf('## Findings to check'));
  const at = (s) => flow.indexOf(s);
  assert.ok(at('get_zone(') > -1);
  assert.ok(at("part: 'html'") > at('get_zone('), 'full html after the zone');
  assert.ok(at('get_zone_ads(') > at("part: 'html'"), 'served feed after the hook');
  assert.match(flow, /\[elided: …\]/, 'never reads the hook from elided html');
});

test('supply comes from eligibility and each ad group\'s ads, not from one live call', () => {
  const flow = skill.slice(skill.indexOf('## Flow'), skill.indexOf('## Findings to check'));
  const at = (s) => flow.indexOf(s);
  assert.ok(at('get_zone_eligible_ad_groups') > at('get_zone_ads('), 'supply after the feed');
  assert.ok(at('list_ads(') > at('get_zone_eligible_ad_groups'), 'every ad of each eligible group');
  assert.match(flow, /never read a tier's absence from it/);
  const fix = skill.slice(skill.indexOf('| Tiering is off'), skill.indexOf('| Flag on, no hook'));
  assert.ok(fix.indexOf('`html`, then `tieringEnabled`') > -1, 'turn-on fix writes the hook before the flag');
});

test('custom dimensions are never added without the user', () => {
  assert.match(skill, /registers it on the network for good/);
  assert.match(skill, /Add a dimension to a dimension set without the user's go-ahead/);
});

test('reference: tier resolution order and the flag-before-hook rule', () => {
  const res = ref.slice(ref.indexOf("## How a creative's tier resolves"), ref.indexOf('## What core serves'));
  assert.ok(res.indexOf('groupOverrides') < res.indexOf('Else `groupOffer`'), 'override wins over groupOffer');
  assert.match(res, /`zoneId:default` takes the creative out of tiering/);
  const order = ref.slice(ref.indexOf('**Order of switching.**'));
  assert.ok(order.indexOf('5-argument hook in **first**') < order.indexOf('then turn the flag on'), 'on: hook first, then the flag');
  assert.ok(order.indexOf('flag off **first**') < order.indexOf('then take the hook out'), 'off: flag first, then the hook out');
});

test('reference: every tierValidation reason with its severity (lincx-controls)', () => {
  const sev = { group_leak: 'alert', position_violated: 'alert', forced_misplaced: 'alert', forced_excluded: 'alert', override_used: 'warn', fixed_underfill: 'warn', tier_overflow_default: 'warn' };
  for (const [reason, s] of Object.entries(sev)) assert.match(ref, new RegExp(`\\| \`${reason}\` \\| ${s} \\|`), reason);
});

test('supply counts only live eligible/conditional ads, from their test creatives when a test is on', () => {
  const step = skill.slice(skill.indexOf('4. **Supply behind the feed.**'), skill.indexOf('5. **Resolve'));
  assert.match(step, /`offers\.ads\[\]`/);
  assert.match(step, /`verdict` `eligible` or `conditional` \*\*and\*\* `live: true`/);
  assert.match(step, /supply as unknown, never as complete/);
  assert.match(step, /'testCreatives', 'testCreativesStatus'/);
  assert.match(step, /`testCreativesStatus: 'on'`[^.]*never its `creativeId`/);
});

test('a 3-argument hook with the flag off is not "tiering off"', () => {
  const off = skill.slice(skill.indexOf('| Tiering is off'), skill.indexOf('| Legacy hook, flag off'));
  assert.match(off, /5-argument hook with `tieringEnabled` false/);
  const legacy = skill.slice(skill.indexOf('| Legacy hook, flag off'), skill.indexOf('| Flag on, no hook'));
  assert.match(legacy, /the hook still groups/);
});

test('conditional supply takes its visits from explain_serve (ad × group), not the ad-only conditions', () => {
  const step = skill.slice(skill.indexOf('4. **Supply behind the feed.**'), skill.indexOf('5. **Resolve'));
  assert.match(step, /without its group's rules/);
  assert.match(step, /explain_serve\(\{ network_id, zoneId, adId \}\)/);
});

test('mixed tiers inside one ad\'s creative test are not fixed by splitting the ad group', () => {
  const row = skill.slice(skill.indexOf("| Two tiers in one ad's creative test"), skill.indexOf('| Override on a zone off'));
  assert.match(row, /Moving the ad doesn't help/);
  assert.match(row, /`testCreativesStatus: 'on'`/, 'only an active test rotates');
  assert.match(row, /`creative-editor` → `update_creative`/);
  assert.match(row, /`ad-editor` → `update_ad`/, 'the test itself is an ad edit, not a Lincx UI job');
  assert.doesNotMatch(row, /Lincx UI/);
  assert.doesNotMatch(row, /split the ad group/);
});

test('reference: the example hook passes the UI checks (bare identifiers, no mustache, groupField written out)', () => {
  const hook = ref.slice(ref.indexOf('<script data-lincx-hook="beforeLoad">'), ref.indexOf('</script>'));
  assert.match(hook, /lincxStandardGrouping\(container, ads, tieringEnabled, adFeedCount, \{/);
  assert.doesNotMatch(hook, /\{\{/);
  assert.match(hook, /groupField: '/);
  assert.doesNotMatch(ref, /may spell/);
  assert.match(ref, /Hooks run \*\*before\*\* mustache/);
});

test('reference: every template-editor tiering check is listed (adverse-static validation/tiering)', () => {
  const sec = ref.slice(ref.indexOf('## What the template editor checks'), ref.indexOf('## Where a template fix goes'));
  for (const s of ['beforeLoad', 'HTML comment', 'JavaScript', 'window.lincxStandardGrouping', '**exactly 5 arguments**', '`container`, `ads`, `tieringEnabled`, `adFeedCount`', 'groupField', 'non-empty array', 'maxDisplayCount', 'string-literal `groupKey`', '`maxSlots`', "`'bottom'` or `'hide'`", 'unique', '**blocks the save**']) assert.ok(sec.includes(s), s);
  assert.match(ref, /can't be saved in the UI with the flag on: move it to the 5-argument form first/);
});

test('template fixes avoid the save_template_version-only route until #24', () => {
  assert.doesNotMatch(skill, /editing-lincx-templates/);
  const where = ref.slice(ref.indexOf('## Where a template fix goes'), ref.indexOf("## How a creative's tier resolves"));
  assert.match(where, /Lincx UI template editor/);
  assert.match(where, /only when the user asks for a direct write/);
});

test('overrides: no-CAG zones and the UI format rules', () => {
  assert.match(ref, /A zone with no CAG can serve the creative, but the UI still rejects that entry/);
  assert.ok(ref.includes('`^[a-z0-9]{6}:(premium|standard|starter|default)$`'));
  const off = skill.slice(skill.indexOf("| Override on a zone off the creative's CAG"), skill.indexOf('| Override the UI rejects'));
  assert.match(off, /\*\*different\*\* `creativeAssetGroupId`/);
  const ui = skill.slice(skill.indexOf('| Override the UI rejects'), skill.indexOf('| Override that never applies'));
  assert.match(ui, /zone listed twice/);
  assert.match(ui, /zone with no CAG/);
});

test('nesting only warns (lincx-core #3599)', () => {
  assert.match(ref, /\*\*Nesting\*\* is a warning only/);
  assert.doesNotMatch(ref, /treated as default/);
  assert.match(skill, /\| Nesting warning \|/);
});

test('test templates, zoneId filter, positionViolated split, 0-based forced slots', () => {
  assert.match(skill, /`testTemplates\.mode: 'auto'`/);
  assert.match(skill, /by `\{ zoneId \}` when the set has that dimension/);
  const forced = skill.slice(skill.indexOf('| Forced ad on a blocked position'), skill.indexOf('| Tight position rules'));
  assert.match(forced, /positionViolated` on an ad that is also `forced`/);
  const tight = skill.slice(skill.indexOf('| Tight position rules'), skill.indexOf('| Fixed group short'));
  assert.match(tight, /positionViolated` on an ad that isn.t `forced`/);
  assert.match(skill, /stored position ≥ `adFeedCount`/);
});

test('traffic findings keep their template when the zone renders several', () => {
  assert.match(skill, /Also group by `templateId`/);
  assert.match(skill, /never from the zone's current config/);
  assert.match(skill, /label the rows zone-wide/);
});

test('traffic: truncated breakdowns are not complete; same-name zones are combined traffic, not findings', () => {
  const step = skill.slice(skill.indexOf('6. **Real traffic'), skill.indexOf('7. **Report**'));
  assert.match(step, /grouped by `templateId` alone/);
  assert.match(step, /`groupsTruncated`[^.]*is not complete/);
  assert.match(step, /\*Not checked\*/);
  assert.match(step, /never as findings or fixes for this zone/);
  assert.match(step, /same name ignoring case/);
  assert.match(step, /every page/);
});

test('template writes: the MCP checks the hook when the flag is on; forced_excluded is pre-15 only', () => {
  assert.doesNotMatch(ref, /nothing checks the hook first/);
  assert.match(ref, /`update_template_content` refuses an edit that turns the flag on/);
  assert.match(ref, /\| `forced_excluded` \| alert \| retired from `tierScriptVersion` 15/);
  assert.match(skill, /`forced_excluded` rows \(`tierScriptVersion` before 15 only\)/);
});
