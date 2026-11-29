from datetime import timedelta

from django.utils import timezone
from django.utils.translation import gettext_lazy as _
from rest_framework import authentication, exceptions

from .models import AuthToken, hash_token

# Only write last_used_at every few minutes, not on every request.
LAST_USED_RESOLUTION = timedelta(minutes=5)


class TokenAuthentication(authentication.BaseAuthentication):
    """Reads "Authorization: Bearer <token>" and finds the matching user."""

    keyword = "Bearer"

    def authenticate(self, request):
        parts = authentication.get_authorization_header(request).split()
        if not parts or parts[0].lower() != self.keyword.lower().encode():
            return None  # no token: the request is anonymous
        if len(parts) != 2:
            raise exceptions.AuthenticationFailed(_("Invalid Authorization header."))

        try:
            raw = parts[1].decode()
            token = AuthToken.objects.select_related("user").get(key_hash=hash_token(raw))
        except (UnicodeError, AuthToken.DoesNotExist):
            raise exceptions.AuthenticationFailed(_("Invalid or expired session. Please log in again."))

        if token.is_expired() or not token.user.is_active:
            raise exceptions.AuthenticationFailed(_("Invalid or expired session. Please log in again."))

        now = timezone.now()
        if token.last_used_at is None or now - token.last_used_at > LAST_USED_RESOLUTION:
            AuthToken.objects.filter(pk=token.pk).update(last_used_at=now)

        return token.user, token

    def authenticate_header(self, request):
        # Makes DRF answer 401 (not 403) when the token is missing or wrong.
        return self.keyword
