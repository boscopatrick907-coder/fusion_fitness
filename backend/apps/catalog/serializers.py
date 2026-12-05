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
    includes = serializers.PrimaryKeyRelatedField(many=True, read_only=True,
                                                  help_text="For a combo: the services whose doors it also opens.")

    class Meta:
        model = Service
        fields = ["id", "gym", "name", "type", "active", "includes", "created_at", "updated_at"]


def validate_includes(ids, *, gym, service=None):
    """
    A combo may include other subscription services of the same gym, but not
    itself and not another combo (one level keeps the door rules simple).
    """
    if not ids:
        return []
    ids = list(dict.fromkeys(ids))
    if service is not None and service.pk in ids:
        raise serializers.ValidationError({"includes": [_("A service cannot include itself.")]})
    found = list(Service.objects.filter(pk__in=ids, gym=gym, type=Service.ServiceType.SUBSCRIPTION))
    if len(found) != len(ids):
        raise serializers.ValidationError(
            {"includes": [_("Only subscription services of the same gym can be included.")]}
        )
    if any(s.includes.exists() for s in found):
        raise serializers.ValidationError({"includes": [_("A combo cannot include another combo.")]})
    if service is not None and service.included_in.exists():
        raise serializers.ValidationError({"includes": [_("This service is already part of a combo.")]})
    return found


class ServiceCreateSerializer(serializers.Serializer):
    gym = serializers.IntegerField(required=False)
    name = serializers.CharField(max_length=150)
    type = serializers.ChoiceField(choices=Service.ServiceType.choices)
    includes = serializers.ListField(child=serializers.IntegerField(), required=False, default=list)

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
        if attrs["includes"] and attrs["type"] != Service.ServiceType.SUBSCRIPTION:
            raise serializers.ValidationError({"includes": [_("Only a subscription service can be a combo.")]})
        attrs["includes_objs"] = validate_includes(attrs["includes"], gym=gym)
        attrs["gym_obj"] = gym
        return attrs


class ServiceUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    type = serializers.ChoiceField(choices=Service.ServiceType.choices, required=False)
    active = serializers.BooleanField(required=False)
    includes = serializers.ListField(child=serializers.IntegerField(), required=False)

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
        if "includes" in attrs:
            if attrs["includes"] and service.type != Service.ServiceType.SUBSCRIPTION:
                raise serializers.ValidationError({"includes": [_("Only a subscription service can be a combo.")]})
            attrs["includes_objs"] = validate_includes(attrs["includes"], gym=service.gym, service=service)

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
            "kind",
            "duration_days",
            "price",
            "active",
            "created_at",
            "updated_at",
        ]


class PlanCreateSerializer(serializers.Serializer):
    service = serializers.IntegerField()
    name = serializers.CharField(max_length=150)
    kind = serializers.ChoiceField(choices=Plan.Kind.choices, default=Plan.Kind.PERIOD,
                                   help_text="period: a subscription. session: one visit today.")
    duration_days = serializers.IntegerField(min_value=1, required=False)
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
        if attrs["kind"] == Plan.Kind.SESSION:
            attrs["duration_days"] = 1  # a session is today only
        elif not attrs.get("duration_days"):
            raise serializers.ValidationError({"duration_days": [_("Say how many days this plan lasts.")]})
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
