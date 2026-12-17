// YB-Mail 서비스 워커 — 인터넷이 없어도 앱 화면이 열리도록 앱 파일만 기기에 보관
// 메일 내용·Google 로그인 요청은 보관하지 않음(항상 Gmail에서 새로 받음)
const VERSION = 'v0.9.5';
const SHELL = `ybm-shell-${VERSION}`;
const EXT = 'ybm-ext-v1'; // 글꼴(외부 파일)
const SCOPE = self.registration.scope; // https://…/mail/

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches.open(SHELL).then((c) =>
      c.addAll([SCOPE, `${SCOPE}manifest.webmanifest`, `${SCOPE}icons/icon.svg`, `${SCOPE}icons/icon-192.png`])
    )
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith('ybm-shell-') && k !== SHELL).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('message', (e) => {
  if (e.data === 'skipWaiting') self.skipWaiting();
});

const isExt = (url) => url.hostname === 'cdn.jsdelivr.net' && url.pathname.includes('pretendard');

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (isExt(url)) {
    e.respondWith(
      caches.open(EXT).then(async (c) => {
        const hit = await c.match(req);
        if (hit) return hit;
        const res = await fetch(req);
        if (res.ok || res.type === 'opaque') c.put(req, res.clone()).catch(() => {});
        return res;
      })
    );
    return;
  }

  if (url.origin !== self.location.origin || !req.url.startsWith(SCOPE)) return;

  // 앱 화면이 아닌 별도 페이지(로그인 돌아오기·개인정보처리방침)는 그대로 → 앱 화면 저장본을 덮어쓰지 않음
  if (/\/(oauth|privacy)\.html$/.test(url.pathname)) return;

  if (req.mode === 'navigate') {
    e.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(SHELL).then((c) => c.put(SCOPE, copy));
          return res;
        })
        .catch(() => caches.match(SCOPE))
    );
    return;
  }

  e.respondWith(
    caches.match(req).then(
      (hit) =>
        hit ||
        fetch(req).then((res) => {
          const copy = res.clone();
          if (res.ok) caches.open(SHELL).then((c) => c.put(req, copy));
          return res;
        })
    )
  );
});
