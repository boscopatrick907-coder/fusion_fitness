from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema, inline_serializer
from rest_framework import generics, serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.permissions import IsStaffOrCoach, gyms_for
from apps.catalog.models import Plan
from apps.core.exceptions import ApiError
from apps.core.params import parse_choice_param, parse_int_param
from apps.members.models import Member
from apps.payments.serializers import PaymentSerializer

from .models import EXPIRING_SOON_DAYS, Subscription, today
from .permissions import CanWriteSubscriptions, visible_subscriptions
from .serializers import RenewSubscriptionSerializer, SellSubscriptionSerializer, SubscriptionSerializer
from .services import renew_subscription, sell_subscription

SaleResponse = inline_serializer(
    "SubscriptionSale",
    {
        "subscription": SubscriptionSerializer(),
        "payment": PaymentSerializer(),
        "registration_payment": PaymentSerializer(allow_null=True),
        "total": serializers.IntegerField(help_text="FCFA to collect: payment plus registration fee."),
    },
)


def _sale_response(subscription, payment, status_code, registration=None):
    """Same body for a first request and a retried one; a retry is marked by a header."""
    response = Response(
        {
            "subscription": SubscriptionSerializer(subscription).data,
            "payment": PaymentSerializer(payment).data,
            "registration_payment": PaymentSerializer(registration).data if registration else None,
            "total": payment.amount + (registration.amount if registration else 0),
        },
        status=status_code,
    )
    if getattr(payment, "replayed", False):
        response["Idempotent-Replayed"] = "true"
    return response


def _plan_or_error(plan_id):
    plan = Plan.objects.select_related("service", "service__gym").filter(pk=plan_id).first()
    if plan is None:
        raise ApiError("not_found", "Plan not found.", status_code=404)
    return plan


class SubscriptionListCreateView(generics.ListCreateAPIView):
    serializer_class = SubscriptionSerializer

    def get_permissions(self):
        return [CanWriteSubscriptions()] if self.request.method == "POST" else [IsStaffOrCoach()]

    def get_queryset(self):
        qs = visible_subscriptions(self.request.user).select_related("member", "service", "plan")
        for name in ("member", "service", "gym"):
            value = parse_int_param(self.request, name)
            if value:
                qs = qs.filter(**{f"{name}_id": value})
        # ?state=active|expiring_soon|expired: computed from dates (Yaoundé time)
        state = parse_choice_param(self.request, "state", ["active", "expiring_soon", "expired"])
        if state:
            from datetime import timedelta

            now = today()
            live = qs.filter(status=Subscription.Status.ACTIVE)
            soon = now + timedelta(days=EXPIRING_SOON_DAYS)
            qs = {
                "active": live.filter(end_date__gt=soon),
                "expiring_soon": live.filter(end_date__gte=now, end_date__lte=soon),
                "expired": live.filter(end_date__lt=now),
            }[state]
        return qs

    @extend_schema(request=SellSubscriptionSerializer, responses={201: SaleResponse})
    def post(self, request, *args, **kwargs):
        """Sell a subscription starting today; the payment is recorded at the same time."""
        data = SellSubscriptionSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        member = get_object_or_404(
            Member.objects.filter(gym__in=gyms_for(request.user)), pk=data.validated_data["member"]
        )
        plan = _plan_or_error(data.validated_data["plan"])
        subscription, payment, registration = sell_subscription(
            user=request.user, member=member, plan=plan, method=data.validated_data["method"],
            client_uuid=data.validated_data["client_uuid"],
        )
        return _sale_response(subscription, payment, status.HTTP_201_CREATED, registration)


class SubscriptionDetailView(generics.RetrieveAPIView):
    serializer_class = SubscriptionSerializer
    permission_classes = [IsStaffOrCoach]

    def get_queryset(self):
        return visible_subscriptions(self.request.user).select_related("member", "service", "plan")


@extend_schema(request=RenewSubscriptionSerializer, responses={200: SaleResponse})
@api_view(["POST"])
@permission_classes([CanWriteSubscriptions])
def renew(request, pk):
    """Extend a subscription (rule 3) and record its payment."""
    data = RenewSubscriptionSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    plan = _plan_or_error(data.validated_data["plan"]) if "plan" in data.validated_data else None
    subscription, payment = renew_subscription(
        user=request.user, subscription_id=pk, method=data.validated_data["method"], plan=plan,
        client_uuid=data.validated_data["client_uuid"],
    )
    return _sale_response(subscription, payment, status.HTTP_200_OK)
