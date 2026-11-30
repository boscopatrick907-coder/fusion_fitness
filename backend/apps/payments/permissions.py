from django.conf import settings

from apps.accounts.models import User
from apps.accounts.permissions import gyms_for
from apps.catalog.permissions import services_for

from .models import Payment


def visible_payments(user):
    """
    Payments this user may see. Always filter with this.
      - owner / main manager: every payment in their gyms
      - service manager: only their own services' payments (they never see
        other services' revenue, CLAUDE.md section 5)
    """
    if not user.is_authenticated:
        return Payment.objects.none()
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        return Payment.objects.filter(gym__in=gyms_for(user))
    if user.role == User.Role.SERVICE_MANAGER:
        return Payment.objects.filter(service__in=services_for(user))
    return Payment.objects.none()


def can_cancel_payments(user):
    """Rule 6: the main manager, and the owner only if the setting allows it."""
    if user.role == User.Role.MAIN_MANAGER:
        return True
    return user.role == User.Role.OWNER and settings.OWNER_CAN_CANCEL_PAYMENTS
