from django.utils.translation import gettext_lazy as _
from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from .models import DailySale


class DailySaleSerializer(serializers.ModelSerializer):
    service_name = serializers.CharField(source="service.name", read_only=True)
    total = serializers.SerializerMethodField()

    class Meta:
        model = DailySale
        fields = [
            "id", "gym", "service", "service_name", "date", "amount_cash", "amount_momo", "amount_orange",
            "total", "counted_cash", "difference", "status", "entered_by", "closed_by", "closed_at",
            "created_at", "updated_at",
        ]

    @extend_schema_field(int)
    def get_total(self, obj):
        return obj.total


class _Amounts(serializers.Serializer):
    amount_cash = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)
    amount_momo = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)
    amount_orange = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)


class DailySaleCreateSerializer(_Amounts):
    service = serializers.IntegerField(min_value=1)
    date = serializers.DateField(required=False, help_text="Defaults to today in Yaoundé.")


class DailySaleUpdateSerializer(_Amounts):
    counted_cash = serializers.IntegerField(min_value=0, max_value=100_000_000, required=False)
    reason = serializers.CharField(max_length=500, required=False, allow_blank=True,
                                   help_text="Required when correcting a closed day.")

    def validate(self, data):
        if not any(f in data for f in ("amount_cash", "amount_momo", "amount_orange", "counted_cash")):
            raise serializers.ValidationError(_("Send at least one amount to change."))
        data["reason"] = data.get("reason", "").strip()
        return data


class CloseSerializer(serializers.Serializer):
    counted_cash = serializers.IntegerField(min_value=0, max_value=100_000_000)
