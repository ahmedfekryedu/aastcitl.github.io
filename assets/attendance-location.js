(function(root){'use strict';
let activeCancel=null,warmWatch=null,warmStopTimer=null,warmState={best:null,stability:null,updatedAt:0};
function startWarmup(){
 if(!root.isSecureContext||!navigator.geolocation||warmWatch!==null)return;
 warmState={best:null,stability:null,updatedAt:0};
 try{warmState.stability=root.CITLGPSStability?.create();}catch(_){}
 warmWatch=navigator.geolocation.watchPosition(p=>{
  const c=p?.coords;
  if(!c||!Number.isFinite(c.accuracy)||c.accuracy<0.1||!Number.isFinite(c.latitude)||!Number.isFinite(c.longitude))return;
  let coords={latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy};
  try{
   const a=warmState.stability?.observe({coords,timestamp:p.timestamp});
   if(a?.count>=2&&a.coords)coords=a.coords;
  }catch(_){}
  const item={coords,timestamp:p.timestamp};
  if(!warmState.best||coords.accuracy<=warmState.best.coords.accuracy||Date.now()-warmState.updatedAt>12000){
   warmState.best=item;warmState.updatedAt=Date.now();
  }
 },()=>{},{enableHighAccuracy:true,maximumAge:0,timeout:20000});
 clearTimeout(warmStopTimer);
 warmStopTimer=setTimeout(stopWarmup,25000);
}
function stopWarmup(){
 clearTimeout(warmStopTimer);
 if(warmWatch!==null){navigator.geolocation.clearWatch(warmWatch);warmWatch=null;}
}
root.addEventListener('pagehide',stopWarmup);

root.CITLAttendanceLive={update(text,state='checking'){
 let bar=document.getElementById('ar8-location-live');
 if(!bar){bar=document.createElement('div');bar.id='ar8-location-live';bar.className='ar8-location-live';bar.setAttribute('role','status');bar.setAttribute('aria-live','polite');(document.querySelector('header.citl-main-header')||document.body).append(bar);}
 bar.dataset.state=state;bar.textContent=text;bar.hidden=!text;
},clear(){activeCancel?.();this.update('');}};

root.CITLAttendanceLocation=function({host,el,button,dialog,purpose='attendance',actions:showActions=true,inline=false,onStatus=null}){
 const building=purpose==='building';
 const box=el('section',null,'ar8-location-notice'),copy=el('div'),title=el('strong',building?'الموقع لتحديد المبنى':'الموقع لتسجيل الحضور'),message=el('p','فعّل الموقع في الهاتف واسمح للمتصفح باستخدامه أثناء الحضور.','ar8-muted'),actions=el('div',null,'ar8-actions');
 box.setAttribute('aria-label','جاهزية الموقع');if(building)message.textContent='اضغط «موقعي الحالي» ثم اسمح للمتصفح بالموقع. القياس يحرك الخريطة فقط؛ ارسم حدود المبنى واعتمدها بنفسك.';copy.append(title,message);box.append(copy,actions);if(!inline)host.append(box);let opened=null;
 const messages={1:'إذن الموقع غير متاح. راجع سماح المتصفح والموقع وخدمة الموقع في الهاتف.',2:'تعذر تحديد مكانك الآن. تأكد من تشغيل الموقع وتحسّن الإشارة داخل المبنى.',3:'استغرق تحديد الموقع وقتًا طويلًا. راجع الإعدادات ثم أعد المحاولة.',unsupported:'هذا المتصفح لا يتيح تحديد الموقع. افتح الصفحة في Chrome أو Safari محدث.',insecure:'تحديد الموقع يحتاج فتح الموقع باتصال آمن HTTPS.'};
 function notify(text,kind='info'){if(inline){onStatus?.(text,kind);return;}if(!box.isConnected)return;message.textContent=text;box.dataset.state=kind;if(!building)root.CITLAttendanceLive.update(text,kind);}
 function help(code){
  if(opened?.open){opened.querySelector('[data-location-message]').textContent=messages[code]||messages[1];return;}
  const d=dialog(building?'السماح بالموقع لتحديد المبنى':'تشغيل الموقع للحضور');opened=d;d.classList.add('ar8-location-help');const intro=el('p',messages[code]||'اسمح للهاتف والمتصفح والموقع باستخدام الموقع الدقيق.','ar8-location-explanation');intro.dataset.locationMessage='';d.append(intro);
  const iphone=/iPhone|iPad|iPod/.test(navigator.userAgent)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1;
  const instructions=[['أندرويد — Chrome',[
   'من إعدادات الهاتف، شغّل «الموقع».',
   'من إعدادات التطبيقات افتح Chrome ← الأذونات ← الموقع، واسمح أثناء الاستخدام. فعّل الموقع الدقيق إذا ظهر.',
   'داخل Chrome افتح الإعدادات ← إعدادات المواقع ← الموقع، واسمح لهذا الموقع. إذا كان ضمن المواقع المحظورة غيّر إذنه.',
   'ارجع لهذه الصفحة واضغط «إعادة فحص الموقع»، ووافق على طلب المتصفح إن ظهر.'
  ],'https://support.google.com/chrome/answer/142065?co=GENIE.Platform%3DAndroid&hl=ar'],['آيفون — Safari وChrome',[
   'افتح الإعدادات ← الخصوصية والأمان ← خدمات الموقع، ثم شغّل خدمات الموقع.',
   'من قائمة التطبيقات اختر Safari Websites / مواقع Safari أو المتصفح المستخدم، واسمح أثناء الاستخدام مع تفعيل «الموقع الدقيق».',
   'إذا رفضت إذن الموقع داخل Safari، افتح قائمة الصفحة بجوار العنوان ← إعدادات موقع الويب، وراجع إذن الموقع. قد تختلف أسماء القوائم حسب إصدار الهاتف.',
   'ارجع للصفحة واضغط «إعادة فحص الموقع»، واسمح عند ظهور طلب المتصفح.'
  ],'https://support.apple.com/ar-ae/102647']];
  instructions.forEach(([label,steps,url],i)=>{const group=el('details',null,'ar8-location-steps');group.open=iphone?i===1:i===0;group.addEventListener('toggle',()=>{if(group.open)d.querySelectorAll('.ar8-location-steps').forEach(other=>{if(other!==group)other.open=false;});});group.append(el('summary',label));const list=el('ol');for(const step of steps)list.append(el('li',step));group.append(list);const link=el('a','دليل الشركة الرسمي');link.href=url;link.target='_blank';link.rel='noopener noreferrer';group.append(link);d.append(group);});
  d.append(el('p',building?'الفحص يحدد مركز الخريطة فقط؛ لا يحفظ حدودًا أو يسجل حضورًا.':'المتصفح لا يستطيع تشغيل الموقع نيابةً عنك. الفحص لا يسجل حضورًا؛ التسجيل يتم من زر محاضرتك بعد تحقق النظام. ويمكنك استخدام كاميرا الهاتف لمسح رمز القاعة المطبوع.','ar8-muted'));
  const tools=el('div',null,'ar8-actions');d.append(tools);button('إعادة فحص الموقع',async()=>{try{await measure();intro.textContent=building?'وصل قياس الموقع. أغلق الإرشادات واضغط «موقعي الحالي» للانتقال إلى مكانك.':'وصل قياس الموقع بنجاح. أغلق الإرشادات ثم سجّل حضور محاضرتك.';}catch(_){}},tools);button(building?'العودة للخريطة':'العودة للمحاضرات',()=>d.close(),tools);
 }
 async function measure({maxAccuracy=50,maxAge=30,accept=null}={}){
  activeCancel?.();stopWarmup();
  maxAccuracy=building?Math.max(40,Number(maxAccuracy)||50):Math.min(80,Math.max(35,Number(maxAccuracy)||50));
  maxAge=Math.min(60,Math.max(25,Number(maxAge)||30));
  notify('جارٍ تحديد موقعك داخل المبنى — اسمح باستخدام الموقع الدقيق…','checking');
  try{
   const p=await new Promise((resolve,reject)=>{
    if(!root.isSecureContext)return reject({code:'insecure'});
    if(!navigator.geolocation)return reject({code:'unsupported'});
    let watch=null,best=null,done=false,stability=null,verifying=false,pending=null,lastRefusal='';
    const started=performance.now(),deadline=25000;
    try{stability=root.CITLGPSStability?.create();}catch(_){}
    const valid=p=>{const c=p?.coords,now=Date.now();return c&&Number.isFinite(c.accuracy)&&c.accuracy>=0.1&&Number.isFinite(c.latitude)&&Math.abs(c.latitude)<=90&&Number.isFinite(c.longitude)&&Math.abs(c.longitude)<=180&&Number.isFinite(p.timestamp)&&now-p.timestamp<=maxAge*1000&&p.timestamp<=now+5000;};
    const cleanup=()=>{clearTimeout(timer);if(watch!==null)navigator.geolocation.clearWatch(watch);root.removeEventListener('pagehide',cancel);if(activeCancel===cancel)activeCancel=null;};
    const finish=(error,value)=>{if(done)return;done=true;cleanup();error?reject(error):resolve(value);};
    const cancel=()=>finish({code:'cancelled'});activeCancel=cancel;root.addEventListener('pagehide',cancel,{once:true});
    const timer=setTimeout(()=>{
     if(best&&valid(best)&&best.coords.accuracy<=Math.max(maxAccuracy,65)){
      if(accept){
       accept(best).then(res=>res?.accepted===true?finish(null,best):finish({code:'boundary',message:res?.message||lastRefusal})).catch(finish);
       return;
      }
      return finish(null,best);
     }
     finish({code:lastRefusal?'boundary':best?'accuracy':3,message:lastRefusal});
    },deadline);
    const verify=async candidate=>{if(done)return;if(verifying){pending=candidate;return;}verifying=true;try{const result=await accept(candidate);if(done)return;if(result?.accepted===true&&valid(candidate)&&performance.now()-started<deadline){finish(null,candidate);return;}lastRefusal=result?.message||'لم يثبت الموقع داخل نطاق المبنى بعد.';notify('جارٍ تدقيق الموقع داخل المبنى؛ ننتظر قراءة أدق…','checking');}catch(e){finish(e);}finally{verifying=false;const next=pending;pending=null;if(next&&!done&&valid(next))verify(next);}};
    const received=p=>{if(done)return;if(performance.now()-started>=deadline)return;if(!valid(p))return;const c=p.coords;
     let analysis;try{analysis=stability?.observe(p);}catch(_){stability=null;}
     const useCoords=(analysis?.count>=2&&analysis.coords)?analysis.coords:{latitude:c.latitude,longitude:c.longitude,accuracy:c.accuracy};
     const candidate={coords:{latitude:useCoords.latitude,longitude:useCoords.longitude,accuracy:useCoords.accuracy},timestamp:p.timestamp};
     if(!best||!valid(best)||candidate.coords.accuracy<best.coords.accuracy||candidate.coords.accuracy===best.coords.accuracy&&p.timestamp>best.timestamp)best=candidate;
     const settled=(analysis?.count>=2)||(performance.now()-started>=3500);
     if(candidate.coords.accuracy<=maxAccuracy&&settled){if(accept){verify(candidate);return;}return finish(null,best);}
     const hint=analysis?.count>=2?(analysis.state==='variable'?' — الإشارة متذبذبة؛ نثبّت القراءة.':' — القراءات مستقرة؛ ننتظر تحسن الدقة.') : '';
     notify('جارٍ تحديد الموقع — دقة القراءة الحالية '+Math.ceil(candidate.coords.accuracy)+' متر؛ المطلوب '+maxAccuracy+' متر أو أفضل.'+hint,'checking');
    };
    if(warmState.best&&Date.now()-warmState.updatedAt<=12000&&valid(warmState.best)){
     received(warmState.best);
    }
    watch=navigator.geolocation.watchPosition(received,e=>{if(e.code===1)finish(e);},{enableHighAccuracy:true,maximumAge:0,timeout:25000});
    if(done&&watch!==null)navigator.geolocation.clearWatch(watch);
   });
   notify(building?'وصل قياس الموقع؛ حدد حدود المبنى بدقة على الخريطة قبل الحفظ.':'وصل قياس مناسب؛ جارٍ التحقق من نطاق مبنى محاضرتك…',building?'ready':'checking');
   return {latitude:p.coords.latitude,longitude:p.coords.longitude,accuracy:p.coords.accuracy,timestamp:p.timestamp};
  }catch(e){const code=e.code||2;if(code==='cancelled')throw Error('أُلغي قياس الموقع.');const message=code==='boundary'?e.message:code==='accuracy'?'لم تصل قراءة بدقة '+maxAccuracy+' متر أو أفضل. فعّل الموقع الدقيق وأعد الفحص قرب نافذة، أو استخدم رمز القاعة.':e.message||messages[code]||messages[2];notify(message,'warning');if(box.isConnected&&code!=='accuracy')help(code);throw Error(message);}
 }
 if(showActions)button('فحص الموقع',async()=>{try{await measure();}catch(_){}},actions);if(!inline)button('إرشادات التشغيل',()=>help(),actions);
 if(!root.isSecureContext)notify(messages.insecure,'warning');
 else if(!navigator.geolocation)notify(messages.unsupported,'warning');
 else navigator.permissions?.query({name:'geolocation'}).then(p=>{if(p.state==='denied')notify(messages[1],'warning');}).catch(()=>{});
 return {measure,prewarm:startWarmup,status:notify};
};

(function initSelfAttendanceUX(){
 let activeLectureKey=null,scrolledKey='',retryTimer=null,lastIdleSince=0,observer=null;
 const isSelfPage=()=>document.body?.dataset?.attendanceMode==='self';
 const lectureKey=card=>{
  if(!card)return '';
  return card.dataset.sessionId||card.dataset.lectureId||card.dataset.scheduleId||card.querySelector('h2')?.textContent?.trim()||'current-lecture';
 };
 const isAttended=card=>{
  if(!card)return false;
  if(card.dataset.attended==='true'||card.dataset.phase==='ended')return true;
  if(card.querySelector('.ar8-location-feedback[data-state="saved"]'))return true;
  const btn=card.querySelector('.ar8-actions button:first-child');
  const txt=(btn?.textContent||'').trim();
  return /تم\s*(تسجيل\s*)?الحضور|مسجل\s*بالفعل/.test(txt);
 };
 const isBusy=card=>{
  if(!card)return false;
  const btn=card.querySelector('.ar8-actions button:first-child');
  if(btn?.disabled)return true;
  return Boolean(card.querySelector('.ar8-location-feedback[data-state="checking"]'));
 };
 function clearAutoRetry(){
  activeLectureKey=null;
  lastIdleSince=0;
  clearInterval(retryTimer);
  retryTimer=null;
  document.querySelectorAll('.ar8-auto-retry-pill').forEach(n=>n.remove());
 }
 function renderAutoRetryPill(card,secondsLeft){
  const actions=card?.querySelector('.ar8-actions');
  if(!actions)return;
  let pill=actions.querySelector('.ar8-auto-retry-pill');
  if(!pill){
   pill=document.createElement('div');
   pill.className='ar8-auto-retry-pill';
   pill.setAttribute('role','status');
   pill.setAttribute('aria-live','polite');
   actions.append(pill);
  }
  const waitTxt=secondsLeft>0?`خلال ${secondsLeft} ثوانٍ`:'الآن';
  pill.innerHTML=`<span><i class="fas fa-sync-alt fa-spin" aria-hidden="true"></i> المحاولة التلقائية نشطة — إعادة التحقق ${waitTxt}</span><button type="button" class="ar8-auto-stop">إيقاف</button>`;
  const stopBtn=pill.querySelector('.ar8-auto-stop');
  if(stopBtn)stopBtn.onclick=e=>{e.preventDefault();e.stopPropagation();clearAutoRetry();};
 }
 function focusCurrentLecture(){
  if(!isSelfPage())return;
  const card=document.querySelector('body[data-attendance-mode="self"] .ar8-lecture.ar8-current');
  if(!card)return;
  const key=lectureKey(card);
  if(key&&scrolledKey!==key){
   scrolledKey=key;
   setTimeout(()=>{
    if(!card.isConnected)return;
    card.scrollIntoView({behavior:'smooth',block:'center'});
    const btn=card.querySelector('.ar8-actions button:first-child');
    if(btn&&!btn.disabled){
     try{btn.focus({preventScroll:true});}catch(_){}
    }
   },180);
  }
 }
 function startRetryLoop(){
  if(retryTimer)return;
  retryTimer=setInterval(()=>{
   if(!activeLectureKey||!isSelfPage()){clearAutoRetry();return;}
   if(document.hidden)return;
   const cards=Array.from(document.querySelectorAll('body[data-attendance-mode="self"] .ar8-lecture.ar8-current'));
   const card=cards.find(c=>lectureKey(c)===activeLectureKey)||cards[0];
   if(!card||isAttended(card)){clearAutoRetry();return;}
   if(isBusy(card)){
    lastIdleSince=0;
    renderAutoRetryPill(card,0);
    return;
   }
   if(!lastIdleSince)lastIdleSince=Date.now();
   const elapsed=Date.now()-lastIdleSince;
   const remaining=Math.max(0,Math.ceil((4000-elapsed)/1000));
   renderAutoRetryPill(card,remaining);
   if(elapsed>=4000){
    lastIdleSince=0;
    const btn=card.querySelector('.ar8-actions button:first-child');
    if(btn&&!btn.disabled&&!btn.classList.contains('ar8-camera-choice')){
     btn.click();
    }
   }
  },1000);
 }
 document.addEventListener('click',e=>{
  if(!e.isTrusted||!isSelfPage())return;
  const btn=e.target?.closest?.('body[data-attendance-mode="self"] .ar8-current .ar8-actions button:first-child');
  if(!btn||btn.classList.contains('ar8-camera-choice'))return;
  const card=btn.closest('.ar8-lecture.ar8-current');
  if(!card||isAttended(card))return;
  activeLectureKey=lectureKey(card);
  lastIdleSince=0;
  renderAutoRetryPill(card,0);
  startRetryLoop();
 },true);
 const boot=()=>{
  focusCurrentLecture();
  if(!observer&&document.body){
   observer=new MutationObserver(()=>{
    focusCurrentLecture();
    if(activeLectureKey){
     const cards=Array.from(document.querySelectorAll('body[data-attendance-mode="self"] .ar8-lecture.ar8-current'));
     const card=cards.find(c=>lectureKey(c)===activeLectureKey)||cards[0];
     if(!card||isAttended(card))clearAutoRetry();
    }
   });
   observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-attended','data-phase','data-state','disabled']});
  }
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',boot,{once:true});
 else boot();
 root.addEventListener('pagehide',clearAutoRetry);
 root.addEventListener('beforeunload',clearAutoRetry);
})();
})(window);