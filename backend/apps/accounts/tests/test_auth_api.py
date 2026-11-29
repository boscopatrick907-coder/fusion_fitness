from datetime import timedelta

import pytest
from django.utils import timezone

from apps.accounts.models import AuthToken, User
from apps.accounts.views import LoginRateThrottle

# Real commits (like production) instead of one wrapping test transaction:
# the login view deliberately runs outside a request transaction, and we want
# to prove failed attempts are really saved to the database.
pytestmark = pytest.mark.django_db(transaction=True)

LOGIN = "/api/v1/auth/login"
ME = "/api/v1/auth/me"
LOGOUT = "/api/v1/auth/logout"


def login(api, phone, pin, **extra):
    return api.post(LOGIN, {"phone": phone, "pin": pin, **extra}, format="json")


def test_login_returns_token_and_user(api, main_manager, gym):
    res = login(api, "690000002", "1234")
    assert res.status_code == 200
    body = res.json()
    assert body["token"]
    assert body["user"]["role"] == "main_manager"
    assert body["user"]["gyms"] == [{"id": gym.id, "name": "Bonamoussadi", "city": "Douala"}]


def test_login_accepts_phone_typed_any_way(api, main_manager):
    assert login(api, "+237 690 00 00 02", "1234").status_code == 200


def test_token_gives_access_to_me(api, main_manager):
    token = login(api, "690000002", "1234").json()["token"]
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {token}")
    res = api.get(ME)
    assert res.status_code == 200
    assert res.json()["phone"] == "+237690000002"


def test_wrong_pin_and_unknown_phone_get_same_answer(api, main_manager):
    wrong_pin = login(api, "690000002", "9999")
    unknown = login(api, "699999999", "1234")
    assert wrong_pin.status_code == unknown.status_code == 401
    assert wrong_pin.json() == unknown.json()
    assert wrong_pin.json()["code"] == "invalid_credentials"


def test_account_locks_after_repeated_wrong_pins(api, main_manager, settings):
    for _ in range(settings.LOGIN_MAX_FAILED_ATTEMPTS):
        assert login(api, "690000002", "9999").status_code == 401
    # Now even the correct PIN is refused
    res = login(api, "690000002", "1234")
    assert res.status_code == 403
    assert res.json()["code"] == "account_locked"
    main_manager.refresh_from_db()
    assert main_manager.is_locked()


def test_failed_attempts_are_saved_despite_error_response(api, main_manager):
    """Guards the non-atomic login view: the counter must not be rolled back."""
    login(api, "690000002", "9999")
    login(api, "690000002", "9999")
    main_manager.refresh_from_db()
    assert main_manager.failed_login_attempts == 2


def test_lock_expires(api, main_manager):
    main_manager.locked_until = timezone.now() - timedelta(minutes=1)
    main_manager.save()
    assert login(api, "690000002", "1234").status_code == 200


def test_successful_login_resets_failed_counter(api, main_manager):
    login(api, "690000002", "9999")
    login(api, "690000002", "1234")
    main_manager.refresh_from_db()
    assert main_manager.failed_login_attempts == 0


def test_inactive_user_cannot_log_in(api, main_manager):
    main_manager.is_active = False
    main_manager.save()
    assert login(api, "690000002", "1234").json()["code"] == "invalid_credentials"


def test_deactivating_user_ends_their_sessions(client_for, main_manager):
    c = client_for(main_manager)
    main_manager.is_active = False
    main_manager.save()
    assert c.get(ME).status_code == 401


def test_expired_token_is_rejected(api, main_manager):
    token, raw = AuthToken.issue(main_manager)
    AuthToken.objects.filter(pk=token.pk).update(expires_at=timezone.now() - timedelta(seconds=1))
    api.credentials(HTTP_AUTHORIZATION=f"Bearer {raw}")
    assert api.get(ME).status_code == 401


def test_garbage_token_is_rejected(api, db):
    api.credentials(HTTP_AUTHORIZATION="Bearer not-a-real-token")
    res = api.get(ME)
    assert res.status_code == 401
    assert res.json()["code"] == "authentication_failed"


def test_logout_ends_only_this_session(api, client_for, main_manager):
    phone_a = client_for(main_manager)
    phone_b = client_for(main_manager)
    assert phone_a.post(LOGOUT).status_code == 204
    assert phone_a.get(ME).status_code == 401
    assert phone_b.get(ME).status_code == 200


def test_same_phone_in_two_orgs_needs_organization(api, make_user, other_org, org):
    make_user(User.Role.MAIN_MANAGER, phone="690000020")
    make_user(User.Role.MAIN_MANAGER, phone="690000020", organization=other_org)
    res = login(api, "690000020", "1234")
    assert res.status_code == 400
    assert res.json()["code"] == "organization_required"
    res = login(api, "690000020", "1234", organization=other_org.id)
    assert res.status_code == 200
    assert res.json()["user"]["organization"]["id"] == other_org.id


def test_login_is_rate_limited_per_ip(api, main_manager, monkeypatch):
    monkeypatch.setattr(LoginRateThrottle, "THROTTLE_RATES", {"login": "3/min"})
    for _ in range(3):
        login(api, "690000002", "1234")
    res = login(api, "690000002", "1234")
    assert res.status_code == 429
    assert res.json()["code"] == "throttled"


def test_owner_me_lists_every_gym(client_for, owner, gym, other_gym):
    res = client_for(owner).get(ME)
    assert {g["name"] for g in res.json()["gyms"]} == {"Bonamoussadi", "Akwa"}


@pytest.mark.parametrize("method, url", [("post", LOGOUT), ("get", ME)])
def test_auth_endpoints_require_login(api, db, method, url):
    assert getattr(api, method)(url).status_code == 401
