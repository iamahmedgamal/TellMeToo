# TellMeToo — شروط التجربة المحدودة 18+ (مسودة) / 18+ pilot terms (draft)

> **الحالة: مسودة داخلية، ليست منشورة ولا سارية.** لا توجد خدمة عامة ولا مستخدمون
> حقيقيون بعد. الشروط تصف قواعد المنتج كما ينفذها الكود (كُتبت عند `f10e41c` ورُوجعت عند `2fef20d`،
> 2026-12-27)؛ نقاط **TODO** قرارات مشغّل/أحمد، وتحتاج مراجعة قانونية قبل النشر، ولا تقدّم هذه المسودة أي ادعاء قانوني محسوم.
>
> **Status: internal draft, not published and not in effect.** No public service and
> no real users yet. These terms describe the product rules as the code enforces
> them (written at `f10e41c`, re-checked at `2fef20d`, 2026-12-27); **TODO** items are operator/Ahmed decisions,
> legal review is required before publication, and this draft makes no settled legal claim.

---

## العربية

### 1. الأهلية: 18+ فقط
TellMeToo للبالغين فقط. لا يجوز إنشاء حساب أو الإرسال كضيف لمن هم دون 18، ولا
يجوز استخدام حساب غيرك أو ادعاء عمر غير حقيقي. الكود الحالي يشترط علم «بالغ
موثّق» وقبول الشروط من مصدر موثوق، لكن التحقق الحقيقي من العمر لم يُوصَّل بعد
وخانة تأكيد ليست إثباتًا. **TODO (قرار المشغّل/أحمد):** آلية تحقق عمر مناسبة
ومتناسبة قبل أي تجربة حقيقية، وما يحدث عند اكتشاف قاصر (إغلاق وحذف وتصعيد
سلامة طفل).

### 2. طبيعة التجربة
تجربة محدودة بدعوات/سعة مقيدة: حدود إرسال يومية وساعية، سقف رسائل علنية
وضيوف يوميًا، وإمكان إيقاف الاستقبال أو الإرسال كضيف أو النشر مؤقتًا عند
امتلاء قدرة الإشراف أو الحصة. عند الإيقاف أو الرفض بسبب حد، تظهر رسالة صريحة
ولا يُدّعى أن رسالتك سُلّمت. «تم الإرسال/قيد الانتظار» لا يعني أن المستقبِل
رآها أو أنها ستظهر عنده (قد تُحتجَز للمراجعة أو تُصفّى بكلماته المخفية).
**TODO (قرار المشغّل/أحمد):** أرقام الحدود النهائية للتجربة وساعات الإشراف
المعلنة دون وعد تغطية 24 ساعة غير حقيقي.

### 3. قواعد المحتوى والسلوك
ممنوع: التهديد والتحريض على الأذى، التحرش والمطاردة، خطاب الكراهية، نشر بيانات
شخصية لآخرين (doxxing)، الابتزاز، المحتوى الجنسي الصريح أو طلب صور، أي محتوى
يخص قاصرًا جنسيًا أو استغلالًا (يُبلَّغ ويُصعَّد فورًا)، الروابط وبيانات
التواصل في الرسائل (تُحتجَز آليًا للمراجعة)، السبام والإغراق، انتحال شخصية،
والتحايل على الحظر أو الحدود أو الإيقاف بحسابات بديلة. المحتوى نصي فقط
(حتى 500 حرف)؛ لا صور ولا وسائط ولا محادثات خاصة في التجربة.

### 4. الخاص يبقى خاصًا، والعلني بموافقة ثلاثية
المصارحات والرسائل الخاصة لا تُنشر أبدًا ولا تظهر في فعاليات. السؤال العلني
يحتاج موافقتك الصريحة عند الإرسال + تأكيد المستقبِل مع رده + موافقة إشراف
المنصة، وقد يُرفض في أي خطوة دون إلزام ببيان سبب تفصيلي.
**TODO (قرار المشغّل/أحمد):** هل يحصل المرفوض/المحذوف على إشعار وسبب عام؟
لا يوجد مسار تظلّم (appeal) في الكود الحالي — **TODO:** قناة تظلّم ومهلتها قبل
الإطلاق، أو إعلان صريح بعدم وجودها في التجربة.

