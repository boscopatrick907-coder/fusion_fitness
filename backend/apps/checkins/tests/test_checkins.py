"""
Check-in: CLAUDE.md section 8 rule 5, section 10 (sync tests) and section 11.
"""
import uuid
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

import pytest
from django.db import IntegrityError, transaction
from django.utils import timezone

from apps.accounts.models import User
from apps.catalog.models import Plan, Service, UserService
from apps.checkins.models import CheckIn
from apps.checkins.serializers import MAX_BATCH
from apps.core.models import ProtectedRecordError
from apps.members.models import Member
from apps.subscriptions.models import Subscription, today

URL = "/api/v1/checkins"
SYNC = "/api/v1/checkins/sync"
ACTIVE = "/api/v1/checkins/active-members"
DOUALA = ZoneInfo("Africa/Douala")


@pytest.fixture(autouse=True)
def _two_pm_in_yaounde(monkeypatch):
    """
    Freeze "now" at 14:00 today in Yaoundé, so tests that use morning times
    or two days in a row give the same result whatever time they run (CI too).
    today(), the services and the token checks all read timezone.now().
    """
    real = timezone.localtime(timezone.now(), DOUALA).date()
    frozen = datetime.combine(real, time(14, 0), tzinfo=DOUALA)
    monkeypatch.setattr(timezone, "now", lambda: frozen)


@pytest.fixture
def service(plan):
    return plan.service


@pytest.fixture
def member(gym, main_manager):
    return Member.objects.create(gym=gym, name="Awa", phone="690300001", created_by=main_manager)


def subscribe(member, plan, *, end, start=None, status="active"):
    return Subscription.objects.create(
        gym=member.gym, member=member, service=plan.service, plan=plan,
        start_date=start or end - timedelta(days=30), end_date=end, status=status,
        created_by=member.created_by,
    )


@pytest.fixture
def valid_member(member, plan):
    subscribe(member, plan, end=today() + timedelta(days=20))
    return member


def check_in(client, member, service, **extra):
    return client.post(URL, {"service": service.id, "member": member.id, **extra}, format="json")


def at(day, hour, minute=0):
    """A moment in Yaoundé time, as the phone would send it."""
    return datetime.combine(day, time(hour, minute), tzinfo=DOUALA).isoformat()


def item(member, service, checked_at, key=None):
    return {"client_uuid": str(key or uuid.uuid4()), "member": member.id, "service": service.id,
            "checked_at": checked_at}


# --- Online check-in (rule 5) -----------------------------------------------------

def test_valid_member_is_accepted(client_for, main_manager, valid_member, service):
    res = check_in(client_for(main_manager), valid_member, service)
    assert res.status_code == 201, res.json()
    body = res.json()
    assert body["outcome"] == "created" and body["result"] == "accepted" and body["reason"] == ""
    assert body["checkin"]["day"] == today().isoformat()
    assert body["checkin"]["source"] == "online"


def test_check_in_by_scanned_qr_code(client_for, main_manager, valid_member, service):
    res = client_for(main_manager).post(
        URL, {"service": service.id, "qr_token": valid_member.qr_token}, format="json"
    )
    assert res.json()["result"] == "accepted"


def test_second_scan_same_day_returns_the_first(client_for, main_manager, valid_member, service):
    c = client_for(main_manager)
    first = check_in(c, valid_member, service).json()
    again = check_in(c, valid_member, service)
    assert again.status_code == 200
    assert again.json()["outcome"] == "repeat"
    assert again.json()["checkin"]["id"] == first["checkin"]["id"]
    assert CheckIn.objects.filter(result="accepted").count() == 1


@pytest.mark.parametrize(
    "setup, reason",
    [
        (None, "no_subscription"),
        ({"end": -1}, "expired"),
        ({"end": 10, "status": "frozen"}, "frozen"),
        ({"end": 10, "status": "cancelled"}, "no_subscription"),
        ({"end": 40, "start": 5}, "no_subscription"),  # starts in the future
    ],
)
def test_refusals_give_a_clear_reason_and_are_kept(client_for, main_manager, member, plan, setup, reason):
    if setup:
        start = today() + timedelta(days=setup["start"]) if "start" in setup else None
        subscribe(member, plan, end=today() + timedelta(days=setup["end"]), start=start,
                  status=setup.get("status", "active"))
    res = check_in(client_for(main_manager), member, plan.service)
    assert res.status_code == 201
    assert res.json()["result"] == "rejected" and res.json()["reason"] == reason
    assert CheckIn.objects.get().reason == reason  # stored, so the manager can see it


