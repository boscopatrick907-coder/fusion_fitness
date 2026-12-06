"""Clean start before go-live: removes test activity, keeps the setup (Dec 2026)."""
from datetime import date

import pytest
from django.core.management import CommandError, call_command
from django.db import connection

from apps.accounts.models import AuthToken, User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.checkins.models import CheckIn
from apps.checkins.services import record_checkin
from apps.members.models import Member
from apps.members.services import register_member
from apps.organizations.models import Gym
from apps.payments.models import Payment
from apps.payments.services import sell_session
from apps.sales.models import DailySale
from apps.sales.services import enter_sale
from apps.subscriptions.models import Subscription
from apps.subscriptions.services import sell_subscription
from apps.core.models import ProtectedRecordError


@pytest.fixture
def borne15(org):
    return Gym.objects.create(organization=org, name="Borne 15", city="Yaoundé")


@pytest.fixture
def activity(make_user, borne15, other_gym):
    """A main manager who registers, sells, checks in and enters a till; plus another gym's member."""
    mm = make_user(User.Role.MAIN_MANAGER, phone="690000002", gyms=[borne15, other_gym])
    room = Service.objects.create(gym=borne15, name="Musculation", type="subscription")
    cafe = Service.objects.create(gym=borne15, name="Cafétéria", type="daily_sales")
    monthly = Plan.objects.create(service=room, name="Mensuel", duration_days=30, price=15000)
    seance = Plan.objects.create(service=room, name="Séance", kind="session", duration_days=1, price=2000)
    UserService.objects.create(user=mm, service=room)
    member, _ = register_member(user=mm, gym=borne15, name="Test Paul", phone="699000001")
    sell_subscription(user=mm, member=member, plan=monthly, method="cash")
    sell_session(user=mm, plan=seance, method="cash")
    record_checkin(user=mm, member=member, service=room)
    enter_sale(user=mm, service=cafe, day=date.today(), amounts={"amount_cash": 3000})
    AuthToken.issue(mm)
    elsewhere, _ = register_member(user=mm, gym=other_gym, name="Real Akwa", phone="699000009")
    return {"mm": mm, "room": room, "plan": monthly, "elsewhere": elsewhere}


def counts(gym):
    return (Member.objects.filter(gym=gym).count(), Subscription.objects.filter(member__gym=gym).count(),
            Payment.objects.filter(gym=gym).count(), CheckIn.objects.filter(gym=gym).count(),
            DailySale.objects.filter(gym=gym).count())


def test_dry_run_changes_nothing(borne15, activity, capsys):
    before = counts(borne15)
    call_command("clean_start", gym="Borne 15")
    assert counts(borne15) == before
    assert "Dry run" in capsys.readouterr().out


def test_wrong_confirmation_changes_nothing(borne15, activity):
    before = counts(borne15)
    call_command("clean_start", gym="Borne 15", confirm="borne 15")
    assert counts(borne15) == before


def test_removes_activity_and_keeps_the_setup(borne15, activity):
    n_payments = Payment.objects.filter(gym=borne15).count()  # subscription + session
    call_command("clean_start", gym="Borne 15", confirm="Borne 15")
    assert counts(borne15) == (0, 0, 0, 0, 0)
    # The setup stays: services, plans, the manager account and its assignments.
    assert Service.objects.filter(gym=borne15).count() == 2
    assert Plan.objects.filter(service=activity["room"]).count() == 2
    assert User.objects.filter(pk=activity["mm"].pk, is_active=True).exists()
    assert UserService.objects.filter(user=activity["mm"]).exists()
    # Another gym's members are untouched.
    assert Member.objects.filter(pk=activity["elsewhere"].pk).exists()
    assert AuditLog.objects.filter(model="members.Member", object_id=str(activity["elsewhere"].pk)).exists()
    # History about the removed records is gone; the marker says what happened.
    assert not AuditLog.objects.filter(model__in=["payments.Payment", "subscriptions.Subscription"]).exists()
    marker = AuditLog.objects.get(model="ops.CleanStart")
    assert marker.after["removed"]["payments"] == n_payments == 2
    # Everyone is signed out.
    assert not AuthToken.objects.exists()


def test_archive_keeps_a_copy_of_every_removed_row(borne15, activity):
    if connection.vendor != "postgresql":
        pytest.skip("archive is PostgreSQL only")
    n_payments = Payment.objects.filter(gym=borne15).count()
    call_command("clean_start", gym="Borne 15", confirm="Borne 15")
    with connection.cursor() as cur:
        cur.execute("SELECT table_name FROM information_schema.tables WHERE table_schema = 'clean_start_archive'"
                    " AND table_name LIKE 'payments_payment_%'")
        table = cur.fetchone()[0]
        cur.execute(f'SELECT count(*) FROM clean_start_archive."{table}"')
        assert cur.fetchone()[0] == n_payments


def test_runs_only_once(borne15, activity):
    call_command("clean_start", gym="Borne 15", confirm="Borne 15")
    with pytest.raises(CommandError, match="already done"):
        call_command("clean_start", gym="Borne 15", confirm="Borne 15")


def test_audit_log_and_money_stay_protected_afterwards(borne15, activity):
    call_command("clean_start", gym="Borne 15", confirm="Borne 15")
    member, _ = register_member(user=activity["mm"], gym=borne15, name="Real Anne", phone="699000002")
    _sub, payment, _fee = sell_subscription(user=activity["mm"], member=member, plan=activity["plan"], method="cash")
    with pytest.raises(ProtectedRecordError):
        payment.delete()
    if connection.vendor == "postgresql":  # the database trigger is back on
        with pytest.raises(Exception, match="append-only"), connection.cursor() as cur:
            cur.execute("DELETE FROM audit_auditlog")


def test_from_env_does_nothing_without_the_variable(borne15, activity, monkeypatch):
    monkeypatch.delenv("CLEAN_START_GYM", raising=False)
    before = counts(borne15)
    call_command("clean_start", from_env=True)
    assert counts(borne15) == before


def test_from_env_runs_once_and_never_breaks_a_deploy(borne15, activity, monkeypatch):
    monkeypatch.setenv("CLEAN_START_GYM", "Borne 15")
    call_command("clean_start", from_env=True)
    assert counts(borne15) == (0, 0, 0, 0, 0)
    call_command("clean_start", from_env=True)  # second deploy: no error
