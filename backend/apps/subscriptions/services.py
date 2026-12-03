"""
Selling and renewing subscriptions (CLAUDE.md section 8, rules 2, 3 and 7).

Each sale or renewal records its payment in the same database transaction:
either both are saved or neither is. The amount always comes from the plan on
the server, never from the app.
"""
from django.db import IntegrityError, transaction
from django.utils.translation import gettext_lazy as _

from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.catalog.models import Service
from apps.catalog.permissions import services_for
from apps.core.exceptions import ApiError
from apps.members.models import Member
from apps.payments.models import Payment
from apps.payments.services import find_replay, idempotency_mismatch

from .models import Subscription, period_end, today


def _check_plan_can_be_sold(user, plan, service=None):
    """The plan must be on sale, in a subscription service this user handles."""
    if service is not None and plan.service_id != service.id:
        raise ApiError("plan_wrong_service", _("This plan belongs to another service."), status_code=400)
    if not plan.active:
        raise ApiError("plan_inactive", _("This plan is no longer on sale."), status_code=400)
    svc = plan.service
    if not svc.active or svc.type != Service.ServiceType.SUBSCRIPTION:
        raise ApiError("service_unavailable", _("This service does not sell subscriptions."), status_code=400)
    if not services_for(user).filter(pk=svc.pk).exists():
        raise ApiError("not_your_service", _("You do not manage this service."), status_code=403)


def _record_payment(*, user, subscription, plan, method, previous_end_date=None, client_uuid=None):
    payment = Payment.objects.create(
        gym=subscription.gym,
        member=subscription.member,
        subscription=subscription,
        service=subscription.service,
        amount=plan.price,               # from the server, never from the app
        plan_price_snapshot=plan.price,  # rule 7: later price changes never touch this
        previous_end_date=previous_end_date,
        period_end_date=subscription.end_date,
        days_added=plan.duration_days,
        method=method,
        client_uuid=client_uuid,
        recorded_by=user,
    )
    record(user=user, action=AuditLog.Action.CREATE, instance=payment, after=snapshot(payment), gym=payment.gym)
    return payment


def sell_subscription(*, user, member, plan, method, client_uuid=None):
    """
    New subscription starting today, paid now. Refuses if the member already has
    a live one for this service: that one must be renewed instead (rule 2).
    Returns (subscription, payment).
    """
    _check_plan_can_be_sold(user, plan)
    if member.gym_id != plan.service.gym_id:
        raise ApiError("member_other_gym", _("This member is registered at another gym."), status_code=400)

    with transaction.atomic():
        # Lock the member row: two cashiers selling at the same second wait for each other.
        Member.objects.select_for_update().get(pk=member.pk)
        # Same request again (the phone retried)? Return what was recorded the first time.
        replay = find_replay(user=user, client_uuid=client_uuid)
        if replay:
            if replay.member_id != member.id or replay.service_id != plan.service_id:
                raise idempotency_mismatch()
            return replay.subscription, replay
        existing = Subscription.objects.filter(member=member, service=plan.service).exclude(
            status=Subscription.Status.CANCELLED
        ).first()
        if existing is not None:
            raise ApiError(
                "subscription_exists",
                _("This member already has a subscription for this service. Renew it instead."),
                status_code=409,
                details={"subscription": existing.pk},
            )
        start = today()
        try:
            with transaction.atomic():
                subscription = Subscription.objects.create(
                    gym=plan.service.gym,
                    member=member,
                    service=plan.service,
                    plan=plan,
                    start_date=start,
                    end_date=period_end(start, plan),
                    created_by=user,
                )
        except IntegrityError:  # the database constraint caught a race
            raise ApiError(
                "subscription_exists",
                _("This member already has a subscription for this service. Renew it instead."),
                status_code=409,
            )
        record(
            user=user, action=AuditLog.Action.CREATE, instance=subscription,
            after=snapshot(subscription), gym=subscription.gym,
        )
        payment = _record_payment(
            user=user, subscription=subscription, plan=plan, method=method, client_uuid=client_uuid
        )
    return subscription, payment


def renew_subscription(*, user, subscription_id, method, plan=None, client_uuid=None):
    """
    Rule 3: still active -> new end = old end + plan days.
            expired      -> new end = today + plan days.
    The member may switch to another plan of the same service.
    Returns (subscription, payment).
    """
    from .permissions import visible_subscriptions

    with transaction.atomic():
        # Lock the row so two renewals at once cannot both read the old end date.
        subscription = (
            visible_subscriptions(user).select_for_update().filter(pk=subscription_id).first()
        )
        if subscription is None:
            raise ApiError("not_found", _("Subscription not found."), status_code=404)
        # Same renewal again (the phone retried)? Do not extend twice.
        replay = find_replay(user=user, client_uuid=client_uuid)
        if replay:
            if replay.subscription_id != subscription.id:
                raise idempotency_mismatch()
            subscription.refresh_from_db()
            return subscription, replay
        if subscription.status == Subscription.Status.CANCELLED:
            raise ApiError("cancelled", _("This subscription was cancelled. Sell a new one."), status_code=409)
        if subscription.status == Subscription.Status.FROZEN:
            raise ApiError("frozen", _("This subscription is frozen. Unfreeze it first."), status_code=409)

        plan = plan or subscription.plan
        _check_plan_can_be_sold(user, plan, service=subscription.service)

        before = snapshot(subscription)
        previous_end_date = subscription.end_date
        now = today()
        start_from = subscription.end_date if subscription.end_date >= now else now
        subscription.end_date = period_end(start_from, plan)
        subscription.plan = plan
        subscription.save(update_fields=["end_date", "plan", "updated_at"])
        record(
            user=user, action=AuditLog.Action.UPDATE, instance=subscription,
            before=before, after=snapshot(subscription), gym=subscription.gym,
        )
        payment = _record_payment(
            user=user, subscription=subscription, plan=plan, method=method,
            previous_end_date=previous_end_date, client_uuid=client_uuid,
        )
    return subscription, payment
