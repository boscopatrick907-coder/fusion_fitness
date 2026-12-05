from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError

from apps.catalog.models import Service
from apps.catalog.permissions import services_for

from .models import Payment
from .permissions import can_cancel_payments, visible_payments


def find_replay(*, user, client_uuid):
    """
    The payment already recorded for this client_uuid, or None.
    A key used by another staff member is refused: keys are random per request,
    so that only happens by mistake or on purpose.
    """
    if not client_uuid:
        return None
    payment = Payment.objects.select_related("subscription").filter(client_uuid=client_uuid).first()
    if payment is None:
        return None
    if payment.recorded_by_id != user.id:
        raise ApiError("idempotency_conflict", _("This request id was already used."), status_code=409)
    payment.replayed = True  # the view tells the app with a header
    return payment


def idempotency_mismatch():
    return ApiError(
        "idempotency_conflict",
        _("This request id was already used for a different payment."),
        status_code=409,
    )


def record_rental_payment(*, user, service, amount, method, customer_name,
                          customer_phone="", event_date=None, note="", client_uuid=None):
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

    def replay_or_conflict():
        existing = find_replay(user=user, client_uuid=client_uuid)
        if existing and (existing.service_id != service.id or existing.amount != amount):
            raise idempotency_mismatch()
        return existing

    existing = replay_or_conflict()
    if existing:
        return existing
    try:
        with transaction.atomic():
            payment = Payment.objects.create(
                gym=service.gym, service=service, kind=Payment.Kind.RENTAL, amount=amount, method=method,
                customer_name=customer_name, customer_phone=customer_phone,
                event_date=event_date, note=note, recorded_by=user, client_uuid=client_uuid,
            )
            record(user=user, action=AuditLog.Action.CREATE, instance=payment,
                   after=snapshot(payment), gym=payment.gym)
    except IntegrityError:
        # Two copies of the same request at the same moment: the other one won.
        existing = replay_or_conflict() if client_uuid else None
        if existing is None:
            raise
        return existing
    return payment


def sell_session(*, user, plan, method, member=None, customer_name="", customer_phone="", client_uuid=None):
    """
    One visit today, paid at the door (the "séance"): no subscription, no
    registration fee, and the visitor's name is optional (decided with the
    client, Dec 2026). The price comes from the plan, never from the app.
    """
    from apps.catalog.models import Plan

    service = plan.service
    if plan.kind != Plan.Kind.SESSION:
        raise ApiError("plan_not_session", _("This plan is a subscription, not a single session."), status_code=400)
    if not plan.active or not service.active:
        raise ApiError("plan_inactive", _("This price is no longer on sale."), status_code=400)
    if not services_for(user).filter(pk=service.pk).exists():
        raise ApiError("not_your_service", _("You do not manage this service."), status_code=403)
    if member is not None and member.gym_id != service.gym_id:
        raise ApiError("member_other_gym", _("This member is registered at another gym."), status_code=400)
    if member is not None and not customer_name:
        customer_name = member.name

    def replay_or_conflict():
        existing = find_replay(user=user, client_uuid=client_uuid)
        if existing and (existing.kind != Payment.Kind.SESSION or existing.plan_price_snapshot != plan.price
                         or existing.service_id != service.id):
            raise idempotency_mismatch()
        return existing

    existing = replay_or_conflict()
    if existing:
        return existing
    try:
        with transaction.atomic():
            payment = Payment.objects.create(
                gym=service.gym, service=service, member=member, kind=Payment.Kind.SESSION,
                amount=plan.price, plan_price_snapshot=plan.price, method=method,
                customer_name=customer_name, customer_phone=customer_phone,
                recorded_by=user, client_uuid=client_uuid,
            )
            record(user=user, action=AuditLog.Action.CREATE, instance=payment,
                   after=snapshot(payment), gym=payment.gym)
    except IntegrityError:
        existing = replay_or_conflict() if client_uuid else None
        if existing is None:
            raise
        return existing
    return payment


def plan_cancel_effect(payment, subscription=None):
    """
    What cancelling this payment would do to its subscription, WITHOUT changing
    anything. The cancel itself (below) applies exactly this result, so the
    warning the app shows and what really happens can never disagree.

    Returns None for payments with no subscription (rentals) or already cancelled,
    otherwise a dict:
      action          "cancel_subscription" | "restore_end_date" | "remove_days" | "none"
      subscription    id
      end_date_before the subscription's end date now
      end_date_after  the end date after cancelling (None if it gets cancelled)

    Rules (CLAUDE.md section 8, rule 6):
      - no other valid payment on the subscription -> the subscription is cancelled
      - it was the latest renewal -> end date goes back to what it was before
      - an older payment while later renewals stay valid -> its days are removed
    """
    from apps.subscriptions.models import Subscription

    if not payment.subscription_id or payment.status != Payment.Status.VALID:
        return None
    sub = subscription or payment.subscription
    effect = {"subscription": sub.pk, "end_date_before": sub.end_date, "end_date_after": sub.end_date}
    if sub.status == Subscription.Status.CANCELLED:
        return {**effect, "action": "none"}
    others_paid = sub.payments.filter(status=Payment.Status.VALID).exclude(pk=payment.pk).exists()
    if not others_paid:
        return {**effect, "action": "cancel_subscription", "end_date_after": None}
    if payment.previous_end_date and payment.period_end_date == sub.end_date:
        return {**effect, "action": "restore_end_date", "end_date_after": payment.previous_end_date}
    # Payments recorded before these fields existed fall back to the plan length.
    days = payment.days_added or sub.plan.duration_days
    return {**effect, "action": "remove_days",
            "end_date_after": max(sub.end_date - timedelta(days=days), sub.start_date)}


def _undo_subscription_days(*, user, payment):
    """Apply plan_cancel_effect to the (locked) subscription and log it."""
    from apps.subscriptions.models import Subscription

    sub = Subscription.objects.select_for_update().get(pk=payment.subscription_id)
    effect = plan_cancel_effect(payment, sub)
    if effect is None or effect["action"] == "none":
        return sub
    before = snapshot(sub)
    if effect["action"] == "cancel_subscription":
        sub.status = Subscription.Status.CANCELLED
        action = AuditLog.Action.CANCEL
    else:
        sub.end_date = effect["end_date_after"]
        action = AuditLog.Action.UPDATE
    sub.save(update_fields=["status", "end_date", "updated_at"])
    record(user=user, action=action, instance=sub, before=before, after=snapshot(sub), gym=sub.gym)
    return sub


def _undo_registration(*, user, payment):
    from apps.members.models import Member

    member = Member.objects.select_for_update().get(pk=payment.member_id)
    still_paid = Payment.objects.filter(
        member=member, kind=Payment.Kind.REGISTRATION, status=Payment.Status.VALID
    ).exclude(pk=payment.pk).exists()
    if still_paid or member.registration_paid_on is None:
        return
    before = snapshot(member)
    member.registration_paid_on = None
    member.save(update_fields=["registration_paid_on", "updated_at"])
    record(user=user, action=AuditLog.Action.UPDATE, instance=member, before=before,
           after=snapshot(member), gym=member.gym)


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
        if payment.subscription_id:
            # Decide the subscription change first, while this payment still counts as valid.
            _undo_subscription_days(user=user, payment=payment)
        if payment.kind == Payment.Kind.REGISTRATION:
            # The fee was taken back, so the member owes it again with their next new subscription.
            _undo_registration(user=user, payment=payment)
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
    return payment
