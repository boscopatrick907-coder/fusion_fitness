"""
Coach accounts (decided with the client, Dec 2026): their disciplines' members
and the door, never money.
"""
from datetime import timedelta

import pytest

from apps.accounts.models import User
from apps.catalog.models import Plan, Service, UserService
from apps.members.models import Member
from apps.subscriptions.models import Subscription, today


@pytest.fixture
def judo(gym):
    return Service.objects.create(gym=gym, name="Judo", type=Service.ServiceType.SUBSCRIPTION)


@pytest.fixture
def coach(make_user, gym, judo):
    user = make_user(User.Role.COACH, phone="690800001", gyms=[gym])
    UserService.objects.create(user=user, service=judo)
    return user


@pytest.fixture
def cc(client_for, coach):
    return client_for(coach)


@pytest.fixture
def members(gym, main_manager, judo, subscription_service, plan):
    judo_plan = Plan.objects.create(service=judo, name="Monthly", duration_days=30, price=12000)
    student = Member.objects.create(gym=gym, name="Student", phone="690800010", created_by=main_manager)
    lifter = Member.objects.create(gym=gym, name="Lifter", phone="690800011", created_by=main_manager)
    start = today() - timedelta(days=2)
    Subscription.objects.create(gym=gym, member=student, service=judo, plan=judo_plan, start_date=start,
                                end_date=today() + timedelta(days=20), created_by=main_manager)
    Subscription.objects.create(gym=gym, member=lifter, service=subscription_service, plan=plan,
                                start_date=start, end_date=today() + timedelta(days=20), created_by=main_manager)
    return {"student": student, "lifter": lifter}


def test_coach_sees_only_their_disciplines_members(cc, members):
    names = [m["name"] for m in cc.get("/api/v1/members").json()["results"]]
    assert names == ["Student"]
    assert cc.get(f"/api/v1/members/{members['lifter'].id}").status_code == 404


def test_coach_sees_their_disciplines_subscriptions_only(cc, members, judo):
    subs = cc.get("/api/v1/subscriptions").json()["results"]
    assert {s["service"] for s in subs} == {judo.id}


def test_coach_can_check_members_in(cc, members, judo):
    res = cc.post("/api/v1/checkins", {"member": members["student"].id, "service": judo.id}, format="json")
    assert res.status_code in (200, 201) and res.json()["result"] == "accepted"
    assert cc.get(f"/api/v1/checkins/active-members?service={judo.id}").status_code == 200


def test_coach_cannot_use_another_door(cc, members, subscription_service):
    res = cc.post("/api/v1/checkins", {"member": members["lifter"].id, "service": subscription_service.id},
                  format="json")
    assert res.status_code == 403


@pytest.mark.parametrize("method,url", [
    ("get", "/api/v1/payments"),
    ("get", "/api/v1/reports/dashboard"),
    ("get", "/api/v1/daily-sales"),
    ("post", "/api/v1/payments/sessions"),
    ("post", "/api/v1/subscriptions"),
    ("post", "/api/v1/members"),
])
def test_coach_never_touches_money_or_registrations(cc, members, method, url):
    res = getattr(cc, method)(url, {}, format="json") if method == "post" else cc.get(url)
    assert res.status_code == 403, url


def test_main_manager_creates_a_coach_with_disciplines(client_for, main_manager, gym, judo):
    c = client_for(main_manager)
    res = c.post("/api/v1/staff", {"name": "Coach Ebogo", "phone": "690800020", "pin": "4821", "role": "coach",
                                   "gyms": [gym.id], "services": [judo.id]}, format="json")
    assert res.status_code == 201 and res.json()["role"] == "coach"


def test_coach_needs_a_discipline_and_not_the_cafeteria(client_for, main_manager, gym, daily_sales_service):
    c = client_for(main_manager)
    base = {"name": "Coach", "phone": "690800021", "pin": "4821", "role": "coach", "gyms": [gym.id]}
    assert c.post("/api/v1/staff", base, format="json").status_code == 400
    res = c.post("/api/v1/staff", {**base, "services": [daily_sales_service.id]}, format="json")
    assert res.status_code == 400


