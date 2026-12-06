"""
Demo data for testing the real app BEFORE go-live (asked by the client, Dec 2026).

Fills a gym with realistic, clearly fake activity spread over the last 90 days,
so every screen has something to show: members named "Test …" with made-up
phones (+237 699 000 0xx), subscriptions that are active, ending soon or
expired, door sessions, the registration fee, cafeteria and car-wash tills,
hall rentals and today's check-ins.

Everything goes through the normal business code (prices from the plans,
registration fee, audit log), then dates are moved into the past so the
dashboard periods have a history.

Safety:
  * refuses once the gym is live (after `clean_start`): demo data must never
    mix with real money;
  * runs once per gym (audit marker "ops.DemoSeed");
  * everything it creates is removed by `clean_start` on launch day.

    python manage.py seed_demo --gym "Borne 15"
    python manage.py seed_demo --from-env     # build.sh: uses SEED_DEMO_GYM, no-op if unset
"""
import os
import random
from datetime import datetime, time, timedelta

from django.core.management.base import BaseCommand, CommandError
from django.db import transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service
from apps.checkins.services import record_checkin
from apps.members.models import Member
from apps.members.services import register_member
from apps.organizations.models import Gym
from apps.payments.models import Payment
from apps.payments.services import record_rental_payment, sell_session
from apps.sales.models import DailySale
from apps.sales.services import close_sale, enter_sale
from apps.subscriptions.models import Subscription
from apps.subscriptions.services import sell_subscription

MARKER_MODEL = "ops.DemoSeed"
CLEAN_START_MODEL = "ops.CleanStart"  # see clean_start.py
DAYS = 90

FIRST = ["Paul", "Aïcha", "Serge", "Brigitte", "Junior", "Clarisse", "Hervé", "Mireille", "Boris", "Sandrine",
         "Franck", "Estelle", "Cédric", "Laure", "Arnaud", "Nadège", "Yannick", "Prisca", "Stéphane", "Carine",
         "Rodrigue", "Ornella", "Didier", "Vanessa"]
LAST = ["Mbarga", "Nkodo", "Fotso", "Ndzi", "Tchinda", "Essomba", "Kamga", "Atangana", "Ngo Bayiha", "Eyenga",
        "Tchoupo", "Mvogo"]
METHODS = ["cash"] * 5 + ["mtn_momo"] * 3 + ["orange_money"] * 2


class Command(BaseCommand):
    help = "Fill a gym with clearly fake demo activity for testing (before go-live only)."

    def add_arguments(self, parser):
        parser.add_argument("--gym", help='Gym name, e.g. "Borne 15".')
        parser.add_argument("--from-env", action="store_true",
                            help="Deploy mode: read the gym from SEED_DEMO_GYM; does nothing if unset.")

    def handle(self, *args, **opts):
        if opts["from_env"]:
            opts["gym"] = os.environ.get("SEED_DEMO_GYM", "").strip()
            if not opts["gym"]:
                return
        if not opts["gym"]:
            raise CommandError('Give the gym: --gym "Borne 15".')
        gyms = list(Gym.objects.filter(name=opts["gym"])[:2])
        if len(gyms) != 1:
            raise CommandError(f'Expected exactly one gym named "{opts["gym"]}", found {len(gyms)}.')
        gym = gyms[0]

        reason = None
        if AuditLog.objects.filter(model=CLEAN_START_MODEL, object_id=str(gym.pk)).exists():
            reason = f'"{gym.name}" is live (clean start done): demo data is not allowed any more.'
        elif AuditLog.objects.filter(model=MARKER_MODEL, object_id=str(gym.pk)).exists():
            reason = f'Demo data was already added to "{gym.name}". Nothing changed.'
        if reason:
            if opts["from_env"]:
                self.stdout.write(reason + " Remove SEED_DEMO_GYM from the environment.")
                return  # never fail a deploy for this
            raise CommandError(reason)

        manager = User.objects.filter(role=User.Role.MAIN_MANAGER, gyms=gym, is_active=True).first()
        if manager is None:
            raise CommandError(f'"{gym.name}" has no active main manager to record the demo activity.')

        with transaction.atomic():
            counts = Seeder(gym, manager).run()
            AuditLog.objects.create(user=None, gym=gym, action=AuditLog.Action.CREATE, model=MARKER_MODEL,
                                    object_id=str(gym.pk), before=None, after=counts)
        self.stdout.write(self.style.SUCCESS(
            f'Demo data added to "{gym.name}": ' + ", ".join(f"{v} {k}" for k, v in counts.items())))


