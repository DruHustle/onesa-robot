# Changelog

- Robot console and installed simulator clients resume shared sign-in after Onesa user or administrator registration.

- The hosted console sends account creation and sign-in to Company Portal and refuses local operator passwords. Loopback simulations retain their operator fixture.

## 2026-12-11

- The Robot product page now leads with pictures and short lines: a real
  report from the simulator, simple icons on every card, and headlines such as
  "See every reading. Approve every move." The full details are one click
  away under "Learn more".
- Robot pages now carry the Onesa product lockup: the Robot mark, "onesa"
  and a small "robot", the same on every page in light and dark mode. It stays
  on one line on narrow phones and with enlarged text.
- Mistyped or old Robot addresses show a "Page not found" page that links back
  to Robot and the operator console. The console says why planning is
  unavailable, counts down the 15-second approval window, and explains in plain
  words why a run was interrupted. Reports mark the abnormal reading, and the
  run list shows scenario names and the selected run. The public header no
  longer wraps on phones.

## 2026-12-09

- Production sign-in uses the shared Onesa account at auth.onesa.eu. Accounts
  without a Robot grant or with an unverified email get a clear access message.
  Viewers see read-only guidance. An expired session asks you to sign in again.
  The privacy page lists the current providers (Oracle, Auth0, Backblaze B2).

## Unreleased

- Accept the canonical Onesa `administrator` role alongside the legacy `admin` claim. Both require MFA and map to Robot's existing administrator guard. Product grants still do not enable physical actuation.

- Require native simulator reset to verify simulation mode, no active legacy task, terminal task history, and an idle, healthy 33-axis simulator with physical actuation explicitly false. Regression cases reject incomplete acknowledgements, live mode, active work, faulted humanoid state and uncertain physical-actuation readback.

- Make the native Robot API origin an explicit build-time Expo setting. Staging bundles can target the exact approved HTTPS Render staging API origin instead of silently calling production; only the production and staging service origins are allowlisted, and malformed, insecure, path-bearing and off-origin overrides fail closed. The production origin remains the default for production builds. Regression coverage checks accepted staging origins and rejected unsafe overrides. Internal Android/iOS CI builds now receive the exact approved staging API origin and verify that it is embedded in each retained bundle, preventing a test artifact from silently targeting production.


- Preserve precise terminal integrity classification when the safety tick retires
  malformed inspection evidence. Legacy proposal corruption remains
  `proposal_integrity`; malformed inspection extensions become
  `inspection_integrity`, with original journal bytes preserved. Regression
  tests also assert that expired proposals are terminally cancelled before any
  approval attempt and that MFA step-up works after a prior MFA-authorized reset.

- Support native same-account Onesa MFA step-up for simulation approval and
  Stop reset. The native client refreshes its rotated product session/CSRF only
  after backend verification; regressions reject a different subject or a
  non-MFA assertion without replacing the existing session.

- Expire abandoned legacy-joint and inspection proposals in the safety tick.
  Stale timestamps become terminal cancelled history; malformed proposal bytes
  are preserved with a terminal integrity reason. Cleanup is deferred while the
  remote journal is failed. Regression coverage proves expired proposals no
  longer block MFA step-up and cannot be approved or replayed.

- Preserve a masked sign-in password typed while the initial anonymous session
  lookup is pending. Its 401 no longer clears the field before the user submits;
  native required-field validation can otherwise prevent the login POST entirely.
  Explicit rejection, logout and later session expiry still clear passwords.
  Controlled old-source WebKit failures and fixed three-engine regressions cover
  the timing, one deliberate login and cleanup. Hosted acceptance remains required.

- Source correction: select Preview explicitly for owner-run frontend staging,
  independent of the CLI default. Synthetic fault injection and the real pinned
  CLI protocol fixtures cover the target and one-create boundary; deployment
  still requires exact-source qualification and commissioning.

- Source correction: preserve pending inspection form locks during background
  refresh. Approval remains disabled until its response settles while Stop stays
  independently available; the browser regression covers another status response.

