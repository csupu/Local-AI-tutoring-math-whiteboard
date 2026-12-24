"""Service tests: storage, isolation between accounts, and request guards."""
import importlib
import sys

import pytest
from fastapi.testclient import TestClient


def build(monkeypatch, tmp_path, edition):
    monkeypatch.setenv("MATHTUTOR_EDITION", edition)
    monkeypatch.setenv("MATHTUTOR_DATA", str(tmp_path))
    for name in [n for n in sys.modules if n == "main" or n == "app" or n.startswith("app.")]:
        del sys.modules[name]
    return importlib.import_module("main").app


@pytest.fixture
def local(monkeypatch, tmp_path):
    with TestClient(build(monkeypatch, tmp_path, "local")) as client:
        yield client


@pytest.fixture
def hosted(monkeypatch, tmp_path):
    return build(monkeypatch, tmp_path, "hosted")


def record(updated, title="A", **extra):
    return {"kind": "session", "id": "s1", "updated": updated, "data": {"title": title}, **extra}


def test_records_keep_the_newest_edit(local):
    local.post("/api/records", json=[record(20, "new")])
    local.post("/api/records", json=[record(10, "old")])
    page = local.get("/api/records").json()
    assert [r["data"]["title"] for r in page["records"]] == ["new"]
    assert local.get(f"/api/records?since={page['cursor']}").json()["records"] == []
    local.post("/api/records", json=[record(30, deleted=True)])
    assert local.get(f"/api/records?since={page['cursor']}").json()["records"][0]["deleted"]


def test_bad_record_rolls_back(local):
    assert local.post("/api/records", json=[record(1), {**record(1), "kind": "nope"}]).status_code == 422
    assert local.get("/api/records").json()["records"] == []


def test_math_endpoint_and_timeout(local, monkeypatch):
    assert local.post("/api/math/check", json={"lines": ["2x=8", "x=4"]}).json()["result"]["overall"] == "verified"
    assert "error" in local.post("/api/math/nope", json={}).json()
    monkeypatch.setattr(sys.modules["app.mathapi"], "TIME_LIMIT", 0)
    assert local.post("/api/math/check", json={"lines": ["x=1"]}).json()["detail"] == "timeout"
    monkeypatch.setattr(sys.modules["app.mathapi"], "TIME_LIMIT", 20)
    assert "result" in local.post("/api/math/check", json={"lines": ["x=1"]}).json()


def test_local_guards(local):
    assert local.get("/api/info", headers={"host": "evil.example"}).status_code == 421
    assert local.get("/api/records", headers={"sec-fetch-site": "cross-site"}).status_code == 403
    assert local.get("/api/system").json()["memory"] > 0


def test_companion_needs_origin_and_code(local):
    origin = "https://tutor.example"
    cross = {"origin": origin, "sec-fetch-site": "cross-site"}
    assert local.get("/api/system", headers=cross).status_code == 403
    code = local.put("/api/companion", json={"origin": origin}).json()["code"]
    assert local.get("/api/system", headers=cross).status_code == 403
    good = {**cross, "authorization": f"Bearer {code}"}
    reply = local.get("/api/system", headers=good)
    assert reply.status_code == 200 and reply.headers["access-control-allow-origin"] == origin
    assert local.get("/api/system", headers={**good, "origin": "https://other.example"}).status_code == 403
    assert local.get("/api/records", headers=good).status_code == 403
    assert local.post("/api/ollama/api/delete", headers=good, json={}).status_code == 403
    assert local.put("/api/companion", json={"origin": "javascript:alert(1)"}).status_code == 422


def test_deleting_an_account_signs_out_every_device(hosted):
    login = {"name": "eve", "password": "correct horse"}
    with TestClient(hosted) as laptop, TestClient(hosted) as phone:
        laptop.post("/api/account/signup", json=login)
        phone.post("/api/account/login", json=login)
        laptop.post("/api/records", json=[record(5, "private")])
        assert laptop.delete("/api/account").status_code == 200
        assert phone.post("/api/records", json=[record(6, "left behind")]).status_code == 401


def test_versions_match():
    import json
    from pathlib import Path

    from app.config import VERSION
    assert json.loads(Path(__file__).parents[2].joinpath("frontend/package.json").read_text("utf-8"))["version"] == VERSION


def test_accounts_are_isolated(hosted):
    with TestClient(hosted) as one, TestClient(hosted) as two:
        assert one.get("/api/records").status_code == 401
        one.post("/api/account/signup", json={"name": "ada", "password": "correct horse"})
        two.post("/api/account/signup", json={"name": "bob", "password": "battery staple"})
        assert two.post("/api/account/signup", json={"name": "ADA", "password": "battery staple"}).status_code == 409
        one.post("/api/records", json=[record(5, "private")])
        assert two.get("/api/records").json()["records"] == []
        assert len(one.get("/api/records").json()["records"]) == 1
        one.post("/api/account/logout")
        assert one.get("/api/records").status_code == 401
        assert one.post("/api/account/login", json={"name": "ada", "password": "wrong password"}).status_code == 401
        assert one.post("/api/account/login", json={"name": "nobody", "password": "wrong password"}).status_code == 401
        one.post("/api/account/login", json={"name": "ada", "password": "correct horse"})
        assert len(one.get("/api/records").json()["records"]) == 1
        one.delete("/api/account")
        assert one.post("/api/account/login", json={"name": "ada", "password": "correct horse"}).status_code == 401


def test_hosted_hides_local_features_and_limits(hosted):
    with TestClient(hosted) as client:
        for path in ("/api/system", "/api/companion", "/api/chatgpt"):
            assert client.get(path).status_code == 404
        assert client.post("/api/shutdown").status_code in (404, 405)
        codes = [client.post("/api/account/login", json={"name": "ada", "password": "wrong password"}).status_code for _ in range(12)]
        assert codes[-1] == 429


def test_chatgpt_login_uses_pkce_and_hides_tokens(local):
    url = local.post("/api/chatgpt/login").json()["url"]
    assert "code_challenge_method=S256" in url and "dynamic_agent_client" in url and "verifier" not in url
    assert local.get("/auth/callback?state=forged&code=x").status_code == 400
    assert local.get("/api/chatgpt").json() == {"signed_in": False, "email": None, "plan": False}
    assert local.post("/api/chatgpt/responses", json={"model": "m", "input": []}).status_code == 401
