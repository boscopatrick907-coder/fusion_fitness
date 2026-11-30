import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Service, UserService
from apps.members.models import Member
from apps.organizations.models import Gym

MEMBERS = "/api/v1/members"


@pytest.fixture
def sub_service(gym):
    return Service.objects.create(gym=gym, name="Weight Room", type=Service.ServiceType.SUBSCRIPTION)


@pytest.fixture
def sales_service(gym):
    return Service.objects.create(gym=gym, name="Cafeteria", type=Service.ServiceType.DAILY_SALES)


@pytest.fixture
def sub_manager(service_manager, sub_service):
    UserService.objects.create(user=service_manager, service=sub_service)
    return service_manager


@pytest.fixture
def sales_only_manager(make_user, gym, sales_service):
    user = make_user(User.Role.SERVICE_MANAGER, phone="690000004", gyms=[gym])
    UserService.objects.create(user=user, service=sales_service)
    return user


# --- Duplicate prevention & model constraints -------------------------------


def test_register_member_returns_201_then_200_for_duplicate_phone(client_for, main_manager, gym):
    client = client_for(main_manager)
    res1 = client.post(MEMBERS, {"name": "Alice", "phone": "690000100"}, format="json")
    assert res1.status_code == 201
    body1 = res1.json()
    assert body1["phone"] == "+237690000100"
    assert body1["gym"] == gym.id
    assert body1["qr_token"]
    assert body1["created_by"] == main_manager.id

    # Same phone formatted differently returns the existing member with 200 OK
    res2 = client.post(MEMBERS, {"name": "Alice Duplicate", "phone": "+237 690-000-100"}, format="json")
    assert res2.status_code == 200
    assert res2.json()["id"] == body1["id"]
    assert res2.json()["name"] == "Alice"
    assert Member.objects.count() == 1
    assert AuditLog.objects.filter(action="create", model="members.Member").count() == 1


def test_duplicate_phone_in_other_gym_of_same_org_returns_409_to_single_gym_manager(
    client_for, main_manager, other_gym
):
    Member.objects.create(gym=other_gym, name="Bob", phone="690000101")
    res = client_for(main_manager).post(MEMBERS, {"name": "Bob", "phone": "690000101"}, format="json")
    assert res.status_code == 409
    assert res.json()["code"] == "member_exists_in_other_gym"


def test_same_phone_allowed_across_different_organizations(org, other_org, gym):
    other_org_gym = Gym.objects.create(organization=other_org, name="Other")
    Member.objects.create(gym=gym, name="A", phone="690000102")
    Member.objects.create(gym=other_org_gym, name="B", phone="690000102")
    assert Member.objects.filter(phone="+237690000102").count() == 2


def test_db_unique_constraint_blocks_duplicate_member_phone(org, gym):
    Member.objects.create(gym=gym, name="A", phone="690000103")
    with pytest.raises(IntegrityError), transaction.atomic():
        Member.objects.bulk_create([Member(organization=org, gym=gym, name="B", phone="+237690000103", qr_token="t1")])


# --- Search, update, QR regeneration ---------------------------------------


def test_member_search_by_name_and_formatted_phone(client_for, main_manager, gym):
    m1 = Member.objects.create(gym=gym, name="Jean Dupont", phone="690112233")
    Member.objects.create(gym=gym, name="Marie Claire", phone="677445566")

    client = client_for(main_manager)
    assert [m["id"] for m in client.get(f"{MEMBERS}?search=dupont").json()["results"]] == [m1.id]
    assert [m["id"] for m in client.get(f"{MEMBERS}?search=690 11 22").json()["results"]] == [m1.id]


