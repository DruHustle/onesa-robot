"""Managed-identity session renewal with real signed synthetic tokens; never hosted traffic."""

import json
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import replace
from urllib.parse import parse_qs, urlsplit
from uuid import uuid4

import httpx
import jwt
import pytest
from cryptography.hazmat.primitives.asymmetric import rsa
from fastapi.testclient import TestClient
from pydantic import ValidationError

from robot_api import managed_oidc
from robot_api import onesa_identity as identity
from robot_api.main import IdentitySession, Settings, create_app
from robot_api.managed_oidc import NS
from robot_api.security import password_hash

ISSUER = "https://auth.example.test/"
AUDIENCE = "https://api.robot.example"
CLIENT = "robot-synthetic"
SECRET = "test-only-synthetic-client-secret-" + "x" * 32
KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
JWKS = json.dumps(
    {"keys": [{**json.loads(jwt.algorithms.RSAAlgorithm.to_jwk(KEY.public_key())), "kid": "k"}]}
)


class Provider:
    """Synthetic Auth0-compatible token endpoint with rotating refresh tokens."""

    def __init__(self):
        self.codes: dict[str, tuple[str, str, str]] = {}
        self.refresh_tokens: dict[str, tuple[str, str]] = {}
        self.refreshes = 0
        self.revoked: list[str] = []
        self.denied: set[str] = set()
        self.unavailable = False
        self.lifetime = 30  # Inside the renewal window, so the next request renews.
        self.delay = 0.0
        self.lock = threading.Lock()

    def pair(self, user: str, role: str, nonce: str | None) -> dict[str, str]:
        now = int(time.time())
        shared = {"iss": ISSUER, "sub": "auth0|" + user, "iat": now + self.lifetime - 300}
        access = {
            **shared,
            "exp": now + self.lifetime,
            "aud": AUDIENCE,
            NS + "products": ["robot"],
            NS + "roles": [role],
            NS + "user_id": user,
        }
        profile = {
            **shared,
            "exp": now + 36000,
            "aud": CLIENT,
            "email_verified": True,
            "email": "member@example.test",
            "name": "Synthetic Member",
            "auth_time": now,
            **({"nonce": nonce} if nonce else {}),
        }
        return {
            k: jwt.encode(v, KEY, algorithm="RS256", headers={"kid": "k"})
            for k, v in [("access_token", access), ("id_token", profile)]
        }

    def issue(self, user: str, role: str, nonce: str | None, offline: bool) -> dict[str, str]:
        result = {**self.pair(user, role, nonce), "token_type": "Bearer"}
        if offline:
            token = "rt-" + uuid4().hex + uuid4().hex
            self.refresh_tokens[token] = (user, role)
            result["refresh_token"] = token
        return result

    def request(self, config, endpoint, *, data=None, body=None, client=None):
        assert config.issuer == ISSUER and endpoint == "oauth/token"
        if data["grant_type"] == "authorization_code":
            user, role, nonce = self.codes.pop(data["code"])
            return self.issue(user, role, nonce, offline=True)
        assert data["grant_type"] == "refresh_token" and data["onesa_product"] == "robot"
        time.sleep(self.delay)
        with self.lock:
            self.refreshes += 1
            if self.unavailable:
                raise identity.IdentityError("identity_unavailable", "Unavailable", 503)
            holder = self.refresh_tokens.pop(data["refresh_token"], None)
            if holder is None or holder[0] in self.denied:
                raise identity.IdentityError("identity_rejected", "Refused")
            return self.issue(*holder, nonce=None, offline=True)

    def revoke(self, config, token, client=None):
        self.revoked.append(token)
        self.refresh_tokens.pop(token, None)
        return True


