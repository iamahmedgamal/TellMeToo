# TellMeToo — سياسة الخصوصية (مسودة للتجربة المحدودة 18+) / Privacy Policy (18+ pilot draft)

> **الحالة: مسودة داخلية، ليست منشورة وليست سارية.** TellMeToo حاليًا نموذج داخلي
> ببيانات تجريبية (synthetic) فقط؛ لا توجد خدمة عامة ولا حسابات حقيقية ولا مستخدمون
> حقيقيون. هذه المسودة تصف ما يفعله الكود فعلًا (كُتبت عند `f10e41c` ورُوجعت عند `2fef20d`، 2026-12-27)، وتُعلَّم
> كل نقطة لم تُحسم بعد بـ **TODO (قرار المشغّل/أحمد)**. لا تُنشر قبل حسم كل TODO ومراجعة
> قانونية مناسبة.
>
> **Status: internal draft, not published and not in effect.** TellMeToo is currently an
> internal prototype with synthetic data only; there is no public service, no real
> accounts and no real users. This draft describes what the code actually does (written at `f10e41c`,
> re-checked at `2fef20d`, 2026-12-27); every undecided point is marked **TODO (operator/Ahmed
> decision)**. Do not publish before every TODO is resolved and appropriately reviewed.

---

## العربية

### 1. ما هي TellMeToo
منصة أسئلة ومصارحات عربية أولًا للبالغين (18+): ترسل سؤالًا أو مصارحة لشخص، إما
باسمك أو بدون إظهار اسمك للمستقبِل، وإما خاصة (للمستقبِل فقط) أو — للأسئلة فقط —
قابلة للنشر العلني بموافقتك الصريحة. **المصارحة الخاصة والرسائل الخاصة لا تتحول
أبدًا إلى محتوى علني**؛ هذا مقيد في قاعدة البيانات نفسها، وليس مجرد وعد في الواجهة.
لا توجد محادثات خاصة (DMs) ولا تعليقات عامة ولا رفع صور أو وسائط في النموذج الحالي.

### 2. ما الذي نخزّنه فعلًا
بحسب مخطط قاعدة البيانات الحالي (`backend/schema.sql` وترحيلات D1):

- **الحساب والملف العام:** معرّف داخلي، الدور (مستخدم/مشرف)، علمَا «بالغ موثّق»
  و«وافق على الشروط»، اسم مستخدم فريد، اسم عرض، نبذة، واختيار أفاتار جاهز
  (أحرف أولى/لون — لا صور مرفوعة)، وإعدادات الاستقبال (السماح بالمجهول/بالضيوف/
  إيقاف الاستقبال). **لا يخزّن الكود الحالي بريدًا إلكترونيًا ولا رقم هاتف ولا
  كلمة مرور**؛ تسجيل الدخول الحقيقي غير موصول بعد (انظر §9).
- **الرسائل:** نص السؤال/المصارحة (حتى 500 حرف) والرد إن وُجد، نوعها
  (سؤال/مصارحة)، ظهورها (خاص/علني)، موافقة النشر، حالتها (قيد الانتظار/محتجزة/
  قيد المراجعة/منشورة/مرفوضة/مخفية)، ووقت الإنشاء. النص والرد مشفّران عند التخزين
  بـ AES-GCM في النموذج الحالي.
- **معرّف مرسل داخلي:** حتى لو أرسلت «بدون اسم»، يخزّن النظام معرّفًا داخليًا
  للمرسل (حسابك، أو مقبض ضيف مشتق بـ HMAC) لغرض واحد: منع الإساءة (الحظر، حدود
  الإرسال، البلاغات). هذا المعرّف **لا يظهر للمستقبِل ولا في الخلاصة ولا في
  العرض العلني (OBS) ولا في سجل إشراف المشرفين**.
- **التفاعلات:** من تتابعهم، الحظر (يظهر لك في قائمتك بصورة عامة «مرسل محظور»
  دون هوية)، ردود الفعل (قلب/دعم) على المنشور العلني.
- **الكلمات المخفية:** قائمتك الخاصة (حتى 20 كلمة/عبارة) مشفّرة عند التخزين،
  لا تظهر لأي حساب آخر ولا للمشرفين، وتُستخدم فقط لعدم إظهار الرسائل الجديدة
  المطابقة عندك.
- **السلامة والإشراف:** البلاغات (سبب من قائمة محددة ووقت وحالة وقرار)، حالات
  المراجعة، وسجل تدقيق بسيط (من قام بإجراء إشرافي/إعدادي، على أي حالة، ومتى —
  دون نص الرسائل ودون هوية المُبلِّغ أو المرسل المجهول). ملاحظات المشرف الحرة
  لا تُحفظ.
