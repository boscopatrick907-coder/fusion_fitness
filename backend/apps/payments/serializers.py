from rest_framework import serializers

from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.name", read_only=True, default=None)
    service_name = serializers.CharField(source="service.name", read_only=True, default=None)

    class Meta:
        model = Payment
        fields = [
            "id", "gym", "member", "member_name", "subscription", "service", "service_name",
            "amount", "method", "plan_price_snapshot", "status", "cancel_reason",
            "cancelled_by", "cancelled_at", "recorded_by", "created_at",
        ]


class CancelPaymentSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=500)

    def validate_reason(self, value):
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Say why the payment is cancelled.")
        return cleaned
