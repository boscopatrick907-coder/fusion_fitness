"""
"Relances": who appears in each group, follow-up records, who may do what,
and the WhatsApp message templates.
"""
from datetime import timedelta

import pytest

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.core.models import ProtectedRecordError
from apps.members.models import Member
from apps.subscriptions.models import FollowUp, Subscription, today

URL = "/api/v1/follow-ups"


def make_member(gym, by, name, phone):
    return Member.objects.create(gym=gym, name=name, phone=phone, created_by=by)


def make_sub(member, plan, end, status="active"):
    return Subscription.objects.create(
        gym=member.gym, member=member, service=plan.service, plan=plan,
        start_date=end - timedelta(days=plan.duration_days), end_date=end,
        status=status, created_by=member.created_by,
    )


@pytest.fixture
def judo(gym):
    service = Service.objects.create(gym=gym, name="Judo", type=Service.ServiceType.SUBSCRIPTION)
    return Plan.objects.create(service=service, name="Mensuel", duration_days=30, price=10000)


@pytest.fixture
def subs(gym, main_manager, plan):
    """One subscription per situation, on the weight room."""
    now = today()
    rows = {}
    for key, days, phone in [
        ("ends_today", 0, "690200001"),
        ("ends_in_7", 7, "690200002"),
        ("ends_in_8", 8, "690200003"),   # not yet "ending"
        ("ended_1", -1, "690200004"),
        ("ended_30", -30, "690200005"),
        ("ended_31", -31, "690200006"),  # lapsed
        ("ended_365", -365, "690200007"),
        ("ended_366", -366, "690200008"),  # too old: nobody chases it
    ]:
        member = make_member(gym, main_manager, f"Member {key}", phone)
        rows[key] = make_sub(member, plan, now + timedelta(days=days))
    return rows


def ids(res):
    assert res.status_code == 200, res.json()
    return [row["subscription"] for row in res.json()["results"]]


def test_groups_use_yaounde_dates_and_their_windows(client_for, main_manager, subs):
    c = client_for(main_manager)
    assert set(ids(c.get(URL, {"group": "ending"}))) == {subs["ends_today"].id, subs["ends_in_7"].id}
    assert set(ids(c.get(URL, {"group": "ended"}))) == {subs["ended_1"].id, subs["ended_30"].id}
    assert set(ids(c.get(URL, {"group": "lapsed"}))) == {subs["ended_31"].id, subs["ended_365"].id}
    # No group given = ending.
    assert set(ids(c.get(URL))) == {subs["ends_today"].id, subs["ends_in_7"].id}


def test_row_has_what_the_whatsapp_message_needs(client_for, main_manager, subs):
    row = client_for(main_manager).get(URL, {"group": "ended"}).json()["results"][0]
    assert row["member_phone"].startswith("+237")
    assert row["service_name"] == "Weight Room" and row["plan_name"] == "Monthly"
    assert row["days_left"] == -1 and row["last_follow_up_at"] is None


def test_cancelled_and_frozen_subscriptions_are_not_chased(client_for, main_manager, gym, plan):
    a = make_sub(make_member(gym, main_manager, "A", "690200011"), plan, today() - timedelta(days=3), "cancelled")
    b = make_sub(make_member(gym, main_manager, "B", "690200012"), plan, today() - timedelta(days=3), "frozen")
    got = ids(client_for(main_manager).get(URL, {"group": "ended"}))
    assert a.id not in got and b.id not in got


def test_member_who_still_trains_elsewhere_is_not_chased(client_for, main_manager, gym, plan, judo):
    member = make_member(gym, main_manager, "Switched", "690200021")
    old = make_sub(member, plan, today() - timedelta(days=5))
    make_sub(member, judo, today() + timedelta(days=20))  # still comes for judo
    assert old.id not in ids(client_for(main_manager).get(URL, {"group": "ended"}))


def test_record_follow_up_marks_the_row_and_is_audited(client_for, service_manager, subscription_service, subs):
    UserService.objects.create(user=service_manager, service=subscription_service)
    c = client_for(service_manager)
    sub = subs["ended_1"]
    res = c.post(URL, {"subscription": sub.id}, format="json")
    assert res.status_code == 201, res.json()
    assert res.json()["channel"] == "whatsapp" and res.json()["sent_by_name"] == service_manager.name
    assert AuditLog.objects.filter(model="subscriptions.FollowUp", object_id=str(res.json()["id"])).exists()

    rows = c.get(URL, {"group": "ended"}).json()["results"]
    row = next(r for r in rows if r["subscription"] == sub.id)
    assert row["last_follow_up_by"] == service_manager.name and row["last_follow_up_at"]
    # Not-yet-contacted members come first.
    assert rows[-1]["subscription"] == sub.id


