-- =====================================================================
--  التراجع الكامل عن «القفل الكامل لجدول الاختبارات حتى 08:30»
--  exam_lock_0830.sql — rollback
--
--  ماذا يفعل؟
--  1) يحذف سياستَي القفل (الوقت + المسؤولين) من exam_schedule.
--  2) يعطّل RLS على الجدول ويرجع صلاحيات SELECT/INSERT/UPDATE/DELETE
--     إلى anon و authenticated كما كانت قبل القفل (الوضع الأصلي).
--  3) يحذف دالتَي citl_exam_today_subjects و citl_exam_today_full.
--
--  بعد تشغيل هذا الملف يرجع الجدول كما كان تمامًا قبل القفل.
--  ملاحظة: هذا التراجع يزيل الحماية — التفاصيل ستعود تصل للمتصفح
--  قبل 08:30 كما كان الوضع الأصلي. استخدمه فقط إذا أردت الإلغاء.
-- =====================================================================

begin;

-- حذف سياسات القفل إن وُجدت
drop policy if exists citl_exam_time_gate_select on public.exam_schedule;
drop policy if exists citl_exam_admin_all on public.exam_schedule;

-- إعادة الوضع الأصلي: RLS معطلة وصلاحيات كاملة للقراءة والكتابة
alter table public.exam_schedule disable row level security;
grant select, insert, update, delete on public.exam_schedule to anon, authenticated;

-- حذف دوال القفل
drop function if exists public.citl_exam_today_full(date);
drop function if exists public.citl_exam_today_subjects(date);

commit;

-- =====================================================================
--  التحقق بعد التراجع (اختياري):
--  select row_security from pg_tables
--   where schemaname = 'public' and tablename = 'exam_schedule';
--  -- المتوقع: row_security = false
-- =====================================================================
