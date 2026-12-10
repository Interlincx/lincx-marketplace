---
name: lincx-creative-anomalies
description: Use when the user asks about top/bottom creatives, zones, sites, or templates, WoW/DoD drops, lifts, or anomalies in Lincx delivery, or whether a traffic allocation floor is holding.
---

# Lincx — Creative anomalies

You produce one of three reports based on the user's wording: **Winners/losers**, **Anomaly comparison** or **Share vs. allocation floor**. Output contract is `_shared/output-template.md`. The rules every report follows (date range, auth, network) are in `_shared/ground-rules.md`: read it first.

**Single zone:** if the question is about one specific zone, needs no other dimension, and the user named no report, use `get_zone_report({ network_id, id, resolution, startDate, endDate })` instead of the dimension check and `report_query`. It is cheaper and skips dimension-set selection. A named report goes through the dimension check instead.

## Mode A — Winners / losers

Triggered by "top", "best", "worst", "bottom", "underperformers", "highest", "lowest".

1. **Resolve the date range** per `_shared/date-range.md`.
2. **Resolve the entity dimension** (zone / creative / site / template). If unclear, ask.
3. **Resolve N** — default 10 winners + 10 losers. If the user asked "top 5", use 5. If they only asked for "top", confirm 10.
4. **Run the dimension check** in `_shared/dimension-discovery.md` — required: the chosen entity dimension. If the set lacks it, suggest reports that carry it and stop.
5. **Run the report:**

   `report_query({ network_id, dimensionSetId, startDate, endDate, groupBy: ["<entity>"] })`

6. **Sort client-side** by the primary metric the user implied (CTR / conversions / revenue / RPM). Take top N + bottom N.
7. **Render** with column order:

   `<entity> | metric | volume | rank`

## Mode B — Anomaly comparison

Triggered by "dropped", "fell", "spiked", "this week vs last week", "today vs yesterday".

1. **Resolve current and prior ranges** per `_shared/date-range.md`. **Never assume "vs prior period of equal length"** — ask. Confirm both ranges back to the user before any tool call (e.g. "Current 2026-05-01 → 2026-05-07, prior 2026-04-24 → 2026-04-30 — both 7 days. Confirm?").
2. **Resolve entity dimension** (zone / creative / site / template).
3. **Run the dimension check** in `_shared/dimension-discovery.md` — required: the entity dimension (plus `date`/`hour` if comparing days or hours). One set must cover both ranges' needs.
4. **Run two `report_query` calls** — one per range, same dimension set (the report the user named, if any) and `groupBy: ["<entity>"]`. About one specific entity (one zone in a named report)? Both calls also carry `filter: { <entity>: "<value>" }`, the value as the dimension emits it (`_shared/mcp-call-patterns.md`).
5. **Join client-side on the entity key.** Compute:
   - `delta_pct = (current - prior) / prior * 100`
   - `delta_abs = current - prior`
6. **Apply thresholds:**
   - Default `|delta_pct| ≥ 25%`.
   - **Volume floor** = 10% of the median current-period row volume on the primary metric. If applying it would drop *every* row, surface that fact and ask the user whether to lower it.
7. **Sort by `|delta_pct|` descending.** Render with column order:

   `<entity> | current | prior | delta_pct | delta_abs`

## Mode C — Share vs. allocation floor

Triggered by "is the split holding", "is ad X getting its 20%", "how is the creative test splitting".

1. **Resolve the date range** per `_shared/date-range.md`.
2. **Read the floors from config, never from the report:** `list_ads({ network_id, adGroupId, fields: ["id", "name", "enabled", "archived", "minTrafficAllocation"] })` for the ads of an ad group, paging until `next_offset` is null; `get_ad({ network_id, id })` for an ad's `testCreatives`. If `testCreativesStatus` is `off`, say the test is off and the ad renders its own `creativeId`: judge no traffic against the saved list. These are the floors **as they are now**: config keeps no history. Ask whether the split changed inside the range. If it did, offer a range that starts after the change; if nobody knows when, show the observed shares and give no verdict against the floors.
3. **Run the dimension check** in `_shared/dimension-discovery.md` — required: the ad id (`adId`) plus the ad group id for the filter, or the creative id (`creativeId`) plus the ad id for the filter; the zone too when the user asks about one zone: `zoneId`, or `zone` when the set has no `zoneId`. Ids, not names: a rename splits a name dimension.
4. **Run the report:**

   `report_query({ network_id, dimensionSetId, startDate, endDate, groupBy: ["adId"], filter: { adGroupId: "<ad group id>" } })`

   For test creatives: `groupBy: ["creativeId"]`, `filter: { adId: "<ad id>" }`. When the user asks about one zone, add it to the same `filter` in both forms, with the checked dimension and the value it emits (`_shared/mcp-call-patterns.md`): without it the share covers every zone and can hide a shortfall in that one. Filter by `zoneId` when the set has it. A `zone` name filter matches ignoring case and adds together every zone with that name: check with `list_zones` (every page) that no other zone has the name, and if one does, label the shares as those zones combined and give no verdict for the one zone.
5. **Join the configured entries to the rows** on the id, then compute `share = row impressions / sum of the rows' impressions`. Configured entries are the enabled, non-archived ads, or the listed test creatives while the test is on: a disabled or archived ad holds no floor, so with no row it is left out, not shown at 0%. A configured entry with no row had no reported impressions: show it with 0 impressions and a 0% share, and flag it against its floor. That holds only for a complete result: with `groupsTruncated` set, a missing row proves nothing, so narrow and re-run. If the rows sum to zero, say there was no traffic in the range and compute no share. Render `ad or creative | current floor | actual share | impressions`; an entry with no floor shows `—`. Keep every row in the table, configured or not, so the shares add up to 100%: a row for a now disabled or archived ad, or for a creative not in the list, shows floor `—` and its current state. A row says only that it served in the range, not when its config changed: name a change inside the range only when the user confirms it. The ad's own creative while the test was off is expected delivery, not a change.
6. **Read it as a floor, not a split.** Each % is a minimum share of the last hour's impressions in a zone. A share above the floor is the floor working, not an error. Flag only a share under its floor, and say that a range of many hours or zones only approximates an hourly, per-zone rule. An ad at 100 should be the only ad of its group with impressions wherever it is a candidate: its own targeting still applies, so other ads serve the visits it can't. A test creative at 100 should be the only creative of its ad with impressions.

Changing a floor is not a report: it is the `ad-group-editor` skill (ads) or the `ad-editor` skill (test creatives) of lincx-advertising.

Apply `_shared/mcp-call-patterns.md` across all three modes for pagination semantics, error-string handling, truncation detection, and the ≤ 5 tool-call budget.

## Edge cases

- **No rows clear the threshold** → state plainly. Offer to lower threshold or floor; do not lower silently.
- **Empty join (entity present in only one range)** → list those rows separately under a "new / disappeared" sub-table; mark `prior` or `current` as `—`.
- **Truncated response on either range** → narrow and re-run; do not synthesize.
