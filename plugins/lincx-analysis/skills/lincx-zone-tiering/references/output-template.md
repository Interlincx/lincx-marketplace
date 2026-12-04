# Output template — the five-part contract

Every tier analysis response is exactly five parts in this order. On a segmented zone,
head each segment by its `name` / `segmentId` and write parts 1–4 for each segment with
`report_only: false`. For a `report_only: true` segment, show its `zone_metrics` and
`creatives` instead, say it has no recommendation, and give its `report_only_reason: …`
— no headline verdict, tier table, or actions for it. Finish with one shared footer.

## 1. Headline (≤ 25 words, one sentence)

The tier structure and the confidence it rests on. Name the zone and the date range.
Mode B reports the tiers configured on the zone during the window; Mode A reports the
engine's proposed bands, which are not live configuration.

> Zone `abc123` ran 3 configured tiers over 2026-06-01 → 2026-06-30; premium holds 4 creatives at 71% of revenue (HIGH confidence).

No hedging adjectives. Numbers carry the verdict.

## 2. Tier rationale (2–4 sentences)

This is `payload.tier_grouping.tier_rationale`, which arrives empty for you to write.

Ground it in `dataset_confidence` and `overall_zone_health`.

- **Mode B** — the tiers are the creatives' configured tiers as stamped on the window's
  events; the engine did not pick them. Assess how that grouping performed: CPM
  separation between tiers, whether premium is thin, whether revenue is concentrated.
  A creative in a higher tier with a lower CPM than one below it, at comparable ranks
  and with enough volume on both, is evidence the configured groups are not well
  separated — name it. Total revenue is not that evidence; it follows impression volume.
  Never present the overlap as a CPM cutoff or say why a creative was configured that way.
- **Mode A** — explain where the engine's proposed bands split and cite the creatives at
  each boundary. Say these are proposals, not the zone's current configuration.

If the grouping is weak (one dominant creative, no meaningful gap), say that outright.
A tier structure the data does not support is worse than no recommendation.

## 3. Tier tables

One markdown table per non-empty `payload.tier_tables` entry, in order `premium`,
`standard`, `starter`. Head each with the tier label and its creative count.

Fixed columns:

`rank | creativeId | adGroupId | impressions | ctr | cpm | days_at_rank | localTier`

- Rows in the order the engine returns them. There is no revenue column in a tier table
  row; revenue share is in `input.tieringContext.creatives[].revenueShare`.
- **Cap at 25 rows per tier.** Past that, show the first 25 and note how many were
  omitted.
- Currency `$1,234.56`; rates `12.3%`; counts with thousands separators.
- Add a one-line `justification` under any row whose placement is not self-evident from
  its own numbers — a low-CPM creative in premium (carried by volume), a
  `Rank-Constrained` row, anything a reader would otherwise read as an error.

For a Mode A result (`output.json.mode: 'A'`, including an `offerTiering` request that
fell back), replace the tier tables with one slot table built from
`payload.rank_allocation`:

`rank | status | tier | creativeId | adGroupId | cpmSignal | daysAtRank | standing`

`tier` is the slot's `tier` (a `tier_label`: `premium` / `standard` / `starter`, or empty);
the creative columns come from the slot's `creative`. List `unassigned` creatives below
it, then `configRecommendation` (creativeId → tier) as the proposed effective tier of each
creative on this zone — not a field edit. Whether that means `groupOffer` (every zone) or
a `groupOverrides` entry for this zone depends on the creative's existing overrides and
other zones; leave that to `creative-editor`.

## 4. Findings and actions

Two short lists, both of which you write from scratch:

**Risks** — every entry in `risk_flags`, translated into what it means for this zone.
`RPZL_THIN_PREMIUM` means fewer than 2 premium creatives, so the tier structure will not
hold; `RPZL_CONCENTRATION` means one creative is carrying the zone and its loss is the
real risk; `RANK_TIER_MISMATCH` means a specific placement contradicts the tiering;
`PREMIUM_NO_CONFIRMED_ANCHOR` means no creative has a `CONFIRMED` rank standing to anchor
premium — gather more data before setting a premium tier; `UNFILLED_SLOT` is a monetizing
rank with no allocated offer; `UNOBSERVED_SLOT` is a rank missing between observed ranks;
`MULTIPLE_OFFERS_IN_RANK` is more than one creative assigned to one rank;
`DUPLICATE_OFFER` is one creative in more than one rank; `STRUCTURAL_MISCLASSIFICATION`
is a monetizing winner assigned to a structural rank.

**Next actions** — a prioritized checklist, most impactful first. Concrete and
attributable: name the creative, the tier, the rank. "Promote `cr_x9k2` from standard to
premium — Promotion-Eligible at 1.4× its tier's CPM benchmark" beats "consider promoting
strong performers."

Where an action needs a tier change, say so — the analysis does not enact it. A tier
change is a creative edit through `creative-editor`: a `groupOverrides` entry for this
zone wins over `groupOffer`, and `groupOffer` changes every other zone too, so the editor
checks existing overrides and scope before picking the field.

## 5. Footer (one line, fixed format)

`Source: network <network_id> · analysis <analysisId> · zone <zoneId> · <YYYY-MM-DD> → <YYYY-MM-DD> <TZ> · <effectiveMode> · confidence <HIGH|MEDIUM|LOW> · deterministic engine, narrative by Claude`

Append extra lines when they apply:

- `Note: dataset spans <N> days (< 14) — rank standings are DIRECTIONAL, not CONFIRMED.`
- `Note: requested offerTiering ran as rankedOfferOptimization — <modeSelectionReason>.`
- `Note: input sections omitted for size: <omitted list>. Tier assignments are unaffected.`
- `Note: response incomplete — only the engine verdict returned. Re-run over a shorter range for the input breakdown.`

The footer makes the result auditable: anyone can re-run `get_analysis` on that id and
check every number.

## Forbidden

- Emoji.
- First person ("I", "we").
- Filler: "based on the data", "the data shows", "as you can see".
- Recomputed tiers, ranks, or scores. The engine's numbers are the numbers.
- Presenting the empty `tier_rationale` / `justification` / `next_actions` fields as
  missing data. They are your assignment.
- Causal claims the data does not support. "Starter creative `cr_a1` sits at rank 1" is a
  finding; "because the publisher misconfigured it" is a guess.
