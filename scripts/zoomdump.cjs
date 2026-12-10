const d=require('./raw-dump.json');
const S=d['f3::Sheet1'];
for(let i=1;i<S.length;i++){ const r=S[i]; if(!r.some(v=>String(v).trim()!==''))continue; console.log(i,JSON.stringify([r[0],r[1],r[2],'|zoomStu',r[5],r[6],r[7],'|zoomTch',r[10],r[11],r[12],'|id',r[15],r[16],r[17]])); }
