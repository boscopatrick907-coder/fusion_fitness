"""
Reading filters from the address (?gym=3&active=true) safely.

A filter typed by hand or by a buggy app (?gym=abc) must give a clear 400
error, never a server crash (500).
"""
from django.utils.translation import gettext_lazy as _
from rest_framework import exceptions


def parse_int_param(request, name):
    """Optional positive whole number (an id), or None when absent."""
    raw = request.query_params.get(name)
    if raw is None or raw.strip() == "":
        return None
    raw = raw.strip()
    if not raw.isdigit() or int(raw) <= 0:
        raise exceptions.ValidationError({name: [_("Must be a positive whole number.")]})
    return int(raw)


def parse_bool_param(request, name):
    """Optional true/false (also 1/0, yes/no), or None when absent."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    lowered = raw.strip().lower()
    if lowered in ("true", "1", "yes"):
        return True
    if lowered in ("false", "0", "no"):
        return False
    raise exceptions.ValidationError({name: [_("Must be true or false.")]})


def parse_choice_param(request, name, choices):
    """Optional value that must be one of `choices`, or None when absent."""
    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    if raw not in choices:
        raise exceptions.ValidationError({name: [_("Must be one of: %s.") % ", ".join(choices)]})
    return raw


def parse_date_param(request, name):
    """Optional date as YYYY-MM-DD, or None when absent."""
    from datetime import date

    raw = request.query_params.get(name)
    if raw is None or raw == "":
        return None
    try:
        return date.fromisoformat(raw.strip())
    except ValueError:
        raise exceptions.ValidationError({name: [_("Use the format YYYY-MM-DD.")]})
