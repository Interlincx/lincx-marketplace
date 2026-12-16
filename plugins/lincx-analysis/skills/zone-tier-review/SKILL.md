---
name: zone-tier-review
description: Use when the user asks whether a Lincx zone's tiering is set up and applied correctly, why an offer is in the wrong tier or slot, or what to change so a zone tiers as intended.
---

# Lincx — Zone tier review

Check that a zone tiers the way it is meant to, and name the exact change for each problem. **This skill only reads.** Every fix is a separate write made through the editor skill named for it, behind that skill's own reads and confirmation.

Read `references/how-tiering-runs.md` first. It says where each lever lives and how a creative's tier resolves; every finding below depends on it.

## Network

Every MCP business tool requires `network_id`. There is no active network, and `auth_status` does not tell you which one to use.

- **Take it from the conversation.** Use the network the user named, or the one already used earlier in this conversation. Map a name to its ID with `network_list`.
- **None in the conversation yet:** show `network_list` and ask. Never guess, and never default to the first one.
- **Keep it** until the user explicitly asks to switch to another network. Never switch on your own, not even after an error.
- **Name it in the answer** (`network <network_id>`), so a wrong network is visible.

## Flow

Ask for the zone id if you don't have it. Ask what the intended tiers are when the user has an intent (e.g. "offer X should be premium here"); otherwise review against the hook's own config.

