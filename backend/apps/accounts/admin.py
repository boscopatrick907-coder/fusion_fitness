from django.contrib import admin

from .models import User


@admin.register(User)
class UserAdmin(admin.ModelAdmin):
    """Developer view. Staff are managed through the app (Staff screen), not here."""

    list_display = ["name", "phone", "role", "organization", "is_active", "locked_until"]
    list_filter = ["role", "is_active", "organization"]
    search_fields = ["name", "phone"]
    exclude = ["password", "user_permissions", "groups"]
    readonly_fields = ["last_login", "failed_login_attempts", "created_at", "updated_at"]
