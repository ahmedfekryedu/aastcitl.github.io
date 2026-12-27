(function (root) {
  'use strict';

  const V = '20261227-dr-citl-auth1';
  const IMG_IDLE = '/assets/dr-citl-idle.webp?v=' + V;
  const IMG_WORK = '/assets/dr-citl-working.webp?v=' + V;
  const IMG_LOGO = '/assets/dr-citl-logo.png?v=' + V;
  const STORAGE_KEY = 'citl_dr_citl_history_v1';
  const WELCOME = 'مرحبًا! أنا Dr. CITL.\nاكتب سؤالك بالأسفل وسأبحث لك فورًا في بيانات النظام الحية.';

  function isDesktop() {
    return root.innerWidth >= 1024;
  }

  function loadHistory() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(-10) : [];
    } catch {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-10)));
    } catch {}
  }

  function renderSafeFormatted(container, rawText) {
    container.textContent = '';
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    let listEl = null;

    function appendBold(target, text) {
      text.split(/(\*\*[^*]+\*\*)/g).forEach(part => {
        if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
          const strong = document.createElement('strong');
          strong.textContent = part.slice(2, -2);
          target.appendChild(strong);
        } else if (part) {
          target.appendChild(document.createTextNode(part));
        }
      });
    }

    lines.forEach((line, idx) => {
      const trimmed = line.trim();
      const bullet = trimmed.match(/^(?:[-•▪*])\s+(.+)$/);
      if (bullet) {
        if (!listEl) {
          listEl = document.createElement('ul');
          container.appendChild(listEl);
        }
        const li = document.createElement('li');
        appendBold(li, bullet[1]);
        listEl.appendChild(li);
      } else {
        listEl = null;
        if (trimmed) appendBold(container, line);
        if (idx < lines.length - 1 && trimmed) {
          container.appendChild(document.createElement('br'));
        }
      }
    });
  }

  function mount() {
    if (!isDesktop()) return;
    if (document.getElementById('citl-dr-root')) return;

    const history = loadHistory();
    let busy = false;

    const wrap = document.createElement('aside');
    wrap.id = 'citl-dr-root';
    wrap.className = 'citl-dr-root';
    wrap.dir = 'rtl';
    wrap.setAttribute('aria-label', 'المساعد الذكي Dr. CITL');

    wrap.innerHTML =
      `<div class="citl-dr-stage" data-dr-stage title="اضغط لإظهار أو إخفاء مربع الأوامر">` +
        `<img class="citl-dr-frame citl-dr-frame--idle" src="${IMG_IDLE}" alt="Dr. CITL — جاهز للاستفسار" draggable="false">` +
        `<img class="citl-dr-frame citl-dr-frame--working" src="${IMG_WORK}" alt="Dr. CITL — جاري البحث" draggable="false">` +
        `<span class="citl-dr-blink-glint" aria-hidden="true"></span>` +
        `<span class="citl-dr-badge"><img src="${IMG_LOGO}" alt="CITL">Dr. CITL</span>` +
        `<span class="citl-dr-state-pill" data-dr-state><i class="citl-dr-state-dot" aria-hidden="true"></i><span>جاهز</span></span>` +
      `</div>` +
      `<div class="citl-dr-box" data-dr-box>` +
        `<div class="citl-dr-box-head">` +
          `<strong>Dr. CITL — اسأل النظام</strong>` +
          `<button type="button" class="citl-dr-min-btn" data-dr-min title="تصغير" aria-label="تصغير">—</button>` +
        `</div>` +
        `<div class="citl-dr-reply" data-dr-reply role="status" aria-live="polite"></div>` +
        `<div class="citl-dr-searching" data-dr-searching>` +
          `<span class="citl-dr-dots" aria-hidden="true"><i></i><i></i><i></i></span>` +
          `<span>جاري البحث في البيانات…</span>` +
        `</div>` +
        `<form class="citl-dr-form" data-dr-form>` +
          `<textarea class="citl-dr-input" data-dr-input rows="1" placeholder="اكتب سؤالك هنا…" aria-label="اكتب أمرك أو سؤالك"></textarea>` +
          `<button type="submit" class="citl-dr-send" data-dr-send>إرسال</button>` +
        `</form>` +
      `</div>`;

    document.body.appendChild(wrap);

    const stage = wrap.querySelector('[data-dr-stage]');
    const stateLabel = wrap.querySelector('[data-dr-state] span');
    const replyEl = wrap.querySelector('[data-dr-reply]');
    const formEl = wrap.querySelector('[data-dr-form]');
    const inputEl = wrap.querySelector('[data-dr-input]');
    const sendBtn = wrap.querySelector('[data-dr-send]');
    const minBtn = wrap.querySelector('[data-dr-min]');

    function setWorking(working) {
      busy = working;
      wrap.classList.toggle('is-working', working);
      stateLabel.textContent = working ? 'يكتب ويبحث…' : 'جاهز';
      sendBtn.disabled = working;
    }

    function showReply(text, isError) {
      replyEl.classList.toggle('is-error', Boolean(isError));
      renderSafeFormatted(replyEl, text);
      replyEl.scrollTop = 0;
    }

    showReply(WELCOME, false);

    stage.onclick = () => {
      wrap.classList.toggle('is-minimized');
      if (!wrap.classList.contains('is-minimized')) {
        setTimeout(() => inputEl.focus(), 60);
      }
    };

    minBtn.onclick = () => {
      wrap.classList.add('is-minimized');
    };

    inputEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        formEl.requestSubmit();
      }
    });

    formEl.addEventListener('submit', async e => {
      e.preventDefault();
      const text = String(inputEl.value || '').trim();
      if (!text || busy) return;

      if (!root.sb?.functions?.invoke) {
        showReply('تعذر الاتصال بخادم النظام في هذه الصفحة. تأكد من تسجيل الدخول.', true);
        return;
      }

      inputEl.value = '';
      setWorking(true);

      try {
        const sessRes = await root.sb.auth?.getSession?.();
        const token = sessRes?.data?.session?.access_token;
        if (!token) {
          showReply('انتهت جلسة تسجيل الدخول أو لم يتم العثور عليها. أعد تسجيل الدخول وحاول مرة أخرى.', true);
          return;
        }
        const res = await root.sb.functions.invoke('citl-ai-agent', {
          body: {
            message: text,
            history: history.slice(-8)
          },
          headers: {
            Authorization: 'Bearer ' + token
          }
        });

        if (res.error || res.data?.error) {
          let errText = res.data?.error || res.error?.message || 'حدث خطأ أثناء تنفيذ الطلب.';
          if (/not found|404|Failed to send a request/i.test(errText)) {
            errText = 'واجهة Dr. CITL جاهزة، ودالة Supabase (citl-ai-agent) لم تُفعّل بعد. راجع SETUP_AI_AGENT_AR.md.';
          }
          showReply(errText, true);
        } else {
          const reply = res.data?.reply || 'لم أتمكن من تجهيز رد الآن.';
          showReply(reply, false);
          history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
          saveHistory(history);
        }
      } catch {
        showReply('تعذر الوصول للخدمة حاليًا. حاول مرة أخرى بعد قليل.', true);
      } finally {
        setWorking(false);
        inputEl.focus();
      }
    });
  }

  function boot() {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', mount, { once: true });
    } else {
      mount();
    }
    root.addEventListener('resize', () => {
      if (isDesktop()) mount();
    });
  }

  root.DrCITL = Object.freeze({ mount });
  boot();
})(window);
