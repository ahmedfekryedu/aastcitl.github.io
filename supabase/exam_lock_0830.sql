-- =====================================================================
--  القفل الكامل لجدول الاختبارات حتى الساعة 08:30 صباحًا بتوقيت القاهرة
--  exam_schedule — server-side lock (RPC gate + time-based RLS)
--
--  ماذا يفعل هذا الملف؟
--  1) ينشئ دالة citl_exam_today_subjects(p_date): تعيد أسماء المواد فقط
--     (course_name مميزة) لأي يوم — مسموح بها في أي وقت، للعدّاد الدوّار.
--  2) ينشئ دالة citl_exam_today_full(p_date): تعيد صفوف الاختبارات كاملة
--     فقط إذا تحقق أحد الشروط:
--       • المستخدم مسؤول (manager/admin) — للإدارة والاختبار.
--       • الساعة الآن 08:30 أو بعدها بتوقيت القاهرة.
--       • التاريخ المطلوب في الماضي بالنسبة لتوقيت القاهرة.
--     غير ذلك ترفع خطأ CITL_EXAM_NOT_YET ولا تعيد أي بيانات.
--  3) يفعّل RLS على exam_schedule ويستبدل سياساتها بالكامل بسياستين:
--       • سياسة المسؤولين (قراءة/كتابة كاملة لمديري النظام).
--       • سياسة بوابة الوقت (SELECT): التاريخ الماضي أو الساعة >= 08:30
--         بتوقيت القاهرة فقط — وهذا يمنع أيضًا تسريب Realtime قبل الموعد.
--  4) يلغي صلاحيات القراءة/الكتابة المباشرة عن anon/authenticated ثم
--     يعيد SELECT فقط لـ authenticated (للقنوات اللحظية والتوافق)،
--     ولا شيء لـ anon على الجدول نفسه (القراءة العامة تكون عبر الدالتين).
--
--  ملاحظات مهمة:
--  • دوال الإدارة الحالية (citl_schedule_admin، citl_exam_schedule_delete،
--    citl_exam_schedule_upload_chunk) تعمل بـ SECURITY DEFINER بمالك
--    postgres، فلا تتأثر بهذا القفل إطلاقًا.
--  • تاريخ مستقبلي (غير اليوم) قبل 08:30 يعيد أسماء المواد فقط عبر دالة
--    الأسماء، ولا يعيد التفاصيل — نفس قاعدة اليوم تمامًا.
--  • الملف idempotent: يمكن تشغيله أكثر من مرة بأمان.
--  • للتراجع استخدم ملف exam_lock_0830_rollback.sql.
-- =====================================================================

begin;

-- ---------------------------------------------------------------------
-- 1) دالة أسماء المواد فقط (تُستخدم في العدّاد قبل 08:30)
-- ---------------------------------------------------------------------
create or replace function public.citl_exam_today_subjects(p_date date)
returns table(course_name text)
language sql
stable
security definer
set search_path = public
as $$
  select distinct on (trim(es.course_name)) trim(es.course_name)
  from public.exam_schedule es
  where es.exam_date::text = p_date::text
    and coalesce(trim(es.course_name), '') <> ''
  order by trim(es.course_name);
$$;

-- ---------------------------------------------------------------------
-- 2) دالة الجدول الكامل (بوابة الوقت + استثناء المسؤولين)
-- ---------------------------------------------------------------------
create or replace function public.citl_exam_today_full(p_date date)
returns setof public.exam_schedule
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_now_cairo timestamptz := now() at time zone 'Africa/Cairo';
  v_today_cairo date := (now() at time zone 'Africa/Cairo')::date;
  v_open_time time;
  v_is_privileged boolean := false;
