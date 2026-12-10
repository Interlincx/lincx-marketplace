# Lincx traffic allocation — ads in an ad group, test creatives in an ad

Read this before proposing any allocation %, on either level. The tool schemas take a number from 1 to 100 and say little about what it does. A user who asks for "30/70" expects a split, and that is not what the number means.

## The two levels

| | Ads in an ad group | Test creatives in an ad |
|---|---|---|
| Stored as | each ad's `minTrafficAllocation` | `testCreatives[].minTrafficAllocation`, live while `testCreativesStatus` is `on` |
| Written with | `update_ad_group` `adAllocations: { adId: 1–100 \| null }` (`ad-group-editor` skill) | `update_ad` `testCreatives` + `testCreativesStatus` (`ad-editor` skill) |
| Edit shape | per ad: ads not named keep theirs, `null` removes one | the **whole list** (1–15 entries), replacing the stored one; `null` removes it |
| Share of | the group's impressions in a zone over the last hour | the ad's impressions in a zone over the last hour |
| Nobody under its floor | the group's ads compete on score | one listed creative is picked at random |
| Total | at most 100 over the group's enabled, non-archived ads | at most 100 over the list (the Lincx UI's ad form asks for exactly 100) |
| At 100 | no other ad of the group serves wherever that ad is a candidate | that creative renders on every serve |

`update_ad` and `create_ad` do not take an ad's `minTrafficAllocation`: a group's ads are allocated together, on the ad group.

## The rules

1. **A floor, not a split.** Each % is a minimum share of the last hour's impressions in a zone. While an ad (or test creative) is under its floor it is served alone; the one furthest under goes first. Once nobody is under, selection falls back to score (ads) or a random pick (test creatives). With no impressions in the last hour the floors do nothing. So "A 30%, B 70%" does not produce an exact 30/70: it is judged per zone, on a moving hour, and only among the visits where the ad is a candidate at all (its own targeting still applies).
2. **Floors that total 100 behave closest to a split**, because one of them is nearly always under its floor. Floors that total less leave the rest to score, so an ad can end well above its floor. Never promise a share; say "at least about N%".
3. **100 = exclusive.** An ad at 100 means no other ad of the group serves. A test creative at 100 means no other test creative renders. Every other entry must then hold no % at all (rule 4).
4. **The total can't pass 100.** For ads it is counted over the group's enabled, non-archived ads; ads without a value share what is left. To raise one ad, lower another in the same `adAllocations` call (the tool writes the lowered ads first).
5. **A disabled ad loses its allocation.** The API deletes the value on any write to a disabled ad, switching it off included. Switching the ad back on does not restore it: set it again once the ad is on. A value can't be set on a disabled ad.
6. **Test creatives replace the ad's creative.** While `testCreativesStatus` is `on`, every serve renders one of `testCreatives` instead of the ad's own `creativeId`. List the original creative too if it should stay in rotation. An entry with no % renders only on the random picks.
7. **One enabled ad in the group:** its allocation changes nothing.

## Worked examples

Ads `ad0001` (A) and `ad0002` (B) are the enabled ads of group `grp001`. Creative `cre001` is ad `ad0001`'s own; `cre002` is the new one.

**A/B split, ads.** `update_ad_group({ network_id, id: "grp001", adAllocations: { ad0001: 50, ad0002: 50 } })`. Each ad is pulled up to about half of the group's impressions in each zone. Tell the user to expect drift around 50/50, not an exact half.

**A/B split, creatives.** `update_ad({ network_id, id: "ad0001", testCreatives: [{ id: "cre001", minTrafficAllocation: 50 }, { id: "cre002", minTrafficAllocation: 50 }], testCreativesStatus: "on" })`. `cre001` is listed, so the original stays in the test.

**Champion / challenger at 80/20, ads.** `adAllocations: { ad0001: 80, ad0002: 20 }` holds both near 80/20. If the user only wants the challenger guaranteed a hearing, `adAllocations: { ad0002: 20 }` alone gives B at least about 20% and leaves the rest to score, where B can win more. Ask which they mean.

**Champion / challenger at 80/20, creatives.** `testCreatives: [{ id: "cre001", minTrafficAllocation: 80 }, { id: "cre002", minTrafficAllocation: 20 }], testCreativesStatus: "on"`. Leaving `cre001` out would render `cre002` on every serve, which is a swap, not a test.

**Exclusive 100, ads.** `adAllocations: { ad0001: 100, ad0002: null }`. B's value has to go in the same call or the total passes 100. B stays enabled and stops serving from this group wherever A is a candidate. Say that in the proposal.

**Exclusive 100, creatives.** `testCreatives: [{ id: "cre002", minTrafficAllocation: 100 }], testCreativesStatus: "on"` renders `cre002` on every serve and the ad's own `cre001` never. If that is the goal for good, swapping `creativeId` is the plainer edit.

**Rebalance.** Stored A 60, B 40; the user wants A 30, B 70. One call: `adAllocations: { ad0001: 30, ad0002: 70 }`. Two calls that raise B first are refused (60 + 70).

## Checking the actual share

Config says what was asked for; only a report says what was served.

- **Floors:** `list_ads({ network_id, adGroupId, fields: ['id', 'name', 'enabled', 'archived', 'minTrafficAllocation'] })` for a group's ads, `get_ad` (`testCreatives`, `testCreativesStatus`) for an ad's test creatives.
- **Actual:** `report_query` grouped by the ad (`adId`) and filtered to the ad group, or grouped by the creative (`creativeId`) and filtered to the ad. Add the zone to the filter for one zone, or the share covers every zone; filter by the zone id where the report has it, since a zone name can match more than one zone. Dimension spellings are the report's own, so run the `lincx-creative-anomalies` skill of lincx-reports when it is installed: it does the dimension check first.
- **Reading it:** share = the row's impressions ÷ the total of the rows. A share above the floor is the floor working. A share under it over a full day is worth flagging. The floor is judged per zone on the last hour, so a total over many days or zones only approximates it; never call a floor broken from one such total. An ad or creative with no row in a complete result served nothing: count it as 0%, never leave it out. If the rows total zero there was no traffic: no share, and no verdict on any floor. The floors read from config are the current ones, so a range that spans a change of the split can't be judged against them.
