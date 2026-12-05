import secrets

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import models
from django.utils.translation import gettext_lazy as _

from apps.core.models import TimeStampedModel
from apps.core.phone import normalize_phone


def generate_qr_token():
    """Random token printed on a member's card/QR; can be regenerated if lost."""
    return secrets.token_urlsafe(24)


class Member(TimeStampedModel):
    """
    A gym customer. Phone number is unique across the whole organization so the
    same person cannot accidentally be registered twice.
    """

    organization = models.ForeignKey(
        "organizations.Organization", on_delete=models.PROTECT, related_name="members"
    )
    gym = models.ForeignKey("organizations.Gym", on_delete=models.PROTECT, related_name="members")
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20)
    photo = models.URLField(max_length=500, blank=True, default="")
    qr_token = models.CharField(max_length=64, unique=True, default=generate_qr_token)
    created_by = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="created_members",
    )
    # When this member paid the registration fee (once, ever). Empty = not paid
    # yet: their first subscription will add the fee. Members who existed before
    # the fee was introduced count as paid (migration 0002).
    registration_paid_on = models.DateField(null=True, blank=True)

    class Meta:
        ordering = ["name", "id"]
        constraints = [
            models.UniqueConstraint(fields=["organization", "phone"], name="unique_member_phone_per_org"),
        ]
        indexes = [
            models.Index(fields=["gym", "name"]),
        ]

    def clean(self):
        super().clean()
        if self.phone is not None:
            self.phone = normalize_phone(self.phone)
        if self.gym_id:
            if not self.organization_id:
                self.organization_id = self.gym.organization_id
            elif self.organization_id != self.gym.organization_id:
                raise ValidationError(
                    {"gym": _("Gym does not belong to this organization.")},
                    code="gym_organization_mismatch",
                )

    def save(self, *args, **kwargs):
        if self.gym_id and not self.organization_id:
            self.organization_id = self.gym.organization_id
        self.phone = normalize_phone(self.phone)
        super().save(*args, **kwargs)

    def regenerate_qr(self):
        self.qr_token = generate_qr_token()
        self.save(update_fields=["qr_token", "updated_at"])
        return self.qr_token

    def __str__(self):
        return f"{self.name} ({self.phone})"
