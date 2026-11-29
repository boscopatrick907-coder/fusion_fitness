"""
Create the first organization, gym, owner and main manager.

    python manage.py bootstrap_org --org "Fusion Fitness" --gym "Bonamoussadi" --city Douala \
        --owner-name "Owner Name" --owner-phone 690000001 \
        --manager-name "Manager Name" --manager-phone 690000002

PINs are asked for interactively (so they do not end up in your shell history).
For scripts and tests you can pass --owner-pin / --manager-pin.
"""
from getpass import getpass

from django.core.exceptions import ValidationError
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from apps.accounts.models import User, validate_pin
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.organizations.models import Gym, Organization


class Command(BaseCommand):
    help = "Create the first organization, gym, owner and main manager."

    def add_arguments(self, parser):
        parser.add_argument("--org", required=True)
        parser.add_argument("--gym", required=True)
        parser.add_argument("--city", default="")
        parser.add_argument("--owner-name", required=True)
        parser.add_argument("--owner-phone", required=True)
        parser.add_argument("--owner-pin")
        parser.add_argument("--manager-name", required=True)
        parser.add_argument("--manager-phone", required=True)
        parser.add_argument("--manager-pin")

    def ask_pin(self, label, given):
        pin = given or getpass(f"PIN for {label} (4-6 digits): ")
        try:
            validate_pin(pin)
        except ValidationError as exc:
            raise CommandError(exc.messages[0])
        return pin

    def handle(self, *args, **opts):
        if Organization.objects.filter(name=opts["org"]).exists():
            raise CommandError(f"Organization {opts['org']!r} already exists. Nothing was changed.")
        owner_pin = self.ask_pin("the owner", opts["owner_pin"])
        manager_pin = self.ask_pin("the main manager", opts["manager_pin"])

        try:
            with transaction.atomic():  # all or nothing
                org = Organization.objects.create(name=opts["org"])
                gym = Gym.objects.create(organization=org, name=opts["gym"], city=opts["city"])
                owner = User.objects.create_user(
                    organization=org, phone=opts["owner_phone"], pin=owner_pin,
                    name=opts["owner_name"], role=User.Role.OWNER,
                )
                manager = User.objects.create_user(
                    organization=org, phone=opts["manager_phone"], pin=manager_pin,
                    name=opts["manager_name"], role=User.Role.MAIN_MANAGER,
                )
                manager.gyms.add(gym)
                for obj in (org, gym, owner, manager):
                    record(user=None, action=AuditLog.Action.CREATE, instance=obj,
                           after=snapshot(obj), gym=gym if obj is not org else None)
        except ValidationError as exc:
            raise CommandError("; ".join(exc.messages))

        self.stdout.write(self.style.SUCCESS(
            f"Created {org.name} / {gym.name}. Owner {owner.phone}, main manager {manager.phone}."
        ))
