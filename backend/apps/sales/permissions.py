from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for
from apps.catalog.models import Service
from apps.catalog.permissions import services_for

from .models import DailySale


def till_services(user):
    """Active daily-sales services (cafeteria, car wash) this user keeps the till for."""
    return services_for(user).filter(active=True, type=Service.ServiceType.DAILY_SALES)


class CanEnterSales(BasePermission):
    """Main managers, and sales managers (service managers of a daily-sales service)."""

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == User.Role.MAIN_MANAGER:
            return True
        return user.role == User.Role.SERVICE_MANAGER and till_services(user).exists()


def visible_sales(user):
    """Owner / main manager: their gyms. Sales manager: only their own services."""
    if not user.is_authenticated:
        return DailySale.objects.none()
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return DailySale.objects.filter(gym__in=gyms_for(user))
    if user.role == User.Role.SERVICE_MANAGER:
        return DailySale.objects.filter(service__in=services_for(user))
    return DailySale.objects.none()