- Source candidate: replace the Python HTTP health client with existing BusyBox wget
  while retaining the readiness route, 15-second interval and timeout. Final-image
  checks cover success, failure, proxy isolation and timeout. Watchdog, Stop, leases,
  journal behavior and runtime limits remain unchanged; rollout is separate.

- Replace detailed public operational runbooks with protected-reference pages after
  preserving exact original source/hash provenance in restricted custody. Historical
  Git copies remain public; this is active-source classification, not history removal.
  Private Docs publication and approved-user acceptance are recorded separately.

- Preserve sanitized synthetic browser outcomes and browser-process diagnostics
  after a CI page-fixture startup timeout. All 111 cases, assertions, 30-second
  test deadline and zero retries remain unchanged. Original run 39475752875 remains
  failed; the startup cause is unproven. No runtime artifact is changed.

- Remove local-runner workflows, provisioning, hooks, configuration and CI consumers.
  Keep standard hosted validation and prepare the owner-managed private GitHub Free
  transition; exhausted included allowance blocks validation instead of paid fallback.

- Activate public-repository main PR/check protection using actual successful check
  identities, including the fail-closed summary and all applicable image scans.
  Preserve solo-owner review, administrator enforcement and external release authority.


## 2026-10-21 — Exact numeric journal and Node trust correction accepted

- Frontend `09cdae669a8a3f2cf74cc0602c38d42ab679df78` /
  `dpl_HcTeqGXv8XH6HWgn9jEwZnJgwsWv` and Oracle backend
  `4f5e6c56f6b81f87e4326cf7cd6f956b91d79107` are live and accepted after normal
  promotion and full required exact-main CI.
- Preserve precise REAL and native INTEGER history values through the remote
  protocol. Synthetic controls reproduce JSON float rounding; parameterized text
  with explicit REAL casts and lossless numeric reads retain exact comparisons.
  No history rewrite, relaxed fingerprint comparison or SQL repair is introduced.
- All 14 affected hosted API checks and five numeric SELECT controls pass; 1,321
  previous staging records and three new owned terminal tasks are accounted for.
  Reuse the prior 111-case browser evidence with verified unchanged browser bytes.
- Production passes seven readiness samples, six private-data denials and approved
  operator read-only access/logout. All 78 production records, credentials and other
  eight process identities are preserved. No production task or physical operation.
- Package the Node trust initializer in the server only; preserve verified TLS and
  other roots. The exact historical lease network-timeout cause remains unproven;
  this release does not claim high availability or zero future downtime.

## 2026-10-21 — Bounded idle recovery and trust-store patch accepted

- Oracle backend source `d6e50fd01a1690167c1fbecb5ad995559b56e971`, qualified main
  `41bce7f35017f4d755372a13da57fd720f4bff33`, is live and accepted. Retain frontend
  `ca1a0a54e51eb039f5bd8c39442a49ab55d5665b` / `dpl_EXpzMcMmmhrNnVnqU9PcqaYzBFAJ`.
- Recover only a verified idle journal after transient renewal transport failure,
  with fresh fenced ownership, exact terminal-history preservation, revoked sessions
  and permission. Active, armed, dirty or uncertain work still fails closed; attempts
  remain bounded. No command replay, process restart or physical operation.
- All188 backend tests,14 hosted API checks and111 distinct browser cases pass.
  Composite evidence reuses26 passing cases and85 passing remaining cases; the original
  failed context is retained. Full exact-main CI passes without a workflow rerun.
- Production readback verifies installed certifi2026.10.19, the reviewed trust bundle
  and absent affected root. Seven readiness samples, approved-operator read-only access,
  logout and six anonymous private denials pass. All78 history records, credentials and
  the eight other service identities are preserved; no new production task.
- This addresses the idle failure latch; the upstream transient transport cause remains
  unproven. A single VM is not high availability and no future zero-downtime claim is made.

## 2026-10-20 — Existing encrypted recovery recipient clarified

