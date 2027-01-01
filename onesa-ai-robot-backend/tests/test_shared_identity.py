"""Real Robot routes with synthetic identity responses; never hosted traffic."""

import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from robot_api import onesa_identity as identity
from robot_api.main import Settings, create_app
from robot_api.safety import Proposal
from robot_api.security import password_hash

PASSWORD = "robot-test-only-legacy-password"
HASH = password_hash(PASSWORD)
ISSUER = "https://account.example.test/api/v1/identity"


def person(*, subject=None, role="operator", mfa=True, admin=False, email="one@example.test"):
    return identity.Identity(
        issuer=ISSUER,
        subject=subject or str(uuid4()),
        email=email,
        name="Synthetic Operator",
        expires_at=int(time.time()) + 3600,
        auth_time=int(time.time()),
        amr=("pwd", "otp") if mfa else ("pwd",),
        roles=("global_admin",) if admin else (),
        applications=("robot",),
        product_roles={"robot": role},
        memberships=(),
    )


class Issuer:
    def __init__(self):
        self.codes, self.tokens = {}, {}
        self.exchanges, self.validations, self.revocations = [], [], []
        self.unavailable = False

    def code(self, principal):
        code = "synthetic-code-" + str(uuid4())
        self.codes[code] = principal
        return code

    def exchange(self, config, code, verifier):
        assert config.issuer == ISSUER and len(verifier) >= 40
        self.exchanges.append((code, verifier))
        if code not in self.codes:
            raise identity.IdentityError("invalid", "Sign in again")
        token = "synthetic-bearer-" + str(uuid4())
        self.tokens[token] = self.codes.pop(code)
        return token

    def validate(self, config, token):
        assert config.product == "robot"
        self.validations.append(token)
        if self.unavailable:
            raise identity.IdentityError("unavailable", "Identity is unavailable", 503)
        if token not in self.tokens:
            raise identity.IdentityError("invalid", "Sign in again")
        principal = self.tokens[token]
        if not principal.global_admin and "robot" not in principal.applications:
            raise identity.IdentityError("access", "Robot access is not enabled", 403)
        return principal

    def revoke(self, config, token, *, all_sessions=False):
        self.revocations.append((token, all_sessions))
        if self.unavailable:
            raise identity.IdentityError("unavailable", "Identity is unavailable", 503)
        principal = self.tokens.pop(token, None)
        if all_sessions and principal:
            self.tokens = {
                key: value
                for key, value in self.tokens.items()
                if value.subject != principal.subject
            }
        return not all_sessions or principal is not None


@pytest.fixture
def environment(tmp_path, monkeypatch):
    issuer = Issuer()
    monkeypatch.setattr(identity, "exchange_code", issuer.exchange)
    monkeypatch.setattr(identity, "validate_session", issuer.validate)
    monkeypatch.setattr(identity, "revoke_session", issuer.revoke)
    config = Settings(
        operator_password_hash=HASH,
        database_path=tmp_path / "synthetic.sqlite3",
        identity_enabled=True,
        identity_issuer=ISSUER,
        identity_client_id="robot-synthetic",
        identity_client_secret="test-only-synthetic-client-secret-" + "x" * 32,
        identity_callback_url="http://localhost:3431/api/v1/auth/identity/callback",
    )
    app = create_app(config)
    with TestClient(app, base_url=config.public_origin) as client:
        client.headers["Origin"] = config.public_origin
        yield app, client, issuer, config


def start(client, *, step_up=False, mobile=False):
    result = client.post("/api/v1/auth/identity/start", json={"step_up": step_up, "mobile": mobile})
    assert result.status_code == 200, result.text
    authorization = result.json()["authorization_url"]
    assert "synthetic-client-secret" not in authorization
    params = parse_qs(urlsplit(authorization).query)
    assert params["code_challenge_method"] == ["S256"]
    return params


def finish(client, issuer, principal, parameters):
    return client.get(
        "/api/v1/auth/identity/callback",
        params={"code": issuer.code(principal), "state": parameters["state"][0], "iss": ISSUER},
        follow_redirects=False,
    )


