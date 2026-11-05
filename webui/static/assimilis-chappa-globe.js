/* Offline geographic view: clean CesiumJS + public-domain Natural Earth only. No provider keys or live feeds.
   Look: God Red Eye's sensor view — unlit dark globe, cyan coastlines, a 15 degree graticule and
   red evidence pins. Framing borrowed in spirit from God's Eye View (bilawalsidhu/gods-eye-view, MIT):
   its HUD vocabulary, not its code, imagery, live feeds or non-commercial datasets. */
(() => {
'use strict';
let loading;
function loadCesium(){if(window.Cesium)return Promise.resolve(window.Cesium);if(loading)return loading;
 const base=new URL('static/chappa-vendor/cesium/',document.baseURI);window.CESIUM_BASE_URL=base.href;
 const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('Widgets/widgets.css',base).href;document.head.append(css);
 loading=new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('Cesium.js',base).href;script.onload=()=>resolve(window.Cesium);script.onerror=()=>{script.remove();css.remove();loading=null;reject(new Error('Cesium library unavailable.'));};document.head.append(script);});return loading;
}
const text=(tag,value)=>{const n=document.createElement(tag);n.textContent=value;return n;};
function evidenceLocations(jobs){
 const points=[];
 for(const j of jobs||[]){const result=j.result;if(!result)continue;
  const sources=new Map((result.sources||[]).map(s=>[s.id,s]));
  for(const e of result.entities||[]){const g=e.geo;
   if(!g||!Number.isFinite(g.lat)||Math.abs(g.lat)>90||!Number.isFinite(g.lon)||Math.abs(g.lon)>180||sources.get(g.sourceId)?.status!=='completed')continue;
   points.push({e,j});
  }
 }
 return points;
}
async function mount(parent,jobs){
 const note=text('p','Loading offline globe…');note.dataset.globeStatus='';note.setAttribute('role','status');parent.append(note);
 const controls=document.createElement('div');controls.className='gre-map-controls';controls.setAttribute('role','group');controls.setAttribute('aria-label','Map camera controls');parent.append(controls);
 const box=document.createElement('div');box.className='os-globe';box.setAttribute('role','region');box.setAttribute('aria-label','Offline globe. Use the camera buttons or the evidence list below.');parent.append(box);
 const credits=document.createElement('div');credits.className='gre-globe-credits';parent.append(credits);
 const attribution=text('small','CesiumJS 1.138.0 (Apache-2.0) · Made with Natural Earth (public domain) · HUD framing after God’s Eye View (MIT). No satellite imagery, live feeds or third-party 3D models.');parent.append(attribution);
 let viewer,disposed=false;const stop=()=>{disposed=true;if(viewer&&!viewer.isDestroyed())viewer.destroy();for(const n of [note,controls,box,credits,attribution])n.remove();};
 try{const C=await loadCesium();if(!parent.isConnected)return stop;
  viewer=new C.Viewer(box,{creditContainer:credits,baseLayer:false,baseLayerPicker:false,geocoder:false,animation:false,timeline:false,homeButton:false,navigationHelpButton:false,sceneModePicker:false,fullscreenButton:false,selectionIndicator:false,infoBox:false,requestRenderMode:true,maximumRenderTimeChange:Infinity,skyBox:false,skyAtmosphere:false,terrainProvider:new C.EllipsoidTerrainProvider()});
  viewer.scene.globe.baseColor=C.Color.fromCssColorString('#0a1420');viewer.scene.backgroundColor=C.Color.fromCssColorString('#06080e');viewer.scene.globe.enableLighting=false;viewer.scene.globe.showGroundAtmosphere=false;viewer.scene.fog.enabled=false;viewer.scene.highDynamicRange=false;
  const response=await fetch(new URL('static/chappa-vendor/natural-earth/countries.json',document.baseURI),{credentials:'same-origin'});if(!response.ok)throw new Error('Offline boundaries unavailable.');const data=await response.json();if(disposed||!parent.isConnected){stop();return stop;}
  const lines=viewer.scene.primitives.add(new C.PolylineCollection());let outlines=0;const grid=C.Color.fromCssColorString('#1b4256');for(let lat=-75;lat<=75;lat+=15){const pts=[];for(let lon=-180;lon<=180;lon+=5)pts.push(C.Cartesian3.fromDegrees(lon,lat,2000));lines.add({positions:pts,width:lat===0?1.2:0.8,material:C.Material.fromType('Color',{color:lat===0?C.Color.fromCssColorString('#2a6076'):grid})});}for(let lon=-180;lon<180;lon+=15){const pts=[];for(let lat=-85;lat<=85;lat+=5)pts.push(C.Cartesian3.fromDegrees(lon,lat,2000));lines.add({positions:pts,width:0.8,material:C.Material.fromType('Color',{color:grid})});}
  for(const f of data.features){for(const part of f.polygons||[]){const ring=part[0];if(!ring)continue;let x=0,y=0;const points=[],factor=10**(f.d??data.meta.decimals??3);for(let i=0;i<ring.length;i+=2){x+=ring[i];y+=ring[i+1];if(i%16===0||i===ring.length-2)points.push(C.Cartesian3.fromDegrees(x/factor,y/factor,5000));}if(points.length>2){points.push(points[0]);lines.add({positions:points,width:1,material:C.Material.fromType('Color',{color:C.Color.fromCssColorString('#2d839b')})});outlines++;}}}
  const locations=[];let pins=0;
  for(const {e,j} of evidenceLocations(jobs)){const g=e.geo;
   const point=C.Cartesian3.fromDegrees(g.lon,g.lat,20000);locations.push(point);viewer.entities.add({id:j.id+':'+e.id,position:point,point:{pixelSize:11,color:C.Color.fromCssColorString('#ff1f3d'),outlineColor:C.Color.fromCssColorString('#19d3f2'),outlineWidth:2},label:{text:(e.type==='file'?'Photo metadata':e.type)+' · '+(g.approximate===false?'file claim':'approximate'),font:'500 12px Inter, system-ui, sans-serif',fillColor:C.Color.fromCssColorString('#ece4e6'),showBackground:true,backgroundColor:C.Color.fromCssColorString('#12070be6'),backgroundPadding:new C.Cartesian2(7,5),pixelOffset:new C.Cartesian2(0,-24)}});pins++;}
  const reset=()=>{if(locations.length){const sphere=C.BoundingSphere.fromPoints(locations);viewer.camera.viewBoundingSphere(sphere,new C.HeadingPitchRange(0,-Math.PI/2,Math.max(18000000,sphere.radius*4)));viewer.camera.lookAtTransform(C.Matrix4.IDENTITY);}else viewer.camera.setView({destination:C.Cartesian3.fromDegrees(-20,18,26000000)});viewer.scene.requestRender();};
  for(const [label,kind] of [['Zoom in','in'],['Zoom out','out'],['Reset view','reset']]){const b=text('button',label);b.type='button';if(kind==='reset')b.dataset.mapReset='';else b.dataset.mapZoom=kind;b.onclick=()=>{if(disposed||viewer.isDestroyed())return;if(kind==='reset')reset();else{const amount=Math.max(1000,viewer.camera.positionCartographic.height*.35);if(kind==='in')viewer.camera.zoomIn(amount);else viewer.camera.zoomOut(amount);viewer.scene.requestRender();}};controls.append(b);}
  reset();
  viewer.scene.requestRender();box.dataset.globeReady='true';box.dataset.pinCount=String(pins);box.dataset.outlineCount=String(outlines);
  note.textContent=pins+' evidence-backed map pin'+(pins===1?'':'s')+' · Saved evidence only, not live positions.';
 }catch(error){note.textContent='3D view unavailable: '+error.message+' Results and JSON export remain available. Use Refresh map to retry.';if(viewer&&!viewer.isDestroyed())viewer.destroy();box.remove();controls.remove();}
 return stop;
}
window.AssimilisChappaGlobe=Object.freeze({mount,evidenceLocations});
})();
