# أرشفة ملفات المقررات غير المستخدمة (اختياري وآمن)

بعد فحص كامل الريبو (`aastcitl.github.io.zip`)، دي الملفات التي **لا يوجد لها أي استدعاء (0 refs)** في أي صفحة أو ملف JS/CSS:
1. `assets/course-form-definition.js` (22,543 B)
2. `assets/course-form-p2.js` (20,065 B)
3. `assets/course-preparation.js` (17,244 B)
4. `assets/course-workflow-ui-part.js` (20,505 B)

**ملاحظة مهمة:**
- ملف `assets/course-print-p4.css` **ليس مهملًا** — يتم تحميله ديناميكيًا من داخل `assets/course-print-p4.js` (سطر 17) في نافذة الطباعة، لذا **يجب إبقاؤه**.

## أمر نقل آمن وقابل للتراجع (PowerShell داخل مجلد `aastcitl.github.io`)
```powershell
New-Item -ItemType Directory -Force -Path "_archive/courses-unused" | Out-Null
git mv assets/course-form-definition.js assets/course-form-p2.js assets/course-preparation.js assets/course-workflow-ui-part.js _archive/courses-unused/
```
وللتراجع في أي وقت:
```powershell
git mv _archive/courses-unused/* assets/
```
