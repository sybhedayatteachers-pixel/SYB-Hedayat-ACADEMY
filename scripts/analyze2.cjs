const d=require('./raw-dump.json');
function nz(r){return r.some(v=>String(v).trim()!=='')}
const I=d['f1::Intake'];
console.log('HEADER',JSON.stringify(I[2]));
let c=0;for(let i=3;i<I.length&&c<40;i++){if(!nz(I[i]))continue;c++;console.log(i,JSON.stringify(I[i]));}
console.log('\n===== WEEKLY TIMETABLE header',JSON.stringify(d['f1::Weekly Timetable'][2]));
const W=d['f1::Weekly Timetable'];c=0;
for(let i=3;i<W.length&&c<40;i++){if(!nz(W[i]))continue;c++;console.log(i,JSON.stringify(W[i]));}
