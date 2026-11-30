from django.contrib import admin

from .models import Plan, Service, UserService


@admin.register(Service)
class ServiceAdmin(admin.ModelAdmin):
    list_display = ["name", "type", "gym", "active"]
    list_filter = ["type", "active", "gym"]
    search_fields = ["name"]


@admin.register(Plan)
class PlanAdmin(admin.ModelAdmin):
    list_display = ["name", "service", "duration_days", "price", "active"]
    list_filter = ["active", "service"]
    search_fields = ["name"]


@admin.register(UserService)
class UserServiceAdmin(admin.ModelAdmin):
    list_display = ["user", "service", "created_at"]
    list_filter = ["service"]
