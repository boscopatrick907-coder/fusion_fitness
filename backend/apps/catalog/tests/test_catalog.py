import pytest
from django.core.exceptions import ValidationError
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.catalog.permissions import has_subscription_service, services_for
from apps.organizations.models import Gym

SERVICES = "/api/v1/services"
PLANS = "/api/v1/plans"


@pytest.fixture
def sub_service(gym):
    return Service.objects.create(gym=gym, name="Weight Room", type=Service.ServiceType.SUBSCRIPTION)


@pytest.fixture
def sales_service(gym):
    return Service.objects.create(gym=gym, name="Cafeteria", type=Service.ServiceType.DAILY_SALES)


@pytest.fixture
def monthly_plan(sub_service):
    return Plan.objects.create(service=sub_service, name="Monthly", duration_days=30, price=15000)


# --- Models & constraints ---------------------------------------------------


def test_plan_rejects_daily_sales_service(sales_service):
    plan = Plan(service=sales_service, name="Monthly", duration_days=30, price=10000)
    with pytest.raises(ValidationError) as exc:
        plan.full_clean()
    assert "service" in exc.value.message_dict


def test_plan_db_constraints_reject_zero_price_and_duration(sub_service):
    with pytest.raises(IntegrityError), transaction.atomic():
        Plan.objects.create(service=sub_service, name="ZeroPrice", duration_days=30, price=0)
    with pytest.raises(IntegrityError), transaction.atomic():
        Plan.objects.create(service=sub_service, name="ZeroDays", duration_days=0, price=5000)


def test_service_name_unique_per_gym_but_allowed_across_gyms(gym, other_gym):
    Service.objects.create(gym=gym, name="Boxing", type=Service.ServiceType.SUBSCRIPTION)
    Service.objects.create(gym=other_gym, name="Boxing", type=Service.ServiceType.SUBSCRIPTION)
    with pytest.raises(IntegrityError), transaction.atomic():
        Service.objects.create(gym=gym, name="Boxing", type=Service.ServiceType.SUBSCRIPTION)


def test_user_service_clean_checks_org_and_gym(other_org, other_gym, service_manager):
    foreign_gym = Gym.objects.create(organization=other_org, name="Yaounde")
    foreign_service = Service.objects.create(
        gym=foreign_gym, name="Karate", type=Service.ServiceType.SUBSCRIPTION
    )
    with pytest.raises(ValidationError):
        UserService(user=service_manager, service=foreign_service).full_clean()

    other_gym_service = Service.objects.create(
        gym=other_gym, name="Judo", type=Service.ServiceType.SUBSCRIPTION
    )
    with pytest.raises(ValidationError):
        UserService(user=service_manager, service=other_gym_service).full_clean()


def test_has_subscription_service_distinguishes_service_and_sales_managers(
    owner, main_manager, service_manager, sub_service, sales_service
):
    assert has_subscription_service(owner) is True
    assert has_subscription_service(main_manager) is True
    assert has_subscription_service(service_manager) is False

    UserService.objects.create(user=service_manager, service=sales_service)
    assert has_subscription_service(service_manager) is False

    UserService.objects.create(user=service_manager, service=sub_service)
    assert has_subscription_service(service_manager) is True


# --- Services API -----------------------------------------------------------


def test_main_manager_can_create_update_and_deactivate_service(client_for, main_manager, gym):
    client = client_for(main_manager)
    res = client.post(SERVICES, {"name": "Weight Room", "type": "subscription"}, format="json")
    assert res.status_code == 201
    body = res.json()
    assert body["gym"] == gym.id
    assert body["active"] is True

    service_id = body["id"]
    assert AuditLog.objects.filter(action="create", model="catalog.Service", object_id=str(service_id)).exists()

    res = client.patch(f"{SERVICES}/{service_id}", {"name": "Weights & Cardio"}, format="json")
    assert res.status_code == 200
    assert res.json()["name"] == "Weights & Cardio"
    assert AuditLog.objects.filter(action="update", model="catalog.Service", object_id=str(service_id)).exists()

    res = client.patch(f"{SERVICES}/{service_id}", {"active": False}, format="json")
    assert res.status_code == 200
    assert res.json()["active"] is False
    assert AuditLog.objects.filter(action="deactivate", model="catalog.Service", object_id=str(service_id)).exists()


def test_service_cannot_change_type_or_be_deleted(client_for, main_manager, sub_service):
    client = client_for(main_manager)
    res = client.patch(f"{SERVICES}/{sub_service.id}", {"type": "daily_sales"}, format="json")
    assert res.status_code == 400
    assert res.json()["code"] == "validation_error"
    assert client.delete(f"{SERVICES}/{sub_service.id}").status_code == 405


