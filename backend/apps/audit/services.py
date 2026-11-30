"""
Use these helpers from any app to log a change:

    before = snapshot(member)
    member.name = "New name"
    member.save()
    record(user=request.user, action=AuditLog.Action.UPDATE, instance=member,
           before=before, after=snapshot(member))
"""
from .models import AuditLog

# Never copy these into the log: the hashed PIN is still a secret, and a
# member's QR token opens the door at check-in, like a key.
SECRET_FIELDS = {"password", "qr_token"}


def snapshot(instance):
    """A dict of the model's field values, safe to store as JSON."""
    data = {}
    for field in instance._meta.concrete_fields:
        if field.name in SECRET_FIELDS:
            continue
        data[field.attname] = field.value_from_object(instance)  # attname: "gym_id", not "gym"
    return data


def record(*, user, action, instance, before=None, after=None, gym=None):
    """Write one audit entry. `user` may be None for system actions."""
    if gym is None:
        gym = getattr(instance, "gym", None)
    return AuditLog.objects.create(
        user=user if (user is not None and user.is_authenticated) else None,
        gym=gym,
        action=action,
        model=instance._meta.label,
        object_id=str(instance.pk),
        before=before,
        after=after,
    )
