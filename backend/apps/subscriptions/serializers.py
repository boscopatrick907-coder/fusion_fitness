from drf_spectacular.utils import extend_schema_field
from rest_framework import serializers

from apps.payments.models import Payment

from .models import Subscription


class SubscriptionSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.name", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True)
    state = serializers.SerializerMethodField()
    days_left = serializers.SerializerMethodField()

    class Meta:
        model = Subscription
        fields = [
            "id", "gym", "member", "member_name", "service", "service_name", "plan", "plan_name",
            "start_date", "end_date", "status", "state", "days_left", "created_by", "created_at", "updated_at",
        ]

    @extend_schema_field(serializers.ChoiceField(choices=Subscription.State.choices))
    def get_state(self, obj):
        return obj.state()

    @extend_schema_field(int)
    def get_days_left(self, obj):
        return obj.days_left()


class SellSubscriptionSerializer(serializers.Serializer):
    """The amount is never sent by the app: it is the plan's price on the server."""

    member = serializers.IntegerField(min_value=1)
    plan = serializers.IntegerField(min_value=1)
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    client_uuid = serializers.UUIDField(required=False, allow_null=True, default=None, help_text="Random id made by the app for this payment. Send the same one when retrying: the server then returns the first result instead of charging again.")


class RenewSubscriptionSerializer(serializers.Serializer):
    plan = serializers.IntegerField(min_value=1, required=False, help_text="Leave out to keep the current plan.")
    method = serializers.ChoiceField(choices=Payment.Method.choices)
    client_uuid = serializers.UUIDField(required=False, allow_null=True, default=None, help_text="Random id made by the app for this payment. Send the same one when retrying: the server then returns the first result instead of charging again.")
