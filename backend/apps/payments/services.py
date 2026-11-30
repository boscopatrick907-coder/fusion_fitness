from django.db import transaction
from django.utils import timezone
from django.utils.translation import gettext_lazy as _

from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError

from .models import Payment
from .permissions import can_cancel_payments, visible_payments


def cancel_payment(*, user, payment_id, reason):
    """
    Rule 6: a payment is never deleted. Cancelling keeps it, marks it cancelled,
    says why and who did it, and logs before/after in the audit log.
    """
    if not can_cancel_payments(user):
        raise ApiError("forbidden", _("Only the main manager can cancel payments."), status_code=403)
    with transaction.atomic():
        payment = visible_payments(user).select_for_update().filter(pk=payment_id).first()
        if payment is None:
            raise ApiError("not_found", _("Payment not found."), status_code=404)
        if payment.status == Payment.Status.CANCELLED:
            raise ApiError("already_cancelled", _("This payment is already cancelled."), status_code=409)
        before = snapshot(payment)
        payment.status = Payment.Status.CANCELLED
        payment.cancel_reason = reason
        payment.cancelled_by = user
        payment.cancelled_at = timezone.now()
        payment.save(update_fields=["status", "cancel_reason", "cancelled_by", "cancelled_at", "updated_at"])
        record(
            user=user, action=AuditLog.Action.CANCEL, instance=payment,
            before=before, after=snapshot(payment), gym=payment.gym,
        )
    return payment