def test_last_day_of_subscription_is_still_valid(client_for, main_manager, member, plan):
    subscribe(member, plan, end=today())
    assert check_in(client_for(main_manager), member, plan.service).json()["result"] == "accepted"


def test_same_client_uuid_online_is_idempotent(client_for, main_manager, member, service):
    key = str(uuid.uuid4())
    c = client_for(main_manager)
    first = check_in(c, member, service, client_uuid=key).json()  # rejected: no subscription
    again = check_in(c, member, service, client_uuid=key).json()
    assert again["outcome"] == "duplicate" and again["checkin"]["id"] == first["checkin"]["id"]
    assert CheckIn.objects.count() == 1


# --- Who may work the door (section 5) ----------------------------------------------

def test_owner_and_sales_manager_cannot_check_in(client_for, owner, sales_manager, valid_member, service):
    assert check_in(client_for(owner), valid_member, service).status_code == 403
    assert check_in(client_for(sales_manager), valid_member, service).status_code == 403


def test_service_manager_only_at_their_own_door(client_for, make_user, gym, valid_member, service):
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    boxer_manager = make_user(User.Role.SERVICE_MANAGER, phone="690000044", gyms=[gym])
    UserService.objects.create(user=boxer_manager, service=boxing)
    res = check_in(client_for(boxer_manager), valid_member, service)
    assert res.status_code == 403 and res.json()["code"] == "not_your_service"
    UserService.objects.create(user=boxer_manager, service=service)
    assert check_in(client_for(boxer_manager), valid_member, service).json()["result"] == "accepted"


def test_member_of_another_gym_is_unknown(client_for, main_manager, other_gym, service):
    stranger = Member.objects.create(gym=other_gym, name="Elsewhere", phone="690300009")
    res = check_in(client_for(main_manager), stranger, service)
    assert res.status_code == 404 and res.json()["code"] == "unknown_member"


def test_login_required(api, db):
    assert api.post(URL, {}, format="json").status_code == 401


# --- Offline sync (section 10: duplicates, out-of-order, expired while offline) ----

def test_sync_accepts_a_batch_and_answers_each_item(client_for, main_manager, valid_member, service):
    yesterday = today() - timedelta(days=1)
    items = [item(valid_member, service, at(yesterday, 7)), item(valid_member, service, at(today(), 7))]
    res = client_for(main_manager).post(SYNC, {"items": items}, format="json")
    assert res.status_code == 200
    results = res.json()["results"]
    assert [r["client_uuid"] for r in results] == [i["client_uuid"] for i in items]  # same order
    assert [r["outcome"] for r in results] == ["created", "created"]
    assert all(r["result"] == "accepted" for r in results)
    assert set(CheckIn.objects.values_list("source", flat=True)) == {"offline"}


# Several visits on one day use yesterday: later hours today could still be in the future.
YESTERDAY = lambda: today() - timedelta(days=1)  # noqa: E731


def test_resending_the_same_batch_creates_nothing(client_for, main_manager, valid_member, service):
    items = [item(valid_member, service, at(YESTERDAY(), 6)), item(valid_member, service, at(YESTERDAY(), 9))]
    c = client_for(main_manager)
    c.post(SYNC, {"items": items}, format="json")
    before = CheckIn.objects.count()
    again = c.post(SYNC, {"items": items}, format="json").json()["results"]
    # The first visit was stored (duplicate now); the second was a same-day repeat,
    # never stored, so it answers "repeat" again: same answer, nothing new saved.
    assert [r["outcome"] for r in again] == ["duplicate", "repeat"]
    assert again[1]["checkin"] == again[0]["checkin"]
    assert CheckIn.objects.count() == before


def test_out_of_order_batch_keeps_the_earliest_visit(client_for, main_manager, valid_member, service):
    late, early = item(valid_member, service, at(YESTERDAY(), 18)), item(valid_member, service, at(YESTERDAY(), 6))
    res = client_for(main_manager).post(SYNC, {"items": [late, early]}, format="json").json()["results"]
    by_key = {r["client_uuid"]: r for r in res}
    assert by_key[early["client_uuid"]]["outcome"] == "created"
    assert by_key[late["client_uuid"]]["outcome"] == "repeat"
    accepted = CheckIn.objects.get(result="accepted")
    assert timezone.localtime(accepted.checked_at).hour == 6


