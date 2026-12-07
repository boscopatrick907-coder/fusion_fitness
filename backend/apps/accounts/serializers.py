from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.catalog.models import Service
from apps.catalog.serializers import ServiceSummarySerializer
from apps.core.phone import normalize_phone
from apps.organizations.models import Gym, Organization

from .models import User, validate_pin


def _validate_pin_field(value):
    try:
        validate_pin(value)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.messages[0])
    return value


def _validate_phone_field(value):
    try:
        return normalize_phone(value)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.messages[0])


class LoginSerializer(serializers.Serializer):
    phone = serializers.CharField(max_length=30)
    pin = serializers.CharField(max_length=6, min_length=4, trim_whitespace=False)
    # Only needed if the same phone number exists in two organizations.
    organization = serializers.IntegerField(required=False)


class GymSerializer(serializers.ModelSerializer):
    class Meta:
        model = Gym
        fields = ["id", "name", "city"]


class OrganizationSerializer(serializers.ModelSerializer):
    class Meta:
        model = Organization
        # registration_fee lets the app show "first subscription: + 5 000" before
        # confirming. The server still decides and charges it (subscriptions/services.py).
        fields = ["id", "name", "registration_fee"]


class MeSerializer(serializers.ModelSerializer):
    """The logged-in user, as the frontend needs it after login."""

    organization = OrganizationSerializer(read_only=True)
    gyms = serializers.SerializerMethodField()
    services = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "name", "phone", "role", "organization", "gyms", "services"]

    @extend_schema_field(GymSerializer(many=True))  # tells the API docs what this returns
    def get_gyms(self, user):
        from .permissions import gyms_for

        return GymSerializer(gyms_for(user).order_by("name"), many=True).data

    @extend_schema_field(ServiceSummarySerializer(many=True))
    def get_services(self, user):
        from apps.catalog.permissions import services_for

        return ServiceSummarySerializer(services_for(user).filter(active=True).order_by("name"), many=True).data


class StaffSerializer(serializers.ModelSerializer):
    is_locked = serializers.SerializerMethodField()
    gyms = serializers.SerializerMethodField()
    services = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = [
            "id",
            "name",
            "phone",
            "role",
            "is_active",
            "is_locked",
            "gyms",
            "services",
            "created_at",
            "updated_at",
        ]

    # Rank in the gym: nobody sees the phone number of someone above them
    # (decided with the client, Dec 2026). The owner sees everyone's.
    RANK = {User.Role.OWNER: 3, User.Role.MAIN_MANAGER: 2, User.Role.SERVICE_MANAGER: 1, User.Role.COACH: 1}

    def to_representation(self, user):
        data = super().to_representation(user)
        request = self.context.get("request")
        viewer = getattr(request, "user", None)
        if viewer is not None and viewer.pk != user.pk:
            if self.RANK.get(user.role, 0) > self.RANK.get(viewer.role, 0):
                data["phone"] = None
        return data

    @extend_schema_field(bool)
    def get_is_locked(self, user):
        return user.is_locked()

    @extend_schema_field(GymSerializer(many=True))
    def get_gyms(self, user):
        return GymSerializer(user.gyms.order_by("name"), many=True).data

    @extend_schema_field(ServiceSummarySerializer(many=True))
    def get_services(self, user):
        return ServiceSummarySerializer(
            Service.objects.filter(user_assignments__user=user).order_by("name"), many=True
        ).data


class StaffCreateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=30)
    pin = serializers.CharField(max_length=6, min_length=4, trim_whitespace=False)
    role = serializers.ChoiceField(choices=User.Role.choices)
    gyms = serializers.ListField(child=serializers.IntegerField(), allow_empty=False)
    services = serializers.ListField(child=serializers.IntegerField(), required=False, default=list)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate_phone(self, value):
        return _validate_phone_field(value)

    def validate_pin(self, value):
        return _validate_pin_field(value)


class StaffUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=30, required=False)
    pin = serializers.CharField(max_length=6, min_length=4, trim_whitespace=False, required=False)
    is_active = serializers.BooleanField(required=False)
    unlock = serializers.BooleanField(required=False)
    # Only between service manager and coach (e.g. a judo coach created with the wrong type).
    role = serializers.ChoiceField(choices=User.Role.choices, required=False)
    gyms = serializers.ListField(child=serializers.IntegerField(), allow_empty=False, required=False)
    services = serializers.ListField(child=serializers.IntegerField(), required=False)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate_phone(self, value):
        return _validate_phone_field(value)

    def validate_pin(self, value):
        return _validate_pin_field(value)
