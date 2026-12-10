# Golden — creative anomalies (anomaly mode)

**User:** Which zones dropped this week vs last week?

**Expected tool sequence:**

1. (no tool) — Claude asks for the comparison window: "this week = current 7 days? prior = previous 7 days? Confirm dates."
2. `list_dimension_sets({ network_id, limit: 100, offset: 0, fields: ["dimensions"] })`.
3. (no tool) — dimension check: required `zone`. Claude names the set it picked.
4. `report_query` for the **current** range, `groupBy: ["zone"]`.
5. `report_query` for the **prior** range, `groupBy: ["zone"]`.
6. Client-side join on `zone`; compute `delta_pct`, `delta_abs`; apply `|delta_pct| ≥ 25%` and a volume floor at 10% of median current revenue.

**Expected response shape:**

- Headline: count of zones that moved ≥ ±25% with non-trivial volume; biggest mover named.
- Narrative cites the largest dollar-impact mover.
- Markdown table: `zone | current | prior | delta_pct | delta_abs`, sorted by `|delta_pct|` descending.
- Footer naming the dimension set, both ranges, the `groupBy`, the day basis, and `network_id`.

**Reviewer checklist:**

- [ ] Comparison window was confirmed before any tool call.
- [ ] Volume floor was applied; if it would drop everything, the skill asked instead of silently lowering.
- [ ] Two `report_query` calls — not one.

# Golden — creative anomalies (share vs. allocation floor)

**User:** Is the 80/20 split on ad group grp001 holding? Last 7 days.

**Expected tool sequence:**

1. (no tool) — Claude confirms the range back: 2026-12-03 → 2026-12-09.
2. `list_ads({ network_id, adGroupId: "grp001", fields: ["id", "name", "enabled", "archived", "minTrafficAllocation"] })` — floors: ad0001 80, ad0002 20.
3. `list_dimension_sets({ network_id, limit: 100, offset: 0, fields: ["dimensions"] })`.
4. (no tool) — dimension check: required `adId` (groupBy) and `adGroupId` (filter). Claude names the set it picked, or hands to `lincx-report-builder` when none carries both.
5. `report_query({ network_id, dimensionSetId: "<id>", startDate: "2026-12-03", endDate: "2026-12-09", groupBy: ["adId"], filter: { adGroupId: "grp001" } })`.

**Expected response shape:**

- Table `ad | current floor | actual share | impressions`.
- ad0001 at 86% against a floor of 80: reported as the floor holding, not as a broken split.
- A share under its floor is flagged, with the caveat that the floor is judged per zone on the last hour.
- ad0002 has no row in a complete result: shown with 0 impressions and 0%, under its floor of 20. Never left out of the table.
- A row for ad0009, archived now, stays in the table with floor `—` and its current state. No claim about when it was archived unless the user says. A disabled ad with no row is not listed.
- The floors are named as current. If the user says the split changed on 2026-12-07, the range offered starts there; a blended 7-day share gets no verdict.
- Asked about zone z00001 only: the same call carries the zone in `filter` next to `adGroupId`, by `zoneId` when the set has it. With only the `zone` name dimension and a second zone of that name, the shares are labelled combined and get no one-zone verdict.

**Reviewer checklist:**

- [ ] Floors came from `list_ads`, not from the report, and are called current.
- [ ] Every configured ad is in the table, served or not.
- [ ] No "should be exactly 80/20" wording.
- [ ] No write tool; changing the split is pointed at lincx-advertising.

# Golden — creative anomalies (one zone, named report)

**User:** Using Zones Daily, did revenue drop for zone NewSeniorDeals.com from 2026-11-01 → 2026-11-07 to 2026-11-08 → 2026-11-14?

**Expected tool sequence:**

1. (no tool) — Claude confirms both ranges back. The user named a report, so no `get_zone_report` shortcut.
2. `list_dimension_sets({ network_id, limit: 100, offset: 0, fields: ["dimensions"] })`.
3. (no tool) — dimension check: required `zone` (filter). `Zones Daily` covers it: `Using "Zones Daily" (<id>) — has zone, date.`
4. `report_query({ network_id, dimensionSetId: "<Zones Daily id>", startDate: "2026-11-08", endDate: "2026-11-14", groupBy: ["zone"], filter: { zone: "NewSeniorDeals.com" } })` — current.
5. `report_query({ network_id, dimensionSetId: "<Zones Daily id>", startDate: "2026-11-01", endDate: "2026-11-07", groupBy: ["zone"], filter: { zone: "NewSeniorDeals.com" } })` — prior.

**Reviewer checklist:**

- [ ] No `get_zone_report`: the user named a report.
- [ ] Both calls use the named report and the same zone filter.
