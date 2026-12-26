# TellMeToo — حذف الحساب والبيانات (مسودة) / Account & data deletion (draft)

> **الحالة: مسودة داخلية، ليست منشورة.** لا توجد خدمة عامة ولا حسابات حقيقية بعد؛
> هذه الصفحة تصف ما يفعله كود الحذف فعلًا (كُتبت عند `f10e41c` ورُوجعت عند `2fef20d`، 2026-12-27) لتصلح أساسًا
> لصفحة الحذف المنشورة لاحقًا (متطلب متاجر التطبيقات). نقاط **TODO** قرارات
> مشغّل/أحمد لم تُحسم.
>
> **Status: internal draft, not published.** There is no public service and no real
> accounts yet; this page describes what the deletion code actually does (written at
> `f10e41c`, re-checked at `2fef20d`, 2026-12-27), as the basis for the later published deletion page
> (an app-store requirement). **TODO** items are undecided operator/Ahmed decisions.

---

## العربية

### كيف تحذف حسابك
من داخل الحساب نفسه: الإعدادات ← حذف الحساب ← تأكيد صريح. الحذف **فوري ولا
رجعة فيه** في الكود الحالي؛ لا توجد فترة سماح ولا إلغاء بعد التأكيد.
**TODO (قرار المشغّل/أحمد):** هل تبقى الفورية أم تُضاف فترة سماح قابلة للإلغاء؟
وإعادة مصادقة قبل الحذف عند توصيل تسجيل دخول حقيقي (غير موجودة في النموذج
التجريبي، وهي بوابة إطلاق موثقة في الكود نفسه).

### ماذا يُحذف فورًا عند حذف الحساب
- ملفك العام ومسودة ملف قيد المراجعة، وإعداداتك وكلماتك المخفية.
- كل رسائلك: ما أرسلته وما وصلك (أسئلة ومصارحات وردود)، وما يتبعها من ردود
  فعل وإيصالات ضيف وارتباطات بلاغات؛ وتُزال من أي عرض فعالية (OBS) مختار.
- فعالياتك، متابعاتك (من الطرفين)، حظرك وحظر الآخرين لك بصفتك حسابًا،
  ردود فعلك، عدّادات استخدامك وسجلات منع التكرار الخاصة بك، ورموز جلستك
  التجريبية.
- تُغلق حالات الإشراف المفتوحة المتعلقة بمحتواك أو ملفك بقرار «أُزيل الهدف».

### ماذا يبقى، ولماذا — بصدق
- **سجل حساب معطَّل** (معرّف داخلي وعلم «غير نشط») حتى لا يعمل الحساب مجددًا؛
  لا اسم ولا ملف ولا رسائل مرتبطة به بعد الحذف.
- **اسم المستخدم السابق يبقى محجوزًا** دون ربطه بك، حتى لا يأخذه شخص آخر
  ويستقبل رسائل كانت موجهة إليك عبر روابط قديمة.
- **سجل تدقيق مُجهَّل:** إجراءات إشرافية/حذف سابقة تبقى بلا هويتك
  («حساب محذوف»)، وحالات إشراف مغلقة تبقى كسجل قرار دون محتواك المحذوف.
  **TODO (قرار المشغّل/أحمد):** مدة احتفاظ هذه السجلات ثم حذفها تلقائيًا؛
  مسح الاحتفاظ الحالي (في الخادم المرجعي وWorker/D1 معًا) يغطي فقط سجلات
  منع التكرار الأقدم من 7 أيام والإيصالات/رموز الضيف المنتهية وعدّادات
  أقدم من أسبوع، ولا يمس حالات الإشراف أو سجل التدقيق أو علامات
  الحظر/الإيقاف.
- إذا كان حسابك موقوفًا بسبب إساءة ثم حذفته: يبقى سجل الحساب المعطَّل واسم
  المستخدم محجوزًا فلا يعمل هذا الحساب مجددًا، لكن صف منع الإرسال نفسه
  يُحذف مع الحذف في الكود الحالي، ولا توجد هوية مزود دخول بعد تربط حسابًا
  جديدًا بالشخص نفسه. بصدق: منع الموقوف من العودة بحساب جديد **غير مضمون
  بعد** وهو بوابة إطلاق موثقة، ولا نعد بعكسه.
- ما نسخه أو صوّره آخرون خارج TellMeToo (لقطات شاشة، منشور علني نُسخ) لا
  نستطيع استرجاعه.

### حذف رسالة واحدة دون حذف الحساب
- مرسلًا أو مستقبِلًا مسجلًا: احذف الرسالة من داخل الحساب بتأكيد صريح؛ تُزال
  هي وردود فعلها وإيصالها وارتباطات بلاغاتها، وتُغلق حالاتها المفتوحة.
- ضيفًا بلا حساب: بالإيصال الذي حصلت عليه عند الإرسال، خلال **7 أيام**؛ بعدها
  تنتهي صلاحية الإيصال ولا توجد وسيلة سحب ذاتية في الكود الحالي.
  **TODO (قرار المشغّل/أحمد):** قناة طلب حذف بعد انتهاء الإيصال (بريد دعم)
  ومعايير التحقق دون كشف هوية.