- Frontend `ca1a0a54e51eb039f5bd8c39442a49ab55d5665b`, Vercel `dpl_EXpzMcMmmhrNnVnqU9PcqaYzBFAJ`, is accepted at `robot.onesa.eu`.
  Name the existing private Neon recipient for encrypted recovery copies without
  exposing operational identifiers or credentials. No new storage flow is added.
- Full exact-source CI, 40 local units, 12 staged privacy views and four canonical
  accessibility/reflow views pass. Readiness200/private-status401. Unchanged
  public/operator behavior retains its original evidence and unextended expiry.
- Backend `04e36d8c624125219c2a74f8051bcbf2cf3102e8` is retained. No task, restart, account, credential or physical
  operation; G14 remains owner-deferred, not approved.

## 2026-10-20 — Public interface example and enlarged-text reflow accepted

- Frontend `b6b6b10f474b0ccfbeb083ef3ace31964740225b`, Vercel `dpl_7CHirm6uA5ETYFXUFpAn5M2v3GCg`, is accepted at `robot.onesa.eu`.
  Show the actual simulator interface using clearly identified local synthetic
  data and system light/dark images; serve only two fixed approved image paths.
- Reflow public text and the wordmark at enlarged text. Operator styles, console
  logic and backend code are unchanged. Full dev/staging/main CI,24 staged public
  views and eight canonical accessibility/reflow views pass. Readiness returns200;
  anonymous private status returns401. No full operator context is newly claimed.
- Backend `04e36d8c624125219c2a74f8051bcbf2cf3102e8` and its recovered configuration
  are retained. No new task, backend build/restart, account or physical operation
  accompanied this frontend release. The next single-joint evaluation milestone
  is proposed software work, not learned control or hardware qualification.
- Preserve the stopped external guard result: correct trimmed newline comparison
  to exact raw bytes with three negative controls, and reuse the immutable build.
  No deployment request or mandatory technical test was bypassed.

## 2026-10-20 — Public product and hosting information accepted

- Public frontend `1d35af7ca3cf0dae57e223271d430cc2326f035b`, Vercel `dpl_6Ux58YrQGBmi44z6vCcMtVpusiPY`, serves `robot.onesa.eu`. Clarify Physical AI as the development direction, the implemented one-joint simulator, product contact and current Oracle/Cloudflare/Vercel/Turso hosting. Render is historical; G14 remains owner-deferred, not approved.
- Full exact-source dev/staging/main CI,24 staged public views and8 canonical light/dark mobile/desktop accessibility views pass. Eight canonical readiness/private-denial reads pass; spoofed bot headers do not confer private access or prove actual crawler traffic.
- Backend artifact `04e36d8c624125219c2a74f8051bcbf2cf3102e8` is retained. The separately approved exact-container recovery and read-only operator acceptance preserve existing history, credentials and physical restrictions. No new production task or backend image was deployed. Recurring lease-timeout cause remains unresolved; recovery is not an uptime guarantee.

## 2026-10-19 — Robot interface and conditional journal recovery accepted

- Frontend `eb2490e87bf37b6159cfb3af75ee95369602eb4b` / Vercel `dpl_EivDvoeqd6A727icPUeeo3wbdouu` is accepted at `robot.onesa.eu`.
  Backend artifact `04e36d8c624125219c2a74f8051bcbf2cf3102e8` is identified independently; test-only source
  corrections do not relabel the backend image or retained staging frontend.
- Add owner-fenced conditional journal writes after a dropped connection. Compare
  acknowledged state atomically so a delayed older request cannot replace newer
  history. Preserve each2s statement,8s total persistence, lease fencing, readiness
  and watchdog behavior.167 offline backend regressions pass.
- Reuse two healthy HTTPS connections for10 idle seconds. Same-owner renewal
  confirmation remains bounded at5s with measured database lifetime and the
  existing readiness margin. No arbitrary uncertain-write replay or latch reset.
- Hosted acceptance covers99 distinct staged application cases,14 retained API
  checks and99 distinct main-candidate cases:12 retained passes plus87 targeted
  failed/unrun cases. No passing case or API suite was repeated. Application bytes
  are unchanged between the retained runtime and test-only candidate. Fresh exact-
  main CI includes all99 isolated synthetic browser cases and40 frontend units.
