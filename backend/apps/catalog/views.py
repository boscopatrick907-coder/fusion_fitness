from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import IsMainManager, IsOwnerOrMainManager, IsStaffOrCoach
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError

from .models import Plan, Service
from apps.core.params import parse_bool_param, parse_choice_param, parse_int_param

from .permissions import services_for
from .serializers import (
    PlanCreateSerializer,
    PlanSerializer,
    PlanUpdateSerializer,
    ServiceCreateSerializer,
    ServiceSerializer,
    ServiceUpdateSerializer,
)


class ServiceListCreateView(generics.ListCreateAPIView):
    serializer_class = ServiceSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsMainManager()]
        return [IsStaffOrCoach()]

    def get_queryset(self):
        qs = services_for(self.request.user).select_related("gym")
        gym_id = parse_int_param(self.request, "gym")
        if gym_id:
            qs = qs.filter(gym_id=gym_id)
        service_type = parse_choice_param(self.request, "type", Service.ServiceType.values)
        if service_type:
            qs = qs.filter(type=service_type)
        active = parse_bool_param(self.request, "active")
        if active is not None:
            qs = qs.filter(active=active)
        return qs

    @extend_schema(request=ServiceCreateSerializer, responses={201: ServiceSerializer})
    def post(self, request, *args, **kwargs):
        serializer = ServiceCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        service = Service.objects.create(
            gym=serializer.validated_data["gym_obj"],
            name=serializer.validated_data["name"],
            type=serializer.validated_data["type"],
        )
        service.includes.set(serializer.validated_data["includes_objs"])
        record(
            user=request.user,
            action=AuditLog.Action.CREATE,
            instance=service,
            after=_service_snapshot(service),
            gym=service.gym,
        )
        return Response(ServiceSerializer(service).data, status=status.HTTP_201_CREATED)


def _service_snapshot(service):
    """Audit snapshot including which doors a combo opens (a many-to-many the plain snapshot skips)."""
    return {**snapshot(service), "includes": sorted(service.includes.values_list("pk", flat=True))}


class ServiceDetailView(generics.RetrieveUpdateAPIView):
    http_method_names = ["get", "patch", "head", "options"]
    serializer_class = ServiceSerializer

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsMainManager()]
        return [IsStaffOrCoach()]

    def get_queryset(self):
        return services_for(self.request.user).select_related("gym")

    @extend_schema(request=ServiceUpdateSerializer, responses={200: ServiceSerializer})
    def patch(self, request, *args, **kwargs):
        service = self.get_object()
        serializer = ServiceUpdateSerializer(instance=service, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        before = _service_snapshot(service)
        was_active = service.active
        for field in ("name", "active"):
            if field in serializer.validated_data:
                setattr(service, field, serializer.validated_data[field])
        service.save()
        if "includes_objs" in serializer.validated_data:
            service.includes.set(serializer.validated_data["includes_objs"])

        action = AuditLog.Action.DEACTIVATE if (was_active and not service.active) else AuditLog.Action.UPDATE
        record(user=request.user, action=action, instance=service, before=before,
               after=_service_snapshot(service), gym=service.gym)
        return Response(ServiceSerializer(service).data)


class PlanListCreateView(generics.ListCreateAPIView):
    serializer_class = PlanSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [IsMainManager()]
        return [IsStaffOrCoach()]

    def get_queryset(self):
        qs = Plan.objects.filter(service__in=services_for(self.request.user)).select_related("service", "service__gym")
        service_id = parse_int_param(self.request, "service")
        if service_id:
            qs = qs.filter(service_id=service_id)
        gym_id = parse_int_param(self.request, "gym")
        if gym_id:
            qs = qs.filter(service__gym_id=gym_id)
        active = parse_bool_param(self.request, "active")
        if active is not None:
            qs = qs.filter(active=active)
        return qs

    @extend_schema(request=PlanCreateSerializer, responses={201: PlanSerializer})
    def post(self, request, *args, **kwargs):
        serializer = PlanCreateSerializer(data=request.data, context={"request": request})
        serializer.is_valid(raise_exception=True)
        plan = Plan.objects.create(
            service=serializer.validated_data["service_obj"],
            name=serializer.validated_data["name"],
            kind=serializer.validated_data["kind"],
            duration_days=serializer.validated_data["duration_days"],
            price=serializer.validated_data["price"],
        )
        record(
            user=request.user,
            action=AuditLog.Action.CREATE,
            instance=plan,
            after=snapshot(plan),
            gym=plan.service.gym,
        )
        return Response(PlanSerializer(plan).data, status=status.HTTP_201_CREATED)


class PlanDetailView(generics.RetrieveUpdateAPIView):
    http_method_names = ["get", "patch", "head", "options"]
    serializer_class = PlanSerializer

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [IsOwnerOrMainManager()]
        return [IsStaffOrCoach()]

    def get_queryset(self):
        return Plan.objects.filter(service__in=services_for(self.request.user)).select_related(
            "service", "service__gym"
        )

    @extend_schema(request=PlanUpdateSerializer, responses={200: PlanSerializer})
    def patch(self, request, *args, **kwargs):
        plan = self.get_object()
        if request.user.role == User.Role.OWNER:
            extra_fields = set(request.data.keys()) - {"price"}
            if extra_fields:
                raise ApiError("forbidden_field", _("Owners can only update plan prices."), status_code=403)

        serializer = PlanUpdateSerializer(instance=plan, data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)

        before = snapshot(plan)
        was_active = plan.active
        for field in ("name", "duration_days", "price", "active"):
            if field in serializer.validated_data:
                setattr(plan, field, serializer.validated_data[field])
        plan.save()

        action = AuditLog.Action.DEACTIVATE if (was_active and not plan.active) else AuditLog.Action.UPDATE
        record(
            user=request.user,
            action=action,
            instance=plan,
            before=before,
            after=snapshot(plan),
            gym=plan.service.gym,
        )
        return Response(PlanSerializer(plan).data)
