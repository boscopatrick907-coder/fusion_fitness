"""
Cancelling a payment takes back what it bought (decided with the client, Dec 2026):
  - the only payment of a subscription  -> the subscription is cancelled
  - the latest renewal                   -> end date goes back to the previous one
  - an older payment, later ones valid   -> its days are removed
"""
from datetime import date, timedelta

import pytest

from apps.audit.models import AuditLog
from apps.members.models import Member
from apps.subscriptions.models import Subscription

TODAY = date(2026, 12, 2)


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch):
    """Freeze 'today' so the end dates below are exact."""
    # Patch Django's own clock, not `today` in our modules: a module that imports
    # `today` while it is patched would keep the fake date for later tests.
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *args, **kwargs: TODAY)


@pytest.fixture
def mm(client_for, main_manager):
    return client_for(main_manager)


@pytest.fixture
def member(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa", phone="690300001", created_by=main_manager)


def sell(c, member, plan):
    body = c.post("/api/v1/subscriptions", {"member": member.id, "plan": plan.id, "method": "cash"},
                  format="json").json()
    return body["subscription"]["id"], body["payment"]["id"]


def renew(c, sub_id):
    return c.post(f"/api/v1/subscriptions/{sub_id}/renew", {"method": "cash"}, format="json").json()["payment"]["id"]


def cancel(c, pid):
    res = c.post(f"/api/v1/payments/{pid}/cancel", {"reason": "Wrong member"}, format="json")
    assert res.status_code == 200, res.json()
    return res


def test_cancelling_the_only_payment_cancels_the_subscription(mm, member, plan):
    sub_id, pid = sell(mm, member, plan)
    cancel(mm, pid)
    sub = Subscription.objects.get(pk=sub_id)
    assert sub.status == Subscription.Status.CANCELLED
    entry = AuditLog.objects.get(model="subscriptions.Subscription", action="cancel")
    assert entry.before["status"] == "active" and entry.after["status"] == "cancelled"


def test_cancelled_subscription_no_longer_opens_the_door(mm, member, plan):
    _, pid = sell(mm, member, plan)
    cancel(mm, pid)
    res = mm.post("/api/v1/checkins", {"member": member.id, "service": plan.service_id}, format="json")
    assert res.json().get("result") != "accepted"


def test_member_can_buy_again_after_cancellation(mm, member, plan):
    _, pid = sell(mm, member, plan)
    cancel(mm, pid)
    res = mm.post("/api/v1/subscriptions", {"member": member.id, "plan": plan.id, "method": "cash"}, format="json")
    assert res.status_code == 201


def test_cancelling_latest_renewal_restores_previous_end(mm, member, plan):
    sub_id, _ = sell(mm, member, plan)            # ends TODAY + 30
    renewal = renew(mm, sub_id)                   # ends TODAY + 60
    cancel(mm, renewal)
    sub = Subscription.objects.get(pk=sub_id)
    assert sub.status == Subscription.Status.ACTIVE
    assert sub.end_date == TODAY + timedelta(days=30)
    entry = AuditLog.objects.filter(model="subscriptions.Subscription", action="update").latest("id")
    assert entry.after["end_date"] == str(TODAY + timedelta(days=30))


def test_cancelling_renewal_of_expired_subscription_restores_old_end(mm, member, plan):
    sub_id, _ = sell(mm, member, plan)
    old_end = TODAY - timedelta(days=5)
    Subscription.objects.filter(pk=sub_id).update(  # it started 35 days ago and expired
        start_date=old_end - timedelta(days=30), end_date=old_end
    )
    renewal = renew(mm, sub_id)                                        # TODAY + 30
    cancel(mm, renewal)
    assert Subscription.objects.get(pk=sub_id).end_date == old_end    # expired again


def test_cancelling_an_older_payment_removes_only_its_days(mm, member, plan):
    sub_id, first = sell(mm, member, plan)        # TODAY + 30
    renew(mm, sub_id)                             # TODAY + 60
    cancel(mm, first)
    sub = Subscription.objects.get(pk=sub_id)
    assert sub.status == Subscription.Status.ACTIVE
    assert sub.end_date == TODAY + timedelta(days=30)


def test_cancelling_every_payment_cancels_the_subscription(mm, member, plan):
    sub_id, first = sell(mm, member, plan)
    second = renew(mm, sub_id)
    cancel(mm, second)
    cancel(mm, first)
    assert Subscription.objects.get(pk=sub_id).status == Subscription.Status.CANCELLED


def test_payment_remembers_what_it_bought(mm, member, plan):
    sub_id, first = sell(mm, member, plan)
    second = renew(mm, sub_id)
    p1 = mm.get(f"/api/v1/payments/{first}").json()
    p2 = mm.get(f"/api/v1/payments/{second}").json()
    assert p1["previous_end_date"] is None and p1["days_added"] == 30
    assert p2["previous_end_date"] == str(TODAY + timedelta(days=30))
    assert p2["period_end_date"] == str(TODAY + timedelta(days=60))
