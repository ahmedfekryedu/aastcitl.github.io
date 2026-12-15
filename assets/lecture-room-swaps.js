
window.citlAskCancellationReason = window.citlAskCancellationReason || function(title, placeholder, confirmLabel) {
  return new Promise(resolve => {
    const d = document.createElement('dialog');
    d.className = 'wa-dialog';
    d.style.cssText = 'border:1px solid #e2e8f0;border-radius:16px;padding:20px;max-width:440px;width:92%;font-family:Cairo,Tahoma,Arial,sans-serif;direction:rtl;box-shadow:0 20px 50px rgba(15,23,42,.22);';
    d.innerHTML = '<form method="dialog" style="display:grid;gap:12px"><h3 style="margin:0;font-size:16px;font-weight:800;color:#2a3475"></h3><textarea rows="3" required minlength="3" maxlength="500" style="width:100%;padding:10px;border:1px solid #cbd5e1;border-radius:10px;font:inherit;resize:vertical"></textarea><p data-err style="margin:0;font-size:12px;color:#b91c1c;display:none"></p><div style="display:flex;gap:8px;justify-content:flex-end"><button type="button" data-cancel style="padding:8px 16px;border-radius:9px;border:1px solid #cbd5e1;background:#f8fafc;color:#475569;font:inherit;font-weight:700;cursor:pointer">تراجع</button><button type="submit" style="padding:8px 16px;border-radius:9px;border:1px solid #b91c1c;background:#b91c1c;color:#fff;font:inherit;font-weight:700;cursor:pointer"></button></div></form>';
    d.querySelector('h3').textContent = title || 'سبب الإلغاء أو الحذف';
    const ta = d.querySelector('textarea');
    ta.placeholder = placeholder || 'اكتب سبب الإلغاء أو الحذف (سيصل في إشعار واتساب)...';
    d.querySelector('[type="submit"]').textContent = confirmLabel || 'تأكيد';
    const err = d.querySelector('[data-err]');
    let settled = false;
    const finish = val => { if (settled) return; settled = true; d.close(); d.remove(); resolve(val); };
    d.querySelector('[data-cancel]').onclick = () => finish(null);
    d.oncancel = () => finish(null);
    d.querySelector('form').onsubmit = e => {
      e.preventDefault();
      const v = ta.value.trim();
      if (v.length < 3) { err.textContent = 'يرجى كتابة سبب واضح لا يقل عن 3 أحرف.'; err.style.display = 'block'; return; }
      finish(v);
    };
    document.body.appendChild(d);
    d.showModal();
    ta.focus();
  });
};

