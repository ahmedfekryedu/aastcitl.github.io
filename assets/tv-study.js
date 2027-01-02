(function(root){
  'use strict';
  const M=root.CITLStudy,cacheKey='citl-tv-study-day-v1';
  let config={},playlist=[],lastGood=null,stale=false,currentKey='',posterOffset=0,posterTotal=0,adsPerCycle=0;
  let lastMarkup='',qrImage=null;
  const storage={get(key){try{return JSON.parse(localStorage.getItem(key)||'null');}catch(_){return null;}},set(key,v){try{localStorage.setItem(key,JSON.stringify(v));}catch(_){}}};
  const en=()=>root.__CITL_UI_LANG__==='en';
  const L=(ar,enTxt)=>en()?enTxt:ar;
  const clamp=(v,lo,hi,fallback)=>Number.isFinite(Number(v))?Math.min(hi,Math.max(lo,Number(v))):fallback;
  function configure(value){config={roomWindows:value?.studyRoomWindows||{},enabled:value?.studyEnhancedDisplayEnabled!==false,rows:clamp(value?.studyRowsPerPage,2,5,4),every:clamp(value?.studySlidesPerPoster,1,6,2),mode:value?.studyRotationMode==='grouped'?'grouped':'interleaved',adaptive:value?.studyAdaptiveDuration!==false};}
  function accept(result,date){
    if(!result.error&&Array.isArray(result.data)){lastGood={date,at:Date.now(),rows:result.data};stale=false;storage.set(cacheKey,lastGood);return result.data;}
    stale=true;const cached=lastGood?.date===date?lastGood:storage.get(cacheKey);
    if(cached?.date===date&&Array.isArray(cached.rows)){lastGood=cached;return cached.rows;}
    lastGood=null;return [];
  }
  function status(){
    if(!stale)return '';
    const time=lastGood?new Date(lastGood.at).toLocaleTimeString('ar-EG',{timeZone:'Africa/Cairo',hour:'2-digit',minute:'2-digit'}):'';
    return `<div class="study-sync" role="status"><i class="fas fa-wifi" aria-hidden="true"></i> ${(root.navigator.onLine===false?L('الجهاز غير متصل بالإنترنت','Device is offline'):L('تعذر تحديث الجداول مؤقتًا','Could not update schedules temporarily'))+(lastGood?L(' · نعرض آخر تحديث اليوم ',' · Last update today ')+M.escape(time):L(' · جارٍ إعادة المحاولة',' · Retrying'))}</div>`;
  }
  function formatDurationAr(totalMins){
    const m=Math.max(0,Math.round(totalMins));
    const minWord=n=>en()?(n===1?'minute':`${n} minutes`):(n===1?'دقيقة':n===2?'دقيقتين':(n>=3&&n<=10)?`${n} دقائق`:`${n} دقيقة`);
    const hrWord=n=>en()?(n===1?'hour':`${n} hours`):(n===1?'ساعة':n===2?'ساعتين':(n>=3&&n<=10)?`${n} ساعات`:`${n} ساعة`);
    if(m<60)return minWord(m);
    const h=Math.floor(m/60),rem=m%60;
    return rem?`${hrWord(h)} ${en()?'and':'و'} ${minWord(rem)}`:hrWord(h);
  }
  function isStartingSoon(row,now){
    if(M.state(row,now)!=='next')return false;
    const t=M.slot(row.time_slot);
    if(t.start===null)return false;
    const diff=t.start-now.minutes;
    return diff>0&&diff<=15;
  }
  function liveProgressPct(row,now){
    const t=M.slot(row.time_slot);
    if(t.start===null||t.end===null||t.end<=t.start)return 0;
    return Math.max(3,Math.min(100,Math.round(((now.minutes-t.start)/(t.end-t.start))*100)));
  }
  function capacity(){const h=document.getElementById('content-container')?.clientHeight||1100;return Math.min(config.enabled?(config.rows||4):5,Math.max(2,Math.floor((h-330)/125)));}
  function build(rooms,data,posters){
    const now=M.cairo(),limit=capacity(),pages=[];
    posters=posters.filter(p=>root.CITLDisplayDates.allows(p,now.date));
    rooms=rooms.filter(room=>root.CITLDisplayDates.allows(config.roomWindows?.[room],now.date));
    for(const room of rooms){
      const rows=(data[room]||[]).filter(r=>M.day(r)===now.day&&M.runsOn(r,now.date)&&M.state(r,now)!=='ended').sort(M.compare);
      const box=document.getElementById('content-container');
      const subjectWidth=Math.max(160,(box?.clientWidth||1080)-365);
      const needed=Math.max(125,...rows.map(r=>75+Math.ceil(String(r.course_name||'').length/Math.max(12,Math.floor(subjectWidth/16)))*42+Math.ceil(String(r.instructor||'').length/Math.max(15,Math.floor(subjectWidth/12)))*33));
      const roomLimit=Math.min(limit,Math.max(1,Math.floor(((box?.clientHeight||1100)-360)/needed)));
      for(let p=0;p<Math.ceil(rows.length/roomLimit);p++)pages.push({kind:'study',key:`room:${room}:${p}`,room,rows:rows.slice(p*roomLimit,(p+1)*roomLimit),all:rows,page:p+1,total:Math.ceil(rows.length/roomLimit)});
    }
    const roomSet=new Set(rooms.map(rm=>M.normalize(rm)));
    const modSeen=new Set(),modAll=[];
    for(const room of rooms){
      for(const r of (data[room]||[])){
        if(M.day(r)!==now.day||!M.runsOn(r,now.date))continue;
        const act=M.actionInfo(r,now.date);
        if(!act)continue;
        if(act.role==='moved_in'&&roomSet.has(M.normalize(act.fromRoom)))continue;
        const uid=`${r.id??''}:${act.type}:${act.fromRoom}:${act.toRoom}`;
        if(modSeen.has(uid))continue;
        modSeen.add(uid);
        modAll.push({...r,_room:act.fromRoom||room,_act:act});
      }
    }
    modAll.sort((a,b)=>M.compare(a,b)||String(a._room||'').localeCompare(String(b._room||''),'en'));
    const modPages=[];
    if(modAll.length){
      const box=document.getElementById('content-container');
      const modLimit=Math.min(Math.max(limit+1,5),Math.max(2,Math.floor(((box?.clientHeight||1100)-290)/122)));
      const totalModPages=Math.ceil(modAll.length/modLimit);
      for(let p=0;p<totalModPages;p++)modPages.push({kind:'study-modifications',key:`study-modifications:${p}`,rows:modAll.slice(p*modLimit,(p+1)*modLimit),all:modAll,page:p+1,total:totalModPages});
    }
    if (!pages.length && !modPages.length && rooms.length) {
      const ended = rooms.some(room => (data[room] || []).some(r => M.day(r) === now.day && M.state(r,now) === 'ended'));
      pages.push({kind:'study-end',key:'study-day-status',ended});
    }
    posterTotal=posters.length;
    const ads=posters.map((poster,i)=>({kind:'poster',key:`poster:${poster.id??i}`,poster,index:i,total:posters.length}));
    if(!pages.length){playlist=[...ads,...modPages];}
    else if(!config.enabled||config.mode==='grouped'||!ads.length){playlist=[...pages,...ads,...modPages];}
    else{
      // Keep all academic pages once per cycle, while rotating every poster fairly across cycles.
      playlist=[];let ad=posterOffset;
      pages.forEach((page,i)=>{playlist.push(page);if((i+1)%config.every===0||i===pages.length-1)playlist.push({...ads[ad++%ads.length],key:ads[(ad-1)%ads.length].key+':slot:'+i});});
      playlist.push(...modPages);
    }
    adsPerCycle=playlist.filter(p=>p.kind==='poster').length;
    let index=playlist.findIndex(p=>p.key===currentKey);
    if(index<0&&currentKey.startsWith('poster:')){
      const pid=currentKey.split(':')[1];
      index=playlist.findIndex(p=>p.kind==='poster'&&(p.key===`poster:${pid}`||p.key.startsWith(`poster:${pid}:`)));
    }
    return index>=0?index:0;
  }
  function nextCycle(){posterOffset+=Math.max(1,adsPerCycle);}
  function focus(row,title,now){
    const isLive=en()?(title==='Now'):title==='الآن';
    const icon=isLive?'fa-broadcast-tower':'fa-forward';
    let countdownHtml='';
    let soon=false;
    if(row){
      const t=M.slot(row.time_slot);
      if(isLive&&t.end!==null){
        const rem=t.end-now.minutes;
        const txt=rem>0?L(`متبقي ${formatDurationAr(rem)}`,`${formatDurationAr(rem)} remaining`):L('تنتهي الآن','Ends now');
        countdownHtml=`<span class="study-focus-countdown live"><i class="fas fa-hourglass-half" aria-hidden="true"></i> ${txt}</span>`;
      }else if(!isLive&&t.start!==null){
        const diff=t.start-now.minutes;
        soon=diff>0&&diff<=15;
        const txt=diff>0?L(`تبدأ بعد ${formatDurationAr(diff)}`,`Starts in ${formatDurationAr(diff)}`):L('تبدأ الآن','Starts now');
        countdownHtml=`<span class="study-focus-countdown ${soon?'soon':'next'}"><i class="fas fa-hourglass-start" aria-hidden="true"></i> ${txt}</span>`;
      }
    }
    const badge=isLive
      ?(row?(countdownHtml||`<span class="study-focus-pill live"><i class="fas fa-circle" aria-hidden="true"></i> ${L('الآن','Now')}</span>`):`<span class="study-focus-pill idle">${L('متاحة','Available')}</span>`)
      :(row?(countdownHtml||`<span class="study-focus-pill next"><i class="fas fa-clock" aria-hidden="true"></i> ${L('التالي','Next')}</span>`):`<span class="study-focus-pill next"><i class="fas fa-clock" aria-hidden="true"></i> ${L('التالي','Next')}</span>`);
    const cardClass=isLive?(row?'study-focus-live':'study-focus-idle'):(soon?'study-focus-soon':'study-focus-next');
    const focusBar=(isLive&&row)?`<div class="study-focus-progress" aria-hidden="true"><div class="study-focus-progress-fill" style="width:${liveProgressPct(row,now)}%"></div></div>`:'';
    return `<div class="study-focus ${cardClass}">
      <div class="study-focus-top"><span class="study-focus-label"><i class="fas ${icon}" aria-hidden="true"></i> ${title}</span>${badge}</div>
      <strong>${row?M.escape(row.course_name):isLive?L('القاعة متاحة حاليًا','The room is available now'):L('لا توجد محاضرات تالية','No upcoming lectures')}</strong>
      <div class="study-focus-meta">${row?`<small class="study-focus-time" dir="ltr"><i class="far fa-clock" aria-hidden="true"></i> ${M.escape(M.slot(row.time_slot).label)}</small>${row.instructor?`<span class="study-focus-inst"><i class="fas fa-user-tie" aria-hidden="true"></i> ${M.escape(row.instructor)}</span>`:''}`:`<span class="study-focus-inst">${isLive?L('جاهزة للاستخدام أو انتظار المحاضرة القادمة','Ready for use or waiting for the next lecture'):L('انتهت باقي الفترات المجدولة','All remaining scheduled periods have ended')}</span>`}</div>
      ${focusBar}
    </div>`;
  }
  function ensureActionStyles(){
    if(document.getElementById('tv-study-actions-style'))return;
    const st=document.createElement('style');st.id='tv-study-actions-style';
    st.textContent=`
      .study-act-chip{display:inline-flex;align-items:center;gap:5px;padding:3px 9px;border-radius:999px;font-size:.78rem;font-weight:900;white-space:nowrap;}
      .study-act-chip.is-cancel{background:#fee2e2;color:#b91c1c;border:1px solid #fca5a5;}
      .study-act-chip.is-move{background:#ffedd5;color:#c2410c;border:1px solid #fdba74;}
      .study-act-chip.is-replace{background:#dbeafe;color:#1d4ed8;border:1px solid #93c5fd;}
      .study-act-chip.is-both{background:#f3e8ff;color:#6d28d9;border:1px solid #d8b4fe;}
      .study-act-chip.is-booking-meeting{background:#eef2ff;color:#2A3475;border:1px solid #c7d2fe;}
      .study-act-chip.is-booking-lecture{background:#ecfdf5;color:#065f46;border:1px solid #a7f3d0;}
      .study-act-chip.is-booking-other{background:#fef3c7;color:#92400e;border:1px solid #fcd34d;}
      .study-row.study-has-booking{border-right:5px solid #2A3475!important;}
      .study-row.study-moved_out{border-color:#fdba74!important;border-right:5px solid #ea580c!important;background:linear-gradient(180deg,#fffaf5 0%,#fff7ed 100%)!important;}
      .study-row.study-moved_out .study-time{background:#ffedd5!important;color:#9a3412!important;}
      .study-row.study-moved_out .study-state{background:#ea580c!important;color:#fff!important;}
      .study-row.study-has-replace{border-right:5px solid #2563eb!important;}
      .study-row.study-has-moved_in{border-right:5px solid #d97706!important;}
      .study-mod-screen .study-heading{background:linear-gradient(135deg,#fffbeb 0%,#ffffff 55%,#eef2ff 100%)!important;border-bottom:2px solid #F3A628!important;}
      .study-mod-pill{display:inline-flex;align-items:center;gap:6px;padding:5px 12px;border-radius:999px;background:#2A3475;color:#F3A628;border:1px solid rgba(243,166,40,.45);font-size:.82rem;font-weight:900;}
      .study-mod-row{border-right-width:6px!important;}
      .study-mod-row.mod-cancel{border-color:#fecaca!important;border-right-color:#dc2626!important;background:linear-gradient(180deg,#ffffff 0%,#fff8f8 100%)!important;}
      .study-mod-row.mod-cancel .study-time{background:#fee2e2!important;color:#991b1b!important;}
      .study-mod-row.mod-move_room{border-color:#fed7aa!important;border-right-color:#ea580c!important;background:linear-gradient(180deg,#ffffff 0%,#fffaf5 100%)!important;}
      .study-mod-row.mod-move_room .study-time{background:#ffedd5!important;color:#9a3412!important;}
      .study-mod-row.mod-replace{border-color:#bfdbfe!important;border-right-color:#2563eb!important;background:linear-gradient(180deg,#ffffff 0%,#f8fbff 100%)!important;}
      .study-mod-row.mod-replace .study-time{background:#dbeafe!important;color:#1e40af!important;}
      .study-mod-row.mod-replace_and_move{border-color:#e9d5ff!important;border-right-color:#7c3aed!important;background:linear-gradient(180deg,#ffffff 0%,#faf5ff 100%)!important;}
      .study-mod-row.mod-replace_and_move .study-time{background:#f3e8ff!important;color:#5b21b6!important;}
      .study-mod-badge{display:inline-flex;align-items:center;justify-content:center;gap:6px;padding:7px 13px;border-radius:999px;font-weight:900;font-size:clamp(12px,1.02vw,16px);white-space:nowrap;color:#fff;}
      .study-mod-badge.mod-cancel{background:#dc2626;}
      .study-mod-badge.mod-move_room{background:#ea580c;}
      .study-mod-badge.mod-replace{background:#2563eb;}
      .study-mod-badge.mod-replace_and_move{background:#7c3aed;}
      .study-mod-row.mod-booking_meeting{border-color:#c7d2fe!important;border-right-color:#2A3475!important;background:linear-gradient(180deg,#ffffff 0%,#f5f7ff 100%)!important;}
      .study-mod-row.mod-booking_meeting .study-time{background:#eef2ff!important;color:#2A3475!important;}
      .study-mod-badge.mod-booking_meeting{background:#2A3475;color:#F3A628;border:1px solid rgba(243,166,40,.45);}
      .study-mod-row.mod-booking_lecture{border-color:#a7f3d0!important;border-right-color:#059669!important;background:linear-gradient(180deg,#ffffff 0%,#f0fdf4 100%)!important;}
      .study-mod-row.mod-booking_lecture .study-time{background:#d1fae5!important;color:#065f46!important;}
      .study-mod-badge.mod-booking_lecture{background:#059669;}
      .study-mod-row.mod-booking_other{border-color:#fde68a!important;border-right-color:#d97706!important;background:linear-gradient(180deg,#ffffff 0%,#fffbeb 100%)!important;}
      .study-mod-row.mod-booking_other .study-time{background:#fef3c7!important;color:#92400e!important;}
      .study-mod-badge.mod-booking_other{background:#d97706;}
      .study-mod-loc{display:inline-flex;align-items:center;gap:6px;padding:3px 10px;border-radius:10px;background:#2A3475;color:#fff;border:1.5px solid #F3A628;font-weight:900;font-size:.82rem;}
      .study-mod-loc i{color:#F3A628;}
    `;
    document.head.append(st);
  }
  function actionMetaBadge(act){
    if(!act)return '';
    if(act.type==='cancel')return `<span class="study-act-chip is-cancel"><i class="fas fa-ban" aria-hidden="true"></i> ${L('محاضرة ملغاة','Cancelled lecture')}</span>`;
    if(act.type==='move_room'){
      return act.role==='moved_out'
        ? `<span class="study-act-chip is-move"><i class="fas fa-arrow-left" aria-hidden="true"></i> ${L('نُقلت إلى قاعة','Moved to room')} <bdi dir="auto">${M.escape(act.toRoom)}</bdi></span>`
        : `<span class="study-act-chip is-move"><i class="fas fa-sign-in-alt" aria-hidden="true"></i> ${L('منقولة من قاعة','Moved from room')} <bdi dir="auto">${M.escape(act.fromRoom)}</bdi></span>`;
    }
    if(act.type==='replace'){
      const prev=act.originalInstructor&&act.originalInstructor!==act.replacementInstructor?L(` (بدلاً من ${M.escape(act.originalInstructor)})`,` (instead of ${M.escape(act.originalInstructor)})`):'';
      return `<span class="study-act-chip is-replace"><i class="fas fa-user-check" aria-hidden="true"></i> ${L('إحلال محاضر','Instructor replacement')}${prev}</span>`;
    }
    if(act.type==='replace_and_move'){
      const roomTxt=act.role==='moved_out'?L(`نُقلت لقاعة ${M.escape(act.toRoom)}`,`Moved to room ${M.escape(act.toRoom)}`):L(`منقولة من قاعة ${M.escape(act.fromRoom)}`,`Moved from room ${M.escape(act.fromRoom)}`);
      return `<span class="study-act-chip is-both"><i class="fas fa-exchange-alt" aria-hidden="true"></i> ${L('إحلال','Replacement')} · ${roomTxt}</span>`;
    }
    if(act.type==='booking_meeting')return `<span class="study-act-chip is-booking-meeting"><i class="fas fa-users" aria-hidden="true"></i> ${L('حجز اجتماع','Meeting booking')}</span>`;
    if(act.type==='booking_lecture')return `<span class="study-act-chip is-booking-lecture"><i class="fas fa-chalkboard-teacher" aria-hidden="true"></i> ${L('حجز محاضرة','Lecture booking')}</span>`;
    if(act.type==='booking_other')return `<span class="study-act-chip is-booking-other"><i class="fas fa-calendar-check" aria-hidden="true"></i> ${L('حجز قاعة','Room booking')}</span>`;
    return '';
  }
  function renderRoom(page,container){
    ensureActionStyles();
    const now=M.cairo(),all=page.all,live=all.find(r=>M.state(r,now)==='live'),next=all.find(r=>M.state(r,now)==='next');
    const formattedDate=new Intl.DateTimeFormat(en()?'en-GB':'ar-EG',{timeZone:'Africa/Cairo',weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(new Date());
    const labels=en()?{live:'Live Now',next:'Upcoming',soon:'Starting Soon',cancelled:'Cancelled',moved_out:'Moved to another room',scheduled:'Scheduled',ended:'Ended'}:{live:'جارية الآن',next:'قادمة',soon:'تبدأ قريباً',cancelled:'ملغاة',moved_out:'نُقلت لقاعة أخرى',scheduled:'مجدولة',ended:'انتهت'};
    const icons={live:'fa-circle-play',next:'fa-clock',soon:'fa-hourglass-half',cancelled:'fa-ban',moved_out:'fa-arrow-left',scheduled:'fa-calendar-check',ended:'fa-check'};
    const roomBadge=live
      ? `<span class="study-room-pill is-live"><span class="study-dot"></span> ${L('مشغولة الآن','Busy now')}</span>`
      : `<span class="study-room-pill is-free"><i class="fas fa-check-circle" aria-hidden="true"></i> ${L('متاحة الآن','Available now')}</span>`;
    const markup=`<section class="room-card study-screen study-pro">
      <header class="study-heading">
        <div class="study-heading-main">
          <div class="study-qr-box"><canvas id="study-tv-qr" aria-label="${L('امسح لعرض جداول اليوم لكل القاعات على هاتفك','Scan to view today schedules for all rooms on your phone')}"></canvas><span class="study-qr-cap">${L('امسح للجدول','Scan for schedule')}</span></div>
          <div class="study-heading-title">
            <div class="study-kicker-row">${roomBadge}<span class="study-count-chip"><i class="fas fa-list-ul" aria-hidden="true"></i> ${all.length} ${L('متبقية اليوم','remaining today')}</span></div>
            <h2><i class="fas fa-door-open study-room-ico" aria-hidden="true"></i> ${L('قاعة','Room')} <bdi dir="auto">${M.escape(page.room)}</bdi></h2>
            <div class="study-date"><i class="fas fa-calendar-day" aria-hidden="true"></i><span>${en()?M.escape(formattedDate):'يوم '+M.escape(formattedDate)}</span></div>
          </div>
        </div>
        ${page.total>1?`<div class="study-page"><i class="fas fa-layer-group" aria-hidden="true"></i><span>${en()?`Page ${page.page} of ${page.total}`:`صفحة ${page.page} من ${page.total}`}</span></div>`:''}
      </header>
      ${status()}<div class="study-focus-grid">${focus(live,en()?'Now':'الآن',now)}${focus(next,en()?'Next':'التالي',now)}</div>
      <div class="study-table-head"><span><i class="far fa-clock" aria-hidden="true"></i> ${L('التوقيت','Time')}</span><span><i class="fas fa-book-open" aria-hidden="true"></i> ${L('المقرر والمحاضر','Course & Instructor')}</span><span><i class="fas fa-signal" aria-hidden="true"></i> ${L('الحالة','Status')}</span></div>
      <div class="study-rows" style="--study-count:${page.rows.length}">${page.rows.map((row,idx)=>{const rawState=M.state(row,now);const act=M.actionInfo(row,now.date);const soon=isStartingSoon(row,now);const stateKey=soon?'soon':rawState;const pct=rawState==='live'?liveProgressPct(row,now):0;const liveRemMins=rawState==='live'&&M.slot(row.time_slot).end!==null?(M.slot(row.time_slot).end-now.minutes):0;const liveRemTxt=liveRemMins>0?L(`متبقي ${formatDurationAr(liveRemMins)}`,`${formatDurationAr(liveRemMins)} remaining`):L('تنتهي الآن','Ends now');const inlineLiveBar=rawState==='live'?`<div class="study-live-meter" aria-label="${liveRemTxt}"><div class="study-live-meter-track"><div class="study-live-meter-fill" style="width:${pct}%"></div></div><span class="study-live-meter-pct"><i class="fas fa-hourglass-half" aria-hidden="true"></i> ${liveRemTxt}</span></div>`:'';const bottomLiveBar=rawState==='live'?`<div class="study-live-progress" aria-hidden="true"><div class="study-live-progress-fill" style="width:${pct}%"></div></div>`:'';const codeHtml=row.course_code?`<small class="study-code-pill" dir="auto"><i class="fas fa-hashtag" aria-hidden="true"></i> ${M.escape(row.course_code)}</small>`:'';const actBadge=actionMetaBadge(act);const extraCls=(act?.type==='replace'||act?.type==='replace_and_move'?' study-has-replace':'')+(act?.role==='moved_in'?' study-has-moved_in':'')+(act?.role==='booking'?' study-has-booking':'');const stateLabel=rawState==='moved_out'&&act?.toRoom?L(`نُقلت إلى ${M.escape(act.toRoom)}`,`Moved to ${M.escape(act.toRoom)}`):labels[stateKey];return `<article class="study-row study-${rawState}${soon?' study-soon':''}${extraCls}" style="--row-delay:${idx*55}ms"><div class="study-time" dir="ltr">${M.escape(M.slot(row.time_slot).label).replace(' – ','<br><span>'+L('إلى','to')+'</span><br>')}</div><div class="study-subject"><h3>${M.escape(row.course_name||L('مقرر غير مسمى','Unnamed course'))}</h3><div class="study-subject-meta"><p><span class="study-inst-ico"><i class="fas fa-user-tie" aria-hidden="true"></i></span><span>${M.escape(row.instructor||L('المحاضر غير محدد','Instructor not specified'))}</span></p>${codeHtml}${actBadge}</div>${inlineLiveBar}</div><span class="study-state"><i class="fas ${icons[stateKey]||'fa-clock'}" aria-hidden="true"></i> ${stateLabel}</span>${bottomLiveBar}</article>`;}).join('')}</div>
      <div class="study-screen-foot"><span><i class="fas fa-university" aria-hidden="true"></i> ${L(`جدول القاعة · ${all.length} محاضرات متبقية`,`Room schedule · ${all.length} remaining lectures`)}</span></div>
    </section>`;
    if(lastMarkup===markup&&container.querySelector('.study-rows')){const card=container.firstElementChild;card.style.opacity='';card.style.transform='';return;}
    lastMarkup=markup;container.innerHTML=markup;
    drawStudyQr();
  }
  function renderModificationsSummary(page,container){
    ensureActionStyles();
    const formattedDate=new Intl.DateTimeFormat('ar-EG',{timeZone:'Africa/Cairo',weekday:'long',year:'numeric',month:'long',day:'numeric'}).format(new Date());
    const typeMeta=en()?{
      cancel:{label:'Lecture Cancellation',icon:'fa-ban'},
      move_room:{label:'Room Change',icon:'fa-exchange-alt'},
      replace:{label:'Instructor Replacement',icon:'fa-user-check'},
      replace_and_move:{label:'Replacement & Room Change',icon:'fa-random'},
      booking_meeting:{label:'Meeting Booking',icon:'fa-users'},
      booking_lecture:{label:'Lecture Booking',icon:'fa-chalkboard-teacher'},
      booking_other:{label:'Room Booking',icon:'fa-calendar-check'}
    }:{
      cancel:{label:'إلغاء محاضرة',icon:'fa-ban'},
      move_room:{label:'تغيير قاعة',icon:'fa-exchange-alt'},
      replace:{label:'إحلال محاضر',icon:'fa-user-check'},
      replace_and_move:{label:'إحلال وتغيير قاعة',icon:'fa-random'},
      booking_meeting:{label:'حجز اجتماع',icon:'fa-users'},
      booking_lecture:{label:'حجز محاضرة',icon:'fa-chalkboard-teacher'},
      booking_other:{label:'حجز قاعة',icon:'fa-calendar-check'}
    };
    const markup=`<section class="room-card study-screen study-pro study-mod-screen">
      <header class="study-heading">
        <div class="study-heading-main">
          <div class="study-qr-box"><canvas id="study-tv-qr" aria-label="${L('امسح لعرض جداول اليوم لكل القاعات على هاتفك','Scan to view today schedules for all rooms on your phone')}"></canvas><span class="study-qr-cap">${L('امسح للجدول','Scan for schedule')}</span></div>
          <div class="study-heading-title">
            <div class="study-kicker-row"><span class="study-mod-pill"><i class="fas fa-bell" aria-hidden="true"></i> ${L('تحديثات وحجوزات اليوم','Today updates & bookings')}</span><span class="study-count-chip"><i class="fas fa-list-ul" aria-hidden="true"></i> ${page.all.length} ${L('تحديثات وحجوزات','updates & bookings')}</span></div>
            <h2><i class="fas fa-clipboard-list" style="color:#2A3475" aria-hidden="true"></i> ${L('تنبيهات وتعديلات وحجوزات القاعات اليوم','Today room alerts, changes & bookings')}</h2>
            <div class="study-date"><i class="fas fa-calendar-day" aria-hidden="true"></i><span>${en()?M.escape(formattedDate):'يوم '+M.escape(formattedDate)}</span></div>
          </div>
        </div>
        ${page.total>1?`<div class="study-page"><i class="fas fa-layer-group" aria-hidden="true"></i><span>${en()?`Page ${page.page} of ${page.total}`:`صفحة ${page.page} من ${page.total}`}</span></div>`:''}
      </header>
      ${status()}
      <div class="study-table-head"><span><i class="far fa-clock" aria-hidden="true"></i> ${L('التوقيت','Time')}</span><span><i class="fas fa-book-open" aria-hidden="true"></i> ${L('المقرر والتفاصيل','Course & Details')}</span><span><i class="fas fa-info-circle" aria-hidden="true"></i> ${L('نوع التعديل','Change Type')}</span></div>
      <div class="study-rows" style="--study-count:${page.rows.length}">${page.rows.map((row,idx)=>{
        const act=row._act||M.actionInfo(row)|| {type:'cancel',fromRoom:row._room||row.room_name||''};
        const meta=typeMeta[act.type]||typeMeta.cancel;
        const codeHtml=row.course_code?`<small class="study-code-pill" dir="auto"><i class="fas fa-hashtag" aria-hidden="true"></i> ${M.escape(row.course_code)}</small>`:'';
        const locHtml=(act.type==='move_room'||act.type==='replace_and_move')&&act.toRoom
          ? `<span class="study-mod-loc"><i class="fas fa-door-open" aria-hidden="true"></i> ${en()?`From room <bdi dir="auto">${M.escape(act.fromRoom)}</bdi> → to room <bdi dir="auto">${M.escape(act.toRoom)}</bdi>`:`من قاعة <bdi dir="auto">${M.escape(act.fromRoom)}</bdi> ← إلى قاعة <bdi dir="auto">${M.escape(act.toRoom)}</bdi>`}</span>`
          : `<span class="study-mod-loc"><i class="fas fa-door-open" aria-hidden="true"></i> ${L('قاعة','Room')} <bdi dir="auto">${M.escape(act.fromRoom||row._room||'')}</bdi></span>`;
        const instText=(act.type==='replace'||act.type==='replace_and_move')&&act.originalInstructor&&act.originalInstructor!==row.instructor
          ? (en()?`${row.instructor} (instead of ${act.originalInstructor})`:`${row.instructor} (بدلاً من ${act.originalInstructor})`)
          : (row.instructor||L('المحاضر غير محدد','Instructor not specified'));
        return `<article class="study-row study-mod-row mod-${M.escape(act.type)}" style="--row-delay:${idx*55}ms"><div class="study-time" dir="ltr">${M.escape(M.slot(row.time_slot).label).replace(' – ','<br><span>'+L('إلى','to')+'</span><br>')}</div><div class="study-subject"><h3>${M.escape(row.course_name||L('مقرر غير مسمى','Unnamed course'))}</h3><div class="study-subject-meta"><p><span class="study-inst-ico"><i class="fas fa-user-tie" aria-hidden="true"></i></span><span>${M.escape(instText)}</span></p>${codeHtml}${locHtml}</div></div><span class="study-mod-badge mod-${M.escape(act.type)}"><i class="fas ${meta.icon}" aria-hidden="true"></i> ${meta.label}</span></article>`;
      }).join('')}</div>
      <div class="study-screen-foot"><span><i class="fas fa-university" aria-hidden="true"></i> ${L('ملخص الإلغاءات ونقل القاعات والإحلال · نهاية دورة القاعات','Summary of cancellations, room moves & replacements · End of rooms cycle')}</span></div>
    </section>`;
    if(lastMarkup===markup&&container.querySelector('.study-mod-screen')){const card=container.firstElementChild;card.style.opacity='';card.style.transform='';return;}
    lastMarkup=markup;container.innerHTML=markup;
    drawStudyQr();
  }
  function drawStudyQr(){
    const url=new URL('/study/',location.origin);url.searchParams.set('day','today');
    const canvas=document.getElementById('study-tv-qr');
    if(!canvas)return;
    if(qrImage){canvas.width=qrImage.width;canvas.height=qrImage.height;canvas.getContext('2d').drawImage(qrImage,0,0);return;}
    if(root.QRCode)root.QRCode.toCanvas(canvas,url.href,{width:156,margin:4,errorCorrectionLevel:'M',color:{dark:'#101630',light:'#ffffff'}},error=>{if(error){const fallback=document.createElement('span');fallback.className='study-qr-error';fallback.textContent=L('تعذر تحميل الرمز','Could not load the code');canvas.replaceWith(fallback);}else{qrImage=document.createElement('canvas');qrImage.width=canvas.width;qrImage.height=canvas.height;qrImage.getContext('2d').drawImage(canvas,0,0);}});
  }
  function render(index,container,roomMs,posterMs,showPoster){
    const page=playlist[index%Math.max(playlist.length,1)];
    if(!page){const markup=`<section class="room-card study-screen study-empty"><h2>${L('لا توجد محاضرات الآن','No lectures now')}</h2></section>`;if(!container.querySelector('.study-empty'))container.innerHTML=markup;return roomMs;}
    currentKey=page.key;
    if(page.kind==='poster'){showPoster(page.poster,page.index+1,posterTotal);return page.poster.duration?clamp(page.poster.duration,2,600,20)*1000:posterMs;}
    if(page.kind==='study-modifications'){
      renderModificationsSummary(page,container);
      return config.enabled&&config.adaptive?Math.min(120000,Math.max(roomMs,8000+page.rows.length*2200)):roomMs;
    }
    if(page.kind==='study-end'){
      const title=stale&&!lastGood?L('جدول اليوم غير متاح حاليًا','Today schedule is currently unavailable'):page.ended?L('انتهى اليوم الدراسي','The study day has ended'):L('لا توجد محاضرات اليوم في القاعات المختارة','No lectures today in the selected rooms');
      const markup=`<section class="room-card study-screen study-pro study-end-screen"><header class="study-heading"><div class="study-heading-main"><div class="study-qr-box"><canvas id="study-tv-qr" aria-label="${L('جداول الدراسة على الهاتف','Study schedules on phone')}"></canvas><span class="study-qr-cap">${L('امسح للجدول','Scan for schedule')}</span></div><div class="study-heading-title"><h2>${L('الجداول الدراسية','Study Schedules')}</h2></div></div></header>${status()}<div class="study-end-message"><h2>${title}</h2><p>${L('يمكنك مراجعة الجداول الدراسية على هاتفك عبر رمز QR','You can view the study schedules on your phone via the QR code')}</p></div></section>`;
      if(lastMarkup!==markup||!container.querySelector('.study-end-screen')){lastMarkup=markup;container.innerHTML=markup;drawStudyQr();}
      container.firstElementChild.style.opacity='';return roomMs;
    }
    renderRoom(page,container);
    return config.enabled&&config.adaptive?Math.min(120000,Math.max(roomMs,8000+page.rows.length*2500)):roomMs;
  }
  root.CITLTVStudy={configure,accept,build,render,status,nextCycle,length:()=>playlist.length,snapshot:()=>playlist.map(({all,rows,poster,...p})=>p),currentDate:()=>lastGood?.date};
  configure({});
})(window);
