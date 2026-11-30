from unittest import mock

import pytest
from django.core.exceptions import ValidationError

from apps.core.exceptions import api_exception_handler
from apps.core.phone import normalize_phone


@pytest.mark.parametrize(
    "raw, expected",
    [
        ("690000000", "+237690000000"),
        ("6 90 00 00 00", "+237690000000"),
        ("237690000000", "+237690000000"),
        ("+237 690-000-000", "+237690000000"),
        ("00237690000000", "+237690000000"),
        ("+33 6 12 34 56 78", "+33612345678"),
    ],
)
def test_phone_numbers_are_normalized(raw, expected):
    assert normalize_phone(raw) == expected


@pytest.mark.parametrize("raw", ["", "abc", "12345", None, "+0123456789"])
def test_invalid_phone_numbers_are_rejected(raw):
    with pytest.raises(ValidationError):
        normalize_phone(raw)


# --- Health -------------------------------------------------------------------

def test_health_ok(api, db):
    res = api.get("/api/v1/health")
    assert res.status_code == 200
    assert res.json()["status"] == "ok"
    assert res.json()["database"] == "ok"


def test_health_reports_database_failure(api, db):
    with mock.patch("apps.core.views.connection") as conn:
        conn.cursor.side_effect = Exception("database is down")
        res = api.get("/api/v1/health")
    assert res.status_code == 503
    assert res.json()["database"] == "error"


# --- Error format: always {code, message, details} --------------------------------

def test_not_authenticated_uses_error_format(api, db):
    res = api.get("/api/v1/auth/me")
    assert res.status_code == 401
    body = res.json()
    assert body["code"] == "not_authenticated"
    assert body["message"]
    assert body["details"] == {}


def test_validation_error_lists_fields(api, db):
    res = api.post("/api/v1/auth/login", {}, format="json")
    assert res.status_code == 400
    body = res.json()
    assert body["code"] == "validation_error"
    assert "phone" in body["details"] and "pin" in body["details"]


def test_unknown_url_returns_json_404(api, db):
    res = api.get("/api/v1/does-not-exist")
    assert res.status_code == 404
    assert res.json()["code"] == "not_found"


def test_unexpected_error_returns_clean_500():
    res = api_exception_handler(RuntimeError("bug"), {"view": None})
    assert res.status_code == 500
    assert res.data["code"] == "server_error"
    assert "bug" not in res.data["message"]  # never leak internals


# --- Filters in the address never crash the server ------------------------------

@pytest.mark.parametrize(
    "url",
    [
        "/api/v1/members?gym=abc",
        "/api/v1/members?gym=-1",
        "/api/v1/services?gym=abc",
        "/api/v1/services?type=gym",
        "/api/v1/plans?service=abc",
        "/api/v1/plans?gym=1.5",
        "/api/v1/staff?gym=abc",
        "/api/v1/staff?role=boss",
    ],
)
def test_bad_filters_give_400_not_500(client_for, main_manager, url):
    res = client_for(main_manager).get(url)
    assert res.status_code == 400
    assert res.json()["code"] == "validation_error"
