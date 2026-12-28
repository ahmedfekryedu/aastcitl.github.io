(function (root) {
  'use strict';

  const V = '20261228-dr-citl-v16';
  const IMG_IDLE_GIF = '/assets/dr-citl-idle.gif?v=' + V;
  const IMG_WORK_GIF = '/assets/dr-citl-working.gif?v=' + V;
  const IMG_IDLE_WEBP = '/assets/dr-citl-idle.webp?v=' + V;
  const IMG_WORK_WEBP = '/assets/dr-citl-working.webp?v=' + V;
  const IMG_LOGO = '/assets/dr-citl-logo.png?v=' + V;
  const SCHEDULE_URL = '/schedules/index.html';
  const STORAGE_KEY = 'citl_dr_citl_history_v2';
  const POS_KEY = 'citl_dr_citl_pos_v2';
  const WELCOME = 'أهلاً بك! أنا **DR. CITL**. اكتب سؤالك عن الجداول، القاعات، الحجوزات، الامتحانات، الحضور، أو واتساب.';

  function isDesktop() {
    return root.innerWidth >= 1024;
  }

  function loadHistory() {
    try {
      const raw = sessionStorage.getItem(STORAGE_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.slice(-20) : [];
    } catch {
      return [];
    }
  }

  function saveHistory(list) {
    try {
      sessionStorage.setItem(STORAGE_KEY, JSON.stringify(list.slice(-20)));
    } catch {}
  }

  function clearHistoryStorage() {
    try {
      sessionStorage.removeItem(STORAGE_KEY);
    } catch {}
  }

  function loadPos() {
    try {
      const raw = localStorage.getItem(POS_KEY);
      if (!raw) return null;
      const p = JSON.parse(raw);
      if (typeof p?.right === 'number' && typeof p?.bottom === 'number') return p;
      return null;
    } catch {
      return null;
    }
  }

  function savePos(right, bottom) {
    try {
      localStorage.setItem(POS_KEY, JSON.stringify({ right: Math.round(right), bottom: Math.round(bottom) }));
    } catch {}
  }

  function clampPos(el, right, bottom) {
    const pad = 12;
    const isMin = el.classList.contains('is-minimized');
    const w = isMin ? 82 : Math.min(440, root.innerWidth - 32);
    const h = isMin ? 106 : Math.min(540, root.innerHeight - 108);
    const topPad = isMin ? pad : 46;
    const maxR = Math.max(pad, root.innerWidth - w - pad);
    const maxB = Math.max(pad, root.innerHeight - h - topPad);
    return {
      right: Math.min(Math.max(right, pad), maxR),
      bottom: Math.min(Math.max(bottom, pad), maxB)
    };
  }

  function applyPos(el, right, bottom) {
    const clamped = clampPos(el, right, bottom);
    el.style.right = clamped.right + 'px';
    el.style.bottom = clamped.bottom + 'px';
    el.style.left = 'auto';
    el.style.top = 'auto';
    return clamped;
  }

  function getFooterClearance() {
    const footer = document.querySelector('#dashboard-footer, #account-footer, footer.citl-main-footer, footer');
    if (!footer) return 18;
    const rect = footer.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return 18;
    const visibleHeight = root.innerHeight - rect.top;
    if (visibleHeight > 0) return Math.max(18, Math.round(visibleHeight) + 12);
    return 18;
  }

  // التفاف النص الإنجليزي/الأكواد/المواعيد داخل <bdi dir="ltr"> لمنع انقلاب الترتيب في RTL
  function appendTextWithBdi(target, text) {
    const str = String(text || '');
    const tokenRe = /(\b[A-Za-z]{1,6}\d*\/[A-Za-z0-9]+\b|\b[A-Z]{1,5}\s*\d{2,4}[A-Za-z]?(?:\s+Lab|\s+Hall)?\b|\b\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}\b|\bDR\.\s*CITL\b)/g;
    let lastIndex = 0;
    let m;
    while ((m = tokenRe.exec(str)) !== null) {
      if (m.index > lastIndex) {
        target.appendChild(document.createTextNode(str.slice(lastIndex, m.index)));
      }
      const bdi = document.createElement('bdi');
      bdi.dir = 'ltr';
      bdi.textContent = m[0];
      target.appendChild(bdi);
      lastIndex = tokenRe.lastIndex;
    }
    if (lastIndex < str.length) {
      target.appendChild(document.createTextNode(str.slice(lastIndex)));
    }
  }

  function appendInline(target, text) {
    const parts = String(text || '').split(/(\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g);
    parts.forEach(part => {
      if (!part) return;
      if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
        const strong = document.createElement('strong');
        appendTextWithBdi(strong, part.slice(2, -2));
        target.appendChild(strong);
      } else if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
        const code = document.createElement('code');
        code.className = 'citl-dr-code';
        code.dir = 'ltr';
        code.textContent = part.slice(1, -1);
        target.appendChild(code);
      } else if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
        const em = document.createElement('em');
        appendTextWithBdi(em, part.slice(1, -1));
        target.appendChild(em);
      } else {
        appendTextWithBdi(target, part);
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
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-label', 'عرض الجدول الكامل');

    const cloned = tableEl.cloneNode(true);
    const allRows = Array.from(cloned.querySelectorAll('tbody tr'));
    const totalCount = allRows.length;

    const head = document.createElement('div');
    head.className = 'citl-dr-modal-head';
    head.innerHTML =
      `<div class="citl-dr-modal-title-wrap">` +
        `<img src="${IMG_LOGO}" alt="CITL">` +
        `<div class="citl-dr-modal-title-text">` +
          `<strong>عرض الجدول الكامل</strong>` +
          `<span>DR. CITL · كلية النقل الدولي واللوجستيات</span>` +
        `</div>` +
      `</div>` +
      `<div class="citl-dr-head-actions">` +
        `<a class="citl-dr-head-link" href="${SCHEDULE_URL}">فتح صفحة الجداول ↗</a>` +
        `<button type="button" class="citl-dr-modal-close" data-dr-close aria-label="إغلاق">×</button>` +
      `</div>`;

    const toolbar = document.createElement('div');
    toolbar.className = 'citl-dr-modal-toolbar';
    toolbar.innerHTML =
      `<input type="search" class="citl-dr-modal-search" data-dr-search placeholder="ابحث داخل الجدول (اسم، قاعة، وقت…)">` +
      `<div class="citl-dr-modal-stats">` +
        `<span class="citl-dr-modal-badge" data-dr-count>عدد الصفوف: ${totalCount}</span>` +
      `</div>`;

    const body = document.createElement('div');
    body.className = 'citl-dr-modal-body';
    const shell = document.createElement('div');
    shell.className = 'citl-dr-modal-table-shell';
    shell.appendChild(cloned);
    const emptyMsg = document.createElement('div');
    emptyMsg.className = 'citl-dr-modal-empty';
    emptyMsg.textContent = 'لا توجد نتائج مطابقة للبحث.';
    emptyMsg.style.display = 'none';
    shell.appendChild(emptyMsg);
    body.appendChild(shell);

    modal.appendChild(head);
    modal.appendChild(toolbar);
    modal.appendChild(body);
    backdrop.appendChild(modal);
    document.body.appendChild(backdrop);

    const searchInput = toolbar.querySelector('[data-dr-search]');
    const countBadge = toolbar.querySelector('[data-dr-count]');
    searchInput.addEventListener('input', () => {
      const q = String(searchInput.value || '').trim().toLowerCase();
      let visible = 0;
      allRows.forEach(tr => {
        const hit = !q || tr.textContent.toLowerCase().includes(q);
        tr.style.display = hit ? '' : 'none';
        if (hit) visible++;
      });
      countBadge.textContent = q ? `المعروض: ${visible} من ${totalCount}` : `عدد الصفوف: ${totalCount}`;
      emptyMsg.style.display = visible === 0 ? 'block' : 'none';
    });

    const onKey = e => {
      if (e.key === 'Escape') close();
    };
    const close = () => {
      document.removeEventListener('keydown', onKey);
      backdrop.remove();
    };
    head.querySelector('[data-dr-close]').onclick = close;
    backdrop.addEventListener('click', e => {
      if (e.target === backdrop) close();
    });
    document.addEventListener('keydown', onKey);
    setTimeout(() => searchInput.focus(), 60);
  }

  function prioritizeInstructorColumn(headers, rows) {
    const scoreCol = h => {
      const s = String(h || '').toLowerCase();
      if (/محاضر|دكتور|الدكتور|أستاذ|عضو هيئة|instructor|lecturer|doctor/.test(s)) return 0;
      if (/مادة|مقرر|المادة|المقرر|course/.test(s)) return 1;
      if (/قاعة|معمل|القاعة|المعمل|مكان|room|lab/.test(s)) return 2;
      if (/وقت|توقيت|ساعة|موعد|time|slot/.test(s)) return 3;
      if (/حالة|state|status/.test(s)) return 4;
      if (/يوم|تاريخ|التاريخ|day|date/.test(s)) return 5;
      if (/سبب|الإجراء|إجراء|reason|action/.test(s)) return 6;
      return 7;
    };
    const indexed = headers.map((h, i) => ({ h, i, score: scoreCol(h) }));
    const hasInstructor = indexed.some(x => x.score === 0);
    if (!hasInstructor) return { headers, rows };
    indexed.sort((a, b) => a.score - b.score || a.i - b.i);
    return {
      headers: indexed.map(x => x.h),
      rows: rows.map(r => indexed.map(x => r[x.i] || ''))
    };
  }

  function buildAssistantCard(rawText, options) {
    const opts = options || {};
    const cardHost = document.createElement('div');
    cardHost.className = 'citl-dr-msg-card' + (opts.isError ? ' is-error' : '');

    const cleanedRaw = String(rawText || '').replace(/\\times/g, '×').replace(/\\%/g, '%').replace(/\$([^$\n]{1,40})\$/g, '$1');
    const lines = cleanedRaw.replace(/\r\n/g, '\n').split('\n');
    let i = 0;

    while (i < lines.length) {
      const trimmed = lines[i].trim();
      if (!trimmed) { i++; continue; }

      // Markdown table
      if (trimmed.includes('|') && i + 1 < lines.length && isTableSep(lines[i + 1])) {
        const headers = parseTableRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim().includes('|') && !isTableSep(lines[i])) {
          rows.push(parseTableRow(lines[i]));
          i++;
        }
        const ordered = prioritizeInstructorColumn(headers, rows);
        const ordHeaders = ordered.headers;
        const ordRows = ordered.rows;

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
        expandBtn.textContent = 'تكبير ⤢';

        const pageLink = document.createElement('a');
        pageLink.className = 'citl-dr-tbl-btn';
        pageLink.href = SCHEDULE_URL;
        pageLink.textContent = 'الجداول ↗';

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
        ordHeaders.forEach(h => {
          const th = document.createElement('th');
          appendInline(th, h);
          htr.appendChild(th);
        });
        thead.appendChild(htr);
        tbl.appendChild(thead);

        const tbody = document.createElement('tbody');
        ordRows.forEach(r => {
          const tr = document.createElement('tr');
          ordHeaders.forEach((_, idx) => {
            const td = document.createElement('td');
            const val = r[idx] || '';
            if (/\d{1,2}:\d{2}\s*[-–]\s*\d{1,2}:\d{2}/.test(val)) {
              td.className = 'is-nowrap';
            }
            appendInline(td, val);
            tr.appendChild(td);
          });
          tbody.appendChild(tr);
        });
        tbl.appendChild(tbody);
        wrap.appendChild(tbl);

        expandBtn.onclick = () => openTableModal(tbl);

        card.appendChild(bar);
        card.appendChild(wrap);
        cardHost.appendChild(card);
        continue;
      }

      // Unordered list
      if (/^(?:[-•▪*])\s+(.+)$/.test(trimmed)) {
        const ul = document.createElement('ul');
        while (i < lines.length) {
          const bm = lines[i].trim().match(/^(?:[-•▪*])\s+(.+)$/);
          if (!bm) break;
          const li = document.createElement('li');
          appendInline(li, bm[1]);
          ul.appendChild(li);
          i++;
        }
        cardHost.appendChild(ul);
        continue;
      }

      // Ordered list
      if (/^\d+[.)]\s+(.+)$/.test(trimmed)) {
        const ol = document.createElement('ol');
        ol.className = 'citl-dr-ol';
        while (i < lines.length) {
          const om = lines[i].trim().match(/^\d+[.)]\s+(.+)$/);
          if (!om) break;
          const li = document.createElement('li');
          appendInline(li, om[1]);
          ol.appendChild(li);
          i++;
        }
        cardHost.appendChild(ol);
        continue;
      }

      if (/^---+$/.test(trimmed)) {
        const div = document.createElement('div');
        div.className = 'citl-dr-divider';
        cardHost.appendChild(div);
        i++;
        continue;
      }

      const hMatch = trimmed.match(/^#{1,3}\s+(.+)$/);
      if (hMatch) {
        const h = document.createElement('h3');
        h.className = 'citl-dr-h';
        appendInline(h, hMatch[1]);
        cardHost.appendChild(h);
        i++;
        continue;
      }

      const p = document.createElement('p');
      appendInline(p, trimmed);
      cardHost.appendChild(p);
      i++;
    }

    if (opts.isError && typeof opts.onRetry === 'function') {
      const retryBtn = document.createElement('button');
      retryBtn.type = 'button';
      retryBtn.className = 'citl-dr-retry-btn';
      retryBtn.textContent = 'إعادة المحاولة ↻';
      retryBtn.onclick = opts.onRetry;
      cardHost.appendChild(retryBtn);
    }

    return cardHost;
  }

  function buildUserBubble(text) {
    const row = document.createElement('div');
    row.className = 'citl-dr-user-row';
    const bubble = document.createElement('div');
    bubble.className = 'citl-dr-user-msg';
    appendTextWithBdi(bubble, text);
    row.appendChild(bubble);
    return row;
  }

  function applyImgWithFallback(imgEl, gifUrl, webpUrl) {
    imgEl.src = gifUrl;
    imgEl.onerror = function () {
      imgEl.onerror = null;
      imgEl.src = webpUrl;
    };
  }

  function sanitizeErrorText(raw) {
    const msg = String(raw || '').trim();
    if (!msg) return 'تعذر تجهيز الرد مؤقتاً. من فضلك اضغط إعادة المحاولة.';
    if (/429|rate.?limit|ضغط/i.test(msg)) {
      return 'المساعد يشهد ضغطاً مؤقتاً حالياً. انتظر ثوانٍ قليلة ثم اضغط إعادة المحاولة.';
    }
    if (/401|jwt|session|auth|تسجيل الدخول/i.test(msg)) {
      return 'انتهت جلسة تسجيل الدخول. يرجى إعادة تسجيل الدخول والمحاولة مرة أخرى.';
    }
    if (/non-2xx|500|502|503|504|fetch|network|not found|404|Failed to send/i.test(msg)) {
      return 'تعذر الاتصال بخادم المساعد مؤقتاً. جرب إعادة المحاولة بعد لحظات.';
    }
    return msg.length > 180 ? 'تعذر تجهيز الرد مؤقتاً. جرب إعادة المحاولة.' : msg;
  }

  function mount() {
    if (!isDesktop()) return;
    if (document.getElementById('citl-dr-root')) return;

    // Preload Working GIF immediately so state switch is instant
    const preloadWork = new Image();
    preloadWork.src = IMG_WORK_GIF;

    let history = loadHistory();
    let busy = false;
    let movedDuringDrag = false;
    let userDragged = false;

    const wrap = document.createElement('aside');
    wrap.id = 'citl-dr-root';
    wrap.className = 'citl-dr-root is-minimized';
    wrap.dir = 'rtl';
    wrap.setAttribute('aria-label', 'المساعد الذكي DR. CITL');

    wrap.innerHTML =
      `<button type="button" class="citl-dr-stage" data-dr-stage title="اضغط للفتح أو الإغلاق · اسحب لتغيير المكان" aria-label="DR. CITL">` +
        `<img class="citl-dr-frame citl-dr-frame--idle" data-dr-img-idle alt="DR. CITL" draggable="false">` +
        `<img class="citl-dr-frame citl-dr-frame--working" data-dr-img-work alt="DR. CITL يبحث الآن" draggable="false">` +
      `</button>` +
      `<span class="citl-dr-name-pill" data-dr-pill>DR. CITL</span>` +
      `<div class="citl-dr-box" data-dr-box>` +
        `<div class="citl-dr-box-head" data-dr-drag-head title="اسحب لتحريك DR. CITL">` +
          `<div class="citl-dr-head-title">` +
            `<div class="citl-dr-head-brand">` +
              `<strong>DR. CITL</strong>` +
              `<img class="citl-dr-head-logo" src="${IMG_LOGO}" alt="CITL">` +
            `</div>` +
            `<span data-dr-state>المساعد الذكي للنظام</span>` +
          `</div>` +
          `<div class="citl-dr-head-actions">` +
            `<button type="button" class="citl-dr-new-btn" data-dr-new title="بدء محادثة جديدة" aria-label="محادثة جديدة">جديدة</button>` +
            `<button type="button" class="citl-dr-min-btn" data-dr-min title="إخفاء" aria-label="إخفاء">—</button>` +
          `</div>` +
        `</div>` +
        `<div class="citl-dr-reply" data-dr-reply role="log" aria-live="polite"></div>` +
        `<div class="citl-dr-searching" data-dr-searching>` +
          `<span class="citl-dr-dots" aria-hidden="true"><i></i><i></i><i></i></span>` +
          `<span>يكتب ويبحث في البيانات…</span>` +
        `</div>` +
        `<form class="citl-dr-form" data-dr-form>` +
          `<textarea class="citl-dr-input" data-dr-input rows="1" dir="rtl" placeholder="اكتب سؤالك هنا…" aria-label="اكتب أمرك أو سؤالك"></textarea>` +
          `<button type="submit" class="citl-dr-send" data-dr-send>إرسال</button>` +
        `</form>` +
      `</div>`;

    document.body.appendChild(wrap);

    function syncFooterPosition() {
      if (userDragged) return;
      applyPos(wrap, 20, getFooterClearance());
    }

    const savedPos = loadPos();
    if (savedPos) {
      userDragged = true;
      applyPos(wrap, savedPos.right, savedPos.bottom);
    } else {
      syncFooterPosition();
    }
    root.addEventListener('scroll', syncFooterPosition, { passive: true });
    root.addEventListener('resize', () => {
      if (!isDesktop()) return;
      if (userDragged) {
        applyPos(wrap, parseFloat(wrap.style.right) || 20, parseFloat(wrap.style.bottom) || getFooterClearance());
      } else {
        syncFooterPosition();
      }
    }, { passive: true });

    applyImgWithFallback(wrap.querySelector('[data-dr-img-idle]'), IMG_IDLE_GIF, IMG_IDLE_WEBP);
    applyImgWithFallback(wrap.querySelector('[data-dr-img-work]'), IMG_WORK_GIF, IMG_WORK_WEBP);

    const stage = wrap.querySelector('[data-dr-stage]');
    const pill = wrap.querySelector('[data-dr-pill]');
    const dragHead = wrap.querySelector('[data-dr-drag-head]');
    const stateLabel = wrap.querySelector('[data-dr-state]');
    const replyEl = wrap.querySelector('[data-dr-reply]');
    const formEl = wrap.querySelector('[data-dr-form]');
    const inputEl = wrap.querySelector('[data-dr-input]');
    const sendBtn = wrap.querySelector('[data-dr-send]');
    const newBtn = wrap.querySelector('[data-dr-new]');
    const minBtn = wrap.querySelector('[data-dr-min]');

    function scrollBottom() {
      replyEl.scrollTop = replyEl.scrollHeight;
    }

    function renderInitialThread() {
      replyEl.textContent = '';
      replyEl.appendChild(buildAssistantCard(WELCOME, { isError: false }));
      history.forEach(item => {
        if (!item || !item.content) return;
        if (item.role === 'user') {
          replyEl.appendChild(buildUserBubble(item.content));
        } else if (item.role === 'assistant') {
          replyEl.appendChild(buildAssistantCard(item.content, { isError: false }));
        }
      });
      scrollBottom();
    }

    function pulseStage() {
      stage.classList.remove('is-pop');
      void stage.offsetWidth;
      stage.classList.add('is-pop');
    }

    function toggleBox() {
      pulseStage();
      const willOpen = wrap.classList.contains('is-minimized');
      wrap.classList.toggle('is-minimized');
      if (userDragged) {
        applyPos(wrap, parseFloat(wrap.style.right) || 20, parseFloat(wrap.style.bottom) || getFooterClearance());
      } else {
        syncFooterPosition();
      }
      if (willOpen) {
        setTimeout(() => {
          scrollBottom();
          inputEl.focus();
        }, 200);
      }
    }

    function minimizeBox() {
      pulseStage();
      wrap.classList.add('is-minimized');
      if (userDragged) {
        applyPos(wrap, parseFloat(wrap.style.right) || 20, parseFloat(wrap.style.bottom) || getFooterClearance());
      } else {
        syncFooterPosition();
      }
    }

    function attachDraggable(handleEl) {
      if (!handleEl) return;
      handleEl.addEventListener('pointerdown', e => {
        if (e.button !== 0 && e.pointerType === 'mouse') return;
        if (e.target.closest('[data-dr-min], [data-dr-new]')) return;

        const startX = e.clientX;
        const startY = e.clientY;
        const rect = wrap.getBoundingClientRect();
        const startRight = root.innerWidth - rect.right;
        const startBottom = root.innerHeight - rect.bottom;
        let dragging = false;
        movedDuringDrag = false;

        const onMove = ev => {
          const dx = ev.clientX - startX;
          const dy = ev.clientY - startY;
          if (!dragging && Math.hypot(dx, dy) > 6) {
            dragging = true;
            movedDuringDrag = true;
            wrap.classList.add('is-dragging');
          }
          if (dragging) {
            applyPos(wrap, startRight - dx, startBottom - dy);
          }
        };

        const onUp = () => {
          window.removeEventListener('pointermove', onMove);
          window.removeEventListener('pointerup', onUp);
          window.removeEventListener('pointercancel', onUp);
          if (dragging) {
            wrap.classList.remove('is-dragging');
            const finalR = parseFloat(wrap.style.right) || startRight;
            const finalB = parseFloat(wrap.style.bottom) || startBottom;
            userDragged = true;
            savePos(finalR, finalB);
            setTimeout(() => { movedDuringDrag = false; }, 0);
          }
        };

        window.addEventListener('pointermove', onMove);
        window.addEventListener('pointerup', onUp);
        window.addEventListener('pointercancel', onUp);
      });
    }

    attachDraggable(stage);
    attachDraggable(pill);
    attachDraggable(dragHead);

    function setWorking(working) {
      busy = working;
      wrap.classList.toggle('is-working', working);
      stateLabel.textContent = working ? 'يكتب ويبحث في البيانات…' : 'المساعد الذكي للنظام';
      sendBtn.disabled = working;
    }

    async function sendPrompt(text, skipUserBubble) {
      if (!text || busy) return;

      if (!skipUserBubble) {
        replyEl.appendChild(buildUserBubble(text));
        scrollBottom();
      }

      if (!root.sb?.functions?.invoke) {
        replyEl.appendChild(buildAssistantCard('تعذر الاتصال بخادم النظام في هذه الصفحة. تأكد من تسجيل الدخول.', {
          isError: true,
          onRetry: () => sendPrompt(text, true)
        }));
        scrollBottom();
        return;
      }

      pulseStage();
      setWorking(true);

      try {
        const sessRes = await root.sb.auth?.getSession?.();
        const token = sessRes?.data?.session?.access_token;
        if (!token) {
          replyEl.appendChild(buildAssistantCard('انتهت جلسة تسجيل الدخول. أعد تسجيل الدخول وحاول مرة أخرى.', {
            isError: true,
            onRetry: () => sendPrompt(text, true)
          }));
          scrollBottom();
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
          let detailedErr = res.data?.error || '';
          if (!detailedErr && res.error?.context && typeof res.error.context.json === 'function') {
            try {
              const ctxJson = await res.error.context.json();
              detailedErr = ctxJson?.error || '';
            } catch {}
          }
          if (!detailedErr && res.error?.context?.status === 429) {
            detailedErr = 'المساعد يشهد ضغطاً مؤقتاً حالياً. انتظر ثوانٍ قليلة ثم اضغط إعادة المحاولة.';
          } else if (!detailedErr && res.error?.context?.status === 401) {
            detailedErr = 'انتهت جلسة تسجيل الدخول. يرجى إعادة تسجيل الدخول والمحاولة مرة أخرى.';
          }
          const friendly = sanitizeErrorText(detailedErr || res.error?.message);
          replyEl.appendChild(buildAssistantCard(friendly, {
            isError: true,
            onRetry: () => sendPrompt(text, true)
          }));
        } else {
          const reply = res.data?.reply || 'لم أتمكن من تجهيز رد الآن.';
          replyEl.appendChild(buildAssistantCard(reply, { isError: false }));
          history.push({ role: 'user', content: text }, { role: 'assistant', content: reply });
          saveHistory(history);
        }
        scrollBottom();
      } catch (err) {
        replyEl.appendChild(buildAssistantCard(sanitizeErrorText(err?.message), {
          isError: true,
          onRetry: () => sendPrompt(text, true)
        }));
        scrollBottom();
      } finally {
        setWorking(false);
        inputEl.focus();
      }
    }

    renderInitialThread();

    stage.addEventListener('click', () => {
      if (movedDuringDrag) return;
      toggleBox();
    });
    pill.addEventListener('click', () => {
      if (movedDuringDrag) return;
      toggleBox();
    });
    minBtn.addEventListener('click', minimizeBox);
    newBtn.addEventListener('click', () => {
      if (busy) return;
      history = [];
      clearHistoryStorage();
      renderInitialThread();
      inputEl.focus();
    });

    inputEl.addEventListener('keydown', e => {
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        formEl.requestSubmit();
      }
    });

    formEl.addEventListener('submit', e => {
      e.preventDefault();
      const text = String(inputEl.value || '').trim();
      if (!text || busy) return;
      inputEl.value = '';
      sendPrompt(text, false);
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
