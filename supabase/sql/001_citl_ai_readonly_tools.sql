-- Dr. CITL AI Agent — Full System Read-Only Tools (بدون المقررات Courses)
-- لا يحتوي على أي INSERT / UPDATE / DELETE — قراءة فقط STABLE ويتحقق من auth.uid()
-- شغّل هذا الملف مرة واحدة في Supabase → SQL Editor.

-- 1) جدول القاعات والمعامل (المحاضرات + الحجوزات) ليوم أو قاعة محددة
CREATE OR REPLACE FUNCTION public.citl_ai_rooms_schedule(
  p_date date DEFAULT timezone('Africa/Cairo', now())::date,
  p_room text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_day text;
  v_lectures jsonb;
  v_meetings jsonb;
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  v_day := lower(trim(to_char(p_date, 'FMDay')));

  select coalesce(jsonb_agg(jsonb_build_object(
    'course', s.course_name,
    'code', s.course_code,
    'room', s.room_name,
    'instructor', s.instructor,
    'day', s.day_of_week,
    'time_slot', s.time_slot
  ) order by s.time_slot, s.room_name), '[]'::jsonb)
  into v_lectures
  from public.academic_schedule s
  join public.academic_terms t on t.id = s.term_id and t.is_active and t.schedule_deleted_at is null
  where (p_room is null or trim(p_room) = '' or s.room_name ilike '%' || trim(p_room) || '%')
    and (
      lower(trim(coalesce(s.day_of_week, ''))) ilike '%' || v_day || '%'
      or (v_day = 'saturday' and s.day_of_week ilike '%سبت%')
      or (v_day = 'sunday' and (s.day_of_week ilike '%أحد%' or s.day_of_week ilike '%احد%'))
      or (v_day = 'monday' and (s.day_of_week ilike '%إثنين%' or s.day_of_week ilike '%اثنين%'))
      or (v_day = 'tuesday' and s.day_of_week ilike '%ثلاثاء%')
      or (v_day = 'wednesday' and (s.day_of_week ilike '%أربعاء%' or s.day_of_week ilike '%اربعاء%'))
      or (v_day = 'thursday' and s.day_of_week ilike '%خميس%')
      or (v_day = 'friday' and s.day_of_week ilike '%جمعة%')
    );

  select coalesce(jsonb_agg(to_jsonb(m_row) order by m_row.start_time), '[]'::jsonb)
  into v_meetings
  from (
    select m.id, m.title, m.room_name, m.date, m.start_time, m.end_time, m.status
    from public.meetings m
    where m.date = p_date
      and (p_room is null or trim(p_room) = '' or m.room_name ilike '%' || trim(p_room) || '%')
    limit 40
  ) m_row;

  return jsonb_build_object(
    'date', p_date,
    'weekday', v_day,
    'lectures', v_lectures,
    'bookings', v_meetings
  );
end
$function$;

-- 2) الحجوزات وطلبات التعديل/الإلغاء المعلقة الآن
CREATE OR REPLACE FUNCTION public.citl_ai_pending_bookings()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
  into v_rows
  from (
    select m.id, m.title, m.room_name, m.date, m.start_time, m.end_time, m.status
    from public.meetings m
    where m.status in ('pending','modification_requested','cancellation_requested','deletion_requested')
    order by m.date asc, m.start_time asc
    limit 30
  ) x;

  return jsonb_build_object('count', jsonb_array_length(v_rows), 'bookings', v_rows);
end
$function$;

-- 3) جدول الامتحانات (exam_schedule)
CREATE OR REPLACE FUNCTION public.citl_ai_exams_schedule(
  p_query text DEFAULT NULL,
  p_date date DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb)
  into v_rows
  from (
    select to_jsonb(e) as r
    from public.exam_schedule e
    where (p_date is null or to_jsonb(e)::text ilike '%' || p_date::text || '%')
      and (v_q is null or to_jsonb(e)::text ilike '%' || v_q || '%')
    limit 35
  ) x;

  return jsonb_build_object('count', jsonb_array_length(v_rows), 'exams', v_rows);
end
$function$;

-- 4) سجلات الحضور والتواجد بالمحاضرات (lecture_presence_logs)
CREATE OR REPLACE FUNCTION public.citl_ai_attendance_summary(
  p_date date DEFAULT timezone('Africa/Cairo', now())::date,
  p_query text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb)
  into v_rows
  from (
    select to_jsonb(l) as r
    from public.lecture_presence_logs l
    where (p_date is null or to_jsonb(l)::text ilike '%' || p_date::text || '%')
      and (v_q is null or to_jsonb(l)::text ilike '%' || v_q || '%')
    limit 40
  ) x;

  return jsonb_build_object('date', p_date, 'count', jsonb_array_length(v_rows), 'logs', v_rows);
end
$function$;

-- 5) حجوزات القاعات والاجتماعات ومعامل الكمبيوتر SMRM (smrm_reservations_public)
CREATE OR REPLACE FUNCTION public.citl_ai_smrm_reservations(
  p_date date DEFAULT NULL,
  p_query text DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
  v_q text := nullif(trim(coalesce(p_query, '')), '');
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb)
  into v_rows
  from (
    select to_jsonb(s) as r
    from public.smrm_reservations_public s
    where (p_date is null or to_jsonb(s)::text ilike '%' || p_date::text || '%')
      and (v_q is null or to_jsonb(s)::text ilike '%' || v_q || '%')
    limit 35
  ) x;

  return jsonb_build_object('count', jsonb_array_length(v_rows), 'reservations', v_rows);
