"""
Shared test fixtures. A fixture is a ready-made object a test asks for by
name, e.g. `def test_x(main_manager): ...` gets a main manager user.
"""
import pytest
from django.core.cache import cache
from rest_framework.test import APIClient

from apps.accounts.models import AuthToken, User
from apps.organizations.models import Gym, Organization

PIN = "1234"


@pytest.fixture(autouse=True)
def _clear_cache():
    # Rate-limit counters live in the cache; start every test clean.
    cache.clear()
    yield
    cache.clear()


@pytest.fixture
def org(db):
    return Organization.objects.create(name="Fusion Fitness")


@pytest.fixture
def gym(org):
    return Gym.objects.create(organization=org, name="Bonamoussadi", city="Douala")


@pytest.fixture
def other_gym(org):
    """A second gym of the same organization."""
    return Gym.objects.create(organization=org, name="Akwa", city="Douala")


@pytest.fixture
def other_org(db):
    return Organization.objects.create(name="Other Gym Company")


@pytest.fixture
def make_user(org):
    def _make(role=User.Role.SERVICE_MANAGER, phone="690000099", gyms=(), organization=None, **extra):
        user = User.objects.create_user(
            organization=organization or org, phone=phone, pin=PIN, name=f"Test {role}", role=role, **extra
        )
        user.gyms.set(gyms)
        return user

    return _make


@pytest.fixture
def owner(make_user):
    return make_user(User.Role.OWNER, phone="690000001")


@pytest.fixture
def main_manager(make_user, gym):
    return make_user(User.Role.MAIN_MANAGER, phone="690000002", gyms=[gym])


@pytest.fixture
def service_manager(make_user, gym):
    return make_user(User.Role.SERVICE_MANAGER, phone="690000003", gyms=[gym])


@pytest.fixture
def api():
    return APIClient()


@pytest.fixture
def client_for(api):
    """client_for(user) -> an API client logged in as that user."""

    def _client(user):
        _, raw = AuthToken.issue(user)
        c = APIClient()
        c.credentials(HTTP_AUTHORIZATION=f"Bearer {raw}")
        return c

    return _client
