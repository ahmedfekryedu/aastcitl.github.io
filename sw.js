const RELEASE = '20261227-dr-citl-v14';
const CACHE_NAME = 'citl-smart-interface-' + RELEASE;

// 2. قائمة الملفات المحدثة بالمسارات الجديدة "النظيفة"
const ASSETS_TO_CACHE = [
  '/CITL-Camp1.png',
  '/assets/course-excel-import-model.js', '/assets/course-excel-import.js', '/assets/attendance-self145.css',
  '/assets/attendance-location.js',
  '/assets/attendance-gps-stability.js',
  '/vendor/kalman-filter-2.3.0/kalman-filter.min.js',
  '/assets/attendance-manual.js',
  '/assets/whatsapp-center-r7.js', '/assets/whatsapp-v2-preview.js', '/assets/whatsapp-admin.js', '/assets/whatsapp-admin.css', '/assets/whatsapp-templates.js',
  '/assets/member-past-dates.js',
  '/assets/registration-validation.js',
  '/assets/admin-member-registration.js', '/assets/lecture-room-swaps.js', '/assets/lecture-room-swaps.css',
  '/assets/password-recovery.js',
  '/assets/realtime-health.js',
  '/dashboard/control.html', '/assets/control-page.js', '/assets/control-page.css',
  '/dashboard/', '/smrm/', '/schedules/', '/courses/',
  '/assets/mobile-shell.css',
  '/assets/mobile-shell.js',
  '/assets/service-connection.js',
  '/assets/service-availability.js',
  '/assets/service-availability.css',
  '/assets/service-admin.js',
  '/assets/maintenance-page.js',
  '/maintenance/',
  '/assets/course-shell.js',
  '/assets/course-model.js',
  '/assets/course-monitoring.js',
  '/assets/course-monitoring.css',
  '/assets/meeting-ui.js',
  '/assets/meeting-ui.css',
  '/assets/lecture-action-dates.css',
  '/assets/lecture-action-dates.js',
  '/assets/attendance-admin.js',
  '/assets/attendance-bulk.js', '/assets/attendance-bulk.css',
  '/assets/registration-correction.css',
  '/assets/registration-correction.js',
  '/assets/room-availability.js',
  '/assets/desktop-mode.css',
  '/assets/desktop-mode.js',
  '/assets/admin-announcements.js',
  '/assets/admin-access.js',
  '/assets/registration-review-status.js',
  '/assets/faculty-identity.js',
  '/assets/room-qr.js',
  '/assets/site-updates.js',
  '/assets/news-ticker.js',
  '/assets/fonts.css',
  '/assets/fonts/cairo-arabic.woff2',
  '/assets/fonts/cairo-latin-ext.woff2',
  '/assets/fonts/cairo-latin.woff2',
  '/assets/fonts/roboto-latin-ext.woff2',
  '/assets/fonts/roboto-latin.woff2',

  '/assets/interface-controls.css',
  '/assets/control-panel.svg',
  '/assets/interface-controls.js',
  '/assets/loading-placeholders.js',
  '/',
  '/index.html',
  '/manifest.json',
  '/study/',
  '/study/study.css',
  '/study/study.js',
  '/tv_display/',
  '/assets/study-model.js',
  '/assets/tv-study.js',
  '/assets/tv-display-dates.js',
  '/assets/tv-media-player.js',
  '/assets/video-layout.js',
  '/assets/tv-room-catalog.js',
  '/assets/tv-audio.js',
  '/alarm.mp3',
  '/assets/tv-media-storage.js',
  '/assets/tv-video-converter.js',
  '/assets/academic-booking.js',
  '/assets/tv-study.css',
  '/assets/study-settings.js',
  '/vendor/qrcode-1.5.4.min.js',
  '/security-core.js',
  '/assets/auth-session.js',
  '/assets/auth-client.js',
  '/assets/data-client.js',
  '/assets/permissions.js',
  '/assets/read-timeout.js',
  '/assets/admin-permissions-ui.js',
  '/registration-secure.js',
  '/assets/ui-fixes.css',
  '/vendor/supabase-js-2.45.4.min.js',
  '/CITL_Logo-32.png',
  '/CITL_Logo-192.png',
  '/CITL_Logo-512.png',
  '/assets/course-alignment.css',
  '/assets/course-alignment.js',
  '/assets/course-analytics-p4.css',
  '/assets/course-analytics-p4.js',
  '/assets/course-design.css',
  '/assets/course-design.js',
  '/assets/course-excel-export.css',
  '/assets/course-excel-export.js',
  '/assets/course-excel-model.js',
  '/assets/course-excel-v2.js',
  '/assets/course-excel-workbook.js',
  '/assets/course-export-batches.js',
  '/assets/course-export.js',
  '/assets/course-form-p2.css',
  '/assets/course-form-p3.js',
  '/assets/course-layout-133.css',
  '/assets/course-operations.js',
  '/assets/course-preparation.css',
  '/assets/course-print-p4.js',
  '/assets/course-reference-model.js',
  '/assets/course-review-safety.js',
  '/assets/course-roster139.js',
  '/assets/course-sdg-companion.css',
  '/assets/course-sdg-companion.js',
  '/assets/course-sdg-library.css',
  '/assets/course-sdg-library.js',
  '/assets/course-setup135.css',
  '/assets/course-setup135.js',
  '/assets/course-surface-r7.css',
  '/assets/course-usability-132.css',
  '/assets/course-usability-132.js',
  '/assets/citl-ai-agent.css',
  '/assets/citl-ai-agent.js',
  '/assets/dr-citl-idle.webp',
  '/assets/dr-citl-working.webp',
  '/assets/dr-citl-logo.png',
];