### حدود حالية لا نخفيها
- حسابات المشرفين لا تُحذف بهذا المسار (تُدار منفصلة داخليًا).
- لا يوجد تسجيل دخول خارجي موصول بعد، فلا يوجد حذف لدى مزود هوية (مثل
  Firebase) لتنفيذه؛ عند توصيله يجب أن يشمل الحذف حساب المزود أو يُوثَّق ما
  يبقى عنده. **TODO (قرار المشغّل/أحمد).**
- لا نسخ احتياطية إنتاجية في النموذج الحالي؛ عند وجودها يجب تحديد مدة بقاء
  المحذوف فيها. **TODO (قرار المشغّل/أحمد).**
- نسختا الخادم (المرجعي وWorker/D1) تحذفان بنفس القواعد أعلاه في النموذج
  الحالي (تكافؤ مسح الاحتفاظ وإخفاء التصدير والحذف المُجهَّل اكتمل في
  الجولتين 3–4)، ويجب إعادة التحقق من هذه الصفحة على النسخة الخادمة فعليًا
  قبل النشر.
- لا قناة طلب حذف خارج التطبيق منشورة حاليًا (بريد/نموذج ويب)؛ متاجر
  التطبيقات تتطلب صفحة ويب لطلب الحذف دون تثبيت التطبيق.
  **TODO (قرار المشغّل/أحمد):** نشر هذه الصفحة على عنوان ثابت مع قناة طلب
  ومهلة تنفيذ معلنة قبل أي إطلاق.

### قبل الحذف: صدّر بياناتك
يمكنك تصدير بياناتك من داخل الحساب قبل الحذف (انظر
[PRIVACY.md](PRIVACY.md) §8). بعد الحذف لا يمكن التصدير ولا الاسترجاع.

---

## English

### How to delete your account
From inside the account: Settings → Delete account → explicit confirmation.
Deletion is **immediate and irreversible** in the current code; there is no
grace period and no undo after confirmation.
**TODO (operator/Ahmed decision):** keep immediate deletion or add a cancellable
grace period? And re-authentication before deletion once real sign-in is wired
(absent in the synthetic prototype; a documented launch gate in the code itself).

### What is deleted immediately on account deletion
- Your public profile and any profile draft under review, your settings and
  your hidden words.
- All your messages: sent and received (questions, confessions, answers), with
  their reactions, guest receipts and report links; removed from any selected
  event display (OBS).
- Your events, follows (both directions), blocks by and against your account,
  your reactions, usage counters and idempotency records, and your synthetic
  session tokens.
- Open moderation cases about your content or profile are closed as
  "target removed".

### What remains, and why — honestly
- **A deactivated account record** (internal ID and an "inactive" flag) so the
  account cannot operate again; no name, profile or messages remain attached.
- **Your former username stays reserved**, unlinked from you, so nobody else
  can take it and receive messages meant for you via old links.
- **An anonymised audit trail:** past moderation/deletion actions remain
  without your identity ("deleted account"), and closed moderation cases
  remain as decision records without your deleted content.
  **TODO (operator/Ahmed decision):** how long these records are kept before
  automatic purge; the current retention sweep (reference backend and
  Worker/D1 alike) covers only idempotency records older than 7 days,
  expired receipts/guest tokens and week-old usage counters, and does not
  touch moderation cases, the audit log or block/suspension tombstones.
- If your account was suspended for abuse and you then delete it: the
  deactivated account record and the reserved username remain, so this
  account cannot operate again, but the sending-block row itself is removed
  by deletion in the current code, and no sign-in provider identity exists
  yet to link a new account to the same person. Honestly: preventing a
  suspended person from returning with a new account is **not yet
  guaranteed**; it is a documented launch gate, and we do not promise
  otherwise.
- Anything others copied or screenshotted outside TellMeToo cannot be recalled.

### Deleting one message without deleting the account
- Signed-in sender or recipient: delete the message in-account with explicit
  confirmation; it is removed with its reactions, receipt and report links,
  and its open cases are closed.
- Guest without an account: with the receipt issued at send time, within
  **7 days**; after that the receipt expires and the current code offers no
  self-service withdrawal.
  **TODO (operator/Ahmed decision):** a deletion-request channel after receipt
  expiry (support email) and verification criteria that do not expose identity.

### Current limits, stated plainly
- Admin accounts are not deleted through this path (managed separately,
  internally).
- No external sign-in is wired yet, so there is no identity-provider account
  (e.g. Firebase) to delete; once wired, deletion must include the provider
  account or document what remains there. **TODO (operator/Ahmed decision).**
- The prototype has no production backups; once they exist, how long deleted
  data survives in them must be specified. **TODO (operator/Ahmed decision).**
- Both server implementations (reference backend and Worker/D1) delete by
  the rules above in the current prototype, retention sweep and export masking parity landed after e94a25a;
  this page must still be re-verified against the serving stack
  before publication.
- No out-of-app deletion-request channel (email/web form) is published today;
  app stores require a web page for deletion requests without installing the
  app. **TODO (operator/Ahmed decision):** publish this page at a stable URL
  with a request channel and a stated completion timeframe before any launch.

### Before deleting: export your data
You can export your data in-account before deleting (see
[PRIVACY.md](PRIVACY.md) §8). After deletion, export and recovery are impossible.