begin
  -- الساعة الحالية بتوقيت القاهرة بدون تاريخ
  v_open_time := (now() at time zone 'Africa/Cairo')::time;

  -- فحص المسؤولين: مدير كامل أو مسؤول بصلاحية إدارة الجداول
  if auth.uid() is not null then
    select coalesce(
      p.role = 'manager'
      and coalesce(p.permissions->>'full_access', '') = 'true'
      or p.role = 'manager'
         and coalesce(p.permissions->>'can_manage_schedules', '') = 'true',
      false)
      or coalesce(p.account_type = 'admin', false)
    into v_is_privileged
    from public.profiles p
    where p.id = auth.uid()
    limit 1;
  end if;

  if not (
    v_is_privileged
    or p_date::text < v_today_cairo::text
    or v_open_time >= time '08:30:00'
  ) then
    raise exception 'CITL_EXAM_NOT_YET' using errcode = '42501';
  end if;

  return query
  select *
  from public.exam_schedule es
  where es.exam_date::text = p_date::text
  order by es.start_time;
end;
$$;

-- ---------------------------------------------------------------------
-- 3) الصلاحيات على الدالتين
-- ---------------------------------------------------------------------
revoke all on function public.citl_exam_today_subjects(date) from public;
revoke all on function public.citl_exam_today_full(date) from public;
grant execute on function public.citl_exam_today_subjects(date) to anon, authenticated;
grant execute on function public.citl_exam_today_full(date) to anon, authenticated;

-- ---------------------------------------------------------------------
-- 4) RLS على exam_schedule: حذف كل السياسات الحالية ثم إنشاء سياستينا
-- ---------------------------------------------------------------------
alter table public.exam_schedule enable row level security;

do $$
declare
  pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'exam_schedule'
  loop
    execute format('drop policy %I on public.exam_schedule', pol.policyname);
  end loop;
end $$;

-- سياسة المسؤولين: كل العمليات لمديري النظام ومسؤولي إدارة الجداول
create policy citl_exam_admin_all
  on public.exam_schedule
  for all
  to authenticated
  using (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and (
          coalesce(p.account_type = 'admin', false)
          or (p.role = 'manager' and coalesce(p.permissions->>'full_access', '') = 'true')
          or (p.role = 'manager' and coalesce(p.permissions->>'can_manage_schedules', '') = 'true')
        )
    )
  )
  with check (
    exists (
      select 1 from public.profiles p
      where p.id = auth.uid()
        and (
          coalesce(p.account_type = 'admin', false)
          or (p.role = 'manager' and coalesce(p.permissions->>'full_access', '') = 'true')
          or (p.role = 'manager' and coalesce(p.permissions->>'can_manage_schedules', '') = 'true')
        )
    )
  );

-- سياسة بوابة الوقت: قراءة فقط عندما يحين الموعد أو التاريخ في الماضي
create policy citl_exam_time_gate_select
  on public.exam_schedule
  for select
  to anon, authenticated
  using (
    exam_date::text < ((now() at time zone 'Africa/Cairo')::date)::text
    or (now() at time zone 'Africa/Cairo')::time >= time '08:30:00'
  );

-- ---------------------------------------------------------------------
-- 5) صلاحيات الجدول: لا قراءة مباشرة لـ anon، وSELECT فقط لـ authenticated
--    (تظل القنوات اللحظية تعمل بعد الموعد، وRLS تمنع أي تسريب قبلها)
-- ---------------------------------------------------------------------
revoke all on public.exam_schedule from anon, authenticated;
grant select on public.exam_schedule to authenticated;

comment on function public.citl_exam_today_subjects(date) is
  'أسماء مواد الاختبارات فقط (course_name) لأي تاريخ — للعدّاد قبل 08:30 بتوقيت القاهرة.';
comment on function public.citl_exam_today_full(date) is
  'صفوف الاختبارات كاملة خلف بوابة 08:30 بتوقيت القاهرة (أو للمسؤولين أو التواريخ الماضية).';

commit;

-- =====================================================================
--  التحقق بعد التشغيل (اختياري — شغّله منفصلًا في SQL Editor):
--
--  -- أسماء اليوم فقط:
--  select * from public.citl_exam_today_subjects(current_date);
--
--  -- الجدول الكامل (قبل 08:30 سيرجع خطأ CITL_EXAM_NOT_YET):
--  select * from public.citl_exam_today_full(current_date);
--
--  -- السياسات الحالية على الجدول:
--  select policyname, cmd, roles from pg_policies
--   where schemaname = 'public' and tablename = 'exam_schedule';
-- =====================================================================
