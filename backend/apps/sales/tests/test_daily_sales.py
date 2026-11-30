"""Daily sales (cafeteria, laundry): CLAUDE.md section 8 rule 8, section 5 permissions."""
from datetime import timedelta

import pytest
from django.db import IntegrityError, transaction

from apps.accounts.models import User
from apps.audit.models import AuditLog
from apps.catalog.models import Service, UserService
from apps.core.models import ProtectedRecordError
from apps.sales.models import DailySale
from apps.subscriptions.models import today

URL = "/api/v1/daily-sales"


@pytest.fixture
def cafe(daily_sales_service):
    return daily_sales_service


def enter(client, service, **body):
    return client.post(URL, {"service": service.id, **body}, format="json")


@pytest.fixture
def sale(client_for, sales_manager, cafe):
    """Today's cafeteria takings: 30 000 cash, 12 000 MoMo, 8 000 Orange."""
    res = enter(client_for(sales_manager), cafe, amount_cash=30000, amount_momo=12000, amount_orange=8000)
    assert res.status_code == 201, res.json()
    return res.json()


def close(client, sale_id, counted):
    return client.post(f"{URL}/{sale_id}/close", {"counted_cash": counted}, format="json")


# --- Entering ---------------------------------------------------------------------

def test_enter_today_by_default(sale):
    assert sale["date"] == today().isoformat()
    assert sale["total"] == 50000
    assert sale["status"] == "open" and sale["counted_cash"] is None and sale["difference"] is None


def test_one_entry_per_service_per_day(client_for, sales_manager, cafe, sale):
    res = enter(client_for(sales_manager), cafe, amount_cash=1000)
    assert res.status_code == 409
    assert res.json()["code"] == "sale_exists" and res.json()["details"]["daily_sale"] == sale["id"]
    assert DailySale.objects.count() == 1


def test_database_also_refuses_a_second_entry(sale, cafe, sales_manager):
    with pytest.raises(IntegrityError), transaction.atomic():
        DailySale.objects.create(gym=cafe.gym, service=cafe, date=today(), entered_by=sales_manager)


def test_two_services_same_day_are_separate(client_for, main_manager, gym, cafe, sale):
    laundry = Service.objects.create(gym=gym, name="Laundry", type="daily_sales")
    assert enter(client_for(main_manager), laundry, amount_cash=5000).status_code == 201


def test_a_forgotten_day_can_be_entered(client_for, sales_manager, cafe):
    yesterday = (today() - timedelta(days=1)).isoformat()
    assert enter(client_for(sales_manager), cafe, date=yesterday, amount_cash=100).json()["date"] == yesterday


@pytest.mark.parametrize("days, code", [(1, "date_in_future"), (-32, "date_too_old")])
def test_dates_outside_the_window_are_refused(client_for, sales_manager, cafe, days, code):
    day = (today() + timedelta(days=days)).isoformat()
    res = enter(client_for(sales_manager), cafe, date=day, amount_cash=100)
    assert res.status_code == 400 and res.json()["code"] == code


@pytest.mark.parametrize("amount", [-1, 1.5, "abc"])
def test_amounts_are_whole_positive_fcfa(client_for, sales_manager, cafe, amount):
    assert enter(client_for(sales_manager), cafe, amount_cash=amount).status_code == 400


def test_entry_is_audited(sale):
    assert AuditLog.objects.filter(model="sales.DailySale", action="create").count() == 1


# --- Closing (difference = counted_cash - amount_cash) --------------------------------

@pytest.mark.parametrize("counted, difference", [(30000, 0), (28500, -1500), (31000, 1000)])
def test_close_computes_the_difference(client_for, sales_manager, sale, counted, difference):
    res = close(client_for(sales_manager), sale["id"], counted)
    assert res.status_code == 200
    body = res.json()
    assert body["status"] == "closed" and body["counted_cash"] == counted
    assert body["difference"] == difference
    assert body["closed_by"] == sales_manager.id and body["closed_at"]


def test_cannot_close_twice(client_for, sales_manager, sale):
    c = client_for(sales_manager)
    close(c, sale["id"], 30000)
    res = close(c, sale["id"], 25000)
    assert res.status_code == 409 and res.json()["code"] == "already_closed"
    assert DailySale.objects.get().counted_cash == 30000


def test_close_is_audited(client_for, sales_manager, sale):
    close(client_for(sales_manager), sale["id"], 29000)
    entry = AuditLog.objects.get(model="sales.DailySale", action="close")
    assert entry.before["status"] == "open" and entry.after["difference"] == -1000


# --- Corrections ----------------------------------------------------------------------

def test_open_day_can_be_corrected_by_its_sales_manager(client_for, sales_manager, sale):
    res = client_for(sales_manager).patch(f"{URL}/{sale['id']}", {"amount_momo": 15000}, format="json")
    assert res.status_code == 200 and res.json()["total"] == 53000
    assert AuditLog.objects.filter(model="sales.DailySale", action="update").count() == 1


def test_counted_cash_only_when_closing(client_for, sales_manager, sale):
    res = client_for(sales_manager).patch(f"{URL}/{sale['id']}", {"counted_cash": 1}, format="json")
    assert res.status_code == 400


def test_closed_day_is_locked_for_the_sales_manager(client_for, sales_manager, sale):
    c = client_for(sales_manager)
    close(c, sale["id"], 30000)
    res = c.patch(f"{URL}/{sale['id']}", {"amount_cash": 1, "reason": "oops"}, format="json")
    assert res.status_code == 403 and res.json()["code"] == "closed"


