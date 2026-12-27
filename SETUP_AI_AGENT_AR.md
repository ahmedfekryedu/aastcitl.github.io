# تشغيل المساعد الذكي Dr. CITL (كل النظام ما عدا المقررات — للكمبيوتر فقط)

## خطوات التفعيل بالترتيب (3 خطوات مجانية فقط)

### الخطوة 1: رفع ملفات الواجهة إلى GitHub Pages
فك ضغط `citl-dr-citl-widget-v2.zip` داخل مجلد `aastcitl.github.io/` ووافق على استبدال الملفات، ثم:
```bash
git add .
git commit -m "Add Dr. CITL desktop AI assistant (full system except courses)"
git push
```
*(بعد الرفع اعمل Hard Refresh بـ `Ctrl + Shift + R`).*

### الخطوة 2: تشغيل دوال القراءة فقط في Supabase
افتح **Supabase → SQL Editor → New query**، انسخ محتوى ملف:
`supabase/sql/001_citl_ai_readonly_tools.sql`
واضغط **Run**.
*(9 دوال قراءة فقط `STABLE` بدون أي تعديل أو حذف، وتغطي كل النظام ما عدا قسم المقررات).*

### الخطوة 3: تشغيل عقل المساعد (Groq مجاني — Llama 3.3 70B)
1. أنشئ مفتاح API مجاني بدون فيزا من: https://console.groq.com/keys
2. افتح **Supabase → Edge Functions → Secrets** وأضف:
   - الاسم: `GROQ_API_KEY`
   - القيمة: المفتاح الذي نسخته
3. ارفع دالة `supabase/functions/citl-ai-agent/index.ts` باسم `citl-ai-agent` (من لوحة Supabase أو بالأمر `supabase functions deploy citl-ai-agent`).

## الصورتين داخل الحزمة
- `assets/dr-citl-idle.webp` و`assets/dr-citl-working.webp`: مأخوذتان من صورتيك الأصليتين النظيفتين (بدون أي لوجو أو علامة مائية لـ Gemini).
- إطار العرض مضبوط على نسبة `4:5` (`152×190`) مع `object-fit: contain` بحيث تظهر **الصورتان كاملتين** بدون قص.
