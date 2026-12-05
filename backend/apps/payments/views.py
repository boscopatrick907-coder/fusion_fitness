from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.models import User
from apps.accounts.permissions import HasRole, IsStaff
from apps.core.exceptions import ApiError
from apps.core.params import parse_choice_param, parse_int_param

from .models import Payment
from .permissions import visible_payments
from .serializers import (
    CancelPaymentSerializer,
    PaymentDetailSerializer,
    PaymentSerializer,
    RentalPaymentSerializer,
    SessionSaleSerializer,
)
from .services import cancel_payment, record_rental_payment, sell_session


class CanRecordPayments(HasRole):
    """Main and service managers record money. The owner only reads (open decision, CLAUDE.md 16)."""

    allowed_roles = (User.Role.MAIN_MANAGER, User.Role.SERVICE_MANAGER)


class PaymentListView(generics.ListAPIView):
    """
    Subscription payments are created when a subscription is sold or renewed
    (POST /subscriptions, POST /subscriptions/{id}/renew). POST here is only for
    rental services such as the hall, where the amount is agreed each time.
    """

    serializer_class = PaymentSerializer

    def get_permissions(self):
        return [CanRecordPayments()] if self.request.method == "POST" else [IsStaff()]

    def get_queryset(self):
        qs = visible_payments(self.request.user).select_related("member", "service")
        for name in ("member", "subscription", "service", "gym"):
            value = parse_int_param(self.request, name)
            if value:
                qs = qs.filter(**{f"{name}_id": value})
        for name, choices in (("status", Payment.Status.values), ("method", Payment.Method.values),
                              ("kind", Payment.Kind.values)):
            value = parse_choice_param(self.request, name, choices)
            if value:
                qs = qs.filter(**{name: value})
        return qs

    @extend_schema(request=RentalPaymentSerializer, responses={201: PaymentSerializer})
    def post(self, request, *args, **kwargs):
        data = RentalPaymentSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        payment = record_rental_payment(user=request.user, **data.validated_data)
        response = Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)
        if getattr(payment, "replayed", False):
            response["Idempotent-Replayed"] = "true"  # a retry: nothing new was recorded
        return response


@extend_schema(request=SessionSaleSerializer, responses={201: PaymentSerializer})
@api_view(["POST"])
@permission_classes([CanRecordPayments])
def sell_single_session(request):
    """One visit today (the "séance"): price from the plan, name optional, no registration fee."""
    from apps.catalog.models import Plan
    from apps.members.permissions import visible_members

    data = SessionSaleSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    values = dict(data.validated_data)
    plan = Plan.objects.select_related("service", "service__gym").filter(pk=values.pop("plan")).first()
    if plan is None:
        raise ApiError("not_found", "Plan not found.", status_code=404)
    member_id = values.pop("member")
    member = None
    if member_id:
        member = visible_members(request.user).filter(pk=member_id).first()
        if member is None:
            raise ApiError("not_found", "Member not found.", status_code=404)
    payment = sell_session(user=request.user, plan=plan, member=member, **values)
    response = Response(PaymentSerializer(payment).data, status=status.HTTP_201_CREATED)
    if getattr(payment, "replayed", False):
        response["Idempotent-Replayed"] = "true"
    return response


class PaymentDetailView(generics.RetrieveAPIView):
    serializer_class = PaymentDetailSerializer
    permission_classes = [IsStaff]

    def get_queryset(self):
        return visible_payments(self.request.user).select_related(
            "member", "service", "subscription", "subscription__plan"
        )


@extend_schema(request=CancelPaymentSerializer, responses=PaymentSerializer)
@api_view(["POST"])
@permission_classes([IsStaff])
def cancel(request, pk):
    """Cancel a payment with a reason (rule 6). It is kept, never deleted."""
    data = CancelPaymentSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    payment = cancel_payment(user=request.user, payment_id=pk, reason=data.validated_data["reason"])
    return Response(PaymentSerializer(payment).data)
