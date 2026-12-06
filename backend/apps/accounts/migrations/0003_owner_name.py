"""
The Fusion Fitness owner is to be called "Le Papa de Lovely" in the app
(asked by the client, Dec 2026). The owner has no screen to edit their own
name, so it is set here once, on deploy.

Guarded: only the single owner of the organization "Fusion Fitness"; does
nothing anywhere else or if the name is already set. Audited.
"""
from django.db import migrations

ORG = "Fusion Fitness"
NAME = "Le Papa de Lovely"


def rename(apps, schema_editor):
    User = apps.get_model("accounts", "User")
    AuditLog = apps.get_model("audit", "AuditLog")
    owners = list(User.objects.filter(organization__name=ORG, role="owner")[:2])
    if len(owners) != 1 or owners[0].name == NAME:
        return
    owner = owners[0]
    before = owner.name
    owner.name = NAME
    owner.save(update_fields=["name", "updated_at"])
    AuditLog.objects.create(user=None, gym=None, action="update", model="accounts.User",
                            object_id=str(owner.pk), before={"name": before}, after={"name": NAME})


class Migration(migrations.Migration):
    dependencies = [
        ("accounts", "0002_alter_user_role"),
        ("audit", "0002_append_only_trigger"),
    ]

    operations = [migrations.RunPython(rename, migrations.RunPython.noop)]
