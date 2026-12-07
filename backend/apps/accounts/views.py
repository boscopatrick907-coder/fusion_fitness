from django.db import transaction
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import generics, serializers, status
from rest_framework.decorators import api_view, authentication_classes, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import AnonRateThrottle

from apps.core.params import parse_bool_param, parse_choice_param, parse_int_param

from .models import AuthToken, User
from .permissions import IsOwnerOrMainManager
from .serializers import (
    LoginSerializer,
    MeSerializer,
    StaffCreateSerializer,
    StaffSerializer,
    StaffUpdateSerializer,
)
from .services import create_staff, login_with_pin, readable_staff_for, update_staff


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


class StaffListCreateView(generics.ListCreateAPIView):
    permission_classes = [IsOwnerOrMainManager]
    serializer_class = StaffSerializer

    def get_queryset(self):
        qs = readable_staff_for(self.request.user).prefetch_related("gyms", "service_assignments__service").order_by(
            "name", "id"
        )
        role = parse_choice_param(self.request, "role", User.Role.values)
        if role:
            qs = qs.filter(role=role)
        gym_id = parse_int_param(self.request, "gym")
        if gym_id:
            qs = qs.filter(gyms__id=gym_id).distinct()
        is_active = parse_bool_param(self.request, "is_active")
        if is_active is not None:
            qs = qs.filter(is_active=is_active)
        return qs

    @extend_schema(request=StaffCreateSerializer, responses={201: StaffSerializer})
    def post(self, request, *args, **kwargs):
        serializer = StaffCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        user = create_staff(
            actor=request.user,
            name=serializer.validated_data["name"],
            phone=serializer.validated_data["phone"],
            pin=serializer.validated_data["pin"],
            role=serializer.validated_data["role"],
            gyms=serializer.validated_data["gyms"],
            services=serializer.validated_data.get("services", []),
        )
        return Response(StaffSerializer(user, context={"request": request}).data, status=status.HTTP_201_CREATED)


class StaffDetailView(generics.RetrieveUpdateAPIView):
    http_method_names = ["get", "patch", "head", "options"]
    permission_classes = [IsOwnerOrMainManager]
    serializer_class = StaffSerializer

    def get_queryset(self):
        return readable_staff_for(self.request.user).prefetch_related("gyms", "service_assignments__service")

    @extend_schema(request=StaffUpdateSerializer, responses={200: StaffSerializer})
    def patch(self, request, *args, **kwargs):
        target = self.get_object()
        serializer = StaffUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        target = update_staff(actor=request.user, target=target, data=serializer.validated_data)
        return Response(StaffSerializer(target, context={"request": request}).data)
