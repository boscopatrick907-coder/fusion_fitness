"""
Check-in rules (CLAUDE.md section 8 rule 5, section 11).

The same function decides for an online scan and for each item of an offline
batch, so the door and the server can never disagree about the rules.
"""
import uuid
from datetime import timedelta

from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.subscriptions.models import Subscription

from .models import CheckIn

# The phone's clock is trusted only within these limits.
MAX_FUTURE = timedelta(minutes=10)  # a slightly fast clock is fine
MAX_AGE = timedelta(days=30)        # an offline queue older than this is suspicious


def decide(member, service, day):
    """
    Was this member allowed into this service on this day?
    Returns (subscription or None, reason or "").
    Judged on the day of the check-in, not the day of the sync: someone who
    trained while valid stays accepted even if the sync arrives after expiry.
    """
    sub = (
        Subscription.objects.filter(member=member, service=service)
        .exclude(status=Subscription.Status.CANCELLED)
        .first()
    )
    if sub is None or day < sub.start_date:
        return sub, CheckIn.Reason.NO_SUBSCRIPTION
    if sub.status == Subscription.Status.FROZEN:
        return sub, CheckIn.Reason.FROZEN
    if day > sub.end_date:
        return sub, CheckIn.Reason.EXPIRED
    return sub, ""


def record_checkin(*, user, member, service, client_uuid=None, checked_at=None, source=CheckIn.Source.ONLINE):
    """
    Decide and store one check-in. Returns (checkin, outcome):
      "created"   a new check-in was stored (accepted or rejected)
      "repeat"    the member was already accepted today: the existing one is returned
      "duplicate" this client_uuid was already received: the stored one is returned
    Safe to call twice with the same client_uuid.
    """
    now = timezone.now()
    client_uuid = client_uuid or uuid.uuid4()

    existing = CheckIn.objects.filter(client_uuid=client_uuid).first()
    if existing is not None:
        return existing, "duplicate"

    checked_at = checked_at or now
    time_ok = now - MAX_AGE <= checked_at <= now + MAX_FUTURE
    day = timezone.localtime(checked_at).date()  # the day in Yaoundé

    if time_ok:
        subscription, reason = decide(member, service, day)
    else:
        subscription, reason = None, CheckIn.Reason.INVALID_TIME

    if not reason:
        already = CheckIn.objects.filter(
            member=member, service=service, day=day, result=CheckIn.Result.ACCEPTED
        ).first()
        if already is not None:
            return already, "repeat"

    try:
        with transaction.atomic():  # savepoint: a race only affects this one item
            checkin = CheckIn.objects.create(
                gym=service.gym,
                member=member,
                service=service,
                subscription=subscription,
                checked_by=user,
                client_uuid=client_uuid,
                checked_at=checked_at,
                day=day,
                synced_at=now,
                source=source,
                result=CheckIn.Result.REJECTED if reason else CheckIn.Result.ACCEPTED,
                reason=reason,
            )
    except IntegrityError:
        # Another request stored the same uuid, or today's accepted check-in, a moment ago.
        same_uuid = CheckIn.objects.filter(client_uuid=client_uuid).first()
        if same_uuid is not None:
            return same_uuid, "duplicate"
        return (
            CheckIn.objects.get(member=member, service=service, day=day, result=CheckIn.Result.ACCEPTED),
            "repeat",
        )
    return checkin, "created"
