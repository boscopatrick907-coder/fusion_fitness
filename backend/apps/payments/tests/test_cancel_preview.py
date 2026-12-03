"""
GET /payments/{id} -> cancel_effect: what cancelling would do, computed by the
same function as the real cancel. The key property: preview == what happens.
"""
from datetime import date, timedelta

import pytest

from apps.members.models import Member
from apps.subscriptions.models import Subscription

TODAY = date(2026, 12, 3)
URL = "/api/v1/payments"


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
    return Member.objects.create(gym=gym, name="Awa", phone="690310001", created_by=main_manager)


def sell(c, member, plan):
    body = c.post("/api/v1/subscriptions", {"member": member.id, "plan": plan.id, "method": "cash"},
                  format="json").json()
    return body["subscription"]["id"], body["payment"]["id"]


def renew(c, sub_id):
    return c.post(f"/api/v1/subscriptions/{sub_id}/renew", {"method": "cash"}, format="json").json()["payment"]["id"]


def effect(c, pid):
    return c.get(f"{URL}/{pid}").json()["cancel_effect"]


def cancel_and_check_preview(c, pid):
    """Cancel, and assert the subscription ended up exactly as previewed."""
    preview = effect(c, pid)
    assert c.post(f"{URL}/{pid}/cancel", {"reason": "Wrong member"}, format="json").status_code == 200
    sub = Subscription.objects.get(pk=preview["subscription"])
    if preview["action"] == "cancel_subscription":
        assert sub.status == Subscription.Status.CANCELLED
    else:
        assert sub.status == Subscription.Status.ACTIVE
        assert str(sub.end_date) == preview["end_date_after"]
    return preview


def test_only_payment_cancels_the_subscription(mm, member, plan):
    _, pid = sell(mm, member, plan)
    preview = cancel_and_check_preview(mm, pid)
    assert preview["action"] == "cancel_subscription" and preview["end_date_after"] is None
    assert preview["end_date_before"] == str(TODAY + timedelta(days=30))


def test_latest_renewal_restores_previous_end(mm, member, plan):
    sub_id, _ = sell(mm, member, plan)
    renewal = renew(mm, sub_id)
    preview = cancel_and_check_preview(mm, renewal)
    assert preview["action"] == "restore_end_date"
    assert preview["end_date_after"] == str(TODAY + timedelta(days=30))


def test_first_payment_with_renewals_only_removes_days(mm, member, plan):
    # The case a simple "first payment = cancels subscription" warning gets wrong.
    sub_id, first = sell(mm, member, plan)
    renew(mm, sub_id)
    preview = cancel_and_check_preview(mm, first)
    assert preview["action"] == "remove_days"
    assert preview["end_date_after"] == str(TODAY + timedelta(days=30))


def test_older_renewal_removes_days_not_restore(mm, member, plan):
    # Also wrong in a simple warning: an older renewal does not "go back" to its previous date.
    sub_id, _ = sell(mm, member, plan)
    middle = renew(mm, sub_id)          # TODAY+60
    renew(mm, sub_id)                    # TODAY+90
    preview = cancel_and_check_preview(mm, middle)
    assert preview["action"] == "remove_days"
    assert preview["end_date_after"] == str(TODAY + timedelta(days=60))


def test_last_remaining_renewal_cancels_subscription(mm, member, plan):
    # First payment already cancelled: cancelling the renewal leaves nothing paid.
    sub_id, first = sell(mm, member, plan)
    renewal = renew(mm, sub_id)
    cancel_and_check_preview(mm, first)
    preview = cancel_and_check_preview(mm, renewal)
    assert preview["action"] == "cancel_subscription"


def test_no_effect_for_cancelled_or_rental_payments(mm, member, plan, gym):
    from apps.catalog.models import Service

    _, pid = sell(mm, member, plan)
    mm.post(f"{URL}/{pid}/cancel", {"reason": "Wrong member"}, format="json")
    assert effect(mm, pid) is None
    hall = Service.objects.create(gym=gym, name="Hall", type=Service.ServiceType.RENTAL)
    rental = mm.post(URL, {"service": hall.id, "amount": 20000, "method": "cash", "customer_name": "Club"},
                     format="json").json()["id"]
    assert effect(mm, rental) is None


def test_list_stays_light(mm, member, plan):
    sell(mm, member, plan)
    row = mm.get(URL).json()["results"][0]
    assert "cancel_effect" not in row  # only on the detail endpoint
