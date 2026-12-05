"""
Reusable permission rules. Later endpoints combine these with queryset
filtering, e.g. `Member.objects.filter(gym__in=gyms_for(request.user))`,
so a user can never read another gym's data even by guessing an id.
"""
from rest_framework.permissions import BasePermission

from apps.organizations.models import Gym

from .models import User


class HasRole(BasePermission):
    """Base class: subclasses list the roles that are allowed."""

    allowed_roles = ()

    def has_permission(self, request, view):
        user = request.user
        return bool(user and user.is_authenticated and user.role in self.allowed_roles)


class IsOwner(HasRole):
    allowed_roles = (User.Role.OWNER,)


class IsMainManager(HasRole):
    allowed_roles = (User.Role.MAIN_MANAGER,)


class IsOwnerOrMainManager(HasRole):
    allowed_roles = (User.Role.OWNER, User.Role.MAIN_MANAGER)


class IsStaff(HasRole):
    """Staff who may handle or see money: owner, main manager, service manager."""

    allowed_roles = (User.Role.OWNER, User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER)


class IsStaffOrCoach(HasRole):
    """
    Read access to members, subscriptions, services and the door, for staff and
    coaches. Coaches never get money endpoints (payments, sales, reports): those
    keep IsStaff. What each person sees is still filtered by the visible_* helpers.
    """

    allowed_roles = (User.Role.OWNER, User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER, User.Role.COACH)


def gyms_for(user):
    """
    The gyms this user may see. Always filter querysets with this.
      - owner: every active gym of their organization
      - everyone else: the active gyms they are assigned to
    """
    if not user.is_authenticated:
        return Gym.objects.none()
    gyms = Gym.objects.filter(organization_id=user.organization_id, active=True)
    if user.role == User.Role.OWNER:
        return gyms
    return gyms.filter(staff=user)
