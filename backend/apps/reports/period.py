"""
Revenue for any period (the owner's dashboard: today, 7 days, 1 month,
3 months, a year, or any two dates).

Everything is read, nothing is written. Money is grouped by day in Yaoundé
time with a handful of queries, then bucketed here into days, weeks or months
depending on the length of the period, so the chart always has a sensible
number of bars. Every day of the period is present, with zeros where nothing
happened, so the chart never skips a day.
"""
from collections import defaultdict
from datetime import timedelta

from django.db.models import Count, Q, Sum
from django.db.models.functions import TruncDate

from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.payments.models import Payment
from apps.sales.models import DailySale

from .services import METHODS, _day_start, _empty_money

MAX_DAYS = 3 * 366  # three years is plenty for a phone screen
DAY_BUCKETS_UP_TO = 31  # one bar per day up to a month
WEEK_BUCKETS_UP_TO = 184  # one bar per week up to six months, then one per month


def granularity_for(days):
    if days <= DAY_BUCKETS_UP_TO:
        return "day"
    if days <= WEEK_BUCKETS_UP_TO:
        return "week"
    return "month"


def buckets(first, last, granularity):
    """[(start, end)] covering first..last inclusive, clipped to the period."""
    out = []
    cursor = first
    while cursor <= last:
        if granularity == "day":
            end = cursor
        elif granularity == "week":
            end = cursor + timedelta(days=6 - cursor.weekday())  # to Sunday
        else:
            next_month = (cursor.replace(day=28) + timedelta(days=4)).replace(day=1)
            end = next_month - timedelta(days=1)
        end = min(end, last)
        out.append((cursor, end))
        cursor = end + timedelta(days=1)
    return out


def _money_by_day(services, first, last, include_registration, gym):
    """
    {day: {service_id or "registration": {kind: {method: amount}}}} for valid payments,
    plus cafeteria/car wash daily totals. One grouped query each.
    """
    start, end = _day_start(first), _day_start(last + timedelta(days=1))
    scope = Q(service__in=services)
    if include_registration:
        scope |= Q(gym=gym, kind=Payment.Kind.REGISTRATION)
    rows = (
        Payment.objects.filter(scope, status=Payment.Status.VALID, created_at__gte=start, created_at__lt=end)
        .annotate(day=TruncDate("created_at"))
        .values("day", "service_id", "kind", "method")
        .annotate(amount=Sum("amount"), count=Count("id"))
    )
    money = defaultdict(lambda: defaultdict(lambda: defaultdict(lambda: defaultdict(int))))
    counts = defaultdict(int)  # (service_id or "registration", kind) -> number of payments
    for r in rows:
        key = "registration" if r["kind"] == Payment.Kind.REGISTRATION else r["service_id"]
        money[r["day"]][key][r["kind"]][r["method"]] += r["amount"]
        counts[(key, r["kind"])] += r["count"]
    for s in DailySale.objects.filter(service__in=services, date__gte=first, date__lte=last).values(
        "date", "service_id", "amount_cash", "amount_momo", "amount_orange"
    ):
        by_method = money[s["date"]][s["service_id"]]["daily_sales"]
        by_method["cash"] += s["amount_cash"]
        by_method["mtn_momo"] += s["amount_momo"]
        by_method["orange_money"] += s["amount_orange"]
    return money, counts


def _sum(money, days=None, key=None):
    """Total by method across the given days and key (service id, "registration"), or all."""
    out = _empty_money()
    for day, per_key in money.items():
        if days is not None and day not in days:
            continue
        for k, per_kind in per_key.items():
            if key is not None and k != key:
                continue
            for per_method in per_kind.values():
                for method, amount in per_method.items():
                    out[method] += amount
                    out["total"] += amount
    return out


def _by_kind(money):
    out = defaultdict(int)
    for per_key in money.values():
        for per_kind in per_key.values():
            for kind, per_method in per_kind.items():
                out[kind] += sum(per_method.values())
    return {k: out.get(k, 0) for k in ("subscription", "registration", "session", "rental", "daily_sales")}


def _pct_change(now, before):
    if not before:
        return None  # nothing to compare with: say so instead of "+100%"
    return round((now - before) * 100 / before, 1)


