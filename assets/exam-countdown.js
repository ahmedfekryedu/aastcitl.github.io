/* Shared exam-schedule countdown. The display time is 08:30 Africa/Cairo. */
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

    const tv = options.variant === 'tv';
    const card = document.createElement('section');
    card.className = 'citl-exam-countdown';
    card.setAttribute('dir', 'rtl');
    card.setAttribute('aria-label', 'العد التنازلي لظهور جدول الامتحانات');
    card.style.cssText = [
      'box-sizing:border-box', 'margin:auto', 'width:100%',
      tv ? 'max-width:1100px' : 'max-width:430px',
      tv ? 'padding:clamp(24px,4vh,52px) 20px' : 'padding:30px 16px',
      'border-radius:28px', 'text-align:center', 'font-family:Cairo,sans-serif',
      'color:#fff', 'background:linear-gradient(135deg,#202b63,#10183c)',
      'border:1px solid rgba(243,166,40,.35)', 'box-shadow:0 18px 55px rgba(13,25,68,.22)'
    ].join(';');
    const titleSize = tv ? 'clamp(25px,3.3vw,52px)' : '22px';
    const digitSize = tv ? 'clamp(42px,7vw,88px)' : 'clamp(30px,9vw,44px)';
    const digitWidth = tv ? 'clamp(90px,12vw,150px)' : 'clamp(64px,22vw,92px)';
    const labelSize = tv ? '20px' : '12px';
    function unit(key, label) {
      return '<div style="box-sizing:border-box;min-width:' + digitWidth + ';padding:12px 7px;border-radius:18px;background:rgba(255,255,255,.09);border:1px solid rgba(255,255,255,.16)">' +
        '<div data-countdown="' + key + '" style="font-family:Arial,sans-serif;font-size:' + digitSize + ';font-weight:800;line-height:1.05;font-variant-numeric:tabular-nums;color:#fff">--</div>' +
        '<div style="margin-top:8px;font-size:' + labelSize + ';font-weight:700;color:#d8e1ff">' + label + '</div></div>';
    }
    card.innerHTML = '<div style="font-size:' + (tv ? '19px' : '13px') + ';font-weight:800;letter-spacing:.04em;color:#f8c35c">جدول اللجان الرسمي</div>' +
      '<h2 style="font-size:' + titleSize + ';line-height:1.4;margin:10px 0 8px;font-weight:900;color:#fff">جدول لجان امتحانات اليوم</h2>' +
      '<p style="font-size:' + (tv ? '22px' : '14px') + ';margin:0;color:#e0e8ff;font-weight:700">سيظهر الجدول الساعة ٨:٣٠ صباحًا بتوقيت القاهرة</p>' +
      '<div dir="ltr" aria-hidden="true" style="display:flex;justify-content:center;align-items:center;gap:' + (tv ? '15px' : '6px') + ';margin:24px auto">' +
      unit('hours', 'ساعة') + '<span style="font-size:26px;color:#f8c35c;font-weight:900">:</span>' +
      unit('minutes', 'دقيقة') + '<span style="font-size:26px;color:#f8c35c;font-weight:900">:</span>' + unit('seconds', 'ثانية') + '</div>' +
      '<p style="font-size:' + (tv ? '19px' : '12px') + ';color:#d8e1ff;font-weight:700;margin:0">سيظهر الجدول تلقائيًا عند حلول الموعد</p>';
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
        card.querySelector('[data-countdown="' + item[0] + '"]').textContent = String(item[1]).padStart(2, '0');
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