def test_owner_cannot_create_a_coach(client_for, owner, gym, judo):
    res = client_for(owner).post("/api/v1/staff", {"name": "C", "phone": "690800022", "pin": "4821",
                                                    "role": "coach", "gyms": [gym.id], "services": [judo.id]},
                                 format="json")
    assert res.status_code == 403


def test_coach_sees_combo_members_of_their_discipline(cc, gym, main_manager, judo, members):
    combo = Service.objects.create(gym=gym, name="Judo + Muscu", type=Service.ServiceType.SUBSCRIPTION)
    combo.includes.set([judo])
    combo_plan = Plan.objects.create(service=combo, name="Monthly", duration_days=30, price=20000)
    both = Member.objects.create(gym=gym, name="Both", phone="690800012", created_by=main_manager)
    Subscription.objects.create(gym=gym, member=both, service=combo, plan=combo_plan,
                                start_date=today(), end_date=today() + timedelta(days=30), created_by=main_manager)
    names = sorted(m["name"] for m in cc.get("/api/v1/members").json()["results"])
    assert names == ["Both", "Student"]


# Changing an account's type: a judo coach created as "service manager" by mistake.
@pytest.fixture
def wrong_type(make_user, gym, judo):
    user = make_user(User.Role.SERVICE_MANAGER, phone="690800050", gyms=[gym])
    UserService.objects.create(user=user, service=judo)
    return user


def test_main_manager_turns_a_service_manager_into_a_coach(client_for, main_manager, wrong_type, judo):
    from apps.accounts.models import AuthToken
    from apps.audit.models import AuditLog

    AuthToken.issue(wrong_type)
    res = client_for(main_manager).patch(f"/api/v1/staff/{wrong_type.id}", {"role": "coach"}, format="json")
    assert res.status_code == 200 and res.json()["role"] == "coach"
    wrong_type.refresh_from_db()
    assert wrong_type.role == User.Role.COACH
    assert list(wrong_type.service_assignments.values_list("service_id", flat=True)) == [judo.id]
    assert not AuthToken.objects.filter(user=wrong_type).exists()  # signs in again with the new screens
    log = AuditLog.objects.filter(model="accounts.User", object_id=str(wrong_type.id)).latest("id")
    assert (log.before["role"], log.after["role"]) == ("service_manager", "coach")


def test_becoming_a_coach_refuses_the_cafeteria(client_for, main_manager, gym, daily_sales_service, make_user):
    user = make_user(User.Role.SERVICE_MANAGER, phone="690800051", gyms=[gym])
    UserService.objects.create(user=user, service=daily_sales_service)
    res = client_for(main_manager).patch(f"/api/v1/staff/{user.id}", {"role": "coach"}, format="json")
    assert res.status_code == 400
    user.refresh_from_db()
    assert user.role == User.Role.SERVICE_MANAGER  # nothing changed


def test_coach_can_go_back_to_service_manager(client_for, main_manager, coach):
    res = client_for(main_manager).patch(f"/api/v1/staff/{coach.id}", {"role": "service_manager"}, format="json")
    assert res.status_code == 200 and res.json()["role"] == "service_manager"


@pytest.mark.parametrize("role", ["main_manager", "owner"])
def test_no_promotion_through_a_type_change(client_for, main_manager, wrong_type, role):
    res = client_for(main_manager).patch(f"/api/v1/staff/{wrong_type.id}", {"role": role}, format="json")
    assert res.status_code == 403
    wrong_type.refresh_from_db()
    assert wrong_type.role == User.Role.SERVICE_MANAGER


def test_owner_cannot_change_the_main_managers_type(client_for, owner, main_manager):
    res = client_for(owner).patch(f"/api/v1/staff/{main_manager.id}", {"role": "coach"}, format="json")
    assert res.status_code == 403


def test_service_manager_cannot_change_types(client_for, service_manager, wrong_type):
    res = client_for(service_manager).patch(f"/api/v1/staff/{wrong_type.id}", {"role": "coach"}, format="json")
    assert res.status_code in (403, 404)