def finish_mobile(client, issuer, principal, parameters):
    callback = client.get(
        "/api/v1/auth/identity/callback",
        params={
            "code": issuer.code(principal),
            "state": parameters["state"][0],
            "iss": ISSUER,
        },
        follow_redirects=False,
    )
    assert callback.status_code == 303
    returned = urlsplit(callback.headers["location"])
    assert (returned.scheme, returned.netloc, returned.path) == (
        "onesarobot",
        "account",
        "/callback",
    )
    values = parse_qs(returned.query)
    assert values["state"] == parameters["state"]
    return client.post(
        "/api/v1/auth/identity/mobile/exchange",
        json={"state": values["state"][0], "code": values["code"][0]},
    )


def sign_in(client, issuer, principal):
    response = finish(client, issuer, principal, start(client))
    assert response.status_code == 303 and response.headers["location"] == "/console"
    assert "HttpOnly" in response.headers["set-cookie"]
    current = client.get("/api/v1/auth/me")
    assert current.status_code == 200, current.text
    client.headers["X-CSRF-Token"] = current.json()["csrf"]
    return current.json()


def proposal():
    return {
        "command_id": str(uuid4()),
        "issued_at": time.time(),
        "target_radians": 0.1,
        "duration_seconds": 2,
    }


def test_config_is_public_and_legacy_credentials_do_not_bypass_identity(environment):
    _, client, issuer, _ = environment
    assert client.get("/api/v1/auth/identity/config").json() == {
        "enabled": True,
        "account_url": "https://account.example.test/account",
    }
    assert (
        client.post(
            "/api/v1/auth/login",
            json={
                "name": "operator",
                "password": PASSWORD,
            },
        ).status_code
        == 403
    )
    result = sign_in(client, issuer, person())
    assert result["authentication_method"] == "onesa" and result["role"] == "operator"
    assert result["confirmation_expires_at"] > time.time()
    assert "bearer" not in str(result)


def test_native_account_id_is_stable_across_display_changes_and_distinct_subjects(environment):
    _, client, issuer, _ = environment
    original = person()
    first = sign_in(client, issuer, original)
    assert first["id"].startswith("robot_") and len(first["id"]) == 70
    changed = replace(original, name="Renamed Operator", email="renamed@example.test")
    second = sign_in(client, issuer, changed)
    assert second["name"] == changed.name and second["id"] == first["id"]
    third = sign_in(client, issuer, replace(original, subject=str(uuid4())))
    assert third["name"] == first["name"] and third["id"] != first["id"]
    assert original.subject not in first["id"] and original.email not in first["id"]


@pytest.mark.parametrize(
    "failure",
    [
        "missing_cookie",
        "wrong_cookie",
        "duplicate",
        "redirect",
        "wrong_issuer",
        "expired",
        "provider_error",
    ],
)
def test_callback_is_browser_bound_and_exact(environment, failure):
    app, client, issuer, _ = environment
    state = start(client)["state"][0]
    query = [("code", issuer.code(person())), ("state", state)]
    if failure in ("missing_cookie", "wrong_cookie"):
        client.cookies.clear()
        if failure == "wrong_cookie":
            client.cookies.set("robot_identity", "wrong", path="/api/v1/auth/identity")
    if failure == "duplicate":
        query.append(("state", state))
    if failure == "redirect":
        query.append(("return_to", "https://attacker.example"))
    if failure == "wrong_issuer":
        query.append(("iss", "https://attacker.example"))
    if failure == "expired":
        for key, value in app.state.sim.identity_flows.items():
            app.state.sim.identity_flows[key] = replace(value, expires=time.time() - 1)
    if failure == "provider_error":
        query.append(("error", "server_error"))
    response = client.get("/api/v1/auth/identity/callback", params=query, follow_redirects=False)
    assert response.headers["location"] == "/console?identity=failed"
    assert not issuer.exchanges
    assert client.get("/api/v1/auth/me").status_code == 401


REFUSALS = [
    ("Onesa email verification is required.", "email"),
    ("Onesa access is unavailable for this application.", "access"),
    # A cancel, a changed sentence or no sentence never claims a reason.
    ("User cancelled private-provider-detail", None),
    ("onesa email verification is required.", None),
    (None, None),
]


def refuse(client, state, description):
    params = [("error", "access_denied"), ("state", state)]
    if description is not None:
        params.append(("error_description", description))
    return client.get("/api/v1/auth/identity/callback", params=params, follow_redirects=False)


