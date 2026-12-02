(function(root){
  'use strict';
  const days=['Saturday','Sunday','Monday','Tuesday','Wednesday','Thursday','Friday'];
  const labels=['السبت','الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة'];
  const normalize=v=>String(v??'').normalize('NFKC').replace(/[\u064B-\u065F\u0670ـ]/g,'').replace(/[أإآ]/g,'ا').replace(/ى/g,'ي').replace(/\s+/g,' ').trim().toLowerCase();
  const escape=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  function cairo(now=new Date()){
    const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Cairo',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',weekday:'long'}).formatToParts(now).map(p=>[p.type,p.value]));
    return {date:`${parts.year}-${parts.month}-${parts.day}`,day:parts.weekday,minutes:Number(parts.hour)*60+Number(parts.minute)};
  }
  function slot(value){
    const text=String(value||'').replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[–—]/g,'-');
    const tokens=[...text.matchAll(/(\d{1,2}):(\d{2})(?::\d{2})?\s*(AM|PM|ص|م)?/gi)];
    const parse=t=>{let h=Number(t[1]),m=Number(t[2]);if(h>23||m>59)return null;const marker=(t[3]||'').toUpperCase();if(marker){h%=12;if(marker==='PM'||marker==='م')h+=12;}else if(h<7)h+=12;return h*60+m;};
    const start=tokens[0]?parse(tokens[0]):null;let end=tokens[1]?parse(tokens[1]):null;
    if(start!==null && tokens.length===1)end=start+110;
    if(start===null||end===null||end<=start||end>=1440)return {start:null,end:null,label:text||'الوقت غير محدد'};
    const clock=m=>`${String(Math.floor(m/60)).padStart(2,'0')}:${String(m%60).padStart(2,'0')}`;
    return {start,end,label:`${clock(start)} – ${clock(end)}`};
  }
  const day=row=>days.find((d,i)=>normalize(d)===normalize(row.day_of_week)||normalize(labels[i])===normalize(row.day_of_week))||String(row.day_of_week||'');
  function runsOn(row,date){return !(row.study_pauses||[]).some(p=>date>=p.starts_on&&date<=p.ends_on)&&(!row.term_id||(row.term_active===true&&!!date&&date>=row.term_starts_on&&date>=(row.effective_from||row.term_starts_on)&&(!row.term_ends_on||date<=row.term_ends_on)));}
  function actionInfo(row,date=cairo().date){
    if(row?._booking&&(!row._booking.date||row._booking.date===date)){
      const bType=row._booking.type||'meeting';
      return {date,type:'booking_'+bType,role:'booking',bookingType:bType,fromRoom:row.room_name||'',toRoom:'',originalInstructor:'',replacementInstructor:'',reason:row._booking.reason||'',department:row._booking.department||'',organizer:row._booking.organizer||''};
    }
    if(row?._action&&(!row._action.date||row._action.date===date))return row._action;
    if(row?.status==='cancelled'||(Array.isArray(row?.cancelled_dates)&&row.cancelled_dates.includes(date))){
      return {type:'cancel',role:'default',fromRoom:row.room_name||'',toRoom:'',originalInstructor:row.instructor||'',replacementInstructor:'',reason:''};
    }
    return null;
  }
  function applyBookings(rows,bookings,date=cairo().date){
    const list=Array.isArray(rows)?rows:[];
    const items=Array.isArray(bookings)?bookings:[];
    if(!items.length)return list;
    const weekdayNames=['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
    const dayName=weekdayNames[new Date(date+'T12:00:00Z').getUTCDay()]||cairo().day;
    const out=[...list];
    for(const b of items){
      if(!b)continue;
      const roomName=String(b.room_name||b.room_label||'').trim();
      const start=String(b.start_time||'').trim().slice(0,5);
      const end=String(b.end_time||'').trim().slice(0,5);
      if(!roomName||!start||!end)continue;
      if(b.academic_schedule_id!=null&&out.some(r=>String(r.id)===String(b.academic_schedule_id)&&normalize(r.room_name)===normalize(roomName)&&r._action?.role==='moved_in'))continue;
      const bType=String(b.booking_type||'meeting').trim()||'meeting';
      const title=bType==='lecture'
        ? (String(b.course_name||b.title||'محاضرة إضافية').trim())
        : (String(b.title||b.course_name||(bType==='meeting'?'اجتماع':'حجز قاعة')).trim());
      const organizer=String(b.organizer||'').trim();
      const department=String(b.department||'').trim();
      const instructor=bType==='lecture'
        ? (organizer||department||'غير محدد')
        : ([department,organizer].filter(Boolean).join(' · ')||'إدارة الكلية');
      out.push({
        id:'booking:'+String(b.id??Math.random()),
        room_name:roomName,
        day_of_week:dayName,
        time_slot:`${start} - ${end}`,
        course_name:title,
        course_code:'',
        instructor,
        _booking:{date,id:b.id,type:bType,title,department,organizer,reason:String(b.booking_reason||'').trim()}
      });
    }
    return out;
  }
  function applyActions(rows,actions,date=cairo().date){
    const list=Array.isArray(rows)?rows:[];
    const acts=Array.isArray(actions)?actions:[];
    if(!acts.length)return list;
    const bySchedule=new Map();
    for(const a of acts){
      if(!a||a.schedule_id==null)continue;
      if(a.action_date&&String(a.action_date)!==date)continue;
      bySchedule.set(String(a.schedule_id),a);
    }
    if(!bySchedule.size)return list;
    const result=[];
    for(const row of list){
      const a=bySchedule.get(String(row.id));
      if(!a){result.push(row);continue;}
      const type=String(a.action_type||'').trim();
      const fromRoom=String(row.room_name||'').trim();
      const toRoom=String(a.replacement_room||'').trim();
      const origInst=String(row.instructor||'').trim();
      const replInst=String(a.replacement_instructor||'').trim();
      const reason=String(a.reason||'').trim();
      if(type==='cancel'){
        result.push({...row,_action:{date,type:'cancel',role:'default',fromRoom,toRoom:'',originalInstructor:origInst,replacementInstructor:'',reason}});
      }else if(type==='replace'){
        result.push({...row,instructor:replInst||origInst,_action:{date,type:'replace',role:'default',fromRoom,toRoom:'',originalInstructor:origInst,replacementInstructor:replInst||origInst,reason}});
      }else if(type==='move_room'){
        const moved=toRoom&&normalize(toRoom)!==normalize(fromRoom);
        result.push({...row,_action:{date,type:'move_room',role:moved?'moved_out':'default',fromRoom,toRoom:toRoom||fromRoom,originalInstructor:origInst,replacementInstructor:'',reason}});
        if(moved){
          result.push({...row,room_name:toRoom,_action:{date,type:'move_room',role:'moved_in',fromRoom,toRoom,originalInstructor:origInst,replacementInstructor:'',reason}});
        }
      }else if(type==='replace_and_move'){
        const moved=toRoom&&normalize(toRoom)!==normalize(fromRoom);
        const finalInst=replInst||origInst;
        result.push({...row,instructor:finalInst,_action:{date,type:'replace_and_move',role:moved?'moved_out':'default',fromRoom,toRoom:toRoom||fromRoom,originalInstructor:origInst,replacementInstructor:finalInst,reason}});
        if(moved){
          result.push({...row,room_name:toRoom,instructor:finalInst,_action:{date,type:'replace_and_move',role:'moved_in',fromRoom,toRoom,originalInstructor:origInst,replacementInstructor:finalInst,reason}});
        }
      }else{
        const moved=toRoom&&normalize(toRoom)!==normalize(fromRoom);
        const swappedInst=replInst&&normalize(replInst)!==normalize(origInst);
        if(moved||swappedInst){
          const inferredType=moved&&swappedInst?'replace_and_move':moved?'move_room':'replace';
          const finalInst=replInst||origInst;
          result.push({...row,instructor:finalInst,_action:{date,type:inferredType,role:moved?'moved_out':'default',fromRoom,toRoom:moved?toRoom:'',originalInstructor:origInst,replacementInstructor:swappedInst?finalInst:'',reason}});
          if(moved){
            result.push({...row,room_name:toRoom,instructor:finalInst,_action:{date,type:inferredType,role:'moved_in',fromRoom,toRoom,originalInstructor:origInst,replacementInstructor:swappedInst?finalInst:'',reason}});
          }
        }else{
          result.push(row);
        }
      }
    }
    return result;
  }
  function state(row,now=cairo(),date=now.date){
    if((row.study_pauses||[]).some(p=>date>=p.starts_on&&date<=p.ends_on))return 'paused';
    if(!runsOn(row,date))return 'out_of_term';
    const act=actionInfo(row,date);
    if(act?.type==='cancel')return 'cancelled';
    const t=slot(row.time_slot);
    if(day(row)!==now.day||date!==now.date||t.start===null)return act?.role==='moved_out'?'moved_out':'scheduled';
    if(now.minutes>=t.end)return 'ended';
    if(act?.role==='moved_out')return 'moved_out';
    return now.minutes>=t.start?'live':'next';
  }
  function weekDate(weekday,now=cairo()){const d=new Date(now.date+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days.indexOf(weekday)-days.indexOf(now.day));return d.toISOString().slice(0,10);}
  const compare=(a,b)=> (slot(a.time_slot).start??9999)-(slot(b.time_slot).start??9999)||((a._action?.role==='moved_out'?1:0)-(b._action?.role==='moved_out'?1:0))||String(a.course_name||'').localeCompare(String(b.course_name||''),'ar');
  function filter(rows,{query='',room='',weekday=''}={}){
    const words=normalize(query).split(' ').filter(Boolean);
    return rows.filter(r=>(!room||r.room_name===room)&&(!weekday||day(r)===weekday)&&words.every(w=>normalize([r.course_name,r.course_code,r.instructor,r.room_name].join(' ')).includes(w)));
  }
  async function loadAll(client,weekday){
    const rows=[];const size=500;
    for(let offset=0;;offset+=size){
      let q=client.from('academic_schedule').select('*').order('id',{ascending:true}).range(offset,offset+size-1);
      if(weekday)q=q.eq('day_of_week',weekday);
      const {data,error}=await q;if(error)throw error;if(!Array.isArray(data))throw new Error('تعذر قراءة الجداول');
      rows.push(...data);if(data.length<size)return rows;
      if(offset>=100000)throw new Error('حجم الجدول أكبر من حد العرض؛ راجع الإدارة');
    }
  }
  root.CITLStudy=Object.freeze({days,labels,normalize,escape,cairo,slot,day,state,runsOn,weekDate,compare,filter,loadAll,actionInfo,applyActions,applyBookings});
})(window);
