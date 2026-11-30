from django.urls import path

from . import views

urlpatterns = [
    path("staff", views.StaffListCreateView.as_view(), name="staff-list"),
    path("staff/<int:pk>", views.StaffDetailView.as_view(), name="staff-detail"),
]