- Preserve every original failed result. The completion observer now waits for
  the completed owned-task response within the original15s aggregate budget, then
  applies the same6s DOM assertion within the remaining time. Browser30s, client10s,
  backend safety deadlines and application code are unchanged. Four delayed-response
  controls and three intercepted approval fixtures pass across the browser engines.
- One guarded new-source production backend replacement preserves all78 original
  history fingerprints, credentials and other eight services. No production
  simulation record or physical action was added. Protected operator read/logout,
  20 canonical accessibility/layout views, eight private denials and five readiness
  samples pass. The bounded runtime/error-category check and typed read pass.
- G14 remains owner-deferred, not legal approval or physical-hardware qualification.

## 2026-10-18 — Operator experience released and accepted backend recovered

- Frontend `a1258a692e4baacc8fc9f571264921937aaac6d7` is live at `robot.onesa.eu`,
  deployment `dpl_Eah5Y8kXHzmETQ8rZdwH2FPBZ7nL`. The one-joint workflow shows the
  current next step, reviews proposal target/duration and keeps Stop accessible.
  Future hardware permission remains secondary and separate from connection or movement.
- Backend source `f591af43b56417c43caf91620e00ec9e04b8b7e4` and its accepted image,
  configuration and credentials are retained. The owner-approved single current-source
  production restart restored readiness; all 78 history records are unchanged and
  no production simulation command was sent. Seven readiness samples passed over
  three minutes, alongside six anonymous/spoofed private-route denials.
- Exact-main CI passed. Hosted acceptance retains 14 API checks, 95 passing original
  browser cases and the approved unchanged Firefox mocked-case continuation. The
  original navigation timeout remains recorded with its cause unproven. Canonical
  acceptance verified 22 public artifact files and eight responsive/system-appearance
  accessibility views. `www.robot.onesa.eu` redirects to the canonical host.
- No isolated production operator fixture was available: production browser acceptance
  covers public/sign-in screens and anonymous denial; authenticated workflows were
  exercised in staging. No hardware or legal certification is claimed.

## 2026-10-18 — Protected Engineering Docs production hostname verified

- Engineering Docs is accepted at `https://docs.engineering.onesa.eu/`, source
  `0f2f19067cf4dc55b4fd2156571c7b612319aee1`, Pages deployment
  `2daea640-3c73-40da-8b01-397bec2ca3ea`. All 741 asset/hash checks, 741 anonymous
  denials and 18 layout/accessibility views passed. The provider origin remains
  protected; it was a production provider address, not a development environment.
- Portal navigation source `40cbdcbb5460b2cea2078fe22005d8d6c60c6e6a`, Vercel
  deployment `dpl_TZfvysWGbjASje3bcw2WCoostdLG`, redirects `/engineering` to that
  exact protected hostname. Existing Onesa sign-in, audience and approved membership
  boundaries are retained. Other application/backend identities were not relabelled.
- The later protected Docs artifact has its own qualification/publication identity;
  it does not relabel the accepted Robot frontend/backend components above.

## 2026-10-17 — Earlier journal renewal accepted in production

- Accepted candidate `632746daaf71c9f1785c35f7de95998fc50c3333` after fresh
  exact-main CI. Its full tree matches staging `295e80a`; the actual deployed
  backend remains identified as `f591af43b56417c43caf91620e00ec9e04b8b7e4`.
  The unchanged frontend remains `f83b401`, deployment
  `dpl_BbnqqJcwqqm9TSzhr35KJEpENnnD`; no redundant frontend deployment occurred.
- All 14 staging API checks and 96 browser cases passed. The separately approved
  read-only accounting continuation verified every prior record and all 36 new
  owned records. The original failed compound observer result is retained.
