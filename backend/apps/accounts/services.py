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


# --- Staff management ---------------------------------------------------------


def staff_snapshot(user):
    """Audit snapshot including assigned gym and service IDs, never PIN hashes."""
    from apps.audit.services import snapshot

    data = snapshot(user)
    data["gym_ids"] = sorted(user.gyms.values_list("id", flat=True))
    data["service_ids"] = sorted(user.service_assignments.values_list("service_id", flat=True))
    return data


def manageable_staff_for(actor):
    """Staff accounts this actor is allowed to create or edit."""
    from .permissions import gyms_for

    if actor.role == User.Role.OWNER:
        return User.objects.filter(organization_id=actor.organization_id, role=User.Role.MAIN_MANAGER)
    if actor.role == User.Role.MAIN_MANAGER:
        return User.objects.filter(
            organization_id=actor.organization_id,
            role__in=[User.Role.SERVICE_MANAGER, User.Role.COACH],
            gyms__in=gyms_for(actor),
        ).distinct()
    return User.objects.none()


def readable_staff_for(actor):
    """Staff accounts this actor may view."""
    from .permissions import gyms_for

    if actor.role == User.Role.OWNER:
        return User.objects.filter(
            organization_id=actor.organization_id,
            role__in=[User.Role.OWNER, User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER, User.Role.COACH],
        )
    if actor.role == User.Role.MAIN_MANAGER:
        return User.objects.filter(
            organization_id=actor.organization_id,
            role__in=[User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER, User.Role.COACH],
            gyms__in=gyms_for(actor),
        ).distinct()
    return User.objects.none()


def _resolve_actor_gyms(actor, gym_ids):
    from rest_framework import exceptions as drf_exceptions

    from .permissions import gyms_for

    unique_ids = list(dict.fromkeys(gym_ids))
    if not unique_ids:
        raise drf_exceptions.ValidationError({"gyms": [_("Select at least one gym.")]})
    gyms = list(gyms_for(actor).filter(pk__in=unique_ids))
    if len(gyms) != len(unique_ids):
        raise drf_exceptions.ValidationError({"gyms": [_("One or more gyms are invalid or not accessible.")]})
    return gyms


def _resolve_staff_services(service_ids, gyms, allowed_inactive_ids=()):
    from rest_framework import exceptions as drf_exceptions

    from apps.catalog.models import Service

    unique_ids = list(dict.fromkeys(service_ids))
    if not unique_ids:
        return []
    gym_ids = [g.id for g in gyms]
    services = list(Service.objects.filter(pk__in=unique_ids, gym_id__in=gym_ids))
    if len(services) != len(unique_ids):
        raise drf_exceptions.ValidationError(
            {"services": [_("One or more services do not belong to the assigned gyms.")]}
        )
    for svc in services:
        if not svc.active and svc.id not in allowed_inactive_ids:
            raise drf_exceptions.ValidationError(
                {"services": [_("Cannot assign an inactive service.")]}
            )
    return services


def _check_coach_services(services):
    """A coach teaches a discipline: at least one, and only subscription services."""
    from rest_framework import exceptions as drf_exceptions

    from apps.catalog.models import Service

    if not services:
        raise drf_exceptions.ValidationError({"services": [_("Choose the discipline(s) this coach teaches.")]})
    if any(s.type != Service.ServiceType.SUBSCRIPTION for s in services):
        raise drf_exceptions.ValidationError(
            {"services": [_("A coach can only be assigned to disciplines with members (not cafeteria, car wash or hall).")]}
        )


def create_staff(*, actor, name, phone, pin, role, gyms, services=()):
    """Create a staff member within the actor's role and gym scope."""
    from rest_framework import exceptions as drf_exceptions

    from apps.audit.models import AuditLog
    from apps.audit.services import record
    from apps.catalog.models import UserService

    # The owner creates main managers; a main manager creates service managers and coaches.
    allowed_roles = (
        (User.Role.MAIN_MANAGER,) if actor.role == User.Role.OWNER
        else (User.Role.SERVICE_MANAGER, User.Role.COACH)
    )
    if role not in allowed_roles:
        raise ApiError("forbidden_role", _("You cannot create a user with this role."), status_code=403)

    normalized_phone = normalize_phone(phone)
    if User.objects.filter(organization_id=actor.organization_id, phone=normalized_phone).exists():
        raise drf_exceptions.ValidationError({"phone": [_("A staff account with this phone already exists.")]})

    gym_objs = _resolve_actor_gyms(actor, gyms)

    if role not in (User.Role.SERVICE_MANAGER, User.Role.COACH) and services:
        raise drf_exceptions.ValidationError(
            {"services": [_("Services can only be assigned to service managers and coaches.")]}
        )
    service_objs = _resolve_staff_services(services, gym_objs) if services else []
    if role == User.Role.COACH:
        _check_coach_services(service_objs)

    with transaction.atomic():
        user = User.objects.create_user(
            organization=actor.organization,
            phone=normalized_phone,
            pin=pin,
            name=name,
            role=role,
        )
        user.gyms.set(gym_objs)
        for svc in service_objs:
            UserService.objects.create(user=user, service=svc)

        record(
            user=actor,
            action=AuditLog.Action.CREATE,
            instance=user,
            after=staff_snapshot(user),
            gym=gym_objs[0] if len(gym_objs) == 1 else None,
        )
    return user


