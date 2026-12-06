"""The client's price list is loaded once into Borne 15 during the deploy (migration 0004)."""
import importlib

import pytest
from django.apps import apps as django_apps

from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service
from apps.organizations.models import Gym

migration = importlib.import_module("apps.catalog.migrations.0004_load_borne_15_price_list")


@pytest.fixture
def borne15(org):
    return Gym.objects.create(organization=org, name="Borne 15", city="Yaoundé")


def prices(gym, service):
    return {
        p.name: (p.kind, p.duration_days, p.price)
        for p in Plan.objects.filter(service__gym=gym, service__name=service)
    }


def test_loads_the_price_list_exactly(borne15):
    migration.load(django_apps, None)
    assert prices(borne15, "Musculation") == {
        "Séance": ("session", 1, 2000), "Mensuel": ("period", 30, 15000),
        "Trimestriel": ("period", 90, 40000), "Semestriel": ("period", 180, 75000),
        "Annuel": ("period", 365, 140000),
    }
    assert prices(borne15, "Gym / Fitness")["Séance"] == ("session", 1, 1500)
    assert prices(borne15, "Muscu + Fitness")["Annuel"] == ("period", 365, 230000)
    # The combo opens both rooms.
    combo = Service.objects.get(gym=borne15, name="Muscu + Fitness")
    assert sorted(combo.includes.values_list("name", flat=True)) == ["Gym / Fitness", "Musculation"]
    # The other services exist; disciplines without prices have no plans yet.
    types = dict(Service.objects.filter(gym=borne15).values_list("name", "type"))
    assert types["Cafétéria"] == types["Pressing"] == "daily_sales"
    assert types["Location de salle"] == "rental"
    assert prices(borne15, "Judo") == {}
    # Every creation is in the audit log.
    assert AuditLog.objects.filter(model="catalog.Plan").count() == 15


def test_running_again_changes_nothing(borne15):
    migration.load(django_apps, None)
    before = (Service.objects.count(), Plan.objects.count(), AuditLog.objects.count())
    migration.load(django_apps, None)
    assert (Service.objects.count(), Plan.objects.count(), AuditLog.objects.count()) == before


def test_never_touches_prices_already_entered(borne15):
    muscu = Service.objects.create(gym=borne15, name="Musculation", type="subscription")
    Plan.objects.create(service=muscu, name="Mensuel", duration_days=30, price=12000)
    migration.load(django_apps, None)
    assert prices(borne15, "Musculation") == {"Mensuel": ("period", 30, 12000)}


def test_does_nothing_without_borne_15(gym):
    migration.load(django_apps, None)
    assert not Service.objects.exists()


car_wash = importlib.import_module("apps.catalog.migrations.0005_pressing_is_car_wash")


def test_pressing_becomes_car_wash_and_stays_daily_sales(borne15):
    migration.load(django_apps, None)
    car_wash.rename(django_apps, None)
    svc = Service.objects.get(gym=borne15, name="Lavage auto")
    assert svc.type == "daily_sales"
    assert not Service.objects.filter(gym=borne15, name="Pressing").exists()
    log = AuditLog.objects.get(model="catalog.Service", action="update", object_id=str(svc.pk))
    assert (log.before, log.after) == ({"name": "Pressing"}, {"name": "Lavage auto"})
    # Running again changes nothing.
    car_wash.rename(django_apps, None)
    assert AuditLog.objects.filter(model="catalog.Service", action="update").count() == 1


def test_car_wash_rename_leaves_a_hand_made_service_alone(borne15):
    Service.objects.create(gym=borne15, name="Pressing", type="daily_sales")
    Service.objects.create(gym=borne15, name="Lavage auto", type="daily_sales")
    car_wash.rename(django_apps, None)
    assert Service.objects.filter(gym=borne15, name="Pressing").exists()