def settings(tmp_path, **changes):
    return Settings(
        operator_password_hash=password_hash("robot-test-only-legacy-password"),
        database_path=tmp_path / "synthetic.sqlite3",
        identity_enabled=True,
        identity_issuer=ISSUER,
        identity_client_id=CLIENT,
        identity_client_secret=SECRET,
        identity_callback_url="http://localhost:3431/api/v1/auth/identity/callback",
        identity_audience=AUDIENCE,
        identity_public_jwks=JWKS,
        identity_mapping_issuer="https://legacy.example/api/v1/identity",
        identity_account_url="https://account.example.test/",
        **{"identity_renewal_enabled": True, **changes},
    )


@pytest.fixture
def environment(tmp_path, monkeypatch):
    provider = Provider()
    monkeypatch.setattr(managed_oidc, "_request", provider.request)
    monkeypatch.setattr(managed_oidc, "revoke_refresh", provider.revoke)
    config = settings(tmp_path)
    app = create_app(config)
    with TestClient(app, base_url=config.public_origin) as client:
        client.headers["Origin"] = config.public_origin
        yield app, client, provider, config


def sign_in(client, provider, *, role="operator", user=None):
    started = client.post("/api/v1/auth/identity/start", json={"step_up": False, "mobile": False})
    assert started.status_code == 200, started.text
    query = parse_qs(urlsplit(started.json()["authorization_url"]).query)
    assert "offline_access" in query["scope"][0].split()
    code = "synthetic-code-" + uuid4().hex
    provider.codes[code] = (user or str(uuid4()), role, query["nonce"][0])
    callback = client.get(
        "/api/v1/auth/identity/callback",
        params={"code": code, "state": query["state"][0], "iss": ISSUER},
        follow_redirects=False,
    )
    assert callback.headers["location"] == "/console", callback.headers["location"]
    return callback


def query(client, app, sql, params=()):
    def run():
        rows = [tuple(row) for row in app.state.sim.db.execute(sql, params).fetchall()]
        app.state.sim.db.commit()
        return rows

    return client.portal.call(run)


def live(app) -> IdentitySession:
    (session,) = app.state.sim.identity_sessions.values()
    return session


def test_renewal_keeps_a_session_past_its_access_token(environment):
    app, client, provider, config = environment
    callback = sign_in(client, provider)
    assert f"Max-Age={config.identity_session_max_seconds}" in callback.headers["set-cookie"]
    first = live(app).refresh_token
    me = client.get("/api/v1/auth/me")
    assert me.status_code == 200, me.text
    assert provider.refreshes == 1 and live(app).refresh_token not in {None, first}
    assert first not in provider.refresh_tokens  # Rotated: the old token is spent.
    # The renewed pair is still a 300 s token; the idle window slides instead.
    (expires,) = query(client, app, "SELECT expires FROM sessions")[0]
    assert expires > time.time() + config.session_seconds - 60
    provider.lifetime = 240
    assert client.get("/api/v1/auth/me").status_code == 200
    assert provider.refreshes == 2
    assert client.get("/api/v1/auth/me").status_code == 200
    assert provider.refreshes == 2  # Fresh tokens are not renewed again.


def test_refresh_tokens_stay_in_server_memory(environment):
    app, client, provider, _ = environment
    callback = sign_in(client, provider)
    token = live(app).refresh_token
    assert token and token not in callback.headers["set-cookie"]
    me = client.get("/api/v1/auth/me")
    assert live(app).refresh_token not in me.text and token not in me.text
    assert "refresh_token" not in repr(live(app)) and "rt-" not in repr(live(app))
    (row,) = query(client, app, "SELECT * FROM sessions")
    assert not any(isinstance(v, str) and v.startswith("rt-") for v in tuple(row))


def test_concurrent_requests_rotate_once(environment):
    app, client, provider, _ = environment
    sign_in(client, provider)
    provider.delay = 0.3
    with ThreadPoolExecutor(4) as pool:
        statuses = list(pool.map(lambda _: client.get("/api/v1/auth/me").status_code, range(4)))
    assert statuses == [200] * 4
    assert provider.refreshes == 1  # A reused rotating token would revoke the family.


