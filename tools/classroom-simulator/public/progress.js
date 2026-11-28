'use strict';
const $ = id => document.getElementById(id);
const el = (tag, value, cls) => {const node=document.createElement(tag);if(value!==undefined)node.textContent=value;if(cls)node.className=cls;return node;};
let progress=null,active=null,answers={},position=0,selectedCheckpoint=null,ticker=null,draftTimer=null,busy=false;
const panelIds=['login','dashboard','assessment','evidence'];
function show(id){for(const name of panelIds)$(name).hidden=name!==id;if(id!=='dashboard')$('reviewArea').hidden=true;}
function notice(message,isError=false){$('notice').textContent=message;$('notice').className='notice'+(isError?' error':'');}
async function request(action,body={}){
  const response=await fetch('/api/classroom',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...body})});
  const data=await response.json();
  if(!response.ok){if(response.status===401){show('login');$('signOut').hidden=true;}throw new Error(data.error||'The request was not confirmed. Retry safely.');}
  return data;
}
function button(label,handler,kind='secondary'){const node=el('button',label,kind);node.type='button';node.addEventListener('click',()=>run(handler));return node;}
function link(label,url){const a=el('a',label);a.href=url;a.target='_blank';a.rel='noopener';return a;}
function score(value){return value===null?'Not assessed':value.toLocaleString()+'/1,000';}
async function run(fn){try{await fn();}catch(error){notice(error.message,true);}}
function renderCard(row){
  const card=el('article',undefined,'checkpoint-card');
  const top=el('div',undefined,'card-top');top.append(el('span',row.track,'small-label'),el('span',row.status,'badge'+(row.status==='Verified'?'':row.status==='Completed'?' gold':' gray')));card.append(top,el('h3',row.title));
  const scores=el('div',undefined,'score-row');
  for(const [label,value] of [['First independent',score(row.firstIndependentScore)],['Latest independent',score(row.latestIndependentScore)]]){const cell=el('div');cell.append(el('span',label),el('strong',value));scores.append(cell);}
  card.append(scores);
  if(row.scoreChange!==null)card.append(el('p',(row.scoreChange>=0?'+':'')+row.scoreChange+' practice points from the first comparable check.','card-note'));
  for(const objective of row.objectives){const line=el('div',undefined,'concept-row');line.append(el('span',objective.title),el('strong',objective.score===null?'Not assessed':objective.score+'/1,000'));card.append(line);}
  const note=row.gate==='passed'?'Verified through the knowledge check, practical evidence and independent explanation.':row.blockedBy.length?'Complete the prerequisite checkpoint before its protected assessment opens.':!row.implemented?'Assessment in preparation. Your lesson remains available for reading.':row.latestEvidence?'Practical output '+(row.latestEvidence.machineCheck.passed?'matches the case':'needs correction')+'. '+(row.latestReview?row.latestReview.notes:'Awaiting mentor review.'):row.knowledge.reason;
  card.append(el('p',note,'card-note'));
  if(row.reviewDue?.some(x=>x.due))card.append(el('p','A short retention review is due. Prior verification is preserved.','card-note'));
  const actions=el('div',undefined,'card-actions');
  if(row.implemented&&!row.blockedBy.length){
    actions.append(button(row.independentAttempts?'Retest knowledge':'Start knowledge check',()=>begin(row)));
    if(row.knowledge.passed)actions.append(button('Prepare practical evidence',()=>openEvidence(row),'primary'));
  }
  actions.append(link('Open lesson ↗',row.lessonUrl));card.append(actions);return card;
}
function renderProgress(){
  $('verifiedCount').textContent=progress.verified+' of '+progress.activeCheckpoints;
  $('checkpointCards').replaceChildren(...progress.checkpoints.map(renderCard));
  const next=progress.checkpoints.find(c=>c.id===progress.nextCheckpoint);
  const hero=$('nextTask');hero.replaceChildren();
  const text=el('div');text.append(el('p','YOUR NEXT FOCUSED TASK','eyebrow'),el('h2',next?next.title:'Keep the skill fresh'));
  text.append(el('p',next?(next.knowledge.passed?'Prepare evidence and explain the changed requirement. Your knowledge checkpoint is passed.':'Review the linked lesson, then take a short independent knowledge check. You can pause study between tasks; the assessment clock runs continuously.'):'Your pilot checkpoints are verified. Revisit a changed case while the next assessments are prepared.'));
  hero.append(text);if(next)hero.append(button(next.knowledge.passed?'Prepare evidence':'Open next task',()=>next.knowledge.passed?openEvidence(next):begin(next)));
  $('syncStatus').textContent=progress.reportingConfigured?(progress.projection.status==='synced'?'Your Notion progress summary is synchronized.':'Progress is saved in the classroom. The Notion summary is awaiting retry.'):'This pilot saves to its configured classroom server. The Notion connection is awaiting hosting setup; use Export my record to share evidence.';
  if(progress.role==='reviewer')run(loadReviewQueue);
}
async function refresh(){progress=await request('progress');show('dashboard');$('signOut').hidden=false;renderProgress();}
async function begin(row){
  if(busy)return;
  const unfinished=await request('active');
  if(unfinished){await openAttempt(unfinished);return;}
  const assistance=window.confirm('Take this check independently, without AI-generated answers or hints. Documentation used as a reference is allowed. Select Cancel to return to the lesson.')?'independent':null;
  if(!assistance)return;
  active=await request('start',{checkpointId:row.id,assistance});answers={};position=0;show('assessment');renderQuestion();startClock();notice('Knowledge check started. No in-app explanations are shown before submission.');
}
async function openAttempt(saved){
  active=saved;
  if(saved.state==='pending-save'||saved.state==='saved'){await finishSave(saved.receipt);return;}
  if(saved.state==='expired'){notice('The previous attempt expired. It cannot grant progress. Start another check after reviewing.');await refresh();return;}
  answers=saved.draft?.answers||{};position=saved.draft?.position||0;show('assessment');renderQuestion();startClock();notice('Your last server-saved answers and original deadline are restored.');
}
function startClock(){clearInterval(ticker);const update=()=>{if(!active)return;const ms=Math.max(0,active.deadline-Date.now());$('clock').textContent=Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0');if(ms===0){clearInterval(ticker);$('submitAssessment').disabled=true;notice('Time has expired. This attempt cannot unlock progress. Return to progress and start a new check after reviewing.',true);}};update();ticker=setInterval(update,1000);}
function renderQuestion(){
  if(!active)return;const q=active.questions[position];
  $('assessmentTitle').textContent=progress.checkpoints.find(c=>c.id===active.checkpointId)?.title||'Knowledge checkpoint';
  $('questionCount').textContent='Question '+(position+1)+' of '+active.questions.length+' · '+Object.values(answers).filter(a=>a.length===1).length+' answered';
  const field=el('fieldset');field.style.border='0';field.style.padding='0';const legend=el('legend',q.prompt,'question-prompt');field.append(legend);
  q.options.forEach((option,index)=>{const label=el('label',undefined,'answer-option');const input=el('input');input.type='radio';input.name=q.id;input.value=String(index);input.checked=answers[q.id]?.[0]===index;input.addEventListener('change',()=>{answers[q.id]=[index];scheduleDraft();$('questionCount').textContent='Question '+(position+1)+' of '+active.questions.length+' · '+Object.values(answers).filter(a=>a.length===1).length+' answered';});label.append(input,el('span',option));field.append(label);});
  $('question').replaceChildren(field);$('previousQuestion').disabled=position===0;$('nextQuestion').disabled=position===active.questions.length-1;$('submitAssessment').disabled=Date.now()>=active.deadline;
}
function scheduleDraft(){clearTimeout(draftTimer);$('draftStatus').textContent='Saving your draft…';draftTimer=setTimeout(()=>run(saveDraft),300);}
async function saveDraft(){if(!active)return;try{await request('draft',{token:active.token,answers,position});$('draftStatus').textContent='Draft saved to the classroom server.';}catch(error){$('draftStatus').textContent='Draft not confirmed. Keep this tab open and retry.';throw error;}}
async function finishSave(receipt){
  const result=await request('record',{receipt});
  clearInterval(ticker);active=null;await refresh();
  notice('Saved: '+result.score+'/1,000. '+result.knowledge.reason+(result.knowledge.passed?' Practical evidence and independent understanding still need verification.':''));
}
async function submit(){
  if(busy||!active)return;
  const missing=active.questions.filter(q=>!Array.isArray(answers[q.id])||answers[q.id].length!==1);
  if(missing.length){position=active.questions.findIndex(q=>q.id===missing[0].id);renderQuestion();throw new Error('Answer all '+active.questions.length+' questions before submitting.');}
  if(!window.confirm('Submit this completed knowledge check? Your answers will be locked.'))return;
  busy=true;$('submitAssessment').disabled=true;
  try{
    clearTimeout(draftTimer);
    const resumed=await request('resume',{token:active.token});
    if(resumed.state==='pending-save'||resumed.state==='saved'){active.receipt=resumed.receipt;await finishSave(resumed.receipt);return;}
    await saveDraft();
    const result=await request('complete',{token:active.token,answers,explicitSubmit:true});
    if(result.excluded){notice('The server deadline has passed. No advancement was granted.',true);active=null;clearInterval(ticker);await refresh();return;}
    active.receipt=result.receipt;await finishSave(result.receipt);
  }catch(error){
    if(active?.receipt){notice('Submission accepted; final save needs retry. Keep this tab open.',true);$('submitAssessment').textContent='Retry confirmed save';}
    throw error;
  }finally{busy=false;$('submitAssessment').disabled=false;}
}
function openEvidence(row){
  selectedCheckpoint=row;show('evidence');$('evidenceTitle').textContent=row.title;$('practicalInstructions').textContent=row.practical.instructions;$('changedPrompt').textContent=row.practical.changedPrompt;
  $('evidenceForm').reset();
  $('outputJson').value=JSON.stringify(row.id==='azure-storage-access'?{layer:'',role:'',scope:'',changedLayer:''}:{missingOwners:[],openIncidents:[]},null,2);
  $('evidenceForm').dataset.requestId=crypto.randomUUID();
}
async function saveEvidence(event){
  event.preventDefault();
  let output;try{output=JSON.parse($('outputJson').value);}catch{throw new Error('The structured result must be valid JSON.');}
  const result=await request('evidence',{checkpointId:selectedCheckpoint.id,attemptId:selectedCheckpoint.latestAttemptId,requestId:$('evidenceForm').dataset.requestId,output,artifactUrl:$('artifactUrl').value,explanation:$('explanation').value,changedAnswer:$('changedAnswer').value,assistance:$('practicalAssistance').value});
  await refresh();notice(result.machineCheck.message+' Your evidence is saved for mentor review.');
}
async function loadReviewQueue(){
  const queue=await request('reviewQueue');$('reviewArea').hidden=false;
  const area=$('reviewQueue');area.replaceChildren();
  if(!queue.length){area.append(el('p','No practical evidence is awaiting review.','muted'));return;}
  for(const item of queue){
    const article=el('article',undefined,'review-card'),form=el('form');article.append(el('h3',item.checkpoint.title),link('Open submitted evidence ↗',item.artifactUrl),el('pre',JSON.stringify(item.output,null,2)),el('p',item.explanation),el('p','Changed task: '+item.changedAnswer),el('p','Declared help: '+item.assistance+' · Output check: '+(item.machineCheck.passed?'passed':'not passed'),'muted'));
    const checkNodes={};for(const key of item.checkpoint.practical.requiredChecks){const label=el('label',undefined,'review-check'),input=el('input');input.type='checkbox';checkNodes[key]=input;label.append(input,el('span',item.checkpoint.practical.checkNames[key]));form.append(label);}
    const ratings={};
    function rating(id,labelText){const label=el('label',labelText),select=el('select');select.required=true;select.id='review-'+item.id+'-'+id.replace(/[^a-z0-9-]/gi,'-');label.htmlFor=select.id;for(const [value,title] of [['','Choose an observed rating'],['0','0 — Not demonstrated'],['1','1 — With guidance'],['2','2 — Independent and correct']]){const opt=el('option',title);opt.value=value;select.append(opt);}ratings[id]=select;form.append(label,select);}
    for(const key of item.checkpoint.objectives)rating(key,item.checkpoint.objectiveNames[key]);
    rating('explanation','Explanation of the design');rating('changed','Changed-case performance');
    const notes=el('textarea');notes.id='review-notes-'+item.id;notes.required=true;notes.minLength=40;notes.placeholder='Record the work inspected, what was demonstrated independently, and any correction needed.';const notesLabel=el('label','Review evidence and reasoning');notesLabel.htmlFor=notes.id;form.append(notesLabel,notes);
    const save=el('button','Record practical review','primary');save.type='submit';form.append(save);const requestId=crypto.randomUUID();
    form.addEventListener('submit',event=>{event.preventDefault();run(async()=>{
      const result=await request('review',{evidenceId:item.id,requestId,checks:Object.fromEntries(Object.entries(checkNodes).map(([k,v])=>[k,v.checked])),objectiveRatings:Object.fromEntries(item.checkpoint.objectives.map(k=>[k,Number(ratings[k].value)])),explanationRating:Number(ratings.explanation.value),changedTaskRating:Number(ratings.changed.value),notes:notes.value});
      await refresh();notice(result.passed?'Verified. The prerequisite is now satisfied.':'Review recorded. Targeted remediation is required before verification.');
    });});
    article.append(form);area.append(article);
  }
}
$('loginForm').addEventListener('submit',event=>{event.preventDefault();run(async()=>{
  const response=await fetch('/api/session',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({accessCode:$('accessCode').value})});
  $('accessCode').value='';const result=await response.json();if(!response.ok)throw new Error(result.error);
  await refresh();const saved=await request('active');if(saved)notice('A saved attempt is available. Starting a checkpoint will resume it with the original deadline.');else notice('');
});});
$('signOut').addEventListener('click',()=>run(async()=>{await fetch('/api/session',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'logout'})});active=null;clearInterval(ticker);show('login');$('signOut').hidden=true;notice('Signed out. Your server-saved progress is preserved.');}));
$('refreshProgress').addEventListener('click',()=>run(refresh));
$('previousQuestion').addEventListener('click',()=>{position=Math.max(0,position-1);renderQuestion();scheduleDraft();});
$('nextQuestion').addEventListener('click',()=>{position=Math.min(active.questions.length-1,position+1);renderQuestion();scheduleDraft();});
$('submitAssessment').addEventListener('click',()=>run(async()=>active?.receipt?finishSave(active.receipt):submit()));
$('leaveAssessment').addEventListener('click',()=>run(async()=>{if(Date.now()<active.deadline)await saveDraft();clearInterval(ticker);active=null;await refresh();notice('Draft saved. The assessment clock continues while you are away.');}));
$('abandonAssessment').addEventListener('click',()=>run(async()=>{if(!window.confirm('Abandon this attempt? It will not grant progress.'))return;await request('abandon',{token:active.token});clearInterval(ticker);active=null;await refresh();notice('Attempt abandoned. No score was added to mastery evidence.');}));
$('evidenceForm').addEventListener('submit',event=>run(()=>saveEvidence(event)));
$('cancelEvidence').addEventListener('click',()=>run(refresh));
$('exportProgress').addEventListener('click',()=>run(async()=>{const data=await request('export');const blob=new Blob([JSON.stringify(data,null,2)],{type:'application/json'});const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='My Classroom Progress.json';a.click();URL.revokeObjectURL(url);notice('Your evidence export is ready. Review it before sharing.');}));
run(refresh);
