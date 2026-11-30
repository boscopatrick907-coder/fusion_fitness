from django.urls import path

from . import views

urlpatterns = [
    path("services", views.ServiceListCreateView.as_view(), name="service-list"),
    path("services/<int:pk>", views.ServiceDetailView.as_view(), name="service-detail"),
    path("plans", views.PlanListCreateView.as_view(), name="plan-list"),
    path("plans/<int:pk>", views.PlanDetailView.as_view(), name="plan-detail"),
]
