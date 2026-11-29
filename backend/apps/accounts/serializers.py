from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.organizations.models import Gym, Organization

from .models import User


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
        fields = ["id", "name"]


class MeSerializer(serializers.ModelSerializer):
    """The logged-in user, as the frontend needs it after login."""

    organization = OrganizationSerializer(read_only=True)
    gyms = serializers.SerializerMethodField()

    class Meta:
        model = User
        fields = ["id", "name", "phone", "role", "organization", "gyms"]

    @extend_schema_field(GymSerializer(many=True))  # tells the API docs what this returns
    def get_gyms(self, user):
        from .permissions import gyms_for

        return GymSerializer(gyms_for(user).order_by("name"), many=True).data