def update_staff(*, actor, target, data):
    """Update a staff member's profile, PIN, active status, gyms, or assigned services."""
    from rest_framework import exceptions as drf_exceptions

    from apps.audit.models import AuditLog
    from apps.audit.services import record
    from apps.catalog.models import Service, UserService

    if not manageable_staff_for(actor).filter(pk=target.pk).exists():
        raise drf_exceptions.PermissionDenied(_("You cannot edit this staff account."))

    if "services" in data and target.role not in (User.Role.SERVICE_MANAGER, User.Role.COACH):
        raise drf_exceptions.ValidationError(
            {"services": [_("Services can only be assigned to service managers and coaches.")]}
        )

    before = staff_snapshot(target)
    was_active = target.is_active
    revoke_tokens = False

    # Changing the type of account: only service manager <-> coach, by the
    # main manager. The person signs in again so the app shows their new screens.
    switchable = (User.Role.SERVICE_MANAGER, User.Role.COACH)
    role_changed = "role" in data and data["role"] != target.role
    if role_changed:
        if actor.role != User.Role.MAIN_MANAGER or target.role not in switchable or data["role"] not in switchable:
            raise ApiError("forbidden_role", _("This change of account type is not allowed."), status_code=403)
        target.role = data["role"]
        revoke_tokens = True

    if "name" in data:
        target.name = data["name"]

    if "phone" in data:
        normalized_phone = normalize_phone(data["phone"])
        if (
            User.objects.filter(organization_id=target.organization_id, phone=normalized_phone)
            .exclude(pk=target.pk)
            .exists()
        ):
            raise drf_exceptions.ValidationError({"phone": [_("A staff account with this phone already exists.")]})
        target.phone = normalized_phone

    if "pin" in data:
        target.set_pin(data["pin"])
        target.failed_login_attempts = 0
        target.locked_until = None
        revoke_tokens = True

    if data.get("unlock"):
        target.failed_login_attempts = 0
        target.locked_until = None

    if "is_active" in data:
        target.is_active = data["is_active"]
        if was_active and not target.is_active:
            revoke_tokens = True

    resulting_gyms = (
        _resolve_actor_gyms(actor, data["gyms"])
        if "gyms" in data
        else list(target.gyms.all())
    )

    with transaction.atomic():
        target.save()
        if revoke_tokens:
            target.tokens.all().delete()

        if "gyms" in data:
            target.gyms.set(resulting_gyms)
            if "services" not in data:
                # Drop assignments for gyms the staff member no longer belongs to.
                UserService.objects.filter(user=target).exclude(
                    service__gym_id__in=[g.id for g in resulting_gyms]
                ).delete()

        if "services" in data:
            existing_service_ids = set(target.service_assignments.values_list("service_id", flat=True))
            service_objs = _resolve_staff_services(
                data["services"], resulting_gyms, allowed_inactive_ids=existing_service_ids
            )
            if target.role == User.Role.COACH:
                _check_coach_services(service_objs)
            desired_ids = {s.id for s in service_objs}
            UserService.objects.filter(user=target).exclude(service_id__in=desired_ids).delete()
            for svc in service_objs:
                if svc.id not in existing_service_ids:
                    UserService.objects.create(user=target, service=svc)

        if role_changed and target.role == User.Role.COACH and "services" not in data:
            # Becoming a coach keeps the current services: they must all be disciplines.
            _check_coach_services(list(Service.objects.filter(user_assignments__user=target)))

        action = AuditLog.Action.DEACTIVATE if (was_active and not target.is_active) else AuditLog.Action.UPDATE
        record(
            user=actor,
            action=action,
            instance=target,
            before=before,
            after=staff_snapshot(target),
            gym=resulting_gyms[0] if len(resulting_gyms) == 1 else None,
        )
    return target
