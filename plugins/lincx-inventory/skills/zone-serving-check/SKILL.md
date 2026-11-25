---
name: zone-serving-check
description: Use when the user asks which ads actually serve in a Lincx zone, why an offer is or isn't showing, or wants to reconcile serving against targeting — anything that calls explain_serve or get_zone_ads.
argument-hint: "[zoneId] [adGroupId] [geoState] [geoPostal]"
---

# Lincx — Zone serving check

Answer: "For zone Z, which offers would actually serve, **for which visits**,
and if offer X is absent, why." Backed by `explain_serve` (config) and
`get_zone_ads` with `debug: true` (the candidate pool).

The single most important fact: **the debug candidate pool is the result of one
hypothetical ad request.** It is not the zone's roster. It is conditioned on the
state you send, on the server's clock, on having no device, and on per-group
limits. An offer missing from one call is not evidence of anything until you know
that request could have passed the offer's rules.

## Network

Every MCP business tool requires `network_id`. There is no active network, and `auth_status` does not tell you which one to use.

- **Take it from the conversation.** Use the network the user named, or the one already used earlier in this conversation. Map a name to its ID with `network_list`.
- **None in the conversation yet:** show `network_list` and ask. Never guess, and never default to the first one.
- **Keep it** until the user explicitly asks to switch to another network. Never switch on your own, not even after an error.
- **Name it in the answer** (`network <network_id>`), so a wrong network is visible.

## Inputs
- `network_id` — required, see Network above.
- `zoneId` — required. In slash-command arguments, a token matching `^[a-z0-9]{6}$` is the zoneId and a second such token is the `adGroupId`. In a chat request, take each by its meaning ("in zone abc123", "ad group def456"), never by position: in "which offers serve in abc123?" the zone is `abc123`, not `offers`. Once the zone is resolved, remember it: `node ${CLAUDE_PLUGIN_ROOT}/scripts/session-state.mjs set <zoneId>`. When none is given, reuse the remembered one (`node ${CLAUDE_PLUGIN_ROOT}/scripts/session-state.mjs get`); if that prints nothing, ask.
- `adGroupId` or `adId` — when the question is about one offer.
- Geo — in slash-command arguments `^[A-Z]{2}$` is `geoState`, `^\d{5}$` is `geoPostal`. An uppercase state code is **required** for every debug call, see Rule 1. If no geo is given and an `adGroupId` is, read its `geo[]` and pick an in-list state; otherwise ask.
- `adFeedCount` — ignored on debug; it only bounds a live call.

## Rule 1 — never call debug without an uppercase state code

The debug endpoint replaces any `geoState` that is not an uppercase US state
code — missing, lowercase `tx`, or a name like `Texas` — with `CA`, silently. A
no-geo debug call is a **California** visit, not a visit without geo. Always send
a coherent set with an uppercase state:

```
get_zone_ads({ network_id, zoneId, debug: true,
               geoCountry: "US", geoState: "TX",
               geoPostal: "75201", geoCity: "Dallas" })
```

A ZIP that contradicts its state produces meaningless results.

## Rule 2 — know what a debug call is

`get_zone_ads({ network_id, zoneId, debug: true })` runs the same selection as
real serving, as **one request** with:

- `geoState`: the uppercase code you sent (Rule 1).
- **No `device` or `deviceOs`.** A group whitelisting a device (`params.device`,
  legacy `devices`, `params.deviceOs`) never appears; one blacklisting a device
  (e.g. never on mobile) appears anyway. Even a whitelist naming all seven
  devices, which `explain_serve` treats as no rule, fails here. Debug cannot test
  device targeting — read `explain_serve`'s `conditions[]` for that.
- The server's current UTC hour for every `dateTime*` key — the tool cannot send a
  timestamp, so `dateTimeVisitor` equals `dateTimeUTC` here, unlike a real visitor
  whose browser sends local time.
- No visitor, so frequency caps are skipped.

The pool holds up to 1000 ads; Rule 5 says what else can cap it.

Each entry is one ad per ad group, with `score`, `cpm`, `impressions` and its ad
group as `name:id`; the response adds `impressionsTotal` and `maxCPM`. It does
not say which template or segment was picked. The segment draw is random, and so
is the pick among an ad group's equally scored ads, so repeat a call before
reading anything into a single absence. Debug also requires the caller to be a
member or owner of the zone's network; otherwise it answers `ACCESS DENIED`.

**The live call** (`debug` omitted) is a desktop visit with a fresh visitor. It
returns only the winners, with no scores. Use it only to confirm what a desktop
visitor actually receives, or which segment and template were picked; what it
sends and returns is in [fields.md](fields.md).