end
$function$;

-- 6) أحدث تغييرات/إجراءات الجدول (schedule_actions)
CREATE OR REPLACE FUNCTION public.citl_ai_schedule_actions(
  p_limit int DEFAULT 20
)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rows jsonb;
  v_lim int := greatest(1, least(coalesce(p_limit, 20), 40));
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(r), '[]'::jsonb)
  into v_rows
  from (
    select to_jsonb(a) as r
    from public.schedule_actions a
    order by a.created_at desc nulls last
    limit v_lim
  ) x;

  return jsonb_build_object('count', jsonb_array_length(v_rows), 'actions', v_rows);
end
$function$;

-- 7) ملخص حالة رسائل واتساب اليوم والطابور
CREATE OR REPLACE FUNCTION public.citl_ai_wa_status()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_today timestamptz := timezone('Africa/Cairo', now())::date::timestamp at time zone 'Africa/Cairo';
  v_counts jsonb;
  v_settings jsonb;
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select to_jsonb(s) into v_settings from public.citl_wa_settings s where s.id;

  select coalesce(jsonb_object_agg(status, cnt), '{}'::jsonb)
  into v_counts
  from (
    select status, count(*) as cnt
    from public.citl_wa_jobs
    where created_at >= v_today
    group by status
  ) x;

  return jsonb_build_object(
    'settings_mode', v_settings->>'mode',
    'today_counts', v_counts,
    'ready_now', (select count(*) from public.citl_wa_jobs where status = 'ready'),
    'failed_today', (select count(*) from public.citl_wa_jobs where created_at >= v_today and status = 'failed')
  );
end
$function$;

-- 8) البحث في أعضاء هيئة التدريس والموظفين والدليل (profiles + faculty_directory)
CREATE OR REPLACE FUNCTION public.citl_ai_faculty_lookup(p_query text)
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_profiles jsonb;
  v_directory jsonb;
  v_q text := trim(coalesce(p_query, ''));
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x)), '[]'::jsonb)
  into v_profiles
  from (
    select p.full_name, p.department, p.role, p.position, p.mobile,
           public.citl_wa_setup_status(p.id) as wa_status
    from public.profiles p
    where v_q = ''
       or coalesce(p.full_name,'') ilike '%' || v_q || '%'
       or coalesce(p.department,'') ilike '%' || v_q || '%'
       or coalesce(p.position,'') ilike '%' || v_q || '%'
    order by p.full_name
    limit 15
  ) x;

  select coalesce(jsonb_agg(r), '[]'::jsonb)
  into v_directory
  from (
    select to_jsonb(f) as r
    from public.faculty_directory f
    where v_q = '' or to_jsonb(f)::text ilike '%' || v_q || '%'
    limit 15
  ) x;

  return jsonb_build_object('profiles', v_profiles, 'directory', v_directory);
end
$function$;

-- 9) نظرة عامة على النظام (القاعات، الشاشات، التقارير، الإعدادات، الزيارات — بدون المقررات)
CREATE OR REPLACE FUNCTION public.citl_ai_system_overview()
RETURNS jsonb
LANGUAGE plpgsql
STABLE SECURITY DEFINER
SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_rooms jsonb;
  v_posters jsonb;
  v_batches jsonb;
  v_settings jsonb;
begin
  if auth.uid() is null then
    raise exception 'يلزم تسجيل الدخول';
  end if;

  select coalesce(jsonb_agg(to_jsonb(r)), '[]'::jsonb)
  into v_rooms
  from (select * from public.rooms limit 60) r;

  select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb)
  into v_posters
  from (select * from public.tv_posters limit 20) t;

  select coalesce(jsonb_agg(to_jsonb(b)), '[]'::jsonb)
  into v_batches
  from (select * from public.schedule_report_batches limit 10) b;

  select coalesce(jsonb_agg(to_jsonb(s)), '[]'::jsonb)
  into v_settings
  from (select * from public.site_settings limit 10) s;

  return jsonb_build_object(
    'excluded_module', 'courses',
    'rooms_count', jsonb_array_length(v_rooms),
    'rooms', v_rooms,
    'pending_bookings_count', (select count(*) from public.meetings where status in ('pending','modification_requested','cancellation_requested','deletion_requested')),
    'exams_count', (select count(*) from public.exam_schedule),
    'smrm_count', (select count(*) from public.smrm_reservations_public),
    'schedule_actions_count', (select count(*) from public.schedule_actions),
    'wa_ready_now', (select count(*) from public.citl_wa_jobs where status = 'ready'),
    'tv_posters', v_posters,
    'report_batches', v_batches,
    'site_settings', v_settings
  );
end
$function$;

GRANT EXECUTE ON FUNCTION public.citl_ai_rooms_schedule(date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_pending_bookings() TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_exams_schedule(text, date) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_attendance_summary(date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_smrm_reservations(date, text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_schedule_actions(int) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_wa_status() TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_faculty_lookup(text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.citl_ai_system_overview() TO authenticated;
