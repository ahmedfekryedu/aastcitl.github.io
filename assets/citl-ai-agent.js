(function (root) {
  'use strict';

  const V = '20261227-dr-citl-v4';
  const IMG_IDLE_GIF = '/assets/dr-citl-idle.gif?v=' + V;
  const IMG_WORK_GIF = '/assets/dr-citl-working.gif?v=' + V;
  const IMG_IDLE_WEBP = '/assets/dr-citl-idle.webp?v=' + V;
  const IMG_WORK_WEBP = '/assets/dr-citl-working.webp?v=' + V;
  const IMG_LOGO = '/assets/dr-citl-logo.png?v=' + V;
  const SCHEDULE_URL = '/schedules/index.html';
  const STORAGE_KEY = 'citl_dr_citl_history_v1';
  const WELCOME = 'أهلاً بك! أنا **DR. CITL**. اكتب سؤالك بالأسفل لعرض الجداول والنتائج هنا.';
  const QUICK_PROMPTS = [
    'جدول المعامل الآن',
    'الحجوزات اليوم',
    'آخر رسائل الواتساب'
  ];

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

  function appendInline(target, text) {
    String(text || '').split(/(\*\*[^*]+\*\*)/g).forEach(part => {
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        strong.textContent = part.slice(2, -2);
        target.appendChild(strong);
      } else if (part) {
        target.appendChild(document.createTextNode(part));
      }
    });
  }

  function parseTableRow(line) {
    return line.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(c => c.trim());
  }

  function isTableSep(line) {
    return /^\|?[\s:\-|]+\|?$/.test(line.trim()) && line.includes('-');
  }

  function openTableModal(tableEl) {
    const existing = document.querySelector('.citl-dr-modal-backdrop');
    if (existing) existing.remove();

    const backdrop = document.createElement('div');
    backdrop.className = 'citl-dr-modal-backdrop';
    backdrop.dir = 'rtl';

    const modal = document.createElement('div');
    modal.className = 'citl-dr-modal';

    const head = document.createElement('div');
    head.className = 'citl-dr-modal-head';
    head.innerHTML =
      `<strong>عرض الجدول الكامل — DR. CITL</strong>` +
      `<div class="citl-dr-head-actions">` +
        `<a class="citl-dr-head-link" href="${SCHEDULE_URL}">فتح صفحة الجداول ↗</a>` +
        `<button type="button" class="citl-dr-min-btn" data-dr-close aria-label="إغلاق">×</button>` +
      `</div>`;

    const body = document.createElement('div');
    body.className = 'citl-dr-modal-body';
    body.appendChild(tableEl.cloneNode(true));

    modal.appendChild(head);
    modal.appendChild(body);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    const close = () => backdrop.remove();
    head.querySelector('[data-dr-close]').onclick = close;
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) close();
    });
    const onKey = e => {
      if (e.key === 'Escape') {
        close();
        document.removeEventListener('keydown', onKey);
      }
    };
    document.addEventListener('keydown', onKey);
  }

  function renderSafeFormatted(container, rawText) {
    container.textContent = '';
    const lines = String(rawText || '').replace(/\r\n/g, '\n').split('\n');
    let i = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) { i++; continue; }

      if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const headers = parseTableRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && !isTableSep(lines[i])) {
          rows.push(parseTableRow(lines[i]));
          i++;
        }

        const card = document.createElement('div');
        card.className = 'citl-dr-table-card';

        const bar = document.createElement('div');
        bar.className = 'citl-dr-table-bar';
        const title = document.createElement('span');
        title.textContent = `نتائج الجدول (${rows.length})`;
        const actions = document.createElement('div');
        actions.className = 'citl-dr-table-actions';

        const expandBtn = document.createElement('button');
        expandBtn.type = 'button';
        expandBtn.className = 'citl-dr-tbl-btn';
        expandBtn.textContent = 'تكبير الجدول ⤢';

        const pageLink = document.createElement('a');
        pageLink.className = 'citl-dr-tbl-btn';
        pageLink.href = SCHEDULE_URL;
        pageLink.textContent = 'صفحة الجدول ↗';

        actions.appendChild(expandBtn);
        actions.appendChild(pageLink);
        bar.appendChild(title);
        bar.appendChild(actions);

        const wrap = document.createElement('div');
        wrap.className = 'citl-dr-table-wrap';
        const tbl = document.createElement('table');
        tbl.className = 'citl-dr-table';
        const thead = document.createElement('thead');
        const htr = document.createElement('tr');
        headers.forEach(h => {
          const th = document.createElement('th');
          appendInline(th, h);
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);

        const tbody = document.createElement('tbody');
        rows.forEach(r => {
          const tr = document.createElement('tr');
          headers.forEach((_, idx) => {
            const td = document.createElement('td');
            appendInline(td, r[idx] || '');
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);

        expandBtn.onclick = () => openTableModal(tbl);

        card.appendChild(bar);
        card.appendChild(wrap);
        container.appendChild(card);
        continue;
      }

      const bulletMatch = trimmed.match(/^(?:[-•▪*])\s+(.+)$/);
      if (bulletMatch) {
        const ul = document.createElement('ul');
        while (i < lines.length) {
          const bm = lines[i].trim().match(/^(?:[-•▪*])\s+(.+)$/);
          if (!bm) break;
          const li = document.createElement('li');
          appendInline(li, bm[1]);
          ul.appendChild(li);
          i++;
        }
        container.appendChild(ul);
        continue;
      }

      const p = document.createElement('p');
      appendInline(p, trimmed);
      container.appendChild(p);
      i++;
    }
  }

  function applyImgWithFallback(imgEl, gifUrl, webpUrl) {
    imgEl.src = gifUrl;
    imgEl.onerror = function () {
      imgEl.onerror = null;
      imgEl.src = webpUrl;
    };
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
    wrap.setAttribute('aria-label', 'المساعد الذكي DR. CITL');

    const chipsHtml = QUICK_PROMPTS.map(
      q => `<button type="button" class="citl-dr-chip" data-dr-chip="${q}">${q}</button>`
    ).join('');

    wrap.innerHTML =
      `<div class="citl-dr-box" data-dr-box>` +
        `<div class="citl-dr-box-head">` +
          `<div class="citl-dr-head-id">` +
            `<button type="button" class="citl-dr-stage citl-dr-stage--docked" data-dr-stage-docked title="تصغير DR. CITL" aria-label="DR. CITL">` +
              `<img class="citl-dr-frame citl-dr-frame--idle" data-dr-img-idle alt="DR. CITL" draggable="false">` +
              `<img class="citl-dr-frame citl-dr-frame--working" data-dr-img-work alt="DR. CITL يبحث الآن" draggable="false">` +
            `</button>` +
            `<div class="citl-dr-head-title">` +
              `<div class="citl-dr-head-brand">` +
                `<strong>DR. CITL</strong>` +
                `<img class="citl-dr-head-logo" src="${IMG_LOGO}" alt="CITL">` +
              `</div>` +
              `<span data-dr-state>المساعد الذكي للنظام</span>` +
            `</div>` +
          `</div>` +
          `<div class="citl-dr-head-actions">` +
            `<button type="button" class="citl-dr-min-btn" data-dr-min title="تصغير" aria-label="تصغير">—</button>` +
          `</div>` +
        `</div>` +
        `<div class="citl-dr-reply" data-dr-reply role="status" aria-live="polite"></div>` +
        `<div class="citl-dr-searching" data-dr-searching>` +
          `<span class="citl-dr-dots" aria-hidden="true"><i></i><i></i><i></i></span>` +
          `<span>جاري البحث في البيانات الحية…</span>` +
        `</div>` +
        `<div class="citl-dr-chips" data-dr-chips>${chipsHtml}</div>` +
        `<form class="citl-dr-form" data-dr-form>` +
          `<textarea class="citl-dr-input" data-dr-input rows="1" placeholder="اكتب سؤالك هنا…" aria-label="اكتب أمرك أو سؤالك"></textarea>` +
          `<button type="submit" class="citl-dr-send" data-dr-send>إرسال</button>` +
        `</form>` +
      `</div>` +
      `<div class="citl-dr-launcher">` +
        `<button type="button" class="citl-dr-stage" data-dr-stage title="اضغط لفتح DR. CITL" aria-label="DR. CITL">` +
          `<img class="citl-dr-frame citl-dr-frame--idle" data-dr-img-idle-min alt="DR. CITL" draggable="false">` +
          `<img class="citl-dr-frame citl-dr-frame--working" data-dr-img-work-min alt="DR. CITL يبحث الآن" draggable="false">` +
        `</button>` +
        `<span class="citl-dr-name-pill" data-dr-pill>DR. CITL</span>` +
      `</div>`;

    document.body.appendChild(wrap);

    applyImgWithFallback(wrap.querySelector('[data-dr-img-idle]'), IMG_IDLE_GIF, IMG_IDLE_WEBP);
    applyImgWithFallback(wrap.querySelector('[data-dr-img-work]'), IMG_WORK_GIF, IMG_WORK_WEBP);
    applyImgWithFallback(wrap.querySelector('[data-dr-img-idle-min]'), IMG_IDLE_GIF, IMG_IDLE_WEBP);
    applyImgWithFallback(wrap.querySelector('[data-dr-img-work-min]'), IMG_WORK_GIF, IMG_WORK_WEBP);

    const stageDocked = wrap.querySelector('[data-dr-stage-docked]');
    const stageMin = wrap.querySelector('[data-dr-stage]');
    const pill = wrap.querySelector('[data-dr-pill]');
    const stateLabel = wrap.querySelector('[data-dr-state]');
    const replyEl = wrap.querySelector('[data-dr-reply]');
    const formEl = wrap.querySelector('[data-dr-form]');
    const inputEl = wrap.querySelector('[data-dr-input]');
    const sendBtn = wrap.querySelector('[data-dr-send]');
    const minBtn = wrap.querySelector('[data-dr-min]');

    function pulseStages() {
      [stageDocked, stageMin].forEach(el => {
        if (!el) return;
        el.classList.remove('is-pop');
        void el.offsetWidth;
        el.classList.add('is-pop');
      });
    }

    function openBox() {
      pulseStages();
      wrap.classList.remove('is-minimized');
      setTimeout(() => inputEl.focus(), 80);
    }

    function minimizeBox() {
      pulseStages();
      wrap.classList.add('is-minimized');
    }

    function setWorking(working) {
      busy = working;
      wrap.classList.toggle('is-working', working);
      stateLabel.textContent = working ? 'يكتب ويبحث في البيانات…' : 'المساعد الذكي للنظام';
      sendBtn.disabled = working;
    }

    function showReply(text, isError) {
      replyEl.classList.toggle('is-error', Boolean(isError));
      renderSafeFormatted(replyEl, text);
      replyEl.scrollTop = 0;
    }

    showReply(WELCOME, false);

    stageMin.onclick = openBox;
    pill.onclick = openBox;
    stageDocked.onclick = minimizeBox;
    minBtn.onclick = minimizeBox;

    wrap.querySelectorAll('[data-dr-chip]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (busy) return;
        inputEl.value = btn.getAttribute('data-dr-chip') || '';
        formEl.requestSubmit();
      });
    });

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

      wrap.classList.add('has-messages');
      inputEl.value = '';
      pulseStages();
      setWorking(true);

      try {
        const sessRes = await root.sb.auth?.getSession?.();
        const token = sessRes?.data?.session?.access_token;
        if (!token) {
          showReply('انتهت جلسة تسجيل الدخول. أعد تسجيل الدخول وحاول مرة أخرى.', true);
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
            errText = 'تعذر الوصول لدالة Supabase (citl-ai-agent).';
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
