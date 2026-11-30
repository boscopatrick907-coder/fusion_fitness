"""
Daily sales: enter, correct, close (CLAUDE.md section 8, rule 8).
Every change is written to the audit log with before and after.
"""
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError
from apps.subscriptions.models import today

from .models import DailySale

AMOUNT_FIELDS = ("amount_cash", "amount_momo", "amount_orange")
MAX_BACKDATE_DAYS = 31  # a forgotten day can be entered, an old month cannot


def _check_date(day):
    now = today()
    if day > now:
        raise ApiError("date_in_future", _("You cannot enter sales for a future day."), status_code=400)
    if day < now - timedelta(days=MAX_BACKDATE_DAYS):
        raise ApiError("date_too_old", _("This day is too old to enter. Ask the main manager."), status_code=400)


def enter_sale(*, user, service, day, amounts):
    """One entry per service per day: a second one is refused and points to the first."""
    _check_date(day)
    try:
        with transaction.atomic():
            sale = DailySale.objects.create(
                gym=service.gym, service=service, date=day, entered_by=user,
                **{f: amounts.get(f, 0) for f in AMOUNT_FIELDS},
            )
    except IntegrityError:
        existing = DailySale.objects.get(service=service, date=day)
        raise ApiError(
            "sale_exists",
            _("This day is already entered for this service. Correct it instead."),
            status_code=409,
            details={"daily_sale": existing.pk},
        )
    record(user=user, action=AuditLog.Action.CREATE, instance=sale, after=snapshot(sale), gym=sale.gym)
    return sale


def correct_sale(*, user, sale_id, changes, reason="", visible):
    """
    While the day is open, its sales manager or the main manager may correct it.
    Once closed, only the main manager, with a reason (kept in the audit log).
    """
    with transaction.atomic():
        sale = visible.select_for_update().filter(pk=sale_id).first()
        if sale is None:
            raise ApiError("not_found", _("Daily sale not found."), status_code=404)
        if sale.status == DailySale.Status.CLOSED:
            if user.role != User.Role.MAIN_MANAGER:
                raise ApiError("closed", _("This day is closed. Only the main manager can correct it."), status_code=403)
            if not reason:
                raise ApiError(
                    "validation_error", _("Say why a closed day is corrected."), status_code=400,
                    details={"reason": [_("Required for a closed day.")]},
                )
        elif "counted_cash" in changes:
            raise ApiError(
                "validation_error", _("Counted cash is entered when the day is closed."), status_code=400,
                details={"counted_cash": [_("Close the day to enter it.")]},
            )

        before = snapshot(sale)
        for field in (*AMOUNT_FIELDS, "counted_cash"):
            if field in changes:
                setattr(sale, field, changes[field])
        if sale.status == DailySale.Status.CLOSED:
            sale.difference = sale.counted_cash - sale.amount_cash
        sale.save()
        after = snapshot(sale)
        if reason:
            after["correction_reason"] = reason
        record(user=user, action=AuditLog.Action.UPDATE, instance=sale, before=before, after=after, gym=sale.gym)
    return sale


def close_sale(*, user, sale_id, counted_cash, visible):
    """Close the day with the cash counted in the drawer; the server computes the difference."""
    with transaction.atomic():
        sale = visible.select_for_update().filter(pk=sale_id).first()
        if sale is None:
            raise ApiError("not_found", _("Daily sale not found."), status_code=404)
        if sale.status == DailySale.Status.CLOSED:
            raise ApiError("already_closed", _("This day is already closed."), status_code=409)
        before = snapshot(sale)
        sale.counted_cash = counted_cash
        sale.difference = counted_cash - sale.amount_cash
        sale.status = DailySale.Status.CLOSED
        sale.closed_by = user
        sale.closed_at = timezone.now()
        sale.save()
        record(user=user, action=AuditLog.Action.CLOSE, instance=sale, before=before, after=snapshot(sale), gym=sale.gym)
    return sale
