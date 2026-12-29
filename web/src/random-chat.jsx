import React, { useEffect, useState, useRef } from 'react';
import { checkMessageSafety } from './content-safety.mjs';

export default function RandomChat({ phrase, req, online }) {
  const [status, setStatus] = useState('idle'); // idle | waiting | active
  const [sessionId, setSessionId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const listRef = useRef(null);

  async function refresh() {
    try {
      const s = await req('GET', '/v1/random-chat/session');
      setStatus(s.status || 'idle');
      setSessionId(s.sessionId || null);
      setMessages(Array.isArray(s.messages) ? s.messages : []);
    } catch {
      // keep current state
    }
  }

  useEffect(() => {
    refresh();
  }, []);

  useEffect(() => {
    if (status !== 'active' && status !== 'waiting') return;
    const timer = setInterval(() => {
      if (online) refresh();
    }, 3500);
    return () => clearInterval(timer);
  }, [status, online]);

  useEffect(() => {
    if (listRef.current) {
      listRef.current.scrollTop = listRef.current.scrollHeight;
    }
  }, [messages.length]);

  async function join() {
    if (busy || !online) return;
    setBusy(true);
    setNotice('');
    setReportOpen(false);
    try {
      const res = await req('POST', '/v1/random-chat/join', {});
      setStatus(res.status || 'waiting');
      setSessionId(res.sessionId || null);
      setMessages(Array.isArray(res.messages) ? res.messages : []);
    } catch {
      setNotice(phrase('معرفناش نبدأ المحادثة دلوقتي. جرّب تاني.', 'Could not start a chat right now. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function leave(thenJoin = false) {
    if (busy) return;
    setBusy(true);
    setNotice('');
    setReportOpen(false);
    try {
      await req('POST', '/v1/random-chat/leave', {});
      setStatus('idle');
      setSessionId(null);
      setMessages([]);
      if (thenJoin) {
        const res = await req('POST', '/v1/random-chat/join', {});
        setStatus(res.status || 'waiting');
        setSessionId(res.sessionId || null);
        setMessages(Array.isArray(res.messages) ? res.messages : []);
      }
    } catch {
      setNotice(phrase('حصلت مشكلة وقت إنهاء المحادثة.', 'Could not end the chat right now.'));
    } finally {
      setBusy(false);
    }
  }

  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || busy || !online || status !== 'active') return;
    const pre = checkMessageSafety(text);
    if (!pre.safe && pre.severity === 'high') {
      setNotice(phrase(
        'الرسالة دي مرفوضة تلقائيًا لمخالفة قواعد المجتمع الآمن (ممنوع أي محتوى جنسي أو مؤذي).',
        'This message was blocked by community safety rules (sexual or harmful content is strictly prohibited).'
      ));
      return;
    }
    setBusy(true);
    setNotice('');
    try {
      const res = await req('POST', '/v1/random-chat/messages', { text });
      if (res.blocked) {
        setNotice(phrase(
          'تم منع الرسالة لمخالفة قواعد الأمان وتم تسجيلها للمراجعة.',
          'Message blocked by safety rules and flagged for moderation review.'
        ));
      } else {
        setDraft('');
        if (res.item) setMessages(prev => [...prev, res.item]);
        await refresh();
      }
    } catch {
      setNotice(phrase('الرسالة ما اتبعتتش. جرّب تاني.', 'Message did not send. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  async function submitReport(e) {
    e.preventDefault();
    if (!reportReason || busy) return;
    setBusy(true);
    setNotice('');
    try {
      await req('POST', '/v1/random-chat/report', { reason: reportReason });
      setStatus('idle');
      setSessionId(null);
      setMessages([]);
      setReportOpen(false);
      setReportReason('');
      setNotice(phrase(
        'تم استلام البلاغ وإنهاء المحادثة وحظر الطرف التاني نهائيًا من الظهور لك.',
        'Report received. The chat ended and this person will never be matched with you again.'
      ));
    } catch {
      setNotice(phrase('ما قدرناش نبعت البلاغ دلوقتي.', 'Could not submit the report right now.'));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel random-chat-shell" aria-label={phrase('دردشة عشوائية مجهولة', 'Anonymous random chat')}>
      <div className="random-chat-hero">
        <div>
          <span className="stage-kicker">{phrase('مجهول · آمن ومحترم', 'Anonymous · Safe & moderated')}</span>
          <h2>{phrase('دردشة عشوائية من غير ما حد يعرف التاني', 'Chat with someone random, completely anonymously')}</h2>
          <p>{phrase(
            'اسمك وحسابك مخفيين تمامًا عن الطرف التاني. ممنوع أي محتوى جنسي أو إساءة — الفلتر التلقائي والإبلاغ شغالين طول الوقت.',
            'Your name and profile stay completely hidden. Sexual or abusive content is strictly prohibited — automated safety filtering and instant reporting are always active.'
          )}</p>
        </div>
      </div>

      {notice && <p className="notice" role="status">{notice}</p>}

      {status === 'idle' && (
        <div className="random-chat-start">
          <ul className="safety-bullets">
            <li>{phrase('هوية الطرفين مخفية بالكامل.', 'Both identities stay completely hidden.')}</li>
            <li>{phrase('ممنوع أي محتوى جنسي أو تحرش أو بيانات شخصية.', 'Zero tolerance for sexual content, harassment, or personal info.')}</li>
            <li>{phrase('تقدر تغيّر الشخص أو تبلّغ وتحظر بضغطة واحدة.', 'Switch partner, leave, or report & block in one tap.')}</li>
          </ul>
          <button className="primary wide" disabled={busy || !online} onClick={join}>
            {busy ? phrase('جارٍ التوصيل…', 'Connecting…') : phrase('ابدأ دردشة عشوائية', 'Start random chat')}
          </button>
        </div>
      )}

      {status === 'waiting' && (
        <div className="random-chat-waiting">
          <p role="status"><strong>{phrase('بندوّرلك على شخص متاح دلوقتي…', 'Looking for an available match…')}</strong></p>
          <p className="small">{phrase('أول ما شخص تاني يدخل الدردشة هتبدأ فورًا.', 'As soon as someone joins, your anonymous chat will start.')}</p>
          <div className="actions">
            <button onClick={refresh} disabled={busy}>{phrase('تحديث', 'Refresh')}</button>
            <button onClick={() => leave(false)} disabled={busy}>{phrase('إلغاء الانتظار', 'Cancel')}</button>
          </div>
        </div>
      )}

      {status === 'active' && (
        <div className="random-chat-active" data-session={sessionId || ''}>
          <div className="random-chat-bar">
            <div>
              <span className="badge green">{phrase('متصل الآن', 'Connected')}</span>
              <strong> {phrase('شخص مجهول', 'Anonymous partner')}</strong>
            </div>
            <div className="actions">
              <button type="button" onClick={() => leave(true)} disabled={busy}>{phrase('شخص تاني', 'Next')}</button>
              <button type="button" onClick={() => setReportOpen(v => !v)} disabled={busy}>{phrase('إبلاغ', 'Report')}</button>
              <button type="button" onClick={() => leave(false)} disabled={busy}>{phrase('إنهاء', 'Leave')}</button>
            </div>
          </div>

          {reportOpen && (
            <form className="panel random-chat-report" onSubmit={submitReport}>
              <h3>{phrase('إبلاغ عن مخالفة وإنهاء المحادثة', 'Report & end chat')}</h3>
              <select aria-label={phrase('سبب البلاغ', 'Report reason')} value={reportReason} onChange={e => setReportReason(e.target.value)}>
                <option value="">{phrase('اختار السبب', 'Choose reason')}</option>
                <option value="sexual">{phrase('محتوى جنسي أو غير لائق', 'Sexual or inappropriate content')}</option>
                <option value="harassment">{phrase('مضايقة أو إساءة', 'Harassment or abuse')}</option>
                <option value="threat">{phrase('تهديد أو ابتزاز', 'Threat or blackmail')}</option>
                <option value="child_safety">{phrase('سلامة الأطفال', 'Child safety')}</option>
                <option value="spam">{phrase('سبام أو إعلانات', 'Spam')}</option>
                <option value="other">{phrase('أخرى', 'Other')}</option>
              </select>
              <div className="actions">
                <button type="submit" className="primary" disabled={!reportReason || busy}>{phrase('إرسال البلاغ وحظر', 'Report & block')}</button>
                <button type="button" onClick={() => setReportOpen(false)} disabled={busy}>{phrase('إلغاء', 'Cancel')}</button>
              </div>
            </form>
          )}

          <div className="chat-thread" ref={listRef} aria-live="polite">
            {messages.length === 0 ? (
              <p className="small chat-empty">{phrase('ابدأ بالتحية! المحادثة خاصة ومحمية بفلتر الأمان.', 'Say hello! This chat is anonymous and protected by safety filters.')}</p>
            ) : (
              messages.map(m => (
                <div key={m.id} className={'chat-bubble ' + (m.fromMe ? 'mine' : 'theirs')}>
                  <small>{m.fromMe ? phrase('أنت', 'You') : phrase('مجهول', 'Anonymous')}</small>
                  <p dir="auto">{m.text}</p>
                </div>
              ))
            )}
          </div>

          <div className="icebreaker-row" aria-label={phrase('اقتراحات لفتح الكلام', 'Icebreakers')}>
            {[
              ['أحلى حاجة حصلتلك الأسبوع ده؟', 'Best thing that happened this week?'],
              ['ترشحلي فيلم أو كتاب حلو؟', 'Any movie or book recommendation?'],
              ['لو تسافر أي بلد بكرة تروح فين؟', 'If you could travel anywhere tomorrow?'],
            ].map(([a, b]) => (
              <button
                key={b}
                type="button"
                className="icebreaker-chip"
                disabled={busy || !online}
                onClick={() => setDraft(phrase(a, b))}
              >
                {phrase(a, b)}
              </button>
            ))}
          </div>

          <form className="chat-composer" onSubmit={send}>
            <input
              dir="auto"
              type="text"
              maxLength={500}
              value={draft}
              disabled={busy || !online}
              onChange={e => setDraft(e.target.value)}
              placeholder={phrase('اكتب رسالة محترمة…', 'Write a respectful message…')}
              aria-label={phrase('رسالة الدردشة', 'Chat message')}
            />
            <button type="submit" className="primary" disabled={busy || !online || !draft.trim()}>
              {phrase('إرسال', 'Send')}
            </button>
          </form>
        </div>
      )}
    </section>
  );
}