- Production operator sign-in, one owned simulation, Stop/logout and six private
  access denials pass. All 77 previous records are unchanged; the single completed
  test record brings history to 78. Credentials and the other eight services are
  preserved. A 180-second observation passed seven health/readiness samples, with
  no journal failure, restart or OOM. Physical operation was not performed.
- Renew the journal lease earlier so one uncertain acknowledgement can be
  reconciled while the prior lease still has the required freshness. Keep the
  two-second statement deadline, four-second confirmation budget, 30-second lease,
  18-second proof, 15-second readiness guard and no statement replay. Virtual-clock
  tests cover lost/committed acknowledgements, scheduler jitter and fail-closed
  late/foreign/repeated uncertainty. This does not promise uninterrupted provider
  connectivity; ownership, freshness and fail-closed behavior remain enforced.

## 2026-10-17 — Qualified Oracle Robot release live

- Released frontend `f83b401f3af46d1fdd3459aa8b622d947d825373`, deployment
  `dpl_BbnqqJcwqqm9TSzhr35KJEpENnnD`, with qualified Oracle backend source
  `3505bc270a5636347586dbe2542ccd35d6f85600`. The complete source trees are
  identical; the actual backend source is retained rather than relabelled.
- Full exact-main CI and staging passed all 14 API checks and 96 browser cases,
  with no skipped or flaky cases. Production sign-in, administrator controls,
  one software simulation, Stop/logout and six anonymous/spoofed-bot denials pass.
- Preserved all 76 existing production records and appended only one completed
  owned acceptance record. Credentials/runtime bytes and the other eight services
  are unchanged; all nine services are healthy in bounded post-release observation.
- Preserved original observer failures and their explicit reconciliations. No
  failed application test was overridden, old-source restart used, or hardware actuated.

- Align the gateway's bounded acknowledgement deadline with journal confirmation,
  below the existing client deadline; never replay uncertain mutations. Buffer a
  complete upstream body before forwarding success or session cookies, and emit
  fixed failure categories without credentials or private request details.
- Capture allowlisted page/static-asset timing alongside API timing on a failed
  browser case; keep navigation deadlines, completion checks and zero retries.
- Let journal HTTP reads use the existing two-second statement budget; keep
  the total deadline, one-read reconciliation, lease freshness and fencing unchanged.
- Keep anonymous browser fixtures away from protected session-cleanup endpoints;
  bound and verify logout/revocation when a test actually has an operator cookie.
- Reserve a bounded read-only confirmation budget after an uncertain journal lease
  renewal, without replaying the write or changing ownership/freshness checks.
- Correct the shared design guide link to the existing protected engineering host.
- Consolidate duplicate agent governance instructions while retaining release,
  credential, authorization and physical-controller safety requirements.

## 2026-10-16 — Protected Oracle VM operations documentation

- Added the shared VM layout, exact API routes/loopback ports, environment isolation,
  worker/scanner boundaries, Tailscale administration and resource limits.
- Linked read-only troubleshooting, monitoring, backup and recovery procedures from
  maintained deployment references; private runtime values and evidence remain excluded.
- Documentation changes do not deploy, restart or qualify an application.

## 2026-10-16 — Robot production API moved to Oracle

- Moved the existing qualified backend to an immutable, scanned ARM64 image on
  the existing Oracle Free VM, behind a dedicated HTTPS tunnel and loopback bind.
- Republished the identical accepted frontend artifact with its server-side API
  origin changed. Existing authenticated access, protected reads, logout/revocation
  and anonymous denial pass through the production website.
- Preserved accounts, credentials, external data and existing worker/scanner services.
  No Render build, paid resource, schema migration or physical actuation occurred.
- Prior full application qualification is reused for unchanged source; new target
  checks establish access and readiness, not a new feature or inference release.
  Staging Preview acceptance remains independently recorded in restricted evidence.


## 2026-10-15 — Robot development release live and accepted

Production frontend and cloud backend now serve
`595fd4f494e77de4fdecacbb9e64ac46c8c3597b` at https://robot.onesa.eu.
The under-development public product, concept artwork and protected operator console
are live. The designated existing administrator has password-confirmed, session-bound
allow/block controls for future physical-operation permission; controller connection,
readiness and actual actuation remain separate. No hardware is connected or actuated.

