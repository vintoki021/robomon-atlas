'use strict';
// Static public pages. Only symbols and fields from the public projection are
// consumed here. No private catalog, client-side renderer or external requests.
const assert = require('node:assert/strict');
const rows = require('./robots.json');
const {makers,spot} = require('./symbols.json');
const byId = new Map(rows.map(r => [r.id,r]));
const byMaker = new Map(rows.map(r => [r.makerId,r]));
const full = new Set(['g1','h1','h2','r1']);
const escape = value => String(value).replace(/[&<>"']/g, c => ({
  '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'
})[c]);
const number = r => r.serial ? 'RM-'+String(r.serial).padStart(3,'0') : '';
const dedicated = new Set(['unitree','boston-dynamics','agibot','hai-robotics','agility','ubtech','fourier']);
const districts = new Set(['figure','exotec','x-square']);
const folios={'deep-robotics':'deep-ridge','pal-robotics':'pal-institute','rockwell-automation':'otto-lane'};
// Shared concept art is never labeled as a manufacturer's real premises.
const scenes = {
  'deep-robotics':'ridge',anybotics:'ridge',clearpath:'ridge','clearpath-robotics':'ridge',
  'robotics-plus':'garden',lely:'garden',swarmfarm:'garden',galbot:'garden',
  'hello-robot':'garden','diligent-robotics':'garden',sony:'garden',pudu:'garden',
  'milvus-robotics':'cargo',quicktron:'cargo',geekplus:'cargo',mir:'cargo',
  'rockwell-automation':'cargo','locus-robotics':'cargo','vecna-robotics':'cargo',
  'ds-automotion':'cargo',hikrobot:'cargo',kuka:'cargo',youibot:'cargo',
  apptronik:'mesa',tesla:'mesa',honda:'coast',toyota:'coast',kawasaki:'coast'
};
function scene(r,context){
  if(Object.hasOwn(folios,r.makerId))return 'folio/'+folios[r.makerId]+'.jpg';
  if(context==='card' && r.id==='agibot-g2')return 'environments/agibot-g2-lab.jpg';
  if(districts.has(r.makerId) || (context==='maker' && ['agibot','unitree','boston-dynamics'].includes(r.makerId)))
    return 'scenes/'+r.makerId+'.jpg';
  const choices=['coast','ridge','garden','mesa','cargo'];
  const fallback=choices[Array.from(r.makerId).reduce((n,c)=>n+c.charCodeAt(0),0)%choices.length];
  const key=dedicated.has(r.makerId) ? r.makerId : scenes[r.makerId] || fallback;
  return 'environments/'+key+'.jpg';
}
// Original LR-1 shape glyphs and category colours.
const glyphs={
  humanoid:'<circle cx="12" cy="4.2" r="2.2"/><path d="m3.5 14 2.8-5.8 5.7 1 5.7-1 2.8 5.8m-12.5-4.8.9 4.8-1.9 6.8m8.4-11.6-.9 4.8 1.9 6.8m-7.4-6.8h5.4"/>',
  quadruped:'<path d="M4 6.5h14.5l3 2.8-2 2.8h-2.8l-2-1.8H9l-2 1.8H2.5zm1 3.8-2 4.8 1 4.9m3.8-7.7 2 2.9-1 4.2m8.7-7.1 2.8 3.8-1 4.5m-4.8-8.3-1.8 3.9 1 3.9"/>',
  wheeled:'<path d="M4 13h16l2 4.5H2zm4-1 4.5-4.8-2.8-3.5-4.5 1.8m0 0-1.8 3.8 3.8-1m5.8-.8 2.8 4.5"/><circle cx="6.2" cy="19" r="2.1"/><circle cx="17.8" cy="19" r="2.1"/>'
};
const orbColors={humanoid:['#38bdf8','#0284c7'],quadruped:['#fbbf24','#c2410c'],wheeled:['#fb7185','#be123c']};
function orb(form,multi){
  const [light,dark]=multi ? orbColors[form] : ['var(--tone)','var(--ink)'];
  return `<span class="orb" style="--o1:${light};--o2:${dark}"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round">${glyphs[form]}</svg></span>`;
}
function render(html,{lang,route,back}){
  const en=lang==='en', T=(a,b)=>en?a:b, text=p=>escape(p[lang]);
  const home=back+(en?'':'zh/'), atlas=back+'zh/#';
  const asset=path=>back+'assets/'+path;
  const image=(path,cls,extra='loading="lazy"')=>`<img alt="" class="${cls}" ${extra} decoding="async" src="${asset(path)}">`;
  const mark=r=>makers[r.makerId].crest;
  const pending=T('Image pending','暂无公开图');
  const portrait=r=>full.has(r.id) && r.makerId==='unitree';
  const instance=r=>r.id==='spot' && r.makerId==='boston-dynamics';
  const spotSVG=`<svg class="pub-spot" viewBox="266 125 958 750" aria-hidden="true"><defs><clipPath id="lr-spot"><path clip-rule="evenodd" d="${escape(spot.clip)}"/></clipPath></defs><image href="${back}spot.jpg" width="1400" height="933" clip-path="url(#lr-spot)"/></svg>`;
  function card(open,r){
    const body=text(r.body), name=text(r.name), title=text(r.maker);
    const short=en ? name.replace(/^(Unitree|Boston Dynamics|Agility Robotics|AGIBOT|UBTECH Robotics) /,'') : name;
    const spec=r.specs[0],label=text(spec.label),value=text(spec.value),serial=number(r);
    const print=portrait(r) && r.id==='g1';
    const exposure=portrait(r)||instance(r)?'available':'pending';
    const art=print?image('folio/g1-card.png','pub-print'):image(scene(r,'card'),'pub-env');
    const subject=print?'':portrait(r)?image(r.id+'-full.png','pub-body'):instance(r)?spotSVG:
      `<span class="pub-missing">${mark(r)}<span>${pending}</span></span>`;
    return open.replace('class="tile"','class="tile lr-shell"').slice(0,-1)+` data-id="${r.id}" data-art="${exposure}">
      <div class="c-card"><div class="c-inner">
        <div class="c-bg" aria-hidden="true">${art}</div>
        <svg class="c-frame" viewBox="0 0 308 436" fill="none" aria-hidden="true"><path d="M7 25 V7 H31 M277 7 H301 V25 M7 411 V429 H31 M277 429 H301 V411" stroke="var(--tone)" stroke-opacity=".62" stroke-width="1.4"/></svg>
        <div class="c-top"><div class="c-pill-l${serial?'':' no-serial'}"><div class="c-hex">${mark(r)}</div>${serial?`<span class="c-serial">${serial}</span>`:''}</div>
          <div class="c-pill-r"><span class="c-type">${body}</span><span class="c-orbs" aria-hidden="true">${r.forms.map(f=>orb(f,r.forms.length>1)).join('')}</span></div>
        </div>
        <div class="pub-subject">${subject}</div>
        <div class="bot">
          <div class="g-maker">${title}</div>
          <div class="r1"><h3 class="g-name" title="${name}" style="--scale:${short.length>24?6:short.length>14?7.5:short.length>7?9:12.5}cqw">${short}</h3>
          <span class="role-r"><svg class="g-star" viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 2l2.6 7.4L22 12l-7.4 2.6L12 22l-2.6-7.4L2 12l7.4-2.6Z"/></svg>${text(r.role)}</span></div>
          <div class="g-beam-edge"></div>
          <div class="r2">${r.year?`<span class="yr">${r.year}</span>`:''}<div class="airy-specs"><em>${label}</em> <b>${value}</b></div></div>
        </div>
      </div></div></a>`;
  }
  const guidesLink=`<a href="${home}guides/"`;
  html=html.replace('<body>','<body class="reference-edition">')
    .replace(guidesLink,`<a href="${atlas}map">${T('Map','地图')}</a><a href="${atlas}explore">${T('Explore','探索')}</a>${guidesLink}`);
  if(!route){
    const r=byId.get('g1');
    const search=html.match(/<label class="search">[\s\S]*?<\/label>/)?.[0];
    assert(search,'Missing catalog search');
    const hero=`<section class="pub-hero" aria-label="${T('Featured robot','精选机体')}">
      ${image(scene(r,'hero'),'pub-landscape','fetchpriority="high"')}
      <div class="wrap pub-cover">
        <div class="pub-copy">
          <div class="kicker">${number(r)} · ${text(r.body)}</div>
          <h2>${T('Unitree G1','宇树 G1')}</h2>
          <div class="pub-origin"><a href="${home}makers/unitree/">${mark(r)}${text(r.maker)}</a><a href="${atlas}map/hangzhou?maker=unitree">${T('Hangzhou','杭州')} ↗</a></div>
          <div class="pub-actions"><a href="${home}robots/g1/">${T('View profile','查看档案')} →</a><a href="${atlas}map">${T('World map','世界地图')} ↗</a></div>
        </div>
        <a class="pub-hero-art" href="${home}robots/g1/" aria-label="${T('Unitree G1 illustration','宇树 G1 立绘')}">${image('g1-full.png','pub-figure','fetchpriority="high"')}</a>
      </div></section>
      <div class="wrap directory"><div class="pub-heading"><h1>${T('Robot Atlas','机体图鉴')}<small>${T(rows.length+' robots',rows.length+' 款')}</small></h1>${search}</div>`;
    html=html.replace(/<section class="hero">[\s\S]*?<div class="wrap directory">/,()=>hero);
    assert(html.includes('class="pub-hero"'),'Missing hero');
  }
  html=html.replace(/(<a class="tile" href="[^"]*?robots\/([a-z0-9-]+)\/"[^>]*>)[\s\S]*?<\/a>/g,
    (_,open,id)=>card(open,byId.get(id)));
  html=html.replace(/(<a class="tile" href="[^"]*?makers\/([a-z0-9-]+)\/"[^>]*>)/g,(_,open,id)=>
    open.replace('class="tile"','class="tile pub-maker"')+image(scene(byMaker.get(id),'maker'),'pub-landscape'));
  if(route.startsWith('robots/')){
    const r=byId.get(route.split('/')[1]);
    const link=`<a href="${atlas}robot/${r.id}">${T('Full atlas profile (中文)','完整图鉴档案')} ↗</a>`;
    html=html.replace('<div class="actions">','<div class="actions">'+link);
    if(!instance(r)){
      const art=portrait(r)?image(r.id+'-full.png','pub-body','fetchpriority="high"'):`<span class="pub-missing">${mark(r)}<span>${pending}</span></span>`;
      html=html.replace(/<div class="plate" aria-hidden="true">[\s\S]*?<\/div>/,()=>`<div class="pub-plate">${image(scene(r,'detail'),'pub-landscape','')}${art}</div>`);
    }
  }
  if(route.startsWith('makers/') && route!=='makers/'){
    const id=route.split('/')[1];
    html=html.replace('<div class="grid">',`<div class="actions"><a href="${atlas}maker/${id}">${T('Full atlas profile (中文)','完整厂商档案')} ↗</a></div><div class="grid">`);
  }
  if(html.includes('id="lr-spot"') && !html.includes('class="credit"')){
    const credit=`<p class="credit wrap">${T('Spot photo by','Spot 照片来源')} <a href="${escape(spot.url)}">${escape(spot.credit)}</a> · <a href="${escape(spot.license)}">CC BY-SA 4.0</a> · ${T('Cropped and isolated under the same license.','裁切与抠图后沿用相同许可。')}</p>`;
    html=html.replace('</main>',credit+'</main>');
  }
  if(/assets\/(?:g1|h1|h2|r1)-full\.png|assets\/folio\/g1-card\.png/.test(html)){
    const credit=`<p class="credit">${T('Unitree Robotics model renders','宇树机器人模型渲染图')} · <a href="${asset('License.txt')}">BSD-3-Clause</a>. ${T('Illustrations and concept scenes are shown separately from technical sources.','立绘与概念环境仅作展示。技术资料以原始出处为准。')}</p>`;
    html=html.replace('</div></footer>',credit+'</div></footer>');
  }
  return html;
}

