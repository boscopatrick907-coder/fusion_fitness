"""
The first gym was created as "TKC" by mistake: it is "Borne 15" (Dec 2026).

Done here, once, during the deploy, so nobody needs a computer with database
access. Same effect as `manage.py rename_gym --from "TKC" --to "Borne 15"`,
and written to the audit log the same way. Does nothing if there is no gym
named "TKC", or if the organization already has a "Borne 15".
"""
from django.db import migrations

OLD, NEW = "TKC", "Borne 15"


def rename(apps, schema_editor):
    Gym = apps.get_model("organizations", "Gym")
    AuditLog = apps.get_model("audit", "AuditLog")
    for gym in Gym.objects.filter(name=OLD):
        if Gym.objects.filter(organization_id=gym.organization_id, name=NEW).exists():
            continue
        gym.name = NEW
        gym.save(update_fields=["name", "updated_at"])
        AuditLog.objects.create(
            user=None, gym=gym, action="update", model="organizations.Gym", object_id=str(gym.pk),
            before={"name": OLD}, after={"name": NEW},
        )


class Migration(migrations.Migration):
    dependencies = [
        ("organizations", "0002_organization_registration_fee"),
        ("audit", "0002_append_only_trigger"),
    ]

    operations = [migrations.RunPython(rename, migrations.RunPython.noop)]
