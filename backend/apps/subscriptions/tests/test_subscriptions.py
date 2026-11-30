"""
Subscriptions and their payments: CLAUDE.md section 8, rules 2, 3, 4, 7 and 11,
plus who may do what (section 5).
"""
from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.core.models import ProtectedRecordError
from apps.members.models import Member
from apps.payments.models import Payment
from apps.subscriptions.models import Subscription, today

URL = "/api/v1/subscriptions"


@pytest.fixture
def member(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa Mballa", phone="690100001", created_by=main_manager)


@pytest.fixture
def sell(client_for, main_manager):
    def _sell(member, plan, method="cash", user=None):
        return client_for(user or main_manager).post(
            URL, {"member": member.id, "plan": plan.id, "method": method}, format="json"
        )

    return _sell


def make_sub(member, plan, *, end, status="active", user=None):
    return Subscription.objects.create(
        gym=member.gym, member=member, service=plan.service, plan=plan,
        start_date=end - timedelta(days=plan.duration_days), end_date=end,
        status=status, created_by=user or member.created_by,
    )


# --- Selling ------------------------------------------------------------------

def test_sell_creates_subscription_and_payment_together(sell, member, plan):
    res = sell(member, plan, method="mtn_momo")
    assert res.status_code == 201, res.json()
    sub, pay = res.json()["subscription"], res.json()["payment"]
    assert sub["start_date"] == today().isoformat()
    assert sub["end_date"] == (today() + timedelta(days=30)).isoformat()
    assert sub["state"] == "active"
    assert pay["amount"] == 15000 and pay["plan_price_snapshot"] == 15000
    assert pay["method"] == "mtn_momo" and pay["subscription"] == sub["id"]
    assert pay["service"] == plan.service_id


def test_amount_comes_from_the_plan_never_from_the_app(client_for, main_manager, member, plan):
    res = client_for(main_manager).post(
        URL, {"member": member.id, "plan": plan.id, "method": "cash", "amount": 1}, format="json"
    )
    assert res.json()["payment"]["amount"] == 15000


def test_sale_is_audited(sell, member, plan):
    sell(member, plan)
    assert AuditLog.objects.filter(model="subscriptions.Subscription", action="create").count() == 1
    assert AuditLog.objects.filter(model="payments.Payment", action="create").count() == 1


def test_one_live_subscription_per_member_per_service(sell, member, plan):
    first = sell(member, plan).json()["subscription"]["id"]
    res = sell(member, plan)
    assert res.status_code == 409
    assert res.json()["code"] == "subscription_exists"
    assert res.json()["details"]["subscription"] == first
    assert Payment.objects.count() == 1  # the refused sale charged nothing


def test_database_also_refuses_two_live_subscriptions(member, plan):
    make_sub(member, plan, end=today())
    with pytest.raises(IntegrityError), transaction.atomic():
        make_sub(member, plan, end=today())


def test_a_cancelled_subscription_does_not_block_a_new_one(sell, member, plan):
    make_sub(member, plan, end=today(), status="cancelled")
    assert sell(member, plan).status_code == 201


def test_same_member_can_subscribe_to_two_services(sell, member, plan, gym):
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    boxing_plan = Plan.objects.create(service=boxing, name="Monthly", duration_days=30, price=10000)
    assert sell(member, plan).status_code == 201
    assert sell(member, boxing_plan).status_code == 201


@pytest.mark.parametrize("change, code", [({"active": False}, "plan_inactive"), (None, "service_unavailable")])
def test_cannot_sell_inactive_plan_or_service(sell, member, plan, change, code):
    if change:
        Plan.objects.filter(pk=plan.pk).update(**change)
    else:
        Service.objects.filter(pk=plan.service_id).update(active=False)
    plan.refresh_from_db()
    res = sell(member, plan)
    assert res.status_code == 400 and res.json()["code"] == code


def test_member_must_belong_to_the_service_gym(sell, plan, other_gym, main_manager):
    main_manager.gyms.add(other_gym)
    stranger = Member.objects.create(gym=other_gym, name="Other gym", phone="690100009")
    res = sell(stranger, plan)
    assert res.status_code == 400 and res.json()["code"] == "member_other_gym"


# --- Renewal (rule 3) -------------------------------------------------------------

def renew(client, sub_id, **body):
    return client.post(f"{URL}/{sub_id}/renew", {"method": "cash", **body}, format="json")


def test_renew_active_adds_to_old_end(client_for, main_manager, member, plan):
    sub = make_sub(member, plan, end=today() + timedelta(days=10))
    res = renew(client_for(main_manager), sub.id)
    assert res.status_code == 200, res.json()
    assert res.json()["subscription"]["end_date"] == (today() + timedelta(days=40)).isoformat()


def test_renew_on_last_day_still_counts_as_active(client_for, main_manager, member, plan):
    sub = make_sub(member, plan, end=today())
    res = renew(client_for(main_manager), sub.id)
    assert res.json()["subscription"]["end_date"] == (today() + timedelta(days=30)).isoformat()


def test_renew_expired_starts_from_today(client_for, main_manager, member, plan):
    sub = make_sub(member, plan, end=today() - timedelta(days=20))
    res = renew(client_for(main_manager), sub.id)
    assert res.json()["subscription"]["end_date"] == (today() + timedelta(days=30)).isoformat()


def test_renew_can_switch_plan_of_same_service(client_for, main_manager, member, plan):
    quarterly = Plan.objects.create(service=plan.service, name="Quarterly", duration_days=90, price=40000)
    sub = make_sub(member, plan, end=today() + timedelta(days=5))
    res = renew(client_for(main_manager), sub.id, plan=quarterly.id)
    body = res.json()
    assert body["subscription"]["plan"] == quarterly.id
    assert body["subscription"]["end_date"] == (today() + timedelta(days=95)).isoformat()
    assert body["payment"]["amount"] == 40000


def test_renew_refuses_a_plan_of_another_service(client_for, main_manager, member, plan, gym):
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    boxing_plan = Plan.objects.create(service=boxing, name="Monthly", duration_days=30, price=10000)
    sub = make_sub(member, plan, end=today())
    res = renew(client_for(main_manager), sub.id, plan=boxing_plan.id)
    assert res.status_code == 400 and res.json()["code"] == "plan_wrong_service"


@pytest.mark.parametrize("status, code", [("frozen", "frozen"), ("cancelled", "cancelled")])
def test_cannot_renew_frozen_or_cancelled(client_for, main_manager, member, plan, status, code):
    sub = make_sub(member, plan, end=today(), status=status)
    res = renew(client_for(main_manager), sub.id)
    assert res.status_code == 409 and res.json()["code"] == code
    assert Payment.objects.count() == 0


# --- Price snapshot (rule 7) ------------------------------------------------------

def test_price_change_affects_only_future_payments(sell, client_for, main_manager, member, plan):
    first = sell(member, plan).json()
    Plan.objects.filter(pk=plan.pk).update(price=20000)
    renewed = renew(client_for(main_manager), first["subscription"]["id"]).json()
    assert Payment.objects.get(pk=first["payment"]["id"]).plan_price_snapshot == 15000
    assert Payment.objects.get(pk=first["payment"]["id"]).amount == 15000
    assert renewed["payment"]["amount"] == 20000


# --- Status (rule 4) --------------------------------------------------------------

@pytest.mark.parametrize(
    "days_left, status, state",
    [
        (8, "active", "active"),
        (7, "active", "expiring_soon"),
        (0, "active", "expiring_soon"),
        (-1, "active", "expired"),
        (30, "frozen", "frozen"),
        (30, "cancelled", "cancelled"),
    ],
)
def test_state(member, plan, days_left, status, state):
    sub = make_sub(member, plan, end=today() + timedelta(days=days_left), status=status)
    assert sub.state() == state
    assert sub.days_left() == days_left


def test_filter_by_state(client_for, main_manager, member, plan, gym):
    services = [Service.objects.create(gym=gym, name=f"S{i}", type="subscription") for i in range(3)]
    plans = [Plan.objects.create(service=s, name="M", duration_days=30, price=1000) for s in services]
    for p, left in zip(plans, (20, 3, -5)):
        make_sub(member, p, end=today() + timedelta(days=left))
    c = client_for(main_manager)
    for state, service in (("active", services[0]), ("expiring_soon", services[1]), ("expired", services[2])):
        ids = [s["service"] for s in c.get(f"{URL}?state={state}").json()["results"]]
        assert ids == [service.id], state


# --- Never deleted (rule 11 and section 2) --------------------------------------------

def test_subscriptions_are_never_deleted(member, plan):
    sub = make_sub(member, plan, end=today())
    with pytest.raises(ProtectedRecordError):
        sub.delete()
    with pytest.raises(ProtectedRecordError):
        Subscription.objects.all().delete()


# --- Who may do what (section 5) ----------------------------------------------------

@pytest.fixture
def boxing(gym):
    service = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    return service, Plan.objects.create(service=service, name="Monthly", duration_days=30, price=10000)


@pytest.fixture
def boxing_manager(make_user, gym, boxing):
    user = make_user(User.Role.SERVICE_MANAGER, phone="690000055", gyms=[gym])
    UserService.objects.create(user=user, service=boxing[0])
    return user


def test_owner_reads_but_does_not_sell(sell, client_for, owner, member, plan):
    assert sell(member, plan, user=owner).status_code == 403
    assert client_for(owner).get(URL).status_code == 200


def test_sales_manager_cannot_sell(sell, sales_manager, member, plan):
    assert sell(member, plan, user=sales_manager).status_code == 403


def test_service_manager_sells_only_their_services(sell, boxing_manager, boxing, member, plan):
    assert sell(member, boxing[1], user=boxing_manager).status_code == 201
    res = sell(member, plan, user=boxing_manager)  # weight room: not theirs
    assert res.status_code == 403 and res.json()["code"] == "not_your_service"


def test_service_manager_sees_only_their_services(sell, client_for, boxing_manager, boxing, member, plan):
    sell(member, plan)       # weight room, sold by the main manager
    sell(member, boxing[1])  # boxing
    rows = client_for(boxing_manager).get(URL).json()["results"]
    assert [r["service"] for r in rows] == [boxing[0].id]


def test_service_manager_cannot_renew_another_service(client_for, boxing_manager, member, plan):
    sub = make_sub(member, plan, end=today())
    assert renew(client_for(boxing_manager), sub.id).status_code == 404


def test_other_gym_subscriptions_are_invisible(client_for, make_user, other_gym, member, plan):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000066", gyms=[other_gym])
    sub = make_sub(member, plan, end=today())
    c = client_for(stranger)
    assert c.get(URL).json()["results"] == []
    assert c.get(f"{URL}/{sub.id}").status_code == 404
    assert renew(c, sub.id).status_code == 404


def test_cannot_sell_to_a_member_of_another_gym(sell, make_user, other_gym, member, plan):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000067", gyms=[other_gym])
    assert sell(member, plan, user=stranger).status_code == 404


def test_login_required(api, db):
    assert api.get(URL).status_code == 401


def test_bad_filters_give_400(client_for, main_manager):
    c = client_for(main_manager)
    assert c.get(f"{URL}?member=abc").status_code == 400
    assert c.get(f"{URL}?state=soon").status_code == 400


# --- Members a service manager may see (section 5, finished in step 3) ----------------

def test_service_manager_sees_their_subscribers_and_own_registrations(
    client_for, boxing_manager, boxing, sell, gym, main_manager, plan
):
    weight_only = Member.objects.create(gym=gym, name="Weight only", phone="690100002", created_by=main_manager)
    boxer = Member.objects.create(gym=gym, name="Boxer", phone="690100003", created_by=main_manager)
    sell(weight_only, plan)
    sell(boxer, boxing[1])
    c = client_for(boxing_manager)
    walk_in = c.post("/api/v1/members", {"name": "Walk-in", "phone": "690100004"}, format="json").json()
    names = {m["name"] for m in c.get("/api/v1/members").json()["results"]}
    assert names == {"Boxer", "Walk-in"}
    assert c.get(f"/api/v1/members/{weight_only.id}").status_code == 404
    assert walk_in["name"] == "Walk-in"