@pytest.mark.parametrize("bound", [True, False])
@pytest.mark.parametrize("description, outcome", REFUSALS)
def test_provider_refusal_reports_a_fixed_outcome_without_exchange(
    environment, bound, description, outcome
):
    app, client, issuer, _ = environment
    state = start(client)["state"][0]
    if not bound:
        client.cookies.set("robot_identity", "wrong", path="/api/v1/auth/identity")
    response = refuse(client, state, description)
    assert response.status_code == 303
    expected = outcome if bound and outcome else "failed"
    assert response.headers["location"] == "/console?identity=" + expected
    assert not issuer.exchanges
    assert bool(app.state.sim.identity_flows) is not bound
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize("description, outcome", REFUSALS)
def test_native_refusal_returns_only_a_fixed_code(environment, description, outcome):
    _, client, issuer, _ = environment
    state = start(client, mobile=True)["state"][0]
    response = refuse(client, state, description)
    assert response.status_code == 303
    assert response.headers["location"] == (
        f"onesarobot://account/callback?state={state}&error={outcome or 'cancelled'}"
    )
    assert not issuer.exchanges


def test_consumed_callback_cannot_create_a_second_session(environment):
    app, client, issuer, _ = environment
    parameters = start(client)
    assert finish(client, issuer, person(), parameters).headers["location"] == "/console"
    assert (
        finish(client, issuer, person(), parameters).headers["location"]
        == "/console?identity=failed"
    )
    assert len(app.state.sim.identity_sessions) == 1


def test_confirmation_requires_current_mfa_and_explicit_review(environment):
    _, client, issuer, _ = environment
    principal = person(mfa=False)
    sign_in(client, issuer, principal)
    assert client.post("/api/v1/reset", json={"password": PASSWORD}).status_code == 403
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 403
    parameters = start(client, step_up=True)
    assert parameters["prompt"] == ["login"] and parameters["max_age"] == ["0"]
    assert parameters["acr_values"] == ["urn:onesa:mfa"]
    response = finish(client, issuer, replace(principal, amr=("pwd", "otp")), parameters)
    assert response.headers["location"] == "/console"
    current = client.get("/api/v1/auth/me").json()
    client.headers["X-CSRF-Token"] = current["csrf"]
    assert client.post("/api/v1/reset", json={}).status_code == 403
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    assert issuer.revocations[-1][1] is False


def test_step_up_cannot_switch_identity_or_refresh_old_authentication(environment):
    _, client, issuer, _ = environment
    principal = person()
    sign_in(client, issuer, principal)
    for substitute in (person(), replace(principal, auth_time=int(time.time()) - 301)):
        parameters = start(client, step_up=True)
        response = finish(client, issuer, substitute, parameters)
        assert response.headers["location"] == "/console?identity=failed"
        assert client.get("/api/v1/auth/me").status_code == 200


@pytest.mark.parametrize("authority", ["permission", "humanoid_pending", "running_task"])
def test_normal_account_switch_retires_start_bound_session_without_callback_cookie(
    environment, authority
):
    app, client, issuer, _ = environment
    old = sign_in(client, issuer, person(admin=True))
    old_cookie = client.cookies.get("robot_session")
    assert old_cookie
    if authority == "permission":
        revision = client.get("/api/v1/admin/physical-operation").json()["revision"]
        result = client.post(
            "/api/v1/admin/physical-operation/allow",
            json={"confirmed": True, "expected_revision": revision},
        )
        assert result.status_code == 200 and app.state.sim.physical_permission_owner
    else:
        assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
        if authority == "humanoid_pending":
            result = client.post(
                "/api/v1/humanoid/proposals",
                json={
                    "command_id": str(uuid4()),
                    "issued_at": time.time(),
                    "duration_seconds": 2,
                    "targets": {"head_yaw": 0.1},
                },
            )
            assert result.status_code == 201 and app.state.sim.humanoid.pending
        else:
            created = client.post("/api/v1/tasks", json=proposal()).json()
            result = client.post(f"/api/v1/tasks/{created['id']}/approve", json={"confirmed": True})
            assert result.status_code == 200 and app.state.sim.active
    parameters = start(client)
    # Preserve the Lax transaction cookie while simulating Strict-cookie omission.
    for cookie in list(client.cookies.jar):
        if cookie.name == "robot_session":
            client.cookies.delete(cookie.name, domain=cookie.domain, path=cookie.path)
    assert (
        finish(client, issuer, person(role="viewer"), parameters).headers["location"] == "/console"
    )
    current = client.get("/api/v1/auth/me")
    assert current.status_code == 200 and current.json()["role"] == "viewer"
    assert len(app.state.sim.identity_sessions) == 1
    assert app.state.sim.physical_permission_owner is None
    assert app.state.sim.humanoid.pending is None and app.state.sim.humanoid.active is None
    assert app.state.sim.active is None
    assert client.portal.call(lambda: app.state.sim.stopped)
    assert issuer.revocations[-1][1] is False
    captured = {"Cookie": f"robot_session={old_cookie}", "X-CSRF-Token": old["csrf"]}
    assert client.get("/api/v1/auth/me", headers=captured).status_code == 401
    assert (
        client.post("/api/v1/reset", headers=captured, json={"confirmed": True}).status_code == 401
    )


