"""
Every error the API returns has the same shape, so the frontend handles them
in one place:

    {"code": "invalid_credentials", "message": "Wrong phone number or PIN.", "details": {}}

- code:    stable, machine-readable (the frontend can switch on it, translate it)
- message: human-readable, already translated (English or French)
- details: extra info, e.g. which form fields are invalid
"""
import logging

from django.core.exceptions import PermissionDenied as DjangoPermissionDenied
from django.http import Http404, JsonResponse
from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions, status
from rest_framework.response import Response
from rest_framework.views import exception_handler, set_rollback

logger = logging.getLogger(__name__)


class ApiError(exceptions.APIException):
    """
    Raise this for business-rule errors, e.g.
        raise ApiError("account_locked", _("Too many wrong PINs."), status_code=403)
    """

    status_code = status.HTTP_400_BAD_REQUEST

    def __init__(self, code, message, status_code=None, details=None):
        super().__init__(detail=message, code=code)
        self.error_code = code
        self.details = details or {}
        if status_code is not None:
            self.status_code = status_code


def error_body(code, message, details=None):
    return {"code": code, "message": str(message), "details": details or {}}


def api_exception_handler(exc, context):
    # Turn Django's own exceptions into DRF ones so they get the same format.
    if isinstance(exc, Http404):
        exc = exceptions.NotFound()
    elif isinstance(exc, DjangoPermissionDenied):
        exc = exceptions.PermissionDenied()

    response = exception_handler(exc, context)

    if response is None:
        # A bug, not a user mistake. Log the full traceback and answer with a
        # clean 500. set_rollback() undoes the request's database transaction,
        # so nothing half-done is saved.
        set_rollback()
        view = context.get("view")
        logger.exception("unhandled_error", extra={"view": view.__class__.__name__ if view else None})
        return Response(
            error_body("server_error", _("Something went wrong on the server. Please try again.")),
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    if isinstance(exc, ApiError):
        body = error_body(exc.error_code, exc.detail, exc.details)
    elif isinstance(exc, exceptions.ValidationError):
        body = error_body("validation_error", _("Some fields are invalid."), response.data)
    else:
        # NotAuthenticated, PermissionDenied, NotFound, Throttled...
        codes = exc.get_codes()
        code = codes if isinstance(codes, str) else exc.default_code
        detail = response.data.get("detail", "") if isinstance(response.data, dict) else response.data
        body = error_body(code, detail)

    response.data = body
    return response


# Django-level handlers for URLs that do not exist at all (outside DRF views).
def json_404(request, exception=None):
    return JsonResponse(error_body("not_found", _("Not found.")), status=404)


def json_500(request):
    return JsonResponse(
        error_body("server_error", _("Something went wrong on the server. Please try again.")), status=500
    )
