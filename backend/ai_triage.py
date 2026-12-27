"""In-app AI moderation triage for TellMeToo (Ahmed architecture, 2026-12-27).

Principle: AI lives inside the application as an API call the server makes
itself; no agent is needed at request time and the app keeps running if Muse
disappears. This module mirrors the Worker implementation in
``worker-d1/worker.mjs`` (``aiTriage``/``ruleTriage``/``redactForAi``).

Hard rules, enforced here and covered by ``test_automations.py``:
* Output is queue priority + labels for a HUMAN reviewer only. It can only
  raise priority, never lower a deterministic rule hit, never publish, never
  close a case and never change visibility (private never becomes public).
* The provider key comes only from a server environment variable
  (``AI_TRIAGE_API_KEY``); never from a client, never committed to the repo.
* No key / disabled / quota / timeout / bad response => deterministic
  rule-based fallback, so moderation keeps working at zero cost.
* PII minimisation: only redacted, truncated text is sent; no ids, no
  sender/recipient. Private-visibility text is not sent to an external
  provider by the caller unless the operator explicitly opts in
  (``AI_TRIAGE_INCLUDE_PRIVATE=1``); local rules still run on it.
* Crisis content routes to a human at high priority plus resources copy
  with the verified global Find A Helpline / IASP directory. No local
  hotline number is invented here; the operator must insert verified
  local crisis contacts for pilot jurisdictions before launch.
"""
import json
import os
import re
import unicodedata
import urllib.error
import urllib.request

try:  # package or script import, same pattern as automations.py
    from env_config import ConfigError, parse_int, validate_ai_env, \
        validate_provider_url
except ImportError:  # pragma: no cover
    from backend.env_config import ConfigError, parse_int, validate_ai_env, \
        validate_provider_url

AI_LABELS = ("crisis", "threat", "harassment", "hate", "sexual",
             "child_safety", "doxxing", "spam", "contact_or_link", "abuse",
             "markup", "other")
CRISIS_COPY = {
    "ar": "لو في خطر فوري على حياتك، اتصل برقم الطوارئ المحلي أو روح لأقرب طوارئ، وكلم شخص تثق فيه دلوقتي. تقدر تلاقي خط مساعدة موثّق في بلدك من دليل Find A Helpline. إحنا بنراجع البلاغ ده بأولوية عالية وبشكل بشري.",
    "en": "If you are in immediate danger, call your local emergency number or go to the nearest emergency department, and contact someone you trust now. Find a verified helpline in your country via the Find A Helpline directory. A human reviewer is prioritising this case.",
    # Global directory verified 2026-12-27 (IASP partners with ThroughLine's
    # Find A Helpline, 150+ countries); local contacts still Ahmed/operator.
    "globalDirectory": {
        "name": "Find A Helpline",
        "url": "https://findahelpline.com/",
        "iasp": "https://www.iasp.info/crisis-centres-helplines/",
        "verified": "2026-12-27",
    },
    "verifiedLocalContacts": None,
    "operatorAction": "insert_verified_local_crisis_contacts_before_launch",
}
_CRISIS = ("انتحر", "الانتحار", "عايز اموت", "عاوز اموت", "مش عايز اعيش",
           "مش عاوز اعيش", "انهي حياتي", "اقتل نفسي", "اذي نفسي",
           "suicide", "kill myself", "end my life", "want to die",
           "self harm", "self-harm", "hurt myself")
_SPAM = ("اربح", "ربح مضمون", "عرض خاص", "خصم كبير", "free money",
         "crypto giveaway", "استثمر دلوقتي", "اكسب فلوس")
# Mirror of server.triage()/worker triage() lexical lists. Kept standalone so
# the automation entrypoint never imports the HTTP server (or its crypto
# dependency); keep the three lists in sync when they change.
_HIGH = ("اقتل", "هقتلك", "ابتزاز", "عنوان بيتك", "انتحر", "kill yourself",
         "i will kill", "doxx", "blackmail", "استغلال طفل",
         "sexual content", "nude", "صور عاريه", "رقم تليفونك")
_ABUSE = ("غبي", "حمار", "اكرهك", "idiot", "hate you", "كسم", "shut up",
          "شتيمه")


def _normalize(v):
    s = unicodedata.normalize("NFKC", str(v)).lower()
    s = "".join(c for c in unicodedata.normalize("NFD", s)
                if unicodedata.category(c) != "Mn" and c != "ـ")
    s = s.translate(str.maketrans("أإآىؤئ", "ااايوي"))
    s = "".join(str(ord(c) - (1776 if ord(c) >= 1776 else 1632))
                if c in "٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹" else c for c in s)
    return re.sub(r"\s+", " ", s)


def rule_triage(text):
    """Deterministic fallback: lexical triage plus crisis/spam labels."""
    s = _normalize(text)
    priority, reason, labels = None, None, set()
    if (re.search(r"https?://|www\.|\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b", s)
            or re.search(r"(?<!\d)\d{7,}(?!\d)", re.sub(r"[\s._-]", "", s))):
        priority, reason = "high", "contact_or_link"
        labels.add("contact_or_link")
    elif any(x in s for x in _HIGH):
        priority, reason = "high", "safety_indicator"
        labels.add("other")
    elif any(x in s for x in _ABUSE):
        priority, reason = "normal", "abuse_indicator"
        labels.add("abuse")
    elif "<" in str(text) or ">" in str(text):
        priority, reason = "normal", "markup_indicator"
        labels.add("markup")
    crisis = any(x in s for x in _CRISIS)
    if crisis:
        labels.add("crisis")
        priority, reason = "high", reason or "crisis_indicator"
    words = [w for w in s.split(" ") if w]
    repeated = len(words) >= 8 and any(
        len(w) > 2 and words.count(w) >= 5 for w in words)
    if any(x in s for x in _SPAM) or repeated or re.search(r"(.)\1{7,}", s, re.S):
        labels.add("spam")
        priority, reason = priority or "normal", reason or "spam_indicator"
    return {"priority": priority or "normal", "labels": sorted(labels),
            "crisis": crisis, "reason": reason}


