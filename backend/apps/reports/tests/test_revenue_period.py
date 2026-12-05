"""
GET /reports/revenue?from=&to=: money for any period, the owner's dropdown
(today, 7 days, 1 month, 3 months, a year, or two chosen dates).
"""
from datetime import date, datetime, time

import pytest
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Plan, Service, UserService
from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.payments.models import Payment
from apps.reports.period import buckets, granularity_for
from apps.sales.models import DailySale

TODAY = date(2026, 12, 5)
URL = "/api/v1/reports/revenue"


@pytest.fixture(autouse=True)
def _fixed_today(monkeypatch):
    monkeypatch.setattr("django.utils.timezone.localdate", lambda *args, **kwargs: TODAY)


def at(day, hour=10):
    """A moment on `day` in Yaoundé time."""
    return timezone.make_aware(datetime.combine(day, time(hour)))


@pytest.fixture
def w(gym, main_manager, daily_sales_service):
    muscu = Service.objects.create(gym=gym, name="Musculation", type=Service.ServiceType.SUBSCRIPTION)
    fitness = Service.objects.create(gym=gym, name="Fitness", type=Service.ServiceType.SUBSCRIPTION)
    member = Member.objects.create(gym=gym, name="Awa", phone="690900001", created_by=main_manager)
    return {"muscu": muscu, "fitness": fitness, "cafe": daily_sales_service, "member": member,
            "user": main_manager, "gym": gym}


def pay(w, service, amount, when, method="cash", kind="session", status="valid"):
    p = Payment.objects.create(
        gym=w["gym"], member=w["member"], service=service, amount=amount, method=method, kind=kind,
        recorded_by=w["user"], status=status, customer_name="Visitor",
        cancel_reason="mistake" if status == "cancelled" else "",
    )
    Payment.objects.filter(pk=p.pk).update(created_at=when)
    return p


def fee(w, amount, when):
    p = Payment.objects.create(gym=w["gym"], member=w["member"], kind="registration", amount=amount,
                               method="cash", recorded_by=w["user"])
    Payment.objects.filter(pk=p.pk).update(created_at=when)


def get(c, first, last, **extra):
    return c.get(URL, {"from": first.isoformat(), "to": last.isoformat(), **extra})


@pytest.fixture
def mm(client_for, main_manager):
    return client_for(main_manager)


def test_totals_for_a_period_by_method_and_service(mm, w):
    pay(w, w["muscu"], 15000, at(date(2026, 12, 1)), "mtn_momo")
    pay(w, w["fitness"], 1500, at(date(2026, 12, 5)), "cash")
    pay(w, w["muscu"], 99999, at(date(2026, 11, 30)))  # day before: not in the period
    body = get(mm, date(2026, 12, 1), TODAY).json()
    assert body["totals"] == {"total": 16500, "cash": 1500, "mtn_momo": 15000, "orange_money": 0}
    assert body["days"] == 5 and body["granularity"] == "day"
    assert [s["name"] for s in body["by_service"]][:2] == ["Musculation", "Fitness"]  # biggest first
    assert body["by_service"][0]["share_pct"] == round(15000 * 100 / 16500, 1)


def test_period_boundaries_follow_yaounde_midnight(mm, w):
    pay(w, w["muscu"], 1000, at(date(2026, 12, 5), hour=0))   # 00:00 in Yaoundé: today
    pay(w, w["muscu"], 2000, at(date(2026, 12, 4), hour=23))  # 23:00 the day before
    assert get(mm, TODAY, TODAY).json()["totals"]["total"] == 1000


def test_comparison_with_the_previous_period_of_same_length(mm, w):
    pay(w, w["muscu"], 30000, at(date(2026, 12, 3)))
    pay(w, w["muscu"], 20000, at(date(2026, 11, 28)))  # inside the previous 7 days
    body = get(mm, date(2026, 11, 29), TODAY).json()  # 7 days
    assert body["previous"]["from"] == "2026-11-22" and body["previous"]["to"] == "2026-11-28"
    assert body["previous"]["total"] == 20000 and body["previous"]["change_pct"] == 50.0


def test_no_comparison_percentage_when_nothing_before(mm, w):
    pay(w, w["muscu"], 5000, at(TODAY))
    assert get(mm, TODAY, TODAY).json()["previous"]["change_pct"] is None


def test_series_has_every_day_even_empty_ones(mm, w):
    pay(w, w["muscu"], 5000, at(date(2026, 12, 2)))
    series = get(mm, date(2026, 12, 1), date(2026, 12, 3)).json()["series"]
    assert [(s["start"], s["total"]) for s in series] == [
        ("2026-12-01", 0), ("2026-12-02", 5000), ("2026-12-03", 0)]


@pytest.mark.parametrize("days,grain", [(1, "day"), (31, "day"), (32, "week"), (184, "week"), (185, "month"),
                                        (366, "month")])
def test_bar_size_follows_period_length(days, grain):
    assert granularity_for(days) == grain


def test_weeks_and_months_are_clipped_to_the_period():
    weeks = buckets(date(2026, 12, 3), date(2026, 12, 20), "week")  # Thu 3 .. Sun 20
    assert weeks[0] == (date(2026, 12, 3), date(2026, 12, 6))
    assert weeks[-1] == (date(2026, 12, 14), date(2026, 12, 20))
    months = buckets(date(2026, 1, 15), date(2026, 3, 10), "month")
    assert months == [(date(2026, 1, 15), date(2026, 1, 31)), (date(2026, 2, 1), date(2026, 2, 28)),
                      (date(2026, 3, 1), date(2026, 3, 10))]


