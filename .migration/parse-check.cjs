const esbuild=require('esbuild');
const fs=require('fs');
for(const f of ['.migration/main.orig.jsx','.migration/main.baseline.jsx','src/main.jsx']){
  try{
    esbuild.transformSync(fs.readFileSync(f,'utf8'),{loader:'jsx'});
    console.log(f,'OK');
  }catch(e){
    console.log(f,'PARSE ERROR:');
    for(const x of e.errors) console.log('  ',x.text,'@line',x.location&&x.location.line,'col',x.location&&x.location.column);
  }
}
