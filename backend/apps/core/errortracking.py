"""
Error tracking (Sentry, free plan is enough). Off unless SENTRY_DSN is set.

Only crashes are sent (unhandled errors and log lines at ERROR level), never
request bodies, cookies or headers: a login request carries a PIN.
"""


def init_error_tracking(dsn, environment="production", release=None):
    """Start Sentry if a DSN is given. Returns True when it was started."""
    if not dsn:
        return False
    import sentry_sdk
    from sentry_sdk.integrations.django import DjangoIntegration

    sentry_sdk.init(
        dsn=dsn,
        integrations=[DjangoIntegration()],
        environment=environment,
        release=release or None,
        send_default_pii=False,          # no user ids, IPs, cookies
        max_request_body_size="never",   # never send request bodies (PINs, phones)
        traces_sample_rate=0.0,          # errors only, no performance data (keeps the free quota)
    )
    return True
