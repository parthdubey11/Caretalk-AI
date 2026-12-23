from types import SimpleNamespace

import pytest
from fastapi import HTTPException

from app.core import rate_limit as rate_limit_module
from app.core.rate_limit import rate_limit


class _FakeSettings:
    rate_limit_per_minute = 3


def _fake_request(ip: str = "203.0.113.5"):
    return SimpleNamespace(client=SimpleNamespace(host=ip))


def test_requests_under_the_limit_pass(monkeypatch):
    monkeypatch.setattr(rate_limit_module, "get_settings", lambda: _FakeSettings())
    rate_limit_module._hits.clear()
    req = _fake_request("198.51.100.1")
    for _ in range(3):
        rate_limit(req)  # should not raise


def test_requests_over_the_limit_are_rejected(monkeypatch):
    monkeypatch.setattr(rate_limit_module, "get_settings", lambda: _FakeSettings())
    rate_limit_module._hits.clear()
    req = _fake_request("198.51.100.2")
    for _ in range(3):
        rate_limit(req)
    with pytest.raises(HTTPException) as exc_info:
        rate_limit(req)
    assert exc_info.value.status_code == 429


def test_different_clients_have_independent_limits(monkeypatch):
    monkeypatch.setattr(rate_limit_module, "get_settings", lambda: _FakeSettings())
    rate_limit_module._hits.clear()
    for _ in range(3):
        rate_limit(_fake_request("198.51.100.3"))
    # A different client IP should not be affected by the first client's usage.
    rate_limit(_fake_request("198.51.100.4"))
