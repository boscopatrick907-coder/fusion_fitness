from rest_framework import serializers

from apps.catalog.models import Service

from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.name", read_only=True, default=None)
    service_name = serializers.CharField(source="service.name", read_only=True, default=None)

    class Meta:
        model = Payment
        fields = [
            "id", "gym", "member", "member_name", "subscription", "service", "service_name",
            "amount", "method", "plan_price_snapshot", "previous_end_date", "period_end_date",
            "days_added", "customer_name", "customer_phone", "event_date", "note",
            "status", "cancel_reason",
            "cancelled_by", "cancelled_at", "recorded_by", "created_at",
        ]


class CancelPaymentSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=500)

    def validate_reason(self, value):
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Say why the payment is cancelled.")
        return cleaned


# Rental payments are typed by hand, so a slip like an extra zero is caught here.
MAX_RENTAL_AMOUNT = 10_000_000  # FCFA


class RentalPaymentSerializer(serializers.Serializer):
    """POST /payments: a one-off payment for a rental service (e.g. hall rental)."""

    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all())
    amount = serializers.IntegerField(min_value=1, max_value=MAX_RENTAL_AMOUNT)
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    customer_name = serializers.CharField(max_length=150)
    customer_phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    event_date = serializers.DateField(required=False, allow_null=True, default=None)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")

    def validate_customer_name(self, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Enter the customer's name.")
        return cleaned
