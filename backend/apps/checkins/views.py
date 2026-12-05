from datetime import timedelta

from django.utils import timezone
from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import generics, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.permissions import IsStaffOrCoach, gyms_for
from apps.core.exceptions import ApiError
from apps.core.params import parse_choice_param, parse_date_param, parse_int_param
from apps.members.models import Member
from apps.subscriptions.models import Subscription, today

from .models import CheckIn
from .permissions import CanCheckIn, door_services, visible_checkins
from .serializers import (
    ActiveMemberSerializer,
    CheckInCreateSerializer,
    CheckInResultSerializer,
    CheckInSerializer,
    SyncItemResultSerializer,
    SyncSerializer,
)
from .services import door_subscriptions, record_checkin

# The offline list also keeps recently expired members, so the door can say
# "expired" (and not "unknown") when they come back.
RECENTLY_EXPIRED_DAYS = 90


def _find_member(user, data):
    members = Member.objects.filter(gym__in=gyms_for(user))
    if data.get("qr_token"):
        return members.filter(qr_token=data["qr_token"]).first()
    return members.filter(pk=data["member"]).first()


class CheckInListCreateView(generics.ListCreateAPIView):
    serializer_class = CheckInSerializer

    def get_permissions(self):
        return [CanCheckIn()] if self.request.method == "POST" else [IsStaffOrCoach()]

    def get_queryset(self):
        qs = visible_checkins(self.request.user).select_related("member", "service")
        for name in ("service", "member", "gym"):
            value = parse_int_param(self.request, name)
            if value:
                qs = qs.filter(**{f"{name}_id": value})
        day = parse_date_param(self.request, "day")
        if day:
            qs = qs.filter(day=day)
        result = parse_choice_param(self.request, "result", CheckIn.Result.values)
        if result:
            qs = qs.filter(result=result)
        return qs

    @extend_schema(request=CheckInCreateSerializer, responses={201: CheckInResultSerializer, 200: CheckInResultSerializer})
    def post(self, request, *args, **kwargs):
        """Check a member in now (online). Green or red, with the reason."""
        data = CheckInCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        service = door_services(request.user).filter(pk=data.validated_data["service"]).first()
        if service is None:
            raise ApiError("not_your_service", "You do not work the door of this service.", status_code=403)
        member = _find_member(request.user, data.validated_data)
        if member is None:
            raise ApiError("unknown_member", "No member found with this QR code or id.", status_code=404)
        checkin, outcome = record_checkin(
            user=request.user, member=member, service=service,
            client_uuid=data.validated_data.get("client_uuid"),
        )
        body = {"outcome": outcome, "result": checkin.result, "reason": checkin.reason,
                "checkin": CheckInSerializer(checkin).data}
        return Response(body, status=status.HTTP_201_CREATED if outcome == "created" else status.HTTP_200_OK)


@extend_schema(
    request=SyncSerializer,
    responses=inline_serializer("SyncResponse", {"results": SyncItemResultSerializer(many=True)}),
)
@api_view(["POST"])
@permission_classes([CanCheckIn])
def sync(request):
    """
    Upload check-ins made offline. Safe to resend: an item already stored comes
    back as "duplicate", a same-day second visit as "repeat" (pointing to the
    visit that counts), and nothing is ever stored twice. Each item gets its own result, in the order sent; the
    app removes an item from its queue only once it has a result for it.
    """
    data = SyncSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    items = data.validated_data["items"]
    allowed = {s.pk: s for s in door_services(request.user)}

    results = {}
    # Oldest first, whatever order the phone sent: the earliest visit of a day is the one that counts.
    for item in sorted(items, key=lambda it: it["checked_at"]):
        key = item["client_uuid"]
        service = allowed.get(item["service"])
        member = _find_member(request.user, item) if service else None
        if service is None or member is None:
            stored = CheckIn.objects.filter(client_uuid=key).first()  # maybe sent before
            if stored is not None:
                results[key] = ("duplicate", stored)
            else:
                results[key] = ("invalid", "not_your_service" if service is None else "unknown_member")
            continue
        checkin, outcome = record_checkin(
            user=request.user, member=member, service=service, client_uuid=key,
            checked_at=item["checked_at"], source=item["source"],
        )
        results[key] = (outcome, checkin)

    out = []
    for item in items:  # answer in the order sent
        outcome, value = results[item["client_uuid"]]
        if outcome == "invalid":
            out.append({"client_uuid": item["client_uuid"], "outcome": outcome, "result": None,
                        "reason": value, "checkin": None})
        else:
            out.append({"client_uuid": item["client_uuid"], "outcome": outcome, "result": value.result,
                        "reason": value.reason, "checkin": value.pk})
    return Response({"results": out})


@extend_schema(
    parameters=[OpenApiParameter("service", int, required=True)],
    responses=inline_serializer(
        "ActiveMembers",
        {
            "service": serializers.IntegerField(),
            "today": serializers.DateField(help_text="Today in Yaoundé, per the server."),
            "generated_at": serializers.DateTimeField(),
            "members": ActiveMemberSerializer(many=True),
        },
    ),
)
@api_view(["GET"])
@permission_classes([CanCheckIn])
def active_members(request):
    """
    The list the phone keeps for offline check-in (section 11): every live
    subscription of one service, plus those expired in the last 90 days.
    """
    service_id = parse_int_param(request, "service")
    if not service_id:
        raise ApiError("validation_error", "Choose a service.", status_code=400, details={"service": ["Required."]})
    service = door_services(request.user).filter(pk=service_id).first()
    if service is None:
        raise ApiError("not_your_service", "You do not work the door of this service.", status_code=403)
    now = today()
    subs = (
        door_subscriptions(service)
        .filter(end_date__gte=now - timedelta(days=RECENTLY_EXPIRED_DAYS))
        .select_related("member")
        .order_by("member__name", "id")
        .distinct()
    )
    # One line per member: if they have both their own subscription and a combo,
    # keep the one that lets them in longest (an unfrozen one first).
    best = {}
    for sub in subs:
        current = best.get(sub.member_id)
        key = (sub.status != Subscription.Status.FROZEN, sub.end_date)
        if current is None or key > (current.status != Subscription.Status.FROZEN, current.end_date):
            best[sub.member_id] = sub
    chosen = sorted(best.values(), key=lambda s: (s.member.name, s.id))
    return Response({
        "service": service.pk,
        "today": now,
        "generated_at": timezone.now(),
        "members": ActiveMemberSerializer(chosen, many=True).data,
    })
