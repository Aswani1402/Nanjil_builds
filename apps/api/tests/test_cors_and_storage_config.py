import os

import pytest

from apps.api.src.core.config import _cors_origins
from apps.api.src.main import app
from fastapi.testclient import TestClient


client = TestClient(app)


def test_cors_allows_explicit_local_origin_only():
    allowed = client.options(
        "/api/v1/health",
        headers={
            "Origin": "http://localhost:3000",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert allowed.status_code == 200
    assert allowed.headers.get("access-control-allow-origin") == "http://localhost:3000"

    preview = client.options(
        "/api/v1/health",
        headers={
            "Origin": "https://feature-123.vercel.app",
            "Access-Control-Request-Method": "GET",
        },
    )
    assert "access-control-allow-origin" not in preview.headers


def test_cors_rejects_wildcards_and_requires_production_configuration(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "*")
    with pytest.raises(RuntimeError, match="wildcard"):
        _cors_origins()

    monkeypatch.delenv("CORS_ORIGINS", raising=False)
    monkeypatch.setenv("ENVIRONMENT", "production")
    with pytest.raises(RuntimeError, match="required"):
        _cors_origins()


def test_cors_accepts_explicit_json_origins(monkeypatch):
    monkeypatch.setenv("ENVIRONMENT", "staging")
    monkeypatch.setenv("CORS_ORIGINS", '["https://staging.nanjilbuilds.in"]')
    assert _cors_origins() == ["https://staging.nanjilbuilds.in"]


def test_cors_rejects_origin_with_path(monkeypatch):
    monkeypatch.setenv("CORS_ORIGINS", "https://example.com/app")
    with pytest.raises(RuntimeError, match="invalid"):
        _cors_origins()