def test_out_of_order_across_two_batches(client_for, main_manager, valid_member, service):
    c = client_for(main_manager)
    c.post(SYNC, {"items": [item(valid_member, service, at(YESTERDAY(), 18))]}, format="json")
    second = c.post(SYNC, {"items": [item(valid_member, service, at(YESTERDAY(), 6))]}, format="json").json()
    assert second["results"][0]["outcome"] == "repeat"  # one visit per day, whichever arrives first
    assert CheckIn.objects.filter(result="accepted").count() == 1


def test_expired_while_offline_is_judged_on_the_visit_day(client_for, main_manager, member, plan):
    """Trained yesterday on the last valid day, synced today after expiry: still accepted."""
    yesterday = today() - timedelta(days=1)
    subscribe(member, plan, end=yesterday)
    items = [item(member, plan.service, at(yesterday, 19)), item(member, plan.service, at(today(), 7))]
    res = client_for(main_manager).post(SYNC, {"items": items}, format="json").json()["results"]
    assert (res[0]["result"], res[0]["reason"]) == ("accepted", "")
    assert (res[1]["result"], res[1]["reason"]) == ("rejected", "expired")


def test_renewed_while_offline(client_for, main_manager, member, plan):
    """Door said expired offline; the member renewed before the sync: the visit day still decides."""
    sub = subscribe(member, plan, end=today() - timedelta(days=3))
    visit = item(member, plan.service, at(today(), 7))
    Subscription.objects.filter(pk=sub.pk).update(end_date=today() + timedelta(days=27))
    res = client_for(main_manager).post(SYNC, {"items": [visit]}, format="json").json()["results"]
    assert res[0]["result"] == "accepted"


def test_day_boundary_uses_yaounde_time(client_for, main_manager, valid_member, service):
    """23:30 and 00:30 in Yaoundé are two different days, even though both are the same UTC date."""
    yesterday = today() - timedelta(days=1)
    items = [item(valid_member, service, at(yesterday, 23, 30)), item(valid_member, service, at(today(), 0, 30))]
    res = client_for(main_manager).post(SYNC, {"items": items}, format="json").json()["results"]
    assert [r["outcome"] for r in res] == ["created", "created"]
    assert sorted(CheckIn.objects.values_list("day", flat=True)) == [yesterday, today()]


@pytest.mark.parametrize("shift", [timedelta(hours=2), -timedelta(days=31)])
def test_wrong_device_clock_is_kept_as_invalid_time(client_for, main_manager, valid_member, service, shift):
    when = (timezone.now() + shift).isoformat()
    res = client_for(main_manager).post(SYNC, {"items": [item(valid_member, service, when)]}, format="json")
    r = res.json()["results"][0]
    assert (r["outcome"], r["result"], r["reason"]) == ("created", "rejected", "invalid_time")


def test_unknown_member_or_foreign_service_is_reported_not_stored(client_for, main_manager, valid_member, service, gym):
    ghost = {**item(valid_member, service, at(today(), 7)), "member": 999999}
    cafeteria = Service.objects.create(gym=gym, name="Cafeteria", type="daily_sales")
    not_a_door = item(valid_member, cafeteria, at(today(), 8))
    good = item(valid_member, service, at(today(), 9))
    res = client_for(main_manager).post(SYNC, {"items": [ghost, not_a_door, good]}, format="json").json()
    assert [(r["outcome"], r["reason"]) for r in res["results"]] == [
        ("invalid", "unknown_member"), ("invalid", "not_your_service"), ("created", ""),
    ]
    assert CheckIn.objects.count() == 1


def test_batch_too_big_is_refused(client_for, main_manager, valid_member, service):
    items = [item(valid_member, service, at(today(), 7)) for _ in range(MAX_BATCH + 1)]
    assert client_for(main_manager).post(SYNC, {"items": items}, format="json").status_code == 400


def test_sync_needs_door_rights(client_for, owner, valid_member, service):
    res = client_for(owner).post(SYNC, {"items": [item(valid_member, service, at(today(), 7))]}, format="json")
    assert res.status_code == 403


def test_next_day_counts_again(client_for, main_manager, valid_member, service):
    yesterday = today() - timedelta(days=1)
    items = [item(valid_member, service, at(yesterday, 8)), item(valid_member, service, at(today(), 8))]
    client_for(main_manager).post(SYNC, {"items": items}, format="json")
    assert CheckIn.objects.filter(result="accepted").count() == 2