def test_subject_ownership_never_links_accounts_by_email(environment):
    app, client, issuer, _ = environment
    first = person(email="shared-contact@example.test")
    sign_in(client, issuer, first)
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    created = client.post("/api/v1/tasks", json=proposal())
    assert created.status_code == 201
    identifier = created.json()["id"]
    owner = client.portal.call(
        lambda: app.state.sim.db.execute(
            "SELECT owner FROM tasks WHERE id=?",
            (identifier,),
        ).fetchone()[0]
    )
    assert owner.startswith("sso:") and first.email not in owner
    client.cookies.clear()
    sign_in(client, issuer, person(email=first.email))
    assert client.get("/api/v1/tasks").json() == {"tasks": []}
    response = client.post(f"/api/v1/tasks/{identifier}/approve", json={"confirmed": True})
    assert response.status_code == 404


def test_viewer_reads_but_cannot_operate_or_administer(environment):
    _, client, issuer, _ = environment
    current = sign_in(client, issuer, person(role="viewer"))
    assert current["role"] == "viewer"
    assert client.get("/api/v1/status").status_code == 200
    assert client.post("/api/v1/heartbeat").status_code == 200
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 403
    assert client.post("/api/v1/tasks", json=proposal()).status_code == 403
    assert client.get("/api/v1/admin/physical-operation").status_code == 403
    assert client.post("/api/v1/stop").status_code == 403
    assert client.get("/api/v1/edge/audit").status_code == 403


@pytest.mark.parametrize("role", ["operator", "administrator"])
def test_edge_audit_stays_available_to_people_who_operate(environment, role):
    _, client, issuer, _ = environment
    sign_in(client, issuer, person(role=role))
    assert client.get("/api/v1/edge/audit").status_code == 200


def running_work(app, client, kind):
    """Start work that outlasts the test; supervision is not under test here."""
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    if kind == "task":
        created = client.post("/api/v1/tasks", json={**proposal(), "duration_seconds": 10})
        identifier = created.json()["id"]
        path, body = f"/api/v1/tasks/{identifier}/approve", {"confirmed": True}
    else:
        identifier = str(uuid4())
        created = client.post(
            "/api/v1/humanoid/proposals",
            json={
                "command_id": identifier,
                "issued_at": time.time(),
                "duration_seconds": 30,
                "targets": {"head_yaw": 0.1},
            },
        )
        path = f"/api/v1/humanoid/proposals/{identifier}/approve"
        body = {"confirmed": True, "expected_plan_sha256": created.json()["plan_sha256"]}
    approved = client.post(path, json=body)
    assert approved.status_code == 200, approved.text

    def supervise():
        if kind == "task":
            app.state.sim.active["heartbeat"] += 3600
        else:
            app.state.sim.humanoid.active.heartbeat += 3600

    client.portal.call(supervise)
    return identifier


def working(app, client):
    sim = app.state.sim
    return client.portal.call(lambda: not sim.stopped and bool(sim.active or sim.humanoid.active))


