// Integration factory for the existing /api/sync entry point. This module does
// not replace its authentication, configure storage, call Notion, or deploy.
export function createReviewHandler({service,bank,authenticate,origin}){
 if(!service||typeof bank!=='function'||typeof authenticate!=='function'||!origin)throw new Error('Explicit review integration dependencies required');
 return async function handler(req,res){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
  if(req.headers.origin!==origin)return res.status(403).json({error:'Open the simulator from its hosted address'});
  const owner=await authenticate(req);if(!owner)return res.status(401).json({error:'Check your practice access code'});
  try{
   const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
   if(!body||Array.isArray(body)||Buffer.byteLength(JSON.stringify(body))>250000)throw new Error('Invalid submission');
   let result;
   switch(body.action){
    case 'start':{const definition=await bank(body.mode);result=await service.start({owner,mode:body.mode,feedback:body.feedback,bankVersion:definition.version,questions:definition.questions});break}
    case 'complete':result=await service.submit({owner,token:body.token,explicitSubmit:body.explicitSubmit,answers:body.answers});break;
    case 'record':result=await service.record({owner,receipt:body.receipt});break;
    case 'resume':result=await service.resume({owner,token:body.token});break;
    case 'abandon':result=await service.abandon({owner,token:body.token});break;
    case 'feedback':result=await service.feedback({owner,token:body.token,questionId:body.questionId,answer:body.answer});break;
    default:throw new Error('Unknown action');
   }
   return res.status(200).json(result);
  }catch(error){
   const invalid=/Invalid|Incomplete|Explicit|Unknown|already|not in progress|cannot|unavailable in exam/i.test(error.message);
   return res.status(invalid?400:503).json({error:invalid?error.message:'Attempt could not be confirmed. Keep the saved draft and retry.'});
  }
 };
}
