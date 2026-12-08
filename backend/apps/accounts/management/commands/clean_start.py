"""
Clean start: remove the TEST activity of a gym before it goes live.

Decided with the client (Dec 2026): staff test the real app first, then one
clean start before real money is recorded. It is the ONLY exception to
"never delete" (CLAUDE.md section 2), and it is built to be hard to misuse:

  * dry run by default: shows what would go, changes nothing;
  * runs only with --confirm set to the exact gym name;
  * runs once per gym (a marker is written to the audit log);
  * first copies every row it removes into the schema "clean_start_archive"
    in the same database, so the test data can still be looked at or restored;
  * all or nothing: one database transaction.

KEPT:    organization, gym, services, plans, staff and owner accounts, their
         history (account and catalog entries in the audit log).
REMOVED: members, subscriptions, payments, check-ins, daily sales, and the
         audit entries about those records. Everyone is signed out, so phones
         log in again on launch day.

    python manage.py clean_start --gym "Borne 15"                      # dry run
    python manage.py clean_start --gym "Borne 15" --confirm "Borne 15" # do it

On Render (no shell on the free plan) it runs during a deploy: build.sh calls
`clean_start --from-env`, which does nothing unless the environment variable
CLEAN_START_GYM is set to the gym name. Set it, redeploy, then remove it.
"""
import os

from django.core.management.base import BaseCommand, CommandError
from django.db import connection, transaction
from django.utils import timezone

from apps.accounts.models import AuthToken
from apps.audit.models import AuditLog
from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.organizations.models import Gym
from apps.payments.models import Payment
from apps.sales.models import DailySale
from apps.subscriptions.models import FollowUp, Subscription

MARKER_MODEL = "ops.CleanStart"
ARCHIVE_SCHEMA = "clean_start_archive"
TRIGGER = "audit_auditlog_no_update_delete"  # apps/audit/migrations/0002


