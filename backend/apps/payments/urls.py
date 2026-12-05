from django.urls import path

from . import views

urlpatterns = [
    path("payments", views.PaymentListView.as_view(), name="payment-list"),
    path("payments/sessions", views.sell_single_session, name="payment-session"),
    path("payments/<int:pk>", views.PaymentDetailView.as_view(), name="payment-detail"),
    path("payments/<int:pk>/cancel", views.cancel, name="payment-cancel"),
]
