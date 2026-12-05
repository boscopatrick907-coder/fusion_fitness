import pytest
from django.core.exceptions import ValidationError
from django.core.management import call_command
from django.db import IntegrityError, transaction

from apps.accounts.models import AuthToken, User
from apps.accounts.permissions import IsMainManager, IsOwner, IsOwnerOrMainManager, gyms_for
from apps.audit.models import AuditLog
from apps.organizations.models import Gym, Organization


def test_pin_is_stored_hashed(main_manager):
    assert main_manager.password != "1234"
    assert main_manager.check_pin("1234")
    assert not main_manager.check_pin("9999")


@pytest.mark.parametrize("bad_pin", ["123", "1234567", "12a4", "", "    "])
def test_bad_pins_are_rejected(org, bad_pin):
    with pytest.raises(ValidationError):
        User.objects.create_user(organization=org, phone="690000050", pin=bad_pin, name="X", role="owner")


def test_phone_is_unique_per_organization(make_user):
    make_user(phone="690000010")
    with pytest.raises((ValidationError, IntegrityError)), transaction.atomic():
        make_user(phone="+237 690 000 010")  # same number, typed differently


def test_same_phone_allowed_in_another_organization(make_user, other_org):
    make_user(phone="690000010")
    make_user(phone="690000010", organization=other_org)  # no error
    assert User.objects.filter(phone="+237690000010").count() == 2


def test_database_constraint_blocks_duplicate_phone(org, make_user):
    """Even code that skips validation cannot create a duplicate."""
    make_user(phone="690000010")
    with pytest.raises(IntegrityError), transaction.atomic():
        User.objects.bulk_create([User(organization=org, phone="+237690000010", name="Dup", role="owner")])


def test_tokens_are_stored_hashed(main_manager):
    token, raw = AuthToken.issue(main_manager)
    assert raw not in token.key_hash
    assert not AuthToken.objects.filter(key_hash=raw).exists()


# --- Permission helpers -------------------------------------------------------

class FakeRequest:
    def __init__(self, user):
        self.user = user


@pytest.mark.parametrize(
    "permission, owner_ok, manager_ok, service_ok",
    [
        (IsOwner, True, False, False),
        (IsMainManager, False, True, False),
        (IsOwnerOrMainManager, True, True, False),
    ],
)
def test_role_permissions(permission, owner_ok, manager_ok, service_ok, owner, main_manager, service_manager):
    check = permission().has_permission
    assert check(FakeRequest(owner), None) is owner_ok
    assert check(FakeRequest(main_manager), None) is manager_ok
    assert check(FakeRequest(service_manager), None) is service_ok


def test_owner_sees_all_active_gyms_of_own_org_only(owner, gym, other_gym, other_org):
    Gym.objects.create(organization=other_org, name="Foreign gym")
    Gym.objects.create(organization=owner.organization, name="Closed", active=False)
    assert set(gyms_for(owner)) == {gym, other_gym}


def test_manager_sees_only_assigned_gyms(main_manager, gym, other_gym):
    assert list(gyms_for(main_manager)) == [gym]


# --- bootstrap_org command ----------------------------------------------------

def test_bootstrap_org_creates_everything_and_audits(db):
    call_command(
        "bootstrap_org", org="Fusion", gym="Main", city="Douala",
        owner_name="Owner", owner_phone="690000001", owner_pin="1111",
        manager_name="Manager", manager_phone="690000002", manager_pin="2222",
    )
    org = Organization.objects.get(name="Fusion")
    manager = User.objects.get(phone="+237690000002")
    assert manager.role == User.Role.MAIN_MANAGER
    assert list(manager.gyms.values_list("name", flat=True)) == ["Main"]
    assert User.objects.get(phone="+237690000001").role == User.Role.OWNER
    assert AuditLog.objects.filter(action="create").count() == 4
    assert org.gyms.count() == 1


def test_bootstrap_org_refuses_to_run_twice(db):
    args = dict(org="Fusion", gym="Main", owner_name="O", owner_phone="690000001", owner_pin="1111",
                manager_name="M", manager_phone="690000002", manager_pin="2222")
    call_command("bootstrap_org", **args)
    from django.core.management.base import CommandError

    with pytest.raises(CommandError):
        call_command("bootstrap_org", **args)


def test_reset_pin_sets_pin_unlocks_and_audits(db, main_manager):
    from django.utils import timezone

    main_manager.failed_login_attempts = 5
    main_manager.locked_until = timezone.now() + timezone.timedelta(minutes=15)
    main_manager.save()
    AuthToken.issue(main_manager)  # a logged-in device
    call_command("reset_pin", phone=main_manager.phone, pin="4321")
    assert not main_manager.tokens.exists()
    main_manager.refresh_from_db()
    assert main_manager.check_pin("4321")
    assert main_manager.failed_login_attempts == 0 and not main_manager.is_locked()
    entry = AuditLog.objects.filter(model="accounts.User", action="update").latest("id")
    assert entry.object_id == str(main_manager.pk)


@pytest.mark.parametrize("args", [
    {"phone": "690999999", "pin": "4321"},   # nobody has this phone
    {"phone": "690000002", "pin": "12"},     # PIN too short
])
def test_reset_pin_refuses_bad_input(db, main_manager, args):
    from django.core.management.base import CommandError

    with pytest.raises(CommandError):
        call_command("reset_pin", **args)


# --- rename_gym: "TKC" was really "Borne 15" (Dec 2026) ----------------------

def test_rename_gym_changes_the_name_and_is_audited(gym):
    from django.core.management import call_command

    from apps.audit.models import AuditLog

    old = gym.name
    call_command("rename_gym", "--from", old, "--to", "Borne 15")
    gym.refresh_from_db()
    assert gym.name == "Borne 15"
    entry = AuditLog.objects.get(model="organizations.Gym", object_id=str(gym.pk))
    assert entry.before["name"] == old and entry.after["name"] == "Borne 15"


def test_rename_gym_refuses_unknown_or_taken_names(gym, other_gym):
    import pytest as _pytest
    from django.core.management import call_command
    from django.core.management.base import CommandError

    with _pytest.raises(CommandError):
        call_command("rename_gym", "--from", "Nowhere", "--to", "Borne 15")
    with _pytest.raises(CommandError):
        call_command("rename_gym", "--from", gym.name, "--to", other_gym.name)


def test_deploy_renames_tkc_to_borne_15_once(org, db):
    import importlib

    from django.apps import apps as django_apps

    from apps.audit.models import AuditLog
    from apps.organizations.models import Gym

    migration = importlib.import_module("apps.organizations.migrations.0003_rename_first_gym_borne_15")
    tkc = Gym.objects.create(organization=org, name="TKC", city="Yaoundé")
    migration.rename(django_apps, None)
    tkc.refresh_from_db()
    assert tkc.name == "Borne 15"
    assert AuditLog.objects.filter(model="organizations.Gym", object_id=str(tkc.pk)).count() == 1
    migration.rename(django_apps, None)  # running again changes nothing
    assert AuditLog.objects.filter(model="organizations.Gym", object_id=str(tkc.pk)).count() == 1
