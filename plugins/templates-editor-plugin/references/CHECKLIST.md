# Lincx Ad Template Generation Checklist

A deterministic checklist an AI (or human) must follow when generating a new Lincx ad template + stylesheet. Every item is a MUST unless marked OPTIONAL. Work top-down; do not skip steps.

---

## 0. Before writing anything

- [ ] Confirm the **template type** (one of): `listicle`, `sticky-offer-bar`, `product-card`, `ads-box`, `best-overall-product`, `featured-vs-all`, `simple-cta`, or hybrid. If unclear, ask the user.
- [ ] **Load the CAG (`creativeAssetGroup`) for this template** via `get_creative_asset_group(id=…)` and cache the schema. The CAG fields are the **only** fields available — use them verbatim, use nothing else. Field names vary per template; do **not** copy field names from other templates or from the examples under `patterns/`. See §6.
- [ ] Confirm the **client/network** (e.g. Affiliati, Centerfield, Refinance.com) so the visual language matches.
- [ ] Confirm **media type**: image-only, video-only, or both (affects lazy-load JS).
- [ ] Confirm whether the template needs a **footer with legal disclaimer** (listicles: yes; sticky bars/cards: usually no).

---

## 1. File structure

- [ ] Produce exactly two files: `template.html` and `styles.css`.
- [ ] No external JS files. No build step. No React/Vue/Tailwind.
- [ ] All JS lives inline at the bottom of `template.html` (inside `<script>` tags).
- [ ] CSS is one file, no `@import` except Google Fonts at the top.

---

## 2. Required template.html skeleton

Every template MUST have this shape:

```mustache
<div class="lincx-{type}-wrapper">       {{! scoped root, prefix with lincx- }}
  <div class="lincx-{type}-container">   {{! optional inner container }}
    {{#ads}}
    <div class="{component-class}" id="{{ adId }}" data-group="{{ groupOffer }}">
      {{! ... ad content ... }}
    </div>
    {{/ads}}
  </div>
  <script>
    {{! inline JS }}
  </script>
</div>
```

- [ ] Root element has a `lincx-` prefixed class.
- [ ] `{{#ads}}...{{/ads}}` wraps every per-ad block.
- [ ] Root ad element has `id="{{ adId }}"`.
- [ ] If ordering matters, root ad element has `data-group="{{ groupOffer }}"`.

---

## 3. Mustache variable conventions

- [ ] Use `{{{ triple-brace }}}` for any field the CAG marks as HTML-bearing (typical examples: `offer_headline`, `offer_text`, `cta_text`, `listicle_headline`, `cta_subtext`, `offer_disclaimer`, `promo` — but verify against the CAG for *your* template).
- [ ] Use `{{ double-brace }}` for URLs, IDs, alt text, and plain data (typical examples: `href`, `src`, `image`, `adId`, `author_name`, `src_author`, `rating_score`, `rating_stars`).
- [ ] For array-typed fields, use `{{#field_name}}…{{/field_name}}` with `{{.}}` for the current value. `{{_index}}` is the **ad's** 0-based position, inside these loops too: there is no token for the item's own position.
- [ ] **Never rename fields from the CAG.** Whatever name the CAG uses, use exactly that in the template. If the CAG has a legacy typo (e.g. the `listical_headline` typo in one older CAG), keep the typo for that template — do NOT "correct" it. Do NOT propagate a legacy typo into a different CAG's template either.
- [ ] **Never use a field the CAG doesn't expose.** If the brief needs a field that isn't in the CAG, stop and coordinate a CAG update first.

---

## 4. CTA tracking attributes (mandatory on every outbound link)

Every `<a href="...">` that leads to a sponsor MUST have:

- [ ] `href="{{href}}"` (or `{{.}}` inside a `cta_list` loop, later overridden by JS split)
- [ ] `target="_blank"`
- [ ] `data-lincx-cta` (presence marker — no value needed)
- [ ] `data-lincx-cta-name="{semantic-name}"` — one of: `headline`, `image`, `video`, `cta`, `cta_list`, `main`, `visit-site`, `cta position {n}` (for list items)
- [ ] `data-lincx-cta-position="{position}"` — usually mirrors name, or adds index for list items
- [ ] OPTIONAL: `data-disclaimer="{{ offer_disclaimer }}"` when the CTA has a legal disclaimer

---

## 5. Conditional display (the `data-content` / `data-show` pattern)

This is Lincx's way of hiding empty Mustache fields at render time.

- [ ] Add `data-content="{{ field }}"` to any element that should disappear when its field is empty.
- [ ] For array fields, concatenate inside the attribute: `data-content="{{#cta_list}}{{.}}{{/cta_list}}"`.
- [ ] Pair with the universal CSS rule (include in every stylesheet):

```css
[data-content=''] { display: none; }
[data-show]:not([data-show='']) { display: none; }
```

- [ ] Use `data-show="{{ field }}"` for inverse logic (show only when field is empty — used for fallback images).

---

## 6. Template fields come from the CAG — not from any universal catalog

