'use strict';
document.getElementById('login').addEventListener('submit',async e=>{
 e.preventDefault();const button=document.getElementById('submit'),error=document.getElementById('error');button.disabled=true;error.textContent='';
 try{
  const r=await fetch('/api/auth/login',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json','X-Eleveden-Request':'1'},body:JSON.stringify({username:document.getElementById('username').value.trim(),password:document.getElementById('password').value})});
  const data=await r.json();if(!r.ok)throw Error(data.error||'Sign in failed.');
  if(data.actor?.role!=='admin'||data.actor?.instances?.length)throw Error('The private Assimilis workspace requires the owner account.');
  location.replace('/assimilis/');
 }catch(e){error.textContent=e.message||'Connection failed. Try again.';}finally{button.disabled=false;}
});
