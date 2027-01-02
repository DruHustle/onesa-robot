# Engineering changelog

## 2027-01-01 — Printable inspection report and a demo people can find — unreleased

The API, sign-in, approvals, Stop, the watchdog and the JSON export are unchanged.

**Report on paper**
- An open inspection report has a button "Print or save as PDF", in the console and in the
  demo. It prints one clean page: the machine, date and time with the time zone, who
  approved it, each reading with its limits, the findings in plain words and the result.
  A box says that it is a simulation with sample data and that no real machine was
  inspected. A dark console prints the same dark text on white paper.
- The browser's own print command gives the same page while a report is open, and the
  normal page otherwise.
- Only a completed run with every reading inside its limits and no finding says so.
  Interrupted, stopped, expired, failed and running inspections say that there is no
  result. Missing, outdated and wrong-unit readings are named as not checked or not
  confirmed, and a machine sensor value that cannot be relied on is marked.
- Printing holds the page still, which would end supervision. The button therefore waits
  until a run or a humanoid motion has ended.
- A browser inside another app may have no print window. The console then says so and
  names Safari and Chrome.
- Returning to the console after another tab, or after a phone's print screen, finds it as
  it was: the open run, replay position, focus and place on the page. Until now it opened
  the newest run. It still does when no run is open yet, and when the page was left while
  a new plan was being made. A different session still starts with an empty page.

**Replay**
- The replay of a run works as soon as its result is shown. Until now, a slider moved in
  the moment before the next simulator status left the scene at the observed joint until
  it was moved again, and "Play replay" said that a run was still in progress.

**Search engines**
- `/demo` may now be listed, with its own title, description and canonical address. The
  console, the privacy page and the 404 page keep `noindex`.
- `robots.txt` no longer blocks `/console`. A crawler that may not read the page never
  sees its `noindex` and can still list the bare address. `/api/` stays blocked.
- A small `sitemap.xml` names the product page and the demo.

Release: frontend only. Publish the static files and `server.mjs` together, because an
older server does not know `report.js` and the console would not start without it.

## 2027-01-01 — Realistic opening pictures — unreleased

Pictures and their placement only. Headlines, buttons, the demo, the console and the
simulator are unchanged.

- The product page, the console's sign-in page and the phone app's first screen now show
  a two-legged robot at a pump gauge in pictures that look like photographs. They replace
  the computer-graphics robot arm on wheels. The pictures are AI-generated for Onesa and
  show no real robot or place; see `BRANDING.md`.
- On wide screens the picture keeps its shape at the right edge, so the robot is visible
  from head to foot. The page header has its own shade, because the picture has bright
  windows behind the links.
- The files have new names. Publish the frontend files and `server.mjs` together: an older
  server does not know the new names. The phone part needs the next app build.

## 2027-01-01 — First sign-in as a viewer — unreleased

Onesa Identity now gives people with a confirmed email address the viewer role when they
first sign in. Robot is prepared for viewers it does not know.

- Stop is for operators and administrators. It ends everybody's work on the one shared
  simulator, so a viewer's request now gets 403 and changes nothing. For operators and
  administrators Stop still takes effect before any identity network wait, also when the
  following identity check fails.
- The console and the phone app no longer show Stop to viewers. Both show a link to the
  demo and a way to request access. The phone part needs the next app build.
- Additive API field `active` in `/api/v1/status` and `/api/v1/humanoid/state`. Viewers
  receive `active_task` and `active_command` only for their own work; `active` still says
  that something runs, so an ID that is withheld never looks like an idle simulator.
- `/api/v1/edge/audit` is for operators and administrators.
- A person who has not confirmed the email address yet is told so after sign-in, on the
  web and in the phone app. A cancelled sign-in no longer says that access is missing.
- Release order: publish the frontend gateway before the backend. An older gateway
  answers the new `identity=email` outcome with 502.

## 2026-12-26 — Public demo and console overview — unreleased

Sign-in, sessions, roles, approvals, Stop, the watchdog and the API are unchanged, and
nothing here enables physical movement.

**Demo**
- The product page's main button is now "Explore the demo". `/demo` opens the console
  with sample data, without an account, session or cookie. Visitors can plan, approve
  and watch an inspection, read its report, open earlier runs, move the humanoid, and
  use Stop and reset. Changes disappear on reload.
- "Sign in" is in the page's top bar. "Create an Onesa account" stays beside the button.
- The demo is built from the console's own page and modules with a different client file.
  There is no switch at run time, and its content policy refuses the Robot API. See
  `onesa-ai-robot-frontend/README.md`.