1. **Zone.** `get_zone({ network_id, id })`: `templateId`, `creativeAssetGroupId`, forced ads and ad groups (`forcedAdPositions`, `forcedAdGroups`), `adFeedCount`, segments. With segments on, each segment can carry its own template and forced config: review each template the zone can render, and say which one each finding is about. With `testTemplates.mode: 'auto'`, core serves one of `testTemplates.templates` instead of `templateId`: review each of those too (with `off` they aren't used).
2. **Template.** `get_template({ network_id, id })` for `tieringEnabled`, then `get_template({ network_id, id, part: 'html' })` for the full html. Never read the hook from an html that shows `[elided: …]`. Find the `beforeLoad` hook calling `lincxStandardGrouping` and write down: its argument form (5 or 3) and the exact argument names, `groupField`, each group's `groupKey` / `maxSlots` / `overflowMode`, `maxDisplayCount`. Hold the hook to the reference's *What the template editor checks* list.
3. **Served feed.** `get_zone_ads({ network_id, zoneId })` (the live call, not `debug`). With tiering on it returns every candidate. For each ad note `adId`, `adGroupId`, the creative's tier fields (`groupOffer`, `groupOverrides`, or whatever `groupField` names) and `lincxMeta` (`forced`, `forcedPosition`, `disallowedPositions`, `forcedShifted`, `positionViolated`). If the response is `_truncated` and a tier field is elided, read that creative with `get_creative` rather than guessing it. Targeting decides who is in the feed: when the user asks about an offer that isn't in it, hand over to the `zone-serving-check` skill (lincx-inventory) instead of calling it a tier problem.
4. **Supply behind the feed.** The live call shows one winning ad per ad group, for one visit: no geo (`geoState: ''` fails every geo whitelist), a random segment and random ties. So never read a tier's absence from it. Take the zone's supply from `get_zone_eligible_ad_groups({ network_id, zoneId })` (`eligible` and `conditional` groups; it pages large zones, so read every page). Group eligibility is not ad eligibility: an ad can exclude the zone its group targets. So count an ad as supply only when its entry in that row's `offers.ads[]` has `verdict` `eligible` or `conditional` **and** `live: true`. A `conditional` ad supplies only some visits, and its `offers.ads[]` `conditions` are the ad's own, without its group's rules: take which visits from the top-level `conditions` of `explain_serve({ network_id, zoneId, adId })` (the ad × group pair), and say when a value list there is truncated rather than reading it as complete. A stub row (`omitted`, no `offers`) says nothing about its ads: get them from `explain_serve`, or report that group's supply as unknown, never as complete. For each supplying ad's group, `list_ads({ network_id, adGroupId, fields: ['id', 'creativeId', 'testCreatives', 'testCreativesStatus', 'enabled', 'archived'] })`, then each supplying ad's creatives with `get_creative` for their tier fields. An ad with `testCreativesStatus: 'on'` renders one of its `testCreatives` on every serve, never its `creativeId`: take its tiers from the test creatives, and treat them as alternatives of one ad, not as simultaneous supply. Page every list until `next_offset` is null. To see a specific visit, use the `zone-serving-check` skill's geo rules and repeat the call.
5. **Resolve each ad's tier on this zone** by the rule in the reference: the zone's `groupOverrides` entry, else `groupOffer`, else ungrouped. Then the section it lands in: its tier's group if the hook groups that tier, else the default section.
6. **Real traffic, when the user wants proof or names a date range.** Use a dimension set that already carries the tier dimensions: `list_dimension_sets`, then `get_dimension_set` to check. Prefer a set with the UI's drill-down dimensions (listed in the reference). Then `report_query` filtered to the zone: by `{ zoneId }` when the set has that dimension; otherwise by the zone's **name**. A name filter adds together every zone with that name: check with `list_zones` (the whole network, every page) whether another zone has the same name ignoring case, as the filter matches, and if one does, report those rows as combined traffic, never as findings or fixes for this zone. Prefer a set with both `zoneId` and `templateId`. Group by `tierValidation` (and `tierGroup`, `creative` as needed). Also group by `templateId`, so each finding names its template: the range can include templates the zone no longer uses (a swap mid-range), so take the templates from the traffic, never from the zone's current config: first a query grouped by `templateId` alone, then per template with the ids it returns. A response with `groupsTruncated` (or `_truncated`) is not complete, on this query or the validation breakdowns: narrow the date range and combine the subranges, or list the range as partly covered under *Not checked*. If the set has no `templateId`, label the rows zone-wide and don't attribute them to a template. If no set has them, say so and offer the `lincx-report-builder` skill (lincx-reports); adding a custom dimension registers it on the network for good, so never add one without the user's go-ahead.
7. **Report** per the format below.

## Findings to check

| Finding | How you see it | Fix (skill → tool) |
|---|---|---|
| Tiering is off | no `lincxStandardGrouping` hook, or a 5-argument hook with `tieringEnabled` false (it returns without tiering). A 3-argument hook groups whatever the flag says: with the flag off that is not this finding, see the next row | add the 5-argument hook first, then turn the flag on (flag on with no hook renders every candidate, uncapped). Template fixes go where the reference's *Where a template fix goes* says (`html`, then `tieringEnabled`) |
| Legacy hook, flag off | 3-argument hook and `tieringEnabled` false: the hook still groups, but core caps the feed at `adFeedCount` first, so groups only see that cut (and a forced slot past it never serves). Report core capping and hook grouping separately; this is not tiering off | usually nothing. To let the hook see every candidate, first move it to the 5-argument form (the UI refuses the 3-argument form with the flag on), then turn the flag on |
| Flag on, no hook | `tieringEnabled` true and no `lincxStandardGrouping` call | the zone renders every candidate, uncapped: add the hook, or turn the flag off |
| Hook fails the editor's checks | with the flag on, any failure on the reference's *What the template editor checks* list (wrong argument names, `{{…}}` in the call, a non-literal config, a bad `groupKey` / `maxSlots` / `overflowMode`, …). A hook that throws renders every candidate, uncapped; and the UI blocks the template's next save | fix the hook to pass every check |
| A tier the creatives use isn't grouped | a resolved tier missing from `groups` | add the group to the hook, or re-tier the creatives |
| A group with no supply | a `groupKey` no eligible ad (step 4) resolves to | re-tier creatives into it, or drop the group |
| Nesting warning | `standard` with no `premium` on the zone, or `starter` with no `standard`. The tier analysis only warns and still counts them in their tier; serving ignores it | mention it; re-tier (`creative-editor` → `update_creative`) only if the user wants the nesting |
| Two tiers in one ad group | one ad group whose supplying ads (step 4) resolve to different tiers: only its best-scored ad serves, so the higher tier can be lost | split the ad group by tier: `ad-group-editor`, `ad-editor` |
| Two tiers in one ad's creative test | one supplying ad with `testCreativesStatus: 'on'` whose test creatives resolve to different tiers: each serve picks one, so the ad's tier can vary by visit. Moving the ad doesn't help | align the test creatives' tiers (`creative-editor` → `update_creative`), or change the test (`ad-editor` → `update_ad`: which creatives are listed, or switch it off) |
| Override on a zone off the creative's CAG | a `groupOverrides` entry whose zone has a **different** `creativeAssetGroupId`: it never applies | remove it: `creative-editor` → `update_creative` |
| Override the UI rejects | an entry that doesn't match `zoneId:tier` (6-character lowercase id; `premium` / `standard` / `starter` / `default`), a zone listed twice, or a zone with no CAG (it can serve and the entry applies, but the UI requires the creative's CAG). Each blocks the creative's next save in the UI | fix or drop the entry: `creative-editor` → `update_creative` |
| Override that never applies | a `groupOverrides` entry naming a tier this zone's hook doesn't group (it falls back to `groupOffer`) | fix the entry, or group that tier |
| Forced ad on a blocked position | a forced ad whose `forcedPosition` is in its own `disallowedPositions`, `lincxMeta.positionViolated` on an ad that is also `forced`, or `forced_excluded` rows (`tierScriptVersion` before 15 only) | move the forced slot (`zone-editor` → `update_zone`) or the position rule (`ad-group-editor` / `ad-editor`) |
| Tight position rules | many `override_used` rows, `lincxMeta.positionViolated` on an ad that isn't `forced`, or several ads of one group blocked on the same slots | loosen the `exceptParams` position rules |
| Fixed group short of supply | `fixed_underfill` rows, or fewer ads of a tier than its `maxSlots` | tier more creatives, or lower `maxSlots` |
| Forced ad never served | `tieringEnabled` false and a forced slot past `adFeedCount` (whatever the hook). `get_zone` stores positions 0-based, so that is a stored position ≥ `adFeedCount` (slot = stored + 1) | turn the flag on, or move the slot |
| Engine fault | `group_leak` or `forced_misplaced` rows | not a config fix: report the zone, rows and `tierScriptVersion` to dev |

A finding is a finding only when the data shows it. Never call a tier wrong because a creative "looks premium": the tier is whatever the user or the tier analysis (`lincx-zone-tiering` skill) says it should be.

## Report

1. **Verdict, one line:** tiering applied as intended / applied with issues / not applied. Name the zone and `network <network_id>`.
2. **Setup:** template and `tieringEnabled`, the hook's groups in order, and per group the ads that resolve to it (ad id, ad group, creative, how it resolved: override or `groupOffer`). Then the default section.
3. **Findings**, worst first, each with the evidence (the ids and values you read) and its fix from the table: the editor skill, the tool, and the exact current → proposed value.
4. **Not checked:** anything you couldn't read (truncated fields, no dimension set with tier dimensions, segments not reviewed).

Then ask which fix to make first. Make none in this skill.

## What you never do

- Write anything. Every fix goes through its editor skill and that skill's confirmation.
- Change a tier because of performance numbers. That is the tier analysis's call, or the user's.
- Read a hook from elided html, or fill a tier field you couldn't read.
- Add a dimension to a dimension set without the user's go-ahead.
- Pick a network for the user.
