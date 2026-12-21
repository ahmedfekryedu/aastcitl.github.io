(function(root){
 'use strict';
function waConfirmDialog(message,confirmLabel='تأكيد',danger=false){
  if(typeof window.showConfirmDialog==='function')return window.showConfirmDialog(message,{title:danger?'تأكيد الحذف':'تأكيد الإجراء',confirmText:confirmLabel,color:danger?'bg-red-600 hover:bg-red-700':'bg-[#2A3475] hover:bg-[#1f2759]',icon:danger?'fa-trash-alt':'fa-check-circle',iconColor:danger?'text-red-600':'text-[#2A3475]',iconBg:danger?'bg-red-100':'bg-slate-100',borderColor:danger?'border-red-500':'border-[#F3A628]'});
  return new Promise(resolve=>{
    const d=document.createElement('dialog');
    d.className='wa-dialog';
    d.innerHTML='<form method="dialog" class="citl-wa-confirm-form"><h3 style="margin:0 0 10px;font-size:16px;font-weight:800;color:#2a3475">تأكيد الإجراء</h3><p style="margin:0 0 16px;color:#334155;font-size:13px;line-height:1.8"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-cancel style="background:#f8fafc;color:#475569;border:1px solid #cbd5e1">إلغاء</button><button type="submit" data-ok style="background:'+(danger?'#b91c1c':'#2a3475')+';color:#fff;border-color:'+(danger?'#b91c1c':'#2a3475')+'">'+confirmLabel+'</button></div></form>';
    d.querySelector('p').textContent=message;
    let settled=false;
    const done=v=>{if(settled)return;settled=true;d.close();d.remove();resolve(v);};
    d.querySelector('[data-cancel]').onclick=()=>done(false);
    d.querySelector('form').onsubmit=ev=>{ev.preventDefault();done(true);};
    d.oncancel=()=>done(false);
    document.body.append(d);
    d.showModal();
  });
}

 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rpc=(action,payload={})=>root.CITLRequests.rpc(root.sb,'citl_wa_admin',{p_action:action,p_payload:payload});
 async function waExtractError(r){   if(r?.data?.error)return String(r.data.error);   const err=r?.error;   if(!err)return '';   const ctx=err.context;   if(ctx&&typeof ctx==='object'){     try{       const reader=typeof ctx.clone==='function'?ctx.clone():ctx;       if(typeof reader.json==='function'){         const body=await reader.json();         if(body?.error)return String(body.error);         if(body?.message)return String(body.message);       }     }catch(_){}     try{       const reader=typeof ctx.clone==='function'?ctx.clone():ctx;       if(typeof reader.text==='function'){         const txt=(await reader.text()).trim();         if(txt){           try{const j=JSON.parse(txt);if(j?.error)return String(j.error);if(j?.message)return String(j.message);}catch(_){}           return txt.slice(0,220);         }       }     }catch(_){}   }   return err.message||'تعذر تنفيذ الطلب'; }  const edge=async data=>{const r=await root.sb.functions.invoke('citl-whatsapp',{body:data});if(r.error||r.data?.error)throw new Error(await waExtractError(r));return r.data;};
 const labels={pending:'بانتظار مراجعتك',ready:'في الانتظار للإرسال',sending:'جارٍ الإرسال',accepted:'قبلتها Meta',sent:'أرسلت',delivered:'وصلت',read:'قرئت',failed:'فشلت',cancelled:'ملغاة',expired:'انتهت صلاحيتها',uncertain:'النتيجة غير مؤكدة — تحتاج فحصًا'};
 const modes={PAUSE_ALL:'إيقاف الكل',MANUAL_ALL:'مراجعة يدوية لكل الرسائل',AUTO_ALL:'تلقائي للقوالب المفعلة',PER_TEMPLATE:'حسب إعداد كل قالب'};
 const states={paused:'موقوف',manual:'مراجعة يدوية',auto:'تلقائي'};
 const welcomeStatus=s=>({delivered:'الترحيب: تم تأكيد وصوله',read:'الترحيب: تمت قراءته',accepted:'الترحيب: قبلته Meta — لم يتأكد الوصول',sent:'الترحيب: أُرسل — لم يتأكد الوصول',failed:'الترحيب: فشل الإرسال',uncertain:'الترحيب: النتيجة غير مؤكدة',pending:'الترحيب: بانتظار المراجعة',ready:'الترحيب: في انتظار الإرسال',sending:'الترحيب: جارٍ الإرسال',cancelled:'الترحيب: ملغى',expired:'الترحيب: انتهت صلاحيته'}[s]||'الترحيب: لم يُختبر الاستلام بعد');
 const date=v=>v?new Date(v).toLocaleString('ar-EG',{timeZone:'Africa/Cairo'}):'—';
 let loadEpoch=0;
 let host,view='overview',page=0,busy=false,settings,refreshLog=null;
 const permitted=()=>root.CITLPermissions?.can(root.currentUser,'can_manage_whatsapp');
 const options=(map,value)=>Object.entries(map).map(([v,l])=>'<option value="'+E(v)+'" '+(value===v?'selected':'')+'>'+E(l)+'</option>').join('');
 const template=name=>root.CITLWhatsAppTemplates.find(t=>t.name===name);
 function templateStatus(t){
  const key=String(t.status||'UNKNOWN').toUpperCase(),map={APPROVED:['approved','معتمد لدى Meta','M5 12l4 4L19 6'],PENDING:['pending','قيد المراجعة','M12 8v4l3 2'],IN_APPEAL:['pending','قيد الاستئناف','M12 8v4l3 2'],REJECTED:['rejected','مرفوض','M8 8l8 8M16 8l-8 8'],PAUSED:['paused','متوقف لدى Meta','M9 8v8M15 8v8'],DISABLED:['rejected','معطّل لدى Meta','M8 8l8 8M16 8l-8 8'],PENDING_DELETION:['paused','بانتظار الحذف','M9 8v8M15 8v8'],DELETED:['paused','محذوف','M8 8l8 8M16 8l-8 8']};
  const [tone,label,path]=map[key]||['unknown','حالة غير مؤكدة','M12 7v6M12 16h.01'];
  return '<div class="wa-template-badges"><span class="wa-template-status '+tone+'" title="آخر حالة مسجلة: '+E(key)+'"><svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="'+path+'"></path></svg><span>'+label+'</span></span><span class="wa-template-match '+(t.compatible?'matched':'unchecked')+'">'+(t.compatible?'النص مطابق':'المطابقة غير مؤكدة')+'</span></div>';
 }
 function preview(j){const t=j.template_snapshot||j.identity?.template_snapshot||(j.id?(root.CITLWhatsAppLegacyTemplates||root.CITLWhatsAppTemplates):root.CITLWhatsAppTemplates)?.find(x=>x.name===j.template);if(!t)return E(j.free_text);return '<strong>'+E(t.header)+'</strong><p>'+E(t.body.replace(/{{(\d+)}}/g,(_,n)=>j.values_json?.[Number(n)-1]??'{{'+n+'}}'))+'</p><small>'+E(t.footer)+'</small>'+(t.button?'<p>زر: '+E(t.button.text)+'</p>':'');}
 async function guarded(fn,status){if(root.CITLWA7)return root.CITLWA7.guard(fn,status);const target=status||host?.querySelector('[data-status]');if(target)target.textContent='حدّث الصفحة لتحميل إصدار مركز واتساب المتوافق؛ لم تنفذ العملية.';}
 const waGroups=[
  {id:'overview',label:'نظرة عامة',icon:'chart-line',views:['overview','operations']},
  {id:'activity',label:'السجل والمراجعة',icon:'inbox',views:['pending','today','logs']},
  {id:'people',label:'المستلمون',icon:'users',views:['recipients','welcomes','phone']},
  {id:'templates',label:'القوالب',icon:'file-alt',views:['templates']},
  {id:'manual',label:'إرسال يدوي',icon:'paper-plane',views:['manual']},
  {id:'settings',label:'الإعدادات',icon:'cog',views:['settings']}
 ];
 const waGroupOf=v=>waGroups.find(g=>g.views.includes(v))||waGroups[0];
 function syncWaNav(activeView){
  if(!host)return;
  const grp=waGroupOf(activeView);
  host.querySelectorAll('.wa-nav-primary [data-group]').forEach(b=>b.setAttribute('aria-current',String(b.dataset.group===grp.id)));
  const sub=host.querySelector('.wa-nav-sub');
  if(sub){
   sub.hidden=grp.views.length<=1;
   sub.querySelectorAll('[data-view]').forEach(b=>{
    const show=grp.views.includes(b.dataset.view);
    b.hidden=!show;
    b.setAttribute('aria-current',String(b.dataset.view===activeView));
   });
  }
 }
 function mount(){
  const sample=document.querySelector('.admin-tab[data-tab=rooms]'),content=document.getElementById('admin-rooms-tab');
  if(!sample||!content)return;
  if(!host){const tab=sample.cloneNode(true);tab.dataset.tab='whatsapp';tab.removeAttribute('onclick');tab.classList.remove('active');tab.querySelector('span').textContent='إشعارات واتساب';tab.querySelector('i').className='fab fa-whatsapp';tab.onclick=()=>{root.switchAdminTab('whatsapp');load();};sample.after(tab);
   host=document.createElement('section');host.id='admin-whatsapp-tab';host.className='admin-tab-content hidden';host.dir='rtl';host.innerHTML='<section class="citl-admin-section wa-shell"><div class="citl-admin-section-head wa-heading"><span class="wa-heading-icon"><i class="fab fa-whatsapp" aria-hidden="true"></i></span><div><h2>إشعارات واتساب</h2><p>متابعة الإرسال والمستلمين والقوالب من مكان واحد.</p></div><strong data-global>موقوف افتراضيًا</strong></div><div class="citl-ac-work-body wa-work"><nav class="wa-nav wa-nav-primary" aria-label="أقسام واتساب"></nav><nav class="wa-nav-sub" aria-label="عرض فرعي" hidden></nav><p data-status role="status"></p><div data-body></div></div></section>';content.after(host);
   const primaryNav=host.querySelector('.wa-nav-primary'),subNav=host.querySelector('.wa-nav-sub');
   for(const g of waGroups){const b=document.createElement('button');b.type='button';b.dataset.group=g.id;b.innerHTML='<i aria-hidden="true" class="fas fa-'+g.icon+'"></i><span>'+E(g.label)+'</span>';b.onclick=()=>{if(!g.views.includes(view)){view=g.views[0];page=0;}load();};primaryNav.append(b);}
   for(const [k,label]of Object.entries({overview:'نظرة عامة',operations:'التقارير التشغيلية',pending:'بانتظار المراجعة',today:'رسائل اليوم',logs:'سجل الإرسال',recipients:'المستلمون',welcomes:'ترحيب الحسابات',phone:'مراجعة الأرقام',templates:'القوالب',manual:'إرسال يدوي',settings:'الإعدادات'})){const b=document.createElement('button');b.type='button';b.innerHTML='<i aria-hidden="true" class="fas fa-'+({overview:'chart-line',today:'calendar-day',operations:'tasks',phone:'phone',templates:'file-alt',pending:'clock',recipients:'users',welcomes:'envelope-open-text',manual:'paper-plane',logs:'history',settings:'cog'}[k])+'"></i><span>'+E(label)+'</span>';b.dataset.view=k;b.onclick=()=>{view=k;page=0;load();};subNav.append(b);}
  }
  document.querySelector('.admin-tab[data-tab=whatsapp]').style.display=permitted()?'flex':'none';
  document.getElementById('wa-subscribe')?.remove();
 }
 async function subscribe(){
  if(!permitted())return;
  const d=document.createElement('dialog');d.className='wa-dialog';d.dir='rtl';d.innerHTML='<header><strong>إشعارات واتساب</strong><button type="button" aria-label="إغلاق">×</button></header><div data-content>جارٍ التحميل…</div>';document.body.append(d);d.showModal();d.onclose=()=>d.remove();d.querySelector('header button').onclick=()=>d.close();
  try{const x=await rpc('self'),c=x.consent;d.querySelector('[data-content]').innerHTML='<form><p>تجهيز رقم المدير للاختبار. إدارة استقبال إشعارات الكلية تتم من لوحة المدير المخوّل.</p><label>رقم واتساب<input name="phone" type="tel" required value="'+E(c?.original_phone||x.mobile||'')+'"></label><label class="wa-check"><input name="accept" type="checkbox" required> أوافق على استقبال إشعارات CITL على هذا الرقم الذي أستخدمه.</label><button>حفظ الموافقة والرقم</button><p role="status"></p></form>';
   const f=d.querySelector('form'),status=f.querySelector('[role=status]');f.onsubmit=e=>{e.preventDefault();guarded(async()=>{const r=await edge({action:'consent',phone:f.elements.phone.value,accept:f.elements.accept.checked});status.textContent='تم تسجيل موافقتك على '+r.e164+'؛ الإرسال يخضع لتفعيل الخدمة واعتماد القالب.';},status);};
   const extra=document.createElement('button');extra.type='button';extra.textContent='الموافقة على هذا الرقم كرقم إضافي لرسائل محددة';extra.onclick=()=>{if(!f.reportValidity())return;guarded(async()=>{await edge({action:'number_consent',phone:f.elements.phone.value,accept:f.elements.accept.checked});status.textContent='تم حفظ موافقتك على الرقم الإضافي دون تغيير رقم ملفك الشخصي أو رقم الاستقبال الأساسي.';},status);};f.insertBefore(extra,status);
  }catch(e){d.querySelector('[data-content]').textContent=e.message;}
 }
 async function load(){
  mount();if(!host||!permitted())return;const ticket=++loadEpoch;refreshLog=null;const oldBody=host.querySelector('[data-body]'),body=document.createElement('div');body.dataset.body='';body.dataset.waView=view;oldBody.replaceWith(body);root.CITLWA7?.beginView();body.innerHTML=root.CITLWA7?.skeleton(view)||'جارٍ التحميل…';const status=host.querySelector('[data-status]');status.textContent='';syncWaNav(view);
  try{
   const o=await rpc('overview');if(ticket!==loadEpoch||!permitted())return;settings=o.settings;host.querySelector('[data-global]').textContent=modes[settings.mode];status.textContent='';
   if(!root.CITLWA7)throw new Error('ملف مركز واتساب الجديد لم يُحمّل. أعد تحميل الصفحة بعد رفع جميع ملفات الإصدار.');
   if(await root.CITLWA7.load(view,body))return;if(ticket!==loadEpoch)return;
   if(view==='overview'){body.innerHTML='<div class="wa-counts">'+Object.entries(labels).map(([k,l])=>'<button data-state="'+k+'"><strong>'+Number(o.counts[k]||0)+'</strong><span>'+E(l)+'</span></button>').join('')+'</div><p>الرقم الإنتاجي: +201043149355. التوكن والأسرار محفوظة في Supabase Secrets. تشغيل الواجهة وحده لا يرسل: يلزم تفعيل الخادم والموافقة على استقبال الرسائل واعتماد القالب. حالات القوالب الأولية مأخوذة من المرفق وليست تحققًا حيًا.</p>';body.querySelectorAll('[data-state]').forEach(b=>b.onclick=()=>{view='logs';page=0;renderLogs(b.dataset.state);});}
   else if(view==='welcomes'){await renderWelcomes(body,o);}
   else if(view==='settings'){body.innerHTML='<div class="wa-settings-top-grid"><form class="wa-form"><label>وضع الإرسال<select name="mode">'+options(modes,settings.mode)+'</select></label><p>يتحكم هذا الوضع في إرسال القوالب التلقائية واليدوية. الإيقاف يمنع أي إرسال فورًا.</p><button>حفظ وضع الإرسال</button></form></div><p data-health></p>';body.querySelector('form').onsubmit=e=>{e.preventDefault();guarded(async()=>{if(!await waConfirmDialog('تغيير وضع الإرسال من '+modes[settings.mode]+' إلى '+modes[e.target.elements.mode.value]+'؟','تأكيد التغيير',false))return;await rpc('settings',{mode:e.target.elements.mode.value,revision:settings.revision});await load();host.querySelector('[data-status]').textContent='تم تغيير وضع الإرسال بنجاح';});};const waTestCard=document.createElement('div');waTestCard.className='wa-settings-card';const testTitle=document.createElement('strong');testTitle.textContent='اختبار الوصول لرقم المدير';const test=document.createElement('button');test.type='button';test.innerHTML='<i class="fas fa-vial" aria-hidden="true"></i> إرسال ترحيب تجريبي إلى رقمي';waTestCard.append(testTitle,test);body.querySelector('.wa-settings-top-grid').append(waTestCard);const result=document.createElement('p');result.className='wa-inline-note';const isPausedForTest=settings.mode==='PAUSE_ALL';if(!isPausedForTest){test.disabled=true;test.title='أوقف الخدمة العامة مؤقتًا لتفعيل زر اختبار الترحيب';result.textContent='ملاحظة: زر «إرسال ترحيب تجريبي إلى رقمي» متاح فقط عند اختيار «إيقاف الكل» مؤقتًا. للاختبار والنظام شغال استخدم تبويب «إرسال يدوي».';}else{result.textContent=o.delivery_verified?'تم تأكيد التسليم عبر Webhook؛ يمكنك اختيار وضع التشغيل بعد التجربة.':'التشغيل العام مقفول حتى تأكيد تسليم اختبار الترحيب. الاختبار يرسل إلى رقمك الذي وافقت عليه فقط.';}waTestCard.append(result);test.onclick=()=>guarded(async()=>{const r=await edge({action:'test_welcome'});result.textContent='تمت معالجة الاختبار؛ راجع سجل الإرسال لتأكيد التسليم، ثم أعد فتح الإعدادات. رقم المتابعة: '+(r.probe_id||'');});const h=await edge({action:'health'});if(ticket!==loadEpoch)return;body.querySelector('[data-health]').textContent='الخادم: '+(h.server_enabled?'الإرسال مفعّل':'الإرسال مغلق')+(h.contract?.held?' — الإرسال مؤجل بحاجز تحويل القوالب':'')+' — '+(h.configured?'الأسرار الأساسية مضبوطة':'الأسرار تحتاج استكمالًا');}
   else if(view==='templates'){body.innerHTML='<button data-sync>مزامنة حالة القوالب من Meta — قراءة فقط</button><div class="wa-templates">'+o.templates.map(t=>'<article><h3>'+E(template(t.name)?.header)+'</h3><bdi>'+E(t.name)+'</bdi>'+templateStatus(t)+'<p>معرّف Meta: <bdi>'+E(t.meta_id||'لم تتم المزامنة')+'</bdi></p><p>آخر تحقق: '+date(t.synced_at)+'</p><select data-template="'+E(t.name)+'">'+options(t.manual_only?{paused:'موقوف',manual:'يدوي فقط'}:states,t.mode)+'</select><details><summary>عرض النص وربط المتغيرات</summary><div class="wa-preview">'+preview({template:t.name,values_json:[]})+'</div><p>'+((template(t.name)?.fields||[]).map((label,i)=>'{{'+(i+1)+'}} = '+E(label)).join(' · ')||'بدون متغيرات')+'</p></details></article>').join('')+'</div>';body.querySelector('[data-sync]').onclick=()=>guarded(async()=>{await edge({action:'sync'});await load();});body.querySelectorAll('[data-template]').forEach(s=>s.onchange=()=>guarded(async()=>{await rpc('template_mode',{name:s.dataset.template,mode:s.value});await load();}));}
   else if(view==='pending'||view==='logs'){await renderLogs(view==='pending'?'pending':'');}
   else if(view==='recipients'){body.innerHTML='<button type="button" data-setup><i class="fas fa-user-check" aria-hidden="true"></i> تجهيز الأرقام للترحيب</button><p class="wa-help">راجع الأرقام، ثم اعتمد كل مستلم للتلقائي. الرسائل السابقة تظل في «بانتظار المراجعة» حتى تعتمدها؛ تفعيل المستلم لا يرسل التراكم.</p><form class="wa-filters"><input name="search" aria-label="بحث المستلمين" placeholder="الاسم، الرقم، القسم"><button>بحث</button></form><div data-rows></div><div data-pages></div>';const render=async()=>{const r=await rpc('recipients',{search:body.querySelector('input').value,page});body.querySelector('[data-rows]').innerHTML=r.rows.map(p=>'<article class="wa-row"><div><strong>'+E(p.full_name)+'</strong><small>'+E(p.department)+'</small></div><bdi>'+E(p.e164||p.mobile||'لا يوجد رقم')+'</bdi><span>'+(!p.consented_at?'غير مجهز للإرسال':p.revoked_at?'الإرسال موقوف':p.auto_approved_at?'مفعّل للرسائل القادمة':p.awaiting_admin_welcome?'بانتظار إرسال الترحيب وتأكيد وصوله':'بانتظار اعتماد المدير')+'<small>'+E(welcomeStatus(p.welcome_delivery_status))+'</small></span><div class="wa-recipient-actions">'+(p.consented_at&&!p.revoked_at&&!p.awaiting_admin_welcome?'<button data-recipient="'+E(p.id)+'" data-command="'+(p.auto_approved_at?'recipient_pause':'recipient_activate')+'">'+(p.auto_approved_at?'إيقاف التلقائي':'اعتماد المستلم للتلقائي')+'</button>':'')+'</div></article>').join('')||'لا توجد نتائج';body.querySelectorAll('[data-recipient]').forEach(b=>b.onclick=()=>guarded(async()=>{await rpc(b.dataset.command,{profile_id:b.dataset.recipient});await render();}));pages(body,r.rows.length,100,render);};body.querySelector('form').onsubmit=e=>{e.preventDefault();page=0;guarded(render);};body.querySelector('[data-setup]').onclick=()=>recipientSetup(render);await render();}
   else if(view==='manual'){await manual(body);}
   if(view==='settings')await root.CITLWA7.enrichSettings(body);
  }catch(e){if(ticket===loadEpoch){body.innerHTML='<div class="wa-error" role="alert">'+E(e.message)+'</div>';status.textContent='تعذر تحميل القسم؛ أعد فتحه للمحاولة.';}}
 }


 async function renderWelcomes(body,overview){
  const call=(action,payload={})=>root.CITLRequests.rpc(root.sb,'citl_wa_recipient_admin',{p_action:action,p_payload:payload});
  body.innerHTML='<p class="wa-help">جهّز حملة الترحيب بعد نجاح اختبار رقمك. عند تشغيل الوضع التلقائي يُرسل الترحيب للمجهزين أولًا، ثم المعلقات الخاصة بكل حساب بعد تأكيد وصوله. الحسابات الجديدة المعتمدة تُجهّز تلقائيًا إذا فعّلت الإعداد. لا تُعد الإرسال إذا كانت النتيجة قيد المتابعة.</p><button type="button" data-rollout>تجهيز حملة الترحيب لجميع الأعضاء</button><button type="button" data-refresh>تحديث القائمة</button><p role="status" data-welcome-status></p><div data-welcome-rows></div>';
  const render=async()=>{
   await root.CITLWA7.welcomeSummary(body);
   const data=await call('welcome_list');if(!body.isConnected)return;const globalPaused=overview.settings.mode==='PAUSE_ALL'||!overview.delivery_verified;
   body.querySelector('[data-welcome-rows]').innerHTML=data.rows.map(p=>{const canSend=!p.revoked_at&&(!p.status||['pending','failed','cancelled','expired'].includes(p.status));return '<article class="wa-row"><div><strong>'+E(p.full_name)+'</strong><bdi>'+E(p.e164)+'</bdi></div><span>'+E(p.revoked_at?'الرقم موقوف — يحتاج مراجعة المدير':welcomeStatus(p.status))+'</span><div>'+((canSend)?'<button type="button" data-welcome="'+E(p.id)+'" '+(globalPaused?'disabled':'')+'><i class="fas fa-paper-plane" aria-hidden="true"></i> إرسال الترحيب</button>':'')+(p.job_id?'<button type="button" data-job="'+E(p.job_id)+'">التفاصيل</button>':'')+'</div></article>';}).join('')||'<p>لا توجد حسابات جديدة بانتظار الترحيب. راجع تفعيل إعداد تجهيز الحسابات الجديدة من تبويب المستلمين.</p>';
   if(globalPaused)body.querySelector('[data-welcome-status]').textContent='الإرسال للأعضاء متوقف حتى نجاح اختبار المدير وتشغيل الخدمة. يمكن تجهيز الحسابات الآن.';
   body.querySelectorAll('[data-welcome]').forEach(b=>b.onclick=()=>guarded(async()=>{b.disabled=true;try{await edge({action:'send_welcome',profile_id:b.dataset.welcome});await render();body.querySelector('[data-welcome-status]').textContent='تمت معالجة طلب الترحيب؛ راجع حالته في القائمة. تفعيل المستلم ينتظر تأكيد الوصول من Meta.';}catch(e){b.disabled=false;throw e;}},body.querySelector('[data-welcome-status]')));
   body.querySelectorAll('[data-job]').forEach(b=>b.onclick=()=>root.CITLWA7.readGuard(()=>root.CITLWA7.detail(b.dataset.job)));
  };
  root.CITLWA7.watch(render);
  body.querySelector('[data-rollout]').disabled=!overview.delivery_verified;
  body.querySelector('[data-rollout]').onclick=()=>guarded(async()=>{
   const result=await root.CITLRequests.rpc(root.sb,'citl_wa_rollout',{p_action:'start',p_payload:{confirm:'WELCOME_FIRST'}});
   await render();body.querySelector('[data-welcome-status]').textContent='تم تجهيز '+result.waiting+' حساب للترحيب أولًا. لم يتغير وضع الإرسال. بعد مراجعة الأرقام اختر تلقائي للقوالب المفعلة من الإعدادات؛ يلزم تشغيل المجدول.';
  },body.querySelector('[data-welcome-status]'));
  body.querySelector('[data-refresh]').onclick=()=>root.CITLWA7.readGuard(render,body.querySelector('[data-welcome-status]'));refreshLog=render;await render();
 }
 async function recipientSetup(onComplete){
  const d=document.createElement('dialog');d.className='wa-dialog wa-recipient-setup';d.dir='rtl';
  d.innerHTML='<header><strong>تجهيز مستلمي واتساب</strong><button type="button" aria-label="إغلاق">×</button></header><div data-content><p role="status">جارٍ مراجعة الأرقام…</p></div>';
  document.body.append(d);d.showModal();
  const c=d.querySelector('[data-content]');const call=(action,payload={})=>root.CITLRequests.rpc(root.sb,'citl_wa_recipient_admin',{p_action:action,p_payload:payload});
  const states={eligible:'جاهز للتجهيز',welcome_wait:'بانتظار الترحيب من تبويب ترحيب الحسابات',ready:'مفعّل بالفعل',prepared:'تم التجهيز — ينتظر الترحيب',invalid:'رقم ناقص أو غير مصري صحيح — يحتاج مراجعة',duplicate:'رقم مكرر بين حسابات — يحتاج مراجعة',revoked:'إرسال موقوف بطلب صاحبه — لم يتم تغييره',changed:'رقم الحساب مختلف عن رقم واتساب المجهز — يحتاج مراجعة',inactive:'حساب غير نشط'};
  let closed=false,seenKeys=null,freshKeys=new Set(),refreshing=false,debounceTimer=null,pollTimer=null,liveCh=null,lastSync='—',liveState='connecting';
  const rowKey=r=>String(r.profile_id||r.id||r.phone||r.full_name||'');
  const cleanup=()=>{if(closed)return;closed=true;clearTimeout(debounceTimer);clearInterval(pollTimer);if(liveCh){try{root.sb?.removeChannel?.(liveCh);}catch(_){}liveCh=null;}d.remove();};
  d.querySelector('header button').onclick=()=>d.close();
  d.onclose=cleanup;
  function updateLiveBar(){
   const el=c.querySelector('[data-live-sensor]');if(!el)return;
   const lbl=liveState==='live'?'مراقبة لحظية للحسابات الجديدة':liveState==='fallback'?'مراقبة تلقائية كل 15 ثانية':'جارٍ تفعيل المراقبة اللحظية…';
   el.className='wa-live-sensor wa-live-'+(liveState==='live'?'on':'poll');
   el.innerHTML='<i class="wa-live-dot" aria-hidden="true"></i><span>'+lbl+'</span><small>آخر فحص: '+E(lastSync)+'</small>';
  }
  function draw(data,notice=''){
   if(closed||!d.isConnected)return;
   const rows=data.rows||[];
   const currentKeys=new Set(rows.map(rowKey));
   if(seenKeys){for(const r of rows){const k=rowKey(r);if(!seenKeys.has(k))freshKeys.add(k);}}
   seenKeys=currentKeys;
   lastSync=new Date().toLocaleTimeString('ar-EG',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit',second:'2-digit'});
   const count=rows.filter(r=>r.state==='eligible').length,ready=rows.filter(r=>['ready','prepared'].includes(r.state)).length,excluded=rows.filter(r=>!['ready','prepared','eligible'].includes(r.state));
   const freshCount=[...freshKeys].filter(k=>currentKeys.has(k)).length;
   const note=notice||(freshCount?'تم رصد '+freshCount+' حساب جديد تلقائيًا الآن.':'');
   c.innerHTML='<div class="wa-setup-topbar"><div data-live-sensor class="wa-live-sensor"></div><button type="button" data-setup-refresh class="wa-btn-secondary">تحديث الآن</button></div><p class="wa-help">تجهيز إداري للأرقام المرتبطة بالحسابات النشطة، بناءً على التفويض المعتمد لديك. يتم تحويل الأرقام المصرية إلى +20. لا يغيّر وضع الإرسال ولا يرسل الرسائل السابقة.</p><div class="wa-setup-counts"><span><strong>'+count+'</strong> قابل للتجهيز</span><span><strong>'+ready+'</strong> مفعّل</span><span><strong>'+excluded.length+'</strong> يحتاج مراجعة</span></div><button type="button" data-prepare '+(count?'':'disabled')+'>تجهيز '+count+' رقم صالح</button><p role="status">'+E(note)+'</p><div class="wa-setup-policy"><label class="wa-check"><input type="checkbox" data-automatic '+(data.automatic?'checked':'')+'> تجهيز الحسابات الجديدة وإضافتها لقائمة الترحيب بعد اعتمادها</label><p>بعد اعتماد الحساب يجهز الترحيب تلقائيًا؛ يُرسل في الوضع التلقائي بعد تشغيل حملة الترحيب والمجدول، ثم يتفعّل الحساب بعد تأكيد الوصول. يشمل الأرقام المصرية الصحيحة وغير المكررة. لا يغيّر رقمًا مجهزًا سابقًا أو يعيد تفعيل رقم موقوف.</p><button type="button" data-policy>حفظ إعداد التجهيز التلقائي</button></div><details '+(excluded.length?'open':'')+'><summary>الأرقام التي تحتاج مراجعة ('+excluded.length+')</summary><div class="wa-setup-list">'+(excluded.map(row).join('')||'<p>لا توجد أرقام مستبعدة.</p>')+'</div></details><details '+(freshCount?'open':'')+'><summary>عرض جميع المستلمين ('+rows.length+')</summary><div class="wa-setup-list">'+rows.map(row).join('')+'</div></details>';
   updateLiveBar();
   const status=c.querySelector('[role=status]');
   c.querySelector('[data-setup-refresh]').onclick=()=>silentRefresh('تم تحديث القائمة.');
   c.querySelector('[data-prepare]').onclick=()=>guarded(async()=>{c.querySelector('[data-prepare]').disabled=true;try{freshKeys.clear();const result=await call('prepare',{confirm:'PREPARE_ELIGIBLE'});draw(result,'تم تجهيز '+result.rows.filter(r=>r.state==='prepared').length+' رقم. لم يتم إرسال أي رسالة أو تغيير وضع الإرسال.');if(onComplete)await onComplete();}finally{const b=c.querySelector('[data-prepare]');if(b&&c.contains(status))b.disabled=false;}},status);
   c.querySelector('[data-policy]').onclick=()=>guarded(async()=>{const result=await call('policy',{automatic:c.querySelector('[data-automatic]').checked});draw(result,'تم حفظ إعداد تجهيز الحسابات الجديدة.');},status);
  }
  async function silentRefresh(notice=''){
   if(closed||refreshing||!d.isConnected)return;
   refreshing=true;
   try{const next=await call('preview');if(!closed&&d.isConnected)draw(next,notice);}catch(_){}
   finally{refreshing=false;}
  }
  const scheduleRefresh=()=>{if(closed)return;clearTimeout(debounceTimer);debounceTimer=setTimeout(()=>silentRefresh(''),700);};
  function row(r){const isNew=freshKeys.has(rowKey(r));return '<div class="wa-setup-row'+(isNew?' wa-setup-new':'')+'"><strong>'+E(r.full_name)+(isNew?' <em class="wa-new-pill">جديد</em>':'')+'</strong><bdi>'+E(r.phone||'لا يوجد رقم')+'</bdi><span>'+E(states[r.state]||r.state)+'</span></div>';}
  try{
   draw(await call('preview'));
   if(typeof root.sb?.channel==='function'){
    try{
     liveCh=root.sb.channel('citl-wa-setup-live-'+Date.now())
      .on('postgres_changes',{event:'*',schema:'public',table:'profiles'},scheduleRefresh)
      .on('postgres_changes',{event:'*',schema:'public',table:'citl_wa_consents'},scheduleRefresh)
      .subscribe(st=>{
       if(closed)return;
       liveState=st==='SUBSCRIBED'?'live':'fallback';
       updateLiveBar();
      });
    }catch(_){liveState='fallback';updateLiveBar();}
   }else{liveState='fallback';updateLiveBar();}
   pollTimer=setInterval(()=>{if(!closed&&!document.hidden&&d.isConnected)silentRefresh('');},15000);
  }catch(e){c.innerHTML='<p role="alert">'+E(e.message)+'</p><p>إذا لم تُثبت إضافة تجهيز المستلمين، طبّق ملف SQL رقم 094 أولًا ثم حدّث الصفحة.</p>';}
 }
 function pages(body,count,size,render){const p=body.querySelector('[data-pages]');p.innerHTML='<button data-prev '+(page?'':'disabled')+'>السابق</button><span>صفحة '+(page+1)+'</span><button data-next '+(count<size?'disabled':'')+'>التالي</button>';p.querySelector('[data-prev]').onclick=()=>{page--;guarded(render);};p.querySelector('[data-next]').onclick=()=>{page++;guarded(render);};}
 async function renderLogs(initial=''){
  const body=host.querySelector('[data-body]');body.innerHTML='<form class="wa-filters"><label>بحث<input name="search" placeholder="الاسم أو الرقم أو القسم" aria-label="بحث"></label><label>حالة الإرسال<select name="status">'+options({'':'كل الحالات',...labels},initial)+'</select></label><label>القالب<select name="template">'+options({'':'كل القوالب',...Object.fromEntries(root.CITLWhatsAppTemplates.map(t=>[t.name,t.header]))})+'</select></label><label>من<input name="from" type="date"></label><label>إلى<input name="to" type="date"></label><button><i class="fas fa-filter" aria-hidden="true"></i> تصفية</button></form><div data-rows></div><div data-pages></div>';
  const f=body.querySelector('form');const render=async()=>{const filters=Object.fromEntries(new FormData(f)),r=await rpc('logs',{...filters,page});body.querySelector('[data-rows]').innerHTML=r.rows.map(j=>'<button class="wa-row wa-log-row" data-id="'+E(j.id)+'"><div><strong>'+E(j.full_name)+'</strong><small>'+E(j.department)+'</small><bdi>'+E(j.phone)+'</bdi></div><div>'+E(template(j.template)?.header||'رسالة يدوية')+'<small>'+date(j.created_at)+'</small></div><div>'+E(labels[j.status])+'<small>'+E(j.reason||'')+'</small></div></button>').join('')||'<p>لا توجد رسائل بهذه التصفية.</p>';body.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>detail(b.dataset.id));pages(body,r.rows.length,50,render);};f.onsubmit=e=>{e.preventDefault();page=0;guarded(render);};refreshLog=render;await render();
 }
 async function detail(id){
  const d=document.createElement('dialog');d.className='wa-dialog';d.dir='rtl';d.innerHTML='<header><strong>تفاصيل إشعار واتساب</strong><button type="button" aria-label="إغلاق">×</button></header><div data-content>جارٍ التحميل…</div>';document.body.append(d);d.showModal();d.onclose=()=>d.remove();d.querySelector('header button').onclick=()=>d.close();
  try{const data=await rpc('detail',{id}),j=data.job;if(!j)throw new Error('الرسالة غير موجودة');const c=d.querySelector('[data-content]');c.innerHTML='<p><strong>'+E(j.full_name||'')+'</strong> — '+E(j.department||'')+'</p><p>'+E(labels[j.status])+' · <bdi>'+E(j.phone)+'</bdi></p><div class="wa-preview">'+preview(j)+'</div><p>الحدث: '+E(j.source_type)+' · '+E(j.source_id)+'</p><p>المحاولات: '+j.attempts+' — '+E(j.reason||'')+'</p><p>الوصول: '+date(j.delivered_at)+' — القراءة: '+date(j.read_at)+'</p><bdi>'+E(j.wamid||'')+'</bdi><div class="wa-actions"></div><details><summary>سجل التغييرات والتسليم</summary>'+data.audit.map(a=>'<p>'+date(a.created_at)+' · '+E(a.action)+' · '+E(a.actor_name||'النظام')+'</p>').join('')+data.receipts.map(a=>'<p>'+date(a.occurred_at)+' · '+E(labels[a.status]||a.status)+'</p>').join('')+'</details><p role="status"></p>';
   if(['pending','ready'].includes(j.status)){
    for(const [action,label]of [['approve','اعتماد الإرسال'],['defer','تأجيل ساعة'],['cancel','إلغاء الرسالة']]){const b=document.createElement('button');b.textContent=label;b.onclick=()=>guarded(async()=>{await rpc(action,{id,revision:j.revision});d.close();await load();},c.querySelector('[role=status]'));c.querySelector('.wa-actions').append(b);}
    const change=document.createElement('button');change.textContent='إدارة المستلمين ورقم هذه الرسالة';change.onclick=()=>guarded(async()=>{
     const data=await rpc('candidate_recipients',{id});change.remove();const form=document.createElement('form');form.className='wa-form';form.innerHTML='<p>المتاح هنا فقط مستلمو الحدث المخولون، والأرقام التي وافق أصحابها على استخدامها. التغيير يخص الرسالة ولا يعدّل الملف الشخصي.</p><select required><option value="">اختر مستلمًا ورقمًا موثّق الموافقة</option>'+data.rows.map((p,i)=>'<option value="'+i+'">'+E(p.full_name)+' — '+E(p.e164)+'</option>').join('')+'</select><button>إضافة المستلم أو تغيير رقم رسالته</button>';c.querySelector('.wa-actions').after(form);form.onsubmit=e=>{e.preventDefault();const recipient=data.rows[Number(form.querySelector('select').value)];guarded(async()=>{await rpc(recipient.id===j.profile_id?'recipient_phone':'recipient_add',{id,revision:j.revision,profile_id:recipient.id,phone:recipient.e164});d.close();await load();},c.querySelector('[role=status]'));};
    },c.querySelector('[role=status]'));c.querySelector('.wa-actions').append(change);
   }
   if(j.delivered_at||j.status==='failed'){
    const line=document.createElement('p');line.textContent=j.delivered_at?'تم تسليم إشعار واتساب بنجاح إلى '+(j.full_name||'المستلم')+' على الرقم '+j.phone+' بتاريخ '+date(j.delivered_at):'فشل إرسال إشعار واتساب إلى '+(j.full_name||'المستلم')+' على الرقم '+j.phone+' — السبب: '+(j.reason||j.error_code||'غير محدد');c.prepend(line);
   }
   if(j.status==='failed'&&!j.wamid){const retry=document.createElement('button');retry.textContent='إعادة للمراجعة بعد تصحيح سبب الفشل';retry.onclick=()=>guarded(async()=>{await rpc('retry_failed',{id,revision:j.revision});d.close();await load();},c.querySelector('[role=status]'));c.querySelector('.wa-actions').append(retry);}
   if(j.source_id&&['swap','academic_result','academic_notice','booking_pending','booking_result'].includes(j.source_type)){
    const link=document.createElement('a'),url=new URL('/dashboard/control.html',location.origin);url.searchParams.set('tab',j.source_type.startsWith('booking')?'meetings':'academic-actions');url.searchParams.set(j.source_type==='swap'?'swap':j.source_type.startsWith('booking')?'meeting':'action',j.source_id);link.href=url.href;link.textContent='فتح الإجراء الأصلي حسب صلاحيات حسابك';c.append(link);
   }
  }catch(e){d.querySelector('[data-content]').textContent=e.message;}
 }
 async function manual(body){
  body.innerHTML='<form class="wa-form"><label>بحث عن مستلم موافق<input name="search" type="search" placeholder="الاسم أو الرقم"></label><label>المستلم<select name="recipient" required multiple size=5><option value="">ابحث ثم اختر</option></select></label><label>نوع الرسالة<select name="kind"><option value="reminder">تذكير تسجيل إجراء محاضرة — يدوي فقط</option><option value="text">نص حر — خلال ٢٤ ساعة من رسالة واردة</option></select></label><div data-fields></div><button>حفظ للمراجعة قبل الإرسال</button><p>لا يرسل هذا الزر مباشرةً؛ راجع الرسالة من تبويب «بانتظار المراجعة».</p></form>';
  const f=body.querySelector('form');let timer,serial=0;
  f.elements.search.oninput=()=>{clearTimeout(timer);const n=++serial;timer=setTimeout(async()=>{try{const r=await rpc('recipients',{search:f.elements.search.value});if(n!==serial)return;f.elements.recipient.innerHTML='<option value="">اختر المستلم</option>'+r.rows.filter(p=>p.consented_at&&!p.revoked_at).map(p=>'<option value="'+E(p.id)+'">'+E(p.full_name)+' — '+E(p.e164)+'</option>').join('');}catch(e){host.querySelector('[data-status]').textContent=e.message;}},250);};
  const fields=()=>{f.querySelector('[data-fields]').innerHTML=f.elements.kind.value==='text'?'<label>النص<textarea name="text" required maxlength="4096"></textarea></label>':['المقرر','التاريخ','التوقيت','القاعة','الإجراء محل التذكير'].map((l,i)=>'<label>'+l+'<input name="v'+i+'" required maxlength="500"></label>').join('');};f.elements.kind.onchange=fields;fields();
  let ids=new Map();f.onsubmit=e=>{e.preventDefault();guarded(async()=>{for(const selected of f.elements.recipient.selectedOptions){if(!selected.value)continue;if(!ids.has(selected.value))ids.set(selected.value,crypto.randomUUID());await rpc('manual',{id:ids.get(selected.value),profile_id:selected.value,...(f.elements.kind.value==='text'?{text:f.elements.text.value}:{template:'citl_academic_record_reminder_ar_',values:Array.from({length:5},(_,i)=>f.elements['v'+i].value)})});}ids=new Map();view='pending';await load();});};
 }
 root.CITLWhatsApp={mount,load,subscribe,setup:recipientSetup};root.addEventListener('citl-profile-loaded',mount);root.addEventListener('citl-dashboard-ready',()=>{mount();if(new URLSearchParams(location.search).get('tab')==='whatsapp')load();});root.addEventListener('citl-permissions-changed',()=>{mount();if(!permitted()&&host)host.querySelector('[data-body]').replaceChildren();});mount();
 setInterval(()=>{if(refreshLog&&!busy&&!document.hidden&&host&&!host.classList.contains('hidden')&&permitted())root.CITLWA7.readGuard(refreshLog);},30000);
})(window);
