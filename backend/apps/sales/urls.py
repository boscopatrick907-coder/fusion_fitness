from django.urls import path

from . import views

urlpatterns = [
    path("daily-sales", views.DailySaleListCreateView.as_view(), name="daily-sale-list"),
    path("daily-sales/<int:pk>", views.DailySaleDetailView.as_view(), name="daily-sale-detail"),
    path("daily-sales/<int:pk>/close", views.close, name="daily-sale-close"),
]
