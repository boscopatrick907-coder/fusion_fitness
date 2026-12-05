import hashlib
import secrets
from datetime import timedelta

from django.conf import settings
from django.contrib.auth.models import AbstractBaseUser, BaseUserManager, PermissionsMixin
from django.core.exceptions import ValidationError
from django.db import models
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.models import TimeStampedModel
from apps.core.phone import normalize_phone


def validate_pin(pin):
    """PINs are 4 to 6 digits, typed on a phone keypad."""
    if not isinstance(pin, str) or not pin.isdigit() or not 4 <= len(pin) <= 6:
        raise ValidationError(_("PIN must be 4 to 6 digits."), code="invalid_pin")


class UserManager(BaseUserManager):
    def create_user(self, *, organization, phone, pin, name, role, **extra):
        validate_pin(pin)
        user = self.model(organization=organization, phone=normalize_phone(phone), name=name, role=role, **extra)
        user.set_pin(pin)
        user.full_clean(exclude=["password"])
        user.save(using=self._db)
        return user

    def create_superuser(self, phone, password, name, organization, **extra):
        """Used by `manage.py createsuperuser` (Django admin access for developers)."""
        from apps.organizations.models import Organization

        if not isinstance(organization, Organization):
            organization = Organization.objects.get(pk=organization)
        return self.create_user(
            organization=organization, phone=phone, pin=password, name=name,
            role=User.Role.OWNER, is_staff=True, is_superuser=True, **extra,
        )


class User(AbstractBaseUser, PermissionsMixin, TimeStampedModel):
    """
    A staff account. Logs in with phone number + PIN.

    The PIN is stored hashed in the inherited `password` field (Django's
    password hashing), never in plain text.
    """

    class Role(models.TextChoices):
        OWNER = "owner", _("Owner")
        MAIN_MANAGER = "main_manager", _("Main manager")
        # A "sales manager" is a service_manager assigned to daily-sales services.
        SERVICE_MANAGER = "service_manager", _("Service manager")
        # Coaches (judo, karate, boxing): their disciplines' members and the door,
        # never money (decided with the client, December 2026).
        COACH = "coach", _("Coach")
        MEMBER = "member", _("Member")  # phase 2

    organization = models.ForeignKey("organizations.Organization", on_delete=models.PROTECT, related_name="users")
    # Gyms this person works in. Empty for the owner, who sees every gym of the organization.
    # Many-to-many so a main manager can later run several gyms without a migration.
    gyms = models.ManyToManyField("organizations.Gym", blank=True, related_name="staff")
    name = models.CharField(max_length=150)
    phone = models.CharField(max_length=20)  # stored normalized, e.g. "+237690000000"
    role = models.CharField(max_length=20, choices=Role.choices)
    is_active = models.BooleanField(default=True)  # soft deactivation, never delete
    is_staff = models.BooleanField(default=False)  # may open the Django admin (developers only)

    # Login protection
    failed_login_attempts = models.PositiveIntegerField(default=0)
    locked_until = models.DateTimeField(null=True, blank=True)

    objects = UserManager()

    USERNAME_FIELD = "phone"
    REQUIRED_FIELDS = ["name", "organization"]

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "phone"], name="unique_user_phone_per_org"),
        ]

    def __str__(self):
        return f"{self.name} ({self.phone})"

    def set_pin(self, pin):
        validate_pin(pin)
        self.set_password(pin)

    def check_pin(self, pin):
        return self.check_password(pin)

    def is_locked(self):
        return self.locked_until is not None and self.locked_until > timezone.now()


def hash_token(raw):
    # Tokens are long random strings, so a fast hash (SHA-256) is enough here.
    # (PINs are short and guessable, which is why they use a slow hasher.)
    return hashlib.sha256(raw.encode()).hexdigest()


class AuthToken(models.Model):
    """
    A login session. The app sends it as "Authorization: Bearer <token>".
    Only a hash is stored: if the database leaks, the tokens are useless.
    Logging out deletes the row (tokens are not business data).
    """

    user = models.ForeignKey(User, on_delete=models.CASCADE, related_name="tokens")
    key_hash = models.CharField(max_length=64, unique=True)
    created_at = models.DateTimeField(auto_now_add=True)
    expires_at = models.DateTimeField()
    last_used_at = models.DateTimeField(null=True, blank=True)

    @classmethod
    def issue(cls, user):
        """Create a token. Returns (token_row, raw_token). The raw token is shown once."""
        raw = secrets.token_urlsafe(32)
        token = cls.objects.create(
            user=user,
            key_hash=hash_token(raw),
            expires_at=timezone.now() + timedelta(days=settings.TOKEN_TTL_DAYS),
        )
        return token, raw

    def is_expired(self):
        return self.expires_at <= timezone.now()
