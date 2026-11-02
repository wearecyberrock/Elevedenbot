/* Shared by the Memory vault and Assimilis Notes: plain Markdown preview, [[links]], ![[embeds]] and backlinks.
   Obsidian-compatible: a [[link]] matches a note's title, a nearby note or a unique file name; ![[file]] embeds
   a picture or links a PDF or document by its file name. Text only ever goes in through textContent. */
(()=>{'use strict';
 const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n;};
 const IMAGE=/\.(png|jpe?g|gif|webp|bmp|avif)$/i;
 const TOKENS=/(!?)\[\[([^\]\n]{1,300})\]\]|`([^`]+)`|\*\*([^*]+)\*\*/g;
 const target=link=>link.split('|')[0].split('#')[0].trim();
 // titles: Map path -> title (no extension, relative to the vault root)
 function resolve(link,source,titles){
  const dest=target(link).replace(/\.md$/i,'');if(!dest)return source;
  const paths=[...titles.keys()];const exact=paths.find(p=>titles.get(p)===dest);if(exact)return exact;
  const local=(source&&titles.has(source)?titles.get(source).split('/').slice(0,-1).join('/')+'/':'')+dest;
  const nearby=paths.find(p=>titles.get(p)===local);if(nearby)return nearby;
  const matches=paths.filter(p=>titles.get(p).split('/').pop()===dest);return matches.length===1?matches[0]:null;
 }
 // files: array of attachment paths; Obsidian embeds name a file, with or without its folder
 function resolveFile(link,files){
  const name=target(link);if(!name)return null;
  const exact=files.find(p=>p===name||p.endsWith('/'+name));if(exact)return exact;
  const base=name.split('/').pop().toLowerCase();return files.find(p=>p.split('/').pop().toLowerCase()===base)||null;
 }
 function wikiLinks(text){let fenced=false;const out=[];for(const line of text.split('\n')){if(line.startsWith('```')){fenced=!fenced;continue;}if(fenced)continue;for(const m of line.matchAll(TOKENS))if(m[2])out.push(m[2]);}return out;}
 // h: {onLink(link), linkAttr, embed(link) -> Node|null}
 function inline(parent,text,h){
  let last=0;
  for(const m of text.matchAll(TOKENS)){
   parent.append(document.createTextNode(text.slice(last,m.index)));
   if(m[2]&&m[1]&&h.embed){const node=h.embed(m[2]);parent.append(node||el('span','Missing file: '+target(m[2]),'as-notes-missing'));}
   else if(m[2]){const label=m[2].split('|')[1]||m[2];const b=el('button',label,'as-vault-wikilink');b.type='button';b.dataset[h.linkAttr||'vaultLink']=m[2];b.onclick=()=>h.onLink(m[2]);parent.append(b);}
   else parent.append(el(m[3]?'code':'strong',m[3]||m[4]));
   last=m.index+m[0].length;
  }
  parent.append(document.createTextNode(text.slice(last)));
 }
 function render(preview,text,h){
  preview.replaceChildren();let fenced=false,code=[];
  for(const line of text.split('\n')){
   if(line.startsWith('```')){if(fenced){preview.append(el('pre',code.join('\n')));code=[];}fenced=!fenced;continue;}
   if(fenced){code.push(line);continue;}
   const hd=/^(#{1,6})\s+(.*)$/.exec(line),li=/^\s*[-*]\s+(.*)$/.exec(line);
   const n=el(hd?'h'+hd[1].length:'p');inline(n,hd?hd[2]:li?'• '+li[1]:line,h);preview.append(n);
  }
  if(fenced)preview.append(el('pre',code.join('\n')));
 }
 // A picture shows inline; anything else is a link that opens it. src may be a URL or a Promise of one.
 function embedNode(path,src,label){
  const name=label||path.split('/').pop();
  if(IMAGE.test(path)){const img=el('img',undefined,'as-notes-image');img.alt=name;img.loading='lazy';img.dataset.notesEmbed=path;Promise.resolve(src).then(u=>{if(u)img.src=u;else img.replaceWith(el('span','Picture not on this device yet: '+name,'as-notes-missing'));});return img;}
  const a=el('a','File: '+name,'as-notes-file');a.target='_blank';a.rel='noopener';a.dataset.notesEmbed=path;
  Promise.resolve(src).then(u=>{if(u)a.href=u;else{a.removeAttribute('target');a.title='Not on this device yet; it opens when you are online.';}});return a;
 }
 window.AssimilisNotesCore=Object.freeze({resolve,resolveFile,wikiLinks,render,embedNode,IMAGE});
})();