@pytest.mark.parametrize("kind", ["task", "humanoid"])
def test_viewer_cannot_stop_or_identify_another_persons_work(environment, kind):
    app, client, issuer, _ = environment
    operator = person()
    csrf = sign_in(client, issuer, operator)["csrf"]
    cookie = client.cookies.get("robot_session")
    identifier = running_work(app, client, kind)
    epoch = app.state.sim.stop_epoch
    client.cookies.clear()
    sign_in(client, issuer, person(role="viewer"))

    assert client.post("/api/v1/stop").status_code == 403
    cancelled = client.post(f"/api/v1/tasks/{identifier}/cancel")
    assert cancelled.status_code == 403
    assert working(app, client) and app.state.sim.stop_epoch == epoch

    # The viewer sees that the shared simulator works, never whose command it is.
    status = client.get("/api/v1/status").json()
    humanoid = client.get("/api/v1/humanoid/state").json()
    assert status["active"] is (kind == "task") and status["active_task"] is None
    assert humanoid["active"] is (kind == "humanoid") and humanoid["active_command"] is None
    assert not humanoid["owns_active"] and identifier not in str([status, humanoid])

    client.cookies.clear()
    client.cookies.set("robot_session", cookie, path="/api/v1")
    client.headers["X-CSRF-Token"] = csrf
    status = client.get("/api/v1/status").json()
    humanoid = client.get("/api/v1/humanoid/state").json()
    assert identifier in (status["active_task"], humanoid["active_command"])
    assert client.post("/api/v1/stop").status_code == 200
    assert not working(app, client) and app.state.sim.stop_epoch > epoch
    status = client.get("/api/v1/status").json()
    assert status["stopped"] and not status["active"] and status["active_task"] is None


@pytest.mark.parametrize("role", ["viewer", "operator", "administrator"])
@pytest.mark.parametrize("recheck", ["unavailable", "refused"])
def test_early_stop_follows_the_session_role_when_the_recheck_fails(environment, role, recheck):
    app, client, issuer, _ = environment
    principal = person(role=role)
    sign_in(client, issuer, principal)
    client.portal.call(lambda: app.state.sim.db.execute("UPDATE safety SET stopped=0"))
    if recheck == "unavailable":
        issuer.unavailable = True
    else:
        issuer.tokens.clear()
    response = client.post("/api/v1/stop")
    assert response.status_code == (503 if recheck == "unavailable" else 401)
    assert client.portal.call(lambda: app.state.sim.stopped) is (role != "viewer")


def test_stop_uses_the_role_confirmed_by_the_recheck(environment):
    app, client, issuer, _ = environment
    principal = person(role="viewer")
    sign_in(client, issuer, principal)

    def become(role):
        client.portal.call(lambda: app.state.sim.db.execute("UPDATE safety SET stopped=0"))
        for token in issuer.tokens:
            issuer.tokens[token] = replace(principal, product_roles={"robot": role})

    become("operator")
    assert client.post("/api/v1/stop").status_code == 200
    assert client.portal.call(lambda: app.state.sim.stopped)
    # A Stop sent before Robot learns of a demotion still fails on the safe side.
    become("viewer")
    assert client.post("/api/v1/stop").status_code == 403
    assert client.portal.call(lambda: app.state.sim.stopped)
    become("viewer")
    assert client.post("/api/v1/stop").status_code == 403
    assert not client.portal.call(lambda: app.state.sim.stopped)


def test_humanoid_history_belongs_to_stable_subject_and_never_shared_email(environment):
    app, client, issuer, _ = environment
    first = person(email="shared-contact@example.test")
    sign_in(client, issuer, first)
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    command_id = str(uuid4())
    created = client.post(
        "/api/v1/humanoid/proposals",
        json={
            "command_id": command_id,
            "issued_at": time.time(),
            "duration_seconds": 2,
            "targets": {"head_yaw": 0.1},
        },
    )
    assert created.status_code == 201, created.text
    assert client.post("/api/v1/stop").status_code == 200
    history = client.get("/api/v1/humanoid/state").json()["history"]
    assert [plan["request"]["command_id"] for plan in history] == [command_id]
    client.cookies.clear()
    sign_in(client, issuer, person(email=first.email))
    assert client.get("/api/v1/humanoid/state").json()["history"] == []
    client.cookies.clear()
    sign_in(client, issuer, replace(first, email="changed-contact@example.test"))
    history = client.get("/api/v1/humanoid/state").json()["history"]
    assert [plan["request"]["command_id"] for plan in history] == [command_id]
    # Detailed history has a fixed retention cap; ownership metadata follows it.
    client.portal.call(lambda: app.state.sim.humanoid.history.clear())
    assert client.get("/api/v1/humanoid/state").json()["history"] == []
    assert not app.state.sim.identity_humanoid_owners


