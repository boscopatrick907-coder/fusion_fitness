from django.contrib import admin

from .models import Member


@admin.register(Member)
class MemberAdmin(admin.ModelAdmin):
    list_display = ["name", "phone", "gym", "organization", "created_at"]
    list_filter = ["gym", "organization"]
    search_fields = ["name", "phone"]
