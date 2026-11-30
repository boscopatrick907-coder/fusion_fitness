from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.models import NoDeleteMixin, TimeStampedModel


class CheckIn(NoDeleteMixin, TimeStampedModel):
    """
    One attempt to enter a service, accepted or refused.

    Refused attempts are kept too: if the door let someone in while offline and
    the server later refuses it, the manager can see it. Never deleted.
    """

    class Result(models.TextChoices):
        ACCEPTED = "accepted", _("Accepted")
        REJECTED = "rejected", _("Rejected")

    class Reason(models.TextChoices):
        NO_SUBSCRIPTION = "no_subscription", _("No subscription for this service")
        EXPIRED = "expired", _("Subscription expired")
        FROZEN = "frozen", _("Subscription frozen")
        INVALID_TIME = "invalid_time", _("The device clock looks wrong")

    class Source(models.TextChoices):
        ONLINE = "online", _("Online")
        OFFLINE = "offline", _("Offline, synced later")

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="checkins")
    member = models.ForeignKey("members.Member", on_delete=models.PROTECT, related_name="checkins")
    service = models.ForeignKey("catalog.Service", on_delete=models.PROTECT, related_name="checkins")
    subscription = models.ForeignKey(
        "subscriptions.Subscription", null=True, blank=True, on_delete=models.PROTECT, related_name="checkins"
    )
    checked_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    # Made by the phone, so resending the same offline check-in never counts twice.
    client_uuid = models.UUIDField(unique=True)
    checked_at = models.DateTimeField()  # when it happened (device time, checked by the server)
    day = models.DateField()             # checked_at's date in Yaoundé: "one per day" is about this day
    synced_at = models.DateTimeField()   # when the server received it
    source = models.CharField(max_length=10, choices=Source.choices)
    result = models.CharField(max_length=10, choices=Result.choices)
    reason = models.CharField(max_length=20, choices=Reason.choices, blank=True, default="")

    class Meta:
        ordering = ["-checked_at", "-id"]
        constraints = [
            # Rule 5: only one accepted check-in per member, per service, per day.
            models.UniqueConstraint(
                fields=["member", "service", "day"],
                condition=Q(result="accepted"),
                name="one_accepted_checkin_per_member_service_day",
            ),
            models.CheckConstraint(condition=Q(result__in=["accepted", "rejected"]), name="checkin_result_valid"),
            # A refusal always says why; an acceptance never has a reason.
            models.CheckConstraint(
                condition=(Q(result="accepted") & Q(reason="")) | (Q(result="rejected") & ~Q(reason="")),
                name="checkin_reason_matches_result",
            ),
        ]
        indexes = [models.Index(fields=["service", "day"]), models.Index(fields=["gym", "day"])]

    def __str__(self):
        return f"{self.member} {self.service.name} {self.day} {self.result}"
