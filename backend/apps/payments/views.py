from drf_spectacular.utils import extend_schema
from rest_framework import generics
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.permissions import IsStaff
from apps.core.params import parse_choice_param, parse_int_param

from .models import Payment
from .permissions import visible_payments
from .serializers import CancelPaymentSerializer, PaymentSerializer
from .services import cancel_payment


class PaymentListView(generics.ListAPIView):
    """
    Payments are created when a subscription is sold or renewed
    (POST /subscriptions, POST /subscriptions/{id}/renew), so this list is read-only.
    """

    serializer_class = PaymentSerializer
    permission_classes = [IsStaff]

    def get_queryset(self):
        qs = visible_payments(self.request.user).select_related("member", "service")
        for name in ("member", "subscription", "service", "gym"):
            value = parse_int_param(self.request, name)
            if value:
                qs = qs.filter(**{f"{name}_id": value})
        for name, choices in (("status", Payment.Status.values), ("method", Payment.Method.values)):
            value = parse_choice_param(self.request, name, choices)
            if value:
                qs = qs.filter(**{name: value})
        return qs


class PaymentDetailView(generics.RetrieveAPIView):
    serializer_class = PaymentSerializer
    permission_classes = [IsStaff]

    def get_queryset(self):
        return visible_payments(self.request.user).select_related("member", "service")


@extend_schema(request=CancelPaymentSerializer, responses=PaymentSerializer)
@api_view(["POST"])
@permission_classes([IsStaff])
def cancel(request, pk):
    """Cancel a payment with a reason (rule 6). It is kept, never deleted."""
    data = CancelPaymentSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    payment = cancel_payment(user=request.user, payment_id=pk, reason=data.validated_data["reason"])
    return Response(PaymentSerializer(payment).data)