def test_inspection_approval_records_actual_shared_mfa_and_stable_actor(environment):
    app, client, issuer, _ = environment
    principal = person()
    sign_in(client, issuer, principal)
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    created = client.post(
        "/api/v1/missions",
        json={
            "command_id": str(uuid4()),
            "robot_profile_id": "sim-inspector",
            "scenario": "normal",
            "seed": 101,
        },
    )
    assert created.status_code == 201, created.text
    detail = created.json()
    approved = client.post(
        f"/api/v1/missions/{detail['id']}/approve",
        json={"confirmed": True, "expected_plan_sha256": detail["record"]["plan_sha256"]},
    )
    assert approved.status_code == 200, approved.text
    event = next(
        value for value in approved.json()["record"]["events"] if value["kind"] == "approved"
    )
    owner = client.portal.call(
        lambda: app.state.sim.db.execute(
            "SELECT owner FROM tasks WHERE id=?", (detail["id"],)
        ).fetchone()[0]
    )
    assert event["actor"] == owner.removeprefix("sso:")
    assert len(event["actor"]) == 64 and principal.email not in event["actor"]
    assert event["detail"] == "Onesa MFA and explicit exact-plan approval"


def test_viewers_leave_places_for_people_who_operate(environment):
    app, client, issuer, _ = environment

    def fill():
        app.state.sim.db.executemany(
            "INSERT INTO sessions VALUES (?,?,?,?)",
            [(f"viewer-{n}", "csrf", time.time() + 600, f"viewer-{n}") for n in range(80)],
        )
        app.state.sim.db.commit()

    client.portal.call(fill)
    refused = finish(client, issuer, person(role="viewer"), start(client))
    assert refused.headers["location"] == "/console?identity=failed"
    assert client.get("/api/v1/auth/me").status_code == 401
    sign_in(client, issuer, person())
    assert client.post("/api/v1/stop").status_code == 200


def test_global_admin_uses_existing_permission_guard_and_revocation(environment):
    app, client, issuer, _ = environment
    principal = person(admin=True)
    current = sign_in(client, issuer, principal)
    assert current["role"] == "administrator" and current["global_administrator"]
    before = client.get("/api/v1/admin/physical-operation").json()
    response = client.post(
        "/api/v1/admin/physical-operation/allow",
        json={
            "confirmed": True,
            "expected_revision": before["revision"],
        },
    )
    assert response.status_code == 200
    assert response.json()["physical_actuation"] is False
    assert response.json()["controller_connection"] == "not_connected"
    for token in issuer.tokens:
        issuer.tokens[token] = replace(principal, roles=(), product_roles={"robot": "operator"})
    assert client.get("/api/v1/admin/physical-operation").status_code == 403
    assert app.state.sim.physical_permission_owner is None


def test_canonical_product_administrator_maps_to_robot_admin_without_enabling_hardware(environment):
    app, client, issuer, _ = environment
    principal = person(role="administrator")
    current = sign_in(client, issuer, principal)
    assert current["role"] == "administrator" and not current["global_administrator"]
    before = client.get("/api/v1/admin/physical-operation").json()
    response = client.post(
        "/api/v1/admin/physical-operation/allow",
        json={"confirmed": True, "expected_revision": before["revision"]},
    )
    assert response.status_code == 200
    assert response.json()["physical_actuation"] is False
    assert response.json()["controller_connection"] == "not_connected"


def test_entitlement_removal_revokes_local_session_and_stops_work(environment):
    app, client, issuer, _ = environment
    principal = person()
    sign_in(client, issuer, principal)
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    created = client.post("/api/v1/tasks", json=proposal()).json()
    response = client.post(f"/api/v1/tasks/{created['id']}/approve", json={"confirmed": True})
    assert response.status_code == 200
    assert app.state.sim.active is not None
    for token in issuer.tokens:
        issuer.tokens[token] = replace(principal, applications=())
    assert client.get("/api/v1/status").status_code == 403
    assert app.state.sim.active is None and client.portal.call(lambda: app.state.sim.stopped)
    assert client.get("/api/v1/auth/me").status_code == 401


