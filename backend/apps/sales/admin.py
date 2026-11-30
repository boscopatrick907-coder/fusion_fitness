from django.contrib import admin

from .models import DailySale


@admin.register(DailySale)
class DailySaleAdmin(admin.ModelAdmin):
    """Read-only: takings change only through the API, with audit."""

    list_display = ["date", "service", "amount_cash", "amount_momo", "amount_orange", "difference", "status"]
    list_filter = ["status", "service"]

    def has_add_permission(self, request):
        return False

    def has_change_permission(self, request, obj=None):
        return False

    def has_delete_permission(self, request, obj=None):
        return False
