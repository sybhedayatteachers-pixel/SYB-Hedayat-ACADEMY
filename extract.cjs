const fs=require('fs');
const src=fs.readFileSync('src/main.jsx','utf8');
const re=/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{'([^']*)'\})/g;
const counts=new Map();
let m;
while((m=re.exec(src))){
  const kind=m[1]!==undefined?'static':(m[2]!==undefined?'template':'expr');
  const val=m[1]??m[2]??m[3];
  const key=kind+' :: '+val;
  counts.set(key,(counts.get(key)||0)+1);
}
const arr=[...counts.entries()].sort((a,b)=>b[1]-a[1]);
console.log('UNIQUE:',arr.length);
for(const [k,c] of arr) console.log(c+'x  '+k);
