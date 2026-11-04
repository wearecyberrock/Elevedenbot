/* Offline geographic view: clean CesiumJS + public-domain Natural Earth only. No provider keys or live feeds. */
(() => {
'use strict';
let loading;
function loadCesium(){if(window.Cesium)return Promise.resolve(window.Cesium);if(loading)return loading;
 const base=new URL('static/chappa-vendor/cesium/',document.baseURI);window.CESIUM_BASE_URL=base.href;
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('Widgets/widgets.css',base).href;document.head.append(css);
 loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('Cesium.js',base).href;script.onload=()=>resolve(window.Cesium);script.onerror=()=>reject(new Error('Cesium library unavailable.'));document.head.append(script);});return loading;
}
const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
async function mount(parent,jobs){
 const note=text('p','Loading offline globe…');note.dataset.globeStatus='';parent.append(note);const box=document.createElement('div');box.className='os-globe';parent.append(box);
 let viewer,disposed=false;const stop=()=>{disposed=true;if(viewer&&!viewer.isDestroyed())viewer.destroy();box.remove();};
 try{const C=await loadCesium();if(!parent.isConnected)return stop;
  viewer=new C.Viewer(box,{baseLayer:false,baseLayerPicker:false,geocoder:false,animation:false,timeline:false,homeButton:false,navigationHelpButton:false,sceneModePicker:false,fullscreenButton:false,selectionIndicator:false,infoBox:false,requestRenderMode:true,maximumRenderTimeChange:Infinity,skyBox:false,skyAtmosphere:false,terrainProvider:new C.EllipsoidTerrainProvider()});
  viewer.scene.globe.baseColor=C.Color.fromCssColorString('#102c3b');viewer.scene.backgroundColor=C.Color.fromCssColorString('#080c14');viewer.scene.globe.enableLighting=false;
  const response=await fetch(new URL('static/chappa-vendor/natural-earth/countries.json',document.baseURI),{credentials:'same-origin'});if(!response.ok)throw new Error('Offline boundaries unavailable.');const data=await response.json();if(disposed||!parent.isConnected){stop();return stop;}
  const lines=viewer.scene.primitives.add(new C.PolylineCollection());let outlines=0;
  for(const f of data.features){for(const part of f.polygons||[]){const ring=part[0];if(!ring)continue;let x=0,y=0;const points=[],factor=10**(f.d??data.meta.decimals??3);for(let i=0;i<ring.length;i+=2){x+=ring[i];y+=ring[i+1];if(i%16===0||i===ring.length-2)points.push(C.Cartesian3.fromDegrees(x/factor,y/factor,5000));}if(points.length>2){points.push(points[0]);lines.add({positions:points,width:1,material:C.Material.fromType('Color',{color:C.Color.fromCssColorString('#2d839b')})});outlines++;}}}
  const locations=[];let pins=0;
  for(const j of jobs){const result=j.result;if(!result)continue;const sources=new Map((result.sources||[]).map(s=>[s.id,s]));for(const e of result.entities||[]){const g=e.geo;if(!g||!Number.isFinite(g.lat)||Math.abs(g.lat)>90||!Number.isFinite(g.lon)||Math.abs(g.lon)>180||sources.get(g.sourceId)?.status!=='completed')continue;
   const point=C.Cartesian3.fromDegrees(g.lon,g.lat,20000);locations.push(point);viewer.entities.add({id:j.id+':'+e.id,position:point,point:{pixelSize:10,color:C.Color.CYAN,outlineColor:C.Color.BLACK,outlineWidth:2},label:{text:(e.type==='file'?'Photo metadata':e.type)+' · '+(g.approximate===false?'file claim':'approximate'),font:'12px sans-serif',fillColor:C.Color.WHITE,pixelOffset:new C.Cartesian2(0,-22)}});pins++;}}
  if(locations.length)viewer.camera.viewBoundingSphere(C.BoundingSphere.fromPoints(locations),new C.HeadingPitchRange(0,-Math.PI/2,Math.max(600000,locations.length>1?C.BoundingSphere.fromPoints(locations).radius*4:600000)));
  else viewer.camera.setView({destination:C.Cartesian3.fromDegrees(-30,20,22000000)});
  viewer.scene.requestRender();box.dataset.globeReady='true';box.dataset.pinCount=String(pins);box.dataset.outlineCount=String(outlines);
  note.textContent=pins+' evidence-backed map pin'+(pins===1?'':'s')+'. File metadata can be edited; approximate locations are not live device positions. No coordinates are guessed for unlocated findings.';
  parent.append(text('small','CesiumJS 1.138.0 (Apache-2.0) · Made with Natural Earth (public domain). No non-commercial datasets, satellite imagery, provider feeds or third-party 3D models.'));
 }catch(error){note.textContent='3D view unavailable: '+error.message+' Results and JSON export remain available.';if(viewer&&!viewer.isDestroyed())viewer.destroy();box.remove();}
 return stop;
}
window.AssimilisChappaGlobe=Object.freeze({mount});
})();