def test_request_rechecks_local_revocation_after_identity_network_wait(environment, monkeypatch):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person())
    entered, release = threading.Event(), threading.Event()

    def waiting(config, token):
        entered.set()
        assert release.wait(5)
        return issuer.validate(config, token)

    monkeypatch.setattr(identity, "validate_session", waiting)
    with ThreadPoolExecutor(max_workers=1) as pool:
        response = pool.submit(client.post, "/api/v1/reset", json={"confirmed": True})
        assert entered.wait(5)

        def revoke():
            app.state.sim.db.execute("DELETE FROM sessions")
            app.state.sim.db.commit()
            app.state.sim.identity_sessions.clear()

        client.portal.call(revoke)
        release.set()
        assert response.result(timeout=5).status_code == 401
    assert client.portal.call(lambda: app.state.sim.stopped)


@pytest.mark.parametrize("kind", ["joint", "inspection"])
def test_stop_then_reset_cannot_resume_an_approval_waiting_on_identity(
    environment, monkeypatch, kind
):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person())
    assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
    if kind == "joint":
        created = client.post("/api/v1/tasks", json=proposal()).json()
        path = f"/api/v1/tasks/{created['id']}/approve"
        approval = {"confirmed": True}
    else:
        created = client.post(
            "/api/v1/missions",
            json={
                "command_id": str(uuid4()),
                "robot_profile_id": "sim-inspector",
                "scenario": "normal",
                "seed": 101,
            },
        ).json()
        path = f"/api/v1/missions/{created['id']}/approve"
        approval = {"confirmed": True, "expected_plan_sha256": created["record"]["plan_sha256"]}
    entered, release = threading.Event(), threading.Event()
    calls = 0

    def waiting(config, token):
        nonlocal calls
        calls += 1
        # The fourth live validation follows the durable running acknowledgement,
        # immediately before execution starts. Other requests remain independent.
        if calls == 4:
            entered.set()
            assert release.wait(5)
        return issuer.validate(config, token)

    monkeypatch.setattr(identity, "validate_session", waiting)
    with ThreadPoolExecutor(max_workers=1) as pool:
        response = pool.submit(client.post, path, json=approval)
        try:
            assert entered.wait(5)
            assert client.post("/api/v1/stop").status_code == 200
            # Reset is an explicit new action, never permission for the previous
            # pending approval to resume after its identity response arrives.
            assert client.post("/api/v1/reset", json={"confirmed": True}).status_code == 200
        finally:
            release.set()
        assert response.result(timeout=5).status_code == 409
    assert app.state.sim.active is None
    assert client.portal.call(lambda: app.state.sim.stopped)
    stored = client.portal.call(
        lambda: app.state.sim.db.execute(
            "SELECT state FROM tasks WHERE id=?", (created["id"],)
        ).fetchone()[0]
    )
    assert stored == "cancelled"


def test_logout_clears_local_authority_and_requests_global_signout(environment):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person())
    response = client.post("/api/v1/auth/logout")
    assert response.json()["status"] == "signed_out"
    assert response.json()["identity_signed_out"] is True
    assert issuer.revocations[-1][1] is True
    assert not app.state.sim.identity_sessions
    assert client.get("/api/v1/auth/me").status_code == 401


def test_identity_outage_never_prevents_local_signout(environment):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person())
    issuer.unavailable = True
    response = client.post("/api/v1/auth/logout")
    assert response.status_code == 200 and response.json()["identity_signed_out"] is False
    assert not app.state.sim.identity_sessions
    assert client.get("/api/v1/auth/me").status_code == 401


def test_expired_central_grant_does_not_claim_global_signout(environment):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person())
    issuer.tokens.clear()
    response = client.post("/api/v1/auth/logout")
    assert response.status_code == 200 and response.json()["identity_signed_out"] is False
    assert not app.state.sim.identity_sessions
    assert client.get("/api/v1/auth/me").status_code == 401


