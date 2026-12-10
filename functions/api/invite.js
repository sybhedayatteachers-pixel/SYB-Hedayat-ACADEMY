export async function onRequestPost({request, env}) {
  const json = (value, status = 200) => new Response(JSON.stringify(value), {status, headers:{"content-type":"application/json"}});
  const auth = request.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  if (!token || !env.SUPABASE_URL || !env.SUPABASE_ANON_KEY || !env.SUPABASE_SERVICE_ROLE_KEY) return json({error:"Invite service is not configured."}, 503);
  const userResponse = await fetch(`${env.SUPABASE_URL}/auth/v1/user`, {headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:`Bearer ${token}`}});
  if (!userResponse.ok) return json({error:"Please sign in again."}, 401);
  const user = await userResponse.json();
  const memberResponse = await fetch(`${env.SUPABASE_URL}/rest/v1/academy_members?select=role&user_id=eq.${encodeURIComponent(user.id)}&status=eq.Active`, {headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`}});
  const members = await memberResponse.json();
  if (!memberResponse.ok || members?.[0]?.role !== "Admin") return json({error:"Only an active administrator can invite team members."}, 403);
  let body;try{body=await request.json()}catch{return json({error:"Invalid request."},400)}
  const email=String(body.email||"").trim().toLowerCase(), name=String(body.name||"").trim(), role=String(body.role||"Manager");
  if(!email||!name||!email.includes("@")||!["Admin","Manager","Attendance"].includes(role))return json({error:"Provide a name, valid email, and supported role."},400);
  const inviteResponse=await fetch(`${env.SUPABASE_URL}/auth/v1/invite`,{method:"POST",headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json"},body:JSON.stringify({email,data:{display_name:name,role}})});
  const invited=await inviteResponse.json();
  if(!inviteResponse.ok)return json({error:invited.msg||invited.message||"Supabase could not send the invitation."},inviteResponse.status);
  const memberResponse2=await fetch(`${env.SUPABASE_URL}/rest/v1/academy_members`,{method:"POST",headers:{apikey:env.SUPABASE_SERVICE_ROLE_KEY,Authorization:`Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,"Content-Type":"application/json",Prefer:"return=minimal"},body:JSON.stringify({user_id:invited.id,email,name,role,status:"Active"})});
  if(!memberResponse2.ok)return json({error:"Invitation was sent, but the member role could not be saved. Check academy_members."},500);
  return json({id:invited.id,email,name,role,status:"Invited"},201);
}
