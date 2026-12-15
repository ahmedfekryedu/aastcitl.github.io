
    // =======================================================
    // 1. إعدادات الاتصال بـ Supabase (النسخة الموحدة والاحترافية)
    // =======================================================
    const SUPABASE_URL = 'https://xgqukdbonzukxrpjovmb.supabase.co';
    
    // المفتاح العادي (Public anon key)
    const SUPABASE_KEY = 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9.eyJpc3MiOiJzdXBhYmFzZSIsInJlZiI6InhncXVrZGJvbnp1a3hycGpvdm1iIiwicm9sZSI6ImFub24iLCJpYXQiOjE3NjM4OTg4MDMsImV4cCI6MjA3OTQ3NDgwM30.3-70d7uB-zjVF7Jfr8ZjITT7suYPo3EWsYngO-sFVqM';
    
    // حفظ factory الأصلي
    const supabaseFactory = window.supabase;

    // -------------------------------------------------------
    // أ. تهيئة العميل الأساسي (sb) - للمستخدم العادي
    // -------------------------------------------------------
    const sb = supabaseFactory.createClient(SUPABASE_URL, SUPABASE_KEY, {
    global: { fetch: window.CITLReadFetch },
        auth: {
            storageKey: 'sb-main-auth',
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true
        }
    });

    // -------------------------------------------------------
    // 🔥 Presence globals
    // -------------------------------------------------------
    window.sb = sb;
    window.PRESENCE_SUPABASE_URL = SUPABASE_URL;
    window.PRESENCE_SUPABASE_ANON_KEY = SUPABASE_KEY;

    // -------------------------------------------------------
    // 🔥 الربط العام (Global Exposure) - هذا يحل المشكلة 🔥
    // -------------------------------------------------------
    window.supabase = sb;
    window.supabaseAdmin = sb; // توافق للقراءة فقط؛ العمليات الحساسة عبر دوال SQL محمية

    // متغيرات عامة
    let currentUser = null;
    let cachedData = []; 
    let searchTimeout;
    let loaderStartTime = 0;
    let currentScheduleView = 'cards';
    let lastRenderedResults = [];
    let allRoomsCache = [];
    let todayActionsMap = new Map();
    let todayActionsDate = '';

    const CITL_PERIODS = [
        { code: 'P1', order: 1, label: 'الفترة الأولى', short: 'الفترة 1', range: '08:30 – 10:20', start: 510, end: 620 },
        { code: 'P2', order: 2, label: 'الفترة الثانية', short: 'الفترة 2', range: '10:30 – 12:20', start: 630, end: 740 },
        { code: 'P3', order: 3, label: 'الفترة الثالثة', short: 'الفترة 3', range: '12:30 – 02:20', start: 750, end: 860 },
        { code: 'P4', order: 4, label: 'الفترة الرابعة', short: 'الفترة 4', range: '02:30 – 04:20', start: 870, end: 980 },
        { code: 'P5', order: 5, label: 'الفترة الخامسة', short: 'الفترة 5', range: '04:30 – 06:20', start: 990, end: 1100 }
    ];

    function getCairoNowInfo() {
        if (window.CITLStudy && typeof window.CITLStudy.cairo === 'function') {
            return window.CITLStudy.cairo();
        }
        const now = new Date();
        const parts = Object.fromEntries(new Intl.DateTimeFormat('en-CA', {
            timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
            hour: '2-digit', minute: '2-digit', hourCycle: 'h23', weekday: 'long'
        }).formatToParts(now).map(p => [p.type, p.value]));
        return { date: `${parts.year}-${parts.month}-${parts.day}`, day: parts.weekday, minutes: Number(parts.hour) * 60 + Number(parts.minute) };
    }

    function getPeriodForSlot(timeSlot, periodOrder) {
        const slotInfo = (window.CITLStudy && typeof window.CITLStudy.slot === 'function')
            ? window.CITLStudy.slot(timeSlot)
            : { start: null, end: null };
        if (slotInfo && slotInfo.start !== null) {
            const matched = CITL_PERIODS.find(p => slotInfo.start >= (p.start - 15) && slotInfo.start <= p.end);
            if (matched) return matched;
        }
        const ord = Number(periodOrder);
        if (Number.isFinite(ord) && ord >= 1 && ord <= 5) {
            return CITL_PERIODS[ord - 1];
        }
        return null;
    }

    function getCurrentCairoPeriod(nowInfo = getCairoNowInfo()) {
        return CITL_PERIODS.find(p => nowInfo.minutes >= p.start && nowInfo.minutes <= p.end) || null;
    }

    function getNextCairoPeriod(nowInfo = getCairoNowInfo()) {
        return CITL_PERIODS.find(p => p.start > nowInfo.minutes) || CITL_PERIODS[0];
    }

    async function ensureTodayActions(force = false) {
        const cairo = getCairoNowInfo();
        if (!force && todayActionsDate === cairo.date && todayActionsMap.size > 0) return todayActionsMap;
        try {
            const { data, error } = await supabase
                .from('schedule_actions')
                .select('schedule_id, action_type, replacement_room, replacement_instructor, reason, action_date')
                .eq('action_date', cairo.date);
            if (!error && Array.isArray(data)) {
                const map = new Map();
                data.forEach(a => {
                    if (a && a.schedule_id != null) map.set(String(a.schedule_id), a);
                });
                todayActionsMap = map;
                todayActionsDate = cairo.date;
            }
        } catch (e) {
            console.warn('Could not load today schedule_actions:', e);
        }
        return todayActionsMap;
    }

// --- دوال التحكم في شاشة التحميل (نسخة index المتطورة) ---
window.showLoader = function(text) { window.CITLPageBoot.show(text); };
window.hideLoader = function() { window.CITLPageBoot.hide(); };    // دالة مساعدة
    window.showLoading = function(show) {
        if (show) { window.showLoader('جاري البحث...'); } 
        else { window.hideLoader(); }
    };

    // --- قاموس الترجمة للبحث ---
    const nameDictionary = {
        "ندى": "Nada", "عمر": "Omar", "دينا": "Dina", "نورهان": "Nourhan", "مروة": "Marwa", "شروق": "Shrouk", "بسنت": "Passent", "هايدي": "Haidy", "شهد": "Shahd", "أحمد": "Ahmed", "حبيبة": "Habiba", "شهاب": "Chehab", "محمد": "Mohamed", "سمر": "Summer", "آمنة": "Amnh", "شيرين": "Sherine", "جمال": "Gamal", "نانسي": "Nancy", "مها": "Maha", "مي": "Mai", "كيرلس": "Kerolous", "سلمى": "Salma", "لارا": "Lara", "أنطوان": "Antoine", "باهر": "Baher", "روان": "Rowan", "إيمان": "Iman", "عمرو": "Amr", "بسمة": "Basma", "ياسمين": "Yasmin", "زينة": "Zeina", "سيلفيا": "Silvia", "حسين": "Hussien", "أبانوب": "Abanob", "تامر": "Tamer", "صبحي": "Sobhy", "سالي": "Sally", "علاء": "Alaa", "ميرهان": "Merhan", "خالد": "Khaled", "مصطفى": "Moustafa", "هبة الله": "Heba-tallah", "لبنى": "Lubna", "إبراهيم": "Ibrahim", "سارة": "Sarah", "ميار": "Mayar", "هدير": "Hadeer", "هالة": "Halah", "محمود": "Mahmoud", "يارا": "Yara", "يمنى": "Yomna", "ريمون": "Remon", "هبة": "Heba", "أميرة": "Amira", "معتصم": "Moataseem", "نادر": "Nader", "إسلام": "Islam", "جيلان": "Jilan", "سلسبيل": "Salsabil", "مهند": "Mohannad", "جاسر": "Gasser", "سهيلة": "Sohaila", "جيهان": "Gehan", "جهاد": "Gehad", "أمينة": "Amina", "عبد الوهاب": "Abd El-Wahab", "رامي": "Ramy", "شيماء": "Shaimaa", "علي": "Ali", "مجدي": "Magdy", "عادل": "Adel", "فاروق": "Farouk", "دعاء": "Doaa", "دارين": "Dareen", "داليا": "Dalia", "عبد الرحمن": "Abdelrahman", "جنى": "Jana"
    };

    const daysMapAr = { 'Saturday': 'السبت', 'Sunday': 'الأحد', 'Monday': 'الاثنين', 'Tuesday': 'الثلاثاء', 'Wednesday': 'الأربعاء', 'Thursday': 'الخميس', 'Friday': 'الجمعة' };
    const daysMapEn = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

    // 1. تعريف الأقسام
    const departments = {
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
    };

// ============================================================
// 🔥 دالة التشغيل الرئيسية (بعد إضافة Presence) 🔥
// ============================================================
document.addEventListener('DOMContentLoaded', async () => {
    
    if (typeof window.showLoader === 'function') {
        // First-paint loader remains visible until initialization finishes.
    }

    try {
        const user = await window.CITLAuth.loadProfile();

        // تعريف المستخدم الحالي
        currentUser = user;

        // تحديث البروفايل الظاهر
        if (typeof updateSystemProfile === 'function') {
            updateSystemProfile(currentUser);
        }

        const nameEl = document.getElementById('profile-name');
        const roleEl = document.getElementById('profile-role');
        
        if (nameEl) nameEl.textContent = `مرحباً، ${user.full_name}`;

        if (roleEl) {
            const deptName = (typeof departments !== 'undefined' && departments[user.department]) 
                ? departments[user.department].name 
                : (user.department || 'مستخدم');

            const userPos = user.position ? ` - ${user.position}` : '';
            roleEl.textContent = `${deptName}${userPos}`;
        }

        // ---------------------------------------------------------
        // 🔥 تشغيل Presence لصفحة schedules
        // ---------------------------------------------------------
        if (window.presenceTracker) {
            try {
                window.presenceTracker.startForPage('schedules').catch(error => console.warn('Presence unavailable:', error));
            } catch (presenceError) {
                console.error('Presence schedules start failed:', presenceError);
            }
        }

        // إظهار زر الإدارة
        const adminBtn = document.getElementById('admin-toggle-btn');
        if (isManagerUser(user) && adminBtn) {
            adminBtn.classList.remove('hidden');
        }
        document.getElementById('admin-toggle-mob')?.classList.toggle('hidden',!isManagerUser(user));

        applyAdminVisibility(user);
        // تحميل بيانات الصفحة
        if (typeof loadFilterOptions === 'function') await loadFilterOptions();
        if (typeof refreshCache === 'function') await refreshCache();
        if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();

    } catch (error) {
        console.error("Error initializing:", error);
        if (!currentUser) window.CITLAuth.showFailure(error);
        showNotification("تعذر تحميل بيانات الجداول. يمكنك إعادة المحاولة من زر البحث.", "error");
    } finally {
        if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
        window.CITLPageBoot?.finish();
        if (typeof window.hideLoader === 'function') {
            window.hideLoader();
        }
    }
});

// تسجيل الخروج المباشر والآمن لمسح الجلسة بالكامل
async function handleLogout() {
    try {
        if (window.presenceTracker) {
            await window.presenceTracker.logout();
        }

        // تسجيل الخروج من سيرفر Supabase
        if (window.supabase) {
            await supabase.auth.signOut();
        }

        // مسح البيانات المحلية
        localStorage.removeItem('currentUser');
        localStorage.removeItem('sessionToken');
        localStorage.removeItem('sb-main-auth');
        localStorage.removeItem('presence_session_id');

        // التوجيه لصفحة الدخول
        window.location.href = '../';

    } catch (error) {
        console.error("خطأ أثناء تسجيل الخروج:", error);
        localStorage.clear();
        window.location.href = '../';
    }
}

        async function refreshCache() {
            const { data, error } = await supabase.from('academic_schedule').select('*');
            if (error) throw error;
            if (data) {
                cachedData = data;
                allRoomsCache = [...new Set(data.map(i => String(i.room_name || '').trim()).filter(Boolean))].sort();
            }
            await ensureTodayActions(true);
            if (typeof refreshLiveRoomsRadar === 'function') refreshLiveRoomsRadar();
            if (typeof populateAdvRoomsChips === 'function') populateAdvRoomsChips();
        }
       
        // --- 3. البحث الذكي المتطور ---
        function normalizeArabic(text) {
            if (!text) return "";
            return text
                .replace(/(آ|إ|أ)/g, 'ا')
                .replace(/ة/g, 'ه')
                .replace(/ى/g, 'ي')
                .replace(/[\u064B-\u065F\u0640]/g, '')
                .toLowerCase()
                .trim();
        }

        document.getElementById('smart-search').addEventListener('input', (e) => {
            clearTimeout(searchTimeout);
            const query = e.target.value;
            
            if (query.length < 2) {
                if (query.length === 0) resetView();
                return;
            }

            document.getElementById('smart-search').parentElement.classList.add('ai-pulse');

            searchTimeout = setTimeout(() => {
                processAIQuery(query);
                document.getElementById('smart-search').parentElement.classList.remove('ai-pulse');
            }, 600);
        });

// ============================================================
// دالة processAIQuery المُعدَّلة (التأسيس الاحترافي لدقة البحث)
// ============================================================
async function processAIQuery(query) {
    
    // 1. التجهيز والترجمة المبدئية
    let mappedQuery = normalizeArabic(query);
    
    // 🔥🔥 أ. منطق معالجة القاعات والأرقام والاختصارات 🔥🔥
    // نستخدم تعابير منتظمة للبحث عن الأرقام أو اختصارات القاعات الكبيرة (002, LAP, IMO)
    const roomMatch = query.match(/(\d{3})|(\d{1,2})|(\bLAP\b|\bIMO\b)/i);
    
    if (roomMatch) {
        // نأخذ التطابق الأول ونحوله لحروف كبيرة لزيادة احتمالية العثور عليه في room_name
        mappedQuery = roomMatch[0].toUpperCase().replace("قاعة", "").trim();
    } else if (mappedQuery.includes("لاب")) {
        // إذا بحث بالعربي "لاب"
        mappedQuery = "LAP";
    }

    // 🔥🔥 ب. محاولة الترجمة (للأسماء القصيرة والعربية) 🔥🔥
    for (const [arabicName, englishName] of Object.entries(nameDictionary)) {
        // نستخدم startsWith لزيادة احتمالية العثور على اسم قصير (مثل ن)
        if (mappedQuery.startsWith(arabicName) || mappedQuery.includes(arabicName)) {
            mappedQuery = englishName; 
            break; 
        }
    }
    // --------------------------------------------------

    // 2. إعدادات Fuse.js الاحترافية
    const fuseOptions = {
        // 🔥 زيادة الأوزان للعناصر المفتاحية لـ (المحاضر والقاعة)
        keys: [
            { name: 'instructor', weight: 15 }, // الأولوية القصوى
            { name: 'room_name', weight: 10 },   // أولوية عالية
            { name: 'course_name', weight: 0.3 }
        ],
        
        // 🔥 تقليل حد التسامح لدقة أعلى
        threshold: 0.1, 
        shouldSort: true, 
        includeScore: true, 
        ignoreLocation: true, 
        distance: 100, 
        // البحث عن كلمات تبدأ بـ حرفين على الأقل (لـ ن أو 00)
        minMatchCharLength: 2 
    };
    
    // 3. تنفيذ البحث
    const fuse = new Fuse(cachedData, fuseOptions);
    const searchResults = fuse.search(mappedQuery); 
    let filteredData = searchResults.map(r => r.item);
    
    // 4. بحث احتياطي في حال فشل Fuse (للتطابق العربي المباشر)
    if (filteredData.length === 0 && mappedQuery.length > 1) {
        const normQ = normalizeArabic(query);
        filteredData = cachedData.filter(item => 
            normalizeArabic(item.instructor).includes(normQ) ||
            normalizeArabic(item.course_name).includes(normQ) ||
            normalizeArabic(item.room_name).includes(normQ)
        );
    }

    if (query.length > 0) {
        // إذا كان هناك شيء مكتوب، اعرض النتائج المفلترة
        renderResults(filteredData);
    } else {
        // إذا كان مربع البحث فارغاً، عد للعرض الافتراضي
        resetView(); 
    }
}

        // --- دوال مساعدة للعرض ---
async function loadFilterOptions() {
            const { data, error } = await supabase.from('academic_schedule').select('instructor, course_name, room_name');
            if (error) throw error;
            if (data) {
                // استخراج القوائم الفريدة
                const instructors = [...new Set(data.map(i => i.instructor).filter(i => i))].sort();
                const courses = [...new Set(data.map(i => i.course_name).filter(i => i))].sort();
                const rooms = [...new Set(data.map(i => i.room_name).filter(i => i))].sort();
                
                // تعبئة فلاتر البحث (كما كان سابقاً)
                populateSelect('filter-instructor', instructors);
                populateSelect('filter-course', courses);
                populateSelect('filter-room', rooms);

                // === الإضافة الجديدة: تعبئة قائمة القاعات داخل المودال ===
                // populateSelect('input-room', rooms);
            }
        }

function populateSelect(id, items) {
    const select = document.getElementById(id);
    if (!select) return;

    // 1. ملء القائمة المخفية
    const defaultText = select.options[0].text;
    select.innerHTML = `<option value="">${defaultText}</option>`;
    items.forEach(i => select.innerHTML += `<option value="${i}">${i}</option>`);

    // 2. ملء القائمة الظاهرة
    const dropdown = select.closest('.custom-dropdown');
    if (dropdown) {
        const ul = dropdown.querySelector('.custom-dropdown-options');
        ul.innerHTML = `<li class="custom-option px-4 py-2.5 hover:bg-blue-50 cursor-pointer text-sm text-gray-700 border-b border-gray-50 font-bold" data-value="">${defaultText}</li>`;
        
        items.forEach(i => {
            ul.innerHTML += `<li class="custom-option px-4 py-2.5 hover:bg-blue-50 cursor-pointer text-sm text-gray-700 border-b border-gray-50" data-value="${i}">${i}</li>`;
        });
    }

    // 3. إعادة تشغيل التفاعل
    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
}

// ============================================================
// الدالة المُعدَّلة: applyFilters
// (تمت إضافة فلتر timeFilter الذي يعمل بعد جلب البيانات)
// ============================================================
async function applyFilters() {
    const day = document.getElementById('filter-day').value;
    const instructor = document.getElementById('filter-instructor').value;
    const course = document.getElementById('filter-course').value;
    const room = document.getElementById('filter-room').value;
    const rawTimeFilter = document.getElementById('filter-time') ? document.getElementById('filter-time').value : '';
    const container = document.getElementById('results-grid');

    if (!day && !instructor && !course && !room && !rawTimeFilter) {
        document.getElementById('results-count').innerText = '0 نتيجة';
        const pills = document.getElementById('schedule-summary-pills');
        if (pills) pills.classList.add('hidden');
        container.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6';
        container.innerHTML = `
            <div class="col-span-full bg-amber-50 border-r-4 border-[#F3A628] p-6 rounded-lg shadow-sm flex items-start gap-4 animate-pulse">
                <div class="bg-white p-2 rounded-full shadow-sm text-[#F3A628]">
                    <i class="fas fa-exclamation-triangle text-2xl"></i>
                </div>
                <div>
                    <h4 class="text-lg font-bold text-[#2A3475] mb-1">عفواً، يجب تحديد معيار للبحث!</h4>
                    <p class="text-gray-600 text-sm">يرجى اختيار (يوم، محاضر، مادة، قاعة، أو فترة دراسية) من القوائم أعلاه لعرض النتائج.</p>
                </div>
            </div>
        `;
        refreshLiveRoomsRadar();
        return;
    }

    showLoading(true);

    let resolvedPeriodCode = rawTimeFilter;
    if (rawTimeFilter === 'CURRENT') {
        const activeP = getCurrentCairoPeriod();
        if (!activeP) {
            showLoading(false);
            lastRenderedResults = [];
            document.getElementById('results-count').innerText = '0 نتيجة';
            const pills = document.getElementById('schedule-summary-pills');
            if (pills) pills.classList.add('hidden');
            container.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6';
            container.innerHTML = `
                <div class="col-span-full text-center py-16 flex flex-col items-center justify-center text-gray-500 bg-slate-50 rounded-3xl border-2 border-dashed border-slate-200">
                    <i class="far fa-clock text-5xl mb-3 text-[#2A3475]/30"></i>
                    <p class="font-black text-base md:text-lg text-[#2A3475]">لا توجد فترة دراسية جارية حالياً بتوقيت القاهرة</p>
                    <p class="text-xs md:text-sm text-gray-500 mt-1">الفترات الرسمية تبدأ من 08:30 صباحاً حتى 06:20 مساءً (الفترة الأولى إلى الخامسة).</p>
                </div>
            `;
            refreshLiveRoomsRadar();
            return;
        }
        resolvedPeriodCode = activeP.code;
    }

    let query = supabase.from('academic_schedule').select('*');
    if (day) query = query.eq('day_of_week', day);
    if (instructor) query = query.eq('instructor', instructor);
    if (course) query = query.eq('course_name', course);
    if (room) query = query.eq('room_name', room);
    query = query.order('period_order', { ascending: true });

    try {
        const [{ data, error }] = await Promise.all([query, ensureTodayActions()]);
        if (error) throw error;

        let filteredData = data || [];
        if (resolvedPeriodCode) {
            if (/^P[1-5]$/.test(resolvedPeriodCode)) {
                filteredData = filteredData.filter(item => {
                    const p = getPeriodForSlot(item.time_slot, item.period_order);
                    return p && p.code === resolvedPeriodCode;
                });
            } else {
                const legacyMap = { '08:30': 'P1', '12:30': 'P3', '16:30': 'P5' };
                const mappedCode = legacyMap[resolvedPeriodCode];
                if (mappedCode) {
                    filteredData = filteredData.filter(item => {
                        const p = getPeriodForSlot(item.time_slot, item.period_order);
                        return p && p.code === mappedCode;
                    });
                }
            }
        }

        renderResults(filteredData);
        refreshLiveRoomsRadar();
    } catch (error) {
        console.error("Schedule search failed:", error);
        showNotification("تعذر تحديث الجداول؛ النتائج الظاهرة لم تُحدّث. حاول مرة أخرى.", "error");
    } finally {
        showLoading(false);
    }
}

