import React, { useEffect, useState } from 'react';
import { checkMessageSafety } from './content-safety.mjs';

export default function PrivateReplyThread({ questionId, phrase, req, online }) {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');

  async function loadReplies() {
    setLoading(true);
    try {
      const res = await req('GET', '/v1/questions/' + encodeURIComponent(questionId) + '/private-replies');
      setItems(Array.isArray(res.items) ? res.items : []);
    } catch {
      setItems([]);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadReplies();
  }, [questionId]);

  async function sendReply(e) {
    e.preventDefault();
    const clean = text.trim();
    if (!clean || busy || !online) return;
    const pre = checkMessageSafety(clean);
    if (!pre.safe && pre.severity === 'high') {
      setNotice(phrase(
        'الرد ده مرفوض تلقائيًا لمخالفة قواعد المجتمع الآمن.',
        'This reply was blocked by community safety rules.'
      ));
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const res = await req('POST', '/v1/questions/' + encodeURIComponent(questionId) + '/private-reply', { text: clean });
      if (res.blocked) {
        setNotice(phrase(
          'تم منع الرد لمخالفة قواعد الأمان وتم تحويله للمراجعة.',
          'Reply blocked by safety rules and flagged for review.'
        ));
      } else {
        setText('');
        await loadReplies();
      }
    } catch {
      setNotice(phrase('الرد ما اتبعتش. جرّب تاني.', 'Reply did not send. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="private-reply-box" aria-label={phrase('الرد الخاص', 'Private reply')}>
      <h3>{phrase('رد خاص (يفضل بينكم ومش بيتنشر)', 'Private reply (stays private, never published)')}</h3>
      {loading ? (
        <p className="small">{phrase('جارٍ تحميل الردود…', 'Loading replies…')}</p>
      ) : items.length > 0 ? (
        <div className="chat-thread compact">
          {items.map(r => (
            <div key={r.id} className={'chat-bubble ' + (r.fromMe ? 'mine' : 'theirs')}>
              <small>{r.fromMe ? phrase('أنت', 'You') : phrase('الطرف التاني (مجهول)', 'Other person (anonymous)')}</small>
              <p dir="auto">{r.text}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="small">{phrase('تقدر ترد بشكل خاص هنا من غير ما تنشر الرسالة أو تكشف هوية المرسل.', 'You can reply privately here without publishing or revealing the sender.')}</p>
      )}
      {notice && <p className="notice" role="status">{notice}</p>}
      <div className="chat-composer">
        <input
          dir="auto"
          type="text"
          maxLength={500}
          value={text}
          disabled={busy || !online}
          onChange={e => setText(e.target.value)}
          placeholder={phrase('اكتب ردك الخاص هنا…', 'Write your private reply…')}
          aria-label={phrase('رد خاص', 'Private reply')}
        />
        <button type="button" className="primary" disabled={busy || !online || !text.trim()} onClick={sendReply}>
          {busy ? phrase('جارٍ الإرسال…', 'Sending…') : phrase('رد خاص', 'Reply privately')}
        </button>
      </div>
    </section>
  );
}
