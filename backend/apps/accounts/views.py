from django.db import transaction
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from .models import AuthToken
from .serializers import LoginSerializer, MeSerializer
from .services import login_with_pin


class LoginRateThrottle(AnonRateThrottle):
    """Max login attempts per IP address (rate set in settings: "login")."""

    scope = "login"


@extend_schema(
    request=LoginSerializer,
    responses=inline_serializer(
        "LoginResponse",
        {"token": serializers.CharField(), "expires_at": serializers.DateTimeField(), "user": MeSerializer()},
    ),
)
# No request-wide transaction here: a failed attempt must be saved even
# though we answer with an error (see services.login_with_pin).
@transaction.non_atomic_requests
@api_view(["POST"])
@authentication_classes([])
@permission_classes([AllowAny])
@throttle_classes([LoginRateThrottle])
def login(request):
    """Phone + PIN in, token out. Send the token as "Authorization: Bearer <token>"."""
    data = LoginSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    user = login_with_pin(
        phone=data.validated_data["phone"],
        pin=data.validated_data["pin"],
        organization_id=data.validated_data.get("organization"),
    )
    token, raw = AuthToken.issue(user)
    return Response(
        {"token": raw, "expires_at": token.expires_at, "user": MeSerializer(user).data},
        status=status.HTTP_200_OK,
    )


@extend_schema(request=None, responses={204: None})
@api_view(["POST"])
@permission_classes([IsAuthenticated])
def logout(request):
    """Ends this session only (other devices stay logged in)."""
    request.auth.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@extend_schema(responses=MeSerializer)
@api_view(["GET"])
@permission_classes([IsAuthenticated])
def me(request):
    return Response(MeSerializer(request.user).data)
