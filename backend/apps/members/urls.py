from django.urls import path

from . import views

urlpatterns = [
    path("members", views.MemberListCreateView.as_view(), name="member-list"),
    path("members/<int:pk>", views.MemberDetailView.as_view(), name="member-detail"),
    path("members/<int:pk>/regenerate-qr", views.regenerate_qr, name="member-regenerate-qr"),
]