(function(root){
 'use strict';
 const E=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const rpc=(action,payload={})=>root.CITLRequests.rpc(root.sb,'citl_room_swap_api',{p_action:action,p_payload:payload});
 const labels={pending:'بانتظار موافقة المحاضر الثاني',accepted:'تم قبول وتنفيذ التبادل',rejected:'مرفوض',cancelled:'تم سحب الطلب',reversed:'تم التراجع عن التبادل'};
 function dialog(title){const d=document.createElement('dialog');d.className='citl-head-dialog citl-ac-dialog citl-swap-dialog';d.dir='rtl';d.innerHTML='<header><strong>'+E(title)+'</strong><button type="button" data-close aria-label="إغلاق">×</button></header><div class="citl-ac-body" data-body></div>';d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();return d;}
 const field=(label,value)=>value?'<div><dt>'+E(label)+'</dt><dd><bdi dir="auto">'+E(value)+'</bdi></dd></div>':'';
 function summary(r){const a=r.source_snapshot||{},b=r.target_snapshot||{};return '<p class="citl-swap-state" data-state="'+E(r.status)+'">'+E(labels[r.status]||r.status)+'</p><dl class="citl-swap-fields">'+field('موعد التبادل',r.action_date+' · '+a.time_slot)+field('المحاضر الأول',a.instructor+' — '+a.course_name)+field('المحاضر الثاني',b.instructor+' — '+b.course_name)+field('التغيير للطرف الأول','من '+a.room_name+' إلى '+b.room_name)+field('التغيير للطرف الثاني','من '+b.room_name+' إلى '+a.room_name)+field('السبب',r.reason)+'</dl>';
 }
 function changed(){if(root.showMyScheduleView)root.showMyScheduleView(root.currentUser?.linked_instructors||[]).catch(()=>{});for(const name of ['citl-schedule-update','citl-meetings-changed'])root.dispatchEvent(new Event(name));root.checkUserNotifications?.();}
 async function open(id){
  const d=dialog('طلب تبادل القاعات'),body=d.querySelector('[data-body]');body.textContent='جاري تحميل الطلب…';let busy=false;
  async function load(){const r=await rpc('get',{id});if(!d.isConnected)return;body.innerHTML=summary(r)+'<p class="citl-ac-muted">القبول يطبق تغيير القاعتين معًا بعد إعادة فحص التعارض. مراجعة رئيس القسم تظل مستقلة.</p><div class="citl-ac-buttons">'+(r.can_respond?'<button type="button" class="citl-ac-button" data-command="accept">قبول وتنفيذ التبادل</button><button type="button" class="citl-ac-button danger" data-command="reject">رفض الطلب</button>':'')+(r.can_cancel?'<button type="button" class="citl-ac-button secondary" data-command="cancel">سحب الطلب</button>':'')+(r.can_reverse?'<button type="button" class="citl-ac-button danger" data-command="reverse">التراجع عن التبادل للطرفين</button>':'')+'</div><p role="status"></p>';
   body.querySelectorAll('[data-command]').forEach(b=>b.onclick=async()=>{if(busy)return;const command=b.dataset.command;if(b.dataset.confirmed!=='yes'){body.querySelectorAll('[data-command]').forEach(x=>{if(x.dataset.original)x.textContent=x.dataset.original;delete x.dataset.confirmed;});b.dataset.original=b.textContent;b.dataset.confirmed='yes';b.textContent='تأكيد: '+b.dataset.original;body.querySelector('[role=status]').textContent='راجع تفاصيل الطرفين ثم اضغط تأكيد لتنفيذ القرار.';return;}busy=true;body.querySelectorAll('button').forEach(x=>x.disabled=true);body.querySelector('[role=status]').textContent='جاري التحقق وحفظ القرار…';root.showLoader?.('جاري تنفيذ طلب التبادل');try{let payload={id};if(['cancel','reverse','reject'].includes(command)){const why=await root.citlAskCancellationReason(command==='reverse'?'التراجع عن التبادل':'سبب القرار','اكتب سبب القرار (سيظهر في إشعار واتساب)...','تأكيد');if(!why){busy=false;body.querySelectorAll('button').forEach(x=>x.disabled=false);body.querySelector('[role=status]').textContent='تم التراجع عن التنفيذ';root.hideLoader?.();return;}payload.reason=why;}await rpc(command,payload);changed();await load();}catch(e){body.querySelector('[role=status]').textContent=e.message+' — حدّث الطلب قبل إعادة المحاولة.';const retry=document.createElement('button');retry.type='button';retry.className='citl-ac-button secondary';retry.textContent='تحديث الطلب';retry.onclick=()=>load().catch(e=>{body.querySelector('[role=status]').textContent=e.message;});body.append(retry);}finally{busy=false;root.hideLoader?.();body.querySelectorAll('button').forEach(x=>x.disabled=false);}});
  }
  try{await load();}catch(e){body.textContent=e.message;}
 }
 async function request(item,date){
  const d=dialog('تبادل القاعة مع محاضر آخر'),body=d.querySelector('[data-body]');body.textContent='جاري تحميل المحاضرات المتاحة…';const id=crypto.randomUUID();let busy=false,submitted=null;
  try{const result=await rpc('candidates',{source_id:String(item.id),date});if(!d.isConnected)return;
   body.innerHTML='<p class="citl-ac-muted">اختر محاضرة في نفس اليوم وفترة البداية والنهاية. لن يتغير الجدول حتى يوافق صاحب المحاضرة الثانية؛ هذه موافقة تبادل ولا تحل محل مراجعة رئيس القسم.</p><p><b>'+E(item.course_name)+'</b> · '+E(item.room_name)+' · <bdi>'+E(date)+' / '+E(item.time_slot)+'</bdi></p><form><label>المحاضرة والقائم عليها<select required name="target"><option value="">اختر المحاضر والمحاضرة</option>'+(result.rows||[]).map(r=>'<option value="'+E(r.id)+'">'+E(r.instructor+' — '+r.course_name+' — '+r.room_name)+'</option>').join('')+'</select></label><label>سبب التبادل<textarea name="reason" required maxlength="1000"></textarea></label><button type="submit" class="citl-ac-button" '+(!result.rows?.length?'disabled':'')+'>إرسال طلب الموافقة</button></form><p role="status">'+(!result.rows?.length?'لا توجد محاضرة أخرى بنفس الفترة لصاحب حساب مسجل ومعتمد.':'')+'</p>';
   const form=body.querySelector('form');form.onsubmit=async e=>{e.preventDefault();if(busy)return;busy=true;const status=body.querySelector('[role=status]');submitted??={id,source_id:String(item.id),target_id:form.elements.target.value,date,reason:form.elements.reason.value.trim()};form.querySelectorAll('input,select,textarea,button').forEach(x=>x.disabled=true);status.textContent='جاري إرسال الطلب…';try{await rpc('request',submitted);d.close();root.closeScheduleActionModal?.();root.showNotification?.('تم إرسال طلب التبادل؛ القاعتان لم تتغيرا بعد.','success');changed();await open(id);}catch(error){status.textContent=error.message+' — أعد المحاولة بنفس الطلب أو أغلق النافذة لتعديل الاختيار.';form.querySelector('button').disabled=false;}finally{busy=false;}};
  }catch(e){body.textContent=e.message;}
 }
 function mount(item,dateData){let section=document.getElementById('citl-swap-entry');if(!section){section=document.createElement('section');section.id='citl-swap-entry';section.className='citl-swap-entry';document.getElementById('sa-summary')?.parentElement.after(section);}section.replaceChildren();const b=document.createElement('button');b.type='button';b.className='citl-ac-button secondary';b.textContent='طلب تبادل القاعة مع محاضر آخر';b.disabled=!dateData.selected||!!dateData.action||!!dateData.room_swap;b.onclick=()=>request(item,dateData.selected);section.append(b);const note=document.createElement('small');note.textContent=dateData.action?'يوجد إجراء سابق لهذا الموعد؛ راجعه قبل طلب التبادل.':'سيصل للمحاضر الآخر طلب موافقة؛ بعد قبوله ستتغير القاعة عندك وعنده في النظام تلقائيًا.';section.append(note);
 const swap=dateData.room_swap,locked=swap?.status==='accepted';
 for(const id of ['sa-type','sa-replacement-instructor','sa-replacement-room','sa-reason']){const field=document.getElementById(id);if(field)field.disabled=locked;}
 const save=document.getElementById('sa-save-btn');if(save){save.disabled=locked||!dateData.selected;if(locked)save.textContent='تم تغيير القاعة ضمن تبادل مقبول';}
 if(swap){note.textContent=locked?'تم تغيير القاعة لهذا اليوم ضمن تبادل مقبول. التراجع للمدير عن الطرفين معًا.':'يوجد طلب تبادل لهذا اليوم ينتظر الموافقة؛ القاعتان لم تتغيرا بعد.';const show=document.createElement('button');show.type='button';show.className='citl-ac-button secondary';show.textContent='تفاصيل طلب التبادل';show.onclick=()=>open(swap.id);section.append(show);}
 }
 async function inbox(){const d=dialog('طلبات تبادل القاعات'),body=d.querySelector('[data-body]');body.textContent='جاري التحميل…';try{const {rows}=await rpc('list');if(!d.isConnected)return;body.innerHTML=rows.length?rows.map(r=>'<button type="button" class="citl-swap-list-item" data-id="'+E(r.id)+'"><strong>'+E(r.source_snapshot.instructor+' ↔ '+r.target_snapshot.instructor)+'</strong><small>'+E(r.action_date+' · '+r.source_snapshot.time_slot+' · '+labels[r.status])+'</small></button>').join(''):'لا توجد طلبات تبادل.';body.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>{d.close();open(b.dataset.id);});}catch(e){body.textContent=e.message;}}
 function mountInbox(){const panel=document.getElementById('admin-academic-actions-tab');if(!panel||panel.querySelector('[data-swap-inbox]'))return;const b=document.createElement('button');b.type='button';b.className='citl-ac-button secondary';b.dataset.swapInbox='';b.innerHTML='<i class="fas fa-exchange-alt" aria-hidden="true"></i> طلبات تبادل القاعات';b.onclick=inbox;panel.querySelector('.citl-admin-section-head')?.append(b);}
 async function eventNotice(item){if(!root.CITLPermissions.can(root.currentUser,'can_receive_academic_events'))throw Error('لم تعد صلاحية متابعة هذه التنبيهات متاحة');const p=item.payload||{},d=dialog(item.title);d.querySelector('[data-body]').innerHTML='<dl class="citl-swap-fields">'+[['المحاضر',p.instructor],['المادة',p.course_name],['كود المادة',p.course_code],['اليوم',p.date],['التوقيت',p.time_slot],['القاعة',p.room_name],['منفذ الإجراء',p.performed_by],['المراجع',p.reviewer],['القرار',({approved:'معتمد',not_approved:'غير معتمد'})[p.review_decision]],['السبب',p.reason]].map(([k,v])=>field(k,v)).join('')+'</dl><p class="citl-ac-muted">تفاصيل الحدث وقت الإرسال. استلام التنبيه لا يمنح صلاحية اعتماد.</p>';}
 root.CITLRoomSwaps=Object.freeze({open,mount,mountInbox,eventNotice});
 root.addEventListener('citl-profile-loaded',mountInbox);mountInbox();
})(window);