**There is no universal field catalog.** Every template is bound to its own `creativeAssetGroup` (CAG), and the CAG defines which fields exist for *that* template. Two templates of the same visual type (e.g. two listicles) routinely have different field names, different field types, and different optional/required distinctions. There is no "standard listicle schema."

Consequences:

- [ ] Before writing or editing, call `get_creative_asset_group(id=…)` for this template's CAG and use **only** the fields it returns.
- [ ] Do **not** guess field names from prior templates, from the `patterns/example-*` directory, or from the illustrative list below. A field that exists in one template does NOT imply it exists in another.
- [ ] If the brief mentions data the CAG doesn't expose, stop and coordinate a CAG update before writing the template. Don't invent fields.
- [ ] Preserve whatever casing and spelling the CAG uses — including historical typos (e.g. `listical_headline` in one legacy CAG). Never "correct" a field name locally.

### Common fields seen across the existing library (illustrative only)

Use this list to get a sense of the *kinds* of fields that appear and their *typical* types / purposes. It is **not** a contract for any specific template — always check that template's CAG.

| Field (as commonly named) | Typical type | Typical use |
|---|---|---|
| `adId` | string | Per-ad root `id` |
| `href` | URL | Primary click-through |
| `offer_headline` | HTML | Headline copy |
| `offer_text` | HTML | Body copy |
| `cta_text` | HTML | Button label |
| `cta_ref_text` | HTML | Small text under CTA |
| `cta_subtext` | HTML | Footer-ish small text |
| `cta_list` | array of pipe-delimited strings or plain strings | Multi-CTA |
| `offer_disclaimer` | HTML | Legal disclaimer |
| `listicle_headline` | HTML | Section / card heading |
| `author_name` | string | Byline |
| `src_author` | URL | Author avatar |
| `src` | URL | Main image |
| `videoSrc` | URL | Main video |
| `image` / `imageURL` | URL | Main image (alternate names, per CAG) |
| `bullet_points_text` | array of strings | Feature bullets |
| `groupOffer` | string | Ordering key (typical values: `'high'`, `'default'`) |
| `promo` | HTML | Promo / discount text |
| `rating_score` | number (0–10) | Rating number |
| `rating_stars` | number (0–5) | Star count |
| `banner` | boolean | Banner variant flag |

Any of these may be **absent**, **renamed**, or have **different types** in the CAG you're working against. Always verify.

---

## 7. CSS conventions (mandatory)

- [ ] Start file with Google Fonts `@import` (Roboto / Inter / Faustina / Poppins as needed).
- [ ] Universal reset:

```css
*, *::after, *::before {
  box-sizing: border-box;
  padding: 0;
  margin: 0;
}
```

- [ ] Use `-webkit-font-smoothing: antialiased` on the root wrapper or body.
- [ ] Mobile-first. Use `@media (min-width: N)` only (never max-width).
- [ ] Canonical breakpoints: **576, 768, 850, 992, 1024, 1200** px.
- [ ] Scope every class with `lincx-` or a unique component prefix (e.g. `best-overall-product-`, `listicle__`). **Never** use generic names like `.card`, `.btn`, `.wrapper` without a prefix.
- [ ] Use BEM (`block__element--modifier`) for component internals (`listicle__thumbnail`, `listicle__author--image`).
- [ ] Include the `[data-content='']` + `[data-show]` rules from §5.
- [ ] CSS custom properties at top of file when the template has a brand palette (`--brand`, `--ink`, `--ring`).

---

## 8. JavaScript conventions

- [ ] Wrap initialization in an IIFE `(() => { ... })()`; a `DOMContentLoaded` check goes inside it, never in place of it.
- [ ] Standard boilerplate: capture the zone's mount once, synchronously, in the IIFE and pass it to every helper (`patterns.md` intro):

```js
;(() => {
  const zone = document.currentScript.parentElement
  if (document.readyState === 'complete' || document.readyState === 'interactive') {
    init(zone)
  } else {
    document.addEventListener('DOMContentLoaded', () => init(zone))
  }
})()
```

- [ ] **Never** use `localStorage`, `sessionStorage`, or cookies — ads run in iframes where this fails.
- [ ] No external libraries except ShareThis (only when explicitly requested).
- [ ] For CTAs in `cta_list`, implement `handleCtaListSplits(zone)`:

```js
function handleCtaListSplits(zone) {
  zone.querySelectorAll('.listicle__list__cta a, .actions .btn').forEach((cta, index) => {
    const parts = (cta.dataset.element || '').split('|')
    cta.textContent = parts[0]
    cta.href = parts[1]
    cta.dataset.lincxCtaName = `cta position ${index + 1}`
    if (parts[2]) cta.style.color = parts[2].trim()
  })
}
```

- [ ] For videos, implement `initVideoPlayback(zone)` with pause/ended listeners to guarantee autoplay.
- [ ] For lazy-load media, use `IntersectionObserver` with `threshold: 0.3` and swap `data-src` → `src`.
- [ ] For GIF/WebP inside `<video>` tags, replace the element with `<img>` at lazy-load time.
- [ ] For listicles with ordering, implement `initGroupOffer(zone)` that searches only within the zone's mount and:
  1. Keeps the first `.listicle` in place
  2. Groups the rest by `data-group`
  3. Reorders by `groupKeys = ['high']` priority
  4. Assigns sequential `data-rank` attributes

