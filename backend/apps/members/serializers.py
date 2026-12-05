from django.core.exceptions import ValidationError as DjangoValidationError
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

from apps.core.phone import normalize_phone

from .models import Member


def _validate_normalized_phone(value):
    try:
        return normalize_phone(value)
    except DjangoValidationError as exc:
        raise serializers.ValidationError(exc.messages[0])


class MemberSerializer(serializers.ModelSerializer):
    class Meta:
        model = Member
        fields = [
            "id",
            "gym",
            "name",
            "phone",
            "photo",
            "qr_token",
            "registration_paid_on",
            "created_by",
            "created_at",
            "updated_at",
        ]


class MemberCreateSerializer(serializers.Serializer):
    gym = serializers.IntegerField(required=False)
    name = serializers.CharField(max_length=150)
    phone = serializers.CharField(max_length=30)
    photo = serializers.URLField(max_length=500, required=False, allow_blank=True, default="")

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate_phone(self, value):
        return _validate_normalized_phone(value)


class MemberUpdateSerializer(serializers.Serializer):
    name = serializers.CharField(max_length=150, required=False)
    phone = serializers.CharField(max_length=30, required=False)
    photo = serializers.URLField(max_length=500, required=False, allow_blank=True)

    def validate_name(self, value):
        cleaned = value.strip()
        if not cleaned:
            raise serializers.ValidationError(_("Name cannot be blank."))
        return cleaned

    def validate_phone(self, value):
        return _validate_normalized_phone(value)