- **تشغيل:** عدّادات استخدام يومية لحدود الحصة، وسجلات منع التكرار
  (idempotency) حتى لا تُرسل الرسالة مرتين عند إعادة المحاولة، وإيصالات ضيف
  (بصمة hash فقط، صالحة 7 أيام) لسحب رسالة الضيف أو معرفة حالتها.
- **على جهازك (الويب):** اللغة والمظهر (فاتح/داكن) في `localStorage` فقط.
  لا توجد ملفات تعريف ارتباط تتبع في الكود الحالي.

### 3. ما الذي لا نجمعه في النموذج الحالي
لا تحليلات (analytics)، لا إعلانات، لا بيع بيانات، لا كشف مدفوع لهوية المرسل —
**لا توجد أي وسيلة، مدفوعة أو مجانية، لمعرفة من أرسل رسالة مجهولة** — لا مزامنة
جهات اتصال، لا موقع جغرافي، لا بصمة جهاز، لا إشعارات دفع (push) موصولة، ولا
نصوص رسائل في سجلات أو إشعارات. الكود لا يخزّن عنوان IP الخام؛ لكن حدود
القراءة غير الموثقة (الملف العام/الإيصال/OBS) تُحسب بعدّاد يومي مفتاحه بصمة
HMAC مختصرة مشتقة من عنوان المصدر والعنصر المطلوب، وتُحفظ هذه البصمة في
جدول عدّادات الاستخدام حتى يمسحها مسح الاحتفاظ بعد أسبوع. عدّاد محاولات
آخر مؤقت في الذاكرة فقط.

### 4. حدود «المجهول» بصدق
الإخفاء موجّه للمستقبِل والجمهور، وليس وعدًا باستحالة التتبع المطلقة: المعرّف
الداخلي موجود لمنع الإساءة كما في §2، ومن يدير قاعدة البيانات تقنيًا قد يستطيع
الربط. كذلك ما تكتبه أنت قد يدل عليك، والمستقبِل قد يصوّر الشاشة أو ينسخ أي
محتوى يصله أو يُنشر علنًا — لا نستطيع منع ذلك ولا ندّعيه. لا تكتب في رسالة مجهولة
ما لا تقبل أن يعرفه أحد.

### 5. النشر العلني
لا يُنشر سؤال علنًا إلا بثلاث خطوات كلها: موافقتك الصريحة على النشر عند الإرسال،
تأكيد المستقبِل مع رده، ثم موافقة إشراف المنصة. قبل ذلك يبقى غير علني. إذا
اخترت الإرسال باسمك يظهر اسمك؛ وإلا لا يظهر أي معرّف للمرسل. عروض الفعاليات
(OBS) تعرض فقط سؤالًا علنيًا موافقًا عليه ومراجَعًا، دون أي معرّفات.

### 6. الإشراف ومن يرى ماذا
- فرز آلي محدود بكلمات مفتاحية يعلّم بعض الرسائل للمراجعة أو الاحتجاز؛ ليس
  ذكاءً اصطناعيًا ولا حكمًا نهائيًا، وكل محتوى علني يراجعه إنسان.
- المشرف يرى نص رسالة خاصة **فقط** داخل حالة بلاغ/فرز محددة تخصها. لوحة
  الإشراف العامة تعرض أرقامًا وبيانات وصفية فقط دون نصوص خاصة أو هويات.
- البلاغ يخفي المحتوى عنك فورًا؛ الأسباب الخطيرة (تهديد/نشر بيانات شخصية/
  محتوى جنسي/سلامة طفل) تحجر المحتوى عن الجميع لحين المراجعة، ولا يعود تلقائيًا.
- الحظر يمنع التفاعل الجديد ويخفي السابق، دون كشف هوية المرسل؛ فك الحظر لا
  يعيد ما أُخفي.