# --- The offline list (section 11) -------------------------------------------------

def test_active_members_list_for_the_offline_door(client_for, main_manager, gym, plan, member):
    def person(name, phone, **sub):
        m = Member.objects.create(gym=gym, name=name, phone=phone, created_by=member.created_by)
        subscribe(m, plan, **sub)
        return m

    subscribe(member, plan, end=today() + timedelta(days=10))
    person("Frozen", "690300011", end=today() + timedelta(days=10), status="frozen")
    person("Lapsed", "690300012", end=today() - timedelta(days=30))
    person("Long gone", "690300013", end=today() - timedelta(days=200))
    person("Cancelled", "690300014", end=today() + timedelta(days=10), status="cancelled")
    boxing = Service.objects.create(gym=gym, name="Boxing", type="subscription")
    person("Boxer", "690300015", end=today() + timedelta(days=10)).subscriptions.update(service=boxing)

    res = client_for(main_manager).get(f"{ACTIVE}?service={plan.service_id}")
    assert res.status_code == 200
    body = res.json()
    assert body["today"] == today().isoformat()
    rows = {r["name"]: r for r in body["members"]}
    assert set(rows) == {"Awa", "Frozen", "Lapsed"}
    assert rows["Awa"]["qr_token"] == member.qr_token
    assert rows["Frozen"]["status"] == "frozen"
    assert rows["Lapsed"]["end_date"] == (today() - timedelta(days=30)).isoformat()


def test_active_members_needs_a_service_you_work(client_for, main_manager, make_user, gym, service):
    assert client_for(main_manager).get(ACTIVE).status_code == 400
    assert client_for(main_manager).get(f"{ACTIVE}?service=abc").status_code == 400
    other = make_user(User.Role.SERVICE_MANAGER, phone="690000045", gyms=[gym])
    UserService.objects.create(user=other, service=Service.objects.create(gym=gym, name="Judo", type="subscription"))
    assert client_for(other).get(f"{ACTIVE}?service={service.id}").status_code == 403


# --- History, scoping and safety --------------------------------------------------

def test_history_filters_and_scoping(client_for, main_manager, make_user, other_gym, valid_member, member, service):
    c = client_for(main_manager)
    check_in(c, valid_member, service)
    rows = c.get(f"{URL}?day={today().isoformat()}&result=accepted").json()["results"]
    assert len(rows) == 1 and rows[0]["member_name"] == "Awa"
    assert c.get(f"{URL}?day=yesterday").status_code == 400
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000046", gyms=[other_gym])
    assert client_for(stranger).get(URL).json()["results"] == []


def test_checkins_are_never_deleted(client_for, main_manager, valid_member, service):
    check_in(client_for(main_manager), valid_member, service)
    with pytest.raises(ProtectedRecordError):
        CheckIn.objects.get().delete()
    with pytest.raises(ProtectedRecordError):
        CheckIn.objects.all().delete()


def test_database_refuses_two_accepted_the_same_day(client_for, main_manager, valid_member, service):
    check_in(client_for(main_manager), valid_member, service)
    first = CheckIn.objects.get()
    with pytest.raises(IntegrityError), transaction.atomic():
        CheckIn.objects.create(
            gym=first.gym, member=first.member, service=first.service, checked_by=first.checked_by,
            client_uuid=uuid.uuid4(), checked_at=first.checked_at, day=first.day, synced_at=first.synced_at,
            source="offline", result="accepted",
        )


def test_database_refuses_a_refusal_without_reason(client_for, main_manager, valid_member, service):
    check_in(client_for(main_manager), valid_member, service)
    with pytest.raises(IntegrityError), transaction.atomic():
        CheckIn.objects.update(result="rejected", reason="")


def test_sync_keeps_whether_the_phone_was_online(client_for, main_manager, valid_member, service):
    """The app queues every scan; it tells the server if the phone was online at the time."""
    online = {**item(valid_member, service, at(YESTERDAY(), 7)), "source": "online"}
    offline = item(valid_member, service, at(today(), 7))  # no source: an older app, counted as offline
    client_for(main_manager).post(SYNC, {"items": [online, offline]}, format="json")
    assert sorted(CheckIn.objects.values_list("source", flat=True)) == ["offline", "online"]
    bad = {**item(valid_member, service, at(today(), 8)), "source": "satellite"}
    assert client_for(main_manager).post(SYNC, {"items": [bad]}, format="json").status_code == 400
