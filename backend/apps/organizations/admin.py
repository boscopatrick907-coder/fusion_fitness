from django.contrib import admin

from .models import Gym, Organization


@admin.register(Organization)
class OrganizationAdmin(admin.ModelAdmin):
    list_display = ["name", "created_at"]


@admin.register(Gym)
class GymAdmin(admin.ModelAdmin):
    list_display = ["name", "city", "organization", "active"]
    list_filter = ["active", "organization"]
