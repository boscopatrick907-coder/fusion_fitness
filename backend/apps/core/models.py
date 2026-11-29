from django.db import models


class TimeStampedModel(models.Model):
    """Base for every table: adds created_at and updated_at automatically."""

    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        abstract = True  # no table of its own; fields are copied into child models
