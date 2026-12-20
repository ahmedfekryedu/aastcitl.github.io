/* CITL Smart System — Top PWA Install Banner (Android one-tap + iOS Safari guide) */
(function (root) {
  'use strict';
  if (root.__citlPwaBannerLoaded) return;
  root.__citlPwaBannerLoaded = true;

  const DISMISS_KEY = 'citl_pwa_banner_dismissed_at';
  const INSTALLED_KEY = 'citl_pwa_installed';
  const COOLDOWN_MS = 7 * 24 * 60 * 60 * 1000; // 7 days

  let deferredPrompt = null;
  let bannerEl = null;
  let iosSheetEl = null;

  const isStandalone = () =>
    (root.matchMedia && root.matchMedia('(display-mode: standalone)').matches) ||
    root.navigator?.standalone === true ||
    (() => { try { return localStorage.getItem(INSTALLED_KEY) === '1'; } catch (_) { return false; } })();

  const isDismissed = () => {
    try {
      const ts = Number(localStorage.getItem(DISMISS_KEY) || 0);
      return Number.isFinite(ts) && ts > 0 && Date.now() - ts < COOLDOWN_MS;
    } catch (_) {
      return false;
    }
  };

  const ua = (root.navigator?.userAgent || '').toLowerCase();
  const isIOS = /iphone|ipad|ipod/.test(ua) && !/crios|fxios|edgios/.test(ua);
  const isSafari = /safari/.test(ua) && !/chrome|chromium|android/.test(ua);

  function injectStyles() {
    if (document.getElementById('citl-pwa-banner-style')) return;
    const style = document.createElement('style');
    style.id = 'citl-pwa-banner-style';
    style.textContent = `
      .citl-pwa-banner {
        position: fixed;
        top: 12px;
        left: 50%;
        transform: translateX(-50%) translateY(-140%);
        z-index: 99990;
        width: min(calc(100% - 20px), 560px);
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 10px 12px;
        border-radius: 14px;
        background: linear-gradient(135deg, #2A3475 0%, #1e2658 100%);
        color: #ffffff;
        border: 1px solid rgba(243, 166, 40, 0.55);
        box-shadow: 0 12px 30px rgba(15, 23, 42, 0.28);
        font-family: 'Cairo', system-ui, -apple-system, sans-serif;
        direction: rtl;
        opacity: 0;
        pointer-events: none;
        transition: transform 0.28s cubic-bezier(0.22, 1, 0.36, 1), opacity 0.22s ease;
      }
      .citl-pwa-banner.is-visible {
        transform: translateX(-50%) translateY(0);
        opacity: 1;
        pointer-events: auto;
      }
      .citl-pwa-banner-logo {
        flex: 0 0 38px;
        width: 38px;
        height: 38px;
        border-radius: 10px;
        background: #ffffff;
        padding: 4px;
        object-fit: contain;
        box-shadow: 0 2px 6px rgba(0, 0, 0, 0.16);
      }
      .citl-pwa-banner-copy {
        flex: 1;
        min-width: 0;
        display: flex;
        flex-direction: column;
        gap: 1px;
      }
      .citl-pwa-banner-title {
        font-size: 13px;
        font-weight: 800;
        line-height: 1.3;
        color: #ffffff;
      }
      .citl-pwa-banner-sub {
        font-size: 11px;
        font-weight: 600;
        line-height: 1.35;
        color: rgba(255, 255, 255, 0.84);
      }
      .citl-pwa-banner-btn {
        flex: 0 0 auto;
        border: 0;
        border-radius: 9px;
        background: #F3A628;
        color: #1e2658;
        font-family: inherit;
        font-size: 12px;
        font-weight: 900;
        padding: 8px 13px;
        white-space: nowrap;
        cursor: pointer;
        box-shadow: 0 2px 8px rgba(243, 166, 40, 0.35);
        transition: filter 0.15s ease, transform 0.12s ease;
      }
      .citl-pwa-banner-btn:hover { filter: brightness(1.06); }
      .citl-pwa-banner-btn:active { transform: scale(0.97); }
      .citl-pwa-banner-close {
        flex: 0 0 28px;
        width: 28px;
        height: 28px;
        border: 1px solid rgba(255, 255, 255, 0.22);
        border-radius: 8px;
        background: rgba(255, 255, 255, 0.08);
        color: #ffffff;
        font-size: 16px;
        line-height: 1;
        display: grid;
        place-items: center;
        cursor: pointer;
        padding: 0;
      }
      .citl-pwa-banner-close:hover { background: rgba(255, 255, 255, 0.18); }

      .citl-pwa-ios-backdrop {
        position: fixed;
        inset: 0;
        z-index: 99995;
        background: rgba(15, 23, 42, 0.5);
        display: flex;
        align-items: flex-end;
        justify-content: center;
        padding: 16px;
        direction: rtl;
        font-family: 'Cairo', system-ui, -apple-system, sans-serif;
      }
      .citl-pwa-ios-sheet {
        width: min(100%, 420px);
        background: #ffffff;
        color: #1e293b;
        border-radius: 18px;
        border-top: 4px solid #F3A628;
        padding: 18px;
        box-shadow: 0 20px 45px rgba(15, 23, 42, 0.28);
      }
      .citl-pwa-ios-sheet h3 {
        margin: 0 0 10px;
        font-size: 15px;
        font-weight: 900;
        color: #2A3475;
      }
      .citl-pwa-ios-sheet ol {
        margin: 0 0 14px;
        padding-inline-start: 20px;
        font-size: 13px;
        line-height: 1.85;
        color: #334155;
        font-weight: 700;
      }
      .citl-pwa-ios-sheet button {
        width: 100%;
        border: 0;
        border-radius: 10px;
        background: #2A3475;
        color: #ffffff;
        font-family: inherit;
        font-size: 13px;
        font-weight: 800;
        padding: 10px;
        cursor: pointer;
      }
      @media (max-width: 440px) {
        .citl-pwa-banner { gap: 8px; padding: 9px 10px; }
        .citl-pwa-banner-logo { width: 34px; height: 34px; flex-basis: 34px; }
        .citl-pwa-banner-title { font-size: 12px; }
        .citl-pwa-banner-sub { font-size: 10.5px; }
        .citl-pwa-banner-btn { font-size: 11px; padding: 7px 10px; }
      }
      @media print {
        .citl-pwa-banner, .citl-pwa-ios-backdrop { display: none !important; }
      }
    `;
    document.head.appendChild(style);
  }

  function dismiss(saveCooldown = true) {
    if (bannerEl) bannerEl.classList.remove('is-visible');
    if (iosSheetEl) { iosSheetEl.remove(); iosSheetEl = null; }
    if (saveCooldown) {
      try { localStorage.setItem(DISMISS_KEY, String(Date.now())); } catch (_) {}
    }
  }

  function openIOSGuide() {
    if (iosSheetEl) return;
    const backdrop = document.createElement('div');
    backdrop.className = 'citl-pwa-ios-backdrop';
    backdrop.innerHTML = `
      <div class="citl-pwa-ios-sheet" role="dialog" aria-modal="true" aria-label="تثبيت التطبيق على آيفون">
        <h3>تثبيت CITL Smart System على آيفون</h3>
        <ol>
          <li>اضغط على أيقونة المشاركة <b>(↑)</b> أسفل متصفح Safari.</li>
          <li>اختر <b>«إضافة إلى الشاشة الرئيسية»</b> (Add to Home Screen).</li>
          <li>اضغط <b>«إضافة»</b> (Add) ليظهر التطبيق على شاشتك مباشرة.</li>
        </ol>
        <button type="button" data-close-ios>فهمت</button>
      </div>
    `;
    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop || e.target.hasAttribute('data-close-ios')) {
        backdrop.remove();
        iosSheetEl = null;
      }
    });
    document.body.appendChild(backdrop);
    iosSheetEl = backdrop;
  }

  async function triggerInstall() {
    if (deferredPrompt) {
      try {
        deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice && choice.outcome === 'accepted') {
          try { localStorage.setItem(INSTALLED_KEY, '1'); } catch (_) {}
          dismiss(false);
        }
      } catch (_) {}
      deferredPrompt = null;
      return;
    }
    if (isIOS) openIOSGuide();
  }

  function show(mode) {
    if (isStandalone() || isDismissed()) return;
    injectStyles();
    if (!bannerEl) {
      bannerEl = document.createElement('div');
      bannerEl.className = 'citl-pwa-banner';
      bannerEl.setAttribute('role', 'region');
      bannerEl.setAttribute('aria-label', 'تثبيت التطبيق');
      bannerEl.innerHTML = `
        <img class="citl-pwa-banner-logo" src="/CITL_Logo-192.png" alt="CITL" loading="eager">
        <div class="citl-pwa-banner-copy">
          <div class="citl-pwa-banner-title">ثبّت تطبيق CITL Smart System</div>
          <div class="citl-pwa-banner-sub">${mode === 'ios' ? 'وصول سريع من شاشة الآيفون بدون فتح المتصفح' : 'وصول أسرع وتنبيهات فورية كتطبيق على جهازك'}</div>
        </div>
        <button type="button" class="citl-pwa-banner-btn" data-pwa-install>${mode === 'ios' ? 'طريقة التثبيت' : 'تثبيت'}</button>
        <button type="button" class="citl-pwa-banner-close" data-pwa-dismiss aria-label="إغلاق إشعار التثبيت">×</button>
      `;
      bannerEl.querySelector('[data-pwa-install]').addEventListener('click', triggerInstall);
      bannerEl.querySelector('[data-pwa-dismiss]').addEventListener('click', () => dismiss(true));
      document.body.appendChild(bannerEl);
    } else {
      const sub = bannerEl.querySelector('.citl-pwa-banner-sub');
      const btn = bannerEl.querySelector('[data-pwa-install]');
      if (sub) sub.textContent = mode === 'ios' ? 'وصول سريع من شاشة الآيفون بدون فتح المتصفح' : 'وصول أسرع وتنبيهات فورية كتطبيق على جهازك';
      if (btn) btn.textContent = mode === 'ios' ? 'طريقة التثبيت' : 'تثبيت';
    }
    requestAnimationFrame(() => bannerEl.classList.add('is-visible'));
  }

  root.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    deferredPrompt = e;
    if (!isStandalone() && !isDismissed()) {
      if (document.body) show('android');
      else document.addEventListener('DOMContentLoaded', () => show('android'), { once: true });
    }
  });

  root.addEventListener('appinstalled', () => {
    try { localStorage.setItem(INSTALLED_KEY, '1'); } catch (_) {}
    deferredPrompt = null;
    dismiss(false);
  });

  if (isIOS && isSafari && !isStandalone() && !isDismissed()) {
    const start = () => setTimeout(() => show('ios'), 900);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
    else start();
  }

  root.CITLPWAInstall = Object.freeze({ show, dismiss, install: triggerInstall, isStandalone });
})(window);
