from django.db import IntegrityError, transaction
from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions

from apps.accounts.permissions import gyms_for
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError
from apps.core.phone import normalize_phone

from .models import Member


def register_member(*, user, gym, name, phone, photo=""):
    """
    Create a member, or return the existing member if that phone number already
    belongs to someone in the same organization (business rule 8.1).

    Returns (member, created).
    """
    normalized_phone = normalize_phone(phone)

    def _return_existing(existing):
        if gyms_for(user).filter(pk=existing.gym_id).exists():
            return existing, False
        raise ApiError(
            "member_exists_in_other_gym",
            _("A member with this phone number is already registered at another gym."),
            status_code=409,
        )

    existing = Member.objects.filter(organization_id=gym.organization_id, phone=normalized_phone).first()
    if existing is not None:
        return _return_existing(existing)

    try:
        # Savepoint so a concurrent insert race recovers cleanly without poisoning the outer transaction.
        with transaction.atomic():
            member = Member.objects.create(
                organization=gym.organization,
                gym=gym,
                name=name,
                phone=normalized_phone,
                photo=photo or "",
                created_by=user,
            )
    except IntegrityError:
        existing = Member.objects.filter(organization_id=gym.organization_id, phone=normalized_phone).first()
        if existing is not None:
            return _return_existing(existing)
        raise

    record(user=user, action=AuditLog.Action.CREATE, instance=member, after=snapshot(member), gym=gym)
    return member, True


def update_member(*, user, member, validated_data):
    """Update editable member fields and write an audit log entry."""
    if "phone" in validated_data:
        normalized_phone = normalize_phone(validated_data["phone"])
        if (
            Member.objects.filter(organization_id=member.organization_id, phone=normalized_phone)
            .exclude(pk=member.pk)
            .exists()
        ):
            raise exceptions.ValidationError({"phone": [_("A member with this phone number already exists.")]})
        validated_data["phone"] = normalized_phone

    before = snapshot(member)
    for field in ("name", "phone", "photo"):
        if field in validated_data:
            setattr(member, field, validated_data[field])
    member.save()

    record(
        user=user,
        action=AuditLog.Action.UPDATE,
        instance=member,
        before=before,
        after=snapshot(member),
        gym=member.gym,
    )
    return member


def regenerate_member_qr(*, user, member):
    """Replace a member's QR token and log the change."""
    before = snapshot(member)
    member.regenerate_qr()
    record(
        user=user,
        action=AuditLog.Action.UPDATE,
        instance=member,
        before=before,
        after=snapshot(member),
        gym=member.gym,
    )
    return member
