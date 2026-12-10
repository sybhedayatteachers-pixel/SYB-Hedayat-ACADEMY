const fs=require('fs');
const path=require('path');
const file=path.join(__dirname,'..','src','main.jsx');
const mapFile=path.join(__dirname,'classmap.cjs');
const src=fs.readFileSync(file,'utf8');
delete require.cache[require.resolve(mapFile)];
const map=fs.existsSync(mapFile)?require(mapFile):{static:{},template:{}};
const missing=new Map();
let changed=0;
const out=src.replace(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g,(full,stat,tpl)=>{
  if(stat!==undefined){
    if(Object.prototype.hasOwnProperty.call(map.static,stat)){changed++;return 'className="'+map.static[stat]+'"';}
    missing.set('static :: '+stat,(missing.get('static :: '+stat)||0)+1);return full;
  }
  if(Object.prototype.hasOwnProperty.call(map.template,tpl)){changed++;return 'className={`'+map.template[tpl]+'`}';}
  missing.set('template :: '+tpl,(missing.get('template :: '+tpl)||0)+1);return full;
});
if(changed>0)fs.writeFileSync(file,out);
console.log('replaced:',changed);
const left=[...missing.entries()].sort((a,b)=>b[1]-a[1]);
console.log('remaining unmapped:',left.length);
for(const [k,c] of left)console.log(c+'x  '+k);
