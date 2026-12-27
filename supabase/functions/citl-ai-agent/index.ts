// Dr. CITL AI Agent — Supabase Edge Function (Groq free tier, Llama 3.3 70B, Read-Only Tools)
// Covers the entire system EXCEPT courses.
// Required Secret: GROQ_API_KEY
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};

const GROQ_URL = 'https://api.groq.com/openai/v1/chat/completions';
const MODEL = Deno.env.get('CITL_AI_MODEL') || 'llama-3.3-70b-versatile';

const TOOLS = [
  {
    type: 'function',
    function: {
      name: 'rooms_schedule',
      description: 'قراءة جدول المحاضرات وحجوزات القاعات والمعامل (اللاب) ليوم معيّن بتوقيت القاهرة.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'التاريخ بصيغة YYYY-MM-DD' },
          room: { type: 'string', description: 'اسم القاعة أو المعمل مثل Lab أو 212 أو IMO 001 (اختياري)' },
        },
        required: ['date'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'pending_bookings',
      description: 'عرض الحجوزات وطلبات التعديل أو الإلغاء أو الحذف المعلقة الآن.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'exams_schedule',
      description: 'قراءة جدول الامتحانات والبحث فيه بالتاريخ أو القاعة أو الدكتور أو أي كلمة.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'كلمة بحث اختيارية مثل اسم مادة أو دكتور أو قاعة' },
          date: { type: 'string', description: 'التاريخ بصيغة YYYY-MM-DD (اختياري)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'attendance_summary',
      description: 'قراءة سجلات حضور وتواجد المحاضرات ليوم معيّن أو لشخص/قاعة معينة.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'التاريخ بصيغة YYYY-MM-DD' },
          query: { type: 'string', description: 'اسم دكتور أو قاعة أو كلمة بحث (اختياري)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'smrm_reservations',
      description: 'قراءة حجوزات القاعات والاجتماعات ومعامل الكمبيوتر (صفحة حجز القاعات SMRM) والبحث بالتاريخ أو الاسم أو القاعة.',
      parameters: {
        type: 'object',
        properties: {
          date: { type: 'string', description: 'التاريخ بصيغة YYYY-MM-DD (اختياري)' },
          query: { type: 'string', description: 'اسم أو كلمة بحث (اختياري)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'schedule_actions',
      description: 'عرض أحدث التغييرات والإجراءات والإلغاءات أو التعويضات على الجدول الدراسي.',
      parameters: {
        type: 'object',
        properties: {
          limit: { type: 'number', description: 'عدد السجلات المطلوبة (افتراضي 20، حد أقصى 40)' },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'wa_status',
      description: 'معرفة حالة إرسال إشعارات واتساب اليوم ووضع الإرسال الحالي وعدد الرسائل الجاهزة أو الفاشلة.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'faculty_lookup',
      description: 'البحث عن عضو هيئة تدريس أو موظف أو قسم في الحسابات والدليل ومعرفة بياناته وحالة واتساب.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', description: 'الاسم أو القسم أو المنصب' },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'system_overview',
      description: 'نظرة عامة على النظام (قائمة القاعات، الشاشات TV posters، دفعات التقارير، الإعدادات، وإحصائيات الحجوزات والامتحانات وواتساب — بدون المقررات).',
      parameters: { type: 'object', properties: {} },
    },
  },
];

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });

  try {
    const groqKey = Deno.env.get('GROQ_API_KEY');
    if (!groqKey) {
      return new Response(JSON.stringify({ error: 'لم يتم ضبط GROQ_API_KEY داخل Supabase Secrets بعد.' }), {
        status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const authHeader = req.headers.get('Authorization') || '';
    const sb = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_ANON_KEY')!,
      { global: { headers: { Authorization: authHeader } } },
    );

    const { data: userRes, error: userErr } = await sb.auth.getUser();
    if (userErr || !userRes?.user) {
      return new Response(JSON.stringify({ error: 'يلزم تسجيل الدخول لاستخدام المساعد.' }), {
        status: 401, headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const { message, history = [] } = await req.json();
    if (!message || typeof message !== 'string') {
      return new Response(JSON.stringify({ error: 'الرسالة فارغة.' }), {
        status: 400, headers: { ...CORS, 'Content-Type': 'application/json' },
      });
    }

    const todayCairo = new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date());
    const systemPrompt = [
      'أنت Dr. CITL، المساعد اللوجستي الذكي الرسمي لكلية النقل الدولي واللوجستيات.',
      `تاريخ اليوم بتوقيت القاهرة: ${todayCairo}.`,
      'تحدث بالعربية الواضحة المختصرة بطابع مهني ودود.',
      'تغطيتك تشمل النظام بالكامل ما عدا قسم المقررات (Courses) — إذا سألك المستخدم عن ملفات أو صلاحيات أو تفاصيل المقررات فوضّح له بلطف إنك مخصّص لكل النظام عدا قسم المقررات.',
      'لا تخمّن أي مواعيد أو حجوزات أو حالات — استخدم دائمًا الأدوات المتاحة لجلب البيانات الحية.',
      'كلمات المستخدم الشائعة: "اللاب" أو "المعمل" = قاعات المعامل (Lab/Computer Lab)، "بكرة" = اليوم التالي لتاريخ القاهرة، "النهاردة" = تاريخ اليوم.',
      'أنت للقراءة فقط ولا تنفّذ أي تعديل أو حذف.',
    ].join('\n');

    const messages: any[] = [
      { role: 'system', content: systemPrompt },
      ...(Array.isArray(history) ? history.slice(-8) : []),
      { role: 'user', content: message.slice(0, 1500) },
    ];

    async function callGroq(msgs: any[], allowTools = true) {
      const resp = await fetch(GROQ_URL, {
        method: 'POST',
        headers: { 'Authorization': `Bearer ${groqKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: MODEL,
          messages: msgs,
          temperature: 0.2,
          ...(allowTools ? { tools: TOOLS, tool_choice: 'auto' } : {}),
        }),
      });
      if (!resp.ok) throw new Error(`Groq HTTP ${resp.status}: ${await resp.text()}`);
      return resp.json();
    }

    let first = await callGroq(messages, true);
    let assistantMsg = first.choices?.[0]?.message;

    if (assistantMsg?.tool_calls?.length) {
      messages.push(assistantMsg);
      for (const tc of assistantMsg.tool_calls.slice(0, 5)) {
        const name = tc.function?.name;
        const args = JSON.parse(tc.function?.arguments || '{}');
        let toolOut: any = { error: 'أداة غير معروفة' };
        if (name === 'rooms_schedule') {
          const { data, error } = await sb.rpc('citl_ai_rooms_schedule', { p_date: args.date || todayCairo, p_room: args.room || null });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'pending_bookings') {
          const { data, error } = await sb.rpc('citl_ai_pending_bookings');
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'exams_schedule') {
          const { data, error } = await sb.rpc('citl_ai_exams_schedule', { p_query: args.query || null, p_date: args.date || null });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'attendance_summary') {
          const { data, error } = await sb.rpc('citl_ai_attendance_summary', { p_date: args.date || todayCairo, p_query: args.query || null });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'smrm_reservations') {
          const { data, error } = await sb.rpc('citl_ai_smrm_reservations', { p_date: args.date || null, p_query: args.query || null });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'schedule_actions') {
          const { data, error } = await sb.rpc('citl_ai_schedule_actions', { p_limit: args.limit || 20 });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'wa_status') {
          const { data, error } = await sb.rpc('citl_ai_wa_status');
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'faculty_lookup') {
          const { data, error } = await sb.rpc('citl_ai_faculty_lookup', { p_query: args.query || '' });
          toolOut = error ? { error: error.message } : data;
        } else if (name === 'system_overview') {
          const { data, error } = await sb.rpc('citl_ai_system_overview');
          toolOut = error ? { error: error.message } : data;
        }
        messages.push({ role: 'tool', tool_call_id: tc.id, content: JSON.stringify(toolOut) });
      }
      const second = await callGroq(messages, false);
      assistantMsg = second.choices?.[0]?.message;
    }

    return new Response(JSON.stringify({ reply: assistantMsg?.content || 'لم أتمكن من تجهيز رد الآن.' }), {
      headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  } catch (e) {
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...CORS, 'Content-Type': 'application/json' },
    });
  }
});
