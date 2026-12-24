# Internal mobile store pipeline

The repository owns `.github/workflows/mobile-internal-release.yml` and its local
`scripts/mobile_release/` implementation. Pull requests run credential-free native
source and release-contract checks.

For a read-only preflight, select **Run workflow** on `main` and leave the platform
at **validate**. Leave the source and build number empty. The job verifies the
independent product checks on current main and runs native source and release
contract tests. It never enters a signing environment or uploads to a store. An
optional full SHA must match current main. This result excludes signing, store
access and installation testing.

To publish internally, explicitly choose a destination in `workflow_dispatch`
on **current main**, with the exact reviewed `source_sha`, a deliberately chosen
unused positive `build_number`, and `android`, `ios`, `both` or `android-console`.

For any Android destination, including first-bundle preparation, an authorized operator must inspect this app's Google
Play Console Publishing overview immediately before dispatch. Confirm there are
no unrelated changes ready to send for review and no concurrent Console/API writer.
Set `play_console_reviewed=true` only after that fresh observation. The input
defaults to false on every dispatch; an unset or false value stops Android/both
before build or signing work. This is an operational check that an already
authorized operator or assistant can perform, not a request for new permission.
If the Console state cannot be checked, leave the input false and do not dispatch
Android. An iOS-only release does not require this Google Play observation.

Android/both releases also require `GITHUB_RUN_ATTEMPT=1`. GitHub's **Re-run jobs**
reuses old inputs, so it cannot supply a fresh Console observation. The early
workflow gate and uploader both reject missing, malformed or later attempts.
Inspect any previous provider outcome first, then make a new dispatch after
checking the Console again. Do not use a rerun to replay an uncertain upload.

The workflow runs source checks first, then builds, signs, verifies and uploads the
same artifact. Its protected environment is **mobile-internal**, restricted to main.
The committed marketing version and existing app identifiers remain authoritative.
Only the disposable runner checkout receives the supplied native build counter.
Record that counter with the source SHA; the pipeline does not guess a new version
or change the checked-in product version. Existing release, staged acceptance and
hardware gates still apply before dispatch. Internal beta distribution does not
establish public launch or physical-device acceptance.

The source check reads the current `main` reference and check runs with the
workflow's read-only GitHub token on public and private repositories. It leaves
checkout credentials disabled and stops if the reference cannot be confirmed
or has moved since dispatch.

The `requiredChecks` list in `.github/mobile-release.json` names the product CI
checks that must have completed successfully on that exact main SHA. The workflow
reads GitHub check runs with a read-only token before preparation and again before
upload. Only GitHub Actions results from an independent run qualify; a missing,
queued, skipped, cancelled or failed check blocks publication. The release workflow
cannot qualify itself. If path filters omitted a required product workflow on a
new main commit, run that existing qualification workflow for the exact main
commit and inspect its result before dispatching a release.

Packaging snapshots every tracked source file, including backend code, workflows,
lockfiles, file modes and symlinks. Each native preparation step can record changes
only to its named generated project inputs or explicit version counters. All other
tracked changes, staged changes and unexpected untracked source block signing or
upload. The signed receipt binds the prepared-source snapshot digest as well as
the artifact digest; the previous unconditional dirty-tree exception is absent.

## Store identity

**Onesa Robot** uses `onesa.robot` as both the iOS bundle identifier and the
Android application ID. Verify matching App Store Connect and Google Play records
and signing profiles before any upload. The sign-in callback remains
`onesarobot://account/callback`.

See `.github/mobile-release.json` for this product's package, Xcode target and app ID.
A mismatched package, version, signing certificate, Apple team or provisioning
profile stops before upload.

## First Google Play upload

Google Play accepts API uploads only after a first bundle has been uploaded in Play
Console. For that first release, dispatch `platform=android-console` with a fresh
Console observation. The job runs the same source, build, signing and recheck gates,
requests no Google credential and uploads nothing. It keeps the verified
`upload.aab` as a direct workflow artifact for seven days. Upload that file to the
internal testing track in Play Console. Later releases use `android` or `both`.

## Protected inputs

Missing values fail preflight with **names only**. Do not place credentials in Git,
workflow inputs, repository variables, command text, artifacts or logs. Configure
values in this repository's protected `mobile-internal` environment.

