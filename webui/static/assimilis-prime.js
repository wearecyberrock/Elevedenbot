/** Creator-only display metadata. This badge never grants server authority. */
(function(){
 'use strict';
 let creator=false;
 function decorate(){
  const anchor=document.querySelector('.app-titlebar-inner')||document.getElementById('appTitlebarTitle')?.parentElement;
  let badge=document.getElementById('assimilisPrimeBadge');
  if(!creator){badge?.remove();document.querySelectorAll('[data-prime-account]').forEach(e=>e.remove());return;}
  if(anchor&&!badge){
   badge=document.createElement('a');badge.id='assimilisPrimeBadge';badge.className='as-prime-badge';badge.textContent='Prime · Creator';badge.href='/assimilis-account';badge.target='_blank';badge.rel='noopener';badge.title='Creator workspace. Connection to the exact CLI Prime chat is pending, not connected.';anchor.appendChild(badge);
  }
  const menu=document.getElementById('assimilisAccountMenu');
  if(menu&&!menu.querySelector('[data-prime-account]')){
   const note=document.createElement('p');note.dataset.primeAccount='';note.className='as-prime-note';note.textContent='Prime · Creator — exact CLI chat connection pending.';
   const link=document.createElement('a');link.dataset.primeAccount='';link.href='/assimilis-account';link.target='_blank';link.rel='noopener';link.textContent='Account & invitations ↗';
   const close=menu.querySelector('[data-account-action="close"]');
   if(close)close.before(note,link);else menu.append(note,link);
  }
 }
 async function refresh(){
  try{
   const response=await fetch('/assimilis-api/v1/me',{credentials:'same-origin',cache:'no-store',headers:{'X-Assimilis-Session':location.pathname.startsWith('/assimilis/')?'creator':'account'}});
   const data=response.ok?await response.json():null;
   creator=Boolean(data?.user?.role==='developer'&&data.user.username==='SHAKIRCREATOR'&&data.user.workspace?.label==='Prime');
  }catch{creator=false;}
  decorate();
 }
 window.addEventListener('focus',refresh);
 document.addEventListener('click',e=>{if(e.target.closest?.('[data-panel="settings"]'))setTimeout(decorate,0);});
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',refresh,{once:true});else refresh();
})();
