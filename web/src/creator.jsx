import React,{useEffect,useRef,useState} from 'react';
import {POLL_MAX_OPTIONS,POLL_MIN_OPTIONS,POLL_RESULTS_MIN,nextObsDelay} from './creator.mjs';

// Honest counts only: every number comes from GET /v1/creator/stats,
// which the lab derives from the account's actual state. Nothing here
// estimates reach or followers the product does not measure.
export function CreatorStats({stats,phrase}){
  if(!stats)return null;
  const rows=[
    ['messagesWithYou','رسائل عندك دلوقتي','Messages with you now'],
    ['publishableQuestions','أسئلة ممكن تتنشر','Questions that may be published'],
    ['publishedAnswers','ردود منشورة','Published answers'],
    ['heartsReceived','قلوب على ردودك','Hearts on your answers'],
    ['sessionsCreated','جلسات عملتها','Sessions you created'],
    ['pollVotes','أصوات في استطلاعاتك','Votes in your polls'],
  ].filter(([k])=>Number.isFinite(stats[k]));
  if(!rows.length)return null;
  return <section className="panel creator-stats" aria-labelledby="creatorStatsTitle">
    <h2 id="creatorStatsTitle">{phrase('أرقامك','Your numbers')}</h2>
    <dl className="metrics">{rows.map(([k,a,b])=><div key={k}><dt>{phrase(a,b)}</dt><dd><bdi>{stats[k]}</bdi></dd></div>)}</dl>
    <p className="small">{phrase('دي أعداد حسابك الفعلية هنا، مش تقديرات.','These are your actual counts here — no estimates.')}</p>
  </section>;
}

export function CreatorPolls({polls,unavailable,busy,phrase,onCreate,onVote,onClose}){
  const [question,setQuestion]=useState('');
  const [options,setOptions]=useState(['','']);
  const filled=options.map(o=>o.trim()).filter(Boolean);
  const distinct=new Set(filled.map(o=>o.toLocaleLowerCase())).size===filled.length;
  const ready=!!question.trim()&&filled.length>=POLL_MIN_OPTIONS&&distinct;
  const hint=!question.trim()
    ?phrase('اكتب سؤال الاستطلاع علشان تقدر تنشره.','Write the poll question to publish it.')
    :filled.length<POLL_MIN_OPTIONS
      ?phrase('محتاج اختيارين على الأقل.','You need at least two options.')
      :!distinct
        ?phrase('فيه اختيار مكرر — غيّره.','One option is repeated — change it.')
        :'';
  async function submit(e){
    e.preventDefault();
    if(!ready||busy)return;
    const ok=await onCreate({question:question.trim(),options:filled});
    if(ok){setQuestion('');setOptions(['','']);}
  }
  return <section className="panel creator-polls" aria-labelledby="creatorPollsTitle">
    <h2 id="creatorPollsTitle">{phrase('استطلاعات','Polls')}</h2>
    <p className="small">{phrase('النتيجة بتظهر بعد '+POLL_RESULTS_MIN+' أصوات، أو أول ما تقفل الاستطلاع — علشان محدش يتعرف من صوته بدري.','Results appear after '+POLL_RESULTS_MIN+' votes, or as soon as you close the poll — so nobody is singled out early.')}</p>
    {unavailable
      ?<p className="notice">{phrase('الاستطلاعات مش متاحة على السيرفر ده لسه.','Polls are not available on this server yet.')}</p>
      :<>
      <form className="poll-form" onSubmit={submit}>
        <label>{phrase('سؤال الاستطلاع','Poll question')}
          <input dir="auto" maxLength={140} value={question} onChange={e=>setQuestion(e.target.value)} placeholder={phrase('تحبوا نتكلم عن إيه المرة الجاية؟','What should we talk about next time?')}/>
        </label>
        {options.map((option,i)=><div className="poll-option-row" key={i}>
          <label>{phrase('اختيار '+(i+1),'Option '+(i+1))}
            <input dir="auto" maxLength={60} value={option} onChange={e=>setOptions(options.map((o,j)=>j===i?e.target.value:o))}/>
          </label>
          {options.length>POLL_MIN_OPTIONS&&<button type="button" className="quiet" disabled={busy} onClick={()=>setOptions(options.filter((_,j)=>j!==i))}>{phrase('شيله','Remove')}</button>}
        </div>)}
        <div className="actions">
          {options.length<POLL_MAX_OPTIONS&&<button type="button" disabled={busy} onClick={()=>setOptions([...options,''])}>{phrase('اختيار كمان','Add an option')}</button>}
          <button type="submit" className="primary" disabled={!ready||busy} aria-describedby={hint?'pollHint':undefined}>{phrase('انشر الاستطلاع','Publish poll')}</button>
        </div>
        {hint&&<p className="small" id="pollHint" aria-live="polite">{hint}</p>}
      </form>
      {!polls?.length&&<p className="small">{phrase('لسه مفيش استطلاعات. أول واحد منك هيظهر هنا.','No polls yet. Your first one will show up here.')}</p>}
      {polls?.map(poll=><article className="poll" key={poll.id}>
        <div className="row">
          <h3 dir="auto">{poll.question}</h3>
          <span className={'badge '+(poll.status==='open'?'green':'sand')}>{poll.status==='open'?phrase('مفتوح','Open'):phrase('مقفول','Closed')}</span>
        </div>
        <p className="small"><bdi>{poll.totalVotes}</bdi> {phrase('صوت لحد دلوقتي','votes so far')}</p>
        <ul className="poll-options">
          {poll.options.map(option=>{
            const mine=poll.myVoteOptionId===option.id;
            const canVote=poll.status==='open'&&!poll.myVoteOptionId;
            return <li key={option.id}>
              {canVote
                ?<button type="button" className="poll-vote" disabled={busy} onClick={()=>onVote(poll.id,option.id)}><span dir="auto">{option.label}</span><span>{phrase('صوّت','Vote')}</span></button>
                :<div className={'poll-result'+(mine?' mine':'')}>
                  <div className="row"><span dir="auto">{option.label}{mine?' · '+phrase('صوتك','your vote'):''}</span>
                  {poll.resultsVisible&&<bdi>{option.percent}% · {option.votes}</bdi>}</div>
                  {poll.resultsVisible&&<div className="poll-bar" aria-hidden="true"><span style={{width:Math.min(100,Math.max(0,option.percent||0))+'%'}}/></div>}
                </div>}
            </li>;
          })}
        </ul>
        {!poll.resultsVisible&&<p className="small">{phrase('النتيجة مستخبية لحد '+POLL_RESULTS_MIN+' أصوات أو قفل الاستطلاع.','Results stay hidden until '+POLL_RESULTS_MIN+' votes or the poll closes.')}</p>}
        {poll.status==='open'&&<div className="actions"><button type="button" disabled={busy} onClick={()=>onClose(poll.id)}>{phrase('اقفل الاستطلاع واعرض النتيجة','Close poll and show results')}</button></div>}
      </article>)}
      </>}
  </section>;
}

