from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.permissions import IsStaff
from apps.catalog.models import Service
from apps.catalog.permissions import services_for
from apps.core.exceptions import ApiError
from apps.core.params import parse_choice_param, parse_date_param, parse_int_param
from apps.subscriptions.models import today

from .models import DailySale
from .permissions import CanEnterSales, till_services, visible_sales
from .serializers import CloseSerializer, DailySaleCreateSerializer, DailySaleSerializer, DailySaleUpdateSerializer
from .services import close_sale, correct_sale, enter_sale


class DailySaleListCreateView(generics.ListCreateAPIView):
    serializer_class = DailySaleSerializer

    def get_permissions(self):
        return [CanEnterSales()] if self.request.method == "POST" else [IsStaff()]

    def get_queryset(self):
        qs = visible_sales(self.request.user).select_related("service")
        for name in ("service", "gym"):
            value = parse_int_param(self.request, name)
            if value:
                qs = qs.filter(**{f"{name}_id": value})
        day = parse_date_param(self.request, "date")
        if day:
            qs = qs.filter(date=day)
        date_from, date_to = parse_date_param(self.request, "date_from"), parse_date_param(self.request, "date_to")
        if date_from:
            qs = qs.filter(date__gte=date_from)
        if date_to:
            qs = qs.filter(date__lte=date_to)
        state = parse_choice_param(self.request, "status", DailySale.Status.values)
        if state:
            qs = qs.filter(status=state)
        return qs

    @extend_schema(request=DailySaleCreateSerializer, responses={201: DailySaleSerializer})
    def post(self, request, *args, **kwargs):
        """Enter a day's takings for a cafeteria or car wash service."""
        data = DailySaleCreateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        service_id = data.validated_data["service"]
        service = till_services(request.user).filter(pk=service_id).first()
        if service is None:
            mine = services_for(request.user).filter(pk=service_id).first()
            if mine is not None and mine.type != Service.ServiceType.DAILY_SALES:
                raise ApiError("not_daily_sales", "This service does not record daily sales.", status_code=400)
            if mine is not None:
                raise ApiError("service_unavailable", "This service is not active.", status_code=400)
            raise ApiError("not_your_service", "You do not keep the till for this service.", status_code=403)
        sale = enter_sale(
            user=request.user, service=service, day=data.validated_data.get("date") or today(),
            amounts=data.validated_data,
        )
        return Response(DailySaleSerializer(sale).data, status=status.HTTP_201_CREATED)


class DailySaleDetailView(generics.RetrieveAPIView):
    serializer_class = DailySaleSerializer
    permission_classes = [IsStaff]
    http_method_names = ["get", "patch", "head", "options"]

    def get_queryset(self):
        return visible_sales(self.request.user).select_related("service")

    def get_permissions(self):
        return [CanEnterSales()] if self.request.method == "PATCH" else [IsStaff()]

    @extend_schema(request=DailySaleUpdateSerializer, responses=DailySaleSerializer)
    def patch(self, request, pk):
        """Correct a day. Closed days: main manager only, with a reason."""
        data = DailySaleUpdateSerializer(data=request.data)
        data.is_valid(raise_exception=True)
        changes = {k: v for k, v in data.validated_data.items() if k != "reason"}
        sale = correct_sale(
            user=request.user, sale_id=pk, changes=changes, reason=data.validated_data["reason"],
            visible=visible_sales(request.user),
        )
        return Response(DailySaleSerializer(sale).data)


@extend_schema(request=CloseSerializer, responses=DailySaleSerializer)
@api_view(["POST"])
@permission_classes([CanEnterSales])
def close(request, pk):
    """Close the day with the cash counted in the drawer."""
    data = CloseSerializer(data=request.data)
    data.is_valid(raise_exception=True)
    sale = close_sale(
        user=request.user, sale_id=pk, counted_cash=data.validated_data["counted_cash"],
        visible=visible_sales(request.user),
    )
    return Response(DailySaleSerializer(sale).data)