## Rule 3 — pick the geo deliberately

Pick it from the offer's own rules (`conditions[]` from `explain_serve`, or its
`geo[]`): choose a ZIP inside them. If you are comparing two groups, pick a state
that separates them — that is what turns a guess into a proof. Run at least two
geos before drawing any conclusion; a single geo cannot distinguish "filtered"
from "absent".

## Flow — "why is offer X not serving in zone Z"

Work in this order and stop as soon as one step explains it.

1. **`explain_serve({ network_id, zoneId, adGroupId })`** (or `adId` for one ad)
   — the config verdict. The result is a one-line header, a blank line, then
   JSON. **Branch on `verdict`, never on `eligible`**: `eligible` is `false` for
   both `conditional` and `excluded`, and a conditional row has an empty
   `reasons[]`.
   - **One line, no JSON** — the zone itself serves nothing: it is archived, its
     channel is missing, or it has segments on, no segments, and fails its own
     lists. That line is the answer for every ad group; stop.
   - **`excluded`** — config keeps it out of every visit that leaves the zone's
     defaults alone. The answer is `reasons[]` plus `paramBlocks[]` (which rule,
     the zone's `actual` value). A block with `overridable: true` sits on a zone
     default: a visit overriding that key (tag `data-*` attribute, `lincx-` /
     `adverse-` / `tgt-` page param, or a page-URL-mapped key) would let it
     through — say so. `contradiction: <key>` means its rules on that key never
     hold on one visit (`contradictionOverridable: true`: only the segment pick
     causes it). Stop.
   - **`conditional`** — it serves on some visits only, and `conditions[]` says
     which. `op: 'requires'`: the visit's `key` must hold one of `values`.
     `op: 'excludes'`: every visit except those. All conditions must hold
     together; `valuesTotal > values.length` means the list was cut. A
     `source: 'segment'` condition holds on visits that land on a `candidates[]`
     entry with `passes: true` (`segmentId: null` is the zone itself; each
     candidate also names its `segmentName` and `templateId`). Name the visits it
     serves on, then check whether a debug call (Rule 2) can meet them before
     step 5.
   - **`eligible`** — the group's config is fine; the cause is runtime, or the
     ads' own rules — continue. Eligible covers the group's rules only; each ad
     is judged on its own, so a group whose ads are all geo-only stays eligible.
     Check the ads with `explain_serve` per `adId` (its conditions and whether it
     is live), or the group's `offers.live` / `offers.ads[]` in
     `get_zone_eligible_ad_groups` (Rule 4). If `matchedKeys[]` has an entry with
     `source: 'zone-default'` or `'segment'`, it holds only while the visit leaves
     that key alone — say so.

   With `adId`, with a **NOTE** in the header, or when you need to say what a
   real visit carries (device, geo, clock), read [fields.md](fields.md) first: it
   says which fields are the ad's, how `live` reads when a lookup fails, and how
   to report a zone that serves only some visits.
2. **`get_ad_group({ network_id, id, include: ["parents"] })`** — read, in this
   order:
   - `enabled` and `archived`, and the parent campaign's `enabled` and
     `dateStart` / `dateEnd` (`dateEnd` inclusive, in UTC)
   - `geo[]` — is your test geo in it?
   - dayparting — `params.dateTimeVisitor` or
     `params.dateTimeUS/Eastern|Central|Mountain|Pacific`, plus legacy
     `params.dateTimeUTC`, which old groups can still carry next to a newer key.
     A list of all 168 day-hours is no dayparting.
   - `exceptParams` — especially `zoneId-position`, which blacklists specific
     slots
   - `impressionLimit`, `clickLimit`, `freqCappingQty`, `freqCappingDays`
3. **Check the daypart against the clock.** Tokens are `<day><hour>`, lowercase,
   no zero-pad: `thu16` is Thursday 16:00. Get the current token in the key's
   zone, e.g. `date -u '+%a%-H' | tr 'A-Z' 'a-z'` for `dateTimeUTC`,
   `TZ=America/New_York date '+%a%-H' | tr 'A-Z' 'a-z'` for `dateTimeUS/Eastern`.
   `dateTimeVisitor` is each visitor's own clock; on a `get_zone_ads` call (debug
   or live) it is the UTC token.
4. **Rule out the runtime filters** an eligible group still faces. `live` from
   step 1 already covers ad `enabled` / `archived` and a resolving creative; check
   those by hand only if it reads unknown. The rest: frequency caps (real repeat
   visitors only — they never apply to a `get_zone_ads` call, Rule 2); daily / weekly /
   monthly / date-range impression, click and action limits on the group and the
   ad; `keyValueLimits` caps; `testCreatives` / `minTrafficAllocation` narrowing
   the group to one ad; forced ad groups / positions on the zone or segment. Only
   one ad per ad group serves on a visit.
