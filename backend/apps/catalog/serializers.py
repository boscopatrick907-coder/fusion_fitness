from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from .models import Plan, Service
from .permissions import resolve_gym_for_user, services_for


class ServiceSummarySerializer(serializers.ModelSerializer):
    """Compact service shape returned in /auth/me and /staff."""

    class Meta:
        model = Service
        fields = ["id", "name", "type", "gym"]


class ServiceSerializer(serializers.ModelSerializer):
    class Meta:
        model = Service
        fields = ["id", "gym", "name", "type", "active", "created_at", "updated_at"]


class ServiceCreateSerializer(serializers.Serializer):
    gym = serializers.IntegerField(required=False)
    name = serializers.CharField(max_length=150)
    type = serializers.ChoiceField(choices=Service.ServiceType.choices)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate(self, attrs):
        user = self.context["request"].user
        gym = resolve_gym_for_user(user, attrs.get("gym"))
        if Service.objects.filter(gym=gym, name=attrs["name"]).exists():
            raise serializers.ValidationError({"name": [_("A service with this name already exists in this gym.")]})
        attrs["gym_obj"] = gym
        return attrs


class ServiceUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    type = serializers.ChoiceField(choices=Service.ServiceType.choices, required=False)
    active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate(self, attrs):
        service = self.instance
        if "type" in attrs and attrs["type"] != service.type:
            raise serializers.ValidationError({"type": [_("Service type cannot be changed.")]})
        attrs.pop("type", None)

        if "name" in attrs:
            if Service.objects.filter(gym=service.gym, name=attrs["name"]).exclude(pk=service.pk).exists():
                raise serializers.ValidationError(
                    {"name": [_("A service with this name already exists in this gym.")]}
                )
        return attrs


class PlanSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    gym = serializers.IntegerField(source="service.gym_id", read_only=True)

    class Meta:
        model = Plan
        fields = [
            "id",
            "service",
            "service_name",
            "gym",
            "name",
            "duration_days",
            "price",
            "active",
            "created_at",
            "updated_at",
        ]


class PlanCreateSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    name = serializers.CharField(max_length=150)
    duration_days = serializers.IntegerField(min_value=1)
    price = serializers.IntegerField(min_value=1)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate(self, attrs):
        user = self.context["request"].user
        service = services_for(user).filter(pk=attrs["service"], active=True).select_related("gym").first()
        if service is None:
            raise serializers.ValidationError({"service": [_("Active service not found or not accessible.")]})
        if service.type != Service.ServiceType.SUBSCRIPTION:
            raise serializers.ValidationError(
                {"service": [_("Plans can only be created for subscription services.")]}
            )
        if Plan.objects.filter(service=service, name=attrs["name"]).exists():
            raise serializers.ValidationError({"name": [_("A plan with this name already exists for this service.")]})
        attrs["service_obj"] = service
        return attrs


class PlanUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    duration_days = serializers.IntegerField(min_value=1, required=False)
    price = serializers.IntegerField(min_value=1, required=False)
    active = serializers.BooleanField(required=False)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate(self, attrs):
        plan = self.instance
        if "name" in attrs:
            if Plan.objects.filter(service=plan.service, name=attrs["name"]).exclude(pk=plan.pk).exists():
                raise serializers.ValidationError(
                    {"name": [_("A plan with this name already exists for this service.")]}
                )
        return attrs
