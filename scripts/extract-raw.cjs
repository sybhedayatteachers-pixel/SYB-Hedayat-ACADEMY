const fs=require('fs');
const pkg=require('xlsx');const XLSX=pkg.default??pkg;
const f1='Spreadsheets/Enrolled Students SYB HEDAYAT (1).xlsx';
const f2='Spreadsheets/SYB Hedayat _ Daily Demo Manager.xlsx';
const f3='C:/Users/Administrator/Desktop/Web & Zoom Account Details.xlsx';
const out={};
function grab(file,sheets,keyPrefix){
  const wb=XLSX.readFile(file,{cellDates:true});
  for(const s of sheets){
    if(!wb.SheetNames.includes(s)){console.log('MISSING',s);continue}
    const rows=XLSX.utils.sheet_to_json(wb.Sheets[s],{header:1,defval:'',raw:false});
    out[keyPrefix+'::'+s]=rows;
    console.log(keyPrefix+'::'+s,'rows',rows.length,'width',Math.max(...rows.map(r=>r.length)));
  }
}
grab(f1,['Intake','Students','Teachers','Archive - Students','Archive - Teachers','Weekly Timetable','Demos','new_Leads','Class Schedule Calendar','new_Zoom Allocation','Enrolled classes'],'f1');
grab(f3,['Sheet1'],'f3');
fs.writeFileSync('scripts/raw-dump.json',JSON.stringify(out));
console.log('written',fs.statSync('scripts/raw-dump.json').size);
