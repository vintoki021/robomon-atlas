'use strict';
(()=>{
const input=document.querySelector('input[type=search]');
if(!input)return;
const grid=document.querySelector('.grid'),items=Array.from(grid.children);
const filters=[...document.querySelectorAll('[data-filter]')],pager=document.querySelector('.pager');
const empty=document.querySelector('.empty'),sort=document.querySelector('.sort'),lang=document.querySelector('.language');
const zh=document.documentElement.lang.startsWith('zh'),sortNames=zh?['精选','名称','最新公开']:['Featured','Name','Recently unveiled'];
if(pager&&!zh){
  const launch=()=>{
    if(!/^#(?:map|explore|robot|catalog|makers?|relations|gallery|story|timeline)(?:[/?]|$)/.test(location.hash))return false;
    location.replace('zh/'+location.hash);
    return true;
  };
  if(launch())return;
  window.addEventListener('hashchange',launch);
}
const size=pager?48:items.length,resetLink=lang.href,score=s=>s.normalize('NFKC').toLowerCase().replace(/[\s·_.-]/g,'');
const index=new Map(items.map(e=>[e,score(e.dataset.index)]));
let page=1,order=0,type='';
function update(){
  const tokens=input.value.trim().split(/\s+/).map(score).filter(Boolean);
  const matches=items.filter(e=>(!type||e.dataset.forms.split(' ').includes(type))&&tokens.every(w=>index.get(e).includes(w)));
  if(order===1)matches.sort((a,b)=>a.dataset.name.localeCompare(b.dataset.name,zh?'zh-CN':'en'));
  if(order===2)matches.sort((a,b)=>Number(b.dataset.year)-Number(a.dataset.year));
  const pages=Math.max(1,Math.ceil(matches.length/size));
  page=Math.min(pages,Math.max(1,page));
  const visible=matches.slice((page-1)*size,page*size);
  grid.replaceChildren(...visible);
  empty.hidden=matches.length>0;
  document.querySelector('.results').textContent=zh?`${matches.length} 条结果`:`${matches.length} results`;
  filters.forEach(e=>e.setAttribute('aria-pressed',String(type===e.dataset.filter)));
  if(sort)sort.querySelector('span').textContent=sortNames[order];
  if(pager){
    pager.hidden=pages===1;
    pager.replaceChildren();
    for(let i=1;i<=pages;i++){
      const btn=document.createElement('button');
      btn.textContent=i;
      btn.setAttribute('aria-label',zh?`第 ${i} 页`:`Page ${i}`);
      if(i===page)btn.setAttribute('aria-current','page');
      btn.onclick=()=>{
        page=i;update();
        grid.firstElementChild?.focus({preventScroll:true});
        document.querySelector('.toolbar').scrollIntoView({block:'start'});
      };
      pager.append(btn);
    }
  }
  const query=new URLSearchParams();
  if(input.value.trim())query.set('q',input.value.trim());
  if(type)query.set('type',type);
  if(order)query.set('sort',order);
  if(page!==1)query.set('page',page);
  const suffix=query.size?'?'+query:'';
  if(location.protocol!=='file:')history.replaceState(null,'',location.pathname+suffix);
  lang.href=resetLink+suffix;
}
const params=new URLSearchParams(location.search);
input.value=(params.get('q')||'').slice(0,100);
if(filters.some(b=>b.dataset.filter===params.get('type')))type=params.get('type');
if(sort&&['1','2'].includes(params.get('sort')))order=Number(params.get('sort'));
page=parseInt(params.get('page'),10)||1;
input.addEventListener('input',()=>{page=1;update()});
filters.forEach(b=>b.onclick=()=>{type=b.dataset.filter;page=1;update()});
if(sort)sort.onclick=()=>{order=(order+1)%sortNames.length;page=1;update()};
document.getElementById('clear').onclick=()=>{input.value=type='';page=1;order=0;update();input.focus()};
document.addEventListener('keydown',e=>{
  if(e.key==='/'&&e.target!==input&&!e.ctrlKey&&!e.altKey&&!e.metaKey){e.preventDefault();input.focus()}
});
update();
})();
