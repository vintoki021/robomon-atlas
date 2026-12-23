'use strict';
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const robots=require('./robots.json'),profiles=require('./profiles.json'),guides=require('./guides.json');
const {makers:symbols,spot}=require('./symbols.json');
const measure=require('./dock.js');
const out=path.join(__dirname,'dist'), origin='https://vintoki021.github.io/robomon-atlas/';
const source='https://github.com/vintoki021/robomon-atlas', types=['humanoid','quadruped','wheeled'];
const urls=[],links=[],outputs=new Set();
function write(name,body){
  assert(!outputs.has(name)&&!name.includes('..')&&!path.isAbsolute(name),name);
  const f=path.join(out,name);
  fs.mkdirSync(path.dirname(f),{recursive:true});
  fs.writeFileSync(f,body);outputs.add(name);
}
const esc=s=>String(s).replace(/[<>&"']/g,x=>({'<':'&lt;','>':'&gt;','&':'&amp;','"':'&quot;',"'":'&#39;'}[x]));
const slug=s=>assert.match(s,/^[a-z0-9][a-z0-9-]*$/);
const https=s=>{const u=new URL(s);assert(u.protocol==='https:'&&!u.username&&!u.password&&!/localhost|127\.0\.0\.1|[?&](?:token|key|secret)=/i.test(s))};
function bilingual(p){assert(p?.en?.trim()&&p.zh?.trim()&&!/[\u4e00-\u9fff]/.test(p.en),JSON.stringify(p))}
const byId=new Map(robots.map(r=>[r.id,r])),makers=new Map();
assert.equal(byId.size,robots.length);assert(robots.length>=139);
for(const r of robots){
  slug(r.id);slug(r.makerId);assert(types.includes(r.type));https(r.url);
  assert(r.forms.includes(r.type)&&r.forms.every(f=>types.includes(f))&&new Set(r.forms).size===r.forms.length,r.id);
  [r.name,r.role,r.country,r.body,r.maker,profiles[r.id]].forEach(bilingual);
  if(r.debut===null){
    assert.equal(r.year,null,r.id);assert.equal(r.serial,null,r.id);
  }else{
    assert.match(r.debut.date,/^\d{4}(?:-\d{2}(?:-\d{2})?)?$/,r.id);
    assert.equal(r.year,Number(r.debut.date.slice(0,4)),r.id);
    https(r.debut.url);
    if(r.debut.scope!==null)bilingual(r.debut.scope);
  }
  assert(r.specs.length>=1);
  for(const s of r.specs){bilingual(s.label);bilingual(s.value);https(s.url)}
  if(!makers.has(r.makerId))makers.set(r.makerId,[]);
  makers.get(r.makerId).push(r);
  assert(symbols[r.makerId]&&!/<(?:script|image|foreignObject)|\bon\w+\s*=|href\s*=/i.test(symbols[r.makerId].crest));
}
const numbers=robots.filter(r=>r.debut).map(r=>r.serial).sort((a,b)=>a-b);
assert.deepEqual(numbers,numbers.map((_,i)=>i+1),'Non-contiguous RM numbers');
for(const g of guides){
  slug(g.id);bilingual(g.title);bilingual(g.intro);g.checks.forEach(bilingual);
  for(const m of g.models){assert(byId.has(m.id));https(m.url);bilingual(m.point)}
  if(g.measurement){
    const m=g.measurement;
    assert.equal(m.id,'carton-throughput');
    bilingual(m.scope);m.method.forEach(bilingual);Object.values(m.inputs).forEach(bilingual);
    Object.values(m.metrics).forEach(k=>bilingual(k.label));
    assert.equal(m.example.illustrative,true);
    assert.deepEqual(measure(m.example.inputs),m.example.results);
  }
}
assert.equal(require('node:crypto').createHash('sha256').update(fs.readFileSync(path.join(__dirname,'spot.jpg'))).digest('hex'),spot.sha256);
const art=require('./english-art.cjs');
const visualHome=require('./visual-build.cjs')(write,robots);
const revision=require('node:crypto').createHash('sha256')
  .update(JSON.stringify(require('./visual-index.json'))).update(art.css)
  .update(fs.readFileSync(path.join(__dirname,'explore.js'))).update(fs.readFileSync(path.join(__dirname,'style.css'))).digest('hex').slice(0,12);
for(const asset of ['style.css','explore.js','dock.js','crest.svg','spot.jpg']){
  const body=fs.readFileSync(path.join(__dirname,asset));
  write(asset,asset==='style.css'?body.toString('utf8')+art.css:body);
}
const pagePath=(lang,route='')=>(lang==='zh'?'zh/':'')+route;
const record=r=>({...r,summary:profiles[r.id],links:{en:origin+'robots/'+r.id+'/',zh:origin+'zh/robots/'+r.id+'/',json:origin+'data/robots/'+r.id+'.json'}});
const json=(name,data)=>write(name+'.json',JSON.stringify(data,null,2)+'\n');
for(const r of robots)json('data/robots/'+r.id,record(r));
json('robots',robots.map(record));json('guides',guides);
json('makers',[...makers].map(([id,rr])=>({id,name:rr[0].maker,country:rr[0].country,models:rr.map(r=>r.id)})));
write('llms.txt',`# Robomon
> A bilingual reference for ${robots.length} robots from ${makers.size} manufacturers. English is the default. Text labels and values have en and zh keys.

## Data
- [All robots](${origin}robots.json): JSON array. Use id for joining. Follow links.json for a single record.
- [Single model example](${origin}data/robots/g1.json): read one item instead of the full list whenever possible.
- [Makers](${origin}makers.json): names, countries and model IDs.
- [Field guides](${origin}guides.json): tasks, models, selection questions and references. When present, measurement contains a field method, input definitions, formulas and units. Example inputs and results are illustrative, never observed performance.
- [Source policy](${origin}data/): coverage, provenance and reuse notes.

Use id for stable links. The RM serial can change when earlier appearances are verified. A null debut means the first public appearance is unknown. Preserve debut.date as YYYY, YYYY-MM or YYYY-MM-DD. Check debut.url and read debut.scope when present. The public appearance can predate a configuration or commercial sale.
Use specs[].url to check each specification. Preserve units, configuration, approximate and estimated values. These records do not establish performance guarantees or stock availability.
`);
const featured=['g1','spot','h1','h2','r1','figure03','digit','agibot-g2','stretch','deep-m20','otto-1500','hai-robotics-a42t'];
const rank=r=>featured.includes(r.id)?featured.indexOf(r.id):999;
const sorted=[...robots].sort((a,b)=>rank(a)-rank(b)||a.maker.en.localeCompare(b.maker.en,'en')||a.name.en.localeCompare(b.name.en,'en'));
const magnifier='<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.3"/><path d="M16 16l5 5"/></svg>';
const code=r=>r.serial?'RM-'+String(r.serial).padStart(3,'0'):'';
const ext=(url,label)=>`<a class="ext" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(label)}<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 3H3v10h10V8M8 8l6-6m-5 0h5v5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg></a>`;
const issue=(title,body)=>source+'/issues/new?'+new URLSearchParams({title,body});

for(const lang of ['en','zh']){
const en=lang==='en',T=(english,chinese)=>en?english:chinese;
const other=en?'zh':'en',iso=T('en','zh-CN'),modelPath=r=>'robots/'+r.id+'/',makerPath=r=>'makers/'+r.makerId+'/';
const category={humanoid:T('Humanoids','人形'),quadruped:T('Quadrupeds','四足'),wheeled:T('Wheeled','轮式')};
const nav=[['',T('Robots','机体')],['makers/',T('Makers','厂商')],['guides/',T('Field guides','选型指南')],['data/',T('Data','数据')]];
const submission=issue(T('Suggest a robot','推荐机型'),T('Maker and model\n\nOfficial product URL\n\nWhat should we include?\n\nThis issue is public. Do not include confidential details or contact information.','厂商与型号\n\n官方产品链接\n\n希望补充的内容\n\n本反馈将公开，请勿填写机密信息或联系方式。'));
function page(route,title,description,content,structured={}){
  const current=pagePath(lang,route),back='../'.repeat(current.split('/').filter(Boolean).length)||'./';
  const a=(target='')=>back+pagePath(lang,target),absolute=origin+current;
  const group=route.startsWith('robots/')||!route?'':route.split('/')[0]+'/';
  const banner=`<header><div class="wrap bar"><a class="brand" href="${a()}"><img src="${back}crest.svg" alt="" width="41" height="31">ROBOMON</a>
    <nav aria-label="${T('Main','主导航')}">${nav.map(([k,v])=>`<a href="${a(k)}"${k===group?' aria-current="page"':''}>${v}</a>`).join('')}</nav>
    <a class="language" lang="${en?'zh-CN':'en'}" href="${back+pagePath(other,route)}" hreflang="${other}"><svg viewBox="0 0 24 24" width="18" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="9"/><ellipse cx="12" cy="12" rx="4" ry="9"/><path d="M3 12h18"/></svg>${T('中文','English')}</a>
    <a class="submit" href="${esc(submission)}" target="_blank" rel="noopener noreferrer"><span>＋</span>${T('Suggest a robot','推荐机型')}</a></div></header>`;
  const footer=`<footer><div class="wrap"><div class="foot"><b>ROBOMON</b><a href="${a('data/')}">${T('Sources & data','来源与数据')}</a><a href="${back}llms.txt">llms.txt</a><a href="${source}">GitHub</a><a href="${esc(submission)}">${T('Suggest a robot','推荐机型')}</a></div>
    <p>${T('Independent robot directory. Maker symbols are original navigation marks.','独立机器人图鉴。厂商徽章为本站原创导航图形。')}</p></div></footer>`;
  const jsonld={'@context':'https://schema.org','@type':'WebPage',name:title,url:absolute,description,inLanguage:iso,...structured};
  const body=content(a,back);
  let html=`<!doctype html><html lang="${iso}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)} · Robomon</title><meta name="description" content="${esc(description)}"><meta name="theme-color" content="#091119">
<link rel="canonical" href="${absolute}"><link rel="alternate" hreflang="en" href="${origin+route}"><link rel="alternate" hreflang="zh-CN" href="${origin+'zh/'+route}"><link rel="alternate" hreflang="x-default" href="${origin+route}">
<link rel="alternate" type="application/json" href="${back+(route.startsWith('robots/')?'data/'+route.slice(0,-1)+'.json':group==='makers/'?'makers.json':group==='guides/'?'guides.json':'robots.json')}">
<meta property="og:title" content="${esc(title)} · Robomon"><meta property="og:description" content="${esc(description)}"><meta property="og:url" content="${absolute}"><meta property="og:type" content="website">
<link rel="icon" href="${back}crest.svg"><link rel="stylesheet" href="${back}style.css">
<script type="application/ld+json">${JSON.stringify(jsonld).replaceAll('<','\\u003c')}</script><script defer src="${back}explore.js"></script></head>
<body><a href="#main" class="skip">${T('Skip to content','跳至正文')}</a>${banner}<main id="main">${body}</main>${footer}</body></html>`;
  html=art.render(html,{lang,route,back});
  if(!en&&!route)html=visualHome(html);
  html=html.replace(/\/(style\.css|explore\.js|visual\.css|visual-ui\.js|visual-data\.js)"/g,(_,asset)=>'/'+asset+'?v='+revision+'"');
  assert(!/undefined|NaN|\[object Object\]|(?:localhost|127\.0\.0\.1)|[A-Z]:\\|@example\./.test(html),current);
  if(en)assert(!/[\u4e00-\u9fff]/.test(html.replace(/<[^>]*>/g,'').replaceAll('中文','')),current+' Chinese copy on English page');
  urls.push(absolute);write(current+'index.html',html);
  for(const [,target] of html.matchAll(/\s(?:src|href)="([^"]+)"/g)){
    if(!target.startsWith('https://')&&!target.startsWith('#'))links.push([current,target]);
  }
}
const text=p=>esc(p[lang]),crest=r=>symbols[r.makerId].crest;
const theme=r=>`--tone:${symbols[r.makerId].color};--ink:${symbols[r.makerId].ink}`;
const visual=(a,root)=>`<a href="${a('robots/spot/')}" class="visual" aria-label="${T('Explore Boston Dynamics Spot','查看波士顿动力 Spot')}">
  <div class="radar"></div><div class="ground"></div>
  <svg class="spot" viewBox="298 133 930 742" aria-hidden="true"><defs><clipPath id="clip"><path clip-rule="evenodd" d="${esc(spot.clip)}"/></clipPath></defs>
  <image href="${root}spot.jpg" width="1400" height="933" clip-path="url(#clip)"/></svg>
  <span class="tag">${code(byId.get('spot'))} <strong>Spot</strong></span></a>`;
const photoCredit=`<p class="credit">${T('Spot photo by','Spot 照片来源')} ${ext(spot.url,spot.credit)} · ${ext(spot.license,'CC BY-SA 4.0')} · ${T('Resized, cropped and isolated. The adapted image is under the same license.','缩放、裁切与抠图后的图片沿用同一许可。')}</p>`;
function card(r,a){
  const s=r.specs[0];
  const search=[r.name,r.maker,r.role,r.body,r.country].flatMap(p=>[p.en,p.zh]).join(' ')+' '+code(r)+' '+r.id+' '+(r.year||'');
  return `<a class="tile" href="${a(modelPath(r))}" style="${theme(r)}" data-index="${esc(search)}" data-forms="${r.forms.join(' ')}" data-name="${text(r.name)}" data-year="${r.year||0}">
    <div class="makerline">${crest(r)}<span>${text(r.maker)}</span><small>${code(r)||text(r.country)}</small></div>
    <h3>${text(r.name)}</h3><p>${text(r.role)}<span> / </span>${text(r.body)}</p>
    <div class="spec"><span>${text(s.label)}</span><strong>${text(s.value)}</strong></div></a>`;
}
const grid=(list,a)=>`<div class="grid">${list.map(r=>card(r,a)).join('')}</div>`;
const search=label=>`<label class="search">${magnifier}<input type="search" placeholder="${label}" aria-label="${label}" maxlength="100" autocomplete="off"><kbd>/</kbd></label>`;
const empty=`<section class="empty" hidden><h2>${T('No match found','未找到匹配项')}</h2><button id="clear">${T('Clear search and filters','清除搜索与筛选')}</button></section>`;
const backLink=(a,k=0)=>`<a class="back" href="${a(nav[k][0])}">${nav[k][1]}</a><span class="slash"> / </span>`;
const pitch=T('Explore real robots by task, maker and specification. Follow each number to its source.','按用途、厂商和参数查找真实机型，从每个数值追溯到原始资料。');
page('',T('Robot Atlas — Humanoids, quadrupeds and wheeled robots','机器人图鉴 · 人形、四足与轮式机体'),pitch,(a,root)=>`
  <section class="hero"><div class="wrap feature">
    <div class="intro"><div class="kicker">${T('Global robotics directory','全球机器人目录')}</div>
    <h1>${T('Robot Atlas','机器人图鉴')}<i>.</i></h1>
    <p>${T(`Explore ${robots.length} robots from ${makers.size} makers. Find specifications, applications and original sources.`,`收录 ${makers.size} 家厂商的 ${robots.length} 款机器人。查参数、看用途、追溯原始资料。`)}</p>
    ${search(T('Search robots, makers or tasks','搜索型号、厂商或用途'))}</div>
    ${visual(a,root)}</div></section>
  <div class="wrap directory">
    <div class="toolbar"><div class="types" role="group" aria-label="${T('Body type','机体形态')}">${['',...types].map(t=>`<button data-filter="${t}" aria-pressed="${!t}">${category[t]||T('All robots','全部机体')} <small>${robots.filter(r=>!t||r.forms.includes(t)).length}</small></button>`).join('')}</div>
      <button class="sort" aria-label="${T('Change sort order','切换排序')}" data-sort="0"><svg viewBox="0 0 20 20" width="18" stroke="currentColor" stroke-width="1.6"><path d="M2 5h16M2 10h11M2 15h6"/></svg><span>${T('Featured','精选')}</span></button></div>
    <div class="results" aria-live="polite"></div>${grid(sorted,a)}${empty}<div class="pager" hidden></div>
    ${photoCredit}</div>`,{'@type':'CollectionPage',mainEntity:{'@type':'ItemList',numberOfItems:robots.length,itemListElement:sorted.map((r,i)=>({'@type':'ListItem',position:i+1,url:origin+pagePath(lang,modelPath(r))}))}});
const heading=(k,title,lead='')=>`<div class="pagehead"><div class="kicker">${k}</div><h1>${title}</h1>${lead?`<p>${lead}</p>`:''}</div>`;
const guideList=(gs,a)=>`<div class="guides">${gs.map(g=>`<a class="guide" href="${a('guides/'+g.id+'/')}"><div class="logos">${g.models.map(m=>byId.get(m.id)).map(r=>`<span style="${theme(r)}">${crest(r)}</span>`).join('')}</div><h2>${text(g.title)}</h2><p>${text(g.intro)}</p></a>`).join('')}</div>`;
page('makers/',T('Robot makers','厂商目录'),T('Find robot manufacturers and browse their robots by model and application.','查找机器人厂商，按型号与用途浏览机体。'),a=>`<div class="wrap directory">${heading(T('Directory','图鉴'),T('Robot makers','机器人厂商'))}
  ${search(T('Search by maker, country or model','搜索厂商、所在国家或型号'))}<div class="results" aria-live="polite"></div>
  <div class="grid makers">${[...makers.values()].sort((p,q)=>p[0].maker.en.localeCompare(q[0].maker.en,'en')).map(rr=>{
    const r=rr[0];return `<a class="tile" href="${a(makerPath(r))}" data-index="${esc([r.maker,r.country,...rr.map(x=>x.name)].flatMap(Object.values).join(' '))}" style="${theme(r)}">
    <div class="makerline">${crest(r)}${text(r.country)}</div><h3>${text(r.maker)}</h3><p>${rr.length} ${T(rr.length===1?'model':'models','款机体')}</p></a>`;
  }).join('')}</div>${empty}</div>`);
for(const rr of makers.values()){
  const r=rr[0],name=r.maker[lang];
  page(makerPath(r),name,T(`Robots from ${name} with specifications and sources.`,`${name}机型、规格及原始资料。`),a=>`<div class="wrap sub">
    ${backLink(a,1)}${text(r.country)}${heading(`${rr.length} ${T(rr.length===1?'model':'models','款机体')}`,text(r.maker))}${grid(rr,a)}</div>`);
}
for(const r of robots){
  const relevant=guides.filter(g=>g.models.some(m=>m.id===r.id));
  const others=makers.get(r.makerId).filter(x=>x.id!==r.id).slice(0,3);
  const correction=issue(T('Source update · ','资料更新 · ')+r.name[lang],T('Please describe the correction and include a public source URL. Do not post personal or confidential information.','请说明需要更正的内容并附公开来源链接。请勿填写个人或保密信息。'));
  page(modelPath(r),r.name[lang]+' · '+r.role[lang],profiles[r.id][lang],(a,root)=>`<div class="wrap sub">
  ${backLink(a)}<a class="back" href="${a(makerPath(r))}">${text(r.maker)}</a>
  <div class="detail" style="${theme(r)}"><div>
  ${heading([code(r),text(r.body)].filter(Boolean).join('  ·  '),text(r.name),text(profiles[r.id]))}
  <div class="facts"><b>${text(r.role)}</b><span>${text(r.country)}</span>${r.debut?`<span data-debut>${ext(r.debut.url,T('First shown','首次公开')+' '+r.debut.date)}</span>`:''}</div>
  ${r.debut?.scope?`<p>${text(r.debut.scope)}</p>`:''}</div>
  ${r.id==='spot'?visual(a,root):`<div class="plate" aria-hidden="true">${crest(r)}</div>`}</div>
  <section class="specs"><h2>${T('Specifications','机体参数')}</h2>
  ${r.id==='digit'?`<p>${T('These estimates refer to Gen 5.','以下预估参数对应第五代。')}</p>`:''}
  ${r.specs.map(s=>`<div><span>${text(s.label)}</span><strong>${text(s.value)}</strong>${ext(s.url,T('Source','出处'))}</div>`).join('')}</section>
  <div class="actions">${ext(r.url,T('Model reference','机型资料'))}<a href="${root}data/robots/${r.id}.json">${T('Model JSON','单机 JSON')}</a>${ext(correction,T('Suggest a correction','更正资料'))}</div>
  ${r.id==='spot'?photoCredit:''}
  ${relevant.length?`<h2>${nav[2][1]}</h2>${guideList(relevant,a)}`:''}
  ${others.length?`<h2>${T('More from ','同厂机型 · ')}${text(r.maker)}</h2>${grid(others,a)}`:''}
  </div>`,{mainEntity:{'@type':'Product',name:r.name[lang],manufacturer:{'@type':'Organization',name:r.maker[lang]},category:r.body[lang],additionalProperty:r.specs.map(s=>({'@type':'PropertyValue',name:s.label[lang],value:s.value[lang],url:s.url}))}});
}
const guideText=T('Start with a task. See how different machines fit the same workflow and what to measure in a pilot.','从现场任务出发，找到适合不同环节的机型，明确试点需要测量的指标。');
page('guides/',nav[2][1],guideText,a=>`<div class="wrap sub">${heading(T('Applications','应用场景'),nav[2][1],guideText)}${guideList(guides,a)}</div>`);
function dockPanel(m,root){
  const example=m.example,units={'cartons/h':T('cartons/h','箱/小时'),'%':'%',min:T('min','分钟')};
  const inputs=Object.entries(m.inputs).map(([key,label])=>{
    const count=key==='manual'||key==='cartons';
    return `<label>${text(label)}
      <input type="number" inputmode="${count?'numeric':'decimal'}" name="${key}" required readonly
        min="${key==='cartons'?1:0}" step="${count?'1':'any'}" value="${example.inputs[key]}" aria-describedby="dock-hint" autocomplete="off"></label>`;
  }).join('');
  const results=Object.entries(m.metrics).map(([key,item])=>`
    <div><dt>${text(item.label)}</dt><dd><strong data-result="${key}">${example.results[key]}</strong> ${units[item.unit]}</dd></div>`).join('');
  return `<section class="dock" data-dock aria-labelledby="dock-heading">
    <div class="dock-title"><h2 id="dock-heading">${T('Cartons per hour','散箱卸货试算')}</h2>
    <span class="dock-controls" hidden><button data-fill="example">${T('Load example','载入示例')}</button>
      <button data-fill="clear">${T('Clear','清空')}</button></span></div>
    <p>${text(m.scope)}</p>
    <div class="dock-inputs">${inputs}</div>
    <div class="dock-feedback" aria-live="polite">
      <span data-example>${T('Sample inputs. No field measurements.','示例数字仅用于演算，不代表机型实测表现。')}</span>
      <span id="dock-hint" data-hint></span>
    </div>
    <div class="dock-time" aria-hidden="true" style="--unloading:${100*example.inputs.unloadMin/example.results.elapsedMin}%"></div>
    <dl aria-live="polite" aria-atomic="true">${results}</dl>
    <details><summary>${T('Timing rules and formulas','如何计时和计算')}</summary>
      <ul>${m.method.map(s=>`<li>${text(s)}</li>`).join('')}</ul>
      <p>${T('Cartons per hour = total cartons × 60 ÷ minutes. For the full cycle, add only the extra clearing time to unloading time. Manual share = assisted cartons ÷ total cartons × 100%.','每小时箱数 = 总箱数 × 60 ÷ 用时（分钟）。算卸车效率只用卸车时间，算含清场效率再加上卸后清场时间。人工介入占比 = 人工介入箱数 ÷ 总箱数 × 100%。')}</p>
    </details>
    <noscript>${T('Enable JavaScript to enter your own figures.','启用 JavaScript 后可自行输入数据。')}</noscript>
  </section><script src="${root}dock.js" defer></script>`;
}
for(const g of guides){
  page('guides/'+g.id+'/',g.title[lang],g.intro[lang],(a,root)=>`<article class="wrap sub narrow field-guide">
   ${backLink(a,2)}${T('Pilot planning','试点规划')}
   <div class="pagehead"><h1>${text(g.title)}</h1><p>${text(g.intro)}</p></div>
   ${g.measurement?dockPanel(g.measurement,root)+`<h2>${T('Which robot handles each step?','各环节适合哪类机器人？')}</h2>`:''}
   ${g.models.map(m=>{
     const r=byId.get(m.id);
     return `<section class="point" style="${theme(r)}"><a href="${a(modelPath(r))}">${crest(r)}${text(r.name)}</a><p>${text(m.point)}</p>${ext(m.url,T('Read source','查阅来源'))}</section>`;
   }).join('')}
   <section class="checklist"><h2>${T('Questions for a pilot','试点前要问的问题')}</h2><ul>${g.checks.map(c=>`<li>${text(c)}</li>`).join('')}</ul></section>
   <div class="actions">${ext(issue(g.title[lang],T('Which public use case would you like to see covered? No confidential or personal details, please.','你希望新增什么场景？请勿提供个人或保密信息。')),T('Request a field guide','建议新场景'))}<a href="${a('guides/')}">${nav[2][1]}</a></div></article>`,{'@type':'Article',headline:g.title[lang],citation:g.models.map(m=>m.url)});
}
const dataDesc=T('Read one model at a time or download the complete bilingual dataset. No API key required.','按型号读取单条记录，或下载中英双语全量数据。无需密钥。');
page('data/',T('Robot data for AI agents','机器人开放数据'),dataDesc,(a,root)=>`<div class="wrap sub narrow">
  ${heading(T('Developer access','开发者入口'),T('Data for AI agents','AI 数据接口'),dataDesc)}
  <section class="specs data">${[['data/robots/g1.json',T('One robot · Unitree G1','单款机体 · 宇树 G1')],['robots.json',T('All models','全部机体')],['makers.json',T('Makers and model IDs','厂商与机体 ID')],['guides.json',T('Field guides','选型指南')],['llms.txt',T('Agent instructions','AI 读取说明')],['sitemap.xml',T('Site index','站点地图')]].map(([f,n])=>`<div><span>${n}</span><a href="${root+f}">${f}</a></div>`).join('')}</section>
  <h2>${T('Read one model','读取单款机体')}</h2><pre><code>curl -fsSL ${origin}data/robots/g1.json</code></pre>
  <p>${T('Replace g1 with the id from makers.json. Read summary.en or summary.zh for a localized description. Each item in specs pairs a label and value with its source URL.','把 g1 替换为 makers.json 中的型号 ID。通过 summary.en 和 summary.zh 获取简介。specs 中每个条目都附有标签、数值以及原始资料链接。')}</p>
  <p>${T('Use id for stable links. RM numbers can change as dates are verified. For a known appearance, debut.date preserves the source precision, debut.url links to the evidence and debut.scope describes any version or event limits.','请用稳定的 id 关联机型，RM 编号会随日期补录而变化。首次公开记录中，debut.date 保留原文的日期精度，debut.url 指向依据，debut.scope 说明适用版本或事件范围。')}</p>
  <h2>${T('How to read the evidence','资料口径')}</h2>
  <p>${T('A model’s first public appearance can predate the listed configuration. Missing years are null. Keep qualifiers such as rated, peak or estimated when quoting a value. Figures come from published material, not independent testing. Check the linked document before making a purchase.','首次公开年份可能早于所列配置，缺失年份以 null 表示。引用数值时请保留额定、峰值或预估等限定条件。参数来自公开资料，未经本站独立测试。采购前请复核原始文档。')}</p>
  <p>${T('Use the original source when citing a specification. Third-party materials retain their own rights and licenses. Requests for corrections and new robots go to public GitHub issues. Do not post private information.','引用参数时请注明原始资料。第三方素材沿用各自权利及许可。更正和新增机型建议将进入公开的 GitHub 议题，请勿填写隐私信息。')}</p>${photoCredit}
  <div class="actions">${ext(submission,T('Suggest a robot','推荐机型'))}</div></div>`,{'@type':'Dataset',distribution:{'@type':'DataDownload',contentUrl:origin+'robots.json',encodingFormat:'application/json'}});

}
write('sitemap.xml','<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n'+urls.map(u=>`<url><loc>${u}</loc></url>`).join('\n')+'\n</urlset>\n');
write('robots.txt','User-agent: *\nAllow: /\nSitemap: '+origin+'sitemap.xml\n');
for(const [current,link] of links){
  const resolved=new URL(link,origin+current);
  const target=resolved.origin+resolved.pathname;
  assert(target.startsWith(origin)&&outputs.has(target.slice(origin.length)+(target.endsWith('/')?'index.html':'')),current+' -> '+target);
}
console.log(`Built ${urls.length} pages. Checked ${links.length} local links and ${robots.length} robots.`);
