"""
Login logic, kept out of the view so it is easy to read and to test.
"""
import logging
from datetime import timedelta

from django.conf import settings
from django.core.exceptions import ValidationError
from django.db import transaction
from django.db.models import F
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.core.exceptions import ApiError
from apps.core.phone import normalize_phone

from .models import User

logger = logging.getLogger(__name__)

# One message for "unknown phone" and "wrong PIN": we must not tell an
# attacker which phone numbers have accounts.
INVALID = _("Wrong phone number or PIN.")


def invalid_credentials():
    return ApiError("invalid_credentials", INVALID, status_code=401)


def login_with_pin(*, phone, pin, organization_id=None):
    """
    Check phone + PIN and return the user, or raise ApiError.

    Phones are unique per organization, so the same number could exist in two
    organizations. Version 1 has one organization, so `organization_id` is
    optional and only needed if the number is ambiguous.

    IMPORTANT: the login view runs WITHOUT the request-wide transaction.
    Each failed attempt is saved in its own small transaction here, so the
    counter is kept even though we then return an error.
    """
    try:
        phone = normalize_phone(phone)
    except ValidationError:
        raise invalid_credentials()

    candidates = User.objects.filter(phone=phone, is_active=True)
    if organization_id is not None:
        candidates = candidates.filter(organization_id=organization_id)
    ids = list(candidates.values_list("id", flat=True)[:2])
    if not ids:
        User().check_pin(pin)  # spend the same time hashing as a real check (timing attacks)
        raise invalid_credentials()
    if len(ids) > 1:
        raise ApiError(
            "organization_required",
            _("This phone number exists in several organizations. Choose one."),
            status_code=400,
        )

    with transaction.atomic():
        # Lock the row: two simultaneous wrong PINs must both be counted.
        user = User.objects.select_for_update().get(pk=ids[0])

        if user.is_locked():
            raise ApiError(
                "account_locked",
                _("Too many wrong PINs. Try again in a few minutes or ask your manager."),
                status_code=403,
                details={"locked_until": user.locked_until.isoformat()},
            )

        if not user.check_pin(pin):
            user.failed_login_attempts = F("failed_login_attempts") + 1
            user.save(update_fields=["failed_login_attempts"])
            user.refresh_from_db(fields=["failed_login_attempts"])
            if user.failed_login_attempts >= settings.LOGIN_MAX_FAILED_ATTEMPTS:
                user.locked_until = timezone.now() + timedelta(minutes=settings.LOGIN_LOCK_MINUTES)
                user.failed_login_attempts = 0
                user.save(update_fields=["locked_until", "failed_login_attempts"])
                logger.warning("login_account_locked", extra={"user_id": user.pk})
            failed = True
        else:
            failed = False
            user.failed_login_attempts = 0
            user.locked_until = None
            user.last_login = timezone.now()
            user.save(update_fields=["failed_login_attempts", "locked_until", "last_login"])

    # Raise outside the atomic block, so the failure counter is committed.
    if failed:
        logger.info("login_failed", extra={"user_id": user.pk})
        raise invalid_credentials()

    logger.info("login_succeeded", extra={"user_id": user.pk})
    return user
