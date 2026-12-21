(function(root){'use strict';
const url='https://xgqukdbonzukxrpjovmb.supabase.co',key='eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncXVrZGJvbnp1a3hycGpvdm1iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM4OTg4MDMsImV4cCI6MjA3OTQ3NDgwM30.3-70d7uB-zjVF7Jfr8ZjITT7suYPo3EWsYngO-sFVqM';
root.sb=root.supabase.createClient(url,key,{global:{fetch:root.CITLReadFetch},auth:{storageKey:'sb-main-auth',persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
root.supabase=root.sb;root.PRESENCE_SUPABASE_URL=url;root.PRESENCE_SUPABASE_ANON_KEY=key;
root.CITLCourseDepartments={
            // ================================
            // 1. الأكواد الجديدة (التي ستظهر في القوائم)
            // ================================
            'dean': { name: 'مكتب العميد', priority: 1, color: 'dean-priority' },
            
            'transport-logistics': { name: 'قسم إدارة لوجستيات النقل', priority: 3, color: 'department-priority' },
            'trade-logistics': { name: 'قسم إدارة لوجستيات التجارة الدولية', priority: 3, color: 'department-priority' },
            'supply-chain': { name: 'قسم إدارة لوجستيات سلاسل الإمداد', priority: 3, color: 'department-priority' },
            'energy-logistics': { name: 'قسم إدارة لوجستيات الطاقة والبترول', priority: 3, color: 'department-priority' },
            'admin-followup': { name: 'قسم المتابعة الإدارية', priority: 3, color: 'department-priority' },

            'training-agency': { name: 'وكالة شؤون التدريب وخدمة المجتمع', priority: 2, color: 'vice-dean-priority' },
            'postgrad-agency': { name: 'وكالة الدراسات العليا والبحث العلمي', priority: 2, color: 'vice-dean-priority' },
            'education-agency': { name: 'وكالة شؤون التعليم', priority: 2, color: 'vice-dean-priority' },
            'students-agency': { name: 'وكالة شؤون الطلاب', priority: 2, color: 'vice-dean-priority' },

            'assistants-office': { name: 'مكتب المعيدين', priority: 4, color: 'assistant-priority' },
            'visitor': { name: 'زائر خارجي', priority: 5, color: 'bg-gray-500 text-white' },
            'computer-lab': { name: 'معمل الحاسب', priority: 3, color: 'department-priority' },

            // ================================
            // 2. الأكواد القديمة (Legacy Support)
            // (هامة جداً لمنع الخطأ - لا تحذفها حتى لو لم تستخدمها)
            // ================================
            'vice-dean-academic': { name: 'وكالة شؤون التعليم (سابقاً)', priority: 2, color: 'vice-dean-priority' },
            'vice-dean-graduate': { name: 'وكالة الدراسات العليا (سابقاً)', priority: 2, color: 'vice-dean-priority' },
            'vice-dean-community': { name: 'وكالة خدمة المجتمع (سابقاً)', priority: 2, color: 'vice-dean-priority' },
            'vice-dean-development': { name: 'وكالة التطوير (سابقاً)', priority: 2, color: 'vice-dean-priority' },
            'logistics-dept': { name: 'قسم اللوجستيات (سابقاً)', priority: 3, color: 'department-priority' },
            'transport-dept': { name: 'قسم النقل (سابقاً)', priority: 3, color: 'department-priority' },
            'supply-dept': { name: 'قسم سلاسل الإمداد (سابقاً)', priority: 3, color: 'department-priority' },
            'business-dept': { name: 'قسم إدارة الأعمال (سابقاً)', priority: 3, color: 'department-priority' },
            'assistant': { name: 'معيد (سابقاً)', priority: 4, color: 'assistant-priority' }
        };
root.toggleMobileMenu=()=>root.CITLMobileShell?.toggle();
root.toggleProfileInfoMenu=()=>{const d=document.createElement('dialog');d.className='cm-dialog';d.innerHTML='<header><strong>الملف الشخصي</strong><button data-close aria-label="إغلاق">×</button></header><div class="cm-body"><strong data-name></strong><span data-position></span><span data-department></span><span data-email dir="ltr"></span><a class="cm-btn secondary" href="/dashboard/?open=profile">تحديث بياناتي</a><button class="cm-btn" data-logout>تسجيل الخروج</button></div>';const p=root.currentUser;if(!p){root.showNotification?.('بيانات الحساب غير متاحة حاليًا.');return;}d.querySelector('[data-name]').textContent=p.full_name||p.email;d.querySelector('[data-position]').textContent=p.position||'';d.querySelector('[data-department]').textContent=root.CITLCourseDepartments[p.department]?.name||p.department||'';d.querySelector('[data-email]').textContent=p.email;d.querySelector('[data-logout]').onclick=()=>root.logout();d.onclick=e=>{if(e.target===d||e.target.closest('[data-close]'))d.close();};d.onclose=()=>d.remove();document.body.append(d);d.showModal();};
root.showNotification=(message)=>{const el=document.getElementById('cm-status');if(el)el.textContent=message;};
root.CITLOversight={openRegistrationNotice:item=>{
 if(!['faculty_registration','account_registered'].includes(item?.kind)||!['approved','rejected'].includes(item.payload?.status))return false;
 document.getElementById('notif-menu')?.classList.add('hidden');document.getElementById('citl-registration-decision')?.close();
 // Display this recipient-scoped notice itself; do not replace it with a generic history page.
 const d=document.createElement('dialog');d.id='citl-registration-decision';d.className='cm-dialog';d.dir='rtl';
 d.innerHTML='<header><strong data-title></strong><button type="button" data-close aria-label="إغلاق">×</button></header><div class="cm-body"><strong data-status></strong><p data-body></p><p data-department></p><time data-date></time><p>هذا إشعار بنتيجة المراجعة في التاريخ الموضح، ولا يتطلب اعتمادًا جديدًا.</p></div>';
 d.querySelector('[data-title]').textContent=item.title||'نتيجة اعتماد الحساب';d.querySelector('[data-status]').textContent=item.payload.status==='approved'?'تم الاعتماد':'لم يتم الاعتماد';
 d.querySelector('[data-body]').textContent=item.body||'';const department=item.payload.department_key;
 d.querySelector('[data-department]').textContent=root.CITLCourseDepartments[department]?.name||department||'—';
 const date=new Date(item.created_at);d.querySelector('[data-date]').textContent=Number.isNaN(date.getTime())?'':date.toLocaleString('ar-EG',{timeZone:'Africa/Cairo'});
 d.querySelector('[data-close]').onclick=()=>d.close();d.onclose=()=>d.remove();document.body.append(d);d.showModal();return true;
}};
root.CITLAdminAccess={openHistory:()=>location.assign('/dashboard/?open=activity')};
const cmIsPersonalFaculty=p=>Boolean(p&&p.faculty_verification_status==='approved'&&(['faculty','visiting_lecturer'].includes(p.account_type)||p.is_visiting_lecturer===true));
const cmSyncPersonalLinks=p=>{document.querySelectorAll('[data-cm-personal]').forEach(el=>{el.hidden=!cmIsPersonalFaculty(p);});};
root.addEventListener('citl-profile-loaded',e=>{const p=e.detail||root.currentUser;if(!p)return;cmSyncPersonalLinks(p);for(const suffix of['','-mob']){
 const name=document.getElementById('profile-name'+suffix),role=document.getElementById('profile-role'+suffix);
 if(name)name.textContent=p.full_name||p.email;if(role)role.textContent=[root.CITLCourseDepartments[p.department]?.name||p.department,p.position].filter(Boolean).join(' — ');
}});
document.addEventListener('click',e=>{if(!e.target.closest('#notif-menu,#notif-btn-wrapper,#notif-btn-wrapper-pc'))document.getElementById('notif-menu')?.classList.add('hidden');});
if('serviceWorker' in navigator)navigator.serviceWorker.register('/sw.js').catch(()=>{});

/* COURSES-UX-P1-20261221: unified 6-page Course Navigation Bar */
(function initUnifiedCourseNav(){
 const items=[
  {href:'/courses/?view=legacy',match:['/courses','/courses/','/courses/index.html'],label:'المتابعة التشغيلية',icon:'fa-clipboard-check'},
  {href:'/courses/my-courses.html',match:['/courses/my-courses.html'],label:'مقرراتي الدراسية',icon:'fa-book-reader',personal:true},
  {href:'/courses/academic-assignments.html',match:['/courses/academic-assignments.html'],label:'التكليفات الأكاديمية',icon:'fa-tasks'},
  {href:'/courses/preparation.html',match:['/courses/preparation.html'],label:'تعيين المنسقين',icon:'fa-user-tie'},
  {href:'/courses/operations.html',match:['/courses/operations.html'],label:'تشغيل الفصل',icon:'fa-cogs'},
  {href:'/courses/course-analytics.html',match:['/courses/course-analytics.html'],label:'التقارير والتحليلات',icon:'fa-chart-bar'}
 ];
 const normPath=raw=>{const p=(raw||'').replace(/\/+$/,'');return p==='/courses'?'/courses/':(raw||'/');};
 const mount=()=>{
  const main=document.getElementById('cm-main')||document.querySelector('main.cm-main');
  if(!main||main.querySelector('.cm-unified-nav'))return;
  const cur=normPath(location.pathname);
  const nav=document.createElement('nav');
  nav.className='cm-unified-nav';
  nav.setAttribute('aria-label','أقسام المقررات الدراسية');
  nav.dir='rtl';
  items.forEach(item=>{
   const a=document.createElement('a');
   a.className='cm-unified-nav__link';
   a.href=item.href;
   const isActive=item.match.some(m=>normPath(m)===cur)||location.pathname===item.href;
   if(isActive){a.classList.add('is-active');a.setAttribute('aria-current','page');}
   if(item.personal){a.setAttribute('data-cm-personal','');a.hidden=!cmIsPersonalFaculty(root.currentUser);}
   const icon=document.createElement('i');
   icon.className='fas '+item.icon;
   icon.setAttribute('aria-hidden','true');
   const text=document.createElement('span');
   text.textContent=item.label;
   a.append(icon,text);
   nav.append(a);
  });
  main.prepend(nav);
  if(root.currentUser)cmSyncPersonalLinks(root.currentUser);
 };
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});
 else mount();
})();

})(window);
