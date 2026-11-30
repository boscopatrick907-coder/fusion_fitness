import re

from django.db.models import Q
from django.shortcuts import get_object_or_404
from drf_spectacular.utils import extend_schema
from rest_framework import generics, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.accounts.permissions import gyms_for
from apps.catalog.permissions import resolve_gym_for_user

from .models import Member
from .permissions import CanReadMembers, CanWriteMembers
from .serializers import MemberCreateSerializer, MemberSerializer, MemberUpdateSerializer
from .services import regenerate_member_qr, register_member, update_member


class MemberListCreateView(generics.ListCreateAPIView):
    serializer_class = MemberSerializer

    def get_permissions(self):
        if self.request.method == "POST":
            return [CanWriteMembers()]
        return [CanReadMembers()]

    def get_queryset(self):
        qs = Member.objects.filter(gym__in=gyms_for(self.request.user))
        gym_id = self.request.query_params.get("gym")
        if gym_id:
            qs = qs.filter(gym_id=gym_id)

        search = (self.request.query_params.get("search") or "").strip()
        if search:
            phone_query = re.sub(r"[\s\-\.\(\)]", "", search)
            condition = Q(name__icontains=search) | Q(phone__icontains=search)
            if phone_query:
                condition |= Q(phone__icontains=phone_query)
            qs = qs.filter(condition)
        return qs

    @extend_schema(request=MemberCreateSerializer, responses={201: MemberSerializer, 200: MemberSerializer})
    def post(self, request, *args, **kwargs):
        serializer = MemberCreateSerializer(data=request.data)
        serializer.is_valid(raise_exception=True)
        gym = resolve_gym_for_user(request.user, serializer.validated_data.get("gym"))
        member, created = register_member(
            user=request.user,
            gym=gym,
            name=serializer.validated_data["name"],
            phone=serializer.validated_data["phone"],
            photo=serializer.validated_data.get("photo", ""),
        )
        code = status.HTTP_201_CREATED if created else status.HTTP_200_OK
        return Response(MemberSerializer(member).data, status=code)


class MemberDetailView(generics.RetrieveUpdateAPIView):
    http_method_names = ["get", "patch", "head", "options"]
    serializer_class = MemberSerializer

    def get_permissions(self):
        if self.request.method == "PATCH":
            return [CanWriteMembers()]
        return [CanReadMembers()]

    def get_queryset(self):
        return Member.objects.filter(gym__in=gyms_for(self.request.user))

    @extend_schema(request=MemberUpdateSerializer, responses={200: MemberSerializer})
    def patch(self, request, *args, **kwargs):
        member = self.get_object()
        serializer = MemberUpdateSerializer(data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        member = update_member(user=request.user, member=member, validated_data=serializer.validated_data)
        return Response(MemberSerializer(member).data)


@extend_schema(request=None, responses=MemberSerializer)
@api_view(["POST"])
@permission_classes([CanWriteMembers])
def regenerate_qr(request, pk):
    """Issue a new QR token for a member (e.g. if their card was lost)."""
    member = get_object_or_404(Member.objects.filter(gym__in=gyms_for(request.user)), pk=pk)
    member = regenerate_member_qr(user=request.user, member=member)
    return Response(MemberSerializer(member).data)
