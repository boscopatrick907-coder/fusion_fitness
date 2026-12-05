from django.conf import settings
from django.core.exceptions import ValidationError
from django.core.validators import MinValueValidator
from django.db import models
from django.db.models import Q
from django.utils.translation import gettext_lazy as _

from apps.accounts.models import User
from apps.core.models import TimeStampedModel


class Service(TimeStampedModel):
    """
    A line of business offered at one gym, e.g. weight room or cafeteria.
    Subscription services have plans and check-in; daily_sales services record daily totals;
    rental services (e.g. hall rental) take one payment per booking, amount agreed each time.
    """

    class ServiceType(models.TextChoices):
        SUBSCRIPTION = "subscription", _("Subscription")
        DAILY_SALES = "daily_sales", _("Daily sales")
        RENTAL = "rental", _("Rental")

    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="services")
    name = models.CharField(max_length=150)
    type = models.CharField(max_length=20, choices=ServiceType.choices)
    active = models.BooleanField(default=True)  # soft deactivation, never delete
    # A combo such as "Muscu + Fitness": its subscriptions also open these
    # services' doors. Empty for an ordinary service.
    includes = models.ManyToManyField("self", symmetrical=False, blank=True, related_name="included_in")

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(fields=["gym", "name"], name="unique_service_name_per_gym"),
        ]

    def __str__(self):
        return f"{self.name} ({self.gym.name})"


class Plan(TimeStampedModel):
    """
    A price in FCFA (whole integers) for one subscription service:
      - period:  a subscription of `duration_days` (monthly, 3 months, a year...)
      - session: one visit today, paid at the door, no subscription (the "séance")
    """

    class Kind(models.TextChoices):
        PERIOD = "period", _("Subscription period")
        SESSION = "session", _("Single session")

    kind = models.CharField(max_length=10, choices=Kind.choices, default=Kind.PERIOD)

    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="plans")
    name = models.CharField(max_length=150)
    duration_days = models.PositiveIntegerField(validators=[MinValueValidator(1)])
    price = models.PositiveIntegerField(validators=[MinValueValidator(1)])  # FCFA integer
    active = models.BooleanField(default=True)

    class Meta:
        ordering = ["service_id", "duration_days", "price", "id"]
        constraints = [
            models.UniqueConstraint(fields=["service", "name"], name="unique_plan_name_per_service"),
            models.CheckConstraint(condition=Q(duration_days__gt=0), name="plan_duration_days_positive"),
            models.CheckConstraint(condition=Q(price__gt=0), name="plan_price_positive"),
        ]

    def clean(self):
        super().clean()
        if self.service_id and self.service.type != Service.ServiceType.SUBSCRIPTION:
            raise ValidationError(
                {"service": _("Plans can only be created for subscription services.")},
                code="invalid_service_type",
            )

    def __str__(self):
        return f"{self.service.name} - {self.name} ({self.price} FCFA)"


class UserService(TimeStampedModel):
    """Assigns a staff member (typically a service_manager) to a service they manage."""

    user = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.CASCADE, related_name="service_assignments")
    service = models.ForeignKey(Service, on_delete=models.PROTECT, related_name="user_assignments")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["user", "service"], name="unique_user_service"),
        ]

    def clean(self):
        super().clean()
        if self.user_id and self.service_id:
            if self.service.gym.organization_id != self.user.organization_id:
                raise ValidationError(
                    {"service": _("Service must belong to the user's organization.")},
                    code="cross_organization_service",
                )
            if (
                self.user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH)
                and not self.user.gyms.filter(pk=self.service.gym_id).exists()
            ):
                raise ValidationError(
                    {"service": _("Service manager must be assigned to the service's gym.")},
                    code="service_gym_mismatch",
                )

    def __str__(self):
        return f"{self.user} -> {self.service}"
