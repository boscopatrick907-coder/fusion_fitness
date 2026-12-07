from datetime import timedelta

import pytest
from django.utils import timezone

from apps.accounts.models import AuthToken, User
from apps.audit.models import AuditLog
from apps.catalog.models import Service, UserService
from apps.organizations.models import Gym

STAFF = "/api/v1/staff"
ME = "/api/v1/auth/me"


# --- /auth/me services ------------------------------------------------------


def test_auth_me_includes_active_services_for_each_role(
    client_for, owner, main_manager, service_manager, subscription_service, daily_sales_service, gym
):
    inactive = Service.objects.create(
        gym=gym, name="Closed Sauna", type=Service.ServiceType.SUBSCRIPTION, active=False
    )
    UserService.objects.create(user=service_manager, service=subscription_service)
    UserService.objects.create(user=service_manager, service=inactive)

    # Service manager sees only their active assigned services
    res = client_for(service_manager).get(ME)
    assert res.status_code == 200
    assert [s["id"] for s in res.json()["services"]] == [subscription_service.id]

    # Main manager and owner see all active services in their gyms
    assert {s["id"] for s in client_for(main_manager).get(ME).json()["services"]} == {
        subscription_service.id,
        daily_sales_service.id,
    }
    assert {s["id"] for s in client_for(owner).get(ME).json()["services"]} == {
        subscription_service.id,
        daily_sales_service.id,
    }


# --- Staff creation & role hierarchy ----------------------------------------


def test_owner_creates_and_updates_main_manager_only(client_for, owner, gym, subscription_service):
    client = client_for(owner)

    # Owner cannot create a service_manager or owner
    res = client.post(
        STAFF,
        {"name": "SM", "phone": "690100001", "pin": "1234", "role": "service_manager", "gyms": [gym.id]},
        format="json",
    )
    assert res.status_code == 403
    assert res.json()["code"] == "forbidden_role"

    res = client.post(
        STAFF,
        {"name": "Boss", "phone": "690100002", "pin": "1234", "role": "main_manager", "gyms": [gym.id]},
        format="json",
    )
    assert res.status_code == 201
    body = res.json()
    assert body["role"] == "main_manager"
    assert body["phone"] == "+237690100002"
    assert "password" not in body

    # Main manager cannot be assigned services
    res_svc = client.patch(f"{STAFF}/{body['id']}", {"services": [subscription_service.id]}, format="json")
    assert res_svc.status_code == 400


def test_main_manager_creates_service_manager_with_services(
    client_for, main_manager, gym, subscription_service, daily_sales_service
):
    client = client_for(main_manager)

    # Main manager cannot create another main_manager
    res_bad = client.post(
        STAFF,
        {"name": "MM2", "phone": "690100003", "pin": "1234", "role": "main_manager", "gyms": [gym.id]},
        format="json",
    )
    assert res_bad.status_code == 403
    assert res_bad.json()["code"] == "forbidden_role"

    res = client.post(
        STAFF,
        {
            "name": "Coach Jean",
            "phone": "690100004",
            "pin": "2468",
            "role": "service_manager",
            "gyms": [gym.id],
            "services": [subscription_service.id, daily_sales_service.id],
        },
        format="json",
    )
    assert res.status_code == 201
    body = res.json()
    assert {s["id"] for s in body["services"]} == {subscription_service.id, daily_sales_service.id}

    # Audit log must never contain PIN or password hash
    entry = AuditLog.objects.get(action="create", model="accounts.User", object_id=str(body["id"]))
    assert "password" not in entry.after
    assert "2468" not in str(entry.after)
    assert set(entry.after["service_ids"]) == {subscription_service.id, daily_sales_service.id}


# --- Staff updates: services, PIN reset, unlock, deactivation ---------------


