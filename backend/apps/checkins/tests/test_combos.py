"""
Combo services: "Muscu + Fitness" opens both the musculation and the fitness door.
"""
from datetime import timedelta

import pytest

from apps.catalog.models import Plan, Service
from apps.checkins.models import CheckIn
from apps.members.models import Member
from apps.subscriptions.models import Subscription, today


@pytest.fixture
def rooms(gym):
    muscu = Service.objects.create(gym=gym, name="Musculation", type=Service.ServiceType.SUBSCRIPTION)
    fitness = Service.objects.create(gym=gym, name="Fitness", type=Service.ServiceType.SUBSCRIPTION)
    judo = Service.objects.create(gym=gym, name="Judo", type=Service.ServiceType.SUBSCRIPTION)
    combo = Service.objects.create(gym=gym, name="Muscu + Fitness", type=Service.ServiceType.SUBSCRIPTION)
    combo.includes.set([muscu, fitness])
    plan = Plan.objects.create(service=combo, name="Monthly", duration_days=30, price=25000)
    return {"muscu": muscu, "fitness": fitness, "judo": judo, "combo": combo, "plan": plan}


@pytest.fixture
def mm(client_for, main_manager):
    return client_for(main_manager)


@pytest.fixture
def awa(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa", phone="690700001", created_by=main_manager)


def subscribe(gym, member, service, plan, end_offset=20, status=Subscription.Status.ACTIVE, user=None):
    start = today() - timedelta(days=5)
    return Subscription.objects.create(gym=gym, member=member, service=service, plan=plan, start_date=start,
                                       end_date=today() + timedelta(days=end_offset), status=status,
                                       created_by=user)


def checkin(c, member, service):
    return c.post("/api/v1/checkins", {"member": member.id, "service": service.id}, format="json")


def test_combo_opens_each_door_it_includes(mm, gym, awa, rooms, main_manager):
    subscribe(gym, awa, rooms["combo"], rooms["plan"], user=main_manager)
    for door in ("muscu", "fitness"):
        res = checkin(mm, awa, rooms[door])
        assert res.json()["result"] == "accepted", door


def test_combo_does_not_open_other_doors(mm, gym, awa, rooms, main_manager):
    subscribe(gym, awa, rooms["combo"], rooms["plan"], user=main_manager)
    res = checkin(mm, awa, rooms["judo"]).json()
    assert res["result"] == "rejected" and res["reason"] == "no_subscription"


def test_expired_combo_is_refused_with_the_reason(mm, gym, awa, rooms, main_manager):
    subscribe(gym, awa, rooms["combo"], rooms["plan"], end_offset=-1, user=main_manager)
    res = checkin(mm, awa, rooms["muscu"]).json()
    assert res["result"] == "rejected" and res["reason"] == "expired"


def test_a_valid_subscription_wins_over_an_expired_one(mm, gym, awa, rooms, main_manager):
    muscu_plan = Plan.objects.create(service=rooms["muscu"], name="Monthly", duration_days=30, price=15000)
    subscribe(gym, awa, rooms["muscu"], muscu_plan, end_offset=-3, user=main_manager)  # own: expired
    subscribe(gym, awa, rooms["combo"], rooms["plan"], end_offset=10, user=main_manager)  # combo: valid
    assert checkin(mm, awa, rooms["muscu"]).json()["result"] == "accepted"


def test_offline_list_includes_combo_members_once(mm, gym, awa, rooms, main_manager):
    muscu_plan = Plan.objects.create(service=rooms["muscu"], name="Monthly", duration_days=30, price=15000)
    subscribe(gym, awa, rooms["muscu"], muscu_plan, end_offset=3, user=main_manager)
    combo_sub = subscribe(gym, awa, rooms["combo"], rooms["plan"], end_offset=25, user=main_manager)
    members = mm.get(f"/api/v1/checkins/active-members?service={rooms['muscu'].id}").json()["members"]
    assert len(members) == 1
    assert members[0]["subscription"] == combo_sub.id  # the one that lets her in longest


def test_combo_rules_are_validated(mm, gym, rooms, daily_sales_service):
    url = "/api/v1/services"
    itself = mm.patch(f"{url}/{rooms['combo'].id}", {"includes": [rooms["combo"].id]}, format="json")
    assert itself.status_code == 400
    cafe = mm.post(url, {"name": "Bad", "type": "subscription", "includes": [daily_sales_service.id]}, format="json")
    assert cafe.status_code == 400
    nested = mm.post(url, {"name": "Mega", "type": "subscription", "includes": [rooms["combo"].id]}, format="json")
    assert nested.status_code == 400
    ok = mm.post(url, {"name": "Judo + Muscu", "type": "subscription",
                       "includes": [rooms["judo"].id, rooms["muscu"].id]}, format="json")
    assert ok.status_code == 201 and sorted(ok.json()["includes"]) == sorted([rooms["judo"].id, rooms["muscu"].id])


def test_checkin_records_the_combo_subscription(mm, gym, awa, rooms, main_manager):
    sub = subscribe(gym, awa, rooms["combo"], rooms["plan"], user=main_manager)
    checkin(mm, awa, rooms["fitness"])
    stored = CheckIn.objects.get(member=awa, service=rooms["fitness"])
    assert stored.subscription_id == sub.id
