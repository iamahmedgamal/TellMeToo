import { useEffect, useState } from 'react';
import { api, T, why, useLang } from './lib.mjs';
import { A, LangSwitch, Logo } from './parts.jsx';

const Doc = ({ title, children }) => <main className="plain doc"><header className="top"><A to="/" aria-label="TellMeToo"><Logo height={28} /></A><LangSwitch /></header><h1>{title}</h1>{children}</main>;
function Contact() { const [c, setC] = useState(); useEffect(() => { api('GET', '/config').then(r => setC(r.contact), () => {}); }, []); return c ? <p>{T('للتواصل:', 'Contact:')} <a href={'mailto:' + c}>{c}</a></p> : null; }

export function Privacy() {
  useLang();
  return <Doc title={T('الخصوصية', 'Privacy')}>
    <h2>{T('لو بتبعت رسالة', 'If you send a message')}</h2><p>{T('مش بنطلب اسمك ولا إيميلك. صاحب الصفحة بيشوف الكلام ووقته بس. بنحط رقم عشوائي على جهازك عشان لو حد حظرك الحظر يشتغل، ومش بنقول لصاحب الصفحة عليه.', 'We don’t ask for your name or email. The page owner sees only the text and when it was sent. We put a random number on your device so that blocking works, and we never show it to the owner.')}</p><p>{T('عنوان الـ IP ونوع الجهاز وشركة النت والمدينة التقريبية بيتحفظوا مشفّرين مع الرسالة ٩٠ يوم. صاحب الصفحة مش بيشوفهم أبدًا، والمشرف بيشوفهم بس لو الرسالة اتبلّغ عنها، عشان يوقف اللي بيأذي الناس. ولو جهة رسمية طلبتهم بالقانون ممكن نسلّمهم. لو الكلام نفسه بيكشفك، إحنا مش هنقدر نخبّي ده.', 'Your IP address, device type, internet provider and approximate city are kept with the message, encrypted, for 90 days. The page owner never sees them. A moderator sees them only if the message is reported, to stop people who cause harm. We may hand them over if the law requires it. If the words themselves give you away, we can’t hide that.')}</p>
    <h2>{T('لو عندك صفحة', 'If you have a page')}</h2><p>{T('بنحفظ رقم حسابك عند جوجل وإيميله، والاسم واللينك اللي اخترتهم، ورسايلك وردودك مشفّرة. الإيميل مش بيظهر لحد غير فريق الإدارة، وبنستخدمه بس لو احتجنا نكلمك عن حسابك. مش بنحفظ سنة ميلادك.', 'We store your Google account number and its email address, the name and link you chose, and your messages and replies, encrypted. Only our staff can see the email, and we use it only to contact you about your account. We don’t store your birth year.')}</p>
    <h2>{T('المتابعة', 'Following')}</h2><p>{T('أي حد عنده حساب يقدر يتابع صفحتك ويشوف ردودك المنشورة. إنت بتشوف عدد اللي بيتابعوك بس، من غير أسماء، ومحدش غيرك بيشوف العدد ده.', 'Anyone with an account can follow your page and see your published replies. You see how many people follow you, never who, and nobody else sees that number.')}</p>
    <h2>{T('مين بيشوف الرسايل', 'Who can see messages')}</h2><p>{T('إنت واللي بعت. ولو حد بلّغ عن رسالة، المشرف بيشوف نسخة منها عشان يراجعها، والنسخة وبيانات اللي بعتها بيتمسحوا بعد ٩٠ يوم من القرار. ولو جهاز حاول يبعت كلام ممنوع كذا مرة، أو كذا حد بلّغ عنه، بيقف لوحده لفترة. مش بنبيع بيانات ومفيش إعلانات.', 'You and the sender. If a message is reported, a moderator sees a copy to review it, and the copy and the sender’s details are deleted 90 days after the decision. A device that keeps trying to send banned content, or is reported by several people, is paused automatically. We don’t sell data and there are no ads.')}</p>
    <h2>{T('المسح', 'Deleting')}</h2><p>{T('تقدر تنزّل بياناتك أو تمسح حسابك من الإعدادات، والمسح بيحصل في ساعتها. واللي بعت يقدر يمسح رسالته من اللينك بتاعها. الموقع شغال على سيرفرات Cloudflare، والدخول عن طريق جوجل.', 'You can download your data or delete your account in settings, and deletion is immediate. Senders can delete a message from its link. The site runs on Cloudflare and sign-in is handled by Google.')}</p><Contact />
  </Doc>;
}
export function Terms() {
  useLang();
  return <Doc title={T('القواعد', 'Rules')}>
    <p>{T('الصراحة مسموحة، حتى لو بتوجع. الأذى لأ.', 'Honesty is allowed, even when it stings. Harm isn’t.')}</p>
    <h2>{T('ممنوع', 'Not allowed')}</h2><ul><li>{T('التهديد والابتزاز ونشر صور أو بيانات حد.', 'Threats, blackmail, or sharing someone’s pictures or details.')}</li><li>{T('الكلام الجنسي أو طلب صور.', 'Sexual messages or asking for pictures.')}</li><li>{T('أي حاجة فيها أذى لطفل. دي بنبلّغ عنها الجهات المختصة.', 'Anything that harms a child. We report this to the authorities.')}</li><li>{T('التحريض على حد بسبب دينه أو أصله أو نوعه.', 'Attacking people for their religion, origin or gender.')}</li><li>{T('الإعلانات والنصب وانتحال شخصية حد.', 'Spam, scams, or pretending to be someone else.')}</li></ul>
    <h2>{T('اللي بنعمله', 'What we do')}</h2><p>{T('في رسايل بتتوقف قبل ما توصل، ورسايل بتروح للمتفلتر. أي بلاغ بيراجعه شخص، واللي يكسر القواعد بيتمنع من الإرسال أو حسابه بيتوقف.', 'Some messages are stopped before they arrive and others go to Filtered. A person reviews every report, and whoever breaks the rules loses the ability to send or has their account suspended.')}</p>
    <h2>{T('السن', 'Age')}</h2><p>{T('عمل صفحة لمن هم ١٨ سنة أو أكبر.', 'You must be 18 or over to have a page.')}</p><h2>{T('النشر', 'Publishing')}</h2><p>{T('أي رسالة بتبعتها ممكن صاحب الصفحة ينشرها مع رده.', 'The page owner may publish any message you send, along with their reply.')}</p><Contact />
  </Doc>;
}
export function Missing({ error, title, retry }) {
  useLang(); const gone = ['no_page', 'no_message', 'not_found', 'bad_handle'].includes(error?.code);
  return <main className="poster t-yellow sent"><h1 className="big">{title || (gone ? T('مفيش صفحة بالاسم ده', 'There’s no page with this name') : T('الصفحة ما فتحتش', 'The page didn’t open'))}</h1><p>{gone ? T('ممكن اللينك مكتوب غلط أو صاحبه مسحه.', 'The link may be mistyped, or its owner deleted it.') : why(error)}</p><div className="actions">{!gone && <button className="btn" onClick={retry || (() => location.reload())}>{T('جرّب تاني', 'Try again')}</button>}<A to="/" className={gone ? 'btn' : 'btn line'}>{T('اعمل لينك ليك', 'Make your own link')}</A></div></main>;
}
