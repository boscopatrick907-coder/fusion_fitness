"""The Fusion Fitness owner is renamed "Le Papa de Lovely" once, on deploy."""
import importlib

from django.apps import apps as django_apps

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.organizations.models import Organization

migration = importlib.import_module("apps.accounts.migrations.0003_owner_name")


def test_renames_the_fusion_fitness_owner_and_logs_it(owner):
    migration.rename(django_apps, None)
    owner.refresh_from_db()
    assert owner.name == "Le Papa de Lovely"
    log = AuditLog.objects.get(model="accounts.User", object_id=str(owner.pk))
    assert log.after == {"name": "Le Papa de Lovely"}
    migration.rename(django_apps, None)  # again: nothing new
    assert AuditLog.objects.filter(model="accounts.User", object_id=str(owner.pk)).count() == 1


def test_leaves_other_organizations_and_staff_alone(make_user, owner, main_manager):
    other = Organization.objects.create(name="Other Gym Company")
    other_owner = make_user(User.Role.OWNER, phone="690000055", organization=other)
    migration.rename(django_apps, None)
    other_owner.refresh_from_db()
    main_manager.refresh_from_db()
    assert other_owner.name != "Le Papa de Lovely"
    assert main_manager.name != "Le Papa de Lovely"
