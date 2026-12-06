from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for

from .models import Service


def services_for(user):
    """
    Services the user may access:
      - owner / main_manager: all services in gyms they can see
      - service_manager, coach: only services explicitly assigned to them in their gyms
      - everyone else: none
    """
    if not user or not user.is_authenticated or user.role == User.Role.MEMBER:
        return Service.objects.none()

    gyms = gyms_for(user)
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return Service.objects.filter(gym__in=gyms)
    if user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH):
        return Service.objects.filter(gym__in=gyms, user_assignments__user=user).distinct()
    return Service.objects.none()


def has_subscription_service(user):
    """
    Whether this user is allowed to work with members (who belong to subscription services).
    A service_manager assigned only to daily-sales services (cafeteria, car wash) returns False.
    """
    if not user or not user.is_authenticated:
        return False
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return True
    if user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH):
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


# Kept here so existing imports keep working; the code lives in apps.core.params.
from apps.core.params import parse_bool_param  # noqa: E402,F401
