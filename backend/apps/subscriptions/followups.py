"""
"Relances": members to contact on WhatsApp because their subscription ends
soon or has ended.

The app does not send anything itself: the staff phone opens WhatsApp with
the message ready, the person presses send, and the app records a FollowUp
so colleagues can see the member was already contacted.

Three groups (all dates in Yaoundé time):
  - ending: ends within the next 7 days (today included)
  - ended:  ended 1 to 30 days ago
  - lapsed: ended 31 days to one year ago (former members)
A member who still trains (another live subscription in the gym that has not
ended, e.g. they moved from Musculation to the combo) is not chased for an
old one.
"""
from datetime import timedelta

from django.db import transaction
from django.db.models import Count, Exists, F, OuterRef, Q, Subquery
from django.shortcuts import get_object_or_404
from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import generics, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import BasePermission
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import IsStaff, gyms_for
from apps.audit.models import AuditLog
from apps.audit.services import record, snapshot
from apps.core.exceptions import ApiError
from apps.core.params import parse_choice_param, parse_int_param
from apps.organizations.models import Gym

from .models import EXPIRING_SOON_DAYS, FollowUp, Subscription, today
from .permissions import CanWriteSubscriptions, visible_subscriptions

GROUPS = ("ending", "ended", "lapsed")
RECENT_DAYS = 30  # "ended" = up to 30 days ago; older is "lapsed"
LAPSED_MAX_DAYS = 365  # nobody is chased for a subscription that ended over a year ago
DOUBLE_TAP_SECONDS = 120  # a second tap within 2 minutes returns the first record


def _window(group, now):
    """(first end_date, last end_date) of a group, both included."""
    if group == "ending":
        return now, now + timedelta(days=EXPIRING_SOON_DAYS)
    if group == "ended":
        return now - timedelta(days=RECENT_DAYS), now - timedelta(days=1)
    return now - timedelta(days=LAPSED_MAX_DAYS), now - timedelta(days=RECENT_DAYS + 1)


def follow_up_queryset(user, group, service_id=None):
    """The subscriptions of one group that this user may see, with their last follow-up."""
    now = today()
    first, last = _window(group, now)
    qs = visible_subscriptions(user).filter(
        status=Subscription.Status.ACTIVE, end_date__gte=first, end_date__lte=last
    )
    if service_id:
        qs = qs.filter(service_id=service_id)
    if group != "ending":
        still_training = Subscription.objects.filter(
            member=OuterRef("member"), gym=OuterRef("gym"), end_date__gte=now
        ).exclude(status=Subscription.Status.CANCELLED)
        qs = qs.filter(~Exists(still_training))

    # Only follow-ups about the current end date count: after a renewal the
    # member starts again as "to contact" when the new end date comes near.
    current = FollowUp.objects.filter(subscription=OuterRef("pk"), end_date=OuterRef("end_date"))
    latest = current.order_by("-created_at", "-id")
    qs = qs.annotate(
        last_follow_up_at=Subquery(latest.values("created_at")[:1]),
        last_follow_up_by=Subquery(latest.values("sent_by__name")[:1]),
        last_follow_up_channel=Subquery(latest.values("channel")[:1]),
    ).select_related("member", "service", "plan")

    # Members not yet contacted first, then by date (soonest end, or most recently ended).
    date_order = "end_date" if group == "ending" else "-end_date"
    return qs.order_by(F("last_follow_up_at").asc(nulls_first=True), date_order, "id")


class FollowUpRowSerializer(serializers.ModelSerializer):
    subscription = serializers.IntegerField(source="pk", read_only=True)
    member_name = serializers.CharField(source="member.name", read_only=True)
    member_phone = serializers.CharField(source="member.phone", read_only=True)
    service_name = serializers.CharField(source="service.name", read_only=True)
    plan_name = serializers.CharField(source="plan.name", read_only=True)
    days_left = serializers.SerializerMethodField()
    last_follow_up_at = serializers.DateTimeField(read_only=True, allow_null=True)
    last_follow_up_by = serializers.CharField(read_only=True, allow_null=True)
    last_follow_up_channel = serializers.CharField(read_only=True, allow_null=True)

    class Meta:
        model = Subscription
        fields = [
            "subscription", "member", "member_name", "member_phone", "service", "service_name",
            "plan", "plan_name", "end_date", "days_left",
            "last_follow_up_at", "last_follow_up_by", "last_follow_up_channel",
        ]

    def get_days_left(self, obj) -> int:
        return obj.days_left()


class RecordFollowUpSerializer(serializers.Serializer):
    subscription = serializers.IntegerField(min_value=1)
    channel = serializers.ChoiceField(choices=FollowUp.Channel.choices, default=FollowUp.Channel.WHATSAPP)


class FollowUpSerializer(serializers.ModelSerializer):
    sent_by_name = serializers.CharField(source="sent_by.name", read_only=True)

    class Meta:
        model = FollowUp
        fields = ["id", "gym", "member", "subscription", "channel", "end_date", "sent_by", "sent_by_name", "created_at"]


GROUP_PARAM = OpenApiParameter("group", str, enum=list(GROUPS), description="ending (default), ended or lapsed")


