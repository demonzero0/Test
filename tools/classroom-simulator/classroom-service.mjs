import {createHash, randomUUID} from 'node:crypto';
import {AttemptService, DOMAINS, RUBRIC_VERSION} from './attempt-core.mjs';
import {CURRICULUM, CURRICULUM_VERSION, POLICY_VERSION, FOUNDATION_DOMAIN, checkpoint, publicCatalog} from './curriculum.mjs';
import {checkpointBank, CHECKPOINT_BANK_VERSION} from './checkpoint-bank.mjs';
const copy = v => structuredClone(v);
const digest = v => createHash('sha256').update(JSON.stringify(v)).digest('hex');
const iso = ms => new Date(ms).toISOString();
const validId = id => typeof id === 'string' && /^[a-zA-Z0-9-]{8,100}$/.test(id);
const error = message => { throw new Error(message); };
const own = (obj, key) => Object.hasOwn(obj, key);
function state(db) {
  db.classroom ||= {evidence: {}, reviews: {}, verifications: {}, drafts: {}, projection: {}, revision: 0};
  return db.classroom;
}
function text(value, min = 0, max = 12000) {
  if (typeof value !== 'string' || value.trim().length < min || value.length > max) error('Invalid evidence text');
  return value.trim();
}
function eligible(r, owner, id) {
  return r.owner === owner && r.status === 'completed' && r.source === 'Server-graded explicit complete submission'
    && r.feedback === 'exam' && r.rubricVersion === RUBRIC_VERSION && r.bankVersion === CHECKPOINT_BANK_VERSION
    && r.context?.checkpointId === id && r.context.curriculumVersion === CURRICULUM_VERSION
    && r.context.policyVersion === POLICY_VERSION && r.context.assistance === 'independent'
    && r.items?.length >= 5 && r.items.every(i => i.assistance === 'independent');
}
function recordsFor(db, owner, id) {
  return Object.values(db.records).filter(r => eligible(r, owner, id)).sort((a, b) => a.completedAt.localeCompare(b.completedAt) || a.id.localeCompare(b.id));
}
function knowledge(record, definition) {
  if (!record) return {passed: false, reason: 'Complete an independent knowledge check.'};
  const families = new Set(record.items.map(i => i.familyId));
  const objectives = new Set(record.items.flatMap(i => i.components.map(c => c.skill)));
  const criticalPassed = definition.criticalQuestionIds.every(id => {
    const i = record.items.find(i => i.id === id);
    return i && i.earned === i.available;
  });
  const broadEnough = families.size >= 2 && definition.objectives.every(o => objectives.has(o));
  const passed = record.score >= 800 && criticalPassed && broadEnough;
  return {passed, score: record.score, criticalPassed, broadEnough, reason: passed ? 'Knowledge checkpoint passed.' : !criticalPassed ? 'Review the essential security requirement before retesting.' : 'Review the mapped lesson, then retry after a changed example.'};
}
function verified(c, owner, id) {
  return Object.values(c.verifications).find(v => v.owner === owner && v.checkpointId === id && v.curriculumVersion === CURRICULUM_VERSION && v.policyVersion === POLICY_VERSION);
}
function assertAccess(db, owner, definition) {
  const c = state(db);
  if (!definition.implemented) error('Checkpoint content is in preparation');
  if (definition.prerequisites.some(id => !verified(c, owner, id))) error('Prerequisite checkpoint must be Verified before continuing');
}
function outputCheck(id, output) {
  if (!output || typeof output !== 'object' || Array.isArray(output)) return {passed: false, message: 'Provide the actual structured output.'};
  if (id === 'azure-storage-access') {
    const passed = output.layer === 'authorization' && output.role === 'Storage Blob Data Reader' && output.scope === 'container' && output.changedLayer === 'dns-network';
    return {passed, message: passed ? 'The structured diagnosis matches the case; mentor validation is still required.' : 'Revisit authorization, role scope and the changed DNS case.'};
  }
  const expectedNames = ['lab-worker', 'lab-storage', 'lab-logs', 'lab-recovery'];
  const expectedRows = [{resourceId:1,openIncidents:1},{resourceId:2,openIncidents:2},{resourceId:3,openIncidents:0},{resourceId:4,openIncidents:0},{resourceId:6,openIncidents:0},{resourceId:7,openIncidents:1},{resourceId:9,openIncidents:0}];
  const passed = JSON.stringify(output.missingOwners) === JSON.stringify(expectedNames) && JSON.stringify(output.openIncidents) === JSON.stringify(expectedRows);
  return {passed, message: passed ? 'The submitted output matches the synthetic fixtures; code and understanding still need review.' : 'Check missing/null/blank owners, input order and zero-inclusive incident counts.'};
}
function snapshot(db, owner, catalog, now) {
  const c = state(db);
  const rows = catalog.map(definition => {
    const v = verified(c, owner, definition.id);
    const records = recordsFor(db, owner, definition.id);
    const latest = records.at(-1), k = knowledge(latest, definition);
    const attempts = Object.values(db.attempts).filter(a => a.owner === owner && a.context?.checkpointId === definition.id);
    const evidence = Object.values(c.evidence).filter(e => e.owner === owner && e.checkpointId === definition.id);
    const lastEvidence = evidence.sort((a,b)=>a.createdAt.localeCompare(b.createdAt)).at(-1);
    const review = lastEvidence && Object.values(c.reviews).find(r => r.evidenceId === lastEvidence.id);
    const blockedBy = definition.prerequisites.filter(id => !verified(c, owner, id));
    let status = 'Not Started';
    if (attempts.length || evidence.length) status = 'In Progress';
    if (k.passed && lastEvidence?.machineCheck.passed) status = 'Completed';
    if (blockedBy.length) status = 'Blocked';
    if (v) status = 'Verified';
    const recent = records.slice(-3);
    const mean = rows => rows.length ? Math.round(rows.reduce((sum,r)=>sum+r.score,0) / rows.length) : null;
    const objectives = definition.objectives.map(id => {
      const samples = recent.flatMap(r=>r.items.flatMap(i=>i.components.filter(c=>c.skill===id).map(c=>({...c,familyId:i.familyId}))));
      const available = samples.reduce((s,x)=>s+x.available,0), earned = samples.reduce((s,x)=>s+x.earned,0);
      return {id, title: definition.objectiveNames[id], score: available ? Math.round(1000*earned/available) : null, components:available, families:new Set(samples.map(x=>x.familyId)).size};
    });
    const reviewDue = v ? [1,3,7].map(days=>({days,date:iso(Date.parse(v.verifiedAt)+days*86400000),due:now>=Date.parse(v.verifiedAt)+days*86400000})) : [];
    return {id:definition.id,title:definition.title,track:definition.track,phase:definition.phase,status,implemented:definition.implemented,lessonUrl:definition.lessonUrl,resources:definition.resources,practical:definition.practical,objectives,
      gate:v?'passed':blockedBy.length?'locked':!definition.implemented?'content-in-preparation':k.passed?'awaiting-practical-review':'open',
      blockedBy,knowledge:k,attemptCount:attempts.length,independentAttempts:records.length,
      firstIndependentScore:records[0]?.score??null,latestIndependentScore:latest?.score??null,recentAverage:mean(recent),
      scoreChange:records.length>1?latest.score-records[0].score:null,
      latestAttemptId:latest?.id??null,latestEvidence:lastEvidence?{id:lastEvidence.id,machineCheck:lastEvidence.machineCheck,createdAt:lastEvidence.createdAt,assistance:lastEvidence.assistance}:null,
      latestReview:review?{passed:review.passed,notes:review.notes,reviewedAt:review.reviewedAt}:null,
      verifiedAt:v?.verifiedAt??null,reviewDue};
  });
  return {curriculumVersion:CURRICULUM_VERSION,policyVersion:POLICY_VERSION,generatedAt:iso(now),
    threshold:800,verified:rows.filter(r=>r.status==='Verified').length,activeCheckpoints:rows.filter(r=>r.implemented).length,
    nextCheckpoint:rows.find(r=>r.implemented&&r.status!=='Verified'&&!r.blockedBy.length)?.id??null,
    scope:'Two-checkpoint pilot; future assessments remain in preparation. Reading a Notion lesson does not grant advancement.',
    projection:{status:c.projection[owner]?.status??'not-configured',lastSyncedAt:c.projection[owner]?.syncedAt??null},
    checkpoints:rows};
}
function queueProjection(db, owner, catalog, now) {
  const c = state(db); c.revision++;
  c.projection[owner] = {owner,revision:c.revision,status:'pending',snapshot:snapshot(db,owner,catalog,now),createdAt:iso(now),syncedAt:c.projection[owner]?.syncedAt??null};
}
export class ClassroomService {
  constructor({store,secret,now=Date.now,id=randomUUID,catalog=CURRICULUM,bank=checkpointBank}) {
    this.store=store;this.now=now;this.id=id;this.catalog=catalog;this.bank=bank;
    this.attempts=new AttemptService({store,secret,now,id,domains:[...DOMAINS,FOUNDATION_DOMAIN]});
  }
  async progress(owner) { if (!owner) error('Invalid learner'); return this.store.transaction(db=>snapshot(db,owner,this.catalog,this.now())); }
  catalogView() { return publicCatalog(this.catalog); }
  async start({owner,checkpointId,assistance}) {
    if (!['independent','hint','guided'].includes(assistance)) error('Declare assistance before the checkpoint');
    const definition=checkpoint(checkpointId,this.catalog), bank=this.bank(checkpointId);
    const started=await this.attempts.start({owner,mode:definition.minutes>25?'advanced':'weak',feedback:'exam',bankVersion:bank.version,questions:bank.questions,
      context:{checkpointId,curriculumVersion:CURRICULUM_VERSION,policyVersion:POLICY_VERSION,assistance},
      guard:db=>assertAccess(db,owner,definition)});
    return {...started,checkpointId,questions:started.questions.map(({critical,...q})=>q)};
  }
  async requireAttempt(token, owner) {
    const id=this.attempts.identity(token,owner);
    return this.store.transaction(db=>{
      const a=db.attempts[id];
      if (!a || a.owner!==owner || !a.context?.checkpointId || a.context.curriculumVersion!==CURRICULUM_VERSION || a.context.policyVersion!==POLICY_VERSION) error('Invalid classroom attempt');
      assertAccess(db,owner,checkpoint(a.context.checkpointId,this.catalog));
      return {id,checkpointId:a.context.checkpointId};
    });
  }
  async saveDraft({owner,token,answers,position}) {
    const {id}=await this.requireAttempt(token,owner);
    return this.store.transaction(db=>{
      const a=db.attempts[id];
      if (a.state!=='in-progress' || this.now()>=a.deadline) error('Attempt is not in progress');
      if (!answers || typeof answers!=='object' || Array.isArray(answers) || Object.keys(answers).some(k=>!a.questions.some(q=>q.id===k)) || !Number.isInteger(position) || position<0 || position>=a.questions.length) error('Invalid draft');
      for (const answer of Object.values(answers)) if (!Array.isArray(answer) || answer.length>4 || answer.some(v=>!Number.isInteger(v)||v<0||v>20)) error('Invalid draft answer');
      state(db).drafts[id]={answers:copy(answers),position,updatedAt:iso(this.now())};
      return {saved:true};
    });
  }
  async resume({owner,token}) {
    await this.requireAttempt(token,owner);
    const resumed=await this.attempts.resume({owner,token});
    const extra=await this.store.transaction(db=>({draft:state(db).drafts[resumed.id]??null,checkpointId:db.attempts[resumed.id].context.checkpointId}));
    return {...resumed,...extra,token};
  }
  async active({owner}) {
    const active=await this.store.transaction(db=>{
      const a=Object.values(db.attempts).filter(a=>a.owner===owner&&a.context?.curriculumVersion===CURRICULUM_VERSION&&['in-progress','pending-save'].includes(a.state)).sort((a,b)=>b.startedAt-a.startedAt)[0];
      return a?{checkpointId:a.context.checkpointId,id:a.id,state:a.state}:null;
    });
    if(!active)return null;
    const resumed=await this.attempts.resumeById({id:active.id,owner});
    return this.resume({owner,token:resumed.token});
  }
  async complete({owner,token,answers,explicitSubmit}) {
    await this.requireAttempt(token,owner);
    return this.attempts.submit({owner,token,answers,explicitSubmit});
  }
  async record({owner,receipt}) {
    const result=await this.attempts.record({owner,receipt,guard:(db,a)=>{
      if(!a.context?.checkpointId||a.context.curriculumVersion!==CURRICULUM_VERSION||a.context.policyVersion!==POLICY_VERSION)error('Invalid classroom receipt');
      assertAccess(db,owner,checkpoint(a.context.checkpointId,this.catalog));
    }});
    return this.store.transaction(db=>{
      const r=db.records[result.id];
      if (!r?.context?.checkpointId || r.context.curriculumVersion!==CURRICULUM_VERSION) error('Invalid classroom receipt');
      const c=state(db);c.recorded||={};
      if (!c.recorded[r.id]) {c.recorded[r.id]=true;delete c.drafts[r.id];queueProjection(db,owner,this.catalog,this.now());}
      const def=checkpoint(r.context.checkpointId,this.catalog);
      return {saved:true,id:r.id,score:r.score,assistance:r.context.assistance,knowledge:eligible(r,owner,def.id)?knowledge(r,def):{passed:false,reason:'Assisted practice is recorded separately. Complete a later independent checkpoint.'},progress:snapshot(db,owner,this.catalog,this.now())};
    });
  }
  async abandon({owner,token}) {await this.requireAttempt(token,owner);return this.attempts.abandon({owner,token});}
  async submitEvidence({owner,checkpointId,requestId,attemptId,output,artifactUrl,explanation,changedAnswer,assistance}) {
    if (!validId(requestId) || !['independent','hint','guided'].includes(assistance)) error('Invalid evidence request');
    const definition=checkpoint(checkpointId,this.catalog);
    let url;try {url=new URL(artifactUrl);}catch{error('Use an HTTPS link to sanitized evidence');}
    if (url.protocol!=='https:' || url.username || url.password || url.toString().length>2000) error('Use an HTTPS link to sanitized evidence');
    const body={owner,checkpointId,requestId,attemptId,output:copy(output),artifactUrl:url.toString(),explanation:text(explanation,40),changedAnswer:text(changedAnswer,40),assistance};
    const hash=digest(body),createdAt=iso(this.now()),id=this.id();
    return this.store.transaction(db=>{
      assertAccess(db,owner,definition);const c=state(db);
      const old=Object.values(c.evidence).find(e=>e.owner===owner&&e.requestId===requestId);
      if(old){if(old.hash!==hash)error('Evidence request already used with different content');return copy(old);}
      const record=db.records[attemptId];
      if (!record || !eligible(record,owner,checkpointId) || !knowledge(record,definition).passed) error('Pass an independent knowledge check before requesting practical review');
      const evidence={...body,id,hash,createdAt,machineCheck:outputCheck(checkpointId,output),curriculumVersion:CURRICULUM_VERSION,policyVersion:POLICY_VERSION};
      c.evidence[id]=evidence;queueProjection(db,owner,this.catalog,this.now());return copy(evidence);
    });
  }
  async reviewQueue({reviewer,owner}) {
    if(reviewer?.role!=='reviewer')error('Reviewer authorization required');
    return this.store.transaction(db=>{
      const c=state(db);
      return Object.values(c.evidence).filter(e=>e.owner===owner&&!Object.values(c.reviews).some(r=>r.evidenceId===e.id)).map(e=>({...copy(e),checkpoint:copy(checkpoint(e.checkpointId,this.catalog))}));
    });
  }
  async reviewEvidence({reviewer,owner,evidenceId,requestId,checks,objectiveRatings,explanationRating,changedTaskRating,notes}) {
    if(reviewer?.role!=='reviewer')error('Reviewer authorization required');
    if(!validId(requestId))error('Invalid review request');
    const reviewedAt=iso(this.now()),id=this.id();
    const input={owner,evidenceId,requestId,checks,objectiveRatings,explanationRating,changedTaskRating,notes:text(notes,40)};
    const hash=digest(input);
    return this.store.transaction(db=>{
      const c=state(db),e=c.evidence[evidenceId];
      if(!e||e.owner!==owner)error('Invalid evidence owner');
      const old=Object.values(c.reviews).find(r=>r.reviewer===reviewer.id&&r.requestId===requestId);
      if(old){if(old.hash!==hash)error('Review request already used with different content');return copy(old);}
      if(Object.values(c.reviews).some(r=>r.evidenceId===evidenceId))error('Evidence already reviewed; submit a revised evidence package');
      const def=checkpoint(e.checkpointId,this.catalog),record=db.records[e.attemptId];
      if(!checks||!objectiveRatings||def.practical.requiredChecks.some(k=>typeof checks[k]!=='boolean')||def.objectives.some(k=>![0,1,2].includes(objectiveRatings[k]))||![0,1,2].includes(explanationRating)||![0,1,2].includes(changedTaskRating))error('Complete every practical and understanding rubric field');
      const passed=e.machineCheck.passed&&e.assistance==='independent'&&eligible(record,owner,def.id)&&knowledge(record,def).passed
        &&def.practical.requiredChecks.every(k=>checks[k])&&def.objectives.every(k=>objectiveRatings[k]===2)&&explanationRating===2&&changedTaskRating===2;
      const review={...input,id,hash,reviewer:reviewer.id,reviewedAt,passed};
      c.reviews[id]=review;
      if(passed&&!verified(c,owner,def.id)){
        const verification={id:this.id(),owner,checkpointId:def.id,attemptId:e.attemptId,evidenceId:e.id,reviewId:id,verifiedAt:reviewedAt,curriculumVersion:CURRICULUM_VERSION,policyVersion:POLICY_VERSION};
        c.verifications[verification.id]=verification;
      }
      queueProjection(db,owner,this.catalog,this.now());return copy(review);
    });
  }
  async export(owner) {
    return this.store.transaction(db=>{
      const c=state(db);
      return {format:'cloud-classroom-progress-export-1',exportedAt:iso(this.now()),progress:snapshot(db,owner,this.catalog,this.now()),
        records:Object.values(db.records).filter(r=>r.owner===owner).map(copy),
        evidence:Object.values(c.evidence).filter(e=>e.owner===owner).map(copy),
        reviews:Object.values(c.reviews).filter(r=>r.owner===owner).map(copy),
        verifications:Object.values(c.verifications).filter(v=>v.owner===owner).map(copy)};
    });
  }
}
