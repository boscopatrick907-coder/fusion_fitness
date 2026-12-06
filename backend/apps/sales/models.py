from django.conf import settings
from django.db import models
from django.db.models import F, Q
from django.utils.translation import gettext_lazy as _

from apps.core.models import NoDeleteMixin, TimeStampedModel


class DailySale(NoDeleteMixin, TimeStampedModel):
    """
    One day of takings for a daily-sales service (cafeteria, car wash), in FCFA.
    Rule 8: one entry per service per day; closing records the cash counted in
    the drawer, and difference = counted_cash - amount_cash (negative = missing).
    """

    class Status(models.TextChoices):
        OPEN = "open", _("Open")
        CLOSED = "closed", _("Closed")

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="daily_sales")
    service = models.ForeignKey("catalog.Service", on_delete=models.PROTECT, related_name="daily_sales")
    date = models.DateField()
    amount_cash = models.PositiveIntegerField(default=0)
    amount_momo = models.PositiveIntegerField(default=0)    # MTN Mobile Money
    amount_orange = models.PositiveIntegerField(default=0)  # Orange Money
    counted_cash = models.PositiveIntegerField(null=True, blank=True)  # set when the day is closed
    difference = models.IntegerField(null=True, blank=True)           # counted_cash - amount_cash
    status = models.CharField(max_length=10, choices=Status.choices, default=Status.OPEN)
    entered_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    closed_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    closed_at = models.DateTimeField(null=True, blank=True)

    class Meta:
        ordering = ["-date", "service_id"]
        constraints = [
            models.UniqueConstraint(fields=["service", "date"], name="one_daily_sale_per_service_per_day"),
            # Open: nothing counted yet. Closed: counted, and the difference is exactly right.
            models.CheckConstraint(
                condition=(
                    Q(status="open", counted_cash__isnull=True, difference__isnull=True, closed_at__isnull=True)
                    | Q(
                        status="closed",
                        counted_cash__isnull=False,
                        closed_at__isnull=False,
                        difference=F("counted_cash") - F("amount_cash"),
                    )
                ),
                name="daily_sale_close_consistent",
            ),
        ]
        indexes = [models.Index(fields=["gym", "date"])]

    @property
    def total(self):
        return self.amount_cash + self.amount_momo + self.amount_orange

    def __str__(self):
        return f"{self.service.name} {self.date}: {self.total} FCFA ({self.status})"
