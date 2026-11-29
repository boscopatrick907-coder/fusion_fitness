from django.apps import AppConfig


class AccountsConfig(AppConfig):
    name = "apps.accounts"
    label = "accounts"

    def ready(self):
        # Registers the "Bearer token" security scheme in the OpenAPI docs.
        from . import schema  # noqa: F401