def test_main_manager_corrects_a_closed_day_with_a_reason(client_for, sales_manager, main_manager, sale):
    close(client_for(sales_manager), sale["id"], 30000)
    c = client_for(main_manager)
    no_reason = c.patch(f"{URL}/{sale['id']}", {"amount_cash": 32000}, format="json")
    assert no_reason.status_code == 400
    res = c.patch(f"{URL}/{sale['id']}", {"amount_cash": 32000, "reason": "Two drinks not rung up"}, format="json")
    assert res.status_code == 200
    assert res.json()["difference"] == -2000  # recomputed: 30 000 counted - 32 000 recorded
    entry = AuditLog.objects.filter(model="sales.DailySale", action="update").latest("id")
    assert entry.user == main_manager
    assert entry.before["amount_cash"] == 30000 and entry.after["amount_cash"] == 32000
    assert entry.after["correction_reason"] == "Two drinks not rung up"


def test_main_manager_can_fix_the_counted_cash(client_for, sales_manager, main_manager, sale):
    close(client_for(sales_manager), sale["id"], 25000)
    res = client_for(main_manager).patch(
        f"{URL}/{sale['id']}", {"counted_cash": 30000, "reason": "Recounted the drawer"}, format="json"
    )
    assert res.json()["difference"] == 0


def test_correction_needs_something_to_change(client_for, sales_manager, sale):
    assert client_for(sales_manager).patch(f"{URL}/{sale['id']}", {}, format="json").status_code == 400


# --- Who may do what (section 5) ----------------------------------------------------

def test_owner_reads_but_does_not_enter(client_for, owner, cafe, sale):
    assert enter(client_for(owner), cafe, amount_cash=1).status_code == 403
    assert [s["id"] for s in client_for(owner).get(URL).json()["results"]] == [sale["id"]]
    assert close(client_for(owner), sale["id"], 1).status_code == 403


def test_subscription_service_manager_has_no_till(client_for, service_manager, plan, sale):
    UserService.objects.create(user=service_manager, service=plan.service)
    c = client_for(service_manager)
    assert enter(c, plan.service, amount_cash=1).status_code == 403
    assert c.get(URL).json()["results"] == []  # never sees the cafeteria's money


def test_cannot_enter_sales_for_a_subscription_service(client_for, main_manager, plan):
    res = enter(client_for(main_manager), plan.service, amount_cash=1)
    assert res.status_code == 400 and res.json()["code"] == "not_daily_sales"


def test_inactive_service_is_refused(client_for, main_manager, cafe):
    Service.objects.filter(pk=cafe.pk).update(active=False)
    res = enter(client_for(main_manager), cafe, amount_cash=1)
    assert res.status_code == 400 and res.json()["code"] == "service_unavailable"


def test_sales_manager_only_sees_and_closes_their_own_service(client_for, make_user, gym, main_manager, sale):
    laundry = Service.objects.create(gym=gym, name="Laundry", type="daily_sales")
    laundry_manager = make_user(User.Role.SERVICE_MANAGER, phone="690000033", gyms=[gym])
    UserService.objects.create(user=laundry_manager, service=laundry)
    c = client_for(laundry_manager)
    assert c.get(URL).json()["results"] == []
    assert close(c, sale["id"], 30000).status_code == 404
    res = enter(c, Service.objects.get(name="Cafeteria"), amount_cash=1)
    assert res.status_code == 403 and res.json()["code"] == "not_your_service"


def test_other_gym_is_invisible(client_for, make_user, other_gym, sale):
    stranger = make_user(User.Role.MAIN_MANAGER, phone="690000034", gyms=[other_gym])
    c = client_for(stranger)
    assert c.get(URL).json()["results"] == []
    assert c.get(f"{URL}/{sale['id']}").status_code == 404
    assert close(c, sale["id"], 1).status_code == 404


def test_login_required(api, db):
    assert api.get(URL).status_code == 401


# --- Lists, filters and safety ---------------------------------------------------------

def test_filters(client_for, main_manager, sales_manager, cafe, sale):
    c = client_for(main_manager)
    yesterday = today() - timedelta(days=1)
    enter(c, cafe, date=yesterday.isoformat(), amount_cash=10)
    assert len(c.get(f"{URL}?date={today().isoformat()}").json()["results"]) == 1
    assert len(c.get(f"{URL}?date_from={yesterday.isoformat()}&date_to={today().isoformat()}").json()["results"]) == 2
    assert len(c.get(f"{URL}?status=open").json()["results"]) == 2
    assert c.get(f"{URL}?status=done").status_code == 400
    assert c.get(f"{URL}?date=today").status_code == 400


def test_daily_sales_are_never_deleted(sale):
    with pytest.raises(ProtectedRecordError):
        DailySale.objects.get().delete()
    with pytest.raises(ProtectedRecordError):
        DailySale.objects.all().delete()


def test_cannot_delete_through_the_api(client_for, main_manager, sale):
    assert client_for(main_manager).delete(f"{URL}/{sale['id']}").status_code == 405


def test_database_refuses_a_wrong_difference(client_for, sales_manager, sale):
    close(client_for(sales_manager), sale["id"], 30000)
    with pytest.raises(IntegrityError), transaction.atomic():
        DailySale.objects.update(difference=999)


def test_database_refuses_a_closed_day_without_count(sale):
    with pytest.raises(IntegrityError), transaction.atomic():
        DailySale.objects.update(status="closed")
