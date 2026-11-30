from django.urls import path

from . import views

urlpatterns = [
    path("checkins", views.CheckInListCreateView.as_view(), name="checkin-list"),
    path("checkins/sync", views.sync, name="checkin-sync"),
    path("checkins/active-members", views.active_members, name="checkin-active-members"),
]
