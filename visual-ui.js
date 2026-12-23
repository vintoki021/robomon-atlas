window.AtlasPortraits=Object.freeze({hero:m=>m.items.find(r=>window.PHOTOS[r.id])||null,isCutout:()=>false});
/* Local projection of WGS84 points. Only labels move when anchors coincide. */
(()=>{
'use strict';
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
let grainTile;
// The global atlas does not need street vectors. Keep both files inert until
// the first district, including the inlined scripts in the portable edition.
const layers=new Map();
function loadLayer(source){
 if(layers.has(source))return layers.get(source);
 const ready=new Promise(resolve=>{
  const script=document.importNode(source,true);
  const external=script.hasAttribute('src');
  const done=ok=>{
   script.remove();
   if(!ok)layers.delete(source);
   resolve(ok);
  };
  if(external){
   script.onload=()=>done(true);
   script.onerror=()=>done(false);
  }
  document.head.append(script);
  if(!external)done(true);
 });
 layers.set(source,ready);
 return ready;
}
window.mountDistrict=(root,city,api,controls)=>{
 const {esc,icon,symbol,theme,visual,brandLink,unitLink,storyLink,face,sorted}=api;
 const bus=new AbortController(),on=(el,event,fn,opt={})=>el.addEventListener(event,fn,{...opt,signal:bus.signal});
 const el=document.createElement('section');
 el.className='metro';el.setAttribute('aria-label',city.name+'城市地图');root.append(el);
 const layerSources=document.getElementById('district-assets')?.content.querySelectorAll('script')||[];
 const typeOf=p=>({site:'场地附近',district:'片区代表点',city:'城市代表点'})[p.precision]||'精度未知';
 const {makers,entries,events,activities}=controls.registry.get(city);
 const counts={all:makers.length+activities.size,event:activities.size,oem:0,org:0};
 for(const m of makers)counts[m.type]++;
 const peerEntries=[...controls.registry.values()].filter(area=>area.city!==city).flatMap(area=>area.entries);
 // Different machines in the same activity can be addressed independently.
 // Resolve the clicked record without altering the shared registry.
 const recordFor=(o,id)=>o.records?.find(r=>r.id===id);
 const findTarget=id=>entries.find(o=>o.id===id||recordFor(o,id));
 let filter=controls.layer||'all',active=findTarget(controls.target),selectedKey=active?controls.target:null;
 let w=0,h=0,small=false,wide=false,view,fitZoom=1,available,clusters=[],candidates=[],selectedMachine=controls.machine||controls.camera?.machine;
 // Legacy layer=maker included all institutions.
 if(filter==='maker'&&(!counts.org||!counts.oem))filter=counts.oem?'oem':'org';
 if(!entries.some(a=>controls.inLayer(a,filter))||active&&!controls.inLayer(active,filter))filter='all';
 const spanX=111.32*Math.cos(city.lat*Math.PI/180),spanY=111.13;
 const local=p=>({x:(p.lon-city.lon)*spanX,y:(city.lat-p.lat)*spanY});
 const mk=(key,label,name)=>`<button data-urban="${key}" aria-label="${label}" title="${label}">${icon(name,18)}</button>`;
 const ext=(url,text)=>`<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)} ${icon('go',12)}</a>`;
 const eIcon=()=>controls.sign('event');
 const precision=point=>`<span class="precision">${esc(typeOf(point))}</span>`;
 el.innerHTML=`<div class="metro-stage" tabindex="0" aria-label="拖动浏览，滚轮或双指缩放，加减号缩放，方向键平移"><canvas></canvas><div class="metro-marks"></div></div>
 <div class="metro-head"><div><button data-urban="leave">${icon('left',16)} 全球地图</button><span>/</span><button data-urban="lookup">${icon('search',15)} 搜索地图</button></div>
 <h1>${esc(city.name)} <small>${esc(city.en)}</small></h1>
 <nav class="poi-layers" aria-label="地图图层">${controls.tabs(counts,'data-layer')}</nav></div>
 <div class="metro-tool">${mk('fit','显示全城','aim')}${mk('in','放大','plus')}${mk('out','缩小','minus')}</div>
 <div class="metro-ruler"></div>
 <div class="metro-attr"><button data-notes>Natural Earth · GeoNames</button> · ${ext('https://www.openstreetmap.org/copyright','© OpenStreetMap contributors')}</div>
 <aside class="metro-info" hidden></aside>`;
 const $=s=>el.querySelector(s),stage=$('.metro-stage'),cv=$('canvas'),g=cv.getContext('2d'),marks=$('.metro-marks'),panel=$('.metro-info');
 const hideHint=controls.bindHints(stage,on);
 const inLayer=o=>controls.inLayer(o,filter);
 const machines=o=>[...new Map(o.records.map(r=>[r.e.r.id,r.e.r])).values()];
 const activityLabel=o=>o.records.length>1?o.m.name+' · '+machines(o).length+' 款机体':o.e.r.name;
 const entryLabel=o=>o.e?o.e.activityTitle||o.e.title:o.m.name;
 const specialty=m=>m.profile?.focus||visual(m).tag;
 const makerLabel=(m,p)=>{
   if(p.precision==='city')return '城市代表点';
   const count=m.items?.length;
   if(!count)return p.precision==='district'?typeOf(p):m.kind||typeOf(p);
   return [count+' 款机体',p.precision==='site'?'场地':'片区'].join(' · ');
 };
 const glyph=o=>o.e?eIcon():symbol(o.m);
 const drawItems=()=>{
  for(const btn of el.querySelectorAll('[data-layer]'))btn.setAttribute('aria-pressed',String(btn.dataset.layer===filter||filter==='maker'&&['oem','org'].includes(btn.dataset.layer)));
  const rows=entries.filter(inLayer);
  const by=new Map();
  // Group only the identical places in the same city. Nearby cities retain
  // their own route and switch without jumping to a world overview.
  for(const o of [...rows,...peerEntries.filter(inLayer)]){
   const pt=local(o.point);
   if(o.city!==city&&(Math.abs(pt.x)>900||Math.abs(pt.y)>700))continue;
   const k=[o.city.id,o.type,o.point.lat,o.point.lon].join('|');
   if(!by.has(k))by.set(k,[]);
   by.get(k).push(o)
  }
  clusters=[...by.values()].map(group=>{
   const o=group.find(i=>i===active)||group[0],many=group.length>1,peer=o.city!==city;
   let title=o.e?activityLabel(o):o.m.name;
   let subtitle=o.e?(o.point.precision==='city'?'市级 · ':'')+entryLabel(o):makerLabel(o.m,o.point);
   if(many){
     title=group.length+(o.e?(o.point.precision==='site'?' 场同址活动':o.point.precision==='district'?' 场同区活动':' 场市内活动'):' 家机构');
     subtitle=o.point.precision==='site'?o.point.address?.split(' · ')[0]||typeOf(o.point):typeOf(o.point);
     if(!o.e&&o===active){title=o.m.name;subtitle=typeOf(o.point)+' · 另有 '+(group.length-1)+' 家'}
   }
   if(peer)subtitle=o.city.name+' · '+(o.e?o.m.name:subtitle);
   return {o,group,peer,pt:local(o.point),title,subtitle};
  });
  marks.innerHTML=clusters.map(({o,group,peer,title,subtitle},i)=>{
    const details=o.city.name+' · '+group.map(entryLabel).join(' / ')+'\n'+subtitle;
    const label=o===active?(o.e?activityLabel(o):o.m.name):group.length>1?'':peer?o.city.name:title;
    const brand=!o.e&&group.length===1?o.m:null;
    return `<button style="${brand?theme(brand):''}" data-group="${i}" ${peer?'data-city="'+o.city.id+'"':''} class="metro-pin${peer?' metro-peer':''}" data-poi="${o.type}" aria-pressed="${o===active}" aria-label="${esc(details)}" data-hint="${esc(details)}">${controls.pinFace([o.type],esc(label),group.length,brand?symbol(brand):'')}</button>`;
  }).join('');
  clusters.forEach((k,i)=>k.button=marks.children[i]);
  pinScale=0;
 };
 const drawPanel=()=>{
  panel.hidden=!active;el.classList.toggle('has-choice',!!active);
  if(!active){panel.replaceChildren();return}
  const {point:p,e,m}=recordFor(active,selectedKey)||active;
  panel.style.cssText=theme(m);
  const group=clusters.find(c=>c.group.includes(active))?.group||[];
  const nearby=e?group.filter(o=>o!==active):events.filter(o=>o.records.some(r=>r.m===m));
  const sameEvent=e?activities.get(active.activity).filter(o=>o!==active):[];
  const nextEvent=e&&group.length>1?group[(group.indexOf(active)+1)%group.length]:null;
  const switcher=nextEvent?`<button class="metro-next" data-target="${nextEvent.id}" aria-label="下一场，${esc(entryLabel(nextEvent))}">${p.precision==='site'?'同址':p.precision==='district'?'同区':'同城'} ${group.indexOf(active)+1}/${group.length} ${icon('next',13)}</button>`:'';
  const other=nearby.length?`<div class="metro-row-title">${e?(p.precision==='site'?'同址活动':p.precision==='district'?'同区活动':'同城市级活动'):'本城活动'} · ${nearby.length}</div>${nearby.map(o=>`<button class="metro-related" data-target="${o.id}"><small>${esc(activityLabel(o))}　/　${o.e.date}</small><b>${esc(entryLabel(o))} ${icon('next',13)}</b></button>`).join('')}`:'';
  const shared=!e&&group.length>1;
  const choices=[...new Set([...(shared?group:[]),...candidates])].filter(o=>o!==active&&!(e&&group.includes(o)));
  const prompt=shared?({city:'同一城市代表点',district:'同一片区代表点',site:'同一场地标记'})[p.precision]:'附近还有';
  const alternatives=choices.length?`<div class="metro-candidates"><small>${esc(prompt)}</small>${choices.map(o=>`<button data-candidate="${choices.indexOf(o)}">${esc(o.e?activityLabel(o):o.m.name)} ${icon('next',12)}</button>`).join('')}</div>`:'';
  candidates=choices;
  const models=e?machines(active):sorted(m.items||[]);
  // The searched model stays at the top, including on a return from its dossier.
  const priority=r=>r.id===selectedMachine?0:window.RobomonField?.editions?.[r.id]?.maker===r.makerId?1:2;
  models.sort((a,b)=>priority(a)-priority(b));
  const modelRow=r=>{
   const unit=`<a data-key="geo-${r.id}" class="metro-unit" ${selectedMachine===r.id?'aria-current="true"':''} href="${unitLink(r)}">${face(r)}<span><b>${esc(r.name)}</b><small>${esc(api.role(r))}</small></span>${icon('next',16)}</a>`;
   if(!active.records||active.records.length<2)return unit;
   const articles=active.records.filter(({e})=>e.r.id===r.id).map(({e,id})=>`<a data-key="metro-${id.slice(6)}" aria-label="${esc(r.name+' · '+e.title)}" href="${storyLink(e)}">进展 ${icon('next',13)}</a>`);
   return `<div class="metro-story-row">${unit}<span>${articles.join('')}</span></div>`;
  };
  const street='https://www.openstreetmap.org/#map/'+({site:15,district:12,city:10}[p.precision]||10)+'/'+p.lat+'/'+p.lon;
  const english=!e&&m.en&&m.en!==m.name?m.en:'';
  const location=p.precision==='city'?'所在城市':p.kind||m.hq?.kind||'公开地址';
  const meta=e?'事件 · '+e.date:[city.name,specialty(m)||m.kind].filter(Boolean).join(' · ');
  const summary=e?e.detail:m.dossier?.lead||m.profile?.summary||visual(m).copy;
  const otherMakers=!e&&!models.length?makers.filter(o=>o!==active&&!choices.includes(o)):[];
  const heading=e?'参与机型':'机型';
  const headingText=e?e.activityTitle||e.title:m.name;
  panel.setAttribute('aria-label',headingText);
  panel.innerHTML=`<header>${api.backdrop(m)}${glyph(active)}<span><small>${esc(meta)}${switcher}</small><h2>${esc(headingText)}</h2>${english?`<span class="metro-english">${esc(english)}</span>`:''}</span>${mk('clear','关闭详情','close')}</header>
   <div class="metro-scroll">${alternatives}
   ${models.length?`<div class="metro-row-title metro-roster">${heading} · ${models.length}</div>${models.map(modelRow).join('')}`:''}
   ${summary&&(e||!models.length)?`<p class="metro-summary">${esc(summary)}</p>`:''}
   <div class="metro-place">
    ${e?`<div class="metro-precision">${icon('marker',14)}活动地点${precision(p)}</div>`:''}
    <div class="metro-address">${esc(p.address||city.name)}</div>
    ${ext(street,'周边地图')}
   </div>
   ${sameEvent.length?`<div class="metro-row-title">同一活动的其他地点</div>${sameEvent.map(o=>`<button class="metro-related" data-target="${o.id}"><small>${esc(o.m.name)} · ${esc(typeOf(o.point))}</small><b>${esc(o.point.address)} ${icon('next',13)}</b></button>`).join('')}`:''}
   ${other}
   ${otherMakers.length?`<div class="metro-row-title">同城机构 · ${otherMakers.length}</div>${otherMakers.map(o=>`<button class="metro-neighbor" data-target="${o.id}" style="${theme(o.m)}">${glyph(o)}<span><b>${esc(o.m.name)}</b><small>${esc(specialty(o.m)||o.m.kind||typeOf(o.point))}</small></span>${icon('next',14)}</button>`).join('')}`:''}</div>
   <footer class="metro-go">${e?`<a class="metro-link" href="${brandLink(m)}">${esc(m.name)}</a>`:`<span class="metro-where">${icon('marker',15)}${esc(location)} · ${esc(typeOf(p))}</span>`}<a data-key="${e?'story-'+(api.eventKey?.(e)||e.r.id+'-'+e.i):'firm-'+m.id}" href="${e?storyLink(e):brandLink(m)}">${e?'事件详情':'厂商档案'} ${icon('right',16)}</a></footer>`
 };
 // The offline source is a regional map, not a street survey. Keep the
 // visible extent wide enough to give its generalized lines context.
 const maxZoom=()=>small?29:49;
 const layerViews={...controls.camera?.layers};
 const camera=()=>({city:city.id,lat:city.lat-view.cy/spanY,lon:city.lon+view.cx/spanX,z:view.z,machine:selectedMachine,layers:layerViews});
 function layout(mode){
  const right=active&&(!small||wide)?panel.offsetWidth+(wide?10:30):0;
  const bottom=wide?26:active&&small?panel.offsetHeight+34:43;
  available={left:0,right:w-right,top:wide?70:small?136:150,bottom:h-bottom};
  const sw=available.right,sh=Math.max(90,available.bottom-available.top);
  const items=clusters.filter(v=>!v.peer).map(v=>v.pt),xs=items.map(v=>v.x),ys=items.map(v=>v.y);
  const minX=Math.min(...xs),maxX=Math.max(...xs),minY=Math.min(...ys),maxY=Math.max(...ys);
  fitZoom=Math.max(1,Math.min((sw*(small?.67:.71))/Math.max(10,maxX-minX),(sh*.67)/Math.max(8,maxY-minY),items.length===1?(small?15:28):small?24:46));
  // On a portrait screen the detail sheet uses half the map. Frame the
  // city on first selection instead of cropping neighbours under the tabs.
  const frameCity=mode==='locate'&&small&&!wide&&fitZoom>=6;
  if(mode==='fit'||frameCity||!view)view={cx:(minX+maxX)*.5,cy:(minY+maxY)*.5,z:fitZoom};
  if(mode==='locate'&&active&&!frameCity){
   const p=local(active.point);
   view.cx=p.x;view.cy=p.y;
   // A dense campus can put two organizations just a few pixels apart.
   // Zoom toward the selected anchor, retaining the regional zoom ceiling.
   const gaps=clusters.map(c=>Math.hypot(c.pt.x-p.x,c.pt.y-p.y)).filter(d=>d>0);
   view.z=Math.max(view.z,small?13:24,15/Math.min(...gaps));
  }
  view.z=clamp(view.z,minZoom(),maxZoom());
  bound();
 }
 const project=p=>({x:(p.x-view.cx)*view.z+available.right/2,y:(p.y-view.cy)*view.z+(available.top+available.bottom)/2});
 const paths={};
 let placeNames=[];
 function projectLayers(){
  const map=window.URBAN_BASE?.[city.id]||{};
  for(const code of ['l','u','w','r','d','t']){
   const path=new Path2D();
   for(const line of map[code]||[]){
    for(let i=0;i<line.length;i+=2){
     const x=(line[i]/1e4-city.lon)*spanX,y=(city.lat-line[i+1]/1e4)*spanY;
     if(!i)path.moveTo(x,y);else path.lineTo(x,y)
    }
   }
   paths[code]=path
  }
  placeNames=[...(map.n||[]),...(window.URBAN_LABELS?.[city.id]||[])].map(([x,y,name,type])=>({
   pt:local({lon:x/1e4,lat:y/1e4}),name,type
  }));
 }
 projectLayers();
 // The source orthophoto and height tint are plate carrée like the world view.
 // Bake their local projection once. All shorelines, urban areas and transport
 // routes come from the local vectors, never from a fabricated street grid.
 const reach=1.5*spanY,base=document.createElement('canvas');
 base.width=base.height=1536;
 const baseCtx=base.getContext('2d'),density=base.width/(2*reach);
 let earth,height;
 function tileEarth(ctx,img,x,y,z){
  if(!img?.naturalWidth)return;
  const kmX=img.naturalWidth/(360*spanX),kmY=img.naturalHeight/(180*spanY);
  const sx=(city.lon+180)/360*img.naturalWidth,sy=(90-city.lat)/180*img.naturalHeight;
  const u=ctx===baseCtx?reach:Math.max(w,h)/z+120;
  ctx.drawImage(img,sx-u*kmX,sy-u*kmY,2*u*kmX,2*u*kmY,x-u*z,y-u*z,2*u*z,2*u*z)
 }
 function ground(){
  const ctx=baseCtx;
  ctx.save();
  ctx.fillStyle='#061836';ctx.fillRect(0,0,base.width,base.height);

  ctx.translate(base.width/2,base.height/2);ctx.scale(density,density);
  const fill=(k,c)=>{ctx.fillStyle=c;ctx.fill(paths[k],'evenodd')};
  const stroke=(k,c,km)=>{ctx.strokeStyle=c;ctx.lineWidth=km;ctx.stroke(paths[k])};
  ctx.lineJoin=ctx.lineCap='round';

  stroke('l','#17517740',9);stroke('l','#23718c55',4);stroke('l','#4994a577',1.5);
  ctx.save();ctx.clip(paths.l,'evenodd');
  fill('l','#235044');
  ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="high";
  ctx.filter="blur(6px)";ctx.globalAlpha=.6;tileEarth(ctx,earth,0,0,1);
  ctx.globalCompositeOperation='screen';ctx.globalAlpha=.33;tileEarth(ctx,height,0,0,1);
  ctx.filter='none';ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1;
  // Broad, soft pigment bleeds at the edges of the built-up areas.
  stroke('u','#b7ac7e0a',7);stroke('u','#c4bc8b0a',3);
  fill('u','#839c9270');stroke('u','#bdc7ad20',.7);
  stroke('d','#efcf8a23',1.25);stroke('d','#fff0b233',.41);
  fill('w','#0a2745');stroke('w','#488ea260',.8);
  ctx.restore();
  stroke('l','#93d7db9c',.28);
  ctx.restore();
  // Feather the extract onto the same satellite imagery at low zoom.
  ctx.save();ctx.globalCompositeOperation='destination-in';
  for(const v of [[base.width,0],[0,base.height]]){
   const edge=ctx.createLinearGradient(0,0,...v);
   edge.addColorStop(0,'transparent');edge.addColorStop(.05,'#000');
   edge.addColorStop(.95,'#000');edge.addColorStop(1,'transparent');
   ctx.fillStyle=edge;ctx.fillRect(0,0,base.width,base.height)
  }
  ctx.restore()
 }
 ground();
 // Reuse the same decoded assets in the local preview and the single-file build.
 controls.textures.then(images=>{
  if(bus.signal.aborted)return;
  ({earth,height}=images);ground();paint()
 });
 // A seamless, map-anchored print grain gives the global image texture at
 // district scale. It encodes no estimated heights, streets or buildings.
 function printGrain(){
  if(grainTile)return g.createPattern(grainTile,'repeat');
  const tile=document.createElement('canvas'),side=768;
  tile.width=tile.height=side;
  const ctx=tile.getContext('2d'),pixels=ctx.createImageData(side,side),data=pixels.data;
  let seed=34097;
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223|0)>>>0)/4294967296-.5;
  const pigment=new Float32Array(side*side);
  for(const [n,weight] of [[6,50],[16,45],[48,27],[96,21],[256,29],[384,28]]){
   const grain=Float32Array.from({length:n*n},random);
   for(let y=0;y<side;y++){
    const v=y*n/side,j=Math.floor(v),fy=v-j,row=j*n,next=(j+1)%n*n;
    for(let x=0;x<side;x++){
     const u=x*n/side,i=Math.floor(u),fx=u-i,k=(i+1)%n;
     pigment[y*side+x]+=weight*((grain[row+i]*(1-fx)+grain[row+k]*fx)*(1-fy)+(grain[next+i]*(1-fx)+grain[next+k]*fx)*fy)
    }
   }
  }
  for(let i=0;i<pigment.length;i++){
   const ink=pigment[i]+random()*50,at=i*4;
   data[at]=ink>0?207:5;data[at+1]=ink>0?211:14;data[at+2]=ink>0?178:23;
   data[at+3]=Math.abs(ink)*(ink>0?1.12:2.8)
  }
  ctx.putImageData(pixels,0,0);grainTile=tile;
  return g.createPattern(tile,'repeat')
 }
 const grain=printGrain();
 function geography(){
  const origin=project({x:0,y:0}),z=view.z,extent=reach*z;
  g.fillStyle='#081d35';g.fillRect(0,0,w,h);
  if(Math.max(origin.x,w-origin.x,origin.y,h-origin.y)>.9*extent){
   g.globalAlpha=.7;tileEarth(g,earth,origin.x,origin.y,z);g.globalAlpha=1
  }
  g.drawImage(base,origin.x-extent,origin.y-extent,2*extent,2*extent);
  g.save();g.translate(origin.x,origin.y);g.scale(z,z);
  g.lineJoin=g.lineCap='round';
  const fill=(k,color)=>{g.fillStyle=color;g.fill(paths[k],'evenodd')};
  const stroke=(k,color,width)=>{g.lineWidth=width/z;g.strokeStyle=color;g.stroke(paths[k])};
  // Restore vector edges at scales finer than the raster.
  const width=clamp(.78+z/55,.8,1.45);
  g.beginPath();g.rect(-reach+1,-reach+1,2*reach-2,2*reach-2);g.clip();
  fill('w','#0b2b4b');stroke('w','#68c4ce83',1.35);
  stroke('l','#c6f4f2b0',1.3);
  stroke('r','#429dbf61',9*width);stroke('r','#88c9d6ad',5.9*width);stroke('r','#0c3858',4.4*width);
  g.restore();
  // Two frequencies stay registered to local distances while moving.
  for(const [pitch,alpha] of [[.063,.35],[.011,.25]]){
   const s=pitch*z;
   grain.setTransform(new DOMMatrix([s,0,0,s,origin.x,origin.y]));
   g.globalAlpha=alpha;g.fillStyle=grain;g.fillRect(0,0,w,h)
  }
  g.globalAlpha=1;
  g.save();g.translate(origin.x,origin.y);g.scale(z,z);
  g.lineJoin=g.lineCap='round';
  stroke('t','#10252baa',2*width);stroke('t','#a8bec5ca',1.1*width);
  stroke('d','#fcd69730',5*width);stroke('d','#1a2525c0',2.75*width);stroke('d','#ffe1ade0',1.25*width);
  g.restore();
  const fade=g.createRadialGradient(w*.52,h*.35,h*.15,w*.52,h*.35,Math.max(w*.65,h*.8));
  fade.addColorStop(0,'#06132c36');fade.addColorStop(.65,'#0513274c');fade.addColorStop(1,'#020d20c8');
  g.fillStyle=fade;g.fillRect(0,0,w,h);
  const interval=[.25,.5,1,2,5,10,20,50,100].find(n=>n*z>=65)||100,step=interval*z;
  g.beginPath();g.lineWidth=.65;g.strokeStyle='#a4d5e524';
  for(let x=origin.x%step;x<w;x+=step){g.moveTo(x,0);g.lineTo(x,h)}
  for(let y=origin.y%step;y<h;y+=step){g.moveTo(0,y);g.lineTo(w,y)}
  g.stroke();
  const ruler=$('.metro-ruler');ruler.textContent=interval>=1?interval+' km':interval*1000+' m';ruler.style.width=step+'px';
 }
 const overlaps=(a,b,pad=5)=>a.left<b.right+pad&&a.right>b.left-pad&&a.top<b.bottom+pad&&a.bottom>b.top-pad;
 function paintNames(boxes){
  const printed=new Set();
  g.save();g.textAlign='center';g.textBaseline='middle';
  for(const {pt,name,type} of placeNames){
    if(printed.has(name)||view.z<7&&type==='d')continue;
    const p=project(pt);
    if(p.x<20||p.x>available.right-20||p.y<28||p.y>available.bottom)continue;
    const sign=type==='d',water=type==='r';
    g.font=sign?'bold 10px monospace':(small?'11px':'13px')+' "Microsoft YaHei",sans-serif';
    const half=g.measureText(name).width/2+(sign?5:6);
    const q={left:p.x-half,right:p.x+half,top:p.y-10,bottom:p.y+10};
    if(q.left<5||q.right>available.right-5||boxes.some(b=>overlaps(q,b,small?8:18)))continue;
    boxes.push(q);printed.add(name);
    if(sign){
      g.fillStyle='#152535ec';g.strokeStyle='#e1bc7d8f';g.lineWidth=1;
      g.fillRect(q.left,q.top+2,half*2,16);g.strokeRect(q.left,q.top+2,half*2,16);
      g.fillStyle='#ffe2aebf';
    }else{
      g.strokeStyle='#04162573';g.lineWidth=3;g.strokeText(name,p.x,p.y);
      g.fillStyle=water?'#98e6f9e0':'#cee4efbd';
    }
    g.fillText(name,p.x,p.y)
  }
  g.restore()
 }
 // Keep each pair in its original geographic order on its dominant
 // axis. Sharing the missing clearance continuously avoids the old
 // 48px jumps between slots. The selected site is a fixed anchor.
 let pinScale=0;
 function placePins(occluders){
   if(pinScale===view.z)return;
   pinScale=view.z;
   const priority=clusters.slice().sort((a,b)=>(b.o===active)-(a.o===active)||a.peer-b.peer);
   const gap=small?46:50;
   const areas=priority.map(c=>({
     x:c.pt.x*view.z,y:c.pt.y*view.z,hw:small?21:24,hh:c.o===active?27:23,
     fixed:c.o===active,peer:c.peer
   }));
   const pairs=[];
   for(let i=0;i<areas.length;i++)for(let j=i+1;j<areas.length;j++){
     const a=areas[i],b=areas[j],axis=Math.abs(a.x-b.x)>=Math.abs(a.y-b.y)?'x':'y';
     const share=a.fixed||!a.peer&&b.peer?0:.5;
     pairs.push({a,b,axis,share,dir:a[axis]<=b[axis]?1:-1});
   }
   for(let pass=0;pass<24;pass++){
     let max=0;
     for(const {a,b,axis,share,dir} of pairs){
       const need=gap-(b[axis]-a[axis])*dir;
       if(need<=0)continue;
       max=Math.max(max,need);
       a[axis]-=dir*need*share;
       b[axis]+=dir*need*(1-share);
     }
     if(max<.2)break;
   }
   const origin=project({x:0,y:0});
   for(const [i,c] of priority.entries()){
     const a=areas[i];
     c.dx=a.x-c.pt.x*view.z;c.dy=a.y-c.pt.y*view.z;
     a.screen={x:origin.x+a.x,y:origin.y+a.y,w:available.right,h:available.bottom+17,controls:occluders};
     if(!c.size||c.size.width!==w)c.button.hidden=false;
   }
   for(const [i,c] of priority.entries()){
     if(!c.size||c.size.width!==w)c.size={width:w,label:controls.captionSize(c.button)};
     areas[i].size=c.size.label
   }
   if(small&&!wide)areas.push({x:w/2-origin.x,y:-origin.y+60,hw:w/2,hh:61});
   priority.forEach((c,i)=>c.caption=controls.placeCaption(c.button,areas[i],areas));
 }
 function paint(){
  if(!view)return;
  hideHint();geography();
  const boxes=[$('.metro-head'),$('.metro-tool')].map(n=>({left:n.offsetLeft-4,right:n.offsetLeft+n.offsetWidth+4,top:n.offsetTop-3,bottom:n.offsetTop+n.offsetHeight+3}));
  placePins(boxes);
  for(const c of clusters){
    const p=c.p=project(c.pt),b=c.button;
    const x=Math.round(p.x+c.dx),y=Math.round(p.y+c.dy);
    const top=small&&!wide?available.top-13:0;
    const visible=x>=-22&&x<=available.right+22&&y>=top-22&&y<=available.bottom+20;
    b.hidden=!visible;
    if(!visible)continue;
    b.tabIndex=x<0||x>available.right||y<top||y>available.bottom?-1:0;
    b.style.pointerEvents=y<top?'none':'';
    b.style.opacity=small&&!wide?clamp((y-top+4)/25,0,1):'';
    b.style.transform=`translate3d(${x-22}px,${y-22}px,0)`;
    boxes.push({left:x-22,right:x+22,top:y-22,bottom:y+22});
    controls.addCaption(boxes,c.caption,x,y);
    if(Math.hypot(c.dx,c.dy)<19)continue;
    const ink=c.o.e?'#ffcf53':c.o.type==='org'?'#cbb7ff':'#78ebff';
    g.beginPath();g.moveTo(p.x,p.y);g.lineTo(x,y);
    g.strokeStyle='#041627c9';g.lineWidth=3;g.stroke();
    g.strokeStyle=ink;g.lineWidth=1.4;g.stroke();
    g.fillStyle=ink;g.beginPath();g.arc(p.x,p.y,3,0,Math.PI*2);g.fill();
  }
  paintNames(boxes);
  $('[data-urban=in]').disabled=view.z>=maxZoom()-.001;
  $('[data-urban=out]').disabled=view.z<=minZoom()+.001;
  scheduleSave();
 }
 let saveTimer;
 function save(){
   clearTimeout(saveTimer);
   if(!bus.signal.aborted&&view)controls.saveCamera(camera());
 }
 function scheduleSave(){
   clearTimeout(saveTimer);saveTimer=setTimeout(save,200);
 }
 function measure(mode='keep'){
  cancelWheel();
  const width=root.clientWidth,height=root.clientHeight;
  if(!width||!height)return;
  if(width!==w||height!==h){
   if(w&&mode==='keep'&&(width<780)!==small)mode=active?'locate':'fit';
   pinScale=0;
   w=width;h=height;small=w<780;wide=matchMedia('(max-height:475px) and (orientation:landscape)').matches;const d=Math.min(devicePixelRatio,2);
   cv.width=Math.round(w*d);cv.height=Math.round(h*d);g.setTransform(d,0,0,d,0,0);
  }
  layout(mode);paint()
 }
 function refresh(mode='keep',sync=true){
  drawItems();drawPanel();measure(mode);
  if(sync){controls.change(selectedKey,filter);save()}
 }
 function select(o,id=o?.id,near=[]){
  if(o&&o.city!==city){
   const next={city:o.city.id,lat:o.point.lat,lon:o.point.lon,z:view.z};
   controls.switchCity(o.city,id,filter,next);return;
  }
  if(o&&!inLayer(o))filter='all';
  candidates=near;active=o;selectedKey=id;selectedMachine=null;
  refresh(active?'locate':small&&!wide?'fit':'keep');
  if(!el.contains(document.activeElement))(active?panel.querySelector('button[data-urban=clear]'):stage).focus({preventScroll:true});
 }
 function switchLayer(layer){
  if(layer===filter)return;
  cancelWheel();
  layerViews[filter]={...view};
  filter=layer;
  if(!active||!inLayer(active)){
    active=null;selectedKey=null;selectedMachine=null;
    if(layerViews[filter])view={...layerViews[filter]};
  }
  candidates=[];
  drawItems();drawPanel();layout('keep');
  // Preserve the focus if any requested local point is visible, otherwise
  // reveal the requested layer instead of presenting an empty viewport.
  const visible=clusters.some(c=>{
    if(c.peer)return false;
    const p=project(c.pt);
    return p.x>=0&&p.y>=0&&p.x<=available.right&&p.y<=available.bottom
  });
  if(!visible)layout('fit');
  paint();controls.change(selectedKey,filter);save();
 }
 // Stop before the edges of the offline district tile fill the viewport.
 // Leaving the city is an explicit navigation action, even at minimum zoom.
 const minZoom=()=>Math.min(fitZoom,Math.max(2.5,Math.max(available.right,h)/(2*(reach-40))));
 const pivotAt=(x,y)=>({
   x:view.cx+(x-available.right/2)/view.z,
   y:view.cy+(y-(available.top+available.bottom)/2)/view.z
 });
 function focusZoom(z,{x,y,point}){
   view.cx=point.x-(x-available.right/2)/z;
   view.cy=point.y-(y-(available.top+available.bottom)/2)/z;
   view.z=z;bound();paint()
 }
 const cancelWheel=controls.bindWheel(stage,on,{
   getScale:()=>view.z,range:()=>[minZoom(),maxZoom()],anchor:pivotAt,render:focusZoom,
   interrupt:hideHint,settled:save
 });
 function zoom(amount,x,y){
   cancelWheel();
   const z=clamp(view.z*amount,minZoom(),maxZoom());
   if(z!==view.z)focusZoom(z,{x,y,point:pivotAt(x,y)})
 }
 function bound(){
   const mid=(available.top+available.bottom)/2;
   const limit=half=>clamp(reach-2-half/view.z,10,95);
   const dx=limit(available.right/2),dy=limit(Math.max(mid,available.bottom-mid));
   view.cx=clamp(view.cx,-dx,dx);view.cy=clamp(view.cy,-dy,dy)
 }
 const midZoom=f=>zoom(f,available.right/2,(available.top+available.bottom)/2);
 const boxPoint=e=>{const b=stage.getBoundingClientRect();return {x:e.clientX-b.left,y:e.clientY-b.top}};
 const touches=new Map();
 let dragging=false,last;
 function center(){
   const [p,q]=touches.values();if(!p||!q)return p;
   return {x:(p.x+q.x)/2,y:(p.y+q.y)/2,d:Math.max(6,Math.hypot(p.x-q.x,p.y-q.y))}
 }
 on(stage,'pointerdown',e=>{if(e.button)return;cancelWheel();touches.set(e.pointerId,boxPoint(e));last=center();dragging=false});
 on(stage,'pointermove',e=>{
   if(!touches.has(e.pointerId)||!last)return;
   touches.set(e.pointerId,boxPoint(e));const p=center();
   if(!dragging&&!p.d&&Math.hypot(last.x-p.x,last.y-p.y)<5)return;
   dragging=true;stage.setPointerCapture(e.pointerId);
   view.cx+=(last.x-p.x)/view.z;view.cy+=(last.y-p.y)/view.z;bound();
   if(p.d&&last.d)zoom(p.d/last.d,p.x,p.y);else paint();
   last=p
 });
 for(const type of ['pointerup','pointercancel','lostpointercapture'])on(stage,type,e=>{if(type==='lostpointercapture'&&e.target!==stage)return;touches.delete(e.pointerId);last=center()});
 function pick(c){
   const near=clusters.filter(k=>k!==c&&Math.hypot(k.p.x-c.p.x,k.p.y-c.p.y)<17).flatMap(k=>k.group);
   select(c.o,c.o===active?selectedKey:c.o.id,near)
 }
 on(el,'click',e=>{
   if(dragging&&stage.contains(e.target)&&e.detail){dragging=false;return}
   const b=e.target.closest('button');
   if(!b){
    if(stage.contains(e.target)){
    const p=boxPoint(e);
    // Distances must be compared in CSS pixels, independent of canvas DPR.
    // Keep nearby candidates directly reachable for imprecise touch input.
    const hits=clusters.filter(c=>!c.button.hidden).map(c=>({c,d:Math.hypot(c.p.x-p.x,c.p.y-p.y)})).filter(hit=>hit.d<17).sort((a,b)=>a.d-b.d);
    if(hits.length){
     const [{c}]=hits;
     pick(c)
    }else if(active)select(null)
    }
    return
   }
   const {group,target,urban,layer,candidate}=b.dataset;
   if(group!=null)pick(clusters[+group]);
   else if(candidate!=null)select(candidates[+candidate]);
   else if(target){
     select(findTarget(target),target);
     if(b.classList.contains('metro-next'))$('.metro-next')?.focus({preventScroll:true})
   }
   else if(layer)switchLayer(layer);
   else if(urban==='clear')select(null);
   else if(urban==='leave')controls.leave();
   else if(urban==='lookup'){cancelWheel();controls.lookup()}
   else if(urban==='fit'){active=null;selectedKey=null;selectedMachine=null;candidates=[];refresh('fit')}
   else if(urban==='in'||urban==='out')midZoom(urban==='in'?1.5:1/1.5)
 });
 on(el,'keydown',e=>{
  if(e.key==='Escape'){e.preventDefault();e.stopPropagation();if(active)select(null);else controls.leave();return}
  if(!stage.contains(e.target))return;
  if(['=','+','-'].includes(e.key)){midZoom(e.key==='-'?1/1.5:1.5);e.preventDefault();return}
  const dir={ArrowUp:[0,-55],ArrowDown:[0,55],ArrowLeft:[-55,0],ArrowRight:[55,0]}[e.key];
  if(dir){e.preventDefault();cancelWheel();view.cx+=dir[0]/view.z;view.cy+=dir[1]/view.z;bound();paint()}
 });
 const restored=controls.camera?.city===city.id?controls.camera:null;
 if(restored){
  const position=local(restored);
  view={cx:position.x,cy:position.y,z:restored.z}
 }
 refresh(restored?'keep':active?'locate':'fit',false);
 // Keep controls, location labels and history live during loading. Redraw
 // only the background of the current city, without resetting the camera.
 async function requestLayers(){
  const results=await Promise.all(Array.from(layerSources,loadLayer));
  if(bus.signal.aborted)return;
  projectLayers();ground();paint();
  if(results.includes(false)){
   const retry=document.createElement('button');
   retry.textContent='底图未完整加载，重试';
   on(retry,'click',()=>{retry.remove();requestLayers()});
   $('.metro-attr').prepend(retry);
  }
 }
 if(!window.URBAN_BASE||!window.URBAN_LABELS)requestLayers();
 const ro=new ResizeObserver(()=>measure());ro.observe(el);
 if(restored&&api.panelScroll&&active)$('.metro-scroll').scrollTop=api.panelScroll;
 on(document,'click',e=>{if(e.target.closest('a'))save()},{capture:true});
 on(window,'pagehide',save);
 return ()=>{cancelWheel();clearTimeout(saveTimer);ro.disconnect();bus.abort();el.remove()}
};
})();

;
/* Category badges are shared by the world and district maps. */
(()=>{
'use strict';
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),wrap=n=>((n+180)%360+360)%360-180;
// Share the directory's manufacturer definition. A mapped lab or component
// supplier is still searchable, but must not acquire a factory badge.
const layers={oem:'主机厂',org:'其他机构',event:'事件'};
const categories=Object.keys(layers);
const inLayer=(o,layer)=>layer==='all'||o.type===layer||o.kind===layer;
const symbols={
 oem:'<rect x="2" y="2" width="28" height="28" rx="6"/><path fill-rule="evenodd" d="M6 24V14l6-4v5l6-4v5h2l1-9h3l1 17H6Zm3-6v3h3v-3zm5 0v3h3v-3zm5 0v3h3v-3z"/>',
 org:'<path d="m16 1 13 7.5v15L16 31 3 23.5v-15Z"/><path d="m6 13 10-6 10 6v1H6zm2 2h3v6H8zm6.5 0h3v6h-3zm6.5 0h3v6h-3zM6 22h20v2H6z"/>',
 event:'<circle cx="16" cy="16" r="14.5"/><path d="M10 7h2.5v1.2C17 5 19 12 25 8v10c-6 4-8-3-12.5.2V25H10z"/>'
};
const sign=type=>`<svg class="poi poi-${type}" aria-hidden="true" viewBox="0 0 32 32">${symbols[type]}</svg>`;
const tabs=(counts,key)=>['all',...categories].filter(k=>counts[k]).map(k=>
 `<button ${key}="${k}">${k==='all'?'全部':sign(k)+layers[k]}${counts[k]===true?'':`<b>${counts[k]}</b>`}</button>`).join('');
// A single organization gets its own atlas crest. A group never borrows
// one member's identity. Small chips retain the category even on a crest.
function pinFace(types,name,count=1,crest='',note=''){
 const main=types[0],extra=crest?types:types.slice(1);
 const core=crest||`<span class="${main==='event'?'poi-medal':'sigil'}">${sign(main)}</span>`;
 const chips=extra.length?`<span class="poi-chips">${extra.map(sign).join('')}</span>`:'';
 return `<span class="poi-icons">${core}${chips}${count>1?`<b>${count}</b>`:''}</span>${name?`<span class="poi-name"><strong>${name}</strong>${note?`<small>${note}</small>`:''}</span>`:''}`
}
// Read dimensions together before writing offsets. Reuse the previous
// side while it still fits, including during a series of wheel events.
function captionSize(b){
 const label=b.querySelector('.poi-name');
 if(!label)return null;
 const strong=label.querySelector('strong');
 return {label,hw:label.offsetWidth/2,hh:label.offsetHeight/2,
   brief:label.querySelector('small')?.offsetHeight?{hw:strong.offsetWidth/2+10,hh:strong.offsetHeight/2+6}:null};
}
function underControls(controls,x,y,hw,hh){
 return controls?.some(r=>x-hw<r.right+5&&x+hw>r.left-5&&y-hh<r.bottom+5&&y+hh>r.top-5)
}
function placeCaption(b,anchor,occupied,period=Infinity){
 if(!anchor.size)return null;
 const {label,brief}=anchor.size;
 const choices=b.classList.contains('am-pin')?['right','left','below','above']:['below','above','right','left'];
 const last=label.dataset.side;
 if(last)choices.unshift(last);
 for(const size of brief?[anchor.size,brief]:[anchor.size]){
   const {hw,hh}=size,dx=anchor.hw+hw+4,dy=anchor.hh+hh+3;
   const sides={right:[dx,0],left:[-dx,0],below:[0,dy],above:[0,-dy]};
   for(const side of choices){
     const [x,y]=sides[side],q={x:anchor.x+x,y:anchor.y+y,hw,hh};
     const s=anchor.screen;
     if(s&&s.x>=0&&s.x<=s.w&&s.y>=0&&s.y<=s.h&&(s.x+x-hw<5||s.x+x+hw>s.w-5||s.y+y-hh<4||s.y+y+hh>s.h-4||underControls(s.controls,s.x+x,s.y+y,hw,hh)))continue;
     if(occupied.some(o=>{
       if(o===anchor||Math.abs(o.y-q.y)>=hh+o.hh+3)return false;
       const d=Math.abs(o.x-q.x);
       return Math.min(d,period-d)<hw+o.hw+4
     }))continue;
     label.style.left='calc(50% + '+x+'px)';
     label.style.top='calc(50% + '+y+'px)';label.dataset.side=side;
     label.classList.toggle('brief',size===brief);
     b.classList.remove('compact');
     occupied.push(q);return {dx:x,dy:y,half:hw,hh}
   }
 }
 b.classList.add('compact');return null
}
function addCaption(boxes,pos,x,y){
 if(pos)boxes.push({left:x+pos.dx-pos.half,right:x+pos.dx+pos.half,top:y+pos.dy-pos.hh,bottom:y+pos.dy+pos.hh});
}
// Tooltips are detached from moving buttons so they never affect picking,
// layout or tab order. A touch goes straight to the same detail as a click.
function bindHints(stage,on){
 const hint=document.createElement('div');
 hint.className='poi-hint';hint.hidden=true;hint.setAttribute('aria-hidden','true');stage.append(hint);
 const hide=()=>{hint.hidden=true};
 function show(e){
   const b=e.target.closest('[data-hint]');
   if(stage.classList.contains('scaling')||!b||e.buttons||e.pointerType==='touch'||e.type==='focusin'&&!b.matches(':focus-visible'))return;
   hint.textContent=b.dataset.hint;hint.hidden=false;
   const a=b.getBoundingClientRect(),r=stage.getBoundingClientRect();
   const x=a.left-r.left+a.width/2,y=a.top-r.top;
   hint.style.left=clamp(x-hint.offsetWidth/2,6,r.width-hint.offsetWidth-6)+'px';
   hint.style.top=(y>hint.offsetHeight+12?y-hint.offsetHeight-7:y+a.height+7)+'px';
 }
 for(const k of ['pointerover','focusin'])on(stage,k,show);
 for(const k of ['pointerout','pointerdown','focusout','wheel'])on(stage,k,hide,{passive:true});
 return hide
}
// Accumulate input in log space. Pixel wheel bursts, line wheels and
// touchpads share a target, with at most one camera update per frame.
function bindWheel(stage,on,{getScale,range,anchor,render,interrupt,settled}){
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 let frame=0,goal=0,last=0,received=0,pivot=null;
 function cancel(){
   if(frame)cancelAnimationFrame(frame);
   frame=0;pivot=null;stage.classList.remove('scaling');
 }
 function step(now){
   const z=getScale(),distance=Math.log(goal/z);
   const done=reduced.matches||now-received>=140||Math.abs(distance)<.0015;
   const alpha=1-Math.exp(-clamp(now-last,6,50)/36);
   const next=done?goal:z*Math.exp(distance*alpha);
   last=now;
   if(next!==z)render(next,pivot);
   frame=done?0:requestAnimationFrame(step);
   if(done){stage.classList.remove('scaling');settled()}
 }
 on(stage,'wheel',e=>{
   if(e.metaKey||!e.deltaY)return;
   e.preventDefault();
   const mode=e.deltaMode;
   const pixels=e.deltaY*(mode===1?36:mode===2?360:1);
   const [lo,hi]=range(),z=getScale();
   const next=clamp((frame?goal:z)*Math.exp(-pixels*.00125),lo,hi);
   if(next===(frame?goal:z))return;
   interrupt();
   const r=stage.getBoundingClientRect(),x=e.clientX-r.left,y=e.clientY-r.top;
   // Retain the geographic target across a reversal even if the camera
   // temporarily hits a latitude or district boundary.
   if(!pivot||Math.abs(pivot.x-x)>1||Math.abs(pivot.y-y)>1)
     pivot={x,y,point:anchor(x,y)};
   goal=next;received=performance.now();
   if(!frame){
     stage.classList.add('scaling');
     last=received-12;frame=requestAnimationFrame(step);
   }
 },{passive:false});
 return cancel
}
const size=4096;
let atlas, districtSources;
function baseMap(){
 if(atlas)return atlas;
 const load=async src=>{const im=new Image();im.src=src;await im.decode();return im};
 atlas=Promise.allSettled([load('assets/earth.jpg'),load('assets/world.svg'),load('assets/terrain.png')]).then(([photo,shape,height])=>{
   districtSources={earth:photo.value,height:height.value};
   const c=document.createElement('canvas');c.width=size;c.height=size/2;
   const g=c.getContext('2d');
   g.fillStyle='#0b253c';g.fillRect(0,0,size,size/2);
   const layer=(im,op,alpha)=>{if(!im.value)return;g.globalAlpha=alpha;g.globalCompositeOperation=op;g.drawImage(im.value,0,0,size,size/2)};
   layer(shape,'source-over',1);
   layer(photo,shape.value?'overlay':'source-over',shape.value ? .67:.95);
   layer(photo,'source-over',shape.value ? .37:0);
   layer(height,'screen',.16);
   return c
 });
 return atlas
}
let portraitTexture;
const mercator=lat=>180/Math.PI*Math.asinh(Math.tan(clamp(lat,-85.05112878,85.05112878)*Math.PI/180));
function portraitBase(base){
 if(portraitTexture)return portraitTexture;
 const n=2560;
 portraitTexture=document.createElement('canvas');
 portraitTexture.width=portraitTexture.height=n;
 const g=portraitTexture.getContext('2d');
 const sourceY=y=>(.5-Math.atan(Math.sinh((.5-y/n)*Math.PI*2))/Math.PI)*base.height;
 for(let y=0;y<n;y++){
   const top=sourceY(y);
   g.drawImage(base,0,top,base.width,sourceY(y+1)-top,0,y,n,1)
 }
 return portraitTexture;
}
const labels=[
 ['太 平 洋',-165,-4,1],['印 度 洋',79,-14,1],['大 西 洋',-35,4,1],
 ['亚 洲',89,53],['北 美 洲',-97,57],['南 美 洲',-58,-14],['非 洲',21,7],['欧 洲',25,51],['大 洋 洲',135,-25],
 ['加利福尼亚州',-118.7,35.2,2],['俄勒冈州',-120.5,44,2],['内华达州',-116,39.6,2],['太 平 洋',-130,39,2],
 ['马萨诸塞州',-72.3,42.27,2],['大 西 洋',-67,40.2,2],['浙江省',120.2,28.4,2],['江苏省',119.8,33.3,2],['东 海',125,29,2]
];
// One activity can include multiple machines and be held in several cities.
// Keep all source-event keys on the location so every deep link stays valid.
function buildRegistry(city,api){
 const makers=city.makers.map(m=>{
   const site=m.site;
   const located=site&&(!site.cityId||site.cityId===city.id)&&Number.isFinite(site.lat)&&Number.isFinite(site.lon)&&Math.abs(site.lat)<=90&&Math.abs(site.lon)<=180;
   // A city reference is evidence of presence, not a headquarters address.
   const point=located?site:{lat:city.lat,lon:city.lon,precision:'city',address:city.name+' · 仅定位至城市',kind:m.hq?.kind||'机构所在城市'};
   return {id:'maker='+m.id,city,m,kind:'maker',type:window.AtlasResearch.isManufacturer(m)?'oem':'org',point};
 });
 const locations=new Map(),activities=new Map();
 for(const point of city.venues){
   const {e,m}=point;
   const id='event='+(api.eventKey?.(e)||point.robotId+'.'+point.index);
   const activity=api.eventGroup?.(e)||id;
   const key=[activity,point.lat,point.lon].join('|');
   const record={id,e,m,point};
   if(!locations.has(key)){
     const venue={...record,city,kind:'event',type:'event',activity,records:[]};
     locations.set(key,venue);
     if(!activities.has(activity))activities.set(activity,[]);
     activities.get(activity).push(venue);
   }
   locations.get(key).records.push(record);
 }
 const events=[...locations.values()];
 return {city,makers,events,activities,entries:[...makers,...events]};
}
window.mountAtlas=(root,api)=>{
 const {cities,initial,esc,icon,theme,changeCity}=api;
 const abort=new AbortController(), $=s=>root.querySelector(s);
 const on=(target,type,fn,config={})=>target.addEventListener(type,fn,{...config,signal:abort.signal});
 const reduced=matchMedia('(prefers-reduced-motion:reduce)');
 const actions=(name,hint,glyph)=>`<button data-nav="${name}" aria-label="${hint}" title="${hint}">${icon(glyph,19)}</button>`;
 const host=c=>c.makers[0]||c.venues[0].m;
 const registry=new Map(cities.map(c=>[c,buildRegistry(c,api)]));
 const stored=history.state?.atlasCamera;
 let layer=categories.includes(stored?.layer)?stored.layer:'all', scope=null,opener=null;
 const countOf=(c,type)=>{
   const r=registry.get(c);
   return type==='event'?r.activities.size:r.makers.filter(m=>m.type===type).length
 };
 const describe=c=>categories.filter(k=>countOf(c,k)).map(k=>layers[k]+' '+countOf(c,k)).join('  ·  ');
 const total=[...registry.values()].reduce((n,r)=>n+r.makers.length,0);
 const activities=new Set([...registry.values()].flatMap(r=>[...r.activities.keys()]));
 root.className='atlas-map';
 root.innerHTML=`<div class="am-stage" tabindex="0" aria-label="世界地图。方向键平移，加减键缩放，按 Home 复位">
 <canvas class="am-earth" aria-hidden="true"></canvas><div class="am-pins"></div></div>
 <div class="am-heading"><h1>产业地图</h1>
 <button class="am-find" data-nav="index" aria-haspopup="dialog" aria-label="搜索城市、国家、厂商、型号或事件">${icon('search',18)} 搜索城市、厂商、机型或事件</button>
 <nav class="poi-layers" aria-label="世界地图图层">${tabs({all:true,oem:true,org:true,event:true},'data-world-layer')}</nav></div>
 <div class="am-nav">${actions('reset','复位地图','aim')}${actions('plus','放大','plus')}${actions('minus','缩小','minus')}<output aria-label="地图缩放"></output></div>
 <div class="am-shade" hidden data-nav="dismiss"></div>
 <aside class="am-browser" hidden role="dialog" aria-label="地图搜索"><div class="index-top">${icon('search',17)}<input type="search" placeholder="城市、国家、厂商、机型或事件" aria-label="地图搜索" maxlength="80">${actions('dismiss','关闭搜索','close')}</div>
 <div class="index-area" hidden></div><div class="index-list"></div></aside>
 <div class="am-credit"><button data-notes>Natural Earth　·　© GeoNames　${icon('book',13)}</button><span>${cities.length} 城　/　${total} 家机构　/　${activities.size} 场事件</span></div>`;
 const stage=$('.am-stage'),canvas=$('canvas'),ctx=canvas.getContext('2d'),pins=$('.am-pins');
 const hideHint=bindHints(stage,on);
 let w=0,h=0,unit=1,ratio=1,small=false,home,view,selected=initial,fly=0,raster,boxes=[];
 let groups=[],layoutKey='',occluders=[];
 const directory=$('.am-browser'), filter=$('.index-top input'),results=$('.index-list');
 const norm=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/[\s\p{P}]+/gu,'');
 const rows=[];
 function indexCity(c,i){
   const {makers,events,activities}=registry.get(c);
   const add=(kind,title,sub,keys,target='',machine='',m=null)=>{
     rows.push({kind,c,i,title,sub,keys:keys.map(norm).filter(Boolean),target,machine,m})
   };
   const summary=describe(c)+(makers.length?'\u3000'+makers.map(o=>o.m.name).join(' / '):'');
   add('city',c.name,summary,[c.name,c.en,c.country,c.region]);
   for(const {m,id,point} of makers){
     const names=[m.name,m.en,m.id,...(m.aliases||[])].filter(Boolean);
     add('maker',m.name,point.address,[...names,m.kind,m.profile?.focus,point.address,...names.map(n=>c.name+n)],id,'',m);
     for(const r of m.items||[]){
       add('machine',r.name,m.name,[r.name,r.nameEn,r.id,...api.serialKeys(r),...names.map(n=>n+r.name)],id,r.id,m);
     }
   }
   for(const venue of events){
     const {records,activity}=venue;
     const {e,id,m,point}=records[0];
     const names=records.map(r=>r.e.r.name).join(' / ');
     add('event',e.activityTitle||e.title,[e.date,m.name,names].join(' · '),[e.activityTitle,e.date,point.address,...records.flatMap(r=>[r.e.title,r.e.r.name,r.m.name,r.m.en,...(r.m.aliases||[])])],id,'',m);
     rows.at(-1).firstVenue=activities.get(activity)[0]===venue;
   }
 }
 cities.forEach(indexCity);
 const indexLabels={city:'城市',maker:'机构',machine:'机型',event:'事件'};
 const order={city:0,maker:1,machine:2,event:3};
 function refreshIndex(){
   const query=norm(filter.value);
   const rank=row=>{
     if(!query)return 0;
     const title=norm(row.title);
     const exact=row.keys.includes(query)&&row.kind!=='event';
     const score=title===query||exact?0:title.startsWith(query)?1:title.includes(query)?2:row.keys.some(k=>k.startsWith(query))?3:4;
     return score*4+order[row.kind]
   };
   const terms=filter.value.trim().split(/\s+/).map(norm).filter(Boolean);
   const matches=rows.filter(row=>{
     if(scope&&!scope.indices.includes(row.i))return false;
     if(scope&&layer!=='all'&&row.kind!=='city'){
       const type=row.kind==='event'?'event':window.AtlasResearch.isManufacturer(row.m)?'oem':'org';
       if(type!==layer)return false;
     }
     if(!query){
       if(selected)return row.c===selected&&(row.kind==='maker'||row.firstVenue);
       return row.kind==='city'
     }
     return row.keys.some(key=>key.includes(query))||
     terms.length>1&&terms.every(term=>row.keys.some(key=>key.includes(term))||norm(row.c.name).includes(term));
   });
   matches.sort((a,b)=>rank(a)-rank(b)||a.c.country.localeCompare(b.c.country,'zh-CN')||a.c.name.localeCompare(b.c.name,'zh-CN'));
   results.innerHTML=matches.map(({c,i,kind,title,sub,target,machine,m})=>{
     if(scope&&kind==='city'&&layer!=='all'){
       const r=registry.get(c);
       const names=layer==='event'?[...r.activities.values()].map(([o])=>o.e.activityTitle||o.e.title):r.makers.filter(o=>o.type===layer).map(o=>o.m.name);
       sub=layers[layer]+' '+names.length+'　'+names.join(' / ');
     }
     const label=kind==='maker'?(m.kind||indexLabels.maker):indexLabels[kind];
     const alias=kind==='maker'&&!norm(title).includes(query)?[m.en,...(m.aliases||[])].find(x=>x&&norm(x).includes(query)):'';
     return `<button data-spot="${i}" data-target="${esc(target)}" data-machine="${esc(machine)}" style="${theme(m||host(c))}"><span>${esc(title)} <small>${kind==='city'?esc(c.country+' · '+c.en):esc(c.name+' · '+label)}</small></span><span>${esc([alias,sub].filter(Boolean).join(' · '))}</span>${icon('next',16)}</button>`
   }).join('')||'<p>没有匹配的城市、机构、机体或活动</p>';
   results.scrollTop=0
 }
 function unlockIndex(){
   if(directory.hidden)return;
   (selected?[$('.metro')]:worldUI).forEach(n=>n.inert=false);
   directory.hidden=$('.am-shade').hidden=true;
 }
 function showIndex(area=null,from=null){
   stop();
   scope=area;opener=from||(selected?$('[data-urban=lookup]'):$('[data-nav=index]'));
   hideHint();
   (selected?[$('.metro')]:worldUI).forEach(n=>n.inert=true);
   directory.hidden=$('.am-shade').hidden=false;
   if(scope||selected)filter.value='';
   filter.placeholder=scope?'在这些城市中查找':'城市、国家、厂商、机型或事件';
   const label=$('.index-area');
   label.hidden=!scope&&!selected;
   label.innerHTML=scope?`<strong>${scope.indices.length} 座城市${layers[layer]?' · '+layers[layer]:''}</strong><button data-nav="expand">放大区域 ${icon('plus',15)}</button>`:
    selected?`<strong>${esc(selected.name)} · 机构与事件</strong>`:'';
   refreshIndex();
   const first=scope?results.querySelector('button'):null;
   (first||filter).focus({preventScroll:true});
   if(!first)filter.select()
 }
 function dismiss(){
   unlockIndex();(opener?.isConnected?opener:stage).focus({preventScroll:true})
 }
 on(filter,'input',refreshIndex);
 on(filter,'keydown',e=>{if(e.isComposing)return;if(e.key==='Enter')results.querySelector('button')?.click();if(e.key==='ArrowDown')results.querySelector('button')?.focus()});
 on(results,'keydown',e=>{
   if(!['ArrowUp','ArrowDown'].includes(e.key))return;
   e.preventDefault();
   (e.key==='ArrowUp'?e.target.previousElementSibling||filter:e.target.nextElementSibling)?.focus();
 });
 const worldUI=[stage,$('.am-heading'),$('.am-nav'),$('.am-credit')];
 let portrait=false,district=null;
 // History belongs to the current route. Persist both cameras before leaving
 // an entry, even when the app uses browser back for the global return.
 filter.value=stored?.query||'';
 const worldCamera=()=>view&&{...view,lat:portrait?Math.atan(Math.sinh(view.lat*Math.PI/180))*180/Math.PI:view.lat};
 function saveCamera(local=null){
   if(!location.hash.startsWith('#map'))return;
   const next={world:worldCamera(),local,layer,query:filter.value,home:atHome()};
   if(JSON.stringify(history.state?.atlasCamera)===JSON.stringify(next))return;
   history.replaceState({...history.state,atlasCamera:next},'');
 }
 const queryFor=(id,layer)=>[id,layer&&layer!=='all'?'layer='+layer:''].filter(Boolean).join('&');
 const openLayer=(c,target,layer,camera,machine)=>{
  district?.();district=null;
  selected=c;
  root.classList.toggle('urban-open',!!c);
  for(const box of worldUI)box.inert=!!c;
  if(!c)return;
  district=window.mountDistrict(root,c,api,{
   textures:baseMap().then(()=>districtSources),
   target,layer,registry,camera,machine,saveCamera,tabs,sign,pinFace,bindHints,inLayer,placeCaption,captionSize,addCaption,bindWheel,
   change(id,layer){changeCity(c,null,queryFor(id,layer))},
   switchCity:choose,leave(){close('city')},lookup:()=>showIndex()
  });
 };
 const north=lat=>portrait?mercator(lat):lat;
 const project=(lon,lat)=>({x:w*.5+wrap(lon-view.lon)*unit*view.z,y:h*.5+(view.lat-north(lat))*unit*view.z*ratio});
 // Do not magnify a regional atlas to apparent street detail.
 const zoomLevel=()=>Math.min(30,Math.max(6,21000/(unit*360)));
 const limits=o=>{
   o.z=clamp(o.z,1,zoomLevel());o.lon=wrap(o.lon);
   const max=Math.max(portrait?40:0,(portrait?180:90)-h/(2*unit*ratio*o.z)+5);
   o.lat=clamp(o.lat,-max,max);
   return o;
 };
 const at=(lon,lat,z,x,y)=>limits({lon:lon+(w*.5-x)/(unit*z),lat:lat+(y-h*.5)/(unit*z*ratio),z});
 function drawWorld(){
  const W=unit*360*view.z,H=portrait?W:W*.5*ratio, edge=project(-180,90);
  ctx.fillStyle='#0a2033';ctx.fillRect(0,0,w,h);
  if(raster){
   for(let x=edge.x>0?edge.x-W:edge.x;x<w-.1;x+=W){
    const l=Math.round(x),r=Math.round(x+W);
    ctx.drawImage(portrait?portraitBase(raster):raster,l,Math.round(edge.y),r-l,Math.round(H));
   }
  }
  // Fade the polar edge into the canvas when zoomed out on a tall screen.
  if(portrait&&H<h*1.35){
   const mask=ctx.createLinearGradient(0,edge.y,0,edge.y+H);
   mask.addColorStop(0,'#0a2033');mask.addColorStop(.12,'#0a203300');
   mask.addColorStop(.8,'#0a203300');mask.addColorStop(1,'#0a2033');
   ctx.fillStyle=mask;ctx.fillRect(0,0,w,h);
  }
  const fog=ctx.createRadialGradient(w*.52,h*.35,h*.15,w*.52,h*.35,Math.max(w*.65,h*.8));
  fog.addColorStop(0,'#07192a10');fog.addColorStop(.65,'#05132736');fog.addColorStop(1,'#020d20c8');
  ctx.fillStyle=fog;ctx.fillRect(0,0,w,h);
  const step=[.5,1,2,5,10,15,30,45].find(d=>d*unit*view.z>65)||45;
  ctx.lineWidth=.65;ctx.strokeStyle='rgba(164,213,229,.14)';
  ctx.beginPath();
  for(let j=-180;j<180;j+=step){const {x}=project(j,0);if(x>=0&&x<=w){ctx.moveTo(x,0);ctx.lineTo(x,h)}}
  for(let j=-90;j<=90;j+=step){const {y}=project(0,j);if(y>=0&&y<=h){ctx.moveTo(0,y);ctx.lineTo(w,y)}}
  ctx.stroke();ctx.textAlign='center';ctx.textBaseline='middle';
  for(const [name,lon,lat,type] of labels){
   if((type===2)!==(view.z>4)||view.z>22)continue;
   const {x,y}=project(lon,lat);
   if(x<45||x>w-45||y<46||y>h-75||boxes.some(q=>x>q.left-23&&x<q.right+23&&y>q.top-10&&y<q.bottom+10))continue;
   ctx.fillStyle=type===1?'#99c8dc7d':'#daebed72';ctx.font=(type===2?'500 13px':small?'500 11px':'600 15px')+' "Microsoft YaHei",sans-serif';
   ctx.fillText(name,x,y);
  }
 }
 // Compute a hierarchy once per map geometry and filter. The closest
 // pairs and their centers are independent of scale and pan. At a split
 // only the affected group is replaced.
 const pinNodes=new Map();
 let tree,treeKey='';
 function clusterTree(){
   const nodes=[];
   for(const [i,c] of cities.entries()){
     const types=categories.filter(k=>(layer==='all'||layer===k)&&countOf(c,k));
     if(types.length)nodes.push({indices:[i],lon:c.lon,lat:north(c.lat),types});
   }
   const width=small?49:56,height=small?47:55;
   while(nodes.length>1){
     let best=Infinity,left,right;
     for(let i=0;i<nodes.length;i++)for(let j=i+1;j<nodes.length;j++){
       const a=nodes[i],b=nodes[j];
       const d=Math.max(Math.abs(wrap(a.lon-b.lon))/width,Math.abs(a.lat-b.lat)*ratio/height);
       if(d<best){best=d;left=i;right=j}
     }
     const a=nodes[left],b=nodes.splice(right,1)[0];
     const part=b.indices.length/(a.indices.length+b.indices.length);
     nodes[left]={indices:[...a.indices,...b.indices],lon:wrap(a.lon+wrap(b.lon-a.lon)*part),lat:a.lat+(b.lat-a.lat)*part,
       types:categories.filter(k=>a.types.includes(k)||b.types.includes(k)),children:[a,b],split:1/best};
   }
   return nodes[0]
 }
 function layout(){
  const context=[w,h,layer].join(':');
  // Keep captions stable between adjacent scale bands. Round down to
  // reserve enough clearance at every intermediate frame.
  const band=Math.floor(Math.log(view.z)/Math.log(1.1));
  const key=context+':'+band;
  if(key===layoutKey)return;
  layoutKey=key;
  if(treeKey!==context){treeKey=context;tree=clusterTree()}
  occluders=[$('.am-heading'),$('.am-nav')].map(n=>({
    left:n.offsetLeft,top:n.offsetTop,right:n.offsetLeft+n.offsetWidth,bottom:n.offsetTop+n.offsetHeight
  }));
  const scale=unit*1.1**band;
  groups=[];
  function visit(node){
    if(node.children&&scale>=node.split)node.children.forEach(visit);
    else groups.push(node)
  }
  if(tree)visit(tree);
  // Retain each unchanged button, including its focus and measurements.
  const keep=new Set(),created=[];
  for(const [i,g] of groups.entries()){
   const id=layer+':'+g.indices.join('.');
   keep.add(id);
   let b=pinNodes.get(id);
   if(!b){
     const list=g.indices.map(j=>cities[j]),many=list.length>1,c=list[0];
     const firms=list.flatMap(v=>registry.get(v).makers.filter(o=>inLayer(o,layer)));
     const events=layer==='all'||layer==='event'?new Set(list.flatMap(v=>[...registry.get(v).activities.keys()])).size:0;
     const brand=!many&&firms.length===1?firms[0].m:null;
     const weight=c=>categories.reduce((sum,k)=>sum+(layer==='all'||k===layer?countOf(c,k):0),0);
     const lead=many?list.reduce((a,b)=>weight(a)>=weight(b)?a:b):c;
     const label=many?lead.name+'等 '+list.length+' 城':c.name;
     const note=brand?brand.name:[firms.length?firms.length+' 家机构':'',events?events+' 场事件':''].filter(Boolean).join(' · ');
     const details=many?list.map(v=>v.name).join('、'):c.name+' · '+describe(c);
     b=document.createElement('button');
     b.className='am-pin';b.dataset.poi=g.types[0];b.setAttribute('aria-label',details);
     b.dataset.hint=many?(list.length>6?list.slice(0,6).map(v=>v.name).join('、')+' 等 '+list.length+' 城':details)+'（点击查看）':details+'\n'+registry.get(c).entries.filter(o=>inLayer(o,layer)).slice(0,3).map(o=>o.e?o.e.activityTitle||o.e.title:o.m.name).join(' / ');
     if(brand)b.style.cssText=theme(brand);
     b.innerHTML=pinFace(g.types,esc(label),1,brand?api.symbol(brand):'',esc(note));
     pinNodes.set(id,b);created.push(b)
   }
   b.dataset.pin=i;b.hidden=false;
   g.b=b;g.width=44
  }
  for(const [id,b] of pinNodes)if(!keep.has(id)){
    if(b===document.activeElement)stage.focus({preventScroll:true});
    b.remove();pinNodes.delete(id)
  }
  if(created.length)pins.append(...created);
  const occupied=groups.map(g=>{
    if(!g.size||g.size.width!==w||g.size.node!==g.b){
      g.size={width:w,node:g.b,measurement:captionSize(g.b)}
    }
    const screen={x:w/2+wrap(g.lon-view.lon)*unit*view.z,y:h/2+(view.lat-g.lat)*unit*view.z*ratio,w,h:h-27,controls:occluders};
    return {x:g.lon*scale,y:-g.lat*scale*ratio,hw:small?24:28,hh:small?22:26,size:g.size.measurement,screen}
  });
  groups.forEach((g,i)=>g.caption=placeCaption(g.b,occupied[i],occupied,360*scale));
  for(const b of root.querySelectorAll('[data-world-layer]'))b.setAttribute('aria-pressed',String(b.dataset.worldLayer===layer));
 }
 function draw(){
  if(district||!view||!w||!h)return;
  hideHint();layout();boxes=[];
  for(const g of groups){
   const x=Math.round(w*.5+wrap(g.lon-view.lon)*unit*view.z),y=Math.round(h*.5+(view.lat-g.lat)*unit*view.z*ratio);
   const half=g.width/2,b=g.b;
   b.hidden=x< -half||x>w+half||y< -22||y>h+22;
   if(b.hidden)continue;
   // Fade underneath fixed controls without evicting a neighbour or
   // relocating this label. An obscured pin must not trap keyboard focus.
   const clearance=Math.min(...occluders.map(q=>Math.max(q.left-x-half,x-half-q.right,q.top-y-16,y-16-q.bottom)));
   const opacity=clamp((clearance+9)/17,0,1);
   b.style.opacity=opacity===1?'':opacity;
   b.style.pointerEvents=opacity<.4?'none':'';
   b.tabIndex=x<0||x>w||y<0||y>h||opacity<.4?-1:0;
   b.style.transform=`translate3d(${x-half}px,${y-22}px,0)`;
   boxes.push({left:x-27,right:x+27,top:y-26,bottom:y+26});
   // While panning keep the side stable. Hide only the caption as it
   // crosses the search bar, leaving the symbol on its coordinates.
   const a=g.caption;
   if(a){
     const obscured=underControls(occluders,x+a.dx,y+a.dy,a.half,a.hh);
     g.size.measurement.label.style.visibility=obscured?'hidden':'';
     if(!obscured)addCaption(boxes,a,x,y);
   }
  }
  drawWorld();
  $('output').textContent=(Math.round(view.z*10)/10)+'×';
  $('[data-nav=plus]').disabled=view.z>=zoomLevel()-.01;
  $('[data-nav=minus]').disabled=view.z<=1.001
 }

 function stopFlight(){cancelAnimationFrame(fly);fly=0}
 function stop(){stopFlight();cancelWheel()}
 function move(target,animate=true){
  stop();const from=view;
  if(!from||!animate||reduced.matches){view=target;draw();return}
  const begin=performance.now();
  const frame=now=>{
   const p=clamp((now-begin)/610,0,1),a=p*p*(3-2*p);
   view=limits({lon:from.lon+wrap(target.lon-from.lon)*a,lat:from.lat+(target.lat-from.lat)*a,z:from.z*Math.pow(target.z/from.z,a)});
   draw();fly=p<1?requestAnimationFrame(frame):0;
  };
  fly=requestAnimationFrame(frame)
 }
 const anchor=(x,y)=>[view.lon+(x-w/2)/(view.z*unit),view.lat-(y-h/2)/(view.z*unit*ratio)];
 function focusZoom(z,{x,y,point}){
   view=at(...point,z,x,y);
   draw()
 }
 const cancelWheel=bindWheel(stage,on,{
   getScale:()=>view.z,range:()=>[1,zoomLevel()],anchor,render:focusZoom,
   interrupt:stopFlight,settled:()=>saveCamera()
 });
 function zoomAt(z,x,y){
   stop();
   focusZoom(clamp(z,1,zoomLevel()),{x,y,point:anchor(x,y)});
 }
 function choose(c,id='',layer='all',camera=null,machine='',from=null){
  if(!c)return;
  if(!id&&!selected){
    const {makers,events}=registry.get(c);
    const visible=[...makers,...events].filter(o=>inLayer(o,layer));
    if(visible.length===1)id=visible[0].id;
  }
  unlockIndex();stop();
  if(!selected){
   const pin=(from?.closest('.am-pin')||(from&&scope?opener:null))?.dataset?.pin;
   const focus=pin!=null?'.am-pin[data-pin="'+pin+'"]':from?'.am-find':'.am-stage';
   history.replaceState({...history.state,focus},'');
   saveCamera();
  }
  changeCity(c,null,queryFor(id,layer));
  openLayer(c,id,layer,camera,machine);
  ($('.metro-unit[aria-current=true]')||$('.metro-stage')).focus({preventScroll:true});
 }
 function close(mode){
  const active=selected;
  if(selected){openLayer(null);changeCity(null,mode)}
  layoutKey='';
  move({...((mode==='world'?{lon:18,lat:0,z:1}:mode==='reset'?home:view)||home)},false);
  if(active)stage.focus({preventScroll:true});else saveCamera()
 }
 function atHome(){
  return home&&view&&view.z===home.z&&view.lat===home.lat&&view.lon===home.lon
 }
 function measure(){
  if(!root.clientWidth||!root.clientHeight)return;
  if(w===root.clientWidth&&h===root.clientHeight)return;
  const previous=view?(atHome()?null:worldCamera()):(stored?.home?null:stored?.world);
  w=root.clientWidth;h=root.clientHeight;small=w<740&&h>435;portrait=w/h<1.08;ratio=portrait?1:1.13;unit=w/360;
  const pixel=clamp(devicePixelRatio,1,2);
  canvas.width=Math.round(w*pixel);canvas.height=Math.round(h*pixel);
  ctx.setTransform(pixel,0,0,pixel,0,0);
  home=limits({lon:small?117:18,lat:portrait?mercator(23):10,z:small?Math.max(5,h/w*1.6):portrait?1.62:1.03});
  const next=previous?limits({...previous,lat:north(previous.lat)}):api.startWorld?{lon:18,lat:0,z:1}:home;
  if(selected)view={...next};else move({...next},false);
 }
 measure();if(initial)openLayer(initial,api.target,api.layer,stored?.local);
 baseMap().then(c=>{if(!abort.signal.aborted){raster=c;draw()}});

 const ro=new ResizeObserver(measure);ro.observe(root);
 let drag=null,suppress=false;
 const points=new Map();
 const position=()=>{
   const [a,b]=points.values();
   if(!a)return null;
   if(!b)return {x:a.x,y:a.y,d:0};
   return {x:(a.x+b.x)*.5,y:(a.y+b.y)*.5,d:Math.max(9,Math.hypot(a.x-b.x,a.y-b.y))}
 };
 const track=e=>{const b=canvas.getBoundingClientRect();points.set(e.pointerId,{x:e.clientX-b.left,y:e.clientY-b.top})};
 on(stage,'pointerdown',e=>{
   if(e.button!==0)return;
   stop();
   if(!points.size)suppress=false;
   track(e);drag=position()
 });
 on(stage,'pointermove',e=>{
  if(!points.has(e.pointerId)||!drag)return;
  track(e);const p=position(),dx=p.x-drag.x,dy=p.y-drag.y;
  if(!suppress&&p.d===0&&Math.hypot(dx,dy)<5)return;
  stop();suppress=true;
  if(!stage.hasPointerCapture(e.pointerId))stage.setPointerCapture(e.pointerId);
  stage.classList.add('moving');
  view=limits({lon:view.lon-dx/(unit*view.z),lat:view.lat+dy/(unit*view.z*ratio),z:view.z});
  if(p.d&&drag.d)zoomAt(view.z*p.d/drag.d,p.x,p.y);else draw();drag=p
 });
 function release(e){
   if(!points.delete(e.pointerId))return;
   drag=position();
   if(!drag){stage.classList.remove('moving');if(suppress&&!selected)saveCamera()}
 }
 for(const type of ['pointerup','pointercancel'])on(window,type,release);
 on(stage,'lostpointercapture',e=>{if(e.target===stage)release(e)});
 on(document,'click',e=>{if(!selected&&e.target.closest('a'))saveCamera()},{capture:true});
 on(root,'click',e=>{
   if(e.target.closest('.metro'))return;
   if(suppress&&e.detail&&stage.contains(e.target)){suppress=false;return}
   const el=e.target.closest('button,.am-shade');
   if(!el)return;
   const {spot,nav,pin,worldLayer}=el.dataset;
   if(nav==='index'){showIndex();return}
   if(nav==='dismiss'){dismiss();return}
   if(nav==='expand'&&scope){
     const {lon,lat}=scope;
     unlockIndex();stage.focus({preventScroll:true});
     move(limits({lon,lat,z:Math.min(zoomLevel(),view.z*2.5)}));return
   }
   if(worldLayer){
     if(layer!==worldLayer){stop();layer=worldLayer;draw();saveCamera()}
     return
   }
   if(pin!==undefined){
     const group=groups[+pin];
     if(group.indices.length>1)showIndex(group,el);
     else choose(cities[group.indices[0]],'',layer,null,'',el);
     return
   }
   if(spot!==undefined){choose(cities[+spot],el.dataset.target,scope&&!el.dataset.target?layer:'all',null,el.dataset.machine,el);return}
   if(['close','world','reset'].includes(nav)){close(nav);return}
   if(nav==='plus'||nav==='minus'){
     const p=selected?project(selected.lon,selected.lat):{x:w/2,y:h/2};
     zoomAt(view.z*(nav==='plus'?1.45:1/1.45),clamp(p.x,0,w),clamp(p.y,0,h));saveCamera()
   }
 });
 on(root,'keydown',e=>{
   if(e.key==='Escape'&&!directory.hidden){e.preventDefault();dismiss();return}
   if(e.key==='Escape'&&selected){e.preventDefault();close();return}
   if(!stage.contains(e.target))return;
   if(e.key==='0'){e.preventDefault();close('world');return}
   const action={'+':'plus','=':'plus','-':'minus',Home:'reset'}[e.key];
   if(action){e.preventDefault();$('[data-nav='+action+']').click();return}
   const d={ArrowUp:[0,64],ArrowDown:[0,-64],ArrowLeft:[64,0],ArrowRight:[-64,0]}[e.key];
   if(d){e.preventDefault();stop();view=limits({lon:view.lon-d[0]/(unit*view.z),lat:view.lat+d[1]/(unit*view.z*ratio),z:view.z});draw();saveCamera()}
 });
 return ()=>{district?.();stop();ro.disconnect();abort.abort();root.replaceChildren()}
};
})();

;
// Original navigation crests and concept scenery. Product photos are never replaced.
(() => {
'use strict';
function asset(src){
 if(!src.startsWith('data:image/'))return src;
 const raw=atob(src.slice(src.indexOf(',')+1)),bytes=new Uint8Array(raw.length);
 for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
 return URL.createObjectURL(new Blob([bytes],{type:src.slice(5,src.indexOf(';'))}));
}
// Atlas insignia, drawn on a 40-unit grid for legibility at small sizes.
// These are original navigation symbols, not official manufacturer logos.
// Keep this table plain JSON so the publication checks can read it directly.
const identities={
 "unitree":{"scene":"runway","focus":10,"tone":"#75e4ff","ink":"#005ec4","path":"M2 6H10L14 23 20 27 26 23 30 6H38L33 28 20 36 7 28Z M16 3H24V17L20 22 16 17Z","panorama":true,"detail":"sprint"},
 "boston-dynamics":{"scene":"foundry","focus":86,"tone":"#ffb44f","ink":"#bb400f","path":"M10 5H29L38 13 31 20 35 26 26 35H2L8 28H23L26 25 24 23H15L20 17H24L28 13 25 11H15L7 24H1Z","panorama":true,"detail":"forge"},
 "figure":{"scene":"dusk","focus":32,"tone":"#d8bcff","ink":"#7047bc","path":"M5 4H21V11H13V17H25L20 24H13V32L5 37Z M25 9A6 6 0 1 0 37 9A6 6 0 1 0 25 9Z","panorama":true,"detail":"halo"},
 "agility":{"scene":"ridge","focus":23,"tone":"#86e9b5","ink":"#257452","path":"M2 33 17 4H24L38 33H29L20 14 11 33ZM16 33 20 23 25 33Z","panorama":true},
 "hello-robot":{"scene":"atrium","focus":19,"tone":"#ffdd79","ink":"#925211","path":"M4 7H11V17H29V7H36V33H29V24H11V33H4Z M17 5H23V13H17Z","panorama":true},
 "agibot":{"scene":"dock","focus":26,"tone":"#ff8c85","ink":"#ae3245","path":"M1 33 16 4H24L9 33Z M23 15 27 7 39 33H31Z M14 28 20 19 26 28 20 36Z","detail":"port"},
 "ubtech":{"scene":"cleanroom","focus":74,"tone":"#74cbff","ink":"#1869b3","path":"M4 5H11V24L15 28H25L29 24V5H36V27L28 35H12L4 27Z M16 4H24V11H16Z M16 15H24V23H16Z"},
 "fourier":{"scene":"atrium","focus":72,"tone":"#ffb8af","ink":"#ad465d","path":"M2 21H8L13 6H19L23 24 26 14H32L35 21H39V27H31L29 22 25 35H19L15 17 12 27H2Z"},
 "limx":{"scene":"dusk","focus":31,"tone":"#cbadfb","ink":"#6335a5","path":"M4 5H12V27H23L18 34H4Z M15 7H23L26 13 30 7H38L30 20 38 34H30L23 21H15L20 15Z"},
 "galbot":{"scene":"cleanroom","focus":67,"tone":"#91f2e8","ink":"#0a6e7e","path":"M3 18 15 5H34L28 12H18L10 21 17 28H25L28 23H18L23 17H38L29 35H13L3 25Z"},
 "deep-robotics":{"scene":"ridge","focus":28,"tone":"#97dd8f","ink":"#3d7130","path":"M3 9 12 5H22L24 14 17 25 15 14 7 19Z M27 7 37 15 30 32 20 35 27 24 31 16Z M5 23 12 18 16 34 8 31Z"},
 "dobot":{"scene":"atrium","focus":72,"tone":"#ffe585","ink":"#806918","path":"M4 5H23L37 16V24L23 35H4L12 28H21L29 22V18L21 12H12Z M4 16H19V24H4Z"},
 "robotera":{"scene":"harbor","focus":58,"tone":"#ffac86","ink":"#ae4127","path":"M4 6H24L35 15V23L26 27 34 34H24L16 25 28 19 22 13H4Z M4 17H19L4 34Z M12 31 15 29 19 34H9Z"},
 "apptronik":{"scene":"foundry","focus":73,"tone":"#ff937e","ink":"#a33734","path":"M3 25 15 5H24L12 25H21L28 12 38 35H30L27 27 23 33H3Z"},
 "1x":{"scene":"cleanroom","focus":32,"tone":"#aed9fa","ink":"#335d96","path":"M5 10 17 4V35H10V15L5 17Z M21 10H27L30 16 34 10H40L33 22 40 34H33L30 28 27 34H20L27 22Z"},
 "sanctuary-ai":{"scene":"dusk","focus":67,"tone":"#bfa9ff","ink":"#6648bd","path":"M5 10 20 3 35 10V18L29 15V14L20 10 10 14 35 24 34 29 20 37 5 29V21L11 24V25L20 30 29 26 5 17Z"},
 "tesla":{"scene":"harbor","focus":23,"tone":"#ff878c","ink":"#a82434","path":"M3 11 11 5H29L37 11H24L20 36 16 11Z M4 15H12L13 23Z M36 15H28L27 23Z"},
 "locus-robotics":{"scene":"dock","focus":24,"tone":"#b9b9ff","ink":"#4c4fa8","path":"M20 3A16 16 0 0 1 23 35V28A9 9 0 1 0 12 23L7 28A16 16 0 0 1 20 3Z M3 37 18 15 24 19 12 37Z"},
 "diligent-robotics":{"scene":"atrium","focus":62,"tone":"#9cebec","ink":"#08747b","path":"M15 3H25V11H34V22H24V31L20 37 15 31V22H5V11H15Z M17 13V20H22L25 17 22 13Z"},
 "vecna-robotics":{"scene":"cleanroom","focus":83,"tone":"#89bcff","ink":"#264e93","path":"M2 5H10L20 24 30 5H38L24 35H16Z M15 5H25L20 16Z"},
 "rockwell-automation":{"scene":"harbor","focus":61,"tone":"#ff8c6e","ink":"#ab3628","path":"M5 10 14 4H28L35 11V19L28 24 36 35H27L14 18H25L28 15 25 11H15L12 14V29L5 35Z"},
 "clearpath-robotics":{"scene":"valley","focus":52,"tone":"#f8da76","ink":"#7c610f","path":"M3 14 20 3 37 14 35 23 20 12 5 23Z M5 28 20 17 35 28 31 35 20 27 9 35Z"},
 "anybotics":{"scene":"valley","focus":78,"tone":"#ffc671","ink":"#9e5804","path":"M2 32 11 8 20 4 29 8 38 32H30L25 15 20 12 15 15 10 32Z M20 18 25 27 20 35 15 27Z"},
 "engineered-arts":{"scene":"dusk","focus":56,"tone":"#efbfed","ink":"#904e95","path":"M3 9 20 3 37 9 34 26 24 36V28L29 23 30 14 20 10 10 14 11 23 16 28V36L6 26Z M13 17 20 19 27 17 25 23H15Z"},
 "iit":{"scene":"atrium","focus":70,"tone":"#ffcba0","ink":"#94523a","path":"M4 6H12V14H4Z M4 18H12V34H4Z M16 6H36V13H16Z M16 17H23V34H16Z M27 17H34V34H27Z"},
 "pal-robotics":{"scene":"cleanroom","focus":18,"tone":"#83e7f4","ink":"#067091","path":"M5 34V13L13 5H29L36 12V20L28 28H16V21H25L29 17V15L26 12H16L12 16V34Z"},
 "robotnik":{"scene":"harbor","focus":69,"tone":"#ffb367","ink":"#a55211","path":"M5 5H18L12 21H24L20 28H10L7 35H0Z M22 5H31L38 12 31 24 37 35H28L23 26 30 14 28 12H20Z"},
 "exotec":{"scene":"dock","focus":31,"tone":"#c594ff","ink":"#6934aa","path":"M5 4H35V12H13V20L5 28Z M17 16H35L27 24H17Z M5 35 13 28H35V35Z"},
 "aldebaran":{"scene":"dusk","focus":48,"tone":"#93bcff","ink":"#3d60b1","path":"M19 1 25 14 39 19 25 24 19 39 14 25 1 19 14 14Z M19 13 14 19 19 25 25 19Z M29 3H36V10H29Z"},
 "eiratech":{"scene":"ridge","focus":37,"tone":"#8bedce","ink":"#177660","path":"M3 13 19 4 36 13 29 17 19 12 10 17Z M3 19 10 23V28L19 33 29 28 36 31 19 40 3 31Z M14 22 33 15 37 21 18 29Z"},
 "follow-inspiration":{"scene":"atrium","focus":38,"tone":"#ffdb8e","ink":"#886017","path":"M4 5H21L30 14H13L8 23H4Z M10 35 17 18H35V25H21L17 35Z M27 5H36V14Z"},
 "neura":{"scene":"dock","focus":78,"tone":"#bba6fe","ink":"#6556c1","path":"M4 13 11 6 29 25V7L36 4V28L29 35 11 16V34L4 37Z M18 4H25V12Z M22 36H15V28Z"},
 "kuka":{"scene":"foundry","focus":68,"tone":"#ff9955","ink":"#b74907","path":"M4 5H12V35H4Z M15 17 26 5H36L22 19 36 35H26L15 22Z"},
 "mir":{"scene":"cleanroom","focus":27,"tone":"#8cdff7","ink":"#006d9f","path":"M3 6H10L20 19 30 6H37V34H30V17L20 30 10 17V34H3Z"},
 "versabox":{"scene":"harbor","focus":36,"tone":"#ffbc7c","ink":"#935019","path":"M3 12 20 3 37 12 30 16 20 11 10 16Z M3 17 10 21V25L17 29V22L10 18 17 14 24 18V35L20 37 3 29Z M28 22 37 17V28L28 33Z"},
 "ds-automotion":{"scene":"dock","focus":23,"tone":"#acbbff","ink":"#4a49ae","path":"M5 5H22L34 14H24L20 11H5Z M5 15H12V28H23L30 21H16V16H37V24L25 35H5Z"},
 "lely":{"scene":"valley","focus":76,"tone":"#a7ea84","ink":"#41752a","path":"M3 3 16 10 20 18 24 10 37 3 34 18 28 23 21 22 26 29 20 37 14 29 19 22 12 23 6 18Z"},
 "honda":{"scene":"runway","focus":67,"tone":"#ff8a88","ink":"#a33142","path":"M3 5 11 8 14 19H26L29 8 37 5 32 34H25V25H15V34H8Z"},
 "sony":{"scene":"dusk","focus":50,"tone":"#ffb7d3","ink":"#923b6a","path":"M4 11 12 4H36L29 11H14L12 14 32 20 36 27 28 35H4L11 28H26L28 25 8 19Z"},
 "toyota":{"scene":"cleanroom","focus":26,"tone":"#ff9d91","ink":"#9b4442","path":"M3 6H37L32 13H8Z M9 17H31L24 24V34H16V24Z M2 21 11 27V34L2 28Z M38 21 29 27V34L38 28Z"},
 "kawasaki":{"scene":"foundry","focus":38,"tone":"#b5ea76","ink":"#4e6f19","path":"M4 6H11V34H4Z M15 15 29 5H39L20 20 39 35H29L15 25Z M26 20 35 13V27Z"},
 "robotis":{"scene":"cleanroom","focus":71,"tone":"#8ed4ff","ink":"#27569a","path":"M5 9H16V3H23V9H34L37 16V25L31 32H26V36H14V32H9L3 25V16Z M10 17V24H17V17Z M23 17V24H30V17Z"},
 "rainbow":{"scene":"dock","focus":44,"tone":"#efacfc","ink":"#91469b","path":"M2 26A18 18 0 0 1 38 26V32H32V26A12 12 0 0 0 8 26V32H2Z M12 32V25A8 8 0 1 1 28 25V32H22V25A2 2 0 0 0 18 25V32Z"},
 "itri":{"scene":"atrium","focus":24,"tone":"#87e7c5","ink":"#167558","path":"M2 5H38L30 12H23V30L16 36V12H9Z M4 16H11V30L4 35Z M28 16H35V35L28 30Z"},
 "mirle":{"scene":"cleanroom","focus":68,"tone":"#acdcff","ink":"#3e69a3","path":"M3 32V6H11V32Z M16 28V6H24V28Z M29 23V6H37V23Z M16 36 37 27V34L31 37H16Z"},
 "yujin":{"scene":"harbor","focus":19,"tone":"#f3d475","ink":"#8a620e","path":"M2 5H11L19 18 15 24Z M29 5H38L23 27V36H15V27Z M16 5H24L20 13Z"},
 "rapyuta":{"scene":"dock","focus":22,"tone":"#b1a7ff","ink":"#5d43b5","path":"M2 15 20 3 38 15H27L20 11 13 15Z M4 19H35L31 26H22L28 37 16 31 13 26H9Z"},
 "lionsbot":{"scene":"cleanroom","focus":26,"tone":"#83d4fe","ink":"#12639e","path":"M3 8 13 12 20 4 27 12 37 8 34 24 20 37 6 24Z M10 17 11 22 18 26 16 20Z M30 17 24 20 22 26 29 22Z"},
 "addverb":{"scene":"foundry","focus":76,"tone":"#ffc660","ink":"#935904","path":"M2 21 10 7H20L12 21 20 34H10Z M19 21 27 7H37L29 21 37 34H27Z"},
 "milvus-robotics":{"scene":"harbor","focus":30,"tone":"#ffb088","ink":"#964321","path":"M3 7 20 14 37 7 32 20 23 23 20 36 17 23 8 20Z M14 4H26L20 10Z"},
 "phenikaa-x":{"scene":"dock","focus":49,"tone":"#b9a8ff","ink":"#5d4bac","path":"M2 6H14L20 14 27 6H38L25 20 38 34H27L20 26 14 34H2L15 20Z M1 14 9 20 1 26Z"},
 "otsaw":{"scene":"runway","focus":70,"tone":"#90efdc","ink":"#197369","path":"M20 3 35 11V29L20 37 5 29V11Z M20 11 12 15V25L20 29 28 25V15Z M16 17H24V23H16Z"},
 "temi":{"scene":"atrium","focus":35,"tone":"#fff0a2","ink":"#85612d","path":"M2 6H38V14H23V33L17 37V14H2Z M25 18H34V26L25 31Z M6 18H13V31L6 26Z"},
 "automni":{"scene":"harbor","focus":41,"tone":"#ffbe69","ink":"#8d551a","path":"M2 25 14 5H23L8 32H2Z M24 11 37 32H28L20 19Z M13 33 19 24 24 33Z"},
 "robotics-plus":{"scene":"valley","focus":75,"tone":"#b0f284","ink":"#45721e","path":"M4 9 17 13 18 21 11 20 5 16Z M32 3 32 11H39V18H32V25H25V18H18V11H25V3Z M5 23 17 25 23 31 29 28 35 32 24 38 12 34Z"},
 "swarmfarm":{"scene":"valley","focus":39,"tone":"#e1ec74","ink":"#69691b","path":"M20 2 28 7V16L20 20 12 16V7Z M10 18 18 22V32L10 37 2 32V22Z M30 18 38 22V32L30 37 22 32V22Z"},
 "csir":{"scene":"dusk","focus":72,"tone":"#8bdfff","ink":"#19598c","path":"M20 3 24 15 37 20 24 24 20 37 16 24 3 20 16 15Z M4 4H14L4 14Z M36 36H26L36 26Z M26 4H36V14Z M14 36H4V26Z"},
 "uniccon":{"scene":"atrium","focus":80,"tone":"#f6c580","ink":"#996019","path":"M4 6H11V21A9 9 0 0 0 29 21V6H36V21A16 16 0 0 1 4 21Z M16 16 24 2V20L20 25 16 20Z"},
 "pucp":{"scene":"dock","focus":33,"tone":"#c2afff","ink":"#6954ac","path":"M3 6H37V29H19L8 37V29H3Z M10 13V22H30V13Z M17 15H23V20H17Z"},
 "geekplus":{"scene":"foundry","focus":31,"tone":"#ff9658","ink":"#a74419","path":"M5 12 17 5V13L12 16V26L20 30 28 26V21H35V30L20 38 5 30Z M24 3H30V8H36V14H30V19H24V14H18V8H24Z"},
 "hai-robotics":{"scene":"harbor","focus":22,"tone":"#ffcc7c","ink":"#925619","path":"M3 8 11 4V28L3 33Z M15 15H25V24H15Z M29 12 37 7V32L29 36Z M15 5H25V11H15Z M15 28H25V35H15Z"},
 "hikrobot":{"scene":"dock","focus":73,"tone":"#ff9eab","ink":"#98415a","path":"M3 6H11V16H16L12 23H11V34H3Z M23 6H29L17 34H11Z M37 6H30V17L27 23H30V34H37Z"},
 "youibot":{"scene":"ridge","focus":25,"tone":"#a8ecc5","ink":"#356f40","path":"M3 6H10V16L20 24 30 16V6H37V20L24 30V36H16V30L3 20Z M15 4H25V14L20 18 15 14Z"},
 "quicktron":{"scene":"foundry","focus":44,"tone":"#ffb461","ink":"#9c5614","path":"M20 3A17 17 0 1 0 24 36L20 29A9 9 0 1 1 28 23L35 27A17 17 0 0 0 20 3Z M17 18H25L37 36H28Z"},
 "pudu":{"scene":"runway","focus":70,"tone":"#86dfed","ink":"#176b8a","path":"M4 3 14 10H26L36 3V25L29 33 20 37 11 33 4 25Z M11 17V24H17V17Z M23 17V24H29V17Z"},
 "keenon":{"scene":"cleanroom","focus":48,"tone":"#8dece3","ink":"#0c7873","path":"M4 5H11V19L26 5H37L18 23 33 35H22L11 27V35H4Z M26 23 32 17 38 23 32 29Z"},
 "gausium":{"scene":"dusk","focus":73,"tone":"#b9d2ff","ink":"#39619f","path":"M20 3A17 17 0 1 0 37 20V17H21L16 24H28A10 10 0 1 1 27 13H36A17 17 0 0 0 20 3Z"},
 "x-square":{"scene":"dock","focus":57,"tone":"#67f5d9","ink":"#08787e","path":"M3 4H12L20 13 28 4H37L24 20 37 36H28L20 27 12 36H3L16 20Z M2 13 8 20 2 27Z M38 13 32 20 38 27Z"},
 "orbbec":{"scene":"foundry","focus":43,"tone":"#ffab62","ink":"#94450f","path":"M22 2A18 18 0 0 1 37 27L28 26A10 10 0 0 0 24 11Z M34 31A18 18 0 0 1 6 31L11 24A10 10 0 0 0 26 28Z M3 27A18 18 0 0 1 17 2L21 10A10 10 0 0 0 10 21Z M15 20 20 15 25 20 20 25Z"},
 "engineai":{"scene":"yard","focus":63,"tone":"#ff9370","ink":"#ad3b31","path":"M4 6H36L31 13H8Z M9 17H32L24 24H13Z M15 28H30L20 37Z"},
 "robosense":{"scene":"valley","focus":71,"tone":"#90f4b7","ink":"#1e7754","path":"M4 28A24 24 0 0 1 28 4V11A17 17 0 0 0 11 28Z M15 28A13 13 0 0 1 28 15V21A7 7 0 0 0 21 28Z M25 31A6 6 0 1 0 37 31A6 6 0 1 0 25 31Z"},
 "preferred-networks":{"scene":"cleanroom","focus":54,"tone":"#8eddff","ink":"#1359ab","path":"M3 4H14V9H26V4H37V15H30V25H37V36H26V31H14V36H3V25H9V15H3Z M14 14V26H25V14Z"}
};

const neutral={
 scene:'cleanroom',focus:50,tone:'#8edcff',ink:'#14578c',
 path:'M20 2 38 20 20 38 2 20Z M20 12 12 20 20 28 28 20Z'
};
function identity(m){
 return Object.hasOwn(identities,m.id)?identities[m.id]:neutral;
}
function visual(m){
 const {tone,ink,focus}=identity(m);
 return {color:tone,ink,focus:focus+'%',tag:m.profile?.focus||m.items?.[0]?.roles?.[0]||'',copy:m.profile?.summary||''};
}
function symbol(m,cls){
 const {path}=identity(m);
 return `<svg viewBox="0 0 40 40" fill="currentColor" class="${cls}" aria-hidden="true"><path fill-rule="evenodd" d="${path}"/></svg>`;
}

function mark(m){
 return symbol(m,'maker-emblem');
}

// Each profile is an illustration brief, not a claim about a real factory.
// [city + use, terrain, local motif, equipment, light, crop focus, camera]
const districts={
 "unitree":["杭州·钱江步态跑道","basin","tower","track","azure",43,0],
 "boston-dynamics":["沃尔瑟姆·河畔巡检廊","river","mill","bridge","amber",65,1],
 "figure":["圣何塞·硅谷操作台","valley","dome","lens","blue",47,2],
 "agility":["塞勒姆·林谷料箱线","forest","dome","bins","gold",33,3],
 "hello-robot":["马丁内斯·海峡起居室","bay","bridge","terrace","sage",60,1],
 "agibot":["上海·浦江双臂装配港","delta","pearl","crane","dusk",62,2],
 "ubtech":["深圳·湾区汽车总装线","coast","pingan","press","azure",39,1],
 "fourier":["上海·陆家嘴康复中庭","delta","twist","canopy","coral",62,3],
 "limx":["深圳·湾岸演算剧场","coast","spring","stage","violet",38,1],
 "galbot":["北京·西山无人药房","basin","cctv","lab","sage",64,2],
 "deep-robotics":["杭州·山脊越障场","forest","pagoda","bridge","green",33,2],
 "dobot":["深圳·南山精密工坊","bay","spring","lens","lavender",57,3],
 "robotera":["北京·北环分拣站","plain","cctv","sort","amber",35,3],
 "apptronik":["奥斯汀·河谷拣装厂","river","crown","press","gold",66,2],
 "1x":["帕洛阿尔托·庭院生活实验室","valley","arch","terrace","green",32,0],
 "sanctuary-ai":["温哥华·北岸触觉研究所","alpine","sail","lens","cyan",43,0],
 "tesla":["奥斯汀·丘陵人形测试场","valley","crown","track","coral",51,1],
 "locus-robotics":["威尔明顿·林间订单仓","forest","mill","rack","lavender",42,2],
 "diligent-robotics":["奥斯汀·湖畔院内配送站","river","capitol","station","sage",63,3],
 "vecna-robotics":["沃尔瑟姆·查尔斯河托盘码头","river","clock","dock","blue",56,3],
 "rockwell-automation":["密尔沃基·湖滨工业走廊","delta","clock","crane","cyan",37,1],
 "clearpath-robotics":["基奇纳·北林越野试验道","forest","mill","track","gold",64,2],
 "anybotics":["苏黎世·湖区巡检栈桥","alpine","twin","bridge","lavender",61,0],
 "engineered-arts":["法尔茅斯·海港交互剧院","bay","light","stage","dusk",34,2],
 "iit":["热那亚·海崖遥操作站","bay","light","lens","gold",58,1],
 "pal-robotics":["巴塞罗那·地中海智慧商街","coast","spire","atrium","coral",35,1],
 "robotnik":["帕特纳·橘林协作工场","valley","arch","press","sage",42,0],
 "exotec":["瓦斯克阿勒·运河立体仓","river","mill","rack","cyan",56,0],
 "aldebaran":["巴黎·塞纳河教学工坊","delta","eiffel","terrace","lavender",57,2],
 "eiratech":["都柏林·利菲河货架站","delta","harp","bins","green",70,1],
 "follow-inspiration":["马亚·林荫导购长廊","valley","arch","atrium","gold",41,2],
 "neura":["梅青根·山麓探索营","forest","spire","canopy","blue",38,0],
 "kuka":["奥格斯堡·水道供料线","river","twin","press","amber",40,3],
 "mir":["欧登塞·运河配送站","delta","spire","dock","coral",32,1],
 "versabox":["华沙·维斯瓦模块车间","delta","crown","bins","blue",53,0],
 "ds-automotion":["林茨·多瑙河转运廊","river","chimney","station","cyan",39,1],
 "lely":["马斯勒伊斯·牧场调度台","meadow","wind","orchard","azure",36,3],
 "honda":["东京·湾区步态试验台","delta","redtor","track","blue",66,3],
 "sony":["东京·港区交互展厅","delta","redtor","atrium","violet",46,2],
 "toyota":["丰田市·矢作川辅助实验室","river","harp","terrace","blue",55,3],
 "kawasaki":["神户·港湾医疗转运站","bay","lattice","station","amber",47,0],
 "robotis":["首尔·汉江教学平台","river","needle","canopy","azure",55,2],
 "rainbow":["世宗·锦江双臂试验室","river","arch","lab","coral",42,1],
 "itri":["竹东镇·丘陵园区配送站","forest","bridge","station","green",35,2],
 "mirle":["新竹市·洁净搬运室","valley","arch","lab","cyan",56,3],
 "yujin":["仁川·西海岸转运站","delta","harp","station","dusk",60,0],
 "rapyuta":["东京·湾岸协同拣货仓","delta","needle","rack","violet",46,3],
 "lionsbot":["新加坡·滨海清洁中庭","coast","marina","atrium","cyan",57,0],
 "addverb":["诺伊达·新区包裹枢纽","plain","crown","sort","gold",64,0],
 "milvus-robotics":["安卡拉·高原重载仓","valley","needle","dock","amber",43,0],
 "phenikaa-x":["河内·红河托盘调度线","delta","harp","dock","sage",43,2],
 "otsaw":["新加坡·社区配送天桥","coast","marina","bridge","dusk",37,3],
 "temi":["特拉维夫·海滨互联客厅","coast","sail","terrace","coral",32,3],
 "automni":["圣保罗·高地托盘高架仓","plain","harp","rack","dusk",64,1],
 "robotics-plus":["陶朗加·海湾果园试验站","bay","mount","orchard","green",59,1],
 "swarmfarm":["金迪·平原无人农场","prairie","silo","orchard","gold",45,0],
 "csir":["比勒陀利亚·高地导航走廊","valley","dome","track","violet",44,2],
 "uniccon":["阿布贾·岩峰语言中心","valley","rock","stage","gold",63,0],
 "pucp":["利马·海岸远程关怀站","coast","light","lab","lavender",66,0],
 "geekplus":["北京·货到人拣选阵列","basin","trio","bins","dusk",38,2],
 "hai-robotics":["深圳·前海高位箱库","bay","pingan","rack","azure",62,3],
 "hikrobot":["杭州·钱塘举升物流线","delta","tower","dock","green",63,2],
 "youibot":["深圳·滨海窄巷搬运廊","coast","fan","sort","blue",59,2],
 "quicktron":["上海·黄浦托盘转运港","delta","twist","dock","blue",66,3],
 "pudu":["深圳·海湾餐饮步道","coast","fan","terrace","gold",57,0],
 "keenon":["上海·浦江酒店连廊","delta","pearl","atrium","dusk",52,3],
 "gausium":["上海·虹桥清洁大厅","plain","twist","station","azure",44,0],
 "x-square":["深圳·湾区具身实验室","bay","spring","canopy","sage",53,1],
 "orbbec":["深圳·深港光学阵列","coast","pingan","lens","cyan",40,2],
 "engineai":["深圳·滨海双足竞技场","coast","spring","track","violet",68,1],
 "robosense":["深圳·湾区雷达标定场","bay","fan","lab","blue",50,2],
 "preferred-networks":["东京·大手町运算实验室","plain","needle","lab","violet",65,1]
};
const palettes={
 // zenith, haze, horizon, cloud, sun, far, near, shadow, edge, deck, highlight
 azure:   '19549c 6ac0ea fff9dc fffff9 fff9bc 6590b9 365575 192e47 305574 bbcbd6 ffe066',
 blue:    '123064 507cc6 fecca2 ffe9d2 fff1c3 615b91 303e69 131f40 304475 a5aaca 65f5fc',
 amber:   '334876 b68587 ffbc70 ffdfaa fff0b2 936779 654159 21243e 644356 bea39c ff7a36',
 dusk:    '151b4a 5d5b9e f58b72 feada7 ffdfa0 665284 3b3664 141b33 303660 797a9e 64faff',
 coral:   '5584bb f6b3b5 ffe0a0 fffcde fff5c1 a2839a 505479 272640 5a5676 d7bfc1 ed5a46',
 cyan:    '115084 50b6c8 fcf7e1 e2feff fffddd 5589a2 285475 0f2842 235573 98b9c6 ff8653',
 green:   '256da7 71c9cf fffcd8 fffff2 fffac3 609d9e 336266 122e41 2d5962 a5b7b5 ffcb47',
 gold:    '4481b3 e0bc96 ffedab fff4d5 fffbcb a38177 614760 2c3148 754f50 e1c4a6 ef6328',
 lavender:'4c608e aba7d6 ffe9d4 fff9f8 fff1c4 8085aa 485280 1f2747 495375 bec0d9 ffa05a',
 sage:    '407698 95cdd4 fff2cb f9ffff fffaca 879ea8 456a72 18344b 2c586a c3d5d8 25bdab',
 violet:  '231353 82479e f69a83 ffb8c0 ffd39b 6c5585 373561 171735 44336c 8579ac 54ecff'
};
function paint(id) {
 const [,land,feature,set,light,focus,angle]=districts[id];
 const [zen,sky,mist,white,sun,far,near,ink,rim,steel,accent]=palettes[light].split(' ').map(c=>'#'+c);
 let seed=17;
 for(const c of id)seed=(31*seed+c.charCodeAt(0))>>>0;
 const rand=n=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return Math.floor(n*seed/4294967296)};
 const seq=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('');
 const G=(transform,body,opacity=1)=>'<g transform="'+transform+'" opacity="'+opacity+'">'+body+'</g>';
 const at=(x,y,body,z=1,alpha=1)=>G('translate('+x+' '+y+') scale('+z+')',body,alpha);
 const P=(d,c,o=1)=>'<path d="M'+d+'Z" fill="'+c+'" opacity="'+o+'"/>';
 const L=(d,c,w=1,o=1)=>'<path d="M'+d+'" fill="none" stroke="'+c+'" stroke-width="'+w+'" opacity="'+o+'"/>';
 const R=(x,y,w,h,c,o=1)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'" opacity="'+o+'"/>';
 const C=(x,y,r,c,o=1)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+c+'" opacity="'+o+'"/>';
 const grad=(name,a,b,c,stop=.6,x=0)=>'<linearGradient id="'+name+'" x2="'+x+'" y2="1"><stop stop-color="'+a+'"/><stop offset="'+stop+'" stop-color="'+b+'"/><stop offset="1" stop-color="'+c+'"/></linearGradient>';
 const sunX=[485,1070,875,656][angle]+rand(160)-80, sunY=['dusk','coral','amber','violet'].includes(light)?447+rand(85):166+rand(145);
 const river=['coast','alpine','delta','bay','river'].includes(land);
 const glass='url(#glass)',skyline='url(#skyline)',glow='url(#glow)',panels='url(#panel)',hull='url(#hull)';
 const windowL=light==='dusk'||light==='violet'||light==='blue'?sun:white;
 const definitions=grad('sky',zen,sky,mist,.62)+grad('glass',ink,rim,sky,.75,.33)+grad('skyline',rim,far,sky)+
 grad('hull',rim,steel,white,.45,.25)+grad('panel',white,steel,near,.36,.16)+grad('floor',white,steel,rim,.52)+
 grad('water',far,sky,rim,.35)+grad('storm',sky,white,mist,.53)+
 '<radialGradient id="glow"><stop stop-color="'+sun+'" stop-opacity=".95"/><stop offset=".31" stop-color="'+sun+'" stop-opacity=".36"/><stop offset="1" stop-color="'+sun+'" stop-opacity="0"/></radialGradient>'+
 '<pattern id="fenestra" width="13" height="12" patternUnits="userSpaceOnUse">'+R(2,2,8,4,white,.52)+'<path stroke="'+ink+'" opacity=".25" d="M0 10H13"/></pattern>'+
 '<pattern id="tread" width="23" height="11" patternUnits="userSpaceOnUse">'+P('0 11 7 0H19L12 11',ink,.8)+'</pattern>'+
 '<pattern id="rib" width="12" height="8" patternUnits="userSpaceOnUse">'+R(0,0,12,3,ink,.25)+R(0,3,12,1,white,.26)+'</pattern>';
 // Backlit cloud banks, contrails and broken layers of atmospheric perspective.
 function cloud(x,y,scale){
   const p=seq(11,i=>{
     const a=5-Math.abs(i-5),r=12+a*5+rand(29);
     const h=rand(47)+a*rand(20);
     return C(i*36,-h,r,white)+C(i*36-16,-h+r*.25,r*.78,white)+R(i*36-r,-h,2*r,h,white);
   });
   return at(x,y,p+P('-45 0 2-43 29-31 54-75 85-80 105-41 124-28 99-29 149-12 184-34 172-58 209-101 222-67 240-73 237-42 267-28 303-44 349-20 397 0',far,.19)+
    P('-83 0 9-8 68-4 129-19 109-4 264-13 339-6 445-3 356 8 261 7 307 12 68 5',white)+
    P('22 16 104 10 194 14 116 18',white,.87),scale,.47+rand(42)/100);
 }
 const rise=rand(250);
 let out=R(0,0,1600,700,'url(#sky)')+R(sunX-410,sunY-410,820,820,glow,.87)+C(sunX,sunY,44,sun,.8);
 out+=seq(11,i=>at(rand(1670)-200,90+rand(365),P('0 0 174-6 384-4 100 1 174 3 47 5',white,.12+rand(15)/100),.55+rand(130)/100));
 out+=L((260+rise)+' 395L'+(1350+rise)+' -20',white,2,.47)+L((280+rise)+' 391L'+(1379+rise)+' -20',white,1,.36);
 out+=seq(4,i=>cloud(-175+i*455+rand(170),443-rand(100),.75+rand(112)/100));
 out+=cloud(-147+rand(97),415-rand(102),1.2+rand(80)/100)+cloud(1080+rand(235),377+rand(77),1.15+rand(60)/100);
 out+=R(0,470,1600,180,mist,.22);
 function ridge(y,amplitude,clr,k){
  const mid=rand(50),step=32,pts=[];
  for(let i=0;i<=50;i++){
   const x=i*step,a=Math.abs(i-24)/25;
   const level=(Math.sin(i*.17+mid)+.55*Math.cos(i*.45+mid)+.38*Math.sin(i*.79+mid)+rand(18)/50);
   pts.push([x,Math.round(y-(.5+.5*a)*amplitude*(1.2+level*.49))]);
  }
  let body=P('0 690L'+pts.map(p=>p.join(' ')).join('L')+'V700H0',clr);
  for(let i=1;i<50;i++){
   if(pts[i][1]>pts[i-1][1]||pts[i][1]>pts[i+1][1])continue;
   const [x,t]=pts[i],h=Math.round(amplitude*.55);
   body+=at(x,t,P('0 0 32 '+(pts[i+1][1]-t)+' 65 '+h+' 33 '+(h*.8)+' 36 '+h+' 0 '+(h*.31)+' -9 '+(h*.33),white,k));
  }
  return body;
 }
 const amp=({basin:73,forest:92,meadow:11,prairie:8,valley:73,alpine:153,coast:22,river:39,delta:7,bay:98,plain:15})[land]||20;
 out+=ridge(519,amp,far,land==='alpine'?.9:.19)+ridge(584,amp*.94,near,.22);
 out+=R(0,375,1600,280,mist,.16);
 const farm=['meadow','prairie'].includes(land),suburb=['forest','valley'].includes(land);
 function blocks(y,count,size){
   return seq(count,i=>{
    const x=Math.round(i*1600/count),w=rand(39)+14,h=rand(size)+23;
    let b=R(0,-h,w,h,skyline)+R(w*.7,-h,w*.3,h,ink,.32)+R(2,-h+2,w*.57,h-6,'url(#fenestra)',.57);
    if(i%4===3)b+=R(6,-h-7,w*.38,7,near)+R(8,-h-19,1,15,near);
    if(rand(3))b+=R(1,-h,2,h,white,.52)+R(4,-rand(h)-2,w-12,2,windowL,.8);
    return at(x,y,b,1,.58+rand(34)/100);
   });
 }
 if(!farm)out+=blocks(589,62,suburb?34:land==='plain'||land==='delta'||land==='coast'?135:66);
 out+=R(0,476,1600,118,mist,.08);


 // Designed skyline silhouettes. All geometry rises from y=0 at the horizon.
 function landmark(name){
  const skin=(d,c=near)=>P(d,c)+P(d,'url(#rib)',.56)+L(d,steel,1.4,.7);
  const circle=(r,w,c)=>'<circle r="'+r+'" stroke="'+c+'" stroke-width="'+w+'" fill="none"/>';
  function cable(s,type){
   return G('scale('+s+' 1)',L('0-145 Q89-25 205-22T524-102',near,4)+seq(23,i=>{
    const n=i*17+5;
    return L(n+' -13V-'+Math.round(24+119*Math.pow((210-n)/210,2)),near,1.25,.75);
   })+P('0 0V-150H11V0',rim));
  }
  const shaft=skin('-7 0 -2-228 3-228 9 0')+L('1 -225v-67',ink,2)+C(1,-293,2,accent);
  const disc=(x,y,r)=>C(x,y,r,near)+C(x-4,y-3,r*.78,rim)+C(x-7,y-6,r*.55,steel,.73)+R(x-r,y,r*2,2,white);
  const truss=skin('-56 0 Q-6-88 -2-251 L4-251 Q7-90 58 0 L35 0 Q0-65-35 0')+
    L('-2-251v-24M-33-72H35M-17-132H16',near,6)+L('-35-11L32-70H-31L20-102H-20L9-139H-8L6-176',sky,3);
  const sails=P('-112 0Q-29-21 -46-112Q18-70 0-13Q33-59 29-141Q106-73 76-7L103 0',steel)+
   L('-115-2Q-17-21 -46-112Q18-70 0-13M0-13Q33-59 29-141Q106-73 76-7',white,3);
  const hall=skin('-110 0V-68H-35V-97H25V-67H110V0')+R(-105,-59,210,60,'url(#fenestra)')+R(-101,-62,204,5,white);
  const dome=hall+C(-5,-99,29,rim)+C(-7,-103,25,steel)+R(-38,-100,70,8,near)+L('-6-128v-30',rim,3)+R(-14,-137,16,9,near);
  const pinnacle=skin('-24 0 -18-206 0-250 16-208 24 0')+P('-7-195 0-250 16-208 24 0 5 0',white,.5);
  const wing=skin('0 0 Q0-82-19-163 L-45-176 Q10-165 35-179 L22-153 Q23-80 42 0')+L('-42-172H31',white,4);
  switch(name){
   case 'pingan':return pinnacle+L('0-250v-14',rim,2)+at(73,0,skin('-28 0V-153H-3L25-118V0'),.86);
   case 'tower':return at(-27,0,skin('0 0V-176Q8-122 48-65V0')+P('3-127 23-95 9 0H5',white,.45))+at(78,0,skin('-33 0C-53-84-6-91 11-193L21-154Q6-75 43 0'))+L('92 -140L99-21',white,2);
   case 'cctv':return skin('-113 0 -88-178 -27-209 78-172 50 0H12L26-133 -48-110 -66 0')+P('-108 0 -69-150 78-172 51 0H37L28-124-53-107-75 0',ink,.62)+L('-103-10 -45-160 -21-197M-66-117L24-135',white,2,.64);
   case 'trio':return wing+at(-91,0,wing,.63)+at(105,0,wing,.72);
   case 'spring':return skin('-29 0Q-46-131 0-251Q34-147 25 0')+P('0-251Q34-147 25 0H13Q27-170 0-251',white,.74)+L('-20-10L1-237 4-12',white,2,.47);
   case 'twist':return skin('-42 0Q-44-127-10-233L31-250Q53-147 33 0')+P('-6-230L31-250Q9-128 28 0H-17Q-32-131-6-230',steel,.45)+L('-4 -234Q-42-140 35-3',white,3);
   case 'pearl':return shaft+L('-38 0L-3-188M38 0L2-188',rim,6)+disc(0,-82,34)+disc(0,-203,23)+disc(0,-254,9)+at(99,0,landmark('twist'),.8);
   case 'sail':return sails+at(-64,0,sails,.61)+at(95,0,sails,.58);
   case 'arch':return L('-203 0Q0-221 197 0M-209 0Q-10-209 197 0',rim,8)+seq(17,i=>R(-165+i*19,-(111-85*Math.pow((i-8)/8,2)),2,111-85*Math.pow((i-8)/8,2),near))+R(-333,-6,681,6,rim);
   case 'bridge':return cable(1)+cable(-1)+R(-536,-17,1072,10,rim)+L('-532-18H531',white,2);
   case 'harp':return seq(20,i=>L((i*18-118)+' -16L52-148',near,2,.85))+P('-27 0 51-163 64-178 0 0',near)+L('-27 0 53-165',white,3)+R(-365,-16,742,9,near);
   case 'crown':return skin('-34 0V-172L-27-156-8-165-2-193L9-170L25-163L29-173V0')+R(-8,-150,12,150,ink,.46)+L('4-167v-33',near,3);
   case 'needle':return shaft+skin('-23-186L-29-206H29L23-186')+R(-25,-191,50,3,sun)+C(-2,-293,3,accent);
   case 'eiffel':return truss+R(-30,-65,60,11,rim)+L('-48-3Q-18-65 0-246',white,2);
   case 'redtor':return truss+R(-19,-142,38,21,accent)+R(-10,-222,20,11,sun)+L('-28-72H32M-13-174H11',accent,4);
   case 'lattice':return skin('-21 0Q15-96-27-192H32Q-3-95 27 0')+R(-29,-199,64,11,accent)+seq(5,i=>L('-18 '+(-38*i)+'l38 -37m-38 0 38 37',accent,3));
   case 'twin':return at(-26,0,landmark('spire'))+at(26,0,landmark('spire'))+R(-26,-82,56,84,rim);
   case 'spire':return skin('-20 0V-125L0-217 20-125V0')+L('-6-63V-124 L0-186',steel,4);
   case 'mill':return P('-104 0V-81L-65-62V-81L-27-62V-81L8-64V-81L43-62V-81L86-62V0',rim)+R(-106,-50,191,48,'url(#fenestra)')+skin('-96-71L-92-174H-80L-77-68')+R(-93,-166,15,5,accent)+L('92 0V-133',rim,14);
   case 'chimney':return hall+seq(4,i=>at(30*i-47,-78,R(-5,-87,10,95,rim)+R(-5,-68,10,12,accent)+R(-5,-83,10,5,white),.7+rand(6)/10));
   case 'marina':return seq(3,i=>at(i*82-82,0,skin('-32 0L-22-154H23L31 0')+L('-21-140L-16-4M19-143L22-4',steel,4)))+P('-142-163Q-9-151 151-171L121-148-122-139',near)+L('-132-163Q-5-151 144-170',white,4);
   case 'capitol':case 'dome':return dome;
   case 'clock':return hall+skin('-25 0V-144L0-178 25-144V0')+C(0,-120,14,sun)+L('0-133V-120L7-116',ink,2);
   case 'light':return skin('-17 0L-11-112 11-112 17 0')+R(-17,-123,34,13,near)+R(-10,-148,20,24,sun)+P('-17-148 0-162 18-148',rim)+R(-4,-137,89,83,glow,.42);
   case 'fan':return at(-36,-66,circle(113,5,near)+circle(106,2,steel)+seq(24,i=>G('rotate('+(i*15)+')',L('0 0V-114',near)+R(-3,-116,6,8,near)))+L('-57 66L0 0 57 66',near,8));
   case 'wind':return seq(3,i=>at((i-1)*142,0,skin('-6 0L-2-174H2L6 0')+at(0,-174,seq(3,j=>G('rotate('+(j*120+19*i)+')',P('0 0 -7-16 -2-83 3-14',white)))),i===1?1:.65));
   case 'silo':return seq(5,i=>at(i*40-80,0,skin('-17 0V-119L0-137 18-122V0')+R(3,-109,7,107,steel,.65),1+i%2*.17));
   case 'rock':case 'mount':return P('-206 0Q-74-15-28-123Q-13-168 56-170L126-71 221 0',near)+P('-57-73Q-5-185 56-170L88-120 62-132-24-27 16-127',steel,.64);
   case 'pagoda':return L('0 0V-187',ink,4)+seq(6,i=>at(0,-24*i,R(-20,-22,40,24,near)+P('-39-24Q-4-26 0-47Q4-26 39-24L20-18H-20',ink)+R(-16,-14,34,7,steel),1-i*.085));
   default:throw Error(name);
  }
 }
 const hShift=(focus-50)*6;
 const xMark=Math.round(800+hShift+[-205,197,-146,139][angle]);
 out+=at(xMark,585,landmark(feature),.86+rand(29)/100,.9);
 if(!farm)out+=blocks(590,34,31);
 out+=R(0,536,1600,74,mist,.13);
 if(river){
   out+=R(0,588,1600,115,'url(#water)')+
     seq(85,i=>R(rand(1598),589+rand(83),5+rand(106),1+rand(2),i%2?white:near,.22))+
     seq(19,i=>R(sunX-rand(98),588+rand(90),44+rand(98),1+rand(2),sun,.54));
   if(land==='bay'||land==='coast')out+=at(920+rand(288),618,P('-43-6H44L36 0H-34',near)+R(24,-14,13,9,white)+L('30-15V-21',ink,2));
 }else{
   out+=R(0,589,1600,133,farm?'#a49955':near);
   out+=seq(29,i=>P((i*60)+' 680L795 588H800L'+(i*60+12)+' 680',farm?sun:steel,.31));
   if(!farm)out+=L('0 610H1600M0 644H1600',white,2,.46);
 }
 function tree(x,y,z){
   return at(x,y,R(-2,-35,4,39,ink)+P('-16-36 -11-58-5-63 2-92 10-61 17-42 9-46 24-22 8-25 15-14 -21-15 -17-26-26-24',near)+P('-17-27 -2-84 10-44 0-59 7-36-5-44-16-24',sky,.35),z);
 }
 if(['forest','valley','basin','meadow','alpine'].includes(land))out+=seq(50,i=>tree((i<25?0:1130)+rand(475),588+rand(34),.35+rand(80)/100));
 else if(!river&&!farm)out+=L('0 604H1600',ink,9)+L('0 601H1600',sun,2)+seq(13,i=>R(i*132,605,10,53,ink));
 // Reflected daylight, panel joints and locator marks. Vanishing point near horizon.
 const vx=545+rand(500),vy=513+rand(51);
 const edge=658+rand(39);
 const xAt=(x,y)=>Math.round(vx+(x-vx)*(y-vy)/(900-vy));
 function strip(x,w,c,alpha=1,end=900){
   return P(xAt(x,edge)+' '+edge+'H'+xAt(x+w,edge)+'L'+xAt(x+w,end)+' '+end+'H'+xAt(x,end),c,alpha);
 }
 out+=R(0,edge,1600,902-edge,'url(#floor)')+R(0,edge,1600,902-edge,white,.29);
 // Sight lines and the shape of the floor depend on the work performed.
 const glassDeck=['lab','station','terrace','canopy','lens','atrium','stage'].includes(set);
 const race=set==='track'||set==='bridge';
 const rails=['dock','sort','rack','bins'].includes(set);
 if(glassDeck){
   out+=R(0,edge,1600,900-edge,white,.18)+seq(6,i=>strip(i*650-840,5,near,.35)+strip(i*650-835,4,white,.85));
   out+=L('0 764H1600',steel,2)+L('0 766H1600',white,2);
   if(['lens','stage','atrium'].includes(set)){
     const r=set==='stage'?725:567;
     const ellipse=(rx,ry,color,s)=>'<ellipse cx="800" cy="835" rx="'+rx+'" ry="'+ry+'" fill="none" stroke="'+color+'" stroke-width="'+s+'"/>';
     out+=ellipse(r,111,rim,7)+ellipse(r,108,accent,3)+ellipse(r-48,100,white,3)+ellipse(r-74,95,near,1.2);
   }else{
     out+=strip(-10,242,sky,.4)+strip(1400,232,sky,.4)+strip(231,4,white)+strip(1396,4,white);
   }
 }else if(race){
   out+=strip(-665,2870,rim,.19);
   for(const x of [-105,235,1301,1641])out+=strip(x,14,white,.95)+strip(x+14,7,near,.45);
   out+=strip(-78,297,accent,.86)+strip(1329,296,accent,.86);
   out+=seq(12,i=>{
     const y=Math.round(edge+7+1.83*i*i);
     return L(xAt(-78,y)+' '+y+'H'+xAt(126,y)+'M'+xAt(1460,y)+' '+y+'H'+xAt(1625,y),white,2+i*.48);
   });
 }else{
   out+=seq(15,i=>strip(i*213-700,3,ink,.61)+strip(i*213-697,4,white,.62));
   out+=seq(5,i=>L('0 '+(edge+i*i*14)+'H1600',ink,1.5,.56)+L('0 '+(edge+i*i*14+2)+'H1600',white,2,.56));
   if(rails){
     for(const x of [31,1411])out+=strip(x,148,ink,.88)+strip(x+8,128,sky,.5)+strip(x+12,11,white,.87)+strip(x+29,85,rim)+strip(x+41,63,'url(#tread)')+strip(x+100,13,accent)+strip(x+123,6,white);
   }else out+=strip(12,53,accent)+strip(71,5,ink)+strip(1500,43,accent)+strip(1554,8,white);
   out+=seq(8,i=>at(142+i*195,876,R(0,0,23,7,ink,.65)+R(3,1,18,2,white,.85)));
 }
 out+=R(0,edge,1600,10,near)+R(0,edge,1600,2,white)+R(560,edge+4,478,7,glassDeck?white:'url(#tread)',.69);
 out+=P('0 '+edge+'L'+(226+rand(240))+' '+edge+'L'+(440+rand(380))+' 900H0',ink,.24)+P('1190 900L1600 '+edge+'V900',ink,.29);
 function fence(){
  if(glassDeck)return R(0,edge-48,800,48,sky,.23)+R(0,edge-49,800,2,white,.83)+seq(4,i=>R(i*200,edge-47,3,47,white,.55));
  if(rails)return R(0,edge-59,493,59,rim)+R(0,edge-59,493,3,white)+R(0,edge-53,493,5,ink)+seq(4,i=>R(6+i*122,edge-47,113,44,near)+R(12+i*122,edge-33,53,4,accent));
  return seq(8,i=>R(i*89,edge-71,5,71,rim)+R(i*89+5,edge-72,2,72,white))+
   seq(3,i=>R(0,edge-72+i*22,628,i?2:5,near))+R(0,edge-72,628,2,white);
 }
 const flip=v=>G('translate(1600 0) scale(-1 1)',v);
 out+=fence()+flip(fence());


 // Architecture in the foreground. Keep workbenches, rails, and framing equipment
 // outside the central standing zone. Only the landmark may cross that zone.
 function bolts(x,y,n,dx=0,dy=0){
  return seq(n,i=>C(x+i*dx,y+i*dy,3.1,ink)+C(x-1+i*dx,y-1+i*dy,1.8,steel));
 }
 function duct(x,y,width){
   return at(x,y,R(0,0,width,62,ink)+R(3,3,width-6,54,rim)+R(0,3,width,4,white,.65)+seq(5,i=>R(12,12+i*8,width-24,5,ink,.73))+R(width-26,48,12,2,accent));
 }
 function joint(x,y,d=1){
   return at(x,y,C(2,3,37,ink)+C(0,0,34,steel)+C(0,0,29,near)+C(0,0,23,ink)+C(0,0,13,accent)+C(-1,-1,8,steel)+bolts(-28,0,2,56)+bolts(0,28,2,0,-56),d);
 }
 function mast(x,h,w,trim){
  return at(x,edge+18,P('-6 0V-'+(h-166)+'L14-'+(h-190)+'V-'+h+'H'+w+'V0',ink)+R(4,-h,w-20,h,rim)+R(7,-h,w*.56,h,'url(#rib)',.56)+R(w*.53,-h,w*.29,h,panels)+
   R(w-11,-h,6,h,near)+R(w-6,-h,3,h,white,.9)+R(w-26,-h,4,h,white,.43)+R(w-37,-h,4,h,ink,.43)+
   P('-14 0V-100L3-140H'+(w+9)+'V0',ink)+R(7,-129,w-13,109,near)+R(w*.6,-127,w*.27,112,steel)+R(-11,-23,w+14,22,rim)+
   R(-7,-173,w+10,13,trim)+R(w*.13,-h+7,3,h*.41,accent)+bolts(w-14,-h+16,7,0,47)+bolts(12,-98,2,0,51));
 }
 function beam(y,h,c){
  return at(0,y,R(-50,0,1750,h,ink)+R(0,5,1600,h*.65,c)+R(0,h-5,1600,4,near)+R(0,h*.74,1600,4,steel,.42)+
   seq(8,i=>R(187*i+23,4,7,h*.65,ink,.64)+R(187*i+33,6,3,h*.63,white,.56)+R(187*i+88,h*.81,82,5,windowL,.81))+R(53,12,119,10,'url(#tread)',.73));
 }
 function girder(){
  return L('0 8H1600M0 71H1600',ink,11)+seq(16,i=>L((i*100)+' 68l50-58 50 58',near,8)+L((i*100)+' 69l50-58 50 58',ink,3))+R(0,4,1600,4,white,.75);
 }
 function hook(x,y,z) {
  return at(x,y,P('-94-7V32L-38 60H45L92 34V-7',ink)+R(-79,3,159,24,accent)+R(-64,5,124,19,'url(#tread)')+R(-54,37,108,9,rim)+L('-21 49V206M23 46V206',ink,4)+P('-39 187H39L27 233H-27',ink)+R(-29,195,56,13,accent)+L('0 228V242C-27 257-18 285 3 280Q17 278 17 264',near,11),z);
 }
 function frameRoof(){
  return P('0 0H1600V45L1290 157H302L0 100',ink)+P('0 0H1600L1290 115H319',rim)+P('0 0H1600V47L1292 67H302',near,.84)+
   seq(8,i=>P(i*208+' 0h32L'+(373+i*118)+' 125H'+(355+i*118),ink)+P((i*208+65)+' 0h41L'+(418+i*118)+' 117H'+(395+i*118),steel,.47))+
   R(270,124,1060,6,steel,.61)+R(314,133,974,14,near)+R(361,135,878,4,sky);
 }
 function pylon(){
   return P('0 0H270L247 157L173 240V541L220 663 160 757H0',ink)+P('0 0H247L223 137 140 222V588L166 653 99 741H0',near)+
    P('0 0H179V132L96 234V529L134 641 86 664H0',glass)+P('0 12H211L192 116 138 189V104L46 167H0',steel,.71)+
    L('194 0V110L99 232V588L123 642',steel,5,.92)+L('244 40L227 157 146 236V543',accent,4,.86)+
    L('0 619H91L136 670H198',ink,20)+P('0 555 106 575V646H0',near)+R(18,202,14,218,ink)+R(22,210,6,70,sky)+R(29,310,38,2,steel)+R(29,314,27,3,steel)+duct(4,463,96)+
    R(0,689,111,17,accent)+R(0,689,110,17,'url(#tread)')+joint(178,123,1.35)+bolts(113,242,7,0,44);
 }
 function pods(){
  return seq(3,i=>at(i*99,0, R(0,0,95,187,ink)+R(5,2,87,184,steel)+P('8 10H86V159L67 176H5',panels)+P('13 25L28 12H81V88L61 99H12',glass)+R(16,103,61,4,accent)+R(17,114,21,5,ink)+R(17,133,18,22,rim)+R(39,133,34,22,rim)+bolts(18,163,3,26)));
 }
 function rackWall(count,layers,base,open){
  // Vertical perforated rails and bins recede along one ray.
  let wall='';
  const fx=400+rand(159),fy=497+rand(69);
  const top=38+rand(127);
  const point=(u,v)=>[Math.round(fx*(1-u)),Math.round(fy+(v-fy)*u)].join(' ');
  const face=(t1,t2,a,b,c,alpha=1)=>P(point(t1,a)+'L'+point(t2,a)+' '+point(t2,b)+' '+point(t1,b),c,alpha);
  const dh=(base-top)/layers;
  for(let col=count-1;col>=0;col--){
    const f=1/(1+col*.49),t=1/(1+(col+1)*.49),gap=(f-t)*.09;
    wall+=face(f,t,top-40,base+32,ink)+face(f,t,top-22,base+11,glass);
    for(let row=0;row<layers;row++){
     const y=top+row*dh,v=y+dh-13;
     if(!open||rand(4)){
      const band=rand(4)===0?accent:rand(2)?near:rim;
      wall+=face(f-gap,t+gap,y+7,v,panels)+face(f-gap,t+gap,y+8,y+dh*.26,band)+
       face(f-gap,t+gap,v-5,v,white,.61)+face(f-gap*3,t+gap*3,y+dh*.36,y+dh*.55,rim)+
       face(f-gap*4,t+gap*3,y+dh*.39,y+dh*.53,ink)+face(f-gap*3,f-gap*5,v-38,v-14,white,.74)+
       face(f-gap,f-gap*2,y+dh*.31,v,near,.51);
     }
     wall+=face(f,t,v,y+dh,ink)+face(f,t,v,y+dh-7,near)+face(f,t,v-2,v+1,steel);
    }
    const [x,y]=point(t,top).split(' ').map(Number);
    const h=Math.floor((base-top+43)*t);
    wall+=R(x-9*t,y-7*t,19*t,h,ink)+R(x+1*t,y-7*t,7*t,h,accent)+R(x+8*t,y-7*t,3*t,h,white,.67);
   }
   return wall+face(1,.22,base+19,base+34,ink);
 }
 function labBench(){
   return P('0 563H214L361 624 331 715 0 802',ink)+P('0 563H214L361 624 0 673',panels)+
    P('0 684L322 640V705L0 765',rim)+L('0 683L344 635',accent,6)+L('0 767L311 706',steel,10)+
    seq(3,i=>G('translate('+(i*65)+' '+(-i*7)+')',R(7,695,52,47,ink)+R(12,698,43,8,steel)+R(12,719,17,4,accent)))+
    R(130,311,16,298,ink)+R(143,316,5,290,white)+P('32 312L260 331V478L32 496',ink)+P('41 322L250 339V469L41 487',glass)+
    seq(7,i=>R(59,354+i*11,i%2?70:49,3,sky,.69))+R(62,451,149,4,windowL)+at(184,398,C(0,0,38,rim)+C(0,0,34,ink)+C(0,0,24,sky)+C(0,0,20,rim)+L('-42 0H42M0-41V41',sky,1));
 }
 function rotor(x,y,scale){
  return at(x,y,C(0,0,125,ink)+C(0,0,119,rim)+C(0,0,105,ink)+
    seq(20,i=>G('rotate('+(i*18)+')',P('0-113 20-109 30-79 1-89',panels)+R(6,-104,6,21,i%5?near:accent)))+
    C(0,0,82,steel)+C(0,0,76,glass)+C(0,0,60,ink)+C(-10,-10,37,rim)+C(-13,-16,24,sky)+C(-22,-25,10,white),scale);
 }
 function arc(){
   return P('0 0H1600V110Q800 292 0 110',ink)+P('0 0H1600V61Q800 238 0 61',panels)+
    L('0 83Q800 259 1600 83',near,27)+L('0 93Q800 268 1600 93',white,6)+L('0 111Q800 286 1600 111',accent,4)+
    P('181 0Q799 192 1419 0',sky)+P('237 0Q800 163 1360 0',zen,.69)+
    seq(10,i=>L((70+i*163)+' 0L'+(94+i*161)+' '+(49+Math.round(70*Math.sin(i*Math.PI/9))),ink,6,.82));
 }
 function opening(){
   return P('0 0H1600V89L1400 62 1078 95H230',ink)+R(430,63,675,19,near)+R(487,75,455,4,accent)+R(1011,74,64,5,white);
 }
 function glassHouse(){
   return seq(6,i=>G('rotate('+(i*10-30)+' 824 478)',R(662,0,5,211,white,.41)))+
    seq(7,i=>R(58+i*235,116,5,558,near,.65)+R(63+i*235,116,3,558,white,.71))+
    R(0,282,1600,5,steel,.92)+R(0,288,1600,3,rim,.87)+P('407 0H571L88 650H0V596',white,.21)+P('1260 0H1396L875 650H758',white,.12);
 }
 function leaves(x,y,z){
  return at(x,y,seq(21,i=>{
    const b=['#31665e','#417964','#283f49','#62976e','#8fb968'][rand(5)],h=81+rand(132);
    return G('rotate('+(rand(159)-79)+')',P('0 0Q-41-'+Math.round(h*.83)+' 8-'+h+'Q16-'+Math.round(h*.36)+' 0 0',b)+L('0 0Q-9-'+Math.round(h*.5)+' 7-'+(h-4),white,2,.25));
  })+P('-84-62H88L65 0H-66',panels)+R(-88,-68,181,9,white)+R(-64,-26,108,2,ink,.52),z);
 }
 function gantry(){
  const side=mast(68,720,120,accent)+duct(34,521,125)+
   P('0 203L244 88H381L0 301',ink)+L('0 231L284 91',near,24)+L('0 244L300 91',steel,6)+
   joint(121,197,1.25)+L('221 89V436Q221 465 273 465L280 526',ink,5);
  return side;
 }
 function archPost(){
  return P('0 0H458L218 174 129 701 0 765',ink)+P('8 0H391L201 153 104 678H7',panels)+
   P('0 0H285L39 192 0 359',glass)+L('382 0L190 149 91 622',near,7)+
   L('325 26L146 162 65 608',white,9)+L('314 45L166 166 123 421',accent,7)+
   P('0 622L131 580 182 676 170 744H0',near)+duct(36,634,119);
 }
 function slats(){
  return seq(5,i=>at(18+i*81,edge-i*11,P('0 0L14-217 42-193 52 0',panels)+R(4,-131,30,96,glass)+R(10,-121,6,59,accent),1-i*.1));
 }
 function screens(){
  return seq(3,i=>at(i*85+41,edge-327+rand(39),P('0 0L109 29 123 301H0',ink)+P('6 9L99 34 107 289H12',rim)+R(22,88,61,5,accent)+R(23,107,38,2,steel)+seq(19,j=>R(22,132+j*6,66,3,ink,.52)),.8+i*.06));
 }
 const hoist=rand(70);
 const wide=G('rotate('+(-6+rand(13))+' 800 10)',beam(0,58,near)+beam(61,23,ink));
 const double=(left,right)=>left+flip(right);
 let build;
 switch(set){
  case 'rack':
    build=frameRoof()+double(rackWall(8,5,738,false),rackWall(7,6,737,true))+beam(25,70,accent)+hook(369,64,.72)+flip(mast(13,743,62,accent));break;
  case 'bins':
    build=double(rackWall(6,4,771,true),gantry()+at(26,497,pods(),1.15))+wide+at(0,110,girder())+hook(1205,156,.93);break;
  case 'sort':
    build=double(rackWall(5,3,711,true),rackWall(4,3,733,false))+opening()+at(0,55,girder())+double(mast(29,745,56,accent),pylon())+at(117,578,pods(),.57);break;
  case 'crane':
    build=double(gantry(),pylon())+at(0,31,girder())+beam(99,64,accent)+hook(348+hoist,137,1.07)+flip(at(65,563,pods(),.82));break;
  case 'press':
    build=double(pylon()+at(50,430,pods(),.84)+rotor(155,365,.94),gantry())+frameRoof()+beam(83,74,near)+hook(1241,133,1.14)+L('0 230Q146 359 312 123',ink,6);break;
  case 'lens':
    build=glassHouse()+opening()+double(mast(66,704,65,accent)+labBench(),pylon()+rotor(213,277,.97))+arc();break;
  case 'lab':
    build=glassHouse()+frameRoof()+double(archPost()+labBench(),mast(151,710,109,accent)+screens())+beam(15,31,steel);break;
  case 'stage':
    build=double(mast(135,771,94,accent)+screens(),pylon()+screens())+arc()+seq(8,i=>at(i*202+70,126,C(1,1,29,ink)+C(1,2,18,white)+R(-101,-101,202,202,glow)));break;
  case 'atrium':
    build=glassHouse()+arc()+double(archPost()+leaves(128,721,1.5)+leaves(293,680,.78),slats()+leaves(226,704,.95));break;
  case 'terrace':
    build=glassHouse()+wide+double(mast(120,718,68,accent)+leaves(159,737,1.6),archPost()+at(75,624,pods(),.6)+leaves(321,687,.72));break;
  case 'orchard':
    build=double(seq(4,i=>leaves(284-i*91,677+i*19,.77+i*.45)),mast(70,763,67,accent)+labBench())+G('rotate(-7 1600 0)',beam(0,62,near));break;
  case 'dock':
    build=double(mast(138,718,72,accent)+at(68,501,pods(),1.2),gantry())+wide+hook(1381,45,1.5)+P('0 0H760L411 199H0',ink)+at(0,164,girder(),.51);break;
  case 'bridge':
    build=double(pylon(),at(0,98,gantry(),.89))+wide+L('0 103Q235 258 579 28M1138 24Q1350 250 1600 154',ink,3)+flip(rotor(135,332,.73));break;
  case 'station':
    build=glassHouse()+frameRoof()+double(archPost()+slats(),pylon()+at(37,489,pods(),1.11));break;
  case 'canopy':
    build=double(archPost(),archPost())+arc()+labBench()+flip(leaves(211,735,1.25));break;
  case 'track':
    build=double(slats(),mast(89,750,51,accent)+rotor(108,159,.53))+G('rotate(6 0 0)',at(0,-95,girder()))+L('0 78Q395 145 621-34',ink,4);break;
  default:throw Error(set);
 }
 const a=1+rand(18)/100;
 out+=at(800,edge,G('scale('+(angle&1?-a:a)+' 1)',at(-800,-edge,build)));
 // Soft spill across the interior, streaks of warm light and mechanical cast shadows.
 out+=R(sunX-330,sunY-330,660,660,glow,.39)+P('0 820L460 900H0',ink,.67)+
   P('0 853L329 900H0',rim)+P('1025 900L1600 765V900',ink,.36)+
   L('1251 890L1610 811M-35 789L92 813',accent,6,.82)+L('1251 895L1610 816M-35 794L92 818',white,2,.76);
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900" width="1600" height="900"><defs>'+definitions+'</defs>'+out+'</svg>';
}


// Four previously reviewed digital paintings depict these specific places.
// A newly approved manufacturer plate takes precedence over either source.
const retained=new Set(['boston-dynamics','figure','x-square','exotec']);
const siteByMaker=new Map((window.ROBOMON?.locations||[]).map(v=>[v.makerId,v.cityId]));
const painted=new Map();
function environment(m){
 const id=m?.id;
 if(!Object.hasOwn(districts,id))return null;
 const city=siteByMaker.get(id);
 if(!city||m.city?.id&&city!==m.city.id)return null;
 if(!painted.has(id)){
  const [title,,,,,focus]=districts[id];
  const data=window.ROBOMON;
  const historic=data.scenes?.[id];
  const preferred=data.environments?.[id] || (retained.has(id)&&historic?.city===city?historic:null);
  if(preferred){
    painted.set(id,{...preferred,id,city,src:asset(preferred.src)});
  }else{
    // Build the static illustration once per maker. Browser blob URLs keep
    // repeated card markup small and work with both file:// and HTTP.
    const src=URL.createObjectURL(new Blob([paint(id)],{type:'image/svg+xml'}));
    painted.set(id,{id,city,title,focus,model:'SVG',src});
  }
 }
 return painted.get(id);
}
function scenery(id){
 const scene=environment({id});
 if(!scene)return '';
 return `<i class="bay field-plate studio studio-panorama painted-scene" data-scene="${id}" aria-hidden="true" style="--frame-x:${scene.focus}%">
   <i class="panorama-print"><img src="${scene.src}" alt="" draggable="false" decoding="async"></i>
  </i>`;
}
function backdrop(m){
 return scenery(environment(m)?.id);
}
// The geographic index uses the map's coordinates and labels.
function cityArt(){
 return '<i class="location-grid" aria-hidden="true"></i>';
}
window.AtlasArt={visual,mark,backdrop,cityArt,environment,scenery};
})();


;
window.buildIndustryIndex=function(records,makers,getRobot,reader){
 'use strict';
 // Reuse the signed facts, applying only the verified wording for this edge.
 const edges=records.map(r=>{
  const note=reader?.[r.id];
  if(!note)return r;
  return {...r,detail:note.detail||r.detail,
    ...(r.conflict&&note.conflict?{conflict:{...r.conflict,detail:note.conflict}}:{})};
 });
 const types={part:'配件配置',customer:'客户应用',capital:'资本关系',partner:'产业合作'};
 const aliases={'Alibaba Cloud':'阿里云','ByteDance':'字节跳动','ASD':'爱仕达','Pos Malaysia':'马来西亚邮政','58.com':'58 同城','Source Code Capital':'源码资本','IDG 资本':'IDG Capital','红杉中国':'HongShan','腾讯':'Tencent','京东':'JD.com','奥比中光':'Orbbec','美团':'Meituan','小米':'Xiaomi','阿里巴巴':'Alibaba Group','上汽集团':'SAIC Motor','北汽集团':'BAIC Group','比亚迪':'BYD','Maersk':'马士基','Gap Inc.':'盖璞','NIO Capital':'蔚来资本','ASICS':'亚瑟士','PUMA':'彪马','NVIDIA':'英伟达','Intel':'英特尔','BMW Group':'宝马','Hyundai Motor Group':'现代汽车','SoftBank Group':'软银集团','SoftBank Vision Fund 2':'软银愿景基金二期','Rockwell Automation':'罗克韦尔','Samsung Electronics':'三星电子','DHL Supply Chain':'敦豪供应链','Mercedes-Benz':'奔驰','Amazon':'亚马逊','Midea Group':'美的','Arm':'安谋','Qualcomm Ventures':'高通创投','Alphabet':'谷歌','Microsoft':'微软','Teradyne':'泰瑞达','Yamaha Motor':'雅马哈'};
 const stages={
  supply:'供货方披露',component:'采用配置',optional:'可选配置',test:'试验与示例',external:'外接另备',
  aftermarket:'用户加装',plan:'计划中',architecture:'参考架构',pilot:'试点测试',agreement:'协议或采购',memorandum:'签署备忘录',
  delivered:'已交付',deployed:'部署使用',selected:'选型设计',listed:'客户列名',research:'科研教学',
  cooperation:'业务合作',distribution:'渠道经销',integration:'技术集成',license:'技术授权',
  investment:'投资披露',funding:'融资活动',secondary:'老股交易',holding:'股权归属',merger:'并购'
 };
 const roleNames={lead:'领投',coLead:'联合领投',investor:'参投',secondary:'老股交易'};
 const dates={announcement:'公告时间',event:'发生时间',reference:'披露时间',unknown:'时间不详'};
 const nodes=new Map(makers.map(m=>[m.id,{key:m.id,name:m.name,m,alias:m.en,aliases:m.aliases||[],kind:m.kind,rows:[]}]));
 const peer=r=>r.partnerMakerId||'@'+r.partner;
 const first=r=>nodes.get(r.maker),second=r=>nodes.get(peer(r));
 const rounds=new Map();
 for(const r of edges){
  const k=peer(r);
  if(!nodes.has(k))nodes.set(k,{key:k,name:r.partner,alias:aliases[r.partner]||'',rows:[]});
  second(r).rows.push(r);
  first(r).rows.push(r);
  if(r.roundId){
   if(!rounds.has(r.roundId))rounds.set(r.roundId,[]);
   rounds.get(r.roundId).push(r);
  }
 }
 const rank={lead:0,coLead:0,investor:1,secondary:2};
 for(const group of rounds.values())group.sort((a,b)=>rank[a.role]-rank[b.role]||a.partner.localeCompare(b.partner,'zh'));
 const all=[...nodes.values()];
 const norm=s=>String(s??'').normalize('NFKC').toLowerCase().replace(/[\s_.‑–—-]/g,'');
 const exact=new Map();
 for(const n of all)for(const k of [n.name,n.alias,n.key,...(n.aliases||[])]){
  const q=norm(k);
  if(q)exact.set(q,exact.has(q)&&exact.get(q)!==n?null:n);
 }
 // An organization can also list a product among its aliases. For model
 // searches, preserve the narrower scope and never count company financing.
 const machines=new Map();
 for(const m of makers)for(const robot of m.items||[])for(const k of [robot.name,robot.id]){
  const key=norm(k);
  if(key)machines.set(key,machines.has(key)&&machines.get(key)!==robot?null:robot);
 }
 const modelHit=term=>{
  const robot=machines.get(norm(term));
  if(!robot)return null;
  const owner=nodes.get(robot.makerId);
  if(!owner)return null;
  return {label:robot.name,href:href(owner)+'?model='+encodeURIComponent(robot.id),
   count:owner.rows.filter(r=>r.models.includes(robot.id)).length};
 };
 const resolve=s=>exact.get(norm(s));
 const href=n=>n.m?'#relations/'+n.key:'#relations?org='+encodeURIComponent(n.name);
 const entity=n=>[n.name,n.alias,n.key,n.kind,...(n.aliases||[]),n.m?.city?.name||''].join(' ');
 const corpus=new Map(edges.map(r=>[r.id,norm([entity(first(r)),entity(second(r)),types[r.kind],stages[r.stage],r.label,
  r.detail,r.roundName,roleNames[r.role],r.conflict?.detail,
  ...r.models.flatMap(id=>[getRobot(id)?.name,id])].join(' '))]));
 const contains=(r,q)=>corpus.get(r.id).includes(q);
 function search(term){
  const q=norm(term);
  if(!q)return null;
  const robot=modelHit(term);
  if(robot)return robot;
  const n=resolve(term);
  if(n)return {label:n.name,count:n.rows.length,href:href(n)};
  const count=edges.filter(r=>contains(r,q)).length;
  return count?{label:term,count,href:'#relations/all?q='+encodeURIComponent(term)}:null;
 }
 const dateLabel=r=>dates[r.dateType]||(r.date?dates.reference:dates.unknown);
 function timeline(id){
  const n=nodes.get(id);
  if(!n)return [];
  const seen=new Set(),items=[];
  for(const r of n.rows){
   if(!r.date)continue;
   const base={...r,href:href(n)+(n.m?'?':'&')+'edge='+r.id,dateLabel:dateLabel(r)};
   if(!r.roundId||first(r)!==n){
    const peer=first(r)===n?second(r):first(r);
    items.push({...base,title:r.label+' · '+peer.name});
    continue;
   }
   if(seen.has(r.roundId))continue;
   seen.add(r.roundId);
   const group=rounds.get(r.roundId);
   const latest=group.reduce((a,b)=>a.date>=b.date?a:b);
   const summary=Object.entries(roleNames).map(([role,label])=>{
    const names=group.filter(t=>t.role===role).map(t=>t.partner);
    return names.length?label+' · '+names.join('、'):'';
   }).filter(Boolean);
   const title=r.roundName+(/融资$/.test(r.roundName)?'':'融资');
   items.push({...base,date:latest.date,dateLabel:dateLabel(latest),title,
    url:latest.url,publisher:latest.publisher,href:href(n)+'?kind=capital&edge='+group[0].id,
    detail:summary.join('。')+'。'+(group.some(x=>x.conflict)?'本轮披露口径有差异。':'')});
  }
  return items.sort((a,b)=>b.date.localeCompare(a.date));
 }
 return {edges,all,nodes,types,stages,dates,roleNames,dateLabel,peer,first,second,norm,entity,href,contains,search,resolve,modelHit,rounds,timeline};
};

// A graph permalink is always scoped to one subject. Unknown subjects and model
// mismatches must never inherit the default graph or another model's evidence.
window.mountNetwork=function(root,api){
 'use strict';
 const {makers,sub,args,esc,icon,theme,symbol,brandLink,unitLink,getRobot,visual,backdrop}=api;
 const {edges,all,nodes,types,stages,roleNames,dateLabel,first,second,norm,entity,href,contains,resolve,rounds}=api.index;
 const matrix=sub==='coverage',global=sub==='all'||matrix;
 const org=args.get('org');
 const named=sub?nodes.get(sub)||resolve(sub):null;
 const node=global?null:org!==null?resolve(org):sub?named:nodes.get('boston-dynamics')||all[0];
 const model=args.has('model')?getRobot(args.get('model')):null;
 const badSubject=!global&&(!node||sub&&org!==null&&node!==named)||global&&org!==null;
 const badModel=args.has('model')&&(!model||model.makerId!==node?.key);
 const invalid=badSubject||badModel;
 const selected=Object.hasOwn(types,args.get('kind'))?args.get('kind'):'';
 const badFilter=(args.has('kind')&&args.get('kind')&&!selected)||(args.get('stage')&&!Object.hasOwn(stages,args.get('stage')));
 const stage=args.get('stage')||'';
 const query=(args.get('q')||'').trim().slice(0,70);
 const scoped=invalid?[]:global?edges:node.rows.filter(r=>!model||r.models.includes(model.id));
 const rows=query?scoped.filter(r=>contains(r,norm(query))):scoped;
 const pool=rows.filter(r=>!selected||r.kind===selected);
 const priority=r=>r.role==='secondary'?2:r.role==='investor'?1:0;
 const sort=(a,b)=>b.date.localeCompare(a.date)||priority(a)-priority(b)||a.partner.localeCompare(b.partner,'zh');
 const filtered=pool.filter(r=>!stage||r.stage===stage).sort(sort);
 const other=r=>first(r)===node?second(r):first(r);
 const dest=r=>r.flow==='in'?first(r):second(r);
 const start=r=>r.flow==='in'?second(r):first(r);
 const inbound=r=>r.flow!=='both'&&dest(r)===node;
 const order=['part','customer','capital','partner'];
 const compare=(a,b)=>order.indexOf(a.kind)-order.indexOf(b.kind)||sort(a,b);
 const groups=[filtered.filter(inbound).sort(compare),filtered.filter(r=>!inbound(r)).sort(compare)];
 const requested=args.get('edge');
 let focus=args.has('edge')?filtered.find(r=>r.id===requested||r.legacyIds?.includes(requested)):groups[0][0]||groups[1][0];

 // Carry an allowlisted local graph route between graph, ledger and coverage.
 const previous=args.get('from')||'';
 const back=/^#relations(?:\/[a-z0-9-]+)?(?:\?[^#<>"\s]*)?$/.test(previous)?previous:'';
 function link(base,params){
  const [path,search]=base.split('?'),p=new URLSearchParams(search);
  for(const [key,value] of Object.entries(params))if(value)p.set(key,value);else p.delete(key);
  return path+(p.size?'?'+p:'');
 }
 const home=matrix?'#relations/coverage':global?'#relations/all':badSubject?'#relations':href(node);
 const current=(changes={})=>link(home,{kind:selected,q:query,stage,model:model?.id,from:global?back:'',...changes});
 const graph=()=>global?back||'#relations':current({edge:focus?.id});
 const opts=makers.map(m=>`<option value="${m.id}" ${!invalid&&m===node?.m?'selected':''}>${esc(m.name)}</option>`).join('');
 const tags=[['','全部'],...Object.entries(types)];
 const controls=`<nav class="net-tabs" aria-label="关系类型">${tags.map(([k,title])=>`<a href="${esc(current({kind:k,stage:''}))}" data-key="kind-${k}" class="net-${k}" ${selected===k?'aria-current="true"':''}>${title}<b>${k?rows.filter(r=>r.kind===k).length:rows.length}</b></a>`).join('')}</nav>`;
 const gallery=`<div class="net-tools">
 <label>${icon('all',17)}<select aria-label="选择任意厂商" id="nMaker"><option value="" disabled ${invalid||!node?.m?'selected':''}>全部厂商 · ${makers.length}</option>${opts}</select></label>
 <div class="net-find">${icon('search',17)}<input type="search" id="nQuery" aria-label="搜索厂商、配件、投资方" placeholder="厂商、零部件、投资方" value="${esc(query)}" maxlength="70" autocomplete="off"><div class="net-hits" hidden></div></div></div>`;
 const mode=api.returnLink(model?unitLink(model):node?.m?brandLink(node.m):'#makers',model?'机体档案':node?.m?'厂商档案':'厂商');
 const stageOptions=Object.entries(stages).map(([key,label])=>[key,label,pool.filter(r=>r.stage===key).length]).filter(([k,,n])=>n||k===stage);
 const modelPicker=!invalid&&node?.m?.items?.length?`<label>机型 <select aria-label="筛选机体型号" id="nModel"><option value="">全厂记录 · ${node.rows.length}</option>
 ${node.m.items.map(m=>`<option value="${m.id}" ${model===m?'selected':''}>${esc(m.name)} · ${node.rows.filter(r=>r.models.includes(m.id)).length}</option>`).join('')}</select></label>`:'';
 const scopeBadge=!invalid&&node?.m&&!node.m.items?.length?'<span class="net-organization">'+esc(node.kind||'机构档案')+' · 暂未收录机型</span>':'';
 const filters=`<div class="net-filters">${scopeBadge}${modelPicker}<label>关系阶段 <select aria-label="筛选关系阶段" id="nStage">
 <option value="">全部阶段 · ${pool.length}</option>${stageOptions.map(([k,t,count])=>`<option value="${k}" ${stage===k?'selected':''}>${t} · ${count}</option>`).join('')}</select></label>
 <span>${filtered.length} 条记录${filtered.some(r=>r.roundId)?'　·　涉及 '+new Set(filtered.map(r=>r.roundId).filter(Boolean)).size+' 轮融资':''}</span></div>`;
 const layout=`<div class="net-top"><div><div>${mode}<h1>产业关系</h1></div></div>${gallery}</div>
 ${query||(!invalid&&!global&&model)?`<div class="net-summary">
 ${query?`<a href="${esc(current({q:''}))}">清除「${esc(query)}」 ×</a>`:''}
 ${invalid||global?'':model?`<a href="${esc(href(node))}">仅看 ${esc(model.name)} ×</a>`:''}</div>`:''}
 ${matrix||invalid?'':controls+filters}`;

 function perspective(r){
  if(global)return types[r.kind];
  if(r.flow==='both')return '双向合作';
  const incoming=inbound(r);
  if(r.kind==='part')return incoming?'配件厂商':'配件去向';
  if(r.kind==='customer')return incoming?'设备厂商':'应用客户';
  if(r.kind==='partner')return incoming?'获得支持':'提供支持';
  if(r.stage==='merger')return incoming?'收购方':'收购对象';
  if(r.stage==='holding')return incoming?'持股方':'持股对象';
  if(r.stage==='secondary')return incoming?'老股交易方':'交易标的';
  return incoming?'投资方':'投资对象';
 }
 const path=r=>`<span class="net-path"><a href="${esc(link(href(start(r)),{edge:r.id}))}">${esc(start(r).name)}</a><i>${r.flow==='both'?'↔':'→'}</i><a href="${esc(link(href(dest(r)),{edge:r.id}))}">${esc(dest(r).name)}</a></span>`;
 function roundPanel(r){
  const group=rounds.get(r.roundId);
  if(!group)return '';
  // Count secondary transfers separately from capital provided to the issuer.
  const shares=group.filter(t=>t.role==='secondary').length;
  const issuers=new Set(group.filter(t=>t.role!=='secondary').map(t=>t.partner)).size;
  const dates=[...new Set(group.map(t=>t.date))].sort().join(' / ');
  const title=first(r).name+' · '+r.roundName;
  const links=group.map(t=>`<a href="${esc(link(href(first(t)),{kind:'capital',edge:t.id}))}" ${t===r?'aria-current="true"':''}><small>${roleNames[t.role]}</small> ${esc(t.partner)}</a>`).join('');
  const conflict=group.find(t=>t.conflict);
  return `<section class="net-round net-capital"><div><b>${esc(title)}</b> <span>已知 ${issuers} 名出资方${shares?' · '+shares+' 名老股交易方':''}</span>
   <time>${esc(dates)}</time></div><div>${links}</div>
   ${conflict&&!r.conflict?`<a class="round-alert" href="${esc(link(href(first(r)),{kind:'capital',edge:conflict.id}))}">查看本轮口径差异 →</a>`:''}</section>`;
 }
 function record(r,compact=false){
  const alt=r.conflict;
  return `<article class="net-record net-${r.kind}" data-edge="${r.id}">
   <div class="net-stamp"><b>${perspective(r)}</b><span>${stages[r.stage]||types[r.kind]}</span>${r.date?`<time>${dateLabel(r)} ${esc(r.date)}</time>`:''}</div>
   <div class="net-copy"><div><h3>${esc(r.label)}</h3>${path(r)}</div><p>${esc(r.detail)}</p>
   ${r.models.length?`<div class="net-models">${r.models.map(id=>`<a href="${unitLink(getRobot(id))}" data-key="model-${r.id}-${id}">${esc(getRobot(id).name)} ${icon('next',12)}</a>`).join('')}</div>`:''}
   ${alt?`<aside class="net-conflict"><b>${r.kind==='part'?'配置差异':'口径差异'}</b> ${esc(alt.detail)}</aside>`:''}
   </div>
   <a class="net-pivot" data-key="pivot-${r.id}" href="${esc(link(href(compact?other(r):first(r)),{edge:r.id}))}">${compact?'以对方为中心':r.roundId?'查看本轮参与方':'查看关系图'} ${icon('right',15)}</a></article>`;
 }
 const proofFor=r=>record(r,true)+roundPanel(r);
 const hero=()=>`<div class="net-core">${node.m?backdrop(node.m):''}<div>
 ${node.m?symbol(node.m):`<span class="sigil">${icon('all',30)}</span>`}
 <h2>${esc(node.name)}</h2><p>${esc(model?.name||(node.m?visual(node.m).tag||node.alias:node.alias||'关联主体'))}</p>
 ${node.m?`<a href="${brandLink(node.m)}" data-key="n-firm">厂商档案 ${icon('right',15)}</a>`:`<span>关联 ${new Set(node.rows.map(x=>x.maker)).size} 家厂商</span>`}</div></div>`;
 const nodeLabel=r=>`<button class="net-chip net-${r.kind}" data-pick="${r.id}" data-key="pick-${r.id}" aria-pressed="${focus===r}"><i>${r.flow==='both'?'↔':'→'}</i><span><strong>${esc(other(r).name)}</strong><small>${perspective(r)} · ${r.conflict?'口径有差异':r.roundName?roleNames[r.role]:stages[r.stage]||types[r.kind]}<br>${esc(r.label)}</small></span></button>`;
 function summary(r){
  const round=rounds.get(r?.roundId);
  const counts=round?Object.entries(roleNames).map(([role,label])=>[label,round.filter(t=>t.role===role).length])
   :[['对应机型',new Set(filtered.flatMap(t=>t.models)).size],['仅限机构',filtered.filter(t=>!t.models.length).length]];
  const lead=round?first(r).name+' · '+r.roundName:'关系概览';
  const stat=counts.filter(([,v])=>v).map(([label,v])=>`<span>${esc(label)} <b>${v}</b></span>`).join('');
  return `<h3>${esc(lead)}</h3><div>${stat}</div><small>${round?'仅统计本轮已知参与方':'仅统计当前筛选结果'}</small>`;
 }
 const lane=(group,i)=>group.length?`<div class="net-lane lane-${i}"><h3>${i?'对外与合作':'上游与支持'}<b>${group.length}</b></h3><div>${group.map(nodeLabel).join('')}</div></div>`
  :`<aside class="net-scope">${summary(focus)}</aside>`;
 const notice=(text,to,label)=>`<div class="net-no" role="status">${esc(text)}　<a href="${esc(to)}">${esc(label)} →</a></div>`;
 const problem=badSubject?notice('未找到指定的关系主体，请检查名称或编号。','#relations/coverage','查看厂商总览'):
   badModel?notice('此机型不存在，或不属于所选主体。',node?href(node):'#relations/coverage',node?'查看主体全部记录':'查看厂商总览'):
   badFilter?notice('无法识别指定的关系类型或阶段。',home,'重置筛选'):
   model&&!scoped.length?notice(model.name+' 暂无直接关联记录。',href(node),'查看 '+node.name+' 全部关系'):
   !filtered.length?notice('没有符合条件的记录。',home,'重置筛选'):'';
 const diagram=()=>`<div class="net-board"><svg class="net-wire" aria-hidden="true"></svg>${lane(groups[0],0)}${hero()}${lane(groups[1],1)}</div><section class="net-proof" aria-live="polite">${focus?proofFor(focus):notice('该记录不属于当前主体或筛选范围。',current(),'查看匹配记录')}</section>`;
 function inventory(){
  return `<div class="net-ledger">${filtered.map(r=>record(r)).join('')}</div>`;
 }
 function coverage(){
   const grid=makers.map(m=>{
     const n=nodes.get(m.id);
     const counts=Object.fromEntries(tags.map(([k])=>[k,k?n.rows.filter(r=>r.kind===k).length:n.rows.length]));
     return {m,n,counts};
   });
   if(selected)grid.sort((a,b)=>b.counts[selected]-a.counts[selected]);
   const columns=tags.slice(1);
   const sum=k=>grid.reduce((count,x)=>count+x.counts[k],0);
   return `<div class="net-matrix"><div class="net-hint"><b>厂商关系总览</b><span>${edges.length} 条独立记录 · ${sum('')} 次厂商关联。双方均为收录厂商时，两行分别计入。点击列名排序，横线表示待补。</span></div><table><thead><tr>
     <th><a href="${esc(current({kind:''}))}">厂商　/　${makers.length}</a></th>
     ${columns.map(([k,t])=>`<th class="net-${k}"><a href="${esc(current({kind:k}))}" data-key="sort-${k}" ${selected===k?'aria-current="true"':''}>${t}${k===selected?' ↓':''}<small>${grid.filter(x=>x.counts[k]).length} 家</small><small>${edges.filter(r=>r.kind===k).length} 条 / ${sum(k)} 次</small></a></th>`).join('')}
     </tr></thead><tbody>${grid.map(({m,n,counts})=>`<tr>
     <th scope="row"><a href="${href(n)}" style="${theme(m)}" data-key="firm-${m.id}">${symbol(m)}<span>${esc(m.name)}<small>${esc(m.city?.name||m.country)}</small></span></a></th>
     ${columns.map(([k,t])=>`<td class="net-${k}">${counts[k]?`<a href="${href(n)}?kind=${k}" data-key="matrix-${n.key}-${k}" aria-label="${esc(m.name)} · ${t} ${counts[k]} 条">${counts[k]}</a>`:'<span aria-label="待补">—</span>'}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
 }
 const body=invalid?problem:matrix?coverage():problem|| (global?inventory():diagram());
 const note=matrix||problem?'':'<div class="net-note">箭头指向接收方，双向表示合作。试点不代表批量采购，历史投资不代表当前持股。</div>';
 root.innerHTML=`<section class="network" style="${!invalid&&node?.m?theme(node.m):'--shade:#18465d;--tone:#91d5fa'}"><div class="wrap">${layout}${body}${note}</div></section>`;

 const $=s=>root.querySelector(s);
 const list=$('.net-hits'),field=$('#nQuery'),events=new AbortController(),on=(el,action,fn)=>el?.addEventListener(action,fn,{signal:events.signal});
 on($('#nMaker'),'change',e=>{if(e.target.value)location.hash='#relations/'+e.target.value});
 on($('#nStage'),'change',e=>{location.hash=current({stage:e.target.value})});
 on($('#nModel'),'change',e=>{location.hash=current({model:e.target.value,stage:'',kind:'',q:''})});
 function suggest(){
  const raw=field.value.trim(),q=norm(raw);
  const found=all.filter(n=>norm(entity(n)).includes(q)).sort((a,b)=>b.rows.length-a.rows.length).slice(0,7);
  const direct=q&&edges.filter(r=>contains(r,q));
  const product=api.index.modelHit(raw);
  const entry=product?'<a href="'+esc(product.href)+'">'+esc(product.label)+' <small>机型 · '+product.count+'</small></a>':'';
  const exact=resolve(raw);
  const item=n=>`<a href="${esc(href(n))}">${esc(n.name)} <small>${n.m?(n.m.items?.length?'厂商':'机构'):'关联方'} · ${n.rows.length}</small></a>`;
  const results=link('#relations/all',{q:raw,from:global?back:graph()});
  list.innerHTML=entry+(exact?item(exact):'')+(q?`<a class="all-hits" href="${esc(results)}">全文检索「${esc(raw)}」<b>${direct.length} 条</b></a>`:'')+found.filter(n=>n!==exact).map(item).join('');
  list.hidden=false;
 }
 on(field,'input',suggest);on(field,'focus',suggest);
 on($('.net-find'),'keydown',e=>{
  if(e.isComposing)return;
  const items=[...list.querySelectorAll('a')],i=items.indexOf(e.target);
  if(e.key==='Escape'){field.focus();list.hidden=true;e.preventDefault();return}
  if(e.key==='Enter'&&i<0){e.preventDefault();items[0]?.click()}
  if(e.key==='ArrowDown'||e.key==='ArrowUp'){
   e.preventDefault();
   const j=i+(e.key==='ArrowDown'?1:-1);
   (j<0?field:items[Math.min(j,items.length-1)])?.focus();
  }
 });
 on(document,'pointerdown',e=>{if(!e.target.closest('.net-find'))list.hidden=true});
 on($('.net-find'),'focusout',e=>{if(!e.currentTarget.contains(e.relatedTarget))list.hidden=true});
 if(global||!$('.net-board'))return ()=>events.abort();
 const board=$('.net-board'),wires=$('.net-wire'),proof=$('.net-proof');
 function redraw(){
  if(!wires.clientWidth)return;
  const box=board.getBoundingClientRect(),c=$('.net-core').getBoundingClientRect();
  const lines=[];
  board.querySelectorAll('.net-chip').forEach(b=>{
   const r=b.getBoundingClientRect(), clip=b.parentElement.getBoundingClientRect();
   const y=r.top+r.height/2;
   if(y<clip.top||y>clip.bottom)return;
   const left=r.left<c.left, x=(left?r.right:r.left)-box.left,X=(left?c.left:c.right)-box.left;
   const sy=y-box.top,ey=c.top+c.height*.5-box.top,mid=(x+X)/2, ink=getComputedStyle(b).getPropertyValue('--signal');
   const active=b.getAttribute('aria-pressed')==='true';
   lines.push(`<g stroke="${ink}" fill="none" stroke-width="${active?2:1}" opacity="${active?1:.52}"><path d="M${x} ${sy}H${(x+mid)/2}L${(X+mid)/2} ${ey}H${X}"/><circle cx="${x}" cy="${sy}" r="3" fill="${ink}"/></g>`);
  });
  wires.innerHTML=lines.join('');
 }
 const observer=new ResizeObserver(redraw);observer.observe(board);
 for(const lane of board.querySelectorAll('.net-lane>div'))on(lane,'scroll',redraw);
 const reveal=b=>{const list=b.parentElement;list.scrollTop=b.offsetTop-(list.clientHeight-b.offsetHeight)/2};
 if(focus&&args.has('edge'))reveal($('[aria-pressed=true].net-chip'));
 on(board,'click',e=>{
  const b=e.target.closest('[data-pick]');if(!b)return;
  const row=filtered.find(r=>r.id===b.dataset.pick);
  for(const chip of board.querySelectorAll('.net-chip'))chip.setAttribute('aria-pressed',chip===b);
  focus=row;
  proof.innerHTML=proofFor(row);
  const scope=$('.net-scope');
  if(scope)scope.innerHTML=summary(row);
  api.selectEdge(graph());
  redraw();
  const detail=proof.querySelector('.net-record');
  if(detail.getBoundingClientRect().bottom>innerHeight)detail.scrollIntoView({block:'nearest'});
 });
 return ()=>{events.abort();observer.disconnect()};
};

;
/* Pure snapshot selectors shared by the index, dossiers, search and map. */
(function (root) {
'use strict';
const fold = x=>String(x??'').normalize('NFKC').toLowerCase().replace(/[\s._‐‑‒–—−-]/gu,'');
const isManufacturer=m=>['机体研发','机器人整机','具身模型与本体'].includes(m.kind);
const types={humanoid:'人形',quadruped:'四足',wheeled:'轮式'};
// Display numbers are global to the release. The permanent record number
// belongs to the database and must never fill a missing appearance date.
function serialKeys(r,meta){
 const n=meta(r).debut?.serial;
 if(!Number.isSafeInteger(n)||n<1)return [];
 const key=String(n).padStart(3,'0');
 return [key,'rm'+key,'rm'+n];
}
const groups=[
 ['warehouse','仓储与物流',/仓储|物流|产线配送|包裹配送|末端配送|搬运|拣选|分拣|叉取|托盘|装卸|堆垛|卸货|存取|盘点|补货/],
 ['consumer','零售与消费',/零售|商业|餐饮|接待|陪伴|居家|消费|娱乐|家务|家庭|表演|购物/],
 ['industrial','制造与巡检',/制造|巡检|工业|装配|产线|工件|维护|检测|灵巧操作|双手操作/],
 ['service','医疗与服务',/清洁|清扫|吸尘|洗地|医疗|护理|医院|照护|服务|院内|交互|酒店配送|餐饮配送/],
 ['research','科研与教育',/科研|训练|算法|教育|研究|学习|数据采集|示教|运动控制/],
 ['field','农业与户外',/农业|农场|牧场|地形|户外|饲料|牛舍|室外|救援/]
];
function init(data) {
 const byId = new Map(data.robots.map(r=>[r.id,r]));
 const meta = r=>data.presentation?.models?.[r.id]||{};
 const forms = r=>meta(r).forms||[r.type];
 const sourcesFor=r=>{
   const source=meta(r).bodySource;
   return source&&!r.sources.some(s=>s.url===source.url)
     ? [...r.sources,{...source,id:'body',publisher:'形态依据 · '+new URL(source.url).hostname}] : r.sources;
 };
 const product = r=>r.sources.find(s=>s.id==='product');
 const events = data.robots.flatMap(r=>r.events.map((e,i)=>{
   const item=meta(r).events?.[i];
   return {...e,detail:meta(r).reader?.events?.[item?.id]||e.detail,r,i,legacy:item?item.legacy:i,eventKey:item?.id||r.id+'.'+i,
     activityId:item?.activityId||r.id+'.'+i,activityTitle:item?.activityTitle||e.title};
 })).sort((a,b)=>b.date.localeCompare(a.date));
 const stable = new Map(events.map(e=>[e.eventKey,e]));
 const legacy = new Map(events.filter(e=>Number.isInteger(e.legacy)).map(e=>[e.r.id+'.'+e.legacy,e]));
 const lookup = (key,model)=>{
   const hit=stable.get(key)||legacy.get(model?model+'.'+key:key);
   return model&&model!==hit?.r.id?undefined:hit;
 };
 return {meta,forms,product,sourcesFor,events,lookup,robot:id=>byId.get(id)};
}
function companies(data){
 const all=new Map((data.organizations||[]).map(org=>[org.id,{...org,items:[]}]))
 for(const r of data.robots){
   if(!all.has(r.makerId))all.set(r.makerId,{id:r.makerId,name:r.maker,en:r.makerEn,country:r.country,items:[]});
   all.get(r.makerId).items.push(r);
 }
 for(const m of all.values()){
   m.profile=data.registry?.companies?.[m.id];
   m.site=data.registry?.sites?.[m.id];
   m.dossier=data.dossiers?.[m.id];
 }
 return [...all.values()];
}
function index({data,makers,events,forms,meta,sourcesFor,cases=[]}) {
 const {robots}=data;
 const notes=new Map(robots.map(r=>[r,events.filter(e=>e.r===r)]));
 const makerById=new Map(makers.map(m=>[m.id,m]));
 const names=new Map(makers.map(m=>[m,[...new Set([m.id,m.name,m.en,...(m.aliases||[])].map(fold).filter(Boolean))]]));
 const companyTerms=new Map(makers.map(m=>[m,[...names.get(m),m.kind,m.city?.name,m.city?.en,m.city?.region,m.country,m.site?.address,m.profile?.focus,m.dossier?.lead,...(m.dossier?.tracks||[]).map(t=>t.title)].map(fold).join(' ')]));
 const terms=new Map(), identities=new Map(), partners=new Map(), fields=new Map();
 const modelWords=new Set(robots.flatMap(r=>r.name.split(/\s+/).map(fold)));
 const brandWords=new Set([...names.values()].flat());
 for(const r of robots){
   const m=makerById.get(r.makerId);
   const serial=serialKeys(r,meta);
   const labels=[fold(r.name)],last=fold(r.name.split(/\s+/).at(-1));
   if(last!==labels[0]&&/[a-z]/.test(last)&&/\d/.test(last))labels.push(last);
   // 合并中文简称和型号，允许「海柔 A42T」与「海柔创新A42T」。
   identities.set(r,new Set([fold(r.id),fold(r.name),fold(r.nameEn),...serial,
     ...names.get(m).flatMap(name=>labels.map(label=>name+label))]));
   const linked=(data.relations||[]).filter(e=>e.models?.includes(r.id));
   fields.set(r,groups.filter(([,name,re])=>re.test(r.roles.join(' '))));
   const text=[
     r.country,window.LRFields?.role(r)||'',meta(r).reader?.skill||'',meta(r).reader?.intro||r.intro,...r.roles,...fields.get(r).map(g=>g[1]),
     ...forms(r).map(k=>types[k]),meta(r).body,...(meta(r).mobility||[]),
     ...notes.get(r).flatMap(e=>[e.title,e.detail,...(e.places||[]).flatMap(p=>[p.cityName,p.address])]),
     ...linked.filter(e=>e.kind==='customer').map(e=>e.partner),
     // The case book has already checked the model and event keys. An
     // article's publisher alone doesn't establish a customer relationship.
     ...cases.filter(c=>c.r===r&&c.robot===r.id)
       .flatMap(c=>[c.key,c.customer,...(c.aliases||[]),c.title,c.sector,c.stage])];
   const identity=[r.id,r.name,r.nameEn,...names.get(m)].map(fold).join(' ');
   terms.set(r,{identity,all:identity+' '+companyTerms.get(m)+' '+text.map(fold).join(' ')});
   partners.set(r,linked.filter(e=>(e.kind==='part'&&['component','supply'].includes(e.stage))||(e.kind==='customer'&&['deployed','delivered'].includes(e.stage))));
 }
 function exactModel(r,query) {
   const q=fold(query);
   return !!q&&identities.get(r).has(q);
 }
 function company(query) {
   const q=fold(query);
   if(!q)return;
   const exact=makers.find(m=>names.get(m).includes(q));
   if(exact||q.length<2||/\d/.test(q))return exact;
   const partial=makers.filter(m=>names.get(m).some(t=>t.startsWith(q)));
   return partial.length===1?partial[0]:undefined;
 }
 function find(query){
   const q=fold(query),serial=/^(?:rm(\d+)|(\d{3}))$/.exec(q);
   const tokens=(query||'').normalize('NFKC').replace(/(\p{Script=Han})([a-z\d])/giu,'$1 $2').split(/\s+/).map(fold).filter(Boolean);
   if(!tokens.length)return {items:robots,include:()=>true};
   if(serial)return {items:robots.filter(r=>meta(r).debut?.serial===Number(serial[1]||serial[2])),include:()=>false};
   const exact=robots.filter(r=>identities.get(r).has(q));
   if(exact.length){
     // Keep family variants and a complete model token (Galbot G1), never a
     // substring in a different code (R1 in MiR1350) or in a related story.
     const family=robots.filter(r=>!exact.includes(r)&&(fold(r.name).startsWith(q)||r.name.split(/\s+/).some(t=>fold(t)===q)));
     return {items:[...exact,...family],include:()=>false};
   }
   const brands=makers.filter(m=>names.get(m).includes(q));
   if(brands.length)return {items:brands.flatMap(m=>m.items),include:m=>brands.includes(m)};
   // Match a generation or variant in the product identity itself. Numbers
   // and model words from an unrelated event cannot complete a model name.
   const productQuery=tokens.length>1&&/\d/.test(q)&&tokens.some(t=>modelWords.has(t));
   const codes=productQuery?tokens.filter(t=>modelWords.has(t)||brandWords.has(t)||/^\d{1,3}$/.test(t)):[];
   const includes=text=>tokens.every(t=>text.includes(t));
   const priority=r=>fold(r.name).startsWith(q)?0:fold(r.name).includes(q)||fold(r.nameEn).includes(q)?1:2;
   const items=robots.filter(r=>{
     const {identity,all}=terms.get(r);
     return codes.every(t=>identity.includes(t))&&includes(all);
   }).sort((a,b)=>priority(a)-priority(b));
   return {items,include:m=>includes(companyTerms.get(m))};
 }
 const search=query=>find(query).items;
 function select(params){
   const get=k=>params.get(k);
   const category=m=>(!get('city')||get('city')===m.city?.id)&&(!get('focus')||
    (get('focus')==='research'&&m.dossier)||(get('focus')==='parts'&&m.kind==='核心部件')||
    (get('focus')==='makers'&&isManufacturer(m))||
    (get('focus')==='academic'&&m.kind==='科研机构')||
    (get('focus')==='models'&&m.kind?.includes('模型'))||(get('focus')==='machines'&&m.items.length));
   const {items,include}=find(get('q'));
   const matches=items.filter(r=>category(makerById.get(r.makerId))&&
      (!get('country')||get('country')===r.country)&&(!get('type')||forms(r).includes(get('type')))&&
      (!get('maker')||get('maker')===r.makerId)&&(!get('id')||get('id')===r.id)&&
      (!get('role')||r.roles.includes(get('role')))&&(!get('sector')||fields.get(r).some(g=>g[0]===get('sector'))));
   const hits=new Set(matches);
   const year=get('year');
   const news=events.filter(e=>hits.has(e.r)&&(!year||e.date.startsWith(year)));
   const inScope=m=>category(m)&&(!get('country')||m.country===get('country'))&&(!get('maker')||m.id===get('maker'));
   const included=m=>m.items.some(r=>hits.has(r))||
     (!m.items.length&&inScope(m)&&!['type','id','role','sector'].some(get)&&include(m));
   const companies=makers.filter(included), q=fold(get('q'));
   if(q){
     const order=[...new Set(matches.map(r=>r.makerId))];
     const priority=m=>!/\d/.test(q)&&names.get(m).some(n=>n.startsWith(q))?-2:[m.city?.name,m.city?.en].some(c=>fold(c)===q)?-1:
       m.items.length?order.indexOf(m.id):order.length;
     companies.sort((a,b)=>priority(a)-priority(b));
   }
   return {matches,news,companies,
     // Preserve the audit API without building a source index on every keystroke.
     get refs(){
       const refs=year?news.flatMap(e=>[e.source,...e.additionalSources||[]].map(id=>e.r.sources.find(s=>s.id===id))).filter(Boolean):matches.flatMap(sourcesFor);
       return [...new Map(refs.map(s=>[s.url,s])).values()];
     }
   };
 }
 function score(r,o){
   const common=o.roles.filter(t=>r.roles.includes(t)), same=o.makerId===r.makerId;
   const partner=partners.get(r).find(e=>partners.get(o).some(p=>p.kind===e.kind&&p.partner===e.partner));
   const adj=fields.get(r).find(g=>fields.get(o).includes(g));
   const shape=forms(o).some(t=>forms(r).includes(t));
   const reason=common.length?'共同用途 · '+common[0]:partner?(partner.kind==='customer'?'共同客户':'共同配件方')+' · '+partner.partner:
     same?'同厂商 · '+r.maker:adj&&shape?'同领域 · '+adj[1]:'';
   const rank=common.length*12+(partner?7:0)+(same?5:0)+(shape?2:0)+(adj?1:0);
   return {r:o,reason,rank,direct:!!(common.length||partner||same)};
 }
 const ranked=(a,b)=>b.rank-a.rank;
 function related(r){
   const peers=robots.filter(o=>o!==r).map(o=>score(r,o)).filter(x=>x.direct).sort(ranked);
   return peers.slice(0,5);
 }
 function neighbors(m){
   return makers.filter(o=>o!==m).map(o=>{
     const best=m.items.flatMap(r=>o.items.map(t=>score(r,t))).filter(x=>x.reason).sort(ranked)[0];
     const connected=(data.relations||[]).some(e=>e.maker===m.id&&e.partnerMakerId===o.id||e.maker===o.id&&e.partnerMakerId===m.id);
     return {m:o,rank:(connected?24:0)+(best?.rank||0)+Number(m.country===o.country)+Number(m.city&&m.city===o.city)*3};
   }).sort((a,b)=>b.rank-a.rank).slice(0,4).map(x=>x.m);
 }
 function readNext(e){
   const pool=[...notes.get(e.r),...related(e.r).flatMap(x=>notes.get(x.r))];
   const seen=new Set([e.activityId]);
   return pool.filter(a=>!seen.has(a.activityId)&&seen.add(a.activityId)).slice(0,3);
 }
 function rotate(items,n){
   const i=items.length?n%items.length:0;
   return items.slice(i).concat(items.slice(0,i));
 }
 function picks(choices,count,key=x=>x.makerId){
   const seen=new Set();
   const list=choices.filter(x=>!seen.has(key(x))&&seen.add(key(x)));
   return [...list,...choices.filter(x=>!list.includes(x))].slice(0,count);
 }
 function highlights(day,hasArt){
   const list=robots.filter(hasArt);
   const outlines=list.filter(r=>data.registry.machines[r.id]?.framing==='outline');
   // Always include an actual source for each featured machine.
   const front=['g1','spot','agibot-g2','figure03','x-square-quanta-x2']
     .map(id=>list.find(r=>r.id===id)).filter(r=>r&&data.presentation?.models?.[r.id]?.image?.slots?.includes("full"));
   const hero=picks([...front,...rotate(outlines.length?outlines:list,day).filter(r=>!front.includes(r))],5);
   const news=events.filter(e=>hasArt(e.r)&&e.places?.length);
   const stories=picks(rotate(news.length?news:events,day*5),3,e=>e.r.makerId);
   const featured=picks(rotate(list.filter(r=>!hero.includes(r)),day*7),5);
   const featuredBrands=front.slice(0,4).map(r=>makers.find(m=>m.id===r.makerId)).filter(Boolean);
   const brands=featuredBrands.length===4?featuredBrands:picks(rotate(makers,day*3),4,m=>m.country);
   return {hero,stories,featured,brands};
 }
 return {company,exactModel,search,select,related,neighbors,readNext,highlights};
}
// A compact, evidence-only reader for profiles that have no edited dossier yet.
// Only existing model facts or single disclosed relationships can appear here.
const specNames=new Map([
 ['产品页标称载荷','标称载荷'],['官网最大负载','最大负载'],['产品页所列模型','关联模型'],
 ['披露的语言示例','语言示例'],['手册最大载荷','最大载荷'],['厂商标称运行时间','标称运行时间']
]);
const specLabel=s=>specNames.get(s.label)||s.label;
function reading(m,industry,product){
 if(m.dossier)return m.dossier;
 const tracks=[],sources=[];
 function add(id,title,text,scope,models,docs,edge){
   if(!text||!docs.length||docs.some(s=>!s?.url))return;
   const refs=docs.map((source,i)=>{
     let ref=sources.find(s=>s.url===source.url);
     if(!ref){
       ref={id:'ref-'+id+(i?'-'+i:''),url:source.url,title:source.title,publisher:source.publisher};
       sources.push(ref);
     }
     return ref.id;
   });
   tracks.push({id,title,text,scope,models,refs:[...new Set(refs)],edge});
 }
 const documents=(r,item)=>[item.source,...(item.additionalSources||[]),...(item.conflictSource?[item.conflictSource]:[])]
   .map(key=>r.sources.find(s=>s.id===key));
 const event=m.news?.[0];
 if(event){
   add('field','机型进展',event.detail,event.date+' · '+event.r.name+' · '+event.title,[event.r.id],documents(event.r,event));
 }
 const rows=industry.nodes.get(m.id)?.rows||[];
 for(const kind of ['customer','part','partner','capital']){
   const match=rows.filter(e=>e.kind===kind&&!e.roundId&&!e.conflict).sort((a,b)=>
     Number(!a.date)-Number(!b.date)||String(b.date).localeCompare(String(a.date)))[0];
   if(!match)continue;
   const ref=match.maker===m.id?match.models:[];
   const note=[industry.stages[match.stage],match.label,match.date&&[industry.dateLabel(match),match.date].filter(Boolean).join(' ')].filter(Boolean).join(' · ');
   add(kind,industry.types[kind],match.detail,note,ref,[match],match.id);
 }
 if(tracks.length<3){
   const robot=m.items.find(r=>r!==event?.r)||m.items[0];
   if(robot){
     const source=product(robot);
     // Conflicting or multi-document values need the full model context.
     const specs=robot.specs.filter(s=>s.source===source?.id&&!s.conflictSource&&!s.additionalSources?.length&&!/待核|未知/.test(s.value)).slice(0,2);
     if(specs.length)add('product','产品规格',specs.map(s=>specLabel(s)+'　'+s.value).join('　/　'),robot.name,[robot.id],specs.flatMap(s=>documents(robot,s)));
   }
 }
 return {tracks,sources,lead:'',milestones:[]};
}
root.AtlasResearch={init,index,groups,types,companies,reading,specLabel,isManufacturer,serialKeys};
})(globalThis);

;
// LR-1 editorial choices. Bind by model ID and original label, never by array order.
// An approved short label only changes presentation. The source and full value stay available.
(() => {
'use strict';
const roles = {
  "optimus": "重复作业",
  "g1": "运动控制",
  "stretch": "纸箱卸货",
  "stretch3": "远程操控",
  "agibot-g2": "产线分拣",
  "ubtech-walker-s1": "产线搬运",
  "ubtech-walker-s": "装配质检",
  "galbot-g1": "商品取放",
  "dobot-atom": "精细操作",
  "figure03": "家务操作",
  "apollo": "物料搬运",
  "otto-1500": "重载搬运",
  "jackal": "户外导航",
  "pal-tiago": "移动操作",
  "pal-tiago-pro": "双臂操作",
  "exotec-skypod": "攀架取箱",
  "ameca": "表情互动",
  "iit-icub3": "远程操控",
  "iit-r1": "家庭服务",
  "nao6": "编程教学",
  "neura-4ne1-mini": "语音交互",
  "kuka-kmr-iisy": "工业装配",
  "ds-sally": "试样运输",
  "lely-juno": "自动推料",
  "lely-juno-max": "自动推料",
  "toyota-hsr": "居家辅助",
  "robotis-tb3-burger": "导航研究",
  "robotis-tb3-waffle-pi": "视觉导航",
  "lionsbot-r3-vac": "地毯吸尘",
  "lionsbot-r3-scrub-pro": "通道洗地",
  "lionsbot-r5": "自动洗地",
  "lionsbot-s3": "地面清扫",
  "milvus-robotics-seit-f1500s": "托盘堆垛",
  "prospr": "果园喷洒",
  "csir-voyager": "导航研究",
  "uniccon-omeife": "多语对话",
  "pucp-qhali": "远程沟通",
  "geekplus-p800r": "货架搬运",
  "geekplus-p1200r": "货架搬运",
  "hai-robotics-a42t": "高位取箱",
  "hai-robotics-a42d": "货箱存取",
  "gausium-scrubber-50": "自动洗地",
  "x-square-quanta-x2": "双臂操作",
  "deep-m20": "越障巡检"
};
const choices = {
  g1:['站立高度','含电池重量','标称续航'],
  figure03:['机体高度','重量','标称续航'],
  digit:['五代身高','五代重量','五代负载'],
  'agibot-g2':['双臂负载','整机重量','标称续航'],
  'x-square-quanta-x2':['机体高度','双臂负载','手臂可达距离'],
  spot:['官网最大负载','含电池重量','平均续航'],
  'deep-m20':['持续运行负载','含电池重量','标称负载续航'],
  'hai-robotics-a42t':['最高取箱高度','高位单箱载荷','最多同时携带'],
  'otto-1500':['官网最大负载','运行时间（90% 至 10%）','充电时间（10% 至 90%）'],
  'exotec-skypod':['最高速度','最大载重'],
  h2:['站立高度','含电池重量','标称续航'],
  r1:['站立高度','含电池重量','标称续航'],
  'agibot-x2-neo':['站立高度','重量','本体自由度'],
  'agibot-a2-ultra':['高度','净重','单臂额定负载'],
  'agibot-d1-pro':['有效负载','含电池重量','标称运行时间'],
  'deep-x30':['有效负载','整机重量','机体防护'],
  'deep-lite3':['本体自由度','空载续航','充电时间'],
  'fourier-gr3':['高度','重量','单臂负载上限'],
  'rb-kairos-plus':['UR7e 臂负载','UR7e 臂展'],
  'husky-a300':['40 Ah 版允许负载','40 Ah 版整机重量','40 Ah 版全地形允许负载'],
  'lely-discovery-c2':['清理方式','补能方式'],
  'ds-sally':['机体最大载荷','检测中心单次载荷上限'],
  'robotis-tb3-burger':['最大载荷','整机重量（含电池）','最大直线速度'],
  'robotis-tb3-waffle-pi':['最大载荷','整机重量（含电池）','最大直线速度'],
  'addverb-zippy-10':['法国项目首批机队','法国项目上件站'],
  'milvus-robotics-seit1500s':['最高速度','标称运行时间'],
  'geekplus-p1200r':['手册最大载荷','最大举升高度'],
  'rainbow-rbq-10':['负载','最大跑步速度'],
  'iit-r1':['平均续航'],
  'locus-array':['车队调度','货位适配'],
  'quicktron-m150':['额定载荷','举升高度','标称续航'],
  'lionsbot-r3-vac':['标称清洁效率','最长运行时间','机重'],
  'lionsbot-r3-scrub-pro':['标称清洁效率','最长运行时间','机重'],
  'lionsbot-r5':['标称清洁效率','清洁宽度','机重'],
  'lionsbot-s3':['标称清洁效率','清洁宽度','机重'],
  'otto-600':['首发版负载','首发版最高速度','首发版防护等级'],
  'otto-1200':['首发版负载','首发版最高速度'],
  'lely-juno':['直径','运行速度','最大坡度'],
  'kuka-kmp-1500p':['最大载荷','顶升高度','载货最高速度'],
  'kuka-kmp-600p':['最大载荷','顶升高度','载货最高速度'],
  'pudu-bellabot-pro':['最大载荷','单层载荷','空载续航'],
  'pudu-bellabot':['最大载荷','单层载荷','空载续航']
};
const editions = {
  digit:'五代预估', stretch:'第二代', 'rb-kairos-plus':'UR7e', 'husky-a300':'40 Ah 版',
  'otto-600':'首发版', 'otto-1200':'首发版','otto-lifter':'首发版', jackal:'早期版',
  apollo:'发布版',phoenix:'首发版',ameca:'第二代','iit-ergocub':'展示机',pepper:'发布版',
  'addverb-zippy-10':'法国项目'
};
const labels = {
  高:'站立高度|机身高度|高度|机体高度|身高|发布版身高|首发版身高|五代身高|第二代高度|展示机身高|发布版高度|高度范围',
  重:'含电池重量|净重|机体重量|机身重量|整机重量|重量|机重|五代重量|发布版重量|首发版重量|整机重量（含电池）|第二代重量|展示机重量|早期版自重|40 Ah 版整机重量|车体重量|整备质量|自重',
  最大载重:'首发版最大负载|早期版最大负载|官网最大负载|最大载荷|最大负载|最大载重|手册最大载荷|机体最大载荷',
  载重:'标称负载|负载|载重|载荷|搬运负载|产品页标称载荷|首发版负载|40 Ah 版允许负载|五代负载|有效负载|搬运能力',
  额定:'额定载荷|额定负载', 持续负载:'持续负载|持续运行负载',额外负载:'额外负载',
  单臂:'单臂负载',单臂额定:'单臂额定负载',单臂上限:'单臂负载上限',双臂负载:'双臂负载',
  单手:'单手载荷',单层:'单层载荷',自由度:'自由度|本体自由度|标准版自由度|全身自由度',
  单手自由度:'单手自由度',前臂自由度:'前臂自由度',单臂自由度:'单臂自由度',双臂自由度:'双臂自由度',
  续航:'标称运行时间|标称续航|电池续航|电池运行时间|标称行驶时间',平均续航:'平均续航',
  负载续航:'标称负载续航',行走续航:'行走续航',空载续航:'空载续航',最长续航:'最长续航|单次运行|最长运行时间',
  运行:'运行时间（90% 至 10%）',充电:'充电时间（10% 至 90%）|充电时间',充满:'充满时间',电池:'电池容量',
  最高速:'最高速度|最高移动速度|最高运行速度|最高直线速度|最大速度|首发版最高速度|早期版最高速度|最高行驶速度',
  速度:'标称移动速度|标称行驶速度|首发版行驶速度|运行速度',步速:'步行速度',跑速:'跑步速度',最高跑速:'最大跑步速度',
  载货最高速:'载货最高速度',防护:'机体防护|首发版防护等级',换电:'自主换电',
  取箱高度:'最高取箱高度',高位单箱:'高位单箱载荷',最多:'最多同时携带',顶升:'顶升高度|举升高度',
  最高举升:'最大举升高度|最大起升高度|最高举升',举升:'起升能力|发布版举升能力',作业高度:'搬运作业高度',
  效率:'清洁效率|标称清洁效率',洗地续航:'洗地续航',清洁宽度:'清洁宽度',最高效率:'最高清洁效率',
  机宽:'宽度|最大车宽',直径:'直径|机体直径',清洁:'清理方式',通行宽度:'最小通行宽度',
  平地上限:'平地最大载重',过坎上限:'斜坡或门槛最大载重',舱容:'储物舱容积',额外载荷:'平台额外载荷',
  轮距:'轮距',离地:'离地间隙',空重:'无载荷重量',实测负载:'实测负载',
  功率:'驱动输出',导航:'导航方式',规划:'任务规划',协作:'协作系统',力反馈关节:'力反馈伺服关节',
  感知:'环境感知',步态:'步态',控制频率:'精细动作控制频率',底座:'移动配置',目标:'控制目标',
  单次续航:'单次续航',单次上限:'检测中心单次载荷上限',车队调度:'车队调度',机械臂:'机械臂配置',
  每日最长:'每日工作时间',算力平台:'平台计算硬件',腕部可达:'臂展至腕部',臂展:'UR7e 臂展',
  臂负载:'UR7e 臂负载',伸臂负载:'单臂伸直负载',越障:'台阶高度',场地:'适用场地',
  腰部转角:'腰部旋转范围',最大高度:'最大高度',动作:'第二代驱动动作',主控:'主控',
  单次作业:'连续工作时间',可达:'手臂可达距离',控制端:'控制终端',传感器:'主要传感器',驱动轮:'驱动轮数量',
  调度:'调度接口',模式:'清洁模式',操作:'操作方式',首批:'法国项目首批机队',上件站:'法国项目上件站',
  任务:'任务范围',交流:'沟通方式|交互方式',感知方式:'感知方式',语言:'披露的语言示例',
  系统:'配套软件',货架:'货架布置',研发:'合作训练项目',RFID:'RFID 读写器',充电方式:'补能方式',
  直线速度:'最大直线速度',较前代:'相对前代高度|机身变化',模型:'感知与动作模型',试运速度:'园区试运速度',定位:'定位与导航',
  通行:'通行方式',双向最高速:'双向最高速度',驱动:'驱动方式',续航上限:'满载作业时间',
  货舱:'独立舱位',电池类型:'电池类型',循环寿命:'标称循环寿命',点位:'货位适配',载具:'末端执行器',
  触屏:'触摸屏',轴数:'活动轴数',躯干行程:'躯干行程',巡检载荷防护:'巡检载荷防护',感知硬件:'感知',
  升降:'升降机构',转向:'转向方式',设备:'视觉设备',爬坡上限:'最大坡度',续航时长:'二代标称续航'
};
const short = new Map();
for(const [caption,group] of Object.entries(labels))for(const key of group.split('|'))short.set(key,caption);
function format(id,s,n){
  let value = s.value.trim(), label = short.get(s.label);
  const raw = value;
  const unit = (number,u,digits=1) => {
    const rounded = Number(number.toFixed(digits));
    return (Math.abs(number-rounded)>.00001 || /约/.test(raw) ? '≈' : '')+rounded+' '+u;
  };
  if(id==='apollo-2' && s.label==='移动配置')return ['底座',value.replace(/底座$/,'')];
  if(id==='apollo-2' && s.label==='电池更换')return ['供电',value.replace('支持更换','可换')];
  if(id==='ubtech-walker-c1' && s.label==='环境感知')return ['感知',value.replace(/感知$/,'')];
  if(id==='ubtech-walker-c1' && s.label==='动作控制' && value==='内置动作库，可定制')return ['动作库','可定制'];
  if(id==='pal-tiago' && s.label==='机械臂自由度')return ['单臂自由度',value.replace(/^单臂 /,'')];
  if(id==='moxi' && s.label==='操作机构')return ['操作',value];
  if(id==='eirabot-v4' && s.label==='相对前代加速度')return ['加速度',value.replace('达到前代的 ','前代的')];
  if(id==='wiigo' && s.label==='移动模式')return ['移动',value.replace('跟随使用者','跟随')];
  if(id==='wiigo' && s.label==='感知方式')return ['感知',value];
  if(id==='uniccon-omeife' && s.label==='披露的语言示例')return ['语言',value.split('、').slice(0,2).join('、')+'等'];
  if(id==='spot' && s.label==='官网最大负载')return ['挂载','≤'+value.split('（')[0]];
  if(id==='spot' && s.label==='平均续航')label='续航';
  if(id==='agibot-g2' && s.label==='双臂负载')return ['双臂额定',value.match(/^额定 ([\d.]+ kg)，峰值/)?.[1]];
  if(id==='x-square-quanta-x2' && s.label==='双臂负载')return ['双臂最大',value.match(/^最大 ([\d.]+ kg)$/)?.[1]];
  if(id==='digit')value=value.replace(/^预计约? /,'≈').split('（')[0];
  if(id==='digit' && n?.unit==='m')return ['高','≈'+Math.round(n.value*100)+' cm'];
  if(label==='高' && n?.unit==='m' && !/[–至]/.test(value) && !/低于|超过|≥|≤/.test(value))
    return ['高', unit(n.value*100,'cm',/[英寸]/.test(value)?0:1)];
  if(n?.unit==='kg' && /磅| lb/.test(value))return [label,unit(n.value,'kg')];
  if(s.label==='最高举升' && n?.unit==='m')return [label,unit(n.value*100,'cm')];
  if(s.label==='最高车速' && n?.unit==='m/s')return ['最高速',unit(n.value,'m/s')];
  if(s.label==='最大载重' && id==='rapyuta-pa-amr')return ['含箱上限',value.split('（')[0]];
  if(s.label==='满载作业时间')return ['满载最长',value.replace('最长 ','').replace(' 小时',' h')];
  if(s.label==='相对前代高度')return ['高度较前代',value.replace('降低 ','−')];
  if(s.label==='机身变化')return ['较前代减重',value.replace('较上一代减重 ','')];
  if(s.label==='触摸屏')value=value.split('，')[0];
  if(s.label==='自主换电')value='≤'+value.replace('内','');
  if(s.label==='升降机构')return ['升降机构',value];
  if(s.label==='通行方式')label='乘梯';
  if(label==='高' && value.includes('英寸（约'))value='≈'+value.split('约 ')[1].split('）')[0];
  if(s.label==='单臂负载上限' && /（/.test(value))return [];
  if(s.label==='台阶高度' && /（/.test(value))return [];
  if(s.label==='单臂负载' && /不含/.test(value))return [];
  if(id==='stretch' && s.label==='二代标称峰值')return ['多箱峰值',value.split('（')[0].replace('小时','h')];

  if(id==='go2' && s.label==='站立尺寸')return ['站立',value.replaceAll(' × ','×')];
  if(id==='limx-oli' && s.label==='自由度')return ['主动自由度',value.split('（')[0]];
  if(id==='husky-a300' && s.label==='40 Ah 版全地形允许负载')label='全地形';
  if(s.label==='最高速度' && value.includes('（'))return [];
  if(s.label==='最大载重' && value.includes('（'))return [];
  if(s.label==='单次运行'||s.label==='每日工作时间')value=value.replace(/^最长 /,'');
  if(s.label==='电池运行时间')value=value.replace(/^标称 /,'');
  if(id==='deep-lite3' && s.label==='空载续航')value=value.replace('运动状态下 ','');
  if(s.label==='最高速度' && value.includes('空载'))return ['载货最高速',value.match(/载货 ([\d.]+ m\/s)$/)?.[1]];
  value=value.replace(/^最高 /,'≤').replace(/^至少 /,'≥').replace(/^低于 /,'<').replace(/^约 /,'≈').replace(/^超过 /,'>')
    .replace(/([≥≤]) /,'$1').replace(/ 小时/g,' h').replace(/ 分钟/g,' min').replace(/英里\/小时/,'mph');
  if(!label || value.length>14 || /（|，|。|／|未知|待核|冲突|未说明|未披露|约 |差异|^预计/.test(value))return [];
  return [label,value];
}
function read(r,model){
  const ordered=choices[r.id]||r.specs.map(s=>s.label);
  const result=[];
  for(const key of ordered){
    const i=r.specs.findIndex(s=>s.label===key),s=r.specs[i];
    if(!s||s.conflictSource||!s.source||!r.sources.some(k=>k.id===s.source))continue;
    const [label,value]=format(r.id,s,model.specs[i]?.normalized);
    if(label && value)result.push({label,value,spec:s});
    if(result.length===3)break;
  }
  return result;
}
window.LRFields=Object.freeze({
  read,edition:id=>editions[id]||'',
  role:r=>roles[r.id]||window.ROBOMON.registry.machines[r.id].role,
});
})();

;
// LR-1 · dark AR collector cards. Shared by the catalogue and the ten-card review.
(() => {
'use strict';
const data=window.ROBOMON;
const esc=value=>String(value).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));
const ICONS = {
  humanoid: '<circle cx="12" cy="4.2" r="2.2"/><path d="m3.5 14 2.8-5.8 5.7 1 5.7-1 2.8 5.8m-12.5-4.8.9 4.8-1.9 6.8m8.4-11.6-.9 4.8 1.9 6.8m-7.4-6.8h5.4"/>',
  quadruped: '<path d="M4 6.5h14.5l3 2.8-2 2.8h-2.8l-2-1.8H9l-2 1.8H2.5zm1 3.8-2 4.8 1 4.9m3.8-7.7 2 2.9-1 4.2m8.7-7.1 2.8 3.8-1 4.5m-4.8-8.3-1.8 3.9 1 3.9"/>',
  wheeled: '<path d="M4 13h16l2 4.5H2zm4-1 4.5-4.8-2.8-3.5-4.5 1.8m0 0-1.8 3.8 3.8-1m5.8-.8 2.8 4.5"/><circle cx="6.2" cy="19" r="2.1"/><circle cx="17.8" cy="19" r="2.1"/>',
  star: '<path fill="currentColor" stroke="none" d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z"/>'
};
const FORM_ORB = {
  humanoid: ['#38bdf8', '#0284c7'],
  quadruped: ['#fbbf24', '#c2410c'],
  wheeled: ['#fb7185', '#be123c']
};
const CONTACTS = {
  spot: [[427,730,82,19],[525,826,88,20],[841,699,82,19],[958,768,92,21]],
  digit: [[308,938,67,13],[503,938,67,13]]
};

const shortNames={
  honda:'HONDA', toyota:'TOYOTA', kawasaki:'KAWASAKI', iit:'IIT', pucp:'PUCP',
  sony:'SONY', ubtech:'UBTECH', '1x':'1X', unitree:'UNITREE', agibot:'AGIBOT', 'x-square':'X SQUARE', 'rockwell-automation':'ROCKWELL',
  'deep-robotics':'DEEP ROBOTICS', 'hai-robotics':'HAI ROBOTICS', 'boston-dynamics':'BOSTON DYNAMICS'
};
const crops={spot:'266 125 958 750',digit:'136 44 532 914'};
const sceneKeys={'agibot-g2':'agibot-g2-lab'};
let sequence=0;
function orb(form){
  return `<span class="orb" data-form="${esc(form)}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${ICONS[form]}</svg></span>`;
}
function silhouette(id,p,url){
  const uid='lr-'+(++sequence),[x,y,x1,y1]=p.box;
  const view=crops[id]||[x,y,x1-x,y1-y].join(' ');
  const pads=(CONTACTS[id]||[]).map(([cx,cy,rx,ry])=>
    `<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#sh-${uid})" opacity="0.92"/>`).join('');
  return `<svg class="c-fg-svg" viewBox="${view}" preserveAspectRatio="xMidYMax meet">
    <defs>
      <radialGradient id="sh-${uid}"><stop offset="0%" stop-color="#06090f" stop-opacity="0.88"/><stop offset="55%" stop-color="#06090f" stop-opacity="0.38"/><stop offset="100%" stop-color="#06090f" stop-opacity="0"/></radialGradient>
      <clipPath id="cp-${uid}"><path clip-rule="evenodd" d="${esc(p.path)}"/></clipPath>
      <filter id="fl-${uid}" x="-10%" y="-10%" width="120%" height="120%"><feDropShadow dx="0" dy="10" stdDeviation="10" flood-color="#050810" flood-opacity="0.6"/></filter>
    </defs>${pads}
    <image href="${esc(url(p.src))}" width="${p.width}" height="${p.height}" clip-path="url(#cp-${uid})" filter="url(#fl-${uid})"/>
  </svg>`;
}
// Horizontal focal points in the original scenes at 5:7. Keep real interactions
// intact when tools, other equipment, or the camera hide part of the machine.
const sceneFocus={
  figure02:52.5,figure03:55,stretch:47,'ubtech-walker-s2':85,'ubtech-walker-s1':88,
  'ubtech-walker-s':54,'fourier-gr2':56,'locus-array':84,moxi:77,'vecna-afl':88,
  'exotec-skypod':57,'iit-ergocub':79,'kuka-kmp-1500p':51,'kuka-kmr-iisy':43,
  mir250:61,'ds-sally':96,'kawasaki-kaleido':36,'itri-cubot-one':82,
  'addverb-zippy-10':54,'milvus-robotics-seit1500s':16,'milvus-robotics-seit300s':47,
  'hai-robotics-a42d':84
};
function art(r,maker,base,illustrated){
  const url=src=>src.startsWith('assets/')?base+src:src;
  const id=r.id, media=window.PHOTOS?.[id], plates=window.LR1Art;
  const print=(id==='g1'||illustrated)&&window.RobomonField?.editions[id]?.artwork?.card;
  const img=(src,cls)=>`<img loading="lazy" alt="" class="${cls}" src="${esc(url(src))}">`;
  if(print)return {bg:img(print,'c-print'),fg:'',kind:'print'};
  const action=plates.actions[id];
  if(action||Object.hasOwn(sceneFocus,id)){
    const src=action?.src||r.photo?.src||media?.src;
    if(src)return {bg:img(src,'lr-scene'),fg:'',kind:action?'action':'scene'};
  }
  const scene=sceneKeys[id]||r.makerId;
  const env=plates.scenery[scene]||data.environments[scene]||data.scenes[scene]||window.AtlasArt.environment(maker);
  const bg=env?img(env.src,'c-env'):`<div class="c-bg-grad"></div><div class="c-bg-watermark">${window.AtlasArt.mark(maker)}</div>`;
  const full=data.presentation.models[id].image.slots.includes('full');
  const kind=!media&&!r.photo?'missing':full?'whole':'close';
  const edge=plates.edges[id];
  let subject;
  if(edge && edge.sha256===r.photo?.sha256)subject=silhouette(id,{...edge,src:r.photo.src},url);
  else if(media?.path)subject=silhouette(id,media,url);
  else if(r.photo){
    if(!window.AtlasPortraits.isCutout(r))return {bg:img(r.photo.src,'lr-scene'),fg:'',kind:'scene'};
    subject=window.AtlasPortraits.render({...r,photo:{...r.photo,src:url(r.photo.src)}},'full',data.registry.machines[id],esc)
      .replace('fetchpriority="high"','loading="lazy"');
  }else subject='<span class="c-missing">暂无公开图</span>';
  const shadow=full&&!CONTACTS[id]?'<div class="lr-contact"></div>':'';
  const fg=`<div class="lr-stage lr-${kind} lr-${esc(r.type)}">${shadow}${subject}</div>`;
  return {bg,fg,kind,scene:env?scene:''};
}
function card(r,{base='',href,house,illustrated=false}={}){
  const model=data.presentation.models[r.id],maker={id:r.makerId,name:r.maker,en:r.makerEn};
  const {color}=window.AtlasArt.visual(maker);
  const {bg,fg,scene,kind}=art(r,maker,base,illustrated);
  const forms=model.forms||[r.type], body=model.body.replace(/机器人$/,'');
  const serial=model.debut?.serial?String(model.debut.serial).padStart(3,'0'):'';
  const year=model.debut?.date?.slice(0,4);
  const code=serial?'RM-'+serial:'';
  const fields=window.LRFields.read(r,model),role=window.LRFields.role(r);
  const english=shortNames[r.makerId]||r.makerEn;
  const makerName=[r.maker,english.toLowerCase()===r.maker.toLowerCase()?'':english,window.LRFields.edition(r.id)].filter(Boolean).join(' · ');
  const nameLen=Array.from(r.name).reduce((n,ch)=>n+(/[\u2E80-\uFFFF]/.test(ch)?1.85:1),0);
  const ns=nameLen>18?15.5:nameLen>14?18:nameLen>10?23:nameLen>7?27:nameLen>4?31:37;
  const label=esc([makerName,r.name,code,body,role,...fields.map(f=>f.label+f.value)].filter(Boolean).join(' · '));
  const key=esc(r.id),title=esc('查看'+r.maker+'的厂商档案');
  const hit=href?`<a class="lr-hit" data-key="card-${key}" href="${esc(href)}" aria-label="${label}"></a>`
    :`<button class="lr-hit" type="button" aria-label="查看 ${esc(r.name)} 卡背"></button>`;
  const brand=house?`a data-key="house-${key}" href="${esc(house)}" title="${title}" aria-label="${title}"`:'div';
  const specs=fields.map(f=>`<span><em>${esc(f.label)}</em><b>${esc(f.value)}</b></span>`).join('<i class="airy-dot"></i>');
  return `<article class="lr-shell" data-id="${key}" data-art="${kind}" data-ns="${ns}"${scene?' data-card-scene="'+esc(scene)+'"':''}>
    ${hit}
    <div class="c-card">
      <div class="c-inner">
        <div class="c-bg" aria-hidden="true">${bg}</div>
        <div class="c-fg" aria-hidden="true">${fg}</div>
        <div class="c-atmo"></div>
        <svg class="c-frame" viewBox="0 0 308 436" fill="none" aria-hidden="true">
          <path d="M7 25 V7 H31 M277 7 H301 V25 M7 411 V429 H31 M277 429 H301 V411" stroke="${esc(color)}" stroke-opacity="0.62" stroke-width="1.4"/>
        </svg>
        <div class="c-top">
          <${brand} class="c-pill-l${code?'':' no-serial'}">
            <div class="c-hex">${window.AtlasArt.mark(maker)}</div>
            ${code?`<span class="c-serial">${code}</span>`:''}
          </${house?'a':'div'}>
          <div class="c-pill-r">
            <span class="c-type">${esc(body)}</span>
            <span class="c-orbs" aria-hidden="true">${forms.map(orb).join('')}</span>
          </div>
        </div>
        <div class="bot">
          <div class="g-maker">${esc(makerName)}</div>
          <div class="r1">
            <div class="g-name">${esc(r.name)}</div>
            <div class="role-r"><svg class="g-star" viewBox="0 0 24 24" aria-hidden="true">${ICONS.star}</svg><span>${esc(role)}</span></div>
          </div>
          <div class="g-beam-edge"></div>
          <div class="r2${year?'':' no-arch'}">
            ${year?`<div class="archive-tag">${serial?`<span class="index">${serial}<span class="sep">/</span>${data.robots.length}<span class="sep">·</span></span>`:''}<span class="yr">${esc(year)}</span></div>`:''}
            <div class="airy-specs">${specs}</div>
          </div>
        </div>
      </div>
    </div>
  </article>`;
}
const byId=new Map(data.robots.map(r=>[r.id,r]));
// Measure the actual typeface once per change of column width. A compact
// footer omits the repeated serial, never the year or a unit of measurement.
let observer;
function fit(rows){
  const visible=rows.filter(el=>el.clientWidth>0);
  for(const el of visible)el.classList.remove('compact','stacked');
  const wrap=el=>{
    const specs=el.lastElementChild;
    return specs.offsetTop>el.offsetTop+3||specs.clientHeight>20;
  };
  const compact=visible.filter(wrap);
  for(const el of compact)el.classList.add('compact');
  const stacked=compact.filter(wrap);
  for(const el of stacked)el.classList.add('stacked');
  // Read the actual two caption heights before writing. A stacked parameter
  // row must not cover feet on a narrow card.
  const frames=visible.map(el=>{
    const card=el.closest('.lr-shell');
    return [card,card.querySelector('.c-top').offsetHeight,card.querySelector('.bot').offsetHeight];
  });
  for(const [card,head,foot] of frames){
    card.style.setProperty('--lr-header',(head+5)+'px');
    card.style.setProperty('--lr-clearance',(foot+5)+'px');
  }
}
function mount(root){
  observer?.disconnect();
  if(typeof ResizeObserver==='function'){
    observer=new ResizeObserver(entries=>fit(entries.map(e=>e.target.querySelector('.r2'))));
  }
  for(const el of root.querySelectorAll('.lr-shell')){
    const r=byId.get(el.dataset.id);
    const {color,ink}=window.AtlasArt.visual({id:r.makerId,name:r.maker,en:r.makerEn});
    el.style.setProperty('--tone',color);
    el.style.setProperty('--shade',ink);
    el.style.setProperty('--ns',el.dataset.ns+'px');
    if(Object.hasOwn(sceneFocus,r.id))el.style.setProperty('--lr-focus',sceneFocus[r.id]+'%');
    if(el.dataset.cardScene){
      const scene=el.dataset.cardScene;
      const env=window.LR1Art.scenery[scene]||data.environments[scene]||data.scenes[scene]||window.AtlasArt.environment({id:scene});
      if(Number.isFinite(env?.focus))el.style.setProperty('--lr-horizon',env.focus+'%');
      if(env?.model==='SVG')el.classList.add('lr-vector');
    }
    const svg=el.querySelector('.lr-whole .c-fg-svg');
    if(svg){
      const [, ,w,h]=svg.getAttribute('viewBox').split(' ').map(Number);
      el.style.setProperty('--lr-ratio',String(h/w));
    }
    if(observer)observer.observe(el);
    const orbs=el.querySelectorAll('.orb');
    for(const orb of orbs){
      const [c1,c2]=orbs.length>1?FORM_ORB[orb.dataset.form]:[color,ink];
      orb.style.setProperty('--o1',c1);
      orb.style.setProperty('--o2',c2);
    }
  }
  if(!observer)fit([...root.querySelectorAll(".lr-shell .r2")]);
}
window.LR1=Object.freeze({card,mount});
})();

;
(() => {
'use strict';
const $ = (sel, el=document) => el.querySelector(sel);
const app = $('#app'), bar = $('#bar'), search = $('#search'), info = $('#info');
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const data = window.ROBOMON;
if ((!data?.robots?.length&&!data?.organizations?.length) || data.schemaVersion !== 1) {
  app.innerHTML='<div class="wrap empty">图鉴快照缺失或版本不兼容。请刷新重试。</div>';
  return;
}
const robots=data.robots;
const snapshot=window.AtlasResearch.init(data);
const {robot:getRobot,meta,forms,product,events}=snapshot;
const eventKey=e=>e.eventKey, eventGroup=e=>e.activityId;
// The offline HTML embeds image data. Decode each embedded image on first use
// into a short, reusable Blob URL instead of blocking initial startup on all 139 photos.
function lazyImage(holder){
 const src=holder?.src;
 if(!src?.startsWith('data:image/'))return;
 let rawSrc=src;
 Object.defineProperty(holder,'src',{
  configurable:true,enumerable:true,
  get(){
   if(typeof URL==='undefined'||typeof URL.createObjectURL!=='function')return rawSrc;
   const comma=rawSrc.indexOf(','),semi=rawSrc.indexOf(';');
   if(comma<0||semi<5||semi>comma)return rawSrc;
   const mime=rawSrc.slice(5,semi),raw=atob(rawSrc.slice(comma+1)),bytes=new Uint8Array(raw.length);
   for(let i=0;i<raw.length;i++)bytes[i]=raw.charCodeAt(i);
   const url=URL.createObjectURL(new Blob([bytes],{type:mime}));
   rawSrc='';
   Object.defineProperty(holder,'src',{value:url,writable:true,enumerable:true,configurable:true});
   return url;
  }
 });
}
for(const r of robots)lazyImage(r.photo);
for(const env of Object.values(data.environments||{}))lazyImage(env);
for(const scene of Object.values(data.scenes||{}))lazyImage(scene);
for(const group of [window.LR1Art.actions,window.LR1Art.fullPhotos]){
 for(const image of Object.values(group))lazyImage(image);
}
const registry=data.registry||{};
const machine=r=>registry.machines?.[r.id]||{role:r.roles[0],framing:r.photo?'studio':window.PHOTOS?.[r.id]?'outline':'missing',focus:50};
const role=r=>machine(r).role;
const skill=r=>meta(r).reader?.skill||'';
const intro=r=>meta(r).reader?.intro||r.intro;
const {specLabel}=window.AtlasResearch;
const pickRoles=r=>[role(r),...r.roles.filter(t=>t!==role(r))];
const body=r=>meta(r).body||types[r.type];

const layoutOf=r=>r?'mode-'+(r.photo&&window.AtlasPortraits?.isCutout?.(r)?'cutout':machine(r).framing):'mode-organization';
const isolated=r=>!!r&&(!!window.PHOTOS?.[r.id]||window.AtlasPortraits?.isCutout?.(r));
const renderModel=r=>window.PHOTOS?.[r.id]?.portrait;

const {types,groups}=window.AtlasResearch;
const pad=(n,width=3)=>String(n).padStart(width,'0');
const releaseNumber=r=>meta(r).debut?.serial;
const cardCode=r=>releaseNumber(r)?'RM-'+pad(releaseNumber(r)):'';
const firstAppearance=r=>{
 const d=meta(r).debut;
 if(!d)return '<span class="date-unknown">待核</span>';
 const date=`<time datetime="${d.date}">${d.date.replaceAll('-','.')}</time>`;
 return d.source?`<button data-debut aria-haspopup="dialog" aria-label="${d.date}，查看首次公开出处">${date}<span>出处</span></button>`:date;
};
const debutOrder=(a,b)=>(releaseNumber(a)??Number.MAX_SAFE_INTEGER)-(releaseNumber(b)??Number.MAX_SAFE_INTEGER)||a.id.localeCompare(b.id,'en');
const distinct=arr=>[...new Set(arr)];

const icons={
 debut:'<path d="M3 6h8M3 12h6M3 18h4M17 4v16m-4-4 4 4 4-4"/>',
 filter:'<path d="M3 7h4m4 0h10M3 17h11m4 0h3"/><circle cx="9" cy="7" r="2"/><circle cx="16" cy="17" r="2"/>',
  search:'<circle cx="10" cy="10" r="7"/><path d="m15 15 6 6"/>',
  grid:'<path d="M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z"/>',
  list:'<path d="M8 5h13M8 12h13M8 19h13M3 5h.5M3 12h.5M3 19h.5"/>',
  card:'<path d="M4 5h14v16H4zM7 2h14v16M8 10h6M8 14h4"/>',

  right:'<path d="M3 12h17m-6-6 6 6-6 6"/>',
  left:'<path d="M21 12H4m6-6-6 6 6 6"/>',
  go:'<path d="M5 19 19 5M6 5h13v13"/>',
  down:'<path d="m6 9 6 6 6-6"/>',
  close:'<path d="m5 5 14 14M5 19 19 5"/>',
  map:'<path d="m2 6 7-3 6 3 7-3v15l-7 3-6-3-7 3zm7-3v15m6-12v15"/>',
  plus:'<path d="M4 12h16M12 4v16"/>',
  minus:'<path d="M4 12h16"/>',
  marker:'<path d="M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 1 1 16 0Z"/><circle cx="12" cy="10" r="3"/>',
  aim:'<circle cx="12" cy="12" r="7.5"/><path d="M12 1v6m0 10v6M1 12h6m10 0h6"/>',
  photo:'<rect x="2" y="4" width="20" height="16" rx="1"/><circle cx="8" cy="9" r="2"/><path d="m4 18 4-4 3 3 5-7 6 8"/>',

  humanoid:'<circle cx="12" cy="4" r="2.15"/><path d="m3 14 3-6 6 1 6-1 3 6m-13-5 1 5-2 7m9-12-1 5 2 7m-8-7h6"/>',
  quadruped:'<path d="M4 6h15l3 3-2 3h-3l-2-2H9l-2 2H2zm1 4-2 5 1 5m4-8 2 3-1 4m9-8 3 4-1 5m-5-9-2 4 1 4"/>',
  wheeled:'<path d="M4 13h16l2 5H2zm4-1 5-5-3-4-5 2m0 0-2 4 4-1m6-1 3 5"/><circle cx="6" cy="19" r="2"/><circle cx="18" cy="19" r="2"/>',
  all:'<path d="m12 2 10 5-10 5L2 7zm-10 10 10 5 10-5M2 17l10 5 10-5"/>',
  clock:'<circle cx="12" cy="12" r="9"/><path d="M12 6v6l4 2"/>',
  book:'<path d="M2 4q6-2 10 1 4-3 10-1v15q-6-2-10 1-4-3-10-1zM12 5v15"/>',
  next:'<path d="m9 5 7 7-7 7"/>',
  reset:'<path d="M3 4v6h6M4 9a9 9 0 1 1 1 9"/>'
};
const icon=(name,size=20)=>`<svg class="ic i-${name}" width="${size}" height="${size}" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${icons[name]}</svg>`;
const storeRead=(k,d)=>{try{return JSON.parse(localStorage.getItem('robomon:'+k))??d}catch{return d}};
const storeWrite=(k,v)=>{try{localStorage.setItem('robomon:'+k,JSON.stringify(v));return true}catch{return false}};
let grid=storeRead('grid',null),route,args,sub,drawn,searchOpener;
const cardView=()=>history.state?.grid??grid??true;
const catalogTargets='.browser .lr-hit,.browser .entry,.browser .row';

function sourceLink(s,label,cls=''){
 if(!s?.url||!/^https:\/\//i.test(s.url))return '';
 return `<a class="source ${cls}" href="${esc(s.url)}" target="_blank" rel="noopener noreferrer" title="${esc(s.publisher+' · '+s.title)}">${esc(label)}${icon('go',14)}</a>`;
}
const bySource=(r,id)=>r.sources.find(s=>s.id===id);

const makers=window.AtlasResearch.companies(data);
const findMaker=id=>makers.find(m=>m.id===id);
const photoFor=r=>r&&(window.PHOTOS?.[r.id]||r.photo);
const countries=distinct(makers.map(m=>m.country)).sort((a,b)=>a.localeCompare(b,'zh-CN'));
const matchesCountry=m=>!args.get('country')||args.get('country')===m.country;

function framingNote(r){
 const photo=meta(r).image;
 if(!photoFor(r)||!photo?.slots||photo.slots.includes('full'))return '';
 return photo.scene?' · '+photo.scene:' · 识别图';
}
function heroOf(m){
 const pick=window.AtlasPortraits?.hero(m);
 const ready=r=>isolated(r)&&meta(r).image?.slots?.includes('full');
 return ready(pick)?pick:m.items.find(ready)||m.items.find(isolated)||pick||m.items.find(photoFor)||m.items[0];
}
const widthOf=text=>Array.from(text).reduce((n,c)=>n+(/[\u2E80-\uFFFF]/.test(c)?1.94:1),0);
// The condensed model lettering has much narrower lowercase and space glyphs.
const modelWidth=name=>Math.max(4,widthOf(name)
 +.16*(name.match(/[A-Z]/g)||[]).length
 -.15*(name.match(/[a-z]/g)||[]).length
 -.45*(name.match(/ /g)||[]).length);
const sizeClass=r=>widthOf(r.name)>17?'type-xl':widthOf(r.name)>11?'type-lg':widthOf(r.name)>8?'type-md':'';
const locationKind=m=>m.hq?.kind||'总部';
const mast=[['catalog','图鉴'],['makers','厂商'],['map','地图'],['explore','探索']];
const sections={robot:'catalog',gallery:'catalog',sources:'catalog',maker:'makers',relations:'makers',cases:'explore',timeline:'explore',story:'explore'};
const pageNames={...Object.fromEntries(mast),catalog:'机体图鉴',robot:'机体档案',gallery:'图库',sources:'机体图鉴',maker:'厂商档案',relations:'产业关系',cases:'客户案例',timeline:'机型进展',story:'进展详情'};
const order=['g1','agibot-g2','figure03','digit','h2','ubtech-walker-s2','figure02','limx-oli','apollo','r1','h1','spot','go2','stretch','stretch3'];
const sorted=a=>a.slice().sort((a,b)=>
 Object.keys(types).indexOf(a.type)-Object.keys(types).indexOf(b.type)||Number(!photoFor(a))-Number(!photoFor(b))||
 (order.indexOf(a.id)+1||1000)-(order.indexOf(b.id)+1||1000));

// A manufacturer can have its own visual design without a verified location.
const cities=[...data.cities||[],...registry.eventCities||[]].map(c=>({...c,makers:[],venues:[]}));
const cityById=id=>cities.find(c=>c.id===id);
for(const m of makers){
 m.hq=(data.locations||[]).find(f=>f.makerId===m.id);

 m.city=cityById(m.hq?.cityId);
 m.city?.makers.push(m);
 m.news=events.filter(e=>e.r.makerId===m.id);
}
for(const p of registry.venues||[]){
 const c=cityById(p.cityId),e=events.find(e=>e.r.id===p.robotId&&e.i===p.index);
 if(!c||!e)continue;
 c.venues.push({...p,e,m:findMaker(e.r.makerId)});
 (e.places??=[]).push(p);
}
const industry=window.buildIndustryIndex(data.relations||[],makers,getRobot,data.presentation?.relations);
for(const m of makers){
 const book=window.AtlasResearch.reading(m,industry,product);
 if(book.tracks.length)m.reading=book;
}
const districts=cities.filter(c=>c.makers.length||c.venues.length);
const mapFirm=m=>'#map/'+m.city.id+'?maker='+m.id;
const mapEvent=(e,p)=>'#map/'+p.cityId+'?event='+eventKey(e);
// The data engine owns the case sequence. Reject a mismatched model or event
// even when a stale browser snapshot happens to contain the same event ID.
const caseTasks={unload:'卸货',move:'搬运',store:'存取补货',pick:'拣选',line:'产线',retail:'门店',inspect:'巡检'};
const caseTerm=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·-]/g,'');
const caseBook=(data.cases||[]).flatMap(c=>{
 const r=getRobot(c.robot);
 const steps=c.steps.map(({eventId,label})=>({e:snapshot.lookup(eventId,c.robot),label}));
 if(!r||!caseTasks[c.task]||!steps.length||steps.some(({e},i)=>!e||e.r!==r||e.eventKey!==c.steps[i].eventId||
   [e.source,...(e.additionalSources||[])].some(key=>!bySource(r,key))))return [];
 const terms=[c.id,c.customer,...(c.aliases||[]),c.title,c.sector,r.name,r.maker,r.makerEn,caseTasks[c.task],c.stage,...steps.flatMap(({e})=>[e.detail,e.title])];
 return [{...c,key:c.id,r,steps,index:caseTerm(terms.join('|'))}];
});
const research=window.AtlasResearch.index({data,makers,...snapshot,cases:caseBook});
const day=Math.floor((Date.now()+8*3600000)/86400000);
const {hero}=research.highlights(day,photoFor);
const {stories,editions}=window.RobomonField;
const features=Object.keys(editions).map(getRobot).filter(r=>r&&editions[r.id].maker===r.makerId&&photoFor(r));
if(!features.length)features.push(...hero);
function episode(r){
 const story=stories[r.id];
 if(!story)return null;
 const e=events.find(e=>e.r===r&&eventKey(e)===story.event);
 return e?{...story,href:storyLink(e),date:e.date}:null;
}
const preferred=r=>stories[r.id]?.role||role(r);
function cardMetrics(r){
 const wanted=stories[r.id]?.metrics;
 const values=r.specs.filter((s,i)=>{
  const p=meta(r).specs?.[i];
  return !s.conflictSource&&p?.normalized&&['配置','机型'].includes(p.scope)&&s.value.length<=12&&!/待核|未知/.test(s.value);
 });
 return wanted?wanted.map(label=>values.find(s=>s.label===label)).filter(Boolean):values;
}
// Concept images stay independent of photographs and model reference frames.
function printOf(r,slot){
 const plate=editions[r.id];
 const image=plate?.maker===r.makerId&&plate.artwork?.[slot];
 if(!image)return '';
 const label={card:'立绘卡面',avatar:'立绘头像',full:'全身立绘'}[slot];
 return `<img class="folio-${slot}" alt="${esc(r.name+' · '+label)}" src="${esc(image)}" draggable="false">`;
}
// An edition can specify its own set. Never substitute another maker's scenery.
function cardScene(r,m){
 const plate=editions[r.id];
 if(plate?.maker===m.id&&plate.cardScene){
  const scene=data.environments?.[plate.cardScene];
  return scene?`<i class="bay field-plate studio studio-panorama painted-scene" data-card-scene="${esc(plate.cardScene)}" aria-hidden="true"><i class="panorama-print"><img src="${esc(scene.src)}" alt="" draggable="false"></i></i>`:'';
 }
 return (isolated(r)||!photoFor(r))?backdrop(m):'';
}
function card(r,reason){
 const m=findMaker(r.makerId),plate=editions[r.id];
 const cardType=body(r).replace(/机器人$/,''),talent=skill(r),code=cardCode(r),why=typeof reason==='string'?reason:'';
 const field=route==='catalog'?args.get('field'):null;
 if(route==='catalog'&&field!=='city'&&field!=='serial'){
   return window.LR1.card(r,{href:unitLink(r),house:brandLink(m),illustrated:args.get('art')==='1'});
 }
 const city=field==='city'?m.city?.name:'';
 const numberBelow=field==='serial'&&code;
 const secondary=city?`<div><dt>据点</dt><dd>${esc(city)}</dd></div>`:
   numberBelow?`<div class="card-number"><dt>图鉴号</dt><dd>${code}</dd></div>`:'';
 const maker=esc(r.maker);
 const name=r.name;
 // Keep single-piece illustrated prints in their own selection. Ordinary
 // cards use the verified cutout or simulation for this exact model.
 const image=route==='explore'||args.get('art')==='1'?printOf(r,'card'):'';
 const whole=(plate&&!plate.artwork?.card)||(r.type!=='humanoid'&&!r.photo&&window.PHOTOS?.[r.id]&&!window.PHOTOS[r.id].partial);
 const subject=image||`<div class="card-window">${cardScene(r,m)}<i class="house-print" aria-hidden="true"></i></div>${whole?tall(r):`<div class="relic-art">${art(r)}</div>`}`;
 const label=[r.maker,name,code,cardType,city&&`厂商地图 · ${city}（${locationKind(m)}）`,talent,why].filter(Boolean).join(' · ');
 return `<article class="relic ${plate?'illustrated':''} ${isolated(r)?'freed':'recorded'} ${sizeClass(r)} body-${r.type} c-${r.id}" style="${theme(m)}">
 <a href="${unitLink(r)}" class="entry" data-key="card-${r.id}" aria-label="${esc(label)}" title="${esc(label)}">
 ${subject}
 <div class="relic-fade"></div>
 ${route==='catalog'?'':symbol(m)}
 ${code&&!numberBelow?`<small class="card-id">${code}</small>`:''}
 <span class="card-code" aria-hidden="true">${forms(r).map(form=>icon(form,16)).join('')}${esc(cardType)}</span>
 <div class="card-copy">
  <div class="card-detail"><b>${maker}</b>${why?`<span>${esc(why)}</span>`:''}</div>
  <div class="card-name"><h3 style="--letters:${modelWidth(name)}">${esc(name)}</h3></div>
  <dl class="card-facts">${secondary}${talent?`<div class="card-skill"><dt>特性</dt><dd>${esc(talent)}</dd></div>`:''}</dl>
 </div></a>
 ${route==='catalog'?`<a class="house-link" href="${brandLink(m)}" data-key="house-${r.id}" title="查看厂商 · ${maker}" aria-label="查看${maker}的厂商档案">${symbol(m)}</a>`:''}</article>`;
}

const level=p=>({city:'城市代表点',district:'片区代表点',site:'场地附近'})[p?.precision||'city'];
const {visual,mark,cityArt,backdrop,environment}=window.AtlasArt;

const theme=m=>{const t=visual(m);return `--tone:${t.color};--shade:${t.ink};--focal:${t.focus||'50%'}`};



const globeLink=c=>'#map'+(c?'/'+c.id:'');
const cityJump=(m,key='town')=>m?.city?`<a class="city-jump" href="${mapFirm(m)}" data-key="${key}-${m.id}" title="在地图上定位${esc(m.name)} · ${esc(m.city.name)}">${icon('marker',16)}${key==='cover-city'?'厂商地图':esc(m.city.name)}</a>`:'';
const trail=r=>{const m=findMaker(r.makerId);return `<nav class="place-trail" aria-label="城邦与机体">${m.city?cityJump(m)+icon('next',13):''}<a href="${brandLink(m)}">${esc(m.name)}</a>${icon('next',13)}<a href="${unitLink(r)}">${esc(r.name)}</a></nav>`};
const symbol=m=>`<span class="sigil">${mark(m)}</span>`;

let cleanup,slide=0,anchor;
const current=()=>location.hash||'#catalog';
const storyLink=e=>'#story/'+e.r.id+'/'+eventKey(e);
const unitLink=r=>'#robot/'+r.id;
const brandLink=m=>'#maker/'+m.id;
const textType=r=>esc(body(r))+(/人形$|^四足$/.test(body(r))?'机器人':'');
const stamp=r=>releaseNumber(r)?`<b class="serial">RM<span>–</span>${pad(releaseNumber(r))}</b>`:'';
const brandName=m=>m.name===m.en?'':m.en;
const next=(hash,text)=>`<a class="arrowlink" href="${hash}">${esc(text)}${icon('right')}</a>`;
const tab=(href,name,key)=>`<a href="${href}" ${key?'aria-current="page"':''}>${esc(name)}</a>`;
function englishPage(){
 const id=encodeURIComponent(sub||'');
 if(route==='robot'&&getRobot(sub))return '../robots/'+id+'/';
 if(route==='maker'&&findMaker(sub)?.items.length)return '../makers/'+id+'/';
 if(route==='makers'||route==='maker')return '../makers/';
 if(route==='catalog'){
   const q=new URLSearchParams();
   for(const k of ['q','type'])if(args.get(k))q.set(k,args.get(k));
   return '../'+(q.size?'?'+esc(q.toString()):'');
 }
 return '../';
}
function head(){
 const active=sections[route]||route;
 bar.innerHTML=`<div class="navbar">
 <a class="brand" href="#catalog" aria-label="Robomon 图鉴"><svg width="46" height="38" viewBox="0 0 56 44" fill="currentColor" aria-hidden="true"><path d="M11 3h34l8 10-8 13H33l10 15H29L16 21h20l3-6H4Z"/><path d="M3 40 12 24l7 10-4 6Z"/><path fill="#ffd500" d="M42 30h12l-6 10Z"/></svg><span>ROBOMON</span></a>
 <nav aria-label="主要导航">${mast.map(([key,title])=>tab('#'+key,title,active===key)).join('')}</nav>
 <div class="actions">
 <a class="supplement" href="guides/">选型指南</a><a class="supplement" href="data/">数据</a>
 <a class="locale" href="${englishPage()}" lang="en" hreflang="en" aria-label="English">EN</a>
 <button class="search-trigger" data-search aria-label="搜索机体、厂商、客户或产业关系" title="搜索  /">${icon('search',20)}<span>全站搜索</span><kbd>/</kbd></button>
 </div></div>`;
}

// The photo bank only holds original sources, never the editorial illustrations.
// Do not request every high resolution reference just to open one model.
function mountPhotos(){
 document.body.insertAdjacentHTML('afterbegin',`<svg aria-hidden="true" class="photo-bank" width="0" height="0"><defs><radialGradient id="ground"><stop stop-color="#090b11"/><stop offset=".32" stop-color="#090b11" stop-opacity=".72"/><stop offset="1" stop-color="#090b11" stop-opacity="0"/></radialGradient></defs></svg>`);
}
function mountSource(r,p){
 if(document.getElementById('shot-'+r.id))return;
 $('.photo-bank defs').insertAdjacentHTML('beforeend',`<clipPath id="shell-${esc(r.id)}"><path clip-rule="evenodd" d="${esc(p.path)}"/></clipPath>
  <image id="shot-${esc(r.id)}" clip-path="url(#shell-${esc(r.id)})" href="${esc(p.src)}" width="${esc(p.width)}" height="${esc(p.height)}"/>`);
}
// Foot contact points in the same source plane. The soft shadows follow the SVG as it scales.
const contact={
 spot:[[427,730,82,19],[525,826,88,20],[841,699,82,19],[958,768,92,21]],
 go2:[[942,871,85,20],[1015,774,95,18,.4],[1206,720,80,16],[1611,769,82,20,.5]],
 g1:[[284,1228,110,26],[627,1210,86,26]],h1:[[303,1216,90,22],[613,1183,111,23]],
 h2:[[363,1177,108,26],[556,1220,87,24]],digit:[[308,938,67,13],[503,938,67,13]],
 r1:[[305,1214,101,23],[563,1194,112,23]],stretch3:[[1358,1065,205,31]],
 stretch:[[780,1310,523,70]]
};
function ground(r,p){
 const [x,y,b,d]=p.box,w=b-x,h=d-y;
 const pads=contact[r.id]??[];
 const ellipses=[[x+w*.5,d-h*.015,w*.72,h*.051,.61],...pads];
 return ellipses.map(([cx,cy,rx,ry,alpha=.95])=>`<ellipse cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}" fill="url(#ground)" opacity="${alpha}"/>`).join('')
}
function art(r,view='card'){
 const p=renderModel(r)||photoFor(r);
 if(!p)return `<span class="absent" aria-label="机体图片待补">${icon(r.type,48)}${view==='avatar'?'':'<small>暂无公开图</small>'}</span>`;
 if(r.photo&&window.AtlasPortraits)return window.AtlasPortraits.render(r,view,machine(r),esc);
 if(!r.photo)mountSource(r,p);
 if(view==='maker')view='card';
 if(r.photo)return `<img class="press-shot press-${view} ${layoutOf(r)}" style="--focus:${machine(r).focus}%" src="${esc(p.src)}" alt="${esc(r.name)} · ${esc(p.kind)}" draggable="false" ${view==='full'?'':'loading="lazy"'}>`;
 const regions=renderModel(r)||meta(r).image?.frames||p;
 const [x,y,x2,y2]=regions.box,[u,v,u2,v2]=regions.head;
 const w=x2-x,h=y2-y;
 let frame=[x,y,w,h];
 if(view==='avatar'){
  const zoomOut=({g1:1.74,figure02:1.46,h2:1.54,h1:1.45,spot:1.84,go2:1.57,digit:1.34,r1:1.43,stretch:1.3,stretch3:1.3})[r.id]||1.08;
  const size=Math.max(u2-u,v2-v)*zoomOut;
  frame=[(u+u2-size)/2+(r.id==='spot'?size*.16:0),v-size*.065,size,size];
 }else if(view==='card'||view==='story'){
  const close=r.type==='humanoid';
  const width=(r.id==='digit'&&view==='card'?1.09:p.zoom??(close ? .71 : 1.09))*w;
  const cx=(x+x2)*.5+(p.offset??0)*w;
  const start=y-h*.018;
  frame=[cx-width/2,start,width,width*(view==='story' ? .89 : 1.25)];
 }
 return `<svg class="shot ${view}-shot" role="img" aria-label="${esc(r.name)} · ${esc(p.kind)}" viewBox="${frame.join(' ')}" preserveAspectRatio="${view==='full'?'xMidYMax':'xMidYMin'} meet">${view==='full'&&!p.partial?ground(r,p):''}<use href="#shot-${r.id}"/></svg>`
}
function face(r,plain=false){
 const m=findMaker(r.makerId);
 const image=plain===true?art(r,'avatar'):printOf(r,'avatar')||`${isolated(r)?backdrop(m):''}${art(r,'avatar')}`;
 return `<span class="face face-${r.id} ${layoutOf(r)}" style="${theme(m)}">${image}</span>`;
}
function tall(r,illustrated=true){
 const p=photoFor(r);
 const full=illustrated&&printOf(r,'full');
 if(full)return `<div class="standing with-art shape-${r.type} fig-${r.id}"><div class="folio-canvas">${full}</div></div>`;
 const framing=p?.partial&&!renderModel(r)?'card':'full';
 return `<div class="standing ${layoutOf(r)} ${r.photo?'product-standing':!p?'blank-standing':''} shape-${r.type} fig-${r.id} ${p?.partial?'partial':''}">${art(r,framing)}</div>`
}

function row(r,key='row'){
 return `<a class="row" data-key="${key}-${r.id}" href="${unitLink(r)}">${face(r,key==='row'&&args.get('art')!=='1')}<span><b>${esc(r.name)}</b><small>${key==='row'?mark(findMaker(r.makerId)):''}${esc(r.maker)} · ${esc(body(r))} · ${esc(role(r))}</small>${key==='row'?`<small class="row-skill">${esc([cardCode(r),skill(r)].filter(Boolean).join('　'))}</small>`:''}</span>${icon('next',16)}</a>`
}
const footer=()=>`<footer><div class="wrap"><span class="wordmark">ROBOMON</span><a href="guides/">选型指南</a><a href="data/">AI 数据</a><button data-notes>版权与署名</button><button data-top>回到顶部 ↑</button></div></footer>`;
function pagesTitle(english,title,tools=''){
 return `<div class="page-heading"><span>${english}</span><h1>${esc(title)}</h1>${tools}</div>`
}
function sect(num,name,en,tail='',id=''){
 return `<div class="sect" id="${id}"><i>${num}</i><h2>${esc(name)}</h2><span>${en}</span><b></b>${tail}</div>`
}
const chapterNo=(tabs,id)=>pad(tabs.findIndex(([key])=>key===id)+1,2);
function returnLink(defaultUrl,defaultTitle){
 const prev=history.state?.from?.slice(1).split(/[/?]/)[0];
 const label=history.state?.viaSearch?'搜索结果':pageNames[prev]||defaultTitle;
 return `<a class="back" data-key="back" data-back href="${defaultUrl}">${icon('left',17)}返回${label}</a>`
}
const badge=(r,entry='hero')=>`<a class="badge" href="#maker/${r.makerId}" data-key="maker-${entry}-${r.id}">${mark(findMaker(r.makerId))}<b>${esc(r.maker)}</b>${icon('go',14)}</a>`;
const titleLine=r=>`<div class="typeLine">${stamp(r)}<i></i>${icon(r.type,19)}${textType(r)}<em class="unit-assignment">${esc(role(r))}</em></div>`;
const slides=r=>`<div class="cast" aria-label="精选机体">${features.map((o,i)=>`<button class="cast-tile" data-slide="${i}" aria-pressed="${o===r}" aria-label="展示 ${esc(o.name)}" title="${esc(o.maker+' '+o.name)}">${face(o)}<b>${esc(o.name.replace('HaiPick ',''))}</b></button>`).join('')}</div>`;
const tour=r=>`<div class="maker-line">${badge(r)}${cityJump(findMaker(r.makerId),'locate')}</div>`;
function heading(r){
 const name=r.name;
 return `<div class="unit-axis">${stamp(r)}<i></i>${icon(r.type,20)} ${textType(r)}</div>
 <h1 style="--units:${Math.max(3,widthOf(name))}" class="${name.length>6?'longname':name.length>3?'medium':''}">${esc(name)}</h1>
 ${tour(r)}<p>${esc(intro(r))}</p>`;
}
function spotlight(r){
 const feature=episode(r);
 return feature?`<a class="mission" href="${feature.href}" data-key="mission-${r.id}">
 <span>${icon('book',16)}项目进展</span><strong>${esc(feature.title)}</strong>${icon('right',17)}</a>`:'';
}
function launch(r){
 const m=findMaker(r.makerId),facts=cardMetrics(r).slice(0,2);
 return `<div class="stage frame-${r.id}" data-edition-unit="${r.id}" style="${theme(m)}">
 <div class="stage-world">
 ${backdrop(m)}<div class="stage-model">${tall(r)}</div>
 <a class="model-hit" href="${unitLink(r)}" data-key="feature-art" aria-label="查看 ${esc(r.name)} 档案"></a>
 <button class="stage-photo" data-photo="${r.id}">${icon('photo',15)} 图像来源</button>
 <span class="location-tag">${editions[r.id]?.artwork?.full?'概念立绘':'资料图合成'}</span>
 </div>
 <div class="stage-data">
 <section class="inspector" aria-live="polite">
 <div class="category">${stamp(r)}<i></i>${icon(r.type,19)} ${textType(r)}</div>
 <h1 class="stage-name" style="--letters:${Math.max(3,widthOf(r.name.replace('HaiPick ','')))}">${r.id==='hai-robotics-a42t'?'<small>HaiPick</small>':''}${esc(r.name.replace('HaiPick ',''))}</h1>
 <div class="builder">${badge(r)}<i></i>${esc(preferred(r))}</div>
 <a class="stage-numbers" href="${unitLink(r)}/specs" data-key="quick-specs" aria-label="查看 ${esc(r.name)} 规格">${facts.map(s=>`<div><strong>${esc(s.value)}</strong><span>${esc(specLabel(s))}</span></div>`).join('')}</a>
 ${spotlight(r)}
 <div class="stage-actions"><a class="primary" href="${unitLink(r)}" data-key="read-feature">查看档案 ${icon('right',21)}</a><a href="${mapFirm(m)}" data-key="see-feature">${icon('marker',17)} 厂商位置</a></div>
 </section>
 <nav class="unit-rail" aria-label="切换机型">${slides(r)}<button data-step="1" aria-label="下一台">${icon('next',18)}</button></nav>
 </div></div>`;
}
const exploreTabs=()=>`<nav class="explore-tabs" aria-label="探索内容">${[['explore','精选机型'],['cases','客户案例'],['timeline','机型进展']].map(([k,label])=>tab('#'+k,label,route===k)).join('')}</nav>`;
function home(){
 return features.length?`${exploreTabs()}<section class="launch" aria-label="精选机体">${launch(features[slide])}</section>`:catalog();
}
function select(label,key,values){
 return `<label class="select"><select data-param="${key}" aria-label="${label}"><option value="">${label}</option>${values.map(([v,t])=>`<option value="${esc(v)}" ${v===args.get(key)?'selected':''}>${esc(t)}</option>`).join('')}</select>${icon('down',15)}</label>`;
}
const countryFilter=()=>select('全部地区','country',countries.map(n=>[n,n]));
const makerFilter=()=>select('所有厂商','maker',makers.filter(m=>m.items.length&&matchesCountry(m)).sort((a,b)=>a.name.localeCompare(b.name,'zh-CN')).map(m=>[m.id,m.name]));
const roleFilter=()=>select('应用场景','sector',groups).replace('</select>',args.get('role')?`<option value="exact" selected>${esc(args.get('role'))}</option></select>`:'</select>');
const finder=label=>`<form class="finder" role="search">${icon('search',17)}<input name="q" type="search" value="${esc(args.get('q')||'')}" placeholder="${label}" maxlength="80" aria-label="${label}"><button aria-label="搜索" type="submit">${icon('right',15)}</button></form>`;

const reset=()=>args.size?`<button class="clear" data-reset>${icon('reset',16)}重置</button>`:'';
const zero=(label)=>`<div class="empty"><p>${label}</p>${reset()||next('#catalog','浏览图鉴')}</div>`;
// Gallery keeps one history entry while the reader switches images and viewpoints.
const galleryURL=(id='',view='body',q='',filter='')=>{
 const params=new URLSearchParams();
 if(view!=='body')params.set('view',view);
 if(q)params.set('q',q);
 if(filter)params.set('filter',filter);
 return '#gallery'+(id?'/'+id:'')+(params.size?'?'+params:'');
};
function gallery(){
 const view=['avatar','scene','art'].includes(args.get('view'))?args.get('view'):'body';
 const creative=view==='art', scene=view==='scene', avatar=view==='avatar', q=args.get('q')||'';
 const filter=!scene&&!creative&&['full','partial'].includes(args.get('filter'))?args.get('filter'):'';
 const legacy={ridge:'unitree',cargo:'hai-robotics',coast:'boston-dynamics',garden:'figure',mesa:'agility'};
 const fromMachine=getRobot(args.get('robot'))||getRobot(sub);
 const origin=scene?(sub?findMaker(sub)||findMaker(getRobot(sub)?.makerId)||findMaker(legacy[sub]):findMaker(fromMachine?.makerId)):getRobot(sub);
 if(sub&&!origin)return missing();
 const selected=research.select(new URLSearchParams({q}));
 const lines=creative?features.filter(r=>editions[r.id]&&(!q||selected.matches.includes(r))):scene?makers.filter(x=>!q||environment(x).title.includes(q)||x.id.includes(q.toLowerCase())||
   selected.companies.includes(x)||x.city?.name.includes(q)):
   (q?selected.matches:sorted(selected.matches)).filter(r=>photoFor(r));
 const options=scene||creative?[]:[['','全部'],['full','全身'],['partial','局部与现场']];
 const isFull=r=>!!meta(r).image?.slots?.includes('full');
 const accepts=(x,key)=>!key||isFull(x)===(key==='full');
 const entries=lines.filter(x=>accepts(x,filter));
 // A deep link identifies one subject. Only a collection can default to its first match.
 const currentEntry=origin?entries.find(x=>x===origin):entries[0];
 const subject=origin||currentEntry;
 const r=scene?(subject&&(subject.items.includes(fromMachine)?fromMachine:args.has('robot')?null:heroOf(subject))):subject;
 const m=scene?subject:r&&findMaker(r.makerId);
 const robotID=r?.id||'', makerID=m?.id||'';
 const idx=entries.indexOf(currentEntry);
 const alt=(id,v=view,query=q,f=filter)=>{
   const paired=v==='scene'&&id===makerID&&robotID;
   return esc(galleryURL(id,v,query,f)+(paired?'&robot='+encodeURIComponent(robotID):''));
 };
 const switchTo=key=>{
   if(key===view)return esc(current());
   if(key==='scene')return alt(makerID,key,'','');
   return alt(robotID,key,scene?'':q,key==='art'?'':filter);
 };
 const filterURL=key=>{
   const target=subject&&lines.includes(subject)&&accepts(subject,key)?subject:lines.find(x=>accepts(x,key));
   return alt(target?.id||'',view,q,key);
 };
 const emptyView=()=>{
   if(creative&&origin&&!editions[origin.id])return `<span class="g-subject">${esc(origin.maker)}　/　${stamp(origin)}</span><strong>${esc(origin.name)} 暂无立绘</strong><a data-swap data-mode="body" href="${alt(origin.id,'body','','')}">查看机体图像 ${icon('right',17)}</a>`;
   if(origin&&!scene&&!photoFor(origin))return `${esc(origin.name)} 暂无图片 <a href="${unitLink(origin)}">查看档案</a>`;
   if(origin)return `${esc(origin.name)} 不符合筛选条件 <a data-swap data-mode="${view}" href="${alt(origin.id,view,'','')}">清除筛选</a>`;
   return `没有匹配结果 <a data-swap data-mode="${view}" href="${alt('',view,'','')}">显示全部</a>`;
 };
 const plate=m&&environment(m);
 const title=scene?plate?.title:r?.name;
 const details=r&&meta(r).image;
 const illustrated=!scene&&editions[r?.id]?.artwork;
 const artworkView=creative?illustrated?.full:avatar&&illustrated?.avatar;
 const showOriginal=currentEntry&&view==='body'&&window.PHOTOS?.[r.id]&&(renderModel(r)||!isFull(r));
 const caption=scene?null:artworkView?(avatar?'立绘头像':'概念立绘')+'　/　'+illustrated.credit:
   creative&&currentEntry?'资料图合成　/　'+editions[r.id].subject:
   currentEntry?((avatar?'头像取景':details.scene||'资料图')+'　/　'+(avatar&&renderModel(r)?.credit||details.credit)):'';
 const sceneCredit=plate?.model==='SVG'?'矢量场景':plate?.model==='gemini-nano-banana-3'?'Nano Banana 3':'概念场景';
 const jump=(i,dir)=>`<a data-swap data-move="${dir}" aria-label="${dir===1?'下一张':'上一张'}" href="${alt(entries[(i+entries.length)%entries.length].id)}">${icon(dir===1?'right':'left',20)}</a>`;
 const tabs=[['body','机体'],['art','立绘'],['avatar','头像'],['scene','背景']];
 const list=entries.map(x=>{
   const maker=scene?x:findMaker(x.makerId);
   const selected=x===currentEntry;
   return `<a data-swap data-key="pick-${x.id}" title="${esc(scene?environment(x).title:x.maker+' · '+x.name)}" href="${alt(x.id)}" ${selected?'aria-current="true"':''} style="${theme(maker)}">
    ${scene?`<span class="scene-sample">${backdrop(x)}</span>`:face(x)}
    <b>${esc(x.name)}</b></a>`;
 }).join('');
 return `<section class="gallery" aria-label="图库">
 <div class="gallery-head"><h1>${icon('photo',22)}图库</h1>
 <nav aria-label="取景">${tabs.map(([key,label])=>`<a data-swap data-mode="${key}" href="${switchTo(key)}" ${key===view?'aria-current="page"':''}>${label}</a>`).join('')}</nav>
 <a class="gallery-index" href="#catalog" data-back>${icon('left',17)}${history.state?.from?'返回':'图鉴'}</a></div>
 <div class="gallery-body">
  ${!currentEntry?`<div class="g-empty" role="status">${emptyView()}</div>`:
 `<section class="exhibit ${!scene&&editions[r?.id]?'field-exhibit c-'+r.id:''} ${!scene&&!creative&&storeRead('neutral',false)?'neutral':''} exhibit-${view} ${!scene&&!isFull(r)?'is-partial':''} ${!scene?layoutOf(r):''}" style="${theme(m)}">
 ${backdrop(m)}
 <div class="ex-meta">${scene?`${mark(m)}<a href="${brandLink(m)}">${esc(m.name)}</a>`:`${mark(m)} <a href="${brandLink(m)}">${esc(m.name)}</a><i></i>${stamp(r)}`}</div>
 <div class="ex-controls">${!creative&&!scene&&!artworkView?`<button data-neutral aria-pressed="${!!storeRead('neutral',false)}" title="切换纯色背景">净底</button>`:''}${entries.length>1?jump(idx-1,-1)+jump(idx+1,1):''}</div>
 ${scene?'':`<button class="ex-object" data-photo="${r.id}" aria-label="查看${esc(r.name)}原图">${avatar?face(r):showOriginal?`<img class="field-original" src="${esc(photoFor(r).src)}" alt="${esc(r.name)} · ${esc(details.scene)}">`:tall(r,creative)}</button>`}
 <div class="ex-base"><div>
 <small>${esc(scene?m.city?.name+'　/　'+sceneCredit:caption)}</small>
 <h2>${esc(title)}</h2></div>
 <div class="ex-actions">${!scene?`<button data-photo="${r.id}">${icon('photo',16)} 原图</button>`:plate?`<button data-panorama="${plate.id}">${icon('photo',16)} 全幅</button>`:''}
 ${scene&&!robotID?`<a href="${brandLink(m)}">厂商档案 ${icon('right',17)}</a>`:scene?`<a data-swap data-mode="preview" href="${alt(robotID,'body','','')}" data-key="gallery-preview">搭配机体 ${icon('right',17)}</a>`:`<a href="${unitLink(r)}" data-key="gallery-detail">机体档案 ${icon('right',17)}</a>`}</div>
 </div></section>`}
 <aside class="g-selector"><div class="g-search">${finder(scene?'搜索场景或厂商':'搜索机型、厂商或应用')}<span>${idx<0?'—':pad(idx+1,2)} / ${entries.length}</span></div>
 <div class="g-chips">${creative?'精选立绘':scene?'厂商场景':''}${options.map(([key,label])=>`<a data-swap href="${filterURL(key)}" ${filter===key?'aria-current="true"':''}>${label}</a>`).join('')}${q?`<a data-swap href="${alt(subject?.id||'',view,'',filter)}">清空 ${icon('close',12)}</a>`:''}</div>
 <nav class="g-list ${creative?'g-illust':scene?'g-plates':''}" aria-label="${scene?'选择厂商场景':'选择机体'}">${list}</nav></aside></div></section>`;
}
function gallerySwap(hash,focus){
 const rail=$('.g-list');
 const last=rail&&[rail.scrollLeft,rail.scrollTop];
 history.replaceState({...history.state,focus:null},'',hash);
 render(false);
 const nextRail=$('.g-list');
 if(last&&nextRail)nextRail.scrollTo(...last);
 alignGallery();
 ($(focus)||$('.gallery-head [aria-current]')||app).focus({preventScroll:true});
}
function alignGallery(){
 const rail=$('.g-list'), active=$('.g-list [aria-current]');
 if(!rail||!active)return;
 const a=active.getBoundingClientRect(), b=rail.getBoundingClientRect();
 if(a.bottom>b.top+rail.clientHeight||a.top<b.top)rail.scrollTop+=a.top-b.top-(rail.clientHeight-a.height)/2;
 if(a.right>b.left+rail.clientWidth||a.left<b.left)rail.scrollLeft+=a.left-b.left-(rail.clientWidth-a.width)/2;
}

const scopes=[['','全部'],['makers','整机'],['models','模型'],['parts','部件'],['academic','科研']];
const scopeNames=Object.fromEntries([...scopes,['research','研究专题'],['machines','有机型']]);
function groupCatalog(){
 return args.get('order')!=='debut'&&!['maker','type','q','art'].some(k=>args.get(k));
}
function catalogItems(){
 const {matches}=research.select(args);
 const grouped=groupCatalog(),keys=Object.keys(types);
 const list=args.get('q')?.trim()&&args.get('order')!=='debut'?matches:matches.slice().sort((a,b)=>
   (grouped?keys.indexOf(a.type)-keys.indexOf(b.type):0)||(args.get('order')==='debut'?0:Number(!photoFor(a))-Number(!photoFor(b)))||debutOrder(a,b));
 return args.get('art')==='1'?list.filter(photoFor):list;
}
function catalogPage(count){
 const pages=Math.ceil(count/48);
 return {pages,page:Math.max(1,Math.min(pages,parseInt(args.get('p'),10)||1))};
}
function catalogNav(count){
 const {page,pages}=catalogPage(count);
 return `<nav class="catalog-nav" aria-label="图鉴快速翻页" ${pages<2?'hidden':''}>
 <button data-page="${page-1}" aria-label="上一页" ${page<=1?'disabled':''}>${icon('next',16)}</button>
 <span>${page} / ${pages}</span>
 <button data-page="${page+1}" aria-label="下一页" ${page>=pages?'disabled':''}>${icon('next',16)}</button></nav>`;
}
function browseHead(count){
 const models=route==='catalog',grid=cardView();
 const tabs=models?[['','全部'],...Object.entries(types)]:scopes;
 const key=models?'type':'focus',active=args.get(key)||'';
 const fields=models?makerFilter():select('全部形态','type',Object.entries(types));
 const names={country:args.get('country'),city:cityById(args.get('city'))?.name,
  maker:findMaker(args.get('maker'))?.name,id:getRobot(args.get('id'))?.name,role:args.get('role'),
  sector:groups.find(g=>g[0]===args.get('sector'))?.[1],art:'精选卡面',type:types[args.get('type')],focus:scopeNames[args.get('focus')]};
 const applied=[...args].filter(([k,v])=>v&&k!=='p'&&k!=='q'&&k!=='order'&&k!=='field'&&!(k===key&&tabs.some(([t])=>t===v)));
 const chips=applied.map(([k,v])=>`<button data-unset="${esc(k)}" aria-label="移除${esc(names[k]||v)}">${esc(names[k]||v)} ${icon('close',14)}</button>`).join('');
 return `<header class="browser-head">
 <div class="browser-title"><h1>${models?'机体图鉴':'厂商'}</h1><span role="status">${count} ${models?'款':'家'}</span></div>
 <div class="browse-tabs" role="group" aria-label="${models?'机体形态':'厂商类型'}">${tabs.map(([k,v])=>`<button data-${key}="${k}" aria-pressed="${active===k||(!k&&!tabs.some(([t])=>t===active))}">${models?icon(k||'all',18):''}${v}</button>`).join('')}</div>
 <div class="browse-query">
 ${finder(models?'型号 / 编号':'搜厂商、机型或城市')}
 <div class="browse-tools">
 ${models?`<button data-extra="order" aria-pressed="${args.get('order')==='debut'}" aria-label="按首次公开时间排列" title="按首次公开时间排列，未核实的机型排在最后">${icon('debut',17)}<span>出场<span>顺序</span></span></button>`:''}
 <button class="tune" aria-controls="refine" aria-expanded="${!!history.state?.refine}" data-refine>${icon('filter',17)}筛选</button>
 ${models?`<button data-view="${grid?'list':'grid'}" title="切换到${grid?'名册':'竖卡'}" aria-label="切换到${grid?'名册':'竖卡'}">${icon(grid?'list':'grid',19)}</button>`:''}</div>
 </div>
 ${models?catalogNav(count):''}
 <div id="refine" ${history.state?.refine?'':'hidden'}>${countryFilter()}${fields}${roleFilter()}
 ${models?`<button data-extra="art" aria-pressed="${args.get('art')==='1'}">精选卡面</button>`:`<button data-extra="focus" aria-pressed="${active==='research'}">研究专题</button>`}</div>
 ${chips?`<div class="applied">${chips}${applied.length>1&&count?reset():''}</div>`:''}
 </header>`;
}
// One verified chapter at a time. A stale editorial selection never links
// to a different event, including on a history restore.
function catalogCover(){
 if([...args].some(([k,v])=>v&&k!=='field'&&!(k==='p'&&v==='1')))return '';
 const picks=features.filter(r=>episode(r)&&isolated(r));
 const r=picks.find(x=>x.id===history.state?.cover)||picks[0];
 if(!r)return '';
 const m=findMaker(r.makerId),story=episode(r);
 const index=n=>String(n).padStart(2,'0');
 return `<section class="catalog-cover cover-${r.id}" style="${theme(m)}" aria-label="机体纪事">
  <div class="cover-world" aria-hidden="true">${cardScene(r,m)}<i class="scope-ring"></i>
   <div class="cover-model">${art(r,r.type==='humanoid'?'story':'full')}</div>
  </div>
  <div class="wrap cover-content">
   <div class="cover-copy">
    <div class="cover-kicker">机体纪事 <span>CH. ${index(picks.indexOf(r)+1)}</span></div>
    <h2 aria-live="polite">${esc(story.title)}</h2>
    <div class="cover-origin"><a href="${brandLink(m)}" data-key="origin-${r.id}">${esc(m.name)}</a>${cityJump(m,'cover-city')}</div>
    <div class="cover-actions"><a class="read-cover" href="${story.href}" data-key="read-${r.id}">阅读纪事 ${icon('right',18)}</a>
     <a href="${unitLink(r)}" data-key="hero-${r.id}" aria-label="${esc(r.name)} 档案">${esc(r.id==='hai-robotics-a42t'?'A42T':r.name)} 档案 ${icon('go',14)}</a></div>
   </div>
   <div class="cover-index" role="group" aria-label="切换机体纪事">${picks.map(x=>`<button data-cover="${x.id}" data-key="pick-cover-${x.id}" aria-pressed="${r===x}" aria-label="${esc(x.name+' · '+episode(x).title)}" title="${esc(x.name+' · '+episode(x).title)}">${face(x,true)}</button>`).join('')}</div>
  </div>
 </section>`;
}
function catalog(){
 const grid=cardView(),list=catalogItems();
 const {pages,page}=catalogPage(list.length),items=list.slice((page-1)*48,page*48);
 const grouped=groupCatalog();
 const sections=grouped?Object.keys(types).map(k=>items.filter(r=>r.type===k)).filter(l=>l.length):[items];
 const divider=batch=>`<h2 class="form-break">${icon(batch[0].type)}${types[batch[0].type]}</h2>`;
 const shelf=batch=>batch.map(r=>grid?card(r):`<div class="rowbox" style="${theme(findMaker(r.makerId))}">${row(r)}</div>`).join('');
 // A short continuation shares the first desktop row with the next group.
 // Both headings precede their own models in reading order, also on phones.
 const carry=grid&&page>1&&sections.length===2&&sections[0].length<=2;
 const results=carry
  ?`<div class="tiles continued" style="--continued:${sections[0].length}">${sections.map(batch=>divider(batch)+shelf(batch)).join('')}</div>`
  :sections.map((batch,i)=>`${i?divider(batch):''}<div class="${grid?'tiles':'rows'}">${shelf(batch)}</div>`).join('');
 return `${catalogCover()}<section class="wrap content collection browser">${browseHead(list.length)}
 ${items.length?results:zero('没有符合条件的机体。')}
 ${pages>1?`<nav aria-label="图鉴翻页" class="pages">${Array.from({length:pages},(_,k)=>`<button aria-label="第 ${k+1} 页" aria-pressed="${page===k+1}" data-page="${k+1}">${k+1}</button>`).join('')}</nav>`:''}
 </section>${footer()}`;
}
function makerUnits(m,list=m.items){
 const cover=window.AtlasPortraits?.hero(m);
 const representative=route==='makers'&&list.includes(cover)&&isolated(cover)?cover:heroOf(m);
 const ordered=sorted(list);
 return ordered.includes(representative)?[representative,...ordered.filter(r=>r!==representative)]:ordered;
}
function makerPoster(m,list=m.items){
 const picks=makerUnits(m,list);
 const x=picks.find(isolated);
 const view=x?.type==='humanoid'?'card':x?.photo&&!editions[x.id]?.cardScene?'maker':'full';
 const city=m.city?.name||m.country;
 const shown=[];
 let size=0;
 for(const r of picks.slice(0,3)){
   size+=widthOf(r.name)+2;
   if(shown.length&&size>23)break;
   shown.push(r);
 }
 const count=picks.length!==m.items.length?`匹配 ${picks.length} 款`:`${picks.length} 款`;
 return `<article class="province" style="${theme(m)}">
 ${backdrop(m)}<div class="district-overlay" aria-hidden="true">${mark(m)}</div>
 <div class="place">${icon('marker',14)}${esc(city)}</div>
 ${x?`<div class="sentinel body-${x.type}">${art(x,view)}</div>`:''}
 <a class="firm-link" data-key="maker-${m.id}" href="${brandLink(m)}"><div class="province-label">${symbol(m)}
 <h2 style="--letters:${Math.max(4,widthOf(m.name))}">${esc(m.name)}</h2>
 <p>${esc(visual(m).tag||m.en||m.kind)}</p></div></a>
 <div class="province-base">${picks.length?`<span>${count}</span>${shown.map(r=>`<a data-key="pick-unit-${r.id}" title="${esc(r.maker+' '+r.name)}" href="${unitLink(r)}">${esc(r.name)}</a>`).join('')}${picks.length>shown.length?`<a class="more-units" aria-label="${esc(m.name)}全部机型" href="${brandLink(m)}/units">+${picks.length-shown.length}</a>`:''}`:`<span>${esc(m.kind)}</span>`}
 </div></article>`;
}
function makerList(){
 const {companies:all,matches}=research.select(args);
 return `<section class="wrap content collection browser firms">${browseHead(all.length)}
 ${all.length?`<div class="realm-deck">${all.map(m=>makerPoster(m,matches.filter(r=>r.makerId===m.id))).join('')}</div>`:zero('没有符合条件的厂商。')}
 </section>${footer()}`;
}
function makerPage(m){
 if(!m)return missing();
 const t=visual(m),c=m.city,hero=heroOf(m);
 const links=industry.nodes.get(m.id)?.rows.length||0;
 const updates=m.news.length||m.dossier?.milestones?.length||industry.timeline(m.id).length;
 const anchors=[['units',hero?'旗下机型':'机构简介'],...(m.reading?[['research',m.dossier?'研究专题':'业务概览']]:[]),...(updates?[['events','进展']]:[]),['origin','所在地'],['related','相关厂商']];
 return `<article class="realm" style="${theme(m)}">
 <section class="realm-hero ${layoutOf(hero)}">
 ${backdrop(m)}<div class="realm-horizon" hidden></div>
 ${m.items.length?`<a class="realm-machine" href="${unitLink(hero)}" title="${esc(hero.name)}" data-key="maker-art" aria-label="查看 ${esc(hero.name)} 档案">${tall(hero,false)}<span class="hero-code">${esc(hero.name+framingNote(hero))} ${icon('next',14)}</span></a>`:''}
 <div class="realm-top">${returnLink('#makers','厂商')}</div>
 <div class="wrap realm-info">
 <div class="realm-emblem">${symbol(m)}<div><span>${esc(c?[m.country,c.name].filter((v,i,a)=>a.indexOf(v)===i).join(' · '):m.country)}</span><small>${esc(c?.en||m.country)}</small></div></div>
 <h1 style="--units:${Math.max(4,widthOf(m.name))}" class="${m.name.length>11?'extended':''}">${esc(m.name)}</h1>
 ${brandName(m)?`<div class="realm-en">${esc(m.en)}</div>`:''}
 <p>${esc(t.tag)}</p>
 <div class="realm-links">${hero?`<a class="realm-locate" href="${brandLink(m)}/units" data-scroll="units">${m.items.length} 款机型 ${icon('down',16)}</a>`:''}
 ${links?`<a class="realm-locate locate-ghost" data-key="network" href="#relations/${m.id}">${icon('all',17)} 产业关系</a>`:''}
 ${c?`<a class="realm-locate locate-ghost" data-key="locate" href="${mapFirm(m)}">${icon('map',17)} 地图定位</a>`:''}</div>
 </div>
 </section>
 <nav class="chapters" aria-label="厂商章节">${anchors.map(([k,title])=>`<a href="${brandLink(m)}/${k}" data-scroll="${k}">${title}</a>`).join('')}</nav>
 <div class="wrap sections">
 ${sect('01',hero?'旗下机型':'机构简介',hero?'MODELS':'PROFILE','','units')}
 <div class="realm-roster">
 ${hero?`<div class="tiles">${makerUnits(m).map(r=>card(r)).join('')}</div>`:'<p class="org-note">暂无单独收录的机型。</p>'}
 ${t.copy?`<p class="firm-copy">${esc(t.copy)}</p>`:''}
 </div>
 ${m.reading?researchBlock(m):''}
 ${updates?sect(chapterNo(anchors,'events'),'项目与进展','UPDATES',m.news.length>5&&!m.dossier?next('#timeline?maker='+m.id,'更多进展'):'','events'):''}
 ${m.dossier?historyBlock(m):m.news.length?storyRows(m.news.slice(0,5)):''}
 ${m.dossier&&m.news.length?`<details class="research-stories" ${history.state?.stories?'open':''}><summary>机型进展 · ${m.news.length} 条</summary>${storyRows(m.news)}</details>`:''}
 ${milestones(m)}
 ${sect(chapterNo(anchors,'origin'),'所在地','LOCATION','','origin')}
 ${c?`<div class="maker-location"><a class="origin-city" data-key="city" href="${mapFirm(m)}">${icon('marker',28)}<div><b>${esc(c.name)} · ${esc(c.en)}</b><span>${esc(c.country)} / ${esc(c.region)}</span></div><strong>查看地图 ${icon('right',15)}</strong></a>
 <div><span>${esc(locationKind(m))} · ${level(m.site)}</span><p>${esc(m.site?.address||c.name)}</p></div></div>`:'<p>暂无具体位置</p>'}
 ${sect(chapterNo(anchors,'related'),'相关厂商','RELATED','','related')}
 <div class="realm-deck other-deck">${research.neighbors(m).map(k=>makerPoster(k)).join('')}</div></div></article>${footer()}`;
}
function noteModels(item,area){
 // A model can appear in several notes as well as the card grid.
 return item.models.map(getRobot).filter(Boolean).map(r=>`<a data-key="note-${area}-${esc(item.id)}-${r.id}" href="${unitLink(r)}">${esc(r.name)} ${icon('next',13)}</a>`).join('');
}
const notePath=(m,t)=>brandLink(m)+'/research?topic='+encodeURIComponent(t.id);
function researchBlock(m){
 const {tracks,lead}=m.reading;
 const selected=tracks.find(t=>t.id===args.get('topic'))||tracks[0];
 const i=tracks.indexOf(selected);
 return `<section class="research-body">
 ${sect('02',m.dossier?'研究专题':'业务概览',m.dossier?'FIELD NOTES':'OVERVIEW','','research')}
 ${lead?`<p class="research-lead">${esc(lead)}</p>`:''}
 <div class="research-reader">
 <nav aria-label="研究主题">${tracks.map((t,n)=>`<a href="${notePath(m,t)}" data-key="topic-${t.id}" data-topic="${t.id}" ${t===selected?'aria-current="true"':''}><small>${pad(n+1,2)}</small>${esc(t.title)}${icon('next',15)}</a>`).join('')}</nav>
 <section class="research-note" aria-live="polite"><div class="research-index"><b>${esc(m.name)}</b><span>${pad(i+1,2)} / ${pad(tracks.length,2)}</span></div>
 <h3>${esc(selected.title)}</h3><p>${esc(selected.text)}</p>
 <p class="scope-note">${esc(selected.scope)}</p>
 <div class="research-links">${noteModels(selected,'topic')}${selected.edge?next('#relations/'+m.id+'?edge='+selected.edge,'查看这条关系'):''}</div>
 </section>
 </div></section>`
}
function historyBlock(m){
 return `<div class="research-timeline">${m.dossier.milestones.map(t=>`<article><time>${esc(t.date)}</time><div><h3>${esc(t.title)}</h3><p>${esc(t.text)}</p><div class="research-links">${noteModels(t,'history')}</div></div></article>`).join('')}</div>`
}
function milestones(m){
 const news=industry.timeline?.(m.id)||[];
 if(!news.length)return '';
 const rows=list=>list.map(t=>`<div class="milestone"><a data-key="milestone-${esc(t.id)}" href="${esc(t.href)}"><time>${esc([t.dateLabel,t.date].filter(Boolean).join(' ')||'日期待核')}</time><span><strong>${esc(t.title)} ${icon('next',14)}</strong><small>${esc(t.detail)}</small></span></a></div>`).join('');
 return `<section class="milestones"><div class="subhead"><h3>产业动态</h3>${next('#relations/'+m.id,'查看产业关系')}</div>${rows(news.slice(0,3))}
 ${news.length>3?`<details${history.state?.moreNews?' open':''}><summary>展开其余 ${news.length-3} 条</summary>${rows(news.slice(3))}</details>`:''}</section>`
}
function storyRows(items){
 if(!items.length)return '';
 return `<div class="news-list">${items.map(e=>`<a class="event" data-key="event-${eventKey(e)}" href="${storyLink(e)}"><time>${e.date.replaceAll('-','.')}</time>${face(e.r)}<div><small>${esc(e.r.name)}　/　${esc(e.r.maker)}${e.places?.length?'　/　'+esc(e.places.map(p=>p.cityName).join('、')):''}</small><h3>${esc(e.title)}</h3><p>${esc(e.detail)}</p></div>${icon('right')}</a>`).join('')}</div>`
}
const caseMatches=(item,q)=>q.trim().split(/\s+/).every(word=>item.index.includes(caseTerm(word)));
function caseItems(){
 return caseBook.filter(c=>['task','stage','id'].every(k=>!args.get(k)||args.get(k)===(k==='id'?c.robot:c[k]))&&caseMatches(c,args.get('q')||''));
}
function casePreview(r){
 const photo=photoFor(r);
 if(!photo)return '';
 const cutout=isolated(r)&&meta(r).image?.slots?.includes('full');
 const image=cutout?backdrop(findMaker(r.makerId))+tall(r,false):
  `<img class="case-original" src="${esc(photo.src)}" alt="${esc(r.name)}">`;
 return `<button class="case-preview" data-photo="${r.id}" aria-label="查看${esc(r.name)}图像来源" title="机型资料图，不代表项目现场">
 ${image}<em><span>${cutout?'机型示意':'资料图'} · </span>${icon('photo',14)} 看原图</em></button>`;
}
function caseRecord(c){
 const {r,key,customer,stage,task,sector,title,steps}=c;
 const events=steps.map(({e,label})=>{
  return `<section class="case-step"><div><time datetime="${esc(e.date)}">${esc(e.date)}</time><b>${esc(label)}</b></div>
  <p>${esc(e.detail)}</p><div class="case-links"><a class="case-detail" data-key="event-${eventKey(e)}" href="${storyLink(e)}">查看进展 ${icon('right',15)}</a></div></section>`;
 }).join('');
 return `<article class="case-article" aria-labelledby="case-title">
 <div class="case-cover"><div class="case-byline"><span>${esc(sector)}　/　${caseTasks[task]}</span><b data-stage="${stage}">${stage}</b></div>
 <h2 id="case-title">${esc(customer)}</h2><p>${esc(title)}</p>
 <div class="case-machine">${casePreview(r)}<a class="case-unit" data-key="unit-${key}" href="${unitLink(r)}"><span><small>${esc(r.maker)}</small><strong>${esc(r.name)}</strong></span><b>机型档案 ${icon('right',16)}</b></a></div></div>
 <div class="case-steps">${events}</div></article>`;
}
function casesPage(){
 const list=caseItems(),selected=sub?list.find(c=>c.key===sub):list[0];
 const suffix=args.size?'?'+esc(args.toString()):'';
 const filters=`<div class="case-filters">${finder('客户、机型或行业')}${select('全部阶段','stage',['已投用','试点','计划'].map(s=>[s,s]))}${reset()}</div>`;
 const tasks=Object.entries({'':'全部',...caseTasks}).map(([id,name])=>`<button data-task="${id}" aria-pressed="${(args.get('task')||'')===id}">${name}</button>`).join('');
 const rows=list.map(c=>`<a data-key="case-${c.key}" href="#cases/${c.key}${suffix}" ${c===selected?'aria-current="true"':''}>
 ${face(c.r)}<span><strong>${esc(c.customer)}</strong><small>${esc(c.r.name)} · ${caseTasks[c.task]}</small></span><b data-stage="${c.stage}">${c.stage}</b></a>`).join('');
 const id=args.get('id'),model=id&&getRobot(id);
 const arrows=list.length>1&&selected?[-1,1].map(i=>{
  const target=list[(list.indexOf(selected)+i+list.length)%list.length];
  return `<a class="case-shift" data-key="shift-${i}" aria-label="${i<0?'上':'下'}一个案例" href="#cases/${target.key}${suffix}">${icon(i<0?'left':'right',16)}</a>`;
 }).join(''):'';
 const body=selected?`<div class="case-layout"><nav class="case-list" aria-label="客户案例列表">${rows}</nav>${caseRecord(selected)}</div>`:
 `<div class="empty"><p>${sub?'当前列表中没有这个案例。':'没有找到符合条件的案例。'}</p><a href="#cases">查看全部案例</a></div>`;
 return `${exploreTabs()}<section class="wrap content collection cases">
 <div class="case-top">${pagesTitle('FIELD CASES','客户案例')}${filters}</div>${model?`<div class="case-scope">当前机型 · ${esc(model.name)}</div>`:''}
 <div class="case-options"><div class="case-tasks" role="group" aria-label="作业环节">${tasks}</div>
 <div class="case-counter" aria-live="polite">${model?`<span class="case-model">${esc(model.name)} · </span>`:''}${list.length} 个案例${arrows}</div></div>
 ${body}</section>${footer()}`;
}
function alignCase(){
 const link=$('.case-list [aria-current]'),rail=$('.case-list');
 if(!link||!rail)return;
 const item=link.getBoundingClientRect(),box=rail.getBoundingClientRect();
 if(item.right>box.right||item.left<box.left)rail.scrollLeft+=item.left-box.left;
 if(item.bottom>box.bottom||item.top<box.top)rail.scrollTop+=item.top-box.top-(box.height-item.height)/2;
}
function caseLink(e){
 const item=caseBook.find(c=>c.steps.some(step=>step.e===e));
 return item?next('#cases/'+item.key,'查看客户案例'):'';
}

function directory(){
 const {news:list}=research.select(args);
 const currentUnit=getRobot(args.get('id'));
 const active=[args.get('country'),findMaker(args.get('maker'))?.name,groups.find(g=>g[0]===args.get('sector'))?.[1],args.get('role'),currentUnit?.name].filter(Boolean);
 return `${exploreTabs()}<section class="wrap content directory">
 <div class="feed-tools">
 <h1>机型进展</h1><span role="status">${list.length} 条</span>
 ${finder('按机型或厂商搜索')}${select('全部年份','year',distinct(events.map(e=>e.date.slice(0,4))).map(y=>[y,y+' 年']))}
 ${active.length?`<span>${esc(active.join(' · '))}</span>`:''}${args.size&&list.length?reset():''}</div>
 ${list.length?storyRows(list):zero('没有符合条件的记录。')}</section>${footer()}`;
}
function story(e){
 if(!e)return missing();
 const r=e.r,project=caseLink(e),m=findMaker(r.makerId);
 const more=research.readNext(e);
 return `<article class="wrap story-page" style="${theme(m)}"><div class="story-back">${returnLink('#timeline','机型进展')}${trail(r)}</div>
 <div class="story-lead">
 <div class="story-plate" aria-hidden="true">${cardScene(r,m)}</div>
 <div class="story-text"><div class="cover-kicker">机体纪事 <span>${e.date.replaceAll('-','.')}</span></div><h1>${esc(e.title)}</h1><p>${esc(e.detail)}</p>${e.places?.length?`<div class="event-places">${e.places.map(p=>`<a href="${mapEvent(e,p)}">${icon("marker",15)}${esc(p.cityName)} · ${esc(p.address)} ${icon("right",15)}</a>`).join("")}</div>`:""}${project?`<div class="event-case">${project}</div>`:''}</div>
 <a class="story-unit" href="${unitLink(r)}" data-key="subject">${face(r,true)}<span>${esc(r.name)}</span>查看机体档案 ${icon('right',16)}</a></div>
 <div class="sections">${sect('01','机体与厂商','CONTEXT')}<div class="context"><p>${esc(intro(r))}</p>${badge(r)}</div>
 ${more.length?sect('02','相关进展','READ NEXT')+storyRows(more):''}</div></article>${footer()}`;
}
// Stay inside the originating roster, including its filters, while switching dossiers.
function cycle(r){
 let roster=history.state?.roster?.map(getRobot).filter(Boolean);
 if(!roster?.includes(r))roster=sorted(robots);
 if(roster.length<2)return '';
 const i=roster.indexOf(r);
 return `<nav class="cycle" aria-label="切换机体">${[-1,1].map(d=>{
  const other=roster[(i+d+roster.length)%roster.length];
  return `<a href="${unitLink(other)}" data-cycle="${d}" title="${esc(other.name)}" aria-label="${d===1?'下一台':'上一台'}，${esc(other.name)}">${icon(d===1?'right':'left',19)}</a>`
 }).join('')}</nav>`
}
function specs(r){
 const {reader={},specs=[]}=meta(r);
 const values=r.specs.map((s,i)=>({s,i,v:specs[i]||{}}));
 const row=({s,i,v})=>{
   const label=specLabel(s),value=reader.specs?.[s.label]||s.value;
   const note=distinct([reader.configs?.[s.label]??v.config,v.generation].filter(x=>x&&x!=='未知'&&!label.includes(x))).join(' · ');
   const scope=[v.group,v.scope].filter(x=>x&&x!=='机型'&&x!=='配置').join(' · ');
   return `<div class="spec-cell${value.length>21?' spec-wide':''}"><small class="metric-group">${esc(scope)}
     <button type="button" data-spec="${i}" aria-haspopup="dialog" aria-label="查看${esc(label)}的口径与出处">${icon('book',14)}${s.conflictSource?'分歧':'出处'}</button></small>
     <span>${esc(label)}</span><strong class="${value.length>12?'longval':''}">${esc(value)}</strong>
     ${note?`<small class="spec-note">${esc(note)}</small>`:''}</div>`;
 };
 const field=x=>['实测','项目','计划'].includes(x.v.scope);
 const grid=list=>list.length?`<div class="specs">${list.map(row).join('')}</div>`:'';
 const benchmarks=values.filter(field);
 return grid(values.filter(x=>!field(x)))+(benchmarks.length?'<h3 class="bench-title">项目、实测与计划</h3>'+grid(benchmarks):'');
}
function dossier(r){
 if(!r)return missing();
 const related=research.related(r);
 const chapters=[['specs','规格'],...(r.events.length?[['events','进展']]:[]),...(related.length?[['related','相关机型']]:[])];

 const news=events.filter(e=>e.r===r);
 const m=findMaker(r.makerId),p=photoFor(r),plate=editions[r.id],feature=episode(r);
 const partial=!meta(r).image?.slots?.includes('full');
 const kind=plate?.artwork?.full?'概念立绘':renderModel(r)?'仿真模型':partial&&isolated(r)?'局部合成图':partial?(meta(r).image?.scene||'局部资料图'):isolated(r)?'资料图合成':p?.kind;
 const hasLinks=industry.nodes.get(m.id)?.rows.some(e=>e.models.includes(r.id));
 return `<article class="profile" style="${theme(m)}">
 <section data-edition-unit="${r.id}" style="${theme(m)}" class="splash ${plate?'has-plate':''} ${layoutOf(r)} ${!window.PHOTOS?.[r.id]?'press-profile':''} ${sizeClass(r)} unit-${r.id}">
 ${backdrop(m)}${plate?`<div class="hero-anchor">${tall(r)}</div>`:tall(r)}
 ${returnLink('#catalog','机体图鉴')}${cycle(r)}
 ${!p?`<a class="caption source-public" href="${esc(publicSources[r.id])}" target="_blank" rel="noopener noreferrer">暂无公开图 · 查看原始资料 ${icon("go",16)}</a>`:""}
 ${p&&kind?`<div class="edition-caption"><span>${esc(kind)}</span>${isolated(r)?'<span class="scene-caption">概念场景</span>':''}</div>`:''}
 <div class="identity">
 ${heading(r)}
 <div class="read-next"><a class="primary" data-scroll="specs" href="${unitLink(r)}/specs">查看规格 ${icon('down',18)}</a>
 ${p?`<a class="profile-net" data-key="gallery" href="#gallery/${r.id}${plate?'?view=art':''}">${icon('photo',16)} 机型图库</a>`:''}${hasLinks?`<a class="profile-net" data-key="industry" href="#relations/${m.id}?model=${r.id}">${icon('all',16)} 机型关系</a>`:''}</div>
 ${feature||news.length?`<a class="profile-story" data-key="read-${r.id}" href="${feature?.href||storyLink(news[0])}">${icon('book',17)}<span>${esc(feature?.title||news[0].title)}</span>${icon('right',16)}</a>`:''}
 </div>
 ${p?`<button class="caption" data-photo="${r.id}">${icon('photo',17)} 图像来源${p.license?` <span>© ${esc(p.credit)}</span>`:''}</button>`:''}
 </section>

 <nav class="chapters" aria-label="档案章节"> ${chapters.map(([k,t])=>`<a href="${unitLink(r)}/${k}" data-scroll="${k}">${t}</a>`).join('')}</nav>
 <div class="wrap sections">
 ${sect('01','机体规格','SPECIFICATIONS','','specs')}
 <div class="machine-facts">
 <div><small>型号</small><b>${esc(r.nameEn)}</b></div>
 <div><small>厂商</small>${badge(r,'specs')}</div>
 <div><small>厂商所在地</small>${m.city?`<a href="${mapFirm(m)}">${esc([m.country,m.city.name].filter((v,i,a)=>a.indexOf(v)===i).join(' · '))} ${icon('map',15)}</a>`:esc(m.country)}</div>
 <div><small>形态与移动方式</small><b>${esc(distinct([body(r),...(meta(r).mobility||[]).filter(x=>!body(r).includes(x))]).join(' · '))}</b></div>
 <div><small>典型用途</small><b>${esc(role(r))}</b></div>
 <div><small>首次公开</small><b>${firstAppearance(r)}${meta(r).debut?.scope?' · '+esc(meta(r).debut.scope):''}</b></div>
 </div>
 ${specs(r)}
 <div class="roles">${pickRoles(r).map(t=>`<a href="#catalog?role=${encodeURIComponent(t)}">${esc(t)} ${icon('next',12)}</a>`).join('')}</div>
 ${news.length?`<section>${sect('02','机型进展','UPDATES',caseBook.some(c=>c.r===r)?next('#cases?id='+r.id,'客户案例'):'','events')}
 ${feature?`<a class="briefing" data-key="story-highlight" href="${feature.href}">
 <div class="brief-visual">${editions[r.id]?`<div class="key-story c-${r.id}">${backdrop(m)}${tall(r)}</div>`:face(r)}</div>
 <div><small>${esc(feature.date)}　/　${esc(preferred(r))}</small><h3>${esc(feature.title)}</h3><p>${esc(feature.body)}</p>
 <strong>阅读全文 ${icon('right',17)}</strong></div></a>`:''}
 ${storyRows(news.filter(e=>eventKey(e)!==feature?.event))}
 ${m.reading?`<div class="related-studies">${m.reading.tracks.filter(t=>t.models.includes(r.id)).map(t=>next(notePath(m,t),m.name+' · '+t.title)).join('')}</div>`:''}
 </section>`:''}
 ${related.length?`${sect(chapterNo(chapters,'related'),'相关机型','RELATED','','related')}<div class="tiles">${related.map(x=>card(x.r,x.reason)).join('')}</div>`:''}
 </div></article>${footer()}`
}
function missing(){return `<div class="empty"><h1>未找到这份档案</h1>${next('#catalog','返回机体图鉴')}</div>`}
const closeInfo=()=>`<button data-close class="close" aria-label="关闭">${icon('close')}</button>`;
function debutInfo(r){
 const d=r&&meta(r).debut;
 if(!d?.source)return;
 const src=d.source,host=new URL(src.url).hostname.replace(/^www\./,'');
 const precision={4:'年',7:'月',10:'日'}[d.date.length];
 info.className='spec-info';
 info.ariaLabel=r.name+' · 首次公开出处';
 info.innerHTML=`${closeInfo()}<small>${esc(r.maker)} · ${esc(r.name)}</small>
   <h2>首次公开</h2>
   <p class="spec-value">${d.date.replaceAll('-','.')}${precision==='日'?'':' · 精确到'+precision}</p>
   ${d.scope?`<p>${esc(d.scope)}</p>`:''}
   <ul><li><small>${esc(src.publisher||host)} · 资料核验于 ${esc(src.checked)}</small>
   ${sourceLink({...src,publisher:src.publisher||host},src.title)}</li></ul>`;
 info.showModal();
 info.scrollTop=0;
}
function specInfo(r,index){
 const s=r?.specs[index];
 if(!s)return;
 const model=meta(r),v=model.specs[index]||{};
 const field=window.LRFields.read(r,model).find(f=>f.spec===s);
 const notes=distinct([v.config,v.generation].filter(x=>x&&x!=='未知')).join(' · ');
 const refs=distinct([s.source,...(s.additionalSources||[]),s.conflictSource].filter(Boolean));
 const links=refs.map(id=>{
   const src=bySource(r,id);
   if(!src)return '';
   const kind=id===s.conflictSource?'不同口径':id===s.source?'主要出处':'补充出处';
   const link=sourceLink(src,src.title);
   return link?`<li><small>${kind} · ${esc(src.publisher)}</small>${link}</li>`:'';
 }).join('');
 info.className='spec-info';
 info.ariaLabel=r.name+' · '+s.label+'的口径与出处';
 info.innerHTML=`${closeInfo()}<small>${esc(r.maker)} · ${esc(r.name)}</small>
   <h2>${esc(s.label)}</h2>
   <p class="spec-value">${esc(s.value)}</p>
   ${notes?`<p>${esc(notes)}</p>`:''}
   ${field?`<p>卡面显示 · ${esc([window.LRFields.edition(r.id),field.label,field.value].filter(Boolean).join(' '))}</p>`:''}
   ${s.origin?`<p>原表字段 · ${esc(s.origin.field)}<br>${esc(s.origin.value)}</p>`:''}
   ${links?`<ul>${links}</ul>`:'<p>出处待核</p>'}`;
 info.showModal();
 info.scrollTop=0;
}
function displayCredit(r){
 const plate=editions[r.id], a=plate?.artwork;
 if(!a&&plate?.cardScene&&data.environments?.[plate.cardScene])return '机体采用同型号资料图。竖卡背景「'+data.environments[plate.cardScene].title+'」由 Robomon / Antigravity 制作，仅作概念场景。';
 if(!a)return plate?'机体采用同型号资料图，背景为概念场景。':'';
 const slots=Object.entries({card:'卡面',full:'全身',avatar:'头像'}).filter(([key])=>a[key]).map(([,name])=>name);
 return slots.join('、')+'立绘由 '+a.credit+' 制作。姿态和细节经过艺术处理。';
}
function photo(r,mode='model'){
 const original=r.photo||photoFor(r);
 if(!original)return;
 const shots=[
   ['model','图像来源',original],
   ['action','卡面动作原片',window.LR1Art.actions[r.id]],
   ['full','整机实拍',window.LR1Art.fullPhotos[r.id]]
 ].filter(([, ,img])=>img);
 const [key,name,p]=shots.find(([id])=>id===mode)||shots[0];
 const extra=key!=='model';
 const caption=p.caption||r.maker+' · '+r.name+'。';
 const creditLink=(url,label)=>sourceLink({url,publisher:p.credit,title:caption},label);
 const detail=meta(r).image||{};
 const jumps=route==='gallery'?'':'<a class="proof-gallery" href="#gallery/'+r.id+'">查看图库 '+icon('right',16)+'</a>';
 const status=extra?'仅供本地审阅，展示与裁切许可待核。请勿据此判断机体代际或配置。':distinct([detail.scene,detail.crop].filter(Boolean)).join(' · ');
 const modes=shots.length>1?`<div class="proof-modes" role="group" aria-label="切换原图">${shots.map(([id,label])=>
   `<button data-photo="${r.id}" data-photo-mode="${id}" aria-pressed="${key===id}">${label}</button>`).join('')}</div>`:'';
 info.className='proof';
 info.ariaLabel=r.name+' · '+name;
 info.innerHTML=`${closeInfo()}<h2>${esc(r.name)} <small>${esc(p.kind||'厂商演示图')}</small>${jumps}</h2>
 ${modes}
 ${p.portrait?`<details class="model-source"><summary>仿真模型与使用许可</summary><p>${esc(p.portrait.caption)}</p>${sourceLink({url:p.portrait.url,publisher:p.portrait.credit,title:p.portrait.kind},p.portrait.credit)}<pre>${esc(p.portrait.licenseNotice||'')}</pre></details>`:''}
 <img alt="${esc(r.name+' · '+caption)}" src="${esc(p.src)}">
 <p>${esc(caption)}</p>${status?`<p class="asset-terms">${esc(status)}</p>`:''}
 <div class="proof-links">${creditLink(p.url,p.credit)}${p.temporary?`<a class="source" href="${esc(p.src)}" target="_blank" rel="noopener noreferrer">本地原图 ${icon('go',14)}</a>`:p.original&&p.original!==p.url?creditLink(p.original,'原始文件'):''}
 ${p.license?creditLink(p.license,'CC BY-SA 4.0'):''}</div>
 <small>${p.license?'摄影 © '+esc(p.credit)+'。裁切和明暗处理后的机体图层沿用 CC BY-SA 4.0。':'图片版权归原权利人。'} ${extra?'':esc(displayCredit(r))}</small>`;
 if(!info.open)info.showModal();
 else $('[data-photo-mode][aria-pressed="true"]',info)?.focus({preventScroll:true});
 info.scrollTop=0;
}
function notes(){
 info.className='';
 info.ariaLabel='版权与署名';
 info.innerHTML=`${closeInfo()}<h2>版权与署名</h2>
 <p>概念立绘由 Robomon / Antigravity 制作，场景为创作背景。点击型号可查看图像来源和许可。</p>
 <p>宇树 G1、H1、H2、R1 模型渲染依据 <a href="../assets/License.txt">BSD-3-Clause</a>。Spot 照片 © Jonte，裁切后的图层按 <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a> 共享。</p>
 <details class="art-index"><summary>厂商场景 · ${makers.length} 幅</summary>
 <div class="credits">${makers.map(m=>`<a href="#gallery/${m.id}?view=scene">${esc(m.name)} · ${esc(environment(m).title)}</a>`).join('')}</div></details>
 <div class="credits">${robots.filter(photoFor).map(r=>`<button data-photo="${r.id}">${esc(r.name)} · ${esc(photoFor(r).credit)}</button>`).join('')}</div>
 <p>厂商及事件使用城市代表点，不代表具体地址。地图徽章为站内设计。</p>
 <p>坐标与底图　<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap contributors</a>　·　<a href="https://www.amap.com/" target="_blank" rel="noopener noreferrer">高德地图</a>　·　<a href="https://www.naturalearthdata.com/" target="_blank" rel="noopener noreferrer">Natural Earth</a>　·　<a href="https://github.com/vasturiano/three-globe/tree/master/example/img" target="_blank" rel="noopener noreferrer">Blue Marble 地表纹理 · three-globe</a>　·　城市坐标 © <a href="https://www.geonames.org/" target="_blank" rel="noopener noreferrer">GeoNames</a>（<a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer">CC BY 4.0</a>）</p>
 <details><summary>地图许可与署名</summary><pre id="terms"></pre></details>`;
 $('#terms',info).textContent="MIT License\n\nCopyright (c) 2019 Vasco Asturiano\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n";info.showModal()
}
function showSearch(opener,restore){
 searchOpener=opener;
 search.innerHTML=`<div class="searchbox">${icon('search')}<input type="search" aria-label="搜索" placeholder="机体、厂商、客户、城市或投资方" autocomplete="off" maxlength="100"><button data-close aria-label="关闭搜索">${icon('close')}</button></div><div class="search-results"></div>`;
 const input=$('input',search);
  input.oninput=()=>{

   const q=input.value.trim(),items=q?research.search(q):features,company=research.company(q);
   const hit=q?industry.search(q.slice(0,70)):null;
   const link=company?`<a class="industry-result maker-result" data-key="search-brand-${company.id}" href="${brandLink(company)}" style="${theme(company)}">${symbol(company)}<span><b>${esc(company.name)}</b> · 厂商</span><small>${company.items.length?company.items.length+' 款':esc(company.kind)}</small>${icon('right',17)}</a>`:'';
   const exact=items.filter(r=>research.exactModel(r,q)),rest=items.filter(r=>!exact.includes(r));
   const shortcut=hit&&hit.count&&exact.length<2?`<a data-key="industry-result" class="industry-result" href="${esc(hit.href)}">${icon('all',20)}<span><b>${esc(hit.label)}</b> · 产业关系</span><small>${hit.count} 条</small>${icon('right',17)}</a>`:'';
   const rows=list=>list.map(r=>row(r,'result')).join('');
   const matches=q?caseBook.filter(c=>caseMatches(c,q)):[];
   const related=matches.length?`<a class="industry-result" data-key="search-cases" href="#cases?q=${esc(encodeURIComponent(q))}">${icon('book',20)}<span><b>${esc(q)}</b> · 客户案例</span><small>${matches.length} 项</small>${icon('right',17)}</a>`:'';
   const city=q&&districts.find(c=>c.name===q||c.en?.toLowerCase()===q.toLowerCase());
   const place=city?`<a class="industry-result" data-key="search-city-${city.id}" href="${globeLink(city)}">${icon('map',20)}<span><b>${esc(city.name)}</b> · 地图</span>${icon('right',17)}</a>`:'';
   $('.search-results',search).innerHTML=rows(exact)+link+place+related+shortcut+rows(rest)||'<div class="empty">没有匹配的机体、厂商、客户或产业关系</div>';

 };
  search.onkeydown=e=>{
    if(e.isComposing||e.keyCode===229)return;
    const results=Array.from(search.querySelectorAll('.search-results a'));
    const i=results.indexOf(e.target);
    if(e.key==='Enter'&&e.target===input){e.preventDefault();results[0]?.click()}
    if(e.key==='ArrowDown'||e.key==='ArrowUp'){
      e.preventDefault();
      const next=e.key==='ArrowDown'?Math.min(i+1,results.length-1):i-1;
      (results[next]||input).focus();
    }
  };
 input.value=restore?.term??'';
 input.oninput();search.showModal();
 const result=restore?.key&&$('[data-key="'+CSS.escape(restore.key)+'"]',search);
 if(result){result.focus();result.scrollIntoView({block:'nearest'})}else input.focus();
 search.onclose=()=>{if(search.open)return;search.replaceChildren();if(history.state?.search)history.replaceState({...history.state,search:null},'')};
}

history.scrollRestoration='manual';
function chapters(){
 const links=Array.from(document.querySelectorAll('.chapters a'));
 if(!links.length)return;
 const update=()=>{
 const cut=$('.chapters').getBoundingClientRect().bottom+44;
 let id=links[0].dataset.scroll;
 for(const l of links){const t=document.getElementById(l.dataset.scroll);if(t&&t.getBoundingClientRect().top<=cut)id=l.dataset.scroll}
 if(scrollY+innerHeight>=document.documentElement.scrollHeight-2)id=links.at(-1).dataset.scroll;
 for(const a of links){
   const selected=a.dataset.scroll===id;
   a.classList.toggle('on',selected);
   if(selected)a.setAttribute('aria-current','location');else a.removeAttribute('aria-current');
 }
 };
 update();window.addEventListener('scroll',update,{passive:true});
 cleanup=()=>window.removeEventListener('scroll',update)
}
function render(restore=true){
 cleanup?.();cleanup=null;drawn=current();
 const [path,q]=drawn.slice(1).split(/\?(.*)/s);[route,sub,anchor]=path.split('/');args=new URLSearchParams(q);
 route=({unit:'robot',dossier:'robot',regions:'makers',champions:'catalog'})[route]||route;
 // Keep pre-existing bookmarks useful without exposing the audit index.
 if(route==='sources'){
   const model=getRobot(args.get('id')||sub);
   route=model?'robot':'catalog';sub=model?.id;anchor=model?'specs':null;
 }
 if(route==='robot'&&anchor==='references')anchor='specs';
 if(route==='catalog'&&Object.hasOwn(types,sub)&&!args.has('type'))args.set('type',sub);
 if(route==='catalog'&&sub==='model'){route='makers';args.set('focus','models')}
 if(route==='catalog'&&sub==='parts'){route='makers';args.set('focus','parts')}
 const target=getRobot(sub),m=findMaker(sub);
 const item=snapshot.lookup(anchor,sub);
 const eventTarget=snapshot.lookup(args.get('event'));
 const title=({cases:caseBook.find(c=>c.key===sub)?.customer||'客户案例',map:cityById(sub)?.name||m?.city?.name,robot:target?.name,maker:m?.name,story:item?.title,sources:'机体图鉴'})[route]||pageNames[route]||'机体图鉴';
 document.title=title+' · Robomon';
 head();
 document.body.dataset.page=route;
 document.body.classList.toggle('map-page',route==='map');
 slide=Math.max(0,Math.min(features.length-1,history.state?.slide??0));
 switch(route){
 case 'explore':app.innerHTML=home();break;
 case 'catalog':app.innerHTML=catalog();window.LR1.mount(app);break;
 case 'cases':app.innerHTML=casesPage();alignCase();break;
 case 'gallery':app.innerHTML=gallery();alignGallery();break;
 case 'map':{
 app.innerHTML='<div id="world"></div>';
 cleanup=window.mountAtlas($('#world'),{
   role:preferred,backdrop,locationKind,cities:districts,initial:cityById(sub)||m?.city||null,esc,face,visual,theme,cityArt,symbol,icon,
   brandLink,unitLink,storyLink,eventKey,eventGroup,globeLink,sorted,serialKeys:r=>window.AtlasResearch.serialKeys(r,meta),
   target:args.get('event')?'event='+(eventTarget?eventKey(eventTarget):args.get('event')):args.get('maker')?'maker='+args.get('maker'):m?.city&&!cityById(sub)?'maker='+m.id:null,layer:args.get('layer'),startWorld:!!history.state?.showWorld,
   panelScroll:history.state?.panelScroll,
   changeCity(c,mode,query=''){
     const hash=globeLink(c)+(query?'?'+query:'');
     if(current()===hash)return;
     const st=history.state||{};
     // Treat map flights as one exploration session. Preserve a single return to the global view.
     if(!c&&st.atlasRoot&&mode!=='world'){
       history.back();return
     }
     if(c&&!sub)history.pushState({from:current(),atlasRoot:true},'',hash);
     else history.replaceState({...st,focus:null,showWorld:mode==='world',panelScroll:0,atlasRoot:!!c&&st.atlasRoot},'',hash);
     sub=c?.id;drawn=current();document.title=(c?.name||'地图')+' · Robomon';
   }
 });
 break}
 case 'relations':cleanup=window.mountNetwork(app,{index:industry,returnLink,selectEdge(hash){history.replaceState({...history.state,focus:null},'',hash);drawn=current()},makers,robots,sub,args,esc,icon,theme,symbol,mark,face,brandLink,unitLink,findMaker,getRobot,visual,backdrop,cityArt});break;
 case 'makers':app.innerHTML=makerList();break;
 case 'maker':app.innerHTML=makerPage(m);break;
 case 'robot':app.innerHTML=dossier(target);break;
 case 'story':app.innerHTML=story(item);break;
 case 'timeline':app.innerHTML=directory();break;
 default:app.innerHTML=missing();
 }
 if(restore){
 const state=history.state;
 const section=(route==='robot'||route==='maker')&&anchor&&Array.from(document.querySelectorAll('.chapters [data-scroll]')).some(link=>link.dataset.scroll===anchor);
 if(section&&state?.y==null)document.getElementById(anchor)?.scrollIntoView();else scrollTo(0,state?.y??0);
 const focused=state?.focus&&$(state.focus);
 (focused||app).focus({preventScroll:true});
 if(state?.search)showSearch($('.search-trigger'),state.search)
 }
 if(['robot','maker'].includes(route))chapters()
}
function focusFor(el){
 if(!el?.dataset)return '';
 const key=['key','task','type','view','param','search','photo','slide','country','focus','extra','refine','notes'].find(k=>Object.hasOwn(el.dataset,k));
 if(key)return '[data-'+key+'="'+CSS.escape(el.dataset[key])+'"]';
 if(!el.hash)return '';
 // The top bar, page content and footer often link to the same route.
 const scope=el.closest('#bar')?'#bar ':el.closest('footer')?'footer ':el.closest('#app')?'#app ':'';
 return scope+'a[href="'+CSS.escape(el.getAttribute('href'))+'"]';
}
function remember(el,query=null,view=cardView()){
 history.replaceState({...history.state,...(route==='catalog'?{grid:view}:{}),y:scrollY,
   stories:!!$('.research-stories[open]'),moreNews:!!$('.milestones details[open]'),
   focus:focusFor(el),panelScroll:$('.metro-scroll')?.scrollTop??0,slide,search:query},'')
}
function navigate(hash,from,query){
 const listingLink=from?.closest?.('.browser,.catalog-cover');
 flushListing();
 if(listingLink&&!from.isConnected){
   from=$(focusFor(from));
   if(!from||from.hash!==hash)return;
 }
 if(hash===current()){scrollTo(0,0);return}
 let roster;
 if(!query&&hash.startsWith('#robot/')){
   if(route==='gallery'&&args.get('view')!=='scene'){
     roster=Array.from(document.querySelectorAll('.g-list [data-key]'),link=>getRobot(link.dataset.key.slice(5))).filter(Boolean);
   }
   else if(route==='catalog')roster=catalogItems();
   else if(route==='makers'){
     const m=findMaker(getRobot(hash.split('/')[1])?.makerId);
     if(m)roster=makerUnits(m,research.select(args).matches.filter(r=>r.makerId===m.id));
   }
   else if(route==='cases')roster=distinct(caseItems().map(c=>c.r));
   else if(route==='maker'&&findMaker(sub))roster=makerUnits(findMaker(sub));
   else if(route==='explore'&&from?.matches('.model-hit,.primary,.stage-numbers'))roster=features;
   else if(route==='map')roster=Array.from(document.querySelectorAll('.metro-unit'),a=>getRobot(a.hash.split('/')[1])).filter(Boolean);
 }
 remember(from,query);
 history.pushState({from:current(),listing:listingLink?route:null,viaSearch:!!query,roster:roster?.map(r=>r.id)},'',hash);
 render()
}
// Returning the chapter above the results must not push the controls
// down while the reader is still working in the listing.
function alignListing(){
 const y=$('.catalog-cover')?.offsetHeight||0;
 scrollTo(0,y);
 if(history.state?.y!==scrollY)history.replaceState({...history.state,y:scrollY},'');
}
function change(key,value,el){
 const localQuery=$('.browser-head input')?.value.trim();
 if(localQuery!==undefined&&key!=='q'){
   clearTimeout(pendingSearch);
   if(localQuery)args.set('q',localQuery);else args.delete('q');
 }
 if(route==='gallery'&&key==='q'){
   gallerySwap(galleryURL('',args.get('view')||'body',value,args.get('filter')||''),'.finder input');return
 }
 if(key==='country'&&value){
   if(!makers.some(m=>m.country===value&&m.city?.id===args.get('city')))args.delete('city');
   if(findMaker(args.get('maker'))?.country!==value)args.delete('maker');
   if(getRobot(args.get('id'))?.country!==value)args.delete('id');
 }
 if(key==='maker'&&value&&getRobot(args.get('id'))?.makerId!==value)args.delete('id');
 if(key==='sector'){if(value==='exact')return;args.delete('role')}
 if(!key)args=new URLSearchParams();
 else {if(key!=='p')args.delete('p');if(value)args.set(key,value);else args.delete(key)}
 const hash='#'+route+(args.size?'?'+args:'');
 const listing=!!$('.browser-head');
 let focus=key==='q'?'.finder input':focusFor(el);
 if(key==='p'){
   if(el.closest('.catalog-nav')){
     const next=el===el.parentElement.lastElementChild;
     const {page,pages}=catalogPage(catalogItems().length);
     focus='.catalog-nav button:'+((next?page<pages:page===1)?'last':'first')+'-child:enabled';
   }else focus=catalogTargets;
 }else if(listing&&!el)focus='.browse-tabs [aria-pressed="true"]';
 history.replaceState({...history.state,focus,y:0},'',hash);render();
 if(listing)alignListing();
}
function switchFeature(i,el){
 slide=(i+features.length)%features.length;
 const wrap=$('.launch');
 wrap.innerHTML=launch(features[slide]);
 history.replaceState({...history.state,slide},'');
 if(el)wrap.querySelector(el)?.focus({preventScroll:true});
 // Replacing focused thumbnails can move the browser's scroll anchor.
 if(wrap.getBoundingClientRect().top<bar.getBoundingClientRect().bottom-1)
   window.scrollTo({top:0,behavior:'instant'});
}
document.addEventListener('click',e=>{
 const t=e.target.closest('button,a');
 if(!t){
 if(e.target.matches('dialog')){const b=e.target.getBoundingClientRect();if(e.clientX<b.left||e.clientX>b.right||e.clientY<b.top||e.clientY>b.bottom)e.target.close()}
 return;
 }
 const d=t.dataset;
 if('cover'in d){
  if(t.getAttribute('aria-pressed')==='true')return;
   const cover=t.closest('.catalog-cover');
   const buffer=document.createElement('template');
  history.replaceState({...history.state,cover:d.cover},'');
   buffer.innerHTML=catalogCover();
   const next=$('.catalog-cover',buffer.content);
   if(!next)return;
   cover.className=next.className;
   cover.style.cssText=next.style.cssText;
   $('.cover-world',cover).replaceWith($('.cover-world',next));
   $('.cover-copy',cover).replaceWith($('.cover-copy',next));
   for(const button of cover.querySelectorAll('[data-cover]'))button.setAttribute('aria-pressed',String(button===t));
   t.focus({preventScroll:true});
  return;
 }
 if(t.matches('a[href^="#"]')){
 if(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey||e.button!==0)return;
 e.preventDefault();
 // Closing the image dialog returns focus to the control that opened it.
 const fromInfo=info.open;
 if(fromInfo)info.close();
 if(t.matches('.case-shift,.case-list a')){
   history.replaceState({...history.state,focus:focusFor(t),y:0},'',t.hash);
   render();
   return
 }
 if('swap'in d){
   gallerySwap(t.hash,d.move?'[data-move="'+d.move+'"]':d.mode?'.gallery-head [aria-current]':t.closest('.g-list')?'.g-list [aria-current]':'.g-chips [aria-current]');
   return
 }
 if('topic'in d){
   args=new URLSearchParams({topic:d.topic});
   history.replaceState({...history.state,y:scrollY,focus:focusFor(t)},'',t.hash);
   drawn=current();anchor='research';
   const region=$('.research-body');
   region.outerHTML=researchBlock(findMaker(sub));
   $('[data-topic="'+CSS.escape(d.topic)+'"]').focus({preventScroll:true});
   if(matchMedia('(max-width:760px)').matches)$('.research-reader').scrollIntoView({block:'start'});
   return
 }
 if('cycle'in d){
   const retain=t.matches(':focus-visible');
   history.replaceState({...history.state,focus:null,y:0},'',t.hash);
   render();
   if(retain)$('[data-cycle="'+d.cycle+'"]')?.focus({preventScroll:true});
   return;
 }
 if('scroll'in d){
 if(route==='robot'||route==='maker'){
   const topic=route==='maker'&&args.get('topic');
   const hash=topic?t.hash+'?topic='+encodeURIComponent(topic):t.hash;
   history.replaceState({...history.state,y:null},'',hash);
   drawn=current();
 }
 document.getElementById(d.scroll)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return
 }
 if('back'in d&&history.state?.from){history.back();return}
 if(t.closest('#bar nav,.explore-tabs')&&!history.state?.viaSearch&&
    (history.state?.listing===t.hash.slice(1)||
     (history.state?.from?.split('?')[0]===t.hash&&(sections[route]===t.hash.slice(1)||t.closest('.explore-tabs'))))){
   history.back();return
 }
 const origin=search.open?searchOpener:fromInfo?document.activeElement:t;
 const query=search.open?{term:$('input',search).value,key:t.dataset.key}:null;
 if(search.open)search.close();
 navigate(t.hash,origin,query);
 }else if('slide'in d){switchFeature(+d.slide,'[data-slide="'+d.slide+'"]')}
 else if('step'in d){switchFeature(slide+Number(d.step),'[data-step="'+d.step+'"]')}
 else if('notes'in d)notes();
 else if('task'in d)change('task',d.task,t);
 else if('country'in d)change('country',d.country,t);
 else if('focus'in d)change('focus',d.focus,t);
 else if('type'in d)change('type',d.type,t);
 else if('reset' in d)change('','',null);
 else if('page' in d)change('p',d.page,t);
 else if('search' in d)showSearch(t);
 else if('refine'in d){
   const refine=t.getAttribute('aria-expanded')!=='true';
   $('#refine').hidden=!refine;
   t.setAttribute('aria-expanded',String(refine));history.replaceState({...history.state,refine},'');
 }
 else if('unset'in d)change(d.unset,'',null);
 else if('extra'in d)change(d.extra,t.getAttribute('aria-pressed')==='true'?'':({art:'1',focus:'research',order:'debut'})[d.extra],t);
 else if('top'in d){scrollTo(0,0);app.focus({preventScroll:true})}
 else if('neutral'in d){
   const on=$('.exhibit').classList.toggle('neutral');
   t.setAttribute('aria-pressed',String(on));storeWrite('neutral',on);
 }
 else if('panorama'in d){
   const art=environment(findMaker(d.panorama)),image=$('.exhibit .panorama-print img');
   if(art&&image){
     info.className='proof panorama-view';
     info.ariaLabel=art.title;
     info.innerHTML=`${closeInfo()}<h2>${esc(art.title)}</h2><img src="${esc(image.src)}" alt="${esc(art.title)}"><small>${esc(findMaker(d.panorama).name)}　/　${esc(art.model)}　·　仅作环境插画</small>`;
     info.showModal();info.scrollTop=0;
   }
 }
 else if('photo'in d)photo(getRobot(d.photo),d.photoMode);
 else if('debut'in d&&route==='robot')debutInfo(getRobot(sub));
 else if('spec'in d&&route==='robot')specInfo(getRobot(sub),Number(d.spec));

 else if('view'in d)changeCatalogView(t);

 else if('close'in d)t.closest('dialog').close();

});
let pendingSearch;
function flushListing(){
 const input=$('.browser-head input');
 if(input){clearTimeout(pendingSearch);updateListing(input)}
}
function changeCatalogView(button){
 flushListing();
 // Preserve the first readable result across grids of different heights.
 const headerBottom=$('.browser-head').getBoundingClientRect().bottom;
 const item=scrollY>48&&Array.from(document.querySelectorAll(catalogTargets))
   .find(el=>el.getBoundingClientRect().bottom>headerBottom+32);
 grid=button.dataset.view==='grid';
 storeWrite('grid',grid);
 remember(button,null,grid);
 render(true);
 if(item){
   const next=$('.browser a[href="'+CSS.escape(item.hash)+'"]');
   if(next)scrollBy(0,next.getBoundingClientRect().top-$('.browser-head').getBoundingClientRect().bottom-14);
 }
 $('[data-view]')?.focus({preventScroll:true});
}
function updateListing(input){
 if(!input.isConnected||!input.closest('.browser-head'))return;
 const q=input.value.trim();
 if(q===(args.get('q')||''))return;
 if(q)args.set('q',q);else args.delete('q');
 args.delete('p');
 const hash='#'+route+(args.size?'?'+args:'');
 history.replaceState({...history.state,y:0,focus:'.finder input'},'',hash);
 drawn=current();
 const buffer=document.createElement('template');
 buffer.innerHTML=route==='makers'?makerList():catalog();
 const list=$('.browser'),newList=$('.browser',buffer.content);
 const cover=$('.catalog-cover',buffer.content);
 $('.catalog-cover')?.remove();
 if(cover)list.before(cover);
 $('.browser-title span',list).textContent=$('.browser-title span',newList).textContent;
 $('.catalog-nav',list)?.replaceWith($('.catalog-nav',newList));
 $('.applied',list)?.replaceWith($('.applied',newList));
 for(const child of [...list.children].slice(1))child.remove();
 list.append(...[...newList.children].slice(1));
 if(route==='catalog')window.LR1.mount(list);
 alignListing();
}
document.addEventListener('input',e=>{
 const input=e.target;
 if(!input.matches('.browser-head input'))return;
 clearTimeout(pendingSearch);
 if(!e.isComposing)pendingSearch=setTimeout(()=>updateListing(input),145);
});
document.addEventListener('submit',e=>{
  if(!e.target.matches('.finder'))return;
  e.preventDefault();
  const input=e.target.elements.q;
  if(input.closest('.browser-head')){clearTimeout(pendingSearch);updateListing(input);return}
  change('q',input.value.trim(),input);
});
document.addEventListener('search',e=>{if(e.target.matches('.finder input')&&!e.target.value){if(e.target.closest('.browser-head'))updateListing(e.target);else change('q','',null)}});
document.addEventListener('change',e=>{if(e.target.matches('[data-param]'))change(e.target.dataset.param,e.target.value,e.target)});
document.addEventListener('keydown',e=>{
 if(search.open||info.open||e.isComposing||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,textarea,select'))return;
 if(route==='cases'&&['ArrowLeft','ArrowRight'].includes(e.key)){
   const next=$('[data-key="shift-'+(e.key==='ArrowRight'?1:-1)+'"]');
   if(next){e.preventDefault();next.click()}
   return
 }
 if(route==='gallery'&&['ArrowLeft','ArrowRight'].includes(e.key)){
   e.preventDefault();$('[data-move="'+(e.key==='ArrowRight'?1:-1)+'"]')?.click();return
 }
 if(e.key==='/'){e.preventDefault();showSearch($('.search-trigger'))}
 if(route==='robot'&&scrollY<innerHeight*.45&&['ArrowRight','ArrowLeft'].includes(e.key)){
   e.preventDefault();$('[data-cycle="'+(e.key==='ArrowRight'?1:-1)+'"]')?.click()
 }
 if(route==='explore'&&features.length&&scrollY<innerHeight*.45&&['ArrowRight','ArrowLeft'].includes(e.key)){
 e.preventDefault();switchFeature(slide+(e.key==='ArrowRight'?1:-1))
 }
});
window.addEventListener('popstate',()=>{search.close();info.close();render()});
window.addEventListener('hashchange',()=>{if(drawn!==current())render()});
// Fit full scenes to the original frame. The high-resolution original stays available in the viewer.
app.addEventListener('load',event=>{
 const image=event.target;
 if(!image.matches('.product-standing.mode-scene .press-shot')||!image.naturalWidth)return;
 const parent=image.closest('.realm-machine,.splash>.product-standing');
 if(!parent)return;
 const ratio=image.naturalWidth/image.naturalHeight;
 parent.style.setProperty('--photo-ar',ratio);
 parent.classList.toggle('portrait-frame',ratio<.87);
},true);
mountPhotos();
render();
})();