### 7. الاحتفاظ
في الخادم المرجعي (backend) يوجد مسح احتفاظ محدود يعمل مع الطلبات: سجلات منع
التكرار الأقدم من 7 أيام، وإيصالات الضيف ورموز الضيف المنتهية، وعدّادات
الاستخدام الأقدم من أسبوع تُحذف تلقائيًا. ما عدا ذلك **لا حذف تلقائيًا بعد
مدة**: الرسائل وحالات الإشراف (مفتوحة أو مغلقة) وسجل التدقيق وعلامات الحظر/
الإيقاف تبقى حتى تحذفها أنت أو يُحذف الحساب (انظر
[ACCOUNT-DELETION.md](ACCOUNT-DELETION.md)). ملحوظة صدق: نسخة Worker/D1
استلمت مسح الاحتفاظ هذا وإخفاء التصدير الكامل في §8 بعد `e94a25a`؛ وقبل أي
تجربة بمستخدمين حقيقيين يجب إعادة التحقق من هذا النص على النسخة التي تخدم
فعليًا. **TODO (قرار المشغّل/أحمد):** مدد احتفاظ محددة
لحالات الإشراف وسجل التدقيق وعلامات الحظر/الإيقاف ثم حذفها تلقائيًا، ومدة
بقاء المحذوف في أي نسخ احتياطية مستقبلية. لا تُنشر مدد غير مطبقة.

### 8. حقوقك في النموذج الحالي
- **تصدير بياناتك** من داخل الحساب (صفحات متتابعة: حسابك ورسائلك المرسلة
  والمستلمة؛ وما يخفيه صندوقك من الوارد — محتجَز أو مخفي/مرفوض أو من مرسل
  محظور/موقوف أو أبلغت عنه — يبقى نصه مخفيًا في التصدير أيضًا، فالتصدير ليس
  طريقًا للعودة إلى نص خاص أخفاه الإشراف أو الحظر).
- **حذف رسالة** أنت مرسلها أو مستقبِلها، أو سحب رسالة ضيف بالإيصال خلال 7 أيام.
- **حذف الحساب** بنفسك من داخل الحساب — التفاصيل والحدود في
  [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md).
- **TODO (قرار المشغّل/أحمد):** قناة تواصل للخصوصية/السلامة (بريد دعم منشور)
  ومهلة رد، ومسؤول سلامة طفل مُسمّى؛ لا توجد قناة منشورة حاليًا ولا ندّعي وجودها.

### 9. ما لم يُبنَ بعد (لا نعد به)
تسجيل دخول حقيقي (Firebase/Google مخطط، غير موصول بالعملاء أو الخادم)، تحقق
حقيقي من العمر 18+ (العلم الحالي من بيانات تجريبية؛ خانة تأكيد ليست إثبات عمر)،
إشعارات، استضافة إنتاجية ونسخ احتياطية، واتفاقيات معالجة مع مزودين.
**TODO (قرار المشغّل/أحمد):** عند توصيل أيٍّ منها تُحدَّث هذه السياسة قبل
الإطلاق بما يُجمع فعلًا (مثل معرّف مزود الدخول) وبأسماء المزودين وأماكن المعالجة.

### 10. تغييرات
**TODO (قرار المشغّل/أحمد):** آلية إشعار بتغيير السياسة وتاريخ سريان عند النشر.
حتى ذلك الحين هذه مسودة بتاريخ 2026-12-26.

---

## English

### 1. What TellMeToo is
An Arabic-first Q&A and confessions platform for adults (18+): you send a question
or a confession to someone, named or without showing your name to the recipient,
either private (recipient only) or — questions only — eligible for public
publication with your explicit consent. **Private confessions and private
messages can never become public content**; this is enforced in the database
itself, not just promised in the UI. There are no DMs, no public comments, and
no photo/media uploads in the current prototype.

### 2. What we actually store
Per the current schema (`backend/schema.sql` and the D1 migrations):

- **Account and public profile:** an internal ID, role (user/admin), "adult
  verified" and "terms accepted" flags, a unique username, display name, bio, a
  preset avatar choice (initials/colour — no uploaded photos), and receiving
  settings (allow anonymous / allow guests / pause receiving). **The current
  code stores no email address, phone number, or password**; real sign-in is
  not wired yet (see §9).
- **Messages:** the question/confession text (up to 500 characters) and the
  answer if any, kind (question/confession), visibility (private/public),
  publication consent, state (pending/held/review/published/rejected/hidden),
  and creation time. Text and answer are encrypted at rest with AES-GCM in the
  current prototype.
- **Internal sender identifier:** even when you send "anonymously", the system
  stores an internal sender identifier (your account, or an HMAC-derived guest
  handle) for one purpose: abuse prevention (blocking, send limits, reports).
  It **never appears to the recipient, in the feed, in the public display
  (OBS), or in the moderator audit log**.
- **Interactions:** who you follow, blocks (shown to you only as a generic
  "blocked sender", without identity), and reactions (heart/support) on public
  posts.
