import pytest
from django.db import connection

from apps.audit.models import AppendOnlyError, AuditLog
from apps.audit.services import record, snapshot


def test_record_creates_entry(main_manager, gym):
    entry = record(user=main_manager, action=AuditLog.Action.UPDATE, instance=gym,
                   before={"name": "Old"}, after=snapshot(gym), gym=gym)
    assert entry.model == "organizations.Gym"
    assert entry.object_id == str(gym.pk)
    assert entry.user == main_manager
    assert entry.after["name"] == "Bonamoussadi"


def test_snapshot_never_contains_pin_hash(main_manager):
    data = snapshot(main_manager)
    assert "password" not in data
    assert data["phone"] == "+237690000002"


@pytest.fixture
def entry(gym):
    return record(user=None, action=AuditLog.Action.CREATE, instance=gym, after=snapshot(gym))


def test_entries_cannot_be_changed(entry):
    entry.model = "hacked"
    with pytest.raises(AppendOnlyError):
        entry.save()


def test_entries_cannot_be_deleted(entry):
    with pytest.raises(AppendOnlyError):
        entry.delete()


def test_bulk_update_and_delete_are_blocked(entry):
    with pytest.raises(AppendOnlyError):
        AuditLog.objects.all().update(model="hacked")
    with pytest.raises(AppendOnlyError):
        AuditLog.objects.all().delete()


@pytest.mark.skipif(connection.vendor != "postgresql", reason="database trigger exists on PostgreSQL only")
def test_database_trigger_blocks_raw_sql(entry):
    from django.db import transaction

    with pytest.raises(Exception, match="append-only"):
        with transaction.atomic(), connection.cursor() as cursor:
            cursor.execute("UPDATE audit_auditlog SET model = 'hacked'")
