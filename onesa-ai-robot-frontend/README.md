# Robot operator interface

The public `/` product page serves no scripts or operator telemetry. The `/console`
operator shell uses the shared pinned Onesa foundation and connects to an
independent authenticated software simulator through a fixed same-origin proxy.
No browser storage retains passwords, session tokens or control keys.

## Public demo

`/demo` is the console with sample data, open to anyone without an account. The build
makes it, so there is no second set of screens to maintain and no runtime switch:

- `scripts/demo-page.mjs` turns `public/console.html` into `dist/demo.html`. It removes
  the sign-in forms, session, sign-out, asset import and password fields, and adds the
  "Demo with sample data" line. Each change must match exactly, so a console edit that
  breaks the demo fails the build.
- The build copies `app.js`, `inspection.js`, `overview.js`, `report.js` and `humanoid.js`
  unchanged into `dist/demo-app/`. Their `./client.js` import then finds
  `public/demo-app/client.js`, which answers from `simulator.js` in memory. `/console`
  keeps loading `/client.js` and never loads anything from `demo-app`.
- The page's own content policy allows connections only to the packaged reference
  models. The browser refuses any Robot API request and any form post from it.
  It names `https` and `http` separately, because Safari matches nothing against a bare
  `*` host with a path.
- `public/demo-app/reference.js` holds the pump, robot, scenarios, skills and joint
  limits. `scripts/generate-contracts.py` writes it from the backend definitions and
  `scripts/check-contracts.py` rejects drift. The simulator's timing and rules are a
  port of `robot_api/inspection.py` and `humanoid.py`; change them together.

Changes last until the page is reloaded. An element with `data-demo-account="reason"`
explains that the action needs an account and offers sign-in.

Search engines may list `/` and `/demo`, which `public/sitemap.xml` names. The console
says `noindex` on its own page; `public/robots.txt` does not block it, because a crawler
must read the page to see that.

## Report on paper

`public/report.js` turns one recorded run into the page that "Print or save as PDF" and
the browser's own print command produce. `paperReport` decides every sentence and needs
no browser, so `tests/report.test.mjs` can check each ending. The page is built when
printing starts, shown only by the print rules at the end of `public/theme.css`, and
removed at sign-out. It uses the record the console already holds and sends no request.
Phones hide the page behind their print screen, so `inspection.js` keeps an unchanged
session's view when the page returns. Without a `beforeprint` event soon after the button,
the console says that this browser could not print.

## Console access

When the backend enables shared Onesa identity, `/console` offers **Continue with
Onesa** and a link to the central account/product-access hub. The same account can
hold Robot viewer, operator or administrator access; global Onesa administrators
can administer Robot. A short identity confirmation with MFA precedes sensitive
operations. The UI then requires an explicit review checkbox for each exact plan,
reset or permission change. It never submits an operation during sign-in. Viewers
receive a read-only workspace with sign-out, a link to the demo and a link to request
access. Stop is for operators and administrators, because it ends everybody's work.

The administrator panel reads permission independently of simulator status. It
clears the confirmation when the permission revision changes and shows all four
fields as unavailable when the permission read fails. Block remains available
during that outage. After Allow or Block the console reads the current server
state again. A humanoid actuator fault disables proposal and approval, and loss
of joint feedback clears the displayed pose.

**Sign out of Onesa** removes local authority first and asks the central service to
end the account's sessions across applications. If that request is unavailable, the
UI reports local sign-out and directs the user to finish central sign-out; it does
not claim a global success. Legacy mode retains the existing sign-in and password
confirmation forms. See the [identity contract](../docs/engineering/IDENTITY.md).

Managed Onesa browser sign-out uses the product's existing Auth0 application.
Register the exact Robot HTTPS root (with the trailing slash) as an Allowed
Logout URL before setting `ONESA_IDENTITY_BROWSER_LOGOUT_ENABLED=true`.
The browser reaches Auth0 only after Robot has revoked the local session. The
managed sign-out journey must be verified against this application in staging
before enabling the setting in production.

```sh
npm ci --ignore-scripts
npm run build
npm run typecheck
npm test
ROBOT_API_URL=http://127.0.0.1:8431 npm start
```

