(function(root) {
  'use strict';
  const weeks = new Map(), pending = new Map();
  const consentRequests=new WeakSet();
  const bookingConfirm={title:'مراجعة وقت الاجتماع',confirmText:'تأكيد وقت الاجتماع',color:'bg-[#2A3475] hover:bg-[#20285e]',icon:'fa-calendar-check',iconColor:'text-[#2A3475]',iconBg:'bg-blue-50'};
  let watching = false, generation = 0;
  const invalidate = () => { generation++;weeks.clear(); };
  const dateKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  function weekStart(value = new Date()) {
    const date = new Date(value); date.setHours(12,0,0,0);
    date.setDate(date.getDate() - (date.getDay()+1)%7);
    return date;
  }
  function weekDays(value) {
    const start = weekStart(value);
    return Array.from({length:6},(_,offset)=>{const date=new Date(start);date.setDate(start.getDate()+offset);return date;});
  }
  const minutes = time => Number(time.slice(0,2))*60 + Number(time.slice(3,5));
  function key(room, start) { return room + ':' + dateKey(start); }
  function load(sb, room, start, redraw) {
    if (!room) return;
    if (!watching) {
      watching = true;
      const refresh = () => { invalidate(); if (!document.hidden) redraw(); };
      setInterval(refresh, 60000);
      if (sb.channel) {
        const channel = sb.channel('citl-academic-booking-calendar');
        for (const table of ['academic_schedule','schedule_actions','rooms','academic_terms','citl_study_pauses']) channel.on('postgres_changes',{event:'*',schema:'public',table},refresh);
        channel.subscribe();
      }
      root.addEventListener('online',refresh);
      root.addEventListener('storage',e=>{if(e.key==='citl-schedule-update')refresh();});
      root.addEventListener('citl-schedule-update',refresh);
    }
    const k = key(room,start), cached = weeks.get(k);
    if (pending.has(k)) return pending.get(k);
    if (cached && Date.now()-cached.at<15000) return;
    const version=generation;
    const end = new Date(start); end.setDate(end.getDate()+6);
    pending.set(k, sb.rpc('citl_booking_lectures',{p_room:room,p_from:dateKey(start),p_to:dateKey(end)}).then(({data,error}) => {
      if(version!==generation)return;
      weeks.set(k,{at:Date.now(),rows:error?null:data || [],error:!!error});
    }).catch(() => {if(version===generation)weeks.set(k,{at:Date.now(),rows:null,error:true});}).finally(() => { pending.delete(k); redraw(); }));
    return pending.get(k);
  }
  function rowsFor(room,start,day,from,to) {
    const matched=(weeks.get(key(room,start))?.rows||[]).filter(r=>r.lecture_date===dateKey(day)&&minutes(r.start_time)<to&&minutes(r.end_time)>from);
    const seen=new Set();
    return matched.filter(r=>{
      const sig=`${r.lecture_date}|${String(r.start_time||'').slice(0,5)}|${String(r.end_time||'').slice(0,5)}|${String(r.course_name||'').trim()}`;
      if(seen.has(sig))return false;
      seen.add(sig);
      return true;
    });
  }
  function timeline(room,start,hours,meetings=[],academicRoom=false) {
    const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    const lectures=weeks.get(key(room,start))?.rows||[];
    const paired=academicRoom||lectures.some(r=>minutes(r.start_time)>=510&&minutes(r.start_time)<=1050&&(minutes(r.start_time)-510)%120===0&&minutes(r.end_time)-minutes(r.start_time)===110);
    const cuts=new Set(paired?Array.from({length:5},(_,i)=>[510+i*120,620+i*120]).flat():hours.map(minutes));
    if(hours.length){cuts.add(minutes(hours[0]));cuts.add(minutes(hours[hours.length-1])+60);}
    for(const row of lectures){cuts.add(minutes(row.start_time));cuts.add(minutes(row.end_time));}
    const dates=new Set(weekDays(start).map(dateKey));
    for(const row of meetings)if(dates.has(row.date)&&['confirmed','modification_requested','cancellation_requested'].includes(row.status)){cuts.add(minutes(row.startTime));cuts.add(minutes(row.endTime));}
    const sorted=[...cuts].filter(n=>Number.isFinite(n)&&n>=0&&n<=1440).sort((a,b)=>a-b);
    return sorted.slice(0,-1).map((n,i)=>({start:n,end:sorted[i+1],time:clock(n),endTime:clock(sorted[i+1]),isBreak:paired&&n>=620&&n<1100&&(n-620)%120<10&&sorted[i+1]<=n+10-(n-620)%120}));
  }
  function setTiming(time,duration) {
    for(const [id,value,label]of [['meeting-time',time,time],['duration',String(duration),Math.round(duration*60)+' دقيقة']]){
      const select=document.getElementById(id);if(!select)continue;
      if(![...select.options].some(o=>o.value===value))select.add(new Option(label,value));
      const list=select.closest('.custom-dropdown')?.querySelector('.custom-dropdown-options');
      if(list&&![...list.children].some(o=>o.dataset.value===value)){
        const item=document.createElement('li');item.className='custom-option';item.dataset.value=value;item.textContent=label;
        item.onclick=event=>{event.stopPropagation();root.setDropdownValue(id,value);select.dispatchEvent(new Event('change',{bubbles:true}));list.classList.add('hidden');};list.append(item);
      }
      root.setDropdownValue(id,value);
      const span=select.closest('.custom-dropdown')?.querySelector('.custom-dropdown-display span');if(span)span.textContent=label;
    }
  }
  function paint(cell, sb, room, start, day, time, open, endMinutes=minutes(time)+60) {
    const cached = weeks.get(key(room,start));
    if (!cached || cached.error) {
      cell.textContent = cached?.error ? 'تعذر التحقق من المحاضرات' : 'جاري التحقق…';
      cell.style.cssText += ';font-size:10px;color:#69769b;text-align:center;padding:8px';
      // Submission always rechecks on the server, even if the calendar could not load.
      cell.addEventListener('click',open); return;
    }
    const rows = rowsFor(room,start,day,minutes(time),endMinutes);
    if (!rows.length) { cell.addEventListener('click',open); return; }
    if (cell.querySelector('.meeting-block')) return;
    const block = document.createElement('div');
    block.style.cssText='background:#eef0fa;color:#2A3475;border-right:3px solid #F3A628;margin:4px;padding:7px;border-radius:6px;font-size:10px;line-height:1.6;height:calc(100% - 8px)';
    const title=document.createElement('strong');title.textContent='محجوز لمحاضرة';block.append(title);
    const clock=n=>String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0');
    for (const row of rows) { const line=document.createElement('div');line.append(document.createTextNode((row.course_name||'محاضرة')+' · '));const range=document.createElement('bdi');range.dir='ltr';range.textContent=clock(Math.max(minutes(row.start_time),minutes(time)))+'–'+clock(Math.min(minutes(row.end_time),endMinutes));line.append(range);block.append(line); }
    cell.append(block);
    cell.addEventListener('click',async () => {
      if(root.CITLLectureBookingSlot){
        const selection=await root.CITLLectureBookingSlot.choose(rows,time,clock(endMinutes),dateKey(day));
        if(selection)open(selection);
        return;
      }
      const approved = root.CITLPermissions.can(root.currentUser,'can_approve');
      const message = approved ? 'هذا الموعد محجوز لمحاضرة. هل تريد تجهيز اجتماع بدلًا منها في هذا التاريخ؟ ستؤكد التعارض الحالي عند الحفظ.' : 'هذا الموعد محجوز لمحاضرة. يمكن إرسال طلب اجتماع، ويظل معلقًا حتى يراجعه مسؤول الاعتماد. متابعة؟';
      if (await root.showConfirmDialog(message,{...bookingConfirm,confirmText:'متابعة الطلب'})) open();
    });
  }
  async function check(sb, data, user, confirm = root.showConfirmDialog) {
    consentRequests.delete(data);
    const {data:collisions,error} = await sb.rpc('citl_booking_conflicts',{p_room:data.room_id,p_date:data.date,p_start:data.start_time || data.startTime,p_end:data.end_time || data.endTime});
    if (error || !Array.isArray(collisions)) throw new Error('تعذر التحقق من تعارض المحاضرات؛ لم يُحفظ الحجز. تأكد من تطبيق ملف ربط القاعات.');
    if(data.booking_type==='lecture'&&collisions.length)throw new Error('القاعة مشغولة بمحاضرة في هذا الموعد؛ اختر فترة أخرى.');
    const from=(data.start_time||data.startTime).slice(0,5),to=(data.end_time||data.endTime).slice(0,5);
    const details=root.CITLLectureBookingSlot?.summary(collisions,from,to)||collisions.map(r=>`${r.course_name||'محاضرة'} (${r.start_time.slice(0,5)}–${r.end_time.slice(0,5)})`).join('\n');
    const period='وقت الاجتماع المطلوب: '+from+'–'+to+'\n'+details;
    if(collisions.length){
      const existing=data.id!=null;
      const {data:consent,error:consentError}=await sb.rpc('citl_lecture_time_api149',{p_action:existing?'get':'preview',p_payload:existing?{id:data.id}:{room_id:data.room_id,date:data.date,start_time:from,end_time:to}});
      if(consentError)throw new Error(consentError.code==='PGRST202'?'يلزم تثبيت تصحيح موافقة المحاضر SQL149 قبل تقديم الطلب.':consentError.message||'تعذر التحقق من موافقة المحاضر؛ لم يتم الحفظ.');
      if(!existing){
        if(!consent?.requires_lecturer_consent)throw new Error('تغير الجدول أثناء الفحص؛ حدّث القاعة وأعد المحاولة.');
        if(!await confirm(period+'\nسيصل الطلب للمحاضر أولًا، ثم لمسؤول الحجوزات بعد موافقته. لا يُحجز الوقت قبل الموافقتين.',{...bookingConfirm,confirmText:'إرسال طلب الموافقة'}))throw new Error('تم إلغاء الطلب');
        consentRequests.add(data);return {academic_override:null};
      }
      if(consent?.state!=='approved')throw new Error(consent?.state==='rejected'?'رفض المحاضر الطلب؛ لا يمكن اعتماد الحجز.':'يلزم موافقة المحاضر أولًا. افتح «موافقة المحاضر» في تفاصيل الحجز.');
    }
    if (!root.CITLPermissions.can(user,'can_approve')) {
      if (collisions.length && !await confirm(period+'\nهل تريد إرسال الطلب لمراجعة مسؤول الاعتماد؟ لن يصبح حجزًا مؤكدًا الآن.',{...bookingConfirm,confirmText:'إرسال الطلب'})) throw new Error('تم إلغاء الطلب');
      return {};
    }
    if (!collisions.length) return {academic_override:null};
    if (!await confirm(period+'\nهل تعتمد تخصيص هذا الوقت فقط للاجتماع في هذه القاعة وهذا اليوم؟ باقي الوقت محفوظ للمحاضرة.',bookingConfirm)) throw new Error('تم إلغاء الحفظ؛ المحاضرة لم تتغير');
    return {academic_override:collisions};
  }
  async function roomSelect(sb, selected='') {
    let select=document.getElementById('room-edit-academic');
    if (!select) {
      const name=document.getElementById('room-edit-name'); if (!name) return;
      const wrapper=document.createElement('div');const label=document.createElement('label');label.htmlFor='room-edit-academic';label.textContent='ربط القاعة بالجدول الدراسي';label.className='block text-sm font-bold text-gray-600 mb-1';
      select=document.createElement('select');select.id='room-edit-academic';select.className='w-full border rounded-xl px-3 py-2 font-bold';wrapper.append(label,select);name.parentElement.after(wrapper);
    }
    select.dataset.selection=selected;select.disabled=true;
    const {data,error}=await sb.rpc('citl_booking_room_names');
    if (select.dataset.selection!==selected) return;
    if (error) { select.replaceChildren(new Option('تعذر تحميل قاعات الجدول — أعد فتح التبويب','')); return; }
    select.replaceChildren(new Option('بدون ربط دراسي',''));
    const names=new Set((data || []).map(r=>r.room_name));if(selected) names.add(selected);
    for(const name of [...names].sort((a,b)=>a.localeCompare(b,'ar'))) select.add(new Option(name,name));
    select.value=selected;select.disabled=false;select.dispatchEvent(new Event('change',{bubbles:true}));
  }
  root.CITLAcademicBooking=Object.freeze({load,paint,check,roomSelect,dateKey,weekStart,weekDays,rowsFor,timeline,setTiming,invalidate,needsConsent:data=>consentRequests.has(data)});
})(window);
