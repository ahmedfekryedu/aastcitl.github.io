/* Shared meeting UX. Academic room reservations keep their independent form and RPC. */
(function(root){
 'use strict';
 const E=v=>root.CITLSecure.htmlEscape(v??''),P=root.CITLPermissions;
 const labels={pending:'بانتظار الاعتماد',confirmed:'معتمد',rejected:'مرفوض',cancelled:'ملغي',modification_requested:'تعديل بانتظار المراجعة',cancellation_requested:'إلغاء بانتظار المراجعة',deletion_requested:'حذف بانتظار المراجعة'};
 const reasons={meeting:'اجتماع',seminar:'ندوة',event:'فعالية / إيفنت',administrative:'استخدام إداري',other:'سبب آخر',makeup:'محاضرة تعويضية',revision:'مراجعة',extra:'محاضرة إضافية',room_change:'تغيير القاعة',section:'سكشن'};
 const cairo=()=>{if(root.CITLStudy)return root.CITLStudy.cairo();const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(x=>[x.type,x.value]));return {date:p.year+'-'+p.month+'-'+p.day,minutes:Number(p.hour)*60+Number(p.minute)};};
 const department=k=>(typeof departments!=='undefined'?departments[k]?.name:null)||k||'غير محدد';
 const clock=s=>String(s||'').slice(0,5),mins=s=>{const [h,m]=clock(s).split(':').map(Number);return h*60+m;};
 function duration(start,end){const n=Math.round(mins(end)-mins(start));if(!Number.isFinite(n)||n<0)return 'غير محددة';const h=Math.floor(n/60),m=n%60;return [h?(h===1?'ساعة':h===2?'ساعتان':h+' ساعات'):'',m?m+' دقيقة':''].filter(Boolean).join(' و')||'0 دقيقة';}
 function normalize(m){return {...m,startTime:clock(m.startTime||m.start_time),endTime:clock(m.endTime||m.end_time),createdAt:m.createdAt||m.created_at,createdBy:m.profiles?.full_name||m.createdBy||'',creatorEmail:m.profiles?.email||m.creatorEmail||null};}
 function kind(m){return m.booking_type==='lecture'?'محاضرة / سكشن':reasons[m.booking_reason]|| (m.booking_type==='other'?'استخدام إداري / آخر':'اجتماع');}
 function details(m){return [['مسار الحجز',m.booking_type==='lecture'?'حجز قاعة لمحاضرة':'حجز قاعة اجتماع'],['نوع الحجز',kind(m)],['الجهة الحاجزة',department(m.department)],['القاعة',m.rooms?.name||m.room_name|| (typeof rooms!=='undefined'?rooms.find(r=>String(r.id)===String(m.room_id))?.name:null)||'—'],['مقدم الطلب',m.createdBy||'—'],['بريد مقدم الطلب',m.creatorEmail||'—'],['الحالة',labels[m.status]||m.status],['سبب الرفض',m.rejection_reason||'—'],['سبب الحجز',m.booking_reason_detail||'لم تُضف تفاصيل للسبب']];}
 function list(items){return '<dl class="citl-meeting-fields">'+items.map(([a,b])=>'<div><dt>'+E(a)+'</dt><dd>'+E(b)+'</dd></div>').join('')+'</dl>';}
 async function occupancy(m,section){
  const box=document.createElement('div');box.className='citl-booking-occupancy';box.setAttribute('role','status');box.textContent='جاري التحقق من إشغال القاعة في موعد الحجز…';section.prepend(box);
  const candidate={...m,...(m.pending_changes||{})};
  try{
   const [room,lectures,others]=await Promise.all([
    root.sb.from('rooms').select('id,name,academic_room_name').eq('id',candidate.room_id).single(),
    root.CITLRequests.rpc(root.sb,'citl_booking_conflicts',{p_room:String(candidate.room_id),p_date:candidate.date,p_start:candidate.start_time||candidate.startTime,p_end:candidate.end_time||candidate.endTime}),
    readCatalog({from:candidate.date,to:candidate.date,roomId:candidate.room_id})]);
   if(room.error)throw room.error;if(!Array.isArray(lectures))throw Error('تعذر قراءة الجدول');
   const booked=others.filter(x=>{
    if(String(x.id)===String(m.id)||String(x.room_id)!==String(candidate.room_id))return false;
    if(!['confirmed','modification_requested','cancellation_requested'].includes(x.status))return false;
    if(!(mins(x.start_time)<mins(candidate.end_time||candidate.endTime)&&mins(x.end_time)>mins(candidate.start_time||candidate.startTime)))return false;
    if(x.booking_type==='lecture'&&lectures.some(l=>(x.academic_schedule_id&&String(l.id)===String(x.academic_schedule_id))||(clock(l.start_time)===clock(x.start_time)&&clock(l.end_time)===clock(x.end_time))))return false;
    return true;
   });
   if(!box.isConnected)return;
   const title=document.createElement('strong');title.textContent=lectures.length||booked.length?'الحجز في قاعة مشغولة':room.data?.academic_room_name?'الحجز في قاعة فارغة':'لا يوجد حجز متعارض؛ القاعة غير مرتبطة بجدول دراسي';box.replaceChildren(title);
   const when=document.createElement('div');when.textContent=candidate.date+' · '+clock(candidate.start_time||candidate.startTime)+' – '+clock(candidate.end_time||candidate.endTime)+(m.pending_changes?' — الموعد المطلوب بعد التعديل':'');box.append(when);
   for(const row of lectures){const line=document.createElement('div');line.textContent='محاضرة: '+(row.course_name||'—')+' · '+(row.instructor||'المحاضر غير محدد')+' · '+clock(row.start_time)+' – '+clock(row.end_time);box.append(line);}
   if(lectures.length&&m.booking_type!=='lecture')void root.CITLLectureBookingApproval?.mount(m,section);
   for(const row of booked){const line=document.createElement('div');line.textContent='حجز قائم: '+(row.title||'—')+' · '+(row.profiles?.full_name||row.createdBy||row.booked_by||'صاحب الحجز غير متاح')+' · '+clock(row.start_time)+' – '+clock(row.end_time);box.append(line);}
   const note=document.createElement('small');note.textContent='الحالة الحالية وقت فتح التفاصيل، وليست لقطة محفوظة عند تقديم الطلب. يظل التحقق النهائي عند الاعتماد.';box.append(note);
  }catch(error){box.textContent='تعذر التحقق من إشغال القاعة. لا تعتبر القاعة فارغة؛ أعد فتح التفاصيل قبل الاعتماد.';}
 }
 function decorateDetails(m,host){host.querySelector('[data-meeting-extra]')?.remove();const section=document.createElement('section');section.dataset.meetingExtra='';section.innerHTML=list(details(m));
  if(m.pending_changes){const p=normalize({...m,...m.pending_changes});section.innerHTML+='<h4 class="citl-meeting-subtitle">التعديل المطلوب — لم يُعتمد بعد</h4>'+list([['العنوان',p.title],['التاريخ',p.date],['التوقيت',p.startTime+' – '+p.endTime],['المدة',duration(p.startTime,p.endTime)],['الجهة',department(p.department)],['نوع الحجز',kind(p)],['الحضور',p.attendees||'—'],['الملاحظات',p.description||'—'],['تفاصيل السبب',p.booking_reason_detail||'—']]);}
  host.querySelector('.space-y-4')?.before(section);if(!section.isConnected)host.append(section);
  if(canReview()||m.user_id===root.currentUser?.id)void occupancy(m,section);
  if(m.booking_type==='lecture'&&!m.academic_schedule_id&&!m.pending_changes&&P.can(root.currentUser,'can_approve')){
   const correction=document.createElement('button');correction.type='button';correction.className='citl-ac-button secondary';correction.textContent='تصحيح النوع إلى حجز قاعة اجتماع';section.append(correction);
   correction.onclick=async()=>{if(correction.disabled)return;correction.disabled=true;try{
    const yes=await root.showConfirmDialog('هل هذا حجز اجتماع سُجل بالخطأ كمحاضرة؟ سيُصحح التصنيف مع الاحتفاظ بالموعد والقاعة والحالة الحالية.',{title:'تصحيح نوع الحجز',confirmText:'تأكيد التصحيح',icon:'fa-exchange-alt',color:'bg-[#2A3475]',iconColor:'text-[#2A3475]',iconBg:'bg-slate-100'});if(!yes)return;
    root.showLoader?.('جاري تصحيح نوع الحجز');
    const {data,error}=await root.sb.from('meetings').select('*').eq('id',m.id).single();if(error)throw error;
    await root.CITLRequests.rpc(root.sb,'citl_correct_meeting_type',{p_id:String(m.id),p_expected:data});
    await open(m.id,false);await root.updateAdminMeetingsList?.();await upcoming(true);root.showNotification?.('تم تصحيح نوع الحجز مع الحفاظ على موعده واعتماده.','success');
   }catch(error){root.showNotification?.(error.message,'error');}finally{root.hideLoader?.();correction.disabled=false;}};
  }
  if(m.status==='pending'&&P.can(root.currentUser,'can_approve')&&typeof root.approveMeeting==='function'){
   const actions=document.createElement('div');actions.className='citl-ac-buttons';
   const approve=document.createElement('button');approve.type='button';approve.className='citl-ac-button';approve.textContent='اعتماد الحجز';actions.append(approve);section.append(actions);
   const reject=document.createElement('button');reject.type='button';reject.className='citl-ac-button secondary';reject.textContent='رفض الطلب';actions.append(reject);reject.onclick=async()=>{if(reject.disabled)return;reject.disabled=true;document.getElementById('meeting-details-modal')?.classList.remove('show');try{await root.rejectMeeting(m.id);await open(m.id,false);}finally{reject.disabled=false;}};
   approve.onclick=async()=>{if(approve.disabled)return;approve.disabled=true;
    try{document.getElementById('meeting-details-modal')?.classList.remove('show');const success=await root.approveMeeting(m.id);if(success){void root.checkUserNotifications?.();}else{document.getElementById('meeting-details-modal')?.classList.add('show');}}
    finally{approve.disabled=false;}
   };
  }
 }
 function canReview(){return P.full(root.currentUser)||P.can(root.currentUser,'can_approve')||P.can(root.currentUser,'can_delete');}
 let opening=false;
 async function open(id,management=true){if(opening)return;opening=true;try{
  const {data:privateData,error}=await root.sb.from('meetings').select('*, profiles!user_id(full_name,email), rooms!room_id(name)').eq('id',id).maybeSingle();
  let data=privateData;if(!data){try{data=await root.CITLRequests.rpc(root.sb,'citl_visible_meeting',{p_id:String(id)});}catch(e){throw error||e;}}if(!data)throw Error('الحجز غير موجود أو غير متاح لحسابك');
  document.getElementById('notif-menu')?.classList.add('hidden');
  if(management&&(canReview()||data.user_id===root.currentUser?.id)){if(root.CITLControlPage?.navigate(canReview()?'meetings':'my-bookings',{meeting:String(id)}))return true;root.openAdminPanel(canReview()?'meetings':'my-bookings');if(canReview())await root.updateAdminMeetingsList?.();else await root.CITLMemberBookings?.load();}
  root.showMeetingDetails(normalize(data));
  const details=document.getElementById('meeting-details-content');
  if(details){details.scrollTop=0;root.CITLControlPage?.reveal(()=>details);}
  return true;
 }catch(error){root.showNotification?.('تعذر فتح تفاصيل الحجز: '+error.message,'error');return false;}finally{opening=false;}}
 function addDetailsButton(row,m){if(row.querySelector('[data-meeting-action=viewMeetingFromAdmin]'))return;const cell=row.lastElementChild;if(!cell)return;const b=document.createElement('button');b.type='button';b.className='citl-ac-button secondary';b.dataset.meetingAction='viewMeetingFromAdmin';b.textContent='التفاصيل';cell.prepend(b);}
 function rememberAdminEdit(){document.getElementById('add-meeting-modal').style.zIndex='1900';}
 async function afterSave(id){const wasAdmin=document.getElementById('admin-panel-modal')?.classList.contains('show');if(wasAdmin){if(canReview())await root.updateAdminMeetingsList?.();else await root.CITLMemberBookings?.load();}if(id&&!wasAdmin)await open(id,false);await upcoming(true);}
 // Same base records as administration; presentation does not depend on optional columns or joins.
 async function readCatalog({from,to,roomId=null}={}){
  const own=(async()=>{const rows=[];for(let offset=0;;offset+=500){let q=root.sb.from('meetings').select('*').order('id',{ascending:true}).range(offset,offset+499);if(from)q=q.gte('date',from);if(to)q=q.lte('date',to);if(roomId)q=q.eq('room_id',roomId);const {data,error}=await q;if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)break;if(offset>=100000)throw Error('عدد الحجوزات يتجاوز حد العرض؛ راجع الإدارة');}return rows;})();
  const publicRead=from&&to?root.CITLRequests.rpc(root.sb,'citl_visible_meetings',{p_from:from,p_to:to,p_room:roomId}):Promise.resolve([]);
  const [privateResult,publicResult]=await Promise.allSettled([own,publicRead]);
  if(privateResult.status==='rejected'&&publicResult.status==='rejected')throw privateResult.reason;
  // A successful empty catalog must not disguise a failure of the account's own read.
  if(privateResult.status==='rejected'&&!(Array.isArray(publicResult.value)&&publicResult.value.length))throw privateResult.reason;
  const publicRows=publicResult.status==='fulfilled'&&Array.isArray(publicResult.value)?publicResult.value:[];
  const rows=[...new Map([...publicRows,...(privateResult.status==='fulfilled'?privateResult.value:[])].map(m=>[String(m.id),m])).values()];
  const roomRows=typeof rooms!=='undefined'?rooms:[];
  return rows.map(m=>({...m,rooms:m.rooms||{name:m.room_name||roomRows.find(r=>String(r.id)===String(m.room_id))?.name||'قاعة'}}));
 }
 let refreshQueued=false,loading=null,upcomingRows=null,lastLoad=0,upcomingOwner=null,visibleUpcoming=6;
 function renderUpcoming(){const host=document.getElementById('ai-suggestions');if(!host||root.CITLRoomAvailability?.isFree())return;const now=cairo(),rows=(upcomingRows||[]).filter(m=>m.booking_type!=='lecture'&&['confirmed','modification_requested','cancellation_requested','deletion_requested'].includes(m.status)&&(m.date>now.date||(m.date===now.date&&mins(m.end_time)>now.minutes)));
  rows.sort((a,b)=>(a.date+' '+a.start_time).localeCompare(b.date+' '+b.start_time));
  const approved=rows.filter(m=>m.status!=='pending').length;
  const text=rows.length?'<div class="citl-upcoming-summary"><span><strong>مواعيد جميع القاعات</strong><small>مرتبة من الأقرب · مواعيد قادمة حتى خارج الجدول المعروض</small></span><span class="citl-upcoming-count"><b>'+approved+'</b> معتمد'+(rows.length-approved?' · '+(rows.length-approved)+' بانتظار الاعتماد':'')+'</span></div><div class="citl-upcoming-meetings">'+rows.slice(0,visibleUpcoming).map((m,i)=>'<article data-status="'+E(m.status)+'"><button type="button" data-open-booking="'+E(m.id)+'"><span class="citl-upcoming-card-top"><small class="citl-upcoming-state">'+E(labels[m.status])+'</small>'+(i===0?'<small class="citl-upcoming-nearest">أقرب موعد</small>':'')+'</span><strong>'+E(m.title)+'</strong><span>'+E(m.rooms?.name||'قاعة')+' · '+E(department(m.department))+'</span><span>'+E(new Date(m.date+'T12:00:00Z').toLocaleDateString('ar-EG',{weekday:'long',day:'numeric',month:'long',year:'numeric'}))+'</span><span class="citl-upcoming-time"><bdi>'+E(clock(m.start_time)+' – '+clock(m.end_time))+'</bdi><small>'+E(kind(m))+' · '+E(duration(m.start_time,m.end_time))+'</small></span></button><div class="citl-upcoming-actions"><button type="button" data-detail-booking="'+E(m.id)+'">تفاصيل الحجز</button><button type="button" data-locate-booking="'+E(m.id)+'">عرض في الجدول ←</button></div></article>').join('')+'</div>'+(rows.length>visibleUpcoming?'<button type="button" class="citl-upcoming-more" data-more-bookings>عرض حجوزات أخرى ('+(rows.length-visibleUpcoming)+')</button>':'')+(rows.length===100?'<small class="citl-upcoming-limit">تُعرض أقرب 100 نتيجة. جميع الحجوزات في إدارة الحجوزات.</small>':''):'<div class="citl-admin-empty">لا توجد حجوزات قاعات قادمة متاحة للعرض.</div>';
  if(host.innerHTML!==text){host.innerHTML=text;host.dataset.upcoming=text;host.querySelectorAll('[data-open-booking],[data-detail-booking]').forEach(b=>b.onclick=()=>open(b.dataset.openBooking||b.dataset.detailBooking,true));host.querySelectorAll('[data-locate-booking]').forEach(b=>b.onclick=()=>locate(b.dataset.locateBooking));host.querySelector('[data-more-bookings]')?.addEventListener('click',()=>{visibleUpcoming+=6;renderUpcoming();});}

 }
 function upcoming(force=false){if(root.CITLRoomAvailability?.isFree()){root.CITLRoomAvailability.assistant();return;}const owner=root.currentUser?.id;if(!owner)return;const host=document.getElementById('ai-suggestions');if(!host)return;
  if(upcomingOwner!==owner){upcomingRows=null;lastLoad=0;visibleUpcoming=6;upcomingOwner=owner;}if(upcomingRows)renderUpcoming();if(loading){if(force)refreshQueued=true;return loading;}if(!force&&Date.now()-lastLoad<15000)return;
  if(!upcomingRows)host.innerHTML=root.CITLLoading?.summary(2)||'';
  loading=(async()=>{try{const now=cairo(),end=new Date(now.date+'T12:00:00Z');end.setUTCDate(end.getUTCDate()+369);
 const data=await readCatalog({from:now.date,to:end.toISOString().slice(0,10)});
 if(root.currentUser?.id!==owner)return;
 upcomingRows=data.filter(m=>m.booking_type!=='lecture'&&['confirmed','modification_requested','cancellation_requested','deletion_requested'].includes(m.status));lastLoad=Date.now();host.dataset.upcoming='';renderUpcoming();}catch(error){console.error('CITL upcoming meetings read failed:',error);if(!upcomingRows)host.innerHTML='<div class="citl-admin-empty">تعذر تحميل الحجوزات القادمة. <button type="button" data-retry-bookings class="citl-ac-button secondary">إعادة المحاولة</button></div>';host.querySelector('[data-retry-bookings]')?.addEventListener('click',()=>upcoming(true));}finally{loading=null;if(refreshQueued){refreshQueued=false;void upcoming(true);}}})();return loading;
 }
 function weekPicker(){document.querySelector('.citl-meeting-date-picker')?.remove();const wrapper=document.getElementById('week-dropdown-wrapper');if(wrapper)wrapper.style.removeProperty('display');}
 let locating=false;
 async function locate(id){if(locating)return;locating=true;try{
  const {data:privateMeeting,error}=await root.sb.from('meetings').select('id,room_id,date,status,booking_type').eq('id',id).maybeSingle();let m=privateMeeting;if(!m){try{m=await root.CITLRequests.rpc(root.sb,'citl_visible_meeting',{p_id:String(id)});}catch(e){throw error||e;}}if(!m)throw Error('الحجز غير متاح');
  if(root.CITLRoomAvailability?.isFree())document.querySelector('[data-mode=bookings]')?.click();
  await root.selectRoom(m.room_id);await root.jumpToWeek(m.date+'T12:00:00');
  const block=[...document.querySelectorAll('#calendar-container [data-booking-id]')].find(b=>b.dataset.bookingId===String(m.id));
  if(block){block.scrollIntoView({behavior:'smooth',block:'center',inline:'center'});block.classList.add('citl-booking-highlight');setTimeout(()=>block.classList.remove('citl-booking-highlight'),2500);}
  else {document.getElementById('calendar-container')?.scrollIntoView({behavior:'smooth',block:'start'});root.showNotification?.(m.status==='pending'?'الحجز بانتظار الاعتماد؛ لن يشغل القاعة قبل الموافقة.':'تم فتح أسبوع الحجز؛ حدّث البيانات إذا لم يظهر.','info');}
 }catch(error){root.showNotification?.('تعذر عرض الحجز في الجدول: '+error.message,'error');}finally{locating=false;}}
 function hiddenBlocks(){const calendar=document.getElementById('calendar-container');if(!calendar?.getClientRects().length||root.CITLRoomAvailability?.isFree()||document.querySelector('.modal.show'))return [];const parent=calendar.parentElement.getBoundingClientRect();return [...calendar.querySelectorAll('.meeting-block')].filter(b=>{const r=b.getBoundingClientRect();return r.width>0&&r.height>0&&(r.top>innerHeight-35||r.bottom<0||r.right<=Math.max(0,parent.left)||r.left>=Math.min(innerWidth,parent.right));});}
 function hiddenBookings(){const indicator=document.getElementById('scroll-indicator');if(!indicator)return;if(indicator.parentElement!==document.body)document.body.append(indicator);const blocks=hiddenBlocks();for(const c of ['opacity-0','translate-y-10','pointer-events-none'])indicator.classList.toggle(c,!blocks.length);document.getElementById('hidden-count').textContent=blocks.length;indicator.setAttribute('aria-hidden',String(!blocks.length));const button=indicator.querySelector('button');if(button)button.disabled=!blocks.length;}
 function scrollToBooking(){const b=hiddenBlocks()[0];if(b)b.scrollIntoView({behavior:'smooth',block:'center',inline:'center'});}
 root.addEventListener('scroll',hiddenBookings,true);
 root.addEventListener('resize',hiddenBookings);
 // Modal/mode switches can hide the calendar without causing any scroll.
 let indicatorFrame=0;
 new MutationObserver(records=>{if(records.some(r=>r.target.classList?.contains('modal')||r.target.id==='calendar-container'||r.target.closest?.('#calendar-container'))&&!indicatorFrame)indicatorFrame=requestAnimationFrame(()=>{indicatorFrame=0;hiddenBookings();});}).observe(document.body,{subtree:true,childList:true,attributes:true,attributeFilter:['class','style']});
 root.addEventListener('citl-meetings-changed',()=>upcoming(true));
 document.addEventListener('visibilitychange',()=>{if(!document.hidden)upcoming(true);});
 setInterval(()=>{if(!document.hidden&&navigator.onLine)upcoming();},30000);
 requestAnimationFrame(hiddenBookings);
 // Handle historic notification routes too; new clicks pass the exact ID directly.
 let linked=false;function deepLink(){if(linked||!root.currentUser)return;const p=new URLSearchParams(location.search);if(p.get('notification')!=='meeting')return;linked=true;if(p.get('meeting'))open(p.get('meeting'),true);else root.openAdminPanel(canReview()?'meetings':'my-bookings');}
 root.addEventListener('citl-profile-loaded',deepLink);setTimeout(deepLink,0);
 root.CITLMeetingUI=Object.freeze({readCatalog,duration,normalize,decorateDetails,open,addDetailsButton,rememberAdminEdit,afterSave,upcoming,weekPicker,locate,hiddenBookings,scrollToBooking,department,kind,status:s=>labels[s]||s});
})(window);
