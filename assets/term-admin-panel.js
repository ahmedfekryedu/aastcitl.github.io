// Shared entries in the existing SMRM/dashboard panel; same nav styles and permissions.
(function(root){
 'use strict';
 const modal=document.getElementById('admin-panel-modal');if(!modal)return;
 const sample=modal.querySelector('.admin-tab[data-tab="news"]');if(!sample)return;
 const tabHost=modal.querySelector('.admin-tab-content')?.parentElement;if(!tabHost)return;
 let anchor=sample;

 function mountScheduleTab({tab,label,iconClass,src,loadingLabel,errorLabel,readyHook}){
  const button=sample.cloneNode(true);button.dataset.tab=tab;button.classList.remove('active');
  button.querySelector('span').textContent=label;
  const icon=button.querySelector('i');if(icon)icon.className=iconClass;
  anchor.after(button);anchor=button;
  const content=document.createElement('div');content.id='admin-'+tab+'-tab';content.className='admin-tab-content hidden';
  const frame=document.createElement('iframe');frame.title=label;
  frame.style.cssText='display:block;width:100%;height:calc(85vh - 135px);min-height:420px;border:0;background:#f8fafc';
  const placeholder=document.createElement('div');placeholder.className='citl-term-loading';placeholder.setAttribute('role','status');
  const skeleton='<span class="citl-loading-label">'+loadingLabel+'</span><div aria-hidden="true"><span class="citl-skeleton-line short"></span><span class="citl-skeleton-line"></span><span class="citl-skeleton-line tall"></span><div class="citl-term-fields">'+Array.from({length:4},()=>'<div><span class="citl-skeleton-line short"></span><span class="citl-skeleton-line tall"></span></div>').join('')+'</div><span class="citl-skeleton-line tall"></span><span class="citl-skeleton-line tall"></span></div>';
  let timer,resize,dialogs;
  function fitDialogs(){
   if(!document.documentElement.hasAttribute('data-citl-control-page'))return;
   const rect=frame.getBoundingClientRect();
   frame.contentDocument?.querySelectorAll('dialog[open]').forEach(d=>{
    d.style.maxHeight=Math.max(160,root.innerHeight-40)+'px';d.style.position='fixed';d.style.margin='0';d.style.bottom='auto';d.style.left='50%';d.style.right='auto';d.style.transform='translateX(-50%)';
    const top=Math.max(12,Math.min(frame.clientHeight-d.offsetHeight-12,root.innerHeight/2-rect.top-d.offsetHeight/2));d.style.top=top+'px';
   });
  }
  function fitFrame(){
   if(!document.documentElement.hasAttribute('data-citl-control-page'))return;
   try{const doc=frame.contentDocument,main=doc?.querySelector('main');if(!main)return;
    const height=Math.ceil(main.getBoundingClientRect().height+Math.max(0,main.offsetTop)+16);
    if(height>16)frame.style.height=Math.max(420,height)+'px';
   }catch(_){/* Same-origin content only. */}
  }
  frame.addEventListener('load',()=>{resize?.disconnect();dialogs?.disconnect();if(!document.documentElement.hasAttribute('data-citl-control-page'))return;const main=frame.contentDocument?.querySelector('main');if(main){resize=new ResizeObserver(fitFrame);resize.observe(main);fitFrame();dialogs=new MutationObserver(fitDialogs);dialogs.observe(frame.contentDocument.body,{subtree:true,attributes:true,attributeFilter:['open']});fitDialogs();}});
  root.addEventListener('resize',()=>{fitFrame();fitDialogs();});root.addEventListener('scroll',fitDialogs,{passive:true});

  function start(){
   if(root.CITLServices?.decision('schedule_admin')?.allowed===false){root.CITLServices.enter('schedule_admin');return;}
   clearTimeout(timer);placeholder.innerHTML=skeleton;placeholder.hidden=false;frame.style.visibility='hidden';content.setAttribute('aria-busy','true');
   frame.src=src;
   timer=setTimeout(()=>{
    content.setAttribute('aria-busy','false');placeholder.replaceChildren();
    const text=document.createElement('p');text.textContent=errorLabel;
    const retry=document.createElement('button');retry.type='button';retry.className='citl-term-retry';retry.textContent='إعادة المحاولة';retry.onclick=start;placeholder.append(text,retry);
   },30000);
  }
  root.addEventListener('message',event=>{
   if(event.origin!==location.origin||event.source!==frame.contentWindow||event.data?.type!=='citl-schedules-ready')return;
   fitFrame();clearTimeout(timer);placeholder.hidden=true;frame.style.visibility='visible';content.setAttribute('aria-busy','false');
  });
  content.append(placeholder,frame);tabHost.append(content);
  root[readyHook]=()=>{if(root.CITLPermissions.can(root.currentUser,'can_manage_schedules')&&!frame.getAttribute('src'))start();};
  button.addEventListener('click',()=>{
   if(!root.CITLPermissions.can(typeof currentUser!=='undefined'?currentUser:root.currentUser,'can_manage_schedules'))return;
   if(!frame.getAttribute('src'))start();
  });
  return button;
 }

 const studyButton=mountScheduleTab({
  tab:'term-schedules',
  label:'إدارة الجداول الدراسية',
  iconClass:'fas fa-calendar-alt',
  src:'/management/?embedded=1&manage=schedules&kind=study&v=20261230-split#schedules',
  loadingLabel:'جارٍ تحميل إدارة الجداول الدراسية…',
  errorLabel:'تعذّر تحميل إدارة الجداول الدراسية الآن.',
  readyHook:'CITLLoadTermAdmin'
 });

 const examButton=mountScheduleTab({
  tab:'term-exams',
  label:'إدارة جداول الامتحانات',
  iconClass:'fas fa-clipboard-list',
  src:'/management/?embedded=1&manage=schedules&kind=exam&v=20261230-split#exams',
  loadingLabel:'جارٍ تحميل إدارة جداول الامتحانات…',
  errorLabel:'تعذّر تحميل إدارة جداول الامتحانات الآن.',
  readyHook:'CITLLoadExamAdmin'
 });

 let opened=false;
 root.CITLOpenTermAdmin=()=>{
  const target=new URLSearchParams(location.search).get('open');
  if(opened||!['term-schedules','term-exams'].includes(target)||!root.CITLPermissions.can(typeof currentUser!=='undefined'?currentUser:root.currentUser,'can_manage_schedules'))return;
  opened=true;root.openAdminPanel();(target==='term-exams'?examButton:studyButton).click();
 };
})(window);
