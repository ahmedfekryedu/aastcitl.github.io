/* CITL exam countdown — shared by /today/ and /tv_display/
   Rule: before 08:30 (Africa/Cairo) show countdown to 08:30;
   at/after 08:30 the normal exam schedule is shown.
   To revert: remove the two <script> tags that load this file. */
(function () {
  'use strict';
  var SHOW_HOUR = 8, SHOW_MIN = 30;

  function cairoNow() {
    var parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    }).formatToParts(new Date());
    var o = {};
    parts.forEach(function (p) { o[p.type] = p.value; });
    return { y: +o.year, m: +o.month, d: +o.day, h: +o.hour % 24, min: +o.minute, s: +o.second };
  }
  function pad(n) { return String(n).padStart(2, '0'); }
  function targetToday() {
    var c = cairoNow();
    return { dateStr: c.y + '-' + pad(c.m) + '-' + pad(c.d), c: c };
  }
  function secondsLeft(c) {
    return (SHOW_HOUR * 3600 + SHOW_MIN * 60) - (c.h * 3600 + c.min * 60 + c.s);
  }
  function fmtHMS(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60;
    return { h: pad(h), m: pad(m), s: pad(s) };
  }
  function arNum(n) { return String(n).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[+d]; }); }
  function human(sec) {
    var h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60);
    if (h > 0) return 'متبقي ' + arNum(h) + ' ساعة و' + arNum(pad(m)) + ' دقيقة';
    return 'متبقي ' + arNum(m) + ' دقيقة';
  }

  var mode = null; // 'countdown' | 'open'
  function evaluate() {
    var t = targetToday();
    var left = secondsLeft(t.c);
    var nowMode = left > 0 ? 'countdown' : 'open';
    if (nowMode !== mode) {
      mode = nowMode;
      window.dispatchEvent(new CustomEvent('citl-exam-window', { detail: { mode: mode, dateStr: t.dateStr, secondsLeft: Math.max(0, left) } }));
    }
    return { mode: mode, left: Math.max(0, left), dateStr: t.dateStr };
  }

  function box(cls, inner) {
    var d = document.createElement('div');
    d.className = cls; d.innerHTML = inner; return d;
  }

  /* ---------- TODAY ---------- */
  var todayTimer = null, todayBox = null;
  function renderToday() {
    var container = document.getElementById('exams-container');
    var loader = document.getElementById('loader');
    if (!container) return;
    var st = evaluate();
    if (st.mode === 'open') {
      if (todayTimer) { clearInterval(todayTimer); todayTimer = null; }
      if (todayBox) { todayBox.remove(); todayBox = null; }
      return;
    }
    if (loader) loader.style.display = 'none';
    if (!todayBox) {
      todayBox = box('bg-white rounded-3xl p-6 text-center shadow-lg border border-gray-200 mt-2',
        '<div class="w-16 h-16 bg-[#2A3475]/5 rounded-full flex items-center justify-center mx-auto mb-3"><i class="fas fa-hourglass-half text-3xl text-[#F3A628]"></i></div>' +
        '<h3 class="text-lg font-black text-[#2A3475] mb-1">جدول لجان امتحانات اليوم</h3>' +
        '<p class="text-[12px] font-bold text-gray-500 mb-4">سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة</p>' +
        '<div dir="ltr" class="flex items-stretch justify-center gap-2 mb-3">' +
        '<div class="bg-[#2A3475] text-white rounded-2xl px-3 py-2 min-w-[64px] shadow"><div data-c="h" class="text-2xl font-black font-english">--</div><div class="text-[10px] font-bold text-white/70">ساعة</div></div>' +
        '<div class="text-2xl font-black text-[#2A3475] self-center">:</div>' +
        '<div class="bg-[#2A3475] text-white rounded-2xl px-3 py-2 min-w-[64px] shadow"><div data-c="m" class="text-2xl font-black font-english">--</div><div class="text-[10px] font-bold text-white/70">دقيقة</div></div>' +
        '<div class="text-2xl font-black text-[#2A3475] self-center">:</div>' +
        '<div class="bg-[#F3A628] text-white rounded-2xl px-3 py-2 min-w-[64px] shadow"><div data-c="s" class="text-2xl font-black font-english">--</div><div class="text-[10px] font-bold text-white/70">ثانية</div></div></div>' +
        '<p data-c="human" class="text-[13px] font-black text-[#2A3475]"></p>' +
        '<p class="text-[11px] font-bold text-gray-400 mt-2">يتم تحديث العد التنازلي تلقائيًا — سيظهر الجدول فور حلول الموعد</p>');
      container.parentNode.insertBefore(todayBox, container);
      container.style.display = 'none';
    }
    var t = fmtHMS(st.left);
    todayBox.querySelector('[data-c="h"]').textContent = t.h;
    todayBox.querySelector('[data-c="m"]').textContent = t.m;
    todayBox.querySelector('[data-c="s"]').textContent = t.s;
    todayBox.querySelector('[data-c="human"]').textContent = human(st.left);
  }
  function startToday() {
    if (!document.getElementById('exams-container')) return false;
    renderToday();
    if (!todayTimer) todayTimer = setInterval(renderToday, 1000);
    return true;
  }

  /* ---------- TV ---------- */
  var tvTimer = null, tvBox = null, tvLastRender = 0;
  function renderTV() {
    var container = document.getElementById('content-container');
    if (!container) return;
    var st = evaluate();
    if (st.mode === 'open') {
      if (tvTimer) { clearInterval(tvTimer); tvTimer = null; }
      if (tvBox) { tvBox.remove(); tvBox = null; }
      if (window.__citlCountdownWasActive) {
        window.__citlCountdownWasActive = false;
        if (typeof window.fetchData === 'function') window.fetchData();
      }
      return;
    }
    window.__citlCountdownWasActive = true;
    if (!tvBox) {
      tvBox = box('glass-panel room-card exam-pro-screen w-full max-w-[1100px] mx-auto fade-in-up flex flex-col items-center justify-center text-center px-10 py-14',
        '<div class="w-24 h-24 rounded-full bg-[#F3A628]/15 border border-[#F3A628]/40 flex items-center justify-center mb-5"><i class="fas fa-hourglass-half text-5xl text-[#F3A628]"></i></div>' +
        '<div class="text-[#F3A628] text-lg font-black tracking-wide mb-2">جدول اللجان الرسمي</div>' +
        '<h2 class="text-4xl font-black text-white mb-3">جدول لجان امتحانات اليوم</h2>' +
        '<p class="text-lg font-bold text-blue-200 mb-8">سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة</p>' +
        '<div dir="ltr" class="flex items-stretch justify-center gap-4 mb-6">' +
        '<div class="bg-[#2A3475] border border-white/15 text-white rounded-3xl px-6 py-4 min-w-[120px] shadow-lg"><div data-c="h" class="text-6xl font-black font-english leading-none">--</div><div class="text-sm font-bold text-white/70 mt-2">ساعة</div></div>' +
        '<div class="text-6xl font-black text-[#F3A628] self-center">:</div>' +
        '<div class="bg-[#2A3475] border border-white/15 text-white rounded-3xl px-6 py-4 min-w-[120px] shadow-lg"><div data-c="m" class="text-6xl font-black font-english leading-none">--</div><div class="text-sm font-bold text-white/70 mt-2">دقيقة</div></div>' +
        '<div class="text-6xl font-black text-[#F3A628] self-center">:</div>' +
        '<div class="bg-[#F3A628] text-white rounded-3xl px-6 py-4 min-w-[120px] shadow-lg"><div data-c="s" class="text-6xl font-black font-english leading-none">--</div><div class="text-sm font-bold text-white/70 mt-2">ثانية</div></div></div>' +
        '<p data-c="human" class="text-2xl font-black text-white"></p>' +
        '<p class="text-base font-bold text-blue-200/70 mt-3">سيظهر الجدول تلقائيًا فور حلول الموعد دون الحاجة لإعادة تشغيل الشاشة</p>');
      container.innerHTML = '';
      container.appendChild(tvBox);
    } else if (container.firstElementChild !== tvBox) {
      container.innerHTML = '';
      container.appendChild(tvBox);
    }
    var t = fmtHMS(st.left);
    tvBox.querySelector('[data-c="h"]').textContent = t.h;
    tvBox.querySelector('[data-c="m"]').textContent = t.m;
    tvBox.querySelector('[data-c="s"]').textContent = t.s;
    tvBox.querySelector('[data-c="human"]').textContent = human(st.left);
    tvLastRender = Date.now();
  }
  function startTV() {
    if (!document.getElementById('content-container')) return false;
    renderTV();
    if (!tvTimer) tvTimer = setInterval(renderTV, 1000);
    return true;
  }

  function boot() {
    if (startToday() || startTV()) return;
    var tries = 0;
    var iv = setInterval(function () {
      if (startToday() || startTV() || ++tries > 40) clearInterval(iv);
    }, 250);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
  else boot();

  window.CITLExamCountdown = { evaluate: evaluate, renderToday: renderToday, renderTV: renderTV, SHOW: '08:30' };
})();