- **Hidden words:** your private list (up to 20 words/phrases), encrypted at
  rest, visible to no other account and no moderator, used only to keep
  matching new messages out of your inbox.
- **Safety and moderation:** reports (a reason from a fixed list, time, status,
  decision), review cases, and a minimal audit log (which moderator took which
  moderation/config action on which case, and when — no message text, no
  reporter or anonymous-sender identity). Free-form moderator notes are not
  retained.
- **Operations:** daily usage counters for quota limits, idempotency records so
  a retry does not send twice, and guest receipts (hash only, valid 7 days) to
  withdraw a guest message or check its status.
- **On your device (web):** language and theme (light/dark) in `localStorage`
  only. The current code sets no tracking cookies.

### 3. What the current prototype does not collect
No analytics, no ads, no data sales, no paid sender reveal — **there is no way,
paid or free, to learn who sent an anonymous message** — no contact syncing, no
location, no device fingerprinting, no connected push notifications, and no
message text in logs or notifications. The code does not store raw IP
addresses; but unauthenticated read limits (public profile / receipt / OBS)
use a daily counter keyed by a truncated HMAC digest derived from the source
address and the requested object, and that digest is kept in the usage-counter
table until the retention sweep removes it after a week. A separate attempt
counter is in-memory only.

### 4. Honest limits of "anonymous"
Anonymity faces the recipient and the public; it is not a promise of absolute
untraceability: the internal identifier exists for abuse prevention (§2), and
whoever technically operates the database could link it. What you write may
also identify you, and a recipient can screenshot or copy anything they receive
or that is published — we cannot prevent that and do not claim to. Do not write
in an anonymous message anything you could not accept anyone knowing.

### 5. Public publication
A question is published only after all three steps: your explicit publication
consent when sending, the recipient's confirmation with their answer, then
platform moderation approval. Until then it stays non-public. If you chose to
send named, your name shows; otherwise no sender identifier shows. Creator
event displays (OBS) show only a consented, reviewed public question, with no
identifiers.

### 6. Moderation and who sees what
- Limited keyword triage flags some messages for review or holding; it is not
  AI and not a final judgement, and every public item is human-reviewed.
- A moderator sees private message text **only** inside the specific
  report/screening case about it. The general admin overview shows counts and
  metadata only — no private text, no identities.
- Reporting hides the content for you immediately; serious reasons (threat,
  doxxing, sexual, child safety) quarantine it for everyone pending review,
  with no automatic restoration.
- Blocking stops new interaction and hides prior content without revealing the
  sender; unblocking never restores what was hidden.

### 7. Retention
The reference backend runs a bounded retention sweep with requests:
idempotency records older than 7 days, expired guest receipts and guest
tokens, and usage counters older than a week are deleted automatically.
Beyond that there is **no auto-deletion after a period**: messages,
moderation cases (open or closed), the audit log and block/suspension
tombstones remain until you delete them or the account is deleted (see
[ACCOUNT-DELETION.md](ACCOUNT-DELETION.md)). Honesty note: the Worker/D1
implementation received this sweep and the full export masking in §8
after e94a25a; before any pilot this text must still be re-verified
against whichever stack actually serves.
**TODO (operator/Ahmed decision):** concrete retention periods for
moderation cases, the audit log and block/suspension tombstones, then
automatic purge, plus how long deleted data survives in any future backups.
Do not publish periods that are not implemented.

### 8. Your controls in the current prototype
- **Export your data** from inside the account (paged: your account and your
  sent/received messages; inbound content your inbox hides — held,
  hidden/rejected, from a blocked or suspended sender, or reported by you —
  stays masked in export too, so export is not a way back to private text
  that moderation or blocking hid).
- **Delete a message** you sent or received, or withdraw a guest message with
  its receipt within 7 days.
- **Delete your account** yourself from inside the account — details and limits
  in [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md).
- **TODO (operator/Ahmed decision):** a published privacy/safety contact
  channel (support email) with a response-time commitment, and a named
  child-safety contact; none is published today and we do not claim one exists.

### 9. Not built yet (not promised)
Real sign-in (Firebase/Google planned, not wired to clients or backend), real
18+ age assurance (the current flag comes from synthetic fixtures; a checkbox
is not proof of age), notifications, production hosting and backups, and
processor agreements. **TODO (operator/Ahmed decision):** when any of these is
connected, update this policy before launch with what is actually collected
(e.g. the sign-in provider's identifier), provider names, and processing
locations.

### 10. Changes
**TODO (operator/Ahmed decision):** how policy changes are announced and the
effective date at publication. Until then this is a draft dated 2026-12-26.
