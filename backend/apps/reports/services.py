"""
The dashboard (CLAUDE.md section 9: revenue today and this month per service,
subscriptions expiring this week, check-ins today).

Everything is read, nothing is written. A few grouped queries, whatever the
number of members, so it stays fast on a phone connection.
"""
from datetime import datetime, time, timedelta

from django.db.models import Count, Q, Sum
from django.utils import timezone

from apps.checkins.models import CheckIn
from apps.payments.models import Payment
from apps.sales.models import DailySale
from apps.subscriptions.models import EXPIRING_SOON_DAYS, Subscription

METHODS = ("cash", "mtn_momo", "orange_money")
EXPIRING_LIST_LIMIT = 100


def _day_start(day):
    """Midnight at the start of `day` in Yaoundé, as an aware datetime."""
    return timezone.make_aware(datetime.combine(day, time.min))


def _empty_money():
    return {"total": 0, **{m: 0 for m in METHODS}}


def _payments_by_service(services, start, end):
    """{service_id: {total, cash, mtn_momo, orange_money}} for valid payments in [start, end)."""
    out = {}
    rows = (
        Payment.objects.filter(service__in=services, status=Payment.Status.VALID,
                               created_at__gte=start, created_at__lt=end)
        .values("service_id", "method")
        .annotate(amount=Sum("amount"))
    )
    for row in rows:
        money = out.setdefault(row["service_id"], _empty_money())
        money[row["method"]] += row["amount"]
        money["total"] += row["amount"]
    return out


def _sales_by_service(services, first_day, last_day):
    """Same shape, from the cafeteria/car wash daily totals between two dates (inclusive)."""
    out = {}
    rows = (
        DailySale.objects.filter(service__in=services, date__gte=first_day, date__lte=last_day)
        .values("service_id")
        .annotate(cash=Sum("amount_cash"), momo=Sum("amount_momo"), orange=Sum("amount_orange"))
    )
    for row in rows:
        out[row["service_id"]] = {
            "cash": row["cash"], "mtn_momo": row["momo"], "orange_money": row["orange"],
            "total": row["cash"] + row["momo"] + row["orange"],
        }
    return out


def _registration_money(gym, start, end):
    """Registration fees belong to no service: summed on their own (owner and main manager only)."""
    money = _empty_money()
    for row in (
        Payment.objects.filter(gym=gym, kind=Payment.Kind.REGISTRATION, status=Payment.Status.VALID,
                               created_at__gte=start, created_at__lt=end)
        .values("method").annotate(amount=Sum("amount"))
    ):
        money[row["method"]] += row["amount"]
        money["total"] += row["amount"]
    return money


def build_dashboard(*, gym, services, day, include_registration=False):
    """
    The dashboard for one gym, limited to `services` (all of the gym's services for
    an owner or main manager, only their own for a service manager), on `day`.
    """
    services = list(services.order_by("type", "name"))
    month_first = day.replace(day=1)
    today_start, tomorrow_start = _day_start(day), _day_start(day + timedelta(days=1))
    month_start = _day_start(month_first)

    pay_today = _payments_by_service(services, today_start, tomorrow_start)
    pay_month = _payments_by_service(services, month_start, tomorrow_start)
    sales_today = _sales_by_service(services, day, day)
    sales_month = _sales_by_service(services, month_first, day)
    till_today = {
        s.service_id: s for s in DailySale.objects.filter(service__in=services, date=day)
    }
    checkins = {
        row["service_id"]: row
        for row in CheckIn.objects.filter(service__in=services, day=day)
        .values("service_id")
        .annotate(
            accepted=Count("id", filter=Q(result=CheckIn.Result.ACCEPTED)),
            rejected=Count("id", filter=Q(result=CheckIn.Result.REJECTED)),
        )
    }

    rows = []
    for svc in services:
        daily = svc.type == svc.ServiceType.DAILY_SALES
        today_money = (sales_today if daily else pay_today).get(svc.id, _empty_money())
        month_money = (sales_month if daily else pay_month).get(svc.id, _empty_money())
        row = {"id": svc.id, "name": svc.name, "type": svc.type, "active": svc.active,
               "today": today_money, "month": month_money}
        if daily:
            sale = till_today.get(svc.id)
            row["daily_sale_today"] = (
                {"id": sale.id, "status": sale.status, "difference": sale.difference} if sale else None
            )
        elif svc.type == svc.ServiceType.SUBSCRIPTION:  # rentals have no door
            c = checkins.get(svc.id, {})
            row["checkins_today"] = {"accepted": c.get("accepted", 0), "rejected": c.get("rejected", 0)}
        rows.append(row)

    registration = None
    if include_registration:
        registration = {"today": _registration_money(gym, today_start, tomorrow_start),
                        "month": _registration_money(gym, month_start, tomorrow_start)}

    def add(key):
        totals = _empty_money()
        for r in rows:
            for k in totals:
                totals[k] += r[key][k]
        if registration:
            for k in totals:
                totals[k] += registration[key][k]
        return totals

    cancelled = Payment.objects.filter(
        service__in=services, status=Payment.Status.CANCELLED,
        created_at__gte=today_start, created_at__lt=tomorrow_start,
    ).aggregate(count=Count("id"), amount=Sum("amount"))

    soon = day + timedelta(days=EXPIRING_SOON_DAYS)
    expiring_qs = (
        Subscription.objects.filter(
            service__in=services, status=Subscription.Status.ACTIVE, end_date__gte=day, end_date__lte=soon
        )
        .select_related("member", "service")
        .order_by("end_date", "member__name")
    )
    expiring = [
        {
            "subscription": s.id, "member": s.member_id, "member_name": s.member.name,
            "phone": s.member.phone, "service": s.service_id, "service_name": s.service.name,
            "end_date": s.end_date, "days_left": (s.end_date - day).days,
        }
        for s in expiring_qs[:EXPIRING_LIST_LIMIT]
    ]

    return {
        "gym": {"id": gym.id, "name": gym.name},
        "date": day,
        "month_start": month_first,
        "totals": {"today": add("today"), "month": add("month")},
        "cancelled_today": {"count": cancelled["count"], "amount": cancelled["amount"] or 0},
        "checkins_today": {
            "accepted": sum(r.get("checkins_today", {}).get("accepted", 0) for r in rows),
            "rejected": sum(r.get("checkins_today", {}).get("rejected", 0) for r in rows),
        },
        "services": rows,
        "registration": registration,
        "expiring": {"count": expiring_qs.count(), "members": expiring},
    }
