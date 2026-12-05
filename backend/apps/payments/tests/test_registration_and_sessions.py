"""
Registration fee (once per member, ever) and single sessions ("séance").
Both decided with the client in December 2026, from the gym's price list.
"""
import uuid
from datetime import date

import pytest

from apps.audit.models import AuditLog
from apps.catalog.models import Plan, UserService
from apps.members.models import Member
from apps.payments.models import Payment

URL_SELL = "/api/v1/subscriptions"
URL_SESSION = "/api/v1/payments/sessions"


@pytest.fixture
def mm(client_for, main_manager):
    return client_for(main_manager)


@pytest.fixture
def fee(org):
    org.registration_fee = 5000
    org.save()
    return 5000


@pytest.fixture
def new_member(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa", phone="690600001", created_by=main_manager)


@pytest.fixture
def session_plan(subscription_service):
    return Plan.objects.create(service=subscription_service, name="Séance", kind=Plan.Kind.SESSION,
                               duration_days=1, price=2000)


def sell(c, member, plan, key=None):
    body = {"member": member.id, "plan": plan.id, "method": "cash"}
    if key:
        body["client_uuid"] = key
    return c.post(URL_SELL, body, format="json")


# --- Registration fee -------------------------------------------------------

def test_first_subscription_adds_the_registration_fee(mm, new_member, plan, fee):
    res = sell(mm, new_member, plan)
    assert res.status_code == 201
    body = res.json()
    assert body["registration_payment"]["amount"] == 5000
    assert body["registration_payment"]["kind"] == "registration"
    assert body["total"] == 15000 + 5000
    new_member.refresh_from_db()
    assert new_member.registration_paid_on is not None


def test_fee_is_charged_once_per_member_ever(mm, new_member, plan, fee, gym):
    sell(mm, new_member, plan)
    sub_id = Payment.objects.get(kind="subscription").subscription_id
    renew = mm.post(f"{URL_SELL}/{sub_id}/renew", {"method": "cash"}, format="json").json()
    assert renew["registration_payment"] is None and renew["total"] == 15000
    # A second discipline later: still no fee.
    from apps.catalog.models import Service

    judo = Service.objects.create(gym=gym, name="Judo", type=Service.ServiceType.SUBSCRIPTION)
    judo_plan = Plan.objects.create(service=judo, name="Monthly", duration_days=30, price=12000)
    second = sell(mm, new_member, judo_plan).json()
    assert second["registration_payment"] is None
    assert Payment.objects.filter(kind="registration").count() == 1


def test_no_fee_when_the_organization_has_none(mm, new_member, plan):
    body = sell(mm, new_member, plan).json()
    assert body["registration_payment"] is None and body["total"] == 15000


def test_members_from_before_the_fee_count_as_paid(mm, gym, main_manager, plan, fee):
    old = Member.objects.create(gym=gym, name="Old", phone="690600002", created_by=main_manager,
                                registration_paid_on=date(2026, 3, 1))
    assert sell(mm, old, plan).json()["registration_payment"] is None


def test_retried_sale_does_not_charge_the_fee_twice(mm, new_member, plan, fee):
    key = str(uuid.uuid4())
    first = sell(mm, new_member, plan, key).json()
    again = sell(mm, new_member, plan, key)
    assert again["Idempotent-Replayed"] == "true"
    assert again.json()["registration_payment"]["id"] == first["registration_payment"]["id"]
    assert Payment.objects.filter(kind="registration").count() == 1


def test_cancelling_the_fee_means_it_is_owed_again(mm, new_member, plan, fee, gym):
    reg_id = sell(mm, new_member, plan).json()["registration_payment"]["id"]
    assert mm.post(f"/api/v1/payments/{reg_id}/cancel", {"reason": "Waived by mistake"}, format="json").status_code == 200
    new_member.refresh_from_db()
    assert new_member.registration_paid_on is None
    assert AuditLog.objects.filter(model="members.Member", action="update").exists()


def test_fee_amount_never_comes_from_the_app(mm, new_member, plan, fee):
    res = mm.post(URL_SELL, {"member": new_member.id, "plan": plan.id, "method": "cash",
                             "registration_fee": 1, "amount": 1}, format="json")
    assert res.json()["registration_payment"]["amount"] == 5000


# --- Single sessions --------------------------------------------------------

def test_sell_a_session_without_a_name(mm, session_plan, fee):
    res = mm.post(URL_SESSION, {"plan": session_plan.id, "method": "cash"}, format="json")
    assert res.status_code == 201
    body = res.json()
    assert body["kind"] == "session" and body["amount"] == 2000 and body["subscription"] is None
    assert Payment.objects.filter(kind="registration").count() == 0  # no fee for a session


def test_session_for_a_member_uses_their_name(mm, session_plan, new_member):
    body = mm.post(URL_SESSION, {"plan": session_plan.id, "method": "mtn_momo", "member": new_member.id},
                   format="json").json()
    assert body["member"] == new_member.id and body["customer_name"] == "Awa"


def test_session_price_never_comes_from_the_app(mm, session_plan):
    body = mm.post(URL_SESSION, {"plan": session_plan.id, "method": "cash", "amount": 1}, format="json").json()
    assert body["amount"] == 2000


def test_a_subscription_plan_cannot_be_sold_as_a_session(mm, plan):
    res = mm.post(URL_SESSION, {"plan": plan.id, "method": "cash"}, format="json")
    assert res.status_code == 400 and res.json()["code"] == "plan_not_session"


def test_a_session_plan_cannot_be_sold_as_a_subscription(mm, session_plan, new_member):
    res = sell(mm, new_member, session_plan)
    assert res.status_code == 400 and res.json()["code"] == "plan_is_session"


def test_retried_session_is_recorded_once(mm, session_plan):
    body = {"plan": session_plan.id, "method": "cash", "client_uuid": str(uuid.uuid4())}
    first = mm.post(URL_SESSION, body, format="json").json()
    again = mm.post(URL_SESSION, body, format="json")
    assert again.json()["id"] == first["id"] and again["Idempotent-Replayed"] == "true"
    assert Payment.objects.filter(kind="session").count() == 1


def test_service_manager_sells_sessions_only_for_their_services(client_for, service_manager, session_plan, gym):
    c = client_for(service_manager)
    assert c.post(URL_SESSION, {"plan": session_plan.id, "method": "cash"}, format="json").status_code == 403
    UserService.objects.create(user=service_manager, service=session_plan.service)
    assert c.post(URL_SESSION, {"plan": session_plan.id, "method": "cash"}, format="json").status_code == 201


def test_owner_cannot_sell_sessions(client_for, owner, session_plan):
    assert client_for(owner).post(URL_SESSION, {"plan": session_plan.id, "method": "cash"},
                                  format="json").status_code == 403


def test_payments_can_be_filtered_by_kind(mm, session_plan, new_member, plan, fee):
    sell(mm, new_member, plan)
    mm.post(URL_SESSION, {"plan": session_plan.id, "method": "cash"}, format="json")
    kinds = {p["kind"] for p in mm.get("/api/v1/payments?kind=session").json()["results"]}
    assert kinds == {"session"}


def test_session_plan_is_one_day_and_needs_no_duration(mm, subscription_service):
    res = mm.post("/api/v1/plans", {"service": subscription_service.id, "name": "Séance", "kind": "session",
                                    "price": 2000}, format="json")
    assert res.status_code == 201 and res.json()["duration_days"] == 1 and res.json()["kind"] == "session"


def test_period_plan_still_needs_a_duration(mm, subscription_service):
    res = mm.post("/api/v1/plans", {"service": subscription_service.id, "name": "Monthly", "price": 15000},
                  format="json")
    assert res.status_code == 400


def test_app_can_show_the_fee_before_confirming(mm, new_member, plan, fee):
    # The fee amount comes with the logged-in user; each member says whether they paid it.
    assert mm.get("/api/v1/auth/me").json()["organization"]["registration_fee"] == 5000
    assert mm.get(f"/api/v1/members/{new_member.id}").json()["registration_paid_on"] is None
    sell(mm, new_member, plan)
    assert mm.get(f"/api/v1/members/{new_member.id}").json()["registration_paid_on"] is not None


def test_registration_date_cannot_be_set_from_the_app(mm, new_member, fee):
    mm.patch(f"/api/v1/members/{new_member.id}", {"registration_paid_on": "2026-01-01"}, format="json")
    new_member.refresh_from_db()
    assert new_member.registration_paid_on is None
