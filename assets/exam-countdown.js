/* Shared exam-schedule countdown. The display time is 08:30 Africa/Cairo.
   Display only: pages keep hiding the schedule while isWaiting() is true. */
(function () {
  'use strict';

  const openingSeconds = 8 * 3600 + 30 * 60;
  const timerByContainer = new WeakMap();
  let activeState = null;
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23'
  });

  function secondsRemaining(date) {
    const parts = {};
    clock.formatToParts(date || new Date()).forEach(part => { parts[part.type] = part.value; });
    const current = (Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
    return Math.max(0, openingSeconds - current);
  }

  function isWaiting(date) {
    return secondsRemaining(date) > 0;
  }

  function arDigits(value) {
    return String(value).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; });
  }

  // Bilingual toggle (AR 15s <-> EN 15s) for fixed UI texts only.
  // Course names supplied by the page are never translated or altered.
  const langToggleMs = 15000;
  const countdownStrings = {
    ar: {
      academy: 'الأكاديمية العربية للعلوم والتكنولوجيا والنقل البحري',
      college: 'كلية النقل الدولي واللوجستيات',
      title: 'جدول لجان الاختبارات',
      subjectsToday: 'مواد اختبارات اليوم',
      subjectOf: function (i, n) { return 'مادة ' + arDigits(i) + ' من ' + arDigits(n); },
      hours: 'ساعة', minutes: 'دقيقة', seconds: 'ثانية',
      showAt: 'سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة',
      showAtTv: 'سيظهر الجدول الساعة <span style="color:#F3A628">٨:٣٠</span> صباحًا بتوقيت القاهرة',
      auto: 'سيظهر الجدول تلقائيًا عند حلول الموعد دون الحاجة لتحديث الصفحة',
      autoMobile: 'سيظهر الجدول تلقائيًا عند حلول الموعد',
      leaveOpen: 'اترك الصفحة مفتوحة وسيظهر الجدول من تلقاء نفسه',
      scan: 'امسح الرمز بكاميرا هاتفك',
      scanSub: 'لعرض جدول لجان الاختبارات على هاتفك فور ظهوره',
      aria: 'العد التنازلي لظهور جدول الاختبارات',
      qrAlt: 'امسح الرمز لفتح صفحة جدول لجان الاختبارات على هاتفك'
    },
    en: {
      academy: 'Arab Academy for Science, Technology & Maritime Transport',
      college: 'College of International Transport & Logistics',
      title: 'Exam Committees Schedule',
      subjectsToday: "Today's Exam Subjects",
      subjectOf: function (i, n) { return 'Subject ' + i + ' of ' + n; },
      hours: 'Hours', minutes: 'Minutes', seconds: 'Seconds',
      showAt: 'The schedule will appear at 8:30 AM Cairo time',
      showAtTv: 'The schedule will appear at <span style="color:#F3A628">8:30</span> AM Cairo time',
      auto: 'The schedule will appear automatically at the time without refreshing the page',
      autoMobile: 'The schedule will appear automatically at the time',
      leaveOpen: 'Keep this page open and the schedule will appear on its own',
      scan: 'Scan the code with your phone camera',
      scanSub: 'To view the exam committees schedule on your phone as soon as it appears',
      aria: 'Countdown to the exam schedule appearance',
      qrAlt: 'Scan the code to open the exam committees schedule page on your phone'
    }
  };
  let countdownLang = 'ar';
  function countdownLangNow() {
    if (typeof window !== 'undefined' && window.__CITL_UI_LANG__) return window.__CITL_UI_LANG__;
    return countdownLang;
  }
  function countdownDigits(value) {
    const v = String(value);
    return countdownLangNow() === 'en' ? v : arDigits(v);
  }
  function applyCountdownStrings(card, variant) {
    const t = countdownStrings[countdownLangNow()];
    if (!t || !card) return;
    card.setAttribute('aria-label', t.aria);
    card.setAttribute('dir', countdownLangNow() === 'en' ? 'ltr' : 'rtl');
    const set = (sel, html) => { const el = card.querySelector(sel); if (el) el.innerHTML = html; };
    const setText = (sel, text) => { const el = card.querySelector(sel); if (el) el.textContent = text; };
    setText('[data-cd-academy]', t.academy);
    setText('[data-cd-college]', t.college);
    setText('[data-cd-title]', t.title);
    setText('[data-cd-subjects-title]', t.subjectsToday);
    setText('[data-cd-hours]', t.hours);
    setText('[data-cd-minutes]', t.minutes);
    setText('[data-cd-seconds]', t.seconds);
    setText('[data-cd-scan]', t.scan);
    setText('[data-cd-scan-sub]', t.scanSub);
    set('[data-cd-show-at]', variant === 'tv' ? t.showAtTv : t.showAt);
    setText('[data-cd-auto]', variant === 'tv' ? t.auto : t.autoMobile);
    setText('[data-cd-leave-open]', t.leaveOpen);
    const qr = card.querySelector('[data-cd-qr]');
    if (qr) qr.setAttribute('alt', t.qrAlt);
    const scanBox = card.querySelector('[data-cd-scan-box]');
    if (scanBox) scanBox.style.textAlign = countdownLangNow() === 'en' ? 'left' : 'right';
  }

  function clear(container) {
    const state = container && timerByContainer.get(container);
    if (!state) return;
    clearInterval(state.timer);
    document.removeEventListener('visibilitychange', state.onVisibility);
    timerByContainer.delete(container);
    if (activeState === state) activeState = null;
    if (state.containerStyle !== null && state.containerStyle !== undefined) container.style.cssText = state.containerStyle;
    const main = container.closest && container.closest('main');
    if (main && state.mainStyle !== null && state.mainStyle !== undefined) main.style.cssText = state.mainStyle;
  }

  function unit(key, label, digitSize, digitWidth, labelSize) {
    return '<div style="box-sizing:border-box;min-width:' + digitWidth + ';padding:14px 6px 12px;border-radius:20px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)">' +
      '<div data-countdown="' + key + '" style="font-family:Cairo,Arial,sans-serif;font-size:' + digitSize + ';font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:#fff">--</div>' +
      '<div data-cd-' + key + ' style="margin-top:8px;font-size:' + labelSize + ';font-weight:700;color:#aebadd">' + label + '</div></div>';
  }

  function digitRow(digitSize, digitWidth, labelSize, gap) {
    return '<div dir="ltr" aria-hidden="true" style="display:flex;justify-content:center;align-items:stretch;gap:' + gap + ';margin:0 auto">' +
      unit('hours', 'ساعة', digitSize, digitWidth, labelSize) +
      '<span style="align-self:center;font-size:' + digitSize + ';line-height:1;color:#F3A628;font-weight:900">:</span>' +
      unit('minutes', 'دقيقة', digitSize, digitWidth, labelSize) +
      '<span style="align-self:center;font-size:' + digitSize + ';line-height:1;color:#F3A628;font-weight:900">:</span>' +
      unit('seconds', 'ثانية', digitSize, digitWidth, labelSize) + '</div>';
  }

  // Optional rotating course-name teaser (names only, supplied by the page).
  function subjectBlock(tv) {
    return '<div data-countdown-subjects style="width:100%;max-width:' + (tv ? '980px' : '430px') + ';margin:0 auto">' +
      '<div style="display:flex;align-items:center;justify-content:center;gap:8px;font-size:' + (tv ? 'clamp(15px,1.5vw,26px)' : '12px') + ';font-weight:800;color:#F3A628">' +
        '<span style="display:inline-block;width:' + (tv ? '34px' : '22px') + ';height:2px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628)"></span>' +
        '<span data-cd-subjects-title>مواد اختبارات اليوم</span>' +
        '<span style="display:inline-block;width:' + (tv ? '34px' : '22px') + ';height:2px;border-radius:99px;background:linear-gradient(90deg,#F3A628,transparent)"></span>' +
      '</div>' +
      '<div data-countdown-subject style="margin-top:' + (tv ? '14px' : '10px') + ';height:' + (tv ? '3em' : '3.2em') + ';overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:' + (tv ? 'clamp(24px,2.6vw,46px)' : '19px') + ';line-height:1.5;font-weight:900;color:#fff;transition:opacity .45s ease,transform .45s ease"></div>' +
      '<div data-countdown-subject-count style="margin-top:6px;font-size:' + (tv ? 'clamp(13px,1.2vw,21px)' : '11px') + ';font-weight:700;color:#93a5cf"></div>' +
    '</div>';
  }

  function buildTvCard(subjects) {
    const card = document.createElement('section');
    card.className = 'citl-exam-countdown';
    card.setAttribute('dir', 'rtl');
    card.setAttribute('aria-label', 'العد التنازلي لظهور جدول الاختبارات');
    card.style.cssText = [
      'box-sizing:border-box', 'width:100%', 'height:100%', 'min-height:0',
      'display:flex', 'flex-direction:column', 'justify-content:center', 'align-items:center',
      'gap:clamp(14px,2.6vh,34px)', 'padding:clamp(16px,3vh,40px) clamp(20px,4vw,72px)',
      'text-align:center', 'font-family:Cairo,sans-serif', 'color:#fff',
      'background:radial-gradient(1100px 620px at 82% -10%,rgba(243,166,40,.16),transparent 62%),' +
      'radial-gradient(900px 560px at 8% 112%,rgba(70,110,255,.14),transparent 60%),' +
      'linear-gradient(160deg,#232c63 0%,#171f47 55%,#101735 100%)',
      'border:1px solid rgba(243,166,40,.4)', 'border-radius:36px',
      'box-shadow:0 30px 80px rgba(5,8,28,.5),inset 0 1px 0 rgba(255,255,255,0.08)',
      'overflow:hidden'
    ].join(';');
    card.innerHTML =
      '<div data-cd-academy style="font-size:clamp(20px,2vw,34px);font-weight:800;color:#F3A628;white-space:nowrap">الأكاديمية العربية للعلوم والتكنولوجيا والنقل البحري</div>' +
      '<p data-cd-college style="margin:0;font-size:clamp(16px,1.6vw,27px);font-weight:600;color:#c6d2f2">كلية النقل الدولي واللوجستيات</p>' +
      '<h2 data-cd-title style="margin:0;font-size:clamp(40px,4.6vw,84px);line-height:1.25;font-weight:900;color:#fff;text-shadow:0 6px 28px rgba(0,0,0,.35)">جدول لجان الاختبارات</h2>' +
      '<div style="width:min(88%,760px);height:4px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      digitRow('clamp(64px,7.5vw,132px)', 'clamp(120px,13vw,220px)', 'clamp(16px,1.5vw,26px)', 'clamp(10px,1.4vw,24px)') +
      (subjects && subjects.length ? subjectBlock(true) : '') +
      '<p data-cd-show-at style="margin:0;font-size:clamp(19px,2vw,36px);font-weight:800;color:#fff">سيظهر الجدول الساعة <span style="color:#F3A628">٨:٣٠</span> صباحًا بتوقيت القاهرة</p>' +
      '<p data-cd-auto style="margin:0;font-size:clamp(15px,1.5vw,26px);font-weight:600;color:#9fb0d8">سيظهر الجدول تلقائيًا عند حلول الموعد دون الحاجة لتحديث الصفحة</p>' +
      '<div style="display:flex;align-items:center;gap:clamp(14px,1.8vw,30px);margin-top:clamp(4px,1vh,14px)">' +
        '<div style="background:#fff;border-radius:20px;padding:10px;box-shadow:0 14px 36px rgba(0,0,0,.35);line-height:0">' +
          '<img data-cd-qr src="/tv_display/qr.png" alt="امسح الرمز لفتح صفحة جدول لجان الاختبارات على هاتفك" style="width:clamp(104px,10vw,168px);height:auto;display:block">' +
        '</div>' +
        '<div data-cd-scan-box style="text-align:right">' +
          '<div data-cd-scan style="font-size:clamp(19px,2vw,34px);font-weight:900;color:#fff">امسح الرمز بكاميرا هاتفك</div>' +
          '<div data-cd-scan-sub style="margin-top:4px;font-size:clamp(14px,1.4vw,24px);font-weight:600;color:#c6d2f2">لعرض جدول لجان الاختبارات على هاتفك فور ظهوره</div>' +
        '</div>' +
      '</div>';
    return card;
  }

  function buildMobileCard(subjects) {
    const card = document.createElement('section');
    card.className = 'citl-exam-countdown';
    card.setAttribute('dir', 'rtl');
    card.setAttribute('aria-label', 'العد التنازلي لظهور جدول الاختبارات');
    card.style.cssText = [
      'box-sizing:border-box', 'width:100%', 'height:100%', 'min-height:0',
      'display:flex', 'flex-direction:column', 'justify-content:center', 'align-items:center',
      'gap:16px', 'padding:22px 16px', 'border-radius:28px', 'text-align:center',
      'font-family:Cairo,sans-serif', 'color:#fff',
      'background:radial-gradient(420px 240px at 85% -10%,rgba(243,166,40,.22),transparent 60%),' +
      'linear-gradient(160deg,#232c63 0%,#171f47 60%,#11183a 100%)',
      'border:1px solid rgba(243,166,40,.45)', 'box-shadow:0 18px 45px rgba(13,25,68,.28)',
      'overflow:hidden'
    ].join(';');
    card.innerHTML =
      '<h2 data-cd-title style="margin:0;font-size:25px;line-height:1.4;font-weight:900;color:#fff">جدول لجان الاختبارات</h2>' +
      '<p data-cd-show-at style="margin:0;font-size:13.5px;font-weight:600;color:#c6d2f2">سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة</p>' +
      '<div style="margin:0 auto">' +
        digitRow('clamp(34px,10vw,48px)', 'clamp(72px,21vw,98px)', '12px', '8px') +
      '</div>' +
      (subjects && subjects.length ? '<div style="width:100%">' + subjectBlock(false) + '</div>' : '') +
      '<div style="width:72%;height:3px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      '<p data-cd-auto style="margin:0;font-size:13px;font-weight:700;color:#dbe4ff">سيظهر الجدول تلقائيًا عند حلول الموعد</p>' +
      '<p data-cd-leave-open style="margin:0;font-size:11px;font-weight:600;color:#93a5cf">اترك الصفحة مفتوحة وسيظهر الجدول من تلقاء نفسه</p>';
    return card;
  }

  function show(container, options) {
    if (!container) return;
    options = options || {};
    let state = timerByContainer.get(container);
    if (state && state.card.isConnected && container.contains(state.card)) {
      state.onReady = options.onReady;
      if (Array.isArray(options.subjects)) state.subjects = options.subjects;
      state.tick();
      return;
    }
    clear(container);

    const subjects = Array.isArray(options.subjects) ? options.subjects : [];
    const card = options.variant === 'tv' ? buildTvCard(subjects) : buildMobileCard(subjects);
    const containerStyle = container.style.cssText;
    const main = container.closest && container.closest('main');
    const mainStyle = main ? main.style.cssText : null;
    if (options.variant !== 'tv' && main) {
      main.style.display = 'flex';
      main.style.flexDirection = 'column';
      main.style.paddingTop = '16px';
      main.style.paddingBottom = '16px';
      container.style.display = 'flex';
      container.style.flexDirection = 'column';
      container.style.flex = '1 1 auto';
      container.style.minHeight = '0';
      container.style.paddingBottom = '0';
    }
    container.replaceChildren(card);

    state = { card: card, variant: options.variant === 'tv' ? 'tv' : 'today', langApplied: null, onReady: options.onReady, subjects: subjects, subjectIndex: 0, subjectShownAt: 0, subjectSwapAt: 0, timer: null, onVisibility: null, tick: null, containerStyle: containerStyle, mainStyle: mainStyle };
    function tickSubjects(now) {
      const holder = card.querySelector('[data-countdown-subject]');
      if (!holder || !state.subjects.length) return;
      const count = card.querySelector('[data-countdown-subject-count]');
      const index = state.subjectIndex % state.subjects.length;
      if (!state.subjectShownAt) {
        holder.textContent = state.subjects[index];
        holder.style.opacity = '1';
        holder.style.transform = 'none';
        if (count) count.textContent = countdownStrings[countdownLangNow()].subjectOf(index + 1, state.subjects.length);
        state.subjectShownAt = now;
        return;
      }
      if (state.subjectSwapAt) {
        if (now >= state.subjectSwapAt) {
          const next = state.subjectIndex % state.subjects.length;
          holder.textContent = state.subjects[next];
          if (count) count.textContent = countdownStrings[countdownLangNow()].subjectOf(next + 1, state.subjects.length);
          holder.style.opacity = '1';
          holder.style.transform = 'none';
          state.subjectShownAt = now;
          state.subjectSwapAt = 0;
        }
        return;
      }
      if (now - state.subjectShownAt >= 3200) {
        holder.style.opacity = '0';
        holder.style.transform = 'translateY(8px)';
        state.subjectIndex++;
        state.subjectSwapAt = now + 480;
      }
    }
    state.tick = function () {
      const remaining = secondsRemaining();
      if (remaining <= 0) {
        const callback = state.onReady;
        clear(container);
        if (typeof callback === 'function') callback();
        return;
      }
      const hours = Math.floor(remaining / 3600);
      const minutes = Math.floor(remaining % 3600 / 60);
      const seconds = remaining % 60;
      [['hours', hours], ['minutes', minutes], ['seconds', seconds]].forEach(function (item) {
        const el = card.querySelector('[data-countdown="' + item[0] + '"]');
        if (el) el.textContent = countdownDigits(String(item[1]).padStart(2, '0'));
      });
      if (state.langApplied !== countdownLangNow()) {
        state.langApplied = countdownLangNow();
        applyCountdownStrings(card, state.variant);
        const countNow = card.querySelector('[data-countdown-subject-count]');
        if (countNow && state.subjects.length) countNow.textContent = countdownStrings[state.langApplied].subjectOf((state.subjectIndex % state.subjects.length) + 1, state.subjects.length);
      }
      tickSubjects(Date.now());
    };
    state.onVisibility = function () { if (!document.hidden) state.tick(); };
    timerByContainer.set(container, state);
    activeState = state;
    document.addEventListener('visibilitychange', state.onVisibility);
    state.tick();
    if (timerByContainer.get(container) === state) state.timer = setInterval(state.tick, 250);
  }

  let langTimer = null;
  function setLang(lang) {
    countdownLang = lang === 'en' ? 'en' : 'ar';
    window.__CITL_UI_LANG__ = countdownLang;
    if (activeState && activeState.tick) activeState.tick();
    return countdownLang;
  }
  function startLangToggle() {
    if (langTimer) return;
    langTimer = setInterval(function () {
      setLang(countdownLangNow() === 'en' ? 'ar' : 'en');
    }, langToggleMs);
  }
  function getLang() { return countdownLangNow(); }

  window.CITLExamCountdown = { isWaiting: isWaiting, show: show, clear: clear, setLang: setLang, startLangToggle: startLangToggle, getLang: getLang };
})();
