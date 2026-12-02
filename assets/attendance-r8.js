(async function(root){'use strict';
const URL='https://xgqukdbonzukxrpjovmb.supabase.co',KEY='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncXVrZGJvbnp1a3hycGpvdm1iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM4OTg4MDMsImV4cCI6MjA3OTQ3NDgwM30.3-70d7uB-zjVF7Jfr8ZjITT7suYPo3EWsYngO-sFVqM',sb=window.supabase.createClient(URL,KEY,{auth:{storageKey:'sb-main-auth',persistSession:true,autoRefreshToken:true}});window.sb=sb;
const host=document.getElementById('ar8-content'),status=document.getElementById('ar8-status'),tabs=document.getElementById('ar8-tabs');let maps=[],generation=0,active='';
const el=(tag,text,cls)=>{const n=document.createElement(tag);if(text!=null)n.textContent=text;if(cls)n.className=cls;return n;};
const departments=[['transport-logistics','قسم إدارة لوجستيات النقل'],['trade-logistics','قسم إدارة لوجستيات التجارة الدولية'],['supply-chain','قسم إدارة لوجستيات سلاسل الإمداد'],['energy-logistics','قسم إدارة لوجستيات الطاقة والبترول']];
const departmentName=k=>departments.find(x=>x[0]===k)?.[1]||k||'القسم غير محدد';
const departmentOptions=[['','جميع الأقسام'],...departments];
const report=e=>{const message=e?.message||String(e);status.textContent=message;const open=document.querySelector('dialog[open]');if(open){let feedback=open.querySelector('[data-ar8-feedback]');if(!feedback){feedback=el('p',null,'ar8-dialog-feedback');feedback.dataset.ar8Feedback='';feedback.setAttribute('role','status');open.append(feedback);}feedback.textContent=message;}};
let pendingRequests=0;
async function rpc(name,args={}){pendingRequests++;if(document.body.dataset.attendanceMode!=='self'||name==='citl_attendance_my_day')host.classList.add('ar8-loading');host.setAttribute('aria-busy','true');try{await CITLAuth.session();const {data,error}=await sb.rpc(name,args);if(error||data?.ok===false)throw Error(error?.message||data?.error||'تعذر تنفيذ الطلب');return data;}finally{if(--pendingRequests===0){host.classList.remove('ar8-loading');host.setAttribute('aria-busy','false');}}}
root.CITLRequests=root.CITLRequests||{rpc:(_sb,name,args)=>rpc(name,args)};
root.showNotification=(message)=>{status.textContent=message;};root.showConfirmDialog=async message=>confirmRemoval('تأكيد الإجراء',message,'تأكيد');
function button(text,fn,parent){const n=el('button',text);n.type='button';n.onclick=async()=>{if(n.disabled)return;n.disabled=true;n.setAttribute('aria-busy','true');try{await fn(n);}catch(e){report(e);}finally{n.removeAttribute('aria-busy');n.disabled=n.dataset.locked==='true';}};parent?.append(n);return n;}
function clear(){root.CITLAttendanceLive?.clear();generation++;for(const m of maps)m.destroy();maps=[];host.replaceChildren();return generation;}
function panel(title,parent=host){const n=el('section',null,'ar8-panel');if(title)n.append(el('h2',title));parent.append(n);return n;}
function field(form,label,name,type='text',value=''){const l=el('label',label),i=el(type==='textarea'?'textarea':'input');i.name=name;if(type!=='textarea')i.type=type;i.value=value;l.append(i);form.append(l);return i;}
function select(form,label,name,options,value=''){const l=el('label',label),s=el('select');s.name=name;for(const [v,t]of options)s.add(new Option(t,v));s.value=value;if(s.selectedIndex<0&&s.options.length)s.selectedIndex=0;l.append(s);form.append(l);return s;}
function dialog(title){const d=el('dialog');d.dir='rtl';const header=el('header',null,'ar8-dialog-header');header.append(el('h2',title));button('إغلاق',()=>d.close(),header);d.append(header);document.body.append(d);d.addEventListener('close',()=>d.remove(),{once:true});d.showModal();return d;}
function requestReason(title,description){return new Promise(resolve=>{const d=dialog(title);d.classList.add('ar8-confirm-dialog');d.append(el('p',description,'ar8-muted'));const reason=field(d,'سبب الإجراء','reason','textarea');reason.required=true;reason.minLength=3;d.addEventListener('close',()=>resolve(null),{once:true});button('تأكيد الإجراء',()=>{if(!reason.reportValidity()||reason.value.trim().length<3)return;resolve(reason.value.trim());d.close();},d);});}
function confirmRemoval(title,description,label='تأكيد الحذف'){return new Promise(resolve=>{const d=dialog(title);d.classList.add('ar8-confirm-dialog');d.append(el('p',description));d.addEventListener('close',()=>resolve(false),{once:true});button(label,()=>{resolve(true);d.close();},d);});}
function table(parent,headers){const wrap=el('div',null,'ar8-table-wrap'),t=el('table',null,'ar8-table'),head=el('tr'),body=el('tbody');headers.forEach(h=>head.append(el('th',h)));const thead=el('thead');thead.append(head);t.append(thead,body);wrap.append(t);parent.append(wrap);return body;}
function labelRow(row){const headers=row.closest('table')?.querySelectorAll('th')||[];[...row.children].forEach((c,i)=>c.dataset.label=headers[i]?.textContent||'');}
function cell(row,value){const n=el('td',value);const headers=row.closest('table')?.querySelectorAll('th');if(headers?.[row.children.length])n.dataset.label=headers[row.children.length].textContent;row.append(n);return n;}
const proofLabel=methods=>(methods||[]).map(m=>m==='gps'?'الموقع (GPS)':m==='qr'?'رمز القاعة (QR)':m).join(' + ')||'تسجيل إداري';
function date(v){return v?new Date(v).toLocaleString('ar-EG'):'—';}
function showMap(s){if(!s.building)throw Error('لم تعتمد الإدارة مبنى هذه القاعة بعد');const d=dialog('نطاق '+s.building.name);d.append(el('p','النطاق المظلل هو مبنى محاضرتك في '+s.room+'؛ GPS يتحقق من المبنى وليس من داخل القاعة.','ar8-muted'));const div=el('div',null,'ar8-map');d.append(div);const m=CITLAttendanceMap.mount(div,{boundary:s.building.boundary});d.addEventListener('close',()=>m.destroy(),{once:true});return m;}
async function self(){const turn=clear();status.textContent='جارٍ تحميل محاضرات اليوم…';const data=await rpc('citl_attendance_my_day');if(turn!==generation)return;
 root.CITLAttendanceShell?.eligible(data.eligible===true);
 if(!data.eligible){status.textContent='هذه الخدمة للمنتدبين المكلفين رسميًا في الترم الحالي فقط.';return;}status.textContent='محاضرات اليوم · '+data.date;
 const toolbar=el('div',null,'ar8-self-toolbar');toolbar.append(el('p','اختر محاضرتك الجارية وسجّل حضورك من داخل المبنى. مسح QR المطبوع متاح بالكاميرا مباشرة.','ar8-muted'));button('تحديث المحاضرات',self,toolbar);host.append(toolbar);
 const nowParts=new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date()),now=Object.fromEntries(nowParts.map(x=>[x.type,x.value])),today=now.year+'-'+now.month+'-'+now.day,clock=now.hour+':'+now.minute+':'+now.second;
 const phase=s=>data.date!==today?'other':(s.within_window&&s.action!=='cancel'&&s.scan?.status!=='present'&&s.scan?.status!=='rejected')?'current':clock<s.start?'upcoming':clock>=s.end?'ended':'current';
 if(!document.getElementById('ar8-spotlight-style')){
  const st=document.createElement('style');st.id='ar8-spotlight-style';
  st.textContent=`
   .ar8-checkin-spotlight{position:relative;border:2px solid #F3A628!important;box-shadow:0 12px 32px -8px rgba(42,52,117,.22),0 0 0 4px rgba(243,166,40,.16)!important;background:linear-gradient(180deg,#fffdf7 0%,#ffffff 100%)!important;transition:box-shadow .35s ease,border-color .35s ease;}
   .ar8-checkin-guide-banner{display:inline-flex;align-items:center;gap:8px;margin:8px 0 4px;padding:6px 14px;border-radius:999px;background:rgba(42,52,117,.08);color:#2A3475;font-size:.82rem;font-weight:800;}
   .ar8-checkin-pulse{position:relative;overflow:hidden;background:linear-gradient(135deg,#2A3475 0%,#1d2559 100%)!important;color:#fff!important;border:2px solid #F3A628!important;font-weight:900!important;animation:ar8PulseRing 1.9s infinite ease-in-out;}
   .ar8-checkin-pulse::after{content:'';position:absolute;top:0;left:-120%;width:70%;height:100%;background:linear-gradient(90deg,transparent,rgba(243,166,40,.38),transparent);animation:ar8Shimmer 2.4s infinite;}
   @keyframes ar8PulseRing{0%{box-shadow:0 0 0 0 rgba(243,166,40,.65),0 6px 18px rgba(42,52,117,.28);transform:scale(1);}50%{box-shadow:0 0 0 11px rgba(243,166,40,0),0 10px 24px rgba(42,52,117,.35);transform:scale(1.02);}100%{box-shadow:0 0 0 0 rgba(243,166,40,0),0 6px 18px rgba(42,52,117,.28);transform:scale(1);}}
   @keyframes ar8Shimmer{0%{left:-120%;}65%,100%{left:140%;}}
  `;
  document.head.append(st);
 }
 let focusTarget=null;
 const current=el('div',null,'ar8-current-list'),rest=el('div',null,'ar8-today-list');host.append(el('h3','المحاضرة الجارية','ar8-lecture-group'),current,el('h3','باقي محاضرات اليوم','ar8-lecture-group'),rest);
 const sessions=[...data.sessions].sort((a,b)=>(phase(a)==='upcoming'?0:1)-(phase(b)==='upcoming'?0:1)||a.start.localeCompare(b.start));
 if(!sessions.some(s=>phase(s)==='current'))panel('لا توجد محاضرة جارية الآن',current);
 if(!sessions.some(s=>phase(s)!=='current'))panel('لا توجد محاضرات أخرى اليوم',rest);
 for(const s of sessions){const timing=phase(s),p=panel(s.course_name,timing==='current'?current:rest);p.classList.add('ar8-lecture');p.dataset.session=s.id;p.dataset.phase=timing;if(timing==='current')p.classList.add('ar8-current');p.append(el('p',s.instructor),el('p',departmentName(s.department),'ar8-muted'));const meta=el('div',null,'ar8-lecture-meta');meta.append(el('span',s.room+' · '+s.start.slice(0,5)+' – '+s.end.slice(0,5),'ar8-chip'),el('span',timing==='current'?'جارية الآن':timing==='upcoming'?'لم يبدأ موعدها بعد':timing==='ended'?'انتهى موعدها':'حدّث محاضرات اليوم','ar8-chip'));p.append(meta);
 const attendanceState=el('span',s.action==='cancel'?'المحاضرة ملغاة':s.scan?.status==='rejected'?'الحضور ملغى إداريًا':s.scan?'تم الحضور':s.action==='move_room'?'نُقلت القاعة':s.action==='replace'||s.action==='replace_and_move'?'إحلال محاضر':'لم يسجل حضور','ar8-chip '+(s.scan?.status==='present'?'ar8-success':'ar8-warning'));p.append(attendanceState);
 if(s.scan){const evidence=el('div',null,'ar8-scan-details');for(const [label,value]of [['وقت الحضور',date(s.scan.scanned_at)],['قاعة الحضور',s.scan.room_name||s.room],['وسيلة التسجيل',proofLabel(s.scan.methods)]]){const item=el('div');item.append(el('small',label),el('strong',value));evidence.append(item);}p.append(evidence,el('p',s.scan.inside_campus===true?'الشبكة: داخل شبكة الكلية':s.scan.inside_campus===false?'الشبكة: خارج شبكة الكلية':'الشبكة: غير معروفة','ar8-muted'));if(s.scan.reason)p.append(el('p',s.scan.reason));}
 if(s.scan?.status==='present'||s.scan?.status==='rejected'||s.action==='cancel'||timing!=='current')continue;
 p.classList.add('ar8-checkin-spotlight');
 p.append(el('div','📍 محاضرتك الجارية الآن — اضغط الزر المضيء أدناه لتسجيل حضورك','ar8-checkin-guide-banner'));
 const a=el('div',null,'ar8-actions');p.append(a);if(!s.building)p.append(el('p','الحضور بالموقع غير متاح حتى اعتماد المبنى؛ يمكنك مسح رمز القاعة.','ar8-muted'));
 const feedback=el('p','اضغط لفحص الموقع وتسجيل حضور هذه المحاضرة بعد التحقق.','ar8-location-feedback');feedback.setAttribute('role','status');feedback.setAttribute('aria-live','polite');
 const locationGuide=root.CITLAttendanceLocation({host:p,el,button,dialog,actions:false,inline:true,onStatus:(text,state)=>{if(p.isConnected){feedback.textContent=text;feedback.dataset.state=state;}}});
 const canAct=!!s.building&&s.within_window&&timing==='current';
 if(canAct)locationGuide.prewarm?.();
 const check=button('فحص الموقع للحضور',async()=>{
  try{
   const g=await locationGuide.measure({maxAccuracy:Math.max(35,Number(s.building.max_accuracy_m)||50),maxAge:Math.max(25,Number(s.building.max_age_seconds)||30),
    accept:raw=>rpc('citl_attendance_location_check138',{p_session:s.id,p_measurement:{latitude:raw.coords.latitude,longitude:raw.coords.longitude,accuracy:raw.coords.accuracy,timestamp:raw.timestamp}})});
   if(!p.isConnected||document.hidden)return;
   locationGuide.status('تم التحقق من الموقع؛ جارٍ تسجيل الحضور…','checking');
   const result=await rpc('citl_attendance_gps',{p_session:s.id,p_measurement:g});
   if(!p.isConnected)return;
   locationGuide.status(result.already_saved?'حضور هذه المحاضرة مسجل بالفعل.':'تم تسجيل الحضور بنجاح.','saved');
   check.textContent='تم الحضور';check.disabled=true;check.dataset.locked='true';check.classList.remove('ar8-checkin-pulse');p.classList.remove('ar8-checkin-spotlight');p.dataset.attended='true';camera.hidden=true;attendanceState.textContent='تم الحضور';attendanceState.className='ar8-chip ar8-success';
   p.append(el('p',(result.already_saved?'تم التحقق بالموقع؛ الحضور مسجل سابقًا.':'وسيلة التسجيل: الموقع')+(result.scan?.scanned_at?' · وقت التسجيل: '+date(result.scan.scanned_at):''),'ar8-scan-details'));
  }catch(e){if(p.isConnected)locationGuide.status(e.message,'warning');}
 },a);check.disabled=!canAct;check.dataset.locked=String(!canAct);if(canAct)check.classList.add('ar8-checkin-pulse');a.append(feedback);
 const camera=button('مسح رمز القاعة بالكاميرا',()=>root.CITLAttendanceScanner.open({dialog,el,button}),a);camera.classList.add('ar8-camera-choice');if(!canAct)camera.classList.add('ar8-checkin-pulse');
 if(!focusTarget)focusTarget={card:p,btn:canAct?check:camera};
 if(!s.within_window)p.append(el('p','التسجيل متاح فقط خلال نافذة الحضور المعتمدة.','ar8-muted'));
 }
 if(focusTarget){
  setTimeout(()=>{
   if(!focusTarget.card.isConnected)return;
   focusTarget.card.scrollIntoView({behavior:'smooth',block:'center'});
   focusTarget.btn.focus({preventScroll:true});
  },220);
 }
 const h=panel('سجل حضوري — أحدث 100 واقعة');h.classList.add('ar8-self-history');if(!(data.history||[]).length){h.append(el('p','لا توجد سجلات حضور سابقة.','ar8-muted'));return;}const body=table(h,['المحاضرة','اليوم','القاعة','وقت الحضور','وسيلة الحضور','الحالة']);for(const x of data.history||[]){const tr=el('tr');[x.historical_context?.course_name||'—',x.lecture_date,x.room_name,date(x.scanned_at),proofLabel(x.methods),x.status==='present'?'حاضر':'ملغى إداريًا'].forEach(v=>cell(tr,v));body.append(tr);labelRow(tr);}
}
async function buildings(){clear();const data=await rpc('citl_attendance_building_admin',{p_action:'list'});status.textContent='إدارة المباني ونطاق الحضور.';
 const section=panel('المباني والمناطق المعتمدة'),form=el('form'),fields=el('div',null,'ar8-fields');section.append(form);form.append(fields);
 const choose=select(fields,'المبنى','id',[['','إضافة مبنى جديد'],...data.buildings.filter(b=>!b.archived_at).map(b=>[b.id,b.name+(b.active?'':' — موقوف')])]);
 const name=field(fields,'اسم المبنى','name'),description=field(fields,'الوصف','description');name.required=true;
 const policy=el('details',null,'ar8-policy');policy.append(el('summary','سياسة التحقق من الموقع'));form.append(policy);const policyFields=el('div',null,'ar8-fields');policy.append(policyFields);const accuracy=select(policyFields,'دقة القياس المطلوبة','max_accuracy_m',[['35','حتى 35 مترًا (مباني مفتوحة)'],['50','حتى 50 مترًا (الموصى به للقاعات)'],['65','حتى 65 مترًا (قاعات خرسانية مغلقة)']],'50'),age=select(policyFields,'حداثة القياس','max_age_seconds',[['25','25 ثانية'],['35','35 ثانية'],['45','45 ثانية']],'35'),margin=select(policyFields,'هامش احترازي للقياس','margin_m',[['10','10 أمتار حول المبنى (الموصى به)'],['15','15 مترًا حول المبنى'],['20','20 مترًا حول المبنى']],'10');const retain=(input,value,fallback)=>{const v=String(value??fallback);if(![...input.options].some(o=>o.value===v))input.add(new Option('السياسة المحفوظة: '+v,v));input.value=v;};
 const activation=select(fields,'حالة المبنى','active',[['false','غير متاح لـGPS'],['true','متاح لـGPS']]);
 form.append(el('p','بعد تثبيت 138: يُسمح حتى 5 أمتار حول الحدود مع احتساب عدم دقة القياس والهامش؛ ظهور النقطة وحده لا يثبت الأهلية. سبب النسخة الحالية يظهر عند التعديل؛ الحفظ ينشئ نسخة جديدة ولا يمحو السبب أو أدلة الحضور السابقة. حدد السياسة بعد تجربة ميدانية. حفظها أو تعديلها ينشئ نسخة جديدة؛ أدلة الحضور القديمة تحتفظ بالنسخة الأصلية.','ar8-muted'));
 const searchbar=el('div',null,'ar8-actions'),search=el('input');search.placeholder='اسم مكان عام أو latitude, longitude';searchbar.append(search);form.append(searchbar,el('p','البحث العام يرسل اسم المكان إلى مزود الخرائط؛ لا تكتب بيانات أشخاص. يمكنك تحديد المكان بالإحداثيات دون بحث خارجي.','ar8-muted'));
 const div=el('div',null,'ar8-map');form.append(div);const count=el('p',null,'ar8-muted');form.append(count);const map=CITLAttendanceMap.mount(div,{editable:true,onChange:p=>{queueMicrotask(()=>{boundaryConfirmed=false;roomSection.hidden=true;});count.textContent=p.length+' نقطة — اضغط لإضافة نقطة، اسحب النقاط لتعديلها، واضغط على النقطة لإظهار زر حذفها.';}});maps.push(map);
 button('البحث والانتقال',async()=>{const coords=search.value.split(',').map(Number);if(coords.length===2&&coords.every(Number.isFinite)&&Math.abs(coords[0])<=75&&Math.abs(coords[1])<=180){map.locate(...coords);return;}const found=data.buildings.find(b=>b.name.includes(search.value.trim())&&search.value.trim());if(found)map.set(found.settings.boundary);else {const results=await CITLAttendanceMap.search(search.value);const d=dialog('نتائج البحث عن المكان');if(!results.length)d.append(el('p','لا توجد نتائج؛ جرّب اسمًا آخر أو أدخل الإحداثيات'));for(const result of results)button(result.name,()=>{map.locate(result.lat,result.lng);d.close();},d);}},searchbar);
 const buildingLocation=root.CITLAttendanceLocation({host:form,el,button,dialog,purpose:'building',actions:false});
 button('موقعي الحالي لتحديد المبنى',async()=>{const g=await buildingLocation.measure();map.locate(g.latitude,g.longitude);},searchbar);button('تراجع عن آخر نقطة',()=>map.undo(),searchbar);button('مسح الرسم فقط',async()=>{if(await root.showConfirmDialog('مسح الرسم غير المحفوظ؟'))map.set([]);},searchbar);
 let boundaryConfirmed=false;const roomSection=el('section',null,'ar8-room-step'),roomHost=el('div',null,'ar8-list');roomSection.hidden=true;roomSection.append(el('h3','القاعات التابعة للمبنى'),roomHost);form.append(roomSection);button('تأكيد تظليل المبنى واختيار القاعات',()=>{if(map.get().length<3)throw Error('ارسم حدود المبنى أولًا');boundaryConfirmed=true;roomSection.hidden=false;status.textContent='تم تأكيد الرسم مبدئيًا؛ اختر القاعات ثم احفظ للتحقق النهائي من الحدود.';},form);function drawRooms(building){roomHost.replaceChildren();const assigned=new Set(data.buildings.filter(b=>!b.archived_at&&b.id!==building?.id).flatMap(b=>b.rooms||[]));const available=data.rooms.filter(room=>!assigned.has(room));for(const room of available){const l=el('label'),c=el('input');c.type='checkbox';c.value=room;c.checked=!!building?.rooms?.includes(room);l.append(c,document.createTextNode(room));roomHost.append(l);}if(!available.length)roomHost.append(el('p','كل القاعات مرتبطة بمبانٍ أخرى. لتغيير الربط، افصل القاعة من المبنى الحالي أولًا.','ar8-muted'));}drawRooms(null);
 const reason=field(form,'سبب الإنشاء أو التعديل','reason','textarea');reason.required=true;reason.minLength=3;let chosen=null;
 choose.onchange=()=>{chosen=data.buildings.find(b=>b.id===choose.value);name.value=chosen?.name||'';description.value=chosen?.description||'';retain(accuracy,chosen?.settings?.max_accuracy_m,50);retain(age,chosen?.settings?.max_age_seconds,35);retain(margin,chosen?.settings?.margin_m,10);activation.value=String(chosen?.active||false);map.set(chosen?.settings?.boundary||[]);drawRooms(chosen);reason.value=chosen?.settings?.reason||'';boundaryConfirmed=false;roomSection.hidden=true;};
 const actions=el('div',null,'ar8-actions');form.append(actions);button('معاينة وحفظ نسخة الحدود',async()=>{if(!form.reportValidity())return;if(!boundaryConfirmed)throw Error('أكد تظليل المبنى ثم اختر القاعات قبل الحفظ');const points=map.get(),rooms=[...roomHost.querySelectorAll('input:checked')].map(x=>x.value);if(points.length<3)throw Error('ارسم ثلاث نقاط على الأقل');if(!await root.showConfirmDialog('حفظ '+name.value+' وربط '+rooms.length+' قاعة؟ الحالة: '+(activation.value==='true'?'GPS متاح':'GPS متوقف')+'، ولن تتغير روابط QR.'))return;
 await rpc('citl_attendance_building_admin',{p_action:'save',p_payload:{id:chosen?.id,revision:chosen?.revision,name:name.value,description:description.value,boundary:points,rooms,max_accuracy_m:Number(accuracy.value),max_age_seconds:Number(age.value),margin_m:Number(margin.value),active:activation.value==='true',reason:reason.value}});await buildings();status.textContent='تم حفظ نسخة الحدود وربط القاعات.';},actions);form.onsubmit=e=>e.preventDefault();
 const b=table(section,['المبنى','القاعات','الحالة','تعديل','إزالة']);for(const x of data.buildings.filter(b=>!b.archived_at)){const tr=el('tr');tr.className='ar8-building-row';const title=cell(tr,'');title.append(el('strong',x.name),el('small',x.rooms.length+' قاعة مرتبطة','ar8-cell-note'));const roomCell=cell(tr,'');roomCell.classList.add('ar8-room-chips');for(const room of x.rooms)roomCell.append(el('span',room,'ar8-chip'));if(!x.rooms.length)roomCell.append(el('span','لا توجد قاعات مرتبطة','ar8-muted'));cell(tr,'').append(el('span',x.active?'متاح للحضور بالموقع':'موقوف','ar8-chip '+(x.active?'ar8-success':'ar8-warning')));button('فتح وتعديل',()=>{choose.value=x.id;choose.onchange();section.scrollIntoView({behavior:'smooth'});},cell(tr,''));button('إزالة المبنى',async()=>{if(!await confirmRemoval('إزالة المبنى — '+x.name,'إيقاف المبنى وفصل قاعاته من خدمة الموقع دون حذف أي حضور سابق؟'))return;await rpc('citl_attendance_building_admin',{p_action:'archive',p_payload:{id:x.id,revision:x.revision}});await buildings();status.textContent='تمت إزالة المبنى من التشغيل مع حفظ تاريخه وأدلة الحضور.';},cell(tr,''));b.append(tr);labelRow(tr);}
}
let visitorDepartment='',visitorTerm='',visitorState='current';
async function visitors(){
 const turn=clear(),data=await rpc('citl_secure_api',{p_action:'management.snapshot'});if(turn!==generation)return;
 const p=panel('تكليف المنتدبين حسب الترم');p.classList.add('ar8-visitors');
 const form=el('form');form.id='am-visitor-form';form.className='ar8-fields';form.onsubmit=e=>e.preventDefault();p.append(form);
 const terms=data.terms.filter(t=>t.is_active&&!t.schedule_deleted_at);
 const term=select(form,'الترم الحالي','term_id',terms.map(t=>[t.id,t.name]),terms.some(t=>t.id===visitorTerm)?visitorTerm:terms[0]?.id);term.id='am-visitor-term';
 if(!term.value){p.append(el('p','لا يوجد فصل دراسي نشط؛ لا يمكن إضافة تكليف جديد.'));return;}
 const department=select(form,'القسم','department',departmentOptions,visitorDepartment);department.id='ar8-visitor-department';
 const search=field(form,'البحث عن منتدب','visitor_search','search');
 const state=select(form,'حالة التكليف','visitor_state',[['current','التكليفات الحالية'],['active','النشطة فقط'],['paused','الموقوفة فقط'],['removed','التكليفات المزالة']],visitorState);
 const rows=el('div');p.append(rows);root.amLoadData=visitors;root.CITLAttendanceBulkMount?.();let drawVersion=0;
 async function draw(){
  const version=++drawVersion;visitorDepartment=department.value;visitorTerm=term.value;visitorState=state.value;
  const preview=await rpc('citl_visitors_bulk',{p_action:'preview',p_payload:{term_id:term.value}});if(version!==drawVersion||turn!==generation)return;
  rows.replaceChildren();
  const visible=data.term_visitors.filter(v=>v.term_id===term.value&&(!department.value||v.department_key===department.value)&&v.full_name.toLocaleLowerCase().includes(search.value.trim().toLocaleLowerCase())&&(state.value==='removed'?!!v.removed_at:!v.removed_at&&(state.value==='current'||(state.value==='active'?v.is_active:!v.is_active))));
  const selectable=visible,selected=new Set(),toolbar=el('div',null,'ar8-actions ar8-visitor-actions'),count=el('span','المحدد: 0','ar8-selection-count');
  rows.append(el('p',visible.length+' تكليف · '+departmentName(department.value||'جميع الأقسام'),'ar8-muted'),toolbar);
  const all=el('input');all.type='checkbox';all.setAttribute('aria-label','تحديد جميع التكليفات الظاهرة');const allLabel=el('label',null,'ar8-check-label');allLabel.append(all,document.createTextNode('تحديد الجميع'));toolbar.append(allLabel,count);
  const boxes=[];const update=()=>{count.textContent='المحدد: '+selected.size;all.checked=selectable.length>0&&selected.size===selectable.length;all.indeterminate=selected.size>0&&!all.checked;};
  all.onchange=()=>{selected.clear();if(all.checked)selectable.forEach(v=>selected.add(v.id));boxes.forEach(c=>c.checked=selected.has(c.value));update();};
  async function batch(action,items){
   if(!items.length)throw Error('لا توجد تكليفات مناسبة للإجراء؛ حدد الأسماء أولًا.');
   if(items.length>100)throw Error('الحد الأقصى 100 تكليف في الدفعة. صفِّ القسم أو اختر حتى 100 اسم ثم كرر للباقي.');
   if(action==='remove_visitors'){await deleteAssignments(items);return;}
   const label=action==='pause_visitors'?'إيقاف':'إزالة',d=dialog(label+' التكليفات المحددة');d.classList.add('ar8-confirm-dialog');
   d.append(el('p',label+' '+items.length+' تكليف · '+term.selectedOptions[0].textContent+' · '+departmentName(department.value||'جميع الأقسام')));
   d.append(el('p','سيُوقف الحضور بهذه التكليفات فقط. لا تُحذف الحسابات أو سجلات الحضور السابقة.','ar8-muted'));
   const names=el('details');names.append(el('summary','مراجعة الأسماء ('+items.length+')'));items.forEach(v=>names.append(el('p',v.full_name)));d.append(names);
   const reason=action==='remove_visitors'?null:field(d,'سبب الإجراء','reason','textarea');if(reason){reason.minLength=3;reason.required=true;}
   let saving=false;d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
   button('تأكيد '+label,async()=>{
    if(reason&&(!reason.reportValidity()||reason.value.trim().length<3))throw Error('اكتب سببًا واضحًا لا يقل عن 3 أحرف.');
    saving=true;d.querySelectorAll('button,textarea').forEach(n=>n.disabled=true);
    try{const result=await rpc('citl_attendance_records',{p_action:action,p_payload:{term_id:term.value,...(reason?{reason:reason.value.trim()}:{}),items:items.map(v=>({visitor_id:v.id,updated_at:v.updated_at}))}});
     if(result.ok!==true||result.count!==items.length)throw Error('لم يؤكد الخادم اكتمال الدفعة؛ حدّث القائمة قبل إعادة المحاولة.');
     d.close();await visitors();status.textContent='تم '+label+' '+result.count+' تكليف بنجاح؛ التاريخ محفوظ.';
    }finally{saving=false;if(d.isConnected)d.querySelectorAll('button,textarea').forEach(n=>n.disabled=false);}
   },d);
  }

  async function deleteAssignments(items){
   if(!items.length||items.length>100)throw Error('اختر من 1 إلى 100 تكليف.');
   const payload={term_id:term.value,items:items.map(v=>({visitor_id:v.id,updated_at:v.updated_at}))};
   const preview=await rpc('citl_attendance_records',{p_action:'visitor_delete_preview',p_payload:payload});
   if(preview.ok!==true||preview.count!==items.length||!preview.review_token||!Number.isInteger(preview.attendance_count)||preview.attendance_count<0)throw Error('لم تكتمل معاينة الحذف؛ حدّث البيانات.');
   async function execute(policy){const result=await rpc('citl_attendance_records',{p_action:'delete_visitors',p_payload:{...payload,review_token:preview.review_token,attendance_policy:policy}});if(result.ok!==true||result.count!==items.length)throw Error('لم يؤكد الخادم الحذف؛ حدّث القائمة قبل المحاولة مجددًا.');await visitors();status.textContent='تم حذف '+result.count+' تكليف'+(result.deleted_attendance?' و'+result.deleted_attendance+' سجل حضور.':'؛ سجلات الحضور محفوظة.');}
   if(preview.attendance_count===0){await execute('keep');return;}
   const d=dialog('حذف التكليفات وسجلات الحضور');d.classList.add('ar8-confirm-dialog');
   d.append(el('p',items.length+' تكليف · '+term.selectedOptions[0].textContent,'ar8-report-scope'));
   d.append(el('p','يوجد '+preview.attendance_count+' سجل حضور مرتبط بالأسماء المحددة في هذا الترم.'));
   const names=el('details');names.append(el('summary','الأسماء المحددة'));items.forEach(v=>names.append(el('p',v.full_name)));d.append(names);
   d.append(el('p','حذف الحضور نهائي ولا يمكن التراجع عنه من الواجهة. تظل حسابات الأعضاء مستقلة عن حذف التكليف.','ar8-delete-warning'));
   let saving=false;d.addEventListener('cancel',e=>{if(saving)e.preventDefault();});
   for(const [policy,label]of [['keep','حذف التكليفات مع إبقاء الحضور'],['delete','حذف التكليفات والحضور نهائيًا']]){const b=button(label,async()=>{if(saving)return;saving=true;d.querySelectorAll('button').forEach(n=>n.disabled=true);try{await execute(policy);d.close();}finally{saving=false;if(d.isConnected)d.querySelectorAll('button').forEach(n=>n.disabled=false);}},d);if(policy==='delete')b.classList.add('ar8-danger');}
  }
  button('إيقاف المحدد',()=>batch('pause_visitors',selectable.filter(v=>selected.has(v.id)&&v.is_active)),toolbar);
  button('حذف المحدد',()=>batch('remove_visitors',selectable.filter(v=>selected.has(v.id))),toolbar);
  const more=el('details',null,'ar8-batch-all');more.append(el('summary','إجراءات الجميع في الفلتر الحالي'));const moreActions=el('div',null,'ar8-actions');more.append(moreActions);rows.append(more);
  button('إيقاف الجميع',()=>batch('pause_visitors',selectable.filter(v=>v.is_active)),moreActions);
  button('حذف الجميع',()=>batch('remove_visitors',selectable),moreActions);
  const body=table(rows,['تحديد','المحاضر','القسم','حالة التكليف','الإجراءات']);
  for(const v of visible){
   const tr=el('tr');tr.dataset.visitor=v.id;const c=el('input');c.type='checkbox';c.value=v.id;c.disabled=false;c.setAttribute('aria-label','تحديد '+v.full_name);boxes.push(c);c.onchange=()=>{if(c.checked)selected.add(v.id);else selected.delete(v.id);update();};cell(tr,'').append(c);
   cell(tr,v.full_name);cell(tr,departmentName(v.department_key));cell(tr,'').append(el('span',v.removed_at?'مزال من التكليف':v.is_active?'نشط':'موقوف','ar8-chip '+(v.is_active&&!v.removed_at?'ar8-success':'ar8-warning')));
   const a=cell(tr,''),actions=v.removed_at?[['restore_visitor','إعادة التفعيل'],['remove_visitor','حذف التكليف']]:v.is_active?[['pause_visitor','إيقاف'],['remove_visitor','حذف التكليف']]:[['restore_visitor','إعادة التفعيل'],['remove_visitor','حذف التكليف']];
   for(const [action,label]of actions)button(label,async()=>{let reason;if(action==='remove_visitor'){await deleteAssignments([v]);return;}else{reason=await requestReason(label+' — '+v.full_name,'السجل التاريخي لن يُحذف.');if(!reason)return;}await rpc('citl_attendance_records',{p_action:action,p_payload:{term_id:term.value,visitor_id:v.id,updated_at:v.updated_at,...(reason?{reason}:{})}});await visitors();status.textContent='تم '+label+' بنجاح.';},a);
   body.append(tr);labelRow(tr);
  }
  if(!visible.length)rows.append(el('p','لا توجد تكليفات تطابق الفلاتر.','ar8-muted'));
  const add=el('details',null,'ar8-policy ar8-individual');add.append(el('summary','تعيين فردي من الحسابات المعتمدة'));rows.append(add);
  const s=select(add,'المحاضر','faculty',[['','اختر المحاضر'],...preview.rows.filter(r=>r.eligible&&(!department.value||r.department===department.value)).map(r=>[r.key,r.full_name])]);
  button('حفظ التعيين',async()=>{const r=preview.rows.find(x=>x.key===s.value);if(!r)throw Error('اختر محاضرًا مؤهلًا');await rpc('citl_visitors_bulk',{p_action:'apply',p_payload:{term_id:term.value,revision:preview.revision,keys:[r.key]}});await visitors();status.textContent='تم التعيين بنجاح.';},add);
  const unavailable=preview.rows.filter(r=>!r.eligible&&(!department.value||!r.department||r.department===department.value));
  if(unavailable.length){const needs=el('details',null,'ar8-policy ar8-unregistered');needs.append(el('summary','أسماء تحتاج تسجيلًا أو تصحيح الربط ('+unavailable.length+')'));rows.append(needs);needs.append(el('p','هذه الأسماء غير متاحة للتكليف حتى اعتماد الحساب وربطه.','ar8-muted'));const body=table(needs,['الاسم بالجدول','سبب عدم الإتاحة']);for(const row of unavailable){const tr=el('tr');cell(tr,row.full_name);cell(tr,row.reason);body.append(tr);labelRow(tr);}}
 }
 department.onchange=()=>draw().catch(report);term.onchange=()=>draw().catch(report);state.onchange=()=>draw().catch(report);search.oninput=()=>draw().catch(report);await draw();status.textContent='الحضور متاح للمكلفين عبر مسح رمز القاعة أو الموقع وفق السياسة المعتمدة.';
}
async function overview(){clear();const p=panel('متابعة الحضور حسب القسم واليوم'),filters=el('div',null,'ar8-fields');p.append(filters);const management=await rpc('citl_attendance_manual',{p_action:'snapshot'});const term=select(filters,'الترم','term_id',management.terms.map(t=>[t.id,t.name+(t.is_active?' — الحالي':'')]));const department=select(filters,'القسم','department',departmentOptions),day=field(filters,'اليوم','date','date',new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo'}).format(new Date())),g=el('div',null,'ar8-grid ar8-metrics');p.append(g);
 async function draw(){const d=await rpc('citl_attendance_records',{p_action:'summary',p_payload:{term_id:term.value,department:department.value,date:day.value}});g.replaceChildren();for(const [k,t]of [['recorded','وقائع الحضور'],['present','الحضور المحتسب'],['cancelled','الحضور الملغى'],['archived','سجلات مؤرشفة'],['gps','بالموقع'],['qr','برمز القاعة']]){const c=el('div',null,'ar8-stat');c.append(el('span',t),el('strong',String(d[k]??0),'ar8-metric'));g.append(c);}status.textContent='نتائج '+day.value+' · '+departmentName(department.value||'جميع الأقسام');}
 button('عرض المتابعة',draw,filters);await draw();}
async function records(){clear();const p=panel('سجل الحضور والتصحيحات'),filters=el('div',null,'ar8-fields');p.classList.add('ar8-records');p.append(filters);select(filters,'القسم','department',departmentOptions);field(filters,'بحث بالاسم / المادة / المبنى','query');field(filters,'من','from','date');field(filters,'إلى','to','date');const management=await rpc('citl_attendance_manual',{p_action:'snapshot'});select(filters,'الترم','term_id',management.terms.sort((a,b)=>Number(b.is_active)-Number(a.is_active)||b.starts_on.localeCompare(a.starts_on)).map(t=>[t.id,t.name+(t.is_active?' — الحالي':' — سابق')]),management.terms.find(t=>t.is_active&&!t.schedule_deleted_at)?.id||'');select(filters,'الحالة','status',[['','الكل'],['present','حاضر'],['rejected','ملغى إداريًا']]);select(filters,'الطريقة','method',[['','الكل'],['qr','QR'],['gps','GPS']]);select(filters,'شبكة الكلية','network',[['','الكل'],['true','داخل الشبكة'],['false','خارج الشبكة']]);select(filters,'الأرشيف','archived',[['false','السجلات الظاهرة'],['true','المؤرشفة']]);let offset=0,selected=new Map();const actions=el('div',null,'ar8-actions'),content=el('div');p.append(actions,content);
 async function load(){const payload=Object.fromEntries([...filters.querySelectorAll('input,select')].filter(i=>i.value!=='').map(i=>[i.name,['network','archived'].includes(i.name)?i.value==='true':i.value]));payload.offset=offset;const data=await rpc('citl_attendance_records',{p_action:'list',p_payload:payload});content.replaceChildren();content.append(el('p',departmentName(payload.department||'جميع الأقسام')+' · '+(payload.from||'بداية السجل')+' إلى '+(payload.to||'أحدث سجل'),'ar8-report-scope'));content.append(el('p','عدد النتائج: '+data.total+' · المعروض '+data.rows.length+' بدءًا من '+(offset+1),'ar8-muted'));const selection=el('div',null,'ar8-actions');content.append(selection);const count=el('span','المحدد: '+selected.size);selection.append(count);button('تحديد الصفحة الحالية',()=>{data.rows.forEach(r=>selected.set(r.id,r.revision));load().catch(report);},selection);button('إلغاء التحديد',()=>{selected.clear();load().catch(report);},selection);button('أرشفة المحدد',async()=>{if(!selected.size)throw Error('حدد سجلات أولًا');if(selected.size>100)throw Error('حدد حتى 100 سجل في الدفعة الواحدة');const reason=await requestReason('أرشفة '+selected.size+' سجلًا','تظل الأدلة والتوقيت محفوظة ويمكن الاستعادة.');if(!reason)return;if(!await root.showConfirmDialog('تأكيد أرشفة '+selected.size+' سجلًا محددًا فقط؟'))return;const result=await rpc('citl_attendance_records',{p_action:'archive_batch',p_payload:{reason,items:[...selected].map(([id,revision])=>({id,revision}))}});selected.clear();await load();status.textContent='تمت أرشفة '+result.count+' سجلًا.';},selection);const body=table(content,['تحديد','المنتدب / المقرر','القسم / القاعة','الموعد / الحضور','الأدلة والشبكة','الحالة','الإجراءات']);
 for(const r of data.rows){const tr=el('tr'),check=el('input');check.type='checkbox';check.setAttribute('aria-label','تحديد '+(r.context.lecturer_name||'السجل'));check.checked=selected.has(r.id);check.onchange=()=>{if(check.checked)selected.set(r.id,r.revision);else selected.delete(r.id);count.textContent='المحدد: '+selected.size;};cell(tr,'').append(check);const lecturerCell=cell(tr,'');lecturerCell.append(el('strong',r.context.lecturer_name||'اسم غير محفوظ'),el('span',r.context.course_name||'—','ar8-cell-note'));const roomCell=cell(tr,'');roomCell.append(el('span',departmentName(r.context.department_key)),el('span',r.room_name,'ar8-chip'));const timeCell=cell(tr,'');timeCell.append(el('strong',r.lecture_date),el('span',date(r.scanned_at),'ar8-cell-note'));cell(tr,(r.evidence.map(e=>e.method).join(' + ').toUpperCase()||'إداري')+' · '+(r.inside_campus===true?'شبكة الكلية':r.inside_campus===false?'خارج الشبكة':'الشبكة غير معروفة'));cell(tr,r.status==='present'?'حاضر':'ملغى');const a=cell(tr,'');button('التفاصيل',async()=>{
  const d=dialog('تفاصيل واقعة الحضور');
  d.style.setProperty('width','min(95vw, 760px)','important');
  d.style.setProperty('max-width','760px','important');
  const detailMaps=[];
  d.addEventListener('close',()=>{for(const m of detailMaps)m.destroy();},{once:true});
  for(const e of r.evidence){
   d.append(el('h3',e.method.toUpperCase()),el('p',date(e.recorded_at)),el('p',e.payload.building_name||e.payload.room_name||''));
   const meas=e.payload?.measurement;
   if(meas&&Number.isFinite(Number(meas.latitude))&&Number.isFinite(Number(meas.longitude))){
    const lat=Number(meas.latitude),lng=Number(meas.longitude),acc=Math.max(1,Number(meas.accuracy)||15);
    const clr=e.payload?.result?.clearance_m;
    const isIn=e.payload?.result?.inside;
    d.append(el('p','دقة القياس: نحو '+Math.ceil(acc)+' متر'+(Number.isFinite(Number(clr))?(isIn?' · داخل حدود المبنى':' · البُعد عن الحائط: '+Math.round(Number(clr))+' متر'):''),'ar8-muted'));
    const mapBox=el('div',null,'ar8-map');
    mapBox.style.setProperty('height','380px','important');
    d.append(mapBox);
    const boundary=Array.isArray(e.payload.boundary)?e.payload.boundary:[];
    const m=CITLAttendanceMap.mount(mapBox,{boundary});
    m.measurement({latitude:lat,longitude:lng,accuracy:acc});
    if(boundary.length){
     const b=L.latLngBounds(boundary);b.extend([lat,lng]);m.map.fitBounds(b.pad(.25));
    }else{
     m.locate(lat,lng);
    }
    setTimeout(()=>m.map.invalidateSize(),80);
    detailMaps.push(m);
   }else if(e.payload.result){
    d.append(el('p','التحقق الجغرافي: داخل حدود المبنى مع مراعاة عدم الدقة'));
   }
  }
  d.append(el('p',r.rejection_reason||''),el('p',r.archive_reason||''));
  const audit=await rpc('citl_attendance_records',{p_action:'audit',p_payload:{id:r.id}});
  d.append(el('h3','سجل التصحيحات'));
  for(const x of audit.rows)d.append(el('p',[x.action,x.actor_name||'حساب غير متاح',date(x.created_at),x.metadata?.reason].join(' · ')));
 },a);
 button('حذف نهائي',async()=>{if(!await confirmRemoval('حذف سجل الحضور نهائيًا',(r.context.lecturer_name||'')+' · '+(r.context.course_name||'')+' · '+r.lecture_date+' — سيُحذف هذا السجل وأدلته نهائيًا، ولن يمكن استعادته من الواجهة.'))return;await rpc('citl_attendance_records',{p_action:'delete_record',p_payload:{id:r.id,revision:r.revision,confirmation:'delete_permanently'}});selected.delete(r.id);await load();status.textContent='تم حذف سجل الحضور نهائيًا.';},a).classList.add('ar8-danger');
 for(const [action,label]of [[r.status==='present'?'cancel':'restore_attendance',r.status==='present'?'إلغاء الاحتساب':'تصحيح الإلغاء'],[r.archived_at?'unarchive':'archive',r.archived_at?'استعادة من الأرشيف':'أرشفة']])button(label,async()=>{const reason=await requestReason(label,'لن يُحذف السجل؛ يُحفظ الإجراء في سجل التصحيحات.');if(!reason)return;await rpc('citl_attendance_records',{p_action:action,p_payload:{id:r.id,revision:r.revision,reason}});await load();},a);body.append(tr);labelRow(tr);}
 const paging=el('div',null,'ar8-actions');content.append(paging);const prev=button('السابق',async()=>{offset=Math.max(0,offset-100);await load();},paging);prev.disabled=offset===0;const next=button('التالي',async()=>{offset+=100;await load();},paging);next.disabled=offset+100>=data.total;}
 button('تطبيق الفلاتر',async()=>{offset=0;selected.clear();await load();},actions);button('طباعة النتائج المعروضة',()=>root.print(),actions);await load();status.textContent='الحذف النهائي يزيل السجل وأدلته؛ الأرشفة تحتفظ به للاستعادة.';
}
async function manual(){return root.CITLAttendanceManual({rpc,clear,panel,el,select,field,button,table,cell,labelRow,departmentName,confirmRemoval,requestReason,status,report,current:n=>n===generation});}
async function qr(){clear();const p=panel('رموز القاعات الثابتة'),n=el('div');n.id='fixed-room-qr';p.append(n);await root.CITLRoomQr.load();status.textContent='التحديد لا يغيّر حالة القاعة؛ التغيير يحتاج تأكيدًا.';}
try{const profile=await CITLAuth.loadProfile();root.CITLAttendanceShell?.profile(profile);if(document.body.dataset.attendanceMode==='self'){await self();return;}
 const scope=await rpc('citl_attendance_scope');root.CITLAttendanceShell?.scope(scope);if(!scope.manual)throw Error('إدارة الحضور للمدير أو رئيس القسم المخول فقط');
 if(!scope.manager){button('التحضير اليدوي وسجلات القسم',manual,tabs);await manual();return;}
 for(const [key,label,fn]of [['overview','نظرة عامة',overview],['visitors','المنتدبون',visitors],['buildings','المباني والخريطة',buildings],['qr','القاعات ورموز الحضور',qr],['records','السجلات والتقارير',records],['manual','التحضير اليدوي',manual]])button(label,async b=>{active=key;tabs.querySelectorAll('button').forEach(x=>x.setAttribute('aria-current',String(x===b)));await fn();},tabs);
 const icons=['fa-chart-pie','fa-user-graduate','fa-map-marked-alt','fa-qrcode','fa-file-alt','fa-user-check'];[...tabs.children].forEach((b,i)=>{const icon=el('i',null,'fas '+icons[i]);icon.setAttribute('aria-hidden','true');b.prepend(icon);});
 await overview();tabs.children[0].setAttribute('aria-current','true');
}catch(e){report(e);CITLAuth.redirectIfSignedOut(e);}
})(window);

