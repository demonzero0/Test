import {flushProgressProjection} from './progress-projection.mjs';
export function createClassroomHandler({service,authenticate,origin,learnerOwner='learner',projector=null}) {
  if(!service||typeof authenticate!=='function'||!origin)throw new Error('Classroom API dependencies required');
  return async function handler(req,res) {
    res.setHeader('Cache-Control','private, no-store');
    if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
    if(req.headers.origin!==origin)return res.status(403).json({error:'Open the classroom from its own address'});
    try {
      const actor=await authenticate(req);
      if(!actor||!['learner','reviewer'].includes(actor.role))return res.status(401).json({error:'Sign in to continue'});
      const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
      if(!body||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>100000)throw new Error('Invalid request');
      const owner=actor.role==='reviewer'?learnerOwner:actor.owner;
      if(actor.role==='learner'&&owner!==learnerOwner)return res.status(403).json({error:'Learner not authorized for this classroom'});
      let result;
      switch(body.action){
        case 'catalog':result={checkpoints:service.catalogView(),role:actor.role};break;
        case 'progress':result={...await service.progress(owner),reportingConfigured:!!projector,role:actor.role};break;
        case 'start':result=await service.start({owner,checkpointId:body.checkpointId,assistance:body.assistance});break;
        case 'draft':result=await service.saveDraft({owner,token:body.token,answers:body.answers,position:body.position});break;
        case 'resume':result=await service.resume({owner,token:body.token});break;
        case 'active':result=await service.active({owner});break;
        case 'complete':result=await service.complete({owner,token:body.token,answers:body.answers,explicitSubmit:body.explicitSubmit});break;
        case 'record':result=await service.record({owner,receipt:body.receipt});break;
        case 'abandon':result=await service.abandon({owner,token:body.token});break;
        case 'evidence':result=await service.submitEvidence({owner,checkpointId:body.checkpointId,requestId:body.requestId,attemptId:body.attemptId,output:body.output,artifactUrl:body.artifactUrl,explanation:body.explanation,changedAnswer:body.changedAnswer,assistance:body.assistance});break;
        case 'reviewQueue':result=await service.reviewQueue({reviewer:actor,owner});break;
        case 'review':result=await service.reviewEvidence({reviewer:actor,owner,evidenceId:body.evidenceId,requestId:body.requestId,checks:body.checks,objectiveRatings:body.objectiveRatings,explanationRating:body.explanationRating,changedTaskRating:body.changedTaskRating,notes:body.notes});break;
        case 'export':result=await service.export(owner);break;
        case 'sync':result=await flushProgressProjection({store:service.store,owner,projector});break;
        default:throw new Error('Unknown action');
      }
      if(['record','evidence','review'].includes(body.action))await flushProgressProjection({store:service.store,owner,projector});
      return res.status(200).json(result);
    }catch(error){
      const invalid=/Invalid|Incomplete|Explicit|Unknown|already|not in progress|cannot|before|Prerequisite|Pass an independent|required|Declare|preparation|Use an HTTPS|Complete every|already reviewed|Evidence request|Review request/i.test(error.message);
      const forbidden=/Reviewer authorization/.test(error.message);
      return res.status(forbidden?403:invalid?400:503).json({error:invalid||forbidden?error.message:'Progress could not be confirmed. Keep your work and retry.'});
    }
  };
}
