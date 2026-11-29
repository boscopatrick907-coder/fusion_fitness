from django.conf import settings
from django.core.serializers.json import DjangoJSONEncoder
from django.db import models


class AppendOnlyError(Exception):
    """Raised when code tries to change or delete an audit entry."""


class AuditLogQuerySet(models.QuerySet):
    # Block bulk changes like AuditLog.objects.filter(...).delete()
    def update(self, **kwargs):
        raise AppendOnlyError("Audit log entries cannot be changed.")

    def delete(self):
        raise AppendOnlyError("Audit log entries cannot be deleted.")


class AuditLog(models.Model):
    """
    Who changed what, and how it looked before and after. Append-only:
    rows are only ever added. Protected three ways:
      1. save() refuses to update an existing row, delete() refuses to delete
      2. the queryset blocks bulk update/delete
      3. on PostgreSQL, a database trigger rejects UPDATE and DELETE
         (see migration 0002), so even raw SQL cannot rewrite history.
    """

    class Action(models.TextChoices):
        CREATE = "create"
        UPDATE = "update"
        CANCEL = "cancel"
        DEACTIVATE = "deactivate"
        CLOSE = "close"

    # PROTECT: users are never deleted (only deactivated), so this never blocks.
    user = models.ForeignKey(
        settings.AUTH_USER_MODEL, null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )  # null = done by the system or a command, not a person
    # Not in the brief's field list: lets each gym see only its own history.
    gym = models.ForeignKey(
        "organizations.Gym", null=True, blank=True, on_delete=models.PROTECT, related_name="+"
    )
    action = models.CharField(max_length=20, choices=Action.choices)
    model = models.CharField(max_length=100)  # e.g. "accounts.User"
    object_id = models.CharField(max_length=64)
    before = models.JSONField(null=True, blank=True, encoder=DjangoJSONEncoder)
    after = models.JSONField(null=True, blank=True, encoder=DjangoJSONEncoder)
    created_at = models.DateTimeField(auto_now_add=True)

    objects = AuditLogQuerySet.as_manager()

    class Meta:
        ordering = ["-created_at", "-id"]
        indexes = [models.Index(fields=["model", "object_id"])]

    def save(self, *args, **kwargs):
        if not self._state.adding:
            raise AppendOnlyError("Audit log entries cannot be changed.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise AppendOnlyError("Audit log entries cannot be deleted.")

    def __str__(self):
        return f"{self.created_at:%Y-%m-%d %H:%M} {self.action} {self.model}#{self.object_id}"
