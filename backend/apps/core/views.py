import logging

from django.db import connection, transaction
from django.utils import timezone
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.decorators import api_view, authentication_classes, permission_classes
from rest_framework.permissions import AllowAny
from rest_framework.response import Response

logger = logging.getLogger(__name__)


# non_atomic_requests: this view must still answer when the database is down,
# so it must not open a request-wide transaction first.
@extend_schema(
    responses=inline_serializer(
        "Health",
        {"status": serializers.CharField(), "database": serializers.CharField(), "time": serializers.DateTimeField()},
    )
)
@transaction.non_atomic_requests
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def health(request):
    """
    Used by the uptime monitor. 200 = everything works, 503 = database problem.
    """
    try:
        with connection.cursor() as cursor:
            cursor.execute("SELECT 1")
        database = "ok"
    except Exception:  # any DB failure means "not healthy"
        logger.exception("health_check_database_failed")
        database = "error"

    healthy = database == "ok"
    return Response(
        {"status": "ok" if healthy else "error", "database": database, "time": timezone.now().isoformat()},
        status=200 if healthy else 503,
    )


@extend_schema(responses=inline_serializer("Live", {"status": serializers.CharField()}))
@transaction.non_atomic_requests
@api_view(["GET"])
@authentication_classes([])
@permission_classes([AllowAny])
def live(request):
    """
    "The web server is up", without touching the database. The host pings this
    every few seconds; using /health there would keep the database awake all
    day and use up a free database plan's monthly compute hours.
    """
    return Response({"status": "ok"})
