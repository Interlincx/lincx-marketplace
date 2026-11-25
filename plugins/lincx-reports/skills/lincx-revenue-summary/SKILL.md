---
name: lincx-revenue-summary
description: Use when the user asks for Lincx revenue, fill rate, or RPM for a period — an overall total ("what was our fill rate last week?") or broken down by advertiser, network, or site.
---

# Lincx — Revenue summary

You produce a revenue / fill / RPM summary. Output contract is `_shared/output-template.md`. The rules every report follows (date range, auth, network) are in `_shared/ground-rules.md`: read it first.

## Flow

1. **Resolve the date range** per `_shared/date-range.md`. If not given, ask.
2. **Resolve the entity dimension** — advertiser, network, or site? If the user named one, use it. If they asked for an overall total ("what was our fill rate last week?"), there is none: omit `groupBy` for one grand-total row. If they asked for a breakdown without naming one, ask: "Break down by advertiser, network, or site?" Do not guess.
3. **(Optional) Resolve a specific entity** — if the user asked about a *specific* advertiser/site rather than all of them:
   - Page through the matching `list_advertisers` / `list_sites` (max `limit: 100`) and match by case-insensitive substring.
   - Multiple matches → ask. None → surface candidates seen.
4. **Run the dimension check** in `_shared/dimension-discovery.md` — required: the chosen entity dimension (`advertiser` / `site` / …, as the set names it), `date` for a time series, `hour` for local-time days. A grand total has no entity dimension: require only what the request implies (`date` for a series, `hour` for local-time days), possibly nothing. If the set lacks any, suggest reports that carry them and stop.
5. **Run the report:**
   - Breakdown: `report_query({ network_id, dimensionSetId, startDate, endDate, groupBy: ["<entity>"] })`, or `groupBy: ["date", "<entity>"]` for a time series. A specific entity from step 3 → add `filter: { <entity>: "<name>" }`.
   - Grand total: `report_query({ network_id, dimensionSetId, startDate, endDate })` with no `groupBy`, or `groupBy: ["date"]` for a series. Never send an empty or placeholder entity.

6. **Render** per `_shared/output-template.md`. Column order:

   - Breakdown: `<entity> | revenue | impressions | fill_rate | rpm` (with `date` first for a time series).
   - Grand-total series: `date | revenue | impressions | fill_rate | rpm`, each date as the query returned it, never inferred from row order.
   - Grand total: one row, `revenue | impressions | fill_rate | rpm`, and no totals row.

   Breakdown and grand-total series only: a **totals row** at the bottom showing aggregate `revenue`, total `impressions`, weighted-average `fill_rate`, and overall `rpm`.

Apply `_shared/mcp-call-patterns.md` for pagination semantics, error-string handling, truncation detection, and the ≤ 5 tool-call budget.

## Multi-entity asks

"Revenue by advertiser and site" → run two separate `report_query` calls and emit two tables. Do not Cartesian-product.

## Edge cases

- **No `fill_rate` in the dimension set** → drop the column; note in narrative.
- **Single-entity ask returning many rows** (you forgot to filter) → re-run with `filter: { <entity>: "<name>" }`.
- **Truncated response** → narrow and re-run.