---

## 9. Rating rendering (when applicable)

- [ ] Store raw score on a `data-*` attribute (`data-rating-score`, `data-rating-stars`).
- [ ] Label thresholds: `>= 9.0` → EXCELLENT, `>= 7.0` → GOOD, else AVERAGE.
- [ ] Clamp stars to `[0, 5]` and render full/half/empty with Unicode `★`.
- [ ] Half-star logic: `rating % 1 >= 0.5`.

---

## 10. Date rendering (when applicable)

- [ ] Format with `toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: '2-digit' })`.
- [ ] Optionally subtract a few days (1–7) to make dates look "recently published" without being today's date.
- [ ] For month-only placeholders, use a `.dynamic_month` class populated with `new Date().toLocaleString('en-US', { month: 'long' })`.

---

## 11. Footer (listicles and long-form only)

- [ ] Place outside the `{{#ads}}` loop, inside the wrapper.
- [ ] Include advertising disclosure, trademark disclaimer, and (for health offers) health disclaimer.
- [ ] Write Privacy Policy, Terms of Use, and any additional footer site links (other disclaimers, Contact Us, and similar) as relative paths (for example `href="/privacy"` or `href="/terms"`). The browser resolves a relative path against the host of the page the zone is on, so the same template can be used across zones on different sites, and a zone used on multiple sites follows the URL of the page the zone script is on. The path depends on the page the site serves; do not use an absolute URL to one site's domain.
- [ ] Dynamic year: `const yearEl = footer.querySelector('.footer-year')`, then `if (yearEl) yearEl.textContent = new Date().getFullYear()`, where `footer` is this zone's footer (`patterns.md` §14), never an id lookup.
- [ ] Dynamic hostname: `const locEl = footer.querySelector('.footer-location')`, then `if (locEl) locEl.textContent = window.location.hostname`.
- [ ] Guard with `if (element)` checks — do not assume the element exists.

---

## 12. Accessibility baseline

- [ ] Every `<img>` has an `alt` (can be `alt="{{ offer_headline }}"` or `"listicle image"`).
- [ ] Every `<img>` uses `loading="lazy"` when not inside a JS lazy-load block.
- [ ] Videos include `<source>` fallbacks for both `video/mp4` and `video/webm`, plus text fallback.
- [ ] Interactive buttons have `aria-label` when icon-only (e.g. close button on sticky bar).
- [ ] Do not rely on color alone to convey meaning.

---

## 13. Server-rendered (SSR) zones only

Skip this section unless the user says the template will be server-rendered (`lincx-ssr`). There the visitor gets the rendered markup first, and the template's scripts run after the page has loaded. The JS in §8–§11 still works, but whatever it builds is missing or wrong until then, and stays that way with JavaScript off.

- [ ] The markup alone is enough: every offer shows its headline, text, image and a working link before any script runs.
- [ ] No `Label|URL` entries in `cta_list`: the whole entry is the `href` until the JS split runs. Use `{{href}}` with a label field, or ask for separate label and URL fields in the CAG (§3).
- [ ] No `initGroupOffer` or other reorder in a script after the markup: ads would move while the visitor reads. For a tiered zone use the `beforeLoad` hook with `lincxStandardGrouping`; it also moves ads, but before any ad is counted.
- [ ] JS only adds what can appear late: video lazy-load and keep-playing, a sticky bar's close button, a date or footer year. Reserve its space so nothing jumps.
- [ ] Images use a real `src` with native `loading="lazy"`, never `data-src`, and have `width`/`height` or a CSS `aspect-ratio`.
- [ ] One root element holds everything. With a second one beside it, only the ads block is kept.
- [ ] Scripts are plain `<script>` or `<script src="…">` with no other attribute, and come after any `beforeLoad` hook.
- [ ] Only CAG fields, as in §3. Server-side fields such as `ctas`, `ratingLabel` or `page.year` are not available to live templates and render empty.
- [ ] Verify with JavaScript disabled: every offer shows with its text, and every link goes to the right URL.

---

## 14. Final review before handing off

- [ ] **Every `{{...}}` token in the template is a field the CAG actually defines.** No phantom fields. No fields copied from a different template's CAG.
- [ ] Every field the template uses matches the CAG's spelling and casing exactly.
- [ ] All `{{...}}` placeholders actually appear somewhere in the template (no dead variables).
- [ ] No `{{...}}` leaks inside `<script>` bodies — Mustache renders server-side, JS sees the output.
- [ ] Every CTA has `data-lincx-cta` + `target="_blank"` + `href`.
- [ ] `data-content=""` pairs with a CSS rule that hides empty fields.
- [ ] Class names are scoped (no collisions with publisher CSS).
- [ ] Mobile-first CSS renders correctly at 360px, 768px, and 1200px widths.
- [ ] No `localStorage`, no external JS (except ShareThis if requested).
- [ ] File lints clean: no unclosed tags, no trailing Mustache sections.
