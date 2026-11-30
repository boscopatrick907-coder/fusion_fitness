from django.urls import path

from . import views

urlpatterns = [
    path("subscriptions", views.SubscriptionListCreateView.as_view(), name="subscription-list"),
    path("subscriptions/<int:pk>", views.SubscriptionDetailView.as_view(), name="subscription-detail"),
    path("subscriptions/<int:pk>/renew", views.renew, name="subscription-renew"),
]
