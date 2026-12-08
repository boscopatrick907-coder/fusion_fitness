from django.db import models

from apps.core.models import TimeStampedModel


class Organization(TimeStampedModel):
    """The business (the owner's company). Owns one or more gyms."""

    name = models.CharField(max_length=150)
    # Paid once by each member, with their first subscription (0 = no fee).
    # FCFA, whole number. Decided with the client in December 2026: 5 000.
    registration_fee = models.PositiveIntegerField(default=0)

    def __str__(self):
        return self.name


class Gym(TimeStampedModel):
    """One location. Version 1 uses one gym, but everything is ready for four."""

    organization = models.ForeignKey(Organization, on_delete=models.PROTECT, related_name="gyms")
    name = models.CharField(max_length=150)
    city = models.CharField(max_length=100, blank=True)
    active = models.BooleanField(default=True)  # soft deactivation, never delete
    # WhatsApp follow-up messages written by the main manager ("Relances").
    # Empty = the app's default wording. Placeholders: {prenom} {nom} {service}
    # {formule} {date} {salle}.
    followup_message_ending = models.TextField(blank=True, default="")
    followup_message_ended = models.TextField(blank=True, default="")

    class Meta:
        constraints = [
            models.UniqueConstraint(fields=["organization", "name"], name="unique_gym_name_per_org"),
        ]

    def __str__(self):
        return f"{self.name} ({self.city})" if self.city else self.name
