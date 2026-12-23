'use strict';
// One completed trailer. Clearing time starts only after the last carton is out.
(function(){
  function measure({cartons,unloadMin,clearMin,manual}){
    if(!Number.isSafeInteger(cartons)||cartons<1)return {error:'cartons'};
    if(!Number.isFinite(unloadMin)||unloadMin<=0)return {error:'unloadMin'};
    if(!Number.isFinite(clearMin)||clearMin<0)return {error:'clearMin'};
    if(!Number.isSafeInteger(manual)||manual<0||manual>cartons)return {error:'manual'};
    const elapsedMin=unloadMin+clearMin;
    const unloadRate=cartons*60/unloadMin,dockRate=cartons*60/elapsedMin;
    if(!Number.isFinite(elapsedMin))return {error:'clearMin'};
    if(!Number.isFinite(unloadRate))return {error:'unloadMin'};
    return {dockRate,unloadRate,manualShare:manual*100/cartons,elapsedMin};
  }
  if(typeof module!=='undefined'){module.exports=measure;return}
  const section=document.querySelector('[data-dock]');
  if(!section)return;
  const zh=document.documentElement.lang.startsWith('zh');
  const messages=zh?{
    cartons:'总箱数须为正整数。',unloadMin:'卸车用时须大于 0 分钟。',clearMin:'卸后清场用时须为 0 或正数。',
    manual:'人工介入箱数须为整数，范围从 0 到整车总箱数。'
  }:{
    cartons:'Enter a positive whole number of cartons.',unloadMin:'Enter an unloading time above zero.',
    clearMin:'Enter zero or a positive clearing time.',manual:'Enter a whole number from zero to the total carton count.'
  };
  const fields=[...section.querySelectorAll('input')];
  const fmt=new Intl.NumberFormat(zh?'zh-CN':'en',{maximumFractionDigits:2});
  function update(){
    const values=Object.fromEntries(fields.map(i=>[i.name,i.valueAsNumber]));
    const result=measure(values);
    const invalid=fields.find(i=>i.name===result.error);
    const empty=invalid&&!invalid.value&&!invalid.validity.badInput;
    for(const field of fields)field.setAttribute('aria-invalid',String(field===invalid&&!empty));
    section.querySelector('[data-example]').hidden=!fields.every(i=>i.value===i.defaultValue);
    section.querySelector('[data-hint]').textContent=empty
      ?(zh?'填完四项即可计算，没有的项目请填 0。':'Fill in all four fields. Use zero if there was no delay or manual help.')
      :invalid?messages[result.error]:'';
    for(const item of section.querySelectorAll('[data-result]')){
      const v=result[item.dataset.result];
      item.textContent=invalid?'—':v>0&&v<0.01?'<0.01':fmt.format(v);
    }
    const bar=section.querySelector('.dock-time');
    bar.style.setProperty('--unloading',invalid?'0%':values.unloadMin/result.elapsedMin*100+'%');
    bar.classList.toggle('pending',!!invalid);
  }
  section.addEventListener('input',update);
  for(const button of section.querySelectorAll('[data-fill]')){
    button.onclick=()=>{
      for(const field of fields)field.value=button.dataset.fill==='example'?field.defaultValue:'';
      update();
      fields[0].focus({preventScroll:true});
      fields[0].select();
    };
  }
  section.querySelector('.dock-controls').hidden=false;
  fields.forEach(i=>i.readOnly=false);
  update();
})();
