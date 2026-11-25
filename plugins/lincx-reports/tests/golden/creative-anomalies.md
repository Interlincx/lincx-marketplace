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
