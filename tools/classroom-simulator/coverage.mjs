import {additions,BANK_VERSION} from './bank-additions.mjs';
import {validateBank,DOMAINS} from './attempt-core.mjs';
validateBank(additions);
const report={bankVersion:BANK_VERSION,scope:'Additions only; not the recovered live bank or a full readiness assessment',questions:additions.length,components:additions.reduce((n,q)=>n+q.components.length,0),types:{},domains:Object.fromEntries(DOMAINS.map(d=>[d,{questions:0,components:0,families:[]}]))};
for(const q of additions){report.types[q.type]=(report.types[q.type]||0)+1;for(const d of new Set(q.components.map(c=>c.domain))){report.domains[d].questions++;report.domains[d].families.push(q.familyId)}for(const c of q.components)report.domains[c.domain].components++}
console.log(JSON.stringify(report,null,2));
