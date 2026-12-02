"""Payments: rule 6 (never deleted, cancelled with a reason) and who sees which money."""
from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.core.models import ProtectedRecordError
from apps.members.models import Member
from apps.payments.models import Payment

URL = "/api/v1/payments"


@pytest.fixture
def paid(client_for, main_manager, gym, plan):
    """A member who bought the weight room plan: returns the payment id."""
    member = Member.objects.create(gym=gym, name="Awa", phone="690200001", created_by=main_manager)
    res = client_for(main_manager).post(
        "/api/v1/subscriptions", {"member": member.id, "plan": plan.id, "method": "cash"}, format="json"
    )
    return res.json()["payment"]["id"]


def cancel(client, pid, reason="Entered twice by mistake"):
    return client.post(f"{URL}/{pid}/cancel", {"reason": reason}, format="json")


def test_main_manager_cancels_with_reason(client_for, main_manager, paid):
    res = cancel(client_for(main_manager), paid)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "cancelled"
    assert body["cancel_reason"] == "Entered twice by mistake"
    assert body["cancelled_by"] == main_manager.id and body["cancelled_at"]
    assert Payment.objects.filter(pk=paid).exists()  # kept, not deleted


def test_cancel_is_audited_with_before_and_after(client_for, main_manager, paid):
    cancel(client_for(main_manager), paid)
    entry = AuditLog.objects.get(model="payments.Payment", action="cancel")
    assert entry.before["status"] == "valid" and entry.after["status"] == "cancelled"
    assert entry.user == main_manager


@pytest.mark.parametrize("reason", ["", "  ", "no"])
def test_reason_is_required(client_for, main_manager, paid, reason):
    res = cancel(client_for(main_manager), paid, reason=reason)
    assert res.status_code == 400
    assert Payment.objects.get(pk=paid).status == "valid"


def test_cannot_cancel_twice(client_for, main_manager, paid):
    c = client_for(main_manager)
    cancel(c, paid)
    res = cancel(c, paid)
    assert res.status_code == 409 and res.json()["code"] == "already_cancelled"


def test_service_manager_cannot_cancel(client_for, make_user, gym, plan, paid):
    sm = make_user(User.Role.SERVICE_MANAGER, phone="690000077", gyms=[gym])
    UserService.objects.create(user=sm, service=plan.service)
    assert cancel(client_for(sm), paid).status_code == 403


def test_owner_cannot_cancel_unless_configured(client_for, owner, paid, settings):
    assert cancel(client_for(owner), paid).status_code == 403
    settings.OWNER_CAN_CANCEL_PAYMENTS = True
    assert cancel(client_for(owner), paid).status_code == 200


def test_other_gym_manager_cannot_see_or_cancel(client_for, make_user, other_gym, paid):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000088", gyms=[other_gym])
    c = client_for(stranger)
    assert c.get(URL).json()["results"] == []
    assert cancel(c, paid).status_code == 404


def test_service_manager_sees_only_their_services_money(client_for, make_user, gym, main_manager, paid):
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    box_plan = Plan.objects.create(service=boxing, name="Monthly", duration_days=30, price=10000)
    boxer = Member.objects.create(gym=gym, name="Boxer", phone="690200002", created_by=main_manager)
    client_for(main_manager).post(
        "/api/v1/subscriptions", {"member": boxer.id, "plan": box_plan.id, "method": "orange_money"}, format="json"
    )
    sm = make_user(User.Role.SERVICE_MANAGER, phone="690000099", gyms=[gym])
    UserService.objects.create(user=sm, service=boxing)
    rows = client_for(sm).get(URL).json()["results"]
    assert [(r["service"], r["amount"]) for r in rows] == [(boxing.id, 10000)]
    assert client_for(sm).get(f"{URL}/{paid}").status_code == 404  # weight room money


def test_owner_sees_all_payments(client_for, owner, paid):
    assert [r["id"] for r in client_for(owner).get(URL).json()["results"]] == [paid]


def test_filters(client_for, main_manager, paid):
    c = client_for(main_manager)
    assert len(c.get(f"{URL}?status=valid").json()["results"]) == 1
    assert c.get(f"{URL}?status=cancelled").json()["results"] == []
    assert c.get(f"{URL}?method=bitcoin").status_code == 400
    assert c.get(f"{URL}?member=x").status_code == 400


def test_payments_are_never_deleted(paid):
    with pytest.raises(ProtectedRecordError):
        Payment.objects.get(pk=paid).delete()
    with pytest.raises(ProtectedRecordError):
        Payment.objects.all().delete()


def test_database_refuses_cancel_without_reason(paid):
    with pytest.raises(IntegrityError), transaction.atomic():
        Payment.objects.filter(pk=paid).update(status="cancelled", cancel_reason="")


def test_database_refuses_zero_or_unknown_method(paid):
    with pytest.raises(IntegrityError), transaction.atomic():
        Payment.objects.filter(pk=paid).update(amount=0)
    with pytest.raises(IntegrityError), transaction.atomic():
        Payment.objects.filter(pk=paid).update(method="bitcoin")


def test_payments_cannot_be_created_or_deleted_through_the_api(client_for, main_manager, paid, plan):
    c = client_for(main_manager)
    # POST only takes rental payments (test_rentals.py); a subscription service refuses it.
    res = c.post(URL, {"service": plan.service_id, "amount": 5000, "method": "cash",
                       "customer_name": "Someone"}, format="json")
    assert res.status_code == 400 and res.json()["code"] == "not_rental_service"
    assert c.post(URL, {"amount": 5000, "method": "cash"}, format="json").status_code == 400
    assert c.delete(f"{URL}/{paid}").status_code == 405
