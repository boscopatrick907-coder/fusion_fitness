"""
Phone numbers are how we find people (staff login, duplicate members), so the
same number must always be stored the same way. We store E.164: "+237690000000".
"""
import re

from django.core.exceptions import ValidationError
from django.utils.translation import gettext_lazy as _

CAMEROON_CODE = "237"
_E164 = re.compile(r"^\+[1-9]\d{7,14}$")


def normalize_phone(raw):
    """
    Turn what a person types into the stored format.

        "6 90 00 00 00"     -> "+237690000000"   (local Cameroon number, 9 digits)
        "237690000000"      -> "+237690000000"
        "00237 690-000-000" -> "+237690000000"
        "+33 6 12 34 56 78" -> "+33612345678"    (foreign numbers are kept)

    Raises ValidationError if it does not look like a phone number.
    """
    if raw is None:
        raise ValidationError(_("Phone number is required."), code="invalid_phone")
    text = re.sub(r"[\s\-\.\(\)]", "", str(raw))
    if text.startswith("00"):
        text = "+" + text[2:]
    if re.fullmatch(r"\d{9}", text):
        text = "+" + CAMEROON_CODE + text
    elif re.fullmatch(CAMEROON_CODE + r"\d{9}", text):
        text = "+" + text
    if not _E164.match(text):
        raise ValidationError(_("Enter a valid phone number."), code="invalid_phone")
    return text
