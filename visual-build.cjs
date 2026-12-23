'use strict';
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {join}=require('node:path');
const {createHash}=require('node:crypto');
const {gunzipSync}=require('node:zlib');
const manifest=require('./visual-index.json');

module.exports=function install(write,robots){
  function read(name){
    assert.match(name,/^[\w.-]+$/);
    const bytes=readFileSync(join(__dirname,name));
    assert.equal(createHash('sha256').update(bytes).digest('hex'),manifest.hash[name],name+' digest');
    return bytes;
  }
  for(const [target,source] of Object.entries(manifest.assets)){
    assert.match(target,/^assets\/(?:[\w-]+\/)?[\w-]+\.(?:js|jpg|png|svg|txt)$/);
    const b=read(source);
    write(target,source.endsWith('.gz')?gunzipSync(b,{maxOutputLength:64*1024*1024}):b);
  }
  write('assets/crest.svg',readFileSync(join(__dirname,'crest.svg')));
  const {data,media,field,plates}=JSON.parse(read('visual-content.json'));
  assert.deepEqual(Object.keys(media).sort(),['g1','h1','h2','r1','spot']);
  assert.deepEqual(data.robots.map(r=>r.id).sort(),robots.map(r=>r.id).sort());
  assert(!data.robots.some(r=>r.photo));
  const objects={ROBOMON:data,PHOTOS:media,RobomonField:field,LR1Art:plates,
    publicSources:Object.fromEntries(robots.map(r=>[r.id,r.url]))};
  const script=Object.entries(objects).map(([key,value])=>
    'window.'+key+'='+JSON.stringify(value).replaceAll('"assets/','"../assets/')+';').join('\n');
  write('visual-data.js',script);
  write('visual.css',read('visual.css'));
  const router=`(function(){
    if(location.hash||!location.search)return;
    const q=new URLSearchParams(location.search),p=new URLSearchParams();
    for(const k of ['q','type','maker'])if(q.get(k))p.set(k,q.get(k).slice(0,100));
    if(+q.get('page')>1)p.set('p',q.get('page'));
    if(p.size)history.replaceState(null,'',location.pathname+'#catalog?'+p);
  })();\n`;
  write('visual-ui.js',router+read('visual-ui.js').toString('utf8').replaceAll("load('assets/","load('../assets/"));
  return function home(html){
    const fallback=html.split(/<body[^>]*>/)[1].split('</body>')[0].replace(/<script\b[^>]*>[\s\S]*?<\/script>/g,'');
    const head=html.split(/<body[^>]*>/)[0]
      .replace('<link rel="stylesheet" href="../style.css">','<link rel="stylesheet" href="../visual.css"><noscript><link rel="stylesheet" href="../style.css"></noscript>')
      .replace('<script defer src="../explore.js"></script>','');
    return head+`<body>
<header id="bar"></header>
<main id="app" tabindex="-1"></main>
<dialog id="search" aria-label="搜索图鉴"></dialog>
<dialog id="info" aria-label="图像说明"></dialog>
<noscript><div class="reference-edition">${fallback}</div></noscript>
<template id="district-assets">
<script src="../assets/map/metro-data.js"></script>
<script src="../assets/map/landmarks.js"></script>
</template>
<script src="../visual-data.js"></script>
<script src="../visual-ui.js"></script>
</body></html>`;
  };
};
