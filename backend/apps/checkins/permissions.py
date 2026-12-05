from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for
from apps.catalog.models import Service
from apps.catalog.permissions import has_subscription_service, services_for

from .models import CheckIn


class CanCheckIn(BasePermission):
    """Main managers and the service managers of subscription services work the door."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == User.Role.MAIN_MANAGER:
            return True
        return user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH) and has_subscription_service(user)


def door_services(user):
    """Active subscription services this user may check members into."""
    return services_for(user).filter(active=True, type=Service.ServiceType.SUBSCRIPTION)


def visible_checkins(user):
    """Owner / main manager: their gyms. Service manager: their own services."""
    if not user.is_authenticated:
        return CheckIn.objects.none()
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return CheckIn.objects.filter(gym__in=gyms_for(user))
    if user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH):
        return CheckIn.objects.filter(service__in=services_for(user))
    return CheckIn.objects.none()
