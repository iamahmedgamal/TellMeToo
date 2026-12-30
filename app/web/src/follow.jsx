import { useEffect, useState } from 'react';
import { api, T, why, ago } from './lib.mjs';
import { A, Err, Face, Who } from './parts.jsx';

// Published replies from the pages you follow, newest first, and the list of those pages.
export function Following() {
  const [feed, setFeed] = useState(), [pages, setPages] = useState(), [error, setError] = useState('');
  const load = more => api('GET', '/feed' + (more ? '?before=' + feed.next : '')).then(r => setFeed(f => ({ ...r, items: more ? [...f.items, ...r.items] : r.items })), e => setError(why(e)));
  useEffect(() => { load(); api('GET', '/following').then(r => setPages(r.items), e => setError(why(e))); }, []);
  const unfollow = h => api('DELETE', '/follow/' + h, {}).then(() => { setPages(p => p.filter(x => x.handle !== h)); setFeed(f => f && { ...f, items: f.items.filter(x => x.handle !== h) }); }, e => setError(why(e)));
  return <main className="plain"><A to="/" className="btn small line">{T('رجوع لرسايلك', 'Back to your messages')}</A><h1>{T('اللي بتتابعهم', 'People you follow')}</h1>
    {error && <Err>{error}</Err>}
    {pages && !pages.length && <p>{T('لسه مش بتتابع حد. افتح لينك أي حد ودوس "تابِع"، وردوده المنشورة هتظهر هنا.', 'You don’t follow anyone yet. Open someone’s link and tap Follow, and their published replies will show up here.')}</p>}
    {feed?.items.length > 0 && <section className="answers">{feed.items.map(a => <article key={a.id}>
      <div className="feed-head"><Face p={a} size={40} /><p className="when"><A to={'/' + a.handle}><Who p={a} /></A> {ago(a.at)}</p></div><p dir="auto">{a.text}</p>{a.reply && <p dir="auto" className="reply">{a.reply}</p>}{a.pic && <img src={a.pic} alt={T(`صورة رد بيها ${a.name}`, `A picture ${a.name} replied with`)} loading="lazy" />}</article>)}
      {feed.next && <button className="btn line wide" onClick={() => load(true)}>{T('ردود أقدم', 'Older replies')}</button>}</section>}
    {pages?.length > 0 && <section><h2>{T('الصفحات', 'Pages')}</h2><ul className="page-list">{pages.map(p => <li key={p.handle} className="page-row">
      <A to={'/' + p.handle} className="feed-head"><Face p={p} size={40} /><Who p={p} /> <bdi dir="ltr" className="when">/{p.handle}</bdi></A>
      <button className="btn small line" onClick={() => unfollow(p.handle)}>{T('إلغاء المتابعة', 'Unfollow')}</button></li>)}</ul></section>}
  </main>;
}
