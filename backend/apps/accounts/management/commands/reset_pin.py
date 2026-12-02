"""
Emergency only: set a new PIN for a staff member, unlock the account and log
out all their devices,
when nobody who can do it in the app (owner or main manager) can log in.
Normal resets are done in the app: Staff -> Reset PIN.

    python manage.py reset_pin --phone 690000002
    python manage.py reset_pin --phone 690000002 --org "Fusion Fitness"   # if several organizations

The new PIN is asked for interactively (not stored in shell history).
The change is written to the audit log.
"""
from getpass import getpass

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User, validate_pin
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.phone import normalize_phone


class Command(BaseCommand):
    help = "Emergency: set a new PIN for a staff member and unlock the account."

    def add_arguments(self, parser):
        parser.add_argument("--phone", required=True)
        parser.add_argument("--org", help="Organization name, needed only if there are several.")
        parser.add_argument("--pin", help="For tests and scripts only; leave out to be asked.")

    def handle(self, *args, **opts):
        try:
            phone = normalize_phone(opts["phone"])
        except ValidationError as exc:
            raise CommandError(exc.messages[0])
        users = User.objects.filter(phone=phone)
        if opts["org"]:
            users = users.filter(organization__name=opts["org"])
        matches = list(users[:2])
        if not matches:
            raise CommandError(f"No staff member with phone {phone}.")
        if len(matches) > 1:
            raise CommandError("Several organizations use this phone. Add --org \"Name\".")
        user = matches[0]

        pin = opts["pin"] or getpass(f"New PIN for {user.name} (4-6 digits): ")
        try:
            validate_pin(pin)
        except ValidationError as exc:
            raise CommandError(exc.messages[0])

        with transaction.atomic():
            before = snapshot(user)
            user.set_pin(pin)
            user.failed_login_attempts = 0
            user.locked_until = None
            user.save()
            user.tokens.all().delete()  # log out every device, like Reset PIN in the app
            record(user=None, action=AuditLog.Action.UPDATE, instance=user,
                   before=before, after=snapshot(user), gym=None)
        note = "" if user.is_active else " WARNING: this account is deactivated, so it still cannot log in."
        self.stdout.write(self.style.SUCCESS(f"New PIN set and account unlocked for {user.name} ({user.phone}).{note}"))
