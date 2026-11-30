from django.db import models


class TimeStampedModel(models.Model):
    """Base for every table: adds created_at and updated_at automatically."""

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True  # no table of its own; fields are copied into child models


class ProtectedRecordError(Exception):
    """Raised when code tries to delete a money record (payments, subscriptions...)."""


class NoDeleteQuerySet(models.QuerySet):
    """Blocks bulk deletes like Payment.objects.filter(...).delete()."""

    def delete(self):
        raise ProtectedRecordError("These records are never deleted. Cancel them with a reason instead.")


class NoDeleteMixin(models.Model):
    """
    For records that must never disappear (CLAUDE.md section 2): payments,
    subscriptions, check-ins, sales. They are cancelled with a reason instead.
    """

    objects = NoDeleteQuerySet.as_manager()

    class Meta:
        abstract = True

    def delete(self, *args, **kwargs):
        raise ProtectedRecordError("This record is never deleted. Cancel it with a reason instead.")
