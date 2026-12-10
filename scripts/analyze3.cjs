const fs=require('fs');
const d=require('./raw-dump.json');
const L=[];
function nz(r){return r.some(v=>String(v).trim()!=='')}
L.push('##### INTAKE non-empty (cols 0-1,3-13,17-19,23-26,29-33)');
const I=d['f1::Intake'];
for(let i=3;i<I.length;i++){ if(!nz(I[i]))continue; const r=I[i];
  L.push([i,r[0],r[1],'|route',r[2],'|enr',r[3],'|pay',r[4],'|join',r[5],'|tchr',r[6],'|course',r[7],'|roster',r[8],'|src',r[10],'|contact',r[12],'|email',r[14],'|country',r[15],'|gender',r[16],'|age',r[17],'|plan',r[19],'|zoom',r[23],'|web',r[25],'|roll',r[26],'|demo',r[30],'|outcome',r[32]].join(' ~ '));
}
L.push('\n##### DEMOS non-empty');
const D=d['f1::Demos'];
L.push('HDR '+JSON.stringify(D[0]));
for(let i=1;i<D.length;i++){ if(!nz(D[i]))continue; const r=D[i];
  L.push([i,r[0],r[1],'|date',r[2],'|time',r[3],'|gen',r[4],'|age',r[5],'|contact',r[7],'|wa',r[8],'|email',r[9],'|country',r[10],'|course',r[11],'|src',r[12],'|tid',r[13],'|tchr',r[14],'|status',r[15],'|paydate',r[16],'|notes',r[17],'|pref',r[18],'|pay',r[19],'|enroll',r[20]].join(' ~ '));
}
fs.writeFileSync('scripts/report.txt',L.join('\n'));
console.log('lines',L.length,'bytes',fs.statSync('scripts/report.txt').size);