The release includes the reviewed journal transport/lease confirmation corrections,
originating-form handling and observation-ready simulator controls. Stop, cancel and
sign-out remain available independently. Exact-main staging passed 16 API/safety checks
and96 browser cases. Production acceptance passed 14 API/safety/admin checks, two public
layouts, anonymous console isolation and six ordinary/spoofed-bot private-data denials.
All 73 prior history fingerprints and credentials are unchanged; three synthetic terminal
acceptance records are retained and accounted for. A bounded post-deployment runtime
log window found no matched journal/error/HTTP 5xx categories.

Vercel deployment: `dpl_FX54UPw53gMQ1TL7sY2kMH71YfKW`.
Render deployment: `dep-db8g94o473hc73ert5h0`.
Existing publication observation was resumed without a duplicate deployment after a
whole-project metadata digest mismatch. The premature public CSS timing observation
and its corrected read-only continuation remain in restricted evidence. No failed
historical suite was rewritten as PASS. Development privacy records remain owner-deferred
until launch; this release does not claim legal certification or physical safety approval.


## 2026-10-14 — Frontend icons delivered; hosted acceptance blocked

Production frontend `56ce52f20ddf7a491de0b33a3805d0c02cc0d345` delivered the approved
Robot SVG/ICO/touch icon family and bounded sign-in readiness/manual recovery. The
independently qualified backend remained at `1638108`; no backend redeployment,
credential rotation or database provider change accompanied the frontend delivery.
Canonical API acceptance passed 13/13 and warm desktop/simulated-mobile loading passed.

The first production browser suite passed 80/81: Chromium 27/27, Firefox 27/27 and
WebKit 26/27. WebKit's light 768px flow did not return to the sign-in form after
Sign out within the existing five-second assertion. The failed suite is retained;
the inherited focused-form interaction defect is being corrected through a new
qualified release. The original failing click's focus was not recorded.

At 09:09 UTC, both canonical and direct backend readiness returned 503 with the
fixed journal-recovery category. Read-only checks preserved all 37 earlier record
fingerprints within the 73-record journal, found no running/proposed work and an
expired lease, and verified unchanged runtime configuration and credentials. The
underlying journal exception remains unproven. Overall production acceptance remains
BLOCKED; no automatic restart, rollback, history deletion or physical actuation occurred.

## 2026-10-14 — Shared design deployment; browser acceptance incomplete

Production source `16381086192dc34c8ad7ea40c43ef6d178b00904` deployed the public Robot
product, protected operator console and shared Onesa foundation with browser/OS light
and dark appearance. Production API/safety/edge checks passed 13/13, and provider source
identity, existing credentials and three earlier history records were verified.

Hosted acceptance at 03:46:09 UTC passed 67/69 browser checks; two initial Chromium
sign-ins returned 503 Gateway unavailable. Firefox and WebKit passed 23/23 each. The
mandatory browser gate remains FAIL and the overall acceptance receipt BLOCKED pending
a qualified recovery release. The failed suite remains in the restricted release
evidence store. Physical actuation remains disabled. No new icon assets are claimed
deployed by this revision.

## 2026-10-13 — Software simulation production baseline

First verified production go-live of the authenticated Onesa Robot software
simulator at https://robot.onesa.eu, source
`b0d40c6d2ccab2b1663166ebf311b4a9755ad045`.

Operator authentication, simulation proposals and approval, safety denial, stop and
cancellation, heartbeat loss, stale/replayed command rejection, task history, isolated
durable storage and synthetic edge telemetry passed hosted acceptance on
2026-10-13 at 20:03:33 UTC. Physical actuation remains disabled; hardware, perception
models and physical safety certification are outside this released scope.

The immutable source/artifact qualification, owner authorization and deployment
receipts are retained in the restricted release evidence store. Pre-launch setup
changes remain in Git history and internal engineering records. Subsequent release
entries are added only after verified production deployment.
