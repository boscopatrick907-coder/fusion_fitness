from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.catalog.permissions import has_subscription_service


class CanReadMembers(BasePermission):
    """
    Owners, main managers, and service managers assigned to at least one
    subscription service may view members. Daily-sales managers (cafeteria,
    laundry) may not.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
            return True
        if user.role == User.Role.SERVICE_MANAGER:
            return has_subscription_service(user)
        return False


class CanWriteMembers(BasePermission):
    """
    Main managers and subscription service managers may register or edit members.
    Owners only read reports/lists (unless changed later).
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role == User.Role.MAIN_MANAGER:
            return True
        if user.role == User.Role.SERVICE_MANAGER:
            return has_subscription_service(user)
        return False


def visible_members(user):
    """
    Members this user may see. Always filter member querysets with this.
      - owner / main manager: every member of their gyms
      - service manager: members of their gyms. Step 3 (subscriptions) narrows
        this to members subscribed to their services, plus members they
        registered themselves (CLAUDE.md section 5).
    """
    from apps.accounts.permissions import gyms_for

    from .models import Member

    return Member.objects.filter(gym__in=gyms_for(user))
