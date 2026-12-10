const d=require('./raw-dump.json');
function nz(r){return r.some(v=>String(v).trim()!=='')}
function show(k,from,limit,cols){
  const rows=d[k]||[];console.log('\n=== '+k+' total '+rows.length);
  let c=0;
  for(let i=from;i<rows.length&&c<limit;i++){ if(!nz(rows[i]))continue; c++;
    const r=cols?cols.map(x=>rows[i][x]):rows[i];
    console.log(i,JSON.stringify(r));
  }
}
show('f1::Archive - Students',0,60);
console.log('\n===== TEACHERS');
show('f1::Archive - Teachers',0,40);