def test_update_member_and_regenerate_qr(client_for, sub_manager, gym):
    # Registered by this service manager, so they can see and edit it (step 3 rule:
    # service managers see their services' subscribers and members they registered).
    member = Member.objects.create(gym=gym, name="Paul", phone="690223344", created_by=sub_manager)
    old_qr = member.qr_token
    client = client_for(sub_manager)

    res = client.patch(f"{MEMBERS}/{member.id}", {"name": "Paul Biya Jr", "phone": "690 22 33 45"}, format="json")
    assert res.status_code == 200
    assert res.json()["name"] == "Paul Biya Jr"
    assert res.json()["phone"] == "+237690223345"

    res_qr = client.post(f"{MEMBERS}/{member.id}/regenerate-qr", format="json")
    assert res_qr.status_code == 200
    assert res_qr.json()["qr_token"] != old_qr
    assert AuditLog.objects.filter(action="update", model="members.Member", object_id=str(member.id)).count() == 2
    assert client.delete(f"{MEMBERS}/{member.id}").status_code == 405


def test_update_member_rejects_duplicate_phone(client_for, main_manager, gym):
    m1 = Member.objects.create(gym=gym, name="One", phone="690333001")
    m2 = Member.objects.create(gym=gym, name="Two", phone="690333002")
    res = client_for(main_manager).patch(f"{MEMBERS}/{m2.id}", {"phone": m1.phone}, format="json")
    assert res.status_code == 400
    assert res.json()["code"] == "validation_error"


# --- Permissions & isolation ------------------------------------------------


def test_members_permissions_matrix(
    api, client_for, owner, main_manager, sub_manager, sales_only_manager, make_user, gym, other_gym
):
    # Registered by the service manager, so it is in their list too (step 3 rule).
    m_gym = Member.objects.create(gym=gym, name="Local", phone="690444001", created_by=sub_manager)
    m_other = Member.objects.create(gym=other_gym, name="Remote", phone="690444002")

    # Unauthenticated
    assert api.get(MEMBERS).status_code == 401

    # Owner can read all org gyms, cannot write
    res = client_for(owner).get(MEMBERS)
    assert res.status_code == 200
    assert {m["id"] for m in res.json()["results"]} == {m_gym.id, m_other.id}
    assert client_for(owner).post(MEMBERS, {"gym": gym.id, "name": "X", "phone": "690444003"}, format="json").status_code == 403
    assert client_for(owner).patch(f"{MEMBERS}/{m_gym.id}", {"name": "X"}, format="json").status_code == 403
    assert client_for(owner).post(f"{MEMBERS}/{m_gym.id}/regenerate-qr").status_code == 403

    # Main manager & subscription service_manager are scoped to their gym
    assert [m["id"] for m in client_for(main_manager).get(MEMBERS).json()["results"]] == [m_gym.id]
    assert client_for(main_manager).get(f"{MEMBERS}/{m_other.id}").status_code == 404
    assert [m["id"] for m in client_for(sub_manager).get(MEMBERS).json()["results"]] == [m_gym.id]
    assert client_for(sub_manager).get(f"{MEMBERS}/{m_other.id}").status_code == 404

    # Sales-only manager & member role are forbidden
    assert client_for(sales_only_manager).get(MEMBERS).status_code == 403
    assert client_for(sales_only_manager).post(MEMBERS, {"name": "X", "phone": "690444004"}, format="json").status_code == 403
    member_user = make_user(User.Role.MEMBER, phone="690000089")
    assert client_for(member_user).get(MEMBERS).status_code == 403


def test_qr_token_never_copied_to_audit_log(client_for, main_manager, gym):
    """The QR token opens the door at check-in, like a key: keep it out of the history."""
    from apps.audit.models import AuditLog

    c = client_for(main_manager)
    member_id = c.post("/api/v1/members", {"name": "Awa", "phone": "690003333"}, format="json").json()["id"]
    c.post(f"/api/v1/members/{member_id}/regenerate-qr")
    entries = AuditLog.objects.filter(model="members.Member", object_id=str(member_id))
    assert entries.count() == 2  # created, then QR regenerated: both still logged
    for entry in entries:
        assert "qr_token" not in (entry.before or {})
        assert "qr_token" not in (entry.after or {})
