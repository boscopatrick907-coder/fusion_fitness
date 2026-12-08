from django.urls import path

from . import followups, views

urlpatterns = [
    path("subscriptions", views.SubscriptionListCreateView.as_view(), name="subscription-list"),
    path("subscriptions/<int:pk>", views.SubscriptionDetailView.as_view(), name="subscription-detail"),
    path("subscriptions/<int:pk>/renew", views.renew, name="subscription-renew"),
    # "Relances": members to contact on WhatsApp.
    path("follow-ups", followups.FollowUpListView.as_view(), name="follow-up-list"),
    path("follow-ups/counts", followups.follow_up_counts, name="follow-up-counts"),
    path("follow-ups/templates", followups.follow_up_templates, name="follow-up-templates"),
]
