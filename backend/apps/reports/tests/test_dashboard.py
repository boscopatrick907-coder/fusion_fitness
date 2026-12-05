"""Dashboard: revenue today/month per service, expiring this week, check-ins today (section 9)."""
import uuid
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Plan, Service, UserService
from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.payments.models import Payment
from apps.sales.models import DailySale
from apps.subscriptions.models import Subscription

URL = "/api/v1/reports/dashboard"
DOUALA = ZoneInfo("Africa/Douala")


@pytest.fixture(autouse=True)
def frozen(monkeypatch):
    """It is the 15th of this month, 14:00 in Yaoundé: yesterday is in the same month."""
    real = timezone.localtime(timezone.now(), DOUALA).date()
    now = datetime.combine(real.replace(day=15), time(14, 0), tzinfo=DOUALA)
    monkeypatch.setattr(timezone, "now", lambda: now)
    return now


@pytest.fixture
def day(frozen):
    return frozen.date()


@pytest.fixture
def world(gym, main_manager, plan, daily_sales_service, day):
    """Weight room (plan, 15 000), Boxing (10 000) and the cafeteria, with one member."""
    weight = plan.service
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    box_plan = Plan.objects.create(service=boxing, name="Monthly", duration_days=30, price=10000)
    member = Member.objects.create(gym=gym, name="Awa", phone="690400001", created_by=main_manager)
    return {"weight": weight, "boxing": boxing, "plan": plan, "box_plan": box_plan,
            "cafe": daily_sales_service, "member": member, "user": main_manager}


def pay(w, service, amount, method, when, status="valid"):
    p = Payment.objects.create(
        gym=service.gym, member=w["member"], service=service, amount=amount, method=method,
        recorded_by=w["user"], status=status, customer_name="Test customer", kind="session",
        cancel_reason="mistake" if status == "cancelled" else "",
    )
    Payment.objects.filter(pk=p.pk).update(created_at=when)  # created_at is set automatically; move it
    return p


def at(day, hour):
    return datetime.combine(day, time(hour), tzinfo=DOUALA)


def svc_row(body, service):
    return next(r for r in body["services"] if r["id"] == service.id)


def test_revenue_today_and_month_per_service_and_method(client_for, world, day):
    w = world
    pay(w, w["weight"], 15000, "cash", at(day, 9))
    pay(w, w["weight"], 15000, "mtn_momo", at(day, 11))
    pay(w, w["boxing"], 10000, "orange_money", at(day, 8))
    pay(w, w["weight"], 15000, "cash", at(day - timedelta(days=3), 10))          # this month
    pay(w, w["weight"], 99999, "cash", at(day.replace(day=1) - timedelta(days=1), 10))  # last month
    DailySale.objects.create(gym=w["cafe"].gym, service=w["cafe"], date=day, entered_by=w["user"],
                             amount_cash=20000, amount_momo=5000, amount_orange=1000)
    DailySale.objects.create(gym=w["cafe"].gym, service=w["cafe"], date=day - timedelta(days=1),
                             entered_by=w["user"], amount_cash=7000)

    res = client_for(w["user"]).get(URL)
    assert res.status_code == 200, res.json()
    body = res.json()
    assert body["date"] == day.isoformat() and body["month_start"] == day.replace(day=1).isoformat()

    weight = svc_row(body, w["weight"])
    assert weight["today"] == {"total": 30000, "cash": 15000, "mtn_momo": 15000, "orange_money": 0}
    assert weight["month"]["total"] == 45000  # last month's 99 999 is not counted
    assert svc_row(body, w["boxing"])["today"]["orange_money"] == 10000
    cafe = svc_row(body, w["cafe"])
    assert cafe["today"] == {"total": 26000, "cash": 20000, "mtn_momo": 5000, "orange_money": 1000}
    assert cafe["month"]["total"] == 33000
    assert cafe["daily_sale_today"]["status"] == "open"

    assert body["totals"]["today"]["total"] == 30000 + 10000 + 26000
    assert body["totals"]["month"]["total"] == 45000 + 10000 + 33000


def test_cancelled_payments_are_excluded_but_reported(client_for, world, day):
    w = world
    pay(w, w["weight"], 15000, "cash", at(day, 9))
    pay(w, w["weight"], 15000, "cash", at(day, 10), status="cancelled")
    body = client_for(w["user"]).get(URL).json()
    assert svc_row(body, w["weight"])["today"]["total"] == 15000
    assert body["cancelled_today"] == {"count": 1, "amount": 15000}


def test_midnight_boundary_uses_yaounde_time(client_for, world, day):
    """23:30 yesterday in Yaoundé is not today, even though it is the same UTC date as 00:30 today."""
    w = world
    pay(w, w["weight"], 15000, "cash", at(day - timedelta(days=1), 23).replace(minute=30))
    pay(w, w["weight"], 10000, "cash", at(day, 0).replace(minute=30))
    assert svc_row(client_for(w["user"]).get(URL).json(), w["weight"])["today"]["total"] == 10000


