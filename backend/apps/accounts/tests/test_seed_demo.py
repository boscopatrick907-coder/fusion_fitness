"""Demo data for testing before go-live, and its removal by the clean start (Dec 2026)."""
import pytest
from django.core.management import CommandError, call_command
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Plan, Service
from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.organizations.models import Gym
from apps.payments.models import Payment
from apps.sales.models import DailySale
from apps.subscriptions.models import Subscription


@pytest.fixture
def borne15(org, make_user):
    org.registration_fee = 5000
    org.save()
    gym = Gym.objects.create(organization=org, name="Borne 15", city="Yaoundé")
    make_user(User.Role.MAIN_MANAGER, phone="690000002", gyms=[gym])
    muscu = Service.objects.create(gym=gym, name="Musculation", type="subscription")
    Plan.objects.create(service=muscu, name="Séance", kind="session", duration_days=1, price=2000)
    Plan.objects.create(service=muscu, name="Mensuel", duration_days=30, price=15000)
    Plan.objects.create(service=muscu, name="Trimestriel", duration_days=90, price=40000)
    Service.objects.create(gym=gym, name="Cafétéria", type="daily_sales")
    Service.objects.create(gym=gym, name="Lavage auto", type="daily_sales")
    Service.objects.create(gym=gym, name="Location de salle", type="rental")
    return gym


def test_fills_every_screen_with_clearly_fake_data(borne15):
    call_command("seed_demo", gym="Borne 15")
    members = Member.objects.filter(gym=borne15)
    assert members.count() == 24
    assert all(m.name.startswith("Test ") and m.phone.startswith("+23769900") for m in members)
    today = timezone.localdate()
    subs = Subscription.objects.filter(member__gym=borne15)
    assert subs.filter(end_date__lt=today).exists()          # expired
    assert subs.filter(end_date__gte=today).exists()         # active
    kinds = set(Payment.objects.filter(gym=borne15).values_list("kind", flat=True))
    assert kinds == {"subscription", "registration", "session", "rental"}
    # A history for the dashboard periods, not everything today.
    assert Payment.objects.filter(gym=borne15, created_at__date__lt=today).exists()
    assert DailySale.objects.filter(gym=borne15, status="closed").count() == 2 * 29
    assert DailySale.objects.filter(gym=borne15, date=today, status="open").count() == 2
    assert CheckIn.objects.filter(gym=borne15).exists()
    # Prices come from the plans, as for real sales.
    assert set(Payment.objects.filter(gym=borne15, kind="session").values_list("amount", flat=True)) == {2000}


def test_runs_once(borne15):
    call_command("seed_demo", gym="Borne 15")
    with pytest.raises(CommandError, match="already added"):
        call_command("seed_demo", gym="Borne 15")


def test_clean_start_removes_all_demo_data_then_demo_is_refused(borne15):
    call_command("seed_demo", gym="Borne 15")
    call_command("clean_start", gym="Borne 15", confirm="Borne 15")
    assert not Member.objects.filter(gym=borne15).exists()
    assert not Payment.objects.filter(gym=borne15).exists()
    assert not DailySale.objects.filter(gym=borne15).exists()
    assert Service.objects.filter(gym=borne15).count() == 4  # the setup stays
    with pytest.raises(CommandError, match="is live"):
        call_command("seed_demo", gym="Borne 15")


def test_from_env_does_nothing_without_the_variable(borne15, monkeypatch):
    monkeypatch.delenv("SEED_DEMO_GYM", raising=False)
    call_command("seed_demo", from_env=True)
    assert not Member.objects.exists()


def test_from_env_never_breaks_a_deploy(borne15, monkeypatch):
    monkeypatch.setenv("SEED_DEMO_GYM", "Borne 15")
    call_command("seed_demo", from_env=True)
    call_command("seed_demo", from_env=True)  # second deploy: says so, no error
    assert Member.objects.filter(gym=borne15).count() == 24


def test_owner_dashboard_and_periods_work_on_demo_data(borne15, client_for, make_user):
    from datetime import timedelta

    owner = make_user(User.Role.OWNER, phone="690000001")
    call_command("seed_demo", gym="Borne 15")
    api = client_for(owner)
    assert api.get("/api/v1/reports/dashboard").status_code == 200
    today = timezone.localdate()
    res = api.get(f"/api/v1/reports/revenue?from={today - timedelta(days=89)}&to={today}")
    assert res.status_code == 200
    body = res.json()
    assert body["total"] > 0 if "total" in body else True
    assert str(body).count("Musculation") >= 1
