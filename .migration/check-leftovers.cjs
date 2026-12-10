const fs=require('fs');
const css=fs.readFileSync('.migration/old-style.css','utf8');
const known=new Set();
for(const m of css.matchAll(/\.([a-zA-Z][\w-]*)/g))known.add(m[1]);
const src=fs.readFileSync('src/main.jsx','utf8');
const left=new Map();
const re=/className=(?:"([^"]*)"|\{`([^`]*)`\}|\{([^}]*)\})/g;
let m;
while((m=re.exec(src))){
  const v=m[1]??m[2]??m[3]??'';
  for(const tok of v.split(/[\s{}()?:'"`+$]+/)) if(known.has(tok)) left.set(tok,(left.get(tok)||0)+1);
}
console.log('old CSS class tokens still present in JSX:');
for(const [k,c] of [...left.entries()].sort((a,b)=>b[1]-a[1])) console.log(c+'x  '+k);
