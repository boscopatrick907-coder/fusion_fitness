"""
Borne 15's second daily-sales service is a car wash, not a laundry (client, Dec 2026).

0004 created it as "Pressing"; this renames it to "Lavage auto". It stays a
daily-sales service (one total per day, split by method, then closed).
Guarded: does nothing if "Pressing" is gone or "Lavage auto" already exists
(someone renamed it by hand), so it is safe to run on any database. Audited.
"""
from django.db import migrations

GYM = "Borne 15"
OLD, NEW = "Pressing", "Lavage auto"


def rename(apps, schema_editor):
    Gym = apps.get_model("organizations", "Gym")
    Service = apps.get_model("catalog", "Service")
    AuditLog = apps.get_model("audit", "AuditLog")

    for gym in Gym.objects.filter(name=GYM):
        svc = Service.objects.filter(gym=gym, name=OLD).first()
        if svc is None or Service.objects.filter(gym=gym, name=NEW).exists():
            continue
        svc.name = NEW
        svc.save(update_fields=["name", "updated_at"])
        AuditLog.objects.create(user=None, gym=gym, action="update", model="catalog.Service",
                                object_id=str(svc.pk), before={"name": OLD}, after={"name": NEW})


class Migration(migrations.Migration):
    dependencies = [("catalog", "0004_load_borne_15_price_list")]

    operations = [migrations.RunPython(rename, migrations.RunPython.noop)]