- The demo refuses what the simulator refuses: an inspection that starts too far from its
  target, and a plan whose starting position or speed no longer holds at approval.
- `/demo/`, `/console/` and `/privacy/` open the same pages as the addresses without the
  final slash.

**Console**
- A new Overview comes first: the scene, the inspection robot, the current or latest
  inspection with its progress, the humanoid, and how many things need attention. It
  uses observations the console already had, plus one humanoid state read about every
  15 seconds. It sends no command and renews no supervision.
- The Overview keeps naming the waiting or running inspection while an older run is open,
  and its button leads back to it. A cancelled, stopped or expired inspection says so and
  does not count as needing attention; any other ending still does.
- The scene shows the observed joint. It shows an old run only while that run replays, and
  returns to the robot when something moves.
- Opening a run moves keyboard focus to its report, or to the confirmation of a plan that
  waits for approval.
- After approval the page returns to the scene, so the run is in view. "Play replay" does
  the same; before, it did nothing while the scene was off screen.
- At 200% text on a 320-pixel screen, forms no longer reach past the screen edge.

## 2026-12-24 — New first page, console and mobile design — unreleased

Presentation only. Sign-in, sessions, roles, approvals, Stop, the watchdog and the
API are unchanged, and nothing here enables physical movement.

**Web**
- The product page opens with full-width artwork, one headline and one action. It
  now shows the inspection workspace and the report from the console, in light and
  dark and with separate phone captures. See `BRANDING.md`.
- The opening text keeps its contrast over the artwork on tablets, short landscape
  windows and at 200% text, because the shade behind it is sized with the words.
- The console's sign-in page has the artwork beside the form. Every signed-in view
  has a clearer hierarchy, larger text, consistent buttons and cards, and shortcuts
  to all sections, including reference models, humanoid and diagnostics.
- Messages such as "Inspection running" appeared only at the top of the page, out of
  sight while working further down. They now also appear briefly at the bottom.
  Screen readers still hear them once.

**Mobile**
- The app has the opening view, a styled light and dark interface, a task journal
  with readable states and times, and links to account security, privacy and account
  deletion. Stop stays on screen at every scroll position.

**Fixed**
- The replay slider ended just before the last events, so "completed" was never
  reached. The range now rounds up to the slider's step.
- On phones, the report's Result column was cut off. Each reading is now one card.
- `free_gate.py` looks for an exact "Under development" badge on the product page,
  which the page no longer had. The badge is back in that form.
- The Content Security Policy now allows the site's own fonts (`font-src 'self'`).

## 2026-12-12 — Managed sign-in accepts Auth0's userinfo audience — unreleased

Robot refused every real managed sign-in. When Robot requests `openid` together
with its API audience, Auth0 issues the access token's `aud` as an array: the
Robot API plus Auth0's own `/userinfo` endpoint. Robot only accepted a plain
string, so the token exchange succeeded at Auth0 and Robot then refused the
session. On the web this shows as "Sign-in could not be completed"; in the app
it shows as "Sign in to continue." after a full sign-in. Robot's tests only
used string audiences, and no real signed-in session had been exercised before.

The owner's first production sign-in on 2026-12-12 found it:
- Auth0 logged a successful login and code exchange (`s`, `seacft`).
- Robot's mobile exchange then returned 401.
- Portal had already fixed the same problem in its #506 and #507.

Robot now accepts the exact audience string, or exactly the pair of its API
audience and one HTTPS `/userinfo` URL (no query, fragment or credentials). Any
other array is refused, including one that adds another product's API, a
one-item array, or three entries. Product, role, subject, MFA and lifetime
checks are unchanged.

## 2026-12-12 — Managed session renewal — unreleased

Robot sessions ended when the managed access token expired after 5 minutes. That interrupted longer reviews and stopped any run in progress. The owner chose server-side renewal on 2026-12-12.

With `ONESA_IDENTITY_RENEWAL=true`, which is off by default:
- **Sign-in:** Robot requests offline access and keeps the provider's rotating refresh token in server memory only.
- **Renewal:** the next request after the token is within 60 seconds of expiry renews it, one renewal per session at a time. Robot validates each new token pair exactly as at sign-in. The provider re-runs its sign-in rules on every exchange, so a removed grant ends the session within about 5 minutes.
- **Session length:** 15 minutes idle (sliding), capped at 8 hours.
- **Ending a session:** logout, expiry, replacement and refusal revoke the refresh token.
- **Provider outage:** a still-valid token keeps working while renewal is retried. An expired one fails closed with 503 and stops owned work.
- **Administrators and global administrators:** sessions are not renewed. They need MFA from the last 300 seconds, and the provider refuses refreshes that can't carry it, so their sessions keep ending after about 5 minutes. Extending that is a separate owner decision in Identity.

