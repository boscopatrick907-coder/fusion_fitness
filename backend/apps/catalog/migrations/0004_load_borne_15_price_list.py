"""
Loads the client's price list into the Borne 15 gym, once, during the deploy
(decided with the client, Dec 2026: no computer with database access needed).

From the gym's "Grille tarifaire":
  Musculation, Gym / Fitness   séance 2 000 / 1 500, mensuel 15 000, trimestriel 40 000,
                               semestriel 75 000, annuel 140 000
  Muscu + Fitness (combo)      séance 2 500, mensuel 25 000, trimestriel 70 000,
                               semestriel 130 000, annuel 230 000; opens both doors
Also the other services of the brief: Cafétéria and Pressing (daily sales),
Location de salle (rental), and Judo, Karaté, Boxe without plans until the
client gives their prices.

Safe to run on any database: it does nothing if there is no gym named
"Borne 15", never changes an existing service or plan, and only adds plans to
a service that has none yet. Each creation is written to the audit log.
"""
from django.db import migrations

GYM = "Borne 15"

# (name, type)
SERVICES = [
    ("Musculation", "subscription"),
    ("Gym / Fitness", "subscription"),
    ("Muscu + Fitness", "subscription"),
    ("Judo", "subscription"),
    ("Karaté", "subscription"),
    ("Boxe", "subscription"),
    ("Cafétéria", "daily_sales"),
    ("Pressing", "daily_sales"),
    ("Location de salle", "rental"),
]

# service -> [(plan name, kind, days, price FCFA)]
PLANS = {
    "Musculation": [
        ("Séance", "session", 1, 2000),
        ("Mensuel", "period", 30, 15000),
        ("Trimestriel", "period", 90, 40000),
        ("Semestriel", "period", 180, 75000),
        ("Annuel", "period", 365, 140000),
    ],
    "Gym / Fitness": [
        ("Séance", "session", 1, 1500),
        ("Mensuel", "period", 30, 15000),
        ("Trimestriel", "period", 90, 40000),
        ("Semestriel", "period", 180, 75000),
        ("Annuel", "period", 365, 140000),
    ],
    "Muscu + Fitness": [
        ("Séance", "session", 1, 2500),
        ("Mensuel", "period", 30, 25000),
        ("Trimestriel", "period", 90, 70000),
        ("Semestriel", "period", 180, 130000),
        ("Annuel", "period", 365, 230000),
    ],
}

COMBO = ("Muscu + Fitness", ["Musculation", "Gym / Fitness"])


def load(apps, schema_editor):
    Gym = apps.get_model("organizations", "Gym")
    Service = apps.get_model("catalog", "Service")
    Plan = apps.get_model("catalog", "Plan")
    AuditLog = apps.get_model("audit", "AuditLog")

    def audit(obj, model, after):
        AuditLog.objects.create(user=None, gym=gym, action="create", model=model,
                                object_id=str(obj.pk), before=None, after=after)

    for gym in Gym.objects.filter(name=GYM):
        services = {}
        for name, kind in SERVICES:
            svc = Service.objects.filter(gym=gym, name=name).first()
            if svc is None:
                svc = Service.objects.create(gym=gym, name=name, type=kind)
                audit(svc, "catalog.Service", {"name": name, "type": kind})
            services[name] = svc

        for service_name, plans in PLANS.items():
            svc = services[service_name]
            if Plan.objects.filter(service=svc).exists():
                continue  # never touch prices someone already entered
            for plan_name, kind, days, price in plans:
                plan = Plan.objects.create(service=svc, name=plan_name, kind=kind,
                                           duration_days=days, price=price)
                audit(plan, "catalog.Plan", {"service": service_name, "name": plan_name,
                                             "kind": kind, "duration_days": days, "price": price})

        combo = services[COMBO[0]]
        if not combo.includes.exists():
            combo.includes.set([services[name] for name in COMBO[1]])


class Migration(migrations.Migration):
    dependencies = [
        ("catalog", "0003_plan_kind_service_includes"),
        ("organizations", "0003_rename_first_gym_borne_15"),
        ("audit", "0002_append_only_trigger"),
    ]

    operations = [migrations.RunPython(load, migrations.RunPython.noop)]
