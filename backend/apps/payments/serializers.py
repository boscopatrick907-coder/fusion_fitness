from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.catalog.models import Service

from .models import Payment


class PaymentSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.name", read_only=True, default=None)
    service_name = serializers.CharField(source="service.name", read_only=True, default=None)

    class Meta:
        model = Payment
        fields = [
            "id", "gym", "kind", "member", "member_name", "subscription", "service", "service_name",
            "amount", "method", "plan_price_snapshot", "previous_end_date", "period_end_date",
            "days_added", "customer_name", "customer_phone", "event_date", "note",
            "status", "cancel_reason", "client_uuid",
            "cancelled_by", "cancelled_at", "recorded_by", "created_at",
        ]


class CancelEffectSerializer(serializers.Serializer):
    """What cancelling this payment would do to its subscription (nothing is changed)."""

    action = serializers.ChoiceField(
        choices=["cancel_subscription", "restore_end_date", "remove_days", "none"]
    )
    subscription = serializers.IntegerField()
    end_date_before = serializers.DateField()
    end_date_after = serializers.DateField(allow_null=True)


class PaymentDetailSerializer(PaymentSerializer):
    """
    One payment, plus `cancel_effect`: the app shows it in the cancel dialog
    ("This also cancels Awa's subscription"). Computed by the same function the
    real cancel uses. Null for rentals and for payments already cancelled.
    """

    cancel_effect = serializers.SerializerMethodField()

    class Meta(PaymentSerializer.Meta):
        fields = [*PaymentSerializer.Meta.fields, "cancel_effect"]

    @extend_schema_field(CancelEffectSerializer(allow_null=True))
    def get_cancel_effect(self, obj):
        from .services import plan_cancel_effect

        effect = plan_cancel_effect(obj)
        return CancelEffectSerializer(effect).data if effect else None


class CancelPaymentSerializer(serializers.Serializer):
    reason = serializers.CharField(min_length=3, max_length=500)

    def validate_reason(self, value):
        cleaned = value.strip()
        if len(cleaned) < 3:
            raise serializers.ValidationError("Say why the payment is cancelled.")
        return cleaned


# Rental payments are typed by hand, so a slip like an extra zero is caught here.
MAX_RENTAL_AMOUNT = 10_000_000  # FCFA


class SessionSaleSerializer(serializers.Serializer):
    """POST /payments/sessions: one visit today. Only the plan and method are required."""

    plan = serializers.IntegerField()
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    member = serializers.IntegerField(required=False, allow_null=True, default=None,
                                      help_text="Optional: a registered member buying a single session.")
    customer_name = serializers.CharField(max_length=150, required=False, allow_blank=True, default="")
    customer_phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    client_uuid = serializers.UUIDField(required=False, allow_null=True, default=None,
                                        help_text="Random id made by the app; send the same one when retrying.")

    def validate_customer_name(self, value):
        return value.strip()


class RentalPaymentSerializer(serializers.Serializer):
    """POST /payments: a one-off payment for a rental service (e.g. hall rental)."""

    service = serializers.PrimaryKeyRelatedField(queryset=Service.objects.all())
    amount = serializers.IntegerField(min_value=1, max_value=MAX_RENTAL_AMOUNT)
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    customer_name = serializers.CharField(max_length=150)
    customer_phone = serializers.CharField(max_length=30, required=False, allow_blank=True, default="")
    event_date = serializers.DateField(required=False, allow_null=True, default=None)
    note = serializers.CharField(max_length=1000, required=False, allow_blank=True, default="")
    client_uuid = serializers.UUIDField(required=False, allow_null=True, default=None, help_text="Random id made by the app for this payment. Send the same one when retrying: the server then returns the first result instead of charging again.")

    def validate_customer_name(self, value):
        cleaned = value.strip()
        if len(cleaned) < 2:
            raise serializers.ValidationError("Enter the customer's name.")
        return cleaned