def test_a_year_is_twelve_or_thirteen_monthly_bars(mm, w):
    body = get(mm, date(2025, 12, 6), TODAY).json()
    assert body["granularity"] == "month" and len(body["series"]) == 13


def test_cancelled_payments_are_excluded_and_counted(mm, w):
    pay(w, w["muscu"], 5000, at(TODAY))
    pay(w, w["muscu"], 7000, at(TODAY), status="cancelled")
    body = get(mm, TODAY, TODAY).json()
    assert body["totals"]["total"] == 5000
    assert body["counts"]["cancelled_payments"] == {"count": 1, "amount": 7000}


def test_cafeteria_daily_sales_are_counted_on_their_date(mm, w):
    DailySale.objects.create(gym=w["gym"], service=w["cafe"], date=date(2026, 12, 4), amount_cash=8000,
                             amount_momo=2000, amount_orange=0, entered_by=w["user"])
    body = get(mm, date(2026, 12, 4), date(2026, 12, 4)).json()
    assert body["totals"]["total"] == 10000 and body["by_kind"]["daily_sales"] == 10000


def test_registration_fees_are_their_own_line(mm, w):
    fee(w, 5000, at(TODAY))
    pay(w, w["muscu"], 15000, at(TODAY), kind="session")
    body = get(mm, TODAY, TODAY).json()
    assert body["registration"]["total"] == 5000 and body["registration"]["count"] == 1
    assert body["totals"]["total"] == 20000 and body["by_kind"]["registration"] == 5000


def test_counts_sessions_new_subscriptions_renewals_and_checkins(mm, w):
    plan = Plan.objects.create(service=w["muscu"], name="Monthly", duration_days=30, price=15000)
    from apps.subscriptions.models import Subscription

    sub = Subscription.objects.create(gym=w["gym"], member=w["member"], service=w["muscu"], plan=plan,
                                      start_date=TODAY, end_date=date(2027, 1, 4), created_by=w["user"])
    for prev in (None, date(2027, 1, 4)):
        p = Payment.objects.create(gym=w["gym"], member=w["member"], service=w["muscu"], subscription=sub,
                                   kind="subscription", amount=15000, method="cash", recorded_by=w["user"],
                                   previous_end_date=prev)
        Payment.objects.filter(pk=p.pk).update(created_at=at(TODAY))
    pay(w, w["fitness"], 1500, at(TODAY))
    CheckIn.objects.create(gym=w["gym"], member=w["member"], service=w["muscu"], subscription=sub,
                           checked_by=w["user"], checked_at=at(TODAY), day=TODAY, result="accepted",
                           client_uuid="11111111-1111-4111-8111-111111111111", synced_at=at(TODAY))
    counts = get(mm, TODAY, TODAY).json()["counts"]
    assert counts["new_subscriptions"] == 1 and counts["renewals"] == 1
    assert counts["sessions_sold"] == 1 and counts["checkins_accepted"] == 1


def test_best_day_and_average(mm, w):
    pay(w, w["muscu"], 3000, at(date(2026, 12, 1)))
    pay(w, w["muscu"], 9000, at(date(2026, 12, 3)))
    body = get(mm, date(2026, 12, 1), TODAY).json()
    assert body["best_day"] == {"date": "2026-12-03", "total": 9000}
    assert body["average_per_day"] == round(12000 / 5)


@pytest.mark.parametrize("first,last,code", [
    (date(2026, 12, 5), date(2026, 12, 1), "validation_error"),   # ends before it starts
    (date(2026, 12, 1), date(2026, 12, 6), "date_in_future"),
    (date(2022, 1, 1), TODAY, "period_too_long"),
])
def test_bad_periods_are_refused(mm, w, first, last, code):
    res = get(mm, first, last)
    assert res.status_code == 400 and res.json()["code"] == code


def test_missing_dates_are_refused(mm, w):
    assert mm.get(URL).status_code == 400


def test_service_manager_sees_only_their_services_and_no_fees(client_for, service_manager, w):
    UserService.objects.create(user=service_manager, service=w["fitness"])
    pay(w, w["muscu"], 15000, at(TODAY))
    pay(w, w["fitness"], 1500, at(TODAY))
    fee(w, 5000, at(TODAY))
    body = get(client_for(service_manager), TODAY, TODAY).json()
    assert body["totals"]["total"] == 1500
    assert [s["name"] for s in body["by_service"]] == ["Fitness"]
    assert "registration" not in body


def test_owner_sees_the_whole_gym(client_for, owner, w):
    pay(w, w["muscu"], 15000, at(TODAY))
    fee(w, 5000, at(TODAY))
    assert get(client_for(owner), TODAY, TODAY).json()["totals"]["total"] == 20000


def test_coach_gets_no_money(client_for, make_user, gym, w):
    coach = make_user(User.Role.COACH, phone="690900050", gyms=[gym])
    UserService.objects.create(user=coach, service=w["muscu"])
    assert get(client_for(coach), TODAY, TODAY).status_code == 403


def test_today_dashboard_also_counts_registration_fees(mm, w):
    fee(w, 5000, at(TODAY))
    body = mm.get("/api/v1/reports/dashboard").json()
    assert body["registration"]["today"]["total"] == 5000
    assert body["totals"]["today"]["total"] == 5000
