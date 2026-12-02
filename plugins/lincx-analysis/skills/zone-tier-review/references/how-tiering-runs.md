# How tiering runs on Lincx

The short version for an agent. The full design and its history are in the lincx-controls tiering book (`.agents/skills/tiering-knowledge/SKILL.md`); read that only when a finding needs the detail.

## The pieces and where each one lives

| Lever | Where | Read with | Change with |
|---|---|---|---|
| The creative's tier everywhere: `groupOffer` = `premium` / `standard` / `starter` | creative | `get_creative`, `list_creatives` | `update_creative` (`groupOffer`) |
| The creative's tier on one zone: `groupOverrides` = `['zoneId:tier', …]`, tier also `default` | creative | `get_creative` | `update_creative` (`groupOverrides`, the whole list) |
| Tiering on or off: `tieringEnabled` | template | `get_template` | Lincx UI template editor (see *Where a template fix goes*) |
| Which tiers group, in what order, how many slots: the `beforeLoad` hook | template html | `get_template` with `part: 'html'` | Lincx UI template editor (see *Where a template fix goes*) |
| Forced ads / ad groups, `adFeedCount` | zone (or a segment) | `get_zone` | `update_zone` |
| Positions an ad must not take: `exceptParams` `position` / `zoneId-position` / `templateId-position` | ad group, ad | `get_ad_group`, `get_ad` | `update_ad_group`, `update_ad` |

A CAG holds no tier. A CAG field can't be named `groupOffer` or `groupOverrides` (the UI rejects both). The CAG matters in one way: a zone that has a CAG serves only creatives of that CAG, so a `groupOverrides` entry for a zone on another CAG never applies. A zone with no CAG can serve the creative, but the UI still rejects that entry (below).

`groupOffer` is `premium`, `standard`, `starter`, or empty (no tier). The UI saves a creative's `groupOverrides` only when every entry matches `^[a-z0-9]{6}:(premium|standard|starter|default)$`, no zone appears twice, and every zone exists with the creative's `creativeAssetGroupId` (a zone with no CAG fails this). Changing a creative's CAG in the UI drops its overrides.

## The hook

A tiered template's html carries a `beforeLoad` hook:

```html
<script data-lincx-hook="beforeLoad">
  window.lincxStandardGrouping(container, ads, tieringEnabled, adFeedCount, {
    groupField: 'groupOffer',
    groups: [
      { groupKey: 'premium', maxSlots: 2, overflowMode: 'bottom' },
      { groupKey: 'standard' }
    ]
  })
</script>
```

Hooks run **before** mustache, so the arguments are the bare identifiers: `{{tieringEnabled}}` there is a syntax error, the hook throws, and every candidate renders, uncapped.

- **5 arguments** `(container, ads, tieringEnabled, adFeedCount, config)`: with `tieringEnabled` false the script returns and nothing is tiered. A positive `adFeedCount` caps the ads shown, else `config.maxDisplayCount`, else no cap. The legacy 3-argument call `(container, ads, config)` always tiers and caps at `maxDisplayCount`; the UI refuses it whenever the flag is on.
- `groupField` is the ad field the tier is read from (the script defaults it to `groupOffer`, but the UI requires it written out).
- `groups` in order: tier groups fill the first slots in this order, then the **default section** (ungrouped ads and overflow) last. `maxSlots` caps a group; what it trims goes to the default section (`overflowMode: 'bottom'`, the default) or is not shown (`'hide'`).
- A tier missing from `groups` is not grouped: its creatives land in the default section.
- **Order of switching.** With `tieringEnabled` on and no hook, core sends every candidate and the template renders them all, uncapped. With it off, a 5-argument hook returns without tiering. So to turn tiering on, put the 5-argument hook in **first**, then turn the flag on. To turn it off, turn the flag off **first**, then take the hook out. A template on the 3-argument hook can't be saved in the UI with the flag on: move it to the 5-argument form first, then turn the flag on.

## What the template editor checks

With `tieringEnabled` on, the Lincx UI template editor runs these checks and **blocks the save** on any failure ("fix the tiering code, or uncheck Tiering Enabled to save with tiering inactive"). With the flag off it runs none. Hold any hook you propose or review to the same list:

1. A `<script data-lincx-hook="beforeLoad">` is present, and not only inside an HTML comment.
2. Its body parses as JavaScript (ES2020).
3. It calls `lincxStandardGrouping(…)` or `window.lincxStandardGrouping(…)`.
4. With **exactly 5 arguments**, the first four the identifiers `container`, `ads`, `tieringEnabled`, `adFeedCount`, by those names. The 3-argument legacy form fails.
5. The 5th is an object literal with `groupField` (a string literal, required), `groups` (a non-empty array literal), and `maxDisplayCount` (if present, a positive integer literal).
6. Each `groups` entry is an object with a string-literal `groupKey`; `maxSlots`, if present, a positive integer literal; `overflowMode`, if present, `'bottom'` or `'hide'`.
7. Every `groupKey` is unique.