export function formatOpensAt(iso,lang){
  const d=new Date(iso);
  if(Number.isNaN(d.getTime()))return '';
  return new Intl.DateTimeFormat(lang==='en'?'en-GB':'ar-EG-u-nu-latn',{weekday:'long',day:'numeric',month:'long',hour:'numeric',minute:'2-digit'}).format(d);
}

// Clean OBS browser source (?obs=1): transparent page, only the approved
// question, no lab labels, no buttons. It refreshes itself with backoff
// so a stream never needs a manual reload and a down server is not
// hammered. The slug in the URL is the capability; only a question that
// passed review is ever returned by the API.
export function ObsClean({slug,lang,phrase,fetchOverlay}){
  const [view,setView]=useState(null);
  const delay=useRef(0);
  useEffect(()=>{
    document.documentElement.classList.add('obs-clean-mode');
    let alive=true,timer=null;
    const tick=async()=>{
      let ok=true;
      try{
        const d=await fetchOverlay(slug);
        if(alive)setView({item:d.item??d.question??null,status:d.status||(d.active?'open':'ended'),startsAt:d.startsAt||null});
      }catch{ok=false;}
      delay.current=nextObsDelay(delay.current,ok);
      if(alive)timer=setTimeout(tick,delay.current);
    };
    tick();
    return()=>{alive=false;clearTimeout(timer);document.documentElement.classList.remove('obs-clean-mode');};
  },[slug]);
  return <main className="obs-clean" aria-live="polite">
    {view?.item
      ?<div className="obs-clean-card"><p dir="auto">{view.item.text}</p>{view.item.answer&&<p className="obs-clean-answer" dir="auto">{view.item.answer}</p>}</div>
      :view?.status==='scheduled'&&view.startsAt
        ?<div className="obs-clean-card"><p>{phrase('الأسئلة هتفتح ','Questions open ')+formatOpensAt(view.startsAt,lang)}</p></div>
        :null}
  </main>;
}