def build_revenue(*, gym, services, first, last, include_registration):
    """
    Money and activity between two days (inclusive), with the same-length
    period just before it for comparison.
    """
    services = list(services.order_by("type", "name"))
    days = (last - first).days + 1
    grain = granularity_for(days)
    prev_last = first - timedelta(days=1)
    prev_first = prev_last - timedelta(days=days - 1)

    money, counts = _money_by_day(services, first, last, include_registration, gym)
    prev_money, _ = _money_by_day(services, prev_first, prev_last, include_registration, gym)
    totals = _sum(money)
    prev_total = _sum(prev_money)["total"]

    series = []
    for start, end in buckets(first, last, grain):
        span = {start + timedelta(days=i) for i in range((end - start).days + 1)}
        series.append({"start": start, "end": end, "total": _sum(money, days=span)["total"]})

    daily_totals = [(d, _sum(money, days={d})["total"]) for d in (first + timedelta(i) for i in range(days))]
    best = max(daily_totals, key=lambda pair: (pair[1], pair[0])) if daily_totals else None

    checkins = {
        row["service_id"]: row
        for row in CheckIn.objects.filter(service__in=services, day__gte=first, day__lte=last)
        .values("service_id")
        .annotate(
            accepted=Count("id", filter=Q(result=CheckIn.Result.ACCEPTED)),
            refused=Count("id", filter=Q(result=CheckIn.Result.REJECTED)),
        )
    }
    sub_rows = (
        Payment.objects.filter(
            service__in=services, kind=Payment.Kind.SUBSCRIPTION, status=Payment.Status.VALID,
            created_at__gte=_day_start(first), created_at__lt=_day_start(last + timedelta(days=1)),
        )
        .values("service_id")
        .annotate(new=Count("id", filter=Q(previous_end_date__isnull=True)),
                  renewals=Count("id", filter=Q(previous_end_date__isnull=False)))
    )
    subs = {r["service_id"]: r for r in sub_rows}

    by_service = []
    for svc in services:
        m = _sum(money, key=svc.id)
        row = {
            "id": svc.id, "name": svc.name, "type": svc.type, "active": svc.active, **m,
            "share_pct": round(m["total"] * 100 / totals["total"], 1) if totals["total"] else 0,
            "sessions_sold": counts.get((svc.id, Payment.Kind.SESSION), 0),
            "new_subscriptions": subs.get(svc.id, {}).get("new", 0),
            "renewals": subs.get(svc.id, {}).get("renewals", 0),
        }
        if svc.type == svc.ServiceType.SUBSCRIPTION:
            c = checkins.get(svc.id, {})
            row["checkins"] = {"accepted": c.get("accepted", 0), "refused": c.get("refused", 0)}
        by_service.append(row)
    by_service.sort(key=lambda r: (-r["total"], r["name"]))

    cancelled = Payment.objects.filter(
        Q(service__in=services) | (Q(gym=gym, kind=Payment.Kind.REGISTRATION) if include_registration else Q(pk=None)),
        status=Payment.Status.CANCELLED,
        created_at__gte=_day_start(first), created_at__lt=_day_start(last + timedelta(days=1)),
    ).aggregate(count=Count("id"), amount=Sum("amount"))

    result = {
        "gym": {"id": gym.id, "name": gym.name},
        "from": first,
        "to": last,
        "days": days,
        "granularity": grain,
        "totals": totals,
        "average_per_day": round(totals["total"] / days),
        "best_day": {"date": best[0], "total": best[1]} if best and best[1] else None,
        "previous": {"from": prev_first, "to": prev_last, "total": prev_total,
                     "change_pct": _pct_change(totals["total"], prev_total)},
        "series": series,
        "by_service": by_service,
        "by_kind": _by_kind(money),
        "counts": {
            "checkins_accepted": sum(r.get("checkins", {}).get("accepted", 0) for r in by_service),
            "checkins_refused": sum(r.get("checkins", {}).get("refused", 0) for r in by_service),
            "sessions_sold": sum(r["sessions_sold"] for r in by_service),
            "new_subscriptions": sum(r["new_subscriptions"] for r in by_service),
            "renewals": sum(r["renewals"] for r in by_service),
            "cancelled_payments": {"count": cancelled["count"], "amount": cancelled["amount"] or 0},
        },
    }
    if include_registration:
        result["registration"] = {
            "count": counts.get(("registration", Payment.Kind.REGISTRATION), 0),
            **_sum(money, key="registration"),
        }
        result["counts"]["new_members"] = Member.objects.filter(
            gym=gym, created_at__gte=_day_start(first), created_at__lt=_day_start(last + timedelta(days=1))
        ).count()
    return result

