"""
A retried payment request (same client_uuid) never records money twice.
Covers selling, renewing and hall rental.
"""
import uuid
from datetime import date

import pytest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Service
from apps.members.models import Member
from apps.payments.models import Payment
from apps.subscriptions.models import Subscription

TODAY = date(2026, 12, 3)


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch):
    # Patch Django's own clock, not `today` in our modules: a module that imports
    # `today` while it is patched would keep the fake date for later tests.
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *args, **kwargs: TODAY)


@pytest.fixture
def mm(client_for, main_manager):
    return client_for(main_manager)


@pytest.fixture
def member(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa", phone="690320001", created_by=main_manager)


@pytest.fixture
def hall(gym):
    return Service.objects.create(gym=gym, name="Hall", type=Service.ServiceType.RENTAL)


def sale(member, plan, key):
    return {"member": member.id, "plan": plan.id, "method": "cash", "client_uuid": key}


def test_retried_sale_returns_the_first_result(mm, member, plan):
    key = str(uuid.uuid4())
    first = mm.post("/api/v1/subscriptions", sale(member, plan, key), format="json")
    again = mm.post("/api/v1/subscriptions", sale(member, plan, key), format="json")
    assert first.status_code == 201 and again.status_code == 201
    assert again.json() == first.json()
    assert again["Idempotent-Replayed"] == "true" and not first.has_header("Idempotent-Replayed")
    assert Payment.objects.count() == 1 and Subscription.objects.count() == 1
    assert AuditLog.objects.filter(model="payments.Payment", action="create").count() == 1


def test_retried_renewal_extends_only_once(mm, member, plan):
    sub_id = mm.post("/api/v1/subscriptions", sale(member, plan, str(uuid.uuid4())),
                     format="json").json()["subscription"]["id"]
    key = str(uuid.uuid4())
    url = f"/api/v1/subscriptions/{sub_id}/renew"
    first = mm.post(url, {"method": "cash", "client_uuid": key}, format="json").json()
    again = mm.post(url, {"method": "cash", "client_uuid": key}, format="json")
    assert again.status_code == 200 and again["Idempotent-Replayed"] == "true"
    assert again.json()["payment"]["id"] == first["payment"]["id"]
    assert Subscription.objects.get(pk=sub_id).end_date == date(2027, 2, 1)  # +30 +30, not +90
    assert Payment.objects.count() == 2


def test_retried_rental_is_recorded_once(mm, hall):
    body = {"service": hall.id, "amount": 50000, "method": "cash", "customer_name": "Club",
            "client_uuid": str(uuid.uuid4())}
    first = mm.post("/api/v1/payments", body, format="json")
    again = mm.post("/api/v1/payments", body, format="json")
    assert first.status_code == again.status_code == 201
    assert again.json()["id"] == first.json()["id"] and again["Idempotent-Replayed"] == "true"
    assert Payment.objects.count() == 1


def test_rental_race_returns_the_winner(mm, hall, monkeypatch):
    # Simulate two copies arriving together: the first check misses, the database catches it.
    import apps.payments.services as services

    body = {"service": hall.id, "amount": 50000, "method": "cash", "customer_name": "Club",
            "client_uuid": str(uuid.uuid4())}
    first = mm.post("/api/v1/payments", body, format="json").json()
    real = services.find_replay
    calls = {"n": 0}

    def miss_once(**kw):
        calls["n"] += 1
        return None if calls["n"] == 1 else real(**kw)

    monkeypatch.setattr(services, "find_replay", miss_once)
    again = mm.post("/api/v1/payments", body, format="json")
    assert again.status_code == 201 and again.json()["id"] == first["id"]
    assert Payment.objects.count() == 1


def test_same_key_for_a_different_payment_is_refused(mm, member, plan, hall):
    key = str(uuid.uuid4())
    mm.post("/api/v1/subscriptions", sale(member, plan, key), format="json")
    res = mm.post("/api/v1/payments", {"service": hall.id, "amount": 1000, "method": "cash",
                                       "customer_name": "Club", "client_uuid": key}, format="json")
    assert res.status_code == 409 and res.json()["code"] == "idempotency_conflict"
    assert Payment.objects.count() == 1


def test_same_rental_key_with_another_amount_is_refused(mm, hall):
    body = {"service": hall.id, "amount": 50000, "method": "cash", "customer_name": "Club",
            "client_uuid": str(uuid.uuid4())}
    mm.post("/api/v1/payments", body, format="json")
    res = mm.post("/api/v1/payments", {**body, "amount": 60000}, format="json")
    assert res.status_code == 409 and res.json()["code"] == "idempotency_conflict"


def test_another_staff_members_key_is_refused(client_for, make_user, gym, mm, hall):
    body = {"service": hall.id, "amount": 50000, "method": "cash", "customer_name": "Club",
            "client_uuid": str(uuid.uuid4())}
    mm.post("/api/v1/payments", body, format="json")
    other = make_user(User.Role.MAIN_MANAGER, phone="690000055", gyms=[gym])
    res = client_for(other).post("/api/v1/payments", body, format="json")
    assert res.status_code == 409 and Payment.objects.count() == 1


def test_without_a_key_nothing_changes(mm, hall):
    body = {"service": hall.id, "amount": 50000, "method": "cash", "customer_name": "Club"}
    mm.post("/api/v1/payments", body, format="json")
    mm.post("/api/v1/payments", body, format="json")
    assert Payment.objects.count() == 2  # two real bookings are allowed


def test_invalid_key_is_refused(mm, hall):
    res = mm.post("/api/v1/payments", {"service": hall.id, "amount": 1000, "method": "cash",
                                       "customer_name": "Club", "client_uuid": "not-a-uuid"}, format="json")
    assert res.status_code == 400


def test_replay_header_is_readable_by_the_app(settings):
    assert "Idempotent-Replayed" in settings.CORS_EXPOSE_HEADERS
