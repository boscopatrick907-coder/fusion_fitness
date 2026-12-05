from django.conf import settings
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.core.models import NoDeleteMixin, TimeStampedModel


class Payment(NoDeleteMixin, TimeStampedModel):
    """
    Money received, in FCFA (whole numbers). Never deleted: a mistake is
    cancelled with a reason, and both events stay in the audit log (rule 6).
    """

    class Method(models.TextChoices):
        CASH = "cash", _("Cash")
        MTN_MOMO = "mtn_momo", _("MTN Mobile Money")
        ORANGE_MONEY = "orange_money", _("Orange Money")

    class Status(models.TextChoices):
        VALID = "valid", _("Valid")
        CANCELLED = "cancelled", _("Cancelled")

    class Kind(models.TextChoices):
        SUBSCRIPTION = "subscription", _("Subscription")  # a sale or a renewal
        REGISTRATION = "registration", _("Registration fee")  # once per member, ever
        SESSION = "session", _("Single session")  # one visit, name optional
        RENTAL = "rental", _("Rental")  # e.g. hall rental, amount agreed each time

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="payments")
    member = models.ForeignKey(
        "members.Member", null=True, blank=True, on_delete=models.PROTECT, related_name="payments"
    )
    subscription = models.ForeignKey(
        "subscriptions.Subscription", null=True, blank=True, on_delete=models.PROTECT, related_name="payments"
    )
    # Not in the brief's field list: makes "revenue per service" and "a service
    # manager only sees their own services' money" simple and fast.
    service = models.ForeignKey(
        "catalog.Service", null=True, blank=True, on_delete=models.PROTECT, related_name="payments"
    )
    kind = models.CharField(max_length=20, choices=Kind.choices, default=Kind.SUBSCRIPTION)
    amount = models.PositiveIntegerField()
    method = models.CharField(max_length=20, choices=Method.choices)
    # The plan's price at the moment of payment (rule 7). Later price changes never touch it.
    plan_price_snapshot = models.PositiveIntegerField(null=True, blank=True)
    # What a subscription payment bought, so cancelling it can take back exactly
    # those days (see payments/services.py). Empty for rental payments.
    previous_end_date = models.DateField(null=True, blank=True)  # end date before; empty for a first sale
    period_end_date = models.DateField(null=True, blank=True)    # end date this payment paid up to
    days_added = models.PositiveIntegerField(null=True, blank=True)
    # Rental payments (e.g. hall rental): no member or subscription, a customer instead.
    customer_name = models.CharField(max_length=150, blank=True, default="")
    customer_phone = models.CharField(max_length=30, blank=True, default="")
    event_date = models.DateField(null=True, blank=True)
    note = models.TextField(blank=True, default="")
    status = models.CharField(max_length=20, choices=Status.choices, default=Status.VALID)
    cancel_reason = models.TextField(blank=True, default="")
    cancelled_by = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    cancelled_at = models.DateTimeField(null=True, blank=True)
    recorded_by = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.PROTECT, related_name="+")
    # Sent by the app with each payment. If the same request arrives twice (the
    # phone retried after a timeout), the second one returns the first payment
    # instead of charging the member again. Optional; unique when present.
    client_uuid = models.UUIDField(null=True, blank=True, unique=True)

    class Meta:
        ordering = ["-created_at", "-id"]
        constraints = [
            models.CheckConstraint(condition=Q(amount__gt=0), name="payment_amount_positive"),
            models.CheckConstraint(
                condition=Q(method__in=["cash", "mtn_momo", "orange_money"]), name="payment_method_valid"
            ),
            models.CheckConstraint(condition=Q(status__in=["valid", "cancelled"]), name="payment_status_valid"),
            # A cancelled payment always says why.
            models.CheckConstraint(
                condition=Q(status="valid") | ~Q(cancel_reason=""), name="payment_cancel_needs_reason"
            ),
            # Every payment says what it was for, and carries what its kind needs.
            models.CheckConstraint(
                condition=(
                    Q(kind="subscription", subscription__isnull=False)
                    | Q(kind="registration", member__isnull=False, subscription__isnull=True)
                    | Q(kind="session", service__isnull=False, subscription__isnull=True)
                    | Q(kind="rental", subscription__isnull=True) & ~Q(customer_name="")
                ),
                name="payment_kind_has_what_it_needs",
            ),
        ]
        indexes = [
            models.Index(fields=["gym", "created_at"]),
            models.Index(fields=["service", "created_at"]),
            models.Index(fields=["gym", "kind", "created_at"]),
        ]

    def __str__(self):
        return f"{self.amount} FCFA ({self.get_method_display()}) {self.status}"