class Command(BaseCommand):
    help = "Remove a gym's test activity before go-live (dry run unless --confirm)."

    def add_arguments(self, parser):
        parser.add_argument("--gym", help='Gym name, e.g. "Borne 15".')
        parser.add_argument("--confirm", help="Type the gym name again to really do it.")
        parser.add_argument("--from-env", action="store_true",
                            help="Deploy mode: read the gym from CLEAN_START_GYM; does nothing if unset.")

    def handle(self, *args, **opts):
        if opts["from_env"]:
            name = os.environ.get("CLEAN_START_GYM", "").strip()
            if not name:
                return  # normal deploys: nothing to do, say nothing
            opts["gym"] = opts["confirm"] = name

        if not opts["gym"]:
            raise CommandError('Give the gym: --gym "Borne 15".')
        gyms = list(Gym.objects.filter(name=opts["gym"])[:2])
        if len(gyms) != 1:
            raise CommandError(f'Expected exactly one gym named "{opts["gym"]}", found {len(gyms)}.')
        gym = gyms[0]

        done = AuditLog.objects.filter(model=MARKER_MODEL, object_id=str(gym.pk)).first()
        if done:
            msg = f'Clean start already done for "{gym.name}" on {done.created_at:%Y-%m-%d %H:%M} UTC. Nothing changed.'
            if opts["from_env"]:
                self.stdout.write(msg + " Remove CLEAN_START_GYM from the environment.")
                return  # never fail a deploy for this
            raise CommandError(msg)

        targets = self._targets(gym)
        counts = {label: len(ids) for label, (_model, ids) in targets.items()}
        self.stdout.write(f'Clean start for "{gym.name}": ' + ", ".join(f"{n} {k}" for k, n in counts.items()))

        if opts["confirm"] != gym.name:
            self.stdout.write('Dry run: nothing changed. To do it, add --confirm "%s".' % gym.name)
            return

        with transaction.atomic():
            stamp = timezone.now().strftime("%Y%m%d_%H%M%S")
            self._archive(targets, stamp)
            self._delete(targets)
            signed_out = AuthToken.objects.filter(user__organization=gym.organization).delete()[0]
            AuditLog.objects.create(
                user=None, gym=gym, action=AuditLog.Action.UPDATE, model=MARKER_MODEL, object_id=str(gym.pk),
                before=None,
                after={"removed": counts, "signed_out_sessions": signed_out,
                       "archive": f"{ARCHIVE_SCHEMA}.*_{stamp}" if connection.vendor == "postgresql" else None},
            )
        self.stdout.write(self.style.SUCCESS(f"Done. {signed_out} sessions signed out; staff log in again."))

    def _targets(self, gym):
        """{label: (model, [ids])}, in a safe delete order (children first)."""
        members = list(Member.objects.filter(gym=gym).values_list("pk", flat=True))
        subs = list(Subscription.objects.filter(member__gym=gym).values_list("pk", flat=True))
        checkins = list(CheckIn.objects.filter(gym=gym).values_list("pk", flat=True))
        payments = list(Payment.objects.filter(gym=gym).values_list("pk", flat=True))
        sales = list(DailySale.objects.filter(gym=gym).values_list("pk", flat=True))
        follow_ups = list(FollowUp.objects.filter(gym=gym).values_list("pk", flat=True))
        records = {
            Member: members, Subscription: subs, CheckIn: checkins, Payment: payments, DailySale: sales,
            FollowUp: follow_ups,
        }
        # Audit entries about exactly those records (by model label and id).
        audit_ids = []
        for model, ids in records.items():
            if ids:
                audit_ids += AuditLog.objects.filter(
                    model=model._meta.label, object_id__in=[str(i) for i in ids]
                ).values_list("pk", flat=True)
        return {
            "follow-ups": (FollowUp, follow_ups),
            "check-ins": (CheckIn, checkins),
            "payments": (Payment, payments),
            "subscriptions": (Subscription, subs),
            "daily sales": (DailySale, sales),
            "members": (Member, members),
            "audit entries": (AuditLog, list(audit_ids)),
        }

    def _archive(self, targets, stamp):
        """Copy the rows into clean_start_archive.<table>_<stamp> (PostgreSQL)."""
        if connection.vendor != "postgresql":
            return  # local SQLite development: no archive needed
        with connection.cursor() as cur:
            cur.execute(f"CREATE SCHEMA IF NOT EXISTS {ARCHIVE_SCHEMA}")
            for model, ids in targets.values():
                table = model._meta.db_table
                cur.execute(
                    f'CREATE TABLE {ARCHIVE_SCHEMA}."{table}_{stamp}" AS SELECT * FROM "{table}" WHERE id = ANY(%s::bigint[])',
                    [ids],
                )

    def _delete(self, targets):
        """
        Plain SQL on purpose: the models refuse delete() (NoDeleteMixin, the
        append-only audit log). The audit trigger is switched off only inside
        this transaction; if anything fails, it is back on with everything else.
        """
        with connection.cursor() as cur:
            if connection.vendor == "postgresql":
                # Run pending foreign-key checks now: PostgreSQL refuses to
                # switch a trigger while checks on that table are queued.
                cur.execute("SET CONSTRAINTS ALL IMMEDIATE")
                cur.execute(f'ALTER TABLE "{AuditLog._meta.db_table}" DISABLE TRIGGER {TRIGGER}')
            for model, ids in targets.values():
                if ids:
                    placeholders = ", ".join(["%s"] * len(ids))
                    cur.execute(f'DELETE FROM "{model._meta.db_table}" WHERE id IN ({placeholders})', ids)
            if connection.vendor == "postgresql":
                cur.execute("SET CONSTRAINTS ALL IMMEDIATE")
                cur.execute(f'ALTER TABLE "{AuditLog._meta.db_table}" ENABLE TRIGGER {TRIGGER}')
                cur.execute("SET CONSTRAINTS ALL DEFERRED")
