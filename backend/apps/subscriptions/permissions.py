from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for
from apps.catalog.permissions import has_subscription_service, services_for

from .models import Subscription


class CanWriteSubscriptions(BasePermission):
    """
    Main managers, and service managers of at least one subscription service,
    may sell and renew subscriptions. The owner only reads (CLAUDE.md section 16:
    owner edit rights are still an open decision).
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == User.Role.MAIN_MANAGER:
            return True
        return user.role == User.Role.SERVICE_MANAGER and has_subscription_service(user)


def visible_subscriptions(user):
    """
    Subscriptions this user may see. Always filter with this.
      - owner / main manager: every subscription in their gyms
      - service manager: only their own services' subscriptions
    """
    if not user.is_authenticated:
        return Subscription.objects.none()
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return Subscription.objects.filter(gym__in=gyms_for(user))
    if user.role == User.Role.SERVICE_MANAGER:
        return Subscription.objects.filter(service__in=services_for(user))
    if user.role == User.Role.COACH:
        # A judo coach also sees a combo that includes judo.
        from django.db.models import Q

        theirs = services_for(user)
        return Subscription.objects.filter(Q(service__in=theirs) | Q(service__includes__in=theirs)).distinct()
    return Subscription.objects.none()