def test_services_list_filters_and_scoping(
    client_for, owner, main_manager, service_manager, make_user, gym, other_gym, other_org, sub_service, sales_service
):
    other_gym_service = Service.objects.create(gym=other_gym, name="Karate", type=Service.ServiceType.SUBSCRIPTION)
    foreign_gym = Gym.objects.create(organization=other_org, name="Bafoussam")
    Service.objects.create(gym=foreign_gym, name="Foreign", type=Service.ServiceType.SUBSCRIPTION)

    UserService.objects.create(user=service_manager, service=sub_service)

    # Owner sees both gyms in own org, not other org
    res = client_for(owner).get(SERVICES)
    assert res.status_code == 200
    assert {item["id"] for item in res.json()["results"]} == {sub_service.id, sales_service.id, other_gym_service.id}

    # Filter by type and active
    res = client_for(owner).get(f"{SERVICES}?type=daily_sales&active=true")
    assert [item["id"] for item in res.json()["results"]] == [sales_service.id]

    # Invalid active filter returns clean 400
    assert client_for(owner).get(f"{SERVICES}?active=maybe").status_code == 400

    # Main manager sees only their gym
    res = client_for(main_manager).get(SERVICES)
    assert {item["id"] for item in res.json()["results"]} == {sub_service.id, sales_service.id}
    assert client_for(main_manager).get(f"{SERVICES}/{other_gym_service.id}").status_code == 404

    # Service manager sees only assigned service
    res = client_for(service_manager).get(SERVICES)
    assert [item["id"] for item in res.json()["results"]] == [sub_service.id]
    assert client_for(service_manager).get(f"{SERVICES}/{sales_service.id}").status_code == 404

    # Member role is forbidden
    member_user = make_user(User.Role.MEMBER, phone="690000088")
    assert client_for(member_user).get(SERVICES).status_code == 403


def test_only_main_manager_can_create_or_edit_services(client_for, owner, service_manager, sub_service, other_gym):
    assert client_for(owner).post(SERVICES, {"gym": other_gym.id, "name": "Yoga", "type": "subscription"}, format="json").status_code == 403
    assert client_for(owner).patch(f"{SERVICES}/{sub_service.id}", {"name": "Renamed"}, format="json").status_code == 403
    assert client_for(service_manager).post(SERVICES, {"name": "Yoga", "type": "subscription"}, format="json").status_code == 403
    assert client_for(service_manager).patch(f"{SERVICES}/{sub_service.id}", {"name": "Renamed"}, format="json").status_code == 403


# --- Plans API --------------------------------------------------------------


def test_main_manager_creates_updates_and_deactivates_plan(client_for, main_manager, sub_service, sales_service):
    client = client_for(main_manager)

    # Reject plan on daily_sales service
    res = client.post(
        PLANS, {"service": sales_service.id, "name": "Daily", "duration_days": 1, "price": 1000}, format="json"
    )
    assert res.status_code == 400

    res = client.post(
        PLANS, {"service": sub_service.id, "name": "Monthly", "duration_days": 30, "price": 15000}, format="json"
    )
    assert res.status_code == 201
    plan_id = res.json()["id"]
    assert res.json()["gym"] == sub_service.gym_id
    assert AuditLog.objects.filter(action="create", model="catalog.Plan", object_id=str(plan_id)).exists()

    res = client.patch(f"{PLANS}/{plan_id}", {"active": False}, format="json")
    assert res.status_code == 200
    assert res.json()["active"] is False
    assert AuditLog.objects.filter(action="deactivate", model="catalog.Plan", object_id=str(plan_id)).exists()
    assert client.delete(f"{PLANS}/{plan_id}").status_code == 405


def test_owner_cannot_change_plans_or_prices(client_for, owner, monthly_plan):
    """The owner is read-only (Dec 2026): prices are set by the main manager."""
    client = client_for(owner)
    res = client.post(
        PLANS, {"service": monthly_plan.service_id, "name": "Yearly", "duration_days": 365, "price": 120000}, format="json"
    )
    assert res.status_code == 403
    res = client.patch(f"{PLANS}/{monthly_plan.id}", {"price": 20000}, format="json")
    assert res.status_code == 403
    monthly_plan.refresh_from_db()
    assert monthly_plan.price != 20000
    # He still sees every plan and price.
    assert client.get(f"{PLANS}/{monthly_plan.id}").status_code == 200


def test_main_manager_sets_prices(client_for, main_manager, monthly_plan):
    res = client_for(main_manager).patch(f"{PLANS}/{monthly_plan.id}", {"price": 20000}, format="json")
    assert res.status_code == 200 and res.json()["price"] == 20000
    assert AuditLog.objects.filter(action="update", model="catalog.Plan", object_id=str(monthly_plan.id)).exists()


def test_plan_scoping_and_permissions(
    api, client_for, main_manager, service_manager, sub_service, monthly_plan, other_gym
):
    other_service = Service.objects.create(gym=other_gym, name="Box", type=Service.ServiceType.SUBSCRIPTION)
    other_plan = Plan.objects.create(service=other_service, name="Month", duration_days=30, price=12000)

    # Unauthenticated
    assert api.get(PLANS).status_code == 401

    # Service manager only sees plans for assigned services and cannot write
    assert client_for(service_manager).get(PLANS).json()["results"] == []
    UserService.objects.create(user=service_manager, service=sub_service)
    res = client_for(service_manager).get(PLANS)
    assert [p["id"] for p in res.json()["results"]] == [monthly_plan.id]
    assert client_for(service_manager).post(
        PLANS, {"service": sub_service.id, "name": "Week", "duration_days": 7, "price": 5000}, format="json"
    ).status_code == 403
    assert client_for(service_manager).patch(f"{PLANS}/{monthly_plan.id}", {"price": 5000}, format="json").status_code == 403

    # Main manager cannot access other gym's plan
    assert client_for(main_manager).get(f"{PLANS}/{other_plan.id}").status_code == 404
    assert len(list(services_for(main_manager))) == 1