Tests: `tests/test_session_renewal.py`. It uses real signed synthetic tokens and covers:
- rotation;
- one renewal under concurrent requests;
- refused grants;
- an outage before and after expiry;
- the absolute cap;
- revocation on logout and on idle expiry;
- tokens never reaching the browser or the database;
- the switch being off by default.

Auth0 is ready (Identity session, 2026-12-12). The Robot API already allowed offline access. The shared Robot & Drone client now issues rotating refresh tokens: reuse interval 0, 15 minutes idle, 8 hours absolute. A backup and rollback are recorded in Identity's notes. Drone doesn't request offline access, so it is unaffected.

## 2026-12-12 — Sign-in states on web and mobile — unreleased

Found during the owner-requested production and native app checks:

- **Web console:** if the console tab was hidden while the page loaded (for
  example in a background tab), the sign-in settings request was cancelled and
  never retried. Sign in stayed disabled with "Sign-in settings are temporarily
  unavailable" until a manual refresh. The console now asks again when the page
  becomes visible and clears that notice once the settings arrive. A new
  three-browser test (`sign-in-resume.spec.mjs`) holds the request, hides the
  page, then checks that Sign in becomes available without a refresh.
- **Mobile app, signed out:** a first launch without a session no longer shows
  "Sign in to continue." as a red alert. The screen now has the web console's
  heading and line: "Sign in to Robot" and "One Onesa account for every Onesa
  product. Robot checks your access each time you sign in." A session that ends
  while in use still says "Sign in to continue."
- **Mobile app, secure storage:** if the device keychain is unavailable (for
  example while the device is locked), the app shows "Secure storage on this
  device is unavailable. Unlock the device and try again." instead of the native
  exception text.
- **Mobile app, refused sign-in:** when the server refuses the sign-in after the
  browser part has finished, the app says "Sign-in could not be completed.
  Please start again." (the web console's wording) instead of "Sign in to
  continue.", which read as an expired session.
- **Browser tests:** Playwright 1.64.0 → 1.66.0 (`@playwright/test`, `playwright`
  and `playwright-core`), a dev dependency from the npm registry with lockfile
  integrity, Apache-2.0 as before. The 1.64 Firefox build doesn't start on macOS 27.2; the 1.66 build
  (Firefox 162) does, so all three local browsers run again.

The mobile changes ship with the first internal store build. The app still has no
public store release.

## 2026-12-11 — Visual-first product page — released 2026-12-11

Following the owner's portfolio copy rules (2026-12-11: inspiring, not flat;
no place or nationality taglines; less text, more visual), the public product
page leads with visuals and short lines:

- Headlines are 2–6 words, for example "See every reading. Approve every move."
  (was "Inspect with purpose. Keep control explicit.").
- Each section and card has one short line and an original line icon. The longer
  honesty and scope text is kept word for word behind native "Learn more"
  disclosures, so the page stays script-free.
- A real operator-console report screenshot (synthetic threshold scenario, light
  and dark WebP at 1× and 2×, lazy-loaded) shows the product. Its provenance is in
  `public/images/inspection-report.provenance.json`, and the Node proxy serves it
  from its fixed allowlist.
- The "synthetic inspection result" text now quotes the scenario the product
  actually runs (temperature 86 °C against 0–75 °C), not a vibration figure the
  simulator never produces.

The console empty state reads "Your first inspection awaits." These lines are
unchanged: the development and simulation badge, the hero illustration caption,
the privacy page, the 404 message, the company footer and the console workflow
labels. The public-page browser test now checks that main headlines are at most
six words and that the screenshot loads; the proxy test checks its bytes.

