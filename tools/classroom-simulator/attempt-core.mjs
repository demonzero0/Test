import {createHash, createHmac, randomUUID, timingSafeEqual} from 'node:crypto';

// Additive repair module for the existing AZ-104 simulator, not a replacement app.
// No network, Notion, credentials or production writes. Store is injected.
export const DOMAINS=['identity','storage','compute','networking','monitoring'];
export const RUBRIC_VERSION='component-rubric-2';
export const MODES={advanced:35,weak:25,all:100};
const clone=v=>structuredClone(v);
const fail=m=>{throw new Error(m)};
const hash=v=>createHash('sha256').update(JSON.stringify(v)).digest('hex');
function sign(value,secret){const p=Buffer.from(JSON.stringify(value)).toString('base64url');return p+'.'+createHmac('sha256',secret).update(p).digest('base64url')}
function verify(token,secret){
  if(typeof token!=='string'||token.length>4096)fail('Invalid session');
  const [p,s,...rest]=token.split('.');if(!p||!s||rest.length)fail('Invalid session');
  const a=Buffer.from(s),b=Buffer.from(createHmac('sha256',secret).update(p).digest('base64url'));
  if(a.length!==b.length||!timingSafeEqual(a,b))fail('Invalid session');
  return JSON.parse(Buffer.from(p,'base64url').toString());
}
export function validateBank(qs,{domains=DOMAINS}={}){
  if(!Array.isArray(qs)||!qs.length||qs.length>200)fail('Invalid question bank');
  const ids=new Set();
  for(const q of qs){
    if(!q.id||ids.has(q.id)||!q.familyId||!q.variantId||!q.prompt)fail('Invalid question identity');ids.add(q.id);
    if(!['single','multi','dropdown'].includes(q.type))fail('Invalid question type');
    if(!Array.isArray(q.components)||!q.components.length||q.components.some(c=>!domains.includes(c.domain)||!c.skill))fail('Invalid domain rubric');
    if(q.type==='dropdown'){
      if(!Array.isArray(q.fields)||q.fields.length!==q.components.length||!q.solutions?.length)fail('Invalid dropdown rubric');
      q.fields.forEach((f,i)=>{
        if(!Array.isArray(f.options)||f.options.some(v=>typeof v!=='string'||!v))fail('Invalid dropdown options');
        if(f.depends!==undefined&&(!Number.isInteger(f.depends)||f.depends<0||f.depends>=i||!f.byChoice))fail('Invalid dropdown dependency');
      });
      for(const s of q.solutions){
        if(!Array.isArray(s)||s.length!==q.fields.length)fail('Invalid solution length');
        q.fields.forEach((f,i)=>{const options=f.depends===undefined?f.options:f.byChoice[s[f.depends]];if(!options?.includes(s[i]))fail('Invalid solution option')});
      }
    }else{
      const n=q.type==='single'?1:q.required;
      if(!Number.isInteger(n)||n<1||!Array.isArray(q.options)||q.options.length<2||!Array.isArray(q.correct)||q.correct.length!==n||q.components.length!==n||new Set(q.correct).size!==n||q.correct.some(i=>!Number.isInteger(i)||i<0||i>=q.options.length))fail('Invalid choice rubric');
    }
  }
  return qs;
}
export function grade(qs,answers,{domains:allowedDomains=DOMAINS}={}){
  validateBank(qs,{domains:allowedDomains});
  if(!answers||typeof answers!=='object'||Array.isArray(answers))fail('Invalid answer set');
  const ids=qs.map(q=>q.id);
  if(Object.keys(answers).length!==ids.length||Object.keys(answers).some(id=>!ids.includes(id)))fail('Incomplete or unknown questions');
  let earned=0,available=0;
  const domains=Object.fromEntries(allowedDomains.map(d=>[d,{earned:0,available:0,questions:0}]));
  const items=qs.map(q=>{
    const a=answers[q.id];if(!Array.isArray(a))fail('Incomplete answer');let correct;
    if(q.type==='dropdown'){
      if(a.length!==q.fields.length||a.some(v=>typeof v!=='string'||!v))fail('Incomplete dropdown');
      q.fields.forEach((f,i)=>{const opts=f.depends===undefined?f.options:f.byChoice[a[f.depends]];if(!opts?.includes(a[i]))fail('Invalid dependent answer')});
      // Select ONE coherent acceptable solution; never union its components.
      const solution=q.solutions.reduce((b,s)=>s.filter((v,i)=>a[i]===v).length>b.filter((v,i)=>a[i]===v).length?s:b);
      correct=solution.map((v,i)=>a[i]===v);
    }else{
      const n=q.type==='single'?1:q.required;
      if(a.length!==n||new Set(a).size!==n||a.some(i=>!Number.isInteger(i)||i<0||i>=q.options.length))fail('Incomplete or invalid choice');
      correct=q.correct.map(v=>a.includes(v));
    }
    const touched=new Set();
    const components=q.components.map((c,i)=>{const e=Number(correct[i]);earned+=e;available++;domains[c.domain].earned+=e;domains[c.domain].available++;touched.add(c.domain);return {...c,earned:e,available:1}});
    for(const d of touched)domains[d].questions++;
    return {id:q.id,familyId:q.familyId,variantId:q.variantId,answer:clone(a),earned:correct.filter(Boolean).length,available:correct.length,components};
  });
  return {earned,available,percent:100*earned/available,score:Math.round(1000*earned/available),domains,items};
}
export function publicQuestions(qs){return qs.map(({correct,solutions,explanation,components,...q})=>clone(q))}
export class AttemptService{
  constructor({store,secret,now=Date.now,id=randomUUID,domains=DOMAINS}){
    if(!store||typeof store.transaction!=='function')fail('Atomic durable attempt store required');
    if(typeof secret!=='string'||secret.length<32)fail('Session secret must have at least 32 characters');
    this.store=store;this.secret=secret;this.now=now;this.id=id;this.domains=[...domains];
  }
  async start({owner,mode,feedback='exam',bankVersion,questions,context=null,guard=null}){
    if(!owner||!Object.hasOwn(MODES,mode)||!['exam','study'].includes(feedback)||!bankVersion)fail('Invalid session options');validateBank(questions,{domains:this.domains});
    const startedAt=this.now(),id=this.id();
    const a={id,owner,mode,feedback,bankVersion,rubricVersion:RUBRIC_VERSION,startedAt,deadline:startedAt+MODES[mode]*60000,state:'in-progress',questions:clone(questions),context:clone(context)};
    await this.store.transaction(db=>{if(guard)guard(db);if(db.attempts[id])fail('Duplicate attempt ID');db.exposures||={};const seen=db.exposures[hash(owner)]||={};a.exposures={};for(const q of questions){a.exposures[q.id]=seen[q.familyId]?'repeat-family':'first-recorded-presentation';seen[q.familyId]=true}db.attempts[id]=a});
    return {id,token:sign({kind:'attempt',id,owner},this.secret),startedAt,deadline:a.deadline,bankVersion,rubricVersion:RUBRIC_VERSION,questions:publicQuestions(questions)};
  }
  identity(token,owner){const v=verify(token,this.secret);if(v.kind!=='attempt'||!owner||v.owner!==owner)fail('Invalid attempt owner');return v.id}
  submission(a){return {id:a.id,state:a.state,record:clone(a.record),receipt:sign({kind:'completion-v2',id:a.id,owner:a.owner,answerHash:a.answerHash},this.secret)}}
  async submit({token,owner,explicitSubmit,answers}){
    const id=this.identity(token,owner),receivedAt=this.now();if(explicitSubmit!==true)fail('Explicit submission required');if(!answers||typeof answers!=='object'||Array.isArray(answers))fail('Invalid answer set');const answerHash=hash(answers);
    return this.store.transaction(db=>{
      const a=db.attempts[id];if(!a||a.owner!==owner)fail('Invalid attempt');
      if(['pending-save','saved'].includes(a.state)){if(a.answerHash!==answerHash)fail('Attempt already submitted with different answers');return this.submission(a)}
      if(a.state!=='in-progress')fail('Attempt is not in progress');if(receivedAt<a.startedAt)fail('Invalid session time');
      if(receivedAt>=a.deadline){a.state='expired';return {excluded:true,id,state:'expired'}}
      const result=grade(a.questions,answers,{domains:this.domains});
      // Preserve the answer supplied BEFORE the first explanation was returned.
      // Later corrections remain useful study results, but are assisted evidence.
      for(const item of result.items){
        const first=a.firstIndependentAnswers?.[item.id];
        item.assistance=first?'assisted':'independent';
        item.independentEvidence=first?clone(first):{answer:clone(item.answer),earned:item.earned,available:item.available,components:clone(item.components),recordedAt:new Date(receivedAt).toISOString(),source:'Explicit submission without simulator feedback'};
      }
      a.answerHash=answerHash;a.state='pending-save';
      a.record={id,owner,mode:a.mode,feedback:a.feedback,bankVersion:a.bankVersion,rubricVersion:a.rubricVersion,context:clone(a.context),startedAt:new Date(a.startedAt).toISOString(),completedAt:new Date(receivedAt).toISOString(),elapsedMs:receivedAt-a.startedAt,questionCount:a.questions.length,assistedQuestionIds:clone(a.reviewed||[]),source:'Server-graded explicit complete submission',status:'completed',...result};
      return this.submission(a);
    });
  }
  async record({receipt,owner,guard=null}){
    const v=verify(receipt,this.secret);if(v.kind!=='completion-v2'||!owner||v.owner!==owner)fail('Invalid completion receipt');
    return this.store.transaction(db=>{
      const a=db.attempts[v.id];if(!a||a.owner!==owner||!['pending-save','saved'].includes(a.state)||a.answerHash!==v.answerHash)fail('Invalid completed attempt');
      if(guard)guard(db,a);
      if(!db.records[a.id]){
        // Exposure is tracked at question delivery, including abandoned/study attempts.
        const r=clone(a.record);
        for(const item of r.items)item.exposure=a.exposures[item.id];
        db.records[a.id]=r;
      }
      a.state='saved';return {saved:true,id:a.id,record:clone(db.records[a.id]),history:statistics(Object.values(db.records).filter(r=>r.owner===owner||(!r.owner&&r.id==='self-reported-001')))};
    });
  }
  async resume({token,owner}){
    const id=this.identity(token,owner),now=this.now();return this.store.transaction(db=>{
      const a=db.attempts[id];if(!a||a.owner!==owner)fail('Invalid attempt');if(a.state==='in-progress'&&now>=a.deadline)a.state='expired';
      return {id,state:a.state,deadline:a.deadline,questions:publicQuestions(a.questions),...(['pending-save','saved'].includes(a.state)?this.submission(a):{})};
    });
  }
  async resumeById({id,owner}){
    await this.store.transaction(db=>{if(!owner||db.attempts[id]?.owner!==owner)fail('Invalid attempt owner')});
    const token=sign({kind:'attempt',id,owner},this.secret);
    return {...await this.resume({token,owner}),token};
  }
  async feedback({token,owner,questionId,answer}){
    const id=this.identity(token,owner),now=this.now();return this.store.transaction(db=>{
      const a=db.attempts[id];if(!a||a.owner!==owner)fail('Invalid attempt');
      if(a.feedback!=='study')fail('Feedback unavailable in exam setting');
      if(a.state!=='in-progress'||now>=a.deadline)fail('Attempt is not in progress');
      const q=a.questions.find(q=>q.id===questionId);if(!q)fail('Unknown question');
      const result=grade([q],{[q.id]:answer},{domains:this.domains});
      a.firstIndependentAnswers||={};
      if(!Object.hasOwn(a.firstIndependentAnswers,questionId))a.firstIndependentAnswers[questionId]={answer:clone(answer),earned:result.earned,available:result.available,components:clone(result.items[0].components),recordedAt:new Date(now).toISOString(),source:'Answer before first simulator feedback'};
      a.reviewed||=[];if(!a.reviewed.includes(questionId))a.reviewed.push(questionId);
      return {questionId,earned:result.earned,available:result.available,explanation:q.explanation||'Explanation pending content review'};
    });
  }
  async abandon({token,owner}){const id=this.identity(token,owner);return this.store.transaction(db=>{const a=db.attempts[id];if(!a||a.owner!==owner||a.state!=='in-progress')fail('Attempt cannot be abandoned');a.state='abandoned';return {id,state:a.state}})}
}
export function statistics(records){
  // Stored scoring versions explain history; a future rubric must not silently
  // demote or regrade an earlier valid completion. Keep each version separate.
  const unique=[...new Map(records.map(r=>[r.id,r])).values()];
  const eligible=unique.filter(r=>r.status==='completed'&&r.source==='Server-graded explicit complete submission'&&typeof r.rubricVersion==='string'&&r.rubricVersion.length>0&&r.validity!=='test'&&r.validity!=='invalid'&&r.eligible!==false&&Array.isArray(r.items)&&Number.isFinite(r.earned)&&Number.isFinite(r.available)&&r.available>0&&r.earned>=0&&r.earned<=r.available);const groups={};
  for(const r of eligible){
    const key=[r.mode,r.feedback,r.bankVersion,r.rubricVersion].join('|');
    const g=groups[key]||={attempts:0,earned:0,available:0,domains:{},objectives:{},families:new Set(),firstRecordedEarned:0,firstRecordedAvailable:0};
    g.attempts++;g.earned+=r.earned;g.available+=r.available;
    for(const item of r.items){g.families.add(item.familyId);if(item.exposure==='first-recorded-presentation'){g.firstRecordedEarned+=item.earned;g.firstRecordedAvailable+=item.available}
      const objectiveQuestions=new Set();
      for(const [index,c] of item.components.entries()){
        const d=g.domains[c.domain]||={earned:0,available:0,families:new Set()};d.earned+=c.earned;d.available+=c.available;d.families.add(item.familyId);
        const objectiveKey=c.domain+':'+c.skill;
        const o=g.objectives[objectiveKey]||={domain:c.domain,objective:c.skill,earned:0,available:0,questionPresentations:0,assistedPresentations:0,unknownAssistancePresentations:0,independentEarned:0,independentAvailable:0,families:new Set()};
        o.earned+=c.earned;o.available+=c.available;o.families.add(item.familyId);
        if(!objectiveQuestions.has(objectiveKey)){o.questionPresentations++;if(item.assistance==='assisted')o.assistedPresentations++;else if(item.assistance!=='independent')o.unknownAssistancePresentations++;objectiveQuestions.add(objectiveKey)}
        const independent=item.independentEvidence?.components?.[index];
        if(independent&&independent.domain===c.domain&&independent.skill===c.skill){o.independentEarned+=independent.earned;o.independentAvailable+=independent.available}
      }
    }
  }
  for(const g of Object.values(groups)){g.distinctFamilies=g.families.size;delete g.families;g.percent=100*g.earned/g.available;
    for(const d of Object.values(g.domains)){d.distinctFamilies=d.families.size;delete d.families;d.evidence=d.distinctFamilies<5||d.available<20?'insufficient evidence':'practice evidence; independent validation required'}
    for(const o of Object.values(g.objectives)){o.distinctFamilies=o.families.size;delete o.families;o.evidence=o.distinctFamilies<5||o.independentAvailable<20?'insufficient evidence':'practice evidence; independent validation required';o.masteryClaim=null}
  }
  return {eligibleCount:eligible.length,legacyOrUnverifiedCount:unique.length-eligible.length,duplicateRecordCount:records.length-unique.length,groups,readinessClaim:null};
}




