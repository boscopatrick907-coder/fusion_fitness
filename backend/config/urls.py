from django.conf import settings
from django.contrib import admin
from django.urls import include, path
from drf_spectacular.views import SpectacularAPIView, SpectacularSwaggerView

from apps.core.views import health, live

api_v1 = [
    path("health", health, name="health"),
    path("health/live", live, name="health-live"),
    path("auth/", include("apps.accounts.urls")),
    path("", include("apps.accounts.staff_urls")),
    path("", include("apps.catalog.urls")),
    path("", include("apps.members.urls")),
    path("", include("apps.subscriptions.urls")),
    path("", include("apps.payments.urls")),
    path("", include("apps.checkins.urls")),
    path("", include("apps.sales.urls")),
    path("", include("apps.reports.urls")),
]

if settings.DEBUG:
    # OpenAPI docs, development only: open http://localhost:8000/api/v1/docs
    api_v1 += [
        path("schema", SpectacularAPIView.as_view(), name="schema"),
        path("docs", SpectacularSwaggerView.as_view(url_name="schema"), name="docs"),
    ]

urlpatterns = [
    path("admin/", admin.site.urls),
    path("api/v1/", include(api_v1)),
]

# Unknown URLs and crashes answer in our JSON error format.
handler404 = "apps.core.exceptions.json_404"
handler500 = "apps.core.exceptions.json_500"