const css=String.raw`
/* LR-1 frame, marks, lettering and beams. Kept inside the reference pages. */
/* === Final LR-1 Dark AR Collector Card (320 x 448, 5:7 ratio) === */
.reference-edition .lr-shell .c-card {
  width: 100%;
  aspect-ratio: 5 / 7;
  border-radius: 19px;
  padding: 6px;
  position: relative;
  background: linear-gradient(135deg,
    var(--tone) 0%,
    #1e293b 20%,
    #dbeafe 45%,
    #0f172a 66%,
    var(--tone) 88%,
    #1e293b 100%);
  box-shadow:
    0 20px 38px rgba(0,0,0,0.68),
    0 0 30px color-mix(in srgb, var(--tone) 28%, transparent),
    inset 0 1px 1px rgba(255,255,255,0.72);
}
.reference-edition .lr-shell .c-inner {
  width: 100%;
  height: 100%;
  border-radius: 14px;
  overflow: hidden;
  position: relative;
  background: #08101c;
  box-shadow: inset 0 0 0 1px rgba(255,255,255,0.26);
}

.reference-edition .lr-shell .c-bg { position: absolute; inset: 0; z-index: 1; overflow: hidden; }
.reference-edition .lr-shell .c-bg img {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  object-fit: cover; display: block;
}

.reference-edition .lr-shell .c-frame {
  position: absolute; inset: 0;
  width: 100%; height: 100%;
  z-index: 6; pointer-events: none;
}

/* Top Floating Glass Pills (slightly larger, crisper) */
.reference-edition .lr-shell .c-top {
  position: relative; z-index: 10;
  display: flex; align-items: center; justify-content: space-between;
  padding: 10px 11px 0; gap: 6px;
}
.reference-edition .lr-shell .c-pill-l {
  display: inline-flex; align-items: center; gap: 7px;
  padding: 3px 11px 3px 4px;
  border-radius: 999px;
  background: rgba(12,22,38,0.60);
  backdrop-filter: blur(10px);
  border: 1px solid color-mix(in srgb, var(--tone) 54%, rgba(255,255,255,0.34));
  box-shadow: 0 4px 12px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.18);
}
.reference-edition .lr-shell .c-pill-l.no-serial { padding: 3px 4px; }
.reference-edition .lr-shell .c-hex {
  width: 24px; height: 24px; padding: 4px;
  background: linear-gradient(145deg, var(--tone) 0%, var(--ink) 100%);
  clip-path: polygon(50% 0%, 95% 22%, 95% 78%, 50% 100%, 5% 78%, 5% 22%);
  color: #fff;
  display: flex; align-items: center; justify-content: center; flex-shrink: 0;
}
.reference-edition .lr-shell .c-hex svg { width: 100%; height: 100%; }
.reference-edition .lr-shell .c-serial {
  font-size: 11.5px; font-weight: 900;
  font-variant-numeric: tabular-nums;
  letter-spacing: 0.05em; color: #f8fafc;
}
.reference-edition .lr-shell .c-pill-r {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 3px 4px 3px 10px;
  border-radius: 999px;
  background: rgba(12,22,38,0.60);
  backdrop-filter: blur(10px);
  border: 1px solid color-mix(in srgb, var(--tone) 46%, rgba(255,255,255,0.30));
  box-shadow: 0 4px 12px rgba(0,0,0,0.36), inset 0 1px 0 rgba(255,255,255,0.18);
}
.reference-edition .lr-shell .c-type {
  font-size: 10.8px; font-weight: 800;
  color: color-mix(in srgb, var(--tone) 45%, #ffffff);
  letter-spacing: 0.03em; white-space: nowrap;
}
.reference-edition .lr-shell .c-orbs { display: inline-flex; align-items: center; gap: 3px; }
.reference-edition .lr-shell .orb {
  width: 22px; height: 22px;
  display: inline-flex; align-items: center; justify-content: center;
  border-radius: 50%;
  background: radial-gradient(circle at 30% 24%, #ffffff 0%, var(--o1) 36%, var(--o2) 100%);
  color: #ffffff;
  border: 1.4px solid rgba(255,255,255,0.92);
  box-shadow: 0 1.5px 5px rgba(0,0,0,0.40);
}
.reference-edition .lr-shell .orb svg { width: 62%; height: 62%; }


.reference-edition .lr-shell .g-maker {
  font-size: 10.5px; font-weight: 800; letter-spacing: 0.08em;
  color: color-mix(in srgb, var(--tone) 70%, #ffffff);
  text-transform: uppercase;
  text-shadow: 0 1.5px 6px rgba(0,0,0,0.95);
  white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
}
.reference-edition .lr-shell .r1 {
  margin-top: 2px;
  display: flex; align-items: flex-end; justify-content: space-between; gap: 8px;
}
.reference-edition .lr-shell .g-name {
  font-size: var(--ns, 36px);
  font-weight: 900;
  font-style: italic;
  line-height: 0.96;
  letter-spacing: -0.025em;
  background: linear-gradient(180deg, #ffffff 0%, #f1f5f9 55%, color-mix(in srgb, var(--tone) 64%, #ffffff) 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  filter: drop-shadow(0 3px 10px rgba(0,0,0,0.9)) drop-shadow(0 0 14px color-mix(in srgb, var(--tone) 32%, transparent));
  white-space: nowrap;
  padding-right: 4px;
}
.reference-edition .lr-shell .role-r {
  display: inline-flex; align-items: center; gap: 5px;
  font-size: var(--rs, 17px); font-weight: 900; color: #ffffff;
  letter-spacing: 0.04em;
  text-shadow: 0 2px 10px rgba(0,0,0,0.96), 0 0 14px color-mix(in srgb, var(--tone) 36%, transparent);
  white-space: nowrap; flex-shrink: 0;
  padding-bottom: 2px;
}
.reference-edition .lr-shell .g-star {
  width: 14.5px; height: 14.5px; flex-shrink: 0;
  color: color-mix(in srgb, var(--tone) 76%, #ffffff);
  filter: drop-shadow(0 0 7px var(--tone));
}
.reference-edition .lr-shell .g-beam-edge {
  height: 1.9px;
  margin: 7px 0 8px;
  background: linear-gradient(90deg, var(--tone) 0%, #fde68a 50%, var(--tone) 100%);
  box-shadow: 0 0 8px color-mix(in srgb, var(--tone) 62%, transparent);
}
.reference-edition{background:#0d1420}
.reference-edition header{position:sticky;top:0;z-index:30;background:#0b1019f7;border-color:#354359}
.reference-edition .skip:focus{z-index:31}
.reference-edition .bar,.reference-edition .directory{width:min(96%,1730px)}
.reference-edition .bar{min-height:65px;gap:16px}
.reference-edition .brand{font:italic 950 1.35rem/1 var(--font);letter-spacing:-.04em}
.reference-edition .bar nav{align-items:stretch;gap:0;margin:0 auto;min-height:65px}
.reference-edition nav a{padding:0 clamp(12px,1.55vw,28px);color:#c2cfdf;font-weight:730;white-space:nowrap}
.reference-edition nav a[aria-current],.reference-edition nav a:hover{color:#ffd13a;background:linear-gradient(transparent,#e4ad1114)}
.reference-edition nav a[aria-current]::after{bottom:0;width:100%;background:#ffd13a}
.reference-edition .language{margin:0}
.reference-edition .submit,.reference-edition .search,.reference-edition .sort,.reference-edition .pager button{border-radius:0}
.reference-edition .submit{background:transparent;border-color:#364352}
.pub-hero,.pub-cover,.pub-plate{position:relative;isolation:isolate}
.pub-hero{overflow:hidden;border-bottom:1px solid #455464;background:#132337}
.pub-landscape{position:absolute;inset:0;z-index:-2;width:100%;height:100%;object-fit:cover;object-position:57% 52%}
.pub-hero:before,.pub-plate:before{content:"";position:absolute;inset:0;z-index:-1;background:linear-gradient(90deg,#050e1cf7 2%,#102039eb 25%,#0a1b31a3 43%,#0d213612 70%),linear-gradient(0deg,#0b182d90,transparent 26%)}
.pub-cover{display:flex;align-items:center;min-height:clamp(310px,25vw,425px);width:min(92%,1540px)}
.pub-copy{position:relative;width:54%;padding:32px 0;z-index:2}
.pub-copy h2{font:italic 950 clamp(3rem,5.7vw,6rem)/1.1 var(--font);letter-spacing:-.05em;margin:12px 0 18px;text-shadow:0 4px 19px #07121d55}
.pub-origin,.pub-origin a,.pub-actions{display:flex;align-items:center;gap:12px;flex-wrap:wrap}
.pub-origin a{gap:8px;font-size:1rem;font-weight:650}
.pub-origin .maker-emblem{width:25px;height:25px}
.pub-origin a+a{border-left:1px solid #cde3ff69;padding-left:12px}
.pub-actions{margin-top:28px}
.pub-actions a{background:#0b1725c9;border:1px solid #8598aa;padding:11px 21px;font-weight:700;clip-path:polygon(0 0,100% 0,100% calc(100% - 9px),calc(100% - 9px) 100%,0 100%)}
.pub-actions a:first-child{background:#ffd138;color:#101622;border-color:#ffd138}
.pub-actions a:hover{background:white;color:#101622}
.pub-actions a:focus-visible{box-shadow:inset 0 0 0 3px #64bcff}
.pub-hero-art{position:absolute;top:2%;bottom:4%;right:11%;width:32%}
.pub-hero-art:before{content:"";position:absolute;bottom:1%;width:46%;left:27%;height:6%;border-radius:50%;background:radial-gradient(ellipse,#04111cb0,transparent 66%)}
.pub-figure,.pub-body,.pub-spot{width:100%;height:100%;object-fit:contain;filter:drop-shadow(0 9px 10px #0212226b)}
.pub-heading{display:flex;align-items:center;justify-content:space-between;gap:20px;margin:24px 0 6px}
.pub-heading h1{font-size:clamp(1.5rem,2.3vw,2.2rem);font-weight:900;display:flex;align-items:center;gap:12px}
.pub-heading h1::before{content:"";display:inline-block;width:5px;height:.92em;background:#ffd13a;transform:skew(-12deg)}
.pub-heading small{font-size:.94rem;font-weight:550;color:#a5b8cd;letter-spacing:normal}
.pub-heading .search{width:min(42%,470px);height:46px}
.reference-edition .toolbar{min-height:74px;scroll-margin-top:76px}
.reference-edition .types button{position:relative;border:none;border-radius:0;padding:10px 10px;background:none}
.reference-edition .types button[aria-pressed=true]{color:var(--accent);box-shadow:inset 0 -3px var(--accent)}
.reference-edition .types button:hover{color:var(--accent)}
.reference-edition .grid:not(.makers){grid-template-columns:repeat(5,minmax(0,1fr));gap:clamp(14px,1.05vw,24px)}
.reference-edition .tile.lr-shell{scroll-margin-top:80px;container-type:inline-size;font-family:"Segoe UI","Microsoft YaHei UI",system-ui,sans-serif;line-height:normal;border:none;padding:0;background:transparent;overflow:visible;letter-spacing:normal;border-radius:19px}
.reference-edition .tile.lr-shell:before,.reference-edition .tile.lr-shell:after{display:none}
.reference-edition .lr-shell .c-inner{display:grid;grid-template-rows:auto 1fr auto}
.reference-edition .lr-shell .c-top{padding:9px 8px 0;gap:4px}
.reference-edition .lr-shell .c-pill-l{gap:3px;padding:3px 7px 3px 4px}
.reference-edition .lr-shell .c-pill-l.no-serial{padding-right:4px}
.reference-edition .lr-shell .c-pill-r{gap:4px;padding:3px 4px 3px 8px}
.reference-edition .lr-shell .c-type{white-space:normal;text-align:right;line-height:1.05;font-size:clamp(10px,3.7cqw,12px);letter-spacing:0}
.reference-edition .lr-shell .c-serial{white-space:nowrap;font-size:clamp(10px,4.2cqw,13px)}
.reference-edition .lr-shell .c-bg img{object-position:center 44%}
.reference-edition .lr-shell .c-bg .pub-print{object-position:50% 25%}
.reference-edition .lr-shell .c-bg::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,#08142159,transparent 22%,transparent 58%,#030a16c7 79%,#030a16)}
.reference-edition .lr-shell[data-art="pending"] .pub-env{filter:saturate(.75) brightness(.64)}
.pub-subject{position:relative;z-index:2;min-height:0;margin:4px 3% 0;display:flex;align-items:center;justify-content:center}
.pub-subject .pub-body,.pub-subject .pub-spot{position:absolute;inset:0}
.pub-missing{display:grid;justify-items:center;gap:8px;color:white;font:600 .82rem/1.3 var(--font);text-shadow:0 1px 5px #000}
.pub-missing .maker-emblem{width:clamp(40px,22cqw,70px);height:auto;opacity:.78;filter:drop-shadow(0 3px 10px #07142680)}
.pub-missing span{padding:4px 10px;background:#091321b8}
.reference-edition .lr-shell .bot{position:relative;z-index:3;padding:10px 12px 14px;background:linear-gradient(transparent,#05101ab0 40%,#040915e8);box-shadow:0 -10px 22px #01091844}
.reference-edition .lr-shell .g-maker{font-size:clamp(10px,4cqw,13px);letter-spacing:.05em;text-shadow:0 1px 4px #000}
.reference-edition .lr-shell .r1{gap:3px 8px;flex-wrap:wrap;margin-top:2px}
.reference-edition .lr-shell .g-name{margin:0;font-size:clamp(15px,var(--scale),39px);white-space:normal;line-height:1.03;text-wrap:balance}
.reference-edition .lr-shell .role-r{margin-left:auto;font-size:clamp(11px,4.6cqw,15px);font-weight:750;letter-spacing:0;max-width:100%;white-space:normal;line-height:1.1}
.reference-edition .lr-shell .g-beam-edge{margin:6px 0}
.reference-edition .lr-shell .r2{display:flex;align-items:end;justify-content:space-between;gap:6px;font-size:clamp(10px,4.12cqw,13px);line-height:1.21}
.reference-edition .lr-shell .yr{color:#fde68a;font-weight:800}
.reference-edition .lr-shell .airy-specs{text-align:right;overflow-wrap:anywhere;color:white}
.reference-edition .lr-shell .airy-specs em{font-style:normal;font-weight:630;color:color-mix(in srgb,var(--tone) 55%,#fff)}
.reference-edition .pub-maker{background:#0a121d;min-height:165px}
.reference-edition .pub-maker .pub-landscape{filter:saturate(.8) brightness(.65)}
.reference-edition .pub-maker:after{inset:0;width:100%;height:100%;transform:none;opacity:1;background:linear-gradient(115deg,#071221ed 2%,#071221b8 46%,transparent);mask:none}
.pub-plate{align-self:stretch;display:grid;place-items:center;flex:0 0 35%;overflow:hidden;min-height:320px;border:1px solid #415774}
.pub-plate .pub-body{position:absolute;inset:3% 0;width:100%;height:94%}
.pub-plate:before{background:#0813224f}
@media(max-width:1379px){.reference-edition .grid:not(.makers){grid-template-columns:repeat(4,minmax(0,1fr))}}
@media(max-width:1119px){
  .reference-edition .grid:not(.makers){grid-template-columns:repeat(3,minmax(0,1fr))}
  .reference-edition .bar{gap:10px}.reference-edition nav a{padding:0 10px}
  .reference-edition .bar .submit{display:none}
}
@media(max-width:845px){
  .reference-edition .grid:not(.makers){grid-template-columns:repeat(2,minmax(0,1fr))}
  .reference-edition .bar{display:grid;grid-template-columns:1fr auto;gap:0}
  .reference-edition .bar nav{grid-column:1/-1;grid-row:2;min-height:44px;justify-content:space-between;width:100%;gap:4px;font-size:clamp(12px,3.3vw,15px)}
  .reference-edition .bar nav a{padding:0 2px}
  .reference-edition .toolbar,.reference-edition .tile.lr-shell{scroll-margin-top:110px}
  .reference-edition .brand{height:50px}
  .pub-copy{width:62%}.pub-hero-art{right:4%}.pub-origin a{font-size:.88rem}
}
@media(max-width:720px){
  .pub-heading{flex-wrap:wrap;gap:14px;margin:16px 0 0}
  .pub-heading .search{width:100%;height:42px}
  .pub-cover{min-height:245px}.pub-copy{padding:22px 0;width:61%}
  .pub-copy h2{font-size:clamp(2rem,8.5vw,3rem);margin:10px 0}
  .pub-copy .kicker{font-size:.68rem;letter-spacing:.04em}
  .pub-origin{gap:3px}.pub-origin a+a{border:0;padding:0}
  .pub-origin a{font-size:.82rem;gap:5px}.pub-origin .maker-emblem{width:20px;height:20px}
  .pub-hero-art{right:-1%;width:42%;top:2%;bottom:5%}
  .pub-actions{margin-top:16px;gap:6px}.pub-actions a{font-size:.84rem;padding:8px 12px}
  .pub-actions a+a{display:none}
  .pub-plate{min-height:275px;margin:15px 0 10px}
  .reference-edition .toolbar{gap:10px;padding:10px 0 16px}
  .reference-edition .types button{font-size:.83rem;padding:9px 3px}
}
@media(max-width:565px){
  .reference-edition .directory,.reference-edition .bar{width:calc(100% - 28px)}
  .reference-edition .grid:not(.makers){grid-template-columns:minmax(0,1fr);gap:22px}
}
@media(max-width:365px){
  .reference-edition .bar nav{font-size:11px;gap:2px}
  .reference-edition .bar nav a{padding-inline:1px}
}
`;
module.exports={render,css};