Use Node 24. PORT defaults to 3431. `ROBOT_API_URL` is server-only and must be a
credential-free HTTP(S) origin. Remote gateways require TLS. The proxy forwards only
the Robot session cookie and needed Origin/CSRF/content headers; provider bypass
headers/cookies are not forwarded. Backend `ROBOT_PUBLIC_ORIGIN` must match the
browser origin exactly. The operator state is software simulation, never physical robot telemetry.
Appearance follows browser/OS preference through CSS, including native controls;
there is no selector, appearance storage or clock schedule.

The local build manifest `design-system.consumer.json` pins the owner artifact and
build verifies its digest; the engineering manifest is an identical reviewed copy. No sibling source is a build input.

`npm run test:e2e` requires an isolated simulator, synthetic operator
`browser-test-operator-only`, and matching installed Chromium/Firefox/WebKit binaries.
The suite checks five viewport widths, keyboard entry, login/reset/proposal/approval/
completion/stop/logout and automated WCAG rules. Enumerate the current matrix with
`npm run test:e2e -- --list`; all three browser engines remain required. A
test-owned held-response fixture verifies independent Stop/Sign out and
originating-form duplicate suppression. Four offline
module regressions also exercise Stop, cancel, logout and duplicate submission.
Manual accessibility acceptance
remains separate. Do not use a real operator password or live hardware for tests.

`docker build -t onesa-robot-interface:local .` builds a separate non-root Node image.
The Vercel adapter reuses the same proxy boundary, but an actual Vercel build and
protected staged deployment still need qualification. The adapter reconstructs
`/api/v1/*` from Vercel's single bounded `__onesa_route` wildcard when the
serverless function is invoked at `/api/gateway`; both direct and rewritten
forms must pass the same strict API allowlist. Duplicate, traversal, unknown
or unapproved query values must not reach the backend. The staged source
already implements this adapter; the public production release must carry
its own exact-source and actual ready/health acceptance evidence. The Git allowlist defaults to
false and permits only staging's protected native Preview. Production uses the
separately authorized prebuilt release; no public release is implied by a branch push.
API function initialization does not depend on the generated static output. The
local server loads the NVIDIA reference catalogue only when serving its static
reference files. `tests/gateway-package.test.mjs` verifies real gateway requests
from an isolated function directory that deliberately contains no `dist` tree.
API schema/types are generated from the backend, checked with
`python scripts/check-contracts.py` from the repository root using the backend venv.

Hosted staging and owner-approved release instructions are in the
[cloud release guide](../docs/engineering/AUTOMATED_QUALIFICATION.md). Configure a
server-only `ROBOT_API_URL` per Vercel environment. The monorepo CLI runs from repository
root and project root remains `onesa-ai-robot-frontend`. `npm run lint` checks source
syntax; build/types/unit, cross-browser flows and accessibility remain independent gates.

The inspection workspace consolidates planning, reports and read-only replay around
one owned run record. The scene is original SVG and calculated synthetic motion,
not a physics engine or perception model. Native scenario data is explicitly
synthetic. Optional file-import availability comes from authenticated runtime
configuration; ordinary AI accounts receive no Robot permission. Active/pending
polling is500ms, idle polling3s, and hidden pages suspend requests and replay.

The operator workspace also contains three locally packaged NVIDIA SimReady
reference models: transfer conveyor, mobile cart and warehouse rack. They load
automatically as the signed-in operator reaches the library. A rendered preview
remains available during loading or unsupported graphics, with an explicit retry.
Selection cancels old downloads, and sign-out disposes pending and GPU resources.
No continuous rotation, model service or third-party CDN is required. Mouse, touch,
focused arrow keys and Fit view provide inspection controls; browser/system
appearance changes preserve the selected model and operator session.

The build checks every model, preview, source record and license against the local
manifest. The browser bounds each GLB download, checks SHA256 and rejects external
resources or active model features before parsing. Three.js 0.186.1 is locked and
packaged from the installed MIT-licensed distribution; engines and assets remain
inside this independent frontend build. See [third-party notices](THIRD_PARTY_NOTICES.md).
These are static visual references. They add no physical behavior, sensing,
collision qualification, robot articulation or actuator authority. Inspection
plans and the 33-axis humanoid keep their existing simulation and safety controls.
