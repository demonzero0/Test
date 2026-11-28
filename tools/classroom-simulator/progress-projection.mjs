export const PROGRESS_START = '## Simulator progress';
export const PROGRESS_END = '## Learning notes';
const safe = v => String(v).replace(/[|<>\r\n]/g,' ').slice(0,180);
export function progressMarkdown(snapshot, revision) {
  return [PROGRESS_START,
    '',
    '**Verified pilot checkpoints: ' + snapshot.verified + '/' + snapshot.activeCheckpoints + '** · Updated ' + snapshot.generatedAt.slice(0,10),
    'Progress record: ' + revision,
    '',
    '| Checkpoint | Status | Latest independent score | Next requirement |',
    '| --- | --- | --- | --- |',
    ...snapshot.checkpoints.map(c=>'| ' + safe(c.title) + ' | ' + c.status + ' | ' + (c.latestIndependentScore===null?'Not assessed':c.latestIndependentScore+'/1,000') + ' | ' + safe(c.gate==='passed'?'Retention review':c.gate==='content-in-preparation'?'Assessment in preparation':c.knowledge.reason) + ' |'),
    '',
    'Prepared lessons and elapsed weeks do not count as progress. Practical evidence and independent understanding are required. This is the two-checkpoint pilot, not a percentage of the full curriculum.',
    PROGRESS_END].join('\n');
}
export class NotionProgressProjector {
  constructor({token,pageId,fetcher=fetch}) {
    if(!token||!pageId)throw new Error('Notion reporting is not configured');
    this.token=token;this.pageId=pageId;this.fetcher=fetcher;
  }
  async request(method,body) {
    const response=await this.fetcher('https://api.notion.com/v1/pages/' + this.pageId + '/markdown',{method,headers:{Authorization:'Bearer '+this.token,'Notion-Version':'2026-03-11','Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
    const value=await response.json();
    if(!response.ok||value.object==='async_task')throw new Error('Notion summary not confirmed; authoritative progress remains saved');
    return value;
  }
  async project({snapshot,revision}) {
    const next=progressMarkdown(snapshot,revision);
    for(let retry=0;retry<3;retry++){
      const page=await this.request('GET');
      if(page.truncated||typeof page.markdown!=='string')throw new Error('Notion summary read is incomplete');
      const start=page.markdown.indexOf(PROGRESS_START),end=page.markdown.indexOf(PROGRESS_END);
      if(start<0||end<start||page.markdown.indexOf(PROGRESS_START,start+1)>=0)throw new Error('Notion progress section needs one reviewed initialization');
      const old=page.markdown.slice(start,end+PROGRESS_END.length);
      const oldRevision=Number(old.match(/Progress record: (\d+)/)?.[1]??-1);
      if(oldRevision>=revision)return {synced:true,revision:oldRevision};
      try {
        await this.request('PATCH',{type:'update_content',update_content:{content_updates:[{old_str:old,new_str:next}]},allow_async:false});
      }catch(error){if(retry===2)throw error;continue;}
      const check=await this.request('GET');
      if(!check.truncated&&check.markdown?.includes(next))return {synced:true,revision};
    }
    throw new Error('Notion summary not confirmed; retry is safe');
  }
}
export async function flushProgressProjection({store,owner,projector,now=Date.now}) {
  if(!projector)return {status:'not-configured'};
  const job=await store.transaction(db=>structuredClone(db.classroom?.projection?.[owner]??null));
  if(!job||job.status==='synced')return {status:job?.status??'nothing-pending'};
  try {
    await projector.project(job);
    return store.transaction(db=>{
      const pending=db.classroom.projection[owner];
      if(pending.revision===job.revision){pending.status='synced';pending.syncedAt=new Date(now()).toISOString();delete pending.lastError;}
      return {status:pending.status};
    });
  }catch{
    await store.transaction(db=>{const current=db.classroom.projection[owner];if(current.revision===job.revision){current.status='pending';current.lastError='Notion summary needs retry; saved progress is unaffected';}});
    return {status:'pending'};
  }
}
