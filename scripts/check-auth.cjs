const fs=require('fs');
const env=fs.readFileSync('.env.local','utf8');
const val=k=>(env.match(new RegExp('^'+k+'=(.*)$','m'))||[])[1]?.trim();
const url=val('VITE_SUPABASE_URL'),key=val('VITE_SUPABASE_ANON_KEY');
(async()=>{
  const r=await fetch(url+'/auth/v1/settings',{headers:{apikey:key}});
  console.log('auth settings',r.status);
  console.log((await r.text()).slice(0,800));
})();
