# Robot interface branding

Owner supplied the ONESA banner and orbit mark on 2026-10-10. Original image bytes
are preserved independently in this repository:

- `onesa-ai-robot-frontend/public/social/onesa-banner.png`: website/link preview,
  PNG, 1536 × 1024; use Open Graph and Twitter `summary_large_image` metadata.
- `onesa-ai-robot-frontend/public/brand/onesa-orbit.png`: original approved PNG,
  972 × 882, preserved as artwork/provenance. The original screenshot includes the cursor.
- `onesa-ai-robot-frontend/public/brand/sources.json`: dimensions and SHA-256 provenance.

The public product and authenticated software simulator are implemented. The
October 13 production baseline is recorded in the root CHANGELOG and restricted
deployment receipts. The current public root uses an original static synthetic-joint
SVG with descriptive text and no private telemetry. This illustration makes no
physical robot achievement claim. Its source is in `public/index.html`.

## Shared foundation and Robot identity — 2026-10-14

Both product and `/console` consume shared Onesa design artifact `1.0.0`, pinned by
`design-system.consumer.json`. A teal product accent identifies Robot; safety statuses
use shared semantic roles and explicit text. The operator shell has protected,
simulation and runtime-sourced deployment labels, stable units and observation times.
Browser titles identify Onesa Robot independently of color.

The current source adopts the Company-owned applications artifact `1.0.1` with the
product name **Onesa Robot**. Its navigation labels, public and console titles,
development-privacy copy and SVG accessibility title use that same name. The owner
icon generator's bounded `--titles-only` mode preserves the original mark, geometry,
colors and every raster/ICO byte; the regenerated SVG and provenance hashes are
deliberately copied and pinned here. Existing technical directory and resource names
remain compatible. This source adoption requires its own hosted release acceptance.

Appearance follows CSS `prefers-color-scheme`, with readable light fallback, dark
roles, native controls, forced colors, reduced motion and print mappings. The previous
visitor-clock schedule and old stored/selector behavior are superseded. No script,
timer or appearance preference is retained. Shared artifact updates require deliberate
verified adoption and each consumer's independent release.

The optimized product-icon family uses the common O traced from the approved source
geometry, with a circular teal Robot frame. Company, AI and Docs use related distinct
frames. This is an authorized technical derivative, without asserting a new official
or registered mark. The original artwork bytes remain unchanged. Versioned provenance
and exact hashes are in `public/brand/icons/v1/sources.json` and both independent
consumer manifests; the frontend build verifies every asset before publication.

Both product and console declare a standalone SVG, a real ICO with 16/32/64 frames,
and a 180px Apple touch icon. PNG exports at 16/32/64 remain available for inspection.
Local source checks verify actual formats, dimensions, metadata, safe SVG contents
and hashes; hosted browser checks verify actual asset requests, MIME and bytes.
Native browser-tab light/dark legibility requires actual chrome captures in the
restricted evidence register. A headless page screenshot does not attest browser chrome.
The current production source 1638108 predates this icon followup and uses the original
PNG; do not claim that new source assets or local checks are already deployed.

## Onesa product lockup — 2026-12-11

The owner adopted one lockup for every Onesa product: the product's existing mark,
then `onesa` in lowercase at weight 800, then the product name in small lowercase
on the same baseline. Robot reads `[Robot mark] onesa robot` and has one accessible
name, "Onesa Robot"; its visible parts are hidden from assistive technology.

- Web: `onesa-ai-robot-frontend/scripts/brand-lockup.mjs` is the only definition.
  Every page header starts with it, and the build fails otherwise. Styles are the
  `.onesa-lockup` rules in `public/theme.css`. The mark is the pinned
  `brand/icons/v1/onesa-robot.svg` at about 0.62 of the wordmark size; `robot` is
  0.42 of it, in Robot teal `#0f766e` on light (5.5:1) and `#a7f3e6` on dark
  (14:1). The wordmark shrinks with the viewport (`min(2rem, 11vw)`) so it stays on
  one line at 320 pixels and with 200% text.
- Mobile: `mobile/BrandLockup.jsx` replaces the plain title. Its mark is a
  byte-identical copy of `onesa-robot-64.png`, checked by `mobile/brand.test.mjs`.
- Favicons, app icons, bundle IDs, app names and manifests are unchanged. The Auth0
  Universal Login header is out of scope: the Free plan cannot change its template.

## Visual-first product page — 2026-12-11

The owner asked for less text and more visuals across the portfolio. The public
page uses only our own visuals: the original Pump P-101 illustration, simple
original line icons drawn inline (no icon library is shipped), and a real
operator-console report screenshot captured from the isolated local synthetic
simulator (`public/images/inspection-report-*.webp`, provenance in
`inspection-report.provenance.json`). Recapture the screenshot when the report's
appearance changes. Headlines stay at 2–6 words without place or nationality
framing. Longer honesty text stays verbatim behind "Learn more" disclosures.

## Opening view and typeface — 2026-12-24

Robot opens with one picture, one headline and one action on web and mobile. This
replaces the Pump P-101 line drawing as the first view.

- **Artwork (since 2027-01-01):** `public/opening/robot-*.webp` and
  `mobile/assets/opening.jpg` show a two-legged robot reading a pump gauge. They are
  AI-generated for Onesa. They look like photographs, but show no real place, robot or
  physical Onesa product, so the alt text starts with "Illustration:". The mobile file is
  the upright picture on Robot's ink, moved down and faded at both ends, so the robot
  stands between the logo and the headline. Provenance is in
  `public/opening/robot.provenance.json`. The page keeps "Under development" and
  "Software simulation only. No physical robot is connected." in the first view.
- **Replacing the artwork:** use new file names, because browsers keep the old picture.
  Update `public/index.html`, `public/console.html`, the file list in `server.mjs`, the
  provenance hashes and the tests. The pictures have bright windows at the top and no
  fade of their own; the shades in `public/theme.css` keep the text readable. Measure
  the contrast again with every new picture.
- **Shared component:** `public/opening.css` and `mobile/Opening.jsx` are the same
  files every Onesa product ships. Don't edit them here. Robot's colours and layout
  changes live in `public/theme.css` and `mobile/presentation.mjs`.
- **Typeface:** the web uses Onest (SIL Open Font License 1.1), served from
  `public/fonts/` through `--onesa-font-body`. The mobile app keeps the system font.
  `font-src 'self'` is in the policy of both `server.mjs` and `vercel.json`, and
  `tests/proxy.test.mjs` fails if the two policies differ.
- **Colours:** ink `#07191d` with the mint accent `#5eead4` and dark text on it, in
  both appearances. Inner screens keep the shared light and dark roles.
- **Product screenshots:** `public/images/console-workspace-*.webp` and
  `public/images/inspection-report-*.webp` come from the isolated local simulator
  (threshold scenario, synthetic data); the workspace picture shows the console overview
  since 2026-12-26. Recapture both when the console's appearance
  changes and update their provenance files; `scripts/test_system_appearance.mjs`
  checks the hashes.
