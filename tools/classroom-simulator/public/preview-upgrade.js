(function(root){
  'use strict';
  const VERSION='preview-2026-11-04-v2',DRAFT='az104-review-draft-v3',HISTORY='az104-review-history-v3';
  const copy=v=>JSON.parse(JSON.stringify(v));
  const remaining=(deadline,now)=>Math.max(0,deadline-now);
  const practiceScore=(earned,available)=>available?Math.max(1,Math.min(1000,Math.round(1000*earned/available))):1;
  function points(q,a){
    if(!Array.isArray(a))return 0;
    if(q.type==='dropdown')return Math.max(...(q.solutions||[q.fields.map(f=>f.key)]).map(s=>s.reduce((n,v,k)=>n+Number(a[k]===v),0)));
    const keys=[].concat(q[2]);if(a.length>keys.length||new Set(a).size!==a.length||a.some(k=>!Number.isInteger(k)||k<0||k>=q[1].length))return 0;
    return a.filter(k=>keys.includes(k)).length;
  }
  function storeRecord(storage,record){
    const raw=storage.getItem(HISTORY),records=raw?JSON.parse(raw):[];
    if(!Array.isArray(records))throw Error('Local history is unreadable. Export this attempt before continuing.');
    const old=records.find(r=>r.id===record.id);
    if(old){if(JSON.stringify(old)!==JSON.stringify(record))throw Error('Conflicting saved attempt; original preserved.');return records}
    records.push(copy(record));storage.setItem(HISTORY,JSON.stringify(records));return records;
  }
  function summary(records,behavior,mode){
    const list=records.filter(r=>r.status==='submitted'&&r.explicitSubmit===true&&r.behavior===behavior&&r.mode===mode&&r.version===VERSION);
    return {count:list.length,average:list.length?Math.round(list.reduce((s,r)=>s+r.score,0)/list.length):null};
  }
  function validateDraft(a){
    if(!a||a.version!==VERSION||typeof a.id!=='string'||!['exam','study'].includes(a.behavior)||!['advanced','weak','all'].includes(a.mode)||!Number.isFinite(a.deadline)||!Number.isFinite(a.startedAt)||a.deadline<=a.startedAt||!Array.isArray(a.questions)||!a.questions.length||!Array.isArray(a.answers)||a.answers.length!==a.questions.length||!Array.isArray(a.flags)||a.flags.length!==a.questions.length||!Number.isInteger(a.position)||a.position<0||a.position>=a.questions.length||!['in-progress','submitted','timed-out','abandoned'].includes(a.state))throw Error('Saved draft failed validation. Export it before starting another session.');
    return a;
  }
  root.AZ104PreviewCore={VERSION,DRAFT,HISTORY,remaining,storeRecord,summary,validateDraft,points,practiceScore};
  if(typeof document==='undefined')return;
  let current=null,records=[],blocked=false,lastEnter=0;
  const originalStart=start,originalRender=render,originalChooseMC=chooseMC,originalChooseField=chooseField,originalMove=move,originalReview=review,originalRequestSubmit=requestSubmit;
  const setStatus=t=>{$('connectionStatus').textContent=t};
  function saveDraft(){
    if(!current)return true;
    current.answers=copy(answers);current.flags=copy(flags);current.position=i;
    try{localStorage.setItem(DRAFT,JSON.stringify(current));return true}catch{setStatus('Browser saving failed. Keep this page open and export the recovery file.');$('notice').textContent='Browser saving failed. Export recovery before closing.';return false}
  }
  function accountTime(){if(current&&current.state==='in-progress'&&lastEnter){const now=Math.min(Date.now(),end);current.timeMs[i]=(current.timeMs[i]||0)+Math.max(0,now-lastEnter);lastEnter=now}}
  function restoreGlobals(){questions=copy(current.questions);answers=copy(current.answers);flags=copy(current.flags);i=current.position;end=current.deadline;submitted=current.state!=='in-progress'}
  function exportRecovery(){
    if(!blocked){accountTime();saveDraft()}const payload={format:'az104-local-preview-recovery-v1',exportedAt:new Date().toISOString(),attempt:current,history:records,rawDraft:localStorage.getItem(DRAFT),rawHistory:localStorage.getItem(HISTORY)};
    const link=document.createElement('a'),url=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:'application/json'}));link.href=url;link.download='AZ104-preview-recovery-'+(current?.id||'history')+'.json';link.click();URL.revokeObjectURL(url);
  }
  function bindButton(id,label,fn,parent){const b=document.createElement('button');b.id=id;b.textContent=label;b.addEventListener('click',fn);parent.appendChild(b);return b}
  const banner=document.createElement('section');banner.className='panel';banner.innerHTML='<h2>Protected review preview</h2><p>Original practice choices and questions are retained. Results are saved in this browser only; they are self-scored practice evidence. This preview does not update your Notion ledger. Export recovery before switching devices or clearing browser data.</p>';
  document.querySelector('main').insertBefore(banner,$('setup'));
  bindButton('exportRecovery','Export recovery JSON',exportRecovery,banner);
  const behaviorLabel=document.createElement('label');behaviorLabel.htmlFor='behavior';behaviorLabel.textContent='Answer behavior';
  const behavior=document.createElement('select');behavior.id='behavior';behavior.innerHTML='<option value="exam">Exam behavior — no hints or pause</option><option value="study">Study behavior — explanations and confidence</option>';
  $('setup').insertBefore(behaviorLabel,$('start'));$('setup').insertBefore(behavior,$('start'));
  $('access').hidden=true;document.querySelector('label[for="access"]').hidden=true;
  $('mode').options[2].textContent='Mixed practice: 56 items / 100 minutes';
  const setupParagraphs=$('setup').querySelectorAll('p');
  setupParagraphs[1].textContent='Mixed uses the published 100-minute AZ-104 exam duration. The 35- and 25-minute drills are custom training timers. No ordinary pause; refreshing does not restart time. Navigate and flag freely within this practice set. Microsoft can include irreversible sections; section locks and actual exam breaks are not reproduced here.';
  setupParagraphs[2].textContent='Submit explicitly to finish. Unanswered components earn zero; timeout is recorded separately and excluded from completed averages. Your 1–1,000 practice display uses round(1,000 × earned / available), with a display floor of 1 even for zero earned points. This is a practice convention, not Microsoft’s scaled scoring. Familiar repeated cases cannot establish readiness.';
  setStatus('Ready for isolated preview practice. No access code or Notion submission is used here.');
  const instructions=document.createElement('p');instructions.innerHTML='<a href="https://aka.ms/examdemo" target="_blank" rel="noopener">Microsoft exam sandbox</a> · <a href="https://learn.microsoft.com/en-us/credentials/certifications/resources/study-guides/az-104" target="_blank" rel="noopener">Current AZ-104 objectives</a> · <a href="https://www.notion.so/4262e77e177a81ef9083cee8ebfe2d01" target="_blank" rel="noopener">Your current AZ-104 study plan</a>';
  banner.appendChild(instructions);
  const css=document.createElement('style');css.textContent='a{color:#9bd4ff}button:focus-visible,select:focus-visible,input:focus-visible{outline:3px solid #ffcc69;outline-offset:3px}#clock{position:sticky;top:0;background:#0e1729;padding:8px;display:inline-block}#notice{min-height:1.5em}#question h3{line-height:1.5}#studyHelp{border-top:1px solid #587394;padding-top:12px}#question{min-width:0}table{overflow-wrap:anywhere}#nav button[aria-current]{border:3px solid #ffcc69}';document.head.appendChild(css);
  highlight=v=>esc(v); // The recovered legacy highlight expression contains a damaged replacement string.
  scoreOf=points;
  scale=practiceScore;
  function validAnswer(j){const q=questions[j].q,a=answers[j];if(!Array.isArray(a))return false;if(isDD(q))return a.length===q.fields.length&&q.fields.every((f,k)=>optionsFor(q,k,a).includes(a[k]));const n=[].concat(q[2]).length;return a.length===n&&new Set(a).size===n&&a.every(k=>Number.isInteger(k)&&k>=0&&k<q[1].length)}
  answered=validAnswer;
  render=function(){
    originalRender();$('question').setAttribute('tabindex','-1');
    if(!current)return;
    if(current.behavior==='study'){
      const help=document.createElement('div');help.id='studyHelp';
      const label=document.createElement('label');label.textContent='Confidence before help ';const confidence=document.createElement('select');confidence.setAttribute('aria-label','Confidence before help');confidence.innerHTML='<option value="">Not recorded</option><option value="low">Low</option><option value="medium">Medium</option><option value="high">High</option>';confidence.value=current.confidence[i]||'';confidence.addEventListener('change',()=>{current.confidence[i]=confidence.value;saveDraft()});label.appendChild(confidence);help.appendChild(label);
      bindButton('explainCurrent','Show explanation (marks this item assisted)',()=>{
        if(!current.assistance[i])current.assistance[i]={answer:copy(answers[i]),earned:scoreOf(questions[i].q,answers[i]),available:maxPoints(questions[i].q),confidence:current.confidence[i]||null,at:Date.now()};
        saveDraft();render();
      },help);
      if(current.assistance[i]){const p=document.createElement('p');p.textContent=(isDD(questions[i].q)?questions[i].q.explanation:questions[i].q[3])+' Your answer before the first explanation is retained separately.';help.appendChild(p)}
      $('question').appendChild(help);
    }
    const buttons=$('nav').querySelectorAll('button');if(buttons[i])buttons[i].setAttribute('aria-current','step');
  };
  chooseMC=function(j,on){if(submitted)return;originalChooseMC(j,on);saveDraft()};
  chooseField=function(k,v){if(submitted)return;originalChooseField(k,v);saveDraft()};
  move=function(d){accountTime();originalMove(d);lastEnter=Math.min(Date.now(),end);saveDraft();$('question').focus()};
  review=function(){$('nav').innerHTML='';questions.forEach((x,j)=>{const b=document.createElement('button');b.textContent=(j+1)+(flags[j]?' flagged':'')+(answered(j)?' answered':' incomplete');if(j===i)b.setAttribute('aria-current','step');b.addEventListener('click',()=>{accountTime();i=j;lastEnter=Math.min(Date.now(),end);render();saveDraft();$('question').focus()});$('nav').appendChild(b)})};
  $('review').removeEventListener('click',originalReview);$('review').addEventListener('click',review);
  $('flag').addEventListener('change',saveDraft);
  document.addEventListener('visibilitychange',()=>{if(current?.state==='in-progress'){accountTime();saveDraft();tick()}});
  root.addEventListener('pagehide',()=>{accountTime();saveDraft()});
  function openCurrent(){
    restoreGlobals();$('setup').hidden=true;$('run').hidden=false;$('results').innerHTML='';$('submitPrompt').hidden=true;lastEnter=Math.min(Date.now(),end);render();tick();if(!submitted)ticker=setInterval(tick,1000);
  }
  start=async function(){
    if(blocked){setStatus('An unreadable saved draft needs recovery. Export it before resetting browser data.');return}
    if(current&&current.state==='in-progress'){openCurrent();return}
    if(current?.result&&!current.saved){setStatus('Save or export the pending result before starting another attempt.');return}
    const generated=advancedCases();
    for(const c of generated){
      const revise=t=>t.replace('It must never restart automatically, whether it succeeds or fails.','Choose the Never restart-policy setting for a single-run task. Platform recovery can still restart a container; the application must tolerate this.').replace('No automatic batch restarts.','Use the Never policy; platform recovery remains possible.');
      c.exhibit=revise(c.exhibit);for(const e of c.exhibits||[])e.text=revise(e.text);
      if(c.title.includes('container')&&c.exhibit.includes('At least one replica must remain warm.')){const extra=' Use the lowest idle replica capacity that meets the warm requirement and explicitly retain HTTP demand scaling.';c.exhibit+=extra;const requirement=c.exhibits?.find(e=>e.title==='Requirements');if(requirement)requirement.text+=extra;for(const q of c.qs)if(q.type==='dropdown'&&q.prompt.includes('API configuration'))q.explanation+=' A floor of three exceeds the lowest idle capacity requirement; retain HTTP demand scaling explicitly.'}
    }
    const mode=$('mode').value,selected=mode==='advanced'?generated:mode==='weak'?cases.slice(5,8):cases.concat(generated);
    questions=shuffle(selected).flatMap(c=>c.qs.map(q=>({c,q,order:isDD(q)?[]:shuffle(q[1].map((_,j)=>j))})));
    answers=questions.map(x=>isDD(x.q)?x.q.fields.map(()=>''):[]);flags=questions.map(()=>false);i=0;submitted=false;
    const now=Date.now();end=now+({advanced:35,weak:25,all:100}[mode])*60000;
    current={version:VERSION,id:crypto.randomUUID(),mode,behavior:behavior.value,state:'in-progress',startedAt:now,deadline:end,questions:copy(questions),answers:copy(answers),flags:copy(flags),position:0,timeMs:questions.map(()=>0),confidence:{},assistance:{},saved:false};
    if(!saveDraft()){setStatus('Attempt could not be saved. Export recovery while this page remains open.');return}
    openCurrent();
  };
  $('start').removeEventListener('click',originalStart);$('start').addEventListener('click',start);
  tick=function(){if(submitted||!current)return;const s=Math.ceil(remaining(end,Date.now())/1000);$('clock').textContent=Math.floor(s/60)+':'+String(s%60).padStart(2,'0')+' remaining';if(!s)finish(true)};
  requestSubmit=function(){const n=questions.filter((_,j)=>!answered(j)).length;$('submitMessage').textContent=n+' unanswered/incomplete item(s). Submission locks all answers and reveals explanations. Unanswered components earn zero. This is a browser-local preview result.';$('submitPrompt').hidden=false;$('confirmSubmit').focus()};
  $('submit').removeEventListener('click',originalRequestSubmit);$('submit').addEventListener('click',requestSubmit);
  function nextActions(topics){
    const priorities=[
      {match:/container/i,label:'Containers — Lab 11, November 7–10',task:'Predict ACI restart behavior and Container Apps ingress/replica settings, then explain an image-pull failure.',url:'https://www.notion.so/4262e77e177a816c83fdc3a206e6d805'},
      {match:/bicep|arm|deployment/i,label:'Bicep — Lab 12, November 11–13',task:'Interpret existing-resource scope and dependencies; compile offline and explain what-if before any approved deployment.',url:'https://www.notion.so/4262e77e177a819d8e8cefc09918ae35'},
      {match:/backup|recovery|monitor/i,label:'Recovery — Lab 07, November 14–17',task:'Choose a recovery point and preserve-original restore plan; explain how you would validate recovered data and application health.',url:'https://www.notion.so/4262e77e177a818995b3e121111e3ea1'},
      {match:/storage|identity|access/i,label:'Storage — Labs 03/04/09, November 18–20',task:'Separate DNS/network failures from Blob authorization, then explain least privilege and readable-secondary tradeoffs.',url:'https://www.notion.so/4262e77e177a816e8803c14cf6e29f60'}
    ];
    const weak=Object.entries(topics).sort((a,b)=>a[1].earned/a[1].available-b[1].earned/b[1].available).map(([t])=>t);
    const priorityRank=p=>{const n=weak.findIndex(t=>p.match.test(t));return n<0?Number.MAX_SAFE_INTEGER:n};
    const ranked=priorities.slice().sort((a,b)=>priorityRank(a)-priorityRank(b));
    return ranked.slice(0,2).map(a=>'<li><a href="'+a.url+'" target="_blank" rel="noopener">'+esc(a.label)+'</a>: '+esc(a.task)+'</li>').join('')+'<li>Use your next 45-minute block for a changed-constraint retest and write why the tempting alternative fails. Revisit the rule after approximately 1, 3 and 7 days; familiar answers remain repeated evidence. Follow the <a href="https://www.notion.so/4262e77e177a81ef9083cee8ebfe2d01" target="_blank" rel="noopener">current AZ-104 study plan</a>.</li>';
  }
  function saveResult(){
    try{records=storeRecord(localStorage,current.result);current.saved=true;saveDraft();renderResult();return true}catch(error){current.saved=false;renderResult(error.message);return false}
  }
  finish=function(auto=false){
    if(submitted||!current||current.state!=='in-progress')return;
    accountTime();submitted=true;clearInterval(ticker);const timedOut=auto||Date.now()>=end;
    let earned=0,available=0;const topics={},items=questions.map((x,j)=>{const e=scoreOf(x.q,answers[j]),m=maxPoints(x.q);earned+=e;available+=m;const t=topics[x.c.domain]||={earned:0,available:0,items:0};t.earned+=e;t.available+=m;t.items++;return {position:j,case:x.c.title,topic:x.c.domain,earned:e,available:m,unanswered:!answered(j),assisted:!!current.assistance[j],independentAnswer:current.assistance[j]?.answer||copy(answers[j]),independentEarned:current.assistance[j]?.earned??e,confidence:current.assistance[j]?.confidence||current.confidence[j]||null,timeMs:current.timeMs[j]||0}});
    current.state=timedOut?'timed-out':'submitted';current.result={id:current.id,version:VERSION,bankVersion:'deployed-2026-10-09-preserved',rubricVersion:'legacy-component-local-v1',status:current.state,explicitSubmit:!timedOut,behavior:current.behavior,mode:current.mode,startedAt:current.startedAt,deadline:end,finishedAt:Date.now(),elapsedMs:Math.min(Date.now(),end)-current.startedAt,earned,available,score:scale(earned,available),unanswered:items.filter(x=>x.unanswered).length,assistedItems:items.filter(x=>x.assisted).length,items,topics,source:'Browser-local review preview; self-scored; novelty unverified'};
    saveDraft();saveResult();
  };
  function renderResult(error){
    $('run').hidden=true;$('setup').hidden=true;
    const r=current.result,s=summary(records,current.behavior,current.mode);
    $('results').innerHTML='<h2>'+(r.status==='timed-out'?'Timed out — pacing result':'Submitted practice result')+': '+r.score+' / 1,000</h2><p role="status">'+(error?'Save failed: '+esc(error)+' Export recovery or retry.':current.saved?'Saved once in this browser.':'Pending browser save.')+' No Notion write was made.</p><p>'+r.unanswered+' incomplete item(s); '+r.assistedItems+' assisted item(s). Elapsed '+Math.round(r.elapsedMs/60000)+' minutes. '+(r.status==='timed-out'?'Timeout is excluded from completed averages.':'Explicitly submitted.')+'</p><p>'+esc(current.behavior)+' behavior: '+s.count+' submitted local attempt(s); average '+(s.average===null?'not available':s.average+'/1,000')+'. Small samples, assisted answers, repeated cases and this self-scored bank cannot establish exam readiness.</p><h3>Topic feedback</h3><p>These are the existing broad case tags, not complete official-domain/objective coverage. Counts are shown to avoid overstating weak-area evidence.</p>'+Object.entries(r.topics).map(([t,v])=>'<p>'+esc(t)+': '+v.earned+'/'+v.available+' components across '+v.items+' items.</p>').join('')+'<h3>Three next study actions</h3><ol>'+nextActions(r.topics)+'</ol>';
    if(!current.saved)bindButton('retryLocalSave','Retry browser save',saveResult,$('results'));
    bindButton('exportResult','Export recovery JSON',exportRecovery,$('results'));
    questions.forEach((x,j)=>{const q=x.q,a=answers[j],item=r.items[j],article=document.createElement('article');article.innerHTML='<h3>'+esc((j+1)+'. '+x.c.title)+' — '+item.earned+'/'+item.available+'</h3><p>'+esc(isDD(q)?q.prompt:q[0])+'</p><p>'+(item.assisted?'Assisted; before-help points '+item.independentEarned+'/'+item.available:'No in-app assistance recorded')+' · '+Math.round(item.timeMs/1000)+' seconds · confidence '+esc(item.confidence||'not recorded')+(item.confidence==='high'&&item.independentEarned<item.available?' — review this confidence mismatch':'')+'</p>';
      if(isDD(q))article.innerHTML+='<table><thead><tr><th>Component</th><th>Your answer</th><th>Accepted answer</th></tr></thead><tbody>'+q.fields.map((f,k)=>'<tr><td>'+esc(f.label)+'</td><td>'+esc(a[k]||'Unanswered')+'</td><td>'+esc(closestSolution(q,a)[k])+'</td></tr>').join('')+'</tbody></table><p>'+esc(q.explanation)+'</p>';
      else article.innerHTML+='<p>Your answer: '+esc(a.map(k=>q[1][k]).join('; ')||'Unanswered')+'</p><p>Accepted: '+esc([].concat(q[2]).map(k=>q[1][k]).join('; '))+'</p><p>'+esc(q[3])+'</p>';
      $('results').appendChild(article);
    });
    const notes=document.createElement('label');notes.textContent='Missed constraint and why the tempting alternative fails';const input=document.createElement('textarea');input.value=current.notes||'';input.addEventListener('input',()=>{current.notes=input.value;saveDraft()});notes.appendChild(input);$('results').appendChild(notes);
    bindButton('newPreviewSession','New session',()=>{if(!current.saved){setStatus('Save the pending result or export recovery before leaving.');return}$('setup').hidden=false;$('results').innerHTML='';$('nav').innerHTML='';$('submitPrompt').hidden=true},$('results'));
  }
  bindButton('resumePreview','Resume saved session',()=>{if(current?.result){restoreGlobals();renderResult()}else if(current)openCurrent()},banner);
  bindButton('abandonPreview','Abandon saved session',()=>{
    if(!current||current.state!=='in-progress')return;
    accountTime();current.state='abandoned';submitted=true;clearInterval(ticker);saveDraft();try{records=storeRecord(localStorage,{id:current.id,version:VERSION,status:'abandoned',explicitSubmit:false,behavior:current.behavior,mode:current.mode,answers:copy(answers),flags:copy(flags),timeMs:copy(current.timeMs),startedAt:current.startedAt,deadline:current.deadline,finishedAt:Date.now()})}catch{setStatus('Abandonment could not be saved. Export recovery before continuing.');return}$('run').hidden=true;$('setup').hidden=false;setStatus('Session abandoned. Its answers remain in recovery; it is excluded from completed averages.');
  },banner);
  try{const h=localStorage.getItem(HISTORY);records=h?JSON.parse(h):[];if(!Array.isArray(records))throw Error('Unreadable local history');const raw=localStorage.getItem(DRAFT);if(raw){current=validateDraft(JSON.parse(raw));restoreGlobals();if(current.result)renderResult();else if(current.state==='in-progress'){setStatus('Saved draft found. Resume continues the original deadline, including time away.');$('start').textContent='Resume saved session';if(Date.now()>=current.deadline)openCurrent()}}}catch(error){blocked=true;setStatus(error.message+' Existing data has not been overwritten.');$('start').disabled=true}
})(globalThis);
