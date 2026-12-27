"""Fail-closed environment validation for the TellMeToo Python lab backend.

This codebase is a synthetic-identity laboratory, not a production service:
the real deployment target is the Worker/D1 port with managed secrets.  The
rules here therefore separate lab from everything else instead of trying to
make the lab production-safe:

* ``TELLMETOO_ENV``, when set, must be exactly ``"lab"``.  ``prod``,
  ``production``, ``staging`` and any typo refuse to start, so a lab binary
  can never be pointed at a real environment by a stray variable.  The
  server CLI additionally requires it to be set explicitly.
* Secrets are validated for shape and obvious weakness and are never echoed
  in errors, logs or summaries: :class:`ConfigError` carries only a stable
  code and the variable *name*.
* Numeric/boolean knobs that are present but malformed are an error, never
  silently clamped or defaulted: a typo must not quietly widen a rate limit,
  a retention window or an AI budget.  Absent knobs keep their documented
  defaults; in-range values are used as given.
* The AI provider URL must be public HTTPS: no credentials, no fragment, no
  loopback/private/link-local/reserved IP literal, no ``localhost`` /
  ``*.local`` / ``*.internal`` host.  (DNS rebinding to a private address
  cannot be ruled out here; the provider host is operator-chosen config,
  not user input, and redirects are re-validated in ``ai_triage``.)
"""
import ipaddress
import re
from urllib.parse import urlsplit

LAB_ENV = "lab"


class ConfigError(ValueError):
    """Stable, secret-free configuration failure (code + variable name)."""

    def __init__(self, code, variable):
        super().__init__(f"{code}:{variable}")
        self.code = code
        self.variable = variable


def require_lab_environment(env, explicit=False):
    """Refuse any non-lab environment label; optionally require the label."""
    value = env.get("TELLMETOO_ENV")
    if value is None:
        if explicit:
            raise ConfigError("lab_environment_required", "TELLMETOO_ENV")
        return
    if value != LAB_ENV:
        raise ConfigError("non_lab_environment_refused", "TELLMETOO_ENV")


def _weak_key(raw):
    # A generated 32-byte key has ~28 distinct bytes; fewer than 12, a single
    # repeated byte, or a plain ascending/descending run means a placeholder
    # or hand-typed value, not a secret.
    if len(set(raw)) < 12:
        return True
    diffs = {(b - a) % 256 for a, b in zip(raw, raw[1:])}
    return len(diffs) == 1


def parse_lab_key(env, variable="QNA_LAB_KEY"):
    """Return the 32-byte lab key or raise ConfigError (never echoes it)."""
    value = env.get(variable)
    if value is None or value == "":
        raise ConfigError("secret_required", variable)
    if not isinstance(value, str) or not re.fullmatch(r"[0-9a-fA-F]{64}", value):
        raise ConfigError("secret_malformed", variable)
    raw = bytes.fromhex(value)
    if _weak_key(raw):
        raise ConfigError("secret_too_weak", variable)
    return raw


def validate_key_bytes(raw, variable="QNA_LAB_KEY"):
    if not isinstance(raw, (bytes, bytearray)) or len(raw) != 32:
        raise ConfigError("secret_malformed", variable)
    if _weak_key(bytes(raw)):
        raise ConfigError("secret_too_weak", variable)
    return bytes(raw)


def parse_bool(env, variable, default=False):
    value = env.get(variable)
    if value is None:
        return default
    if value == "1":
        return True
    if value == "0":
        return False
    raise ConfigError("boolean_malformed", variable)


def parse_int(env, variable, default, lo, hi):
    value = env.get(variable)
    if value is None:
        return default
    if isinstance(value, bool) or not re.fullmatch(r"-?[0-9]{1,10}", str(value)):
        raise ConfigError("integer_malformed", variable)
    number = int(value)
    if not lo <= number <= hi:
        raise ConfigError("integer_out_of_range", variable)
    return number


def _host_is_public(host):
    if not host or len(host) > 253 or "_" in host:
        return False
    host = host.rstrip(".").lower()
    if host in ("localhost",) or host.endswith((".local", ".internal",
                                                ".localhost", ".home", ".lan")):
        return False
    try:
        ip = ipaddress.ip_address(host)
    except ValueError:
        # A DNS name: require at least one dot so bare intranet names and
        # single-label hosts never receive provider traffic.
        return "." in host and all(
            re.fullmatch(r"[a-z0-9]([a-z0-9-]*[a-z0-9])?", label)
            for label in host.split("."))
    return ip.is_global and not ip.is_multicast


def validate_provider_url(url, variable="AI_TRIAGE_URL"):
    """Public-HTTPS-only provider URL; raises ConfigError otherwise."""
    if not isinstance(url, str) or len(url) > 2048 or any(
            ord(c) <= 0x20 or ord(c) == 0x7F for c in url):
        raise ConfigError("provider_url_malformed", variable)
    parts = urlsplit(url)
    try:
        port = parts.port
    except ValueError:
        raise ConfigError("provider_url_malformed", variable) from None
    if (parts.scheme != "https" or parts.username or parts.password
            or parts.fragment or not _host_is_public(parts.hostname or "")
            or (port is not None and not 1 <= port <= 65535)):
        raise ConfigError("provider_url_refused", variable)
    return url


def validate_ai_env(env):
    """Validate AI triage config; returns (enabled, key, url, model).

    Disabled (absent/``0``) needs nothing else.  Enabled requires a complete,
    well-formed triple: partial config is an error here, and ``ai_triage``
    turns it into its rule-based fallback rather than calling a provider.
    """
    enabled = parse_bool(env, "AI_TRIAGE_ENABLED", default=False)
    if not enabled:
        return False, None, None, None
    key = env.get("AI_TRIAGE_API_KEY")
    if not key:
        raise ConfigError("secret_required", "AI_TRIAGE_API_KEY")
    if (not isinstance(key, str) or not 8 <= len(key) <= 512
            or any(ord(c) <= 0x20 or ord(c) == 0x7F for c in key)):
        raise ConfigError("secret_malformed", "AI_TRIAGE_API_KEY")
    url = env.get("AI_TRIAGE_URL")
    if not url:
        raise ConfigError("provider_url_required", "AI_TRIAGE_URL")
    validate_provider_url(url)
    model = env.get("AI_TRIAGE_MODEL")
    if not model:
        raise ConfigError("model_required", "AI_TRIAGE_MODEL")
    if (not isinstance(model, str) or not 1 <= len(model) <= 128
            or any(ord(c) <= 0x20 or ord(c) == 0x7F for c in model)):
        raise ConfigError("model_malformed", "AI_TRIAGE_MODEL")
    # Optional knobs are validated even though ai_triage/automations read
    # them again, so a malformed value fails before any provider call.
    parse_int(env, "AI_TRIAGE_TIMEOUT_MS", 3000, 250, 5000)
    parse_int(env, "AI_TRIAGE_DAILY_LIMIT", 200, 1, 1000)
    parse_bool(env, "AI_TRIAGE_INCLUDE_PRIVATE", default=False)
    return True, key, url, model
