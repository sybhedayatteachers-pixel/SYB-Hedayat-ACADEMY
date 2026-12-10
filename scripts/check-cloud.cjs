const fs=require('fs');
const env=fs.readFileSync('.env.local','utf8');
const val=k=>(env.match(new RegExp('^'+k+'=(.*)$','m'))||[])[1]?.trim();
const url=val('VITE_SUPABASE_URL'),key=val('VITE_SUPABASE_ANON_KEY');
(async()=>{
  const r=await fetch(url+'/rest/v1/academy_state?select=id,updated_at,payload&id=eq.main',{headers:{apikey:key,Authorization:'Bearer '+key}});
  console.log('status',r.status);
  const t=await r.text();
  console.log(t.slice(0,600));
  const m=await fetch(url+'/rest/v1/academy_members?select=email,role,status',{headers:{apikey:key,Authorization:'Bearer '+key}});
  console.log('members status',m.status, (await m.text()).slice(0,300));
})();