def test_update_staff_services_pin_unlock_and_deactivate(
    client_for, main_manager, service_manager, subscription_service, daily_sales_service
):
    UserService.objects.create(user=service_manager, service=subscription_service)
    client = client_for(main_manager)

    # Lock account and create an active token
    service_manager.failed_login_attempts = 4
    service_manager.locked_until = timezone.now() + timedelta(minutes=10)
    service_manager.save()
    AuthToken.issue(service_manager)
    assert service_manager.tokens.count() == 1

    # Reassign services & unlock
    res = client.patch(
        f"{STAFF}/{service_manager.id}",
        {"services": [daily_sales_service.id], "unlock": True},
        format="json",
    )
    assert res.status_code == 200
    assert [s["id"] for s in res.json()["services"]] == [daily_sales_service.id]
    assert res.json()["is_locked"] is False

    # Reset PIN revokes existing tokens
    res = client.patch(f"{STAFF}/{service_manager.id}", {"pin": "5678"}, format="json")
    assert res.status_code == 200
    service_manager.refresh_from_db()
    assert service_manager.check_pin("5678")
    assert service_manager.tokens.count() == 0

    # Deactivate revokes new tokens and logs deactivate action
    AuthToken.issue(service_manager)
    res = client.patch(f"{STAFF}/{service_manager.id}", {"is_active": False}, format="json")
    assert res.status_code == 200
    assert res.json()["is_active"] is False
    assert service_manager.tokens.count() == 0
    assert AuditLog.objects.filter(
        action="deactivate", model="accounts.User", object_id=str(service_manager.id)
    ).exists()
    assert client.delete(f"{STAFF}/{service_manager.id}").status_code == 405


# --- Permissions, filters & isolation ---------------------------------------


def test_staff_permissions_filters_and_cross_gym_isolation(
    api, client_for, owner, main_manager, service_manager, make_user, gym, other_gym, other_org
):
    other_sm = make_user(User.Role.SERVICE_MANAGER, phone="690200001", gyms=[other_gym])
    other_mm = make_user(User.Role.MAIN_MANAGER, phone="690200002", gyms=[other_gym])
    foreign_gym = Gym.objects.create(organization=other_org, name="Foreign")
    foreign_sm = make_user(
        User.Role.SERVICE_MANAGER, phone="690200003", gyms=[foreign_gym], organization=other_org
    )

    # Unauthenticated & service_manager & member cannot access /staff
    assert api.get(STAFF).status_code == 401
    assert client_for(service_manager).get(STAFF).status_code == 403
    member_user = make_user(User.Role.MEMBER, phone="690000090")
    assert client_for(member_user).get(STAFF).status_code == 403

    # Main manager sees own gym staff only, cannot edit self or other gym's staff
    res = client_for(main_manager).get(f"{STAFF}?role=service_manager&is_active=true")
    assert [u["id"] for u in res.json()["results"]] == [service_manager.id]
    assert client_for(main_manager).get(f"{STAFF}/{other_sm.id}").status_code == 404
    assert client_for(main_manager).patch(f"{STAFF}/{main_manager.id}", {"name": "Hacked"}, format="json").status_code == 403
    assert client_for(main_manager).patch(f"{STAFF}/{other_sm.id}", {"name": "Hacked"}, format="json").status_code == 404

    # Owner cannot edit service_manager directly (403) and cannot see other org's staff (404)
    assert client_for(owner).patch(f"{STAFF}/{service_manager.id}", {"name": "X"}, format="json").status_code == 403
    assert client_for(owner).get(f"{STAFF}/{foreign_sm.id}").status_code == 404
    res_owner = client_for(owner).get(f"{STAFF}?gym={other_gym.id}")
    assert {u["id"] for u in res_owner.json()["results"]} == {other_sm.id, other_mm.id}


def test_nobody_sees_the_phone_number_of_a_superior(make_user, owner, main_manager, client_for):
    """Decided with the client (Dec 2026): a superior's number is never sent to someone below."""
    from apps.accounts.serializers import StaffSerializer
    from rest_framework.test import APIRequestFactory

    cashier = make_user(User.Role.SERVICE_MANAGER, phone="690000044", gyms=list(main_manager.gyms.all()))
    request = APIRequestFactory().get("/")
    request.user = main_manager
    assert StaffSerializer(owner, context={"request": request}).data["phone"] is None
    assert StaffSerializer(cashier, context={"request": request}).data["phone"] == cashier.phone
    request.user = cashier
    assert StaffSerializer(main_manager, context={"request": request}).data["phone"] is None
    # The owner sees every number, and everyone sees their own.
    request.user = owner
    assert StaffSerializer(main_manager, context={"request": request}).data["phone"] == main_manager.phone
    request.user = main_manager
    assert StaffSerializer(main_manager, context={"request": request}).data["phone"] == main_manager.phone
    # And in the real list, the main manager never gets the owner's number.
    listed = client_for(main_manager).get("/api/v1/staff").json()["results"]
    assert owner.phone not in {row["phone"] for row in listed}
