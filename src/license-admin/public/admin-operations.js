const badge=document.getElementById('ops-badge'),details=document.getElementById('ops-details');
async function check(){
 const failures=[];let snapshot=null,expiry=null;
 const tasks=[['site','/'],['admin','/admin'],['repository','/repo/Release'],['database','/api/health'],['maintenance','/operations.json']];
 await Promise.all(tasks.map(async([name,url])=>{try{
  const response=await fetch(url,{cache:'no-store',credentials:'omit',signal:AbortSignal.timeout(8000)});
  if(response.status!==200)throw new Error();
  if(name==='database'&&!(await response.json()).ok)throw new Error();
  if(name==='repository'){const text=await response.text();expiry=Date.parse(text.match(/^Valid-Until: (.+)$/m)?.[1]||'');if(!Number.isFinite(expiry)||expiry-Date.now()<48*3600000)failures.push('Repository expires within 48 hours or is expired');}
  if(name==='maintenance'){snapshot=await response.json();if(snapshot.result!=='success')failures.push('Maintenance '+(snapshot.result||'not recorded'));const last=Date.parse(snapshot.lastSuccessUTC||'');if(!Number.isFinite(last)||Date.now()-last>30*3600000)failures.push('Daily renewal or backup heartbeat is stale');}
 }catch{failures.push(name+' check unavailable');}}));
 badge.textContent=failures.length?'ACTION REQUIRED':'HEALTHY';badge.className='badge '+(failures.length?'revoked':'active');
 details.textContent=failures.length?failures.join(' · '):`Last completed renewal and encrypted backup: ${new Date(snapshot.lastSuccessUTC).toLocaleString()}. Repo valid until ${new Date(expiry).toLocaleString()}. Database commands accepted.`;
}
document.getElementById('ops-refresh').addEventListener('click',check);
const syncBotBtn=document.getElementById('ops-sync-bot');
if(syncBotBtn){
 syncBotBtn.addEventListener('click',async()=>{
  syncBotBtn.disabled=true;
  try{
   const s=await fetch('/api/session',{credentials:'same-origin',cache:'no-store'});
   const a=await s.json();
   if(!s.ok||!a.authenticated||!a.csrfToken)throw new Error('Sign in required');
   const r=await fetch('/api/telegram-sync',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json','X-CSRF-Token':a.csrfToken},body:'{}'});
   const d=await r.json();
   if(!r.ok)throw new Error(d.error||'Sync failed');
   details.textContent='@sctweaksbot commands, store buttons, and callback webhook synced successfully.';
  }catch(e){details.textContent=e.message||'Could not sync @sctweaksbot.';}
  finally{syncBotBtn.disabled=false;}
 });
}
check();setInterval(check,300000);