@pytest.mark.parametrize("role", ["viewer", "operator", "administrator"])
def test_stop_takes_effect_before_waiting_for_central_identity(environment, monkeypatch, role):
    app, client, issuer, _ = environment
    sign_in(client, issuer, person(role=role))
    client.portal.call(lambda: app.state.sim.db.execute("UPDATE safety SET stopped=0"))
    assert not client.portal.call(lambda: app.state.sim.stopped)
    operates = role != "viewer"
    entered, release = threading.Event(), threading.Event()

    def waiting(config, token):
        entered.set()
        assert release.wait(5)
        return issuer.validate(config, token)

    monkeypatch.setattr(identity, "validate_session", waiting)
    with ThreadPoolExecutor(max_workers=1) as pool:
        response = pool.submit(client.post, "/api/v1/stop")
        assert entered.wait(5)
        assert client.portal.call(lambda: app.state.sim.stopped) is operates
        release.set()
        assert response.result(timeout=5).status_code == (200 if operates else 403)
    assert client.portal.call(lambda: app.state.sim.stopped) is operates


def test_identity_mode_preserves_hardware_and_callback_configuration_boundaries(environment):
    _, _, _, config = environment
    values = config.model_dump()
    with pytest.raises(ValidationError):
        Settings(**{**values, "actuation_enabled": True})
    with pytest.raises(ValidationError):
        Settings(**{**values, "identity_callback_url": "https://attacker.example/callback"})


def test_mobile_identity_step_up_requires_same_subject_and_fresh_mfa(environment):
    app, client, issuer, _ = environment
    original = person(mfa=False)
    sign_in(client, issuer, original)
    before = client.get("/api/v1/auth/me").json()
    parameters = start(client, step_up=True, mobile=True)
    assert parameters["prompt"] == ["login"]
    assert parameters["max_age"] == ["0"]
    assert parameters["acr_values"] == ["urn:onesa:mfa"]
    assert parameters["state"][0].startswith("native_")
    completed = finish_mobile(
        client, issuer, person(subject=original.subject, mfa=True), parameters
    )
    assert completed.status_code == 200, completed.text
    current = client.get("/api/v1/auth/me")
    assert current.status_code == 200
    assert current.json()["authentication_method"] == "onesa"
    assert current.json()["confirmation_expires_at"] > time.time()
    assert current.json()["csrf"] != before["csrf"]
    assert len(app.state.sim.identity_sessions) == 1


@pytest.mark.parametrize("replacement", ["different_subject", "missing_mfa"])
def test_mobile_step_up_rejects_wrong_subject_or_missing_mfa_without_replacing_session(
    environment, replacement
):
    app, client, issuer, _ = environment
    original = person(mfa=False)
    sign_in(client, issuer, original)
    parameters = start(client, step_up=True, mobile=True)
    principal = (
        person(subject=str(uuid4()), mfa=True)
        if replacement == "different_subject"
        else person(subject=original.subject, mfa=False)
    )
    response = finish_mobile(client, issuer, principal, parameters)
    assert response.status_code == 401
    current = client.get("/api/v1/auth/me")
    assert current.status_code == 200
    assert current.json()["confirmation_expires_at"] is None
    assert len(app.state.sim.identity_sessions) == 1


def test_expired_proposal_does_not_block_identity_step_up(environment):
    app, client, issuer, _ = environment
    principal = person(mfa=True)
    sign_in(client, issuer, principal)
    reset = client.post("/api/v1/reset", json={"confirmed": True})
    assert reset.status_code == 200, reset.text
    assert client.post("/api/v1/auth/logout").status_code == 200
    principal = person(subject=principal.subject, mfa=False)
    sign_in(client, issuer, principal)
    created = client.post("/api/v1/tasks", json=proposal())
    assert created.status_code == 201, created.text
    task_id = created.json()["id"]
    sim = app.state.sim

    def expire():
        row = sim.db.execute("SELECT proposal FROM tasks WHERE id=?", (task_id,)).fetchone()
        stale = Proposal.model_validate_json(row["proposal"]).model_copy(
            update={"issued_at": time.time() - 16}
        )
        sim.db.execute(
            "UPDATE tasks SET proposal=? WHERE id=?",
            (stale.model_dump_json(), task_id),
        )
        sim.db.commit()

    client.portal.call(expire)
    parameters = start(client, step_up=True)
    assert parameters["prompt"] == ["login"]
    assert parameters["acr_values"] == ["urn:onesa:mfa"]
    history = client.get("/api/v1/tasks").json()["tasks"]
    task = next(item for item in history if item["id"] == task_id)
    assert (task["state"], task["reason"]) == ("cancelled", "proposal_expired")