class Seeder:
    def __init__(self, gym, manager):
        self.gym, self.manager = gym, manager
        self.rnd = random.Random(15)  # same data every time: easier to talk about
        self.today = timezone.localdate()
        self.counts = {"members": 0, "subscriptions": 0, "sessions": 0, "rentals": 0, "tills": 0, "check-ins": 0}

    def seller(self, service):
        """A service manager assigned to this service if there is one, otherwise the main manager."""
        return (User.objects.filter(role=User.Role.SERVICE_MANAGER, is_active=True,
                                    service_assignments__service=service).first() or self.manager)

    def at(self, day, hour=None):
        hour = self.rnd.randint(6, 20) if hour is None else hour
        return timezone.make_aware(datetime.combine(day, time(hour, self.rnd.randint(0, 59))))

    def move_payment(self, payment, day):
        if payment is not None:
            Payment.objects.filter(pk=payment.pk).update(created_at=self.at(day))

    def run(self):
        services = Service.objects.filter(gym=self.gym, active=True)
        rooms = [s for s in services.filter(type="subscription") if s.plans.filter(active=True).exists()]
        tills = list(services.filter(type="daily_sales"))
        halls = list(services.filter(type="rental"))
        if not rooms:
            raise CommandError("No subscription service with plans: load the price list first.")
        self.members(rooms)
        self.sessions(rooms)
        self.tills(tills)
        self.rentals(halls)
        self.checkins()
        return self.counts

    def members(self, rooms):
        for i in range(24):
            name = f"Test {FIRST[i]} {LAST[i % len(LAST)]}"
            phone = f"+23769900{i + 1:04d}"  # +237 699 00 00xx: clearly fake
            room = rooms[i % len(rooms)]
            seller = self.seller(room)
            member, _ = register_member(user=seller, gym=self.gym, name=name, phone=phone)
            periods = list(room.plans.filter(active=True, kind="period").order_by("duration_days"))
            if not periods:
                continue
            # Mostly monthly; a few longer plans.
            plan = periods[0] if self.rnd.random() < 0.75 or len(periods) == 1 else self.rnd.choice(periods[1:])
            sub, payment, fee = sell_subscription(user=seller, member=member, plan=plan,
                                                  method=self.rnd.choice(METHODS))
            # Started some days ago: gives active, ending-soon and expired members.
            ago = self.rnd.randint(0, min(DAYS - 1, plan.duration_days + 25))
            start = self.today - timedelta(days=ago)
            Subscription.objects.filter(pk=sub.pk).update(
                start_date=start, end_date=sub.end_date - timedelta(days=ago))
            Member.objects.filter(pk=member.pk).update(
                created_at=self.at(start), registration_paid_on=start if fee else member.registration_paid_on)
            self.move_payment(payment, start)
            self.move_payment(fee, start)
            self.counts["members"] += 1
            self.counts["subscriptions"] += 1

    def sessions(self, rooms):
        session_plans = list(Plan.objects.filter(service__in=rooms, kind="session", active=True))
        if not session_plans:
            return
        for ago in range(DAYS):
            day = self.today - timedelta(days=ago)
            for _ in range(self.rnd.randint(0, 4)):
                plan = self.rnd.choice(session_plans)
                payment = sell_session(user=self.seller(plan.service), plan=plan, method=self.rnd.choice(METHODS),
                                       customer_name=self.rnd.choice(["", "", "Test visiteur"]))
                self.move_payment(payment, day)
                self.counts["sessions"] += 1

    def tills(self, tills):
        # The last 30 days (a till older than 31 days cannot be entered); today stays open.
        for svc in tills:
            seller = self.seller(svc)
            low, high = (15000, 45000) if "caf" in svc.name.lower() else (8000, 30000)
            for ago in range(29, -1, -1):
                day = self.today - timedelta(days=ago)
                total = self.rnd.randrange(low, high, 500)
                momo = self.rnd.randrange(0, total // 3 + 1, 500)
                orange = self.rnd.randrange(0, (total - momo) // 4 + 1, 500)
                sale = enter_sale(user=seller, service=svc, day=day, amounts={
                    "amount_cash": total - momo - orange, "amount_momo": momo, "amount_orange": orange})
                if ago:
                    counted = sale.amount_cash - self.rnd.choice([0, 0, 0, 0, 500, 1000])
                    close_sale(user=self.manager, sale_id=sale.pk, counted_cash=counted,
                               visible=DailySale.objects.filter(gym=self.gym))
                self.counts["tills"] += 1

    def rentals(self, halls):
        for svc in halls:
            for ago, who, amount in ((52, "Test Association des jeunes", 75000), (11, "Test Mariage Fotso", 150000)):
                payment = record_rental_payment(user=self.manager, service=svc, amount=amount, method="cash",
                                                customer_name=who, event_date=self.today - timedelta(days=ago - 3))
                self.move_payment(payment, self.today - timedelta(days=ago))
                self.counts["rentals"] += 1

    def checkins(self):
        live = Subscription.objects.filter(member__gym=self.gym, end_date__gte=self.today,
                                           start_date__lte=self.today).select_related("member", "service")
        for sub in list(live)[:10]:
            record_checkin(user=self.seller(sub.service), member=sub.member, service=sub.service)
            self.counts["check-ins"] += 1