5. **Re-run `get_zone_ads` with `debug: true` and an in-list uppercase state** —
   only when the offer's conditions are ones a debug call can meet (Rule 2: no
   device rule it needs, the current UTC hour). If the offer appears in the pool,
   there is no defect — report the actual constraint. If it needs a device or OS,
   or another hour, debug cannot test it; say so and go to step 6.
6. **`get_zone_report({ network_id, id: zoneId, startDate, endDate })`** — ground
   truth. If the offer shows impressions and revenue, it demonstrably serves, and
   any remaining absence is a question about your request parameters, not about
   the offer.

## Rule 4 — do not reconcile debug against the targeting inventory

`get_zone_targeting_inventory` answers "what is config-reachable" — it applies no
geo, no clock, no limits. Debug answers "what survives one request now."
**These counts are not supposed to match.** A live group absent from a single
debug call is the expected behaviour of geo, device and daypart filters doing
their job.

Never report a count delta between the two tools as a finding. If you want to
reconcile, do it per-offer through the flow above.

Its `fully_live` also ignores a group's rules beyond `zoneId` (and a CAG
mismatch), and counts an ad that serves only some visits (e.g. geo-only) as live,
so its live count can exceed `get_zone_eligible_ad_groups`'
`directlyTargetedLive` on the same zone, by design. The gap is the targeted
groups reading `fully_live: true` that tool reports as `excluded` or
`conditional`, plus those in `directlyTargetedLiveOnConditionalAds` — eligible
groups whose live ads all depend on the visit (e.g. every ad geo-only).

To list those groups (`filter`), or to read a row's `offers.ads[]` or a stub row
(`complete: false`), see [fields.md](fields.md).

Eligible is not serving either: step 4's runtime filters still apply.

## Rule 5 — do not infer a cap from the count

The debug pool runs to 1000, and its size moves with targeting. On a segments-on
zone it is capped instead by the `adFeedCount` of whichever candidate is picked —
the segment's own, or the zone's own when the zone itself is picked — and 1000
when it has none; check those before reading an absence, the offer may just have
been cut. A tiering-enabled template returns every ad regardless. Otherwise a
round number is not a cap: test by varying geo and comparing membership, not
length.

## Rule 6 — the debug array is not a clean ranking

Entries are broadly score-descending, but ads are placed by slot: forced
positions and the positional exclusions `exceptParams.position`,
`zoneId-position` and `templateId-position` move them (matched as globs; a key
set on the ad group overrides the same key on its ads). Sort by `score` yourself
before presenting a ranking; never read the array top-down and call element 0
the winner. The live call has no scores, so its order is slot order only.

## Reporting

State the network, and for every `get_zone_ads` call whether it was debug or
live, the geo, the device it ran as (none on debug, `desktop` / `other` on live)
and the UTC token — a serving result without its inputs is unreproducible. When
an offer is absent, name the specific constraint (`geo[] excludes OH`,
`dateTimeVisitor excludes thu09`, `params.device requires mobile`) rather than
"missing". Distinguish verified from inferred: if you did not re-run under a
passing condition, say the explanation is unconfirmed.

For the worked example this procedure was derived from, see
[reference.md](reference.md).

## Guardrails
- Pass `network_id` on every call (see Network). A wrong network yields empty or
  foreign results, so state the one you used.
- On `"Error: Not authenticated…"` surface it and ask the user to re-authenticate;
  do not retry. On `"Error: Resource not found…"` the zone or ad group ID is wrong
  — do not invent one — unless it came from `get_zone_ads` on a zone with
  `zone.unservedShare`, where it can be a visit in that share (Flow step 1). On `"Error: Forbidden…"` the user can't see that resource on the network you used: say which `network_id` you called with and ask whether they meant another network. Do not switch on your own.
- `get_zone_ads` is a read against the live serving path. It is safe to repeat,
  but always send an uppercase state code with debug (Rule 1), in a coherent geo
  set.

## Out of scope
Free radicals, CAG-level leakage, and untargeted groups only a zone default keeps
out (`excludedByDefault`) — use `get_zone_eligible_ad_groups`. Its buckets
describe scoping; each row's `verdict` says whether it serves. Its summary counts
are eligible-only, with conditional rows counted apart (`…Conditional`), so
`freeRadicals` = `freeRadicalHosts + freeRadicalHostsConditional`.
Historical performance — use `report_query` or `get_zone_report`.