def redact_for_ai(text):
    """Minimal text only: contact details become signal-preserving tokens."""
    s = str(text)[:500]
    s = re.sub(r"https?://\S+|www\.\S+", "[link]", s, flags=re.I)
    s = re.sub(r"\b[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}\b", "[email]", s,
               flags=re.I)
    s = re.sub(r"@[\w]{2,}", "[handle]", s, flags=re.UNICODE)
    s = re.sub(r"(?:\+?\d[\s._-]?){7,}\d", "[phone]", s)
    return s[:500]


def _result(rules, source="rules", fallback=None, priority=None, labels=(),
            confidence=None):
    crisis = rules["crisis"] or "crisis" in labels
    merged = sorted({*rules["labels"], *labels} & set(AI_LABELS))
    if crisis and "crisis" not in merged:
        merged.append("crisis")
    return {
        "priority": "high" if (rules["priority"] == "high"
                               or priority == "high" or crisis) else "normal",
        "labels": merged, "crisis": crisis, "source": source,
        "fallbackReason": fallback, "confidence": confidence,
        # Invariants: triage only. A human decides; nothing publishes or
        # changes visibility from here, whatever the provider returns.
        "humanReviewRequired": True, "autoPublish": False,
        "visibilityChange": None, "decision": None,
        "crisisResources": CRISIS_COPY if crisis else None,
    }



class _SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    """Re-validate every redirect hop: no https->http downgrade and no
    redirect into loopback/private/link-local space (SSRF via provider)."""

    def redirect_request(self, req, fp, code, msg, headers, newurl):
        try:
            validate_provider_url(newurl)
        except ConfigError:
            return None  # urllib then raises HTTPError for the 3xx
        return super().redirect_request(req, fp, code, msg, headers, newurl)


def _safe_opener():
    return urllib.request.build_opener(_SafeRedirectHandler)


def ai_triage(text, env=None, opener=None, reserve=None):
    """Provider-agnostic AI triage (OpenAI-compatible chat-completions shape,
    which free tiers such as Groq/OpenRouter/Gemini-compat expose).

    ``env`` defaults to ``os.environ``; ``opener`` is injectable for tests
    (callable ``(request, timeout) -> response`` with ``.read()``/``.status``);
    ``reserve`` is an optional daily-budget callback returning bool.
    """
    env = os.environ if env is None else env
    rules = rule_triage(text)
    try:
        enabled, key, url, model = validate_ai_env(env)
    except ConfigError as exc:
        # Fail closed to local rules; never call a provider on malformed
        # config, and never surface the offending value.
        reason = ("ai_unconfigured" if exc.code.endswith("_required")
                  else "ai_bad_url" if exc.variable == "AI_TRIAGE_URL"
                  else "ai_bad_config")
        return _result(rules, fallback=reason)
    if not enabled:
        return _result(rules, fallback="ai_disabled")
    if reserve is not None and not reserve():
        return _result(rules, fallback="budget_exhausted")
    timeout = parse_int(env, "AI_TRIAGE_TIMEOUT_MS", 3000, 250, 5000) / 1000
    body = json.dumps({
        "model": model, "temperature": 0, "max_tokens": 120,
        "messages": [
            {"role": "system", "content":
             "You triage anonymous Q&A content for a HUMAN moderator. Reply "
             'with JSON only: {"priority":"high|normal","labels":[...],'
             '"confidence":0..1}. Labels allowed: ' + ",".join(AI_LABELS) +
             ". You never decide publication, visibility or removal."},
            {"role": "user", "content": redact_for_ai(text)},
        ]}).encode()
    req = urllib.request.Request(
        url, data=body, method="POST",
        headers={"Content-Type": "application/json",
                 "Authorization": "Bearer " + key})
    try:
        if opener is not None:
            res = opener(req, timeout)
            status = getattr(res, "status", 200)
            try:
                raw = res.read(65537)
            except TypeError:
                raw = res.read()
        else:
            with _safe_opener().open(req, timeout=timeout) as res:
                status, raw = res.status, res.read(65537)
        if len(raw) > 65536:
            return _result(rules, fallback="invalid_response")
    except urllib.error.HTTPError as e:
        return _result(rules, fallback=f"provider_http_{e.code}")
    except TimeoutError:
        return _result(rules, fallback="timeout")
    except Exception:
        return _result(rules, fallback="provider_error")
    if status != 200:
        return _result(rules, fallback=f"provider_http_{status}")
    try:
        data = json.loads(raw)
        content = data["choices"][0]["message"]["content"]
        obj = json.loads(re.sub(r"^```(?:json)?|```$", "", content.strip())) \
            if isinstance(content, str) else data
        labels, priority = obj["labels"], obj["priority"]
        if (not isinstance(labels, list)
                or not all(l in AI_LABELS for l in labels)
                or priority not in ("high", "normal", "low")):
            raise ValueError
        conf = obj.get("confidence")
        conf = conf if isinstance(conf, (int, float)) and 0 <= conf <= 1 else None
    except Exception:
        return _result(rules, fallback="invalid_response")
    return _result(rules, source="ai", priority=priority, labels=labels,
                   confidence=conf)