def test_removed_grant_ends_the_session_at_renewal(environment):
    app, client, provider, _ = environment
    user = str(uuid4())
    sign_in(client, provider, user=user)
    provider.denied.add(user)
    assert client.get("/api/v1/auth/me").status_code == 401
    assert app.state.sim.identity_sessions == {}
    assert client.get("/api/v1/auth/me").status_code == 401


def test_outage_keeps_a_valid_token_and_retries(environment):
    app, client, provider, _ = environment
    sign_in(client, provider)
    provider.unavailable = True
    assert client.get("/api/v1/auth/me").status_code == 200
    assert client.get("/api/v1/auth/me").status_code == 200
    assert provider.refreshes == 2
    provider.unavailable = False
    assert client.get("/api/v1/auth/me").status_code == 200
    assert provider.refreshes == 3


def test_outage_after_expiry_fails_closed_without_ending_the_session(environment):
    app, client, provider, _ = environment
    sign_in(client, provider)
    session = live(app)
    session.principal = replace(session.principal, expires_at=int(time.time()) - 1)
    provider.unavailable = True
    assert client.get("/api/v1/auth/me").status_code == 503
    assert live(app) is session
    provider.unavailable = False
    assert client.get("/api/v1/auth/me").status_code == 200


def test_administrators_keep_the_token_lifetime(environment):
    app, client, provider, _ = environment
    user = str(uuid4())
    # Administrator access needs fresh MFA, which a refresh cannot carry.
    original = provider.pair

    def with_mfa(user, role, nonce):
        pair = original(user, role, nonce)
        claims = jwt.decode(pair["access_token"], options={"verify_signature": False})
        claims[NS + "mfa_time"] = int(time.time())
        pair["access_token"] = jwt.encode(claims, KEY, algorithm="RS256", headers={"kid": "k"})
        return pair

    provider.pair = with_mfa
    callback = sign_in(client, provider, role="admin", user=user)
    assert "Max-Age=" in callback.headers["set-cookie"]
    assert f"Max-Age={28800}" not in callback.headers["set-cookie"]
    session = live(app)
    assert session.refresh_token is None
    wait_for(lambda: len(provider.revoked) == 1)
    (expires,) = query(client, app, "SELECT expires FROM sessions")[0]
    assert expires <= session.principal.expires_at
    assert client.get("/api/v1/auth/me").status_code == 200
    assert provider.refreshes == 0


def test_absolute_limit_ends_a_renewable_session(environment):
    app, client, provider, config = environment
    sign_in(client, provider)
    live(app).started -= config.identity_session_max_seconds
    assert client.get("/api/v1/auth/me").status_code == 401
    assert app.state.sim.identity_sessions == {}


def wait_for(condition):
    deadline = time.monotonic() + 5
    while not condition():
        assert time.monotonic() < deadline
        time.sleep(0.02)


def test_logout_revokes_the_refresh_token(environment):
    app, client, provider, _ = environment
    sign_in(client, provider)
    client.headers["X-CSRF-Token"] = client.get("/api/v1/auth/me").json()["csrf"]
    token = live(app).refresh_token
    assert client.post("/api/v1/auth/logout", json={}).status_code == 200
    wait_for(lambda: token in provider.revoked)
    assert app.state.sim.identity_sessions == {}


def test_idle_expiry_revokes_the_refresh_token(environment):
    app, client, provider, _ = environment
    sign_in(client, provider)
    token = live(app).refresh_token
    query(client, app, "UPDATE sessions SET expires=?", (time.time() - 1,))
    assert client.get("/api/v1/auth/me").status_code == 401
    wait_for(lambda: token in provider.revoked)


