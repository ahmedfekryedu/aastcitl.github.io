(function(root){
 'use strict';
 const M=root.CITLScheduleImport,$=id=>document.getElementById(id);
 let client,snapshot,initialLoad=true,rows=[],busy=false,page=0,selectedExamDate='',pdfResult=null,conversion=null,pendingPayload=null,saveAbort=null;
 const message=(text,error=false)=>{$('schedule-import-status').textContent=text;$('schedule-import-status').className=error?'warning':'summary-box';};
 const urlKind=new URLSearchParams(location.search).get('kind'),lockedKind=(urlKind==='study'||urlKind==='exam')?urlKind:null;
 const kind=()=>lockedKind||$('schedule-kind').value;
 function renderExamPauseStatus(){
  const out=$('schedule-exam-pause-saved');if(!out||!snapshot)return;
  const toggle=$('schedule-exam-pause'),state=$('schedule-exam-pause-state');
  const periods=(snapshot.pauses||[]).filter(p=>p.reason==='فترة الامتحانات');
  const active=periods.filter(p=>p.is_active);
  const toggleable=active.length===1&&periods.every(p=>p.source_term_id==null);
  if(toggleable){const p=active[0];toggle.checked=true;toggle.dataset.pauseId=p.id;toggle.dataset.pauseUpdatedAt=p.updated_at||'';toggle.dataset.pauseFrom=p.starts_on||'';toggle.dataset.pauseTo=p.ends_on||'';if(state)state.textContent='مفعّل';}
  else{toggle.checked=false;delete toggle.dataset.pauseId;delete toggle.dataset.pauseUpdatedAt;delete toggle.dataset.pauseFrom;delete toggle.dataset.pauseTo;if(state)state.textContent='مطفأ';}
  out.textContent=active.length>1?'تنبيه: توجد أكثر من فترة اختبارات مفعّلة؛ المفتاح لا يغيّر أي فترة تلقائيًا.':periods.length?'فترات الاختبارات المسجلة: '+periods.map(p=>`${p.starts_on} إلى ${p.ends_on}: ${p.is_active?'مفعّلة':'ملغاة'}`).join(' • '):'لا توجد فترات محفوظة باسم «فترة الامتحانات».';
 }
 async function api(action,payload={}){
  const {data,error}=await client.rpc('citl_schedule_admin',{p_action:action,p_payload:payload});
  if(error){if(['PGRST202','42883'].includes(error.code))throw Error('طبّق تحديثات إدارة الجداول في Supabase ثم حدّث الصفحة');if(/requires a WHERE clause/i.test(error.message||''))throw Error('رفضت قاعدة البيانات أمر تحديث أو حذف بلا شرط. يلزم إصلاح مزامنة المقررات بالتحديث R6.9.2، وليس إعادة تشغيل ملف حذف قديم. لم تُعتمد العملية.');if(error.code==='23503'&&/schedule_report_batch_items/.test(error.message||''))throw Error('يلزم تطبيق ملف 202609210005_schedule_report_history_fix.sql لحفظ التقارير قبل مسح الجدول. لم تُعتمد العملية.');throw Object.assign(Error(error.message||'تعذر حفظ الجدول'),{code:error.code});}return data;
 }
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 function download(name,data,type='application/json;charset=utf-8'){const a=el('a','');a.href=URL.createObjectURL(new Blob([data],{type}));a.download=name;a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);}
 function sqlEscape(v){if(v===null||v===undefined||v==='')return 'NULL';return "'"+String(v).replace(/'/g,"''")+"'";}
 function rowsToExamSql(list){
  const cols=['course_name','course_code','course_language','academic_level','group_number','student_count','instructor','room_name','exam_date','start_time','end_time'];
  const header='INSERT INTO public.exam_schedule ('+cols.join(', ')+') VALUES\n';
  return header+list.map(r=>'('+cols.map(c=>sqlEscape(r[c])).join(', ')+')').join(',\n')+';\n';
 }
 function renderLiveRecord(){
  const box=$('schedule-live-record');if(!box||!snapshot)return;
  const k=kind(),list=snapshot[k]?.rows||[];
  box.replaceChildren();
  if(!list.length){box.hidden=true;return;}
  box.hidden=false;
  const h=el('h3',k==='exam'?`السجل المرفوع حاليًا في قاعدة البيانات (${list.length} امتحان)`:`السجل المرفوع حاليًا في قاعدة البيانات (${list.length} حصة دراسية)`);
  h.style.margin='0 0 8px';box.append(h);
  const actions=el('div','');actions.className='actions';actions.style.marginBottom='10px';
  const dlJson=el('button','تحميل الجدول الحالي (JSON)');dlJson.type='button';dlJson.className='secondary';
  dlJson.onclick=()=>download(`CITL-${k}-current.json`,JSON.stringify(list,null,2));
  actions.append(dlJson);
  if(k==='exam'){
   const dlSql=el('button','تحميل الجدول الحالي (SQL)');dlSql.type='button';dlSql.className='secondary';
   dlSql.onclick=()=>download('CITL-exam-current.sql',rowsToExamSql(list),'text/sql;charset=utf-8');
   const delAll=el('button','حذف جدول الامتحانات بالكامل');delAll.type='button';delAll.className='danger';
   delAll.onclick=()=>confirmExamDelete(null,list.length);
   actions.append(dlSql,delAll);
  }
  box.append(actions);
  if(k==='exam'){
   const counts=new Map();for(const r of list)counts.set(r.exam_date,(counts.get(r.exam_date)||0)+1);
   const grid=el('div','');grid.className='cards';
   [...counts.keys()].sort().forEach(d=>{
    let dayName='';try{dayName=new Date(d+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long'})+' • ';}catch(_){}
    const card=el('div','');card.className='card';
    const delDay=el('button','حذف اليوم');delDay.type='button';delDay.className='danger';
    delDay.style.cssText='padding:4px 10px;font-size:12px;margin-top:6px;';
    delDay.onclick=()=>confirmExamDelete(d,counts.get(d));
    card.append(el('span',`${dayName}${d}`),el('strong',`${counts.get(d)} لجنة`),delDay);
    grid.append(card);
   });
   box.append(grid);
   const note=el('p','الحذف هنا يمسح من جدول الامتحانات (exam_schedule) فقط ولا يؤثر على الجدول الدراسي أو الترم أو الحضور.');
   note.style.cssText='font-size:12px;color:#475569;margin-top:8px;';box.append(note);
  }
 }
 function reset(){if(conversion)conversion.abort();rows=[];page=0;selectedExamDate='';pdfResult=null;$('schedule-pdf-review').hidden=true;$('schedule-file').value='';$('schedule-preview').replaceChildren();$('schedule-publish').disabled=true;message('اختر الترم وتاريخ البداية ثم ملف الجداول.');}
 function dates(){
  const t=snapshot?.terms.find(t=>t.id===$('schedule-term').value);
  for(const k of ['name','starts_on']){$('schedule-'+k).value=t?.[k]||'';$('schedule-'+k).readOnly=!!t;}
  $('schedule-term').disabled=$('schedule-operation').value==='new';
  if(lockedKind==='exam'){$('schedule-starts_on').required=false;$('schedule-operation-help').textContent='';}else{$('schedule-starts_on').required=true;$('schedule-operation-help').textContent=t?'تحديث نفس الترم: استبدال الجداول بالملف الجديد مع الاحتفاظ بكود الترم وحسابات الأعضاء وروابط الأسماء والتقارير.':'إضافة ترم جديد: حدد البداية. الأعضاء الذين تظل أسماؤهم موجودة يحتفظون بالربط دون طلب جديد.';}
  $('schedule-clear').disabled=!t||busy||lockedKind==='exam';$('schedule-publish').textContent=lockedKind==='exam'?(t?'تحديث جدول الامتحانات':'رفع جدول الامتحانات'):(t?'تحديث جدول الترم':'رفع الجدول');
 }
 async function load(){
  try{
   const loadController=new AbortController();const loadTimeout=setTimeout(()=>loadController.abort(new Error('timeout')),60000);
   let freshSnapshot;try{const {data,error}=await client.rpc('citl_schedule_admin',{p_action:'snapshot',p_payload:{}}).abortSignal(loadController.signal);if(error)throw error;freshSnapshot=data;}finally{clearTimeout(loadTimeout);}
   snapshot=freshSnapshot;if(snapshot.api_version!==4)throw Error('شغّل ملف 202609210006_simple_term_management.sql ثم حدّث الصفحة لتفعيل إدارة الترم المبسطة.');const select=$('schedule-term'),selected=select.value;select.replaceChildren(new Option('إضافة ترم جديد',''));
   snapshot.terms.forEach(t=>select.add(new Option(t.name+(t.is_active?' • نشط':''),t.id)));
   select.value=snapshot.terms.some(t=>t.id===selected)?selected:initialLoad?(snapshot.terms.find(t=>t.is_active)?.id||snapshot.terms[0]?.id||''):'';
   if(initialLoad){$('schedule-operation').value=select.value?'update':'new';initialLoad=false;}
   if($('schedule-operation').value==='new')select.value='';dates();
   $('schedule-current').textContent=lockedKind==='exam'?`الموجود حاليًا في جدول الامتحانات: ${snapshot.exam.rows.length} امتحان. رفع ملف جديد يحدّث جدول الامتحانات فقط دون المساس بالجدول الدراسي أو الحضور.`:lockedKind==='study'?`الموجود حاليًا في الجدول الدراسي: ${snapshot.study.rows.length} حصة دراسية. رفع ملف جديد يحدّث الجدول الدراسي فقط مع حفظ التقارير والحضور والإجراءات السابقة ومراجعاتها المعلقة.`:`الموجود حاليًا: ${snapshot.study.rows.length} حصة دراسية، ${snapshot.exam.rows.length} امتحان. رفع ملف جديد يحدّث جدول النوع المختار، مع حفظ التقارير والحضور والإجراءات السابقة ومراجعاتها المعلقة.`;
   renderPauses();renderExamPauseStatus();renderLiveRecord();
   const box=$('schedule-archives');box.replaceChildren();const visibleArchives=lockedKind?snapshot.archives.filter(a=>a.kind===lockedKind):snapshot.archives;visibleArchives.forEach(a=>{
    const button=el('button',`${a.kind==='study'?'دراسة':'امتحانات'} — ${a.row_count} صف — ${new Date(a.archived_at).toLocaleString('ar-EG')}`);button.type='button';button.className='secondary';
    button.onclick=async()=>{button.disabled=true;try{download(`CITL-${a.kind}-${a.id}.json`,JSON.stringify(await api('archive',{id:a.id}),null,2));}catch(e){message(e.message,true);}finally{button.disabled=false;}};
    const item=el('div','');item.className='schedule-archive-item';
    const remove=el('button','حذف الأرشيف نهائيًا');remove.type='button';remove.className='danger';remove.dataset.archiveId=a.id;
    remove.setAttribute('aria-label',`حذف نسخة ${a.kind==='study'?'الدراسة':'الامتحانات'} بتاريخ ${new Date(a.archived_at).toLocaleString('ar-EG')}`);
    remove.onclick=()=>confirmArchiveDelete(a);item.append(button,remove);box.append(item);
   });
   if(!visibleArchives.length)box.append(el('p','لا توجد نسخ أرشيفية.'));
   $('schedule-file').disabled=false;dates();return true;
  }catch(e){if(!snapshot){$('schedule-file').disabled=true;$('schedule-clear').disabled=true;$('schedule-publish').disabled=true;const status=$('schedule-exam-pause-saved');if(status)status.textContent='تعذر قراءة فترات إيقاف الاختبارات المحفوظة.';}message((e.message||'تعذر تحديث القائمة')+' — القائمة المعروضة قديمة؛ حدّث الصفحة أو اضغط تحديث القائمة للتأكد.',true);return false;}
  finally{if(root.parent!==root)root.parent.postMessage({type:'citl-schedules-ready'},location.origin);}
 }
 function preview(){
  const box=$('schedule-preview');box.replaceChildren();
  let viewRows=rows;
  if(kind()==='exam'&&rows.length){
   const counts=new Map();for(const r of rows)counts.set(r.exam_date,(counts.get(r.exam_date)||0)+1);
   const examDates=[...counts.keys()].sort();
   const filterBar=el('div','');filterBar.className='actions';filterBar.style.marginBottom='10px';
   const allBtn=el('button',`الكل (${rows.length})`);allBtn.type='button';allBtn.className=selectedExamDate?'secondary':'primary';
   allBtn.onclick=()=>{selectedExamDate='';page=0;preview();};filterBar.append(allBtn);
   examDates.forEach(d=>{
    let label=d;try{label=new Date(d+'T12:00:00').toLocaleDateString('ar-EG',{weekday:'long'})+' '+d;}catch(_){}
    const b=el('button',`${label} (${counts.get(d)})`);b.type='button';b.className=selectedExamDate===d?'primary':'secondary';
    b.onclick=()=>{selectedExamDate=d;page=0;preview();};filterBar.append(b);
   });
   box.append(filterBar);
   if(selectedExamDate)viewRows=rows.filter(r=>r.exam_date===selectedExamDate);
  }
  const table=el('table',''),tr=el('tr','');
  ['#','المادة','المحاضر','القاعة',kind()==='study'?'اليوم والتوقيت':'التاريخ والتوقيت'].forEach(x=>tr.append(el('th',x)));table.append(tr);
  viewRows.slice(page*50,page*50+50).forEach((r,j)=>{
   const row=el('tr','');[page*50+j+1,r.course_name,r.instructor,r.room_name,kind()==='study'?`${M.ar[M.days.indexOf(r.day_of_week)]} • ${r.time_slot}`:`${r.exam_date} • ${r.start_time} – ${r.end_time}`].forEach(v=>row.append(el('td',v)));
   table.append(row);
  });box.append(table);
  const controls=el('div','');controls.className='actions';const prev=el('button','السابق'),next=el('button','التالي');for(const b of [prev,next]){b.className='secondary';b.type='button';}
  prev.disabled=page===0;next.disabled=(page+1)*50>=viewRows.length;prev.onclick=()=>{page--;preview();};next.onclick=()=>{page++;preview();};controls.append(prev,el('span',`صفحة ${page+1} / ${Math.max(1,Math.ceil(viewRows.length/50))}`),next);box.append(controls);summary();
 }
 function summary(){
  const change=M.changes(snapshot[kind()].rows,rows,kind(),$('schedule-term').value);
  message(`${rows.length} صف جاهز للمعاينة — ${change.retained} دون تغيير، ${change.added} جديد أو معدل، ${change.removed} صف سيُستبدل أو يُزال من الجدول الحالي. اضغط رفع الجدول لتأكيد النشر. التحديث لا يكرر الحصص ولا يمسح الحضور السابق.`);
  $('schedule-publish').disabled=!rows.length||busy;
 }
 function autoFillExamDates(){
  if(kind()!=='exam'||!rows.length)return;
  const ds=rows.map(r=>r.exam_date).filter(Boolean).sort();
  if(!ds.length)return;
  $('schedule-exam-from').value=ds[0];
  $('schedule-exam-to').value=ds[ds.length-1];
 }
 function term(){const selected=snapshot?.terms.find(t=>t.id===$('schedule-term').value);return {id:selected?.id||null,name:$('schedule-name').value,starts_on:$('schedule-starts_on').value,ends_on:selected?.ends_on||null};}
 function confirm(action){
  if(busy||conversion||!snapshot)return;
  if(action==='term.delete'){
   const t=snapshot.terms.find(t=>t.id===$('schedule-term').value);if(!t)return message('اختر الترم المطلوب حذفه أولًا',true);
   pendingPayload={id:t.id,term_revision:t.revision,revisions:{study:snapshot.study.revision,exam:snapshot.exam.revision},confirm:'CONFIRM'};
   $('schedule-confirm').dataset.action=action;
   const studyCount=snapshot.study.rows.filter(r=>r.term_id===t.id).length,examCount=snapshot.exam.rows.filter(r=>r.term_id===t.id).length;
   $('schedule-confirm-text').textContent=`حذف الترم «${t.name}» وجداوله: ${studyCount} حصة دراسية و${examCount} امتحان مرتبط بهذا الترم. سيختفي من قائمة الرفع، وتبقى تقارير الحضور السابقة ونسخة الجداول محفوظة. القاعات والمواد التابعة لترم آخر لن تُحذف.`;
   $('schedule-confirm').showModal();return;
  }
  if(action==='replace'&&$('schedule-operation').value==='update'&&!$('schedule-term').value)return message('اختر الترم الذي تريد تحديث جدوله.',true);
  if(action!=='clear'){
   if(!$('schedule-import-form').reportValidity())return;
   if(!rows.length)return message('اختر ملف الجداول أولًا',true);

  }
  if(kind()==='exam'&&$('schedule-exam-pause').checked&&action!=='clear'){
   autoFillExamDates();
   const ef=$('schedule-exam-from'),et=$('schedule-exam-to');
   const toggle=$('schedule-exam-pause');
   if(!toggle.dataset.pauseId&&(snapshot.pauses||[]).some(p=>p.reason==='فترة الامتحانات'&&p.is_active))return message('تعذر تحديد فترة الإيقاف النشطة بأمان. حدّث القائمة وراجع الفترات قبل الحفظ.',true);
   if(!ef.value||!et.value||et.value<ef.value){
    $('schedule-exam-options').hidden=false;
    $('schedule-exam-options').scrollIntoView({behavior:'smooth',block:'center'});
    const bad=!ef.value?ef:et;bad.focus();bad.style.borderColor='#dc2626';
    setTimeout(()=>{bad.style.borderColor='';},2500);
    return message(!ef.value||!et.value?'حدد تاريخ بداية ونهاية الامتحانات قبل الحفظ.':'تاريخ نهاية الامتحانات يجب أن يكون بعد تاريخ البداية.',true);
   }
  }
  const d=$('schedule-confirm');d.dataset.action=action;
  const pauseToggle=$('schedule-exam-pause');
  if(kind()==='exam'&&pauseToggle.dataset.pauseId&&!pauseToggle.dataset.pauseUpdatedAt)return message('تعذر التحقق من إصدار فترة الإيقاف. حدّث القائمة قبل الحفظ.',true);
  pendingPayload={kind:kind(),term:term(),rows:rows,revision:snapshot[kind()].revision,confirm:'CONFIRM',pause:{id:pauseToggle.dataset.pauseId||null,updated_at:pauseToggle.dataset.pauseUpdatedAt||null,is_active:pauseToggle.checked,starts_on:pauseToggle.checked?$('schedule-exam-from').value:(pauseToggle.dataset.pauseFrom||$('schedule-exam-from').value),ends_on:pauseToggle.checked?$('schedule-exam-to').value:(pauseToggle.dataset.pauseTo||$('schedule-exam-to').value)}};
  const change=M.changes(snapshot[kind()].rows,rows,kind(),$('schedule-term').value);
  $('schedule-confirm-text').textContent=`نشر ${rows.length} صف في ${kind()==='study'?'الجدول الدراسي':'جدول الامتحانات'} للترم «${term().name||'ترم يبدأ '+term().starts_on}». البداية: ${term().starts_on}. ${change.retained} دون تغيير، ${change.added} جديد أو معدل، ${change.removed} صف يُستبدل. الإجراءات والاعتمادات والحضور السابقة محفوظة بهويتها الأصلية؛ الإجراءات لا تنتقل للحصص المعدلة. هل تؤكد نشر المعاينة؟`;
  if(kind()==='exam'&&$('schedule-exam-pause').checked)$('schedule-confirm-text').textContent+=` إيقاف الدراسة من ${pendingPayload.pause.starts_on} إلى ${pendingPayload.pause.ends_on}.`;
  if(kind()==='exam'&&!$('schedule-exam-pause').checked&&pendingPayload.pause.id)$('schedule-confirm-text').textContent+=` سيتم إلغاء فترة إيقاف الاختبارات النشطة من ${pendingPayload.pause.starts_on} إلى ${pendingPayload.pause.ends_on} فقط.`;
  d.showModal();
 }
 async function save(){
  if(busy)return;busy=true;
  const button=$('schedule-confirm-save'),cancelBtn=$('schedule-confirm-cancel'),textEl=$('schedule-confirm-text');
  const pWrap=$('schedule-progress-wrap'),pBar=$('schedule-progress-bar'),pLabel=$('schedule-progress-label');
  const action=$('schedule-confirm').dataset.action,payload=pendingPayload;
  const isDelete=['exam.delete','term.delete','archive.delete'].includes(action);
  button.disabled=true;button.textContent=isDelete?'جارٍ الحذف…':'جارٍ الرفع…';
  cancelBtn.disabled=false;cancelBtn.textContent='رجوع / إلغاء الانتظار';
  const controller=new AbortController();saveAbort=controller;
  const timeoutId=setTimeout(()=>controller.abort(new Error('timeout')),45000);
  const started=Date.now(),origText=textEl.textContent,rowTotal=pendingPayload?.rows?.length||0;
  let pct=8;
  if(pWrap){pWrap.hidden=false;pBar.style.width=pct+'%';pBar.style.background='linear-gradient(90deg,#2a3475,#f3a628)';pLabel.textContent=isDelete?'جارٍ حذف البيانات من قاعدة البيانات…':rowTotal?`جارٍ إرسال ${rowTotal} صف إلى Supabase…`:'جارٍ تنفيذ العملية…';}
  const timer=setInterval(()=>{
   const secs=Math.floor((Date.now()-started)/1000);
   pct=Math.min(92,pct+(pct<50?6:pct<75?3:1));
   if(pBar)pBar.style.width=pct+'%';
   if(pLabel)pLabel.textContent=(isDelete?`جارٍ الحذف… (${secs} ث / 45 ث)`:rowTotal?`جارٍ رفع وحفظ ${rowTotal} صف… (${secs} ث / 45 ث)`:`جارٍ التنفيذ… (${secs} ث)`)+(secs>=20?' — اتصال بطيء بقاعدة البيانات':'');
  },900);
  // Capture all reviewed values before the request. Never automatically retry a mutation.
  try{
   let result;
   if(action==='exam.delete'){
    const {data,error}=await client.rpc('citl_exam_schedule_delete',{p_exam_date:payload.exam_date,p_confirm:payload.confirm}).abortSignal(controller.signal);
    if(error){if(['PGRST202','42883'].includes(error.code))throw Error('شغّل ملف add_exam_schedule_delete_rpc.sql مرة واحدة في Supabase SQL Editor لتفعيل حذف الامتحانات المستقل.');throw Object.assign(Error(error.message||'تعذر حذف جدول الامتحانات'),{code:error.code});}
    result=data;
   }else if(action==='replace'&&payload?.kind==='exam'){
    clearInterval(timer);clearTimeout(timeoutId);
    const allRows=payload.rows||[],CHUNK=50,totalChunks=Math.ceil(allRows.length/CHUNK);
    let uploaded=0;
    for(let i=0;i<totalChunks;i++){
     if(controller.signal.aborted)throw new DOMException('aborted','AbortError');
     const slice=allRows.slice(i*CHUNK,(i+1)*CHUNK);
     const chunkTimeout=setTimeout(()=>controller.abort(new Error('timeout')),25000);
     try{
      if(pLabel)pLabel.textContent=`جارٍ رفع الدفعة ${i+1} / ${totalChunks} (${uploaded} / ${allRows.length} صف)…`;
      const {data,error}=await client.rpc('citl_exam_schedule_upload_chunk',{
       p_term_id:payload.term?.id||null,
       p_rows:slice,
       p_clear_first:i===0,
       p_confirm:'CONFIRM'
      }).abortSignal(controller.signal);
      if(error){
       if(['PGRST202','42883'].includes(error.code))throw Error('شغّل ملف add_exam_schedule_upload_chunk_rpc.sql مرة واحدة في Supabase SQL Editor لتفعيل الرفع السريع على دفعات.');
       throw Object.assign(Error(error.message||'تعذر رفع دفعة الامتحانات'),{code:error.code});
      }
      uploaded+=(data?.inserted??slice.length);
      const realPct=Math.round((uploaded/Math.max(1,allRows.length))*100);
      if(pBar)pBar.style.width=Math.min(100,realPct)+'%';
      if(pLabel)pLabel.textContent=`تم رفع ${uploaded} / ${allRows.length} صف (دفعة ${i+1} / ${totalChunks}) — ${realPct}%`;
     }finally{clearTimeout(chunkTimeout);}
    }
    if(payload.pause?.is_active&&payload.pause.starts_on&&payload.pause.ends_on){
     try{await api('pause.save',{pause:{id:payload.pause.id,updated_at:payload.pause.updated_at,starts_on:payload.pause.starts_on,ends_on:payload.pause.ends_on,reason:'فترة الامتحانات',is_active:true},confirm:'CONFIRM'});}
     catch(pe){throw Error('تم رفع صفوف الجدول، لكن تعذر حفظ فترة إيقاف الدراسة: '+(pe.message||'خطأ غير معروف')+' — حدّث القائمة وراجع حالة الإيقاف؛ لا تعِد رفع الجدول.');}
    }
    else if(!payload.pause?.is_active&&payload.pause?.id&&payload.pause?.updated_at){
     await api('pause.save',{pause:{id:payload.pause.id,updated_at:payload.pause.updated_at,starts_on:payload.pause.starts_on,ends_on:payload.pause.ends_on,reason:'فترة الامتحانات',is_active:false},confirm:'CONFIRM'});
    }
    result={count:uploaded,term_id:payload.term?.id||''};
   }else{
    const {data,error}=await client.rpc('citl_schedule_admin',{p_action:action,p_payload:payload}).abortSignal(controller.signal);
    if(error){if(['PGRST202','42883'].includes(error.code))throw Error('طبّق تحديثات إدارة الجداول في Supabase ثم حدّث الصفحة');if(/requires a WHERE clause/i.test(error.message||''))throw Error('رفضت قاعدة البيانات أمر تحديث أو حذف بلا شرط.');if(error.code==='23503'&&/schedule_report_batch_items/.test(error.message||''))throw Error('يلزم تطبيق ملف 202609210005_schedule_report_history_fix.sql لحفظ التقارير قبل مسح الجدول.');throw Object.assign(Error(error.message||'تعذر حفظ الجدول'),{code:error.code});}
    result=data;
   }
   clearInterval(timer);clearTimeout(timeoutId);
   if(pBar){pBar.style.width='100%';pBar.style.background='#16a34a';}
   if(pLabel)pLabel.textContent=isDelete?`✅ تم الحذف بنجاح (${result?.deleted??0} صف) — جارٍ تحديث القائمة…`:`✅ تم رفع ${result?.count??result?.deleted??0} صف بنجاح — جارٍ تحديث القائمة…`;
   if(action==='replace')$('schedule-operation').value='update';
   if(action==='term.delete')$('schedule-operation').value='new';
   if(action==='replace'&&result.term_id){if(![...$('schedule-term').options].some(o=>o.value===result.term_id))$('schedule-term').add(new Option('',result.term_id));$('schedule-term').value=result.term_id;}
   if(action==='term.delete')$('schedule-term').value='';
   if(action!=='archive.delete')reset();let refreshed=false;
   for(let attempt=0;attempt<3&&!refreshed;attempt++){if(attempt>0)await new Promise(r=>setTimeout(r,1500*attempt));refreshed=await load();}
   if(!refreshed){message(isDelete?'✅ تم الحذف بنجاح في قاعدة البيانات، لكن تعذر تحديث القائمة الآن بسبب بطء الاتصال. حدّث الصفحة أو اضغط «تحديث القائمة» للتأكد — لا تعِد الحذف.':'تمت العملية، لكن تعذر تحديث القائمة الآن. اضغط تحديث القائمة؛ لا تعِد الحفظ أو الحذف.',true);return;}
   message(action==='exam.delete'?`✅ تم حذف ${result?.deleted??0} لجنة من جدول الامتحانات فقط${payload?.exam_date?' ليوم '+payload.exam_date:''}.`:action==='archive.delete'?'تم حذف نسخة الأرشيف المحددة نهائيًا.':action==='term.delete'?'تم حذف الترم المحدد وجداوله وإزالته من القائمة. تقارير الحضور محفوظة.':action==='pause.save'?'تم تحديث فترة إيقاف الدراسة.':`✅ تم الرفع والتحميل بنجاح: ${result.count} صف محفوظة الآن في السجل وجاهزة للعرض.`);
   if(action!=='archive.delete'){localStorage.setItem('citl-schedule-update',String(Date.now()));root.dispatchEvent(new Event('citl-schedule-update'));}
  }
  catch(e){
   clearInterval(timer);clearTimeout(timeoutId);
   const timedOut=controller.signal.reason?.message==='timeout'||e?.message==='timeout';
   const aborted=!timedOut&&(e?.name==='AbortError'||/abort/i.test(e?.message||''));
   textEl.textContent=origText;
   if(timedOut)message(isDelete?'انتهت مهلة الانتظار (45 ثانية) أثناء الحذف. اضغط «تحديث القائمة» للتأكد هل تم الحذف أم لا قبل إعادة المحاولة.':'انتهت مهلة الانتظار (45 ثانية) أثناء الرفع إلى Supabase. اضغط «تحديث القائمة» للتأكد هل اتحفظت الصفوف أم لا قبل إعادة المحاولة.',true);
   else if(aborted)message('تم إلغاء الانتظار ورجوعك من العملية. اضغط «تحديث القائمة» للتأكد من الحالة الحالية في قاعدة البيانات.',true);
   else{const network=e.name==='TypeError'||/fetch|network|timeout|timed out|انقطع|اتصال/i.test(e.message||'');message((e.message||'تعذر تنفيذ العملية')+(network?(isDelete?' — حدّث القائمة للتأكد هل تم الحذف قبل إعادة المحاولة.':' — حدّث القائمة للتأكد من نتيجة العملية قبل إعادة المحاولة.'):''),true);}
  }
  finally{
   clearInterval(timer);clearTimeout(timeoutId);saveAbort=null;busy=false;
   if(pWrap)pWrap.hidden=true;
   button.disabled=false;button.textContent='تأكيد العملية';
   cancelBtn.disabled=false;cancelBtn.textContent='رجوع';
   $('schedule-confirm').close();
   $('schedule-clear').disabled=lockedKind==='exam'||!snapshot?.terms.some(t=>t.id===$('schedule-term').value);
  }
 }
 function confirmExamDelete(examDate,rowCount){
  if(busy||conversion||!snapshot)return;
  pendingPayload={exam_date:examDate||null,confirm:'CONFIRM'};
  $('schedule-confirm').dataset.action='exam.delete';
  $('schedule-confirm-text').textContent=examDate
   ?`حذف نهائي لجميع لجان يوم ${examDate} (${rowCount} لجنة) من جدول الامتحانات (exam_schedule) فقط. لن يتأثر الجدول الدراسي أو بقية أيام الامتحانات أو سجل الحضور.`
   :`حذف نهائي لجميع صفوف جدول الامتحانات الحالي (${rowCount} لجنة) من exam_schedule فقط. لن يتأثر الجدول الدراسي أو الترم أو سجل الحضور أو الأرشيف.`;
  $('schedule-confirm').showModal();
 }
 function confirmArchiveDelete(archive){
  if(busy||conversion||!snapshot)return;
  pendingPayload={id:archive.id,confirm:'CONFIRM'};$('schedule-confirm').dataset.action='archive.delete';
  $('schedule-confirm-text').textContent=`حذف نهائي لنسخة ${archive.kind==='study'?'الدراسة':'الامتحانات'} المؤرخة ${new Date(archive.archived_at).toLocaleString('ar-EG')} (${archive.row_count} صف). لن يمكنك استرجاع هذه النسخة بعد حذفها. الجدول الحالي وسجلات الحضور لا يتغيران. يمكنك الرجوع وتنزيل النسخة قبل حذفها.`;
  $('schedule-confirm').showModal();
 }
 function confirmPause(pause){
  if(busy||conversion||!snapshot)return;if(pause.ends_on<pause.starts_on)return message('نهاية الفترة تسبق بدايتها',true);
  pendingPayload={pause,confirm:'CONFIRM'};$('schedule-confirm').dataset.action='pause.save';
  $('schedule-confirm-text').textContent=`${pause.is_active?'تفعيل':'إلغاء'} إيقاف الدراسة من ${pause.starts_on} إلى ${pause.ends_on}. ${pause.reason}. لن يتم حذف الجدول أو الحضور.`;$('schedule-confirm').showModal();
 }
 function renderPauses(){const box=$('schedule-pauses');box.replaceChildren();(snapshot.pauses||[]).forEach(p=>{
  const card=el('div','');card.className='card';card.append(el('span',`${p.reason} • ${p.starts_on} ← ${p.ends_on} • ${p.is_active?'مفعّل':'غير مفعّل'}`));
  const toggle=el('button',p.is_active?'إلغاء الإيقاف':'تفعيل الإيقاف');toggle.className='secondary';toggle.type='button';toggle.onclick=()=>confirmPause({...p,is_active:!p.is_active});card.append(toggle);box.append(card);
 });}
 function syncTvSettingsCard(){
  const isExam=kind()==='exam';
  const studyHost=$('schedule-study-tv-host'),examHost=$('schedule-exam-tv-host');
  if(studyHost)studyHost.hidden=isExam;
  if(examHost)examHost.hidden=!isExam;
 }
 function applyLockedMode(){
  if(!lockedKind)return;
  $('schedule-kind').value=lockedKind;
  const wrap=$('schedule-kind-wrap');if(wrap)wrap.hidden=true;
  const title=$('schedule-section-title'),desc=$('schedule-section-desc'),help=$('schedule-file-help'),archiveTitle=$('schedule-archive-title');
  if(lockedKind==='exam'){
   if(title)title.textContent='إدارة جداول الامتحانات';
   if(desc)desc.textContent='اختر الترم ثم ارفع ملف جدول الامتحانات (SQL أو PDF أو CSV أو JSON). لا يؤثر هذا القسم على الجدول الدراسي أو سجل الحضور.';
   if(help)help.textContent='يقبل ملفات INSERT إلى جدول exam_schedule فقط، أو ملفات PDF لامتحانات السنة المحددة.';
   if(archiveTitle)archiveTitle.textContent='أرشيف جداول الامتحانات — تنزيل أو حذف نهائي';
   for(const id of ['schedule-operation-wrap','schedule-name-wrap','schedule-starts-wrap','schedule-operation-help']){const el=$(id);if(el)el.hidden=true;}
   $('schedule-operation').value='update';
   $('schedule-exam-options').hidden=false;
   $('schedule-pause-section').hidden=true;
   $('schedule-clear').hidden=true;
  }else{
   if(title)title.textContent='إدارة الجداول الدراسية';
   if(desc)desc.textContent='اختر ترمًا أو أضف ترمًا جديدًا، وحدد البداية وارفع ملف الجداول الدراسية (academic_schedule). لتحديث نفس الترم اختره وارفع الملف المعدّل.';
   if(help)help.textContent='يقبل ملفات INSERT إلى جدول academic_schedule فقط، أو ملف PDF واحد للجدول الدراسي.';
   if(archiveTitle)archiveTitle.textContent='أرشيف الجداول الدراسية — تنزيل أو حذف نهائي';
   $('schedule-exam-options').hidden=true;
   $('schedule-pause-section').hidden=true;
   $('schedule-clear').hidden=false;
  }
  syncTvSettingsCard();
 }
 function init(sb){client=sb;applyLockedMode();syncTvSettingsCard();if(typeof window.loadTvDisplayConfig==='function')window.loadTvDisplayConfig().catch(e=>console.error(e));
  $('schedule-kind').onchange=()=>{if(conversion)conversion.abort();reset();dates();renderLiveRecord();$('schedule-exam-options').hidden=kind()!=='exam';syncTvSettingsCard();};
  $('schedule-operation').onchange=()=>{reset();if($('schedule-operation').value==='new')$('schedule-term').value='';else $('schedule-term').value=snapshot?.terms.find(t=>t.is_active)?.id||snapshot?.terms[0]?.id||'';dates();};
  $('schedule-term').onchange=()=>{dates();if(rows.length)summary();};
  $('schedule-exam-pause').onchange=()=>{const s=$('schedule-exam-pause-state');if(s)s.textContent=$('schedule-exam-pause').checked?'مفعّل':'مطفأ';if($('schedule-exam-pause').checked)autoFillExamDates();};
  let examYearTimer;
  $('schedule-exam-year').oninput=()=>{
   clearTimeout(examYearTimer);
   const files=Array.from($('schedule-file').files);if(kind()!=='exam'||!files.length||!files.every(f=>/\.pdf$/i.test(f.name)))return;
   rows=[];pdfResult=null;selectedExamDate='';$('schedule-pdf-review').hidden=true;$('schedule-preview').replaceChildren();$('schedule-publish').disabled=true;
   $('schedule-exam-from').value='';$('schedule-exam-to').value='';
   const year=Number($('schedule-exam-year').value);
   if(!Number.isInteger(year)||year<2000||year>2100)return message('اكتب سنة الاختبارات كاملة؛ ستبدأ قراءة الملفات تلقائيًا.',true);
   message('جارٍ تجهيز الملفات للقراءة تلقائيًا…');
   examYearTimer=setTimeout(()=>{if(!conversion&&Number($('schedule-exam-year').value)===year)$('schedule-file').onchange();},400);
  };
  $('schedule-file').onchange=async()=>{
   clearTimeout(examYearTimer);
   const files=Array.from($('schedule-file').files);if(!files.length)return;rows=[];pdfResult=null;selectedExamDate='';$('schedule-pdf-review').hidden=true;$('schedule-preview').replaceChildren();$('schedule-publish').disabled=true;
   if(kind()==='exam'){$('schedule-exam-from').value='';$('schedule-exam-to').value='';}
   const year=Number($('schedule-exam-year').value);
   if(kind()==='exam'&&files.every(f=>/\.pdf$/i.test(f.name))&&(!Number.isInteger(year)||year<2000||year>2100))return message('اكتب سنة الاختبارات كاملة؛ ستبدأ قراءة الملفات تلقائيًا.',true);
   message('جارٍ تجهيز الملفات للقراءة…');
   const controller=new AbortController();conversion=controller;
   for(const id of ['schedule-operation','schedule-kind','schedule-term','schedule-name','schedule-starts_on','schedule-exam-year','schedule-reload','schedule-clear','schedule-file'])$(id).disabled=true;
   try{

    if(files.every(f=>/\.pdf$/i.test(f.name))){
     $('schedule-cancel-conversion').hidden=false;$('schedule-file').disabled=true;
     const result=await root.CITLPdfSchedule.convert(files,kind(),{year:Number($('schedule-exam-year').value),signal:controller.signal,stage:t=>message(t)});
     if(controller.signal.aborted)return;pdfResult=result;rows=M.parse(result.sql,'sql',kind());
     if(rows.length!==result.count)throw Error('عدد الصفوف لا يطابق تقرير المحرك؛ لم يُعتمد الملف');
     $('schedule-pdf-review').hidden=false;
     $('schedule-pdf-result').textContent=`استُخرج ${result.count} صف؛ ${result.skipped} سطر متخطى. يمكنك مراجعة الجدول أدناه قبل النشر.`;
     if(result.skipped)throw Error('يوجد سطور لم يقرأها محرك البرنامج؛ راجع التقرير وأصلح الملف قبل النشر');
     const report=result.reports['validation_report.txt'];if(report&&!report.includes('No structural validation issues detected.')){const structural=report.split('\n').filter(l=>l.trim()&&!/missing course_name|Skipped exam-like lines/.test(l)&&!/^Rows extracted:|^Skipped exam-like lines:|^Custom corrections loaded:|^Rows by date:|^Validation issues:|^CITL Exam Extractor Validation Report|^=+$|^- 2027-/.test(l.trim()));if(structural.length)throw Error('محرك البرنامج أبلغ عن مشكلات في البيانات؛ راجع تقرير التحويل قبل الرفع');message('تنبيه: توجد صفوف باسم مادة غير محدد في ملف PDF المصدر؛ ستُنشر كما هي ويمكن تصحيح اسمها لاحقًا من الجدول.');}
    }else{
     if(files.length!==1)throw Error('اختر ملف SQL أو CSV أو JSON واحدًا');const f=files[0];if(f.size>12*1024*1024)throw Error('الحد الأقصى 12 MB');rows=M.parse(await f.text(),f.name.split('.').pop().toLowerCase(),kind());
    }
    autoFillExamDates();page=0;preview();
   }catch(e){rows=[];message(e?.message||'تعذر قراءة الملفات. تحقق منها ثم حاول مجددًا.',true);$('schedule-preview').replaceChildren();}
   finally{if(conversion===controller){conversion=null;$('schedule-cancel-conversion').hidden=true;for(const id of ['schedule-operation','schedule-kind','schedule-term','schedule-name','schedule-starts_on','schedule-exam-year','schedule-reload','schedule-file'])$(id).disabled=false;$('schedule-clear').disabled=lockedKind==='exam'||!snapshot?.terms.some(t=>t.id===$('schedule-term').value);$('schedule-term').disabled=$('schedule-operation').value==='new';}}
  };
  $('schedule-cancel-conversion').onclick=()=>conversion?.abort();
  $('schedule-download-sql').onclick=()=>pdfResult&&download(`CITL-${kind()}-extracted.sql`,pdfResult.sql);
  $('schedule-download-report').onclick=()=>pdfResult&&download('CITL-extraction-report.json',JSON.stringify(pdfResult.reports,null,2));

  $('schedule-pause-form').onsubmit=e=>{e.preventDefault();confirmPause({starts_on:$('schedule-pause-from').value,ends_on:$('schedule-pause-to').value,reason:$('schedule-pause-reason').value,is_active:true});};
  $('schedule-clear').onclick=()=>confirm('term.delete');$('schedule-import-form').onsubmit=e=>{e.preventDefault();confirm('replace');};
  $('schedule-confirm-save').onclick=save;$('schedule-confirm-cancel').onclick=()=>{if(saveAbort)saveAbort.abort(new Error('user'));else $('schedule-confirm').close();};
  $('schedule-confirm').addEventListener('click',e=>{if(e.target===e.currentTarget&&!busy)e.currentTarget.close();});$('schedule-confirm').addEventListener('cancel',e=>{if(saveAbort){e.preventDefault();saveAbort.abort(new Error('user'));}});
  $('schedule-reload').onclick=async()=>{if(busy)return;reset();await load();};

  load();
 }
 root.CITLScheduleImportUI=Object.freeze({init});
})(window);