### 5. المجهول وحدوده
يمكنك الإرسال دون إظهار اسمك للمستقبِل، أو باسمك إن اخترت. لا توجد وسيلة —
مدفوعة أو مجانية — لكشف مرسل مجهول، ولا رسائل وهمية ولا نشاط مصطنع من المنصة.
لكن المجهول ليس اختفاءً مطلقًا: يوجد معرّف داخلي لمنع الإساءة (انظر
[PRIVACY.md](PRIVACY.md) §4)، وما تكتبه قد يدل عليك، والمستقبِل قد يصوّر
الشاشة أو ينسخ ما يصله خارج التطبيق — لا نستطيع منع ذلك ولا ندّعيه. إساءة استخدام المجهول
(تهديد/تحرش/ابتزاز) تعرّضك للحظر والإيقاف والتصعيد القانوني عند الاقتضاء.

### 6. أدواتك: حظر، بلاغ، كلمات مخفية، إيقاف الاستقبال
يمكنك إيقاف استقبال الأسئلة، منع المجهول أو الضيوف، حظر مرسل دون معرفة هويته،
الإبلاغ عن محتوى (يُخفى عنك فورًا؛ الخطير يُحجر عن الجميع)، وإخفاء كلمات
محددة من رسائلك الجديدة. فك الحظر أو حذف كلمة مخفية لا يعيد محتوى أُخفي سابقًا.
البلاغ الكيدي المتكرر أو إساءة أدوات السلامة مخالفة بحد ذاتها؛ لا إيقاف آلي
بمجرد عدد البلاغات — القرار لمراجعة بشرية.

### 7. الإشراف والإجراءات
كل محتوى علني يراجعه إنسان قبل النشر؛ فرز كلمات مفتاحية قد يحتجز رسالة
للمراجعة، والعالي الخطورة لا يُسلَّم. يمكن للإشراف: رفض/إخفاء محتوى، رفض
تغيير ملف عام، إيقاف حساب أو مصدر إرسال (يخفي محتواه القائم عن الآخرين)،
وإيقاف الاستقبال/الضيوف/النشر مؤقتًا لحماية الخدمة. لا نعد بمهلة مراجعة
محددة في التجربة. **TODO (قرار المشغّل/أحمد):** مهل مستهدفة معلنة وساعات تغطية
وتصعيد طوارئ، في [MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md).

### 8. حسابك ومسؤوليتك
أنت مسؤول عما ترسله وتنشره باسمك، وعن حماية وسيلة دخولك. اسم المستخدم فريد
وتغيير الملف العام يخضع لمراجعة، والاسم السابق يبقى محجوزًا. يمكنك تصدير
بياناتك وحذف رسائلك أو حسابك (انظر [ACCOUNT-DELETION.md](ACCOUNT-DELETION.md))؛
الحذف فوري ولا رجعة فيه؛ وحدود أثره على إيقاف الإساءة موضحة بصدق في صفحة الحذف (منع العودة بحساب جديد غير مضمون بعد).

### 9. الملكية والترخيص
محتواك يبقى لك. بإرسال سؤال بموافقة نشر وبرد المستقبِل ونشره، تمنح TellMeToo
ترخيصًا بعرضه داخل الخدمة وعروض الفعاليات المرتبطة بها حتى تحذفه أو يُحذف
حسابك؛ المحتوى الخاص لا يُعرض إلا لمستقبِله وللإشراف في حالة محددة.
**TODO (قرار المشغّل/أحمد):** صياغة قانونية نهائية للترخيص ومسؤولية المحتوى
المنسوخ خارج الخدمة.

### 10. لا مدفوعات في التجربة
لا اشتراكات ولا مشتريات ولا كشف هوية مدفوع ولا إعلانات في النموذج الحالي؛ أي
ميزة مدفوعة مستقبلًا تحتاج شروطًا وسياسة خصوصية محدّثتين قبل إطلاقها، ولن
تشمل كشف مرسل مجهول أبدًا.

### 11. إخلاء وتغييرات
الخدمة تجريبية وتُقدَّم «كما هي» دون ضمان استمرار أو خلو من الأخطاء، وقد تتوقف
التجربة أو تتغير حدودها. **TODO (قرار المشغّل/أحمد):** القانون الحاكم، جهة
التواصل الرسمية، آلية إشعار تغيير الشروط وتاريخ السريان عند النشر.

---

## English

### 1. Eligibility: 18+ only
TellMeToo is for adults only. Nobody under 18 may create an account or send as
a guest, and you may not use someone else's account or claim a false age. The
current code requires an "adult verified" flag and terms acceptance from a
trusted source, but real age assurance is not wired yet and a checkbox is not
proof. **TODO (operator/Ahmed decision):** a proportionate age-assurance
mechanism before any real pilot, and what happens when a minor is discovered
(closure, deletion, child-safety escalation).

