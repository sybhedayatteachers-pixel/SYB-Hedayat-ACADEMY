const fs=require('fs');
const strip=(s)=>s
  .replace(/ className="[^"]*"/g,'')
  .replace(/ className=\{`[^`]*`\}/g,'')
  .replace(/ className=\{[^{}]*(?:\{[^{}]*\}[^{}]*)*\}/g,'');
const a=strip(fs.readFileSync('.migration/main.baseline.jsx','utf8'));
const b=strip(fs.readFileSync('src/main.jsx','utf8'));
const al=a.split(/\r?\n/),bl=b.split(/\r?\n/);
let diffs=0;
for(let i=0;i<Math.max(al.length,bl.length);i++){
  if(al[i]===bl[i])continue;
  diffs++;
  if(diffs<=20){
    const A=al[i]||'', B=bl[i]||'';
    let p=0; while(p<A.length&&p<B.length&&A[p]===B[p])p++;
    console.log('line',i+1,'| first diff at char',p);
    console.log('  O:',JSON.stringify(A.slice(Math.max(0,p-40),p+90)));
    console.log('  N:',JSON.stringify(B.slice(Math.max(0,p-40),p+90)));
  }
}
console.log('total remaining diff lines:',diffs);
