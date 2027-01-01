/* Shared exam-schedule countdown. The display time is 08:30 Africa/Cairo.
   Display only: pages keep hiding the schedule while isWaiting() is true. */
(function () {
  'use strict';

  const openingSeconds = 8 * 3600 + 30 * 60;
  const timerByContainer = new WeakMap();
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

  function clear(container) {
    const state = container && timerByContainer.get(container);
    if (!state) return;
    clearInterval(state.timer);
    document.removeEventListener('visibilitychange', state.onVisibility);
    timerByContainer.delete(container);
  }

  function unit(key, label, digitSize, digitWidth, labelSize) {
    return '<div style="box-sizing:border-box;min-width:' + digitWidth + ';padding:14px 6px 12px;border-radius:20px;background:rgba(255,255,255,.07);border:1px solid rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.08)">' +
      '<div data-countdown="' + key + '" style="font-family:Arial,sans-serif;font-size:' + digitSize + ';font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:#fff">--</div>' +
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

  function buildTvCard() {
    const card = document.createElement('section');
    card.className = 'citl-exam-countdown';
    card.setAttribute('dir', 'rtl');
    card.setAttribute('aria-label', 'العد التنازلي لظهور جدول الامتحانات');
    card.style.cssText = [
      'box-sizing:border-box', 'width:100%', 'height:100%', 'min-height:0',
      'display:flex', 'flex-direction:column', 'justify-content:center', 'align-items:center',
      'gap:clamp(14px,2.6vh,34px)', 'padding:clamp(16px,3vh,40px) clamp(20px,4vw,72px)',
      'text-align:center', 'font-family:Cairo,sans-serif', 'color:#fff',
      'background:radial-gradient(1100px 620px at 82% -10%,rgba(243,166,40,.16),transparent 62%),' +
      'radial-gradient(900px 560px at 8% 112%,rgba(70,110,255,.14),transparent 60%),' +
      'linear-gradient(160deg,#232c63 0%,#171f47 55%,#101735 100%)',
      'border:1px solid rgba(243,166,40,.4)', 'border-radius:36px',
      'box-shadow:0 30px 80px rgba(5,8,28,.5),inset 0 1px 0 rgba(255,255,255,.08)',
      'overflow:hidden'
    ].join(';');
    card.innerHTML =
      '<div style="font-size:clamp(15px,1.5vw,24px);font-weight:800;letter-spacing:.14em;color:#F3A628">الأكاديمية العربية للعلوم والتكنولوجيا والنقل البحري</div>' +
      '<h2 style="margin:0;font-size:clamp(40px,4.6vw,84px);line-height:1.25;font-weight:900;color:#fff;text-shadow:0 6px 28px rgba(0,0,0,.35)">جدول لجان الامتحانات</h2>' +
      '<p style="margin:0;font-size:clamp(18px,1.9vw,34px);font-weight:700;color:#c6d2f2">كلية النقل الدولي واللوجستيات</p>' +
      '<div style="width:min(88%,760px);height:4px;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      digitRow('clamp(64px,7.5vw,132px)', 'clamp(120px,13vw,220px)', 'clamp(16px,1.5vw,26px)', 'clamp(10px,1.4vw,24px)') +
      '<p style="margin:0;font-size:clamp(19px,2vw,36px);font-weight:800;color:#fff">سيظهر الجدول الساعة <span style="color:#F3A628">٨:٣٠</span> صباحًا بتوقيت القاهرة</p>' +
      '<p style="margin:0;font-size:clamp(15px,1.5vw,26px);font-weight:600;color:#9fb0d8">سيظهر الجدول تلقائيًا عند حلول الموعد دون الحاجة لتحديث الصفحة</p>' +
      '<div style="display:flex;align-items:center;gap:clamp(14px,1.8vw,30px);margin-top:clamp(4px,1vh,14px)">' +
        '<div style="background:#fff;border-radius:20px;padding:10px;box-shadow:0 14px 36px rgba(0,0,0,.35);line-height:0">' +
          '<img src="/tv_display/qr.png" alt="امسح الرمز لفتح صفحة جدول لجان الامتحانات على هاتفك" style="width:clamp(104px,10vw,168px);height:auto;display:block">' +
        '</div>' +
        '<div style="text-align:right">' +
          '<div style="font-size:clamp(19px,2vw,34px);font-weight:900;color:#fff">امسح الرمز بكاميرا هاتفك</div>' +
          '<div style="margin-top:4px;font-size:clamp(14px,1.4vw,24px);font-weight:600;color:#c6d2f2">لعرض جدول لجان الامتحانات على هاتفك فور ظهوره</div>' +
        '</div>' +
      '</div>';
    return card;
  }

  function buildMobileCard() {
    const card = document.createElement('section');
    card.className = 'citl-exam-countdown';
    card.setAttribute('dir', 'rtl');
    card.setAttribute('aria-label', 'العد التنازلي لظهور جدول الامتحانات');
    card.style.cssText = [
      'box-sizing:border-box', 'width:100%', 'max-width:430px', 'margin:8px auto 0',
      'padding:26px 16px 22px', 'border-radius:28px', 'text-align:center',
      'font-family:Cairo,sans-serif', 'color:#fff',
      'background:radial-gradient(420px 240px at 85% -10%,rgba(243,166,40,.22),transparent 60%),' +
      'linear-gradient(160deg,#232c63 0%,#171f47 60%,#11183a 100%)',
      'border:1px solid rgba(243,166,40,.45)', 'box-shadow:0 18px 45px rgba(13,25,68,.28)',
      'overflow:hidden'
    ].join(';');
    card.innerHTML =
      '<div style="font-size:11px;font-weight:800;letter-spacing:.1em;color:#F3A628">جدول اللجان الرسمي</div>' +
      '<h2 style="margin:8px 0 6px;font-size:23px;line-height:1.4;font-weight:900;color:#fff">جدول لجان الامتحانات</h2>' +
      '<p style="margin:0;font-size:13px;font-weight:600;color:#c6d2f2">سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة</p>' +
      '<div style="margin:18px auto 0">' +
        digitRow('clamp(34px,10vw,48px)', 'clamp(72px,21vw,98px)', '12px', '8px') +
      '</div>' +
      '<div style="width:72%;height:3px;margin:20px auto 0;border-radius:99px;background:linear-gradient(90deg,transparent,#F3A628,#ffe08a,#F3A628,transparent)"></div>' +
      '<p style="margin:14px 0 0;font-size:12.5px;font-weight:700;color:#dbe4ff">سيظهر الجدول تلقائيًا عند حلول الموعد</p>' +
      '<p style="margin:5px 0 0;font-size:11px;font-weight:600;color:#93a5cf">اترك الصفحة مفتوحة وسيظهر الجدول من تلقاء نفسه</p>';
    return card;
  }

  function show(container, options) {
    if (!container) return;
    options = options || {};
    let state = timerByContainer.get(container);
    if (state && state.card.isConnected && container.contains(state.card)) {
      state.onReady = options.onReady;
      state.tick();
      return;
    }
    clear(container);

    const card = options.variant === 'tv' ? buildTvCard() : buildMobileCard();
    container.replaceChildren(card);

    state = { card: card, onReady: options.onReady, timer: null, onVisibility: null, tick: null };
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
        if (el) el.textContent = String(item[1]).padStart(2, '0');
      });
    };
    state.onVisibility = function () { if (!document.hidden) state.tick(); };
    timerByContainer.set(container, state);
    document.addEventListener('visibilitychange', state.onVisibility);
    state.tick();
    if (timerByContainer.get(container) === state) state.timer = setInterval(state.tick, 250);
  }

  window.CITLExamCountdown = { isWaiting: isWaiting, show: show, clear: clear };
})();
