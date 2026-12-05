"""
Settings shared by every environment (dev, test, prod).

Anything secret or environment-specific comes from environment variables.
dev.py / test.py / prod.py import everything from here and override a few values.
"""
import os
from pathlib import Path

import dj_database_url
from django.utils.translation import gettext_lazy as _

# backend/ folder
BASE_DIR = Path(__file__).resolve().parent.parent.parent


def env_list(name, default=""):
    """Read a comma-separated environment variable as a list."""
    return [item.strip() for item in os.environ.get(name, default).split(",") if item.strip()]


# --- Applications -----------------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.admin",
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",  # only used by the Django admin
    "django.contrib.messages",
    "django.contrib.staticfiles",
    # Third party
    "rest_framework",
    "corsheaders",
    "drf_spectacular",
    # Our apps
    "apps.core",
    "apps.organizations",
    "apps.accounts",
    "apps.audit",
    "apps.catalog",
    "apps.members",
    "apps.subscriptions",
    "apps.payments",
    "apps.checkins",
    "apps.sales",
    "apps.reports",
]

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",  # serves static files in production
    "corsheaders.middleware.CorsMiddleware",  # must be before CommonMiddleware
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.locale.LocaleMiddleware",  # picks en/fr from Accept-Language
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.contrib.messages.middleware.MessageMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "config.urls"
WSGI_APPLICATION = "config.wsgi.application"

TEMPLATES = [
    {
        "BACKEND": "django.template.backends.django.DjangoTemplates",
        "DIRS": [],
        "APP_DIRS": True,
        "OPTIONS": {
            "context_processors": [
                "django.template.context_processors.request",
                "django.contrib.auth.context_processors.auth",
                "django.contrib.messages.context_processors.messages",
            ],
        },
    },
]

# --- Database ---------------------------------------------------------------
# One variable, DATABASE_URL, e.g. postgres://user:pass@host:5432/dbname
# Without it we fall back to a local SQLite file (development only).
DATABASES = {
    "default": dj_database_url.config(
        default=f"sqlite:///{BASE_DIR / 'db.sqlite3'}",
        conn_max_age=60,
        conn_health_checks=True,
    )
}
# Reliability: every API request runs inside ONE database transaction.
# If anything fails half-way, nothing is saved (no half-recorded payment).
DATABASES["default"]["ATOMIC_REQUESTS"] = True

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

# --- Users and authentication -----------------------------------------------

AUTH_USER_MODEL = "accounts.User"
# Our own backend: phone numbers are unique per organization, not globally.
AUTHENTICATION_BACKENDS = ["apps.accounts.backends.PhonePinBackend"]
# Django warns that User.phone is not globally unique. That is on purpose
# (unique per organization, enforced by a database constraint).
SILENCED_SYSTEM_CHECKS = ["auth.W004"]

# PINs are hashed with Django's password hashers (PBKDF2 by default).
PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.PBKDF2PasswordHasher",
]

# Login protection
LOGIN_MAX_FAILED_ATTEMPTS = 5  # wrong PINs in a row before the account locks
LOGIN_LOCK_MINUTES = 15
TOKEN_TTL_DAYS = int(os.environ.get("TOKEN_TTL_DAYS", "30"))

# Rule 6: only the main manager cancels payments, "and owner if configured".
OWNER_CAN_CANCEL_PAYMENTS = os.environ.get("OWNER_CAN_CANCEL_PAYMENTS", "false").lower() in ("1", "true", "yes")

# --- Django REST Framework --------------------------------------------------

REST_FRAMEWORK = {
    "DEFAULT_AUTHENTICATION_CLASSES": ["apps.accounts.authentication.TokenAuthentication"],
    # Secure by default: every endpoint needs a logged-in user unless it says otherwise.
    "DEFAULT_PERMISSION_CLASSES": ["rest_framework.permissions.IsAuthenticated"],
    "DEFAULT_RENDERER_CLASSES": ["rest_framework.renderers.JSONRenderer"],
    "DEFAULT_PARSER_CLASSES": ["rest_framework.parsers.JSONParser"],
    "DEFAULT_PAGINATION_CLASS": "rest_framework.pagination.PageNumberPagination",
    "PAGE_SIZE": 25,
    "EXCEPTION_HANDLER": "apps.core.exceptions.api_exception_handler",
    "DEFAULT_SCHEMA_CLASS": "drf_spectacular.openapi.AutoSchema",
    "DEFAULT_THROTTLE_RATES": {
        "login": "10/min",  # per IP address
    },
    # Number of proxies in front of Django, so throttling sees the real client IP.
    "NUM_PROXIES": int(os.environ["NUM_PROXIES"]) if os.environ.get("NUM_PROXIES") else None,
}

SPECTACULAR_SETTINGS = {
    "TITLE": "Gym Manager API",
    "VERSION": "1.0.0",
    "DESCRIPTION": "REST API for the gym management system. Money is in FCFA (integers).",
    "SERVE_INCLUDE_SCHEMA": False,
    # Give same-named choice lists clear, stable names in the API docs.
    "ENUM_NAME_OVERRIDES": {
        "SubscriptionStatusEnum": "apps.subscriptions.models.Subscription.Status",
        "PaymentStatusEnum": "apps.payments.models.Payment.Status",
        "CheckInResultEnum": "apps.checkins.models.CheckIn.Result",
        "DailySaleStatusEnum": "apps.sales.models.DailySale.Status",
        "PaymentKindEnum": "apps.payments.models.Payment.Kind",
        "PlanKindEnum": "apps.catalog.models.Plan.Kind",
    },
    # The docs pages are only routed when DEBUG is on (see config/urls.py).
    "SERVE_PERMISSIONS": ["rest_framework.permissions.AllowAny"],
    "SERVE_AUTHENTICATION": [],
}

# --- Cache (used by login rate limiting) ------------------------------------
CACHES = {"default": {"BACKEND": "django.core.cache.backends.locmem.LocMemCache"}}

# --- CORS: which websites may call the API from a browser --------------------
CORS_ALLOWED_ORIGINS = env_list("CORS_ALLOWED_ORIGINS")
# Let the app read this header: it marks a retried payment that was not recorded twice.
CORS_EXPOSE_HEADERS = ["Idempotent-Replayed"]

# --- Language and time --------------------------------------------------------

LANGUAGE_CODE = "en"
LANGUAGES = [("en", _("English")), ("fr", _("French"))]
LOCALE_PATHS = [BASE_DIR / "locale"]
USE_I18N = True

TIME_ZONE = "Africa/Douala"
USE_TZ = True  # store UTC in the database, show Douala time

# --- Static files -------------------------------------------------------------

STATIC_URL = "static/"
STATIC_ROOT = BASE_DIR / "staticfiles"

# --- Logging -----------------------------------------------------------------
# LOG_FORMAT=json gives one JSON object per line (easy to search on a host);
# LOG_FORMAT=plain is easier to read while developing.
LOG_FORMAT = os.environ.get("LOG_FORMAT", "plain")
LOGGING = {
    "version": 1,
    "disable_existing_loggers": False,
    "formatters": {
        "json": {"()": "apps.core.logging.JsonFormatter"},
        "plain": {"format": "%(asctime)s %(levelname)s %(name)s: %(message)s"},
    },
    "handlers": {
        "console": {"class": "logging.StreamHandler", "formatter": LOG_FORMAT},
    },
    "root": {"handlers": ["console"], "level": os.environ.get("LOG_LEVEL", "INFO")},
    "loggers": {
        "django.db.backends": {"level": "WARNING"},
    },
}
