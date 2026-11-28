// Connect this controller to the EXISTING render/review controls. No credentials
// are persisted. The short-lived signed attempt token is scoped to one attempt.
export const STORAGE_KEY='az104-attempt-v2';
const clone=v=>structuredClone(v);
export function answered(q,a){
  if(!Array.isArray(a))return false;
  if(q.type==='dropdown')return a.length===q.fields.length&&q.fields.every((f,i)=>{const opts=f.depends===undefined?f.options:f.byChoice[a[f.depends]];return opts?.includes(a[i])});
  const n=q.type==='single'?1:q.required;return a.length===n&&new Set(a).size===n&&a.every(i=>Number.isInteger(i)&&i>=0&&i<q.options.length);
}
export class AttemptClient{
  constructor({storage,transport,now=Date.now}){this.storage=storage;this.transport=transport;this.now=now;this.current=null;const raw=storage.getItem(STORAGE_KEY);if(raw){try{this.current=JSON.parse(raw)}catch{throw new Error('Saved draft is unreadable; preserve it before resetting')}}}
  persist(){this.storage.setItem(STORAGE_KEY,JSON.stringify(this.current))}
  async start(options){
    if(this.current&&!['saved','abandoned','expired'].includes(this.current.state))throw new Error('Resume or finish the existing attempt first');
    const session=await this.transport({action:'start',...options});
    this.current={...session,state:'in-progress',answers:{},flags:[],position:0,feedback:options.feedback||'exam'};this.persist();return clone(this.current);
  }
  saveDraft(answers,{flags=this.current?.flags||[],position=this.current?.position||0}={}){
    if(!this.current||this.current.state!=='in-progress')throw new Error('Answers are locked after submission');
    if(this.now()>=this.current.deadline){this.current.state='expired';this.persist();throw new Error('Time expired; result excluded')}
    this.current.answers=clone(answers);this.current.flags=clone(flags);this.current.position=position;this.persist();
  }
  async submit(){
    const a=this.current;if(!a||a.state!=='in-progress')throw new Error('Attempt is not in progress');
    if(this.now()>=a.deadline){a.state='expired';this.persist();return {excluded:true}}
    if(a.questions.some(q=>!answered(q,a.answers[q.id])))throw new Error('Answer every required component before submitting');
    // Preserve the exact explicit submission BEFORE a request leaves the device.
    a.submission={action:'complete',token:a.token,explicitSubmit:true,answers:clone(a.answers)};
    a.state='submitted';this.persist();return this.retry();
  }
  async retry(){
    const a=this.current;if(!a||!['submitted','pending-save','saved'].includes(a.state))throw new Error('No submitted attempt to retry');
    if(a.state==='saved')return clone(a.confirmation);
    if(!a.receipt){
      const response=await this.transport(clone(a.submission));
      if(response.excluded){a.state='expired';this.persist();return response}
      if(!response.receipt)throw new Error('Completion was not confirmed');
      a.receipt=response.receipt;a.result=response.record;a.state='pending-save';this.persist();
    }
    const confirmation=await this.transport({action:'record',receipt:a.receipt});
    if(confirmation.saved!==true||confirmation.id!==a.id)throw new Error('Save was not confirmed');
    a.state='saved';a.confirmation=confirmation;this.persist();return clone(confirmation);
  }
  async resume(){
    const a=this.current;if(!a)return null;
    const server=await this.transport({action:'resume',token:a.token});
    if(server.id!==a.id||server.deadline!==a.deadline)throw new Error('Resume session mismatch');
    if(['pending-save','saved'].includes(server.state)){a.receipt=server.receipt;a.result=server.record;a.state='pending-save'}
    // A lost completion request remains an immutable pending submission.
    // Reconnection must never unlock answers or replace it with a new attempt.
    else if(!(a.state==='submitted'&&server.state==='in-progress'&&a.submission))a.state=server.state;
    this.persist();return clone(a);
  }
  exportRecovery(){
    // This export contains private answers and a scoped bearer token. Keep it
    // local; it is recovery material, not a shareable analytics report.
    return JSON.stringify({format:'az104-private-recovery-v1',attempt:clone(this.current)},null,2);
  }
  remainingMs(){return this.current?Math.max(0,this.current.deadline-this.now()):0}
  async abandon(){const a=this.current;if(!a||a.state!=='in-progress')throw new Error('Attempt cannot be abandoned');const response=await this.transport({action:'abandon',token:a.token});if(response.state!=='abandoned')throw new Error('Abandon was not confirmed');a.state='abandoned';this.persist()}
}