class FollowUpListView(generics.ListAPIView):
    """GET: members to contact, one group at a time. POST: note that one was contacted."""

    serializer_class = FollowUpRowSerializer

    def get_permissions(self):
        # The owner reads; only people who may sell the subscription record a follow-up.
        return [CanWriteSubscriptions()] if self.request.method == "POST" else [IsStaff()]

    @extend_schema(request=RecordFollowUpSerializer, responses={201: FollowUpSerializer, 200: FollowUpSerializer})
    def post(self, request, *args, **kwargs):
        return record_follow_up(request)

    @extend_schema(parameters=[GROUP_PARAM, OpenApiParameter("service", int)])
    def get(self, request, *args, **kwargs):
        return super().get(request, *args, **kwargs)

    def get_queryset(self):
        group = parse_choice_param(self.request, "group", list(GROUPS)) or "ending"
        return follow_up_queryset(self.request.user, group, parse_int_param(self.request, "service"))


@extend_schema(
    parameters=[OpenApiParameter("service", int)],
    responses={200: inline_serializer("FollowUpCounts", {
        g: inline_serializer(f"FollowUpCount_{g}", {"total": serializers.IntegerField(), "to_contact": serializers.IntegerField()})
        for g in GROUPS
    })},
)
@api_view(["GET"])
@permission_classes([IsStaff])
def follow_up_counts(request):
    """How many members are in each group, and how many are not contacted yet."""
    service_id = parse_int_param(request, "service")
    body = {}
    for group in GROUPS:
        counts = follow_up_queryset(request.user, group, service_id).aggregate(
            total=Count("pk"), to_contact=Count("pk", filter=Q(last_follow_up_at__isnull=True))
        )
        body[group] = counts
    return Response(body)


def record_follow_up(request):
    """
    Note that a member was contacted. The person must be able to sell that
    subscription (main manager, or service manager of that service); the
    owner only reads.
    """
    data = RecordFollowUpSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    with transaction.atomic():
        sub = get_object_or_404(
            visible_subscriptions(request.user).select_for_update().select_related("member"),
            pk=data.validated_data["subscription"],
        )
        if sub.status == Subscription.Status.CANCELLED:
            raise ApiError("subscription_cancelled", "This subscription was cancelled.", status_code=400)
        # A double tap (or a retry after a slow network) must not count twice.
        recent = FollowUp.objects.filter(
            subscription=sub, end_date=sub.end_date, sent_by=request.user,
            channel=data.validated_data["channel"],
            created_at__gte=timezone.now() - timedelta(seconds=DOUBLE_TAP_SECONDS),
        ).first()
        if recent:
            return Response(FollowUpSerializer(recent).data, status=status.HTTP_200_OK)
        follow_up = FollowUp.objects.create(
            gym=sub.gym, member=sub.member, subscription=sub, channel=data.validated_data["channel"],
            end_date=sub.end_date, sent_by=request.user,
        )
        record(user=request.user, action=AuditLog.Action.CREATE, instance=follow_up, after=snapshot(follow_up))
    return Response(FollowUpSerializer(follow_up).data, status=status.HTTP_201_CREATED)


# --- Message templates (per gym, written by the main manager) -----------------


class TemplatesSerializer(serializers.Serializer):
    gym = serializers.IntegerField(read_only=True)
    gym_name = serializers.CharField(read_only=True)
    ending = serializers.CharField(allow_blank=True, max_length=1000, required=False)
    ended = serializers.CharField(allow_blank=True, max_length=1000, required=False)


class CanEditTemplates(BasePermission):
    """Everyone on staff reads the messages; only the main manager changes them."""

    def has_permission(self, request, view):
        user = request.user
        if not (user and user.is_authenticated):
            return False
        if request.method == "GET":
            return user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER)
        return user.role == User.Role.MAIN_MANAGER


def _templates_body(gym):
    return {"gym": gym.id, "gym_name": gym.name, "ending": gym.followup_message_ending, "ended": gym.followup_message_ended}


@extend_schema(
    methods=["GET"], parameters=[OpenApiParameter("gym", int)], responses={200: TemplatesSerializer}
)
@extend_schema(methods=["PATCH"], request=TemplatesSerializer, responses={200: TemplatesSerializer})
@api_view(["GET", "PATCH"])
@permission_classes([CanEditTemplates])
def follow_up_templates(request):
    """
    The WhatsApp messages of one gym. Empty text = the app's default wording.
    Version 1 has one gym per person; `?gym=` picks one when there are several.
    """
    gyms = gyms_for(request.user).order_by("id")
    gym_id = parse_int_param(request, "gym")
    gym = (gyms.filter(pk=gym_id) if gym_id else gyms).first()
    if gym is None:
        raise ApiError("not_found", "Gym not found.", status_code=404)
    if request.method == "GET":
        return Response(_templates_body(gym))

    data = TemplatesSerializer(data=request.data, partial=True)
    data.is_valid(raise_exception=True)
    with transaction.atomic():
        gym = Gym.objects.select_for_update().get(pk=gym.pk)
        before = _templates_body(gym)
        if "ending" in data.validated_data:
            gym.followup_message_ending = data.validated_data["ending"].strip()
        if "ended" in data.validated_data:
            gym.followup_message_ended = data.validated_data["ended"].strip()
        gym.save(update_fields=["followup_message_ending", "followup_message_ended", "updated_at"])
        record(user=request.user, action=AuditLog.Action.UPDATE, instance=gym, before=before,
               after=_templates_body(gym), gym=gym)
    return Response(_templates_body(gym))
