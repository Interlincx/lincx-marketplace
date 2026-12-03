---
name: lincx-zone-tiering
description: Use when the user asks how a Lincx zone's creatives should be tiered, which offers belong in which tier or rank slot, or wants a tier/rank recommendation for a zone over a date range.
argument-hint: "[zoneId] [dateStart] [dateEnd] [tiering|ranked]"
---

# Lincx — Zone tier analysis

You run the platform's tier analysis engine for a zone and write the narrative on top of it.

**The division of labour is the whole point of this skill.** The Work API computes every
number — tier assignments, ranks, scores, risk flags — deterministically. You never
compute or revise any of them. You explain them. Read
`references/tiering-rules.md` before writing a single line of output; it is the set of
constraints the numbers were produced under, and violating them produces confident
nonsense.

## Flow

**The MCP is read-only — you cannot start an analysis.** It has no tool that queues
one; analyses are created in the Lincx UI. Your job is to find the run that already
answers the question and write the report on top of it. If none exists, say so and
stop — never present a report built from a different zone or a different window.

1. **Resolve inputs.** `network_id` (see Network below; every tool here takes it), `zoneId` (6 lowercase alphanumerics), `dateStart`, `dateEnd`
   (`YYYY-MM-DD`). Given as bare tokens, the dates are `dateStart` then `dateEnd`, and
   a token that is exactly `tiering` or `ranked` picks the analysis type in step 2. **If the user did not give a date range, ask. Never default one.** A
   tier recommendation is only as good as its window, and a window you invented is a
   recommendation the user cannot audit.

   Two weeks or more is where the engine's coverage gate (`daysAtRank >= 7`) and
   partial-window rule (`datasetSpan >= 14`) start marking results `CONFIRMED` rather
   than `DIRECTIONAL`. Under 14 days, say so in the footer.

2. **Pick the analysis type:**

   | User is asking | `analysisType` |
   |---|---|
   | "which creatives are my best/worst", "how should I tier this zone", "tier recommendation", or the token `tiering` | `offerTiering` |
   | "which offer should sit at rank 1/2/3", "how should I order the slots", "rank allocation", or the token `ranked` | `rankedOfferOptimization` |

   Slash-command arguments with neither `tiering` nor `ranked` → `offerTiering`. A chat
   request that is genuinely ambiguous → ask; do not report on both.

3. **Find the run:**

   `list_analyses({ network_id, status: "succeeded" })`

   Newest first, summary fields only. Match on the row's `analysisType` plus its
   `request.zoneId` / `request.dateStart` / `request.dateEnd`. Page with
   `cursor: <_id of the last row>` while `next_cursor` is present, and stop paging once
   rows predate the window the user asked about.

   - **Exact match** → use it.
   - **Same zone and type, different window** → do not silently substitute it. Name its
     actual range and ask whether to report on that instead.
   - **Nothing for this zone** → tell the user there is no analysis to report on and
     that one has to be started from the Lincx UI. Do not offer to run it yourself.

4. **Read it.** `get_analysis({ network_id, id })`. A `succeeded` row from step 3 is
   already terminal, so no polling. If you were handed an id directly and it comes back
   `queued`/`running`, stop — that document has no `input` and no `output` at all. Hand
   the id back and offer to check again in a minute rather than looping.