// 1. مرحلة التثبيت: تخزين الملفات الأساسية
self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      console.log('Caching essential assets...');
      return cache.addAll(ASSETS_TO_CACHE.map(url => new Request(/\.(css|js)$/.test(url) ? url + '?v=' + RELEASE : url, {cache: 'reload'})));
    })
  );
  self.skipWaiting();
});

// 2. مرحلة التفعيل: مسح الكاش القديم
self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter(key => /^(citl-smart-|citl-app-)/.test(key) && key !== CACHE_NAME).map(key => caches.delete(key))
      );
    }).then(() => self.clients.claim())
  );
});

// 3. استراتيجية جلب البيانات: جلب من النت أولاً، ولو مفيش نت هات من الكاش
self.addEventListener('fetch', (e) => {
  if (e.request.method !== 'GET') return;
  const url = new URL(e.request.url);
  // R2 images/video and authenticated APIs use the browser's native request path.
  // Do not turn a cross-origin/CORS failure into an unhandled FetchEvent rejection.
  if (url.origin !== self.location.origin) return;
  const shell=url.pathname.replace(/index\.html$/,'');
  if (['/dashboard/','/schedules/','/smrm/','/courses/'].includes(shell)) {
    // Only static HTML is cached. Profiles, API responses and tokens never enter this cache.
    e.respondWith((async()=>{
      const cache=await caches.open(CACHE_NAME),saved=await cache.match(shell);
      const refresh=fetch(e.request,{cache:'no-cache'}).then(async response=>{
        if(response.ok&&(response.headers.get('content-type')||'').includes('text/html')){try{await cache.put(shell,response.clone());}catch(_){/* Cache quota must not discard a successful response. */}}
        return response;
      }).catch(()=>saved||Response.error());
      // Prefer the current HTML so newly deployed script versions appear on the first refresh.
      return refresh;
    })());return;
  }
  if (['/management/','/attendance/'].some(p=>url.pathname.startsWith(p))) {
    e.respondWith(fetch(e.request,{cache:'no-cache'}).catch(()=>Response.error()));return;
  }
  e.respondWith((async () => {
    // Versioned, same-origin fonts are reused immediately even on a slow connection.
    if(url.pathname.startsWith('/assets/vendor/video/') || url.pathname.startsWith('/assets/fonts/') || url.pathname==='/assets/fonts.css'){const cachedFont=await caches.match(e.request);if(cachedFont)return cachedFont;}
    try {
      // Revalidate public HTML and scripts instead of accepting a stale HTTP cache entry.
      const response = await fetch(e.request, {cache: 'no-cache'});
      if (response.ok) {
        const cachedResponse = response.clone();
        try { await caches.open(CACHE_NAME).then(cache => cache.put(e.request, cachedResponse)); }
        catch (_) { /* A full cache must not hide a successful server response. */ }
      }
      return response;
    } catch (_) {
      const exact = await caches.match(e.request);
      if (exact) return exact;
      // Room/day/search parameters change filters, not the public study page shell.
      if (e.request.mode === 'navigate' && ['/study/', '/study/index.html'].includes(url.pathname)) {
        return (await caches.match('/study/')) || Response.error();
      }
      return Response.error();
    }
  })());
});
