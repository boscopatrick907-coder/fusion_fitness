from django.contrib.auth.backends import ModelBackend

from apps.core.exceptions import ApiError

from .services import login_with_pin


class PhonePinBackend(ModelBackend):
    """
    Lets the Django admin log in with phone + PIN, using the same lockout rules
    as the API. (The API itself calls login_with_pin directly.)
    """

    def authenticate(self, request, username=None, password=None, **kwargs):
        if username is None or password is None:
            return None
        try:
            return login_with_pin(phone=username, pin=password)
        except ApiError:
            return None