function setScheduleViewMode(mode) {
    currentScheduleView = (mode === 'table') ? 'table' : 'cards';
    const cardsBtn = document.getElementById('view-mode-cards');
    const tableBtn = document.getElementById('view-mode-table');
    if (cardsBtn && tableBtn) {
        if (currentScheduleView === 'cards') {
            cardsBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[#2A3475] text-white shadow-sm transition-all flex items-center gap-1.5';
            tableBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-600 hover:text-[#2A3475] transition-all flex items-center gap-1.5';
        } else {
            tableBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold bg-[#2A3475] text-white shadow-sm transition-all flex items-center gap-1.5';
            cardsBtn.className = 'px-3 py-1.5 rounded-lg text-xs font-bold text-gray-600 hover:text-[#2A3475] transition-all flex items-center gap-1.5';
        }
    }
    if (lastRenderedResults.length > 0) {
        renderResults(lastRenderedResults);
    }
}

function getLectureBadgeInfo(item, cairoInfo) {
    const act = todayActionsMap.get(String(item.id));
    if (item.day_of_week === cairoInfo.day && act) {
        if (act.action_type === 'cancel') {
            return { text: 'ملغاة اليوم', cls: 'bg-rose-50 text-rose-700 border-rose-200', dot: 'bg-rose-500' };
        }
        if (act.action_type === 'move_room' && act.replacement_room) {
            return { text: `منقولة إلى ${act.replacement_room}`, cls: 'bg-amber-50 text-amber-800 border-amber-200', dot: 'bg-amber-500' };
        }
        if (act.action_type === 'replace' && act.replacement_instructor) {
            return { text: `بديل: ${act.replacement_instructor}`, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500' };
        }
        if (act.action_type === 'replace_and_move') {
            return { text: `معدلة اليوم (${act.replacement_room || item.room_name})`, cls: 'bg-indigo-50 text-indigo-700 border-indigo-200', dot: 'bg-indigo-500' };
        }
    }
    if (item.day_of_week === cairoInfo.day && window.CITLStudy && typeof window.CITLStudy.slot === 'function') {
        const slot = window.CITLStudy.slot(item.time_slot);
        if (slot.start !== null && slot.end !== null) {
            if (cairoInfo.minutes >= slot.start && cairoInfo.minutes <= slot.end) {
                return { text: 'جارية الآن', cls: 'bg-emerald-50 text-emerald-700 border-emerald-200', dot: 'bg-emerald-500 animate-pulse' };
            }
            const diff = slot.start - cairoInfo.minutes;
            if (diff > 0 && diff <= 30) {
                return { text: `تبدأ بعد ${diff} د`, cls: 'bg-sky-50 text-sky-700 border-sky-200', dot: 'bg-sky-500' };
            }
        }
    }
    return null;
}

function renderResults(data) {
    lastRenderedResults = Array.isArray(data) ? data : [];
    const container = document.getElementById('results-grid');
    document.getElementById('results-count').innerText = `${lastRenderedResults.length} نتيجة`;
    container.innerHTML = '';

    const cairoInfo = getCairoNowInfo();
    const activePeriod = getCurrentCairoPeriod(cairoInfo);
    const pillsEl = document.getElementById('schedule-summary-pills');
    if (pillsEl) {
        if (lastRenderedResults.length > 0) {
            const uniqueRooms = new Set(lastRenderedResults.map(i => i.room_name).filter(Boolean)).size;
            const uniqueInstructors = new Set(lastRenderedResults.map(i => i.instructor).filter(Boolean)).size;
            pillsEl.innerHTML = `
                <span class="px-2.5 py-1 rounded-lg bg-[#2A3475]/5 text-[#2A3475] border border-[#2A3475]/10"><i class="fas fa-book-open ml-1 text-[#F3A628]"></i>${lastRenderedResults.length} محاضرة</span>
                <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200"><i class="fas fa-door-closed ml-1 text-[#2A3475]"></i>${uniqueRooms} قاعة</span>
                <span class="px-2.5 py-1 rounded-lg bg-slate-100 text-slate-700 border border-slate-200"><i class="fas fa-user-tie ml-1 text-[#2A3475]"></i>${uniqueInstructors} محاضر</span>
                ${activePeriod ? `<span class="px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 border border-emerald-200"><i class="fas fa-broadcast-tower ml-1"></i>الآن: ${activePeriod.label} (${activePeriod.range})</span>` : ''}
            `;
            pillsEl.classList.remove('hidden');
        } else {
            pillsEl.classList.add('hidden');
        }
    }

    const getNextDate = (dayNameEn) => {
        const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const targetIndex = days.indexOf(dayNameEn);
        if (targetIndex === -1) return '';
        const today = new Date();
        const currentDayIndex = today.getDay();
        let daysUntil = targetIndex - currentDayIndex;
        if (daysUntil < 0) daysUntil += 7;
        const targetDate = new Date(today);
        targetDate.setDate(today.getDate() + daysUntil);
        return targetDate.toLocaleDateString('en-GB', { day: 'numeric', month: 'numeric' });
    };

    const formatTimeDisplay = time => window.CITLStudy.slot(time).label;

    if (lastRenderedResults.length === 0) {
        container.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6';
        container.innerHTML = `<div class="col-span-full text-center py-20 flex flex-col items-center justify-center text-gray-400 bg-white rounded-3xl border-2 border-dashed border-gray-200"><i class="fas fa-search text-6xl mb-4 opacity-20"></i><p class="font-bold text-lg">لا توجد نتائج مطابقة للبحث</p></div>`;
        return;
    }

    if (currentScheduleView === 'table') {
        container.className = 'block';
        const rowsHtml = lastRenderedResults.map(item => {
            const dateStr = getNextDate(item.day_of_week);
            const displayTime = formatTimeDisplay(item.time_slot);
            const periodInfo = getPeriodForSlot(item.time_slot, item.period_order);
            const badge = getLectureBadgeInfo(item, cairoInfo);
            return `
                <tr onclick="handleCardClick('${item.id}')" class="border-b border-gray-100 hover:bg-blue-50/50 cursor-pointer transition-colors">
                    <td class="px-3 py-3 whitespace-nowrap font-bold text-[#2A3475]">${daysMapAr[item.day_of_week] || item.day_of_week} <span class="text-[10px] text-[#F3A628] mr-1">${dateStr}</span></td>
                    <td class="px-3 py-3 whitespace-nowrap">
                        ${periodInfo ? `<span class="inline-block text-[10px] font-black bg-[#2A3475]/10 text-[#2A3475] px-2 py-0.5 rounded ml-1">${periodInfo.short}</span>` : ''}
                        <span class="font-bold text-gray-700" dir="ltr">${displayTime}</span>
                    </td>
                    <td class="px-3 py-3 font-black text-gray-800">${item.course_name}${item.course_code && item.course_code !== 'EMPTY' ? ` <span class="text-[10px] font-bold text-gray-400">(${item.course_code})</span>` : ''}</td>
                    <td class="px-3 py-3 font-bold text-gray-700">${item.instructor || '—'}</td>
                    <td class="px-3 py-3 whitespace-nowrap"><span class="px-2.5 py-1 rounded-lg bg-[#2A3475]/5 text-[#2A3475] font-black text-xs border border-[#2A3475]/10">${item.room_name || '—'}</span></td>
                    <td class="px-3 py-3 whitespace-nowrap">${badge ? `<span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-bold ${badge.cls}"><span class="w-1.5 h-1.5 rounded-full ${badge.dot}"></span>${badge.text}</span>` : '<span class="text-[11px] text-gray-400 font-bold">مجدولة</span>'}</td>
                </tr>`;
        }).join('');
        container.innerHTML = `
            <div class="overflow-x-auto rounded-2xl border border-gray-200 shadow-sm bg-white">
                <table class="w-full text-right text-xs md:text-sm">
                    <thead class="bg-[#2A3475] text-white font-bold">
                        <tr>
                            <th class="px-3 py-3">اليوم</th>
                            <th class="px-3 py-3">الفترة والتوقيت</th>
                            <th class="px-3 py-3">المادة</th>
                            <th class="px-3 py-3">المحاضر</th>
                            <th class="px-3 py-3">القاعة</th>
                            <th class="px-3 py-3">الحالة</th>
                        </tr>
                    </thead>
                    <tbody>${rowsHtml}</tbody>
                </table>
            </div>`;
        return;
    }

    container.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6';
    const cardsHtml = lastRenderedResults.map(item => {
        const dateStr = getNextDate(item.day_of_week);
        const displayTime = formatTimeDisplay(item.time_slot);
        const periodInfo = getPeriodForSlot(item.time_slot, item.period_order);
        const badge = getLectureBadgeInfo(item, cairoInfo);

        return `
        <div onclick="handleCardClick('${item.id}')" class="schedule-card relative bg-white rounded-xl md:rounded-2xl shadow-sm hover:shadow-xl transition-all duration-300 overflow-hidden group border border-gray-100 cursor-pointer hover:-translate-y-1 h-full flex flex-col">
            <div class="absolute top-0 right-0 w-16 h-16 md:w-24 md:h-24 bg-[#F3A628]/10 rounded-bl-[60px] md:rounded-bl-[100px] -mr-4 -mt-4 transition-transform group-hover:scale-150 duration-500 pointer-events-none"></div>
            
            <div class="p-4 md:p-6 relative z-10 pointer-events-none flex flex-col h-full">
                <div class="flex justify-between items-start gap-2 mb-3 md:mb-4 pb-3 border-b border-gray-50">
                    <div class="flex flex-col">
                        <span class="text-[9px] md:text-[11px] text-gray-400 font-bold uppercase tracking-wider mb-0.5 md:mb-1">اليوم والتاريخ</span>
                        <div class="flex items-center gap-1.5 md:gap-2">
                            <span class="text-sm md:text-base font-black text-[#2A3475]">
                                ${daysMapAr[item.day_of_week] || item.day_of_week}
                            </span>
                            <span class="text-[10px] md:text-xs font-bold text-[#F3A628] bg-[#F3A628]/10 px-1.5 py-0.5 md:px-2 md:py-0.5 rounded-md">
                                ${dateStr}
                            </span>
                        </div>
                    </div>
                    
                    <div class="bg-gray-50 border border-gray-100 px-2.5 py-1 md:px-3 md:py-1.5 rounded-lg flex flex-col items-end gap-0.5 shadow-sm group-hover:bg-[#2A3475] group-hover:text-white transition-colors duration-300 min-w-[96px] text-left">
                        ${periodInfo ? `<span class="text-[9px] md:text-[10px] font-black text-[#2A3475] group-hover:text-[#F3A628]">${periodInfo.short}</span>` : ''}
                        <div class="flex items-center gap-1.5">
                            <i class="far fa-clock text-[10px] md:text-xs text-[#F3A628]"></i>
                            <span class="text-[11px] md:text-xs font-bold" dir="ltr">${displayTime}</span>
                        </div>
                    </div>
                </div>

                ${badge ? `
                <div class="mb-2.5">
                    <span class="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[10px] md:text-[11px] font-bold ${badge.cls}">
                        <span class="w-1.5 h-1.5 rounded-full ${badge.dot}"></span>
                        ${badge.text}
                    </span>
                </div>` : ''}
                
                <h3 class="text-sm md:text-lg font-black text-gray-800 leading-snug mb-2 min-h-[2.5rem] md:min-h-[3rem] line-clamp-2 group-hover:text-[#2A3475] transition-colors flex-grow">
                    ${item.course_name}
                </h3>

                ${(item.course_code && item.course_code !== 'EMPTY') ? `
                <div class="text-[11px] md:text-xs font-bold text-gray-600 mb-3 break-all">
                    <span class="inline-flex items-center px-2 py-1 rounded-lg bg-[#2A3475]/5 text-[#2A3475] border border-[#2A3475]/10">
                        كود المادة
                    </span>
                    <span class="mr-2 font-black text-gray-700">${item.course_code}</span>
                </div>` : ''}

                <div class="h-px w-full bg-gradient-to-r from-transparent via-gray-200 to-transparent mb-3 md:mb-4"></div>

                <div class="space-y-3 md:space-y-4 mt-auto">
                    <div class="flex items-center gap-2 md:gap-3">
                        <div class="w-8 h-8 md:w-10 md:h-10 rounded-full bg-blue-50 flex items-center justify-center text-[#2A3475] shrink-0">
                            <i class="fas fa-chalkboard-teacher text-sm md:text-lg"></i>
                        </div>
                        <div class="flex flex-col min-w-0">
                            <span class="text-[9px] md:text-xs text-gray-500 font-bold">المحاضر</span>
                            <span class="text-xs md:text-base font-bold text-gray-800 truncate max-w-[150px] md:max-w-[200px]">${item.instructor}</span>
                        </div>
                    </div>

                    <div class="flex items-center gap-2 md:gap-3">
                        <div class="w-8 h-8 md:w-10 md:h-10 rounded-full bg-[#F3A628]/20 flex items-center justify-center text-[#d48a1b] shrink-0">
                            <i class="fas fa-map-marker-alt text-sm md:text-lg"></i>
                        </div>
                        <div class="flex flex-col min-w-0">
                            <span class="text-[9px] md:text-xs text-gray-500 font-bold">القاعة</span>
                            <span class="text-xs md:text-base font-black text-[#2A3475] bg-gray-50 px-2 py-0.5 md:px-3 md:py-0.5 rounded border border-gray-100 w-fit">
                                ${item.room_name}
                            </span>
                        </div>
                    </div>
                </div>
            </div>
        </div>`;
    }).join('');
    container.innerHTML = cardsHtml;
}

function showLoading(show) {
    const spinner = document.getElementById('loading-spinner');
    const grid = document.getElementById('results-grid');
    if (show) {
        spinner.classList.remove('hidden');
        grid.classList.add('opacity-50');
    } else {
        spinner.classList.add('hidden');
        grid.classList.remove('opacity-50');
    }
}

function selectDropdownValue(selectId, value) {
    const select = document.getElementById(selectId);
    if (!select) return;
    select.value = value;
    const dropdown = select.closest('.custom-dropdown');
    if (dropdown) {
        const displaySpan = dropdown.querySelector('.custom-dropdown-display span');
        const matchedOpt = Array.from(select.options).find(o => o.value === value);
        if (displaySpan && matchedOpt) displaySpan.textContent = matchedOpt.textContent.trim();
    }
}

function quickFilterToday() {
    const cairo = getCairoNowInfo();
    selectDropdownValue('filter-day', cairo.day === 'Friday' ? 'Saturday' : cairo.day);
    selectDropdownValue('filter-time', '');
    applyFilters();
}

function quickFilterLiveNow() {
    const cairo = getCairoNowInfo();
    selectDropdownValue('filter-day', cairo.day === 'Friday' ? 'Saturday' : cairo.day);
    selectDropdownValue('filter-time', 'CURRENT');
    applyFilters();
}

function quickFilterNextPeriod() {
    const cairo = getCairoNowInfo();
    const nextP = getNextCairoPeriod(cairo);
    selectDropdownValue('filter-day', cairo.day === 'Friday' ? 'Saturday' : cairo.day);
    selectDropdownValue('filter-time', nextP ? nextP.code : 'P1');
    applyFilters();
}

function selectRadarRoom(roomName) {
    selectDropdownValue('filter-room', roomName);
    applyFilters();
    document.getElementById('results-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function refreshLiveRoomsRadar() {
    const freeEl = document.getElementById('radar-free-rooms');
    const countEl = document.getElementById('radar-free-count');
    const subtitleEl = document.getElementById('radar-subtitle');
    const badgeEl = document.getElementById('radar-period-badge');
    const busyEl = document.getElementById('radar-busy-summary');
    if (!freeEl || !busyEl) return;

    const cairo = getCairoNowInfo();
    const selectedDay = document.getElementById('filter-day')?.value || (cairo.day === 'Friday' ? 'Saturday' : cairo.day);
    const selectedTime = document.getElementById('filter-time')?.value || '';

    let targetPeriod = null;
    if (/^P[1-5]$/.test(selectedTime)) {
        targetPeriod = CITL_PERIODS.find(p => p.code === selectedTime) || null;
    } else {
        targetPeriod = getCurrentCairoPeriod(cairo) || getNextCairoPeriod(cairo);
    }

    const dayLabel = daysMapAr[selectedDay] || selectedDay;
    if (subtitleEl) subtitleEl.textContent = `حالة القاعات ليوم ${dayLabel} — ${targetPeriod ? `${targetPeriod.label} (${targetPeriod.range})` : 'اليوم بالكامل'}`;
    if (badgeEl) badgeEl.textContent = targetPeriod ? `${targetPeriod.short} • ${targetPeriod.range}` : 'اليوم';

    const roomsList = allRoomsCache.length
        ? allRoomsCache
        : [...new Set((cachedData || []).map(i => String(i.room_name || '').trim()).filter(Boolean))].sort();

    if (!roomsList.length) {
        freeEl.innerHTML = '<span class="text-xs text-gray-500 font-bold">جاري تحميل قائمة القاعات...</span>';
        if (countEl) countEl.textContent = '0';
        busyEl.innerHTML = '<p>لا توجد بيانات قاعات بعد.</p>';
        return;
    }

    const busyRooms = new Set();
    let cancelledCount = 0;
    (cachedData || []).forEach(item => {
        if (item.day_of_week !== selectedDay) return;
        const p = getPeriodForSlot(item.time_slot, item.period_order);
        if (targetPeriod && (!p || p.code !== targetPeriod.code)) return;
        const act = (selectedDay === cairo.day) ? todayActionsMap.get(String(item.id)) : null;
        if (act && act.action_type === 'cancel') {
            cancelledCount++;
            return;
        }
        const effectiveRoom = (act && (act.action_type === 'move_room' || act.action_type === 'replace_and_move') && act.replacement_room)
            ? act.replacement_room
            : item.room_name;
        if (effectiveRoom) busyRooms.add(String(effectiveRoom).trim());
    });

    const freeRooms = roomsList.filter(r => !busyRooms.has(r));
    if (countEl) countEl.textContent = String(freeRooms.length);
    freeEl.innerHTML = freeRooms.length
        ? freeRooms.map(r => `<button type="button" onclick="selectRadarRoom('${r.replace(/'/g, "\'")}')" class="px-2.5 py-1.5 rounded-lg bg-white hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 text-xs font-black shadow-sm transition-all">${r}</button>`).join('')
        : '<span class="text-xs text-emerald-800 font-bold">جميع القاعات مشغولة في هذه الفترة.</span>';

    busyEl.innerHTML = `
        <p>إجمالي القاعات المسجلة: <span class="text-[#2A3475] font-black">${roomsList.length}</span></p>
        <p>قاعات بها محاضرات الآن: <span class="text-amber-700 font-black">${busyRooms.size}</span></p>
        <p>قاعات متاحة حالياً: <span class="text-emerald-700 font-black">${freeRooms.length}</span></p>
        ${cancelledCount > 0 ? `<p>محاضرات ملغاة حررت قاعات اليوم: <span class="text-rose-700 font-black">${cancelledCount}</span></p>` : ''}
    `;
}

function resetFilters() {
    lastRenderedResults = [];
    ['filter-day', 'filter-instructor', 'filter-course', 'filter-room', 'filter-time'].forEach(id => selectDropdownValue(id, ''));
    const pills = document.getElementById('schedule-summary-pills');
    if (pills) pills.classList.add('hidden');
    const grid = document.getElementById('results-grid');
    grid.className = 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4 md:gap-6';
    grid.innerHTML = `
        <div class="col-span-full text-center py-24 flex flex-col items-center justify-center text-gray-400">
            <div class="bg-gray-50 p-6 rounded-full mb-4 shadow-inner">
                <i class="fas fa-layer-group text-5xl opacity-30 text-[#2A3475]"></i>
            </div>
            <p class="font-bold text-lg text-gray-500">لم يتم تحديد معايير العرض</p>
            <p class="text-sm text-gray-400 mt-2">استخدم أدوات التصفية بالأعلى للبدء</p>
        </div>
    `;
    const searchEl = document.getElementById('smart-search');
    if (searchEl) searchEl.value = '';
    document.getElementById('results-count').innerText = '0 نتيجة';
    refreshLiveRoomsRadar();
}

// دالة تشغيل القوائم المنسدلة (النسخة الذكية)
function setupCustomDropdowns() {
    // 1. معالجة زر الفتح والإغلاق
    document.querySelectorAll('.custom-dropdown-display').forEach(display => {
        // إزالة المستمعين القدامى
        const newDisplay = display.cloneNode(true);
        display.parentNode.replaceChild(newDisplay, display);

        newDisplay.addEventListener('click', (e) => {
            e.stopPropagation();
            const dropdown = newDisplay.closest('.custom-dropdown');
            const options = dropdown.querySelector('.custom-dropdown-options');

            document.querySelectorAll('.custom-dropdown-options').forEach(opt => {
                if(opt !== options) opt.classList.remove('show');
            });

            options.classList.toggle('show');
            
            // تدوير السهم
            const arrow = newDisplay.querySelector('.fa-chevron-down');
            if(arrow) arrow.style.transform = options.classList.contains('show') ? 'rotate(180deg)' : 'rotate(0deg)';
        });
    });

    // 2. معالجة اختيار العناصر باستخدام (Event Delegation) عشان تشتغل مع العناصر الديناميكية
    if (!window.dropdownsDelegated) {
        document.addEventListener('click', function(e) {
            // لو الضغطة كانت على خيار من القائمة
            const option = e.target.closest('.custom-option');
            
            if (option) {
                const dropdown = option.closest('.custom-dropdown');
                if (!dropdown) return;

                const hiddenSelect = dropdown.querySelector('select');
                const displaySpan = dropdown.querySelector('.custom-dropdown-display span');
                
                // تحديث الشكل
                if (displaySpan) displaySpan.textContent = option.textContent.trim();
                
                // تحديث القيمة وتشغيل الفلتر
                if (hiddenSelect) {
                    hiddenSelect.value = option.dataset.value;
                    hiddenSelect.dispatchEvent(new Event('change')); // هيشغل دالة التواريخ فوراً
                }
                
                // إغلاق القائمة
                const optionsContainer = dropdown.querySelector('.custom-dropdown-options');
                if (optionsContainer) optionsContainer.classList.remove('show');
                
                // إرجاع السهم لشكله الطبيعي
                const arrow = dropdown.querySelector('.fa-chevron-down');
                if(arrow) arrow.style.transform = 'rotate(0deg)';
            } else {
                // لو ضغط برة، اقفل كل القوائم
                document.querySelectorAll('.custom-dropdown-options').forEach(opt => {
                    opt.classList.remove('show');
                });
                document.querySelectorAll('.fa-chevron-down').forEach(arrow => {
                    arrow.style.transform = 'rotate(0deg)';
                });
            }
        });
        window.dropdownsDelegated = true; // عشان نمنع تكرار الـ Event Listener
    }
}
        
// ============================================================
    // 🔥 تعريف المتغير العام (Global) لمنع الخطأ 🔥
    // ============================================================
    let selectedInstructors = new Set(); // تم توحيد الاسم

    function isManagerUser(userObj) {
    return !!(userObj && window.CITLPermissions.full(userObj));
}

function hasApprovedTeachingIdentity(user) {
    return ['faculty', 'visiting_lecturer'].includes(user?.account_type)
        && user.faculty_verification_status === 'approved'
        && Array.isArray(user.linked_instructors)
        && user.linked_instructors.some(name => typeof name === 'string' && name.trim());
}
function syncScheduleEntryAccess(user) {
    const faculty = hasApprovedTeachingIdentity(user), manager = isManagerUser(user);
    applyAdminVisibility(user);
    document.querySelectorAll('[data-schedule-hub]').forEach(el => {
        const canHub = manager || window.CITLPermissions.can(user, 'can_view_reports');
        el.classList.toggle('hidden', !faculty && !canHub);
        const label = canHub ? 'الحضور والتقارير' : 'إجراءات المحاضرات';
        const span = el.querySelector('span');
        if (span) span.textContent = label;
        else for (const node of el.childNodes) if (node.nodeType === Node.TEXT_NODE && node.textContent.trim()) node.textContent = ' ' + label + ' ';
    });
    document.querySelectorAll('[data-personal-schedule-entry]').forEach(el => el.classList.toggle('hidden', !faculty));
    document.getElementById('admin-toggle-mob')?.classList.toggle('hidden',!isManagerUser(user));
    const grid = document.getElementById('schedule-entry-tools');
    if (grid) grid.style.gridTemplateColumns = 'repeat(auto-fit, minmax(min(100%, 260px), 1fr))';
    const count = document.getElementById('schedule-entry-count');
    if (count) count.textContent = 'أدوات الجداول';
    grid?.querySelector('button[onclick*="openScheduleReportsModal"]')?.classList.toggle('hidden',!manager);
    window.CITLBookingReports?.mount();
}
window.addEventListener('citl-profile-loaded', event => syncScheduleEntryAccess(event.detail));
function openScheduleHub() {
    const user = window.currentUser;
    if (isManagerUser(user)||window.CITLPermissions.can(user,'can_view_reports')) openScheduleEntryModal();
    else if (hasApprovedTeachingIdentity(user)) openMyScheduleModal();
}
let citlPersonalScheduleRouteOpened=false;
window.addEventListener('citl-profile-loaded',event=>{
    if(citlPersonalScheduleRouteOpened||new URLSearchParams(location.search).get('open')!=='my-schedule')return;
    citlPersonalScheduleRouteOpened=true;
    setTimeout(()=>openMyScheduleModal(),0);
});
function openScheduleEntryModal() {
    if (!isManagerUser(window.currentUser)&&!window.CITLPermissions.can(window.currentUser,'can_view_reports')) return;
    syncScheduleEntryAccess(window.currentUser);
    const modal = document.getElementById('schedule-entry-modal');
    if (!modal) return;
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeScheduleEntryModal() {
    const modal = document.getElementById('schedule-entry-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function setDefaultReportDates() {
    const fromEl = document.getElementById('report-date-from');
    const toEl = document.getElementById('report-date-to');
    const printDateEl = document.getElementById('report-print-date');

    const today = new Date();
    const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);

    // مهم: نخلي نهاية التقرير تمتد 7 أيام لقدام
    const reportEnd = new Date(today);
    reportEnd.setDate(reportEnd.getDate() + 7);

    const fromISO = firstDay.toISOString().slice(0, 10);
    const toISO = reportEnd.toISOString().slice(0, 10);

    if (fromEl && !fromEl.value) fromEl.value = fromISO;
    if (toEl && !toEl.value) toEl.value = toISO;

    if (printDateEl) {
        printDateEl.textContent = today.toLocaleString('ar-EG');
    }
}

async function openScheduleReportsModal() {
    const user = JSON.parse(localStorage.getItem('currentUser') || 'null');

    if (!isManagerUser(user)) {
        return showNotification('هذه الصفحة متاحة للمديرين فقط', 'error');
    }

    setDefaultReportDates();

    const modal = document.getElementById('schedule-reports-modal');
    if (!modal) return;

    modal.classList.remove('hidden');
    modal.classList.add('flex');

    await loadFacultyDirectoryLookup();
    populateReportDepartmentOptions();
    populateReportFacultyOptions();
    await populateCreatedBySuggestions();

    if (typeof setupCustomDropdowns === 'function') {
        setupCustomDropdowns();
    }

    await loadScheduleReports();
}

function closeScheduleReportsModal() {
    const modal = document.getElementById('schedule-reports-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

function attendanceStatusCounted(status) {
    return ['on_time', 'late', 'replacement_expected', 'before_lecture'].includes(String(status || '').trim());
}

function getLectureStatusLabel(status) {
    switch (status) {
        case 'on_time': return 'في الموعد';
        case 'late': return 'متأخر';
        case 'before_lecture': return 'قبل المحاضرة';
        case 'after_lecture': return 'بعد المحاضرة';
        case 'replacement_expected': return 'إحلال مطلوب';
        case 'replaced_out': return 'تم الإحلال لغيره';
        case 'cancelled': return 'ملغاة';
        case 'no_lecture_today': return 'لا توجد محاضرة';
        default: return status || '—';
    }
}

function getArabicDayName(day) {
    const map = {
        'Saturday': 'السبت',
        'Sunday': 'الأحد',
        'Monday': 'الاثنين',
        'Tuesday': 'الثلاثاء',
        'Wednesday': 'الأربعاء',
        'Thursday': 'الخميس',
        'Friday': 'الجمعة'
    };
    return map[day] || day || '—';
}

const attendanceManagement = { loaded: false, bound: false, state: {}, scheduleRows: [], reportScans: [], reportLoading: false, scheduleFingerprint: '', scheduleChanged: false, activeTab: 'visitors', qrRestoreNotice: '' };
const AM_SCHEDULE_FINGERPRINT_KEY = 'citl-attendance-schedule-fingerprint-v2';
const AM_QR_CACHE_KEY = 'citl-attendance-room-qr-cache-v1';
const AM_QR_DB_NAME = 'citl-attendance-storage-v1';
const AM_QR_DB_STORE = 'qr-cache';
const AM_QR_DB_RECORD = 'active-room-codes';

function amReadLocalQrCache() {
    try {
        const parsed = JSON.parse(localStorage.getItem(AM_QR_CACHE_KEY) || '{}');
        return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch (_) {
        return {};
    }
}

function amOpenQrDatabase() {
    return new Promise(resolve => {
        if (!window.indexedDB) return resolve(null);
        try {
            const request = window.indexedDB.open(AM_QR_DB_NAME, 1);
            request.onupgradeneeded = () => {
                const db = request.result;
                if (!db.objectStoreNames.contains(AM_QR_DB_STORE)) db.createObjectStore(AM_QR_DB_STORE);
            };
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => resolve(null);
            request.onblocked = () => resolve(null);
        } catch (_) {
            resolve(null);
        }
    });
}

async function amReadDurableQrCache() {
    const db = await amOpenQrDatabase();
    if (!db) return {};
    try {
        return await new Promise(resolve => {
            const transaction = db.transaction(AM_QR_DB_STORE, 'readonly');
            const request = transaction.objectStore(AM_QR_DB_STORE).get(AM_QR_DB_RECORD);
            request.onsuccess = () => {
                const value = request.result;
                resolve(value && typeof value === 'object' && !Array.isArray(value) ? value : {});
            };
            request.onerror = () => resolve({});
            transaction.oncomplete = () => db.close();
            transaction.onabort = () => { db.close(); resolve({}); };
        });
    } catch (_) {
        db.close();
        return {};
    }
}

async function amWriteDurableQrCache(cache) {
    const db = await amOpenQrDatabase();
    if (!db) return false;
    try {
        return await new Promise(resolve => {
            const transaction = db.transaction(AM_QR_DB_STORE, 'readwrite');
            transaction.objectStore(AM_QR_DB_STORE).put(cache || {}, AM_QR_DB_RECORD);
            transaction.oncomplete = () => { db.close(); resolve(true); };
            transaction.onerror = () => { db.close(); resolve(false); };
            transaction.onabort = () => { db.close(); resolve(false); };
        });
    } catch (_) {
        db.close();
        return false;
    }
}

async function amReadQrCache() {
    const durable = await amReadDurableQrCache(), local = amReadLocalQrCache();
    const merged = { ...durable };
    for (const [termId, rooms] of Object.entries(local)) {
        if (!rooms || typeof rooms !== 'object') continue;
        merged[termId] = { ...(merged[termId] || {}) };
        for (const [room, code] of Object.entries(rooms)) {
            const current = merged[termId][room];
            if (!current || String(code?.saved_at || '') > String(current.saved_at || '')) merged[termId][room] = code;
        }
    }
    return merged;
}

async function amWriteQrCache(cache) {
    try { localStorage.setItem(AM_QR_CACHE_KEY, JSON.stringify(cache || {})); } catch (_) { /* لا نعطل الصفحة إذا امتلأت مساحة التخزين */ }
    await amWriteDurableQrCache(cache || {});
}

function amQrRawToken(qr) {
    if (qr?.token) return String(qr.token);
    try { return new URL(String(qr?.url || ''), window.location.origin).searchParams.get('t') || ''; } catch (_) { return ''; }
}

async function amRememberQrCodes(generated, termId, replaceTerm = false) {
    if (!termId) return;
    const cache = await amReadQrCache();
    if (replaceTerm || !cache[termId] || typeof cache[termId] !== 'object') cache[termId] = {};
    (generated || []).forEach(qr => {
        const roomName = String(qr?.room_name || '').trim();
        const token = amQrRawToken(qr);
        if (!roomName || !qr?.url || !token) return;
        cache[termId][roomName] = { room_name: roomName, url: String(qr.url), token, token_hint: token.slice(-8), saved_at: new Date().toISOString() };
    });
    await amWriteQrCache(cache);
}

async function amForgetQrCode(termId, roomName) {
    const cache = await amReadQrCache();
    if (!cache[termId]) return;
    delete cache[termId][String(roomName || '').trim()];
    if (!Object.keys(cache[termId]).length) delete cache[termId];
    await amWriteQrCache(cache);
}

async function amCachedActiveQrCodes() {
    const termId = document.getElementById('am-qr-term')?.value || amDefaultTermId();
    if (!termId) return [];
    const cache = await amReadQrCache();
    const termCache = cache[termId] && typeof cache[termId] === 'object' ? cache[termId] : {};
    const activeTokens = (attendanceManagement.state.rooms || []).filter(item => item.term_id === termId && item.is_active);
    const activeRooms = new Set(activeTokens.map(item => String(item.room_name || '').trim()));
    let changed = false;
    Object.keys(termCache).forEach(roomName => {
        if (!activeRooms.has(roomName)) { delete termCache[roomName]; changed = true; }
    });
    const restored = activeTokens.flatMap(active => {
        const roomName = String(active.room_name || '').trim();
        const cached = termCache[roomName];
        if (!cached?.url) return [];
        const token = amQrRawToken(cached);
        if (!token || (active.token_hint && !token.endsWith(String(active.token_hint)))) {
            delete termCache[roomName]; changed = true; return [];
        }
        return [{ room_name: roomName, url: cached.url, token }];
    });
    if (changed) {
        if (Object.keys(termCache).length) cache[termId] = termCache; else delete cache[termId];
        await amWriteQrCache(cache);
    }
    return restored;
}

function amQrFunctionMissing(error) {
    return error?.code === 'PGRST202' || error?.code === '42883';
}

async function amQrRequest(name, args) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    try { return await window.supabase.rpc(name, args).abortSignal(controller.signal); }
    finally { clearTimeout(timer); }
}

async function amRestorePrintedQr(roomName, input, button) {
    button.disabled = true;
    try {
        const url = new URL(input.value.trim());
        const token = url.searchParams.get('t');
        if (!token || !/^\/attendance\/?$/.test(url.pathname)) throw new Error('ألصق رابط رمز الحضور المطبوع كاملًا');
        const termId = document.getElementById('am-qr-term').value;
        const { data, error } = await amQrRequest('citl_room_qr_restore', { p_term_id: termId, p_codes: [{ room_name: roomName, token }] });
        if (error) throw error;
        if (!data?.generated?.some(qr => qr.room_name === roomName && qr.token === token)) throw new Error('الرابط لا يطابق الرمز النشط لهذه القاعة');
        await amRememberQrCodes(data.generated, termId, true);
        attendanceManagement.qrRestoreNotice = '';
        await amRenderGeneratedQrCodes(await amCachedActiveQrCodes());
        amSetStatus('تم استعادة نفس الرمز وحفظه؛ الرمز المطبوع لم يتغير', 'success');
    } catch (error) {
        amSetStatus(amQrFunctionMissing(error) ? 'طبّق ملف SUPABASE-QR-RESTORE.sql أولًا' : (error instanceof TypeError ? 'ألصق رابط رمز الحضور المطبوع كاملًا' : error.message), 'error');
    } finally { button.disabled = false; }
}

async function amRestoreQrCodes() {
    const termId = document.getElementById('am-qr-term')?.value || amDefaultTermId();
    const cached = await amCachedActiveQrCodes();
    attendanceManagement.qrRestoreNotice = '';
    try {
        const { data, error } = await amQrRequest('citl_room_qr_restore', { p_term_id: termId, p_codes: cached.map(qr => ({ room_name: qr.room_name, token: amQrRawToken(qr) })) });
        if (error) throw error;
        if (!Array.isArray(data?.generated)) throw new Error('تعذر قراءة الرموز المحفوظة');
        await amRememberQrCodes(data.generated, termId, true);
        return await amCachedActiveQrCodes();
    } catch (error) {
        attendanceManagement.qrRestoreNotice = amQrFunctionMissing(error)
            ? 'حفظ الرموز بين الأجهزة يحتاج تحديث استعادة QR في Supabase. الرموز المتاحة على هذا المتصفح تظهر بالأسفل.'
            : 'تعذر جلب الرموز المحفوظة الآن. تظهر النسخة المتاحة على هذا المتصفح؛ أعد المحاولة من تحديث البيانات.';
        return cached;
    }
}

async function amGenerateStoredQr(termId, roomName = null) {
    const { data, error } = await amQrRequest('citl_generate_saved_room_qr', { p_term_id: termId, p_room_name: roomName });
    if (error) {
        if (amQrFunctionMissing(error)) throw new Error('طبّق ملف SUPABASE-QR-RESTORE.sql أولًا لحفظ الرموز واستعادتها تلقائيًا');
        throw error;
    }
    if (!data?.ok) throw new Error('تعذر إنشاء الرمز');
    return data;
}

function amDepartmentName(key) {
    return departments?.[key]?.name || key || '—';
}

function amDefaultTermId() {
    return (attendanceManagement.state.terms || []).find(term => term.is_active)?.id
        || (attendanceManagement.state.terms || [])[0]?.id || '';
}

function amFillActiveTermSelect(selectId) {
    const select = document.getElementById(selectId); if (!select) return;
    const termId = amDefaultTermId(); const term = (attendanceManagement.state.terms || []).find(item => item.id === termId);
    select.replaceChildren();
    if (termId) { const option = document.createElement('option'); option.value = termId; option.textContent = term?.name || 'الترم النشط'; select.appendChild(option); select.value = termId; }
}

function amNormalizeName(value) {
    return String(value || '').normalize('NFKD').replace(/[\u064B-\u065F\u0670]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().toLowerCase();
}

function amBuildScheduleFingerprint() {
    const rows = attendanceManagement.scheduleRows.length
        ? attendanceManagement.scheduleRows.map(row => ({ id: row.id, instructor: row.instructor, course_name: row.course_name, room_name: row.room_name, day_of_week: row.day_of_week, time_slot: row.time_slot, status: row.status }))
        : (attendanceManagement.state.schedule_instructors || []).map(row => ({ instructor: row.full_name, lecture_count: row.lecture_count, rooms: [...(row.rooms || [])].sort() }));
    const source = JSON.stringify(rows.sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b), 'ar')));
    let hash = 2166136261;
    for (let index = 0; index < source.length; index += 1) { hash ^= source.charCodeAt(index); hash = Math.imul(hash, 16777619); }
    return `${rows.length}:${(hash >>> 0).toString(16)}`;
}

function amEvaluateScheduleRenewal() {
    const fingerprint = amBuildScheduleFingerprint(); attendanceManagement.scheduleFingerprint = fingerprint;
    const previous = localStorage.getItem(AM_SCHEDULE_FINGERPRINT_KEY);
    const activeTerm = (attendanceManagement.state.terms || []).find(term => term.is_active) || (attendanceManagement.state.terms || [])[0];
    const serverFingerprint = String(activeTerm?.code || '').startsWith('AUTO-') ? String(activeTerm.code).slice(5) : '';
    const activeVisitors = amSelectedTermVisitors().filter(visitor => visitor.is_active);
    const candidateIds = new Set((attendanceManagement.state.schedule_instructors || []).map(item => item.visitor_id).filter(Boolean));
    const candidateNames = new Set((attendanceManagement.state.schedule_instructors || []).map(item => amNormalizeName(item.full_name)));
    const hasStaleVisitors = activeVisitors.some(visitor => !candidateIds.has(visitor.id) && !candidateNames.has(amNormalizeName(visitor.full_name)));
    const fingerprintChanged = Boolean(previous && previous !== fingerprint);
    const serverScheduleChanged = Boolean(serverFingerprint && serverFingerprint !== fingerprint);
    attendanceManagement.scheduleChanged = serverScheduleChanged || (activeVisitors.length > 0 && (fingerprintChanged || hasStaleVisitors));
    const banner = document.getElementById('am-schedule-renewal'); const message = document.getElementById('am-schedule-renewal-message');
    banner?.classList.toggle('hidden', !attendanceManagement.scheduleChanged);
    if (message && attendanceManagement.scheduleChanged) message.textContent = (attendanceManagement.state.schedule_instructors || []).length
        ? 'تم تحديث بيانات جدول SQL. راجع الترم وتواريخه من إدارة الجداول ثم راجع اختيارات المنتدبين.'
        : 'تم مسح جدول المحاضرات الحالي. راجع الترم والمنتدبين من إدارة الجداول.';
    if (!attendanceManagement.scheduleChanged) localStorage.setItem(AM_SCHEDULE_FINGERPRINT_KEY, fingerprint);
}

function amFormatDate(value) {
    return value ? new Date(value).toLocaleString('ar-EG') : '—';
}

function amFormatLectureTime(session) {
    const start = String(session?.start_time || '').slice(0, 5);
    const end = String(session?.end_time || '').slice(0, 5);
    return start && end ? `${start} - ${end}` : '—';
}

function amSetStatus(message, type = 'info') {
    const box = document.getElementById('am-status');
    if (!box) return;
    if (!message) { box.classList.add('hidden'); return; }
    box.textContent = message;
    box.className = `mb-4 rounded-xl border px-4 py-3 text-sm font-bold ${type === 'error'
        ? 'bg-red-50 border-red-200 text-red-700'
        : type === 'success' ? 'bg-green-50 border-green-200 text-green-700'
        : 'bg-blue-50 border-blue-200 text-[#2A3475]'}`;
}

function amSetDropdownValue(selectId, value) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const normalized = value == null ? '' : String(value);
    select.value = [...select.options].some(option => option.value === normalized) ? normalized : '';
    const label = select.options[select.selectedIndex]?.textContent || select.options[0]?.textContent || 'اختر';
    const span = select.closest('.custom-dropdown')?.querySelector('.custom-dropdown-display span');
    if (span) span.textContent = label;
}

function amFillDropdown(selectId, listId, placeholder, items, preferredValue) {
    const select = document.getElementById(selectId);
    const list = document.getElementById(listId);
    if (!select || !list) return;
    const oldValue = preferredValue === undefined ? select.value : preferredValue;
    select.replaceChildren(); list.replaceChildren();
    const add = (value, label) => {
        const option = document.createElement('option'); option.value = value; option.textContent = label; select.appendChild(option);
        const item = document.createElement('li'); item.className = 'custom-option'; item.dataset.value = value; item.textContent = label; list.appendChild(item);
    };
    add('', placeholder);
    items.forEach(item => add(String(item.value ?? ''), String(item.label ?? '')));
    amSetDropdownValue(selectId, oldValue);
}

async function amApi(action, payload = {}) {
    if (!window.CITLSecure?.invoke) throw new Error('واجهة الأمان لم تكتمل بعد؛ أعد المحاولة خلال لحظة');
    return window.CITLSecure.invoke(action, payload);
}

async function amRpc(functionName, args = {}) {
    const request = window.supabase.rpc(functionName, args);
    const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة الاتصال؛ حاول مرة أخرى')), 15000));
    const { data, error } = await Promise.race([request, timeout]);
    if (error || data?.ok === false) throw new Error(error?.message || data?.error || 'تعذر إتمام العملية');
    return data;
}

function amEmptyRow(colspan, message = 'لا توجد بيانات') {
    const row = document.createElement('tr');
    const cell = document.createElement('td'); cell.colSpan = colspan; cell.className = 'px-4 py-10 text-center text-gray-400 font-bold'; cell.textContent = message;
    row.appendChild(cell); return row;
}

function amCell(value, className = 'px-3 py-2.5 whitespace-nowrap font-bold text-gray-600') {
    const cell = document.createElement('td'); cell.className = className; cell.textContent = value ?? '—'; return cell;
}

function amSwitchTab(tab) {
    if (attendanceManagement.departmentOnly) tab='reports';
    attendanceManagement.activeTab = tab;
    if(tab==='qr'){document.getElementById('am-content')?.classList.remove('hidden');document.getElementById('am-loading')?.classList.add('hidden');window.CITLRoomQr?.load();}
    document.querySelectorAll('[data-am-panel]').forEach(panel => panel.classList.toggle('hidden', panel.id !== `am-panel-${tab}`));
    document.querySelectorAll('[data-am-tab]').forEach(button => {
        const active = button.dataset.amTab === tab;
        button.classList.toggle('bg-[#2A3475]', active); button.classList.toggle('text-white', active); button.classList.toggle('border-[#2A3475]', active);
        button.classList.toggle('bg-white', !active); button.classList.toggle('text-[#2A3475]', !active); button.classList.toggle('border-gray-200', !active);
        const help = button.querySelector('span:last-child');
        if (help) { help.classList.toggle('text-gray-500', !active); help.classList.toggle('opacity-80', active); }
    });
}

function amResetVisitorForm() {
    const form = document.getElementById('am-visitor-form'); if (!form) return;
    const termId = form.elements.term_id.value || amDefaultTermId();
    form.reset(); form.elements.id.value = ''; form.elements.is_active.checked = true;
    amSetDropdownValue('am-visitor-term', termId); amSetDropdownValue('am-visitor-name', '');
    amSetDropdownValue('am-visitor-department', ''); amSetDropdownValue('am-visitor-profile', '');
    amFillVisitorAccounts();
    document.getElementById('am-visitor-submit').innerHTML = '<i class="fas fa-user-plus ml-2"></i>حفظ المنتدب';
    document.getElementById('am-visitor-reset').classList.add('hidden');
    document.getElementById('am-visitor-meta').textContent = 'اختر اسمًا لعرض عدد المحاضرات والقاعات.';
}

function amSelectedTermVisitors() {
    const termId = document.getElementById('am-visitor-term')?.value || amDefaultTermId();
    return (attendanceManagement.state.term_visitors || []).filter(visitor => visitor.term_id === termId);
}

function amUpdateVisitorMeta() {
    const name = document.getElementById('am-visitor-name')?.value;
    const candidate = (attendanceManagement.state.schedule_instructors || []).find(item => item.full_name === name);
    const meta = document.getElementById('am-visitor-meta'); if (!meta) return;
    if (!candidate) { meta.textContent = name ? 'هذا الاسم غير موجود في الجدول الحالي.' : 'اختر اسمًا لعرض عدد المحاضرات والقاعات.'; return; }
    const assigned = amSelectedTermVisitors().some(visitor => visitor.id === candidate.visitor_id);
    meta.textContent = `${candidate.lecture_count || 0} محاضرة • القاعات: ${(candidate.rooms || []).join('، ') || 'غير محددة'}${assigned ? ' • محدد كمنتدب في الجدول الحالي' : ''}`;
}

function amEditVisitor(visitor) {
    const form = document.getElementById('am-visitor-form'); if (!form) return;
    form.elements.id.value = visitor.id || '';
    amSetDropdownValue('am-visitor-term', visitor.term_id || amDefaultTermId());
    if (![...form.elements.full_name.options].some(option => option.value === visitor.full_name)) {
        const option = document.createElement('option'); option.value = visitor.full_name; option.textContent = `${visitor.full_name} — غير موجود في الجدول الحالي`; form.elements.full_name.appendChild(option);
        const item = document.createElement('li'); item.className = 'custom-option'; item.dataset.value = visitor.full_name; item.textContent = option.textContent; document.getElementById('am-visitor-name-options').appendChild(item);
    }
    amSetDropdownValue('am-visitor-name', visitor.full_name);
    amFillVisitorAccounts(visitor.profile_id || '');
    amSetDropdownValue('am-visitor-department', visitor.department_key || '');
    amSetDropdownValue('am-visitor-profile', visitor.profile_id || '');
    form.elements.aliases.value = Array.isArray(visitor.aliases) ? visitor.aliases.filter(Boolean).join('، ') : (visitor.aliases || '');
    form.elements.is_active.checked = Boolean(visitor.is_active);
    document.getElementById('am-visitor-submit').innerHTML = '<i class="fas fa-save ml-2"></i>حفظ التعديل';
    document.getElementById('am-visitor-reset').classList.remove('hidden');
    amUpdateVisitorMeta();
    form.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

function amSelectVisitorCandidate() {
    const name = document.getElementById('am-visitor-name')?.value;
    if (!name) { amResetVisitorForm(); return; }
    const candidate = (attendanceManagement.state.schedule_instructors || []).find(item => item.full_name === name);
    const assignment = candidate?.visitor_id ? amSelectedTermVisitors().find(item => item.id === candidate.visitor_id) : null;
    if (assignment?.is_active) { amEditVisitor(assignment); return; }
    const identity = assignment || (attendanceManagement.state.visitors || []).find(item => item.id === candidate?.visitor_id);
    const form = document.getElementById('am-visitor-form');
    form.elements.id.value = identity?.id || '';
    amSetDropdownValue('am-visitor-department', identity?.department_key || '');
    amFillVisitorAccounts(identity?.profile_id || '');
    amSetDropdownValue('am-visitor-profile', identity?.profile_id || '');
    form.elements.aliases.value = Array.isArray(identity?.aliases) ? identity.aliases.filter(Boolean).join('، ') : (identity?.aliases || '');
    form.elements.is_active.checked = true; amUpdateVisitorMeta();
}

function amRenderVisitors() {
    const body = document.getElementById('am-visitors-rows'); body.replaceChildren(); const visitors = amSelectedTermVisitors().filter(visitor => visitor.is_active);
    if (!visitors.length) { body.appendChild(amEmptyRow(5, 'لم يتم اختيار منتدبين من جدول المحاضرات الحالي')); return; }
    visitors.forEach(visitor => {
        const row = document.createElement('tr'); row.className = 'hover:bg-gray-50';
        const profile = (attendanceManagement.state.profiles || []).find(item => item.id === visitor.profile_id);
        row.append(amCell(visitor.full_name), amCell(amDepartmentName(visitor.department_key)), amCell(profile?.full_name || profile?.email || 'غير مربوط'), amCell(visitor.is_active ? 'نشط' : 'موقوف'));
        const controls = document.createElement('td'); controls.className = 'px-3 py-2.5 whitespace-nowrap';
        const wrap = document.createElement('div'); wrap.className = 'flex gap-2';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'px-3 py-2 rounded-lg bg-blue-50 text-[#2A3475] font-black text-xs'; edit.textContent = 'تعديل'; edit.addEventListener('click', () => amEditVisitor(visitor));
        const toggle = document.createElement('button'); toggle.type = 'button'; toggle.className = `px-3 py-2 rounded-lg font-black text-xs ${visitor.is_active ? 'bg-red-50 text-red-600' : 'bg-green-50 text-green-700'}`; toggle.textContent = visitor.is_active ? 'إيقاف' : 'تفعيل';
        toggle.addEventListener('click', async () => { toggle.disabled = true; try { await amApi('visitor.save', { data: { ...visitor, aliases: visitor.aliases || [], is_active: !visitor.is_active } }); await amLoadData(); amSetStatus('تم تحديث حالة المنتدب في الجدول الحالي', 'success'); } catch (error) { amSetStatus(error.message, 'error'); } finally { toggle.disabled = false; } });
        wrap.append(edit, toggle); controls.appendChild(wrap); row.appendChild(controls); body.appendChild(row);
    });
}

function amRenderHeads() {
    const list = document.getElementById('am-heads-list'); list.replaceChildren(); const heads = attendanceManagement.state.heads || [];
    if (!heads.length) { const empty = document.createElement('div'); empty.className = 'md:col-span-2 text-center py-8 text-gray-400 font-bold'; empty.textContent = 'لم يتم تحديد رؤساء أقسام بعد'; list.appendChild(empty); return; }
    heads.forEach(head => {
        const card = document.createElement('div'); card.className = 'text-right rounded-xl border border-gray-200 bg-gray-50 p-4 hover:border-[#2A3475]/40 transition-all';
        const dept = document.createElement('div'); dept.className = 'font-black text-[#2A3475]'; dept.textContent = amDepartmentName(head.department_key);
        const person = document.createElement('div'); person.className = 'text-xs text-gray-500 font-bold mt-2'; person.textContent = head.profiles?.full_name || head.profiles?.email || '—';
        const actions = document.createElement('div'); actions.className = 'flex gap-2 mt-4';
        const edit = document.createElement('button'); edit.type = 'button'; edit.className = 'flex-1 px-3 py-2 rounded-lg bg-blue-50 text-[#2A3475] font-black text-xs'; edit.innerHTML = '<i class="fas fa-pen ml-1"></i>تعديل';
        edit.addEventListener('click', () => { amSetDropdownValue('am-head-department', head.department_key); amSetDropdownValue('am-head-profile', head.profile_id); document.getElementById('am-head-form').scrollIntoView({ behavior: 'smooth', block: 'start' }); });
        const remove = document.createElement('button'); remove.type = 'button'; remove.className = 'flex-1 px-3 py-2 rounded-lg bg-red-50 text-red-600 font-black text-xs'; remove.innerHTML = '<i class="fas fa-trash ml-1"></i>حذف'; remove.addEventListener('click', () => amDeleteDepartmentHead(head, remove));
        actions.append(edit, remove); card.append(dept, person, actions); list.appendChild(card);
    });
}

async function amDeleteDepartmentHead(head, button) {
    const confirmFn = window.showConfirmDialog || window.showCustomConfirm || (async message => confirm(message));
    if (!await confirmFn(`سيتم حذف تعيين رئيس قسم «${amDepartmentName(head.department_key)}». هل تريد المتابعة؟`)) return;
    const original = button?.innerHTML; if (button) { button.disabled = true; button.innerHTML = '<i class="fas fa-circle-notch fa-spin ml-1"></i>جاري الحذف'; }
    try {
        const request = window.supabase.rpc('citl_delete_department_head', { p_department_key: head.department_key });
        const timeout = new Promise((_, reject) => setTimeout(() => reject(new Error('انتهت مهلة الاتصال؛ حاول مرة أخرى')), 15000));
        const { data, error } = await Promise.race([request, timeout]);
        if (error || data?.ok === false) throw new Error(error?.message || data?.error || 'تعذر حذف رئيس القسم');
        await amLoadData(); amSwitchTab('heads'); amSetStatus('تم حذف تعيين رئيس القسم بنجاح', 'success');
    } catch (error) { amSetStatus(error.message, 'error'); }
    finally { if (button) { button.disabled = false; button.innerHTML = original; } }
}

function amRenderQrEligibility() {
    const termId = document.getElementById('am-qr-term')?.value || amDefaultTermId();
    const rooms = (attendanceManagement.state.qr_eligible_rooms || []).filter(room => room.term_id === termId);
    const summary = document.getElementById('am-qr-summary'); const list = document.getElementById('am-eligible-rooms'); list.replaceChildren();
    summary.textContent = rooms.length ? `جاهز إنشاء QR لـ ${rooms.length} قاعة تحتوي على محاضرات للمنتدبين.` : 'لا توجد قاعات مؤهلة بعد. حدّد المنتدبين واربط الحسابات ثم اضغط «مزامنة الجدول».';
    rooms.forEach(room => { const chip = document.createElement('span'); chip.className = 'px-3 py-2 rounded-full bg-[#2A3475]/5 border border-[#2A3475]/10 text-[#2A3475] text-xs font-black'; chip.textContent = `${room.room_name} • ${room.visitor_count} منتدب`; list.appendChild(chip); });
    document.getElementById('am-generate').disabled = !termId || !rooms.length;
}

function amRenderActiveQrTokens() {
    const termId = document.getElementById('am-qr-term')?.value || amDefaultTermId();
    const list = document.getElementById('am-active-qr-list'); if (!list) return; list.replaceChildren();
    const tokens = (attendanceManagement.state.rooms || []).filter(token => token.term_id === termId && token.is_active);
    if (!tokens.length) { const empty = document.createElement('div'); empty.className = 'md:col-span-2 lg:col-span-3 rounded-xl border border-dashed border-gray-200 p-4 text-center text-xs text-gray-400 font-bold'; empty.textContent = 'لا توجد رموز نشطة بعد'; list.appendChild(empty); return; }
    tokens.forEach(token => {
        const card = document.createElement('article'); card.className = 'rounded-xl border border-gray-200 bg-gray-50 p-3';
        const top = document.createElement('div'); top.className = 'flex items-center justify-between gap-2';
        const name = document.createElement('h6'); name.className = 'font-black text-[#2A3475]'; name.textContent = token.room_name;
        const badge = document.createElement('span'); badge.className = 'text-[10px] font-black text-green-700 bg-green-50 border border-green-100 px-2 py-1 rounded-full'; badge.textContent = 'نشط'; top.append(name, badge);
        const meta = document.createElement('p'); meta.className = 'text-[10px] text-gray-400 font-bold mt-1'; meta.textContent = `آخر الرمز: ${token.token_hint || '—'} • ${token.created_at ? new Date(token.created_at).toLocaleString('ar-EG') : '—'}`;
        const actions = document.createElement('div'); actions.className = 'grid grid-cols-2 gap-2 mt-3';
        const regenerate = document.createElement('button'); regenerate.type = 'button'; regenerate.className = 'px-3 py-2 rounded-lg bg-[#2A3475] text-white text-xs font-black'; regenerate.innerHTML = '<i class="fas fa-rotate ml-1"></i>تغيير الرمز'; regenerate.addEventListener('click', () => amGenerateSingleRoomQr(token.room_name, regenerate));
        const revoke = document.createElement('button'); revoke.type = 'button'; revoke.className = 'px-3 py-2 rounded-lg bg-red-50 text-red-600 text-xs font-black'; revoke.innerHTML = '<i class="fas fa-ban ml-1"></i>إلغاء الرمز'; revoke.addEventListener('click', () => amRevokeRoomQr(token.room_name, revoke));
        const restore = document.createElement('form'); restore.dataset.restoreRoom = token.room_name; restore.hidden = true; restore.className = 'mt-3';
        const label = document.createElement('label'); label.className = 'block text-[10px] text-gray-500 font-bold'; label.textContent = 'استعادة نفس الرمز من رابط النسخة المطبوعة';
        const input = document.createElement('input'); input.type = 'url'; input.required = true; input.dir = 'ltr'; input.placeholder = 'https://…/attendance/?t=…'; input.className = 'w-full border border-gray-200 rounded-lg px-2 py-2 text-xs mt-1'; input.setAttribute('aria-label', 'رابط رمز الحضور لقاعة ' + token.room_name); label.append(input);
        const restoreButton = document.createElement('button'); restoreButton.type = 'submit'; restoreButton.className = 'mt-2 text-xs font-black text-[#2A3475]'; restoreButton.textContent = 'استعادة الرمز';
        restore.append(label, restoreButton); restore.addEventListener('submit', event => { event.preventDefault(); amRestorePrintedQr(token.room_name, input, restoreButton); });
        actions.append(regenerate, revoke); card.append(top, meta, actions, restore); list.appendChild(card);
    });
}

function amRoomLectureRows(roomName) {
    const termId = document.getElementById('am-qr-term')?.value || amDefaultTermId();
    const activeVisitors = (attendanceManagement.state.term_visitors || []).filter(visitor => visitor.term_id === termId && visitor.is_active);
    const allowedNames = new Set();
    activeVisitors.forEach(visitor => {
        allowedNames.add(amNormalizeName(visitor.full_name));
        (visitor.aliases || []).forEach(alias => allowedNames.add(amNormalizeName(alias)));
    });
    const dayOrder = { Saturday: 1, Sunday: 2, Monday: 3, Tuesday: 4, Wednesday: 5, Thursday: 6, Friday: 7 };
    const unique = new Map();
    (attendanceManagement.scheduleRows || [])
        .filter(row => String(row.room_name || '').trim() === String(roomName || '').trim())
        .filter(row => String(row.status || 'active').toLowerCase() !== 'cancelled')
        .filter(row => allowedNames.has(amNormalizeName(row.instructor)))
        .forEach(row => {
            const item = { day: getArabicDayName(row.day_of_week), dayKey: row.day_of_week, time: row.time_slot || '—', course: row.course_name || 'محاضرة' };
            unique.set(`${item.dayKey}|${item.time}|${item.course}`, item);
        });
    return [...unique.values()].sort((a, b) => (dayOrder[a.dayKey] || 99) - (dayOrder[b.dayKey] || 99) || String(a.time).localeCompare(String(b.time), 'ar'));
}

function amPrintQrCards(cards) {
    const images = (cards || []).map(card => card.querySelector('canvas')?.toDataURL('image/png')).filter(Boolean);
    if (!images.length) return;
    const popup = window.open('', '_blank', 'width=900,height=900');
    if (!popup) return amSetStatus('اسمح بفتح نافذة الطباعة من المتصفح', 'error');
    const sheets = images.map(src => `<section class="sheet"><img class="qr" src="${src}" alt="QR"></section>`).join('');
    popup.document.write(`<!doctype html><html><head><meta charset="utf-8"><title></title><style>@page{size:A4 portrait;margin:0}*{box-sizing:border-box}html,body{margin:0;padding:0;background:#fff}.sheet{width:210mm;height:296mm;display:flex;align-items:center;justify-content:center;page-break-after:always;break-after:page}.sheet:last-child{page-break-after:auto;break-after:auto}.qr{display:block;width:140mm;height:140mm;max-width:100%;object-fit:contain;border:0;border-radius:0;box-shadow:none}</style></head><body>${sheets}<script>onload=()=>print()<\/script></body></html>`);
    popup.document.close();
}

async function amRenderGeneratedQrCodes(generated, replaceRooms = false) {
    const list = document.getElementById('am-qr-list'); if (!list) return;
    if (!replaceRooms) list.replaceChildren();
    for (const qr of generated || []) {
        [...list.querySelectorAll('article')].filter(card => card.dataset.qrRoom === qr.room_name).forEach(card => card.remove());
        const card = document.createElement('article'); card.dataset.qrRoom = qr.room_name; card.className = 'rounded-xl border border-gray-200 bg-white p-4 text-center shadow-sm';
        const title = document.createElement('h5'); title.className = 'font-black text-[#2A3475] mb-2'; title.textContent = qr.room_name;
        const canvas = document.createElement('canvas'); canvas.className = 'block mx-auto max-w-full h-auto'; canvas.style.width = '220px';
        const hint = document.createElement('p'); hint.className = 'text-[10px] text-gray-500 font-bold mt-2'; hint.textContent = 'تطبع الورقة برمز QR فقط، بدون إطار أو بيانات إضافية';
        const printButton = document.createElement('button'); printButton.type = 'button'; printButton.className = 'mt-3 w-full px-3 py-2 rounded-lg bg-[#2A3475] text-white text-xs font-black'; printButton.innerHTML = '<i class="fas fa-print ml-1"></i>طباعة هذا الرمز A4'; printButton.addEventListener('click', () => amPrintQrCards([card]));
        card.append(title, canvas, hint, printButton); list.appendChild(card);
        await window.QRCode.toCanvas(canvas, qr.url, { width: 1024, margin: 4, errorCorrectionLevel: 'H' });
    }
    const activeRooms = (attendanceManagement.state.rooms || []).filter(qr => qr.is_active && qr.term_id === (document.getElementById('am-qr-term')?.value || amDefaultTermId()));
    const missing = activeRooms.filter(qr => ![...list.querySelectorAll('article')].some(card => card.dataset.qrRoom === qr.room_name));
    document.querySelectorAll('[data-restore-room]').forEach(form => { form.hidden = !missing.some(qr => qr.room_name === form.dataset.restoreRoom); });
    let note = document.getElementById('am-qr-restore-note');
    if (!note) { note = document.createElement('p'); note.id = 'am-qr-restore-note'; note.className = 'text-xs text-gray-600 font-bold leading-6 mt-3'; list.before(note); }
    note.textContent = [attendanceManagement.qrRestoreNotice, missing.length ? `الرمز نشط لكن نسخة العرض غير متاحة لـ: ${missing.map(qr => qr.room_name).join('، ')}. افتح المتابعة من المتصفح الذي ولّده لترحيله تلقائيًا، أو استعد رابطه من الرمز المطبوع. لا تحتاج لتغييره.` : ''].filter(Boolean).join(' ');
    note.hidden = !note.textContent;
    document.getElementById('am-print-qr').classList.toggle('hidden', !list.querySelector('article'));
}

async function amGenerateSingleRoomQr(roomName, button) {
    const confirmFn = window.showConfirmDialog || window.showCustomConfirm || (async message => confirm(message));
    if (!await confirmFn(`سيتم إلغاء QR الحالي لقاعة «${roomName}» وتوليد رمز بديل. هل تريد المتابعة؟`)) return;
    const original = button.innerHTML; button.disabled = true; button.innerHTML = '<i class="fas fa-circle-notch fa-spin ml-1"></i>جاري التغيير';
    try {
        const termId = document.getElementById('am-qr-term').value;
        const result = await amGenerateStoredQr(termId, roomName);
        await amRememberQrCodes([result.generated], termId);
        await amLoadData(); amSwitchTab('qr'); await amRenderGeneratedQrCodes([result.generated], true); amSetStatus(`تم تغيير QR لقاعة ${roomName} وإلغاء الرمز السابق`, 'success');
    } catch (error) { amSetStatus(error.message, 'error'); }
    finally { button.disabled = false; button.innerHTML = original; }
}

async function amRevokeRoomQr(roomName, button) {
    const confirmFn = window.showConfirmDialog || window.showCustomConfirm || (async message => confirm(message));
    if (!await confirmFn(`سيتم إلغاء QR الخاص بقاعة «${roomName}» ولن يقبل أي مسح بعد ذلك. هل تريد المتابعة؟`)) return;
    const original = button.innerHTML; button.disabled = true; button.innerHTML = '<i class="fas fa-circle-notch fa-spin ml-1"></i>جاري الإلغاء';
    try {
        const termId = document.getElementById('am-qr-term').value;
        await amRpc('citl_revoke_room_qr', { p_term_id: termId, p_room_name: roomName });
        await amForgetQrCode(termId, roomName);
        [...document.querySelectorAll('#am-qr-list article')].filter(card => card.dataset.qrRoom === roomName).forEach(card => card.remove());
        await amLoadData(); amSwitchTab('qr'); amSetStatus(`تم إلغاء QR لقاعة ${roomName}`, 'success');
    } catch (error) { amSetStatus(error.message, 'error'); }
    finally { button.disabled = false; button.innerHTML = original; }
}

function amSelectedReportVisitor() {
    const visitorId = document.getElementById('am-report-visitor')?.value || '';
    return (attendanceManagement.state.term_visitors || []).find(visitor => String(visitor.id) === String(visitorId)) || null;
}

async function amLoadVisitorAttendance() {
    const visitor = amSelectedReportVisitor();
    const termId = document.getElementById('am-reports-term')?.value || amDefaultTermId();
    attendanceManagement.reportScans = [];
    amSetStatus('');
    if (!visitor) { amRenderReports(); return; }
    attendanceManagement.reportLoading = true; amRenderReports();
    try {
        const pageSize = 1000, allScans = [];
        for (let from = 0; ; from += pageSize) {
            const result=await amRpc('citl_attendance_history_report',{p_term:termId,p_visitor:visitor.id,p_offset:from});
            const data=result.scans||[];allScans.push(...data);
            if(data.length<pageSize)break;
            if(allScans.length>=10000)throw Error('التقرير يتجاوز 10000 واقعة؛ استخدم فلاتر سجل الحضور والتقارير من لوحة الإدارة.');
        }
        attendanceManagement.reportScans = allScans;
        amRenderReports();
    } catch (error) {
        attendanceManagement.reportScans = [];
        amRenderReports();
        amSetStatus(error.message || 'تعذر تحميل سجل حضور المنتدب', 'error');
    } finally {
        attendanceManagement.reportLoading = false;
        amRenderReports();
    }
}

function amRenderReports() {
    window.CITLAttendanceAdmin?.mount();
    const visitor = amSelectedReportVisitor();
    const scansBody = document.getElementById('am-scans-rows'); if (!scansBody) return; scansBody.replaceChildren();
    const summary = document.getElementById('am-report-summary');
    if (!visitor) {
        scansBody.appendChild(amEmptyRow(6, 'اختر اسم المنتدب لعرض سجل حضوره'));
        if (summary) summary.textContent = 'اختر منتدبًا لعرض جميع مرات حضوره في الجدول الحالي.';
        return;
    }
    if (attendanceManagement.reportLoading) {
        scansBody.appendChild(amEmptyRow(6, 'جاري تحميل سجل الحضور…'));
        if (summary) summary.textContent = `جاري تحميل سجل ${visitor.full_name}…`;
        return;
    }
    const scans = attendanceManagement.reportScans || [];
    if (summary) summary.textContent = `${visitor.full_name} • إجمالي مرات الحضور المحتسبة: ${scans.filter(scan=>scan.status!=='rejected').length}`;
    if (!scans.length) scansBody.appendChild(amEmptyRow(6, `لا توجد تسجيلات حضور للمنتدب ${visitor.full_name}`));
    scans.forEach(scan => {
        const session = scan.visiting_lecture_sessions || {};
        const row = document.createElement('tr');
        row.append(amCell(scan.lecture_date), amCell(session.course_name || '—'), amCell(scan.room_name), amCell(amFormatLectureTime(session)), amCell(amFormatDate(scan.scanned_at)), amCell(scan.inside_campus ? 'نعم' : 'لا'));
        window.CITLAttendanceAdmin?.decorate(row,scan);
        scansBody.appendChild(row);
    });
}

function amFillVisitorAccounts(preferred) {
    const name=document.getElementById('am-visitor-name')?.value||'';
    const key=window.CITLFaculty.key;
    const profiles=(attendanceManagement.state.profiles||[]).filter(p=>p.faculty_verification_status==='approved'&&(p.linked_instructors||[]).some(n=>key(n)===key(name)));
    amFillDropdown('am-visitor-profile','am-visitor-profile-options','اختر الحساب المعتمد',profiles.map(p=>({value:p.id,label:`${p.full_name||p.email} — ${p.email||''}`})),preferred);
    const notice=document.getElementById('am-visitor-account-help');if(notice)notice.textContent=!name?'اختر الاسم من الجدول أولًا.':profiles.length?'ربط الحساب إلزامي لتسجيل حضور المنتدب.':'لا يوجد حساب معتمد لهذا الاسم؛ اعتمد طلب ربطه من إدارة المستخدمين أولًا.';
}

function amPopulateDropdowns() {
    const state = attendanceManagement.state;
    amFillActiveTermSelect('am-visitor-term'); amFillActiveTermSelect('am-qr-term'); amFillActiveTermSelect('am-reports-term');
    amFillDropdown('am-visitor-name', 'am-visitor-name-options', 'اختر عضوًا من الجدول', (state.schedule_instructors || []).map(item => ({ value: item.full_name, label: `${item.full_name} — ${item.lecture_count || 0} محاضرة` })));
    const depts = Object.entries(departments || {}).filter(([key]) => key !== 'visitor').map(([key, value]) => ({ value: key, label: value.name || key }));
    amFillDropdown('am-visitor-department', 'am-visitor-department-options', 'اختر القسم', depts);
    amFillDropdown('am-head-department', 'am-head-department-options', 'اختر القسم', depts);
    const profiles = (state.profiles || []).map(profile => ({ value: profile.id, label: `${profile.full_name || profile.email} — ${amDepartmentName(profile.department)}` }));
    amFillVisitorAccounts();
    amFillDropdown('am-head-profile', 'am-head-profile-options', 'اختر الحساب', profiles);
    const reportTermId = amDefaultTermId();
    const reportVisitors = (state.term_visitors || []).filter(visitor => visitor.term_id === reportTermId && visitor.is_active).map(visitor => ({ value: visitor.id, label: visitor.full_name }));
    amFillDropdown('am-report-visitor', 'am-report-visitor-options', 'اختر المنتدب', reportVisitors);
    setupCustomDropdowns();
}

function amRenderAll() {
    if(attendanceManagement.departmentOnly){amPopulateDropdowns();amRenderReports();amSwitchTab('reports');return;}
    amPopulateDropdowns(); amEvaluateScheduleRenewal(); amRenderVisitors(); amRenderHeads(); amRenderQrEligibility(); amRenderActiveQrTokens(); amRenderReports(); amSwitchTab(attendanceManagement.activeTab);
}

async function amLoadAllScheduleRows() {
    const rows = []; const pageSize = 500;
    for (let offset = 0; ; offset += pageSize) {
        const { data, error } = await window.supabase.from('academic_schedule')
            .select('id,instructor,course_name,room_name,day_of_week,time_slot,status')
            .order('id', { ascending: true }).range(offset, offset + pageSize - 1);
        if (error) throw error;
        if (!Array.isArray(data)) throw new Error('تعذر قراءة الجداول؛ أعد المحاولة');
        rows.push(...data);
        if (data.length < pageSize) return { data: rows };
    }
}

async function amLoadData() {
    const content=document.getElementById('am-content');content?.setAttribute('aria-busy','true');
    if(!attendanceManagement.loaded)document.getElementById('am-loading')?.classList.remove('hidden');
    amSetStatus('');
    try {
        if(attendanceManagement.departmentOnly){
            attendanceManagement.state=await amRpc('citl_department_attendance',{p_action:'snapshot',p_payload:{}});
            attendanceManagement.loaded=true;amRenderAll();document.getElementById('am-loading')?.classList.add('hidden');content?.classList.remove('hidden');return;
        }
        attendanceManagement.reportScans = [];
        const [snapshot, scheduleResult] = await Promise.all([
            amApi('management.snapshot'),
            amLoadAllScheduleRows()
        ]);
        attendanceManagement.state = snapshot; attendanceManagement.scheduleRows = scheduleResult?.error ? [] : (scheduleResult?.data || []);
        if (!amDefaultTermId()) {
            attendanceManagement.loaded = true; amRenderAll();
            document.getElementById('am-loading')?.classList.add('hidden'); document.getElementById('am-content')?.classList.remove('hidden');
            amSetStatus('حدد الترم وتواريخه من زر إدارة الجداول أولًا؛ لن يتم إنشاء تاريخ تلقائي.', 'error'); return;
        }
        let syncResult = {}, syncFailed = false;
        try {
            syncResult = await amApi('sessions.sync', { term_id: amDefaultTermId() });
            attendanceManagement.state = await amApi('management.snapshot');
        } catch (_) { syncFailed = true; }
        attendanceManagement.loaded = true;
        amRenderAll();
        // Permanent room QR is loaded independently of the selected term.
        if (document.getElementById('am-report-visitor')?.value) await amLoadVisitorAttendance();
        document.getElementById('am-loading')?.classList.add('hidden'); document.getElementById('am-content')?.classList.remove('hidden');
        if (syncFailed) amSetStatus('ظهرت البيانات المحفوظة، لكن مزامنة المحاضرات لم تكتمل؛ أعد المحاولة من مزامنة المواعيد.', 'error');
        if (syncResult.skipped?.length) amSetStatus(`تعذر تجهيز ${syncResult.skipped.length} محاضرة للحضور؛ راجع صيغة الوقت والقاعة في الجداول ثم أعد المزامنة`, 'error');
    } catch (error) {
        document.getElementById('am-loading')?.classList.add('hidden');
        amSetStatus(`${error.message} — اضغط هنا لإعادة المحاولة`, 'error'); document.getElementById('am-status')?.addEventListener('click', amLoadData, { once: true });
    } finally { content?.setAttribute('aria-busy','false'); }
}

function amRenewScheduleVisitors() {
    location.assign('/dashboard/?open=term-schedules');
}

function amPrintAttendanceReports() {
    const visitor = amSelectedReportVisitor();
    if (!visitor) return amSetStatus('اختر اسم المنتدب أولًا قبل طباعة السجل', 'error');
    const popup = window.open('', '_blank', 'width=1100,height=800');
    if (!popup) return amSetStatus('اسمح بفتح نافذة الطباعة من المتصفح', 'error');
    const termId = amDefaultTermId(); const term = (attendanceManagement.state.terms || []).find(item => item.id === termId);
    const escape = window.CITLSecure?.htmlEscape || (value => String(value || '').replace(/[&<>"']/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[character])));
    const scansTable = document.getElementById('am-scans-rows')?.closest('table')?.outerHTML || '';
    popup.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>سجل حضور ${escape(visitor.full_name)}</title><style>@page{size:A4 landscape;margin:10mm}*{box-sizing:border-box}body{font-family:Cairo,Arial,sans-serif;color:#374151;margin:0}.header{border-bottom:4px solid #F3A628;background:#2A3475;color:white;padding:18px 22px;border-radius:14px;margin-bottom:16px;display:flex;justify-content:space-between;align-items:center}.header h1{margin:0;font-size:22px}.header p{margin:5px 0 0;font-size:12px;color:#dbeafe}.count{background:#F3A628;color:#2A3475;padding:8px 14px;border-radius:999px;font-size:11px;font-weight:900}.meta{display:flex;justify-content:space-between;gap:15px;font-size:11px;font-weight:700;margin-bottom:16px}.section h2{font-size:16px;color:#2A3475;margin:0 0 10px}table{width:100%;border-collapse:collapse;font-size:10px}th{background:#2A3475;color:white}th,td{border:1px solid #d1d5db;padding:8px;text-align:right}tbody tr:nth-child(even){background:#f8fafc}.footer{margin-top:18px;text-align:center;color:#6b7280;font-size:10px;font-weight:700}@media print{button{display:none}}</style><link rel="stylesheet" href="/assets/fonts.css"></head><body><div class="header"><div><h1>سجل حضور المنتدب</h1><p>${escape(visitor.full_name)}</p></div><span class="count">${attendanceManagement.reportScans.length} حضور</span></div><div class="meta"><span>الجدول الحالي: ${escape(term?.name || 'الفترة الحالية')}</span><span>تاريخ الطباعة: ${escape(new Date().toLocaleString('ar-EG'))}</span></div><div class="section"><h2>الحضور المسجل ومواعيد المحاضرات</h2>${scansTable}</div><div class="footer">كلية النقل الدولي واللوجستيات — CITL Smart System</div><script>onload=()=>setTimeout(()=>print(),500)<\/script></body></html>`);
    popup.document.close();
}

function amBindEvents() {
    if (attendanceManagement.bound) return; attendanceManagement.bound = true;
    document.querySelectorAll('[data-am-tab]').forEach(button => button.addEventListener('click', () => amSwitchTab(button.dataset.amTab)));
    document.getElementById('am-visitor-name').addEventListener('change', amSelectVisitorCandidate);
    document.getElementById('am-report-visitor').addEventListener('change', amLoadVisitorAttendance);
    document.getElementById('am-visitor-reset').addEventListener('click', amResetVisitorForm);
    document.getElementById('am-renew-schedule-visitors').addEventListener('click', amRenewScheduleVisitors);
    document.getElementById('am-visitor-form').addEventListener('submit', async event => { event.preventDefault(); const form = event.currentTarget; const data = new FormData(form); if (!data.get('full_name') || !data.get('department_key') || !data.get('profile_id')) return amSetStatus('اختر اسم المنتدب والقسم والحساب المعتمد المرتبط بالاسم أولًا', 'error'); const button = document.getElementById('am-visitor-submit'); button.disabled = true; try { await amApi('visitor.save', { data: { id: data.get('id') || null, term_id: data.get('term_id') || amDefaultTermId(), full_name: data.get('full_name'), department_key: data.get('department_key'), profile_id: data.get('profile_id'), aliases: String(data.get('aliases') || '').replace(/،/g, ','), is_active: data.get('is_active') === 'on' } }); await amLoadData(); amSetStatus('تم حفظ المنتدب وربط حسابه بالجدول', 'success'); amSwitchTab('visitors'); } catch (error) { amSetStatus(error.message, 'error'); } finally { button.disabled = false; } });
    document.querySelector('#am-head-form [type=submit]').textContent='إدارة التعيين من الهيكل الأكاديمي';
    document.getElementById('am-head-form').addEventListener('submit', event => { event.preventDefault(); const dept=new FormData(event.currentTarget).get('department_key')||''; location.href='/dashboard/?open=structure&department='+encodeURIComponent(dept); });
    document.getElementById('am-refresh-reports').addEventListener('click', amLoadVisitorAttendance);
    document.getElementById('am-print-reports').addEventListener('click', amPrintAttendanceReports);
    document.getElementById('am-sync').addEventListener('click', async event => { const button = event.currentTarget; button.disabled = true; try { const result = await amApi('sessions.sync', { term_id: document.getElementById('am-qr-term').value }); await amLoadData(); amSetStatus(`تمت مزامنة ${result.count || 0} محاضرة للمنتدبين` + (result.skipped?.length ? ` — تعذر تجهيز ${result.skipped.length} محاضرة؛ راجع صيغة الوقت والقاعة في الجداول ثم أعد المزامنة` : ''), result.skipped?.length ? 'error' : 'success'); amSwitchTab('qr'); } catch (error) { amSetStatus(error.message, 'error'); } finally { button.disabled = false; } });
    document.getElementById('am-generate').addEventListener('click', async event => {
        const button = event.currentTarget;
        const termId = document.getElementById('am-qr-term').value;
        const eligible = (attendanceManagement.state.qr_eligible_rooms || []).filter(room => room.term_id === termId);
        if (!eligible.length) return amSetStatus('لا توجد قاعات مؤهلة لإنشاء QR', 'error');
        const confirmFn = window.showConfirmDialog || window.showCustomConfirm || (async message => confirm(message));
        if (!await confirmFn(`سيتم إنشاء ${eligible.length} رمز QR جديد وإلغاء الرموز السابقة. هل تريد المتابعة؟`)) return;
        button.disabled = true;
        try {
            const result = await amGenerateStoredQr(termId);
            await amRememberQrCodes(result.generated || [], termId, true);
            await amLoadData(); amSwitchTab('qr'); await amRenderGeneratedQrCodes(result.generated || []); amSetStatus(`تم إنشاء ${(result.generated || []).length} رمز QR بنجاح وإلغاء الرموز السابقة`, 'success');
        } catch (error) { amSetStatus(error.message, 'error'); }
        finally { button.disabled = false; }
    });
    document.getElementById('am-print-qr').addEventListener('click', () => amPrintQrCards([...document.querySelectorAll('#am-qr-list article')]));
}

async function openSchedulePresenceModal() {
    const user = JSON.parse(localStorage.getItem('currentUser') || 'null');
    attendanceManagement.departmentOnly=!isManagerUser(user);
    if(attendanceManagement.departmentOnly){
        try{await amRpc('citl_department_attendance',{p_action:'snapshot',p_payload:{}});}catch(error){return showNotification(error.message,'error');}
    }
    document.querySelectorAll('[data-am-tab]').forEach(b=>b.classList.toggle('hidden',attendanceManagement.departmentOnly&&b.dataset.amTab!=='reports'));
    document.querySelector('#schedule-presence-modal a[href*="term-schedules"]')?.classList.toggle('hidden',attendanceManagement.departmentOnly);
    document.getElementById('am-sync')?.classList.toggle('hidden',attendanceManagement.departmentOnly);
    const modal = document.getElementById('schedule-presence-modal'); if (!modal) return;
    modal.classList.remove('hidden'); modal.classList.add('flex'); amBindEvents();
    await amLoadData();
}

function closeSchedulePresenceModal() {
    const modal = document.getElementById('schedule-presence-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

async function loadLinkedInstructorRegistry() {
    const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, department, account_type, linked_instructors')
        .not('linked_instructors', 'is', null)
        .order('full_name', { ascending: true });

    if (error) throw error;

    const rows = [];
    (data || []).forEach(profile => {
        const linked = Array.isArray(profile.linked_instructors) ? profile.linked_instructors : [];
        linked.forEach(name => {
            const normalized = String(name || '').trim();
            if (!normalized) return;
            rows.push({
                profile_id: profile.id,
                profile_name: profile.full_name || '—',
                department: profile.department || '',
                account_type: profile.account_type || '',
                linked_instructor: normalized
            });
        });
    });

    const map = new Map();
    rows.forEach(row => {
        const key = `${row.department}||${row.linked_instructor}`;
        if (!map.has(key)) map.set(key, row);
    });

    linkedInstructorRegistry = Array.from(map.values()).sort((a, b) =>
        a.linked_instructor.localeCompare(b.linked_instructor, 'ar')
    );
}

let linkedInstructorRegistry = [];

function fillCustomDropdown(selectId, optionsListId, placeholder, items) {
    const select = document.getElementById(selectId);
    const optionsList = document.getElementById(optionsListId);
    if (!select || !optionsList) return;

    const current = select.value || '';

    select.innerHTML = `<option value="">${placeholder}</option>` +
        items.map(item => `<option value="${item.value}">${item.label}</option>`).join('');

    optionsList.innerHTML = `
        <li class="custom-option" data-value="">${placeholder}</li>
        ${items.map(item => `<li class="custom-option" data-value="${item.value}">${item.label}</li>`).join('')}
    `;

    if (current && [...select.options].some(opt => opt.value === current)) {
        select.value = current;
    } else {
        select.value = '';
    }
}

function populatePresenceDepartmentOptions() {
    fillCustomDropdown(
        'presence-department',
        'presence-department-options',
        'كل الأقسام',
        Object.keys(departments || {}).map(dept => ({
            value: dept,
            label: departments[dept]?.name || dept
        }))
    );

    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
}

function populatePresenceInstructorOptions() {
    const dept = document.getElementById('presence-department')?.value || '';

    let rows = [...linkedInstructorRegistry];
    if (dept) rows = rows.filter(x => x.department === dept);

    if (dept && rows.length === 0) {
        fillCustomDropdown(
            'presence-linked-instructor',
            'presence-linked-instructor-options',
            'لا يوجد أعضاء مرتبطون في هذا القسم',
            []
        );
        if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
        return;
    }

    fillCustomDropdown(
        'presence-linked-instructor',
        'presence-linked-instructor-options',
        'اختر الاسم',
        rows.map(x => ({
            value: x.linked_instructor,
            label: x.linked_instructor
        }))
    );

    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
}

async function handlePresenceDepartmentChange() {
    populatePresenceInstructorOptions();

    fillCustomDropdown(
        'presence-lecture-date',
        'presence-lecture-date-options',
        'اختر اليوم',
        []
    );

    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();

    const dept = document.getElementById('presence-department')?.value || '';
    const instructorSelect = document.getElementById('presence-linked-instructor');
    const selectedText = instructorSelect?.options[instructorSelect.selectedIndex]?.text || '';
    const tbody = document.getElementById('schedule-presence-rows');

    if (dept && selectedText === 'لا يوجد أعضاء مرتبطون في هذا القسم') {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="text-center py-10 text-gray-400 font-bold">
                    هذا القسم لا يوجد به أعضاء هيئة تدريس مرتبطون حتى الآن
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="11" class="text-center py-10 text-gray-400 font-bold">
                اختر الاسم واليوم لعرض التقرير
            </td>
        </tr>
    `;
}

async function handlePresenceInstructorChange() {
    const instructor = document.getElementById('presence-linked-instructor')?.value || '';

    fillCustomDropdown(
        'presence-lecture-date',
        'presence-lecture-date-options',
        'اختر اليوم',
        []
    );

    if (!instructor) {
        if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
        return;
    }

    const { data, error } = await supabase
        .from('lecture_presence_logs')
        .select('lecture_date, day_of_week')
        .eq('linked_instructor', instructor)
        .order('lecture_date', { ascending: false });

    if (error) {
        console.error(error);
        return;
    }

    const uniqueDates = [];
    const seen = new Set();

    (data || []).forEach(row => {
        const key = row.lecture_date;
        if (seen.has(key)) return;
        seen.add(key);
        uniqueDates.push(row);
    });

    fillCustomDropdown(
        'presence-lecture-date',
        'presence-lecture-date-options',
        'اختر اليوم',
        uniqueDates.map(row => ({
            value: row.lecture_date,
            label: `${getArabicDayName(row.day_of_week)} - ${row.lecture_date}`
        }))
    );

    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
}

async function loadSchedulePresenceReport() {
    const instructor = document.getElementById('presence-linked-instructor')?.value || '';
    const lectureDate = document.getElementById('presence-lecture-date')?.value || '';
    const placeFilter = document.getElementById('presence-place-filter')?.value || '';
    const attendanceFilter = document.getElementById('presence-attendance-filter')?.value || '';

    const tbody = document.getElementById('schedule-presence-rows');
    const periodLabel = document.getElementById('presence-report-period-label');

    if (!instructor || !lectureDate) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="text-center py-10 text-gray-400 font-bold">اختر الاسم واليوم أولًا</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = `
        <tr>
            <td colspan="11" class="text-center py-10 text-gray-400">
                <i class="fas fa-spinner fa-spin text-[#2A3475] text-2xl"></i>
            </td>
        </tr>
    `;

    let query = supabase
        .from('lecture_presence_logs')
        .select('*')
        .eq('linked_instructor', instructor)
        .eq('lecture_date', lectureDate)
        .order('created_at', { ascending: true });

    const { data, error } = await query;
    if (error) {
        console.error(error);
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="text-center py-10 text-red-500 font-bold">فشل تحميل التقرير</td>
            </tr>
        `;
        return;
    }

    let rows = data || [];

    if (placeFilter === 'inside') {
        rows = rows.filter(r => r.inside_campus === true);
    }
    if (placeFilter === 'outside') {
        rows = rows.filter(r => r.inside_campus === false);
    }

    if (attendanceFilter === 'counted') {
        rows = rows.filter(r => attendanceStatusCounted(r.schedule_status));
    }
    if (attendanceFilter === 'not_counted') {
        rows = rows.filter(r => !attendanceStatusCounted(r.schedule_status));
    }

    const allCount = rows.length;
    const countedCount = rows.filter(r => attendanceStatusCounted(r.schedule_status)).length;
    const insideCount = rows.filter(r => r.inside_campus === true).length;
    const outsideCount = rows.filter(r => r.inside_campus === false).length;

    document.getElementById('presence-count-all').textContent = allCount;
    document.getElementById('presence-count-counted').textContent = countedCount;
    document.getElementById('presence-count-inside').textContent = insideCount;
    document.getElementById('presence-count-outside').textContent = outsideCount;

    periodLabel.textContent = `الاسم: ${instructor} — اليوم: ${lectureDate}`;

    if (!rows.length) {
        tbody.innerHTML = `
            <tr>
                <td colspan="11" class="text-center py-10 text-gray-400 font-bold">لا توجد سجلات مطابقة</td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = rows.map(row => {
        const counted = attendanceStatusCounted(row.schedule_status);
        const placeText = row.inside_campus ? 'داخل الأكاديمية' : 'خارج الأكاديمية';

        return `
            <tr class="hover:bg-gray-50 transition-colors">
                <td class="px-3 py-3 font-bold text-[#2A3475] whitespace-nowrap">${row.linked_instructor || '—'}</td>
                <td class="px-3 py-3 whitespace-nowrap">${row.lecture_date || '—'}</td>
                <td class="px-3 py-3 whitespace-nowrap">${getArabicDayName(row.day_of_week)}</td>
                <td class="px-3 py-3">${row.course_name_snapshot || '—'}</td>
                <td class="px-3 py-3 whitespace-nowrap">${row.time_slot || '—'}</td>
                <td class="px-3 py-3">
                    <span class="px-2 py-1 rounded-full text-[11px] font-bold bg-[#2A3475]/5 text-[#2A3475] border border-[#2A3475]/10">
                        ${getLectureStatusLabel(row.schedule_status)}
                    </span>
                </td>
                <td class="px-3 py-3">
                    <span class="px-2 py-1 rounded-full text-[11px] font-bold ${counted ? 'bg-green-50 text-green-700 border border-green-100' : 'bg-red-50 text-red-700 border border-red-100'}">
                        ${counted ? 'احتسب' : 'لم يحتسب'}
                    </span>
                </td>
                <td class="px-3 py-3 whitespace-nowrap">${placeText}</td>
                <td class="px-3 py-3 whitespace-nowrap">${row.network_label || '—'}</td>
                <td class="px-3 py-3 whitespace-nowrap font-mono text-xs">${row.public_ip || '—'}</td>
                <td class="px-3 py-3 whitespace-nowrap">${row.created_at ? new Date(row.created_at).toLocaleString('ar-EG') : '—'}</td>
            </tr>
        `;
    }).join('');
}

function printSchedulePresenceReport() {
    const tbody = document.getElementById('schedule-presence-rows');
    if (!tbody) return;

    const rows = [...tbody.querySelectorAll('tr')].filter(tr => tr.querySelectorAll('td').length > 1);
    if (!rows.length) {
        showNotification('لا توجد بيانات متاحة للطباعة', 'error');
        return;
    }

    const instructorText = document.getElementById('presence-linked-instructor')?.selectedOptions?.[0]?.textContent?.trim() || 'كل الأسماء';
    const departmentText = document.getElementById('presence-department')?.selectedOptions?.[0]?.textContent?.trim() || 'كل الأقسام';
    const lectureDateText = document.getElementById('presence-lecture-date')?.selectedOptions?.[0]?.textContent?.trim() || 'كل الأيام';
    const placeText = document.getElementById('presence-place-filter')?.selectedOptions?.[0]?.textContent?.trim() || 'الكل';
    const attendanceText = document.getElementById('presence-attendance-filter')?.selectedOptions?.[0]?.textContent?.trim() || 'الكل';

    const countAll = document.getElementById('presence-count-all')?.textContent?.trim() || '0';
    const countCounted = document.getElementById('presence-count-counted')?.textContent?.trim() || '0';
    const countInside = document.getElementById('presence-count-inside')?.textContent?.trim() || '0';
    const countOutside = document.getElementById('presence-count-outside')?.textContent?.trim() || '0';

    const printDate = new Date().toLocaleString('ar-EG');

    const escapeHtml = (value) => String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');

    const normalizeCell = (td) => td ? td.textContent.replace(/\s+/g, ' ').trim() : '—';

    const parsedRows = rows.map((tr, index) => {
        const tds = tr.querySelectorAll('td');
        return {
            serial: index + 1,
            instructor: normalizeCell(tds[0]),
            date: normalizeCell(tds[1]),
            day: normalizeCell(tds[2]),
            course: normalizeCell(tds[3]),
            time: normalizeCell(tds[4]),
            lectureStatus: normalizeCell(tds[5]),
            attendance: normalizeCell(tds[6]),
            place: normalizeCell(tds[7]),
            network: normalizeCell(tds[8]),
            ip: normalizeCell(tds[9]),
            createdAt: normalizeCell(tds[10]),
        };
    });

    const rowsPerPage = 18;
    const pages = [];
    for (let i = 0; i < parsedRows.length; i += rowsPerPage) {
        pages.push(parsedRows.slice(i, i + rowsPerPage));
    }

    const renderRows = (pageRows) => pageRows.map(row => {
        const attendanceClass = row.attendance.includes('احتسب')
            ? 'status-chip counted'
            : 'status-chip not-counted';

        const placeClass = row.place.includes('داخل')
            ? 'status-chip inside'
            : 'status-chip outside';

        return `
            <tr>
                <td class="cell-serial">${row.serial}</td>
                <td class="cell-person">${escapeHtml(row.instructor)}</td>
                <td class="cell-nowrap">${escapeHtml(row.date)}</td>
                <td class="cell-nowrap">${escapeHtml(row.day)}</td>
                <td class="cell-course">${escapeHtml(row.course)}</td>
                <td class="cell-time">${escapeHtml(row.time)}</td>
                <td>${escapeHtml(row.lectureStatus)}</td>
                <td><span class="${attendanceClass}">${escapeHtml(row.attendance)}</span></td>
                <td><span class="${placeClass}">${escapeHtml(row.place)}</span></td>
                <td class="cell-nowrap">${escapeHtml(row.network)}</td>
                <td class="cell-nowrap dir-ltr">${escapeHtml(row.ip)}</td>
                <td class="cell-nowrap">${escapeHtml(row.createdAt)}</td>
            </tr>
        `;
    }).join('');

    const pagesHtml = pages.map((pageRows, pageIndex) => `
        <section class="print-page">
            <div class="report-shell">
                <div class="report-head">
                    <div class="brand-block">
                        <div class="brand-title">كلية النقل الدولي واللوجستيات</div>
                        <div class="brand-sub">CITL Smart System</div>
                        <div class="report-title">تقرير متابعة التواجد والحضور</div>
                    </div>
                    <div class="meta-block">
                        <div><span>تاريخ الطباعة:</span> ${escapeHtml(printDate)}</div>
                        <div><span>رقم الصفحة:</span> ${pageIndex + 1} / ${pages.length}</div>
                    </div>
                </div>

                <div class="filter-strip">
                    <div class="filter-item"><span class="label">القسم:</span> ${escapeHtml(departmentText)}</div>
                    <div class="filter-item"><span class="label">الاسم:</span> ${escapeHtml(instructorText)}</div>
                    <div class="filter-item"><span class="label">اليوم:</span> ${escapeHtml(lectureDateText)}</div>
                    <div class="filter-item"><span class="label">مكان الدخول:</span> ${escapeHtml(placeText)}</div>
                    <div class="filter-item"><span class="label">الاحتساب:</span> ${escapeHtml(attendanceText)}</div>
                </div>

                <div class="summary-grid">
                    <div class="summary-card">
                        <div class="summary-label">إجمالي السجلات</div>
                        <div class="summary-value">${escapeHtml(countAll)}</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-label">احتسب حضور</div>
                        <div class="summary-value success">${escapeHtml(countCounted)}</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-label">داخل الأكاديمية</div>
                        <div class="summary-value info">${escapeHtml(countInside)}</div>
                    </div>
                    <div class="summary-card">
                        <div class="summary-label">خارج الأكاديمية</div>
                        <div class="summary-value danger">${escapeHtml(countOutside)}</div>
                    </div>
                </div>

                <table class="report-table">
                    <thead>
                        <tr>
                            <th>#</th>
                            <th>الاسم المرتبط</th>
                            <th>التاريخ</th>
                            <th>اليوم</th>
                            <th>المادة</th>
                            <th>الموعد</th>
                            <th>حالة المحاضرة</th>
                            <th>الاحتساب</th>
                            <th>مكان الدخول</th>
                            <th>الشبكة</th>
                            <th>IP</th>
                            <th>وقت التسجيل</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${renderRows(pageRows)}
                    </tbody>
                </table>

                <div class="page-footer">
                    <div>تقرير متابعة التواجد والحضور</div>
                    <div>كلية النقل الدولي واللوجستيات - CITL Smart System</div>
                </div>
            </div>
        </section>
    `).join('');

    const win = window.open('', '_blank');
    if (!win) {
        showNotification('تعذر فتح نافذة الطباعة', 'error');
        return;
    }

    win.document.write(`
        <html dir="rtl" lang="ar">
        <head>
            <meta charset="UTF-8">
            <title>تقرير متابعة التواجد والحضور</title>
            <style>
                @page {
                    size: A4 landscape;
                    margin: 10mm;
                }

                * {
                    box-sizing: border-box;
                    -webkit-print-color-adjust: exact;
                    print-color-adjust: exact;
                }

                body {
                    margin: 0;
                    font-family: Cairo, Arial, sans-serif;
                    direction: rtl;
                    background: #ffffff;
                    color: #0f172a;
                }

                .print-page {
                    width: 100%;
                    page-break-after: always;
                    break-after: page;
                }

                .print-page:last-child {
                    page-break-after: auto;
                    break-after: auto;
                }

                .report-shell {
                    border: 1px solid #dbe3f0;
                    border-radius: 16px;
                    overflow: hidden;
                    background: #fff;
                }

                .report-head {
                    display: flex;
                    justify-content: space-between;
                    align-items: flex-start;
                    gap: 14px;
                    padding: 14px 18px;
                    background: linear-gradient(to bottom, #2A3475, #1e255a);
                    color: #fff;
                    border-bottom: 4px solid #F3A628;
                }

                .brand-title {
                    font-size: 18px;
                    font-weight: 900;
                    line-height: 1.2;
                }

                .brand-sub {
                    font-size: 10px;
                    font-weight: 700;
                    color: #dbe7ff;
                    margin-top: 2px;
                    letter-spacing: .4px;
                }

                .report-title {
                    font-size: 14px;
                    font-weight: 900;
                    color: #F3A628;
                    margin-top: 8px;
                }

                .meta-block {
                    font-size: 10px;
                    line-height: 1.8;
                    font-weight: 700;
                    text-align: left;
                    white-space: nowrap;
                }

                .meta-block span {
                    color: #F3A628;
                    font-weight: 900;
                }

                .filter-strip {
                    display: grid;
                    grid-template-columns: repeat(5, 1fr);
                    gap: 8px;
                    padding: 12px 16px 8px;
                    background: #f8fafc;
                    border-bottom: 1px solid #e5e7eb;
                }

                .filter-item {
                    background: #fff;
                    border: 1px solid #e5e7eb;
                    border-radius: 10px;
                    padding: 8px 10px;
                    font-size: 10px;
                    font-weight: 800;
                    color: #334155;
                    line-height: 1.5;
                }

                .filter-item .label {
                    color: #2A3475;
                    font-weight: 900;
                    margin-left: 4px;
                }

                .summary-grid {
                    display: grid;
                    grid-template-columns: repeat(4, 1fr);
                    gap: 10px;
                    padding: 12px 16px;
                    background: #ffffff;
                    border-bottom: 1px solid #e5e7eb;
                }

                .summary-card {
                    border: 1px solid #e5e7eb;
                    border-radius: 12px;
                    background: #fff;
                    padding: 10px 12px;
                    text-align: center;
                }

                .summary-label {
                    font-size: 10px;
                    color: #64748b;
                    font-weight: 800;
                    margin-bottom: 4px;
                }

                .summary-value {
                    font-size: 18px;
                    color: #2A3475;
                    font-weight: 900;
                    line-height: 1.1;
                }

                .summary-value.success { color: #15803d; }
                .summary-value.info { color: #2563eb; }
                .summary-value.danger { color: #dc2626; }

                .report-table {
                    width: 100%;
                    border-collapse: collapse;
                    table-layout: fixed;
                    font-size: 10px;
                }

                .report-table thead th {
                    background: #f8fafc;
                    color: #2A3475;
                    font-weight: 900;
                    padding: 9px 6px;
                    border: 1px solid #dbe3f0;
                    text-align: center;
                    line-height: 1.35;
                }

                .report-table td {
                    border: 1px solid #e5e7eb;
                    padding: 8px 6px;
                    text-align: center;
                    line-height: 1.45;
                    font-weight: 700;
                    color: #334155;
                    vertical-align: middle;
                }

                .report-table tbody tr:nth-child(even) {
                    background: #fafbfd;
                }

                .cell-serial {
                    font-weight: 900;
                    color: #2A3475;
                    background: #f8fafc;
                    width: 34px;
                }

                .cell-course,
                .cell-person {
                    text-align: right;
                }

                .cell-nowrap {
                    white-space: nowrap;
                }

                .cell-time {
                    white-space: normal;
                    text-align: center;
                    line-height: 1.35;
                }

                .status-chip {
                    display: inline-block;
                    padding: 3px 8px;
                    border-radius: 999px;
                    font-size: 9px;
                    font-weight: 900;
                    border: 1px solid transparent;
                    white-space: nowrap;
                }

                .status-chip.counted {
                    background: #ecfdf5;
                    color: #166534;
                    border-color: #bbf7d0;
                }

                .status-chip.not-counted {
                    background: #fef2f2;
                    color: #991b1b;
                    border-color: #fecaca;
                }

                .status-chip.inside {
                    background: #eff6ff;
                    color: #1d4ed8;
                    border-color: #bfdbfe;
                }

                .status-chip.outside {
                    background: #fff7ed;
                    color: #c2410c;
                    border-color: #fed7aa;
                }

                .page-footer {
                    margin-top: 10px;
                    padding: 8px 14px 10px;
                    border-top: 1px dashed #cbd5e1;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 10px;
                    color: #64748b;
                    font-weight: 800;
                }

                .dir-ltr {
                    direction: ltr;
                    unicode-bidi: embed;
                    display: inline-block;
                }

                tr, td, th {
                    page-break-inside: avoid;
                    break-inside: avoid;
                }
            </style>
        <link rel="stylesheet" href="/assets/fonts.css"></head>
        <body>
            ${pagesHtml}
        </body>
        </html>
    `);

    win.document.close();
    win.onload = () => {
        setTimeout(() => {
            win.focus();
            win.print();
        }, 500);
    };
}

function normalizeInstructorName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ');
}

    // 1. فتح المودال وتوجيه المستخدم
async function getCurrentScheduleInstructorValues() {
    const rows=[];
    for(let offset=0;;offset+=500){const {data,error}=await supabase.from('academic_schedule').select('id,instructor').order('id').range(offset,offset+499);if(error)throw error;rows.push(...(data||[]));if(!data||data.length<500)break;}
    return rows.map(row=>row.instructor).filter(Boolean);
}
async function getCurrentAcademicInstructorNames() {
    const { data, error } = await supabase
        .from('academic_schedule')
        .select('instructor');

    if (error) throw error;

    return [...new Set(
        (data || [])
            .map(x => normalizeInstructorName(x.instructor))
            .filter(Boolean)
            .filter(name => name !== 'غير محدد')
    )].sort((a, b) => a.localeCompare(b, 'ar'));
}

async function openMyScheduleModal() {
    let user;
    try { user = await window.CITLAuth.loadProfile(); }
    catch (error) { window.CITLAuth.showFailure(error); return; }
    if (!hasApprovedTeachingIdentity(user)) {
        try {const assigned=await window.CITLRequests.rpc(window.sb,'citl_personal_lecture_scope',{});if(!assigned.delegated_names?.length){showNotification('لا توجد جداول أو تكليفات معتمدة لهذا الحساب.','info');return;}} catch(error){showNotification('تعذر التحقق من التكليفات: '+error.message,'error');return;}
    }
    const isManagerUser = user && window.CITLPermissions.full(user);
    const modal = document.getElementById('my-schedule-modal');
    modal.classList.remove('hidden');
    modal.classList.add('flex');

    // إظهار حالة تحميل مؤقتة فورًا
    document.getElementById('my-schedule-setup').classList.add('hidden');
    document.getElementById('my-schedule-content').classList.remove('hidden');
    document.getElementById('my-schedule-content').classList.add('flex');

    const desktopBody = document.getElementById('my-schedule-rows');
    const mobileContainer = document.getElementById('mobile-schedule-list');

    if (desktopBody) {
        desktopBody.innerHTML = `
            <tr>
                <td colspan="8" class="text-center py-10">
                    <i class="fas fa-spinner fa-spin text-[#2A3475] text-2xl"></i>
                </td>
            </tr>
        `;
    }

    if (mobileContainer) {
        mobileContainer.innerHTML = `
            <div class="text-center py-10">
                <i class="fas fa-spinner fa-spin text-[#2A3475] text-2xl"></i>
            </div>
        `;
    }

    // بعد كده حمّل البيانات
    const { data: profile } = await supabase
        .from('profiles')
        .select('linked_instructors, schedule_link_required, schedule_link_status, account_type, faculty_verification_status')
        .eq('id', user.id)
        .single();

    if (!profile) { showNotification('تعذر التحقق من ربط الحساب؛ أعد المحاولة', 'error'); closeMyScheduleModal(); return; }
    if (!isManagerUser && profile.account_type==='faculty' && profile.faculty_verification_status!=='approved') {
        window.CITLFaculty.showStatus({...user,...profile});
        closeMyScheduleModal();
        const status=document.getElementById('faculty-identity-status');
        if(status){status.scrollIntoView({block:'center'});await window.CITLFaculty.renderClaimEditor(status);}
        return;
    }
    // Names and representatives come from verified server assignments, never a new claim.
await showMyScheduleView([]);
}

function closeMyScheduleModal() {
        const modal = document.getElementById('my-schedule-modal');
        modal.classList.add('hidden');
        modal.classList.remove('flex');
    }

// 2. دالة عرض شاشة الإعداد (Setup)
    async function showSetupView() { return showMyScheduleView([]); }

function renderInstructorGrid(instructorsList) {
    const grid = document.getElementById('instructor-selection-grid');
    if (!grid) return;
    
    // استخدام Fragment لتسريع الأداء ومنع التهنيج
    const fragment = document.createDocumentFragment();
    grid.innerHTML = ''; 

    const uniqueList = [...new Set(instructorsList)].sort();

    uniqueList.forEach(instructor => {
        const isSelected = selectedInstructors.has(instructor);
        const btn = document.createElement('button');
        
        // كلاس البحث (مهم جداً للفلتر)
        btn.classList.add('instructor-card');

        // تصميم صغير جداً (Compact)
        // h-16 للموبايل، h-20 للكمبيوتر
        btn.className = `instructor-card relative w-full rounded-lg border transition-all duration-150 flex flex-col items-center justify-center gap-1 cursor-pointer 
            h-16 md:h-20 p-1 
            ${isSelected 
                ? 'border-[#2A3475] bg-[#2A3475]/10' 
                : 'border-gray-100 bg-white hover:border-[#2A3475]/30'}`;
        
        btn.onclick = () => toggleInstructorSelection(instructor, btn);

        btn.innerHTML = `
            <div class="selection-check absolute top-1 right-1 w-3 h-3 md:w-4 md:h-4 rounded-full border ${isSelected ? 'bg-[#2A3475] border-[#2A3475]' : 'border-gray-200'} flex items-center justify-center transition-colors">
                ${isSelected ? '<i class="fas fa-check text-white text-[6px] md:text-[8px]"></i>' : ''}
            </div>
            
            <div class="w-5 h-5 md:w-7 md:h-7 rounded-full bg-gray-50 flex items-center justify-center text-[#2A3475]">
                <i class="fas fa-user-tie text-[10px] md:text-sm"></i>
            </div>
            
            <span class="font-bold text-[8px] md:text-[10px] text-gray-700 text-center leading-tight line-clamp-2 w-full px-0.5">
                ${instructor}
            </span>
        `;

        fragment.appendChild(btn);
    });

    grid.appendChild(fragment);
}

// ============================================================
// 3. دالة تفعيل/إلغاء الاختيار (متوافقة مع التصميم الخفيف)
// ============================================================
function toggleInstructorSelection(name, btnElement) {
    const checkDiv = btnElement.querySelector('.selection-check');
    
    if (selectedInstructors.has(name)) {
        // عملية الإلغاء
        selectedInstructors.delete(name);
        
        // ستايل غير مختار
        btnElement.classList.remove('border-[#2A3475]', 'bg-[#2A3475]/10', 'shadow-inner');
        btnElement.classList.add('border-gray-100', 'bg-white');
        
        checkDiv.classList.remove('bg-[#2A3475]', 'border-[#2A3475]');
        checkDiv.classList.add('border-gray-300');
        checkDiv.innerHTML = '';
        
    } else {
        // عملية الاختيار
        selectedInstructors.add(name);
        
        // ستايل مختار
        btnElement.classList.remove('border-gray-100', 'bg-white');
        btnElement.classList.add('border-[#2A3475]', 'bg-[#2A3475]/10', 'shadow-inner');
        
        checkDiv.classList.remove('border-gray-300');
        checkDiv.classList.add('bg-[#2A3475]', 'border-[#2A3475]');
        checkDiv.innerHTML = '<i class="fas fa-check text-white text-[10px]"></i>';
    }
    
    updateCountBadge();
}

function updateCountBadge() {
        document.getElementById('selection-count-badge').innerText = `تم اختيار: ${selectedInstructors.size}`;
    }
// ============================================================
// 2. دالة الفلتر (بحث) - دي اللي كانت عندك بس متظبطة
// ============================================================
function filterInstructorGrid() {
    const input = document.getElementById('instructor-search-input');
    if (!input) return;
    
    const query = input.value.toLowerCase();
    const cards = document.querySelectorAll('.instructor-card'); // الكلاس اللي ضفناه فوق

    cards.forEach(card => {
        // بنبحث جوه النص اللي في الكارت
        const text = card.innerText.toLowerCase();
        if (text.includes(query)) {
            card.style.display = 'flex';
        } else {
            card.style.display = 'none';
        }
    });
}

// ============================================================
// 4. دالة الحفظ (تم السماح بتصفير القائمة) ✅
// ============================================================
async function saveInstructorSelection() {
    const user = JSON.parse(localStorage.getItem('currentUser'));
    const selectedArray = Array.from(selectedInstructors);

    // تغيير الزر لوضع التحميل
    const saveBtn = document.querySelector('button[onclick="saveInstructorSelection()"]');
    let originalText = '';
    if(saveBtn) {
        originalText = saveBtn.innerHTML;
        saveBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
        saveBtn.disabled = true;
    }

    try {
        if(!window.CITLPermissions.full(user)) {
            if(selectedArray.length!==1)throw new Error('اختر اسمًا واحدًا لإرسال طلب اعتماده');
            await window.CITLFaculty.requestName(selectedArray[0]);
            showNotification('تم إرسال طلب ربط الاسم إلى الإدارة؛ ارتباطك المعتمد الحالي محفوظ.', 'success');
            closeMyScheduleModal();return;
        }
        // تحديث قاعدة البيانات (نقبل المصفوفة الفارغة [])
        const { error } = await supabase
            .from('profiles')
            .update({
                linked_instructors: selectedArray,
                schedule_link_status: selectedArray.length > 0 ? 'linked' : 'needs_relink',
                last_link_prompt_at: new Date().toISOString()
            })
            .eq('id', user.id);

        if (!error) {
            // تحديث بيانات المستخدم محلياً
        user.linked_instructors = selectedArray;
        user.schedule_link_status = selectedArray.length > 0 ? 'linked' : 'needs_relink';
        localStorage.setItem('currentUser', JSON.stringify(user));
            
            // التعامل مع الذاكرة المؤقتة
            if(selectedArray.length > 0) {
                localStorage.setItem('my_linked_instructors', JSON.stringify(selectedArray));
                showNotification('تم حفظ القائمة بنجاح', 'success');
            } else {
                // 🔥 هنا الحل: لو القائمة فاضية، نمسحها من الذاكرة 🔥
                localStorage.removeItem('my_linked_instructors');
                showNotification('تم تصفير القائمة بنجاح', 'success');
            }

            // تحديث العرض فوراً
            await showMyScheduleView(selectedArray);
            
        } else {
            throw error;
        }
    } catch (err) {
        console.error(err);
        showNotification(err.message || 'فشل الحفظ، حاول مرة أخرى', 'error');
    } finally {
        // إرجاع الزر لحالته
        if(saveBtn) {
            saveBtn.innerHTML = originalText;
            saveBtn.disabled = false;
        }
    }
}

async function clearMyScheduleLink() {
    const user = JSON.parse(localStorage.getItem('currentUser') || 'null');
    if (!user) return;

    const isManagerUser = user && window.CITLPermissions.full(user);
    if (!isManagerUser) {
        showNotification('هذه الخاصية متاحة للمدير فقط', 'error');
        return;
    }

    try {
        const { error } = await supabase
            .from('profiles')
            .update({
                linked_instructors: [],
                schedule_link_required: false,
                schedule_link_status: 'not_required',
                last_link_prompt_at: new Date().toISOString()
            })
            .eq('id', user.id);

        if (error) throw error;

        user.linked_instructors = [];
        user.schedule_link_required = false;
        user.schedule_link_status = 'not_required';
        localStorage.setItem('currentUser', JSON.stringify(user));
        localStorage.removeItem('my_linked_instructors');

        showNotification('تم إلغاء الربط الأكاديمي من هذا الحساب', 'success');
        closeMyScheduleModal();
    } catch (err) {
        console.error(err);
        showNotification('فشل إلغاء الربط الأكاديمي', 'error');
    }
}

// 5. دالة العرض الرئيسية (التي قمنا بتعديلها)
    async function showMyScheduleView(names, requestedTarget) {
        const renderTicket=showMyScheduleView.serial=(showMyScheduleView.serial||0)+1;
        // ... (نفس دالة showMyScheduleView اللي بعتهالك في الرد اللي فات، حطها هنا) ...
        // اختصاراً للمساحة مش هكررها تاني، استخدم اللي فاتت، هي سليمة 100%
        // أهم حاجة إنها بتنادي على mobileContainer و desktopBody
        
        // --- سأعيد كتابة الجزء المهم للتأكيد ---
        const verifiedProfile=await window.CITLAuth.loadProfile();
        let scope;
        try { scope=await window.CITLRequests.rpc(window.sb,'citl_personal_lecture_scope',{}); }
        catch(error){document.getElementById('managed-names-chips')?.replaceChildren();document.getElementById('my-schedule-rows')?.replaceChildren();document.getElementById('mobile-schedule-list')?.replaceChildren();showNotification('تعذر تحميل ارتباطات الجداول المعتمدة: '+error.message,'error');return;}
        if(renderTicket!==showMyScheduleView.serial)return;
        const ownNames=scope.own_names||[],delegatedNames=scope.delegated_names||[];
        const targetNames=[...new Set([...ownNames,...delegatedNames])];
        if(showMyScheduleView.owner!==verifiedProfile.id){showMyScheduleView.owner=verifiedProfile.id;showMyScheduleView.target=new URLSearchParams(location.search).get('represent')||'';}
        if(requestedTarget!==undefined)showMyScheduleView.target=requestedTarget;
        if(!delegatedNames.includes(showMyScheduleView.target))showMyScheduleView.target='';
        if(!ownNames.length&&!showMyScheduleView.target)showMyScheduleView.target=delegatedNames[0]||'';
        const shownNames=showMyScheduleView.target?[showMyScheduleView.target]:ownNames;

        const escapeName=window.CITLStudy.escape;
        const isOwn=name=>ownNames.some(n=>normalizeInstructorName(n)===normalizeInstructorName(name));
        // Never restore another account's names from the old unscoped localStorage cache.
        localStorage.removeItem('my_linked_instructors');
    // 2. التبديل بين الشاشات
    document.getElementById('my-schedule-setup').classList.replace('flex', 'hidden');
    document.getElementById('my-schedule-content').classList.replace('hidden', 'flex');

    // 3. عرض الأسماء (Chips)
    const chipsContainer = document.getElementById('managed-names-chips');
    if (chipsContainer) {
        chipsContainer.innerHTML = targetNames.length ? (ownNames.length?'<button type="button" class="citl-personal-switch '+(!showMyScheduleView.target?'active':'')+'" data-personal-target=""><strong>جدولي الدراسي</strong><small>'+escapeName(ownNames.join(' / '))+'</small></button>':'')+delegatedNames.filter(n=>!isOwn(n)).map(name=>'<button type="button" class="citl-personal-switch '+(showMyScheduleView.target===name?'active':'')+'" data-personal-target="'+escapeName(name)+'"><strong>أنوب عن '+escapeName(name)+'</strong><small>تعيين معتمد من الإدارة</small></button>').join('') : '<span class="text-xs text-gray-400">لا توجد ارتباطات أو تعيينات معتمدة حاليًا. راجع الإدارة.</span>';
        chipsContainer.querySelectorAll('[data-personal-target]').forEach(button=>button.onclick=()=>showMyScheduleView([],button.dataset.personalTarget));
    }

    // 4. إمساك الحاويات
    const clearBtn = document.getElementById('clear-schedule-link-btn');
    const current = JSON.parse(localStorage.getItem('currentUser') || 'null');
    if (clearBtn) {
        clearBtn.classList.add('hidden');
    }
    const mobileContainer = document.getElementById('mobile-schedule-list');
    const desktopBody = document.getElementById('my-schedule-rows');
    const emptyMsg = document.getElementById('empty-schedule-msg');

    // لودينج
    if (mobileContainer) mobileContainer.innerHTML = '<div class="text-center py-10"><i class="fas fa-spinner fa-spin text-[#2A3475] text-2xl"></i></div>';
    if (desktopBody) desktopBody.innerHTML = '<tr><td colspan="8" class="text-center py-10"><i class="fas fa-spinner fa-spin text-[#2A3475] text-2xl"></i></td></tr>';
    if (emptyMsg) emptyMsg.classList.add('hidden');

    try {
        if (targetNames.length === 0) {
            if (mobileContainer) mobileContainer.innerHTML = '';
            if (desktopBody) desktopBody.innerHTML = '';
            if (emptyMsg) emptyMsg.classList.remove('hidden');
            return;
        }

        const data=(scope.rows||[]).filter(r=>shownNames.some(n=>normalizeInstructorName(n)===normalizeInstructorName(r.instructor)));
        // تفريغ الحاويات
        if (mobileContainer) mobileContainer.innerHTML = '';
        if (desktopBody) desktopBody.innerHTML = '';

        if (!data || data.length === 0) {
            if (emptyMsg) emptyMsg.classList.remove('hidden');
            return;
        }

        // ترتيب الأيام
        const dayOrder = { "Saturday": 1, "Sunday": 2, "Monday": 3, "Tuesday": 4, "Wednesday": 5, "Thursday": 6, "Friday": 7 };
        data.sort((a,b)=>(Number(isOwn(b.instructor))-Number(isOwn(a.instructor)))||a.instructor.localeCompare(b.instructor,'ar')||(dayOrder[a.day_of_week]||8)-(dayOrder[b.day_of_week]||8));
// Load this week's actions for shown schedules
await loadWeekScheduleActions(data.map(x => x.id));
if(renderTicket!==showMyScheduleView.serial)return;

        let lastInstructor=null;
        data.forEach((item) => {
if(lastInstructor!==item.instructor){lastInstructor=item.instructor;const heading='<strong>'+escapeName(item.instructor)+'</strong><small>'+(isOwn(item.instructor)?'جدولي المعتمد':'أقوم بأعمال هذا المحاضر — يُسجّل الإجراء باسمي')+'</small>';if(mobileContainer)mobileContainer.insertAdjacentHTML('beforeend','<div class="citl-personal-group">'+heading+'</div>');if(desktopBody)desktopBody.insertAdjacentHTML('beforeend','<tr><td colspan="8" class="citl-personal-group">'+heading+'</td></tr>');}
const nextDate = (typeof getNextDateForDay === 'function') ? getNextDateForDay(item.day_of_week) : '';
const actionKey = `${item.id}|${nextDate}`;
const actionRow = scheduleActionsMap.get(actionKey) || null;

const isCancelled = actionRow && actionRow.action_type === 'cancel';
const isActive = !isCancelled;

// Apply replacement if exists
const shownInstructor = (actionRow && (actionRow.action_type === 'replace' || actionRow.action_type === 'replace_and_move') && actionRow.replacement_instructor)
    ? actionRow.replacement_instructor
    : item.instructor;

const shownRoom = (actionRow && (actionRow.action_type === 'move_room' || actionRow.action_type === 'replace_and_move') && actionRow.replacement_room)
    ? actionRow.replacement_room
    : item.room_name;

const statusLabel = !actionRow
    ? (isActive ? 'نشط' : 'ملغي')
    : ({cancel:'تم الإلغاء',replace:'تم الإحلال',move_room:'تم تغيير القاعة',replace_and_move:'تم الإحلال وتغيير القاعة'}[actionRow.action_type] || 'إجراء مسجل');

            
            let displayTime = item.time_slot;
            if (typeof formatTimeDisplay === 'function') displayTime = formatTimeDisplay(item.time_slot);

            // ==========================================
            // 1. الموبايل (كروت)
            // ==========================================
            if (mobileContainer) {
const actionBtn = `<button onclick="openScheduleActionModal('${encodeURIComponent(JSON.stringify(item))}')" class="w-full mt-3 py-2.5 bg-[#2A3475]/5 text-[#2A3475] border border-[#2A3475]/15 rounded-xl text-xs font-bold hover:bg-[#2A3475]/10 transition-colors flex items-center justify-center gap-2">
    <i class="fas fa-sliders-h"></i> اختيار موعد الإجراء
</button>`;

const statusBadge = !actionRow
    ? (isActive
        ? '<span class="text-green-700 bg-green-100 px-2 py-0.5 rounded text-[10px] font-bold">نشط</span>'
        : '<span class="text-red-700 bg-red-100 px-2 py-0.5 rounded text-[10px] font-bold">ملغي</span>')
    : (actionRow.action_type === 'cancel'
        ? '<span class="text-red-700 bg-red-100 px-2 py-0.5 rounded text-[10px] font-bold">ملغي</span>'
        : '<span class="text-blue-700 bg-blue-100 px-2 py-0.5 rounded text-[10px] font-bold">'+statusLabel+'</span>');


                const mobileCard = `
                <div class="bg-white p-4 rounded-xl border border-gray-200 shadow-sm relative">
                    <div class="flex justify-between items-start mb-2">
                        <div class="w-[75%]">
    <div class="font-bold text-[#2A3475] text-sm leading-snug">${item.course_name}</div>
    <div class="text-[10px] font-bold text-gray-500 dir-ltr mt-0.5">${item.course_code || '-'}</div>
</div>
                        ${statusBadge}
                    </div>
                    ${actionRow ? `<p class="text-xs text-gray-500">الإجراء ليوم <bdi>${nextDate}</bdi></p>` : ''}
                    <div class="text-xs text-gray-500 font-bold mb-3 flex items-center gap-1">
                        <i class="fas fa-user-tie text-[10px]"></i> ${shownInstructor}
                    </div>
                    <div class="flex flex-wrap gap-2 text-[10px] font-bold">
                        <span class="bg-gray-50 px-2 py-1 rounded border border-gray-100 text-gray-700">${typeof daysMapAr !== 'undefined' ? (daysMapAr[item.day_of_week] || item.day_of_week) : item.day_of_week}</span>
                        <span class="bg-gray-50 px-2 py-1 rounded border border-gray-100 text-gray-700 dir-ltr">${displayTime}</span>
                        <span class="bg-orange-50 px-2 py-1 rounded border border-orange-100 text-orange-700">${shownRoom}</span>
                    </div>
                    ${actionBtn}
                </div>`;
                
                mobileContainer.innerHTML += mobileCard;
            }

            // ==========================================
            // 2. الكمبيوتر (جدول) - هنا التعديل 👇
            // ==========================================
            if (desktopBody) {
                // تعديل هنا: خلينا النص "إلغاء هذا الأسبوع" بدلاً من "إلغاء" فقط
const actionBtn = `<button onclick="openScheduleActionModal('${encodeURIComponent(JSON.stringify(item))}')" class="px-3 py-1.5 bg-[#2A3475]/5 text-[#2A3475] rounded-lg border border-[#2A3475]/15 hover:bg-[#2A3475]/10 text-xs font-bold transition-colors whitespace-nowrap flex items-center justify-center gap-1 mx-auto">
    <i class="fas fa-sliders-h"></i> اختيار موعد الإجراء
</button>`;

const statusBadge = !actionRow
    ? (isActive
        ? '<span class="px-2 py-1 rounded-full bg-green-100 text-green-700 text-[10px] font-bold whitespace-nowrap">نشط</span>'
        : '<span class="px-2 py-1 rounded-full bg-red-100 text-red-700 text-[10px] font-bold whitespace-nowrap">ملغي</span>')
    : (actionRow.action_type === 'cancel'
        ? '<span class="px-2 py-1 rounded-full bg-red-100 text-red-700 text-[10px] font-bold whitespace-nowrap">ملغي</span>'
        : '<span class="px-2 py-1 rounded-full bg-blue-100 text-blue-700 text-[10px] font-bold whitespace-nowrap">'+statusLabel+'</span>');


                const tableRow = `
                <tr class="hover:bg-gray-50 transition-colors border-b border-gray-50 last:border-0 text-sm">
                    <td class="px-6 py-4 font-bold text-[#2A3475] whitespace-nowrap">
                        ${typeof daysMapAr !== 'undefined' ? (daysMapAr[item.day_of_week] || item.day_of_week) : item.day_of_week}
                    </td>
                <td class="px-6 py-4 font-bold text-gray-600 dir-ltr text-center whitespace-nowrap">
                        ${displayTime}
                    </td>
<td class="px-3 py-3 font-bold text-gray-800 whitespace-normal break-words leading-snug max-w-[420px]" title="${item.course_name}">
    <div class="line-clamp-2">${item.course_name}</div>
</td>
<td class="px-6 py-4 font-bold text-gray-700 dir-ltr text-center whitespace-nowrap">
    ${item.course_code || '-'}
</td>
<td class="px-6 py-4 font-bold text-gray-500 text-xs truncate max-w-[150px]">
    ${shownInstructor}
</td>
                    <td class="px-6 py-4 text-center whitespace-nowrap">
                        <span class="text-xs font-bold bg-[#F3A628]/10 text-[#d48a1b] px-2 py-1 rounded border border-[#F3A628]/20">
                            ${shownRoom}
                        </span>
                    </td>
<td class="px-6 py-4 text-center whitespace-nowrap">
    ${statusBadge}
    ${actionRow ? `<small class="block text-gray-500"><bdi>${nextDate}</bdi></small>` : ''}
</td>
                    <td class="px-6 py-4 text-center whitespace-nowrap">
                        ${actionBtn}
                    </td>
                </tr>`;
                desktopBody.innerHTML += tableRow;
            }
        });

    } catch (err) {
        console.error(err);
        const errorMsg = '<div class="text-center text-red-500 py-10 font-bold">حدث خطأ أثناء تحميل البيانات</div>';
        if (mobileContainer) mobileContainer.innerHTML = errorMsg;
        if (desktopBody) desktopBody.innerHTML = `<tr><td colspan="8">${errorMsg}</td></tr>`;
    }
}

// 5. تغيير الحالة (إلغاء / تفعيل) - النسخة الذكية بالتاريخ
async function toggleLectureStatus(id, dayOfWeek) {
    if (!id) return;

    // 1. حساب التاريخ المستهدف (القادم)
    const targetDate = getNextDateForDay(dayOfWeek);
    if (!targetDate) {
        showNotification('تعذر تحديد تاريخ المحاضرة', 'error');
        return;
    }

    document.body.style.cursor = 'wait';

    try {
        // 2. جلب القائمة الحالية للتواريخ الملغاة
        const { data: currentData, error: fetchError } = await supabase
            .from('academic_schedule')
            .select('cancelled_dates')
            .eq('id', id)
            .single();

        if (fetchError) throw fetchError;

        let datesArray = currentData.cancelled_dates || [];
        let isCurrentlyCancelled = datesArray.includes(targetDate);
        let msg = '';

        // 3. تحديث المصفوفة (إضافة أو إزالة التاريخ)
        if (isCurrentlyCancelled) {
            // إعادة تفعيل (إزالة التاريخ من القائمة)
            datesArray = datesArray.filter(d => d !== targetDate);
            msg = 'هل تريد إعادة تفعيل المحاضرة لهذا التاريخ؟';
        } else {
            // إلغاء (إضافة التاريخ للقائمة)
            datesArray.push(targetDate);
            msg = `هل أنت متأكد من إلغاء محاضرة يوم ${targetDate}؟\nستعود للعمل تلقائياً في الأسبوع التالي.`;
        }

        // تأكيد المستخدم
        const isConfirmed = await showCustomConfirm(msg);
        if (!isConfirmed) {
            document.body.style.cursor = 'default';
            return;
        }

        // 4. الحفظ في قاعدة البيانات
        const { error: updateError } = await supabase
            .from('academic_schedule')
            .update({ cancelled_dates: datesArray })
            .eq('id', id);

        if (updateError) throw updateError;

        showNotification(
            isCurrentlyCancelled ? 'تم إعادة تفعيل المحاضرة' : 'تم إلغاء المحاضرة لهذا اليوم',
            'success'
        );

        // تحديث الجدول
        const user = JSON.parse(localStorage.getItem('currentUser'));
        if (user && user.linked_instructors) {
            await showMyScheduleView(user.linked_instructors);
        }

    } catch (err) {
        console.error('Error:', err);
        showNotification('حدث خطأ: ' + err.message, 'error');
    } finally {
        document.body.style.cursor = 'default';
    }
}

// ============================================================
// Schedule Actions (cancel / replace / move room) via schedule_actions table
// ============================================================

let scheduleActionsMap = new Map(); // key: `${schedule_id}|${action_date}` -> action row
let scheduleRoomsOptions = [];
let scheduleInstructorOptions = [];
let scheduleReportsCurrentRows = [];

async function ensureRoomsOptionsLoaded() {
  // نجيب أسماء القاعات من جدول academic_schedule (room_name)
  const { data, error } = await supabase
    .from('academic_schedule')
    .select('room_name');

  if (error) throw error;

  const set = new Set();
  (data || []).forEach(x => {
    const v = (x.room_name || '').trim();
    if (v) set.add(v);
  });

  // نخزنها كأسماء فقط (زي المحاضرين)
  scheduleRoomsOptions = Array.from(set).sort((a, b) => a.localeCompare(b));
}


async function ensureInstructorOptionsLoaded() {
  // نطلع المحاضرين من academic_schedule
  const { data, error } = await supabase.from('academic_schedule').select('instructor');
  if (error) throw error;

  const set = new Set();
  (data || []).forEach(x => {
    const v = (x.instructor || '').trim();
    if (v) set.add(v);
  });

  scheduleInstructorOptions = Array.from(set).sort((a,b) => a.localeCompare(b));
}

function fillSelectOptions(selectEl, items, placeholderText) {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.innerHTML = `<option value="">${placeholderText}</option>` +
    items.map(v => `<option value="${String(v).replaceAll('"','&quot;')}">${v}</option>`).join('');
  selectEl.value = current || '';
}

function fillRoomSelectOptions(selectEl, roomsArr, placeholderText) {
  if (!selectEl) return;
  const current = selectEl.value;
  selectEl.innerHTML = `<option value="">${placeholderText}</option>` +
    roomsArr.map(r => `<option value="${r.name.replaceAll('"','&quot;')}">${r.name}</option>`).join('');
  selectEl.value = current || '';
}

function onScheduleActionTypeChange() {
    const type = document.getElementById('sa-type')?.value;
    const repWrap = document.getElementById('sa-replace-wrap');
    const roomWrap = document.getElementById('sa-room-wrap');

    if (!repWrap || !roomWrap) return;

    repWrap.classList.add('hidden');
    roomWrap.classList.add('hidden');

    if (type === 'replace') repWrap.classList.remove('hidden');
    if (type === 'move_room') roomWrap.classList.remove('hidden');
    if (type === 'replace_and_move') { repWrap.classList.remove('hidden'); roomWrap.classList.remove('hidden'); }
}
function getActionTypeLabel(type) {
    switch (type) {
        case 'cancel': return 'إلغاء';
        case 'replace': return 'إحلال محاضر';
        case 'move_room': return 'تحويل لقاعة أخرى';
        case 'replace_and_move': return 'إحلال + تحويل قاعة';
        default: return 'غير معروف';
    }
}

function renderActionDetails(actionRow) {
    if (!actionRow) return '';

    const details = [];

    if (actionRow.action_type === 'replace') {
        details.push(`تم الإحلال إلى: ${actionRow.replacement_instructor || '—'}`);
    }

    if (actionRow.action_type === 'move_room') {
        details.push(`تم التحويل إلى القاعة: ${actionRow.replacement_room || '—'}`);
    }

    if (actionRow.action_type === 'replace_and_move') {
        details.push(`المحاضر البديل: ${actionRow.replacement_instructor || '—'}`);
        details.push(`القاعة البديلة: ${actionRow.replacement_room || '—'}`);
    }

    if (actionRow.reason) {
        details.push(`السبب: ${actionRow.reason}`);
    }

    return `
        <div class="mt-2 text-[11px] leading-5 rounded-lg bg-blue-50 border border-blue-100 p-2 text-blue-900">
            ${details.map(x => `<div>${x}</div>`).join('')}
        </div>
    `;
}

let scheduleActionOpening=false;
function presentScheduleActionModal() {
    const modal=document.getElementById('schedule-action-modal');
    if(modal.parentElement!==document.body)document.body.append(modal);
    const parent=document.getElementById('my-schedule-modal');
    if(parent&&!parent.classList.contains('hidden'))parent.classList.add('citl-action-suspended');
    modal.classList.remove('hidden');modal.classList.add('flex');
}
function closeScheduleActionModal() {
    const modal = document.getElementById('schedule-action-modal');
    if (!modal) return;
    modal.classList.add('hidden');
    modal.classList.remove('flex');
    document.getElementById('my-schedule-modal')?.classList.remove('citl-action-suspended');
}

async function openScheduleActionModal(encodedItemJson, selectedDate) {
    if(scheduleActionOpening)return;
    scheduleActionOpening=true;
    window.showLoader?.('جاري تحميل موعد الإجراء');
    try {
        const item = JSON.parse(decodeURIComponent(encodedItemJson));

        const dateData = await window.CITLLectureDates.prepare(item.id, selectedDate);
        if (!dateData) return;
        const targetDate = dateData.selected || '';
        document.getElementById('sa-schedule-id').value = item.id;
        document.getElementById('sa-action-date').value = targetDate;
        const existingAction = dateData.action || null;
        document.getElementById('schedule-action-modal-title').textContent = 'إجراء المحاضرة';

        const arDay =
            (typeof daysMapAr !== 'undefined')
                ? (daysMapAr[item.day_of_week] || item.day_of_week)
                : item.day_of_week;

        const timeTxt =
            (typeof formatTimeDisplay === 'function')
                ? formatTimeDisplay(item.time_slot)
                : item.time_slot;

        const summaryEl = document.getElementById('sa-summary');
        if (summaryEl) {
            summaryEl.innerHTML = `
                <div class="grid grid-cols-3 gap-2 text-xs">
                    <div class="text-gray-500 font-black">اليوم</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${arDay}</div>

                    <div class="text-gray-500 font-black">الوقت</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${timeTxt}</div>

                    <div class="text-gray-500 font-black">المادة</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${item.course_name || '—'}</div>

                    <div class="text-gray-500 font-black">المحاضر</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${item.instructor || '—'}</div>

                    <div class="text-gray-500 font-black">القاعة</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${item.room_name || '—'}</div>
                </div>

                ${
                    existingAction
                        ? `
                        <div class="mt-3 rounded-xl border border-blue-200 bg-blue-50 p-3 text-xs space-y-1">
                            <div class="font-black text-blue-800">الإجراء المسجل لهذا اليوم — يُعدّل نفس الإجراء ولا يُضاف مرة أخرى</div>
                            <div><b>النوع:</b> ${getActionTypeLabel(existingAction.action_type)}</div>
                            ${existingAction.replacement_instructor ? `<div><b>المحاضر البديل:</b> ${existingAction.replacement_instructor}</div>` : ''}
                            ${existingAction.replacement_room ? `<div><b>القاعة البديلة:</b> ${existingAction.replacement_room}</div>` : ''}
                            ${existingAction.reason ? `<div><b>السبب:</b> ${existingAction.reason}</div>` : ''}
                        </div>
                        `
                        : `
                        <div class="mt-3 rounded-xl border border-gray-200 bg-gray-50 p-3 text-xs text-gray-500 font-bold">
                            لا يوجد إجراء مسجل لهذه المحاضرة في الموعد المحدد.
                        </div>
                        `
                }
            `;
        }

        await ensureInstructorOptionsLoaded();
        await ensureRoomsOptionsLoaded();

        fillSelectOptions(
            document.getElementById('sa-replacement-instructor'),
            scheduleInstructorOptions,
            'اختر المحاضر البديل'
        );

        fillSelectOptions(
            document.getElementById('sa-replacement-room'),
            scheduleRoomsOptions,
            'اختر القاعة البديلة'
        );

        if (existingAction) {
            document.getElementById('sa-type').value = existingAction.action_type || 'cancel';
            document.getElementById('sa-replacement-instructor').value = existingAction.replacement_instructor || '';
            document.getElementById('sa-replacement-room').value = existingAction.replacement_room || '';
            document.getElementById('sa-reason').value = existingAction.reason || '';
        } else {
            document.getElementById('sa-type').value = 'cancel';
            document.getElementById('sa-replacement-instructor').value = '';
            document.getElementById('sa-replacement-room').value = '';
            document.getElementById('sa-reason').value = '';
        }

        onScheduleActionTypeChange();

        const saveBtn = document.getElementById('sa-save-btn');
        if (saveBtn) {
            saveBtn.innerHTML = existingAction ? 'تعديل الإجراء' : 'حفظ الإجراء';
        }

        window.CITLLectureDates.mount(item, dateData);
        window.CITLRoomSwaps?.mount(item, dateData);
        const modal = document.getElementById('schedule-action-modal');
        presentScheduleActionModal();
        const card = modal.querySelector('div.relative');
        if (card) card.scrollTop = 0;

    } catch (e) {
        console.error(e);
        showNotification(e.message || 'تعذر فتح نافذة الإجراء', 'error');
    } finally {scheduleActionOpening=false;window.hideLoader?.();}
}


async function submitScheduleAction() {
    const scheduleId = document.getElementById('sa-schedule-id')?.value;
    const actionDate = document.getElementById('sa-action-date')?.value;
    const type = document.getElementById('sa-type')?.value;
    const reason = (document.getElementById('sa-reason')?.value || '').trim();
const replacementInstructor = (document.getElementById('sa-replacement-instructor')?.value || '').trim();
const replacementRoom = (document.getElementById('sa-replacement-room')?.value || '').trim();

    if (!scheduleId || !actionDate || !type) return showNotification('بيانات الإجراء غير مكتملة', 'error');

    // validations
    if ((type === 'replace' || type === 'replace_and_move') && !replacementInstructor)
        return showNotification('اكتب اسم المحاضر البديل', 'error');

    if ((type === 'move_room' || type === 'replace_and_move') && !replacementRoom)
        return showNotification('اكتب القاعة البديلة', 'error');

    if (!reason) return showNotification('اكتب السبب', 'error');

    const user = JSON.parse(localStorage.getItem('currentUser') || '{}');
    const createdBy = user?.full_name || user?.email || 'Unknown';

    // لو فيه إجراء سابق لنفس schedule/date: امسحه الأول (upsert يدوي)
    try {
        const { data: existing } = await supabase
            .from('schedule_actions')
            .select('id')
            .eq('schedule_id', scheduleId)
            .eq('action_date', actionDate)
            .maybeSingle();

        if (existing?.id) {
            await supabase.from('schedule_actions').delete().eq('id', existing.id);
        }

        const payload = {
            schedule_id: scheduleId,
            action_date: actionDate,
            action_type: type,
            reason: reason,
            replacement_instructor: (type === 'replace' || type === 'replace_and_move') ? replacementInstructor : null,
            replacement_room: (type === 'move_room' || type === 'replace_and_move') ? replacementRoom : null,
            created_by: createdBy
        };

        const { error } = await supabase.from('schedule_actions').insert([payload]);
        if (error) throw error;

        closeScheduleActionModal();
        showNotification('تم حفظ الإجراء ✅', 'success');

        // refresh view
        const current = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (current?.linked_instructors) await showMyScheduleView(current.linked_instructors);

const reportsModal = document.getElementById('schedule-reports-modal');
if (reportsModal && reportsModal.classList.contains('flex')) {
    await loadScheduleReports();
}

    } catch (err) {
        console.error(err);
        showNotification('حدث خطأ أثناء حفظ الإجراء: ' + (err.message || ''), 'error');
    }
}

// تحميل إجراءات الأسبوع الحالي وربطها بالجدول
async function loadWeekScheduleActions(scheduleIds) {
    scheduleActionsMap = new Map();
    if (!scheduleIds || scheduleIds.length === 0) return;

    const start = new Date();
    const end = new Date();
    end.setDate(end.getDate() + 7);

    const startISO = start.toISOString().slice(0, 10);
    const endISO = end.toISOString().slice(0, 10);

    const { data, error } = await supabase.rpc('citl_calendar_effects', {
        p_from: startISO, p_to: endISO
    });

    if (error) {
        console.error(error);
        return;
    }

    const visibleIds = new Set(scheduleIds.map(String));
    (data || []).filter(a => visibleIds.has(String(a.schedule_id))).forEach(a => {
        const key = `${a.schedule_id}|${a.action_date}`;
        scheduleActionsMap.set(key, a);
    });
}

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function getReportActionTypeLabel(type) {
    switch (type) {
        case 'cancel': return 'إلغاء';
        case 'replace': return 'إحلال محاضر';
        case 'move_room': return 'تحويل لقاعة أخرى';
        case 'replace_and_move': return 'إحلال + تحويل قاعة';
        default: return 'غير معروف';
    }
}

function formatReportDateTime(dateValue) {
    if (!dateValue) return '—';

    const d = new Date(dateValue);
    if (isNaN(d.getTime())) return dateValue;

    return d.toLocaleString('ar-EG', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit'
    });
}

function updateScheduleReportsSummary(rows) {
    const all = rows.length;
    const cancel = rows.filter(r => r.action_type === 'cancel').length;
    const replace = rows.filter(r => r.action_type === 'replace').length;
    const move = rows.filter(r => r.action_type === 'move_room').length;
    const both = rows.filter(r => r.action_type === 'replace_and_move').length;

    const setText = (id, value) => {
        const el = document.getElementById(id);
        if (el) el.textContent = value;
    };

    setText('report-count-all', all);
    setText('report-count-cancel', cancel);
    setText('report-count-replace', replace);
    setText('report-count-move', move);
    setText('report-count-both', both);
}

async function openScheduleReportEditor(actionId) {
    window.CITLLectureDates?.report();
    if (!actionId) return;

    try {
        showLoader('جاري تحميل بيانات الإجراء...');

        const { data: actionRow, error: actionError } = await supabase
            .from('schedule_actions')
            .select('*')
            .eq('id', actionId)
            .single();

        if (actionError) throw actionError;
        if (actionRow.schedule_id == null && actionRow.archived_schedule_snapshot) {
            return showNotification('هذا إجراء محفوظ من جدول سابق؛ يمكن عرضه وطباعته ضمن التقارير.', 'info');
        }

        const { data: lectureRow, error: lectureError } = await supabase
            .from('academic_schedule')
            .select('*')
            .eq('id', actionRow.schedule_id)
            .single();

        if (lectureError) throw lectureError;

        document.getElementById('sa-schedule-id').value = actionRow.schedule_id || '';
        document.getElementById('sa-action-date').value = actionRow.action_date || '';

        const titleEl = document.getElementById('schedule-action-modal-title');
        if (titleEl) {
            titleEl.innerHTML = `<i class="fas fa-pen-to-square text-[#F3A628]"></i> تعديل إجراء من التقرير`;
        }

        const saveBtn = document.getElementById('sa-save-btn');
        if (saveBtn) {
            saveBtn.innerHTML = 'حفظ التعديل';
        }

        await ensureInstructorOptionsLoaded();
        await ensureRoomsOptionsLoaded();

        fillSelectOptions(
            document.getElementById('sa-replacement-instructor'),
            scheduleInstructorOptions,
            'اختر المحاضر البديل'
        );

        fillSelectOptions(
            document.getElementById('sa-replacement-room'),
            scheduleRoomsOptions,
            'اختر القاعة البديلة'
        );

        document.getElementById('sa-type').value = actionRow.action_type || 'cancel';
        document.getElementById('sa-replacement-instructor').value = actionRow.replacement_instructor || '';
        document.getElementById('sa-replacement-room').value = actionRow.replacement_room || '';
        document.getElementById('sa-reason').value = actionRow.reason || '';

        const arDay = lectureRow?.day_of_week ? (daysMapAr[lectureRow.day_of_week] || lectureRow.day_of_week) : '—';
        const timeTxt = typeof formatTimeDisplay === 'function'
            ? formatTimeDisplay(lectureRow?.time_slot || '')
            : (lectureRow?.time_slot || '—');

        const summaryEl = document.getElementById('sa-summary');
        if (summaryEl) {
            summaryEl.innerHTML = `
                <div class="grid grid-cols-3 gap-2 text-xs">
                    <div class="text-gray-500 font-black">التاريخ</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${actionRow.action_date || '—'}</div>

                    <div class="text-gray-500 font-black">اليوم</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${arDay}</div>

                    <div class="text-gray-500 font-black">الوقت</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${timeTxt}</div>

                    <div class="text-gray-500 font-black">المادة</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${lectureRow?.course_name || '—'}</div>

                    <div class="text-gray-500 font-black">المحاضر</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${lectureRow?.instructor || '—'}</div>

                    <div class="text-gray-500 font-black">القاعة</div>
                    <div class="col-span-2 text-[#2A3475] font-black">${lectureRow?.room_name || '—'}</div>
                </div>
            `;
        }

        onScheduleActionTypeChange();

        const modal = document.getElementById('schedule-action-modal');
        presentScheduleActionModal();

    } catch (err) {
        console.error(err);
        showNotification('تعذر فتح تعديل الإجراء', 'error');
    } finally {
        hideLoader();
    }
}

async function deleteScheduleReportAction(actionId) {
    if (!actionId) return;

    const confirmed = typeof showCustomConfirm === 'function'
        ? await showCustomConfirm('هل أنت متأكد من حذف هذا الإجراء من التقرير؟')
        : window.confirm('هل أنت متأكد من حذف هذا الإجراء من التقرير؟');

    if (!confirmed) return;

    try {
        showLoader('جاري حذف الإجراء...');

        const { error } = await supabase
            .from('schedule_actions')
            .delete()
            .eq('id', actionId);

        if (error) throw error;

        showNotification('تم حذف الإجراء بنجاح', 'success');
        await loadScheduleReports();

        const current = JSON.parse(localStorage.getItem('currentUser') || '{}');
        if (current?.linked_instructors) {
            await showMyScheduleView(current.linked_instructors);
        }

    } catch (err) {
        console.error(err);
        showNotification('تعذر حذف الإجراء', 'error');
    } finally {
        hideLoader();
    }
}

function getScheduleReportLecture(action, scheduleMap) {
    // Historical details belong to the deleted lecture, never a new row reusing its old ID.
    if (action.schedule_id == null && action.archived_schedule_snapshot) return action.archived_schedule_snapshot;
    return scheduleMap.get(String(action.schedule_id)) || null;
}

function renderScheduleReportsTable(rows) {
    const tbody = document.getElementById('schedule-reports-rows');
    if (!tbody) return;

    if (!rows || rows.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="15" class="text-center py-10 text-gray-400 font-bold">
                    لا توجد نتائج مطابقة للفلاتر المختارة
                </td>
            </tr>
        `;
        return;
    }

    tbody.innerHTML = rows.map(row => {
        const lecture = row.schedule || {};
        const dayText = lecture.day_of_week ? (daysMapAr[lecture.day_of_week] || lecture.day_of_week) : '—';
        const timeText = lecture.time_slot || '—';

        return `
            <tr class="hover:bg-gray-50 transition-colors text-sm">
                <td class="px-3 py-3 whitespace-nowrap font-bold text-[#2A3475]">${escapeHtml(row.action_date || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap">
                    <span class="px-2 py-1 rounded-full bg-[#2A3475]/10 text-[#2A3475] text-[11px] font-bold">
                        ${escapeHtml(getReportActionTypeLabel(row.action_type))}
                    </span>
                </td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-gray-700">${escapeHtml(row.created_by || '—')}</td>
                <td class="px-3 py-3 font-bold text-gray-800 max-w-[240px] whitespace-normal break-words">${escapeHtml(lecture.course_name || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap dir-ltr font-bold text-gray-600">${escapeHtml(lecture.course_code || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-gray-700">${escapeHtml(lecture.instructor || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-emerald-700">
    ${escapeHtml(getDepartmentDisplayName(row.department_key || '') || '—')}
</td>
<td class="px-3 py-3 whitespace-nowrap font-bold text-[#2A3475]">
    ${escapeHtml(row.position || '—')}
    ${row.faculty_source_kind === 'actor' ? `<small class="block whitespace-normal">بيانات منفذ الإجراء: ${escapeHtml(row.faculty_source_name)}</small>` : ''}
</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-blue-700">${escapeHtml(row.replacement_instructor || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-gray-700">${escapeHtml(lecture.room_name || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-amber-700">${escapeHtml(row.replacement_room || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap font-bold text-gray-600">${escapeHtml(dayText)}<br><span class="dir-ltr text-[11px]">${escapeHtml(timeText)}</span></td>
                <td class="px-3 py-3 max-w-[260px] whitespace-normal break-words text-gray-700 font-bold">${escapeHtml(row.reason || '—')}</td>
                <td class="px-3 py-3 whitespace-nowrap text-gray-500 font-bold">${escapeHtml(formatReportDateTime(row.created_at))}</td>
                <td class="px-3 py-3 whitespace-nowrap text-center">
                    ${row.schedule_id == null && row.archived_schedule_snapshot ? '<span class="text-[11px] font-bold text-gray-500">محفوظ من جدول سابق</span>' : `<div class="flex items-center justify-center gap-2">
                        <button onclick="openScheduleReportEditor('${escapeHtml(row.id || '')}')" class="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-700 border border-blue-200 hover:bg-blue-100 text-[11px] font-bold transition-all">
                            <i class="fas fa-pen ml-1"></i> تعديل
                        </button>
                        <button onclick="deleteScheduleReportAction('${escapeHtml(row.id || '')}')" class="px-3 py-1.5 rounded-lg bg-red-50 text-red-700 border border-red-200 hover:bg-red-100 text-[11px] font-bold transition-all">
                            <i class="fas fa-trash ml-1"></i> حذف
                        </button>
                    </div>`}
                </td>
            </tr>
        `;
    }).join('');
}

// متغير عالمي لتخزين الهيكل الأكاديمي المجلوب
function normalizeFacultyName(value) {
    return String(value || '').trim().replace(/\s+/g, ' ');
}

let facultyLookupData = [];
let facultyDirectoryList = [];
let facultyDirectoryByName = new Map();

function getDepartmentDisplayName(key) {
    return departments?.[key]?.name || key || '—';
}

async function loadFacultyDirectoryLookup(required = false) {
    try {
        const { data, error } = await window.supabase
            .from('faculty_directory')
            .select('full_name, department_key, position, profile_id, is_active')
            .order('full_name', { ascending: true });

        if (error) throw error;

        facultyLookupData = (data || []).map(item => ({
            profile_id: item.profile_id,
            is_active: item.is_active,
            full_name: normalizeFacultyName(item.full_name),
            department_key: String(item.department_key || '').trim(),
            position: String(item.position || '').trim()
        }));

        facultyDirectoryList = [...facultyLookupData];

        facultyDirectoryByName = new Map(
            facultyDirectoryList.map(item => [
                normalizeFacultyName(item.full_name),
                item
            ])
        );

    } catch (err) {
        console.error('خطأ في تحميل faculty_directory:', err);
        facultyLookupData = [];
        facultyDirectoryList = [];
        facultyDirectoryByName = new Map();
        if (required) throw err;
    }
}

function populateReportDepartmentOptions() {
    const select = document.getElementById('report-department');
    const optionsList = document.getElementById('report-department-options');
    if (!select || !optionsList) return;

    const current = select.value;

    // كل الأقسام الثابتة من قاموس departments
    const allDepartments = Object.keys(departments)
        .sort((a, b) => {
            const pa = departments[a]?.priority ?? 999;
            const pb = departments[b]?.priority ?? 999;
            if (pa !== pb) return pa - pb;
            return (departments[a]?.name || '').localeCompare(departments[b]?.name || '', 'ar');
        });

    select.innerHTML =
        `<option value="">كل الأقسام</option>` +
        allDepartments.map(dep =>
            `<option value="${dep}">${getDepartmentDisplayName(dep)}</option>`
        ).join('');

    optionsList.innerHTML = `
        <li class="custom-option" data-value="">كل الأقسام</li>
        ${allDepartments.map(dep => `
            <li class="custom-option" data-value="${dep}">
                ${getDepartmentDisplayName(dep)}
            </li>
        `).join('')}
    `;

    // حافظ على الاختيار السابق لو ما زال موجودًا
    select.value = allDepartments.includes(current) ? current : '';
}

function populateReportFacultyOptions() {
    const dept = document.getElementById('report-department')?.value || '';
    const select = document.getElementById('report-faculty-member');
    const optionsList = document.getElementById('report-faculty-member-options');
    if (!select || !optionsList) return;

    // مهم جدًا: تصفير اختيار العضو عند تغيير القسم
    select.value = '';

    let list = facultyLookupData;

    // الفلترة الصارمة بالقسم
    if (dept) {
        list = list.filter(item => item.department_key === dept);
    }

    const names = [...new Set(
        list.map(item => item.full_name).filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'ar'));

    select.innerHTML =
        `<option value="">كل الأعضاء</option>` +
        names.map(name => `<option value="${name}">${name}</option>`).join('');

    optionsList.innerHTML = `
        <li class="custom-option" data-value="">كل الأعضاء</li>
        ${
            names.length
                ? names.map(name => `
                    <li class="custom-option" data-value="${name}">
                        ${name}
                    </li>
                `).join('')
                : `<li class="px-4 py-2 text-gray-400 text-xs italic">لا يوجد أعضاء مسكنين لهذا القسم</li>`
        }
    `;

    // إعادة نص الواجهة
    const displaySpan = select.closest('.custom-dropdown')?.querySelector('.custom-dropdown-display span');
    if (displaySpan) {
        displaySpan.textContent = 'كل الأعضاء';
    }
}

function handleReportDepartmentChange() {
    const facultySelect = document.getElementById('report-faculty-member');
    if (facultySelect) {
        facultySelect.value = '';
    }

    populateReportFacultyOptions();

    if (typeof setupCustomDropdowns === 'function') {
        setupCustomDropdowns();
    }

    loadScheduleReports();
}

async function populateCreatedBySuggestions() {
    const select = document.getElementById('report-created-by');
    const optionsList = document.getElementById('report-created-by-options');
    if (!select || !optionsList) return;

    const current = select.value;

    const { data, error } = await supabase
        .from('profiles')
        .select('full_name, email')
        .order('full_name', { ascending: true });

    if (error) throw error;

    const names = [...new Set(
        (data || [])
            .map(x => String(x.full_name || x.email || '').trim())
            .filter(Boolean)
    )].sort((a, b) => a.localeCompare(b, 'ar'));

    select.innerHTML = `<option value="">كل الحسابات</option>` +
        names.map(name => `<option value="${name}">${name}</option>`).join('');

    optionsList.innerHTML = `
        <li class="custom-option" data-value="">كل الحسابات</li>
        ${names.map(name => `
            <li class="custom-option" data-value="${name}">${name}</li>
        `).join('')}
    `;

    select.value = current || '';
}

async function loadScheduleReports() {
    const rowsBody = document.getElementById('schedule-reports-rows');
    const fromDate = document.getElementById('report-date-from')?.value || '';
    const toDate = document.getElementById('report-date-to')?.value || '';
    const actionType = document.getElementById('report-action-type')?.value || '';
    const createdByText = (document.getElementById('report-created-by')?.value || '').trim().toLowerCase();
    const departmentFilter = document.getElementById('report-department')?.value || '';
    const facultyMemberFilter = normalizeFacultyName(
    document.getElementById('report-faculty-member')?.value || ''
    );

    const periodLabel = document.getElementById('report-period-label');
    if (periodLabel) {
        periodLabel.textContent = `الفترة: ${fromDate || 'بداية غير محددة'} → ${toDate || 'نهاية غير محددة'}`;
    }

    if (rowsBody) {
        rowsBody.innerHTML = `
            <tr>
                <td colspan="15" class="text-center py-10 text-gray-400 font-bold">
                    <i class="fas fa-spinner fa-spin ml-2"></i> جاري تحميل التقرير...
                </td>
            </tr>
        `;
    }

    try {
        let query = supabase
            .from('schedule_actions')
            .select('*')
            .is('invalidated_at', null)
            .order('action_date', { ascending: false })
            .order('created_at', { ascending: false });

        if (fromDate) query = query.gte('action_date', fromDate);
        if (toDate) query = query.lte('action_date', toDate);
        if (actionType) query = query.eq('action_type', actionType);

        const { data: actions, error } = await query;
        if (error) throw error;

        let filteredActions = actions || [];

        if (createdByText) {
            filteredActions = filteredActions.filter(a =>
                String(a.created_by || '').toLowerCase().includes(createdByText)
            );
        }

        const scheduleIds = [...new Set(filteredActions.map(a => a.schedule_id).filter(Boolean))];
        const scheduleMap = new Map();

        if (scheduleIds.length > 0) {
            const { data: schedules, error: scheduleError } = await supabase
                .from('academic_schedule')
                .select('id, day_of_week, time_slot, course_name, course_code, instructor, room_name')
                .in('id', scheduleIds);

            if (scheduleError) throw scheduleError;

            (schedules || []).forEach(s => {
                scheduleMap.set(String(s.id), s);
            });
        }

        // Resolve accounts by ID, never by the display name entered by an administrator.
        await loadFacultyDirectoryLookup(true);
        const profileIds = [...new Set([...facultyLookupData.map(f => f.profile_id), ...filteredActions.map(a => a.created_by_user_id)].filter(Boolean))];
        const reportProfiles = new Map();
        for (let offset = 0; offset < profileIds.length; offset += 100) {
            const result = await supabase.from('profiles').select('id, full_name, department, position, faculty_verification_status, account_type').in('id', profileIds.slice(offset, offset + 100));
            if (result.error) throw result.error;
            (result.data || []).forEach(p => reportProfiles.set(String(p.id), p));
        }
const finalRows = filteredActions.map(a => {
    const lecture = getScheduleReportLecture(a, scheduleMap);
    return {
        ...a,
        schedule: lecture,
        ...resolveScheduleReportFaculty(a, lecture, facultyLookupData, reportProfiles)
    };
});

let enrichedRows = finalRows;

if (departmentFilter) {
    enrichedRows = enrichedRows.filter(row => row.department_key === departmentFilter);
}

if (facultyMemberFilter) {
    enrichedRows = enrichedRows.filter(row =>
        normalizeFacultyName(row.schedule?.instructor || '') === facultyMemberFilter
    );
}

scheduleReportsCurrentRows = enrichedRows;
updateScheduleReportsSummary(enrichedRows);
renderScheduleReportsTable(enrichedRows);

    } catch (err) {
        console.error(err);

        scheduleReportsCurrentRows = [];
        updateScheduleReportsSummary([]);

        if (rowsBody) {
            rowsBody.innerHTML = `
                <tr>
                    <td colspan="15" class="text-center py-10 text-red-500 font-bold">
                        حدث خطأ أثناء تحميل التقرير
                    </td>
                </tr>
            `;
        }

        showNotification('تعذر تحميل التقرير', 'error');
    }
}

function resolveScheduleReportFaculty(action, lecture, directory, profiles) {
    const matches = directory.filter(f => f.is_active !== false && normalizeFacultyName(f.full_name) === normalizeFacultyName(lecture?.instructor));
    const ownerEntry = matches.find(f => profiles.get(String(f.profile_id))?.faculty_verification_status === 'approved');
    const owner = ownerEntry && profiles.get(String(ownerEntry.profile_id));
    const faculty = ownerEntry || matches[0] || null;
    const actor = profiles.get(String(action.created_by_user_id));
    // Keep the recorded academic routing. Never substitute an unrelated admin's department.
    const department = action.academic_department_key || owner?.department || faculty?.department_key || '';
    const representative = !owner && department && actor?.department === department &&
        ['faculty', 'visiting_lecturer'].includes(actor.account_type) &&
        ['approved', 'not_required'].includes(actor.faculty_verification_status) ? actor : null;
    const account = owner || representative;
    return {faculty_meta: faculty, department_key: department,
        position: account?.position || faculty?.position || '',
        faculty_source_name: account?.full_name || faculty?.full_name || '',
        faculty_source_kind: representative ? 'actor' : owner ? 'owner' : 'directory'};
}

function chunkReportRows(arr, size = 16) {
    const chunks = [];
    for (let i = 0; i < arr.length; i += size) {
        chunks.push(arr.slice(i, i + size));
    }
    return chunks;
}

function buildScheduleReportPrintRows(rowsChunk, startSerial = 1) {
    return rowsChunk.map((row, index) => {
        const serial = startSerial + index;
        const lecture = row.schedule || {};

        const dayText = lecture.day_of_week
            ? (daysMapAr[lecture.day_of_week] || lecture.day_of_week)
            : '—';

        const timeText = lecture.time_slot || '—';
        const reasonRaw = String(row.reason || '—');
        const reasonText = escapeHtml(reasonRaw).replace(/\n/g, '<br>');

        const actionType = row.action_type || '';
        const actionLabel = getReportActionTypeLabel(actionType);

        let actionClass = 'both';
        if (actionType === 'cancel') actionClass = 'cancel';
        else if (actionType === 'replace') actionClass = 'replace';
        else if (actionType === 'move_room') actionClass = 'move';
        else if (actionType === 'replace_and_move') actionClass = 'both';

        const departmentText = escapeHtml(getDepartmentDisplayName(row.department_key || '') || '—');
        const positionText = escapeHtml(row.position || '—');

        return `
            <tr>
                <td class="cell-serial">${serial}</td>
                <td class="cell-nowrap">${escapeHtml(row.action_date || '—')}</td>

                <td class="cell-action">
                    <span class="action-chip ${actionClass}">
                        ${escapeHtml(actionLabel)}
                    </span>
                </td>

                <td class="cell-course">${escapeHtml(lecture.course_name || '—')}</td>
                <td class="cell-code" dir="ltr">${escapeHtml(lecture.course_code || '—')}</td>

                <td class="cell-person">${escapeHtml(lecture.instructor || '—')}</td>
                <td class="cell-person">${escapeHtml(row.replacement_instructor || '—')}</td>

                <td class="cell-dept">
                    <div class="dept-main">${departmentText}</div>
                    <div class="dept-sub">${positionText}</div>
                    ${row.faculty_source_kind === 'actor' ? `<div class="dept-sub">بيانات منفذ الإجراء: ${escapeHtml(row.faculty_source_name)}</div>` : ''}
                </td>

                <td class="cell-nowrap">${escapeHtml(lecture.room_name || '—')}</td>
                <td class="cell-nowrap">${escapeHtml(row.replacement_room || '—')}</td>

                <td class="cell-time">
                    ${escapeHtml(dayText)}<br>
                    <span class="dir-ltr">${escapeHtml(timeText)}</span>
                </td>

                <td class="cell-reason">${reasonText}</td>

                <td class="cell-person">${escapeHtml(row.created_by || '—')}</td>
                <td class="cell-nowrap">${escapeHtml(formatReportDateTime(row.created_at))}</td>
            </tr>
        `;
    }).join('');
}

function buildSavedReportCode(batchId, createdAt) {
    const dt = createdAt ? new Date(createdAt) : new Date();
    const y = dt.getFullYear();
    const m = String(dt.getMonth() + 1).padStart(2, '0');
    const d = String(dt.getDate()).padStart(2, '0');

    return `SR-${y}${m}${d}-${String(batchId).padStart(5, '0')}`;
}

async function createScheduleReportBatch(rows, outputMode = 'print_or_pdf') {
    if (!Array.isArray(rows) || rows.length === 0) {
        throw new Error('لا توجد صفوف لحفظ التقرير');
    }

    const fromDate = document.getElementById('report-date-from')?.value || null;
    const toDate = document.getElementById('report-date-to')?.value || null;

    const actionTypeSelect = document.getElementById('report-action-type');
    const departmentSelect = document.getElementById('report-department');
    const facultySelect = document.getElementById('report-faculty-member');
    const createdBySelect = document.getElementById('report-created-by');

    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');

    let insertedBatchId = null;

    const snapshotRows = rows.map((row, index) => ({
        serial_no: index + 1,
        schedule_action_id: row.id || null,
        action_date: row.action_date || null,
        action_type: row.action_type || null,
        created_by: row.created_by || null,
        created_at: row.created_at || null,
        reason: row.reason || null,
        replacement_instructor: row.replacement_instructor || null,
        replacement_room: row.replacement_room || null,
        department_key: row.department_key || null,
        position: row.position || null,
        faculty_source_name: row.faculty_source_name || null,
        faculty_source_kind: row.faculty_source_kind || null,
        schedule: row.schedule || null
    }));

    try {
        const headerPayload = {
            from_date: fromDate,
            to_date: toDate,
            action_type_value: actionTypeSelect?.value || null,
            action_type_label: actionTypeSelect?.selectedOptions?.[0]?.text || 'كل الإجراءات',
            department_key: departmentSelect?.value || null,
            department_label: departmentSelect?.selectedOptions?.[0]?.text || 'كل الأقسام',
            faculty_member_name: facultySelect?.selectedOptions?.[0]?.text || 'كل الأعضاء',
            created_by_filter_value: createdBySelect?.value || null,
            created_by_filter_label: createdBySelect?.selectedOptions?.[0]?.text || 'كل الحسابات',
            generated_by_user_id: currentUser?.id || null,
            generated_by_name: currentUser?.full_name || currentUser?.email || '—',
            total_rows: rows.length,
            output_mode: outputMode,
            output_status: 'initiated',
            snapshot_json: snapshotRows
        };

        const { data: insertedBatch, error: insertBatchError } = await supabase
            .from('schedule_report_batches')
            .insert([headerPayload])
            .select('id, created_at')
            .single();

        if (insertBatchError) throw insertBatchError;

        insertedBatchId = insertedBatch.id;

        const reportCode = buildSavedReportCode(insertedBatch.id, insertedBatch.created_at);

        const { error: updateCodeError } = await supabase
            .from('schedule_report_batches')
            .update({ report_code: reportCode })
            .eq('id', insertedBatch.id);

        if (updateCodeError) throw updateCodeError;

        const itemRows = rows
            .filter(row => row?.id)
            .map((row, index) => ({
                batch_id: insertedBatch.id,
                schedule_action_id: row.id,
                serial_no: index + 1
            }));

        if (itemRows.length > 0) {
            const { error: insertItemsError } = await supabase
                .from('schedule_report_batch_items')
                .insert(itemRows);

            if (insertItemsError) throw insertItemsError;
        }

        await supabase
            .from('schedule_report_batches')
            .update({ output_status: 'completed' })
            .eq('id', insertedBatch.id);

        return {
            id: insertedBatch.id,
            report_code: reportCode
        };

    } catch (err) {
        if (insertedBatchId) {
            await supabase
                .from('schedule_report_batches')
                .delete()
                .eq('id', insertedBatchId);
        }
        throw err;
    }
}

async function printScheduleReportsCore(reportCodeFromBatch = null, autoPrint = true) {
    if (!Array.isArray(scheduleReportsCurrentRows) || scheduleReportsCurrentRows.length === 0) {
        return showNotification('لا توجد بيانات جاهزة للطباعة', 'error');
    }

    const fromDate = document.getElementById('report-date-from')?.value || '—';
    const toDate = document.getElementById('report-date-to')?.value || '—';

    const createdByFilter =
        document.getElementById('report-created-by')?.selectedOptions?.[0]?.text || 'كل الحسابات';

    const departmentFilterLabel =
        document.getElementById('report-department')?.selectedOptions?.[0]?.text || 'كل الأقسام';

    const facultyMemberFilterLabel =
        document.getElementById('report-faculty-member')?.selectedOptions?.[0]?.text || 'كل الأعضاء';

    const actionTypeSelect = document.getElementById('report-action-type');
    const actionTypeLabel = actionTypeSelect
        ? (actionTypeSelect.options[actionTypeSelect.selectedIndex]?.text || 'كل الإجراءات')
        : 'كل الإجراءات';

    const countAll = document.getElementById('report-count-all')?.textContent || '0';
    const countCancel = document.getElementById('report-count-cancel')?.textContent || '0';
    const countReplace = document.getElementById('report-count-replace')?.textContent || '0';
    const countMove = document.getElementById('report-count-move')?.textContent || '0';
    const countBoth = document.getElementById('report-count-both')?.textContent || '0';

    const currentUser = JSON.parse(localStorage.getItem('currentUser') || '{}');
    const generatedBy = currentUser?.full_name || currentUser?.email || '—';
    const printDate = new Date().toLocaleString('ar-EG');

    let reportCode = reportCodeFromBatch;

    if (!reportCode) {
        let savedBatch;
        try {
            savedBatch = await createScheduleReportBatch(scheduleReportsCurrentRows, 'print');
            reportCode = savedBatch.report_code;
        } catch (err) {
            console.error(err);
            return showNotification('تعذر حفظ التقرير في قاعدة البيانات', 'error');
        }
    }

    // Let the print engine paginate by content height; reasons must never be clipped.
    const pageSize = scheduleReportsCurrentRows.length;
    const pages = [scheduleReportsCurrentRows];

    const pagesHtml = pages.map((chunk, index) => {
        const isFirstPage = index === 0;
        const startSerial = index * pageSize + 1;

        return `
            <section class="page">
                ${isFirstPage ? `
                    <div class="report-header">
                        <div class="report-header-inner">
                            <div class="brand-wrap">
                                <img src="/CITL.png" alt="CITL Logo" class="brand-logo">
                                <div class="brand-title">
                                    <h1>تقرير إجراءات الجداول الدراسية</h1>
                                    <h2>COLLEGE OF INTERNATIONAL TRANSPORT & LOGISTICS</h2>
                                    <p>التحكم وإدارة الجداول الدراسية - CITL Smart System</p>
                                </div>
                            </div>

                            <div class="report-meta-box">
                                <div class="meta-line">
                                    <span class="meta-label">رقم التقرير :</span>
                                    <strong>${reportCode}</strong>
                                </div>
                                <div class="meta-line">
                                    <span class="meta-label">تاريخ الطباعة :</span>
                                    <strong>${printDate}</strong>
                                </div>
                                <div class="meta-line">
                                    <span class="meta-label">تم الإنشاء بواسطة :</span>
                                    <strong>${escapeHtml(generatedBy)}</strong>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div class="section-card">
                        <div class="section-title">بيانات الفلترة والتقرير</div>
                        <div class="filters-grid">
                            <div class="filter-box">
                                <span class="label">من تاريخ :</span>
                                <span class="value">${escapeHtml(fromDate)}</span>
                            </div>

                            <div class="filter-box">
                                <span class="label">إلى تاريخ :</span>
                                <span class="value">${escapeHtml(toDate)}</span>
                            </div>

                            <div class="filter-box">
                                <span class="label">نوع الإجراء :</span>
                                <span class="value">${escapeHtml(actionTypeLabel)}</span>
                            </div>

                            <div class="filter-box">
                                <span class="label">القسم الأكاديمي :</span>
                                <span class="value">${escapeHtml(departmentFilterLabel)}</span>
                            </div>

                            <div class="filter-box">
                                <span class="label">العضو الأكاديمي :</span>
                                <span class="value">${escapeHtml(facultyMemberFilterLabel)}</span>
                            </div>

                            <div class="filter-box">
                                <span class="label">الحساب المنفذ :</span>
                                <span class="value">${escapeHtml(createdByFilter)}</span>
                            </div>
                        </div>
                    </div>

                    <div class="summary-grid">
                        <div class="summary-card">
                            <span class="label">إجمالي الإجراءات :</span>
                            <span class="value value-all">${countAll}</span>
                        </div>
                        <div class="summary-card">
                            <span class="label">إلغاء :</span>
                            <span class="value value-cancel">${countCancel}</span>
                        </div>
                        <div class="summary-card">
                            <span class="label">إحلال :</span>
                            <span class="value value-replace">${countReplace}</span>
                        </div>
                        <div class="summary-card">
                            <span class="label">تحويل قاعة :</span>
                            <span class="value value-move">${countMove}</span>
                        </div>
                        <div class="summary-card">
                            <span class="label">إحلال + تحويل :</span>
                            <span class="value value-both">${countBoth}</span>
                        </div>
                    </div>
                ` : `
                    <div class="sub-header">
                        <div class="sub-header-title">تقرير إجراءات الجداول الدراسية</div>
                        <div class="sub-header-meta">
                            رقم التقرير: ${reportCode} — صفحة ${index + 1} من ${pages.length}
                        </div>
                    </div>
                `}

                <div class="table-wrap">
                    <table class="report-table">
                        <colgroup>
                            <col style="width: 2%;">
                            <col style="width: 6%;">
                            <col style="width: 6%;">
                            <col style="width: 9%;">
                            <col style="width: 5%;">
                            <col style="width: 7%;">
                            <col style="width: 7%;">
                            <col style="width: 9%;">
                            <col style="width: 5%;">
                            <col style="width: 5%;">
                            <col style="width: 7%;">
                            <col style="width: 17%;">
                            <col style="width: 8%;">
                            <col style="width: 7%;">
                        </colgroup>
                        <thead>
                            <tr>
                                <th>م</th>
                                <th>تاريخ الإجراء</th>
                                <th>نوع الإجراء</th>
                                <th>المادة</th>
                                <th>كود المادة</th>
                                <th>المحاضر الأصلي</th>
                                <th>المحاضر البديل</th>
                                <th>القسم / المسمى</th>
                                <th>القاعة الأصلية</th>
                                <th>القاعة البديلة</th>
                                <th>اليوم / الموعد</th>
                                <th>السبب</th>
                                <th>منفذ الإجراء</th>
                                <th>وقت التسجيل</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${buildScheduleReportPrintRows(chunk, startSerial)}
                        </tbody>
                    </table>
                </div>

                <div class="page-footer">
                    <div>رقم التقرير: ${reportCode}</div>
                    <div>كلية النقل الدولي واللوجستيات</div>
                    <div>نهاية التقرير</div>
                </div>
            </section>
        `;
    }).join('');

    const win = window.open('', '_blank', 'width=1500,height=950');
    if (!win) {
        return showNotification('المتصفح منع فتح نافذة الطباعة', 'error');
    }

    win.document.write(`
        <!DOCTYPE html>
        <html lang="ar" dir="rtl">
        <head>
            <meta charset="UTF-8" />
            <meta name="viewport" content="width=device-width, initial-scale=1.0" />
            <title>تقرير إجراءات الجداول الدراسية</title>
            
            <style>
                @page {
                    size: A4 landscape;
                    margin: 10mm;
                }

                * {
                    box-sizing: border-box;
                    -webkit-print-color-adjust: exact !important;
                    print-color-adjust: exact !important;
                }

                body {
                    font-family: 'Cairo', Arial, sans-serif;
                    direction: rtl;
                    margin: 0;
                    color: #1f2937;
                    background: #fff;
                }

                .page {
                    page-break-after: always;
                    break-after: page;
                    min-height: 0;
                    padding: 0;
                }

                .page:last-child {
                    page-break-after: auto;
                    break-after: auto;
                }

                .report-header {
                    background: linear-gradient(180deg, #2A3475 0%, #1f285f 100%);
                    color: #fff;
                    border-top: 6px solid #F3A628;
                    border-radius: 18px;
                    padding: 18px 22px;
                    margin-bottom: 12px;
                    position: relative;
                    overflow: hidden;
                }

                .report-header::before {
                    content: "";
                    position: absolute;
                    inset: 0;
                    background: repeating-linear-gradient(
                        -30deg,
                        transparent,
                        transparent 10px,
                        rgba(255,255,255,0.05) 10px,
                        rgba(255,255,255,0.05) 11px
                    );
                }

                .report-header-inner {
                    position: relative;
                    z-index: 1;
                    display: flex;
                    align-items: flex-start;
                    justify-content: space-between;
                    gap: 18px;
                }

                .brand-wrap {
                    display: flex;
                    align-items: center;
                    gap: 14px;
                    flex: 1;
                    min-width: 0;
                }

                .brand-logo {
                    width: 72px;
                    height: 72px;
                    background: #fff;
                    border-radius: 14px;
                    padding: 6px;
                    object-fit: contain;
                    flex-shrink: 0;
                }

                .brand-title h1 {
                    margin: 0 0 4px 0;
                    font-size: 22px;
                    font-weight: 900;
                }

                .brand-title h2 {
                    margin: 0;
                    font-size: 11px;
                    font-weight: 800;
                    color: #F3A628;
                    letter-spacing: 1px;
                }

                .brand-title p {
                    margin: 6px 0 0 0;
                    font-size: 11px;
                    color: rgba(255,255,255,0.86);
                    font-weight: 700;
                }

                .report-meta-box {
                    width: auto;
                    min-width: 255px;
                    max-width: 300px;
                    flex-shrink: 0;
                    align-self: flex-start;
                    background: rgba(255,255,255,0.10);
                    border: 1px solid rgba(255,255,255,0.14);
                    border-radius: 14px;
                    padding: 10px 12px;
                }

                .meta-line {
                    display: grid;
                    grid-template-columns: max-content minmax(0, 1fr);
                    align-items: start;
                    column-gap: 6px;
                    font-size: 10.5px;
                    margin-bottom: 5px;
                    color: #edf2ff;
                    font-weight: 700;
                    line-height: 1.35;
                }

                .meta-line:last-child {
                    margin-bottom: 0;
                }

                .meta-label {
                    color: #dbeafe;
                    font-weight: 800;
                    white-space: nowrap;
                }

                .report-meta-box strong {
                    min-width: 0;
                    display: block;
                    text-align: right;
                    white-space: normal;
                    overflow-wrap: anywhere;
                }

                .section-card {
                    border: 1px solid #e5e7eb;
                    border-radius: 16px;
                    background: #fff;
                    padding: 10px 12px;
                    margin-bottom: 10px;
                }

                .section-title {
                    font-size: 14px;
                    font-weight: 900;
                    color: #2A3475;
                    margin: 0 0 8px 0;
                }

                .filters-grid {
                    display: grid;
                    grid-template-columns: repeat(6, minmax(0, 1fr));
                    gap: 6px;
                }

                .filter-box {
                    background: #f8fafc;
                    border: 1px solid #e5e7eb;
                    border-radius: 12px;
                    padding: 6px 8px;
                    min-height: 36px;
                    display: flex;
                    align-items: center;
                    gap: 5px;
                    overflow: hidden;
                }

                .filter-box .label {
                    font-size: 9.5px;
                    color: #6b7280;
                    font-weight: 800;
                    white-space: nowrap;
                    flex-shrink: 0;
                }

                .filter-box .value {
                    min-width: 0;
                    flex: 1;
                    font-size: 10.5px;
                    color: #111827;
                    font-weight: 800;
                    text-align: right;
                    white-space: nowrap;
                    overflow: hidden;
                    text-overflow: ellipsis;
                }

                .summary-grid {
                    display: grid;
                    grid-template-columns: 1.35fr 1fr 1fr 1fr 1.15fr;
                    gap: 6px;
                    margin-bottom: 10px;
                }

                .summary-card {
                    border-radius: 12px;
                    border: 1px solid #e5e7eb;
                    background: #fff;
                    padding: 7px 9px;
                    min-height: 38px;
                    display: flex;
                    align-items: center;
                    gap: 6px;
                    text-align: right;
                    overflow: hidden;
                }

                .summary-card .label {
                    font-size: 9.5px;
                    color: #6b7280;
                    font-weight: 800;
                    white-space: nowrap;
                    flex-shrink: 0;
                }

                .summary-card .value {
                    font-size: 17px;
                    font-weight: 900;
                    line-height: 1;
                    white-space: nowrap;
                }

                .value-all { color: #2A3475; }
                .value-cancel { color: #dc2626; }
                .value-replace { color: #2563eb; }
                .value-move { color: #d97706; }
                .value-both { color: #7c3aed; }

                .sub-header {
                    display: flex;
                    align-items: center;
                    justify-content: space-between;
                    margin-bottom: 10px;
                    padding: 10px 14px;
                    border: 1px solid #e5e7eb;
                    border-radius: 14px;
                    background: #f8fafc;
                }

                .sub-header-title {
                    font-size: 15px;
                    font-weight: 900;
                    color: #2A3475;
                }

                .sub-header-meta {
                    font-size: 11px;
                    font-weight: 800;
                    color: #64748b;
                }

                .table-wrap {
                    border: 1px solid #dbe2ea;
                    border-radius: 16px;
                    overflow: visible;
                    background: #fff;
                }

                .report-table {
                    width: 100%;
                    border-collapse: collapse;
                    table-layout: fixed;
                    font-size: 9.2px;
                }

                .report-table th {
                    background: #eef2f7;
                    color: #334155;
                    font-weight: 900;
                    padding: 8px 5px;
                    border-bottom: 1px solid #dbe2ea;
                    border-left: 1px solid #e5e7eb;
                    text-align: center;
                    white-space: nowrap;
                    line-height: 1.25;
                }

                .report-table td {
                    padding: 6px 5px;
                    border-bottom: 1px solid #edf2f7;
                    border-left: 1px solid #eef2f7;
                    vertical-align: top;
                    text-align: center;
                    line-height: 1.45;
                    font-weight: 700;
                    color: #334155;
                }

                .report-table tbody tr:nth-child(even) {
                    background: #fafbfd;
                }

                .cell-serial {
                    font-weight: 900;
                    color: #2A3475;
                    background: #f8fafc;
                }

                .cell-course,
                .cell-person,
                .cell-dept,
                .cell-reason {
                    text-align: right;
                }

                .cell-nowrap {
                    white-space: normal;
                }

                .cell-time {
                    white-space: normal;
                    text-align: center;
                    line-height: 1.35;
                }

                .cell-reason {
                    white-space: normal;
                    word-break: break-word;
                    overflow-wrap: anywhere;
                    line-height: 1.5;
                }

                .dept-main {
                    font-weight: 900;
                    color: #2A3475;
                    line-height: 1.3;
                }

                .dept-sub {
                    font-size: 8.3px;
                    color: #64748b;
                    margin-top: 2px;
                    line-height: 1.25;
                }

            .action-chip {
                display: inline;
                padding: 0;
                border-radius: 0;
                font-size: 9.2px;
                font-weight: 700;
                white-space: nowrap;
                border: 0;
                background: transparent;
                color: #334155;
            }

            .action-chip.cancel,
            .action-chip.replace,
            .action-chip.move,
            .action-chip.both {
                background: transparent;
                color: #334155;
                border: 0;
            }

                .page-footer {
                    margin-top: 10px;
                    padding-top: 8px;
                    border-top: 1px dashed #cbd5e1;
                    display: flex;
                    justify-content: space-between;
                    align-items: center;
                    font-size: 10px;
                    color: #64748b;
                    font-weight: 800;
                }

                .dir-ltr {
                    direction: ltr;
                    unicode-bidi: embed;
                    display: inline-block;
                }

                tr, td, th {
                    page-break-inside: avoid;
                    break-inside: avoid;
                }
                .report-table th, .report-table td {
                    white-space: normal;
                    overflow-wrap: anywhere;
                    word-break: normal;
                    height: auto;
                    max-height: none;
                }
                .report-table thead { display: table-header-group; }
                .report-table .cell-reason { white-space: pre-wrap; }
                .report-table .action-chip { white-space: normal; }
                .report-table td, .report-table th { break-inside: auto; page-break-inside: auto; }
            </style>
        <link rel="stylesheet" href="/assets/fonts.css"></head>
        <body>
            ${pagesHtml}
        </body>
        </html>
    `);

    win.document.close();
    win.onload = () => {
        setTimeout(() => {
            win.focus();
            if (autoPrint) {
                win.print();
            }
        }, 500);
    };
}

async function printScheduleReports() {
    return await printScheduleReportsCore(null, true);
}

        function resetInstructorLink() {
            showSetupView();
        }

// ============================================================
// 4. دالة التأكيد الاحترافية (نسخة الإجبار - تظهر فوق كل شيء)
// ============================================================
function showCustomConfirm(message) {
    return new Promise((resolve) => {
        // 1. تنظيف أي نافذة قديمة عالقة
        const oldModal = document.getElementById('custom-confirm-modal');
        if (oldModal) oldModal.remove();

        // 2. بناء النافذة ديناميكياً مع Z-Index أعلى من نافذة التعديل
        // لاحظ: z-[2147483648] أعلى بواحد من نافذة التعديل
        const modalHTML = `
        <div id="custom-confirm-modal" class="fixed inset-0 z-[2147483648] flex items-center justify-center bg-[#2A3475]/90 backdrop-blur-sm" style="font-family: 'Cairo', sans-serif;">
            <div class="bg-white rounded-2xl shadow-2xl w-full max-w-sm transform scale-100 transition-all overflow-hidden border-t-4 border-[#F3A628] animate-[modalPop_0.3s_ease-out]">
                
                <div class="p-6 text-center">
                    <div class="w-16 h-16 bg-blue-50 rounded-full flex items-center justify-center mx-auto mb-4 shadow-sm animate-bounce">
                        <i class="fas fa-question text-3xl text-[#2A3475]"></i>
                    </div>
                    
                    <h3 class="text-xl font-bold text-gray-800 mb-2">تأكيد الإجراء</h3>
                    <p class="text-sm text-gray-600 leading-relaxed mb-6 font-semibold whitespace-pre-line">${window.CITLSecure.htmlEscape(message)}</p>
                    
                    <div class="flex gap-3">
                        <button id="btn-confirm-yes" class="flex-1 bg-[#2A3475] text-white py-3 rounded-xl font-bold hover:bg-[#1f2658] shadow-lg transition-all transform active:scale-95">
                            نعم، متأكد
                        </button>
                        <button id="btn-confirm-no" class="flex-1 bg-white text-gray-500 py-3 rounded-xl font-bold hover:bg-gray-100 border-2 border-gray-200 transition-all">
                            إلغاء
                        </button>
                    </div>
                </div>

            </div>
        </div>
        `;

        // 3. حقن الكود في الصفحة
        document.body.insertAdjacentHTML('beforeend', modalHTML);

        // 4. التعامل مع الأزرار
        document.getElementById('btn-confirm-yes').onclick = () => {
            document.getElementById('custom-confirm-modal').remove();
            resolve(true); // المستخدم وافق
        };

        document.getElementById('btn-confirm-no').onclick = () => {
            document.getElementById('custom-confirm-modal').remove();
            resolve(false); // المستخدم رفض
        };
    });
}

function showNotification(message, type = 'success') {
    window.CITLToast.show(message, type);
}
// ============================================================
// 🔥 دالة وضع التعديل المحدثة: حل مشكلة الاختفاء وضبط الألوان
// ============================================================
let isAdminMode = false; 

function toggleAdminMode() {
    if (!isManagerUser(window.currentUser)) { isAdminMode = false; applyAdminVisibility(window.currentUser); return; }
    isAdminMode = !isAdminMode;
    const btn = document.getElementById('admin-toggle-btn');
    const mobBtn = document.getElementById('mobileEditBtn');

    if (isAdminMode) {
        // --- حالة التفعيل (اللون البرتقالي) ---
        
        // الكمبيوتر
        if (btn) {
            btn.classList.remove('bg-white/10', 'text-white', 'border-white/10');
            btn.classList.add('bg-[#F3A628]', 'text-[#2A3475]', 'border-[#F3A628]');
            const icon = btn.querySelector('i');
            if (icon) icon.classList.replace('text-[#F3A628]', 'text-[#2A3475]');
        }

        // الموبايل (يتحول برتقالي واضح)
        if (mobBtn) {
            mobBtn.className = "absolute -top-1.5 -left-1.5 bg-[#F3A628] text-white w-6 h-6 rounded-full flex items-center justify-center border border-[#F3A628] shadow-md cursor-pointer z-30 transition-all";
            mobBtn.querySelector('i').className = 'fas fa-check text-[10px]'; // أيقونة حفظ/صح
        }
    } else {
        // --- حالة الإلغاء (يرجع أبيض سادة عشان م يختفيش) ---
        
        // الكمبيوتر
        if (btn) {
            btn.classList.add('bg-white/10', 'text-white', 'border-white/10');
            btn.classList.remove('bg-[#F3A628]', 'text-[#2A3475]', 'border-[#F3A628]');
            const icon = btn.querySelector('i');
            if (icon) icon.classList.replace('text-[#2A3475]', 'text-[#F3A628]');
        }

        // الموبايل (يرجع أبيض بحدود رمادية خفيفة عشان يظهر)
        if (mobBtn) {
            mobBtn.className = "absolute -top-1.5 -left-1.5 bg-white text-[#2A3475] w-6 h-6 rounded-full flex items-center justify-center border border-gray-200 shadow-md cursor-pointer z-30 transition-all";
            mobBtn.querySelector('i').className = 'fas fa-edit text-[10px]'; // أيقونة القلم
        }
    }
    
    if (typeof refreshCache === 'function') refreshCache(); 
}

// ============================================================
// 1. دالة توليد القوائم المخصصة (نسخة الهوية البصرية المحسنة)
// ============================================================
function generateCustomDropdownHTML(id, label, optionsArray, selectedValue) {
    let selectedText = label; 
    const selectedOption = optionsArray.find(opt => opt.value === selectedValue);
    if (selectedOption) selectedText = selectedOption.text;

    let listItems = '';
    optionsArray.forEach(opt => {
        const isActive = opt.value === selectedValue ? 'bg-[#2A3475]/10 text-[#2A3475]' : 'text-gray-700';
        // إضافة style="font-family: 'Cairo'" لكل عنصر لضمان شكل الخط
        listItems += `<li class="custom-option px-4 py-3 hover:bg-[#2A3475] hover:text-white cursor-pointer text-sm font-bold border-b border-gray-50 transition-all last:border-0 ${isActive}" data-value="${opt.value}" style="font-family: 'Cairo', sans-serif;">${opt.text}</li>`;
    });

    return `
    <div class="relative custom-dropdown w-full" style="font-family: 'Cairo', sans-serif;">
        <div class="custom-dropdown-display w-full px-4 py-3 bg-gray-50 border border-gray-200 rounded-xl text-sm font-bold text-gray-700 flex items-center justify-between cursor-pointer transition-all hover:border-[#F3A628] hover:shadow-sm hover:bg-white group">
            <span class="truncate ml-2 pt-1">${selectedText}</span>
            <div class="bg-white w-6 h-6 rounded-full flex items-center justify-center text-gray-400 group-hover:text-[#F3A628] shadow-sm transition-colors">
                <i class="fas fa-chevron-down text-[10px]"></i>
            </div>
        </div>
        
        <ul class="custom-dropdown-options absolute top-[110%] left-0 w-full bg-white border border-gray-100 rounded-xl max-h-52 overflow-y-auto z-[99999] shadow-2xl hidden custom-scrollbar">
            ${listItems}
        </ul>

        <select id="${id}" class="hidden">
            <option value="${selectedValue || ''}">${selectedText}</option>
        </select>
    </div>
    `;
}

// ============================================================
// 2. دالة فتح مودال التعديل (تحافظ على شكل الكمبيوتر وتظبط الموبايل) 💻📱
// ============================================================
function openAdminEditModal(id, instructor, course, courseCode, room, time, day) {
    if (!isManagerUser(window.currentUser)) return;
    const oldModal = document.getElementById('admin-edit-modal');
    if (oldModal) oldModal.remove();

    // --- 1. معالجة وتوحيد التوقيت ---
    let formattedTime = time || "";
    if (formattedTime) {
        formattedTime = formattedTime
            .replace("13:", "01:").replace("14:", "02:").replace("15:", "03:")
            .replace("16:", "04:").replace("17:", "05:").replace("18:", "06:");
    }

    // --- 2. قائمة المواعيد الموحدة ---
    const standardSlots = [
        "08:30 - 10:20", "10:30 - 12:20", "12:30 - 02:20", "02:30 - 04:20", "04:30 - 06:20"
    ];

    if (formattedTime && !standardSlots.includes(formattedTime)) {
        const cleanTime = formattedTime.split('(')[0].trim(); 
        const match = standardSlots.find(s => s.startsWith(cleanTime.split('-')[0].trim()));
        if (match) formattedTime = match; else standardSlots.push(formattedTime);
    }

    const timeOptions = standardSlots.map(t => ({ value: t, text: t }));
    const uniqueRooms = [...new Set(cachedData.map(i => i.room_name).filter(r => r))].sort();
    const roomOptions = uniqueRooms.map(r => ({ value: r, text: r }));

    const dayOptions = [
        { value: 'Saturday', text: 'السبت' }, { value: 'Sunday', text: 'الأحد' },
        { value: 'Monday', text: 'الاثنين' }, { value: 'Tuesday', text: 'الثلاثاء' },
        { value: 'Wednesday', text: 'الأربعاء' }, { value: 'Thursday', text: 'الخميس' }
    ];

    // --- 4. توليد القوائم ---
    const roomDropdownHTML = generateCustomDropdownHTML('edit-room', 'اختر القاعة...', roomOptions, room);
    const timeDropdownHTML = generateCustomDropdownHTML('edit-time', 'اختر التوقيت...', timeOptions, formattedTime);
    const dayDropdownHTML = generateCustomDropdownHTML('edit-day', 'اختر اليوم...', dayOptions, day);

    // ستايل موحد مع مراعاة حجم الخط في الموبايل
    const inputStyle = `
        w-full px-4 py-3 rounded-xl border border-gray-200 
        focus:border-[#F3A628] focus:bg-white focus:ring-4 focus:ring-[#F3A628]/10
        outline-none font-bold text-gray-700 text-right bg-gray-50 
        transition-all duration-300 placeholder-gray-300 text-sm md:text-base
    `;

    // بناء المودال مع إضافة كلاسات responsive ذكية
    const modalHTML = `
    <div id="admin-edit-modal" class="fixed inset-0 z-[2147483647] flex items-center justify-center p-2 md:p-0" style="font-family: 'Cairo', sans-serif;">
        <div class="absolute inset-0 bg-[#2A3475]/60 backdrop-blur-md transition-opacity" onclick="closeAdminEditModal()"></div>

        <div class="bg-white rounded-2xl shadow-2xl w-full max-w-lg relative z-10 overflow-hidden flex flex-col max-h-[95vh] md:max-h-none animate-[modalPop_0.4s_cubic-bezier(0.16,1,0.3,1)]">            
            
            <div class="metallic-blue-fill random-slanted-lines px-6 py-5 flex justify-between items-center shrink-0 border-b border-white/10">
                <div class="relative z-10">
                    <h3 class="text-sm md:text-lg font-black text-white flex items-center gap-2">
                        <span class="bg-[#F3A628] text-[#2A3475] w-8 h-8 rounded-lg flex items-center justify-center shadow-lg"><i class="fas fa-pen-fancy text-xs md:text-sm"></i></span>
                        تعديل الجدول الدراسي
                    </h3>
                </div>
                <button onclick="closeAdminEditModal()" class="w-8 h-8 rounded-full bg-white/10 text-white hover:bg-[#F3A628] hover:text-[#2A3475] transition-all flex items-center justify-center backdrop-blur-sm active:scale-90"><i class="fas fa-times"></i></button>
            </div>
            
            <div class="p-6 md:p-8 space-y-4 md:space-y-5 bg-white overflow-y-auto custom-scrollbar">
                <input type="hidden" id="edit-id" value="${id || ''}">

                <div class="group">
                    <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1"><i class="fas fa-user-tie text-[#F3A628]"></i> اسم المحاضر</label>
                    <input type="text" id="edit-instructor" value="${instructor || ''}" class="${inputStyle}">
                </div>

                <div class="group">
                    <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1"><i class="fas fa-book-open text-[#F3A628]"></i> المادة الدراسية</label>
                    <input type="text" id="edit-course" value="${course || ''}" class="${inputStyle}">
                    <div class="group">
    <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1">
        <i class="fas fa-hashtag text-[#F3A628]"></i> كود المادة
    </label>
    <input type="text" id="edit-course-code" value="${courseCode || ''}" class="${inputStyle}">
</div>

                </div>

                <div class="grid grid-cols-1 md:grid-cols-2 gap-4 md:gap-5">
                    <div class="group relative z-30"> 
                        <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1"><i class="fas fa-map-marker-alt text-[#F3A628]"></i> القاعة</label>
                        ${roomDropdownHTML}
                    </div>
                    
                    <div class="group relative z-30">
                        <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1"><i class="far fa-clock text-[#F3A628]"></i> التوقيت</label>
                        ${timeDropdownHTML}
                    </div>
                </div>

                <div class="group relative z-20">
                    <label class="flex items-center gap-2 text-[11px] md:text-xs font-black text-[#2A3475] mb-2 mr-1"><i class="fas fa-calendar-day text-[#F3A628]"></i> اليوم</label>
                    ${dayDropdownHTML}
                </div>
            </div>

            <div class="px-6 md:px-8 py-5 bg-gray-50 border-t border-gray-100 flex flex-col-reverse md:flex-row gap-3">
                <div class="flex gap-3 w-full md:w-auto">
                    <button onclick="deleteLecture('${id}')" class="flex-1 md:flex-none px-4 py-3 bg-red-50 text-red-600 border border-red-100 rounded-xl font-bold hover:bg-red-500 hover:text-white transition-all flex items-center justify-center active:scale-95" title="حذف نهائي"><i class="fas fa-trash-alt"></i></button>
                    <button onclick="closeAdminEditModal()" class="flex-[2] md:hidden px-6 py-3 bg-white text-gray-500 border border-gray-200 rounded-xl font-bold active:scale-95">إلغاء</button>
                </div>
                
                <button onclick="saveAdminChanges()" class="w-full md:flex-1 bg-[#2A3475] text-white py-3 rounded-xl font-black text-sm md:text-base hover:bg-[#1e255a] shadow-lg shadow-blue-900/10 hover:-translate-y-0.5 active:scale-[0.98] transition-all flex items-center justify-center gap-2">
                    <i class="fas fa-check-circle"></i> حفظ التغييرات
                </button>
                
                <button onclick="closeAdminEditModal()" class="hidden md:flex px-6 py-3 bg-white text-gray-500 border border-gray-200 rounded-xl font-bold hover:bg-gray-100 transition-all">إلغاء</button>
            </div>
        </div>
    </div>
    `;

    document.body.insertAdjacentHTML('beforeend', modalHTML);
    if (typeof setupCustomDropdowns === 'function') setupCustomDropdowns();
}

// --- 1. دالة الإغلاق (التي كانت ناقصة) ---
function closeAdminEditModal() {
    const modal = document.getElementById('admin-edit-modal');
    if (modal) {
        // تأثير حركي بسيط للاختفاء
        modal.style.transition = 'opacity 0.2s ease';
        modal.style.opacity = '0';
        
        // ننتظر لحظة ثم نحذفه من الصفحة تماماً
        setTimeout(() => {
            modal.remove(); 
        }, 200);
    }
}

// ============================================================
// دالة جديدة: فحص التعارض (Check Conflict) 🕵️‍♂️
// ============================================================
function findConflict(currentId, room, time, day) {
    // نبحث في كل البيانات المحملة عندنا
    return cachedData.find(item => 
        String(item.id) !== String(currentId) && // 1. نتأكد أنها مش نفس المحاضرة اللي بنعدلها
        item.room_name === room &&               // 2. نفس القاعة
        item.day_of_week === day &&              // 3. نفس اليوم
        item.time_slot === time &&               // 4. نفس التوقيت
        item.status !== 'cancelled'              // 5. نتجاهل المحاضرات الملغاة
    );
}

// ============================================================
// دالة الحفظ الذكية (مع حل التعارض والإحلال التلقائي) 🧠
// ============================================================
async function saveAdminChanges() {
    if (!isManagerUser(window.currentUser)) return;
    // 1. جلب القيم من الخانات
    const id = document.getElementById('edit-id').value;
    const instructor = document.getElementById('edit-instructor').value;
    const course = document.getElementById('edit-course').value;
    const courseCode = document.getElementById('edit-course-code').value;
    const room = document.getElementById('edit-room').value;
    const time = document.getElementById('edit-time').value;
    const day = document.getElementById('edit-day').value;

    // ---------------------------------------------------------
    // 🔥 فحص التعارض وحله (المنطق الجديد) 🔥
    // ---------------------------------------------------------
    const conflict = findConflict(id, room, time, day);
    
    if (conflict) {
        // رسالة توضح أننا سنقوم بإلغاء القديم
        const msg = `⛔ توقف! القاعة مشغولة.\n\nتوجد محاضرة أخرى نشطة:\n📘 المادة: ${conflict.course_name}\n👨‍🏫 المحاضر: ${conflict.instructor}\n\nهل تريد **إلغاء المحاضرة القديمة** وحفظ هذه مكانها؟`;
        
        const userAgreed = await showCustomConfirm(msg);
        
        if (!userAgreed) return; // لو رفض، نوقف كل حاجة

        // لو وافق، نقوم بإلغاء المحاضرة القديمة فوراً في الخلفية
        try {
            await supabase
                .from('academic_schedule')
                .update({ status: 'cancelled' }) // نحول القديمة لملغاة
                .eq('id', conflict.id);
                
            console.log(`تم إلغاء المحاضرة المتعارضة رقم ${conflict.id} بنجاح`);
        } catch (e) {
            console.error("فشل في إلغاء التعارض", e);
            showNotification('حدث خطأ أثناء حل التعارض', 'error');
            return;
        }
    }
    // ---------------------------------------------------------

    // 2. التحكم في الزر (شكل التحميل)
    const btn = document.querySelector('#admin-edit-modal button[onclick="saveAdminChanges()"]');
    let originalText = '';
    
    if (btn) {
        originalText = btn.innerHTML;
        btn.innerHTML = '<i class="fas fa-spinner fa-spin"></i> جاري الحفظ...';
        btn.disabled = true;
    }

    try {
        // 3. حفظ المحاضرة الحالية (وتأكيد أنها Active)
        const { error } = await supabase
            .from('academic_schedule')
            .update({ 
                instructor: instructor,
                course_name: course,
                course_code: courseCode,
                room_name: room,
                time_slot: time,
                day_of_week: day,
                status: 'active' // مهم: نتأكد إن المحاضرة دي نشطة
            })
            .eq('id', id);

        if (error) throw error;

        // 4. نجاح
        // رسالة مختلفة لو كان فيه تعارض وتم حله
        const successMsg = conflict ? 'تم حل التعارض وحفظ التعديل' : 'تم تحديث البيانات بنجاح';
        showNotification(successMsg, 'success');
        
        closeAdminEditModal();
        
        // تحديث البيانات
        if (typeof refreshCache === 'function') await refreshCache();
        if (typeof applyFilters === 'function') applyFilters(); 

    } catch (err) {
        console.error(err);
        showNotification('حدث خطأ أثناء الحفظ: ' + err.message, 'error');
    } finally {
        // 5. إرجاع الزر لحالته
        if (btn) {
            btn.innerHTML = originalText || '<i class="fas fa-check-circle"></i> حفظ التغييرات';
            btn.disabled = false;
        }
    }
}

// استبدل دالة handleCardClick القديمة بهذه الدالة المحسنة
function handleCardClick(id) {
    if (!isManagerUser(window.currentUser)) return;
    // التحقق: هل وضع الأدمن مفعل؟
    if (typeof isAdminMode !== 'undefined' && isAdminMode) {
        // الوضع مفعل: نفتح التعديل فوراً
        prepareEdit(id);
    } else {
        // الوضع مغلق: نظهر رسالة خطأ واضحة للمستخدم
        showNotification('يجب تفعيل وضع التعديل أولاً!.', 'error');
        
        // (اختياري) عمل تأثير هز لزر الترس للفت الانتباه
        const btn = document.getElementById('admin-toggle-btn');
        if(btn) {
            btn.classList.add('input-error'); // كلاس الهز الموجود في الـ CSS
            setTimeout(() => btn.classList.remove('input-error'), 500);
        }
    }
}

// 2. تجهيز البيانات (الحل النهائي لمشاكل النصوص)
function prepareEdit(id) {
    if (!isManagerUser(window.currentUser)) return;
    // البحث باستخدام == للمرونة بين النصوص والأرقام
    const item = cachedData.find(i => i.id == id);
    
    if (!item) {
        console.error("بيانات المحاضرة غير موجودة في الذاكرة:", id);
        return;
    }

openAdminEditModal(
    item.id,
    item.instructor || "",
    item.course_name || "",
    item.course_code || "",
    item.room_name || "",
    item.time_slot || "",
    item.day_of_week || ""
);
}

// ============================================================
// 3. دالة حذف المحاضرة (محدثة بصلاحيات الأدمن) 🗑️
// ============================================================
async function deleteLecture(id) {
    console.log("تم الضغط على زر الحذف للمحاضرة رقم:", id);

    // 1. طلب تأكيد من المستخدم
    const confirmed = await showCustomConfirm('تحذير!\nهل أنت متأكد من حذف هذه المحاضرة نهائياً؟\n(لا يمكن التراجع عن هذا الإجراء)');
    
    if (!confirmed) return; // لو ضغط إلغاء، نخرج

    // 2. تغيير شكل الزر لإظهار التحميل
    const deleteBtn = document.querySelector('#admin-edit-modal button[onclick*="deleteLecture"]');
    let originalIcon = '';
    
    if (deleteBtn) {
        originalIcon = deleteBtn.innerHTML;
        deleteBtn.innerHTML = '<i class="fas fa-spinner fa-spin"></i>'; // أيقونة تحميل
        deleteBtn.disabled = true; // تعطيل الزر لمنع التكرار
    }

    try {
        // 3. الحذف باستخدام مفتاح الأدمن (التعديل الجديد هنا) 🔥
        // نستخدم window.supabaseAdmin بدلاً من supabase العادي
        const { error } = await window.supabaseAdmin
            .from('academic_schedule')
            .delete()
            .eq('id', id);

        if (error) throw error;

        // 4. نجاح العملية
        showNotification('تم حذف المحاضرة بنجاح', 'success');
        
        // إغلاق المودال
        closeAdminEditModal();
        
        // تحديث البيانات في الصفحة
        if (typeof refreshCache === 'function') await refreshCache();
        if (typeof applyFilters === 'function') applyFilters();

    } catch (err) {
        console.error('Error deleting:', err);
        showNotification('حدث خطأ أثناء الحذف: ' + err.message, 'error');
        
        // إعادة الزر لحالته الأصلية عند الخطأ
        if (deleteBtn) {
            deleteBtn.innerHTML = originalIcon || '<i class="fas fa-trash-alt"></i>';
            deleteBtn.disabled = false;
        }
    }
}

// دالة لحساب تاريخ يوم معين في الأسبوع الحالي/القادم (YYYY-MM-DD)
function getNextDateForDay(dayNameEn) {
    const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    const targetIndex = days.indexOf(dayNameEn);
    if (targetIndex === -1) return null;
    
    const today = new Date();
    const currentDayIndex = today.getDay();
    
    let daysUntil = targetIndex - currentDayIndex;
    // لو اليوم عدى، هات تاريخ الأسبوع الجاي (أو لو عايز نفس اليوم تعرضه، شيل السطر ده حسب المنطق)
    // هنا بنفترض إننا بنعرض الجدول القادم
    if (daysUntil < 0) daysUntil += 7; 
    
    const targetDate = new Date(today);
    targetDate.setDate(today.getDate() + daysUntil);
    
    // إرجاع التاريخ بصيغة YYYY-MM-DD للمقارنة
    return targetDate.toLocaleDateString('en-CA'); // en-CA تعطي YYYY-MM-DD دائماً
}

// دالة لإعادة العرض للوضع الافتراضي عند مسح مربع البحث
function resetView() {
    // نعتمد على دالة resetFilters لأنها تنظف كل شيء وتعيد رسالة "لم يتم تحديد معايير"
    if (typeof resetFilters === 'function') {
        resetFilters();
    } else {
        // كود احتياطي في حالة عدم وجود resetFilters
        document.getElementById('results-grid').innerHTML = `
            <div class="col-span-full text-center py-24 flex flex-col items-center justify-center text-gray-400">
                <div class="bg-gray-50 p-6 rounded-full mb-4 shadow-inner">
                    <i class="fas fa-layer-group text-5xl opacity-30 text-[#2A3475]"></i>
                </div>
                <p class="font-bold text-lg text-gray-500">لم يتم تحديد معايير العرض</p>
                <p class="text-sm text-gray-400 mt-2">استخدم أدوات التصفية بالأعلى للبدء</p>
            </div>
        `;
        document.getElementById('results-count').innerText = '0 نتيجة';
    }
}

// ============================================================
// دالة: إظهار الترس للإداريين فقط
// ============================================================
function applyAdminVisibility(user) {
    const allowed = isManagerUser(user);
    for (const id of ['admin-toggle-btn','admin-toggle-mob','mobileEditBtn']) {
        const button = document.getElementById(id);
        if (button) { button.hidden = !allowed; button.classList.toggle('hidden', !allowed); }
    }
    if (!allowed) { isAdminMode = false; document.getElementById('admin-edit-modal')?.remove(); }
}

// دالة فتح/إغلاق القائمة الجانبية بنمط smrm
function toggleMobileMenu() { window.CITLMobileShell?.toggle(); }

// 1. دالة تحديث البيانات (لضمان ظهور الإنجليزية والوظيفة)
// التعديل النهائي لظهور (الجهة - المسمى الوظيفي) في الخارج والداخل
function updateSystemProfile(user) {
    if (!user) return;
    
    const fullName = user.full_name || 'مستخدم النظام';
    
    // 1. جلب اسم القسم (مثل: معمل الحاسب)
    const userDeptKey = user.department || 'computer-lab';
    const deptName = (typeof departments !== 'undefined' && departments[userDeptKey]) 
                     ? departments[userDeptKey].name 
                     : (user.department || 'الكلية');
                     
    // 2. جلب المسمى الوظيفي (مثل: فني قاعدة بيانات)
    const jobTitle = user.job_title || user.position || 'موظف مختص';
    
    // 3. صياغة الهوية الكاملة (الجهة - الوظيفة)
    const fullIdentity = `${deptName} - ${jobTitle}`;

    // --- تحديث الكمبيوتر ---
    if (document.getElementById('profile-name')) document.getElementById('profile-name').innerText = `مرحباً، ${fullName}`;
    if (document.getElementById('profile-role')) document.getElementById('profile-role').innerText = fullIdentity;

    // --- تحديث الموبايل (الكبسولة الخارجية) - تم التعديل ليظهر المسمى والجهة معاً 🔥 ---
    const mobName = document.getElementById('profile-name-mob');
    const mobRole = document.getElementById('profile-role-mob');
    if (mobName) mobName.innerText = fullName;
    if (mobRole) {
        // سيظهر الآن "معمل الحاسب - فني قاعدة بيانات" في الكبسولة من الخارج
        mobRole.innerText = fullIdentity; 
    }

    // --- تحديث القائمة المنبثقة (Popup) ---
    if (document.getElementById('full-profile-name')) document.getElementById('full-profile-name').innerText = fullName;
    if (document.getElementById('full-profile-role')) document.getElementById('full-profile-role').innerText = fullIdentity;

    // ربط زر التعديل (كما هو)
    const mobEditBtn = document.getElementById('mob-edit-btn');
    if (mobEditBtn) {
        mobEditBtn.onclick = () => {
            window.location.assign('/dashboard/?open=profile');
        };
    }
}

// 2. دالة فتح قائمة البروفايل المنبثقة وتحديد موقعها تلقائياً (مثل smrm)
function toggleProfileInfoMenu() {
    const menu = document.getElementById('profile-info-menu');
    const capsule = document.getElementById('mob-profile-capsule');
    if (!menu || !capsule) return;

    if (menu.classList.contains('hidden')) {
        const rect = capsule.getBoundingClientRect();
        // التموضع كما في smrm بالملي
        menu.style.top = (rect.bottom + 10) + 'px'; 
        menu.style.left = '20px'; // دي اللي هتظبط الترحل الشمال
        menu.classList.remove('hidden');
    } else {
        menu.classList.add('hidden');
    }
}
document.addEventListener('click', (e) => {
    const pMenu = document.getElementById('profile-info-menu');
    const pCapsule = document.getElementById('mob-profile-capsule');
    
    if (pMenu && !pMenu.classList.contains('hidden')) {
        // لو الضغطة مش جوه القائمة ومش جوه البروفايل.. اقفلها
        if (!pMenu.contains(e.target) && !pCapsule.contains(e.target)) {
            pMenu.classList.add('hidden');
        }
    }
});

if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
      navigator.serviceWorker.register('/sw.js', {updateViaCache: 'none'})
        .then(() => console.log('تم تفعيل خدمة التحديث والتشغيل الأساسي'))
        .catch(err => console.log('حدث خطأ في التسجيل: ', err));
    });
  }
  
  // ==========================================
// الربط المتقدم لتقارير الجداول (مطابق لـ SMRM)
// ==========================================

// دالة مساعدة لتحديث القوائم المنسدلة المخصصة
function updateCustomDropdownUI(selectId, text) {
    const select = document.getElementById(selectId);
    if (!select) return;
    const displaySpan = select.previousElementSibling.previousElementSibling.querySelector('span');
    const ul = select.previousElementSibling;
    if (displaySpan) displaySpan.textContent = text;
    if (ul) ul.classList.remove('show');
}

// تحديث خيار نوع الإجراء المبرمج مسبقاً
window.selectReportAction = function(liEl, val) {
    document.getElementById('report-action-type').value = val;
    updateCustomDropdownUI('report-action-type', liEl.textContent);
    loadScheduleReports();
}

    


// ============================================================
// الاستعلام المتقدم متعدد الاختيارات + طباعة التقرير لرؤساء الأقسام
// ============================================================
function populateAdvRoomsChips() {
    const host = document.getElementById('adv-rooms-chips');
    if (!host) return;
    const rooms = allRoomsCache.length
        ? allRoomsCache
        : [...new Set((cachedData || []).map(i => String(i.room_name || '').trim()).filter(Boolean))].sort();
    if (!rooms.length) {
        host.innerHTML = '<span class="text-xs text-gray-400 font-bold">جاري تحميل القاعات...</span>';
        return;
    }
    const activeSet = new Set(Array.from(host.querySelectorAll('.adv-chip.is-active')).map(b => b.dataset.advRoom));
    host.innerHTML = rooms.map(r => {
        const isActive = activeSet.has(r);
        return `<button type="button" data-adv-room="${r.replace(/"/g, '&quot;')}" onclick="toggleAdvChip(this)" class="adv-chip px-2.5 py-1 rounded-lg text-xs font-bold border transition-all ${isActive ? 'is-active bg-[#2A3475] text-white border-[#2A3475]' : 'bg-white text-gray-700 border-gray-200 hover:border-[#2A3475]/50'}">${r}</button>`;
    }).join('');
}

function toggleAdvancedQueryPanel() {
    const panel = document.getElementById('advanced-query-panel');
    if (!panel) return;
    panel.classList.toggle('hidden');
    if (!panel.classList.contains('hidden')) {
        populateAdvRoomsChips();
    }
}

function toggleAdvChip(btn) {
    if (!btn) return;
    const active = btn.classList.toggle('is-active');
    if (active) {
        btn.classList.remove('bg-gray-50', 'bg-white', 'text-gray-700', 'border-gray-200');
        btn.classList.add('bg-[#2A3475]', 'text-white', 'border-[#2A3475]');
    } else {
        btn.classList.remove('bg-[#2A3475]', 'text-white', 'border-[#2A3475]');
        btn.classList.add('bg-gray-50', 'text-gray-700', 'border-gray-200');
    }
}

function clearAdvRooms() {
    document.querySelectorAll('#adv-rooms-chips .adv-chip.is-active').forEach(btn => toggleAdvChip(btn));
}

function resetAdvancedQuery() {
    const dateInput = document.getElementById('adv-date');
    if (dateInput) dateInput.value = '';
    document.querySelectorAll('#advanced-query-panel .adv-chip.is-active').forEach(btn => toggleAdvChip(btn));
}

async function applyAdvancedQuery() {
    const dateVal = document.getElementById('adv-date')?.value || '';
    const selectedDays = Array.from(document.querySelectorAll('#adv-days-chips .adv-chip.is-active')).map(b => b.dataset.advDay).filter(Boolean);
    const selectedPeriods = Array.from(document.querySelectorAll('#adv-periods-chips .adv-chip.is-active')).map(b => b.dataset.advPeriod).filter(Boolean);
    const selectedRooms = Array.from(document.querySelectorAll('#adv-rooms-chips .adv-chip.is-active')).map(b => b.dataset.advRoom).filter(Boolean);
    const instructor = document.getElementById('filter-instructor')?.value || '';
    const course = document.getElementById('filter-course')?.value || '';

    let targetDays = [...selectedDays];
    if (dateVal) {
        const dObj = new Date(dateVal + 'T12:00:00Z');
        const weekdayNames = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
        const dayFromDate = weekdayNames[dObj.getUTCDay()];
        if (dayFromDate && !targetDays.includes(dayFromDate)) targetDays.push(dayFromDate);
    }

    if (!targetDays.length && !selectedPeriods.length && !selectedRooms.length && !instructor && !course) {
        showNotification('اختر تاريخاً أو يوماً أو فترة أو قاعة واحدة على الأقل لتنفيذ الاستعلام المتعدد.', 'warning');
        return;
    }

    showLoading(true);
    try {
        let query = supabase.from('academic_schedule').select('*');
        if (targetDays.length === 1) query = query.eq('day_of_week', targetDays[0]);
        else if (targetDays.length > 1) query = query.in('day_of_week', targetDays);
        if (selectedRooms.length === 1) query = query.eq('room_name', selectedRooms[0]);
        else if (selectedRooms.length > 1) query = query.in('room_name', selectedRooms);
        if (instructor) query = query.eq('instructor', instructor);
        if (course) query = query.eq('course_name', course);
        query = query.order('period_order', { ascending: true });

        const requests = [query];
        if (dateVal) {
            requests.push(
                supabase.from('schedule_actions')
                    .select('schedule_id, action_type, replacement_room, replacement_instructor, reason, action_date')
                    .eq('action_date', dateVal)
            );
        } else {
            requests.push(ensureTodayActions());
        }

        const [schedRes, actionsRes] = await Promise.all(requests);
        if (schedRes.error) throw schedRes.error;

        if (dateVal && actionsRes && !actionsRes.error && Array.isArray(actionsRes.data)) {
            const map = new Map();
            actionsRes.data.forEach(a => { if (a && a.schedule_id != null) map.set(String(a.schedule_id), a); });
            todayActionsMap = map;
            todayActionsDate = dateVal;
        }

        let filtered = schedRes.data || [];
        if (selectedPeriods.length > 0) {
            const pSet = new Set(selectedPeriods);
            filtered = filtered.filter(item => {
                const p = getPeriodForSlot(item.time_slot, item.period_order);
                return p && pSet.has(p.code);
            });
        }

        renderResults(filtered);
        document.getElementById('results-grid')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } catch (err) {
        console.error('Advanced query failed:', err);
        showNotification('تعذر تنفيذ الاستعلام المتعدد. حاول مرة أخرى.', 'error');
    } finally {
        showLoading(false);
    }
}

function printAdvancedReport() {
    if (!lastRenderedResults || !lastRenderedResults.length) {
        showNotification('اعرض النتائج أولاً قبل طباعة التقرير.', 'warning');
        return;
    }
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const formatTimeDisplay = time => window.CITLStudy ? window.CITLStudy.slot(time).label : (time || '—');
    const rows = lastRenderedResults.map((item, idx) => {
        const p = getPeriodForSlot(item.time_slot, item.period_order);
        return `<tr>
            <td>${idx + 1}</td>
            <td>${esc(daysMapAr[item.day_of_week] || item.day_of_week)}</td>
            <td>${p ? esc(p.short) + ' • ' : ''}<span dir="ltr">${esc(formatTimeDisplay(item.time_slot))}</span></td>
            <td>${esc(item.course_name)}</td>
            <td>${esc(item.instructor || '—')}</td>
            <td>${esc(item.room_name || '—')}</td>
        </tr>`;
    }).join('');
    const w = window.open('', '_blank', 'width=1050,height=750');
    if (!w) return;
    w.document.write(`<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>تقرير الجداول الدراسية — CITL</title>
        <style>@page{size:A4 landscape;margin:10mm}body{font-family:Cairo,Arial,sans-serif;color:#1e293b;margin:0}
        .head{background:#2A3475;color:#fff;padding:16px 20px;border-bottom:4px solid #F3A628;border-radius:12px;margin-bottom:14px;display:flex;justify-content:space-between;align-items:center}
        .head h1{margin:0;font-size:20px}.head p{margin:4px 0 0;font-size:12px;color:#F3A628}
        table{width:100%;border-collapse:collapse;font-size:12px}th{background:#2A3475;color:#fff;padding:9px;text-align:right}
        td{border:1px solid #cbd5e1;padding:8px}tbody tr:nth-child(even){background:#f8fafc}</style>
        <link rel="stylesheet" href="/assets/fonts.css"></head><body>
        <div class="head"><div><h1>تقرير الجداول الدراسية</h1><p>كلية النقل الدولي واللوجستيات — CITL Smart System</p></div><span>${lastRenderedResults.length} محاضرة</span></div>
        <table><thead><tr><th>#</th><th>اليوم</th><th>الفترة والتوقيت</th><th>المادة</th><th>المحاضر</th><th>القاعة</th></tr></thead><tbody>${rows}</tbody></table>
        <script>onload=()=>setTimeout(()=>print(),400)<\/script></body></html>`);
    w.document.close();
}

// ربط الدوال بـ window لضمان عمل جميع الأزرار
window.setScheduleViewMode = setScheduleViewMode;
window.quickFilterToday = quickFilterToday;
window.quickFilterLiveNow = quickFilterLiveNow;
window.quickFilterNextPeriod = quickFilterNextPeriod;
window.selectRadarRoom = selectRadarRoom;
window.refreshLiveRoomsRadar = refreshLiveRoomsRadar;
window.toggleAdvancedQueryPanel = toggleAdvancedQueryPanel;
window.toggleAdvChip = toggleAdvChip;
window.clearAdvRooms = clearAdvRooms;
window.resetAdvancedQuery = resetAdvancedQuery;
window.applyAdvancedQuery = applyAdvancedQuery;
window.printAdvancedReport = printAdvancedReport;
