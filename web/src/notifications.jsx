import React, { useEffect, useState } from 'react';

const LABELS = {
  message: ['وصلتك رسالة جديدة في صندوقك', 'You received a new message in your inbox'],
  private_reply: ['في رد خاص جديد على رسالتك', 'New private reply on your message'],
  answer_published: ['تمت الموافقة ونشر ردك العام', 'Your public answer is now live'],
  reaction: ['حد اتفاعل مع ردك العام', 'Someone reacted to your answer'],
  follow: ['متابع جديد انضم لعدد متابعينك (الهوية مخفية)', 'A new follower joined your count (identity stays private)'],
  chat_match: ['تم توصيلك بشخص جديد في الدردشة العشوائية', 'You matched with someone in Random Chat'],
  system: ['تحديث أمان من TellMeToo', 'Safety update from TellMeToo'],
};

export function browserNotificationStatus() {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') return 'unsupported';
  return Notification.permission; // 'default' | 'granted' | 'denied'
}

export async function requestBrowserNotifications(phrase) {
  if (typeof window === 'undefined' || typeof Notification === 'undefined') {
    return { ok: false, state: 'unsupported', message: phrase('المتصفح ده مش بيدعم إشعارات الجهاز.', 'This browser does not support device notifications.') };
  }
  const perm = await Notification.requestPermission();
  if (perm === 'granted') {
    try {
      new Notification('TellMeToo', {
        body: phrase('تم تفعيل الإشعارات الآمنة بنجاح! مش بنعرض أي نص خاص على شاشة القفل.', 'Safe notifications enabled! Private message text is never shown on your lock screen.'),
        icon: '/brand/app-icon-192.png',
      });
    } catch {
      // ignore sandbox notification constructor limitations
    }
    return { ok: true, state: 'granted', message: phrase('تم تفعيل إشعارات الجهاز بنجاح.', 'Device notifications are enabled.') };
  }
  return {
    ok: false,
    state: perm,
    message: perm === 'denied'
      ? phrase('الإشعارات مقفولة من إعدادات المتصفح. تقدر تفعّلها من شريط العنوان.', 'Notifications are blocked in browser settings. You can allow them from the address bar.')
      : phrase('ما تمش تفعيل الإشعارات دلوقتي.', 'Notifications were not enabled.'),
  };
}

export default function NotificationsPanel({ phrase, items, unreadCount, busy, onMarkAllRead, onOpenTarget }) {
  const [perm, setPerm] = useState(browserNotificationStatus);
  const [permMsg, setPermMsg] = useState('');

  useEffect(() => {
    setPerm(browserNotificationStatus());
  }, []);

  async function enablePush() {
    const res = await requestBrowserNotifications(phrase);
    setPerm(res.state);
    setPermMsg(res.message);
  }

  return (
    <section className="notifications-shell" aria-label={phrase('الإشعارات', 'Notifications')}>
      <div className="panel notif-banner">
        <div>
          <span className="stage-kicker">{phrase('خصوصية تامة', 'Privacy first')}</span>
          <h2>{phrase('إشعاراتك لحظة بلحظة', 'Your activity, without leaks')}</h2>
          <p className="small">{phrase(
            'الإشعارات بتنبهك بالجديد بس — عمرها ما بتعرض اسم مرسل مجهول أو اسم متابع أو نص رسالة خاصة.',
            'Notifications keep you updated without ever exposing anonymous senders, follower identities, or private message text.'
          )}</p>
        </div>
        <div className="actions">
          {perm !== 'granted' && perm !== 'unsupported' && (
            <button type="button" className="primary" onClick={enablePush}>
              {phrase('تفعيل إشعارات الجهاز', 'Enable device alerts')}
            </button>
          )}
          {perm === 'granted' && (
            <span className="badge green">{phrase('إشعارات الجهاز مفعّلة', 'Device alerts on')}</span>
          )}
          {unreadCount > 0 && (
            <button type="button" disabled={busy} onClick={onMarkAllRead}>
              {phrase('تحديد الكل كمقروء', 'Mark all as read')}
            </button>
          )}
        </div>
        {permMsg && <p className="small" role="status">{permMsg}</p>}
      </div>

      {!items.length ? (
        <div className="empty">
          <p>{phrase('مفيش إشعارات جديدة دلوقتي. شارك رابطك مع صحابك علشان تبدأ!', 'No notifications yet. Share your link with friends to get started!')}</p>
        </div>
      ) : (
        <ul className="notif-list">
          {items.map(n => {
            const pair = LABELS[n.kind] || LABELS.system;
            return (
              <li key={n.id} className={'notif-item' + (n.read ? '' : ' unread')}>
                <div className="notif-copy">
                  <span className={'notif-dot' + (n.read ? ' read' : '')} aria-hidden="true" />
                  <div>
                    <strong>{phrase(pair[0], pair[1])}</strong>
                    <small>{n.read ? phrase('مقروء', 'Read') : phrase('جديد', 'New')}</small>
                  </div>
                </div>
                {onOpenTarget && (
                  <button
                    type="button"
                    className="quiet"
                    onClick={() => onOpenTarget(n)}
                  >
                    {n.kind === 'chat_match'
                      ? phrase('افتح الدردشة', 'Open chat')
                      : n.kind === 'follow'
                        ? phrase('افتح حسابي', 'Open profile')
                        : phrase('افتح الرسائل', 'Open inbox')}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
