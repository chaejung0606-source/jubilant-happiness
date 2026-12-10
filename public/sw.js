// COSS자산관리 PWA 서비스워커 — 설치 가능 요건 + 안전한 캐시 전략
//  · 불변 정적자산(/_next/static, 아이콘)만 캐시 우선
//  · 화면 이동은 네트워크 우선(오프라인 시 앱셸 폴백)
//  · RSC·서버액션·데이터 등 동적 요청은 캐시하지 않음(배포 후 stale 로 인한 충돌 방지)
const CACHE = "coss-v2";
const CORE = ["/site.webmanifest", "/app-icon-512.png", "/app-icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE).then((c) => c.addAll(CORE)).catch(() => {}).then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isImmutableStatic(url) {
  return url.pathname.startsWith("/_next/static/") ||
    /\.(?:png|svg|ico|webmanifest|woff2?|ttf)$/.test(url.pathname);
}
function isDynamic(request, url) {
  // RSC 페이로드·서버액션·프리패치 등은 절대 캐시하지 않는다.
  return url.search.includes("_rsc") ||
    request.headers.get("RSC") === "1" ||
    request.headers.get("Next-Router-Prefetch") != null ||
    request.headers.get("Next-Action") != null;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // 동적(RSC/액션): 네트워크 전용 — 캐시 개입 금지
  if (isDynamic(request, url)) return;

  // 화면 이동: 네트워크 우선, 실패 시 앱셸 폴백
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/")));
    return;
  }

  // 불변 정적자산: 캐시 우선 + 백그라운드 갱신
  if (isImmutableStatic(url)) {
    event.respondWith(
      caches.match(request).then((cached) => {
        const net = fetch(request).then((res) => {
          if (res && res.status === 200 && res.type === "basic") {
            const copy = res.clone();
            caches.open(CACHE).then((c) => c.put(request, copy));
          }
          return res;
        }).catch(() => cached);
        return cached || net;
      })
    );
    return;
  }

  // 그 외: 네트워크 전용(캐시하지 않음)
});
