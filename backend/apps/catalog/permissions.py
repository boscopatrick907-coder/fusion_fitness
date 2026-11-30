from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for

from .models import Service


def services_for(user):
    """
    Services the user may access:
      - owner / main_manager: all services in gyms they can see
      - service_manager: only services explicitly assigned to them in their gyms
      - everyone else: none
    """
    if not user or not user.is_authenticated or user.role == User.Role.MEMBER:
        return Service.objects.none()

    gyms = gyms_for(user)
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return Service.objects.filter(gym__in=gyms)
    if user.role == User.Role.SERVICE_MANAGER:
        return Service.objects.filter(gym__in=gyms, user_assignments__user=user).distinct()
    return Service.objects.none()


def has_subscription_service(user):
    """
    Whether this user is allowed to work with members (who belong to subscription services).
    A service_manager assigned only to daily-sales services (cafeteria, laundry) returns False.
    """
    if not user or not user.is_authenticated:
        return False
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return True
    if user.role == User.Role.SERVICE_MANAGER:
        return services_for(user).filter(active=True, type=Service.ServiceType.SUBSCRIPTION).exists()
    return False


def resolve_gym_for_user(user, gym_id=None):
    """
    Pick the target gym for a write request.
    If gym_id is omitted and the user only has access to one gym, use it automatically.
    """
    allowed = gyms_for(user)
    if gym_id is None:
        gyms = list(allowed[:2])
        if len(gyms) == 1:
            return gyms[0]
        raise exceptions.ValidationError({"gym": [_("Choose a gym.")]})

    gym = allowed.filter(pk=gym_id).first()
    if gym is None:
        raise exceptions.ValidationError({"gym": [_("Gym not found or not accessible.")]})
    return gym


def parse_bool_param(request, name):
    """Parse an optional query string boolean (?active=true/false) or raise ValidationError."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    lowered = raw.strip().lower()
    if lowered in ("true", "1", "yes"):
        return True
    if lowered in ("false", "0", "no"):
        return False
    raise exceptions.ValidationError({name: [_("Must be true or false.")]})