def test_expiring_this_week(client_for, world, day, gym):
    w = world

    def sub(name, phone, days, status="active", service=None):
        m = Member.objects.create(gym=gym, name=name, phone=phone, created_by=w["user"])
        svc = service or w["weight"]
        plan = w["plan"] if svc == w["weight"] else w["box_plan"]
        Subscription.objects.create(gym=gym, member=m, service=svc, plan=plan, start_date=day - timedelta(days=30),
                                    end_date=day + timedelta(days=days), status=status, created_by=w["user"])

    sub("Ends today", "690400010", 0)
    sub("Ends in 7", "690400011", 7)
    sub("Ends in 8", "690400012", 8)
    sub("Expired", "690400013", -1)
    sub("Frozen", "690400014", 3, status="frozen")
    sub("Boxer", "690400015", 2, service=w["boxing"])
    body = client_for(w["user"]).get(URL).json()
    assert body["expiring"]["count"] == 3
    assert [(m["member_name"], m["days_left"]) for m in body["expiring"]["members"]] == [
        ("Ends today", 0), ("Boxer", 2), ("Ends in 7", 7),
    ]
    assert body["expiring"]["members"][0]["phone"] == "+237690400010"  # so staff can call


def test_checkins_today(client_for, world, day):
    w = world

    def ci(result, service, d=day, reason=""):
        CheckIn.objects.create(
            gym=service.gym, member=w["member"], service=service, checked_by=w["user"], client_uuid=uuid.uuid4(),
            checked_at=at(d, 8), day=d, synced_at=at(d, 8), source="online", result=result, reason=reason,
        )

    ci("accepted", w["weight"])
    ci("rejected", w["weight"], reason="expired")
    ci("accepted", w["boxing"])
    ci("accepted", w["weight"], d=day - timedelta(days=1))  # yesterday: not counted
    body = client_for(w["user"]).get(URL).json()
    assert svc_row(body, w["weight"])["checkins_today"] == {"accepted": 1, "rejected": 1}
    assert body["checkins_today"] == {"accepted": 2, "rejected": 1}


def test_another_day_can_be_viewed(client_for, world, day):
    w = world
    pay(w, w["weight"], 15000, "cash", at(day - timedelta(days=2), 9))
    yesterday2 = (day - timedelta(days=2)).isoformat()
    body = client_for(w["user"]).get(f"{URL}?date={yesterday2}").json()
    assert body["date"] == yesterday2
    assert svc_row(body, w["weight"])["today"]["total"] == 15000
    assert client_for(w["user"]).get(f"{URL}?date={(day + timedelta(days=1)).isoformat()}").status_code == 400
    assert client_for(w["user"]).get(f"{URL}?date=hier").status_code == 400


# --- Who sees what (section 5) -------------------------------------------------------

def test_service_manager_sees_only_their_services(client_for, make_user, world, day, gym):
    w = world
    pay(w, w["weight"], 15000, "cash", at(day, 9))
    pay(w, w["boxing"], 10000, "cash", at(day, 9))
    boxing_manager = make_user(User.Role.SERVICE_MANAGER, phone="690000022", gyms=[gym])
    UserService.objects.create(user=boxing_manager, service=w["boxing"])
    body = client_for(boxing_manager).get(URL).json()
    assert [r["name"] for r in body["services"]] == ["Boxing"]
    assert body["totals"]["today"]["total"] == 10000  # never the weight room's money


def test_sales_manager_sees_only_their_till(client_for, sales_manager, world, day):
    w = world
    pay(w, w["weight"], 15000, "cash", at(day, 9))
    body = client_for(sales_manager).get(URL).json()
    assert [r["name"] for r in body["services"]] == ["Cafeteria"]
    assert body["totals"]["today"]["total"] == 0


def test_owner_with_one_gym_and_with_several(client_for, owner, world, org, day):
    assert client_for(owner).get(URL).status_code == 200
    from apps.organizations.models import Gym

    second = Gym.objects.create(organization=org, name="Nsam", city="Yaoundé")
    c = client_for(owner)
    res = c.get(URL)
    assert res.status_code == 400  # several gyms: choose one (an all-gyms view is out of scope for v1)
    assert c.get(f"{URL}?gym={second.id}").json()["gym"]["name"] == "Nsam"


def test_other_gym_is_refused(client_for, make_user, other_gym, world):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000023", gyms=[other_gym])
    assert client_for(stranger).get(f"{URL}?gym={world['weight'].gym_id}").status_code == 400


def test_login_required(api, db):
    assert api.get(URL).status_code == 401


def test_empty_gym_shows_zeros(client_for, main_manager, gym):
    body = client_for(main_manager).get(URL).json()
    assert body["services"] == [] and body["totals"]["today"]["total"] == 0 and body["expiring"]["count"] == 0
