/* Shared exam-schedule countdown. The display time defaults to 08:30 Africa/Cairo
   and can be changed from the panel (site_settings.tv_display_config.examRevealTime).
   Display only: pages keep hiding the schedule while isWaiting() is true. */
(function () {
  'use strict';

  const DEFAULT_REVEAL = '08:30';
  const DEFAULT_OPENING_SECONDS = 8 * 3600 + 30 * 60;
  let configuredReveal = null;
  function normalizeRevealTime(value) {
    const m = /^(\d{2}):(\d{2})$/.exec(String(value || '').trim());
    if (!m) return null;
    const h = Number(m[1]), mi = Number(m[2]);
    if (!Number.isFinite(h) || !Number.isFinite(mi) || h < 0 || h > 23 || mi < 0 || mi > 59) return null;
    return String(h).padStart(2, '0') + ':' + String(mi).padStart(2, '0');
  }
  function openingSeconds() {
    const t = normalizeRevealTime(configuredReveal);
    if (!t) return DEFAULT_OPENING_SECONDS;
    const parts = t.split(':');
    return Number(parts[0]) * 3600 + Number(parts[1]) * 60;
  }
  function revealTime() {
    return normalizeRevealTime(configuredReveal) || DEFAULT_REVEAL;
  }
  function revealParts() {
    const parts = revealTime().split(':');
    return { h: Number(parts[0]), mi: Number(parts[1]) };
  }
  function revealLabelAr() {
    const p = revealParts();
    const ar = n => String(n).replace(/\d/g, d => '٠١٢٣٤٥٦٧٨٩'[Number(d)]);
    return ar(p.h) + ':' + ar(String(p.mi).padStart(2, '0'));
  }
  // تُستدعى من الصفحات بعد قراءة إعدادات الشاشة: تضبط موعد الكشف (08:30 افتراضيًا).
  function setRevealTime(value) {
    configuredReveal = normalizeRevealTime(value) || DEFAULT_REVEAL;
    return configuredReveal;
  }
  // حدّ الخادم الثابت 08:30: القفل لا يفتح قبلها أبدًا مهما ضبطت اللوحة أبكر.
  const SERVER_FLOOR_SECONDS = DEFAULT_OPENING_SECONDS;
  const timerByContainer = new WeakMap();
  const clock = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit',
    second: '2-digit', hourCycle: 'h23'
  });
  const dayClock = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
  });

  function secondsRemaining(date) {
    const parts = {};
    clock.formatToParts(date || new Date()).forEach(part => { parts[part.type] = part.value; });
    const current = (Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
    return Math.max(0, openingSeconds() - current);
  }

  function isWaiting(date) {
    return secondsRemaining(date) > 0;
  }
  // هل ساعة القاهرة الحالية قبل حدّ الخادم 08:30؟ (للضبط الأبكر من 08:30 من اللوحة)
  function isBeforeServerFloor(date) {
    const parts = {};
    clock.formatToParts(date || new Date()).forEach(part => { parts[part.type] = part.value; });
    const current = (Number(parts.hour) % 24) * 3600 + Number(parts.minute) * 60 + Number(parts.second);
    return current < SERVER_FLOOR_SECONDS;
  }

  // مكوّنات ساعة القاهرة الحائطية (آمنة مع تغيير التوقيت الصيفي).
  function cairoParts(date) {
    const d = date || new Date();
    const timeParts = {};
    clock.formatToParts(d).forEach(part => { timeParts[part.type] = part.value; });
    const dateParts = {};
    dayClock.formatToParts(d).forEach(part => { dateParts[part.type] = part.value; });
    return {
      y: Number(dateParts.year), mo: Number(dateParts.month), d: Number(dateParts.day),
      h: Number(timeParts.hour) % 24, mi: Number(timeParts.minute), s: Number(timeParts.second)
    };
  }

  // الثواني المتبقية حتى موعد الكشف المضبوط بتوقيت القاهرة في تاريخ الهدف (YYYY-MM-DD).
  function secondsUntilTarget(date, targetDateStr) {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(targetDateStr || ''));
    if (!match) return secondsRemaining(date);
    // منتصف الليل: لو تاريخ الهدف بقى هو «اليوم» نفسه، الهدف هو موعد الكشف النهاردة
    // (نفس العدّ الصباحي) — وإلا كان هيتحسب كأنه لبكرة 08:30 فيزيد 24 ساعة.
    const nowDateStr = (() => {
      const p0 = cairoParts(date);
      const pad0 = n => String(n).padStart(2, '0');
      return p0.y + '-' + pad0(p0.mo) + '-' + pad0(p0.d);
    })();
    if (nowDateStr === String(targetDateStr)) return secondsRemaining(date);
    const p = cairoParts(date);
    const nowMs = Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s);
    const rp = revealParts();
    const targetMs = Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]), rp.h, rp.mi, 0);
    return Math.max(0, Math.round((targetMs - nowMs) / 1000));
  }

  // تاريخ الهدف الافتراضي: اليوم قبل موعد الكشف، وإلا غدًا (حالة ما بعد آخر امتحان).
  function targetDateString(date) {
    const d = date || new Date();
    const p = cairoParts(d);
    const base = secondsRemaining(d) > 0
      ? Date.UTC(p.y, p.mo - 1, p.d)
      : Date.UTC(p.y, p.mo - 1, p.d + 1);
    const t = new Date(base);
    const pad = n => String(n).padStart(2, '0');
    return t.getUTCFullYear() + '-' + pad(t.getUTCMonth() + 1) + '-' + pad(t.getUTCDate());
  }

  function isWaitingFor(date, targetDateStr) {
    if (!targetDateStr) return isWaiting(date);
    return secondsUntilTarget(date, targetDateStr) > 0;
  }

  function arDigits(value) {
    return String(value).replace(/\d/g, function (d) { return '٠١٢٣٤٥٦٧٨٩'[Number(d)]; });
  }

  function clear(container) {
    const state = container && timerByContainer.get(container);
    if (!state) return;
    clearInterval(state.timer);
    document.removeEventListener('visibilitychange', state.onVisibility);
    timerByContainer.delete(container);
    if (state.containerStyle !== null && state.containerStyle !== undefined) container.style.cssText = state.containerStyle;
    const main = container.closest && container.closest('main');
    if (main && state.mainStyle !== null && state.mainStyle !== undefined) main.style.cssText = state.mainStyle;
  }

  function unit(key, label, digitSize, digitWidth, labelSize) {
    return '<div style="box-sizing:border-box;min-width:' + digitWidth + ';padding:14px 6px 12px;border-radius:20px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)">' +
      '<div data-countdown="' + key + '" style="font-family:Cairo,Arial,sans-serif;font-size:' + digitSize + ';font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:#fff">--</div>' +
      '<div style="margin-top:8px;font-size:' + labelSize + ';font-weight:700;color:#aebadd">' + label + '</div></div>';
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
  function subjectBlock(tv, label) {
    return '<div data-countdown-subjects style="width:100%;max-width:' + (tv ? '980px' : '430px') + ';margin:0 auto">' +
      '<div style="display:flex;align-items:center;justify-content:center;gap:8px;font-size:' + (tv ? 'clamp(15px,1.5vw,26px)' : '12px') + ';font-weight:800;color:#F3A628">' +
        '<span style="display:inline-block;width:' + (tv ? '34px' : '22px') + ';height:2px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628)"></span>' +
        '<span data-countdown-label>' + (label || 'مواد اختبارات اليوم') + '</span>' +
        '<span style="display:inline-block;width:' + (tv ? '34px' : '22px') + ';height:2px;border-radius:99px;background:linear-gradient(90deg,#F3A628,transparent)"></span>' +
      '</div>' +
      '<div data-countdown-subject style="margin-top:' + (tv ? '14px' : '10px') + ';height:' + (tv ? '3em' : '3.2em') + ';overflow:hidden;display:flex;align-items:center;justify-content:center;font-size:' + (tv ? 'clamp(24px,2.6vw,46px)' : '19px') + ';line-height:1.5;font-weight:900;color:#fff;transition:opacity .45s ease,transform .45s ease"></div>' +
      '<div data-countdown-subject-count style="margin-top:6px;font-size:' + (tv ? 'clamp(13px,1.2vw,21px)' : '11px') + ';font-weight:700;color:#93a5cf"></div>' +
    '</div>';
  }

  function buildTvCard(subjects, subjectLabel) {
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
      '<div style="font-size:clamp(20px,2vw,34px);font-weight:800;color:#F3A628;white-space:nowrap">الأكاديمية العربية للعلوم والتكنولوجيا والنقل البحري</div>' +
      '<p style="margin:0;font-size:clamp(16px,1.6vw,27px);font-weight:600;color:#c6d2f2">كلية النقل الدولي واللوجستيات</p>' +
      '<h2 style="margin:0;font-size:clamp(40px,4.6vw,84px);line-height:1.25;font-weight:900;color:#fff;text-shadow:0 6px 28px rgba(0,0,0,.35)">جدول لجان الاختبارات</h2>' +
      '<div style="width:min(88%,760px);height:4px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      digitRow('clamp(64px,7.5vw,132px)', 'clamp(120px,13vw,220px)', 'clamp(16px,1.5vw,26px)', 'clamp(10px,1.4vw,24px)') +
      (subjects && subjects.length ? subjectBlock(true, subjectLabel) : '') +
      '<p style="margin:0;font-size:clamp(19px,2vw,36px);font-weight:800;color:#fff">سيظهر الجدول الساعة <span data-countdown-reveal style="color:#F3A628">' + revealLabelAr() + '</span> صباحًا بتوقيت القاهرة</p>' +
      '<p style="margin:0;font-size:clamp(15px,1.5vw,26px);font-weight:600;color:#9fb0d8">سيظهر الجدول تلقائيًا عند حلول الموعد دون الحاجة لتحديث الصفحة</p>' +
      '<div style="display:flex;align-items:center;gap:clamp(14px,1.8vw,30px);margin-top:clamp(4px,1vh,14px)">' +
        '<div style="background:#fff;border-radius:20px;padding:10px;box-shadow:0 14px 36px rgba(0,0,0,.35);line-height:0">' +
          '<img src="/tv_display/qr.png" alt="امسح الرمز لفتح صفحة جدول لجان الاختبارات على هاتفك" style="width:clamp(104px,10vw,168px);height:auto;display:block">' +
        '</div>' +
        '<div style="text-align:right">' +
          '<div style="font-size:clamp(19px,2vw,34px);font-weight:900;color:#fff">امسح الرمز بكاميرا هاتفك</div>' +
          '<div style="margin-top:4px;font-size:clamp(14px,1.4vw,24px);font-weight:600;color:#c6d2f2">لعرض جدول لجان الاختبارات على هاتفك فور ظهوره</div>' +
        '</div>' +
      '</div>';
    return card;
  }

  function buildMobileCard(subjects, subjectLabel) {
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
      '<h2 style="margin:0;font-size:25px;line-height:1.4;font-weight:900;color:#fff">جدول لجان الاختبارات</h2>' +
      '<p style="margin:0;font-size:13.5px;font-weight:600;color:#c6d2f2">سيظهر الجدول الساعة <span data-countdown-reveal style="color:#F3A628;font-weight:800">' + revealLabelAr() + '</span> صباحًا بتوقيت القاهرة</p>' +
      '<div style="margin:0 auto">' +
        digitRow('clamp(34px,10vw,48px)', 'clamp(72px,21vw,98px)', '12px', '8px') +
      '</div>' +
      (subjects && subjects.length ? '<div style="width:100%">' + subjectBlock(false, subjectLabel) + '</div>' : '') +
      '<div style="width:72%;height:3px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      '<p style="margin:0;font-size:13px;font-weight:700;color:#dbe4ff">سيظهر الجدول تلقائيًا عند حلول الموعد</p>' +
      '<p style="margin:0;font-size:11px;font-weight:600;color:#93a5cf">اترك الصفحة مفتوحة وسيظهر الجدول من تلقاء نفسه</p>';
    return card;
  }

  function show(container, options) {
    if (!container) return;
    options = options || {};
    let state = timerByContainer.get(container);
    if (state && state.card.isConnected && container.contains(state.card)) {
      state.onReady = options.onReady;
      if (Array.isArray(options.subjects)) state.subjects = options.subjects;
      // منتصف الليل: لو الهدف المخزّن بقى هو «اليوم» نفسه، ما نبدّلوش لهدف جديد
      // (الصفحة ممكن تعيد الحساب من التاريخ الجديد وتخليه «بكرة» فالعدّ يزيد 24 ساعة).
      const storedIsTodayNow = (() => {
        if (!state.targetDate) return false;
        const p1 = cairoParts(new Date());
        const pad1 = n => String(n).padStart(2, '0');
        return state.targetDate === p1.y + '-' + pad1(p1.mo) + '-' + pad1(p1.d);
      })();
      if (options.targetDate && !storedIsTodayNow) state.targetDate = options.targetDate;
      if (typeof options.subjectLabel === 'string' && options.subjectLabel) state.subjectLabel = options.subjectLabel;
      state.tick();
      return;
    }
    clear(container);

    const subjects = Array.isArray(options.subjects) ? options.subjects : [];
    const subjectLabel = typeof options.subjectLabel === 'string' && options.subjectLabel ? options.subjectLabel : null;
    const card = options.variant === 'tv' ? buildTvCard(subjects, subjectLabel) : buildMobileCard(subjects, subjectLabel);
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

    state = { card: card, onReady: options.onReady, subjects: subjects, targetDate: options.targetDate || null, subjectLabel: subjectLabel, subjectIndex: 0, subjectShownAt: 0, subjectSwapAt: 0, timer: null, onVisibility: null, tick: null, containerStyle: containerStyle, mainStyle: mainStyle };
    function tickSubjects(now) {
      const holder = card.querySelector('[data-countdown-subject]');
      if (!holder || !state.subjects.length) return;
      const count = card.querySelector('[data-countdown-subject-count]');
      const index = state.subjectIndex % state.subjects.length;
      if (!state.subjectShownAt) {
        holder.textContent = state.subjects[index];
        holder.style.opacity = '1';
        holder.style.transform = 'none';
        if (count) count.textContent = 'مادة ' + arDigits(index + 1) + ' من ' + arDigits(state.subjects.length);
        state.subjectShownAt = now;
        return;
      }
      if (state.subjectSwapAt) {
        if (now >= state.subjectSwapAt) {
          const next = state.subjectIndex % state.subjects.length;
          holder.textContent = state.subjects[next];
          if (count) count.textContent = 'مادة ' + arDigits(next + 1) + ' من ' + arDigits(state.subjects.length);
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
      // منتصف الليل: «الغد» يصبح «اليوم» لحظيًا في العنوان بدون إعادة بناء الكارت
      // وبدون أي قفزة في العدّ (الهدف نفسه لم يتغير).
      if (state.targetDate && state.subjectLabel === 'مواد اختبارات الغد') {
        const p = cairoParts(new Date());
        const pad = n => String(n).padStart(2, '0');
        const todayStrNow = p.y + '-' + pad(p.mo) + '-' + pad(p.d);
        if (todayStrNow === state.targetDate) {
          state.subjectLabel = 'مواد اختبارات اليوم';
          const labelEl = card.querySelector('[data-countdown-subjects] [data-countdown-label]');
          if (labelEl) labelEl.textContent = 'مواد اختبارات اليوم';
        }
      }
      // تحديث نص موعد الكشف في الكارت لو اتغيّر من اللوحة أثناء العرض
      const revealEl = card.querySelector('[data-countdown-reveal]');
      if (revealEl) {
        const txt = revealLabelAr();
        if (revealEl.textContent !== txt) revealEl.textContent = txt;
      }
      const remaining = state.targetDate ? secondsUntilTarget(new Date(), state.targetDate) : secondsRemaining();
      if (remaining <= 0) {
        // ضبط اللوحة أبكر من حدّ الخادم 08:30: العدّ المحلي خلّص لكن قفل
        // الخادم لسه مقفول — نثبّت الأرقام على 00:00:00 وننتظر فتح الخادم
        // فعليًا بدون استدعاء onReady (يمنع حلقة إعادة بناء الكارت والـ refetch).
        if (isBeforeServerFloor(new Date())) {
          [['hours', 0], ['minutes', 0], ['seconds', 0]].forEach(function (item) {
            const el = card.querySelector('[data-countdown="' + item[0] + '"]');
            if (el) el.textContent = arDigits('00');
          });
          tickSubjects(Date.now());
          return;
        }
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
        if (el) el.textContent = arDigits(String(item[1]).padStart(2, '0'));
      });
      tickSubjects(Date.now());
    };
    state.onVisibility = function () { if (!document.hidden) state.tick(); };
    timerByContainer.set(container, state);
    document.addEventListener('visibilitychange', state.onVisibility);
    state.tick();
    if (timerByContainer.get(container) === state) state.timer = setInterval(state.tick, 250);
  }

  window.CITLExamCountdown = { isWaiting: isWaiting, isWaitingFor: isWaitingFor, secondsUntilTarget: secondsUntilTarget, targetDateString: targetDateString, cairoParts: cairoParts, show: show, clear: clear, setRevealTime: setRevealTime, revealTime: revealTime, normalizeRevealTime: normalizeRevealTime, isBeforeServerFloor: isBeforeServerFloor };
})();