### 2. Nature of the pilot
A limited pilot with restricted capacity: daily/hourly send limits, daily caps
on public submissions and guests, and the ability to pause intake, guest
sending, or publication when moderation capacity or quota fills. On a pause or
limit refusal you get an explicit message; delivery is never faked.
"Submitted/pending" does not mean the recipient saw it or that it will appear
for them (it may be held for review or filtered by their hidden words).
**TODO (operator/Ahmed decision):** final pilot limit numbers and published
moderation hours, with no false 24-hour coverage promise.

### 3. Content and conduct rules
Prohibited: threats and incitement to harm, harassment and stalking, hate
speech, publishing others' personal data (doxxing), blackmail, explicit sexual
content or soliciting images, any sexual or exploitative content involving a
minor (reported and escalated immediately), links and contact details in
messages (automatically held for review), spam and flooding, impersonation,
and evading blocks, limits, or suspension with alternate accounts. Content is
text only (up to 500 characters); no images, media, or DMs in the pilot.

### 4. Private stays private; public needs three consents
Confessions and private messages are never published and never appear in
events. A public question needs your explicit consent at send time + the
recipient's confirmation with their answer + platform moderation approval, and
may be refused at any step without a detailed reason.
**TODO (operator/Ahmed decision):** does a refused/removed user get a notice
and a general reason? There is no appeal path in the current code —
**TODO:** an appeal channel and timeframe before launch, or an explicit
statement that the pilot has none.

### 5. Anonymity and its limits
You may send without showing your name to the recipient, or named if you
choose. There is no way — paid or free — to reveal an anonymous sender, and no
fake messages or manufactured activity from the platform. But anonymous is not
absolute disappearance: an internal identifier exists for abuse prevention
(see [PRIVACY.md](PRIVACY.md) §4), what you write may identify you, and a
recipient can screenshot or copy what they receive outside the app — we
cannot prevent that and do not claim to.
Abusing anonymity (threats/harassment/blackmail) exposes you to blocking,
suspension, and legal escalation where appropriate.

### 6. Your tools: block, report, hidden words, pause receiving
You can pause receiving questions, disallow anonymous or guest senders, block
a sender without learning who they are, report content (hidden for you
immediately; serious content quarantined for everyone), and hide specific
words from your new messages. Unblocking or removing a hidden word never
restores previously hidden content. Repeated malicious reporting or abusing
safety tools is itself a violation; there is no automatic suspension by report
count — decisions are human-reviewed.

### 7. Moderation and enforcement
Every public item is human-reviewed before publication; keyword triage may
hold a message for review, and high-risk content is not delivered. Moderation
may: reject/hide content, refuse a public profile change, suspend an account
or sending source (hiding its existing content from others), and temporarily
pause intake/guests/publication to protect the service. No specific review
timeframe is promised in the pilot. **TODO (operator/Ahmed decision):**
published target timeframes, coverage hours, and emergency escalation, in
[MODERATION-SAFETY-RUNBOOK.md](MODERATION-SAFETY-RUNBOOK.md).

### 8. Your account and responsibility
You are responsible for what you send and publish under your name, and for
protecting your sign-in method. Usernames are unique, public profile changes
are reviewed, and a former username stays reserved. You can export your data
and delete your messages or account (see
[ACCOUNT-DELETION.md](ACCOUNT-DELETION.md)); deletion is immediate and
irreversible; its honest limits regarding abuse suspension are stated on
the deletion page (preventing return under a new account is not yet
guaranteed).

### 9. Ownership and licence
Your content remains yours. By sending a question with publication consent, and
the recipient answering and it being published, you license TellMeToo to display
it within the service and related event displays until you delete it or your
account is deleted; private content is shown only to its recipient and to
moderation in a specific case. **TODO (operator/Ahmed decision):** final legal
wording for the licence and liability for content copied outside the service.

### 10. No payments in the pilot
No subscriptions, purchases, paid identity reveal, or ads in the current
prototype; any future paid feature needs updated terms and privacy policy
before launch, and will never include revealing an anonymous sender.

### 11. Disclaimer and changes
The service is experimental, provided "as is" without guarantee of continuity
or freedom from errors, and the pilot may stop or its limits change.
**TODO (operator/Ahmed decision):** governing law, official contact, how terms
changes are announced, and the effective date at publication.
