"""Rental services (hall rental): one payment per booking, amount typed by the manager."""
import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Plan, Service, UserService
from apps.payments.models import Payment

URL = "/api/v1/payments"


@pytest.fixture
def hall(gym):
    return Service.objects.create(gym=gym, name="Hall rental", type=Service.ServiceType.RENTAL)


def body(service, **extra):
    data = {"service": service.id, "amount": 50000, "method": "orange_money",
            "customer_name": "Église Bethel", "customer_phone": "690400001",
            "event_date": "2026-12-20", "note": "Saturday afternoon"}
    data.update(extra)
    return data


def test_main_manager_records_hall_rental(client_for, main_manager, hall):
    res = client_for(main_manager).post(URL, body(hall), format="json")
    assert res.status_code == 201, res.json()
    data = res.json()
    assert data["amount"] == 50000 and data["service"] == hall.id
    assert data["customer_name"] == "Église Bethel" and data["event_date"] == "2026-12-20"
    assert data["member"] is None and data["subscription"] is None and data["plan_price_snapshot"] is None
    assert AuditLog.objects.filter(model="payments.Payment", action="create").count() == 1


def test_assigned_service_manager_can_record(client_for, make_user, gym, hall):
    sm = make_user(User.Role.SERVICE_MANAGER, phone="690000071", gyms=[gym])
    UserService.objects.create(user=sm, service=hall)
    assert client_for(sm).post(URL, body(hall), format="json").status_code == 201


def test_unassigned_service_manager_cannot_record(client_for, service_manager, hall):
    res = client_for(service_manager).post(URL, body(hall), format="json")
    assert res.status_code == 403 and res.json()["code"] == "not_your_service"


def test_owner_only_reads(client_for, owner, hall):
    assert client_for(owner).post(URL, body(hall), format="json").status_code == 403


def test_other_gym_manager_cannot_record(client_for, make_user, other_gym, hall):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000072", gyms=[other_gym])
    assert client_for(stranger).post(URL, body(hall), format="json").status_code == 403


def test_subscription_services_refuse_direct_payments(client_for, main_manager, subscription_service):
    res = client_for(main_manager).post(URL, body(subscription_service), format="json")
    assert res.status_code == 400 and res.json()["code"] == "not_rental_service"


def test_deactivated_rental_refuses(client_for, main_manager, hall):
    hall.active = False
    hall.save()
    assert client_for(main_manager).post(URL, body(hall), format="json").status_code == 400


@pytest.mark.parametrize("bad", [
    {"amount": 0}, {"amount": -500}, {"amount": 10_000_001}, {"amount": "12.5"},
    {"customer_name": ""}, {"customer_name": " a "}, {"method": "card"},
])
def test_invalid_input_is_refused(client_for, main_manager, hall, bad):
    res = client_for(main_manager).post(URL, body(hall, **bad), format="json")
    assert res.status_code == 400
    assert not Payment.objects.exists()


def test_rental_service_cannot_have_plans(hall):
    from django.core.exceptions import ValidationError

    with pytest.raises(ValidationError):
        Plan(service=hall, name="Day", duration_days=1, price=1000).full_clean()


def test_database_refuses_payment_without_subscription_or_customer(gym, main_manager, hall):
    with pytest.raises(IntegrityError), transaction.atomic():
        Payment.objects.create(gym=gym, service=hall, amount=1000, method="cash", recorded_by=main_manager)


def test_rental_cancel_leaves_no_subscription_change(client_for, main_manager, hall):
    c = client_for(main_manager)
    pid = c.post(URL, body(hall), format="json").json()["id"]
    res = c.post(f"{URL}/{pid}/cancel", {"reason": "Event postponed"}, format="json")
    assert res.status_code == 200 and res.json()["status"] == "cancelled"


def test_rental_revenue_shows_on_dashboard(client_for, main_manager, hall):
    c = client_for(main_manager)
    c.post(URL, body(hall), format="json")
    rows = c.get("/api/v1/reports/dashboard").json()["services"]
    row = next(r for r in rows if r["id"] == hall.id)
    assert row["type"] == "rental" and "checkins_today" not in row
    assert sum(v for v in row["today"].values() if isinstance(v, int)) >= 50000
