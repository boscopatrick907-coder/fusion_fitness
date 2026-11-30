from rest_framework import serializers

from apps.subscriptions.models import Subscription

from .models import CheckIn

# The biggest offline batch accepted in one request (the app sends more in turns).
MAX_BATCH = 500


class CheckInSerializer(serializers.ModelSerializer):
    member_name = serializers.CharField(source="member.name", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True)

    class Meta:
        model = CheckIn
        fields = [
            "id", "gym", "member", "member_name", "service", "service_name", "subscription",
            "client_uuid", "checked_at", "day", "synced_at", "source", "result", "reason", "checked_by",
        ]


class _WhoAndWhere(serializers.Serializer):
    """A member is found by their QR code (scan) or their id (searched by name)."""

    service = serializers.IntegerField(min_value=1)
    member = serializers.IntegerField(min_value=1, required=False)
    qr_token = serializers.CharField(max_length=64, required=False)

    def validate(self, data):
        if not data.get("member") and not data.get("qr_token"):
            raise serializers.ValidationError({"member": ["Send the member id or the scanned qr_token."]})
        return data


class CheckInCreateSerializer(_WhoAndWhere):
    client_uuid = serializers.UUIDField(required=False)


class SyncItemSerializer(_WhoAndWhere):
    client_uuid = serializers.UUIDField()
    checked_at = serializers.DateTimeField()
    # The app sends every scan through the queue; it says whether the phone was
    # online at that moment, so managers can see which visits were really offline.
    source = serializers.ChoiceField(choices=CheckIn.Source.choices, default=CheckIn.Source.OFFLINE)


class SyncSerializer(serializers.Serializer):
    items = SyncItemSerializer(many=True, allow_empty=False, max_length=MAX_BATCH)


class CheckInResultSerializer(serializers.Serializer):
    """What the door shows: green or red, and why."""

    outcome = serializers.ChoiceField(choices=["created", "repeat", "duplicate"])
    result = serializers.ChoiceField(choices=CheckIn.Result.choices)
    reason = serializers.CharField(allow_blank=True)
    checkin = CheckInSerializer()


class SyncItemResultSerializer(serializers.Serializer):
    client_uuid = serializers.UUIDField()
    outcome = serializers.ChoiceField(
        choices=["created", "repeat", "duplicate", "invalid"],
        help_text="invalid: unknown member or a service you do not manage; nothing was stored.",
    )
    result = serializers.CharField(allow_null=True)
    reason = serializers.CharField(allow_blank=True)
    checkin = serializers.IntegerField(allow_null=True)


class ActiveMemberSerializer(serializers.ModelSerializer):
    """One row of the offline list: enough for the door to decide without the server."""

    member = serializers.IntegerField(source="member.id")
    name = serializers.CharField(source="member.name")
    phone = serializers.CharField(source="member.phone")
    qr_token = serializers.CharField(source="member.qr_token")
    subscription = serializers.IntegerField(source="id")

    class Meta:
        model = Subscription
        fields = ["member", "name", "phone", "qr_token", "subscription", "start_date", "end_date", "status"]