Released through #276 → #277 (staging `c31856e`) → #278 (main `4476411`), with
every check green, including the three-browser frontend suite. Frontend only:
the Oracle VM API stays on `711e931`. The Vercel production frontend is CLI
deployment `dpl_9wZTPebkNv22rbizNpuuw6oYaDAW`, built from a clean checkout of
`4476411` and promoted. Its served `index.html`, `theme.css` and report images
match that commit byte for byte; `console.html` differs only by the applications
menu the build fills in. Rollback is to promote `dpl_6RhBjYVYBc8SzJYdja5S2jaF7Aav`
(main `b35f5e4`). Live checks passed in Chromium and WebKit: the public page at
320–1440 pixels in light and dark (axe WCAG 2.2 AA, no overflow, screenshot loads,
headlines at most six words), 200% text reflow, the lockup on every page and the
404 page. Readiness reports simulation-only production with no physical
actuation, and anonymous `/auth/me` returns 401.

## 2026-12-11 — Onesa product lockup — released 2026-12-11

Every Robot page header (product, privacy, 404 and console) and the mobile app now
show the owner's Onesa lockup: the existing Robot mark, `onesa` at weight 800, then
a small lowercase `robot` on the same baseline in Robot teal (5.5:1 light, 14:1
dark). The lockup has one accessible name, "Onesa Robot". The web markup has one
definition, `scripts/brand-lockup.mjs`, which the build enforces on every page; the
mobile app uses `BrandLockup.jsx` with a byte-checked copy of the pinned mark. The
wordmark scales with the viewport so it stays on one line at 320 pixels and with
200% text. `tests/browser/brand-lockup.spec.mjs` checks this in both appearances;
unit tests check the markup and the native mark. Icons, app names, bundle IDs and
the Auth0 Universal Login header are unchanged. Before/after:
`docs/engineering/brand/robot-lockup-2026-12-11.png`.

Released through #273 → #274 (staging `4cfa9be`) → #275 (main `b35f5e4`), with
every check green, including the three-browser frontend suite and the native
Android and iOS builds. Frontend only: the Oracle VM API stays on `711e931`. The
Vercel production frontend is CLI deployment `dpl_6RhBjYVYBc8SzJYdja5S2jaF7Aav`,
built from a clean checkout of `b35f5e4` and promoted; its served `theme.css`,
`inspection.js`, `app.js` and Robot SVG match that commit byte for byte. Rollback
is to promote `dpl_6cRwFg8x6Ue5KuPCcvWrQkpgYLGv` (main `4146170`). Live checks
passed: `/`, `/privacy`, `/console` and the 404 page serve the one lockup and no
old wordmark, and the public pages remain script-free. `brand-lockup.spec.mjs` and
`public-reflow.spec.mjs` pass against production in Chromium and WebKit, light and
dark, at 320 and 1440 pixels and 200% text, with no header axe findings.
Readiness reports simulation-only production with no physical actuation, and
anonymous `/auth/me` returns 401. The mobile header ships with the next store
build, which the owner dispatches.

## 2026-12-10 — Inspection workflow clarity — released 2026-12-11

