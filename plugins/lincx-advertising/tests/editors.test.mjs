import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * One table for every editor skill. Per skill:
 *   order   — [from, to, [tokens…]]: each token is in the section, in this order
 *   has     — [from, to, [string | RegExp…]]: each is in the section
 *   lacks   — [from, to, [RegExp…]]: none is in the section
 *   results — refusal texts the tools return, each mapped under "Reading the result"
 * `from` undefined = the whole skill; `to` undefined = to the end of the file.
 */
const CREATE = '## Create checklist';
const UPDATE = '## Update checklist';
const RENAME = '## Rename checklist';
const TIER = '## Tier checklist';
const ALLOC = '## Allocation checklist';
const TESTS = '## Test creatives and traffic allocation';
const RESULTS = '## Reading the result';
const NEVER = '## What you never do';
const COMMON_RESULTS = ['MAY have been created/applied', 'most likely applied', 'Nothing to change', 'belongs to network', 'is not in network', 'is archived', 'not found', 'Forbidden'];

const SPECS = {
  'advertiser-editor': {
    order: [
      [CREATE, RENAME, ['list_advertisers', 'explicit confirmation']],
      [RENAME, RESULTS, ['get_advertiser', 'auth_status', 'may lose access', 'explicit confirmation']],
    ],
    has: [
      ['## Setting up a new advertiser end to end', CREATE, ['`campaign-editor`', '`creative-editor`', '`ad-group-editor`', '`ad-editor`', 'Never chain several writes from one confirmation']],
      [CREATE, RENAME, ['**active** (not archived)']],
      [RENAME, RESULTS, ['ignoring the advertiser being renamed']],
    ],
    // the build order names the other editors, not their tools
    lacks: [['## Setting up a new advertiser end to end', CREATE, [/`(create|update)_/]]],
    results: ['already named', "could not read the network's advertisers"],
  },
  'campaign-editor': {
    order: [
      [CREATE, UPDATE, ['get_advertiser', 'list_campaigns', 'explicit confirmation']],
      [UPDATE, RESULTS, ['get_campaign', 'list_ad_groups', 'explicit confirmation']],
    ],
    has: [
      ['## Dates', CREATE, ['UTC', 'inclusive', '`null` removes a bound']],
      [CREATE, UPDATE, ["case doesn't matter"]],
      [UPDATE, RESULTS, [/fields: \[[^\]]*'params\.zoneId'/, 'every enabled ad group with no `params.zoneId`', "Don't work out from your own clock", 'to stop a campaign that starts today, use `enabled: false`']],
      [NEVER, undefined, ['no zone targeting']],
    ],
    results: ['did not apply', 'dateStart must be on or before dateEnd', 'is after dateEnd', 'is already past'],
  },
  'ad-group-editor': {
    order: [
      [CREATE, UPDATE, ['get_campaign', 'list_creative_asset_groups', 'get_zone', 'list_ad_groups']],
      [CREATE, UPDATE, ['free radical', 'explicit confirmation']],
      [UPDATE, ALLOC, ['get_ad_group`', 'get_ad_group_zone_reach', 'explicit confirmation']],
      [UPDATE, ALLOC, ['enabled with no whitelisted zone', 'explicit confirmation']],
      // traffic allocation across the group's ads (lincx-mcp#203): reference, split read, then confirmation, new split after
      [ALLOC, RESULTS, ['references/allocation.md', 'list_ads', 'Show current → proposed', 'explicit confirmation', '`allocations` and `total`']],
    ],
    has: [
      [CREATE, UPDATE, ['enabled group with no zones is refused unless `allowUntargeted: true`']],
      [UPDATE, ALLOC, ['pass it only when the user asked for exactly that', 'repeat any WARNING', 'Switching on a group with none is refused unless `allowUntargeted: true`']],
      [RESULTS, NEVER, ['WARNING that the group targets no zone']],
      [NEVER, undefined, ['Pass `allowUntargeted` without the user asking', /Pass `allowNewKeys` without a confirmed source/, /Build a `set` from memory/]],
      [undefined, undefined, ['never echo the whole list']],
      [ALLOC, RESULTS, ['**floor**, not a split', /has no `adAllocations` input .*lincx-mcp#203/, 'A request to only show the split ends here', 'in the **same call**', 'A disabled ad can\'t hold one', 'Pass `adAllocations` **alone**', 'no other ad of the group serves']],
      // targeting keys beyond zones (lincx-mcp#197)
      ['## Targeting keys beyond zones', CREATE, ['${CLAUDE_PLUGIN_ROOT}/references/targeting-keys.md', /never edited through `params`/, /has no `params` input .*lincx-mcp#197/]],
      [UPDATE, ALLOC, ['get_event_stats_keys', 'not lost reach', /`valuesTotal` greater than the `values` shown/, "can't be rebuilt from the proposal", /an `excludes` condition \(a blacklist\) works with no source/, 'goes live immediately everywhere the group serves', 'repeat a schedule from the confirmed proposal', /Event fields such as `siteId` are not request keys: to target one site, channel or experience exactly, use its zones/]],
    ],
    lacks: [
      [NEVER, undefined, [/other targeting keys/]],
      [undefined, undefined, [/target zones or `channelType` instead/]],
    ],
    results: ['allocation problem', "the total can't pass 100", 'pass adAllocations alone', 'Stopped at ad', "could not read ad group …'s ads", 'targeting lists changed since they were read', 'targeting problem', "could not read the network's event keys", 'is edited with addZoneIds', 'is edited with addExceptZoneIds', 'in both add and remove', 'not a Lincx targeting key', 'zone lists changed since they were read', 'changed since it was read', 'duplicate items', "could not read the network's zones", 'does not show', 'is a free radical', 'makes it a free radical', 'outside its flight window', 'is switched off'],
    extra(section) {
      const update = section(UPDATE, ALLOC);
      assert.ok(update.lastIndexOf('get_ad_group_zone_reach') > update.indexOf('explicit confirmation'), 'reach is read again after the write');
      assert.ok(update.indexOf('targeting-keys.md') > -1 && update.indexOf('targeting-keys.md') < update.indexOf('explicit confirmation'), 'targeting reference before the confirmation');
      assert.ok(update.lastIndexOf('explain_serve') > update.indexOf('explicit confirmation'), 'explain_serve after the write');
    },
  },
  'ad-editor': {
    order: [
      [CREATE, UPDATE, ['get_ad_group`', 'list_creatives', 'get_ad_group_zone_reach', 'list_ads', 'explicit confirmation']],
      [CREATE, UPDATE, ['get_ad_group`', 'get_campaign']],
      [UPDATE, RESULTS, ['get_ad`', 'explicit confirmation']],
      [UPDATE, RESULTS, ['get_ad_group_zone_reach', 'explicit confirmation']],
      // a creative swap reads the group's CAG first
      [UPDATE, RESULTS, ['`get_ad_group` with the ad', 'list_creatives']],
      // test creatives (lincx-mcp#203): the stored list is shown before the proposal
      [UPDATE, RESULTS, ['**Test creatives?**', 'show the current split', 'explicit confirmation', 'show the new split']],
    ],
    has: [
      ['## Prices are money', CREATE, ['exact number the user gave', 'Never infer, round, convert or carry a price over', 'Repeat every price back', 'greater than 0', 'cpc 1000, cpa 10000']],
      [CREATE, UPDATE, ['free radical']],
      [UPDATE, RESULTS, ['minTrafficAllocation', '`null` removes a price', "testCreativesStatus: 'on'", 'swapping the creative of an enabled ad?** `get_ad_group_zone_reach', 'it is dropped for good', "If this is the group's last enabled, non-archived ad, say the group stops serving", "testCreativesStatus: 'off'` in the same call if the test is on"]],
      [NEVER, undefined, ['Invent, round or reuse a price', 'Create or switch on an ad without saying where it will serve', /Pass `allowNewKeys` without a confirmed source/]],
      // ad-level targeting (lincx-mcp#197)
      ['## Ad-level targeting', CREATE, ['${CLAUDE_PLUGIN_ROOT}/references/targeting-keys.md', "run **after** the ad group's", /has no `params` input .*lincx-mcp#197/]],
      [UPDATE, RESULTS, ["`get_ad_group`): show the group's rule", 'get_event_stats_keys', /`valuesTotal` greater than the `values` shown/, "can't be rebuilt from the proposal", 'the reference lists the few request keys it never reports', "Removing the ad's last `params.zoneId` under a group with no zones makes the ad a free radical", "unless the ad has its own `params.zoneId`", 'read the top-level `verdict` and `conditions` back', '`excludedByDefault`) is a valid target', /an `excludes` condition \(a blacklist\) works with no source/, '`get_zone` shows a listed value in the `dataAttributesDefault` of a zone the entity can still reach after the edit', 'say no matching traffic is verified before asking for confirmation', 'offer it only when the user wants the whole category']],
      [RESULTS, NEVER, ['An input validation error on `params` / `exceptParams`']],
      [TESTS, CREATE, ['references/allocation.md', '**floor**, not a split', /has no `testCreatives` input .*lincx-mcp#203/, 'list_ads({ network_id, adGroupId', '`ad-group-editor` skill']],
      [UPDATE, RESULTS, ['is the **whole list**', "Ask whether the ad's own creative stays in the rotation", 'never fill in or even out a %', 'the total at most 100', 'set again afterwards with the `ad-group-editor` skill']],
    ],
    lacks: [
      [RESULTS, NEVER, [/already allocate 100%/]],
      [undefined, undefined, [/re-enabling does not bring it back/, /target zones or `channelType` instead/, /Lincx UI job/, /set again in the Lincx UI/, /allocations are changed in the Lincx UI/]],
      [NEVER, undefined, [/test creatives, traffic allocation/]],
      [NEVER, undefined, [/ad-level targeting/]],
      [UPDATE, RESULTS, [/read the `offer` `conditions` back/]],
    ],
    extra(section) {
      const update = section(UPDATE, RESULTS);
      assert.ok(update.indexOf('targeting-keys.md') > -1 && update.indexOf('targeting-keys.md') < update.indexOf('explicit confirmation'), 'targeting reference before the confirmation');
      assert.ok(update.lastIndexOf('conditions') > update.indexOf('explicit confirmation'), 'conditions read after the write');
    },
    results: ['Test creatives are on', 'Test creatives are off', 'lists creative … twice', "'on' needs at least one test creative", "the only test creative is the ad's own creative", 'pick another test creative', 'targeting problem', 'not a Lincx targeting key', 'in both add and remove', "could not read the network's event keys", "could not read the network's zones", 'not in ad group … zone whitelist', "in ad group …'s blacklist", "the group's list replaces the ad's", 'did not apply', 'Sum of ads traffic allocations within AdGroup should be equal or lower than 100%', 'changed since it was read', 'WARNING that the ad group targets no zone', 'was dropped', 'pick another creative'],
  },
  'creative-editor': {
    order: [
      [CREATE, UPDATE, ['get_advertiser', 'get_creative_asset_group', 'list_creatives', 'explicit confirmation']],
      [UPDATE, RESULTS, ['get_creative`', 'list_ads', 'explicit confirmation', 'On the confirming turn, re-read']],
      // tier: read, count ads, check override zones, then confirmation (#67)
      [TIER, RESULTS, ['get_creative`', 'Count the ads', 'get_zone', 'explicit confirmation']],
    ],
    has: [
      ['## What a creative holds', CREATE, ['never make it up', 'a field with an `enum` array takes exactly one of those values']],
      // a field the CAG lacks: a separate CAG change, named per the CAG fields reference (#64)
      ['## What a creative holds', CREATE, ['${CLAUDE_PLUGIN_ROOT}/references/cag-fields.md', 'never rename an existing field', 'That is a separate CAG change', 'lincx-core itself allows a rename or removal only while no creative uses the CAG']],
      // tier overrides held to the UI rules; the list is sent whole (#67)
      [TIER, RESULTS, ['`groupOverrides` is sent **whole**', 'one entry per zone', 'a zone with no CAG fails this', 'still counts the creative in its tier']],
      [RESULTS, NEVER, ["isn't on the creative's CAG, so the tool refuses the entry"]],
      [NEVER, undefined, ['Send a partial `groupOverrides` list']],
      [UPDATE, RESULTS, ["'archived'", '**non-archived** ads', '**whole network**', "'testCreatives'"]],
      [NEVER, undefined, ['Make up ad copy, a click URL or an image URL']],
      [undefined, undefined, ['already hosted']],
    ],
    lacks: [
      ['## What a creative holds', CREATE, [/one of a fixed list \(`enum`\)/]],
      [UPDATE, RESULTS, [/list_ads\(\{ network_id, advertiserId/]],
      ['## What a creative holds', CREATE, [/in the Lincx UI; this skill doesn't change CAGs/]],
      [NEVER, undefined, [/what the tools can't: the CAG/, /group offers/]],
      [TIER, RESULTS, [/counted as default/]],
      [undefined, undefined, [/never serves this creative/]],
    ],
    results: ['field problem(s)', 'url must be an http(s) URL', 'url has an unbalanced {{macro}}', 'did not apply', 'changed since it was read', "doesn't pass `{{clickId}}`"],
  },
};

const here = dirname(fileURLToPath(import.meta.url));

for (const [name, spec] of Object.entries(SPECS)) {
  const skill = readFileSync(resolve(here, '..', 'skills', name, 'SKILL.md'), 'utf8');
  // a missing heading fails loudly instead of slicing the wrong text
  const section = (from, to) => {
    const a = from === undefined ? 0 : skill.indexOf(from);
    const b = to === undefined ? skill.length : skill.indexOf(to);
    assert.ok(a > -1 && b > a, `section ${from} → ${to ?? 'end'}`);
    return skill.slice(a, b);
  };
  const found = (text, what) => (what instanceof RegExp ? what.test(text) : text.includes(what));

  test(`${name}: reads come before the confirmation, in order`, () => {
    for (const [from, to, tokens] of spec.order) {
      const text = section(from, to);
      let last = -1;
      for (const token of tokens) {
        const at = text.indexOf(token);
        assert.ok(at > last, `${from}: "${token}" is missing or out of order in [${tokens.join(' → ')}]`);
        last = at;
      }
    }
    spec.extra?.(section);
  });

  test(`${name}: the entity's own rules are stated`, () => {
    for (const [from, to, items] of spec.has) for (const item of items) assert.ok(found(section(from, to), item), `${from ?? 'skill'}: ${item}`);
    for (const [from, to, items] of spec.lacks ?? []) for (const item of items) assert.ok(!found(section(from, to), item), `${from ?? 'skill'}: must not say ${item}`);
  });

  test(`${name}: every refusal text the tools return is mapped`, () => {
    const results = section(RESULTS, NEVER);
    for (const text of [...COMMON_RESULTS, ...spec.results]) assert.ok(results.includes(text), text);
  });
}

test('targeting-keys reference: event-only fields, soft slot blocks, sources, channelType', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'targeting-keys.md'), 'utf8');
  for (const re of [
    /`siteId`, `channelId`, `experienceId`, `site` or `zone` are \*\*not\*\* request keys/,
    /they are \*\*soft\*\*/,
    /a tag sending `adFeedCount`/,
    /With no count set the default is 1/,
    /`requires` \(a whitelist\)/,
    /`excludes` \(a blacklist\) means visits carrying a listed value are blocked, and visits without the key pass/,
    /a zone's `dataAttributesDefault`, which supplies it/,
    /Knowing the key exists is not the same as knowing a whitelist can match/,
    /`channelType` is a category: it also takes in every other zone/,
  ]) assert.match(ref, re);
  assert.doesNotMatch(ref, /request fields such as `vertical`, `renderMode`, `siteId`/);
  assert.equal(ref.match(/^\| `channelType` \|/gm).length, 1);
});

test('cag-fields reference: template name first, target CAG checked, reuse before conventions, never rename', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'cag-fields.md'), 'utf8');
  const reuse = ref.indexOf('## 1. Reuse a name the network already has');
  const fresh = ref.indexOf('## 2. A name nothing on the network has yet');
  assert.ok(reuse > -1 && fresh > reuse, 'reuse comes before the conventions');
  const step1 = ref.slice(reuse, fresh);
  assert.match(step1, /use the exact name the template renders/);
  assert.ok(step1.indexOf('A template already decides it') < step1.indexOf('list_creative_asset_groups'), 'template rule before the network sweep');
  assert.ok(step1.indexOf("list_creative_asset_groups({ network_id, fields: ['fields.properties'] })") > -1, 'reads the network by fields.properties');
  assert.match(step1, /target CAG's own `fields\.properties`/);
  assert.match(step1, /a name it already uses is taken/);
  assert.doesNotMatch(ref, /fields: \['fieldsOrder'\]/);
  assert.match(ref, /never take the names from it alone/);
  assert.match(ref, /\*\*Never rename an existing field\.\*\*/);
  assert.match(ref, /refuses any CAG change other than adding fields .* while any creative uses the CAG/);
  assert.match(ref, /With no creatives on it the rename goes through/);
  assert.doesNotMatch(ref, /must NOT have additional properties/);
  // the main image stays `src`: lincx-core's built-in templates render {{ src }} (#69)
  const media = ref.split('\n').find((l) => l.startsWith('- **Media named by type:**'));
  assert.match(media, /\*\*Exception: the main image is `src`\.\*\*/);
  assert.match(media, /server\/ad-renderer\/modes\/templates/);
  assert.ok(media.indexOf('Exception') < media.indexOf('not a bare `src`'), 'exception before the bare-src rule');
  assert.doesNotMatch(ref, /`image_url` is for a network that has no image field yet/);
  assert.match(ref, /Not yet a sweep of production networks/, 'says what the names table is built from');
  for (const name of ['adId', 'adGroupId', 'clickId', 'adverseClickId', 'properties', 'zoneId', 'templateId', '_index', 'href', 'forced', 'disallowedPositions', 'groupOffer']) assert.ok(ref.includes(`\`${name}\``), name);
});

test('allocation reference: floor not split, 100 exclusive, sum, disabled ad, test creatives replace, the three examples', () => {
  const ref = readFileSync(resolve(here, '..', 'references', 'allocation.md'), 'utf8');
  for (const text of [
    '**A floor, not a split.**',
    'does not produce an exact 30/70',
    '**100 = exclusive.**',
    "**The total can't pass 100.**",
    'enabled, non-archived ads',
    '**A disabled ad loses its allocation.**',
    'Switching the ad back on does not restore it',
    "**Test creatives replace the ad's creative.**",
    'List the original creative too',
    '**A/B split, ads.**', '**Champion / challenger at 80/20, ads.**', '**Exclusive 100, ads.**',
    '**A/B split, creatives.**', '**Champion / challenger at 80/20, creatives.**', '**Exclusive 100, creatives.**',
    'adAllocations: { ad0001: 100, ad0002: null }',
    '## Checking the actual share',
    'If the rows total zero there was no traffic',
  ]) assert.ok(ref.includes(text), text);
  // every example's percentages stay within 100
  for (const m of ref.matchAll(/adAllocations: \{([^}]*)\}|testCreatives: \[([^\]]*)\]/g)) {
    const sum = [...(m[1] ?? m[2]).matchAll(/: (\d+)/g)].reduce((n, x) => n + Number(x[1]), 0);
    assert.ok(sum <= 100, `${m[0]} totals ${sum}`);
  }
});