Values are read as literals: a variable or expression in any of these places fails.

## Where a template fix goes

Until templates-editor #24 lands, `editing-lincx-templates` saves only to a local file. So a template fix goes through the **Lincx UI template editor** (it runs the checks above before saving), or a direct `update_template_content` only when the user asks for a direct write in this session: it is live at once on every zone using the template. `update_template_content` refuses an edit that turns the flag on, or changes the html with the flag on, unless the hook passes the checks above; a css-only edit, or one that leaves the flag off, isn't checked. Check the hook against the list before proposing it either way.

## How a creative's tier resolves on a zone

1. An entry in `groupOverrides` for this zone wins. `zoneId:default` takes the creative out of tiering on that zone. An override naming a tier the hook doesn't group is ignored, and step 2 applies.
2. Else `groupOffer`.
3. Else it is ungrouped (the default section).

**Nesting** is a warning only. The tier analysis warns when a zone has `standard` with no `premium`, or `starter` with no `standard`, and still counts those creatives in their tier (since lincx-core #3599). Serving, the script and `tierEffective` ignore it.

## What core serves, what the script does

- With `tieringEnabled` on, lincx-core sends every candidate and does not cut at `adFeedCount`; the script places and caps. With it off, the feed stops at `adFeedCount`, and a forced ad configured past it is never served. `get_zone` stores forced positions 0-based (slot = stored + 1), so "past it" means a stored position ≥ `adFeedCount`.
- Core keeps **one ad per ad group**, the best scored. If one ad group holds creatives of two tiers, the lower tier can win the group and the higher one never reaches the zone. Keep one tier per ad group.
- Each served ad carries `lincxMeta`: `forced`, `forcedPosition`, `disallowedPositions` (1-based feed positions the ad must not take), and from lincx-core 7.24 the flags `forcedShifted` and `positionViolated`. `positionViolated` is not only for forced ads: core also sets it on a ranked ad it put on a blocked slot because every remaining ad was blocked there.
- Inside each section the script keeps score order. A blocked ad keeps its rank and is tried at the next slot. Nothing already placed moves (no swap). When every waiting ad is blocked at a slot, the top-ranked one takes it anyway, flagged `tierOverride`.
- A forced ad in a tier group is placed by its group. A forced ad in no tier group is pinned at its `forcedPosition`, even when that position is blocked for it.

## Checking it on real traffic

Each rendered ad's load and impression events carry the tier fields as report dimensions:

| Dimension | Meaning |
|---|---|
| `tier` | the creative's `groupOffer` when the event fired (core) |
| `tierEffective` | the tier resolved for this zone, or `default` when the template has tiering off (core) |
| `tieringEnabled`, `forced` | the template flag; a forced placement (core) |
| `tierGroup` | where the script placed it: a group key, `default`, or `''` for a pinned forced ad |
| `tierOverride`, `tierReserved`, `tierForcedShifted` | placed by the override fallback; forced; a pinned forced ad that rendered elsewhere |
| `tierGroupsCandidates`, `tierGroupsSlotsUsed`, `tierGroupsSlotsDisplayed` | per group: candidates, placed, shown (the same on every ad of the load) |
| `tieringConfig` | the hook's config as the script read it |
| `tierScriptVersion` | the script version that ran |
| `tierValidation` | `v1,severity:<ok|warn|alert>,reasons:<a|b>,<reason>.<field>:<value>…` |

`tierValidation` reasons:

| Reason | Severity | Means | Usually fixed by |
|---|---|---|---|
| `group_leak` | alert | an ad sits out of the configured group order | report it: an engine fault, not config |
| `position_violated` | alert | an ad rendered on a position it blocks. With `cause:positionViolated` core put it there | the position rules or forced slots on that ad / ad group |
| `forced_misplaced` | alert | a pinned forced ad is not on its slot (should not happen) | report it |
| `forced_excluded` | alert | retired from `tierScriptVersion` 15, so only on older rows: a forced ad couldn't render: its forced slot is one of its disallowed positions | the forced slot, or the position rule on that ad / ad group |
| `override_used` | warn | every waiting ad was blocked; the top one took the slot anyway | loosen position rules, or add supply |
| `fixed_underfill` | warn | a group with `maxSlots` had fewer candidates than slots; block `group/maxSlots/used/candidates` | supply: tier more creatives, or lower `maxSlots` |
| `tier_overflow_default` | warn | an ad trimmed by `maxSlots` went to the default section | expected when a group has more supply than slots |

The UI's tier-validation drill-down needs a dimension set with all of `zoneLoadEventId`, `type`, `adId`, `templateId`, `rank`, `tierValidation`, `tierGroupsCandidates`, `tieringConfig`; prefer one that has them.

Custom dimensions (all but the core ones above) are registered on a network the first time a dimension set asks for them, and stay registered. Prefer a dimension set that already has them.
