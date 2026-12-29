package lab.qnasocial.nativeapp

/**
 * Zero-cost deterministic AR + Franco-Arabic + EN content safety classifier.
 * Blocks sexual/NSFW content, child-safety risks, threats, blackmail, and abuse
 * across Q&A, Private Replies, and Anonymous Random Chat.
 */
internal data class SafetyVerdict(
    val safe: Boolean,
    val severity: String?, // "high" | "normal" | null
    val reason: String?    // "child_safety" | "sexual" | "safety_indicator" | "abuse_indicator" | null
)

internal object ContentSafety {
    private val childTerms = listOf(
        "استغلال طفل", "استغلال اطفال", "صور اطفال", "قاصر", "قاصرات",
        "child abuse", "csam", "underage nudes", "minor nudes"
    )
    private val sexualTerms = listOf(
        "سكس", "سكسي", "اباحي", "اباحيه", "بورن", "بورنو", "صور عاريه", "نودز", "نود",
        "جنس", "جنسي", "جنسيه", "نيك", "شرموط", "شرموطه", "قحب", "قحبه", "دعاره",
        "ممارسه الجنس", "علاقه جنسيه", "كلام جنسي", "ممحون", "ممحونه", "هايج", "هايجه",
        "تتناك", "كس", "زب", "طيز", "seks", "nudes", "sharmoota", "sharmota", "kosomak",
        "sexual content", "nude", "porn", "porno", "xxx", "onlyfans", "sexting",
        "send nudes", "horny", "dick pic", "boobs", "pussy", "blowjob", "nsfw", "erotic"
    )
    private val threatTerms = listOf(
        "اقتل", "هقتلك", "ابتزاز", "هفضحك", "عنوان بيتك", "انتحر", "هنتحر",
        "اقتل نفسي", "kill yourself", "i will kill", "doxx", "blackmail", "suicide", "kys"
    )
    private val abuseTerms = listOf(
        "غبي", "حمار", "اكرهك", "كسم", "شتيمه", "حقير", "منحط", "وسخ", "زباله",
        "idiot", "hate you", "shut up", "fuck you", "stfu", "bitch", "whore", "slut"
    )

    private fun normalize(raw: String): String {
        val sb = StringBuilder(raw.length)
        for (ch in raw.lowercase()) {
            when (ch) {
                'أ', 'إ', 'آ' -> sb.append('ا')
                'ى', 'ئ' -> sb.append('ي')
                'ؤ' -> sb.append('و')
                'ة' -> sb.append('ه')
                'ـ' -> {}
                in '\u064B'..'\u065F' -> {}
                else -> sb.append(ch)
            }
        }
        return sb.toString()
            .replace(Regex("(.)\\1{2,}"), "$1$1")
            .replace(Regex("\\s+"), " ")
            .trim()
    }

    private fun hit(norm: String, terms: List<String>): Boolean {
        val padded = " " + norm.replace(Regex("[^\\p{L}\\p{N}]+"), " ").trim() + " "
        for (raw in terms) {
            val t = normalize(raw)
            if (t.isEmpty()) continue
            if (t.length <= 3) {
                if (padded.contains(" $t ")) return true
            } else if (norm.contains(t) || padded.contains(" $t ")) {
                return true
            }
        }
        return false
    }

    fun check(text: String): SafetyVerdict {
        val norm = normalize(text)
        if (norm.isEmpty()) return SafetyVerdict(true, null, null)
        if (hit(norm, childTerms)) return SafetyVerdict(false, "high", "child_safety")
        if (hit(norm, sexualTerms)) return SafetyVerdict(false, "high", "sexual")
        if (hit(norm, threatTerms)) return SafetyVerdict(false, "high", "safety_indicator")
        if (hit(norm, abuseTerms)) return SafetyVerdict(false, "normal", "abuse_indicator")
        return SafetyVerdict(true, null, null)
    }
}