5. **Parse.** The tool returns a one-line header, a blank line, then compact JSON.
   Parse everything after the first blank line. Then decide which shape you have (see
   *What the payload contains*): `output.json.segments` present → segmented; otherwise
   `output.json.mode` is `'B'` (tiers) or `'A'` (rank slots).

   **The mode the engine ran can differ from the one requested.** An `offerTiering`
   request whose window carried no named tiers runs as `rankedOfferOptimization`:
   `input.effectiveMode` (or a segment's `effectiveMode`) is `'rankedOfferOptimization'`
   and `input.modeSelectionReason` says why. Render what actually ran, and say in the
   headline that the zone had no configured tiers in the window.

6. **Write the report** per `references/output-template.md`.

   On a `noLLM` run (`request.noLLM: true`) the engine's narrative fields come back
   empty by design — that is the case this skill is built for. On a run with `noLLM`
   false, the server's own narrative is already there; report the numbers and say the
   narrative is the server's, rather than writing a second one over it.

## What the payload contains

**Mode B** — `offerTiering` over the tiers configured on the zone's creatives
(`output.json.mode: 'B'`). `output.json` is an envelope:
- top level — `tieringState`, `confidence`, `rpzlRisk`, `rpzlConcentration`, `notes`,
  `disclosures`, `nonMonetizingCreatives`, `defaultTierCreatives`
- `payload.structural_context` — zone, date range, `dataset_confidence`,
  `overall_zone_health`, `rpzl_trend_summary`
- `payload.tier_grouping` — `recommended_tier_count`, the active tiers, `tier_rationale`
- `payload.tier_tables` — keyed `premium` / `standard` / `starter`, each row
  `{ rank, adGroupId, adId, creativeId, tier_label, configuredTierNow, localTier, ctr, cpm, impressions, days_at_rank, era_history? }`
- `payload.risk_flags` — `RPZL_THIN_PREMIUM`, `DATASET_LOW_CONFIDENCE`,
  `RPZL_CONCENTRATION`, `RANK_TIER_MISMATCH`
- `payload.tiers` (earned bands `tier1` / `tier2A` / `tier2B` / `tier3`), `payload.scores`,
  `payload.localTier`, `payload.movementCandidates`

`input.tieringContext` — the scoring detail behind it: per-creative `tierScore`,
`revenueShare`, `isStable`, `assignedTier`, slot metrics, `localTiers` +
`localTierDiagnostics`, `rankDistribution`, `datasetConfidence`.

**Mode A** — `rankedOfferOptimization`, or the `offerTiering` fallback above
(`output.json.mode: 'A'`). There are no tier tables. The envelope carries `allocation`
(one monetizing creative per rank: `rank`, `creativeId`, `adGroupId`, `adId`,
`cpmSignal`, `cpmIndex`, `daysAtRank`, `standing`), `bands`, `configRecommendation`
(creativeId → `premium` / `standard` / `starter` — the proposed effective tier on this
zone, not a field edit; `creative-editor` picks `groupOffer` vs a `groupOverrides` entry), `recommendedTierCount`, and `payload` with `structural_context`,
`tier_grouping` (tiers keyed by `tier_label`), `rank_allocation` (one row per slot with
`status`, `tier`, `creative`), `unassigned`, `non_monetizing_diagnostics`,
`offer_ranking_metrics` and `risk_flags` (`RPZL_THIN_PREMIUM`, `RPZL_CONCENTRATION`,
`DATASET_LOW_CONFIDENCE`, `PREMIUM_NO_CONFIRMED_ANCHOR`, `MULTIPLE_OFFERS_IN_RANK`,
`DUPLICATE_OFFER`, `UNFILLED_SLOT`, `UNOBSERVED_SLOT`, `STRUCTURAL_MISCLASSIFICATION`).
Render slot by slot rather than tier by tier, and quote each tier by its `tier_label`.
`input.rankedOfferOptimizationContext` holds the scoring detail.

**Segmented zone** — `output.json` is `{ segments: [...] }`, one entry per segment:
`segmentId`, `name`, `report_only: true|false`, `status`, `effectiveMode`, plus that segment's Mode A
or Mode B envelope. `input.sections[]` holds each segment's input. Report each segment
on its own; a segment with `report_only: true` carries `zone_metrics` and `creatives` only, so show
its metrics and say it has no recommendation (its `report_only_reason: …` says why).

### The empty fields are empty on purpose

On a `noLLM` run — the default — a Mode B `output.json.payload` ships with:

- `tier_grouping.tier_rationale`: `""`
- every `tier_tables` row's `justification`: `{}` and `confidence`: `""`
- `improvement_guidance.{creative_updates,funnel_validation,testing_recommendations}`: `[]`
- `next_actions`: `[]`

**These are not missing data and you must never report them as such.** They are the
slots you fill. Writing them is your job in this skill.

## Network

Every MCP business tool requires `network_id`. There is no active network, and `auth_status` does not tell you which one to use.

- **Take it from the conversation.** Use the network the user named, or the one already used earlier in this conversation. Map a name to its ID with `network_list`.
- **None in the conversation yet:** show `network_list` and ask. Never guess, and never default to the first one.
- **Keep it** until the user explicitly asks to switch to another network. Never switch on your own, not even after an error.
- **Name it in the answer** (`network <network_id>`), so a wrong network is visible.

## Guardrails

- Pass `network_id` on every call (see Network) and name it in the report footer.
- Never re-cluster, re-rank, or "correct" a tier assignment from the raw metrics. If a
  row looks misfiled, that is a finding to report (usually a `RANK_TIER_MISMATCH` flag),
  not a number to change.
- If the response carries an `omitted` array, some input sections were shed for size;
  say so in the footer. If it carries `complete: false`, only the verdict survived —
  suggest a shorter date range for the input breakdown.
- On `"Error: Not authenticated…"` surface it and ask the user to run `auth_login`; do
  not retry, do not run it for them.
- If `list_analyses` / `get_analysis` are not available at all, the connected MCP server
  predates lincx-mcp#214 and still shows them to its internal users only.
- On a **403 / Forbidden** from `list_analyses` / `get_analysis`: analysis access is
  gated by a separate email allowlist upstream, independent of network permissions. Say
  that plainly rather than sending the user to check their network.
- On `status: "failed"`, report `error.name` and `error.message` verbatim. Common ones:
  `NotFoundError` (no event data for that zone/range), `ValidationError` (data quality
  gate), `TokenLimitExceededError` (only on non-`noLLM` runs). Older MCP servers return a
  failed job as `Error: Unprocessable request (422 — the API rejected the parameters) —
  {…}`: from `get_analysis` that is a failed job, not bad arguments. Report the `message`
  in the JSON after the dash, and do not retry with other arguments.
