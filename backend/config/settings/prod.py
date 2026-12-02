"""
Production settings. Everything important MUST come from environment variables:
the app refuses to start if one is missing, so a misconfiguration is visible
immediately instead of silently running with unsafe defaults.
"""
import copy
import os

from django.core.exceptions import ImproperlyConfigured

from .base import *  # noqa: F401,F403
from .base import DATABASES, LOGGING, SILENCED_SYSTEM_CHECKS, env_list


def required(name):
    value = os.environ.get(name)
    if not value:
        raise ImproperlyConfigured(f"Environment variable {name} is required in production.")
    return value


DEBUG = False
SECRET_KEY = required("DJANGO_SECRET_KEY")
ALLOWED_HOSTS = env_list("DJANGO_ALLOWED_HOSTS") or [required("DJANGO_ALLOWED_HOSTS")]
required("DATABASE_URL")  # never fall back to SQLite in production

# Neon's pooled connection (PgBouncer, transaction mode) hands each transaction
# to any server connection, so cursors that live across transactions break.
# Django's docs require this setting behind such a pooler. Harmless without one.
DATABASES = copy.deepcopy(DATABASES)  # copy: never change the shared base settings in place
DATABASES["default"]["DISABLE_SERVER_SIDE_CURSORS"] = True

# HTTPS only. The host's own health pings arrive over plain HTTP inside its
# network, so the liveness URL must answer them instead of redirecting.
SECURE_SSL_REDIRECT = True
SECURE_REDIRECT_EXEMPT = [r"^api/v1/health/live$"]
SECURE_PROXY_SSL_HEADER = ("HTTP_X_FORWARDED_PROTO", "https")  # host terminates TLS
SECURE_HSTS_SECONDS = 60 * 60 * 24 * 30
SECURE_HSTS_INCLUDE_SUBDOMAINS = True
SESSION_COOKIE_SECURE = True
CSRF_COOKIE_SECURE = True
SECURE_CONTENT_TYPE_NOSNIFF = True
# HSTS preload needs our own domain; an onrender.com address cannot be preloaded.
SILENCED_SYSTEM_CHECKS = [*SILENCED_SYSTEM_CHECKS, "security.W021"]

# Rate-limit counters shared by all server processes (stored in the database).
# Run `python manage.py createcachetable` once when deploying.
CACHES = {
    "default": {
        "BACKEND": "django.core.cache.backends.db.DatabaseCache",
        "LOCATION": "cache_table",
    }
}

STORAGES = {
    "default": {"BACKEND": "django.core.files.storage.FileSystemStorage"},
    "staticfiles": {"BACKEND": "whitenoise.storage.CompressedManifestStaticFilesStorage"},
}

# One JSON line per log entry, easy to search on the hosting dashboard.
LOGGING = copy.deepcopy(LOGGING)
LOGGING["handlers"]["console"]["formatter"] = "json"

# Crash reports (optional): set SENTRY_DSN on the host to turn them on.
# RENDER_GIT_COMMIT is set by Render, so each report says which version crashed.
from apps.core.errortracking import init_error_tracking  # noqa: E402

init_error_tracking(
    os.environ.get("SENTRY_DSN", ""),
    environment=os.environ.get("SENTRY_ENVIRONMENT", "production"),
    release=os.environ.get("RENDER_GIT_COMMIT"),
)
