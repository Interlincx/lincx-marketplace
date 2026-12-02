# Lincx CAG field names — reuse first, then the conventions

Read this before proposing a field name for a creative asset group (CAG): a new CAG, a field added to one, or a field a template or creative needs that its CAG lacks. The API accepts any name matching `^[a-zA-Z0-9_]+$`, so nothing stops a CAG from inventing its own spelling, and every template and creative on that CAG inherits it. These are conventions, not refusals: the tools never block a name for breaking them.

## 1. Reuse a name the network already has

**A template already decides it.** When the field is added so an existing template can render it (a bundled baseline's `cag.json`, or a template already on the CAG), use the exact name the template renders. A different spelling, however conventional, leaves the template's token empty. `restyle.mjs cag-check` fails on that only for a field the template needs: a missing optional field (`missingOptional`, e.g. `videoSrc` on the listicle) still passes, and the other spelling just shows up under `extra`, so the content never renders and nothing says so. Renaming means remapping the template too, which is a custom template, not a field add.

Otherwise:

1. Read the network's CAGs: `list_creative_asset_groups({ network_id, fields: ['fields.properties'] })`, paging until `next_offset` is null. A CAG's field names are the keys of `fields.properties` (each with its type). `fieldsOrder` is only the display order and can leave fields out, so never take the names from it alone.
2. Read the target CAG's own `fields.properties` first (`get_creative_asset_group`): a name it already uses is taken, whatever it means there. If a field elsewhere on the network means the same thing (same content, same type) and its name is free on the target, **use its exact spelling**, even when it breaks the conventions below (`src`, `videoSrc`). Templates and creatives move between CAGs more easily when the names match.
3. Watch for near-duplicates before adding a name: `listicle_headline` next to `listical_headline`, or `bullets`, `bullet_points` and `bullet_points_text` for the same list. Pick the one already in use on the network and name the others in the proposal.
4. **Never rename an existing field.** Templates (`{{field}}`) and creatives (`fields.<name>`) bind by name, and lincx-core refuses any CAG change other than adding fields (a rename, a removal, a type change) while any creative uses the CAG, archived ones included ("CreativeAssetGroup linked to creatives: …"). With no creatives on it the rename goes through, but every template that renders the old name shows that field blank on the creatives made afterwards. The Lincx MCP's CAG update only adds fields. A rename is a migration for the Lincx team, not an edit.

## 2. A name nothing on the network has yet

Only when step 1 finds no field that means the same thing, or its name is taken on the target CAG (then pick a free conventional name and leave the existing field as it is):

- **snake_case, lowercase:** `offer_headline`, not `offerHeadline` or `OfferHeadline`.
- **Role prefix where it helps:** `offer_*` for offer copy (`offer_headline`, `offer_text`, `offer_tag`, `offer_deal`), `cta_*` for the button and its neighbours (`cta_text`, `cta_subtext`, `cta_phone`, `cta_list`).
- **Media named by type:** `image_url`, `video_url`, and a role in front when there are several (`logo_image_url`, `author_image_url`). **Exception: the main image is `src`.** lincx-core's built-in templates (`server/ad-renderer/modes/templates`: native, nativeV2, credit, creditV2, horiz, basic) render the image as `{{ src }}`, and Lincx serves one of them when no template is chosen, so a CAG whose only image is `image_url` shows a blank image there. Other images take `<role>_image_url`, not a bare `src`, which says nothing next to a video field.
- **Lists plural:** `bullets`, `cta_list` (type `array`, `items.type` set).
- **Say what the value is:** `offer_deal` for a price or deal line, `rating_score` for a number, `rating_stars` for a star count.
- **No field for what the ad already carries:** the click URL is the creative's own `url` (templates render it as `{{href}}`), so don't add a CAG field for it. Never use a name Lincx sets on each ad at serve time: a CAG field with that name never reaches the template. They are `adId`, `adGroupId`, `clickId`, `adverseClickId`, `properties`, `zoneId`, `templateId`, `_index` and `href`. The Lincx UI also refuses `forced`, `disallowedPositions` and `groupOffer` (the MCP refuses `groupOffer` too). `ads` is the template's list of ads, so leave it out as well.

## Names seen so far

Not yet a sweep of production networks: the account this was written from reaches only the MCP Sandbox network. Sources: Sandbox CAG `9w2nke` "listicle", the two bundled template baselines' `cag.json` (offer-wall, listicle), and the Mustache tokens the eight production template examples in templates-editor-plugin render (`references/patterns/example-N/template.html`). Count = how many of those 11 sources use the name; `tests/cag-fields.test.mjs` in templates-editor-plugin recounts it.

| Role | Names (count) |
|---|---|
| Offer headline | `offer_headline` (9), `listicle_headline` (3), `headline` (1), `listical_headline` (1, a misspelling) |
| Offer body | `offer_text` (8), `subheadline` (1) |
| Main image | `src` (6), `image` (4), `imageURL` (1) |
| Other images | `src_author` (3), `logoURL` (1) |
| Video | `videoSrc` (4) |
| Bullet list | `bullet_points_text` (2), `bullets` (1), `bullet_points` (1) |
| CTA | `cta_text` (10), `cta_list` (4), `cta_ref_text` (2), `cta_phone` (1), `cta_subtext` (1) |
| Rating | `rating_score` (3), `rating_stars` (3) |
| Other | `banner` (3, boolean), `promo` (3), `author_name` (3), `offer_tag` (1), `offer_deal` (1), `price` (1), `offer_disclaimer` (1) |

`src` is the most common image name today (6, against 4 for `image`), so on a network that already uses it, step 1 keeps it. A network with no image field yet still names its main image `src` (the exception above), not `image_url`.