| Android secret | Purpose |
| --- | --- |
| `ANDROID_PLAY_UPLOAD_KEYSTORE_BASE64` | Base64 bytes of the existing Google Play upload keystore |
| `ANDROID_PLAY_UPLOAD_STORE_PASSWORD` | Its keystore password |
| `ANDROID_PLAY_UPLOAD_KEY_PASSWORD` | The independently confirmed upload-key password |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Only for `GOOGLE_PLAY_AUTH_MODE=service_account_json`: service-account key with access to this Play app |

| Android variable | Purpose |
| --- | --- |
| `ANDROID_PLAY_UPLOAD_ALIAS` | Existing upload-key alias |
| `ANDROID_PLAY_UPLOAD_CERT_SHA256` | SHA-256 fingerprint independently read from Play Console |
| `GOOGLE_PLAY_AUTH_MODE` | `workload_identity_federation` (keyless, preferred) or `service_account_json` (default fallback) |
| `GOOGLE_PLAY_WORKLOAD_IDENTITY_PROVIDER` | Federation only: full provider resource, `projects/<number>/locations/global/workloadIdentityPools/<pool>/providers/<provider>` |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_EMAIL` | Federation only: the dedicated Play publisher, `<name>@<project>.iam.gserviceaccount.com` |

With keyless publishing, the Android job alone has `id-token: write`. After build,
signing and a second source check, the pinned `google-github-actions/auth` step
exchanges this run's GitHub OIDC token for a 10-minute access token. The token is
scoped to `androidpublisher` for the configured service account and writes no
credential file or environment export. The upload step receives it as
`GOOGLE_PLAY_ACCESS_TOKEN`. A federation route never falls back to a JSON key:
a missing or malformed token stops the upload. Restrict the provider's attribute
condition to `assertion.repository == 'DruHustle/onesa-robot'` and the `main`
ref. Grant that provider `roles/iam.workloadIdentityUser` on only this publisher,
and give the publisher access to only this Play app with release permissions.
Selecting JSON while federation variables are set, or the reverse, stops
preflight. The build script unsets the OIDC request variables before running
dependency scripts or compilers.

The key password is not assumed to equal the store password. An existing direct APK
`android-distribution` key is not automatically the Play upload key. No replacement
key, reset request, certificate or new store record is generated. The unsigned AAB
must have no signer; the signed output must match the pinned upload certificate and
pass strict signature and bundle validation. React Native ARM64 libraries must meet
16 KB load alignment. CI-only Gradle limits are 4 GiB and two workers; normal project
settings are unchanged.

For Capacitor, both the AAB and exported IPA must contain the existing app ID,
the pinned customer API origin, a nonempty bundled index and every JavaScript
entry that index references. Missing or stale assets, a different origin and a
remote WebView URL stop before upload. Expo IPA validation still requires its
nonempty standalone JavaScript bundle.

| Apple secret | Purpose |
| --- | --- |
| `APPLE_DISTRIBUTION_P12_BASE64` | Existing Apple Distribution certificate with its private key |
| `APPLE_DISTRIBUTION_P12_PASSWORD` | Password protecting that P12 |
| `APPLE_PROVISIONING_PROFILE_BASE64` | Existing exact-app App Store distribution profile |
| `APP_STORE_CONNECT_PRIVATE_KEY` | Existing App Store Connect API private key in PEM/P8 form |

| Apple variable | Purpose |
| --- | --- |
| `APPLE_TEAM_ID` | Existing enrolled team identifier |
| `APPLE_DISTRIBUTION_CERT_SHA256` | Independently verified distribution certificate fingerprint |
| `APP_STORE_CONNECT_KEY_ID` | Existing API key identifier |
| `APP_STORE_CONNECT_ISSUER_ID` | Existing API issuer UUID |
| `APP_STORE_CONNECT_APP_ID` | Existing numeric app record ID |
| `APP_STORE_CONNECT_INTERNAL_GROUP_ID` | Existing internal TestFlight group for that app |

The Apple profile must be unexpired, name the exact bundle ID, contain the pinned
certificate, forbid development debugging and have no device/ad-hoc or enterprise
scope. App ID prefixes can differ from team IDs. Manual signing applies only to the
app target; Pods retain their own build configuration. No automatic provisioning,
new certificate issuance or signing-key export occurs. An ephemeral keychain and
profile are removed in `finally`, including handled interruption, and the hosted
runner's temporary release material is removed after artifact retention.

The macOS runner requires Xcode 26+, CocoaPods and its `xcodeproj` Ruby dependency,
and an altool version supporting `--p8-file-path`; missing tooling fails closed.
Only the IPA/AAB and a sanitized source/version/hash receipt are retained for seven
days. Provisioning/keychain files, P12/P8/keystore files, passwords and provider
responses are never added to artifacts.

## Provider behavior and recovery

Google Play requires its existing app record, initial console setup, Play App
Signing/upload certificate and internal track. The helper creates one edit, checks
existing tracks, uploads the hash-bound bundle, changes **only internal**, validates,
and commits with `changesInReviewBehavior=ERROR_IF_IN_REVIEW`. It does not replace
production/closed tracks, cancel an active review, retry a failed commit, or fall
back to a public track. However, Google's commit operation can also submit
unrelated Console changes that are already ready for review. The active-review
error flag does not prevent that behavior, so the fresh Console observation above
is required for every Android dispatch. Keep other Console/API writers paused
until this operation finishes; if the observation is no longer current, stop and
check again before another dispatch.

The early workflow check uses this input directly. For provider operations, the
workflow passes the nonsecret observation as `PLAY_CONSOLE_REVIEWED=true` only
to its Android upload step. The uploader independently requires that exact
value and the first run attempt before any OAuth or provider request; neither a
repository/environment variable nor a previous receipt can supply the observation
for a new dispatch.
The acknowledgement is not saved in release state. The pipeline does not add a
`changesNotSentForReview` fallback. A known precommit failure attempts to delete
only its owned edit. A commit with an unknown response stays explicitly unknown
for console inspection.

Apple requires approved API access, the existing app and an existing **internal**
TestFlight group. The helper checks the app's bundle ID and group ownership before
upload. It validates/uploads with Apple's CLI, waits up to 30 minutes for the exact
marketing/build version to process, and assigns that build to the verified internal
group. It creates no groups/testers/invitations and makes no public App Review
submission. Apple export-compliance/account-policy requirements may still block
processing or assignment and must be resolved in the owner's account.

The app declares `usesNonExemptEncryption: false`: it uses only the encryption built into
iOS (HTTPS, Keychain, and the system hash and random functions for sign-in). The helper
checks the exported app for that answer before uploading, because Apple refuses a build
without it to every tester group. Review it again when a dependency adds its own encryption.

A duplicate version or uncertain upload is not an instruction to choose another
counter and retry blindly. Inspect the recorded artifact digest and exact build in
the provider console first. `upload-started-outcome-unknown` is a failure state, not
proof of publication. Preserve the receipt and complete observation before starting
another upload. Store-side processing, tester eligibility and installation are
separate from a successful upload/track commit.

An Apple upload CLI nonzero exit, timeout or handled interruption is explicitly an
unknown provider outcome. Its receipt remains unknown, temporary API-key files are
removed, and the helper makes no second upload attempt. Generic tool failures do
not claim that no upload occurred.

## Verification

Run `python3 -m unittest discover -s scripts/mobile_release -p 'test_*.py'` and
`python3 scripts/mobile_release/release.py contract` at the root. Tests use synthetic
provider fixtures, temporary signing keys and real OpenSSL signature verification;
they never contact stores or use account credentials. The workflow additionally
installs the native package's committed lockfile, runs its tests/typecheck, and
compiles the actual release for the selected platform before signature validation.

The workflow source and credential-free regressions do **not** establish a signed
or store-accepted release. A successful run must supply the signed artifact digest,
provider receipt, processed internal build/track and installed-device acceptance.
Keep payment wallets, physical controllers, carrier services and other product
capabilities under their existing commissioning gates.

References: [Apple upload guidance](https://developer.apple.com/help/app-store-connect/manage-builds/upload-builds/),
[Google edits](https://developers.google.com/android-publisher/edits),
[Google bundle upload](https://developers.google.com/android-publisher/api-ref/rest/v3/edits.bundles/upload),
[Google commit review behavior](https://developers.google.com/android-publisher/api-ref/rest/v3/edits/commit),
and [Google Console/API concurrency](https://developers.google.com/android-publisher/concurrency-considerations).
