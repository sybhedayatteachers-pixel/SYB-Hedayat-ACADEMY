const fs=require('fs');
const pkg=require('xlsx');
const XLSX=pkg.default??pkg;
const files=process.argv.slice(2);
for(const f of files){
  const wb=XLSX.readFile(f,{cellDates:true});
  console.log('FILE:',f);
  for(const name of wb.SheetNames){
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[name],{header:1,defval:''});
    console.log('SHEET:',JSON.stringify(name),'rows:',rows.length);
    const width=Math.max(...rows.map(r=>r.length));
    console.log('WIDTH:',width);
    for(let i=0;i<Math.min(4,rows.length);i++) console.log('  R'+i,JSON.stringify(rows[i]).slice(0,1200));
  }
  console.log('---');
}
