from datetime import timedelta

from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import NoDeleteMixin, TimeStampedModel

# "Expiring soon" = 7 days or fewer left (CLAUDE.md section 8, rule 4).
EXPIRING_SOON_DAYS = 7


def today():
    """Today's date in Yaoundé (settings.TIME_ZONE), not the server's UTC date."""
    return timezone.localdate()


class Subscription(NoDeleteMixin, TimeStampedModel):
    """
    A member's right to use one service until end_date.
    One live (active or frozen) subscription per member per service: renewing
    extends it instead of creating a second one (rules 2 and 3).
    """

    class Status(models.TextChoices):
        ACTIVE = "active", _("Active")
        FROZEN = "frozen", _("Frozen")  # UI comes later; the rules already respect it
        CANCELLED = "cancelled", _("Cancelled")

    class State(models.TextChoices):
        """What the door and the screens care about, computed from dates and status."""

        ACTIVE = "active", _("Active")
        EXPIRING_SOON = "expiring_soon", _("Expiring soon")
        EXPIRED = "expired", _("Expired")
        FROZEN = "frozen", _("Frozen")
        CANCELLED = "cancelled", _("Cancelled")

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="subscriptions")
    member = models.ForeignKey("members.Member", on_delete=models.PROTECT, related_name="subscriptions")
    service = models.ForeignKey("catalog.Service", on_delete=models.PROTECT, related_name="subscriptions")
    plan = models.ForeignKey("catalog.Plan", on_delete=models.PROTECT, related_name="subscriptions")
    start_date = models.DateField()
    end_date = models.DateField()  # last day the member may train (inclusive)
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.ACTIVE)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="created_subscriptions"
    )

    class Meta:
        ordering = ["end_date", "id"]
        constraints = [
            # The database itself refuses a second live subscription (even if two
            # requests arrive at the same moment).
            models.UniqueConstraint(
                fields=["member", "service"],
                condition=~Q(status="cancelled"),
                name="one_live_subscription_per_member_service",
            ),
            models.CheckConstraint(condition=Q(end_date__gte=F("start_date")), name="subscription_end_after_start"),
            models.CheckConstraint(
                condition=Q(status__in=["active", "frozen", "cancelled"]), name="subscription_status_valid"
            ),
        ]
        indexes = [models.Index(fields=["service", "end_date"])]

    def days_left(self, on=None):
        """0 on the last day, negative once expired."""
        return (self.end_date - (on or today())).days

    def state(self, on=None):
        if self.status == self.Status.CANCELLED:
            return self.State.CANCELLED
        if self.status == self.Status.FROZEN:
            return self.State.FROZEN
        left = self.days_left(on)
        if left < 0:
            return self.State.EXPIRED
        if left <= EXPIRING_SOON_DAYS:
            return self.State.EXPIRING_SOON
        return self.State.ACTIVE

    def __str__(self):
        return f"{self.member} - {self.service.name} until {self.end_date}"


def period_end(start, plan):
    """A plan of N days starting on `start` ends N days later (same rule as renewals)."""
    return start + timedelta(days=plan.duration_days)


class FollowUp(NoDeleteMixin, TimeStampedModel):
    """
    One "relance": a staff member contacted a member about a subscription that
    ends soon or has ended (today: a WhatsApp message sent by hand from the
    staff phone). Append-only: it is never edited or deleted, so the team can
    see who was contacted, when, and by whom.
    """

    class Channel(models.TextChoices):
        WHATSAPP = "whatsapp", _("WhatsApp")
        CALL = "call", _("Phone call")

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="follow_ups")
    member = models.ForeignKey("members.Member", on_delete=models.PROTECT, related_name="follow_ups")
    subscription = models.ForeignKey(Subscription, on_delete=models.PROTECT, related_name="follow_ups")
    channel = models.CharField(max_length=20, choices=Channel.choices, default=Channel.WHATSAPP)
    # The end date the member was contacted about. A renewal moves the
    # subscription's end date, so an old follow-up no longer counts for the new one.
    end_date = models.DateField()
    sent_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="follow_ups_sent")

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["subscription", "end_date"])]
        constraints = [
            models.CheckConstraint(condition=Q(channel__in=["whatsapp", "call"]), name="follow_up_channel_valid"),
        ]

    def __str__(self):
        return f"Follow-up {self.member} ({self.channel}) {self.created_at:%Y-%m-%d}"
