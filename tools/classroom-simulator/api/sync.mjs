// Isolated preview: fail closed. Never use production tokens or write the real ledger.
export default function handler(req,res){
 res.setHeader('Cache-Control','private, no-store');
 return res.status(503).json({error:'Review preview uses browser-local records and recovery export. No Notion write is enabled.'});
}