def test_double_tap_records_once(client_for, main_manager, subs):
    c = client_for(main_manager)
    first = c.post(URL, {"subscription": subs["ends_today"].id}, format="json")
    again = c.post(URL, {"subscription": subs["ends_today"].id}, format="json")
    assert first.status_code == 201 and again.status_code == 200
    assert again.json()["id"] == first.json()["id"]
    assert FollowUp.objects.count() == 1


def test_a_renewal_makes_the_member_to_contact_again(client_for, main_manager, subs):
    c = client_for(main_manager)
    sub = subs["ends_in_7"]
    c.post(URL, {"subscription": sub.id}, format="json")
    # Renewed, and its new end date comes near again later.
    sub.end_date = today() + timedelta(days=3)
    sub.save(update_fields=["end_date"])
    row = next(r for r in c.get(URL).json()["results"] if r["subscription"] == sub.id)
    assert row["last_follow_up_at"] is None


def test_counts(client_for, main_manager, subs):
    c = client_for(main_manager)
    c.post(URL, {"subscription": subs["ended_1"].id}, format="json")
    res = c.get(f"{URL}/counts")
    assert res.status_code == 200
    assert res.json() == {
        "ending": {"total": 2, "to_contact": 2},
        "ended": {"total": 2, "to_contact": 1},
        "lapsed": {"total": 2, "to_contact": 2},
    }


def test_follow_ups_are_never_deleted(main_manager, subs):
    sub = subs["ended_1"]
    follow_up = FollowUp.objects.create(
        gym=sub.gym, member=sub.member, subscription=sub, end_date=sub.end_date, sent_by=main_manager
    )
    with pytest.raises(ProtectedRecordError):
        follow_up.delete()


# --- Permissions ----------------------------------------------------------------


def test_service_manager_sees_only_their_services(client_for, service_manager, gym, main_manager, plan, judo):
    UserService.objects.create(user=service_manager, service=judo.service)
    mine = make_sub(make_member(gym, main_manager, "Judoka", "690200031"), judo, today() + timedelta(days=2))
    other = make_sub(make_member(gym, main_manager, "Lifter", "690200032"), plan, today() + timedelta(days=2))
    c = client_for(service_manager)
    assert ids(c.get(URL)) == [mine.id]
    assert c.post(URL, {"subscription": other.id}, format="json").status_code == 404


def test_cashier_sees_nothing_and_cannot_record(client_for, sales_manager, subs):
    c = client_for(sales_manager)
    assert ids(c.get(URL)) == []
    assert c.post(URL, {"subscription": subs["ends_today"].id}, format="json").status_code == 403


def test_owner_reads_but_cannot_record(client_for, owner, subs):
    c = client_for(owner)
    assert subs["ends_today"].id in ids(c.get(URL))
    assert c.post(URL, {"subscription": subs["ends_today"].id}, format="json").status_code == 403


def test_coach_has_no_access(client_for, make_user, gym, judo):
    coach = make_user(User.Role.COACH, phone="690000077", gyms=[gym])
    UserService.objects.create(user=coach, service=judo.service)
    c = client_for(coach)
    assert c.get(URL).status_code == 403
    assert c.get(f"{URL}/counts").status_code == 403


def test_other_gym_is_invisible(client_for, make_user, other_gym, subs):
    manager_elsewhere = make_user(User.Role.MAIN_MANAGER, phone="690000088", gyms=[other_gym])
    c = client_for(manager_elsewhere)
    assert ids(c.get(URL)) == []
    assert c.post(URL, {"subscription": subs["ends_today"].id}, format="json").status_code == 404


def test_anonymous_is_refused(db, api):
    assert api.get(URL).status_code == 401


# --- Message templates ------------------------------------------------------------


def test_main_manager_writes_the_messages(client_for, main_manager, service_manager, gym):
    res = client_for(main_manager).patch(
        f"{URL}/templates", {"ending": "  Bonjour {prenom}, votre {service} finit le {date}.  "}, format="json"
    )
    assert res.status_code == 200, res.json()
    assert res.json()["ending"] == "Bonjour {prenom}, votre {service} finit le {date}."
    assert res.json()["ended"] == ""
    gym.refresh_from_db()
    assert gym.followup_message_ending.startswith("Bonjour")
    assert AuditLog.objects.filter(model="organizations.Gym", object_id=str(gym.id), action="update").exists()
    # The team reads it.
    assert client_for(service_manager).get(f"{URL}/templates").json()["ending"].startswith("Bonjour")


@pytest.mark.parametrize("role", ["owner", "service_manager", "sales_manager"])
def test_only_main_manager_changes_messages(request, client_for, role):
    user = request.getfixturevalue(role)
    res = client_for(user).patch(f"{URL}/templates", {"ending": "x"}, format="json")
    assert res.status_code == 403


def test_message_length_is_limited(client_for, main_manager):
    res = client_for(main_manager).patch(f"{URL}/templates", {"ended": "x" * 1001}, format="json")
    assert res.status_code == 400
