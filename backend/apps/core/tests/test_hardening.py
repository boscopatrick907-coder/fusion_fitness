"""Step 8: liveness check, error tracking and production settings."""
import importlib
import sys

import pytest
from django.core.exceptions import ImproperlyConfigured

from apps.core.errortracking import init_error_tracking


@pytest.mark.django_db
def test_live_answers_without_login(api):
    res = api.get("/api/v1/health/live")
    assert res.status_code == 200 and res.json() == {"status": "ok"}


def test_live_does_not_touch_the_database(api):
    # The host pings this all day; it must not keep the database awake.
    # No `db` fixture here, so any database query would make this test fail.
    assert api.get("/api/v1/health/live").status_code == 200


def test_error_tracking_is_off_without_dsn():
    assert init_error_tracking("") is False
    assert init_error_tracking(None) is False


def test_error_tracking_never_sends_pins_or_personal_data(monkeypatch):
    seen = {}
    monkeypatch.setattr("sentry_sdk.init", lambda **kw: seen.update(kw))
    assert init_error_tracking("https://key@example.invalid/1", release="abc123") is True
    assert seen["send_default_pii"] is False
    assert seen["max_request_body_size"] == "never"  # the login body holds the PIN
    assert seen["release"] == "abc123"


PROD_ENV = {
    "DJANGO_SECRET_KEY": "x" * 60,
    "DJANGO_ALLOWED_HOSTS": "api.example.com",
    "DATABASE_URL": "postgres://u:p@db.example.com:5432/gym",
}


def load_prod(monkeypatch, env):
    for key in ("DJANGO_SECRET_KEY", "DJANGO_ALLOWED_HOSTS", "DATABASE_URL", "SENTRY_DSN"):
        monkeypatch.delenv(key, raising=False)
    for key, value in env.items():
        monkeypatch.setenv(key, value)
    sys.modules.pop("config.settings.prod", None)
    try:
        return importlib.import_module("config.settings.prod")
    finally:
        sys.modules.pop("config.settings.prod", None)


def test_prod_settings_are_safe(monkeypatch):
    prod = load_prod(monkeypatch, PROD_ENV)
    assert prod.DEBUG is False
    assert prod.SECURE_SSL_REDIRECT is True
    assert prod.ALLOWED_HOSTS == ["api.example.com"]
    assert prod.SECURE_REDIRECT_EXEMPT == [r"^api/v1/health/live$"]
    assert prod.DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] is True  # Neon pooler


@pytest.mark.parametrize("missing", ["DJANGO_SECRET_KEY", "DJANGO_ALLOWED_HOSTS", "DATABASE_URL"])
def test_prod_refuses_to_start_without_required_settings(monkeypatch, missing):
    env = {k: v for k, v in PROD_ENV.items() if k != missing}
    with pytest.raises(ImproperlyConfigured):
        load_prod(monkeypatch, env)
