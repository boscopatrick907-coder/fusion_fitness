"""
Rename a gym, e.g. the first one created as "TKC" is really "Borne 15".

    python manage.py rename_gym --from "TKC" --to "Borne 15"
    python manage.py rename_gym --from "TKC" --to "Borne 15" --org "Fusion Fitness"   # if several organizations

Run it once with the Neon direct connection string in DATABASE_URL, like
bootstrap_org (docs/DEPLOYMENT.md). The change is written to the audit log.
Staff see the new name after their app refreshes (or on next login).
"""
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.organizations.models import Gym


class Command(BaseCommand):
    help = "Rename a gym (written to the audit log)."

    def add_arguments(self, parser):
        parser.add_argument("--from", dest="old", required=True, help="Current name, e.g. TKC")
        parser.add_argument("--to", dest="new", required=True, help="New name, e.g. Borne 15")
        parser.add_argument("--org", help="Organization name, needed only if there are several.")

    def handle(self, *args, **opts):
        new = opts["new"].strip()
        if not new:
            raise CommandError("The new name cannot be empty.")
        gyms = Gym.objects.filter(name=opts["old"])
        if opts["org"]:
            gyms = gyms.filter(organization__name=opts["org"])
        found = list(gyms[:2])
        if not found:
            raise CommandError(f'No gym named "{opts["old"]}".')
        if len(found) > 1:
            raise CommandError("Several organizations have a gym with this name: add --org.")
        gym = found[0]
        if Gym.objects.filter(organization=gym.organization, name=new).exclude(pk=gym.pk).exists():
            raise CommandError(f'This organization already has a gym named "{new}".')
        with transaction.atomic():
            before = snapshot(gym)
            gym.name = new
            gym.save(update_fields=["name", "updated_at"])
            # No staff member runs this command, so the audit entry has no user.
            record(user=None, action=AuditLog.Action.UPDATE, instance=gym, before=before,
                   after=snapshot(gym), gym=gym)
        self.stdout.write(self.style.SUCCESS(f'Renamed "{opts["old"]}" to "{new}".'))
