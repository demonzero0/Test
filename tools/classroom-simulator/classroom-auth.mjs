import {createHmac,randomBytes,timingSafeEqual} from 'node:crypto';
const COOKIE='classroom_session';
function equal(a,b){
  const left=createHmac('sha256','classroom-key-compare').update(String(a)).digest();
  const right=createHmac('sha256','classroom-key-compare').update(String(b)).digest();
  return timingSafeEqual(left,right);
}
export function classroomAuth({secret,learnerCode,reviewerCode,owner='learner',secure=true,now=Date.now}){
  if(typeof secret!=='string'||secret.length<32||typeof learnerCode!=='string'||learnerCode.length<24||typeof reviewerCode!=='string'||reviewerCode.length<24||equal(learnerCode,reviewerCode))throw new Error('Distinct private learner/reviewer codes and a session secret are required');
  const encode=payload=>{const data=Buffer.from(JSON.stringify(payload)).toString('base64url');return data+'.'+createHmac('sha256',secret).update(data).digest('base64url');};
  const cookie=(token,maxAge)=>COOKIE+'='+token+'; Path=/; HttpOnly; SameSite=Strict; Max-Age='+maxAge+(secure?'; Secure':'');
  return {
    login(accessCode){
      let role=null;
      if(equal(accessCode,learnerCode))role='learner';
      else if(equal(accessCode,reviewerCode))role='reviewer';
      if(!role) return null;
      const actor={id:role==='reviewer'?'mentor':owner,owner,role,expiresAt:now()+6*3600000,nonce:randomBytes(16).toString('hex')};
      return {cookie:cookie(encode(actor),21600),role};
    },
    logout(){return cookie('',0);},
    authenticate(req){
      try{
        const raw=String(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(COOKIE+'='))?.slice(COOKIE.length+1);
        if(!raw||raw.length>2500)return null;
        const parts=raw.split('.');
        if(parts.length!==2||!equal(parts[1],createHmac('sha256',secret).update(parts[0]).digest('base64url')))return null;
        const actor=JSON.parse(Buffer.from(parts[0],'base64url').toString());
        if(!Number.isFinite(actor.expiresAt)||actor.expiresAt<=now()||actor.owner!==owner||!['learner','reviewer'].includes(actor.role)||actor.id!==(actor.role==='reviewer'?'mentor':owner))return null;
        return actor;
      }catch{return null;}
    }
  };
}
export async function handleSession({req,res,auth,origin,store,now=Date.now}){
  res.setHeader('Cache-Control','private, no-store');
  if(req.method!=='POST')return res.status(405).json({error:'Use POST'});
  if(req.headers.origin!==origin)return res.status(403).json({error:'Open the classroom from its own address'});
  try{
    const body=typeof req.body==='string'?JSON.parse(req.body):req.body;
    if(body?.action==='logout'){res.setHeader('Set-Cookie',auth.logout());return res.status(200).json({signedOut:true});}
    if(typeof body?.accessCode!=='string'||body.accessCode.length>256)return res.status(400).json({error:'Enter a valid practice code'});
    const key=createHmac('sha256','login-rate-bucket').update(String(req.socket?.remoteAddress||'hosted')).digest('hex');
    const allowed=await store.transaction(db=>{
      db.loginAttempts||={};
      const current=db.loginAttempts[key];
      if(!current||now()-current.startedAt>=900000){db.loginAttempts[key]={startedAt:now(),count:1};return true;}
      if(current.count>=20)return false;
      current.count++;return true;
    });
    if(!allowed)return res.status(429).json({error:'Too many sign-in attempts. Try again in 15 minutes.'});
    const result=auth.login(body.accessCode);
    if(!result)return res.status(401).json({error:'Check the practice code'});
    res.setHeader('Set-Cookie',result.cookie);
    return res.status(200).json({role:result.role});
  }catch{return res.status(503).json({error:'Sign-in is unavailable. No progress was changed.'});}
}
