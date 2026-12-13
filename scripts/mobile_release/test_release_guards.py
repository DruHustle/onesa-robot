import ast
import copy
import json
import os
from pathlib import Path
import plistlib
import re
import subprocess
import sys
import tempfile
import textwrap
import unittest
from unittest.mock import patch
import zipfile

import ci_gate
import release
import source_guard
import upload


class ProductIdentityTests(unittest.TestCase):
    def test_release_uses_only_the_approved_product_and_identifier(self):
        config = release.load_config()
        self.assertEqual(config["appId"], "onesa.robot")
        self.assertEqual(config["repository"], "DruHustle/onesa-robot")
        release.source_version(config)
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            manifest = root / ".github/mobile-release.json"
            manifest.parent.mkdir()
            for change in ({"appId": "eu." + config["appId"]}, {"appId": "onesa.other"},
                           {"appId": config["appId"] + ".bench"}, {"repository": "DruHustle/other"}):
                with self.subTest(change=change):
                    manifest.write_text(json.dumps({**config, **change}))
                    with self.assertRaisesRegex(ValueError, "Unexpected mobile release identity"):
                        release.load_config(root)


class SourceGuardTests(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory()
        self.root = Path(self.directory.name) / "repo"
        self.root.mkdir()
        self.work = Path(self.directory.name) / "release"
        self.work.mkdir()
        self.config = {"repository": "DruHustle/fixture", "framework": "capacitor", "mobilePath": "mobile",
                       "scheme": "App", "appId": "eu.onesa.fixture", "generatedNative": False}
        self.record = {"version": "1.2.3", "buildNumber": "17"}
        files = {"mobile/App.ts": "export const value = 1;\n", "backend/policy.ts": "export const allow = false;\n",
                 "package-lock.json": '{"lockfileVersion":3}\n', ".github/workflows/verify.yml": "name: Verify\n",
                 "mobile/android/app/build.gradle": 'versionCode 1\nversionName "1.2.3"\n',
                 "mobile/ios/App/App.xcodeproj/project.pbxproj": "synthetic project\n"}
        for name, text in files.items():
            path = self.root / name
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(text)
        plist = self.root / "mobile/ios/App/App/Info.plist"
        plist.parent.mkdir(parents=True)
        plist.write_bytes(plistlib.dumps({"CFBundleVersion": "1", "CFBundleShortVersionString": "1.2.3"}))
        self.git("init", "-b", "main")
        self.git("config", "user.name", "DruHustle")
        self.git("config", "user.email", "51920419+DruHustle@users.noreply.github.com")
        self.git("add", ".")
        self.git("commit", "-m", "Synthetic source fixture")
        self.sha = self.git("rev-parse", "HEAD").decode().strip()
        source_guard.initialize(self.config, self.work, self.root)

    def tearDown(self):
        self.directory.cleanup()

    def git(self, *args):
        return subprocess.run(["git", *args], cwd=self.root, check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE).stdout

    def test_permitted_counter_stamp_is_bound_and_later_edits_fail(self):
        for platform in ("android", "ios"):
            release.stamp_native(self.config, self.record, platform, self.root, work=self.work)
            self.assertRegex(source_guard.verify(self.config, self.work, self.root), r"^[a-f0-9]{64}$")
        (self.root / "mobile/android/app/build.gradle").write_text('versionCode 18\nversionName "1.2.3"\n')
        with self.assertRaisesRegex(ValueError, "outside the authorized"):
            source_guard.verify(self.config, self.work, self.root)

    def test_app_nonapp_lockfile_and_workflow_edits_are_rejected(self):
        for name in ("mobile/App.ts", "backend/policy.ts", "package-lock.json", ".github/workflows/verify.yml"):
            with self.subTest(path=name):
                path = self.root / name
                original = path.read_bytes()
                path.write_bytes(original + b"unexpected change\n")
                with self.assertRaisesRegex(ValueError, "outside the authorized"):
                    source_guard.verify(self.config, self.work, self.root)
                path.write_bytes(original)

    def test_untracked_source_staged_source_deletion_and_mode_change_are_rejected(self):
        path = self.root / "backend/new.ts"
        path.write_text("new source")
        with self.assertRaisesRegex(ValueError, "untracked source"):
            source_guard.verify(self.config, self.work, self.root)
        self.git("add", "backend/new.ts")
        with self.assertRaisesRegex(ValueError, "index changed"):
            source_guard.verify(self.config, self.work, self.root)
        self.git("reset", "--", "backend/new.ts")
        path.unlink()
        path = self.root / "mobile/App.ts"
        original = path.read_bytes()
        path.unlink()
        with self.assertRaises(ValueError):
            source_guard.verify(self.config, self.work, self.root)
        path.write_bytes(original)
        path.chmod(0o755)
        with self.assertRaises(ValueError):
            source_guard.verify(self.config, self.work, self.root)

    def test_signing_project_scope_cannot_accept_simultaneous_application_edit(self):
        project = self.root / source_guard.project_path(self.config)
        project.write_text("synthetic manual signing settings\n")
        source_guard.verify(self.config, self.work, self.root, stage="app-target-signing", allowed=[source_guard.project_path(self.config)])
        (self.root / "backend/policy.ts").write_text("changed backend source\n")
        with self.assertRaisesRegex(ValueError, "backend/policy.ts"):
            source_guard.verify(self.config, self.work, self.root, stage="app-target-signing", allowed=[source_guard.project_path(self.config)])

    def test_preupload_checks_actual_source_and_never_reaches_ci_after_corruption(self):
        origin = Path(self.directory.name) / "origin.git"
        subprocess.run(["git", "init", "--bare", str(origin)], check=True, stdout=subprocess.PIPE, stderr=subprocess.PIPE)
        self.git("remote", "add", "origin", str(origin))
        self.git("push", "origin", "main")
        env = {"GITHUB_EVENT_NAME": "workflow_dispatch", "GITHUB_REF": "refs/heads/main",
               "GITHUB_REPOSITORY": self.config["repository"], "GITHUB_SHA": self.sha}
        with patch("release.ci_gate.verify") as checks:
            release.check_source(self.config, self.sha, root=self.root, env=env, work=self.work)
        checks.assert_called_once()
        (self.root / "backend/policy.ts").write_text("changed source\n")
        with patch("release.ci_gate.verify") as checks, self.assertRaises(ValueError):
            release.check_source(self.config, self.sha, root=self.root, env=env, work=self.work)
        checks.assert_not_called()


class PackagedPayloadTests(unittest.TestCase):
    def setUp(self):
        self.config = {"framework": "capacitor", "appId": "com.onesa.pasofi"}
        self.embedded = {"appId": "com.onesa.pasofi", "plugins": {"PasoFiCustomerApi": {"origin": "https://pasofi.mobile.onesa.eu"}}}
        self.payload = {"capacitor.config.json": json.dumps(self.embedded).encode(),
                        "public/index.html": b'<script type="module" src="/assets/app.js"></script>',
                        "public/assets/app.js": b"console.log('synthetic application');"}

    def validate_both(self, payload):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            ipa = root / "fixture.ipa"
            with zipfile.ZipFile(ipa, "w") as archive:
                for name, data in payload.items():
                    archive.writestr("Payload/App.app/" + name, data)
            with zipfile.ZipFile(ipa) as archive:
                archive.extractall(root / "unpacked")
            release.inspect_ios_payload(root / "unpacked/Payload/App.app", self.config)
            aab = root / "fixture.aab"
            with zipfile.ZipFile(aab, "w") as archive:
                for name, data in payload.items():
                    archive.writestr("base/assets/" + name, data)
            with zipfile.ZipFile(aab) as archive:
                release.validate_capacitor_payload(self.config, set(archive.namelist()), archive.read, prefix="base/assets/")

    def test_both_packaged_formats_require_config_and_actual_referenced_javascript(self):
        self.validate_both(self.payload)
        for name in self.payload:
            for replacement in (None, b""):
                with self.subTest(path=name, replacement=replacement):
                    payload = dict(self.payload)
                    if replacement is None:
                        del payload[name]
                    else:
                        payload[name] = replacement
                    with self.assertRaises(ValueError):
                        self.validate_both(payload)

    def test_wrong_origin_wrong_app_remote_webview_and_stale_entry_are_rejected(self):
        for mutate in (lambda value: value.update(appId="com.onesa.other"),
                       lambda value: value["plugins"]["PasoFiCustomerApi"].update(origin="https://stale.example"),
                       lambda value: value.update(server={"url": "https://remote.example"})):
            embedded = copy.deepcopy(self.embedded)
            mutate(embedded)
            with self.assertRaises(ValueError):
                self.validate_both({**self.payload, "capacitor.config.json": json.dumps(embedded).encode()})
        for source in ("/assets/missing.js", "https://remote.example/app.js", "../assets/app.js"):
            with self.subTest(source=source), self.assertRaises(ValueError):
                self.validate_both({**self.payload, "public/index.html": ('<script src="' + source + '"></script>').encode()})

    def test_expo_ipa_requires_nonempty_embedded_bundle(self):
        with tempfile.TemporaryDirectory() as directory:
            app = Path(directory) / "Fixture.app"
            app.mkdir()
            with self.assertRaises(ValueError):
                release.inspect_ios_payload(app, {"framework": "expo"})
            (app / "main.jsbundle").write_bytes(b"")
            with self.assertRaises(ValueError):
                release.inspect_ios_payload(app, {"framework": "expo"})
            (app / "main.jsbundle").write_bytes(b"synthetic hermes payload")
            with self.assertRaisesRegex(ValueError, "origin missing"):
                release.inspect_ios_payload(app, {"framework": "expo"})
            (app / "main.jsbundle").write_bytes(b"synthetic https://robot.onesa.eu payload")
            release.inspect_ios_payload(app, {"framework": "expo"})

    def test_android_payload_fails_before_signing_on_empty_or_unrelated_app(self):
        config = release.load_config()
        record = {"version": "1.0.2", "buildNumber": "9"}
        manifest = (
            '<manifest xmlns:android="http://schemas.android.com/apk/res/android" '
            'package="' + config["appId"] + '" android:versionName="1.0.2" android:versionCode="9">'
            '<uses-sdk android:targetSdkVersion="36"/><application/></manifest>'
        ).encode()
        with tempfile.TemporaryDirectory() as directory, patch.dict(release.os.environ, {"BUNDLETOOL_JAR": "fixture"}):
            bundle = Path(directory) / "fixture.aab"
            for payload, reason in [(b"", "Standalone JavaScript missing"), (b"unrelated", "origin missing"),
                                    (b"https://robot.onesa.eu", "ARM64 native payload missing")]:
                with self.subTest(reason=reason), release.zipfile.ZipFile(bundle, "w") as archive:
                    archive.writestr("base/assets/index.android.bundle", payload)
                with patch("release.command", return_value=manifest), self.assertRaisesRegex(ValueError, reason):
                    release.inspect_aab(bundle, config, record, unsigned=True)

    def test_validation_needs_current_main_checks_and_never_uses_store_credentials(self):
        sha = "b" * 40
        with patch("sys.argv", ["release", "validate", "--source-sha", sha]), \
                patch("release.check_source") as check, patch("release.preflight") as preflight, \
                patch("release.write_context") as prepare, patch("upload.upload") as upload:
            release.main()
            check.assert_called_once_with(release.load_config(), sha)
            preflight.assert_not_called()
            prepare.assert_not_called()
            upload.assert_not_called()
            check.side_effect = ValueError("unsuccessful CI")
            with self.assertRaisesRegex(ValueError, "unsuccessful CI"):
                release.main()

    def test_only_publication_shares_the_original_release_queue(self):
        workflow = (release.ROOT / ".github/workflows/mobile-internal-release.yml").read_text()
        group = next(line for line in workflow.splitlines() if line.startswith("  group: "))
        self.assertIn("github.event_name == 'workflow_dispatch' && inputs.platform != 'validate' && ", group)
        self.assertIn("format('mobile-internal-{0}', github.repository) || ", group)
        self.assertIn("format('mobile-check-{0}-{1}', github.event_name, github.ref)", group)
        self.assertIn("cancel-in-progress: ${{ github.event_name == 'pull_request' }}", workflow)

    def test_dispatch_defaults_to_validation_and_publication_requires_a_build_number(self):
        workflow = (release.ROOT / ".github/workflows/mobile-internal-release.yml").read_text()
        self.assertIn("options: [validate, both, android, ios, android-console]\n        default: validate", workflow)
        self.assertIn("inputs.platform == 'validate'", workflow)
        self.assertIn("inputs.platform != 'validate'", workflow)
        qualify = workflow.split("  qualify:", 1)[1].split("\n  android:", 1)[0]
        self.assertNotIn("secrets.", qualify)
        for platform in ("android", "ios"):
            job = workflow.split("\n  " + platform + ":\n", 1)[1].split("    steps:\n", 1)[0]
            condition = ReleaseWorkflowCredentialBoundaryTests.step_condition(job)
            self.assertFalse(ReleaseWorkflowCredentialBoundaryTests.condition(condition, **{"inputs.platform": "validate"}))
            for selected in ("both", platform):
                self.assertTrue(ReleaseWorkflowCredentialBoundaryTests.condition(condition, **{"inputs.platform": selected}))
        with patch("sys.argv", ["release", "source", "--source-sha", "b" * 40]), \
                patch("release.check_source"), self.assertRaises(ValueError):
            release.main()

    def test_only_the_main_apps_release_signing_is_cleared_before_dsl_lock(self):
        build = (release.ROOT / "scripts/mobile_release/build.sh").read_text()
        init = build.split("<<'GRADLE'", 1)[1].split("\nGRADLE", 1)[0]
        self.assertIn("gradle.parent == null", init)
        self.assertIn("project.path == ':app'", init)
        self.assertIn("withPlugin('com.android.application')", init)
        self.assertIn("finalizeDsl", init)
        self.assertIn("dsl.buildTypes.getByName('release').signingConfig = null", init)
        self.assertNotIn("signingConfig =", init.split("gradle.projectsEvaluated {", 1)[1])


class ExactProductCITests(unittest.TestCase):
    def setUp(self):
        self.sha = "a" * 40
        self.config = {"repository": "DruHustle/fixture", "requiredChecks": ["verify", "native"]}
        self.env = {"GITHUB_TOKEN": "synthetic-read-only-token", "GITHUB_RUN_ID": "99"}
        self.checks = [self.check("verify", 1), self.check("native", 2)]
        self.ref = {"ref": "refs/heads/main", "object": {"type": "commit", "sha": self.sha}}
        reader = patch("ci_gate.read_repository", return_value=self.ref)
        self.read_main = reader.start()
        self.addCleanup(reader.stop)

    def test_main_requires_exact_ref_and_commit_after_independent_ci(self):
        for result in (
            None,
            {},
            {**self.ref, "ref": "refs/heads/staging"},
            {**self.ref, "object": None},
            {**self.ref, "object": {"type": "tag", "sha": self.sha}},
            {**self.ref, "object": {"type": "commit", "sha": "b" * 40}},
        ):
            with self.subTest(result=result), self.assertRaisesRegex(ValueError, "current main"):
                self.read_main.return_value = result
                ci_gate.verify(self.config, self.sha, self.env, call=self.call)

    def test_no_anonymous_fallback_if_private_github_access_is_missing(self):
        with self.assertRaisesRegex(ValueError, "Read-only GitHub"):
            ci_gate.verify(self.config, self.sha, {**self.env, "GITHUB_TOKEN": ""}, call=self.call)
        self.read_main.assert_not_called()
        self.read_main.side_effect = ValueError("Access denied")
        with self.assertRaisesRegex(ValueError, "Access denied"):
            ci_gate.verify(self.config, self.sha, self.env, call=self.call)
        self.read_main.assert_called_once_with(
            self.config["repository"], "git/ref/heads/main", self.env["GITHUB_TOKEN"]
        )

    def check(self, name, identifier):
        return {"name": name, "id": identifier, "head_sha": self.sha, "app": {"id": 15368, "slug": "github-actions"},
                "status": "completed", "conclusion": "success",
                "details_url": f"https://github.com/DruHustle/fixture/actions/runs/10/job/{identifier}"}

    def call(self, *args):
        return {"total_count": len(self.checks), "check_runs": self.checks}

    def test_only_successful_exact_source_independent_product_checks_pass(self):
        ci_gate.verify(self.config, self.sha, self.env, call=self.call)
        for status, conclusion in [("queued", None), ("in_progress", None), ("completed", "skipped"),
                                   ("completed", "neutral"), ("completed", "cancelled"), ("completed", "failure")]:
            with self.subTest(status=status, conclusion=conclusion):
                self.checks[1].update(status=status, conclusion=conclusion)
                with self.assertRaisesRegex(ValueError, "native"):
                    ci_gate.verify(self.config, self.sha, self.env, call=self.call)

    def test_missing_forged_wrong_source_and_current_dispatch_checks_cannot_pass(self):
        for mutate in (lambda checks: checks.pop(),
                       lambda checks: checks[1].update(app={"id": 1, "slug": "other"}),
                       lambda checks: checks[1].update(head_sha="b" * 40),
                       lambda checks: checks[1].update(details_url="https://github.com/DruHustle/fixture/actions/runs/99/job/2")):
            self.checks = [self.check("verify", 1), self.check("native", 2)]
            mutate(self.checks)
            with self.assertRaises(ValueError):
                ci_gate.verify(self.config, self.sha, self.env, call=self.call)

    def test_newer_pending_result_blocks_older_success_and_pagination_is_read(self):
        latest = self.check("native", 3)
        latest.update(status="queued", conclusion=None)
        self.checks.append(latest)
        with self.assertRaises(ValueError):
            ci_gate.verify(self.config, self.sha, self.env, call=self.call)
        self.checks.pop()
        pages = []
        def page_call(repository, sha, page, token):
            pages.append(page)
            return {"total_count": 2, "check_runs": [self.checks[page - 1]]}
        ci_gate.verify(self.config, self.sha, self.env, call=page_call)
        self.assertEqual(pages, [1, 2])

    def test_release_jobs_cannot_be_used_as_their_own_product_gate(self):
        with self.assertRaises(ValueError):
            ci_gate.required_checks({"requiredChecks": ["Native source and release contract"]})


class UnknownAppleOutcomeTests(unittest.TestCase):
    def test_cli_failure_is_neutral_and_never_exposes_command_arguments(self):
        with self.assertRaises(ValueError) as caught:
            release.command("python3", "-c", "import sys; sys.exit(7)", "synthetic-secret")
        self.assertNotIn("synthetic-secret", str(caught.exception))
        self.assertNotIn("no upload completed", str(caught.exception))

    def test_altool_help_handles_both_streams_without_signing_environment(self):
        for stdout, stderr in [(b"--p8-file-path <path>", b""), (b"", b"  --p8-file-path=PATH")]:
            with patch.dict(os.environ, {"APP_STORE_CONNECT_PRIVATE_KEY": "synthetic"}), \
                 patch("upload.subprocess.run", return_value=subprocess.CompletedProcess(
                     [], 0, stdout, stderr)) as run:
                upload.require_altool_key_path(upload.altool_help())
                self.assertNotIn("APP_STORE_CONNECT_PRIVATE_KEY", run.call_args.kwargs["env"])

    def test_altool_rejects_missing_partial_failed_and_oversized_help(self):
        for streams in [(b"", b""), (b"--p8-file-", b"path"), (b"--p8-file-path-extra", b"")]:
            with self.assertRaises(ValueError):
                upload.require_altool_key_path(streams)
        for result in [subprocess.CompletedProcess([], 1, b"--p8-file-path", b"synthetic"),
                       subprocess.CompletedProcess([], 0, b"", b"x" * 262145)]:
            with patch("upload.subprocess.run", return_value=result), self.assertRaises(ValueError) as caught:
                upload.altool_help()
            self.assertNotIn("synthetic", str(caught.exception))

    def test_altool_nonzero_timeout_and_interrupt_are_unknown_without_retry(self):
        record = {"appId": "com.onesa.pasofi", "version": "1.2.3", "buildNumber": "17"}
        env = {"APP_STORE_CONNECT_KEY_ID": "SYNTHETIC1", "APP_STORE_CONNECT_ISSUER_ID": "synthetic",
               "APP_STORE_CONNECT_APP_ID": "123"}
        for error in (ValueError("xcrun failed (exit 1)"), subprocess.TimeoutExpired("synthetic-secret", 1), KeyboardInterrupt()):
            with self.subTest(error=type(error).__name__), tempfile.TemporaryDirectory() as directory:
                private = Path(directory)
                with patch.dict(os.environ, env), patch("upload.apple_token", return_value=("synthetic", private / "key.p8")), \
                     patch("upload.verify_apple_destination"), patch("upload.request", return_value={"data": []}), \
                     patch("upload.altool_help", return_value=(b"", b"--p8-file-path")), \
                     patch("upload.command", side_effect=[b"", error]) as command, \
                     self.assertRaisesRegex(ValueError, "Apple upload response unknown") as caught:
                    upload.upload_apple(record, private / "fixture.ipa", private)
                self.assertNotIn("synthetic-secret", str(caught.exception))
                self.assertEqual(sum("--upload-app" in call.args for call in command.call_args_list), 1)

    def test_unknown_receipt_is_preserved_credential_files_removed_and_second_attempt_blocked(self):
        with tempfile.TemporaryDirectory() as directory:
            work = Path(directory)
            artifacts = work / "artifacts"
            artifacts.mkdir()
            artifact = artifacts / "upload.ipa"
            artifact.write_bytes(b"synthetic signed IPA")
            record = {"schema": 1, "repository": "DruHustle/fixture", "appId": "eu.onesa.fixture", "sourceSha": "a" * 40,
                      "version": "1.2.3", "buildNumber": "17"}
            receipt = {**record, "platform": "ios", "artifactSha256": release.sha256(artifact),
                       "preparedSourceSha256": "b" * 64, "distribution": "signed-not-uploaded"}
            path = artifacts / "receipt.json"
            path.write_text(json.dumps(receipt))
            def unknown(record, artifact, private):
                (private / "synthetic.p8").write_text("synthetic credential")
                raise ValueError("Apple upload response unknown")
            with patch("upload.upload_apple", side_effect=unknown) as provider, self.assertRaises(ValueError):
                upload.upload({}, record, "ios", work, source_digest="b" * 64)
            provider.assert_called_once()
            self.assertEqual(json.loads(path.read_text())["distribution"], "upload-started-outcome-unknown")
            self.assertEqual(list(work.glob("provider-credential-*")), [])
            with patch("upload.upload_apple") as provider, self.assertRaises(ValueError):
                upload.upload({}, record, "ios", work, source_digest="b" * 64)
            provider.assert_not_called()
            path.write_text(json.dumps(receipt))
            with patch("upload.upload_apple") as provider, self.assertRaises(ValueError):
                upload.upload({}, record, "ios", work, source_digest="c" * 64)
            provider.assert_not_called()


class ReleaseWorkflowCredentialBoundaryTests(unittest.TestCase):
    @staticmethod
    def condition(expression, **overrides):
        """Evaluate this workflow's boolean/equality subset for dispatch cases."""
        values = {"github.event_name": "workflow_dispatch", "github.repository": "DruHustle/onesa-robot",
                  "github.event.repository.private": False, "vars.ONESA_PRIVATE_HOSTED_VALIDATION_ENABLED": "",
                  "github.ref": "refs/heads/main", "github.run_attempt": "1",
                  "inputs.platform": "android-console", "inputs.play_console_reviewed": True,
                  "env.GOOGLE_PLAY_AUTH_MODE": "workload_identity_federation", "success": True, **overrides}
        expression = re.sub(r"\b(?:github|inputs|env|vars)(?:\.[a-zA-Z_]+)+\b", lambda match: repr(values[match[0]]), expression)
        expression = expression.replace("&&", " and ").replace("||", " or ")
        expression = re.sub(r"\btrue\b", "True", expression)
        expression = re.sub(r"\bfalse\b", "False", expression)
        def evaluate(node):
            if isinstance(node, ast.Constant):
                return node.value
            if isinstance(node, ast.BoolOp) and isinstance(node.op, (ast.And, ast.Or)):
                return (all if isinstance(node.op, ast.And) else any)(evaluate(item) for item in node.values)
            if isinstance(node, ast.Compare) and len(node.ops) == 1 and isinstance(node.ops[0], ast.Eq):
                return evaluate(node.left) == evaluate(node.comparators[0])
            if isinstance(node, ast.Call) and isinstance(node.func, ast.Name) and node.func.id == "success" and not node.args and not node.keywords:
                return values["success"]
            raise AssertionError("Unsupported workflow condition in credential-boundary test")
        return bool(evaluate(ast.parse(expression, mode="eval").body))

    def workflow_jobs(self):
        workflow = (release.ROOT / ".github/workflows/mobile-internal-release.yml").read_text()
        header, jobs_text = workflow.split("\njobs:\n", 1)
        return header, dict(re.findall(r"^  ([a-z_]+):\n(.*?)(?=^  [a-z_]+:\n|\Z)", jobs_text, re.M | re.S))

    @staticmethod
    def step_condition(step):
        return next(line.strip()[4:] for line in step.splitlines() if line.strip().startswith("if: "))

    def test_google_oidc_is_android_only_and_follows_reviewed_prepared_source(self):
        header, jobs = self.workflow_jobs()
        android = jobs["android"]
        self.assertNotIn("id-token:", header + "".join(body for name, body in jobs.items() if name != "android"))
        self.assertRegex(android, r"permissions:\n(?:      [^\n]+\n)*      id-token: write")
        steps = android.split("\n      - ")[1:]
        auth_index = next(index for index, step in enumerate(steps) if "uses: google-github-actions/auth@" in step)
        auth = steps[auth_index]
        for condition in ("env.GOOGLE_PLAY_AUTH_MODE == 'workload_identity_federation'",
                          "inputs.play_console_reviewed == true", "github.run_attempt == '1'"):
            self.assertIn(condition, next(line for line in auth.splitlines() if line.strip().startswith("if:")))
        self.assertIn("create_credentials_file: false", auth)
        self.assertIn("export_environment_variables: false", auth)
        self.assertIn("access_token_scopes: https://www.googleapis.com/auth/androidpublisher", auth)
        self.assertIn("release.py source", steps[auth_index - 1])
        self.assertIn('--work "$RUNNER_TEMP/onesa-mobile-release"', steps[auth_index - 1])
        self.assertTrue(any("release.py sign --platform android" in step for step in steps[:auth_index - 1]))
        self.assertIn("release.py upload --platform android", steps[auth_index + 1])
        self.assertIn("GOOGLE_PLAY_ACCESS_TOKEN: ${{ steps.google_play_auth.outputs.access_token }}", steps[auth_index + 1])

    def test_console_dispatch_keeps_main_gates_and_cannot_select_google_oauth_or_upload(self):
        header, jobs = self.workflow_jobs()
        self.assertIn("options: [validate, both, android, ios, android-console]", header)
        self.assertIn("default: validate", header)
        android = jobs["android"]
        self.assertIn("environment: mobile-internal", android)
        job_condition = self.step_condition(android.split("    steps:\n", 1)[0])
        steps = android.split("\n      - ")[1:]
        auth = next(step for step in steps if "uses: google-github-actions/auth@" in step)
        upload_step = next(step for step in steps if "release.py upload --platform android" in step)
        full_preflight = next(step for step in steps if step.rstrip().endswith("release.py preflight --platform android"))
        console_preflight = next(step for step in steps if "release.py preflight --platform android --signing-only" in step)
        self.assertNotIn("GOOGLE_", console_preflight)
        for platform in ("validate", "both", "android", "ios", "android-console", "unknown"):
            selected = {"inputs.platform": platform}
            with self.subTest(platform=platform):
                self.assertEqual(self.condition(job_condition, **selected), platform in {"both", "android", "android-console"})
                for step in (auth, upload_step, full_preflight):
                    self.assertEqual(self.condition(self.step_condition(step), **selected), platform in {"both", "android"})
                self.assertEqual(self.condition(self.step_condition(console_preflight), **selected), platform == "android-console")
        for invalid in ({"github.event_name": "pull_request"}, {"github.ref": "refs/heads/topic"},
                        {"github.repository": "DruHustle/another-app"}, {"github.event.repository.private": True}):
            with self.subTest(invalid=invalid):
                self.assertFalse(self.condition(job_condition, **invalid))
        # A private repository runs hosted release jobs only after the owner opts in.
        self.assertTrue(self.condition(job_condition, **{"github.event.repository.private": True,
                                                         "vars.ONESA_PRIVATE_HOSTED_VALIDATION_ENABLED": "true"}))

    def test_console_preparation_requires_fresh_review_and_exports_only_after_success(self):
        _, jobs = self.workflow_jobs()
        review = next(step for step in jobs["qualify"].split("\n      - ")[1:] if "PLAY_CONSOLE_REVIEWED:" in step)
        self.assertTrue(self.condition(self.step_condition(review)))
        gate = textwrap.dedent(review.split("        run: |\n", 1)[1])
        for reviewed, attempt, valid in (("true", "1", True), ("false", "1", False), ("true", "2", False), ("true", "", False)):
            with self.subTest(reviewed=reviewed, attempt=attempt):
                result = subprocess.run(["bash", "-c", gate], env={"PLAY_CONSOLE_REVIEWED": reviewed, "GITHUB_RUN_ATTEMPT": attempt},
                                        stdout=subprocess.PIPE, stderr=subprocess.PIPE, timeout=5)
                self.assertEqual(result.returncode == 0, valid)
        steps = jobs["android"].split("\n      - ")[1:]
        direct_index = next(index for index, step in enumerate(steps) if "archive: false" in step)
        direct = steps[direct_index]
        self.assertTrue(self.condition(self.step_condition(direct)))
        self.assertFalse(self.condition(self.step_condition(direct), success=False))
        self.assertFalse(self.condition(self.step_condition(direct), **{"inputs.platform": "android"}))
        self.assertIn("path: ${{ runner.temp }}/onesa-mobile-release/artifacts/upload.aab", direct)
        self.assertIn("if-no-files-found: error", direct)
        source_index = next(index for index, step in enumerate(steps) if "release.py source" in step and '--work "$RUNNER_TEMP/onesa-mobile-release"' in step)
        sign_index = next(index for index, step in enumerate(steps) if "release.py sign --platform android" in step)
        self.assertLess(sign_index, source_index)
        self.assertLess(source_index, direct_index)
        self.assertNotIn("continue-on-error:", "".join(steps[:direct_index + 1]))


if __name__ == "__main__":
    unittest.main()