Unknown paths return a script-free Robot "page not found" page with status 404
from the Node proxy and the Vercel adapter, linking back to the product and the
console. A disabled "Generate inspection plan" button now says why (stale
observation, read-only access, stopped simulator, running simulation, MFA needed
or catalogue loading), and the reset form explains that the simulator starts
stopped and earlier tasks never resume. The approval form shows the 15-second
approval window with a countdown. An interrupted or failed inspection names its
recorded reason in plain language (for example "the 15-second approval window
closed before approval, so nothing ran") instead of asking for a reset. The
readings table adds a Result column that marks readings with findings, metric
names are capitalised, and the run list shows the scenario title, "1 finding"
and the selected run. The console status bar stays visible while scrolling, Sign
out is styled as a secondary action next to Stop, the sign-in card leads with one
Sign in button, and the NVIDIA asset library follows the inspection workflow.
On the public pages the header keeps 44-pixel link targets and hides the
documentation link below 800 pixels so the header no longer wraps. API
contracts, stored data and sign-in are unchanged.

Released from main `4146170` (#269 → #270 → #271, CI green on each, including
the three-browser frontend suite). Frontend only: the Oracle VM API stays on
`711e931`. The Vercel production frontend is CLI deployment
`dpl_6cRwFg8x6Ue5KuPCcvWrQkpgYLGv`, built from a clean checkout of `4146170`
and promoted; its served `inspection.js`, `app.js` and `theme.css` match that
commit byte for byte. Rollback is to promote `dpl_14DnAarpUJQDQp84VyTyLRtx1uwL`
(main `711e931`). Live checks passed: unknown paths return the HTML 404 page;
the public pages, privacy page, 404 page and signed-out console pass axe WCAG 2.2
AA in light and dark at 375 and 1440 pixels in Chromium and WebKit, without
overflow; readiness reports simulation-only with no physical actuation; anonymous
`/auth/me` returns 401. No signed-in production session was exercised.

## 2026-12-09 — Managed sign-in readiness — released 2026-12-09

An Auth0 `access_denied` callback (no Robot grant or an unverified email) now
consumes the bound sign-in transaction and returns `/console?identity=access`,
which explains how to get Robot access instead of offering a retry that repeats
the refusal. Unbound or other provider errors still return the fixed failure
outcome without a token exchange. Viewer accounts no longer see the reset form
or a reset prompt they cannot complete; Stop remains available. When the
five-minute Onesa-bound session ends, the console says so and offers sign-in
instead of a bare "Sign in required" with legacy operator wording. The joint form
and development privacy page describe Onesa account sign-in, the local VM history
store and the Backblaze B2 recovery copies instead of passwords, Turso and Neon.
Dev is reconciled with main's CI runner and mirror fixes.

Released from main `711e931` (#265 → #266 → #267, exact-main CI green). The
Oracle VM production API runs that commit with managed Onesa sign-in enabled
on the existing Robot & Drone client; the Vercel production frontend is a Git
deployment of the same commit. The previous API image is kept for rollback, and
an online database backup was taken first. Live checks passed: health, readiness
(simulation, no physical actuation), identity configuration, cross-origin
refusal, sign-in start, and a browser click-through to Universal Login. No
signed-in session was exercised.

## 2026-11-11 — Bench feedback and operator supervision — unreleased

Add a read-only ROS 2 JointState bench observer and an offline rosbag2 checker.
Both compare feedback with the supplied URDF and report timing and axis coverage.
The 33-axis simulator checks actuator readback before acknowledging a move. A
feedback fault cancels active motion and revokes physical-operation permission.
The console clears stale permission and joint displays and requests a new review
when the administrator permission revision or proposed humanoid plan changes.
The physical drive interface and hardware stop still require commissioning.

## 2026-10-31 — Full-body humanoid reference — unreleased

Recover the 33-axis reference model, whole-frame simulated actuator interface,
coordinated bounded motion, authenticated URDF and operator console. Bind approval
to the exact reviewed plan and session; use a separate command-specific heartbeat
so unrelated console polling cannot sustain unobserved whole-body motion. Stop and
authority loss revoke all axes, including during asynchronous confirmation, stale
telemetry, panel closure and unresolved responses. Preserve fail-closed adapter
errors and replay protection beyond the detailed history window.

Expose only the exact humanoid API routes through the existing gateway and add
real-proxy and real-API browser coverage alongside controlled response-race cases.
The UI locks draft controls while showing a read-only start/target review table.
Physical actuation remains disabled, and no dynamics, balance, independent fingers
or commissioned motor limits are claimed. This is source development, not hosted
acceptance or a production release.

## 2026-10-31 — Input validation review — unreleased

Reject malformed edge boot challenges at the schema boundary before constant-time
identity comparison; invalid telemetry leaves sequence, connection and audit state
unchanged. Treat excessively nested remote-journal JSON as a redacted protocol
failure under the existing stop/recovery rules, without retrying the request.
Regression tests reproduce both prior exceptions and verify controlled rejection.
The generated API contract records the existing server-issued challenge format.
These source fixes do not establish hosted acceptance or physical readiness.

## 2026-10-28 — Repository renamed to onesa-robot

Update canonical GitHub references, workflow owner/repository guards and local
repository-name policy lookup to `DruHustle/onesa-robot`. Keep the existing
component directory names, image/artifact identities, hosting resources and
commissioned runtime paths so this naming change requires no deployment or data
migration. Historical release records retain the names used when they were issued.
This source update does not qualify a new hosted release or migrate external
owner-installed trust records; those must be requalified against the new identity
before the next deployment.

## 2026-10-13 — Remove the unused cloud filesystem-path setting

Use the actual existing native Python staging service in the Free-only reference. Turso keeps sessions process-local and stores task history remotely, so no cloud filesystem path or disk declaration is needed. Remove the erroneous libsql value from the unused staging path key, preserve credentials/history and require the path only for filesystem storage modes.

## 2026-10-12 — Staging journal handoff and approved company contacts

Stop the existing synthetic simulation and expire only its observed Turso lease before rolling deployment, preserving operator credentials and history. Reject production, foreign resources and untrusted actors/runners. Use the verified hyphenated staging hostname, report attempted smoke failures as FAIL, and display approved company/contact particulars with central legal/privacy links. Full hosted acceptance remains required.

## 2026-10-12 — Stop requests when the operator page leaves

A hosted WebKit run caught an old-page task request continuing after reload. The typed client cancels pending requests when the page leaves, bounds request duration, and resumes authentication/polling only after a preserved page returns. Successful HTTP responses with invalid JSON are rejected. Existing session-generation guards and simulation-stop behavior remain intact. Three real HTTP client/proxy tests and 26 Chromium/WebKit browser cases pass; every hosted check remains required.

## 2026-10-12 — Visitor-time appearance and protected staging deployment bridge

- The simulation interface supports persisted Auto/Light/Dark at visitor-local 07:00/19:00 boundaries, including blocked storage and mobile controls. Both-mode simulation/a11y coverage now spans all five viewport widths.
- Owner-hosted `release-candidate.yml` dispatches `inspect-staging`, `repair-staging` and `staging` against the retained staging branch. This registered workflow avoids requiring an unqualified main merge solely to register new workflow files.
- Staging inspection confirmed that the existing Free/Frankfurt service uses native Python and the approved Turso journal. Staging now accepts only the reviewed hash-locked dependency command and single-process startup, pinned to the locally qualified Python 3.11.14. Repair changes branch/root/health/runtime commands and disables automatic deployment; it preserves credentials, database records, production and physical permissions. Production retains its stricter Docker/storage gates.
- Staging receipts retain FAIL/BLOCKED results and only attest browser success from actual successful steps. Production durable-storage/hardware gates remain unchanged. The existing Turso adapter is preserved.
- Local backend: 42 simulation tests pass; release guards and history/security scans pass. Updated official immutable Node 24-compatible Actions. Hardware and external capabilities remain unqualified until real authorized evidence exists.

## 2026-10-11 — Visibility-aware Actions policy

- Public repositories use hosted execution with zero local registration access; the former portal service was removed and its VM/login startup stopped. Repository visibility was not changed.
- Private workflows use a shared exact-revision local validation phase before cloud checks, preserving existing check names and release approvals. Runtime visibility hooks deny public/missing-token/API-failure execution independently of workflow conditions.
- Public cloud CI results and private unverified activation limitations are recorded in the runner maintenance guide after verification. Production remains gated.

- CI-only migration retains production gating by disabling automatic Vercel Git
  deployments at the scaffold root and frontend root. No provider release invoked.

Staging device identity is copied only from the verified provider into a 0600 candidate-bound runner file, reused for the synthetic challenge, and removed after acceptance; no identity or credential is exposed in artifacts.


## Pump inspection source — unreleased

- Add deterministic P-101 mission planning, versioned skills/profiles, exact-plan
  approval, event-bounded evidence, reports, export and read-only replay.
- Add optional session-scoped read-only robotics/v1 file review; preserve source
  identity, revisions, units, timestamps and declared quality. Import defaults off.
- Reshape the protected console and public product journey around industrial tasks,
  retain joint diagnostics and separate physical-operation permission, and document
  the evidence-backed deferred FluxVLA evaluation. No production acceptance is
  implied by this source record; the root changelog records verified go-live only.

## Owner-run Robot extension and history refinement — unreleased

- Extend the existing externally commissioned bridge with reviewed-source installation,
  independently scoped API/frontend operations, bounded hosted probes and expiring
  confirmation of the existing operator/device credentials. Caller JSON and Actions
  artifacts remain incapable of authorizing an owner-run release.
- Preserve durable provider intents and original timeout receipts. Read-only inspection
  reconciles an interrupted request without submitting it again. No old-source restart,
  automatic rollback, journal repair, new account or physical actuation is introduced.
- Preserve the existing Robot serverless region explicitly in the frontend configuration.
- Show six recent inspection records with expandable older records. Unchanged history
  refreshes preserve the existing DOM, keyboard focus and disclosure state.
- Source implementation and local verification do not establish trusted installation,
  fresh hosted qualification, authorization or production acceptance.


The unreleased owner extension explicitly supplies the verified `ROBOT_API_URL`
for each prebuilt deployment; Git metadata alone cannot select a branch-scoped
server variable. Canonical origins are checked before credential use. The history
browser scenario restores its own completed simulator to stopped before later legacy
journeys. Existing assertions, three-engine coverage and deadlines are unchanged.