def test_renewal_is_off_by_default_and_needs_managed_identity(tmp_path, monkeypatch):
    provider = Provider()
    monkeypatch.setattr(managed_oidc, "_request", provider.request)
    monkeypatch.setattr(managed_oidc, "revoke_refresh", provider.revoke)
    config = settings(tmp_path, identity_renewal_enabled=False)
    app = create_app(config)
    with TestClient(app, base_url=config.public_origin) as client:
        client.headers["Origin"] = config.public_origin
        started = client.post("/api/v1/auth/identity/start", json={"step_up": False})
        params = parse_qs(urlsplit(started.json()["authorization_url"]).query)
        assert "offline_access" not in params["scope"][0].split()
        code = "synthetic-code-" + uuid4().hex
        provider.codes[code] = (str(uuid4()), "operator", params["nonce"][0])
        client.get(
            "/api/v1/auth/identity/callback",
            params={"code": code, "state": params["state"][0], "iss": ISSUER},
            follow_redirects=False,
        )
        (session,) = app.state.sim.identity_sessions.values()
        assert session.refresh_token is None  # An unrequested token is discarded.
        wait_for(lambda: len(provider.revoked) == 1)
        (expires,) = query(client, app, "SELECT expires FROM sessions")[0]
        assert expires <= session.principal.expires_at
    with pytest.raises(ValidationError):
        Settings(
            operator_password_hash=password_hash("robot-test-only-legacy-password"),
            identity_renewal_enabled=True,
        )


def config_only():
    return identity.IdentityConfig(
        ISSUER,
        CLIENT,
        SECRET,
        "https://ai.example/callback",
        "robot",
        False,
        AUDIENCE,
        JWKS,
        "https://legacy.example/api/v1/identity",
        "https://admin.example/account",
    )


def test_refresh_requires_rotation_and_a_valid_pair():
    config, provider = config_only(), Provider()
    pair = provider.pair(str(uuid4()), "viewer", None)

    def respond(payload):
        def handler(request):
            assert request.url.path == "/oauth/token"
            assert parse_qs(request.content.decode())["grant_type"] == ["refresh_token"]
            return httpx.Response(200, json=payload)

        return httpx.Client(transport=httpx.MockTransport(handler))

    token = "rt-" + "a" * 40
    with respond({**pair, "token_type": "Bearer", "refresh_token": "rt-" + "b" * 40}) as c:
        packed, successor = managed_oidc.refresh(config, token, c)
    assert successor == "rt-" + "b" * 40 and json.loads(packed).keys() == {
        "access_token",
        "id_token",
    }
    for payload in (
        {**pair, "token_type": "Bearer"},
        {**pair, "token_type": "Bearer", "refresh_token": token},
        {**pair, "token_type": "Bearer", "refresh_token": "short"},
        {
            **pair,
            "access_token": "invalid",
            "token_type": "Bearer",
            "refresh_token": "rt-" + "c" * 40,
        },
    ):
        with respond(payload) as c, pytest.raises(identity.IdentityError):
            managed_oidc.refresh(config, token, c)
    with pytest.raises(identity.IdentityError):
        managed_oidc.refresh(config, "bad token", None)


def test_refresh_token_revocation_is_bounded_and_best_effort():
    config, seen = config_only(), []

    def handler(request):
        seen.append(parse_qs(request.content.decode()))
        assert request.url.path == "/oauth/revoke" and "authorization" in request.headers
        return httpx.Response(200)

    with httpx.Client(transport=httpx.MockTransport(handler)) as c:
        assert managed_oidc.revoke_refresh(config, "rt-" + "a" * 40, c)
        assert not managed_oidc.revoke_refresh(config, "bad token", c)
    assert seen == [{"token": ["rt-" + "a" * 40], "token_type_hint": ["refresh_token"]}]

    def broken(request):
        raise httpx.ConnectError("synthetic outage")

    with httpx.Client(transport=httpx.MockTransport(broken)) as c:
        assert not managed_oidc.revoke_refresh(config, "rt-" + "a" * 40, c)
