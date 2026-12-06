from rest_framework.permissions import BasePermission

from apps.accounts.models import User
from apps.catalog.permissions import has_subscription_service


class CanReadMembers(BasePermission):
    """
    Owners, main managers, and service managers assigned to at least one
    subscription service may view members. Daily-sales managers (cafeteria,
    car wash) may not.
    """

    def has_permission(self, request, view):
        user = request.user
        if not user or not user.is_authenticated:
            return False
        if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
            return True
        if user.role in (User.Role.SERVICE_MANAGER, User.Role.COACH):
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
      - service manager: members subscribed to their services, plus members
        they registered themselves (CLAUDE.md section 5)
      - coach: members subscribed to their disciplines, directly or through a combo
    """
    from django.db.models import Q

    from apps.accounts.permissions import gyms_for
    from apps.catalog.permissions import services_for

    from .models import Member

    members = Member.objects.filter(gym__in=gyms_for(user))
    if user.role == User.Role.SERVICE_MANAGER:
        mine = Q(subscriptions__service__in=services_for(user)) | Q(created_by=user)
        members = members.filter(mine).distinct()
    elif user.role == User.Role.COACH:
        theirs = services_for(user)
        mine = Q(subscriptions__service__in=theirs) | Q(subscriptions__service__includes__in=theirs)
        members = members.filter(mine).distinct()
    return members
