from datetime import timedelta

from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError

from apps.catalog.models import Service
from apps.catalog.permissions import services_for

from .models import Payment
from .permissions import can_cancel_payments, visible_payments


def record_rental_payment(*, user, service, amount, method, customer_name,
                          customer_phone="", event_date=None, note=""):
    """
    A one-off payment for a rental service such as the hall. There is no plan:
    the amount is agreed with the customer and typed by the manager.
    """
    if not services_for(user).filter(pk=service.pk).exists():
        raise ApiError("not_your_service", _("You do not manage this service."), status_code=403)
    if service.type != Service.ServiceType.RENTAL:
        raise ApiError(
            "not_rental_service",
            _("Only rental services take direct payments. Subscriptions are paid when sold or renewed."),
            status_code=400,
        )
    if not service.active:
        raise ApiError("service_unavailable", _("This service is deactivated."), status_code=400)
    with transaction.atomic():
        payment = Payment.objects.create(
            gym=service.gym, service=service, amount=amount, method=method,
            customer_name=customer_name, customer_phone=customer_phone,
            event_date=event_date, note=note, recorded_by=user,
        )
        record(user=user, action=AuditLog.Action.CREATE, instance=payment, after=snapshot(payment), gym=payment.gym)
    return payment


def _undo_subscription_days(*, user, payment):
    """
    A cancelled payment takes back what it bought:
      - no other valid payment on the subscription -> the subscription is cancelled
      - it was the latest renewal -> end date goes back to what it was before
      - an older payment while later renewals stay valid -> remove its days
    Logged in the audit log like any change.
    """
    from apps.subscriptions.models import Subscription

    sub = Subscription.objects.select_for_update().get(pk=payment.subscription_id)
    if sub.status == Subscription.Status.CANCELLED:
        return sub
    before = snapshot(sub)
    others_paid = sub.payments.filter(status=Payment.Status.VALID).exclude(pk=payment.pk).exists()
    if not others_paid:
        sub.status = Subscription.Status.CANCELLED
        action = AuditLog.Action.CANCEL
    else:
        if payment.previous_end_date and payment.period_end_date == sub.end_date:
            sub.end_date = payment.previous_end_date
        else:
            # Payments recorded before these fields existed fall back to the plan length.
            days = payment.days_added or sub.plan.duration_days
            sub.end_date = max(sub.end_date - timedelta(days=days), sub.start_date)
        action = AuditLog.Action.UPDATE
    sub.save(update_fields=["status", "end_date", "updated_at"])
    record(user=user, action=action, instance=sub, before=before, after=snapshot(sub), gym=sub.gym)
    return sub


def cancel_payment(*, user, payment_id, reason):
    """
    Rule 6: a payment is never deleted. Cancelling keeps it, marks it cancelled,
    says why and who did it, and logs before/after in the audit log.
    The subscription it paid for loses those days, or is cancelled if nothing
    else paid for it. Both happen in one transaction.
    """
    if not can_cancel_payments(user):
        raise ApiError("forbidden", _("Only the main manager can cancel payments."), status_code=403)
    with transaction.atomic():
        payment = visible_payments(user).select_for_update().filter(pk=payment_id).first()
        if payment is None:
            raise ApiError("not_found", _("Payment not found."), status_code=404)
        if payment.status == Payment.Status.CANCELLED:
            raise ApiError("already_cancelled", _("This payment is already cancelled."), status_code=409)
        before = snapshot(payment)
        payment.status = Payment.Status.CANCELLED
        payment.cancel_reason = reason
        payment.cancelled_by = user
        payment.cancelled_at = timezone.now()
        payment.save(update_fields=["status", "cancel_reason", "cancelled_by", "cancelled_at", "updated_at"])
        record(
            user=user, action=AuditLog.Action.CANCEL, instance=payment,
            before=before, after=snapshot(payment), gym=payment.gym,
        )
        if payment.subscription_id:
            _undo_subscription_days(user=user, payment=payment)
    return payment
