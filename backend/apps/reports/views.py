from drf_spectacular.utils import OpenApiParameter, extend_schema, inline_serializer
from rest_framework import serializers
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import IsStaff
from apps.catalog.models import Service
from apps.catalog.permissions import resolve_gym_for_user, services_for
from apps.core.exceptions import ApiError
from apps.core.params import parse_date_param, parse_int_param
from apps.subscriptions.models import today

from .services import build_dashboard

_money = inline_serializer("Money", {
    "total": serializers.IntegerField(), "cash": serializers.IntegerField(),
    "mtn_momo": serializers.IntegerField(), "orange_money": serializers.IntegerField(),
})


@extend_schema(
    parameters=[
        OpenApiParameter("gym", int, description="Needed only if you have several gyms."),
        OpenApiParameter("date", str, description="YYYY-MM-DD; defaults to today in Yaoundé."),
    ],
    responses=inline_serializer("Dashboard", {
        "gym": inline_serializer("DashGym", {"id": serializers.IntegerField(), "name": serializers.CharField()}),
        "date": serializers.DateField(),
        "month_start": serializers.DateField(),
        "totals": inline_serializer("DashTotals", {"today": _money, "month": _money}),
        "cancelled_today": inline_serializer("DashCancelled", {
            "count": serializers.IntegerField(), "amount": serializers.IntegerField()}),
        "checkins_today": inline_serializer("DashCheckins", {
            "accepted": serializers.IntegerField(), "rejected": serializers.IntegerField()}),
        "services": serializers.ListField(child=serializers.DictField()),
        "expiring": inline_serializer("DashExpiring", {
            "count": serializers.IntegerField(), "members": serializers.ListField(child=serializers.DictField())}),
    }),
)
@api_view(["GET"])
@permission_classes([IsStaff])
def dashboard(request):
    """
    Revenue today and this month per service (FCFA, by payment method),
    subscriptions expiring in the next 7 days, and today's check-ins.
    Owner and main manager: the whole gym. Service manager: only their services.
    """
    user = request.user
    gym = resolve_gym_for_user(user, parse_int_param(request, "gym"))
    day = parse_date_param(request, "date") or today()
    if day > today():
        raise ApiError("date_in_future", "Choose today or an earlier day.", status_code=400)
    if user.role in (User.Role.OWNER, User.Role.MAIN_MANAGER):
        services = Service.objects.filter(gym=gym)
    else:
        services = services_for(user).filter(gym=gym)
    return Response(build_dashboard(gym=gym, services=services, day=day))
