"""Settings for the automated tests (`pytest`)."""
from .dev import *  # noqa: F401,F403

# Hashing PINs on purpose is slow (that is what makes it safe). Tests create
# many users, so use a fast hasher here only. Production keeps PBKDF2.
PASSWORD_HASHERS = ["django.contrib.auth.hashers.MD5PasswordHasher"]
