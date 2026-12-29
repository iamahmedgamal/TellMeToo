package lab.qnasocial.core;

/**
 * User-safe staging sign-in result classification.
 * The SDK/provider and service admission are separate phases. Never expose exception text,
 * credentials or account data, and never turn a provider success alone into service admission.
 */
public final class StageAuthRecovery {
    private StageAuthRecovery() {}
    public enum Phase { CREDENTIAL, FIREBASE, ADMISSION }
    public enum Signal { PROVIDER_CANCELLED, NO_CREDENTIAL, NETWORK, TIMEOUT, API, PROTOCOL, OTHER }
    public static final class Failure {
        private final int status;
        private final String code;
        private Failure(int status, String code) { this.status = status; this.code = code; }
        public int status() { return status; }
        public String code() { return code; }
    }

    public static Failure classify(Phase phase, Signal signal, int status, String code) {
        boolean admission = phase == Phase.ADMISSION;
        return switch (signal) {
            case PROVIDER_CANCELLED -> new Failure(401, "provider_cancelled");
            case NO_CREDENTIAL -> new Failure(401, "provider_no_account");
            case NETWORK, TIMEOUT -> new Failure(503,
                admission ? "staging_unavailable" : "provider_network_unavailable");
            case PROTOCOL -> new Failure(502, admission ? "staging_response_invalid" : "provider_sign_in_failed");
            case API -> {
                if ("no_session".equals(code)) yield new Failure(401, "no_session");
                if ("provider_sign_in_failed".equals(code)) yield new Failure(401, "provider_sign_in_failed");
                if (admission) {
                    if (status >= 500 || "network_error".equals(code) || "auth_unavailable".equals(code)
                        || "identity_keys_unavailable".equals(code)) yield new Failure(503, "staging_unavailable");
                    if (status == 401 || status == 403) yield new Failure(403, "approval_required");
                    if (status == 429) yield new Failure(429, "staging_rate_limited");
                    // Never present arbitrary backend error strings as user-facing auth instructions.
                    yield new Failure(502, "staging_response_invalid");
                }
                yield new Failure(401, "provider_sign_in_failed");
            }
            case OTHER -> new Failure(admission ? 502 : 401,
                admission ? "staging_response_invalid" : "provider_sign_in_failed");
        };
    }

    public static String message(String code, boolean arabic) {
        if (code == null) return null;
        return switch (code) {
            case "provider_cancelled" -> arabic ? "تم إلغاء تسجيل الدخول. اضغط الدخول بجوجل لما تكون جاهز."
                : "Google sign-in was canceled. Continue with Google when you're ready.";
            case "provider_no_account" -> arabic ? "مفيش حساب جوجل متاح للاختيار. تأكد إن حساب جوجل موجود على الجهاز وحاول تاني."
                : "No Google account was available. Check that a Google account is set up on your device, then try again.";
            case "provider_network_unavailable" -> arabic ? "تعذر الاتصال بخدمة تسجيل جوجل. تأكد من الإنترنت وحاول تاني."
                : "Could not reach Google sign-in. Check your connection, then try again.";
            case "provider_sign_in_failed" -> arabic ? "تسجيل جوجل ما تمش. تأكد من اختيار حسابك وحاول تاني."
                : "Google sign-in did not complete. Check your account selection and try again.";
            case "approval_required" -> arabic ? "الحساب لسه مش معتمد للتجربة. تسجيل جوجل لوحده مش دليل السن أو الموافقة."
                : "Account not approved for staging. Google sign-in alone is not age or terms evidence.";
            case "staging_unavailable" -> arabic ? "تسجيل جوجل تم، لكن تعذر الاتصال بخدمة التحقق التجريبية. حاول لاحقًا؛ مفيش جلسة اتفتحت في التطبيق."
                : "Google sign-in completed, but the staging verification service could not be reached. Try later; no app session was opened.";
            case "staging_rate_limited" -> arabic ? "خدمة التحقق التجريبية مشغولة. استنى شوية قبل المحاولة؛ مفيش جلسة اتفتحت في التطبيق."
                : "Staging verification is rate limited. Wait before trying again; no app session was opened.";
            case "staging_response_invalid" -> arabic ? "تسجيل جوجل تم، لكن تعذر التحقق من رد خدمة TellMeToo. الحساب مش مفتوح في التطبيق؛ راجع مسؤول التجربة."
                : "Google sign-in completed, but the TellMeToo service response could not be verified. No app session opened; contact the staging administrator.";
            case "no_session" -> arabic ? "الجلسة انتهت. سجّل دخول من جديد." : "Session ended. Sign in again.";
            case "reauthentication_cancelled" -> arabic ? "تم إلغاء تأكيد الدخول. أكده لما تكون جاهز قبل إعادة الإجراء."
                : "Sign-in confirmation was canceled. Confirm again when ready before retrying the action.";
            case "reauthentication_failed" -> arabic ? "تأكيد تسجيل الدخول ما تمش. حاول تأكيده تاني قبل إعادة الإجراء."
                : "Reauthentication did not complete. Confirm sign-in before retrying the action.";
            case "provider_clear_failed" -> arabic ? "جلسة التطبيق اتقفلت، لكن مسح اختيار المزوّد ما تمش."
                : "Local session closed, provider credential choice was not cleared.";
            default -> null;
        };
    }
}
